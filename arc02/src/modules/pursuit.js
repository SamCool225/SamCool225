// «Погоня»: полиция в городе. Экипажи ездят по дорогам, видят игрока только без домов на пути,
// сталкиваются между собой и ничего не знают сверх последней видимой точки. Без отрисовки и звука.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {}), C = DR.MODES.chase, { clamp, wrap, lerp, deg } = DR.util, UP = -Math.PI / 2;
  const hyp = Math.hypot, B = C.block, R0 = C.rhino, S0 = C.spikes, TURNS = 120;

  DR.ChaseRun = class extends DR.ModeRun {
    constructor(world, def, opts = {}) {
      super(world, def, opts); this.empty = !!opts.empty; this.city = DR.city();
      this.crews = []; this.blocks = []; this.strips = []; this.nextId = 10; this.state2 = 'chase'; this.wave = 1; this.escapes = 0; this.choice = false;
      this.active = 0; this.survival = 0; this.sawN = 0; this.radioN = 0; this.searchT = 0; this.arrestT = 0; this.outT = 0; this.spiked = 0; this.lastLoss = 0; this.spawnT = C.spawn.every; this.spikeT = 8; this.swapT = 0; this.swapped = 0;
      this.last = { x: 0, y: 0, vx: 0, vy: 0 };
    }
    attach() {
      const av = this.city.streets.find(s => s.v && s.main), y = 200, c = this.car; super.attach({ x: av.c, y, h: UP });
      const v = C.start.speed; c.vy = -v; c.u = c.speed = v; c.pt._pickGear(v, this.cfg); c.pt.rpm = clamp(v / this.cfg.wheelRadius * c.pt.ratio(this.cfg) * 30 / Math.PI, this.cfg.idleRpm, this.cfg.redlineRpm);
      // разница сборок сжата: сильную машину догоняют лучше, но она всё равно быстрее
      const w = DR.dyno(this.cfg, c.pt.tune).peakHp * 735.5 / this.cfg.mass, P = C.police, k = this.pace = clamp((w - P.watts[0]) / (P.watts[1] - P.watts[0]), 0, 1); this.top = lerp(...P.top, k); this.accel = lerp(...P.accel, k); this.side = lerp(...P.side, k);
      this._remember(); if (!this.empty) C.start.patrols.forEach((d, i) => this.crew({ x: av.c + (i ? 3 : -1.5), y: Math.min(y + d, this.city.lim.y1 - 5), h: UP, v }));
    }
    get level() { let n = 0; while (n < 5 && this.active >= C.levels[n].at) n++; return Math.max(1, n); }
    get levelInfo() { return C.levels[this.level - 1]; }
    get seen() { return this.n - this.sawN < 14; }
    get arrest() { return clamp(this.arrestT / C.arrest.time, 0, 1); }
    get scoring() { return this.state2 !== 'calm'; }
    crew({ x, y, h, v = 0, heavy = false, job = 'tail' }) {
      const P = heavy ? R0 : C.police, q = { id: this.nextId++, kind: 'crew', heavy, job, mode: heavy ? 'roam' : 'drive', x, y, px: x, py: y, h, ph: h, vx: Math.cos(h) * v, vy: Math.sin(h) * v, r: 0, hl: P.hl, hw: P.hw, mass: P.mass, body: Object.assign({}, P.body), slot: this.crews.length % 2 ? 1 : -1, path: [], pathN: -1e9, sees: false, front: 60, free: 0, stuck: 0, back: 0, ram: 0, ramT: this.rng.range(...C.ram.every[0]), dmg: 0, hurt: 0, out: 0, far: 0, hold: false, t: 0, locked: false, course: h, street: '', paid: 0, brake: false };
      this.crews.push(q); return q;
    }
    rhino(o) { return this.crew(Object.assign({ heavy: true, job: 'rhino' }, o)); }
    _street(x, y) { return this.city.locate(x, y).e.street; }
    _remember() { const c = this.car; Object.assign(this.last, { x: c.x, y: c.y, vx: c.vx, vy: c.vy }); }

    // ---------- блокпост и шипы ----------
    // Раскладка поперёк улицы: ряд от одной стены, у другой остаётся объезд шириной не меньше gap.
    _across(e, gap) {
      const a = this.city.nodes[e.a], b = this.city.nodes[e.b], v = Math.abs(a.x - b.x) < .1, full = e.w + this.city.walk * 2, side = this.rng() < .5 ? -1 : 1, c = v ? a.x : a.y, s = v ? (a.y + b.y) / 2 : (a.x + b.x) / 2;
      return { v, full, side, c, s, wall: c - side * full / 2, at: (l, d = 0) => v ? { x: l, y: s + d } : { x: s + d, y: l } };
    }
    block(e) {
      const o = this._across(e, B.gap), L = C.police.hl * 2, w = B.barrier.hl * 2 + .2, n = Math.max(1, Math.floor((o.full - B.gap - L - .3) / w)), h = o.v ? 0 : Math.PI / 2, parts = []; let l = o.wall + o.side * (.2 + L / 2);
      const p = o.at(l), q = this.crew({ x: p.x, y: p.y, h: this.rng() < .5 ? h : wrap(h + Math.PI), job: 'block' }); q.mode = 'parked'; parts.push(q); l += o.side * (L / 2 + .1);
      for (let i = 0; i < n; i++) { const z = o.at(l + o.side * w / 2, (i % 2 ? .35 : -.35)); parts.push(Object.assign({ id: this.nextId++, kind: 'barrier', x: z.x, y: z.y, h, vx: 0, vy: 0, r: 0, ph: h, px: z.x, py: z.y }, B.barrier)); l += o.side * w; }
      const end = o.wall + o.side * o.full, m = o.at((l + end) / 2), k = { id: this.nextId++, e, street: e.street, v: o.v, x: m.x, y: m.y, free: (l + end) / 2, gap: Math.abs(end - l), lo: o.c - o.full / 2, hi: o.c + o.full / 2, s: o.s, parts, crew: q, side: 0, dirty: false, passN: 0, done: false, t: 0 };
      q.post = k; this.blocks.push(k); return k;
    }
    spike(e) {
      if (this.crews.some(q => q.heavy && !q.out && (q.mode === 'aim' || q.mode === 'charge') && q.street === e.street)) return null;
      const o = this._across(e, S0.gap), len = o.full - S0.gap, m = o.at(o.wall + o.side * len / 2), f = o.wall + o.side * (len + S0.gap / 2), k = { id: this.nextId++, e, street: e.street, v: o.v, x: m.x, y: m.y, h: o.v ? 0 : Math.PI / 2, hl: len / 2, hw: .35, free: f, gap: S0.gap, s: o.s, t: 0, used: false, side: 0 };
      this.strips.push(k); return k;
    }
    // Свободный участок впереди игрока: достаточно далеко и не на глазах.
    _ahead([near, far], lead, ok) {
      const c = this.car, v = c.speed, h = v > 3 ? Math.atan2(c.vy, c.vx) : c.h, min = Math.max(near, v * lead), out = [];
      for (const e of this.city.edges) { if (e.street[0] === 'b' || e.len < 34) continue; const a = this.city.nodes[e.a], b = this.city.nodes[e.b], x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, d = hyp(x - c.x, y - c.y); if (d < min || d > far || !ok(e, x, y)) continue; const t = Math.abs(wrap(Math.atan2(y - c.y, x - c.x) - h)); if (t < 1.25) out.push({ e, s: t * 60 + Math.abs(d - min) * .3 + this.rng() * 30 }); }
      return out.length ? out.sort((a, b) => a.s - b.s)[0].e : null;
    }
    _busy(street) { return this.blocks.some(b => b.street === street && !b.done) || this.strips.some(s => s.street === street) || this.crews.some(q => q.heavy && !q.out && (q.mode === 'aim' || q.mode === 'charge') && q.street === street); }

    // ---------- подкрепление ----------
    _spawn(dt) {
      if (this.empty || this.state2 !== 'chase' || this.over) return; const L = this.levelInfo, live = this.crews.filter(q => !q.out), c = this.car; this.spawnT -= dt; this.spikeT -= dt; if (this.spawnT > 0 && this.spikeT > 0) return;
      const count = j => live.filter(q => q.job === j).length;
      if (this.spawnT <= 0) {
        this.spawnT = 1; if (live.length < L.max) {
          if (L.block > count('block') && live.length - count('block') >= Math.min(2, L.max - 1)) { const e = this._ahead(B.far, S0.lead, (e, x, y) => !this._busy(e.street) && !this.city.sees(x, y, c.x, c.y) && !this.city.sees(this.city.nodes[e.a].x, this.city.nodes[e.a].y, c.x, c.y)); if (e) { this.block(e); this.spawnT = C.spawn.every; } }
          else { const heavy = L.rhino > count('rhino'), p = this._place(heavy); if (p) { const q = this.crew({ x: p.x, y: p.y, h: p.h, v: 12, heavy, job: heavy ? 'rhino' : 'tail' }); q.path = []; this.spawnT = C.spawn.every; } }
        }
      }
      if (this.spikeT <= 0) { this.spikeT = 2; if (L.spikes && !this.strips.length && this.spiked <= 0) { const e = this._ahead(S0.far, S0.lead, (e, x, y) => !this._busy(e.street)); if (e && this.spike(e)) this.spikeT = this.rng.range(...S0.every); } }
    }
    // Узел дороги вне кадра и вне прямой видимости, носом к игроку. Тяжёлая машина заходит спереди.
    _place(front) {
      const c = this.car, h = c.speed > 3 ? Math.atan2(c.vy, c.vx) : c.h, S = C.spawn, out = [];
      for (const p of this.city.nodes) { const d = hyp(p.x - c.x, p.y - c.y); if (d < S.min || d > S.max || this.crews.some(q => hyp(q.x - p.x, q.y - p.y) < 12) || this.city.sees(p.x, p.y, c.x, c.y)) continue; const t = Math.abs(wrap(Math.atan2(p.y - c.y, p.x - c.x) - h)); out.push({ p, s: d * .4 + (front ? t * 50 : 0) + this.rng() * 60 }); }
      if (!out.length) return null; const p = out.sort((a, b) => a.s - b.s)[0].p, r = this.city.route(p, c), to = r[0].k !== undefined && hyp(r[0].x - p.x, r[0].y - p.y) < 1 && r[1] ? r[1] : r[0]; return { x: p.x, y: p.y, h: Math.atan2(to.y - p.y, to.x - p.x) };
    }

    // ---------- шаг ----------
    move(dt) {
      this._spawn(dt); this._watch(); this._jobs(dt);
      for (const q of this.crews) { q.px = q.x; q.py = q.y; q.ph = q.h; if (q.hold) { q.x += q.vx * dt; q.y += q.vy * dt; continue; } this._crew(q, dt); this._integrate(q, dt); this._walls(q); }
      this._pairs(); this._loose(dt);
      this.crews = this.crews.filter(q => !q.gone);
      if (this.spiked > 0) { this.spiked -= dt; const on = this.spiked > 0; this.car.gripK = on ? S0.grip : 1; this.car.driveK = on ? S0.drive : 1; }
    }
    _watch() {
      const c = this.car; if (this.state2 === 'calm') return; let saw = this.n < this.radioN; if (saw) this._remember();
      for (const q of this.crews) {
        if (q.out) { q.sees = false; continue; }
        if ((this.n + q.id * 3) % 10 === 0) { const d = hyp(c.x - q.x, c.y - q.y), search = this.state2 === 'search', V = C.see; q.sees = d < (search ? V.search : q.heavy ? V.rhino : V.range) && (!search || d < V.close || Math.abs(wrap(Math.atan2(c.y - q.y, c.x - q.x) - q.h)) < deg(V.cone)) && this.city.sees(q.x, q.y, c.x, c.y); if (q.sees) this.seenBy = q.id; }
        if (q.sees) saw = true;
      }
      if (saw) { this.sawN = this.n; this._remember(); }
    }
    // Роли: ближние ведут по следу, остальные срезают. На пятом уровне перехватчики меняются.
    _jobs(dt) {
      if (this.n % 60 || this.state2 !== 'chase') return; const L = this.levelInfo, c = this.car, free = this.crews.filter(q => !q.out && !q.heavy && q.job !== 'block'); if (L.swap && (this.swapT += .5) >= L.swap) { this.swapT = 0; this.swapped++; }
      free.sort((a, b) => hyp(a.x - c.x, a.y - c.y) - (a.job === 'tail' ? 10 : 0) - hyp(b.x - c.x, b.y - c.y) + (b.job === 'tail' ? 10 : 0) || a.id - b.id); const n = Math.max(1, free.length - L.cut), turn = L.swap && free.length > n ? this.swapped % free.length : 0;
      free.forEach((q, i) => { const job = (i + turn) % free.length < n ? 'tail' : 'cut'; if (q.job !== job) { q.job = job; q.pathN = -1e9; q.goal = null; } });
    }

    // ---------- водитель ----------
    _crew(q, dt) {
      const c = this.car, d = hyp(c.x - q.x, c.y - q.y); q.t += dt; q.want = 0; q.tx = q.x + Math.cos(q.h) * 10; q.ty = q.y + Math.sin(q.h) * 10; q.turnK = 1;
      if (q.out) { if (d > 95 && !q.sees && (this.n - q.out) > 600 && !this.city.sees(q.x, q.y, c.x, c.y)) q.gone = true; q.want = null; return; }
      if (q.free > 0) q.free -= dt;
      if (q.mode === 'parked') { q.want = null; const b = q.post; if (b && (b.done || b.dirty || b.t > B.wait) && this.n - Math.max(b.passN, 0) > 60) { q.mode = 'drive'; q.job = 'tail'; q.post = null; } return; }
      // далеко отставший экипаж выходит из погони, замена приедет другой улицей
      q.far = !this.empty && d > C.spawn.drop && !q.sees && this.state2 === 'chase' ? q.far + dt : 0; if (q.far > 5 || this.state2 === 'calm' && d > 100 && !this.city.sees(q.x, q.y, c.x, c.y)) { q.gone = true; return; }
      if (this.over) return this._over(q, d);
      if (this.state2 === 'calm') return this._leave(q);
      if (q.heavy) return this._heavy(q, d, dt);
      if (this.state2 === 'search') return this._seek(q);
      if (q.sees || d < 14) return this._hunt(q, d, dt);
      const L = this.last, age = Math.min(1.2, (this.n - this.sawN) / 120), to = { x: L.x + L.vx * age, y: L.y + L.vy * age };
      if (q.job === 'cut') { const g = this._cutPoint(q); if (g) return this._follow(q, g, this.top); }
      if (hyp(L.x - q.x, L.y - q.y) < 10 && !this.seen) return this._seek(q);
      this._follow(q, to, this.top * (d > 60 ? 1.12 : 1));
    }
    _over(q, d) { const c = this.car; q.tx = c.x; q.ty = c.y; q.want = clamp((d - 9) * 1.2, 0, 14); if (!q.sees) this._follow(q, c, 14); }
    // Перекрёсток впереди, до которого экипаж успевает раньше игрока.
    _cutPoint(q) {
      if (q.goal && this.n - q.goalN < 110 && hyp(q.goal.x - q.x, q.goal.y - q.y) > 9) return q.goal; const L = this.last, v = Math.max(8, hyp(L.vx, L.vy)), h = hyp(L.vx, L.vy) > 2 ? Math.atan2(L.vy, L.vx) : this.car.h; let best = null;
      for (const p of this.city.nodes) { const dx = p.x - L.x, dy = p.y - L.y, d = hyp(dx, dy); if (d < 35 || d > 190) continue; const t = Math.abs(wrap(Math.atan2(dy, dx) - h)); if (t > .9) continue; const eta = (Math.abs(p.x - q.x) + Math.abs(p.y - q.y)) / (this.top * .62), own = d / v, s = Math.abs(eta - own + .6) * 14 + t * 55 + (eta > own + 1 ? 40 : 0) + d * .08; if (!best || s < best.s) best = { s, p }; }
      q.goalN = this.n; return q.goal = best ? { x: best.p.x, y: best.p.y } : null;
    }
    // Игрок виден: держать дистанцию, иногда таранить, у стоящего — запирать.
    _hunt(q, d, dt) {
      const c = this.car, v = c.speed, F = C.ram, lv = (this.level - 1) / 4, ux = v > 2 ? c.vx / v : Math.cos(c.h), uy = v > 2 ? c.vy / v : Math.sin(c.h), rx = c.x - q.x, ry = c.y - q.y, along = rx * ux + ry * uy;
      const qv = q.vx * ux + q.vy * uy;
      if (v < 4) { const g = DR.contact.gap(c, q); q.tx = c.x - ry / (d || 1) * q.slot * 1.4; q.ty = c.y + rx / (d || 1) * q.slot * 1.4; q.want = clamp((g - 1.7) * 1.5, 0, 16); if (!this.city.clear(q.x, q.y, c.x, c.y, 1.1)) this._follow(q, c, 14); return; }
      q.ramT -= dt; if (q.ram > 0) q.ram -= dt; else if (q.ramT <= 0 && d < 26 && along > -2) { q.ram = F.time; q.ramT = lerp(this.rng.range(...F.every[0]), this.rng.range(...F.every[1]), lv); }
      const ram = q.ram > 0, back = ram ? 1.2 : F.keep, side = ram ? q.slot * .7 : q.slot * 1.9, lead = clamp(d / Math.max(12, Math.abs(qv) + 6), 0, 1.1);
      let tx = c.x + c.vx * lead - ux * back - uy * side, ty = c.y + c.vy * lead - uy * back + ux * side;
      const slow = along > 0 ? v + (along - back) * (ram ? 1.4 : .95) + (ram ? lerp(...F.push, lv) : 0) : this.top * .6; q.want = clamp(slow, ram ? v : Math.min(5, v), this.top * (d > 45 ? 1.12 : 1));
      if (along < -3) { // игрок едет навстречу: патруль не таранит в лоб, а сбрасывает ход и прижимается к своей стороне
        const l = -rx * -uy + -ry * ux, k = Math.sign(l) || q.slot, w = Math.max(3.4, Math.min(6, Math.abs(l))) * k, t = Math.min(1, d / 30); tx = c.x + c.vx * t - uy * w; ty = c.y + c.vy * t + ux * w; q.want = d < 50 ? clamp(d * .22, 4, 11) : this.top * .6;
      }
      if (this.city.clear(q.x, q.y, tx, ty, 1.25)) { q.tx = tx; q.ty = ty; q.direct = true; } else this._follow(q, { x: c.x, y: c.y }, q.want);
    }
    // Искать: сперва к последней точке, затем по дорогам в сторону, куда уходил игрок.
    _seek(q) {
      const L = this.last, v = C.search.speed; if (!q.look || q.lookN !== this.searchN) { q.lookN = this.searchN; q.look = q.id % 3 === 0 && this.state2 === 'search' ? this._node(q, L) : { x: L.x, y: L.y }; q.pathN = -1e9; }
      if (hyp(q.look.x - q.x, q.look.y - q.y) < 9) { q.look = this._node(q, L); q.pathN = -1e9; } this._follow(q, q.look, v);
    }
    _node(q, L) { const h = Math.atan2(L.vy, L.vx); let best = null; for (const p of this.city.nodes) { const d = hyp(p.x - L.x, p.y - L.y), own = hyp(p.x - q.x, p.y - q.y); if (d < 25 || d > 130 || own < 20) continue; const s = Math.abs(wrap(Math.atan2(p.y - L.y, p.x - L.x) - h)) * 30 + own * .25 + this.rng() * 60 + this.crews.reduce((a, o) => a + (o !== q && o.look && hyp(o.look.x - p.x, o.look.y - p.y) < 30 ? 60 : 0), 0); if (!best || s < best.s) best = { s, p }; } return best ? { x: best.p.x, y: best.p.y } : { x: L.x, y: L.y }; }
    _leave(q) { const c = this.car; if (!q.look || q.lookN !== 'calm') { q.lookN = 'calm'; let b = null; for (const p of this.city.nodes) { const s = hyp(p.x - c.x, p.y - c.y) - hyp(p.x - q.x, p.y - q.y) * .7 + this.rng() * 40; if (!b || s > b.s) b = { s, p }; } q.look = b.p; q.pathN = -1e9; } this._follow(q, q.look, 15); }

    _follow(q, to, top) {
      const T = this.city; if (q.direct) { q.direct = false; q.pathN = -1e9; } if (this.n - q.pathN > 70 || !q.path.length) { q.path = T.route(q, to); q.pathN = this.n + q.id % 7; } else if (q.path.length === 1) { q.path[0].x = to.x; q.path[0].y = to.y; }
      const p = q.path; const past = () => { const a = p[0].x - q.x, b = p[0].y - q.y, d = hyp(a, b); return d < 5 || d < 16 && a * (p[1].x - p[0].x) + b * (p[1].y - p[0].y) < 0 && T.clear(q.x, q.y, p[1].x, p[1].y, 1.1); }; while (p.length > 1 && (past() || (this.n + q.id) % 5 === 0 && hyp(p[1].x - q.x, p[1].y - q.y) < 75 && T.clear(q.x, q.y, p[1].x, p[1].y, 1.9))) p.shift();
      q.tx = p[0].x; q.ty = p[0].y; q.want = top; const d = hyp(q.tx - q.x, q.ty - q.y);
      if (p.length > 1) { const a = Math.abs(wrap(Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x) - Math.atan2(q.ty - q.y, q.tx - q.x))), vc = a < .25 ? top : lerp(22, C.police.corner, clamp(a / 1.5, 0, 1)); q.want = Math.min(top, Math.sqrt(vc * vc + 2 * 8 * Math.max(0, d - 5))); }
    }

    // ---------- «носорог» ----------
    _heavy(q, d, dt) {
      const c = this.car, v = c.speed, T = this.city, set = m => { q.mode = m; q.mt = 0; }; q.mt = (q.mt || 0) + dt; q.turnK = 1; const bx = q.x - c.x, by = q.y - c.y, face = d > .1 ? (c.vx * bx + c.vy * by) / d : 0, tti = d / Math.max(8, R0.speed + face);
      const open = () => q.sees && T.clear(q.x, q.y, c.x, c.y, 1.5);
      if (q.mode === 'roam' || q.mode === 'cool') {
        if (q.mode === 'cool' && q.mt > R0.cool) set('roam');
        if (q.mode === 'roam' && (this.n + q.id) % 12 === 0 && face > 6 && tti >= R0.warn && open()) { const s = this._street(lerp(c.x, q.x, .3), lerp(c.y, q.y, .3)); if (s[0] !== 'b' && !this.strips.some(k => k.street === s)) { q.street = s; q.locked = false; q.pass = false; q.hitN = 0; q.min = 1e9; set('aim'); return; } }
        // ждём на встречном курсе: к игроку вплотную не лезем
        if (q.sees && d < 55) { q.look = null; this._leave(q); q.want = R0.roam; } else { const L = this.last, h = Math.atan2(L.vy, L.vx); this._follow(q, d > 90 ? { x: clamp(L.x + Math.cos(h) * 60, T.lim.x0 + 8, T.lim.x1 - 8), y: clamp(L.y + Math.sin(h) * 60, T.lim.y0 + 8, T.lim.y1 - 8) } : L, R0.roam); } return;
      }
      if (q.mode === 'aim') { q.tx = c.x; q.ty = c.y; q.want = 5; if (!open() || face < 0 && q.mt > .4) return set('cool'); if (tti <= R0.go) set('charge'); return; }
      if (q.mode === 'charge') {
        const s = Math.cos(q.course), z = Math.sin(q.course), near = -(bx * s + by * z), qv = hyp(q.vx, q.vy), close = (q.vx * -bx + q.vy * -by) / (d || 1) + face, t = near / Math.max(6, close); q.want = R0.speed; q.min = Math.min(q.min, d);
        if (!q.locked) { q.course = q.h; const k = clamp(t, 0, 2.4), ax = c.x + c.vx * k, ay = c.y + c.vy * k; q.tx = ax; q.ty = ay; q.turnK = R0.turn; if (t <= R0.lock) { q.locked = true; q.course = q.h; q.lockN = this.n; } else if (q.mt > 5 || !q.sees && q.mt > 1.5) return set('turn'); }
        else { q.tx = q.x + s * 20; q.ty = q.y + z * 20; q.straight = true; if (near < -3 && !q.pass) { q.pass = true; if (!q.hitN && q.min < R0.near && !this.over) this._pay(R0.points, 'Ушёл от «носорога»'); } if (q.pass && near < -9 || this.n - q.lockN > 200 || T.ray(q.x, q.y, q.course, 24) < 13) { q.straight = false; q.locked = false; set('turn'); } }
        return;
      }
      if (q.mode === 'turn') { this._follow(q, this.last, 9); if (q.mt > 4.5 || q.mt > 1 && Math.abs(wrap(Math.atan2(c.y - q.y, c.x - q.x) - q.h)) < .5) set('cool'); }
    }
    // Угроза пройдена: очки начисляются на этом же шаге, если он чистый.
    _pay(points, text) { this.due = (this.due || []).concat({ points, text, n: this.n }); }

    // ---------- движение экипажа ----------
    _integrate(q, dt) {
      const P = C.police, cs = Math.cos(q.h), s = Math.sin(q.h); let u = q.vx * cs + q.vy * s, w = -q.vx * s + q.vy * cs; const off = q.free > 0 || q.want === null;
      if (q.want === null) { const f = q.mode === 'parked' ? 9 : 5; u -= Math.sign(u) * Math.min(Math.abs(u), f * dt); w *= Math.exp(-dt * 4); q.r *= Math.exp(-dt * 3); q.brake = true; }
      else {
        let dh = wrap(Math.atan2(q.ty - q.y, q.tx - q.x) - q.h), want = q.want; if (q.straight) dh = 0;
        if (q.back > 0) { q.back -= dt; want = -6; dh = -dh; } else if (Math.abs(dh) > .55) want = Math.min(want, Math.max(5, lerp(want, 7, clamp((Math.abs(dh) - .55) / 1.1, 0, 1))));
        if (q.back <= 0 && !q.straight) {
          // скорость, на которой дуга к цели ещё проходится, и запас до стены по ходу
          const reach = clamp(hyp(q.tx - q.x, q.ty - q.y), 6, 70), v = hyp(q.vx, q.vy); want = Math.min(want, Math.max(7, Math.sqrt(this.side * reach / (2 * Math.max(.05, Math.sin(Math.min(Math.abs(dh), 1.5)))))));
          if ((this.n + q.id) % 4 === 0) q.front = v > 6 ? this.city.ray(q.x, q.y, Math.atan2(q.vy, q.vx), 60) : 60; if (q.front < 58) want = Math.min(want, 7 + Math.sqrt(2 * 7 * Math.max(0, q.front - 7)));
        }
        // не въезжать в соседа по погоне
        if (q.back <= 0 && !q.straight) for (const o of this.crews) { if (o === q) continue; const dx = o.x - q.x, dy = o.y - q.y, f = dx * cs + dy * s, l = -dx * s + dy * cs; if (f > 0 && f < 6 + u * .45 && Math.abs(l) < 2.4) { want = Math.min(want, Math.max(q.out ? 0 : 3, o.vx * cs + o.vy * s + (f - 6.5) * .9)); dh -= Math.sign(l || q.slot) * .16; } }
        const acc = q.heavy ? R0.accel : this.accel, k = off ? .25 : 1; q.brake = want < u - 1; u += clamp((want - u) * 5, -P.brake, u > 24 ? acc * .72 : acc) * k * dt;
        const max = Math.min(Math.abs(u) / P.radius, this.side / Math.max(3, Math.abs(u))) * (q.heavy && q.mode === 'charge' ? q.turnK * .5 : 1), to = q.straight ? wrap(q.course - q.h) * 6 : clamp(dh * 4.2, -max, max) * (u < -.5 ? -1 : 1); q.r += (to - q.r) * (1 - Math.exp(-dt * (off ? 2 : 11))); w *= Math.exp(-dt * (off ? 1.6 : 6));
        const v = Math.abs(u); if (q.back <= 0 && Math.abs(want) > 4 && v < 3) { if ((q.stuck += dt) > .8) { q.back = .9 + (q.id % 3) * .2; q.stuck = 0; } } else q.stuck = Math.max(0, q.stuck - dt * 2);
      }
      q.vx = u * cs - w * s; q.vy = u * s + w * cs; q.r = clamp(q.r, -5, 5); q.h = q.straight ? q.course : wrap(q.h + q.r * dt); q.x += q.vx * dt; q.y += q.vy * dt;
    }
    _walls(q) {
      const r = 4; for (const b of this.city.near(q.x - r, q.y - r, q.x + r, q.y + r)) { const c = DR.contact.sweep(q, 0, 0, b.body); if (!c) continue; q.x += c.nx * (c.depth + .004); q.y += c.ny * (c.depth + .004); const vn = -(q.vx * c.nx + q.vy * c.ny); if (vn <= 0) continue; const [x, y] = DR.contact.point(q, b.body, c.nx, c.ny); DR.contact.impulse(q, b.body, c.nx, c.ny, x, y, .08, .2); if (vn > 8) this._hurt(q, vn * .7); }
    }
    _pairs() {
      const L = this.crews; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j]; if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 9) continue; const c = DR.contact.sweep(a, 0, 0, b); if (!c) continue; const k = b.mass / (a.mass + b.mass), p = c.depth + .004; a.x += c.nx * p * k; a.y += c.ny * p * k; b.x -= c.nx * p * (1 - k); b.y -= c.ny * p * (1 - k); const vn = -((a.vx - b.vx) * c.nx + (a.vy - b.vy) * c.ny); if (vn <= .2) continue; const [x, y] = DR.contact.point(a, b, c.nx, c.ny); DR.contact.impulse(a, b, c.nx, c.ny, x, y); if (vn > 4) { this._hurt(a, vn * k); this._hurt(b, vn * (1 - k)); a.free = Math.max(a.free, .25); b.free = Math.max(b.free, .25); } }
    }
    _loose(dt) { // барьеры и шипы
      const c = this.car;
      for (const b of this.blocks) { b.t += dt; for (const p of b.parts) if (p.kind === 'barrier') { p.px = p.x; p.py = p.y; p.ph = p.h; if (!p.vx && !p.vy && !p.r) continue; const f = Math.exp(-dt * 2.6); p.vx *= f; p.vy *= f; p.r *= f; p.x += p.vx * dt; p.y += p.vy * dt; p.h = wrap(p.h + p.r * dt); if (hyp(p.vx, p.vy) < .1) p.vx = p.vy = p.r = 0; } if ((b.done || b.t > B.wait) && hyp(b.x - c.x, b.y - c.y) > 90 && !this.city.sees(b.x, b.y, c.x, c.y)) b.gone = true; }
      for (const s of this.strips) { s.t += dt; if (s.used && s.t > s.usedT + 1.5 || (s.t > S0.wait || s.side < 0 && s.t > s.passT + 3) && hyp(s.x - c.x, s.y - c.y) > 60) s.gone = true; }
      if (this.blocks.some(b => b.gone)) this.blocks = this.blocks.filter(b => !b.gone); if (this.strips.some(s => s.gone)) this.strips = this.strips.filter(s => !s.gone);
    }
    _hurt(q, loss) {
      const k = loss / q.body.strength; q.dmg = Math.max(q.dmg, k); if (q.out || k < 3) return; q.hurt += k; if (k < C.out.loss && q.hurt < C.out.total) return;
      q.out = this.n; q.mode = q.mode === 'parked' ? 'parked' : 'drive'; q.locked = q.straight = false; q.free = 9; if (this.state2 === 'chase') this.active += C.out.bonus; this.spawnT = Math.max(this.spawnT, C.spawn.again); const c = this.car; this.emit('crash', { id: q.id, v: loss, dist: hyp(q.x - c.x, q.y - c.y), rel: 0 });
    }

    obstacles() {
      const c = this.car, r = 7 + c.speed * .02, out = this.city.near(c.x - r, c.y - r, c.x + r, c.y + r).map(b => b.body);
      for (const q of this.crews) if (Math.abs(q.x - c.x) + Math.abs(q.y - c.y) < 16) out.push(q); for (const b of this.blocks) if (Math.abs(b.x - c.x) + Math.abs(b.y - c.y) < 50) for (const p of b.parts) if (p.kind === 'barrier') out.push(p); return out;
    }
    onHit(o, hit) {
      this.lastLoss = hit.loss; for (const b of this.blocks) if (b.parts.includes(o)) b.dirty = true; if (o.kind !== 'crew') return; const c = this.car;
      const front = (o.x - c.x) * Math.cos(c.h) + (o.y - c.y) * Math.sin(c.h) > c.hl * .8 ? c.body.front : 1, share = c.mass / (c.mass + o.mass); // удар передком тяжёлой машины ломает сильнее
      o.hitN = this.n; o.free = Math.max(o.free, clamp(hit.closing / 14, .15, .9)); o.ram = 0; this._hurt(o, hit.closing * share * front);
    }

    // ---------- правила ----------
    maneuvers() { for (const e of this.due || []) this.series.add(this.n, e.points, e.text); this.due = null; }
    rules(dt) {
      const c = this.car, A = C.arrest, S = C.see, n = this.n, chase = this.state2 === 'chase'; if (this.due && n - this.due[0].n > 1) this.due = null;
      // прорыв блокпоста: пересечь его линию и ещё четверть секунды ничего не задеть
      for (const b of this.blocks) { if (b.done) continue; const s = b.v ? c.y - b.s : c.x - b.s, l = b.v ? c.x : c.y, side = Math.sign(s); if (b.side && side && side !== b.side && Math.abs(s) < 6 && l > b.lo && l < b.hi && c.speed > B.speed) b.passN = n; b.side = side; if (b.passN && b.dirty) b.done = true; else if (b.passN && n - b.passN >= 30) { b.done = true; if (this.scoring) this.series.add(n, B.points, 'Прорыв блокпоста'); } }
      for (const s of this.strips) { const d = s.v ? c.y - s.s : c.x - s.s, side = Math.sign(d); if (!s.used && Math.abs(d) < 6 && DR.contact.sweep({ x: c.x, y: c.y, h: c.h, hl: 1.7, hw: .85 }, 0, 0, s)) { s.used = true; s.usedT = s.t; this.spiked = S0.time; c.gripK = S0.grip; c.driveK = S0.drive; this.emit('spikes', {}); } if (s.first === undefined && side) s.first = side; if (s.side >= 0 && side && side !== s.first) { s.side = -1; s.passT = s.t; } }
      if (this.state2 !== 'calm') this.survival += dt;
      if (chase) {
        this.active += dt; const lost = (n - this.sawN) / 120; if (lost >= S.lost && this._nearest() > S.far) { this.state2 = 'search'; this.searchT = 0; this.searchN = n; for (const q of this.crews) if (q.heavy && q.mode !== 'roam') { q.mode = 'cool'; q.mt = 0; q.straight = q.locked = false; } }
        const stop = c.speed < A.speed && this.crews.some(q => !q.out && hyp(q.x - c.x, q.y - c.y) < 11 && DR.contact.gap(c, q) <= A.near);
        if (stop) { this.arrestT += dt; this.outT = 0; } else if (this.arrestT && (this.outT += dt) > A.grace) this.arrestT = 0;
        if (this.arrestT >= A.time) this.end('arrest', .9);
      } else {
        this.arrestT = 0;
        if (this.state2 === 'search') { if (this.sawN === n) this.state2 = 'chase'; else if ((this.searchT += dt) >= C.search.time) { this.state2 = 'calm'; this.escapes++; this.series.add(n, C.escape, 'Отрыв'); } }
        else if (!this.choice && !this.series.open) this.choice = true;
      }
      if (n % 12 === 0 && this.state2 !== 'calm') this._sirens();
    }
    _nearest() { let d = Infinity; for (const q of this.crews) if (!q.out) d = Math.min(d, hyp(q.x - this.car.x, q.y - this.car.y)); return d; }
    // Для будущих сирен: расстояние и скорость сближения двух ближайших экипажей.
    _sirens() { const c = this.car; this.crews.filter(q => !q.out).map(q => { const dx = q.x - c.x, dy = q.y - c.y, d = hyp(dx, dy) || 1; return { id: q.id, dist: d, rel: -((q.vx - c.vx) * dx + (q.vy - c.vy) * dy) / d, side: Math.sign(dx) || 1 }; }).sort((a, b) => a.dist - b.dist).slice(0, 2).forEach(e => this.emit('siren', e)); }
    // Предупреждения для табло: что впереди и где.
    get warns() {
      const c = this.car, out = []; for (const q of this.crews) if (q.heavy && !q.out && (q.mode === 'aim' || q.mode === 'charge' && !q.pass)) out.push({ kind: 'rhino', x: q.x, y: q.y, hot: q.mode === 'charge' });
      const ahead = o => hyp(o.x - c.x, o.y - c.y) < 150 && (o.x - c.x) * c.vx + (o.y - c.y) * c.vy > 0; for (const s of this.strips) if (!s.used && ahead(s)) out.push({ kind: 'spikes', x: s.x, y: s.y, gate: s.v ? { x: s.free, y: s.y } : { x: s.x, y: s.free } }); for (const b of this.blocks) if (!b.done && !b.passN && ahead(b)) out.push({ kind: 'block', x: b.x, y: b.y, gate: b.v ? { x: b.free, y: b.y } : { x: b.x, y: b.free } }); return out;
    }

    // Выбор после отрыва.
    next() {
      const L = Math.min(4, this.level); this.active = Math.max(this.active, C.levels[L].at); this.wave++; this.choice = false; this.state2 = 'chase'; this.sawN = this.n; this.radioN = this.n + C.see.radio * 120; this._remember(); this.spawnT = 0; this.spikeT = 8; this.strips.length = 0;
      const c = this.car; this.crews = this.crews.filter(q => hyp(q.x - c.x, q.y - c.y) < 100 || this.city.sees(q.x, q.y, c.x, c.y)); for (const q of this.crews) { q.look = null; q.pathN = -1e9; }
    }
    finish() { this.choice = false; this.end('escape', .1); }
    step() { const r = super.step(); if (r) { this.run.time = this.survival; this.run.extra = [['Розыск', '★'.repeat(this.level) + '☆'.repeat(5 - this.level)], ['Отрывов', String(this.escapes)]]; } return r; }
    info() { const t = Math.floor(this.survival); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
