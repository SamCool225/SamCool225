// Картинка «Погони»: ночной город сверху. Использует камеру, дым и машину общего рендера.
// Земля рисуется кусками 40 м в кэш, дома вытягиваются от центра кадра и дают объём.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {}), C = DR.MODES.chase, { clamp, lerp, wrap } = DR.util, PI = Math.PI, TAU = PI * 2;
  const SIDE = 40, PX = 12.8, TILE = SIDE * PX, KEEP = 26, LEAN = .0068, hyp = Math.hypot;
  const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
  const glow = (r, g, b) => canvas(64, 64, x => { const q = x.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, `rgba(${r},${g},${b},.95)`); q.addColorStop(.25, `rgba(${r},${g},${b},.45)`); q.addColorStop(1, `rgba(${r},${g},${b},0)`); x.fillStyle = q; x.fillRect(0, 0, 64, 64); });
  const rr = (x, X, Y, w, h, r) => { x.beginPath(); x.roundRect ? x.roundRect(X, Y, w, h, r) : x.rect(X, Y, w, h); };

  // Машины полиции: заранее нарисованный вид сверху, нос вправо, 40 точек на метр.
  function sprite(heavy) {
    const P = heavy ? C.rhino : C.police, k = 40, L = P.hl * 2, W = P.hw * 2, m = .3; return canvas((L + m * 2) * k, (W + m * 2) * k, x => {
      x.scale(k, k); x.translate(L / 2 + m, W / 2 + m); x.fillStyle = 'rgba(0,0,0,.42)'; rr(x, -L / 2 + .12, -W / 2 + .14, L, W, .4); x.fill();
      x.fillStyle = '#0a0b0d'; for (const a of [L * .3, -L * .3]) for (const b of [1, -1]) x.fillRect(a - .36, b * (W / 2 - .06) - .14, .72, .28);
      x.fillStyle = heavy ? '#15181e' : '#eef1f5'; rr(x, -L / 2, -W / 2, L, W, heavy ? .3 : .42); x.fill(); x.strokeStyle = 'rgba(0,0,0,.4)'; x.lineWidth = .05; x.stroke();
      if (heavy) { x.fillStyle = '#2a2f39'; rr(x, L / 2 - 1.55, -W / 2 + .16, 1.35, W - .32, .15); x.fill(); x.fillStyle = '#9aa3b0'; rr(x, L / 2 - .12, -W / 2 + .08, .26, W - .16, .08); x.fill(); for (const b of [-.5, 0, .5]) x.fillRect(L / 2 - .35, b - .05, .4, .1); x.fillStyle = '#ffb020'; for (let i = 0; i < 4; i++) x.fillRect(L / 2 - 1.8, -W / 2 + .3 + i * .5, .1, .3); }
      else { x.fillStyle = '#1b3f8f'; x.fillRect(-L / 2 + .3, -W / 2 + .02, L - .7, .2); x.fillRect(-L / 2 + .3, W / 2 - .22, L - .7, .2); x.fillStyle = '#17305f'; rr(x, L / 2 - 1.35, -.42, 1.2, .84, .12); x.fill(); }
      x.fillStyle = '#10161f'; rr(x, L * .1, -W / 2 + .18, .72, W - .36, .2); x.fill(); rr(x, -L / 2 + .55, -W / 2 + .24, .5, W - .48, .14); x.fill(); x.fillStyle = heavy ? '#1f242c' : '#dfe4ea'; rr(x, -L / 2 + 1.05, -W / 2 + .2, L * .6 - 1.05 + .0, W - .4, .16); x.fill();
      x.fillStyle = '#fff6cf'; for (const b of [1, -1]) x.fillRect(L / 2 - .2, b * (W / 2 - .32) - .17, .16, .34); x.fillStyle = '#8f1512'; for (const b of [1, -1]) x.fillRect(-L / 2 + .02, b * (W / 2 - .32) - .18, .12, .36);
      x.fillStyle = '#0b0d11'; rr(x, -.28, -W / 2 + .26, .34, W - .52, .08); x.fill();
    });
  }

  DR.CityView = class {
    constructor(app) { this.app = app; this.city = null; this.tiles = new Map(); this.t = 0; }
    open(run) {
      this.run = run; if (!this.city) { this.city = DR.city(); this._assets(); } this.tiles.clear(); this.fx = []; this.trail = new Map(); this.t = 0; const r = this.app.render; r.skin = this; r.smoke.length = 0; r.clearSkids();
    }
    close() { this.run = null; this.tiles.clear(); if (this.app.render.skin === this) { this.app.render.skin = null; this.app.render.smoke.length = 0; this.app.render.clearSkids(); } }
    _assets() {
      this.red = glow(255, 40, 40); this.blue = glow(60, 120, 255); this.warm = glow(255, 206, 130); this.white = glow(255, 255, 255); this.pol = sprite(false); this.suv = sprite(true);
      this.noise = canvas(256, 256, x => { for (let i = 0; i < 5200; i++) { const v = hash(i) > .5 ? 255 : 0; x.fillStyle = `rgba(${v},${v},${v},${.02 + hash(i + .3) * .045})`; x.fillRect(hash(i + .1) * 256, hash(i + .7) * 256, 1 + hash(i + .5) * 2, 1 + hash(i + .9) * 2); } });
      this.beam = canvas(256, 128, (x, w, h) => { const g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(255,246,214,.62)'); g.addColorStop(.35, 'rgba(255,242,204,.24)'); g.addColorStop(1, 'rgba(255,240,200,0)'); x.filter = 'blur(5px)'; x.fillStyle = g; x.beginPath(); x.moveTo(6, h * .42); x.lineTo(w, 12); x.lineTo(w, h - 12); x.lineTo(6, h * .58); x.fill(); });
      const c = this.city, L = c.lim, s = this.mapK = 2 * 92 / (L.x1 - L.x0); this.map = canvas(184, 184, x => { x.fillStyle = 'rgba(12,15,22,.86)'; x.fillRect(0, 0, 184, 184); x.lineCap = 'round'; x.strokeStyle = '#59647a'; for (const e of c.edges) { const a = c.nodes[e.a], b = c.nodes[e.b]; x.lineWidth = Math.max(3, e.w * s * .85); x.beginPath(); x.moveTo((a.x - L.x0) * s, (a.y - L.y0) * s); x.lineTo((b.x - L.x0) * s, (b.y - L.y0) * s); x.stroke(); } });
    }

    // ---------- земля ----------
    _tile(i, j) {
      const c = this.city, X = i * SIDE, Y = j * SIDE, W = c.walk; const cv = canvas(TILE, TILE, x => {
        x.scale(PX, PX); x.translate(-X, -Y); x.fillStyle = '#343844'; x.fillRect(X, Y, SIDE, SIDE); const hits = (a, b, d, e) => a < X + SIDE && d > X && b < Y + SIDE && e > Y;
        for (const y of c.yards) if (hits(y.x0, y.y0, y.x1, y.y1)) {
          if (y.kind === 'plaza') { const cx = (y.x0 + y.x1) / 2, cy = (y.y0 + y.y1) / 2; x.fillStyle = '#3f4352'; x.fillRect(y.x0, y.y0, y.x1 - y.x0, y.y1 - y.y0); x.strokeStyle = 'rgba(210,190,150,.2)'; x.lineWidth = .35; for (let r = 14; r < 46; r += 5) { x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.stroke(); } }
          else { x.fillStyle = '#2f333e'; x.fillRect(y.x0, y.y0, y.x1 - y.x0, y.y1 - y.y0); x.strokeStyle = 'rgba(230,234,240,.22)'; x.lineWidth = .14; if (y.kind === 'yard') { x.beginPath(); for (let k = y.x0 + 3; k < y.x1 - 2; k += 3) { x.moveTo(k, y.y1 - .5); x.lineTo(k, y.y1 - 5.5); } x.stroke(); } }
        }
        for (const s of c.streets) { const a = s.w / 2 + W; x.fillStyle = '#474c5a'; if (s.v) x.fillRect(s.c - a, s.a - a, a * 2, s.b - s.a + a * 2); else x.fillRect(s.a - a, s.c - a, s.b - s.a + a * 2, a * 2); }
        x.strokeStyle = 'rgba(20,22,30,.35)'; x.lineWidth = .06; for (const s of c.streets) for (const o of [-1, 1]) { const p = s.c + o * (s.w / 2 + W / 2); x.beginPath(); for (let k = Math.floor((s.v ? Y : X) / 2) * 2; k < (s.v ? Y : X) + SIDE; k += 2) { if (s.v) { x.moveTo(p - W / 2, k); x.lineTo(p + W / 2, k); } else { x.moveTo(k, p - W / 2); x.lineTo(k, p + W / 2); } } x.stroke(); }
        x.fillStyle = '#292c36'; for (const s of c.streets) { const a = s.w / 2; if (s.v) x.fillRect(s.c - a, s.a - a, s.w, s.b - s.a + s.w); else x.fillRect(s.a - a, s.c - a, s.b - s.a + s.w, s.w); }
        x.fillStyle = '#2e323d'; for (const e of c.edges) if (e.street[0] === 'b') { const a = c.nodes[e.a], b = c.nodes[e.b]; x.strokeStyle = '#2e323d'; x.lineWidth = e.w - 3; x.lineCap = 'butt'; x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke(); }
        // разметка между перекрёстками
        const mark = (s, from, to) => {
          const g = 5.2, a = from + g, b = to - g; if (b - a < 6) return; const line = (o, w, col, dash) => { x.strokeStyle = col; x.lineWidth = w; x.setLineDash(dash || []); x.beginPath(); if (s.v) { x.moveTo(s.c + o, a); x.lineTo(s.c + o, b); } else { x.moveTo(a, s.c + o); x.lineTo(b, s.c + o); } x.stroke(); x.setLineDash([]); };
          if (s.main) { line(-.22, .16, 'rgba(255,205,80,.8)'); line(.22, .16, 'rgba(255,205,80,.8)'); for (const o of [-6.5, 6.5]) line(o, .16, 'rgba(235,238,244,.55)', [3, 4]); } else line(0, .17, 'rgba(255,205,80,.75)', [3.4, 3]); for (const o of [-1, 1]) line(o * (s.w / 2 - .5), .13, 'rgba(235,238,244,.4)');
          x.fillStyle = 'rgba(235,238,244,.5)'; for (const [p, d] of [[from + 1.4, 1], [to - 4, 1]]) for (let k = -s.w / 2 + 1; k < s.w / 2 - .8; k += 1.5) if (s.v) x.fillRect(s.c + k, p, .8, 2.6); else x.fillRect(p, s.c + k, 2.6, .8);
        };
        for (const s of c.streets) { const cross = c.streets.filter(o => o.v !== s.v).sort((a, b) => a.c - b.c); for (let k = 1; k < cross.length; k++) { const f = cross[k - 1].c + cross[k - 1].w / 2, t = cross[k].c - cross[k].w / 2, a = s.w / 2 + W; if (s.v ? hits(s.c - a, f, s.c + a, t) : hits(f, s.c - a, t, s.c + a)) mark(s, f, t); } }
        x.fillStyle = x.createPattern(this.noise, 'repeat'); x.save(); x.scale(1 / PX, 1 / PX); x.fillRect(X * PX, Y * PX, TILE, TILE); x.restore();
        // тень у стен и свет фонарей
        for (const b of c.blocks) if (hits(b.x0 - 3, b.y0 - 3, b.x1 + 3, b.y1 + 3)) { for (const [w, a] of [[4.4, .12], [2.6, .16], [1.2, .2]]) { x.strokeStyle = `rgba(6,7,12,${a})`; x.lineWidth = w; x.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); } }
        x.globalCompositeOperation = 'lighter'; for (const s of c.streets) for (let k = Math.ceil((s.a + 14) / 28); k * 28 < s.b; k++) { const o = (k % 2 ? 1 : -1) * (s.w / 2 + .6), p = k * 28, lx = s.v ? s.c + o : p, ly = s.v ? p : s.c + o; if (!hits(lx - 15, ly - 15, lx + 15, ly + 15)) continue; x.globalAlpha = .34; x.drawImage(this.warm, lx - 14, ly - 14, 28, 28); x.globalAlpha = .9; x.fillStyle = '#fff1cf'; x.beginPath(); x.arc(lx, ly, .28, 0, TAU); x.fill(); } x.globalAlpha = 1;
      });
      return { cv, x: cv.getContext('2d'), n: 0 };
    }
    mark(x0, y0, x1, y1, a) {
      if (hyp(x1 - x0, y1 - y0) > 5) return; const m = .4; for (let j = Math.floor((Math.min(y0, y1) - m) / SIDE); j <= Math.floor((Math.max(y0, y1) + m) / SIDE); j++) for (let i = Math.floor((Math.min(x0, x1) - m) / SIDE); i <= Math.floor((Math.max(x0, x1) + m) / SIDE); i++) { const t = this.tiles.get(i * 4096 + j); if (!t) continue; const x = t.x; x.setTransform(PX, 0, 0, PX, -i * TILE, -j * TILE); x.globalAlpha = Math.min(.7, .2 + a * .5); x.strokeStyle = '#07070a'; x.lineWidth = .3; x.lineCap = 'round'; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); }
    }
    clear() { this.tiles.clear(); }

    // ---------- кадр ----------
    draw(R, alpha, ui) {
      const run = this.run, x = R.ctx, dpr = R.dpr, z = R.cam.zoom, k = dpr * z, cw = R.cv.width, ch = R.cv.height, cam = R.cam, tx = cw / 2 - cam.x * k, ty = ch / 2 - cam.y * k, L = -tx / k, T = -ty / k, Rt = (cw - tx) / k, B = (ch - ty) / k, dt = this.dt || 0; this.t += dt; const sees = (a, b, r) => a + r > L && a - r < Rt && b + r > T && b - r < B;
      x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
      let made = 0; const n = ++this.count || (this.count = 1); for (let j = Math.floor(T / SIDE); j <= Math.floor(B / SIDE); j++) for (let i = Math.floor(L / SIDE); i <= Math.floor(Rt / SIDE); i++) { const key = i * 4096 + j; let t = this.tiles.get(key); const X = Math.round(tx + i * SIDE * k), Y = Math.round(ty + j * SIDE * k), W = Math.round(tx + (i + 1) * SIDE * k) - X, H = Math.round(ty + (j + 1) * SIDE * k) - Y; if (!t) { if (made >= 1 && this.warmed) { x.fillStyle = '#2b2f3a'; x.fillRect(X, Y, W, H); continue; } t = this._tile(i, j); this.tiles.set(key, t); made++; } t.n = n; x.drawImage(t.cv, X, Y, W, H); } this.warmed = true;
      if (!made) { const v = run.car.speed; if (v > 4) { const s = 34 / v, i = Math.floor((cam.x + run.car.vx * s) / SIDE), j = Math.floor((cam.y + run.car.vy * s) / SIDE), px = Math.abs(run.car.vy) > Math.abs(run.car.vx) ? [0, 1, -1] : [0], py = px.length > 1 ? [0] : [0, 1, -1]; out: for (const a of px) for (const b of py) { const key = (i + a) * 4096 + j + b; if (!this.tiles.has(key)) { const t = this._tile(i + a, j + b); t.n = n; this.tiles.set(key, t); break out; } } } }
      if (this.tiles.size > KEEP) { let old = null; for (const [q, t] of this.tiles) if (t.n < n && (!old || t.n < old[1])) old = [q, t.n]; if (old) this.tiles.delete(old[0]); }
      x.setTransform(k, 0, 0, k, tx, ty); const car = R.view || run.car, pos = q => q.px === undefined || q.kind === 'barrier' ? q : { x: lerp(q.px, q.x, alpha), y: lerp(q.py, q.y, alpha), h: q.ph + wrap(q.h - q.ph) * alpha }, blink = this.t % .5 < .25;
      // дорожка атаки «носорога», шипы, блокпосты
      for (const q of run.crews) if (q.heavy && !q.out && (q.mode === 'aim' || q.mode === 'charge')) { const p = pos(q), a = q.mode === 'aim' ? p.h : q.course, l = this.city.ray(p.x, p.y, a, 110); x.save(); x.translate(p.x, p.y); x.rotate(a); const g = x.createLinearGradient(0, 0, l, 0), s = q.locked ? .5 : .22 + (blink ? .1 : 0); g.addColorStop(0, `rgba(255,60,40,${s})`); g.addColorStop(1, 'rgba(255,60,40,0)'); x.fillStyle = g; x.fillRect(2, -1.4, l, 2.8); if (q.locked) { x.strokeStyle = 'rgba(255,120,90,.9)'; x.lineWidth = .14; x.strokeRect(2, -1.4, l, 2.8); } x.restore(); }
      for (const s of run.strips) if (sees(s.x, s.y, 16)) this._strip(x, s, blink); for (const b of run.blocks) if (sees(b.x, b.y, 20)) this._block(x, b, blink);
      // свет фар под машинами
      x.globalCompositeOperation = 'lighter'; const beam = (p, l, w, a) => { x.save(); x.translate(p.x, p.y); x.rotate(p.h); x.globalAlpha = a; x.drawImage(this.beam, 2, -w / 2, l, w); x.restore(); }; if (!run.wrecked) beam(car, 26, 13, .7); for (const q of run.crews) if (!q.out && sees(q.x, q.y, 26)) beam(pos(q), q.mode === 'aim' ? 34 : 22, 11, q.mode === 'aim' ? blink ? 1 : .3 : .5); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
      for (const q of run.crews) if (sees(q.x, q.y, 6)) { const p = pos(q), S = q.heavy ? this.suv : this.pol, m = .3; x.save(); x.translate(p.x, p.y); x.rotate(p.h); if (q.out) x.filter = 'none'; x.drawImage(S, -q.hl - m, -q.hw - m, (q.hl + m) * 2, (q.hw + m) * 2); if (q.out) { x.fillStyle = 'rgba(10,10,12,.55)'; x.fillRect(-q.hl, -q.hw, q.hl * 2, q.hw * 2); } else if (q.brake) { x.fillStyle = '#ff3a2c'; for (const b of [1, -1]) x.fillRect(-q.hl, b * (q.hw - .32) - .2, .16, .4); } x.restore(); this._skid(q, p); if (q.out && Math.random() < .16) R.smoke.push({ x: p.x + Math.cos(p.h) * 1.6, y: p.y + Math.sin(p.h) * 1.6, vx: Math.random() - .5, vy: -1 - Math.random(), r: .5, life: 1.8, t: 0, a: .16 }); }
      if (run.wrecked) this._wreck(R, x, car, run); else R._car(x, car);
      this._sparks(x, run, dt);
      x.fillStyle = '#c9cedb'; for (const p of R.smoke) { if (!sees(p.x, p.y, p.r)) continue; x.globalAlpha = p.a * (1 - p.t / p.life); x.beginPath(); x.arc(p.x, p.y, p.r, 0, TAU); x.fill(); } x.globalAlpha = 1;
      // мигалки
      x.globalCompositeOperation = 'lighter'; if (run.state2 !== 'calm') for (const q of run.crews) if (!q.out && sees(q.x, q.y, 13)) { const p = pos(q), f = (this.t * 2.6 + q.id * .37) % 1, a = f < .5 ? 1 : -1, s = q.heavy ? 17 : 15; for (const e of [1, -1]) { const lx = p.x - Math.sin(p.h) * e * .55, ly = p.y + Math.cos(p.h) * e * .55, on = e === a; x.globalAlpha = on ? .85 : .12; x.drawImage(e > 0 ? this.red : this.blue, lx - s / 2, ly - s / 2, s, s); x.globalAlpha = on ? 1 : .3; x.drawImage(this.white, lx - .7, ly - .7, 1.4, 1.4); } } x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
      this._houses(x, cam, L, T, Rt, B); this._arrest(x, run, car); x.setTransform(dpr, 0, 0, dpr, 0, 0); this._signs(x, R, run, car); this._map(x, R, run, car); if (ui && ui.joy) R._joy(x, ui.joy);
    }
    _skid(q, p) { const w = Math.abs(-q.vx * Math.sin(q.h) + q.vy * Math.cos(q.h)), pts = [-.75, .75].map(s => [p.x - Math.cos(p.h) * 1.4 - Math.sin(p.h) * s, p.y - Math.sin(p.h) * 1.4 + Math.cos(p.h) * s]), was = this.trail.get(q.id); if (w > 2.4 && was) pts.forEach((a, i) => this.mark(was[i][0], was[i][1], a[0], a[1], clamp(w / 9, 0, .8))); this.trail.set(q.id, w > 2.4 ? pts : null); }
    _strip(x, s, blink) {
      x.save(); x.translate(s.x, s.y); x.rotate(s.h); x.fillStyle = 'rgba(0,0,0,.4)'; x.fillRect(-s.hl, -s.hw + .15, s.hl * 2, s.hw * 2); x.fillStyle = s.used ? '#4a4d55' : '#15171c'; x.fillRect(-s.hl, -s.hw, s.hl * 2, s.hw * 2); x.fillStyle = s.used ? '#7a7f8a' : '#e9eef5'; x.beginPath(); for (let i = -s.hl + .2; i < s.hl - .1; i += .42) { x.moveTo(i, s.hw - .08); x.lineTo(i + .13, -s.hw + .04); x.lineTo(i + .26, s.hw - .08); } x.fill(); x.restore();
      if (s.used) return; const e = Math.sign(s.free - (s.v ? s.x : s.y)); for (const o of [-1, 1]) { const a = s.v ? s.x + o * s.hl : s.x, b = s.v ? s.y : s.y + o * s.hl; if (blink) { x.globalCompositeOperation = 'lighter'; x.drawImage(o === e ? this.warm : this.red, a - 3.4, b - 3.4, 6.8, 6.8); x.globalCompositeOperation = 'source-over'; } x.fillStyle = '#ffb020'; x.beginPath(); x.arc(a, b, .3, 0, TAU); x.fill(); } this._gate(x, s);
    }
    // Стрелки объезда на асфальте.
    _gate(x, s) { const a = s.v ? s.free : s.x, b = s.v ? s.y : s.free; x.strokeStyle = 'rgba(63,224,197,.75)'; x.lineWidth = .32; x.lineJoin = 'round'; x.save(); x.translate(a, b); if (!s.v) x.rotate(PI / 2); if ((s.v ? this.run.car.y - s.y : s.x - this.run.car.x) < 0) x.rotate(PI); for (let i = 0; i < 3; i++) { x.globalAlpha = .35 + .65 * ((this.t * 2.4 + i / 3) % 1); x.beginPath(); x.moveTo(-1.5, 5 - i * 3.2); x.lineTo(0, 3.4 - i * 3.2); x.lineTo(1.5, 5 - i * 3.2); x.stroke(); } x.globalAlpha = 1; x.restore(); }
    _block(x, b, blink) {
      for (const p of b.parts) if (p.kind === 'barrier') { x.save(); x.translate(p.x, p.y); x.rotate(p.h); x.fillStyle = 'rgba(0,0,0,.4)'; x.fillRect(-p.hl, -p.hw + .16, p.hl * 2, p.hw * 2); x.fillStyle = '#f3f3ee'; x.fillRect(-p.hl, -p.hw, p.hl * 2, p.hw * 2); x.fillStyle = '#ff5a1f'; for (let i = 0; i < 3; i++) x.fillRect(-p.hl + .12 + i * .84, -p.hw, .42, p.hw * 2); x.fillStyle = blink ? '#ffcf4a' : '#7a5a18'; x.beginPath(); x.arc(0, 0, .17, 0, TAU); x.fill(); x.restore(); if (blink && !b.done) { x.globalCompositeOperation = 'lighter'; x.globalAlpha = .6; x.drawImage(this.warm, p.x - 2.2, p.y - 2.2, 4.4, 4.4); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; } }
      if (!b.done && !b.passN) this._gate(x, b);
    }
    _wreck(R, x, car, run) {
      const it = run.debris.items; x.save(); x.translate(car.x, car.y); x.rotate(car.h); x.fillStyle = 'rgba(0,0,0,.4)'; rr(x, -2.05, -.75, 4.1, 1.85, .4); x.fill(); x.fillStyle = '#b8401f'; rr(x, -2.2, -.92, 4.2, 1.84, .4); x.fill(); x.fillStyle = '#1a1c21'; rr(x, .75, -.72, 1.2, 1.44, .2); x.fill(); x.fillStyle = '#22303c'; rr(x, .15, -.74, .6, 1.48, .2); x.fill(); rr(x, -1.55, -.68, .45, 1.36, .15); x.fill(); x.fillStyle = '#a83a1c'; rr(x, -1.1, -.72, 1.3, 1.44, .18); x.fill(); x.restore();
      for (const p of it) { if (!p.on) continue; const s = 1 + p.z * .12; x.fillStyle = 'rgba(0,0,0,.3)'; x.beginPath(); x.arc(p.x + p.z * .5, p.y + p.z * .6, .3, 0, TAU); x.fill(); x.save(); x.translate(p.x, p.y); x.rotate(p.a); x.scale(s, s * Math.max(.25, Math.abs(Math.cos(p.p)))); if (p.kind === 'wheel') { x.fillStyle = '#0c0d10'; rr(x, -.34, -.34, .68, .68, .3); x.fill(); x.fillStyle = '#8d959f'; x.beginPath(); x.arc(0, 0, .17, 0, TAU); x.fill(); } else if (p.kind === 'hood') { x.fillStyle = '#e8542c'; x.fillRect(-.6, -.72, 1.2, 1.44); x.fillStyle = '#fff3e6'; x.fillRect(-.6, -.12, 1.2, .24); } else if (p.kind === 'bumper') { x.fillStyle = '#c64320'; x.fillRect(-.15, -.88, .3, 1.76); } else { x.fillStyle = '#d24a26'; x.fillRect(-.12, -.07, .24, .14); } x.restore(); }
      if (Math.random() < .5) R.smoke.push({ x: car.x + Math.cos(car.h) * 1.3, y: car.y + Math.sin(car.h) * 1.3, vx: Math.random() - .5, vy: -1.4 - Math.random(), r: .6, life: 1.6, t: 0, a: .2 });
    }
    _sparks(x, run, dt) {
      for (const h of run.sparks) { const n = 5 + h.a * 22 | 0; for (let i = 0; i < n; i++) { const v = 3 + Math.random() * 13 * (.4 + h.a), a = Math.atan2(h.ny, h.nx) + (Math.random() - .5) * 2.4; this.fx.push({ x: h.x, y: h.y, vx: Math.cos(a) * v + h.vx * .4, vy: Math.sin(a) * v + h.vy * .4, t: .15 + Math.random() * .3 }); } } run.sparks.length = 0; if (this.fx.length > 160) this.fx.splice(0, this.fx.length - 160);
      if (!this.fx.length) return; x.strokeStyle = '#ffd27a'; x.lineWidth = .09; x.beginPath(); this.fx = this.fx.filter(p => { p.t -= dt; if (p.t <= 0) return false; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .97; p.vy *= .97; x.moveTo(p.x, p.y); x.lineTo(p.x - p.vx * .03, p.y - p.vy * .03); return true; }); x.stroke();
    }
    // Дома: стены от основания к крыше, сдвинутой от центра кадра. Ближние рисуются последними.
    _houses(x, cam, L, T, R, B) {
      const m = 12, list = this.city.near(L - m, T - m, R + m, B + m).map(b => ({ b, d: hyp(Math.max(b.x0 - cam.x, 0, cam.x - b.x1), Math.max(b.y0 - cam.y, 0, cam.y - b.y1)) })).sort((a, b) => b.d - a.d);
      const up = (v, c, f) => c + (v - c) * f;
      for (const { b } of list) {
        const f = 1 + b.h * LEAN, X0 = up(b.x0, cam.x, f), X1 = up(b.x1, cam.x, f), Y0 = up(b.y0, cam.y, f), Y1 = up(b.y1, cam.y, f), t = b.tone, sides = []; if (cam.x < b.x0) sides.push([b.x0, b.y0, b.x0, b.y1, .8]); else if (cam.x > b.x1) sides.push([b.x1, b.y0, b.x1, b.y1, 1]); if (cam.y < b.y0) sides.push([b.x0, b.y0, b.x1, b.y0, .65]); else if (cam.y > b.y1) sides.push([b.x0, b.y1, b.x1, b.y1, 1.15]);
        for (const [ax, ay, bx, by, l] of sides) {
          x.fillStyle = `rgb(${(30 + t * 16) * l | 0},${(33 + t * 10) * l | 0},${(48 + t * 10) * l | 0})`; x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.lineTo(up(bx, cam.x, f), up(by, cam.y, f)); x.lineTo(up(ax, cam.x, f), up(ay, cam.y, f)); x.fill();
          // окна: ряды штрихов, у каждого этажа свой рисунок
          const floors = Math.min(7, b.h / 3.4 | 0), wide = hyp(ax === bx ? cam.x - ax : cam.y - ay) * LEAN * 1.5; if (wide < .09) continue; x.lineWidth = Math.min(1.1, wide); for (let i = 1; i <= floors; i++) { const g = 1 + b.h * LEAN * (i - .45) / floors, h = hash(b.x0 + b.y0 * 3 + i * 7 + l); x.strokeStyle = h > .72 ? 'rgba(150,196,255,.5)' : `rgba(255,${196 + h * 40 | 0},${120 + h * 60 | 0},${.38 + h * .4})`; x.setLineDash([1.1, .9 + h, 1.1, 3 + h * 5]); x.lineDashOffset = h * 9; x.beginPath(); x.moveTo(up(ax, cam.x, g), up(ay, cam.y, g)); x.lineTo(up(bx, cam.x, g), up(by, cam.y, g)); x.stroke(); } x.setLineDash([]);
        }
        const v = 40 + t * 22; x.fillStyle = `rgb(${v * .86 | 0},${v * .92 | 0},${v * 1.18 | 0})`; x.fillRect(X0, Y0, X1 - X0, Y1 - Y0); x.strokeStyle = `rgba(150,164,196,${.28 + t * .2})`; x.lineWidth = .4; x.strokeRect(X0 + .2, Y0 + .2, X1 - X0 - .4, Y1 - Y0 - .4);
        // крыша: надстройки и вентиляция
        const w = X1 - X0, h = Y1 - Y0; x.fillStyle = 'rgba(0,0,0,.28)'; const n = 1 + (t * 3 | 0); for (let i = 0; i < n; i++) { const a = hash(b.x0 + i * 3.1), c = hash(b.y0 + i * 5.7), bw = 2 + a * 4, bh = 2 + c * 3, px = X0 + 2 + a * Math.max(0, w - bw - 4), py = Y0 + 2 + c * Math.max(0, h - bh - 4); x.fillRect(px + .5, py + .6, bw, bh); x.fillStyle = `rgb(${v * 1.15 | 0},${v * 1.2 | 0},${v * 1.4 | 0})`; x.fillRect(px, py, bw, bh); x.fillStyle = 'rgba(0,0,0,.28)'; }
        if (b.h > 24) { x.fillStyle = this.t % 1.6 < .8 ? '#ff4a3a' : '#5a1a16'; x.beginPath(); x.arc((X0 + X1) / 2, (Y0 + Y1) / 2, .4, 0, TAU); x.fill(); }
      }
    }
    _arrest(x, run, c) { if (!run.arrest || run.over) return; x.lineWidth = .5; x.lineCap = 'round'; x.strokeStyle = 'rgba(8,10,14,.6)'; x.beginPath(); x.arc(c.x, c.y, 4, 0, TAU); x.stroke(); x.strokeStyle = '#ff4a3a'; x.beginPath(); x.arc(c.x, c.y, 4, -PI / 2, -PI / 2 + TAU * run.arrest); x.stroke(); }
    // Предупреждения у края экрана: направление, что впереди, сколько метров.
    _signs(x, R, run, c) {
      const W = R.W, H = R.H, top = H > W ? 252 : 60, bot = 120, z = R.cam.zoom, name = { rhino: 'ТАРАН', spikes: 'ШИПЫ', block: 'БЛОКПОСТ' }; x.textAlign = 'center'; x.textBaseline = 'middle';
      for (const w of run.warns) { const sx = W / 2 + (w.x - R.cam.x) * z, sy = H / 2 + (w.y - R.cam.y) * z, in2 = sx > 46 && sx < W - 60 && sy > top && sy < H - 60; let px = sx, py = sy - 34; const a = Math.atan2(w.y - c.y, w.x - c.x); if (!in2) { const cx = W / 2 + (c.x - R.cam.x) * z, cy = H / 2 + (c.y - R.cam.y) * z, dx = Math.cos(a), dy = Math.sin(a), k = Math.min(dx > 0 ? (W - 96 - cx) / dx : dx < 0 ? (52 - cx) / dx : 1e9, dy > 0 ? (H - bot - cy) / dy : dy < 0 ? (top + 20 - cy) / dy : 1e9); px = cx + dx * Math.max(0, k); py = cy + dy * Math.max(0, k); }
        const hot = w.kind === 'rhino', pulse = hot && this.t % .3 < .15; x.fillStyle = hot ? pulse ? '#ff6a4a' : '#e02c1c' : w.kind === 'spikes' ? '#ffb020' : '#3f7dff'; x.save(); x.translate(px, py); if (!in2) { x.save(); x.rotate(a); x.beginPath(); x.moveTo(33, 0); x.lineTo(20, -10); x.lineTo(20, 10); x.fill(); x.restore(); } x.beginPath(); x.arc(0, 0, 18, 0, TAU); x.fill(); x.fillStyle = hot || w.kind === 'block' ? '#fff' : '#16181c'; x.font = '900 20px system-ui,sans-serif'; x.fillText('!', 0, 1); x.font = '800 12px system-ui,sans-serif'; const s = name[w.kind] + ' ' + Math.round(hyp(w.x - c.x, w.y - c.y)) + ' м', ty = py > H / 2 ? -28 : 28; if (w.gate) { const side = Math.cos(a) * (w.gate.y - w.y) - Math.sin(a) * (w.gate.x - w.x), t = side > 0 ? 'объезд →' : '← объезд', o = clamp(0, 48 - px, W - 48 - px), y2 = ty + (ty > 0 ? 15 : -15); x.lineWidth = 3; x.strokeStyle = 'rgba(6,8,12,.85)'; x.strokeText(t, o, y2); x.fillStyle = '#6ff0dc'; x.fillText(t, o, y2); } x.lineWidth = 3; x.strokeStyle = 'rgba(6,8,12,.85)'; x.strokeText(s, clamp(0, 48 - px, W - 48 - px), ty); x.fillStyle = '#fff'; x.fillText(s, clamp(0, 48 - px, W - 48 - px), ty); x.restore(); }
    }
    _map(x, R, run, c) {
      const S = 78, W = R.W, X = W - S - 8 - (this.app.safeR || 0), Y = 162, L = this.city.lim, k = S / (L.x1 - L.x0), at = o => [X + (o.x - L.x0) * k, Y + (o.y - L.y0) * k]; x.save(); rr(x, X, Y, S, S, 12); x.clip(); x.globalAlpha = .62; x.drawImage(this.map, X, Y, S, S); x.globalAlpha = 1;
      for (const s of run.strips) if (!s.used) { const p = at(s); x.fillStyle = '#ffb020'; x.fillRect(p[0] - 2, p[1] - 2, 4, 4); } for (const b of run.blocks) if (!b.done) { const p = at(b); x.fillStyle = '#ff7a3a'; x.fillRect(p[0] - 3, p[1] - 1.5, 6, 3); }
      const on = this.t % .4 < .2; for (const q of run.crews) { if (q.out) continue; const p = at(q); if (run.state2 === 'search') { x.fillStyle = 'rgba(120,170,255,.2)'; x.beginPath(); x.moveTo(p[0], p[1]); x.arc(p[0], p[1], C.see.search * k, q.h - 1.4, q.h + 1.4); x.fill(); } x.fillStyle = q.heavy ? '#ff4a3a' : run.state2 === 'calm' ? '#8a93a3' : on ? '#6aa0ff' : '#ff6a6a'; x.beginPath(); x.arc(p[0], p[1], q.heavy ? 3.4 : 2.6, 0, TAU); x.fill(); }
      if (run.state2 === 'search') { const p = at(run.last); x.strokeStyle = '#ffd640'; x.lineWidth = 1.2; x.beginPath(); x.arc(p[0], p[1], 5, 0, TAU); x.stroke(); }
      const p = at(c); x.translate(p[0], p[1]); x.rotate(c.h); x.fillStyle = '#ffd640'; x.strokeStyle = '#16181c'; x.lineWidth = 1; x.beginPath(); x.moveTo(6, 0); x.lineTo(-4, -4); x.lineTo(-2, 0); x.lineTo(-4, 4); x.closePath(); x.fill(); x.stroke(); x.restore(); x.strokeStyle = 'rgba(255,255,255,.22)'; x.lineWidth = 1; rr(x, X, Y, S, S, 12); x.stroke();
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
