// Сцена гаража: мастерская, свет, камера, предпросмотр и установка деталей, работа мотора.
// Данные о сборке и стенд получает снаружи, деньги и физику не трогает.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {}), K = DR.Garage3DKit;
  if (!K) return;
  const { T, V, add, rbox, cyl, bake, canvasTex, rnd, PI, TAU } = K;
  const { clamp, lerp } = DR.util;
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, outBack = t => 1 + 2.1 * Math.pow(t - 1, 3) + 1.1 * Math.pow(t - 1, 2);
  const FOV = 46, HOOD = 1.12, ENGINE_Y = .345;
  // az — поворот вокруг машины от носа, pol — наклон от вертикали, w и h — что должно влезть в кадр, м
  const VIEWS = {
    car: { at: [.02, .52, 0], az: .62, pol: 1.27, w: 4.7, h: 2.7, near: .66, hood: 0 },
    engine: { at: [1.34, .60, 0], az: .60, pol: .86, w: 1.34, h: 1.2, near: .78, hood: 1 },
    part: { at: [1.34, .72, 0], az: .60, pol: .96, w: 1.22, h: 1.3, near: .85, hood: 1 },
    rear: { at: [-1.75, .36, 0], az: 2.55, pol: 1.30, w: 3.0, h: 2.1, near: .72, hood: 0 },
  };
  const INSIDE = ['pistons', 'crank'];

  function glow(c0, c1) { return canvasTex(64, 64, x => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, c0); g.addColorStop(.35, c1); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }); }

  class GarageScene {
    constructor(canvas) {
      const r = this.r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
      r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.shadowMap.autoUpdate = false;
      this.s = new T.Scene(); this.s.background = new T.Color('#0d0f12'); this.s.fog = new T.Fog('#0d0f12', 11, 24);
      this.cam = new T.PerspectiveCamera(FOV, 1, .08, 60);
      this.M = K.materials(); this.engines = {}; this.eng = null; this.anim = null; this.hover = null; this.time = 0; this.dirty = 2;
      this.v = { name: 'car', near: 0, uaz: 0, upol: 0, zoom: 1, hood: 0, xray: 0 }; this.c = null; this.rect = null; this.shake = 0;
      this.run = { rpm: 0, load: 0, rotor: 0, plate: 0, on: 0, roll: 0, heat: 0 };
      this._light(); this._room(); this._car(); this._fx();
    }

    _light() {
      const e = new T.Scene(), B = (x, y, z, w, h, d, c, i) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i) })); m.position.set(x, y, z); e.add(m); };
      e.add(new T.Mesh(new T.BoxGeometry(14, 7, 13), new T.MeshBasicMaterial({ color: '#0e1115', side: T.BackSide })));
      for (const z of [-2.6, 0, 2.6]) B(0, 3.2, z, 9, .05, .38, '#ffffff', z ? 9 : 5);
      B(0, 1.3, 6.2, 10, 1.7, .1, '#e6efff', 2.0); B(0, .9, -6.2, 10, .9, .1, '#ffdcae', 1.5); B(6.8, 1.2, 0, .1, 1.8, 7, '#cfe4ff', 1.5); B(-6.8, 1.0, 0, .1, 1.0, 7, '#59e6d0', .8); B(0, -3.4, 0, 13, .1, 12, '#23262b', 1);
      const p = new T.PMREMGenerator(this.r); this.s.environment = this.env = p.fromScene(e, .025).texture; p.dispose();
      const key = this.key = new T.SpotLight('#fff1dd', 95, 15, .62, .55, 1.7); key.position.set(3.4, 4.6, 2.9); key.target.position.set(.4, .3, 0); key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.0005; key.shadow.normalBias = .012; key.shadow.radius = 5; key.shadow.camera.near = 1.5; key.shadow.camera.far = 10;
      const rim = new T.DirectionalLight('#7fe9dc', .55); rim.position.set(-5, 2.2, -3); const fill = new T.DirectionalLight('#ffd3a0', .5); fill.position.set(-2, 2, 5);
      const bay = this.bay = new T.PointLight('#fff3dc', 0, 2.2, 1.8); bay.position.set(1.5, 1.38, .35);
      const fire = this.fire = new T.PointLight('#ff8a2e', 0, 5, 1.7); fire.position.set(-2.7, .34, 0);
      this.s.add(key, key.target, rim, fill, bay, fire);
    }

    _room() {
      const M = this.M, X0 = -5.2, X1 = 5.6, Z = 4.4, Hh = 3.7, std = M.std;
      const floor = canvasTex(1024, 1024, (x, w) => { // 12 × 12 м, 85 точек на метр
        x.fillStyle = '#3a3e44'; x.fillRect(0, 0, w, w);
        for (let i = 0; i < 5200; i++) { const v = 40 + rnd() * 44; x.fillStyle = `rgba(${v},${v + 3},${v + 8},.16)`; x.beginPath(); x.arc(rnd() * w, rnd() * w, 1 + rnd() * 15, 0, TAU); x.fill(); }
        const px = m => 512 + m * 85.3; x.strokeStyle = 'rgba(8,9,11,.75)'; x.lineWidth = 3; for (let m = -6; m <= 6; m += 3) { x.beginPath(); x.moveTo(px(m), 0); x.lineTo(px(m), w); x.moveTo(0, px(m)); x.lineTo(w, px(m)); x.stroke(); }
        // следы шин: машину сюда заезжали не раз
        const tyre = (ox, oy, a) => { x.save(); x.translate(px(ox), px(oy)); x.rotate(a); for (const s of [-.80, .80]) { x.strokeStyle = 'rgba(9,10,12,.42)'; x.lineWidth = 18; x.beginPath(); x.moveTo(px(-7) - 512, s * 85); x.bezierCurveTo(-200, s * 85, -90, s * 85 - 26, 160, s * 85 - 6); x.stroke(); x.strokeStyle = 'rgba(70,74,80,.18)'; x.lineWidth = 2; for (let k = -2; k <= 2; k++) { x.beginPath(); x.moveTo(-600, s * 85 + k * 4); x.lineTo(-140, s * 85 + k * 4 - 6); x.stroke(); } } x.restore(); };
        tyre(-1.2, 0, 0); tyre(-1, .35, .13);
        for (let i = 0; i < 7; i++) { const a = px(-1.5 + rnd() * 4), b = px(-1.6 + rnd() * 3.2), q = 8 + rnd() * 30, g = x.createRadialGradient(a, b, 0, a, b, q); g.addColorStop(0, 'rgba(6,7,9,.62)'); g.addColorStop(1, 'rgba(6,7,9,0)'); x.fillStyle = g; x.fillRect(a - q, b - q, q * 2, q * 2); }
        // разметка поста
        x.strokeStyle = 'rgba(255,214,64,.62)'; x.lineWidth = 9; x.setLineDash([]); x.strokeRect(px(-2.75), px(-1.62), 5.5 * 85.3, 3.24 * 85.3);
        x.save(); x.beginPath(); x.rect(px(2.75) - 2, px(-1.62), 26, 3.24 * 85.3); x.clip(); x.strokeStyle = 'rgba(255,214,64,.62)'; x.lineWidth = 10; for (let i = -4; i < 40; i++) { x.beginPath(); x.moveTo(px(2.75) - 4, px(-1.62) + i * 20); x.lineTo(px(2.75) + 30, px(-1.62) + i * 20 + 34); x.stroke(); } x.restore();
        x.fillStyle = 'rgba(255,214,64,.5)'; x.font = '900 60px system-ui,sans-serif'; x.textAlign = 'center'; x.save(); x.translate(px(3.42), px(0)); x.rotate(-PI / 2); x.fillText('ПОСТ 02', 0, 20); x.restore();
        for (let i = 0; i < 240; i++) { x.fillStyle = 'rgba(58,62,68,.5)'; x.beginPath(); x.arc(rnd() * w, rnd() * w, rnd() * 5, 0, TAU); x.fill(); }
      });
      const fm = std('#c9ced6', .34, .12, { map: floor, transparent: true, opacity: .86, envMapIntensity: .55 }), fl = new T.Mesh(new T.PlaneGeometry(12, 12), fm); fl.rotation.x = -PI / 2; fl.receiveShadow = true; this.s.add(fl);
      const wallTex = (w, sign) => canvasTex(1024, 384, (x, W, Hp) => {
        const g = x.createLinearGradient(0, 0, 0, Hp); g.addColorStop(0, '#0c0e11'); g.addColorStop(.35, '#20242a'); g.addColorStop(1, '#2a2f36'); x.fillStyle = g; x.fillRect(0, 0, W, Hp);
        for (let i = 0; i < 9; i++) { x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(i * W / 8 - 2, 0, 3, Hp); x.fillStyle = 'rgba(255,255,255,.05)'; x.fillRect(i * W / 8 + 1, 0, 1, Hp); }
        x.fillStyle = '#15181c'; x.fillRect(0, Hp * .72, W, Hp * .28); x.fillStyle = '#ffd640'; x.fillRect(0, Hp * .715, W, 3);
        for (let i = 0; i < 700; i++) { x.fillStyle = `rgba(0,0,0,${rnd() * .09})`; x.fillRect(rnd() * W, rnd() * Hp, 1 + rnd() * 3, 2 + rnd() * 24); }
        if (sign) { const c = W * sign; x.textAlign = 'center'; x.font = '900 92px system-ui,sans-serif'; x.shadowColor = '#ffb020'; x.shadowBlur = 34; x.fillStyle = '#ffe9a6'; for (let i = 0; i < 2; i++) x.fillText('ARC 02', c, Hp * .40); x.shadowBlur = 0; }
      });
      const wall = (w, h, x, y, z, ry, sign) => { const t = wallTex(w, sign), m = new T.Mesh(new T.PlaneGeometry(w, h), std('#ffffff', .75, .1, { map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: .42, envMapIntensity: .3 })); m.position.set(x, y, z); m.rotation.y = ry; this.s.add(m); };
      const W = X1 - X0, cx = (X0 + X1) / 2; wall(W, Hh, cx, Hh / 2, -Z, 0, .36); wall(W, Hh, cx, Hh / 2, Z, PI, 0); wall(2 * Z, Hh, X0, Hh / 2, 0, PI / 2, .5); wall(2 * Z, Hh, X1, Hh / 2, 0, -PI / 2, .5);
      const tube = new T.MeshBasicMaterial({ color: '#f4f8ff' }), props = this.props = { x0: new T.Group(), z0: new T.Group(), z1: new T.Group() };
      for (const z of [-2.6, 2.6]) for (const x of [-2.6, 1.6]) { const l = new T.Mesh(rbox(2.6, .05, .10, .02), tube); l.position.set(x, 3.25, z); this.s.add(l); }
      // мебель у стен. Группа пропадает, когда камера оказывается за ней.
      const cab = (g, x, z, ry, c) => { const o = new T.Group(); o.position.set(x, 0, z); o.rotation.y = ry; g.add(o); add(o, rbox(1.1, .86, .5, .02), c, 0, .53, 0); for (let i = 0; i < 6; i++) { add(o, rbox(1.02, .115, .02, .006), M.satin, 0, .20 + i * .132, .255); add(o, rbox(.86, .012, .02, .004), M.steel, 0, .235 + i * .132, .272); } add(o, rbox(1.14, .04, .54, .01), M.steel, 0, .98, 0); for (const s of [1, -1]) add(o, cyl(.05, .04, 16), M.rubber, s * .45, .05, 0, PI / 2); add(o, rbox(.30, .10, .16, .02), M.caliper, -.3, 1.05, 0); add(o, cyl(.035, .16, 16), M.blue, .15, 1.08, .05); add(o, cyl(.035, .16, 16), M.red, .25, 1.08, -.02); };
      const shelf = (g, x, z, ry) => { const o = new T.Group(); o.position.set(x, 0, z); o.rotation.y = ry; g.add(o); for (const a of [-.85, .85]) for (const b of [-.2, .2]) add(o, rbox(.04, 2.1, .04, .005), M.dark, a, 1.05, b); const box = [M.dark, M.caliper, M.satin, M.blue, M.red, M.stripe]; for (let i = 0; i < 4; i++) { add(o, rbox(1.8, .03, .46, .005), M.steel, 0, .25 + i * .55, 0); for (let k = 0; k < 4; k++) { const w = .2 + rnd() * .2, h = .14 + rnd() * .22; add(o, rbox(w, h, .3, .012), box[(rnd() * 6) | 0], -.64 + k * .43, .265 + i * .55 + h / 2, 0); } } };
      const tyres = (g, x, z, n) => { for (let i = 0; i < n; i++) add(g, new T.TorusGeometry(.235, .10, 12, 28), M.rubber, x + (rnd() - .5) * .04, .11 + i * .205, z + (rnd() - .5) * .04, PI / 2); };
      const barrel = (g, x, z, m) => { add(g, cyl(.27, .84, 28), m, x, .42, z); for (const y of [.02, .30, .56, .83]) add(g, new T.TorusGeometry(.272, .012, 6, 28), M.dark, x, y, z, PI / 2); };
      shelf(props.x0, X0 + .35, -1.9, PI / 2); cab(props.x0, X0 + .4, .2, PI / 2, M.dark); cab(props.x0, X0 + .4, 1.4, PI / 2, M.dark); tyres(props.x0, X0 + .5, 2.7, 4); tyres(props.x0, X0 + .5, 3.35, 3);
      shelf(props.z0, 3.4, -Z + .35, 0); cab(props.z0, 1.4, -Z + .4, 0, M.dark); cab(props.z0, .2, -Z + .4, 0, M.dark); tyres(props.z0, -1.2, -Z + .5, 4); tyres(props.z0, -1.85, -Z + .5, 2); barrel(props.z0, -2.7, -Z + .5, M.blue); barrel(props.z0, -3.35, -Z + .5, M.caliper);
      shelf(props.z1, -2.5, Z - .35, PI); cab(props.z1, -.6, Z - .4, PI, M.dark); barrel(props.z1, 1.0, Z - .5, M.caliper); tyres(props.z1, 2.2, Z - .5, 4);
      for (const k in props) { bake(props[k]); this.s.add(props[k]); }
    }

    _car() {
      const c = this.car = K.buildCar(this.M); K.shadow(c.car); K.shadow(c.hood); K.shadow(c.wheels);
      this.body = new T.Group(); this.bayGroup = new T.Group(); this.body.add(c.car, c.hood, this.bayGroup); this.s.add(this.body, c.wheels);
      // отражение в наливном полу: та же геометрия, перевёрнутая под пол
      const m = this.mirror = new T.Group(); m.scale.y = -1; this.mHood = c.hood.clone(); m.add(c.car.clone(), this.mHood, c.wheels.clone()); m.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = false; }); this.s.add(m);
    }

    _fx() {
      const N = this.nSpark = 90, g = new T.BufferGeometry(); this.sp = { p: new Float32Array(N * 3), v: new Float32Array(N * 3), l: new Float32Array(N), c: new Float32Array(N * 3), i: 0 };
      this.sp.p.fill(-9); g.setAttribute('position', new T.BufferAttribute(this.sp.p, 3)); g.setAttribute('color', new T.BufferAttribute(this.sp.c, 3));
      this.sparks = new T.Points(g, new T.PointsMaterial({ size: .022, map: glow('#fff', 'rgba(255,220,150,.8)'), vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending })); this.sparks.frustumCulled = false; this.s.add(this.sparks);
      this.wave = new T.Mesh(new T.RingGeometry(.92, 1, 64), new T.MeshBasicMaterial({ color: '#3fe0c5', transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending })); this.wave.rotation.x = -PI / 2; this.wave.visible = false; this.s.add(this.wave);
      const flame = glow('#fff', 'rgba(255,255,255,.76)'), smoke = glow('rgba(190,196,204,.5)', 'rgba(150,156,164,.22)');
      this.flames = []; this.puffs = [];
      for (const z of [.5, -.5]) for (let i = 0; i < 4; i++) { const f = new T.Sprite(new T.SpriteMaterial({ map: flame, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0 })); f.userData = { z, i }; f.visible = false; this.s.add(f); this.flames.push(f); }
      for (let i = 0; i < 14; i++) { const f = new T.Sprite(new T.SpriteMaterial({ map: smoke, transparent: true, depthWrite: false, opacity: 0 })); f.userData.t = 9; f.visible = false; this.s.add(f); this.puffs.push(f); }
      this.flameT = 0; this.puffT = 0;
    }
    burst(p, n, turquoise) {
      const s = this.sp; for (let k = 0; k < n; k++) { const i = s.i = (s.i + 1) % this.nSpark, a = Math.random() * TAU, q = .3 + Math.random() * 1.1; s.p.set([p.x, p.y, p.z], i * 3); s.v.set([Math.cos(a) * q, .5 + Math.random() * 1.5, Math.sin(a) * q], i * 3); s.l[i] = .25 + Math.random() * .45; s.c.set(turquoise ? [.25, .9, .78] : [1, .75 + Math.random() * .25, .35], i * 3); }
      this.sparks.geometry.attributes.color.needsUpdate = true;
    }

    // ---------- размеры и камера ----------
    size(w, h, dpr) { this.W = w; this.H = h; this.r.setPixelRatio(dpr); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.dirty = 2; }
    // видимая часть экрана, не закрытая панелью
    frameRect(x, y, w, h) { this.rect = { x, y, w, h }; }
    view(name) { if (this.v.name !== name) { this.v.name = name; this.v.uaz = this.v.upol = 0; this.v.zoom = 1; } }
    orbit(dx, dy) { this.v.uaz = (this.v.uaz + dx) % TAU; this.v.upol = clamp(this.v.upol + dy, -.75, .5); this.touched = this.time; }
    zoom(k) { this.v.zoom = clamp(this.v.zoom * k, .6, 1.35); this.touched = this.time; }

    _camera(dt) {
      const v = this.v, d = VIEWS[v.name], R = this.rect || { x: 0, y: 0, w: this.W, h: this.H }, t = Math.tan(FOV / 2 * PI / 180);
      let at = d.at, w = d.w, h = d.h;
      if (v.name !== 'car' && v.name !== 'rear' && this.eng) { at = [this.eng.x + .02, d.at[1], 0]; w = Math.max(d.w, this.eng.len + .72) * (v.name === 'part' ? .92 : 1); }
      const k = lerp(1, d.near, v.near) * v.zoom, dist = Math.max(w / 2 / (t * R.w / this.H), h / 2 / (t * R.h / this.H)) * k + .25;
      const sway = v.name === 'car' && this.time - (this.touched || 0) > 4 ? Math.sin((this.time - this.touched0(4)) * .16) * .22 : 0;
      const w2 = { x: at[0], y: at[1], z: at[2], az: d.az + v.uaz + sway + v.near * (v.name === 'car' ? -.12 : 0), pol: clamp(d.pol + v.upol + v.near * (v.name === 'car' ? .06 : .05), .15, 1.50), dist, ox: this.W / 2 - (R.x + R.w / 2), oy: this.H / 2 - (R.y + R.h / 2) };
      if (!this.c) this.c = Object.assign({}, w2);
      const c = this.c, f = 1 - Math.exp(-dt * 4.2); c.az += Math.atan2(Math.sin(w2.az - c.az), Math.cos(w2.az - c.az)) * f;
      for (const q of ['x', 'y', 'z', 'pol', 'dist', 'ox', 'oy']) c[q] += (w2[q] - c[q]) * f;
      const s = this.shake, j = n => Math.sin(this.time * n) * s, sp = Math.sin(c.pol);
      this.cam.position.set(c.x + c.dist * sp * Math.cos(c.az) + j(71) * .004, c.y + c.dist * Math.cos(c.pol) + j(83) * .005, c.z + c.dist * sp * Math.sin(c.az) + j(67) * .004);
      this.cam.lookAt(c.x, c.y, c.z); this.cam.setViewOffset(this.W, this.H, c.ox, c.oy, this.W, this.H);
      const p = this.cam.position; this.props.x0.visible = p.x > -4.4; this.props.z0.visible = p.z > -3.6; this.props.z1.visible = p.z < 3.6;
    }
    touched0(d) { return (this.touched || 0) + d; }

    // ---------- мотор и детали ----------
    engine(id, inst, factory) {
      this.cancel();
      if (!this.engines[id]) { const e = this.engines[id] = new K.Engine(id, this.M); e.root.position.set(e.x, ENGINE_Y, 0); }
      const e = this.engines[id]; if (this.eng !== e) { if (this.eng) this.bayGroup.remove(this.eng.root); this.bayGroup.add(e.root); this.eng = e; this.swapT = 0; }
      e.fit(inst, factory); e.pose(); this.inst = inst; this.factory = factory; this.dirty = 2;
    }
    _ghost(g) { const c = g.clone(true); c.traverse(o => { if (o.isMesh) { o.material = this.M.ghost; o.castShadow = o.receiveShadow = false; } }); return c; }
    // Показать деталь над мотором и её силуэт на месте. lv = 0 — только подсветить штатное место.
    preview(part, lv) {
      this.cancel(); const e = this.eng, slot = e.slotOf(part); e.fit(this.inst, this.factory);
      this.v.xray = INSIDE.includes(part) ? 1 : 0; this.dirty = 2;
      if (lv === null) return;
      const g = e.make(part, lv), cur = e.slots[slot], o = this.hover = { part, lv, g: null, cur, ghost: null, t: 0 };
      if (g === cur) { o.ghost = this._ghost(g); e.root.add(o.ghost); return; }     // уже стоит: просто светится
      if (slot === 'kit' && cur) { cur.visible = false; o.hid = cur; }
      o.ghost = this._ghost(g); e.root.add(o.ghost); o.g = g; e.root.add(g); o.lift = e.lift(part);
      if (slot === 'kit') { const k = e.slots.kit; e.slots.kit = g; e.dress(); e.slots.kit = k; }
    }
    // Убрать предпросмотр или прервать установку, вернув мотор в сохранённое состояние.
    cancel() {
      const h = this.hover, e = this.eng;
      if (this.anim) { const a = this.anim; this.anim = null; for (const p of a.pieces) { p.o.position.copy(p.p0); p.o.scale.setScalar(1); } if (a.old) { a.old.position.set(0, 0, 0); a.old.scale.setScalar(1); if (e.slots[a.slot] !== a.old) e.root.remove(a.old); } if (a.ghost) e.root.remove(a.ghost); }
      if (h) { if (h.ghost) e.root.remove(h.ghost); if (h.g) { h.g.position.set(0, 0, 0); if (e.slots[e.slotOf(h.part)] !== h.g) e.root.remove(h.g); } if (h.hid) h.hid.visible = true; this.hover = null; }
      this.v.xray = 0; this.dirty = 2;
    }
    // Анимация установки: старая деталь снимается, новая собирается по частям, болты, вспышка.
    install(part, lv, inst, snd, done) {
      const e = this.eng, slot = e.slotOf(part); this.cancel();
      const old = e.slots[slot], stockKit = slot === 'kit' && !lv ? this.factory : null, neu = slot === 'kit' && !lv ? (stockKit ? e.make(stockKit, 0) : null) : e.make(part, lv);
      this.inst = inst; e.slots[slot] = neu; if (neu && neu !== old) e.root.add(neu); e.dress(); if (old && old !== neu) e.root.add(old);
      const list = []; const grab = (o, off, at) => list.push({ o, off, at, p0: o.position.clone(), hit: false });
      const L = e.lift(part), big = [L[0] * 2.4, L[1] * 1.9, L[2] * 2.4];
      if (neu) {
        const it = neu.userData.items;
        if (it) it.forEach((p, i) => grab(p.p, [0, .42, 0], i * .85 / it.length));
        else if (part === 'plugs') { const c = []; neu.children.forEach(f => c.push(...f.children)); c.forEach((o, i) => grab(o, e.rotary ? [0, .0, .30] : [0, .30, 0], i * .8 / c.length)); }
        else { const c = neu.children.filter(o => !o.isMesh && !o.userData.keep); if (slot === 'kit' && c.length > 1) neu.children.forEach((o, i) => { const l = o.userData.lift, k = c.indexOf(o); grab(o, l ? l.map(x => x * 4.2) : big, k < 0 ? .5 : k * .34); }); else grab(neu, big, 0); }
      }
      const tRem = old && old !== neu ? .55 : .05, tIn = .62, last = list.length ? Math.max(...list.map(p => p.at)) : 0, tBolt = tRem + last + tIn, bolts = !neu ? 0 : part === 'plugs' ? 4 : 6;
      this.v.xray = INSIDE.includes(part) ? 1 : 0;
      const ghost = neu ? this._ghost(neu) : null; if (ghost) e.root.add(ghost);
      const box = neu || old, ctr = V(0, 0, 0); if (box) { box.updateMatrixWorld(true); const n = V(0, 0, 0); let c = 0; box.traverse(m => { if (m.isMesh) { m.geometry.computeBoundingSphere(); n.copy(m.geometry.boundingSphere.center).applyMatrix4(m.matrixWorld); ctr.add(n); c++; } }); ctr.multiplyScalar(1 / Math.max(1, c)); }
      this.anim = { t: 0, slot, old: old !== neu ? old : null, neu, pieces: list, tRem, tIn, tBolt, bolts, n: 0, big, ghost, ctr, snd, done, end: tBolt + bolts * .095 + .12 };
      for (const p of list) p.o.scale.setScalar(.0001);
      if (this.anim.old) snd('clunk', .7, .8);
    }
    skip() { if (this.anim) this.anim.t = Math.max(this.anim.t, this.anim.end); }
    _install(dt) {
      const a = this.anim; if (!a) return; const e = this.eng; a.t += dt; this.dirty = 2;
      if (a.old) { const k = clamp(a.t / a.tRem, 0, 1), q = ease(k); a.old.position.set(a.big[0] * q, a.big[1] * q * .8, a.big[2] * q); a.old.scale.setScalar(Math.max(.0001, 1 - Math.max(0, q - .45) / .55)); if (k >= 1) { e.root.remove(a.old); a.old.position.set(0, 0, 0); a.old.scale.setScalar(1); a.old = null; } }
      const w = V(0, 0, 0);
      for (const p of a.pieces) {
        const k = clamp((a.t - a.tRem - p.at) / a.tIn, 0, 1), q = 1 - ease(k), s = clamp(k * 5, .0001, 1);
        p.o.position.set(p.p0.x + p.off[0] * q, p.p0.y + p.off[1] * q, p.p0.z + p.off[2] * q); p.o.scale.setScalar(s);
        if (k >= 1 && !p.hit) { p.hit = true; p.o.updateMatrixWorld(true); w.setFromMatrixPosition(p.o.matrixWorld); if (p.off.length && w.distanceTo(a.ctr) > .5 || a.pieces.length === 1) w.copy(a.ctr); this.burst(w, a.pieces.length > 6 ? 5 : 12); this.shake = Math.max(this.shake, a.pieces.length > 6 ? .5 : 1.4); a.snd('clank', a.pieces.length > 6 ? .45 : .85, .8 + Math.random() * .25); }
      }
      if (a.ghost) a.ghost.traverse(o => { if (o.isMesh) o.visible = a.t < a.tBolt || a.t > a.end - .1; });
      while (a.n < a.bolts && a.t > a.tBolt + a.n * .095) { const g = a.n++ * TAU / a.bolts; w.set(a.ctr.x + Math.cos(g) * .17, a.ctr.y + .05, a.ctr.z + Math.sin(g) * .13); this.burst(w, 3); a.snd('click', .55, 1.35 + a.n * .05); }
      if (a.t >= a.end) {
        this.anim = null; for (const p of a.pieces) { p.o.position.copy(p.p0); p.o.scale.setScalar(1); } if (a.old) { e.root.remove(a.old); a.old.position.set(0, 0, 0); a.old.scale.setScalar(1); }
        if (a.ghost) { this.flash = { g: a.ghost, t: 0 }; }
        this.wave.position.copy(a.ctr); this.wave.visible = true; this.waveT = 0; this.burst(a.ctr, 26, true); this.shake = 2; a.snd('thump', .8, 1); a.snd('clunk', 1, .7);
        this.v.xray = 0; e.fit(this.inst, this.factory); a.done();
      }
    }

    // ---------- кадр ----------
    // run: rpm, redline, load, rotor, plate, on — состояние стенда. bang — хлопок в выхлопе.
    frame(dt, run, bang) {
      this.time += dt; const e = this.eng, R = this.run, v = this.v, d = VIEWS[v.name], M = this.M;
      const on = run && run.zoom ? 1 : 0; v.near += (on - v.near) * (1 - Math.exp(-dt * 3.2));
      const rpm = run ? run.rpm : 0, f = run ? rpm / run.redline : 0;
      // крен кузова от реакции мотора и дрожь на холостых
      const kick = run ? clamp((rpm - R.rpm) / Math.max(dt, .004) / 14000, -1, 1) : 0; R.rpm = rpm;
      R.roll += ((run ? kick * .020 : 0) - R.roll) * (1 - Math.exp(-dt * 11));
      const buzz = run ? (.0011 + .0012 * f) * Math.sin(this.time * (34 + 60 * f)) : 0;
      this.body.rotation.x = R.roll + buzz * .3; this.body.position.y = run ? Math.abs(buzz) * .5 : 0;
      if (e) { e.root.rotation.x = R.roll * 1.9 + buzz * 2.2; e.turn(dt, rpm, run ? run.rotor : 0); }
      this.shake = Math.max(this.shake * Math.exp(-dt * 7), run ? f * f * .9 * run.plate : 0);
      // капот
      const want = d.hood, hood = this.car.hood; v.hood += (want - v.hood) * (1 - Math.exp(-dt * 5)); if (Math.abs(want - v.hood) > .002) this.dirty = 2;
      hood.rotation.z = this.mHood.rotation.z = v.hood * HOOD; this.bay.intensity = 2.1 * v.hood;
      if (e) { const x = e.xray + (v.xray - e.xray) * (1 - Math.exp(-dt * 7)); if (Math.abs(x - e.xray) > .001 || e.xray > .001 && v.xray === 0) e.setXray(x < .004 ? 0 : x); }
      // деталь над мотором
      const h = this.hover; if (h) { h.t += dt; if (h.g) { const q = outBack(clamp(h.t / .5, 0, 1)), b = Math.sin(this.time * 1.7) * .010; h.g.position.set(h.lift[0] * q, h.lift[1] * q + b, h.lift[2] * q); this.dirty = Math.max(this.dirty, 1); } }
      M.ghost.opacity = this.flash ? .75 * (1 - this.flash.t) : .13 + .09 * Math.sin(this.time * 3.6);
      if (this.flash) { this.flash.t += dt / .7; if (this.flash.t >= 1) { this.flash.g.parent && this.flash.g.parent.remove(this.flash.g); this.flash = null; } }
      if (this.wave.visible) { this.waveT += dt / .8; this.wave.scale.setScalar(.1 + this.waveT * 1.7); this.wave.material.opacity = .8 * Math.pow(1 - clamp(this.waveT, 0, 1), 2); if (this.waveT >= 1) this.wave.visible = false; }
      this._install(dt);
      // раскалённый выпуск
      R.heat += ((run ? clamp(run.load * f * 1.7, 0, 1) : 0) - R.heat) * (1 - Math.exp(-dt * (run && run.plate > .5 ? .9 : .35))); M.iron.emissive.setRGB(R.heat * .95, R.heat * R.heat * .22, 0); M.titan.emissive.setRGB(R.heat * .75, R.heat * R.heat * .16, R.heat * .05);
      M.lamp.emissiveIntensity = run ? 2.6 : 1.5; M.tail.emissiveIntensity = run ? 1.7 : .9;
      // искры
      const s = this.sp; let live = false; for (let i = 0; i < this.nSpark; i++) if (s.l[i] > 0) { live = true; s.l[i] -= dt; s.v[i * 3 + 1] -= 4.2 * dt; for (let k = 0; k < 3; k++) s.p[i * 3 + k] += s.v[i * 3 + k] * dt; if (s.l[i] <= 0) s.p[i * 3 + 1] = -9; } if (live || this.wasLive) this.sparks.geometry.attributes.position.needsUpdate = true; this.wasLive = live;
      // пламя и дым из труб
      if(bang){this.jet=bang;this.fireAge=0;this.shake=Math.max(this.shake,1.05*bang.a);}
      const j=this.jet;
      if(j){
        const age=this.fireAge/j.life;
        const F=age>=1?0:j.a*Math.pow(1-age,.84)*(.91+.09*Math.cos(j.seed+age*23));
        for(const q of this.flames){
          const {z,i}=q.userData, side=z>0?j.right:j.left;
          const strength=side*F;
          q.visible=strength>.028;
          if(!q.visible)continue;
          const flick=Math.sin(j.seed+age*19+i*1.7+z);
          const size=(.20+.34*strength)*(1-.16*i);
          const travel=(.14+.77*strength)*j.reach*(1+.3*Math.sin(age*4.5));
          q.position.set(-2.28-(i+.2)*travel*.25,.286+i*(.006+.039*age)+flick*.021,z+.012*i*flick);
          q.material.color.setHex(i===0?0xe2edff:i===1?(j.blue?0x87baff:0xffeda0):i===2?(j.blue?0xab7dff:0xff842c):0xff5020);
          q.scale.set(size*(1.16+.24*flick),size*(.8+.14*flick),1);q.material.opacity=clamp(strength*1.6,0,1);
        }
        this.fire.color.setHex(j.blue?0x879bff:0xff812d);
        this.fire.position.z=(j.right-j.left)*.50;this.fire.intensity=F*F*8;
        this.fireAge+=dt;if(!F)this.jet=null;
      }
      this.puffT -= dt; if (run && this.puffT <= 0) { this.puffT = .10 - .06 * f; const p = this.puffs.find(p => p.userData.t > 1); if (p) p.userData = { t: 0, z: Math.random() < .5 ? .5 : -.5, v: .4 + f * 1.3 }; }
      for (const p of this.puffs) { const u = p.userData; if (u.t > 1) { p.visible = false; continue; } u.t += dt / 1.1; p.visible = true; p.position.set(-2.3 - u.v * u.t * .9, .28 + u.t * .22, u.z); p.scale.setScalar(.10 + u.t * .55); p.material.opacity = .30 * (1 - u.t); }
      this._camera(dt); if (this.dirty > 0) { this.r.shadowMap.needsUpdate = true; this.dirty--; }
      this.r.render(this.s, this.cam);
    }

    // Картинка детали для списка — та же модель, что ставится на мотор.
    thumb(id, part, lv, px = 168) {
      const M = this.M, g = new T.Group(); if (!this.engines[id]) { const e = this.engines[id] = new K.Engine(id, M); e.root.position.set(e.x, ENGINE_Y, 0); }
      const e = this.engines[id]; let az = .7, pol = 1.05;
      if (part === 'engine') { g.add(e.root); }
      else if (part === 'pistons') { const p = e.rotary ? K.rotorKit(M, lv) : K.pistonKit(M, lv); g.add(p); az = e.rotary ? .35 : .8; pol = e.rotary ? 1.35 : 1.15; }
      else if (part === 'plugs') { const p = K.plug(M), c = K.coil(M, lv); p.scale.setScalar(1.5); p.position.set(0, .005, .034); c.position.z = -.034; c.scale.setScalar(1.1); g.add(p, c); g.rotation.z = -.35; az = .5; pol = 1.2; }
      else if (part === 'turbo' || part === 'twin') { const n = part === 'twin' ? 2 : 1; for (let i = 0; i < n; i++) { const t = K.snail(M, n === 2 ? .08 : .1, lv, i ? 1 : 1); t.position.set(i * -.06, i * .05, (i - (n - 1) / 2) * .26); g.add(t); } az = .55; pol = 1.15; }
      else { const p = e.make(part, lv); if (p.parent) p.parent.remove(p); g.add(p); if (part === 'crank') { az = 1.05; pol = 1.1; } if (part === 'head' && e.rotary) { az = .5; pol = 1.25; } }
      const vis = []; g.traverse(o => { vis.push([o, o.visible]); if (o !== g) o.visible = true; });
      const s = this.ts || (this.ts = (() => { const s = new T.Scene(); s.environment = this.env; const a = new T.DirectionalLight('#fff4e6', 2.2); a.position.set(2, 3, 2); const b = new T.DirectionalLight('#7fe9dc', .9); b.position.set(-3, 1, -2); s.add(a, b); return s; })());
      s.add(g); g.updateMatrixWorld(true); const lo = V(9, 9, 9), hi = V(-9, -9, -9), q = V(0, 0, 0); g.traverse(o => { if (o.isMesh) { const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i += 5) { q.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); lo.min(q); hi.max(q); } } });
      const c = lo.clone().add(hi).multiplyScalar(.5), rad = hi.distanceTo(lo) / 2, cam = new T.PerspectiveCamera(24, 1, .01, 20), D = rad / Math.sin(12 * PI / 180) * (part === 'head' ? .82 : .90);
      cam.position.set(c.x + D * Math.sin(pol) * Math.cos(az), c.y + D * Math.cos(pol), c.z + D * Math.sin(pol) * Math.sin(az)); cam.lookAt(c);
      // рисуем в углу того же холста и сразу копируем: второй контекст WebGL не нужен
      const r = this.r, q1 = px / r.getPixelRatio(), h0 = [M.iron.emissive.getHex(), M.titan.emissive.getHex()], au = r.shadowMap.autoUpdate, nu = r.shadowMap.needsUpdate; M.iron.emissive.set(0); M.titan.emissive.set(0); r.shadowMap.needsUpdate = false;
      r.setScissorTest(true); r.setScissor(0, 0, q1, q1); r.setViewport(0, 0, q1, q1); r.setClearColor(0, 0); r.render(s, cam);
      const out = document.createElement('canvas'); out.width = out.height = px; out.getContext('2d').drawImage(r.domElement, 0, r.domElement.height - px, px, px, 0, 0, px, px);
      r.setScissorTest(false); r.setViewport(0, 0, this.W, this.H); M.iron.emissive.set(h0[0]); M.titan.emissive.set(h0[1]); r.shadowMap.needsUpdate = nu; r.shadowMap.autoUpdate = au; s.remove(g); for (const [o, x] of vis) o.visible = x;
      if (part === 'engine') { if (this.eng === e) this.bayGroup.add(e.root); } else { const p = e.cache[part + lv]; if (p) { g.remove(p); if (Object.values(e.slots).includes(p)) e.root.add(p); } }
      this.dirty = 2; return out;
    }
  }
  DR.GarageScene = GarageScene;
})(typeof window !== 'undefined' ? window : globalThis);
