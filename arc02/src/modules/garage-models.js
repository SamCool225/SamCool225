// Геометрия гаража: машина, моторы и детали. Всё строится кодом, без загрузки файлов.
// Оси: x — вперёд, y — вверх, z — вправо, метры. Мотор строится вокруг оси коленвала.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {});
  const { clamp, lerp } = DR.util;
  const PI = Math.PI, TAU = PI * 2;
  const T = G.THREE;
  if (!T) return;

  // ---------- материалы ----------
  function canvasTex(w, h, draw, opt) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4;
    if (!opt || !opt.data) t.colorSpace = T.SRGBColorSpace;
    if (opt && opt.repeat) t.repeat.set(opt.repeat[0], opt.repeat[1]);
    return t;
  }
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function materials() {
    const std = (color, roughness, metalness, o) => new T.MeshStandardMaterial(Object.assign({ color, roughness, metalness }, o));
    const phys = (color, roughness, metalness, o) => new T.MeshPhysicalMaterial(Object.assign({ color, roughness, metalness, clearcoat: 1, clearcoatRoughness: .05 }, o));
    const grain = canvasTex(128, 128, (x, w, h) => { const d = x.createImageData(w, h); for (let i = 0; i < d.data.length; i += 4) { const v = 110 + rnd() * 90; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); }, { data: true, repeat: [3, 3] });
    const weave = canvasTex(64, 64, x => { x.fillStyle = '#101216'; x.fillRect(0, 0, 64, 64); for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { x.fillStyle = (i + j) % 4 < 2 ? '#2b2f37' : '#15181d'; x.fillRect(i * 8, j * 8, 8, 8); } }, { repeat: [26, 26] });
    const cast = { bumpMap: grain, bumpScale: .6 };
    return {
      paint: phys('#e2461c', .38, .35), stripe: phys('#fff0df', .4, .1),
      glass: std('#06080b', .05, .2, { envMapIntensity: 1.5 }), gap: new T.MeshBasicMaterial({ color: '#020203' }),
      black: std('#15171b', .55, .15), satin: std('#1c1f25', .38, .5), rubber: std('#0c0d0f', .86, 0), well: std('#050607', 1, 0, { side: T.DoubleSide }),
      chrome: std('#eef1f5', .1, 1), steel: std('#a2a8b0', .32, 1), cast: std('#8b9097', .58, .8, cast), iron: std('#6a5548', .62, .75, cast),
      alu: std('#d3d8df', .24, 1), dark: std('#2b2f36', .48, .75), gold: std('#e0a83c', .24, 1), blue: std('#2a62ff', .28, .9), titan: std('#8c79b8', .25, 1),
      castAlu: std('#a9afb7', .44, .9, cast), white: std('#f2f2ee', .3, 0), blueCloth: std('#1f55c8', .8, 0),
      red: std('#c4161f', .4, .25), crackle: std('#b01c1c', .55, .1, { bumpMap: grain, bumpScale: 1.6 }), hose: std('#1549b8', .5, .05), wire: std('#e23b2a', .5, 0),
      carbon: phys('#ffffff', .45, .3, { map: weave, clearcoatRoughness: .08 }), brake: std('#73777d', .35, .9), caliper: std('#ffd640', .35, .2),
      lamp: std('#fff8e0', .2, 0, { emissive: '#fff3cf', emissiveIntensity: 1.6 }), tail: std('#ff2418', .3, 0, { emissive: '#ff1408', emissiveIntensity: 1.1 }),
      ghost: new T.MeshBasicMaterial({ color: '#3fe0c5', transparent: true, opacity: .2, depthWrite: false, blending: T.AdditiveBlending }),
      std, phys, grain,
    };
  }

  // ---------- кирпичики ----------
  const V = (x, y, z) => new T.Vector3(x, y, z);
  function add(g, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m;
  }
  const cache = new Map();
  const memo = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
  // скруглённый параллелепипед: x — длина, y — высота, z — ширина
  const rbox = (l, h, w, r = .012) => memo(`b${l}|${h}|${w}|${r}`, () => {
    r = Math.min(r, l / 2.2, h / 2.2, w / 2.2);
    const a = l / 2 - r, b = h / 2 - r, s = new T.Shape(), q = r;
    s.moveTo(-a - q + q, -b - q); s.lineTo(a, -b - q); s.absarc(a, -b, q, -PI / 2, 0); s.lineTo(a + q, b); s.absarc(a, b, q, 0, PI / 2);
    s.lineTo(-a, b + q); s.absarc(-a, b, q, PI / 2, PI); s.lineTo(-a - q, -b); s.absarc(-a, -b, q, PI, 1.5 * PI);
    const g = new T.ExtrudeGeometry(s, { depth: Math.max(w - 2 * r * .7, .0005), bevelEnabled: true, bevelThickness: r * .7, bevelSize: r * .5, bevelOffset: -r * .5, bevelSegments: 2, curveSegments: 4 });
    g.translate(0, 0, -(w - 2 * r * .7) / 2); return g;
  });
  const cyl = (r, h, seg = 24, r2) => memo(`c${r}|${h}|${seg}|${r2}`, () => new T.CylinderGeometry(r2 === undefined ? r : r2, r, h, seg));
  const hex = (r, h) => cyl(r, h, 6);
  const pipe = (pts, r, seg = 28, rs = 10) => new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => V(...p)), false, 'centripetal'), seg, r, rs);
  const lathe = (pts, seg = 32) => new T.LatheGeometry(pts.map(p => new T.Vector2(p[0], p[1])), seg);
  const disc = (shape, depth, bevel = .004) => { const g = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 20 }); g.translate(0, 0, -depth / 2); return g; };

  // Слить неподвижные меши по материалам: сотни деталей рисуются десятком вызовов.
  function bake(root) {
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert(), by = new Map(), drop = [];
    root.traverse(o => {
      if (!o.isMesh) return;
      for (let p = o; p && p !== root; p = p.parent) if (p.userData.keep) return;
      if (!by.has(o.material)) by.set(o.material, []);
      by.get(o.material).push(o); drop.push(o);
    });
    for (const [mat, list] of by) {
      let nv = 0, ni = 0;
      const gs = list.map(o => { const g = o.geometry, m = new T.Matrix4().multiplyMatrices(inv, o.matrixWorld); nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; return [g, m]; });
      const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), I = new Uint32Array(ni), v = V(0, 0, 0), nm = new T.Matrix3Like();
      let a = 0, b = 0;
      for (const [g, m] of gs) {
        const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, c = p.count; nm.set(m);
        for (let i = 0; i < c; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(m); P[(a + i) * 3] = v.x; P[(a + i) * 3 + 1] = v.y; P[(a + i) * 3 + 2] = v.z;
          nm.apply(n, i, N, (a + i) * 3); if (u) { U[(a + i) * 2] = u.getX(i); U[(a + i) * 2 + 1] = u.getY(i); }
        }
        const flip = m.determinant() < 0, ix = g.index, k = ix ? ix.count : c;
        for (let i = 0; i < k; i += 3) { const q = [0, 1, 2].map(j => a + (ix ? ix.getX(i + j) : i + j)); if (flip) q.reverse(); I[b++] = q[0]; I[b++] = q[1]; I[b++] = q[2]; }
        a += c;
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(N, 3)); g.setAttribute('uv', new T.BufferAttribute(U, 2)); g.setIndex(new T.BufferAttribute(I, 1));
      const mesh = new T.Mesh(g, mat); mesh.castShadow = !mat.transparent; mesh.receiveShadow = true; root.add(mesh);
    }
    for (const o of drop) o.parent.remove(o);
    return root;
  }
  // нормали переносим обратной транспонированной матрицей
  T.Matrix3Like = class {
    set(m) { const e = m.clone().invert().elements; this.e = e; }
    apply(n, i, out, o) {
      if (!n) { out[o + 1] = 1; return; }
      const x = n.getX(i), y = n.getY(i), z = n.getZ(i), e = this.e;
      const a = e[0] * x + e[1] * y + e[2] * z, b = e[4] * x + e[5] * y + e[6] * z, c = e[8] * x + e[9] * y + e[10] * z, l = Math.hypot(a, b, c) || 1;
      out[o] = a / l; out[o + 1] = b / l; out[o + 2] = c / l;
    }
  };

  // ---------- кузов ----------
  // Гладкая кривая по опорным точкам.
  function spline(xs, ys) {
    return x => {
      const n = xs.length, dir = xs[0] < xs[n - 1] ? 1 : -1;
      let i = 0; while (i < n - 2 && (x - xs[i + 1]) * dir > 0) i++;
      const t = clamp((x - xs[i]) / (xs[i + 1] - xs[i]), 0, 1), s = j => { const a = clamp(j - 1, 0, n - 1), b = clamp(j + 1, 0, n - 1); return (ys[b] - ys[a]) / (xs[b] - xs[a]); };
      const h = xs[i + 1] - xs[i], t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * s(i) + (3 * t2 - 2 * t3) * ys[i + 1] + (t3 - t2) * h * s(i + 1);
    };
  }
  const WX = [1.30, -1.35], WR = .325, ARCH = .372;
  const X0 = -2.12, X1 = 2.12;
  const sx = [2.12, 1.95, 1.70, 1.30, .85, .30, -.35, -.95, -1.35, -1.75, -2.0, -2.12];
  const fW = spline(sx, [.74, .82, .885, .925, .885, .862, .868, .912, .945, .915, .86, .82]);
  const fT = spline(sx, [.60, .655, .715, .775, .845, .89, .905, .92, .935, .95, .945, .92]);
  const fS = spline(sx, [.53, .60, .675, .755, .735, .735, .755, .80, .845, .84, .82, .79]);
  const fB = spline(sx, [.19, .165, .155, .155, .155, .155, .155, .155, .16, .19, .23, .26]);
  const bow = (x, z) => { const f = clamp((x - 1.35) / .77, 0, 1), r = clamp((-x - 1.5) / .62, 0, 1); return -.30 * f * f * Math.pow(Math.abs(z) / .74, 2.4) + .15 * r * r * Math.pow(Math.abs(z) / .82, 2.6); };
  // Половина сечения: q = 0 — низ по центру, 1 — верх по центру.
  const QN = 9;
  function section(x) {
    const W = fW(x), Tp = fT(x), S = fS(x); let B = fB(x);
    for (const w of WX) { const d = Math.abs(x - w); if (d < ARCH) B = Math.max(B, WR + Math.sqrt(ARCH * ARCH - d * d)); }
    const m = lerp(B, S, .52);
    return [[0, B], [W - .16, B], [W - .035, B + .012], [W - .008, lerp(B, m, .45)], [W, m], [W - .012, lerp(m, S, .62)], [W - .05, S], [W - .16, lerp(S, Tp, .52)], [W * .56, Tp - .018], [0, Tp]];
  }
  function cr(p, t) { // Катмулл — Ром по точкам сечения
    const n = p.length - 1, f = clamp(t, 0, 1) * n, i = Math.min(n - 1, f | 0), u = f - i;
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(n, i + 2)];
    if (i === 0) return [lerp(b[0], c[0], u), lerp(b[1], c[1], u)];
    const k = j => .5 * (2 * b[j] + (c[j] - a[j]) * u + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u * u * u);
    return [k(0), k(1)];
  }
  function surf(x, q) { const [z, y] = cr(section(x), q); return [x + bow(x, z), y, z]; }
  function lowRoof(x) { return fT(x) - .035; }
  const rx = [.98, .62, .22, -.18, -.62, -1.05, -1.45, -1.78];
  const fR = spline(rx, [.80, 1.02, 1.205, 1.262, 1.25, 1.165, 1.045, .90]);
  const fRZ = spline(rx, [.66, .635, .60, .585, .58, .575, .58, .60]);
  const fRB = spline(rx, [.70, .755, .775, .775, .775, .775, .765, .72]);
  function roof(x, q) {
    const yb = lowRoof(x) - .02, yt = Math.max(fR(x), yb + .001), zb = fRB(x), zt = Math.min(fRZ(x), zb), h = yt - yb;
    const p = [[zb, yb], [lerp(zb, zt, .36) + .012, yb + h * .36], [lerp(zb, zt, .72) + .012, yb + h * .70], [zt, yt - h * .10 - .004], [zt - .055, yt - .012], [zt * .5, yt - .002], [0, yt]];
    const [z, y] = cr(p, q); return [x, y, z];
  }
  // Сетка поверхности: гладкие нормали, но панели раскладываются по материалам.
  function shell(fn, us, vs, pick, out) {
    const P = us.map(u => vs.map(v => fn(u, v))), nu = us.length, nv = vs.length;
    const N = P.map((row, i) => row.map((_, j) => {
      const a = P[Math.min(nu - 1, i + 1)][j], b = P[Math.max(0, i - 1)][j], c = P[i][Math.min(nv - 1, j + 1)], d = P[i][Math.max(0, j - 1)];
      const e = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], f = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
      const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1;
      return n.map(k => k / l);
    }));
    for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) {
      const key = pick((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2); if (!key) continue;
      const o = out[key] || (out[key] = { p: [], n: [], u: [] });
      for (const s of [1, -1]) {
        const quad = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]; if (s < 0) quad.reverse();
        for (const [a, b] of quad) { const p = P[a][b], n = N[a][b]; o.p.push(p[0], p[1], p[2] * s); o.n.push(n[0], n[1], n[2] * s); o.u.push(p[0], p[2] * s); }
      }
    }
  }
  const toGeo = o => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(o.n, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(o.u, 2)); return g; };
  function range(a, b, step, cuts) {
    const s = new Set(); const n = Math.max(1, Math.round(Math.abs(b - a) / step));
    for (let i = 0; i <= n; i++) s.add(+(a + (b - a) * i / n).toFixed(4));
    let r = [...s];
    for (const c of cuts || []) { r = r.filter(v => Math.abs(v - c[0]) > c[1] * 1.6 || v === a || v === b); r.push(c[0] - c[1], c[0] + c[1]); }
    return r.sort((p, q) => b > a ? p - q : q - p);
  }

  const HX0 = .93, HX1 = 1.98, HQ = .80;            // капот
  const LX0 = -2.02, LX1 = -1.80;                   // крышка багажника
  function buildCar(M) {
    const car = new T.Group(), hood = new T.Group(), out = {};
    const near = (v, c, d) => Math.abs(v - c) < d;
    const gapX = .0045, gapQ = .003;
    const xs = range(X0, X1, .034, [[HX0, gapX], [HX1, gapX], [.60, gapX], [-.56, gapX], [1.74, gapX], [-1.70, gapX], [LX0, gapX]]);
    const qs = range(0, 1, .021, [[HQ, gapQ], [.955, .0015]]);
    const inHood = (x, q) => x > HX0 && x < HX1 && q > HQ;
    shell(surf, xs, qs, (x, q) => {
      const side = q > .24 && q < .70;
      if (q > HQ - gapQ && q < HQ + gapQ && x > HX0 && x < HX1) return 'gap';
      if (q > HQ && (near(x, HX0, gapX) || near(x, HX1, gapX))) return 'gap';
      if (side && (near(x, .60, gapX) || near(x, -.56, gapX) || near(x, 1.74, gapX) && q > .3 || near(x, -1.70, gapX) && q > .3)) return 'gap';
      if (q > .76 && near(x, LX0, gapX)) return 'gap';
      if (q < .235) return 'black';
      const st = q > .955;
      return inHood(x, q) ? (st ? 'hoodStripe' : 'hood') : st ? 'stripe' : 'paint';
    }, out);
    // передняя и задняя маски: сечение, стянутое к центру
    for (const f of [1, -1]) {
      const xe = f > 0 ? X1 : X0, yc = f > 0 ? .385 : .58, R = .075, rings = [0, .2, .4, .6, .8, 1, 1.25, 1.6, 2];
      const fn = (t, q) => {
        const [z, y] = cr(section(xe), q), th = Math.min(t, 1) * PI / 2, k = t <= 1 ? 1 - .16 * (1 - Math.cos(th)) : .84 * (2 - t);
        return [xe + f * R * Math.sin(th) + bow(xe, z * k), yc + (y - yc) * k, z * k];
      };
      shell(fn, f > 0 ? rings : rings.slice().reverse(), qs, (t, q) => q < .2 ? 'black' : q > .955 && t < 1.1 ? 'stripe' : 'paint', out);
    }
    const cabX = range(-1.76, .96, .034, [[-.40, .028]]), cabQ = range(0, 1, .025, [[.955, .0015]]);
    shell(roof, cabX, cabQ, (x, q) => {
      const h = fR(x) - lowRoof(x); if (h < .012) return null;
      const front = .20, rear = -.70, side = q < .50, edge = q > .46 && q < .60;
      if (side) {
        if (q < .045) return 'gap';
        if (near(x, -.40, .028)) return 'black';
        return x < .60 && x > -1.18 && h > .15 && !edge ? 'glass' : 'paint';
      }
      if (edge) return 'paint';
      if (x > front) return h > .03 ? 'glass' : 'black';
      if (x < rear && x > -1.62) return 'glass';
      return q > .955 ? 'stripe' : 'paint';
    }, out);
    const put = (g, key, mat) => { if (out[key]) add(g, toGeo(out[key]), mat); };
    put(car, 'paint', M.paint); put(car, 'stripe', M.stripe); put(car, 'glass', M.glass); put(car, 'gap', M.gap); put(car, 'black', M.black);
    // капот — отдельная створка, ось петель у лобового стекла
    const hg = new T.Group(); hg.position.set(-HX0, -fT(HX0), 0); hood.add(hg);
    put(hg, 'hood', M.paint); put(hg, 'hoodStripe', M.stripe);
    { const o = {}; shell((x, q) => { const p = surf(x, q); return [p[0], p[1] - .022, p[2]]; }, range(HX0 + .02, HX1 - .02, .07), range(HQ + .01, 1, .04), () => 'in', o); const g = toGeo(o.in); g.computeVertexNormals(); const m = M.satin.clone(); m.side = T.DoubleSide; add(hg, g, m); for (const s of [1, -1, 0]) { const c = []; for (let i = 0; i <= 8; i++) { const x = lerp(HX0 + .09, HX1 - .10, i / 8), q = s ? lerp(.86, .985, s > 0 ? i / 8 : 1 - i / 8) : .93, p = surf(x, q); c.push([p[0], p[1] - .034, p[2]]); } for (const k of [1, -1]) add(hg, pipe(c.map(p => [p[0], p[1], p[2] * k]), .011, 16, 6), M.dark); } }
    hood.position.set(HX0, fT(HX0), 0);

    // накладки по поверхности борта: (x0..x1, q0..q1)
    const patch = (x0, x1, q0, q1, mat, off = .005, slant = 0) => {
      const o = {}; shell((x, q) => { const k = (q - q0) / (q1 - q0), X = x + slant * k, p = surf(X, q), a = surf(X + .01, q), b = surf(X, q + .01);
        const e = [a[0] - p[0], a[1] - p[1], a[2] - p[2]], f = [b[0] - p[0], b[1] - p[1], b[2] - p[2]], n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1;
        return [p[0] + n[0] / l * off, p[1] + n[1] / l * off, p[2] + n[2] / l * off]; }, range(x0, x1, .02), range(q0, q1, .012), () => 'a', o);
      add(car, toGeo(o.a), mat);
    };
    // фары: тёмное стекло и световая линия
    patch(1.80, 2.105, .615, .735, M.glass, .004, .0); patch(1.84, 2.10, .665, .682, M.lamp, .007); patch(1.98, 2.10, .70, .715, M.lamp, .007);
    // накладки на масках
    const face = (f, z0, z1, y0, y1, mat, off = .004) => {
      const o = {}, xe = f > 0 ? X1 : X0, us = range(0, 1, .06), vs = range(0, 1, .25);
      shell((u, v) => { const z = lerp(z0, z1, u), y = lerp(y0, y1, v); return [xe + f * (.075 + off) + bow(xe, z), y, z]; }, f > 0 ? us.slice().reverse() : us, vs, () => 'a', o);
      const g = toGeo(o.a); g.computeVertexNormals(); const m = new T.Mesh(g, mat); car.add(m);
    };
    face(1, 0, .40, .235, .385, M.gap, .003); face(1, .46, .60, .25, .40, M.gap, .003);
    for (let i = 0; i < 4; i++) face(1, 0, .40, .25 + i * .036, .256 + i * .036, M.dark, .010);
    face(-1, 0, .70, .655, .785, M.glass, .004); face(-1, .10, .67, .70, .725, M.tail, .009); face(-1, .46, .67, .74, .762, M.tail, .009);
    face(-1, 0, .26, .46, .57, M.black, .004);
    // нижний обвес
    const lip = new T.Shape(); lip.moveTo(1.72, -.80); for (let i = 0; i <= 16; i++) { const z = lerp(-.80, .80, i / 16); lip.lineTo(X1 + .13 + bow(X1, z * .92), z); } lip.lineTo(1.72, .80); lip.closePath();
    { const g = new T.ExtrudeGeometry(lip, { depth: .018, bevelEnabled: false }); g.rotateX(PI / 2); add(car, g, M.black, 0, .165, 0); }
    for (const s of [1, -1]) {
      add(car, rbox(1.86, .05, .07, .015), M.black, -.02, .165, s * .855);
      // зеркала, ручки, выхлоп, стойки крыла
      add(car, rbox(.13, .10, .16, .035), M.paint, .50, .965, s * .94, 0, s * -.15, 0); add(car, rbox(.05, .03, .12, .01), M.black, .50, .925, s * .86);
      add(car, rbox(.15, .024, .022, .008), M.satin, -.40, .735, s * .872);
      const ex = add(car, lathe([[.036, -.10], [.048, -.10], [.052, .0], [.047, .012], [.040, .0], [.036, -.08]], 24), M.chrome, -2.20, .275, s * .50, 0, 0, PI / 2); ex.name = 'tip';
      add(car, cyl(.037, .02, 20), M.gap, -2.13, .275, s * .50, 0, 0, PI / 2);
      add(car, rbox(.10, .16, .018, .006), M.satin, -1.93, 1.015, s * .46, 0, 0, .25);
      // арки
      for (const w of WX) { const a = new T.TorusGeometry(ARCH, .015, 8, 28, PI); add(car, a, M.black, w, WR, s * (fW(w) - .012)); add(car, new T.CylinderGeometry(ARCH + .004, ARCH + .004, .34, 28, 1, true, PI / 2, PI), M.well, w, WR, s * .735, PI / 2); add(car, new T.CircleGeometry(ARCH, 28, 0, PI), M.well, w, WR, s * .575); }
    }
    { const wing = new T.Shape(); wing.moveTo(-.13, .0); wing.quadraticCurveTo(-.02, .035, .13, .004); wing.quadraticCurveTo(-.02, .010, -.13, 0); const g = new T.ExtrudeGeometry(wing, { depth: 1.52, bevelEnabled: false, curveSegments: 10 }); g.translate(0, 0, -.76); add(car, g, M.carbon, -1.96, 1.09, 0, 0, 0, .10); for (const s of [1, -1]) add(car, rbox(.28, .12, .014, .006), M.carbon, -1.96, 1.075, s * .765); }
    for (let i = -2; i <= 2; i++) add(car, rbox(.26, .11, .012, .004), M.black, -2.06, .225, i * .13);
    // моторный отсек: дно, перегородка, радиатор
    add(car, rbox(1.12, .02, 1.02), M.satin, 1.42, .20, 0); add(car, rbox(.02, .60, 1.2), M.satin, .86, .50, 0);
    for (const s of [1, -1]) { add(car, cyl(.055, .07), M.dark, 1.02, .70, s * .50); add(car, cyl(.026, .03, 6), M.gold, 1.02, .745, s * .50); }
    add(car, pipe([[1.02, .752, -.50], [.985, .772, -.2], [.985, .772, .2], [1.02, .752, .50]], .012), M.alu);
    add(car, rbox(.045, .27, .78, .01), M.alu, 1.965, .385, 0); for (const s of [1, -1]) { add(car, new T.TorusGeometry(.12, .012, 8, 28), M.black, 1.93, .385, s * .18, 0, PI / 2); add(car, cyl(.12, .012, 24), M.dark, 1.945, .385, s * .18, 0, 0, PI / 2); }
    add(car, rbox(.18, .15, .13, .012), M.black, 1.20, .60, -.51); add(car, rbox(.03, .02, .03), M.red, 1.15, .685, -.51); add(car, cyl(.045, .13, 20), M.stripe, 1.20, .62, .52);

    const wheels = new T.Group(); wheels.name = 'wheels';
    for (const w of WX) for (const s of [1, -1]) { const k = wheel(M); k.position.set(w, WR, s * .80); if (s < 0) k.rotation.y = PI; wheels.add(k); }
    bake(car); bake(hood); bake(wheels);
    return { car, hood, wheels };
  }
  function wheel(M) {
    const g = new T.Group(), a = new T.Group(); a.rotation.x = PI / 2; g.add(a);  // ось колеса вдоль z, внешняя сторона +z
    add(a, lathe([[.222, -.115], [.268, -.128], [.306, -.122], [.322, -.09], [.325, 0], [.322, .09], [.306, .122], [.268, .128], [.222, .115]], 48), M.rubber);
    for (const y of [-.045, 0, .045]) add(a, new T.TorusGeometry(.3245, .0035, 4, 48), M.gap, 0, y, 0, PI / 2);
    add(a, lathe([[.225, .118], [.232, .124], [.224, .112], [.205, .085], [.200, -.10], [.212, -.115]], 40), M.alu);
    add(a, cyl(.205, .01, 40), M.well, 0, -.08, 0);
    add(a, cyl(.158, .022, 40), M.brake, 0, -.02, 0); add(a, cyl(.07, .05, 24), M.dark, 0, -.01, 0);
    add(g, rbox(.07, .17, .06, .02), M.caliper, -.135, 0, .02);
    for (let i = 0; i < 5; i++) for (const d of [-.17, .17]) { const t = i * TAU / 5 + d, s = add(g, rbox(.185, .024, .026, .008), M.satin, Math.cos(t) * .118, Math.sin(t) * .118, .083, 0, .10, 0); s.rotation.set(0, 0, t); }
    add(a, cyl(.048, .03, 24, .042), M.satin, 0, .088, 0); add(a, cyl(.022, .012, 20), M.caliper, 0, .106, 0);
    for (let i = 0; i < 5; i++) { const t = i * TAU / 5 + PI / 5; add(a, hex(.007, .012), M.chrome, Math.cos(t) * .034, .105, Math.sin(t) * .034); }
    return g;
  }

  DR.Garage3DKit = { T, materials, canvasTex, V, add, rbox, cyl, hex, pipe, lathe, disc, bake, buildCar, wheel, rnd, PI, TAU };
})(typeof window !== 'undefined' ? window : globalThis);
