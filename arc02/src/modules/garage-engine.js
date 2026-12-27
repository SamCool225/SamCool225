// Моторы пяти компоновок и все детали гаража. Каждая деталь — отдельная группа,
// поэтому её можно поднять над мотором, поставить на место и подсветить.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {}), K = DR.Garage3DKit;
  if (!K) return;
  const { T, V, add, rbox, cyl, hex, pipe, lathe, disc, bake, PI, TAU } = K;
  const { lerp } = DR.util;

  // sp — шаг цилиндров, banks — развал рядов, dh — высота плоскости блока над валом
  const LAYOUT = {
    i4: { n: 4, banks: [0], sp: .110, dh: .205, phase: [0, 180, 180, 0] },
    i6: { n: 6, banks: [0], sp: .102, dh: .205, phase: [0, 240, 120, 120, 240, 0] },
    v8: { n: 4, banks: [-PI / 4, PI / 4], sp: .115, dh: .205, phase: [0, 90, 270, 180] },
    v12: { n: 6, banks: [-PI / 6, PI / 6], sp: .100, dh: .225, phase: [0, 240, 120, 120, 240, 0] },
    rotary: { n: 2, banks: [0], sp: .15, dh: .16, phase: [0, 180] },
  };
  const LOOK = { // цвет крышек и блока у каждого мотора свой
    i16: { cover: '#22262d', block: '#7d838b' }, v8: { cover: '#3a4049', block: '#6d737b' }, rx7: { cover: '#22262d', block: '#a7adb5' },
    camaro: { cover: '#a31418', block: '#9aa0a8' }, skyline: { cover: '#8d1320', block: '#5c6168' }, hellcat: { cover: '#16181c', block: '#d2561a' },
    v12: { cover: '#b3161a', block: '#8b9097' }, race13: { cover: '#c98f2c', block: '#6d737b' },
  };
  const frame = (o, a) => { const g = new T.Group(); g.rotation.x = a; o.add(g); return g; };
  const xs = L => Array.from({ length: L.n }, (_, i) => (L.n - 1) * L.sp / 2 - i * L.sp);
  const len = L => L.n * L.sp + .05;
  const isV = L => L.banks.length > 1;
  // наружная сторона ряда: у рядного мотора выпуск справа (+z)
  const out = a => a < 0 ? -1 : 1;

  // контур корпуса роторной секции
  function oval(a, b, k = .06) { const s = new T.Shape(); for (let i = 0; i <= 64; i++) { const t = i / 64 * TAU, r = 1 - k * Math.cos(2 * t); const y = Math.cos(t) * b * r, z = Math.sin(t) * a * (2 - r); i ? s.lineTo(z, y) : s.moveTo(z, y); } return s; }
  const alongX = g => { g.rotateY(PI / 2); return g; };

  // ---------- база: блок, поддон, навесное ----------
  function buildBlock(id, L, M, own) {
    const g = new T.Group(), l = len(L), b = own.block, f = l / 2;
    if (L.phase.length === 2) { // роторный
      const sec = (w, x, m, s) => add(g, alongX(disc(oval(.125 * s, .165 * s), w, .006)), m, x, .02, 0);
      sec(.035, .155, own.casting, 1.03); sec(.07, .10, b, 1); sec(.045, .035, own.casting, 1.03); sec(.07, -.03, b, 1); sec(.035, -.09, own.casting, 1.03);
      for (let i = 0; i < 10; i++) { const t = i * TAU / 10 + .3; add(g, hex(.009, .02), M.steel, .185, .02 + Math.cos(t) * .148, Math.sin(t) * .116, 0, 0, PI / 2); }
    } else {
      add(g, rbox(l, .12, isV(L) ? .27 : .22, .02), b, 0, -.01, 0);
      for (const a of L.banks) {
        const r = frame(g, a); add(r, rbox(l, L.dh - .02, .172, .014), b, 0, L.dh / 2 + .008, 0);
        for (const x of xs(L)) { add(r, cyl(.05, .015, 20), b, x, L.dh * .55, .083, PI / 2); add(r, cyl(.05, .015, 20), b, x, L.dh * .55, -.083, PI / 2); }
        for (let i = 0; i < L.n; i++) add(r, rbox(.012, L.dh - .05, .186, .004), b, xs(L)[i] + L.sp / 2, L.dh / 2 + .01, 0);
      }
      add(g, rbox(.045, .26, isV(L) ? .26 : .20, .02), own.casting, f + .012, .05, 0);
      for (let i = 0; i < 6; i++) add(g, hex(.007, .012), M.steel, f + .038, -.05 + (i % 3) * .1, (i < 3 ? 1 : -1) * .08, 0, 0, PI / 2);
    }
    add(g, rbox(l * .94, .075, .20, .02), M.black, 0, -.105, 0); add(g, rbox(l * .45, .05, .17, .015), M.black, -l * .18, -.155, 0);
    add(g, cyl(.15, .11, 28, .10), own.casting, -f - .05, .01, 0, 0, 0, PI / 2); add(g, cyl(.075, .16, 20), own.casting, -f - .17, -.02, 0, 0, 0, PI / 2);
    // генератор и масляный фильтр
    const side = isV(L) ? -1 : -1; add(g, cyl(.048, .09, 24), M.alu, f + .0, .02, side * .175, 0, 0, PI / 2); add(g, cyl(.036, .08, 20), M.wireRed || M.red, -f * .4, -.05, -.14, PI / 2.4);
    bake(g);
    // шкивы и ремень
    const spin = [], px = f + .062;
    const pul = (r, y, z, k) => { const p = new T.Group(); p.position.set(px, y, z); p.userData.keep = true; p.userData.ratio = k; add(p, cyl(r, .028, 28), M.dark, 0, 0, 0, 0, 0, PI / 2); add(p, cyl(r * .72, .032, 28), M.steel, 0, 0, 0, 0, 0, PI / 2); for (let i = 0; i < 4; i++) add(p, cyl(r * .13, .036, 12), M.gap, 0, Math.cos(i * PI / 2) * r * .45, Math.sin(i * PI / 2) * r * .45, 0, 0, PI / 2); add(p, hex(r * .22, .045), M.steel, 0, 0, 0, 0, 0, PI / 2); bake(p); g.add(p); spin.push(p); };
    pul(.068, 0, 0, 1); pul(.044, .118, .02, 1.5); pul(.034, .02, side * .175, 2);
    const belt = new T.CatmullRomCurve3([V(0, -.070, .01), V(0, -.02, .072), V(0, .10, .066), V(0, .162, .02), V(0, .12, -.03), V(0, .056, side * .17), V(0, .02, side * .211), V(0, -.014, side * .17)], true, 'centripetal');
    const bg = new T.TubeGeometry(belt, 60, .006, 6, true); bg.scale(2, 1, 1); const bm = add(g, bg, M.rubber, px, 0, 0); bm.castShadow = true;
    return { g, spin };
  }

  // штатный выпускной коллектор (снимается под турбокомплект)
  function buildHeader(L, M, mat) {
    const g = new T.Group(), rot = L.phase.length === 2, f = len(L) / 2;
    for (const a of L.banks) {
      const r = frame(g, a), o = out(a), y = rot ? .02 : L.dh + .035, z = rot ? .125 : .095;
      for (const x of xs(L)) add(r, pipe([[x, y, o * z], [x, y + .005, o * (z + .045)], [lerp(x, -f * .5, .35), y - .06, o * (z + .075)], [lerp(x, -f * .8, .75), y - .16, o * (z + .05)], [-f * .9, y - .22, o * (z + .02)]], .0165, 20, 9), mat);
      add(r, rbox(L.n * L.sp - .01, .05, .010, .004), M.steel, 0, y, o * (z - .002)); add(r, cyl(.028, .16, 16), mat, -f - .02, y - .225, o * (z + .018), 0, 0, PI / 2);
    }
    return bake(g);
  }

  // ---------- детали ----------
  const pistonKit = (M, lv) => {
    const g = new T.Group(), m = lv ? M.alu : M.cast, r = .041;
    add(g, lathe([[0, .026], [.022, .026], [.026, .030], [r - .002, .030], [r, .028], [r, .022], [r - .002, .0215], [r - .002, .0185], [r, .018], [r, .013], [r - .002, .0125], [r - .002, .0095], [r, .009], [r, -.030], [r - .006, -.030], [r - .006, .012], [0, .012]], 32), lv === 2 ? M.gold : m);
    add(g, cyl(.011, .07, 16), M.steel, 0, -.008, 0, PI / 2);
    const rod = new T.Group(); rod.name = 'rod'; g.add(rod); rod.position.y = -.008;
    if (lv === 2) { add(rod, rbox(.022, .095, .007, .003), M.steel, 0, -.062, .009); add(rod, rbox(.022, .095, .007, .003), M.steel, 0, -.062, -.009); add(rod, rbox(.010, .095, .018, .002), M.steel, 0, -.062, 0); }
    else add(rod, rbox(.014, .095, .020, .004), lv ? M.steel : M.cast, 0, -.062, 0);
    add(rod, new T.TorusGeometry(.014, .006, 8, 20), M.steel, 0, 0, 0, 0, PI / 2); add(rod, new T.TorusGeometry(.026, .0085, 8, 24), lv ? M.steel : M.cast, 0, -.13, 0, 0, PI / 2);
    for (const z of [.028, -.028]) add(rod, hex(.006, .026), lv === 2 ? M.gold : M.dark, 0, -.13, z);
    return g;
  };
  const rotorKit = (M, lv) => {
    const g = new T.Group(), s = new T.Shape(), R = .112;
    for (let i = 0; i <= 90; i++) { const t = i / 90 * TAU, k = ((t % (TAU / 3)) - TAU / 6) / (TAU / 6), r = R * (.80 + .20 * Math.pow(Math.abs(k), 2.2)); i ? s.lineTo(Math.sin(t) * r, Math.cos(t) * r) : s.moveTo(Math.sin(t) * r, Math.cos(t) * r); }
    const hole = new T.Path(); hole.absarc(0, 0, .044, 0, TAU, true); s.holes.push(hole);
    add(g, alongX(disc(s, .055, .003)), lv === 2 ? M.alu : lv ? M.steel : M.cast);
    add(g, new T.TorusGeometry(.044, .007, 8, 40), lv === 2 ? M.gold : M.dark, .029, 0, 0, 0, PI / 2);
    for (let i = 0; i < 28; i++) { const t = i * TAU / 28; add(g, rbox(.012, .008, .005, .001), M.steel, .026, Math.cos(t) * .039, Math.sin(t) * .039, t); }
    for (let i = 0; i < 3; i++) { const t = i * TAU / 3; add(g, rbox(.064, .012, .006, .002), lv ? M.gold : M.steel, 0, Math.cos(t) * R * .985, Math.sin(t) * R * .985, t); const u = t + TAU / 6; add(g, rbox(.03, .006, .05, .003), M.gap, 0, Math.cos(u) * .0905, Math.sin(u) * .0905, u); }
    return g;
  };
  const crankKit = (L, M, lv) => {
    const g = new T.Group(), l = len(L), m = lv ? M.steel : M.cast, web = lv === 2 ? M.titan : m, rot = L.phase.length === 2;
    add(g, cyl(.024, l + .06, 24), lv ? M.chrome : m, 0, 0, 0, 0, 0, PI / 2); add(g, cyl(.016, .12, 20), lv === 2 ? M.gold : M.steel, l / 2 + .06, 0, 0, 0, 0, PI / 2);
    xs(L).forEach((x, i) => {
      const t = L.phase[i] * PI / 180, th = rot ? .016 : .036, y = Math.cos(t) * th, z = Math.sin(t) * th;
      if (rot) { add(g, cyl(.040, .062, 32), m, x, y, z, 0, 0, PI / 2); add(g, cyl(.0415, .012, 32), M.gold, x, y, z, 0, 0, PI / 2); return; }
      add(g, cyl(.021, .03, 20), M.chrome, x, y, z, 0, 0, PI / 2);
      for (const s of [1, -1]) {
        const w = new T.Shape(); w.moveTo(.022, .05); w.absarc(0, .036, .026, .5, PI - .5); w.lineTo(-.052, -.02); w.absarc(0, -.012, .058, PI + .1, -.1); w.closePath();
        const e = add(g, alongX(disc(w, lv === 2 ? .009 : .013, .002)), web, x + s * .024, 0, 0); e.rotation.x = t;
      }
    });
    add(g, cyl(lv === 2 ? .10 : .115, lv ? .014 : .024, 40), lv === 2 ? M.alu : M.dark, -l / 2 - .03, 0, 0, 0, 0, PI / 2);
    for (let i = 0; i < 8; i++) { const t = i * TAU / 8; add(g, hex(.007, .012), lv === 2 ? M.gold : M.steel, -l / 2 - .046, Math.cos(t) * .04, Math.sin(t) * .04, 0, 0, PI / 2); if (lv) add(g, cyl(.012, .003, 16), M.gap, -l / 2 - .022, Math.cos(t + .4) * .076, Math.sin(t + .4) * .076, 0, 0, PI / 2); }
    return bake(g);
  };
  const plug = M => { const g = new T.Group(); add(g, hex(.0115, .012), M.steel, 0, 0, 0); add(g, cyl(.0075, .034, 16), M.white, 0, .022, 0); add(g, cyl(.004, .01, 12), M.gold, 0, .044, 0); add(g, cyl(.0072, .026, 16), M.gold, 0, -.018, 0); add(g, cyl(.002, .008, 8), M.steel, 0, -.034, 0); return g; };
  const coil = (M, lv) => {
    const g = new T.Group(), c = lv === 2 ? M.blue : lv ? M.red : M.black;
    add(g, rbox(.034, .026, .046, .006), c, 0, .034, 0); add(g, cyl(.012, .05, 16), lv === 2 ? M.gold : M.black, 0, .004, 0); add(g, rbox(.018, .016, .022, .003), M.black, 0, .034, -.032);
    if (lv) add(g, hex(.005, .006), M.chrome, .01, .049, .016);
    if (lv === 2) add(g, rbox(.022, .004, .030, .002), M.gold, 0, .048, 0);
    return g;
  };
  function headKit(L, M, lv, own) {
    const g = new T.Group(), l = len(L);
    if (L.phase.length === 2) { // боковые плиты с окнами: Street Port и Bridge Port
      xs(L).forEach((x, i) => {
        const p = new T.Group(); p.position.set(x + (i ? -.052 : .052), .02, 0); g.add(p);
        const s = oval(.124, .164), win = (z0, z1, y0, y1) => { const h = new T.Path(); h.moveTo(z0, y0); h.quadraticCurveTo(z0 - .012, (y0 + y1) / 2, z0, y1); h.lineTo(z1, y1); h.quadraticCurveTo(z1 + .014, (y0 + y1) / 2, z1, y0); h.closePath(); s.holes.push(h); const c = h.getPoints(5).map(q => V(.0085, q.y, -q.x)); c.pop(); add(p, new T.TubeGeometry(new T.CatmullRomCurve3(c, true, 'centripetal'), 40, .0028, 6, true), lv ? M.gold : M.steel); };
        const c = new T.Path(); c.absarc(0, 0, .036, 0, TAU, true); s.holes.push(c);
        if (lv === 2) { win(.052, .078, -.02, .07); win(.088, .101, .0, .062); } else win(.056, lv ? .090 : .078, -.01, lv ? .062 : .042);
        add(p, alongX(disc(s, .012, .002)), lv === 2 ? M.white : lv ? M.castAlu : own.casting); add(p, alongX(new T.CircleGeometry(.10, 40)), M.gap, -.0065, .02, 0);
        for (let k = 0; k < 8; k++) { const t = k * TAU / 8 + .2; add(p, hex(.006, .02), lv ? M.gold : M.steel, 0, Math.cos(t) * .145, Math.sin(t) * .108, 0, 0, PI / 2); }
        bake(p);
      });
      return g;
    }
    for (const a of L.banks) {
      const r = frame(g, a), h = L.dh + .045, c = L.dh + .108, in_ = -out(a);
      add(r, rbox(l, .075, .188, .012), lv === 2 ? M.alu : lv ? M.steel : own.casting, 0, h, 0);
      for (const x of xs(L)) { add(r, cyl(.021, .012, 20), M.gap, x, h - .006, in_ * .095, PI / 2); add(r, cyl(.018, .012, 20), M.gap, x, h - .006, -in_ * .095, PI / 2); }
      const cov = lv === 2 ? M.alu : lv ? M.crackle : own.cover;
      add(r, rbox(l * .97, .05, .162, .018), cov, 0, c, 0);
      if (lv === 2) { for (const s of [1, -1]) { add(r, rbox(l * .84, .006, .034, .003), M.satin, 0, c + .025, s * .046); for (let i = 0; i < 9; i++) add(r, rbox(.008, .010, .036, .002), M.alu, (i - 4) * l * .10, c + .026, s * .046); } add(r, rbox(l * .90, .010, .026, .003), M.blue, 0, c + .026, 0); }
      else { for (let i = 0; i < (lv ? 5 : 3); i++) add(r, rbox(l * .78, .009, .006, .002), lv ? M.alu : own.cover, 0, c + .027, (i - (lv ? 2 : 1)) * (lv ? .024 : .044)); }
      add(r, cyl(.019, .02, 20), lv === 2 ? M.gold : lv ? M.alu : M.black, -l * .38, c + .034, in_ * .045);
      for (let i = 0; i <= L.n; i++) for (const s of [1, -1]) add(r, hex(.0058, .012), lv === 2 ? M.gold : M.steel, (i - L.n / 2) * L.sp * .96, c + .012, s * .078);
      if (lv) for (const s of [1, -1]) { // разрезные шестерни распредвалов
        const w = new T.Group(); w.position.set(l / 2 + .026, c - .018, s * .044); r.add(w); w.userData.spinCam = true;
        const m = lv === 2 ? (s > 0 ? M.gold : M.titan) : M.steel;
        add(w, new T.TorusGeometry(.031, .0065, 8, 32), m, 0, 0, 0, 0, PI / 2); for (let i = 0; i < 5; i++) { const t = i * TAU / 5; add(w, rbox(.008, .028, .008, .002), m, 0, Math.cos(t) * .016, Math.sin(t) * .016, t); } add(w, cyl(.012, .014, 20), M.dark, 0, 0, 0, 0, 0, PI / 2);
      } else add(r, rbox(.03, .085, .15, .012), M.black, l / 2 + .022, c - .022, 0);
    }
    return bake(g);
  }
  function filterCone(M, lv, r = .058, h = .13) {
    const g = new T.Group(), n = 72, geo = new T.CylinderGeometry(r * .62, r, h, n, 6, true), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = (i % (n + 1)) % 2 ? .90 : 1; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } geo.computeVertexNormals();
    add(g, geo, lv === 2 ? M.red : M.blueCloth); add(g, cyl(r * .66, .014, 32, r * .60), lv === 2 ? M.carbon : M.alu, 0, h / 2 + .005, 0); add(g, cyl(r * 1.05, .02, 32), M.rubber, 0, -h / 2 - .006, 0);
    if (lv === 2) add(g, new T.TorusGeometry(r * .5, .004, 8, 32), M.gold, 0, h / 2 + .013, 0, PI / 2);
    g.rotation.z = -PI / 2; return g;
  }
  // впуск: ресивер с раннерами и отдельно труба с фильтром
  function intakeKit(L, M, lv, own) {
    const g = new T.Group(), l = len(L), v = isV(L), rot = L.phase.length === 2, m = lv === 2 ? M.carbon : lv ? M.alu : M.black, rm = lv === 2 ? M.alu : lv ? M.alu : M.satin;
    const pl = new T.Group(); pl.name = 'plenum'; g.add(pl);
    const top = v ? (L.dh + .07) * Math.cos(L.banks[1]) + .045 : rot ? .20 : L.dh + .085, z0 = v ? 0 : -.225;
    if (v) {
      for (const a of L.banks) for (const x of xs(L)) { const s = Math.sin(a), c = Math.cos(a), y = L.dh + .04, z = -out(a) * .096; add(pl, pipe([[x, y * c - z * s, y * s + z * c], [x, y * c - z * s + .035, (y * s + z * c) * .7], [x, top, out(a) * .035]], .019, 12, 10), rm); }
      add(pl, rbox(l * .92, .072, .135, .028), m, 0, top + .012, 0);
      if (lv) for (let i = 0; i < 6; i++) add(pl, rbox(.010, .008, .10, .003), lv === 2 ? M.gold : M.satin, (i - 2.5) * l * .13, top + .050, 0); else add(pl, rbox(l * .55, .012, .07, .005), M.satin, 0, top + .05, 0);
    } else {
      for (const x of xs(L)) { const y = rot ? .085 : L.dh + .04, z = rot ? -.105 : -.096; add(pl, pipe([[x, y, z], [x, y + .012, z - .05], [x, lerp(y, top, .6), z0 + .035], [x, top - .01, z0]], .021, 16, 12), rm); if (lv === 2) { add(pl, lathe([[.026, 0], [.018, -.03], [.0165, -.03], [.024, .0]], 24), M.gold, x, top + .062, z0); } }
      add(pl, rbox(l * .94, .080, .098, .032), m, 0, top, z0); if (!lv) for (let i = 0; i < 4; i++) add(pl, rbox(.008, .086, .104, .003), M.satin, (i - 1.5) * l * .2, top, z0);
    }
    const f = l / 2, ty = v ? top + .012 : top;
    add(pl, cyl(.036, .05, 28), lv === 2 ? M.gold : M.alu, f - (v ? 0 : .002), ty, z0, 0, 0, PI / 2); add(pl, rbox(.012, .08, .08, .008), M.alu, f + .025, ty, z0);
    bake(pl);
    const pf = new T.Group(); pf.name = 'filter'; g.add(pf);
    const fx = f + .17, fy = .10, fz = -.35;
    if (lv) {
      add(pf, pipe([[f + .03, ty, z0], [f + .09, ty, z0], [f + .15, lerp(ty, fy, .45), lerp(z0, fz, .4)], [f + .15, fy, lerp(z0, fz, .85)], [fx - .03, fy, fz - .01]], .031, 30, 18), lv === 2 ? M.carbon : M.alu);
      add(pf, cyl(.0345, .03, 24), M.hose, f + .05, ty, z0, 0, 0, PI / 2); add(pf, cyl(.0355, .005, 24), M.chrome, f + .04, ty, z0, 0, 0, PI / 2); add(pf, cyl(.0355, .005, 24), M.chrome, f + .06, ty, z0, 0, 0, PI / 2);
      const c = filterCone(M, lv, lv === 2 ? .072 : .058, lv === 2 ? .15 : .13); c.position.set(fx + .05, fy, fz - .015); pf.add(c);
    } else {
      add(pf, pipe([[f + .03, ty, z0], [f + .09, ty, z0], [f + .13, lerp(ty, fy, .5), lerp(z0, fz, .5)], [fx - .06, fy + .03, fz]], .029, 24, 14), M.rubber); add(pf, rbox(.16, .13, .15, .015), M.black, fx + .01, fy - .01, fz); for (let i = 0; i < 4; i++) add(pf, rbox(.14, .006, .008, .002), M.satin, fx + .01, fy + .057, fz + (i - 1.5) * .032);
    }
    bake(pf); pf.userData.lift = [.10, .06, -.06];
    return g;
  }
  // улитка: спираль с растущим сечением и раструб
  function volute(r, mat, dir) {
    const N = 40, S = 14, p = [], ix = [];
    for (let i = 0; i <= N; i++) { const t = i / N, a = t * TAU * .97, rho = r * (.13 + .235 * t), R = r * .60 + rho * .55; for (let j = 0; j <= S; j++) { const b = j / S * TAU, q = R + Math.cos(b) * rho; p.push(Math.sin(b) * rho * 1.02, Math.cos(a) * q, Math.sin(a) * q * dir); } }
    for (let i = 0; i < N; i++) for (let j = 0; j < S; j++) { const a = i * (S + 1) + j, b = a + S + 1; dir > 0 ? ix.push(a, a + 1, b, b, a + 1, b + 1) : ix.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(p.length / 3 * 2), 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
  }
  // турбина целиком: ось вдоль x, компрессор впереди (+x). r — радиус холодной улитки.
  function snail(M, r, lv, dir = 1) {
    const g = new T.Group(), cold = lv === 2 ? M.alu : M.castAlu, hot = lv === 2 ? M.titan : M.iron, wheel = new T.Group();
    add(g, volute(r, cold, dir), cold, r * .52, 0, 0); add(g, cyl(r * .66, r * .30, 36), cold, r * .52, 0, 0, 0, 0, PI / 2);
    add(g, cyl(r * .36, r * .55, 24, r * .33), cold, r * .52, r * .55, dir * -r * .98, PI / 2); add(g, cyl(r * .40, r * .10, 24), M.hose, r * .52, r * .55, dir * -r * 1.24, PI / 2);
    add(g, lathe([[r * .66, r * .10], [r * .60, r * .30], [r * .52, r * .50], [r * .54, r * .54], [r * .48, r * .54], [r * .44, r * .34], [r * .46, r * .06]], 40), cold, r * .52, 0, 0, 0, 0, -PI / 2);
    wheel.position.x = r * .88; add(wheel, cyl(r * .15, r * .34, 20, r * .07), lv === 2 ? M.gold : M.steel, 0, 0, 0, 0, 0, -PI / 2);
    for (let i = 0; i < 11; i++) { const t = i * TAU / 11, b = add(wheel, rbox(r * .24, r * .30, r * .025, .001), lv === 2 ? M.gold : M.steel); b.position.set(-r * .02, Math.cos(t) * r * .27, Math.sin(t) * r * .27); b.rotation.set(t, .55, 0, 'XYZ'); }
    add(wheel, cyl(r * .44, .003, 32), M.gap, -r * .16, 0, 0, 0, 0, PI / 2); bake(wheel); wheel.userData.keep = true; wheel.userData.turbine = true; g.add(wheel);
    add(g, cyl(r * .34, r * .42, 24), M.dark, 0, 0, 0, 0, 0, PI / 2); for (let i = -1; i <= 1; i++) add(g, cyl(r * .42, r * .05, 28), M.steel, i * r * .11, 0, 0, 0, 0, PI / 2);
    add(g, volute(r * .92, hot, -dir), hot, -r * .56, 0, 0); add(g, cyl(r * .60, r * .34, 36), hot, -r * .56, 0, 0, 0, 0, PI / 2); add(g, cyl(r * .47, r * .34, 28), hot, -r * .96, 0, 0, 0, 0, PI / 2); add(g, cyl(r * .56, r * .06, 28), M.steel, -r * 1.08, 0, 0, 0, 0, PI / 2);
    for (let i = 0; i < 6; i++) { const t = i * TAU / 6; add(g, hex(.0055, .012), lv === 2 ? M.gold : M.steel, r * .70, Math.cos(t) * r * .58, Math.sin(t) * r * .58, 0, 0, PI / 2); }
    add(g, cyl(r * .22, r * .5, 20), lv === 2 ? M.blue : M.gold, r * .1, r * .95, dir * r * .45, .3, 0, PI / 2);  // актуатор
    return g;
  }
  function intercooler(M, lv, x) { // стоит в носу машины, координаты — от мотора
    const g = new T.Group(), h = lv === 2 ? .19 : .14, y = -.02;
    add(g, rbox(.055, h, .74, .008), M.alu, x, y, 0); for (let i = 0; i < 7; i++) add(g, rbox(.060, .006, .72, .002), M.satin, x, y - h / 2 + (i + .5) * h / 7, 0);
    for (const s of [1, -1]) add(g, rbox(.065, h + .02, .07, .022), lv === 2 ? M.carbon : M.castAlu, x, y, s * .40);
    return g;
  }
  const clampRing = (g, M, x, y, z, r, ax) => add(g, new T.TorusGeometry(r, .003, 6, 28), M.chrome, x, y, z, ax === 'z' ? 0 : ax === 'y' ? PI / 2 : 0, ax === 'x' ? PI / 2 : 0, 0);
  function turboKit(L, M, lv, twin) {
    const g = new T.Group(), v = isV(L), rot = L.phase.length === 2, l = len(L), f = l / 2, r = twin ? [.062, .070, .078][lv] : lv === 2 ? .128 : .102;
    const hot = lv === 2 ? M.titan : M.iron, cp = lv === 2 ? M.alu : M.castAlu, pr = twin ? .023 : lv === 2 ? .034 : .028;
    const spots = []; // [x, y, z, сторона, порты]
    if (v) { if (twin) for (const s of [-1, 1]) spots.push([f + .10, .10, s * .30, s, xs(L), s]); else spots.push([f + .13, .13, .25, 1, xs(L), 0]); }
    else { const X = xs(L), z = rot ? .25 : .255, y = rot ? .06 : L.dh - .015; if (twin) { const h = X.length / 2; spots.push([l * .26, y, z, 1, X.slice(0, h), 1], [-l * .30, y, z, 1, X.slice(h), 1]); } else spots.push([.05, y + (lv === 2 ? .01 : 0), z + .02, 1, X, 1]); }
    // 1. коллектор
    const man = new T.Group(); g.add(man);
    for (const [x, y, z, s, ports, bank] of spots) for (const a of L.banks) {
      if (v && twin && out(a) !== bank) continue;
      const o = out(a), py = rot ? .02 : L.dh + .035, pz = o * (rot ? .125 : .095), S = Math.sin(a), C = Math.cos(a);
      for (const px of ports) {
        const y1 = py * C - pz * S, z1 = py * S + pz * C, y2 = (py - .01) * C - (pz + o * .055) * S, z2 = (py - .01) * S + (pz + o * .055) * C, tx = x - r * .56;
        if (v) add(man, pipe([[px, y1, z1], [px, y2, z2], [lerp(px, tx, .45), lerp(y2, y, .4) - .02, lerp(z2, o === s || twin ? z : -.20, .5)], ...(o === s || twin ? [] : [[f + .10, -.03, -.14], [f + .12, -.02, .10]]), [tx, y - r * .55, z]], .0145, 26, 8), hot);
        else add(man, pipe([[px, y1, z1], [px, y1 + .004, z1 + .035], [lerp(px, tx, .6), lerp(y1, y - r * .5, .55), z1 + .06], [tx, y - r * .62, z - r * .15]], .0155, 20, 9), hot);
      }
      const fr = frame(man, a); add(fr, rbox(L.n * L.sp - .01, .05, .010, .004), M.steel, 0, py, pz);
    }
    bake(man);
    // 2. улитки
    for (const [x, y, z, s] of spots) { const t = snail(M, r, lv, v ? s : 1); t.position.set(x, y, z); bake(t); g.add(t); t.userData.lift = [.02, .10, s * .08]; }
    // 3. выпуск, холодные трубы, интеркулер
    const cold = new T.Group(); g.add(cold); cold.userData.lift = [.16, .02, 0];
    const ix = L.nose; cold.add(intercooler(M, lv, ix));
    for (const [x, y, z, s] of spots) {
      const tz = z - (v ? s : 1) * r * 1.3, sgn = v ? s : 1, py = y + r * .55;
      add(cold, pipe([[x + r * .52, py, z - sgn * r * 1.30], [x + r * .52, py + .012, tz - sgn * .03], [lerp(x, ix, .45), .10, sgn * .20], [ix - .03, .02, sgn * .33], [ix, .0, sgn * .40]], pr, 34, 14), cp);
      add(man, pipe([[x - r * 1.05, y, z], [x - r * 1.35, y - .005, z], [x - r * 1.9, y - .10, z - sgn * .01], [Math.min(x - r * 2.4, -f * .7), -.12, z - sgn * .05], [-f - .12, -.15, sgn * .17]], twin ? .024 : .034, 26, 14), hot);
    }
    bake(man);
    if (twin || v) { /* вторая сторона уже подведена */ }
    // труба к дросселю
    const top = v ? (L.dh + .07) * Math.cos(L.banks[1]) + .057 : rot ? .20 : L.dh + .085, z0 = v ? 0 : -.225;
    add(cold, pipe([[ix, .0, -.40], [ix - .06, .04, -.38], [f + .17, .10, -.33], [f + .13, top - .02, lerp(z0, -.33, .35)], [f + .035, top, z0]], pr + .002, 34, 16), cp);
    add(cold, cyl(pr + .006, .035, 24), M.hose, f + .06, top, z0, 0, 0, PI / 2); clampRing(cold, M, f + .046, top, z0, pr + .008, 'x'); clampRing(cold, M, f + .074, top, z0, pr + .008, 'x');
    add(cold, cyl(.022, .045, 24), lv === 2 ? M.gold : M.blue, f + .155, .135, -.315, .4, 0, .3); add(cold, cyl(.026, .008, 24), M.alu, f + .160, .158, -.305, .4, 0, .3); // клапан сброса
    bake(cold);
    return g;
  }
  function scKit(L, M, lv, stock) {
    const g = new T.Group(), v = isV(L), rot = L.phase.length === 2, l = len(L), f = l / 2, big = lv === 2 || stock, w = big ? .165 : .135, h = big ? .125 : .10, sl = Math.min(l * .84, .46);
    const y = v ? (L.dh + .07) * Math.cos(L.banks[1]) + .02 + h / 2 : rot ? .19 : L.dh + .07, z = v ? 0 : -.235, body = stock ? M.satin : lv === 2 ? M.alu : M.castAlu;
    const box = new T.Group(); g.add(box);
    add(box, rbox(sl, h * .72, w, .022), body, 0, y, z); for (const s of [1, -1]) add(box, cyl(h * .47, sl, 32), body, 0, y - .002, z + s * w * .24, 0, 0, PI / 2);
    for (let i = 0; i < 9; i++) add(box, rbox(.009, h * .98, w * 1.05, .004), body, (i - 4) * sl * .105, y + .002, z);
    for (const s of [1, -1]) for (let i = 0; i < 5; i++) add(box, hex(.006, .012), lv === 2 && !stock ? M.gold : M.steel, (i - 2) * sl * .22, y - h * .34, z + s * (w / 2 + .012), PI / 2);
    // впускные каналы к головкам
    if (v) add(box, rbox(sl * .96, .05, .17, .012), M.castAlu, 0, y - h / 2 - .012, z); else for (const x of xs(L)) add(box, pipe([[x, (rot ? .085 : L.dh + .04), rot ? -.105 : -.096], [x, y - .02, z + .10], [x * .8, y - .01, z + .05]], .020, 10, 10), M.castAlu);
    add(box, cyl(.038, f - sl / 2 + .07, 28), body, (sl / 2 + f + .07) / 2, y, z, 0, 0, PI / 2);
    // верх: у II открытый ковш с заслонками
    const top = new T.Group(); g.add(top); top.userData.lift = [0, .10, 0];
    if (stock) { add(top, rbox(sl * .92, .022, w * .92, .01), M.black, 0, y + h / 2 + .008, z); add(top, rbox(sl * .62, .006, .03, .002), M.red, 0, y + h / 2 + .021, z); for (let i = 0; i < 7; i++) add(top, rbox(.010, .010, w * .8, .003), M.satin, (i - 3) * sl * .12, y + h / 2 + .02, z); }
    else if (lv === 2) {
      add(top, rbox(.17, .035, .13, .01), M.alu, 0, y + h / 2 + .018, z);
      const s = new T.Shape(); s.moveTo(-.10, 0); s.lineTo(.075, 0); s.lineTo(.11, .085); s.quadraticCurveTo(.02, .11, -.10, .055); s.closePath();
      const sc = new T.ExtrudeGeometry(s, { depth: .15, bevelEnabled: true, bevelThickness: .008, bevelSize: .008, bevelSegments: 2 }); sc.translate(0, 0, -.075); add(top, sc, M.carbon, 0, y + h / 2 + .035, z);
      add(top, rbox(.006, .066, .142, .003), M.gap, .101, y + h / 2 + .080, z, 0, 0, -.38); for (let i = -1; i <= 1; i++) { add(top, cyl(.020, .006, 24), M.red, .108, y + h / 2 + .080, z + i * .047, 0, 0, PI / 2 - .38); } add(top, cyl(.004, .146, 8), M.chrome, .112, y + h / 2 + .080, z, PI / 2);
    } else { add(top, rbox(sl * .5, .026, w * .7, .01), M.alu, -sl * .1, y + h / 2 + .012, z); add(top, cyl(.034, .07, 28), M.alu, sl * .22, y + h / 2 + .018, z, 0, 0, PI / 2); }
    bake(top);
    bake(box);
    // шкив и ремень от коленвала
    const px = f + .092, p = new T.Group(); p.position.set(px, y, z); p.userData.keep = true; p.userData.ratio = 2.2; const pr = big ? .034 : .042;
    add(p, cyl(pr, .034, 32), lv === 2 && !stock ? M.gold : M.steel, 0, 0, 0, 0, 0, PI / 2); for (let i = 0; i < 6; i++) { const t = i * TAU / 6; add(p, cyl(pr * .17, .038, 12), M.gap, 0, Math.cos(t) * pr * .6, Math.sin(t) * pr * .6, 0, 0, PI / 2); } bake(p); g.add(p);
    const d = new T.Group(); d.position.set(px, 0, 0); d.userData.keep = true; d.userData.ratio = 1; add(d, cyl(.066, .034, 32), M.dark, 0, 0, 0, 0, 0, PI / 2); add(d, cyl(.05, .038, 32), M.steel, 0, 0, 0, 0, 0, PI / 2); add(d, rbox(.041, .008, .085, .002), M.dark); bake(d); g.add(d);
    const n = V(0, y, z).normalize(), q = V(0, -n.z, n.y), at = (c, k, rr) => V(0, c.y + q.y * k * rr, c.z + q.z * k * rr), A = V(0, 0, 0), B = V(0, y, z), e = (c, k, rr) => V(0, c.y + n.y * k * rr, c.z + n.z * k * rr);
    const curve = new T.CatmullRomCurve3([e(A, -1, .069), at(A, 1, .069), at(A.clone().lerp(B, .5), 1, .053), at(B, 1, pr + .003), e(B, 1, pr + .003), at(B, -1, pr + .003), at(A.clone().lerp(B, .5), -1, .053), at(A, -1, .069)], true, 'centripetal');
    const bg = new T.TubeGeometry(curve, 60, .0055, 6, true); bg.scale(2.6, 1, 1); const b = new T.Group(); add(b, bg, M.rubber, px, 0, 0); g.add(b);
    return g;
  }

  // ---------- сборка мотора ----------
  class Engine {
    constructor(id, M) {
      this.id = id; this.def = DR.engineDef(id); const L = this.L = Object.assign({}, LAYOUT[this.def.layout]), look = LOOK[id];
      this.x = .97 + len(L) / 2; L.nose = 2.05 - this.x;   // место в отсеке и расстояние до интеркулера
      this.M = M; this.root = new T.Group(); this.len = len(this.L); this.rotary = this.L.phase.length === 2;
      // собственные материалы корпуса: их делаем прозрачными, когда смотрим внутрь
      const own = this.own = { block: M.std(look.block, .55, look.block === '#d2561a' ? .25 : .75, { bumpMap: M.grain, bumpScale: .6 }), casting: M.std('#9da3ab', .5, .85, { bumpMap: M.grain, bumpScale: .5 }), cover: M.std(look.cover, .5, .3, { bumpMap: M.grain, bumpScale: 1.1 }) };
      this.shell = [own.block, own.casting, own.cover];
      const b = buildBlock(id, this.L, M, own); this.base = b.g; this.spin = b.spin; this.root.add(b.g);
      this.header = buildHeader(this.L, M, M.steel); this.root.add(this.header);
      this.slots = {}; this.cache = {}; this.level = {}; this.angle = 0; this.turbines = 0; this.xray = 0;
      shadow(this.root);
    }
    // Построить деталь ступени lv (0 — штатная). Для наддува 0 — заводской комплект.
    make(part, lv) {
      const { L, M, own } = this, key = part + lv;
      if (this.cache[key]) return this.cache[key];
      let g;
      if (part === 'pistons') { g = new T.Group(); g.userData.items = []; for (const a of L.banks) { const f = frame(g, a); xs(L).forEach((x, i) => { const p = this.rotary ? rotorKit(M, lv) : pistonKit(M, lv); const rod = p.children.find(c => c.name === 'rod'); if (rod) { bake(rod); rod.userData.keep = true; } bake(p); p.position.x = x; f.add(p); g.userData.items.push({ p, rod, a, ph: L.phase[i] * PI / 180 }); }); } }
      else if (part === 'crank') g = crankKit(L, M, lv);
      else if (part === 'plugs') { g = new T.Group(); for (const a of L.banks) { const f = frame(g, a); for (const x of xs(L)) for (const k of this.rotary ? [-1, 1] : [0]) { const c = new T.Group(); c.add(coil(M, lv)); const q = plug(M); q.position.y = -.05; c.add(q); if (this.rotary) { c.position.set(x + .02, .02 + k * .034, .128); c.rotation.x = PI / 2; } else c.position.set(x, L.dh + .122, 0); bake(c); f.add(c); } } }
      else if (part === 'head') g = headKit(L, M, lv, own);
      else if (part === 'intake') g = intakeKit(L, M, lv, own);
      else if (part === 'sc') g = scKit(L, M, lv || 1, !lv);
      else g = turboKit(L, M, lv, part === 'twin');
      g.userData.part = part; g.userData.lv = lv; shadow(g);
      return this.cache[key] = g;
    }
    // Что стоит на моторе. factory — заводской наддув ('twin' | 'sc' | null).
    fit(inst, factory) {
      const kit = DR.kitOf(inst), want = {};
      for (const p of ['pistons', 'crank', 'head', 'plugs', 'intake']) want[p] = [p, inst[p] | 0];
      want.kit = kit ? [kit, inst[kit]] : factory ? [factory, 0] : null;
      for (const s of Object.keys(want)) this.put(s, want[s]);
      this.dress();
    }
    put(slot, w) {
      const old = this.slots[slot], g = w ? this.make(w[0], w[1]) : null;
      if (old === g) return g;
      if (old) this.root.remove(old);
      this.slots[slot] = g; if (g) this.root.add(g);
      return g;
    }
    // коллектор и ресивер уступают место наддуву
    dress() {
      const k = this.slots.kit, kind = k && k.parent ? k.userData.part : null, i = this.slots.intake;
      this.header.visible = !kind || kind === 'sc';
      if (i) { const pl = i.children.find(c => c.name === 'plenum'), pf = i.children.find(c => c.name === 'filter'); pl.visible = kind !== 'sc'; pf.visible = !kind || kind === 'sc'; }
    }
    slotOf(part) { return ['turbo', 'twin', 'sc'].includes(part) ? 'kit' : part; }
    // куда поднимается деталь на предпросмотре
    lift(part) { const v = isV(this.L); return { pistons: [0, .30, 0], crank: [0, .44, 0], head: [0, .21, 0], plugs: [0, .20, 0], intake: v ? [0, .20, 0] : [0, .20, -.10], turbo: v ? [.10, .20, .08] : [0, .18, .16], twin: v ? [.08, .20, 0] : [0, .18, .16], sc: v ? [0, .22, 0] : [0, .20, -.12] }[part]; }
    setXray(v) {
      this.xray = v;
      for (const m of this.shell) { const t = v > .01; if (m.transparent !== t) { m.transparent = t; m.depthWrite = !t; m.needsUpdate = true; } m.opacity = 1 - .90 * v; }
    }
    // вращение: rpm — обороты стенда, turbo — доля оборотов турбины
    turn(dt, rpm, turbo) {
      const d = Math.min(rpm, 4200) / 60 * TAU * dt * .22; this.angle = (this.angle + d) % (TAU * 3); this.turbines += turbo * 46 * dt;
      for (const p of this.spin) p.rotation.x = this.angle * p.userData.ratio;
      const k = this.slots.kit; if (k) k.traverse(o => { if (o.userData.turbine) o.rotation.x = this.turbines; else if (o.userData.ratio) o.rotation.x = this.angle * o.userData.ratio; });
      this.pose();
    }
    pose() {
      const A = this.angle, c = this.slots.crank, p = this.slots.pistons; if (c) c.rotation.x = A;
      if (p) for (const { p: g, rod, a, ph } of p.userData.items) {
        if (this.rotary) { g.position.y = .0 + Math.cos(A + ph) * .016; g.position.z = Math.sin(A + ph) * .016; g.rotation.x = (A + ph) / 3; continue; }
        const f = A + ph - a, r = .036, l = .13, s = Math.sin(f) * r; g.position.y = Math.cos(f) * r + Math.sqrt(l * l - s * s) + .008; if (rod) rod.rotation.x = -Math.asin(s / l);
      }
    }
  }
  function shadow(o) { o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); }

  Object.assign(K, { Engine, pistonKit, rotorKit, plug, coil, snail, shadow });
})(typeof window !== 'undefined' ? window : globalThis);
