// «Трафик»: бесконечное шоссе. Дорога в расчёте прямая: x — поперёк (вправо), вперёд — к меньшим y.
// Изгиб учитывается поворотом курса машины навстречу дороге, рисует его highway-view.js.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {}), C = DR.MODES.traffic, { clamp, wrap, lerp, deg } = DR.util;
  const UP = -Math.PI / 2, smooth = t => t * t * (3 - 2 * t), LANES = C.lanes, S0 = C.change.player + C.change.blink;

  // Сколько машина успевает сместиться вбок за t секунд, начав и закончив без боковой скорости.
  const shift = t => { const { accel: a, speed: v } = C.lat; return t < 2 * v / a ? a * t * t / 4 : v * (t - v / a); };
  // Есть ли проход между машинами на скорости me.v. Считаем в координатах пути игрока: каждая
  // машина занимает отрезок пути и полосу по ширине, множество достижимых x сужается от ряда к ряду.
  DR.corridor = (list, me) => {
    const half = C.rail - .92 - C.lat.margin, boxes = [], cuts = new Set([0]);
    for (const q of list) {
      const v = -q.vy; if (me.v < v + .5) continue;
      const k = me.v / (me.v - v), d = me.y - q.y, l = q.hl + 2.3, a = (d - l) * k, b = (d + l) * k; if (b <= 0) continue;
      const w = q.hw + .92 + C.lat.margin, tx = q.tx === undefined ? q.x : q.tx; boxes.push({ a: Math.max(0, a), b, lo: Math.min(q.x, tx) - w, hi: Math.max(q.x, tx) + w, q }); cuts.add(Math.max(0, a)); cuts.add(b);
    }
    const D = [...cuts].sort((a, b) => a - b); let reach = [[clamp(me.x, -half, half), clamp(me.x, -half, half)]];
    for (let i = 0; i < D.length - 1; i++) {
      const mid = (D[i] + D[i + 1]) / 2, on = boxes.filter(b => b.a < mid && b.b > mid).sort((a, b) => a.lo - b.lo), s = shift((D[i + 1] - D[i]) / me.v), next = []; let x = -half;
      const free = (lo, hi) => { if (hi - lo < .05) return; for (const r of reach) { const a = Math.max(lo, r[0]), b = Math.min(hi, r[1]); if (a <= b) next.push([Math.max(lo, a - s), Math.min(hi, b + s)]); } };
      for (const b of on) { free(x, Math.min(half, b.lo)); x = Math.max(x, b.hi); } free(x, half);
      // уже стоящий вплотную сбоку игрок не считается запертым
      if (!next.length) { if (i === 0) { next.push([reach[0][0] - .4, reach[0][1] + .4]); } else return { ok: false, at: D[i], block: on.map(b => b.q) }; }
      reach = next;
    }
    return { ok: true, at: Infinity, block: [] };
  };

  DR.TrafficRun = class extends DR.ModeRun {
    constructor(world, def, opts = {}) {
      super(world, def, opts); this.empty = !!opts.empty; this.list = []; this.nextId = 10; this.base = 0; this.frontier = 0;
      this.stats = { passes: 0, near: 0, hair: 0, chain: 0, drift: 0 }; this.chain = { links: 0, step: -1e9, epoch: -1 };
      this.bendRng = DR.rng(this.seed ^ 0x51ab3f); this.bends = [{ a: 0, b: C.bends.first, k: 0 }]; this.spawnX = LANES[C.start.lane];
      this.rails = [-1, 1].map(s => ({ id: s < 0 ? 1 : 2, kind: 'rail', x: s * (C.rail + .5), y: 0, h: UP, hl: 300, hw: .5, vx: 0, vy: 0, r: 0, mass: Infinity }));
    }
    attach() {
      super.attach({ x: this.spawnX, y: 0, h: UP }); const c = this.car, v = C.start.speed; c.vy = -v; c.u = c.speed = v;
      c.pt._pickGear(v, this.cfg); c.pt.rpm = clamp(v / this.cfg.wheelRadius * c.pt.ratio(this.cfg) * 30 / Math.PI, this.cfg.idleRpm, this.cfg.redlineRpm);
      if (!this.empty) { this.frontier = C.first; let guard = 0; while (this.frontier < C.ahead[0] && guard++ < 40) this._group(this.frontier + 5); }
    }

    // ---------- дорога ----------
    get travelled() { return this.base - this.car.y; }
    curve(s) { // кривизна дороги, 1/м, плюс — вправо
      const B = C.bends, R = this.bendRng; let e = this.bends[this.bends.length - 1];
      while (e.b < s + 50) { const b = e.k ? { a: e.b, b: e.b + R.range(...B.straight), k: 0 } : { a: e.b, b: e.b + R.range(...B.length), k: (R() < .5 ? -1 : 1) / R.range(...B.radius) }; this.bends.push(b); e = b; }
      while (this.bends.length > 2 && this.bends[1].b < this.travelled - 400) this.bends.shift();
      for (const b of this.bends) if (s >= b.a && s < b.b) { if (!b.k) return 0; const u = (s - b.a) / (b.b - b.a); return b.k * smooth(clamp(Math.min(u, 1 - u) / .35, 0, 1)); }
      return 0;
    }
    aim(inp) {
      const c = this.car, v = c.speed, S = C.steer, now = v > 1 ? Math.atan2(c.vx, -c.vy) : wrap(c.h - UP);
      const lim = Math.min(deg(S.max), Math.asin(Math.min(1, S.side / Math.max(v, 1)))); let to;
      if (!inp.hasDir) to = now * (1 - S.coast);
      else if (inp.turn !== undefined) to = inp.turn ? now + inp.turn * .86 : now * (1 - S.straighten);
      else to = Math.atan2(inp.dirX, -inp.dirY);
      to = clamp(to, -lim, lim) + this.curve(this.travelled + v * S.look) * v / S.bend;
      return Object.assign(inp, { hasDir: true, turn: undefined, throttle: inp.hasDir ? inp.throttle : 0, dirX: Math.sin(to), dirY: -Math.cos(to) });
    }
    progress() { return -this.car.vy / Math.max(this.car.speed, 1e-3); }
    travel() { return Math.max(0, this.car.py - this.car.y); }

    // ---------- поток ----------
    put({ type = 'sedan', x, lane, v = 22, ahead = 0 }) {
      const t = C.types[type], q = { id: this.nextId++, kind: 'car', type, tint: this.rng(), x: x === undefined ? LANES[lane] : x, y: this.car.y - ahead, h: UP, hl: t.l / 2, hw: t.w / 2, vx: 0, vy: -v, r: 0, mass: t.mass, want: v, lane: lane === undefined ? 1 : lane,
        yaw: 0, blink: 0, blinked: 0, change: null, think: this.rng.range(.5, 5), free: 0, urge: 0, brake: false, seen: false, paid: false, nearPaid: false, dirty: false, gap: Infinity, fast: 0, slow: 0 };
      q.tx = q.x; q.px = q.x; q.py = q.y; this.list.push(q); return q;
    }
    get reach() { const v = this.car.speed; return clamp(v * C.ahead[1], C.ahead[0], C.ahead[2]); }
    _type(lane) { const e = Object.entries(C.types).filter(([, t]) => t.lanes.includes(lane)); let r = this.rng() * e.reduce((s, [, t]) => s + t.share, 0); for (const [k, t] of e) if ((r -= t.share) <= 0) return k; return e[0][0]; }
    // Группа из 1–3 машин на расстоянии at. Ставим только если остаётся достижимый проход.
    _group(at) {
      const R = this.rng, space = lerp(C.spacing[0], C.spacing[1], clamp((this.elapsed - 5) / C.ramp, 0, 1)); let n = 1, p = R();
      for (const [k, share] of C.group) { if (p < share) { n = k; break; } p -= share; }
      this.frontier = at + space * n * R.range(.7, 1.35);
      for (let tries = 0; tries < 6; tries++) {
        const lanes = [0, 1, 2, 3], add = []; for (let i = 0; i < Math.max(1, n - (tries >> 1)); i++) { const lane = lanes.splice(Math.floor(R() * lanes.length), 1)[0], type = this._type(lane), t = C.types[type]; add.push({ type, lane, v: C.flow[lane] - (t.slow || 0) + R.range(-1, 1) * C.spread, ahead: at + (i ? R.range(0, 16) : 0) + t.l / 2 }); }
        const from = this.list.length, y = this.car.y;
        if (add.some(a => this.list.some(q => Math.abs(q.tx - LANES[a.lane]) < 2.6 && Math.abs(y - a.ahead - q.y) < q.hl + C.types[a.type].l / 2 + 9))) continue;
        for (const a of add) this.put(a);
        const v = Math.max(this.car.speed * 1.25, 62), me = { x: this.car.x, y, v };
        if (DR.corridor(this.list, me).ok && DR.corridor(this.list, Object.assign({}, me, { v: 110 })).ok) return true;
        this.list.length = from;
      }
      return false;
    }
    _spawn() {
      const c = this.car, far = this.reach; let top = 0, back = 0;
      for (const q of this.list) { const d = c.y - q.y; if (d > top) top = d; if (d < 0) back++; }
      this.frontier -= (c.speed - 22) / 120;                        // граница потока сдвигается вместе с относительной скоростью
      if (this.frontier < top) this.frontier = top + 12;
      if (this.frontier <= far && this.elapsed > .5) this._group(Math.max(far, C.hidden + 6));
      // медленного игрока поток догоняет сзади
      if (this.n % 120 === 0 && c.speed < 26 && back < 3 && this.elapsed > 4) { const lane = Math.floor(this.rng() * 4), v = C.flow[lane] + 2; if (v > c.speed + 2 && !this.list.some(q => q.lane === lane && c.y - q.y < -C.behind + 40)) this.put({ type: this._type(lane), lane, v, ahead: -C.behind }); }
      for (let i = this.list.length; i--;) { const d = c.y - this.list[i].y; if (d < -C.behind - 5 || d > far + 160) { this.touch.delete(this.list[i].id); this.list.splice(i, 1); } }
    }
    // Ближайшая помеха впереди в полосе шириной w вокруг x: { gap, v }
    _leader(q, x) {
      let gap = Infinity, v = 0; const c = this.car;
      const see = (ox, oy, hl, hw, ov) => { const g = q.y - oy - q.hl - hl; if (q.y > oy && Math.abs(ox - x) < q.hw + hw + .35 && g < gap) { gap = g; v = ov; } };
      for (const o of this.list) if (o !== q) { see(o.x, o.y, o.hl, o.hw, -o.vy); if (o.tx !== o.x) see(o.tx, o.y, o.hl, o.hw, -o.vy); }
      see(c.x, c.y, 2.2, .92, -c.vy); return { gap, v };
    }
    // Свободна ли полоса lane для перестроения: свои по зазору, игрок по времени сближения.
    _free(q, lane, lead = S0) {
      const x = LANES[lane], S = C.change, c = this.car;
      for (const o of this.list) { if (o === q || Math.abs(o.x - x) > 2.4 && Math.abs(o.tx - x) > 2.4) continue; const d = q.y - o.y, g = Math.abs(d) - q.hl - o.hl; if (d > 0 ? g < S.front + Math.max(0, o.vy - q.vy) * 2 : g < S.back + Math.max(0, q.vy - o.vy) * 3) return false; }
      const d = c.y - q.y - q.hl - 2.2, close = q.vy - c.vy; // d > 0 — игрок сзади
      if (d > -q.hl * 2 - 14 && (d < 14 || close > 0 && d / close < lead + S.time)) return false;
      const tx = q.tx; q.tx = x; const ok = DR.corridor(this.list, { x: c.x, y: c.y, v: Math.max(c.speed * 1.2, 45) }).ok; q.tx = tx; return ok;
    }
    move(dt) {
      const D = C.driver, S = C.change, c = this.car;
      if (c.y < -C.rebase) { this.base += C.rebase; const k = C.rebase; c.y += k; c.py += k; this.drift.ay += k; for (const q of this.list) { q.y += k; q.py += k; } for (const p of this.debris.items) p.y += k; for (const p of this.sparks) p.y += k; }
      else if (!this.over) { const a = -this.curve(this.travelled) * (c.py - c.y), cs = Math.cos(a), s = Math.sin(a), vx = c.vx; c.h = wrap(c.h + a); c.vx = vx * cs - c.vy * s; c.vy = vx * s + c.vy * cs; }
      if (!this.empty) this._spawn();
      for (const q of this.list) {
        q.px = q.x; q.py = q.y;
        if (!q.hold) {
          let v = -q.vy; const lead = this._leader(q, q.x), next = q.tx !== q.x || q.blink ? this._leader(q, q.tx) : lead, l = next.gap < lead.gap ? next : lead, want = Math.max(5, q.want * (1 + q.urge));
          const s = D.gap + v * D.time + Math.max(0, v * (v - l.v) / (2 * Math.sqrt(D.accel * D.brake)));
          let a = D.accel * (1 - Math.pow(v / want, 4)) - (l.gap < 1e4 ? D.accel * (s / Math.max(l.gap, .5)) ** 2 : 0); a = clamp(a, -D.hard, D.accel * (q.urge > 0 ? 2.2 : 1)); q.brake = a < -1.2;
          if (q.free <= 0) v = Math.max(0, v + a * dt); else v = Math.max(0, v - 3 * dt);
          q.vy = -v;
          // решение о перестроении: сначала поворотник, потом повторная проверка
          if (!q.change && !q.blink && q.free <= 0 && (q.think -= dt) <= 0) {
            q.think = this.rng.range(...S.every); const slow = l.gap < 45 && l.v < q.want - .8, T = C.types[q.type].lanes, opts = [q.lane - 1, q.lane + 1].filter(k => T.includes(k) && (slow || this.rng() < .5));
            const to = opts.length ? this.rng.pick(opts) : -1; if (to >= 0 && this._free(q, to)) { q.blink = Math.sign(to - q.lane); q.blinked = 0; q.to = to; }
          }
          if (q.blink && !q.change && (q.blinked += dt) >= S.blink) { if (this._free(q, q.to, S.player)) q.change = { x0: q.tx, x1: LANES[q.to], t: 0 }; else { q.blink = 0; q.think = 2; } }
          if (q.change) { const g = q.change; g.t += dt; q.tx = g.x1; q.goal = lerp(g.x0, g.x1, smooth(Math.min(1, g.t / S.time))); if (g.t >= S.time) { q.lane = q.to; q.want = lerp(q.want, C.flow[q.lane], .5); q.change = null; q.blink = 0; q.goal = undefined; } }
          const goal = q.goal === undefined ? q.tx : q.goal, soft = q.free > 0 ? .15 : 1; q.vx += clamp((goal - q.x) * 14 - q.vx * 6.5, -D.side, D.side) * soft * dt;
          if (q.free > 0) q.free -= dt; q.vx = clamp(q.vx, -9, 9);
          q.yaw += q.r * dt; q.r *= Math.exp(-dt * 4); q.yaw *= Math.exp(-dt * (q.free > 0 ? .8 : 3)); q.yaw = clamp(q.yaw, -1.2, 1.2);
          const lim = C.rail - q.hw - .1; if (Math.abs(q.x) > lim) { q.x = clamp(q.x, -lim, lim); q.vx *= -.2; }
        }
        q.x += q.vx * dt; q.y += q.vy * dt; q.h = UP + (q.hold ? 0 : q.yaw + clamp(Math.atan2(q.vx, Math.max(4, -q.vy)), -.4, .4));
      }
      this._bumps();
      if (this.n % 30 === 0 && !this.over && !this.empty) this._relief();
    }
    // Машины, которых толкнули, не проходят сквозь соседей.
    _bumps() {
      for (const q of this.list) if (q.free > 0) for (const o of this.list) {
        if (o === q || Math.abs(o.y - q.y) > o.hl + q.hl + 1) continue; const c = DR.contact.sweep(q, 0, 0, o); if (!c) continue;
        const k = o.mass / (o.mass + q.mass), p = c.depth + .01; q.x += c.nx * p * k; q.y += c.ny * p * k; o.x -= c.nx * p * (1 - k); o.y -= c.ny * p * (1 - k);
        const [x, y] = DR.contact.point(q, o, c.nx, c.ny); if (DR.contact.impulse(q, o, c.nx, c.ny, x, y)) o.free = Math.max(o.free, .6);
      }
    }
    // Поток сам сложился в стену: крайняя машина ряда прибавляет, соседи отстают.
    _relief() {
      const c = this.car, r = DR.corridor(this.list, { x: c.x, y: c.y, v: Math.max(c.speed, 40) });
      for (const q of this.list) q.urge *= .8;
      if (r.ok || !r.block.length) return;
      const row = r.block.slice().sort((a, b) => a.y - b.y); row.forEach((q, i) => { q.urge = i === 0 ? .3 : i === row.length - 1 ? -.3 : q.urge; });
    }
    obstacles() { const c = this.car, near = this.list.filter(q => Math.abs(q.y - c.y) < q.hl + 8); for (const r of this.rails) { r.y = Math.round(c.y / 100) * 100; near.push(r); } return near; }
    onHit(o, hit) { if (o.kind !== 'car') return; o.dirty = true; o.free = clamp(hit.closing / 10, .5, 1.8); o.change = null; o.blink = 0; o.goal = undefined; o.urge = -.15; this.chain.links = 0; }

    // ---------- очки ----------
    rel(q) { const c = this.car, l = q.hl + 2.2 * Math.abs(Math.sin(c.h)) + .92 * Math.abs(Math.cos(c.h)), d = c.y - q.y; return d > l ? 'behind' : d < -l ? 'ahead' : 'over'; }
    rules() { // отношение к каждой машине отслеживаем и на грязных шагах
      const c = this.car, P = C.pass, N = C.near, done = this.done = [];
      for (const q of this.list) {
        const now = this.rel(q), was = q.rel, rel = q.vy - c.vy; q.rel = now;
        if (now === 'behind') { q.seen = true; if (c.y - q.y > 12) { q.dirty = false; q.gap = Infinity; q.slow = 0; } continue; }
        if (now === 'over') {
          const g = DR.contact.gap(c, q); if (rel < P.rel || c.speed < P.speed) { if (g < N.gap + .4) q.slow++; } else if (g < q.gap) { q.gap = g; q.side = q.x > c.x ? 1 : -1; }
          if (!q.nearPaid && !q.dirty && q.gap <= N.gap && g > q.gap + N.clear && q.slow < 60) done.push({ q, f: 0, gap: q.gap, near: true });
        }
        if (now === 'ahead' && was !== 'ahead' && was !== undefined) {
          const l = q.hl + 2.2 * Math.abs(Math.sin(c.h)) + .92 * Math.abs(Math.cos(c.h)), d0 = c.py - q.py + l, d1 = c.y - q.y + l, f = clamp(d0 / ((d0 - d1) || 1), 0, 1), ok = rel >= P.rel && c.speed >= P.speed;
          done.push({ q, f, gap: q.gap, rel, near: !q.nearPaid && !q.dirty && q.gap <= N.gap && q.slow < 60, pass: ok && q.seen && !q.paid && !q.dirty });
          q.seen = false; q.gap = Infinity;
        }
      }
      done.sort((a, b) => a.f - b.f);
      for (const e of done) if (e.rel !== undefined) this.emit('pass', { id: e.q.id, kind: e.q.type, dist: Math.min(e.gap, DR.contact.gap(c, e.q)), rel: e.rel, side: e.q.x > c.x ? 1 : -1 });
      if (this.clean === this.n) this._award(done);
    }
    maneuvers() { this.clean = this.n; const d = this.series.note && this.series.note.text === 'Дрифт' && this.series.note.step === this.n ? DR.MODES.drift.points : 0; this.stats.drift += d; }
    _award(done) {
      const N = C.near, S = this.series, ch = this.chain;
      for (const e of done) {
        const q = e.q; let sum = 0, text = '';
        if (e.near) { q.nearPaid = true; const hair = e.gap <= N.hair; sum += hair ? N.hairPoints : N.points; text = hair ? 'На волоске' : 'Впритирку'; this.stats[hair ? 'hair' : 'near']++; }
        if (e.pass) {
          q.paid = true; sum += C.pass.points; this.stats.passes++;
          ch.links = ch.epoch === S.epoch && this.n - ch.step <= C.chain.steps ? ch.links + 1 : 1; ch.step = this.n; ch.epoch = S.epoch;
          const b = Math.min(C.chain.max, C.chain.bonus * (ch.links - 1)); sum += b; if (b) this.stats.chain++;
          text = [text || 'Обгон', ch.links > 1 ? 'цепочка ' + ch.links : ''].filter(Boolean).join(' · ');
        }
        if (sum) S.add(this.n, sum, text);
      }
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
