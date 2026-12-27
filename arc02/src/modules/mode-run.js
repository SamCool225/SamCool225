// Основа режимов со счётчиком серии. Заезд подключается к миру как arena: мир отдаёт ему шаг,
// заезд ведёт машину, препятствия, удары, дрифт и счёт. Наружу смотрит как испытание:
// state, elapsed, step(), abort(), run. Случайность только из rng с зерном заезда.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {}), M = DR.MODES, { clamp, wrap, lerp, deg } = DR.util;
  const STEP = 1 / 120, MASS_WALL = Infinity;

  // Перевод реального времени в шаги физики. Одинаков для 30, 60 и 120 кадров в секунду.
  DR.Clock = class {
    constructor() { this.acc = 0; }
    get alpha() { return clamp(this.acc / STEP, 0, 1); }
    reset() { this.acc = 0; }
    // fn возвращает true, чтобы остановиться и забыть остаток.
    advance(dt, fn) { this.acc += dt; let n = 0; while (this.acc >= STEP - 1e-9) { this.acc = Math.max(0, this.acc - STEP); n++; if (fn() === true) { this.acc = 0; break; } } return n; }
  };

  // Замер плавности за заезд: корзины по 0,1 мс, поэтому 5 минут не занимают память.
  DR.FrameMeter = class {
    constructor() { this.bins = new Uint32Array(2001); this.reset(); }
    reset() { this.bins.fill(0); this.n = 0; this.worst = 0; this.cars = 0; this.mem = 0; }
    add(ms, cars = 0) { this.bins[Math.min(2000, Math.round(ms * 10))]++; this.n++; if (ms > this.worst) this.worst = ms; if (cars > this.cars) this.cars = cars; if (this.n % 60 === 0) { const p = G.performance && G.performance.memory; if (p) this.mem = Math.max(this.mem, p.usedJSHeapSize / 1048576); } }
    at(q) { if (!this.n) return 0; let k = Math.ceil(this.n * q), i = 0; for (; i < 2000; i++) if ((k -= this.bins[i]) <= 0) break; return i / 10; }
    get median() { return this.at(.5); }
    get p95() { return this.at(.95); }
    get text() { return `${this.median.toFixed(1)} / ${this.p95.toFixed(1)} / ${Math.round(this.worst)} мс`; }
  };

  DR.ModeRun = class {
    constructor(world, def, { engine = '', build = '', seed } = {}) {
      this.world = world; this.def = def; this.state = 'running';
      this.seed = seed === undefined ? (Math.random() * 4294967296) >>> 0 : seed; this.rng = DR.rng(this.seed);
      this.series = new DR.Series(); this.debris = new DR.Debris();
      this.n = 0; this.dist = 0; this.hits = 0; this.over = null; this.sparks = [];
      this.touch = new Map(); this.rub = -1e9; this.wall = { n: -1e9, nx: 0, ny: 0 };
      this.stun = 0; this.kick = 0;
      this.drift = { steps: 0, off: 0, next: 0, counted: -1e9, total: 0, on: false, donut: false, turn: 0, course: null, ax: 0, ay: 0 };
      this.run = { ch: def.id, engine, build, score: 0, dist: 0, time: 0, best: 0, reason: null, hits: 0, actions: 0, paid: false };
    }
    get car() { return this.world.car; }
    get cfg() { return this.world.cfg; }
    get elapsed() { return this.n * STEP; }
    get scoring() { return true; }    // false — новых очков сейчас нет
    get blocksDrive() { return false; }
    get wrecked() { return !!this.over && this.over.reason === 'wreck'; }

    attach(spawn) {
      const w = this.world; w.arena = this; w.resetCar(spawn);
      Object.assign(w.car, { hl: 2.2, hw: .92, mass: w.cfg.mass, body: Object.assign({}, M.hit.body, w.cfg.body) });
    }
    detach() { if (this.world.arena === this) { this.world.arena = null; this.car.gripK = this.car.driveK = 1; } }
    abort() { if (this.state !== 'done') this.state = 'aborted'; this.detach(); }

    // --- точки расширения режима ---
    aim(inp) { return inp; }          // направление руля
    move() {}                         // шаг чужих машин, до проверки ударов
    obstacles() { return []; }        // { id, x, y, h, hl, hw, vx, vy, r, mass, kind, px, py }
    onHit() {}                        // удар об чужой объект: (объект, данные)
    maneuvers() {}                    // очки за манёвры, только на чистом шаге
    rules() {}                        // правила режима, каждый шаг до конца заезда
    progress() { return this.car.u / Math.max(this.car.speed, 1e-3); } // доля скорости вперёд
    travel(dt) { return this.car.speed * dt; }

    emit(type, data) { this.world.events.push(Object.assign({ type, t: this.world.time }, data)); }

    // --- шаг ---
    tick(dt, inp) {
      this.n++;
      const n = this.n, S = this.series, car = this.car, w = this.world;
      S.begin(n);                                             // 1. серия, дожившая до 3,000 с
      if (this.over) this._coast(dt); else { inp = this._steer(inp, dt); w._drive(dt, inp); }
      this.move(dt);
      const hit = this._contacts(dt);                         // 2. удары
      if (!this.over) {
        this.dist += this.travel(dt);
        if (this.cfg.handling === 'arcade') { const near = n - this.wall.n < 30; w._unstick(dt, inp, near ? this.wall.nx : 0, near ? this.wall.ny : 0); }
        if (hit) this._consequence(hit);
      }
      if (!this.over && !hit && this.scoring && n - this.rub > M.series.rubRelease) { // 3. манёвры
        this.driftStep(n, wrap(Math.atan2(car.vy, car.vx) - car.h), car.speed, this.progress(), car.x, car.y, Math.atan2(car.vy, car.vx));
        this.maneuvers(dt);
      } else this._driftOff();
      if (!this.over) this.rules(dt);
      if (this.wrecked) this.debris.step(dt);
    }
    // Вызывается после шага мира. 'finish' возвращается ровно один раз.
    step() {
      if (this.state !== 'running' || !this.over || this.n - this.over.step < Math.round(this.over.delay * 120)) return null;
      const S = this.series, r = this.run; this.state = 'done';
      Object.assign(r, { score: S.banked, dist: this.dist, time: this.over.step * STEP, best: S.best, reason: this.over.reason, hits: this.hits, actions: S.actions });
      return 'finish';
    }
    // Единственный вход для любого окончания: первое событие побеждает.
    end(reason, delay = .5) {
      if (this.over) return false;
      this.over = { reason, delay, step: this.n }; this._driftOff();
      if (reason === 'quit') this.series.drop(); else if (reason === 'arrest') this.series.hit(this.n);
      return true;
    }

    _steer(inp, dt) {
      const car = this.car; let r = this.aim(Object.assign({}, inp));
      if (this.stun > 0) {
        // после толчка руль слабее: направление частично остаётся прежним
        const k = clamp(this.stun / .3, 0, 1) * .75; this.stun -= dt;
        if (r.hasDir && car.speed > 2) { const c = Math.atan2(car.vy, car.vx), to = r.turn !== undefined ? c + r.turn * .86 : Math.atan2(r.dirY, r.dirX), a = c + wrap(to - c) * (1 - k); r = Object.assign({}, r, { turn: undefined, dirX: Math.cos(a), dirY: Math.sin(a) }); }
      }
      if (this.kick) { car.h = wrap(car.h + this.kick * dt); this.kick *= Math.exp(-dt / .16); if (Math.abs(this.kick) < .02) this.kick = 0; }
      return r;
    }
    // Разбитая машина: мотор глохнет до холостых, кузов скользит и крутится.
    _coast(dt) {
      const car = this.car, c = this.cfg, v = Math.hypot(car.vx, car.vy), k = v > 0 ? Math.max(0, v - M.hit.wreckDrag * (this.wrecked ? 1 : .7) * dt) / v : 0;
      car.px = car.x; car.py = car.y; car.ph = car.h; car.pst = car.steer;
      car.vx *= k; car.vy *= k; car.r *= Math.exp(-dt * 1.6); car.x += car.vx * dt; car.y += car.vy * dt; car.h = wrap(car.h + car.r * dt);
      const cs = Math.cos(car.h), s = Math.sin(car.h); car.u = car.vx * cs + car.vy * s; car.w = -car.vx * s + car.vy * cs; car.speed = v * k; car.beta = 0; car.slipVel = 0; car.skidF = 0; car.skidR = this.wrecked ? clamp(v / 12, 0, .8) : 0;
      car.pt.pre(dt, 0, true, 0, c); car.pt.post(dt, 0, false, c); car.boost.update(dt, 0, car.pt.rpm, car.pt.load, c); this.world._exhaust(dt);
    }

    // --- удары ---
    _contacts(dt) {
      const car = this.car, C = DR.contact; let worst = null;
      const from = { x: car.px, y: car.py, h: car.h, hl: car.hl, hw: car.hw };
      for (const o of this.obstacles()) {
        const ox = o.px === undefined ? o.x : o.px, oy = o.py === undefined ? o.y : o.py, dx = car.x - car.px - (o.x - ox), dy = car.y - car.py - (o.y - oy);
        const c = C.sweep(from, dx, dy, { x: ox, y: oy, h: o.h, hl: o.hl, hw: o.hw });
        if (!c) continue;
        const { nx, ny } = c, s = C.severity(car, o, nx, ny), into = -(dx * nx + dy * ny);
        const push = Math.max(0, c.t > 0 ? into * (1 - c.t) + .003 : c.depth + into + .003), fixed = o.mass === MASS_WALL, share = fixed ? 1 : o.mass / (o.mass + car.mass);
        car.x += nx * push * share; car.y += ny * push * share; if (!fixed) { o.x -= nx * push * (1 - share); o.y -= ny * push * (1 - share); }
        const last = this.touch.get(o.id), fresh = last === undefined || this.n - last > M.series.rubRelease; this.touch.set(o.id, this.n); this.rub = this.n;
        const [px, py] = C.point(car, o, nx, ny); C.impulse(car, o, nx, ny, px, py);
        if (nx * Math.cos(car.h) + ny * Math.sin(car.h) < -.3) this.wall = { n: this.n, nx, ny };
        const hit = Object.assign(s, { o, nx, ny, x: px, y: py, fresh });
        if (fresh || s.closing > 1.5) this.onHit(o, hit);
        if ((fresh || s.kind === 'wreck') && (!worst || hit.loss > worst.loss)) worst = hit;
      }
      return worst;
    }
    _consequence(hit) {
      const H = M.hit, S = this.series, car = this.car, k = clamp((hit.loss - H.light) / (H.wreck - H.light), 0, 1), side = Math.sign(car.r) || 1;
      if (hit.fresh) { this.hits++; S.hit(this.n); }
      this.sparks.push({ x: hit.x, y: hit.y, nx: hit.nx, ny: hit.ny, vx: car.vx, vy: car.vy, a: clamp(hit.closing / 18, .15, 1), n: this.n });
      this.emit('impact', { v: Math.max(1, hit.closing * (hit.o.mass < 60 ? .3 : 1)), kind: hit.o.kind === 'cone' ? 'cone' : 'wall' });
      if (hit.kind === 'wreck') {
        this.debris.burst(car, hit, this.rng); car.r = clamp(car.r + side * 2.5, -6, 6);
        this.emit('crash', { v: hit.closing, dist: 0, rel: hit.closing }); this.end('wreck', H.endDelay);
      } else if (hit.kind === 'push') { this.stun = lerp(H.stun[0], H.stun[1], k); this.kick = side * H.yaw * (.35 + .65 * k); }
      else if (hit.o.mass >= 60) this.kick = side * .25;
      car.r = clamp(car.r, -6, 6);
    }

    // --- дрифт ---
    _driftOff() { const d = this.drift; d.steps = d.off = d.next = 0; d.on = d.donut = false; d.turn = 0; d.course = null; }
    // phi — угол между скоростью и кузовом, forward — доля движения вперёд, course — курс траектории.
    driftStep(n, phi, speed, forward, x, y, course) {
      const d = this.drift, D = M.drift, a = Math.abs(phi) * 180 / Math.PI;
      const ok = speed >= D.speed && forward > D.forward && a <= D.max && a >= (d.steps ? D.exit : D.enter);
      if (!ok) { if (d.steps && ++d.off > D.grace) this._driftOff(); return; }
      if (d.course === null) { d.course = course; d.ax = x; d.ay = y; d.turn = 0; }
      const far = Math.hypot(x - d.ax, y - d.ay); d.turn += wrap(course - d.course); d.course = course;
      if (far > D.donutReset) { d.ax = x; d.ay = y; d.turn = 0; d.donut = false; }
      else if (Math.abs(d.turn) > deg(D.donutTurn)) { d.donut = far < D.donutRadius; if (!d.donut) { d.ax = x; d.ay = y; d.turn = 0; } }
      d.off = 0; d.steps++;
      if (d.donut || d.steps < D.confirm || d.steps < d.next) return;
      if (!d.on) { d.on = true; d.total = 0; }
      d.next = d.steps + D.tick; const count = n - d.counted >= D.countEvery || !this.series.count;
      if (this.series.add(n, D.points, 'Дрифт', { count })) { d.total += D.points; this.series.note.points = d.total; if (count) d.counted = n; }
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
