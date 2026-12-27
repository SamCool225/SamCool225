// Картинка «Трафика»: шоссе в сумерках, камера сзади. Только читает заезд DR.TrafficRun.
// Оси сцены: x — вправо, y — вверх, z — назад. Точка отсчёта всегда у машины игрока,
// изгиб дороги накладывается при отрисовке: place(x, d) переводит «поперёк, вперёд» в сцену.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {}), K = DR.Garage3DKit, C = DR.MODES.traffic, { clamp, lerp, wrap } = DR.util;
  if (!K) return;
  const { T, V, add, rbox, cyl, bake, canvasTex, PI, TAU } = K, LEVELS = [1, .85, .72, .6];
  const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const glow = (a, b) => canvasTex(64, 64, x => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, a); g.addColorStop(.3, b); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
  const FOG = '#2a2c42', FAR = 600, STEP = 4, BACK = 6;
  const PAINT = ['#d9dde3', '#1d2126', '#8d949c', '#23406e', '#8a1f1c', '#c9b48a', '#2f5a4c', '#e7e3d6', '#4b5563', '#b5541c'];

  // ---------- машины потока ----------
  // Боковой силуэт выдавливается на ширину, стёкла и огни — отдельные материалы.
  function buildTraffic(type, M) {
    const t = C.types[type], g = new T.Group(), L = t.l / 2, W = t.w, H = t.h, R = type === 'truck' ? .48 : type === 'van' ? .36 : .33;
    const slab = (pts, w, mat, bevel = .05) => { const s = new T.Shape(); pts.forEach((p, i) => i ? s.lineTo(...p) : s.moveTo(...p)); s.closePath(); const e = new T.ExtrudeGeometry(s, { depth: w - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2 }); e.translate(0, 0, -(w - bevel * 2) / 2); return add(g, e, mat); };
    const tyre = (x, y) => { for (const s of [1, -1]) { add(g, cyl(R, .24, 16), M.rubber, x, R, s * (W / 2 - .12), PI / 2); add(g, cyl(R * .58, .25, 10), M.rim, x, R, s * (W / 2 - .115), PI / 2); } };
    const box = (l, h, w, m, x, y, z = 0) => add(g, rbox(l, h, w, .03), m, x, y, z);
    if (type === 'truck') {
      box(2.1, 2.45, W - .1, M.paint, L - 1.1, 1.85); box(.06, .85, W - .35, M.glass, L - .04, 2.45); box(.7, .7, W - .04, M.glass, L - .75, 2.45);
      box(7.9, 2.65, W, M.box, -L + 4.05, 2.22); for (let i = 0; i < 9; i++) box(.05, 2.5, W + .03, M.seam, -L + .4 + i * .92, 2.22);
      box(.05, 2.45, W - .16, M.seam, -L + .08, 2.2); box(.06, 2.3, .03, M.dark, -L + .05, 2.2); box(t.l - .5, .28, .9, M.dark, -.1, .72); box(.1, .13, W - .2, M.dark, -L + .1, .48);
      for (const x of [L - 1.3, -L + 1.3, -L + 2.4]) tyre(x);
      for (const s of [1, -1]) { box(.05, .14, .42, M.tail, -L + .02, .74, s * (W / 2 - .3)); box(.05, .06, .3, M.tail, -L + .02, 3.42, s * (W / 2 - .25)); }
      box(.04, .1, W - .5, M.stripe, -L + .035, 1.02);
    } else if (type === 'van') {
      slab([[-L, .32], [L - .1, .32], [L, .8], [L - .55, 1.12], [L - 1.35, H - .12], [L - 1.7, H], [-L + .1, H], [-L, H - .2]], W, M.paint, .08);
      box(.05, .62, W - .5, M.glass, -L - .01, 1.72); box(.05, .75, .04, M.seam, -L - .02, 1.2); slab([[L - 1.42, 1.25], [L - .62, 1.25], [L - 1.34, H - .28], [L - 1.6, H - .28]], W + .02, M.glass, .02);
      { const w = add(g, rbox(.9, .05, W - .24, .02), M.glass, L - .94, 1.62, 0, 0, 0, -.98); w.scale.set(1.12, 1, 1); } box(.1, .22, W - .1, M.dark, -L, .42); tyre(L - 1.0); tyre(-L + 1.1);
      for (const s of [1, -1]) box(.05, .5, .14, M.tail, -L - .015, 1.05, s * (W / 2 - .13));
    } else {
      const suv = type === 'suv', hatch = type === 'hatch', sill = suv ? .34 : .24, belt = suv ? 1.06 : .88, rear = hatch || suv ? -L + .28 : -L + 1.05, tail = hatch || suv ? -L + .1 : -L + .55;
      slab([[-L, sill + .1], [-L + .15, sill], [L - .12, sill], [L, sill + .16], [L - .06, belt - .22], [L - 1.2, belt], [-L + .08, belt + .02], [-L, belt - .1]], W, M.paint, .07);
      slab([[tail, belt - .04], [L - 1.22, belt - .04], [L - 1.95, H - .06], [L - 2.3, H], [rear + .25, H], [rear, H - .07]], W - .2, M.glass, .09);
      slab([[rear + .06, H - .08], [L - 2.02, H - .08], [L - 2.3, H + .012], [rear + .28, H + .012]], W - .26, M.paint, .05);
      for (const x of [rear + .02, (rear + L - 2) / 2]) { const p = box(.09, H - belt, W - .17, M.paint, x + .1, (H + belt) / 2 - .05); p.rotation.z = x < 0 && x === rear + .02 ? (hatch || suv ? -.12 : -.5) : 0; p.scale.z = 1.005; }
      box(.12, .2, W - .1, M.dark, -L + .02, sill + .13); box(.12, .16, W - .1, M.dark, L - .03, sill + .12); box(.03, .1, .5, M.plate, -L - .045, sill + .32); tyre(L - .85); tyre(-L + .82);
      for (const s of [1, -1]) box(.06, suv ? .3 : .13, suv ? .15 : .4, M.tail, -L - .02, belt - (suv ? .22 : .17), s * (W / 2 - (suv ? .12 : .25)));
      if (!suv) box(.05, .03, W - .6, M.tail, -L - .02, belt - .15);
    }
    return bake(g);
  }
  // Далёкая машина: короб с огнями, без колёс и стёкол.
  function buildFar(type, M) { const t = C.types[type], g = new T.Group(), b = t.h * (type === 'truck' || type === 'van' ? 1 : .62); add(g, rbox(t.l, b - .2, t.w, .06), type === 'truck' ? M.box : M.paint, 0, b / 2 + .1, 0); if (b < t.h) add(g, rbox(t.l * .45, t.h - b, t.w * .8, .06), M.glass, -t.l * .08, (t.h + b) / 2, 0); for (const s of [1, -1]) add(g, rbox(.06, .2, .4, .02), M.tail, -t.l / 2 - .02, b * .7, s * (t.w / 2 - .25)); return bake(g); }

  class HighwayScene {
    constructor(canvas, app) {
      this.app = app; const r = this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.12;
      const s = this.s = new T.Scene(); s.background = new T.Color(FOG); s.fog = new T.Fog(FOG, 90, 430); this.cam = new T.PerspectiveCamera(60, 1, .3, 900);
      this.m4 = new T.Matrix4(); this.q4 = new T.Quaternion(); this.p3 = V(0, 0, 0); this.s3 = V(1, 1, 1); this.up = V(0, 1, 0); this.col = new T.Color();
      this.N = Math.ceil(FAR / STEP) + BACK + 1; this.cx = new Float32Array(this.N); this.cz = new Float32Array(this.N); this.th = new Float32Array(this.N);
      this._light(); this._road(); this._side(); this._fleet(); this._player(); this._fx();
    }
    _light() {
      const e = new T.Scene(), B = (x, y, z, w, h, d, c, i) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i) })); m.position.set(x, y, z); e.add(m); };
      e.add(new T.Mesh(new T.BoxGeometry(40, 20, 40), new T.MeshBasicMaterial({ color: '#232a44', side: T.BackSide }))); B(0, 2, -18, 38, 5, .2, '#ff9a5a', 2.2); B(0, 9.5, 4, 36, .2, 18, '#5a74b8', 1.5); B(0, -8, 0, 38, .2, 38, '#15161b', 1); for (const x of [-8, 8]) B(x, 7, 0, .8, .2, 26, '#ffe2b0', 5);
      const p = new T.PMREMGenerator(this.r); this.s.environment = p.fromScene(e, .04).texture; p.dispose();
      const key = new T.DirectionalLight('#d5e0ff', 1.15); key.position.set(4, 9, 9); const sun = new T.DirectionalLight('#ff9d5c', 1.5); sun.position.set(-7, 4, -12); this.s.add(key, sun, new T.HemisphereLight('#8fa4d6', '#1b1c22', .8));
      // небо: закат у горизонта, выше — синева
      const sky = canvasTex(1024, 512, (x, w, h) => {
        const g = x.createLinearGradient(0, 0, 0, h); for (const [k, c] of [[0, '#0b1026'], [.3, '#1b2450'], [.43, '#4a3f6e'], [.475, '#b0604f'], [.497, '#ef9a58'], [.503, FOG], [1, FOG]]) g.addColorStop(k, c); x.fillStyle = g; x.fillRect(0, 0, w, h);
        for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(255,255,255,${.15 + hash(i) * .6})`; x.fillRect(hash(i + .3) * w, hash(i + .7) * h * .33, 1.3, 1.3); }
        // всё, что пересекает край картинки, повторяем с другой стороны: на небе нет шва
        for (let i = 0; i < 26; i++) for (const o of [-w, 0, w]) { const cx = hash(i + 9) * w + o, cy = h * (.36 + hash(i + 5) * .11), l = 60 + hash(i + 3) * 190; const q = x.createLinearGradient(0, cy - 5, 0, cy + 6); q.addColorStop(0, 'rgba(60,52,96,0)'); q.addColorStop(.5, 'rgba(74,58,100,.55)'); q.addColorStop(1, 'rgba(255,150,96,.28)'); x.fillStyle = q; x.beginPath(); x.ellipse(cx, cy, l, 3 + hash(i) * 5, 0, 0, TAU); x.fill(); }
        // далёкий город силуэтом
        for (let i = 0, px = 0; px < w; i++) { const bw = 7 + hash(i + 40) * 20, bh = 5 + hash(i + 70) ** 2 * 34; x.fillStyle = '#25273b'; x.fillRect(px, h * .5 - bh, bw, bh + 3); for (let k = 0; k < bh * bw / 46; k++) { x.fillStyle = `rgba(255,208,130,${.35 + hash(i * 9 + k) * .5})`; x.fillRect(px + 1 + hash(i * 7 + k) * (bw - 2), h * .5 - bh + 1 + hash(i * 3 + k * 1.7) * (bh - 1), 1.2, 1.2); } px += bw; }
      });
      this.sky = new T.Mesh(new T.SphereGeometry(800, 32, 20), new T.MeshBasicMaterial({ map: sky, side: T.BackSide, fog: false, depthWrite: false, toneMapped: false })); this.sky.renderOrder = -9; this.sky.frustumCulled = false; this.s.add(this.sky);
    }
    // ---------- полотно ----------
    _strip(cols, mat, uv) { // cols: [x, y, u]; полоса вдоль дороги, вершины пересчитываются каждый кадр
      const n = this.D.length, c = cols.length, g = new T.BufferGeometry(), I = [], nor = new Float32Array(n * c * 3);
      for (let j = 0; j < c; j++) { const a = cols[Math.max(0, j - 1)], b = cols[Math.min(c - 1, j + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; for (let i = 0; i < n; i++) nor.set([-dy / l, dx / l, 0], (i * c + j) * 3); }
      for (let i = 0; i < n - 1; i++) for (let j = 0; j < c - 1; j++) { const a = i * c + j, b = a + 1, d = a + c, e = d + 1; I.push(a, b, d, b, e, d); }
      g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * c * 3), 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3)); g.setAttribute('uv', new T.BufferAttribute(new Float32Array(n * c * 2), 2)); g.setIndex(I);
      const m = new T.Mesh(g, mat); m.frustumCulled = false; this.s.add(m); this.strips.push({ m, cols, uv }); return m;
    }
    _road() {
      this.strips = []; const D = this.D = []; for (let d = -20; d < 60; d += 4) D.push(d); for (let d = 60; d < 200; d += 8) D.push(d); for (let d = 200; d <= 590; d += 18) D.push(d);
      const E = C.rail + .4, px = 1024 / (2 * E), W = v => (v + E) * px;
      const road = canvasTex(1024, 1024, (x, w, h) => { // 24 м длины
        x.fillStyle = '#3a3c44'; x.fillRect(0, 0, w, h); x.fillStyle = '#33353c'; x.fillRect(0, 0, W(-7.2), h); x.fillRect(W(7.2), 0, w, h);
        for (let i = 0; i < 15000; i++) { const v = 34 + hash(i) * 50; x.fillStyle = `rgba(${v},${v},${v + 6},.32)`; x.fillRect(hash(i + .2) * w, hash(i + .6) * h, 1 + hash(i + .8) * 2, 1 + hash(i + .4) * 4); }
        for (const l of C.lanes) for (const s of [-.8, .8]) { const g = x.createLinearGradient(W(l + s - .5), 0, W(l + s + .5), 0); g.addColorStop(0, 'rgba(18,18,22,0)'); g.addColorStop(.5, 'rgba(18,18,22,.34)'); g.addColorStop(1, 'rgba(18,18,22,0)'); x.fillStyle = g; x.fillRect(W(l + s - .5), 0, px, h); }
        x.fillStyle = '#f1f3f6'; for (const e of [-3.6, 0, 3.6]) for (let k = 0; k < 2; k++) x.fillRect(W(e) - .085 * px, k * h / 2, .17 * px, h / 2 * .36);
        x.fillRect(W(-7.2) - .1 * px, 0, .2 * px, h); x.fillRect(W(7.2) - .1 * px, 0, .2 * px, h);
        x.fillStyle = 'rgba(255,190,70,.5)'; for (let k = 0; k < 40; k++) for (const e of [-7.6, 7.6]) x.fillRect(W(e) - .16 * px, k * h / 40, .32 * px, h / 100);
      }); road.anisotropy = Math.min(16, this.r.capabilities.getMaxAnisotropy());
      this._strip([[-E, 0, 0], [-7.2, .02, (E - 7.2) / 2 / E], [0, .06, .5], [7.2, .02, (E + 7.2) / 2 / E], [E, 0, 1]], new T.MeshStandardMaterial({ map: road, roughness: .62, metalness: .05, envMapIntensity: .55 }), 24);
      const field = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#23272a'; x.fillRect(0, 0, w, h); for (let i = 0; i < 2600; i++) { const v = 26 + hash(i) * 34; x.fillStyle = `rgba(${v},${v + 9},${v},.5)`; x.fillRect(hash(i + .2) * w, hash(i + .6) * h, 2, 3); } }), fm = new T.MeshStandardMaterial({ map: field, roughness: 1, envMapIntensity: .35 });
      this._strip([[-190, 3, 30], [-46, .4, 7], [-14, -.7, 1.2], [-E, -.02, 0]], fm, 9); this._strip([[E, -.02, 0], [14, -.7, 1.2], [46, .4, 7], [190, 3, 30]], fm, 9);
      const steel = canvasTex(64, 64, x => { const g = x.createLinearGradient(0, 0, 64, 0); for (const [k, c] of [[0, '#5b626c'], [.2, '#aab2bd'], [.42, '#4f565f'], [.58, '#4f565f'], [.8, '#b5bdc8'], [1, '#5b626c']]) g.addColorStop(k, c); x.fillStyle = g; x.fillRect(0, 0, 64, 64); x.fillStyle = 'rgba(20,22,26,.6)'; x.fillRect(0, 0, 64, 1.5); }), rm = new T.MeshStandardMaterial({ map: steel, roughness: .45, metalness: .5, side: T.DoubleSide });
      const R = C.rail; for (const s of [-1, 1]) this._strip([[s * (R + .02), .42, 0], [s * (R - .06), .52, .25], [s * (R + .02), .6, .5], [s * (R - .06), .68, .75], [s * (R + .02), .78, 1]], rm, 4);
    }
    _inst(geo, mat, n, color) { const m = new T.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.count = 0; if (color) m.setColorAt(0, this.col.set('#fff')); this.s.add(m); return m; }
    _group(g, n, color) { return g.children.map(c => this._inst(c.geometry, c.material, n, color && c.material === color)); }
    _side() {
      const std = (c, r, m, o) => new T.MeshStandardMaterial(Object.assign({ color: c, roughness: r, metalness: m }, o));
      const post = new T.Group(); add(post, rbox(.1, .75, .07, .01), std('#6b727c', .5, .6), 0, .36, 0); this.posts = this._group(bake(post), 130);
      const ref = new T.Group(); add(ref, rbox(.05, .95, .11, .02), std('#e9edf2', .6, 0), 0, .47, 0); add(ref, rbox(.055, .17, .115, .01), new T.MeshBasicMaterial({ color: '#ffb84a' }), 0, .8, 0); this.refs = this._group(bake(ref), 60);
      const lamp = new T.Group(), sm = std('#4a505a', .5, .6); add(lamp, cyl(.09, 9, 8, .06), sm, 0, 4.5, 0); add(lamp, rbox(.1, .1, 3.2, .03), sm, 0, 9, -1.5); add(lamp, rbox(.34, .1, .95, .03), new T.MeshBasicMaterial({ color: '#ffe3ae', fog: false }), 0, 8.94, -2.9); this.lamps = this._group(bake(lamp), 28);
      const flat = new T.PlaneGeometry(1, 1); flat.rotateX(-PI / 2); this.pools = this._inst(flat, new T.MeshBasicMaterial({ map: glow('rgba(255,214,150,.75)', 'rgba(255,190,110,.33)'), transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: .5 }), 28);
      const win = canvasTex(128, 256, (x, w, h) => { x.fillStyle = '#1a1d2a'; x.fillRect(0, 0, w, h); for (let j = 0; j < 24; j++) for (let i = 0; i < 10; i++) { const k = hash(i * 31 + j * 7); x.fillStyle = k > .62 ? `rgba(255,${190 + hash(i + j) * 50 | 0},${110 + hash(j) * 90 | 0},${.5 + k * .5})` : 'rgba(60,70,100,.35)'; x.fillRect(4 + i * 12.4, 4 + j * 10.4, 8, 6.4); } });
      const bg = new T.BoxGeometry(1, 1, 1); bg.translate(0, .5, 0); this.houses = this._inst(bg, new T.MeshStandardMaterial({ map: win, emissiveMap: win, emissive: '#ffffff', emissiveIntensity: .8, roughness: .9 }), 64);
      const tree = new T.Group(), tm = std('#1c2a24', 1, 0); add(tree, cyl(.16, 2, 6), std('#2a221c', 1, 0), 0, 1, 0); add(tree, cyl(1.9, 3.2, 7, .9), tm, 0, 3, 0); add(tree, cyl(1.35, 3, 7, .1), tm, 0, 5.6, 0); this.trees = this._group(bake(tree), 90);
      // рамка со знаками через каждые 900 м
      const gate = new T.Group(); for (const s of [1, -1]) add(gate, rbox(.3, 7.4, .3, .03), sm, 0, 3.7, s * (C.rail + 1)); add(gate, rbox(.35, .5, C.rail * 2 + 2.4, .03), sm, 0, 7.2, 0);
      const sign = (a, b, d) => canvasTex(512, 256, (x, w, h) => { x.fillStyle = '#0d4a37'; x.fillRect(0, 0, w, h); x.strokeStyle = '#e9fff5'; x.lineWidth = 10; x.strokeRect(12, 12, w - 24, h - 24); x.fillStyle = '#e9fff5'; x.textAlign = 'left'; x.font = '800 78px system-ui,sans-serif'; x.fillText(a, 44, 112); x.font = '700 58px system-ui,sans-serif'; x.fillText(b, 44, 200); x.textAlign = 'right'; x.fillText(d, w - 40, 200); });
      const plate = (t, z) => { const m = new T.Mesh(new T.PlaneGeometry(6.6, 3.3), new T.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#fff', emissiveIntensity: .55, roughness: .6 })); m.rotation.y = -PI / 2; m.position.set(-.25, 6.4, z); m.userData.keep = 1; gate.add(m); };
      plate(sign('ARC 02', 'Полигон', '8 км'), -4.4); plate(sign('ЦЕНТР', 'Набережная', '14 км'), 4.4); this.gate = bake(gate); this.s.add(gate);
    }
    _fleet() {
      const std = (c, r, m, o) => new T.MeshStandardMaterial(Object.assign({ color: c, roughness: r, metalness: m }, o));
      const M = { paint: std('#ffffff', .34, .35), glass: std('#0a0d13', .08, .3, { envMapIntensity: 1.6 }), rubber: std('#0d0e10', .9, 0), rim: std('#8d959f', .35, .8), dark: std('#17191d', .7, .1), box: std('#d6d9de', .6, .05), seam: std('#a7acb4', .6, .1), plate: std('#f3f4f0', .5, 0, { emissive: '#fff', emissiveIntensity: .25 }), stripe: std('#ff4a3a', .4, 0, { emissive: '#c01808', emissiveIntensity: .5 }), tail: std('#ff2a1c', .4, 0, { emissive: '#ff1a0c', emissiveIntensity: 1.5 }) };
      this.fleet = {}; for (const k in C.types) this.fleet[k] = { near: this._group(buildTraffic(k, M), 22, M.paint), far: this._group(buildFar(k, M), 40, M.paint) };
      const flat = new T.PlaneGeometry(1, 1); flat.rotateX(-PI / 2); const sh = canvasTex(64, 128, (x, w, h) => { x.filter = 'blur(7px)'; x.fillStyle = '#000'; x.fillRect(11, 13, w - 22, h - 26); });
      this.shadows = this._inst(flat, new T.MeshBasicMaterial({ map: sh, transparent: true, depthWrite: false, opacity: .72 }), 90);
      this.halos = this._inst(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: glow('#ffffff', 'rgba(255,255,255,.4)'), transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }), 260, true);
    }
    _player() {
      const M = K.materials(), std = M.std; // упрощённые краски: без лака и рельефа
      M.paint = std('#e2461c', .3, .3); M.stripe = std('#fff0df', .35, .1); M.carbon = std('#14161a', .4, .4); M.tail = std('#ff2418', .3, 0, { emissive: '#ff1408', emissiveIntensity: 1 }); this.tail = M.tail;
      const b = K.buildCar(M); this.me = new T.Group(); this.shell = new T.Group(); this.hood = b.hood; this.shell.add(b.car, b.hood); this.me.add(this.shell); this.wheels = []; const w = bake(K.wheel(M));
      for (const [x, z] of [[1.3, .8], [1.3, -.8], [-1.35, .8], [-1.35, -.8]]) { const g = new T.Group(), k = w.clone(); if (z < 0) k.rotation.y = PI; g.add(k); g.position.set(x, .325, z); g.userData = { k, x, z }; this.me.add(g); this.wheels.push(g); }
      this.s.add(this.me); const beam = canvasTex(128, 256, (x, w, h) => { const g = x.createLinearGradient(0, h, 0, 0); g.addColorStop(0, 'rgba(255,246,214,.9)'); g.addColorStop(.35, 'rgba(255,240,200,.32)'); g.addColorStop(1, 'rgba(255,240,200,0)'); x.filter = 'blur(9px)'; x.fillStyle = g; x.beginPath(); x.moveTo(w * .36, h - 6); x.lineTo(w * .64, h - 6); x.lineTo(w * .96, 10); x.lineTo(w * .04, 10); x.fill(); });
      const bg = new T.PlaneGeometry(9, 26); bg.rotateX(-PI / 2); bg.rotateY(-PI / 2); this.beam = new T.Mesh(bg, new T.MeshBasicMaterial({ map: beam, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: .34 })); this.beam.position.set(15, .09, 0); this.me.add(this.beam);
      // обломки: те же колёса и капот, отдельный бампер, осколки
      this.junk = { wheel: [0, 1, 2, 3].map(() => w.clone()), hood: [b.hood.clone()], bumper: [new T.Mesh(rbox(.24, .3, 1.7, .08), M.paint)], shard: Array.from({ length: 14 }, (_, i) => new T.Mesh(rbox(.16 + hash(i) * .2, .02, .1 + hash(i + 3) * .16, .008), i % 3 ? M.paint : M.black)) };
      for (const k in this.junk) for (const o of this.junk[k]) { o.visible = false; this.s.add(o); }
      const h = this.junk.hood[0]; h.children[0].position.set(-.52, -.8, 0);
    }
    _fx() {
      const n = this.nS = 80, g = new T.BufferGeometry(); this.sp = { p: new Float32Array(n * 6), v: new Float32Array(n * 3), w: new Float32Array(n * 3), l: new Float32Array(n), i: 0 }; this.sp.p.fill(-99); g.setAttribute('position', new T.BufferAttribute(this.sp.p, 3)); this.sparks = new T.LineSegments(g, new T.LineBasicMaterial({ color: '#ffd07a', transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false })); this.sparks.frustumCulled = false; this.s.add(this.sparks);
      const mk = (map, n, add) => Array.from({ length: n }, () => { const s = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthWrite: false, opacity: 0, blending: add ? T.AdditiveBlending : 1 })); s.visible = false; this.s.add(s); return s; });
      this.flames = mk(glow('#fff', 'rgba(255,255,255,.7)'), 6, true); this.puffs = mk(glow('rgba(214,220,230,.55)', 'rgba(190,196,206,.24)'), 34); for (const p of this.puffs) p.userData = { t: 9 };
      // следы шин: кольцо отрезков в координатах дороги
      const m = this.nT = 220, tg = new T.BufferGeometry(), I = []; for (let i = 0; i < m; i++) I.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2); tg.setAttribute('position', new T.BufferAttribute(new Float32Array(m * 12), 3)); tg.setIndex(I); this.marks = []; this.markMesh = new T.Mesh(tg, new T.MeshBasicMaterial({ color: '#0b0b0e', transparent: true, opacity: .55, depthWrite: false, side: T.DoubleSide })); this.markMesh.frustumCulled = false; this.s.add(this.markMesh);
    }

    // ---------- размеры ----------
    size() {
      const w = this.W = Math.max(1, G.innerWidth), h = this.H = Math.max(1, G.innerHeight), q = this.app.cfg.quality; this.quality = q; const cap = { hi: 2.5, mid: 1.75, eco: 1.25 }[q] || 1.75;
      this.base = Math.min(G.devicePixelRatio || 1, cap); this.level = this.level || 0; this.dpr = this.base * LEVELS[this.level]; this.r.setPixelRatio(this.dpr); this.r.setSize(w, h); this.cam.aspect = w / h;
      // на вертикальном экране картинка опущена: сверху табло, машина ближе к пальцам
      if (h > w) this.cam.setViewOffset(w, h, 0, -h * C.cam.drop, w, h); else this.cam.clearViewOffset();
    }
    tune(fps, sec) { // держим 60 кадров: меняется только число точек
      if (!this.app.cfg.autoResolution || sec > 1.2) return; this.bad = fps < 53 ? (this.bad || 0) + sec : 0; this.good = fps > 58 ? (this.good || 0) + sec : 0;
      if (this.bad >= 1.5 && this.level < 3) { this.level++; this.bad = 0; this.size(); } else if (this.good >= 12 && this.level > 0 && !this.stuck) { this.level--; this.good = 0; this.tried = (this.tried || 0) + 1; this.stuck = this.tried > 2; this.size(); }
    }
    start() { this.zoom = 0; this.surge = 0; this.lastV = null; this.marks.length = 0; this.camX = null; for (const p of this.puffs) { p.userData.t = 9; p.visible = false; } this.sp.l.fill(0); this.sp.p.fill(-99); this.flash = null; this.ghost = null; this.shake = 0; this.roll = 0; }

    // ---------- изгиб ----------
    _bend(run, s) {
      const { cx, cz, th } = this; cx[BACK] = cz[BACK] = th[BACK] = 0;
      for (let i = BACK + 1; i < this.N; i++) { const k = run.curve(s + (i - BACK - .5) * STEP), t = th[i - 1] + k * STEP / 2; th[i] = th[i - 1] + k * STEP; cx[i] = cx[i - 1] + Math.sin(t) * STEP; cz[i] = cz[i - 1] - Math.cos(t) * STEP; }
      for (let i = BACK - 1; i >= 0; i--) { const k = run.curve(Math.max(0, s + (i - BACK + .5) * STEP)), t = th[i + 1] - k * STEP / 2; th[i] = th[i + 1] - k * STEP; cx[i] = cx[i + 1] - Math.sin(t) * STEP; cz[i] = cz[i + 1] + Math.cos(t) * STEP; }
    }
    place(x, d, y, out) { const f = clamp(d / STEP + BACK, 0, this.N - 1.001), i = f | 0, u = f - i, t = lerp(this.th[i], this.th[i + 1], u), over = d < -BACK * STEP ? -d - BACK * STEP : 0; out.set(lerp(this.cx[i], this.cx[i + 1], u) + x * Math.cos(t), y, lerp(this.cz[i], this.cz[i + 1], u) + x * Math.sin(t) + over); return t; }
    _put(meshes, i, x, d, y, ry, sx = 1, sy = 1, sz = 1) { const t = this.place(x, d, y, this.p3); this.q4.setFromAxisAngle(this.up, ry - t); this.m4.compose(this.p3, this.q4, this.s3.set(sx, sy, sz)); for (const m of meshes) m.setMatrixAt(i, this.m4); }

    // ---------- кадр ----------
    frame(dt, alpha, run) {
      if (this.quality !== this.app.cfg.quality) { this.level = 0; this.size(); }
      const c = run.car, a = alpha, px = c.px === undefined ? c.x : c.px, py = c.py === undefined ? c.y : c.py, X = lerp(px, c.x, a), Y = lerp(py, c.y, a), H = c.ph === undefined ? c.h : c.ph + wrap(c.h - c.ph) * a, S = run.base - Y, v = c.speed; this._bend(run, S);
      this.t = (this.t || 0) + dt; const P = this.p3;
      // полотно
      for (const { m, cols, uv } of this.strips) { const p = m.geometry.attributes.position.array, q = m.geometry.attributes.uv.array, n = cols.length; let o = 0, k = 0; for (const d0 of this.D) { const d = d0 - (d0 < 60 ? S % 4 : 0); for (let j = 0; j < n; j++) { this.place(cols[j][0], d, cols[j][1], P); p[o++] = P.x; p[o++] = P.y; p[o++] = P.z; q[k++] = cols[j][2]; q[k++] = (S % (uv * 100) + d) / uv; } } m.geometry.attributes.position.needsUpdate = m.geometry.attributes.uv.needsUpdate = true; }
      this._roadside(S); this._vehicles(run, a, Y, S);
      // игрок
      const dh = wrap(H + PI / 2); this.me.position.set(X, .03, 0); this.me.rotation.y = -(H); this.shell.rotation.x = clamp(-c.ay * .006, -.05, .05); this.shell.rotation.z = clamp(c.ax * .004, -.03, .035); this.shell.position.y = Math.sin(this.t * 37) * .003 * clamp(v / 40, 0, 1.5);
      this.spin = (this.spin || 0) + v * dt / .325; const wreck = run.wrecked; for (const w of this.wheels) { w.visible = !wreck; w.rotation.y = w.userData.x > 0 ? -lerp(c.pst || 0, c.steer, a) * .8 : 0; w.userData.k.rotation.z = (w.userData.z < 0 ? 1 : -1) * this.spin; } this.hood.visible = !wreck; this.shell.position.y -= wreck ? .16 : 0; this.beam.visible = !wreck; this.tail.emissiveIntensity = wreck ? .1 : c.pt.throttle < .05 ? 2.6 : .9;
      this._effects(dt, run, X, Y, H, v); this._camera(dt, run, X, dh, v); this.r.render(this.s, this.cam);
    }
    _roadside(S) {
      const each = (gap, from, to, fn) => { for (let k = Math.ceil((S + from) / gap); k * gap < S + to; k++) fn(k, k * gap - S); }, R = C.rail; let n = 0, m = 0;
      each(4, -10, 120, (k, d) => { if (n < 128) for (const s of [-1, 1]) this._put(this.posts, n++, s * (R + .16), d, 0, PI / 2); }); for (const q of this.posts) q.count = n; n = 0;
      each(25, -10, 330, (k, d) => { for (const s of [-1, 1]) if (n < 60) this._put(this.refs, n++, s * (R + .9), d, 0, PI / 2); }); for (const q of this.refs) q.count = n; n = 0;
      each(44, -30, 540, (k, d) => { if (n >= 28) return; const s = k % 2 ? 1 : -1; this._put(this.lamps, n, s * (R + 1.3), d, 0, s > 0 ? PI / 2 - PI / 2 : PI); this._put([this.pools], n, s * (R - 3.4), d, .1, 0, 17, 1, 25); n++; }); for (const q of this.lamps) q.count = n; this.pools.count = n; n = 0;
      each(26, 10, 590, (k, d) => { for (const s of [-1, 1]) { const h = hash(k * 2 + (s > 0)), g = hash(k * 5 + s + 9); if (h > .52 && n < 64) { const w = 12 + g * 14, hh = 9 + hash(k + s * 3) ** 2 * 46; this._put([this.houses], n++, s * (34 + g * 60), d, -1, 0, w, hh, 12 + h * 12); } else if (h < .5 && m < 90) { this._put(this.trees, m++, s * (15 + g * 16), d + g * 9, -.6, g * 6, .8 + g * .5, .8 + h, .8 + g * .5); } } }); this.houses.count = n; for (const q of this.trees) q.count = m;
      const g = 900, d = Math.ceil((S + -20) / g) * g - S; this.gate.visible = d < 560; if (this.gate.visible) { const t = this.place(0, d, 0, this.gate.position); this.gate.rotation.y = PI / 2 - t; }
      for (const q of [...this.posts, ...this.refs, ...this.lamps, ...this.trees, this.pools, this.houses]) q.instanceMatrix.needsUpdate = true;
    }
    _halo(x, d, y, size, color, k) { const i = this.nh; if (i >= 260) return; this._put([this.halos], i, x, d, y, 0, size, size, size); this.halos.setColorAt(i, this.col.set(color).multiplyScalar(k)); this.nh++; }
    _vehicles(run, a, Y, S) {
      const n = {}, f = {}; this.nh = 0; let sh = 0; for (const k in this.fleet) n[k] = f[k] = 0;
      this._put([this.shadows], sh++, lerp(run.car.px === undefined ? run.car.x : run.car.px, run.car.x, a), 0, .07, -(run.car.h + PI / 2), 2.7, 1, 5.5);
      const blink = this.t % .7 < .4;
      for (const q of run.list) {
        const x = lerp(q.px, q.x, a), d = Y - lerp(q.py, q.y, a); if (d < -14 || d > 520) continue; const F = this.fleet[q.type], close = d < 130, i = close ? n[q.type]++ : f[q.type]++, set = close ? F.near : F.far; if (i >= (close ? 22 : 40)) continue;
        this._put(set, i, x, d, .03, -q.h); for (const m of set) if (m.instanceColor) m.setColorAt(i, this.col.set(PAINT[Math.floor(q.tint * PAINT.length)]));
        if (sh < 90 && d < 260) this._put([this.shadows], sh++, x, d, .065, -(q.h + PI / 2), q.hw * 2.7, 1, q.hl * 2.35);
        const t = C.types[q.type], hy = q.type === 'truck' ? .74 : q.type === 'van' ? 1.05 : t.h * .52, back = d - q.hl - .12, w = q.hw - .25; for (const s of [-1, 1]) { this._halo(x + s * w, back, hy, q.brake ? 1.15 : .62 + d * .0035, '#ff2a14', q.brake ? 1.25 : .5); if (q.blink === s && blink) { this._halo(x + s * (q.hw - .1), back - .05, hy + .12, 1.5 + d * .006, '#ff9a1a', 1.7); this._halo(x + s * (q.hw + .05), d + q.hl * .7, hy + .1, .9, '#ff9a1a', 1.1); } }
      }
      for (const k in this.fleet) { for (const [set, c] of [[this.fleet[k].near, n[k]], [this.fleet[k].far, f[k]]]) for (const m of set) { m.count = Math.min(c, m.instanceMatrix.count); if (m.count) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } } }
      this.shadows.count = sh; this.halos.count = this.nh; this.shadows.instanceMatrix.needsUpdate = this.halos.instanceMatrix.needsUpdate = true; if (this.halos.instanceColor) this.halos.instanceColor.needsUpdate = true;
    }
    _effects(dt, run, X, Y, H, v) {
      const c = run.car, cs = Math.cos(H), sn = Math.sin(H), at = (lx, ly) => [X + lx * cs - ly * sn, Y + lx * sn + ly * cs];
      // пламя выхлопа: событие afterfire хранит вклад каждой трубы
      const j = c.flare, life = j ? clamp(1 - (run.world.time - j.t) / j.life, 0, 1) : 0; this.flames.forEach((f, i) => { const s = i < 3 ? .5 : -.5, w = life * (j ? j.a * (s > 0 ? j.right : j.left) : 0), k = i % 3; f.visible = w > .03; if (!f.visible) return; const p = at(-2.3 - k * .22 * j.reach, s), z = (.34 - k * .07) * (.6 + w); this.place(p[0], Y - p[1], .32, f.position); f.scale.set(z, z, 1); f.material.opacity = Math.min(1, w * 1.5); f.material.color.set(k ? (j.blue ? '#7f9bff' : '#ff8a2c') : '#fff3d6'); });
      // дым и следы
      const rate = clamp(c.skidR * 1.2 + c.slipVel / 10, 0, 1.6) * (v > 1 ? 1 : 0); this.smokeT = (this.smokeT || 0) + rate * 34 * dt;
      while (this.smokeT >= 1) { this.smokeT--; const p = this.puffs.find(q => q.userData.t > 1); if (!p) { this.smokeT = 0; break; } const q = at(-1.5, Math.random() < .5 ? .75 : -.75); p.userData = { t: 0, x: q[0], s: run.base - q[1], vx: c.vx * .2 + (Math.random() - .5), vs: -c.vy * .35, r: .5 + Math.random() * .3, a: .3 * clamp(rate, .3, 1) }; }
      for (const p of this.puffs) { const u = p.userData; if (u.t > 1) { p.visible = false; continue; } u.t += dt / 1.1; u.x += u.vx * dt; u.s += u.vs * dt; u.vs *= Math.exp(-1.5 * dt); p.visible = true; this.place(u.x, u.s - (run.base - Y), .35 + u.t * .7, p.position); const k = u.r + u.t * 2.6; p.scale.set(k, k, 1); p.material.opacity = u.a * (1 - u.t); }
      if (c.skidR > .1 && v > 3 && !run.over) { const cur = [at(-1.35, -.78), at(-1.35, .78)].map(p => [p[0], run.base - p[1]]); if (this.lastMark) for (let i = 0; i < 2; i++) { const o = this.lastMark[i]; if (Math.hypot(cur[i][0] - o[0], cur[i][1] - o[1]) < 6) { this.marks.push([o, cur[i]]); if (this.marks.length > this.nT) this.marks.shift(); } } if (!this.lastMark || Math.hypot(cur[0][0] - this.lastMark[0][0], cur[0][1] - this.lastMark[0][1]) > .5) this.lastMark = cur; } else this.lastMark = null;
      { const p = this.markMesh.geometry.attributes.position.array, S = run.base - Y; let o = 0; for (const [m, n] of this.marks) { if (n[1] - S < -22) { continue; } for (const e of [m, n]) for (const s of [-.12, .12]) { this.place(e[0] + s, e[1] - S, .075, this.p3); p[o++] = this.p3.x; p[o++] = this.p3.y; p[o++] = this.p3.z; } } this.markMesh.geometry.setDrawRange(0, o / 12 * 6); this.markMesh.geometry.attributes.position.needsUpdate = true; }
      // искры
      const sp = this.sp; for (const h of run.sparks) { const n = 6 + h.a * 26 | 0; for (let k = 0; k < n; k++) { const i = sp.i = (sp.i + 1) % this.nS, q = 2 + Math.random() * 9 * (.5 + h.a); this.place(h.x, Y - h.y, .3 + Math.random() * .4, this.p3); sp.w.set([this.p3.x, this.p3.y, this.p3.z], i * 3); sp.v.set([h.nx * q + (Math.random() - .5) * 6, 1 + Math.random() * 4, h.ny * q + (Math.random() - .5) * 7 + (h.vy - c.vy) * .5 + v * .35], i * 3); sp.l[i] = .2 + Math.random() * .4; } this.shake = Math.max(this.shake, h.a); } run.sparks.length = 0;
      for (let i = 0; i < this.nS; i++) { if (sp.l[i] <= 0) { sp.p.fill(-99, i * 6, i * 6 + 6); continue; } sp.l[i] -= dt; const w = i * 3; sp.v[w + 1] -= 12 * dt; for (let k = 0; k < 3; k++) { sp.w[w + k] += sp.v[w + k] * dt; sp.p[i * 6 + k] = sp.w[w + k]; sp.p[i * 6 + 3 + k] = sp.w[w + k] - sp.v[w + k] * .035; } if (sp.w[w + 1] < .03) { sp.w[w + 1] = .03; sp.v[w + 1] *= -.4; } } this.sparks.geometry.attributes.position.needsUpdate = true;
      // обломки
      const cnt = { wheel: 0, hood: 0, bumper: 0, shard: 0 }; for (const k in this.junk) for (const o of this.junk[k]) o.visible = false;
      if (run.wrecked) for (const p of run.debris.items) { if (!p.on) continue; const o = this.junk[p.kind][cnt[p.kind]++]; if (!o) continue; o.visible = true; const t = this.place(p.x, Y - p.y, p.z + (p.kind === 'wheel' ? .3 : .1), o.position); if (p.kind === 'wheel') o.rotation.set(p.z > .02 || Math.abs(p.vp) > 1 ? p.p : PI / 2, -(p.a + t), 0, 'YXZ'); else o.rotation.set(0, -(p.a + t), p.p, 'YXZ'); }
    }
    _camera(dt, run, X, dh, v) {
      const K2 = C.cam, cfg = this.app.cfg, c = run.car, cam = this.cam;
      // разбитая машина: камера продолжает движение и плавно тормозит
      if (run.wrecked) { if (!this.ghost) this.ghost = { v: Math.max(8, this.lastV || v) * .45, d: 0 }; this.ghost.v *= Math.exp(-dt * 2.6); this.ghost.d += this.ghost.v * dt; }
      const acc = this.lastV === null ? 0 : clamp((v - this.lastV) / Math.max(dt, 1e-3), 0, 14); if (!run.wrecked) this.lastV = v; this.surge += ((acc / 14) - this.surge) * (1 - Math.exp(-dt * 3));
      const want = clamp(cfg.camPull * (.86 * Math.pow(clamp(v / K2.full, 0, 1), .8) + .22 * this.surge), 0, 1.35); this.zoom += (want - this.zoom) * (1 - Math.exp(-dt * (want > this.zoom ? 2.6 : 1.7)));
      const z = this.zoom, back = lerp(K2.back[0], K2.back[1], z) + 2.2 - (this.ghost ? Math.min(3.2, this.ghost.d) : 0), course = v > 3 && !run.wrecked ? clamp(Math.atan2(c.vx, -c.vy), -.6, .6) : 0;
      if (this.camX === null) this.camX = X; this.camX += (X - this.camX) * (1 - Math.exp(-dt * 9)); this.turn = (this.turn || 0) + (course * K2.follow - (this.turn || 0)) * (1 - Math.exp(-dt * 5));
      const x = clamp(this.camX - Math.sin(this.turn) * back, -C.rail + .5, C.rail - .5); this.shake *= Math.exp(-dt * 5); const sh = this.shake * .16 + clamp(v - 45, 0, 60) * .00022, jx = (Math.random() - .5) * sh, jy = (Math.random() - .5) * sh;
      this.place(x, -back, K2.height + jy, cam.position); cam.position.x += jx; const L = this.p3; this.place(clamp(this.camX + Math.sin(this.turn) * K2.look, -12, 12), K2.look, .75, L); cam.lookAt(L); // без крена: горизонт стабилен
      const vf = lerp(K2.fov[0], K2.fov[1], Math.min(z, 1.2)) * PI / 180, hf = lerp(K2.wide[0], K2.wide[1], Math.min(z, 1.2)) * PI / 180; cam.fov = Math.max(vf, 2 * Math.atan(Math.tan(hf / 2) / cam.aspect)) * 180 / PI; cam.updateProjectionMatrix(); this.sky.position.copy(cam.position); this.sky.position.y = 0; this.sky.rotation.y = -PI / 2 + (run.sky = (run.sky || 0) + run.curve(run.travelled) * v * dt * .6);
    }
  }

  // Холст живёт между заездами. Потерянный контекст пересобирается при следующем кадре.
  DR.HighwayView = class {
    constructor(app) { this.app = app; this.ok = true; this._canvas(); }
    _canvas() { const cv = document.createElement('canvas'); cv.className = 'road'; cv.hidden = true; if (this.cv) { cv.hidden = this.cv.hidden; this.cv.replaceWith(cv); } else document.getElementById('game').after(cv); this.cv = cv; this.scene = null; cv.addEventListener('webglcontextlost', () => setTimeout(() => { if (this.cv === cv) this._canvas(); }, 60)); }
    _scene() { try { this.scene = new HighwayScene(this.cv, this.app); this.scene.size(); this.scene.start(); this.scene.r.compile(this.scene.s, this.scene.cam); this.ok = true; } catch (e) { this.ok = false; this.err = String(e); } return this.ok; }
    open(run) { this.run = run; if (!this.scene && !this._scene()) return false; this.scene.size(); this.scene.start(); this.cv.hidden = false; return true; }
    close() { this.run = null; this.cv.hidden = true; }
    resize() { if (this.scene && this.run) this.scene.size(); }
    tune(fps, s) { if (this.scene) this.scene.tune(fps, s); }
    frame(dt, alpha) { if (this.run && (this.scene || this._scene())) this.scene.frame(dt, alpha, this.run); }
    get debug() { const q = this.stats; return q ? `холст    ${this.cv.width}×${this.cv.height}  ${Math.round(LEVELS[q.level] * 100)}%  вызовов ${q.calls}` : ''; }
    get stats() { const s = this.scene; return s ? { calls: s.r.info.render.calls, tris: s.r.info.render.triangles, dpr: s.dpr, level: s.level, geo: s.r.info.memory.geometries, tex: s.r.info.memory.textures } : null; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
