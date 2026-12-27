// Карта «Погони»: улицы, дома, дворы, сквозные проезды и граф дорог. Одна и та же для всех заездов.
// Без отрисовки. Дома — прямоугольники вдоль осей, поэтому обзор и удары считаются просто.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {}), { clamp } = DR.util;
  const XS = [[-250, 20], [-150, 18], [-40, 26, 1], [70, 18], [170, 18], [260, 20]], YS = [[-260, 20], [-160, 18], [-60, 18], [50, 24, 1], [150, 18], [250, 20]];
  // S — сплошной квартал, A и H — проезд вдоль и поперёк, Y — двор, X — перекрёстные проезды, P — площадь, D — срез по диагонали
  const PLAN = ['SAYHS', 'YXDSA', 'HPSYD', 'SYAXS', 'DSHYA'], WALK = 3, CELL = 40;
  let made = null;

  function build() {
    const R = DR.rng(20260), blocks = [], yards = [], streets = [], nodes = [], edges = [], on = new Map(), HALL = 12;
    const lim = { x0: XS[0][0] - XS[0][1] / 2 - WALK, x1: XS[5][0] + XS[5][1] / 2 + WALK, y0: YS[0][0] - YS[0][1] / 2 - WALK, y1: YS[5][0] + YS[5][1] / 2 + WALK };
    XS.forEach(([c, w, m], i) => streets.push({ id: 'v' + i, v: true, c, w, main: !!m, a: YS[0][0], b: YS[5][0] })); YS.forEach(([c, w, m], i) => streets.push({ id: 'h' + i, v: false, c, w, main: !!m, a: XS[0][0], b: XS[5][0] }));
    const house = (x0, y0, x1, y1, h) => { if (x1 - x0 > 3 && y1 - y0 > 3) blocks.push({ x0, y0, x1, y1, h: h || 9 + R() * R() * 26, tone: R(), id: 'b' + blocks.length }); };
    const node = (x, y) => { const k = Math.round(x * 2) + ':' + Math.round(y * 2); if (on.has(k)) return on.get(k); nodes.push({ x, y, e: [] }); on.set(k, nodes.length - 1); return nodes.length - 1; };
    const edge = (a, b, w, street) => { const A = nodes[a], B = nodes[b], e = edges.length; edges.push({ a, b, w, street, len: Math.hypot(B.x - A.x, B.y - A.y) }); A.e.push(e); B.e.push(e); };
    const mouths = new Map(streets.map(s => [s.id, []]));      // точки улиц, где начинаются проезды
    for (const [i, x] of XS.entries()) for (const [j, y] of YS.entries()) { node(x[0], y[0]); mouths.get('v' + i).push([x[0], y[0]]); mouths.get('h' + j).push([x[0], y[0]]); }
    const links = [];
    for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) {
      const x0 = XS[i][0] + XS[i][1] / 2 + WALK, x1 = XS[i + 1][0] - XS[i + 1][1] / 2 - WALK, y0 = YS[j][0] + YS[j][1] / 2 + WALK, y1 = YS[j + 1][0] - YS[j + 1][1] / 2 - WALK, w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, id = 'b' + j + i, q = HALL / 2;
      const T = x => { mouths.get('h' + j).push([x, YS[j][0]]); return [x, YS[j][0]]; }, B = x => { mouths.get('h' + (j + 1)).push([x, YS[j + 1][0]]); return [x, YS[j + 1][0]]; }, L = y => { mouths.get('v' + i).push([XS[i][0], y]); return [XS[i][0], y]; }, Q = y => { mouths.get('v' + (i + 1)).push([XS[i + 1][0], y]); return [XS[i + 1][0], y]; };
      const link = (...p) => links.push([p, HALL, id]), split = (a, b, c, d) => { const m = a + (b - a) * R.range(.38, .62); if (b - a > 34) { house(a, c, m, d); house(m, c, b, d); } else house(a, c, b, d); };
      switch (PLAN[j][i]) {
        case 'S': { const m = y0 + h * R.range(.4, .6); split(x0, x1, y0, m); split(x0, x1, m, y1); break; }
        case 'A': { const a = x0 + w * (R() < .5 ? .4 : .6); split(x0, a - q, y0, cy); house(x0, cy, a - q, y1); house(a + q, y0, x1, cy); split(a + q, x1, cy, y1); link(T(a), B(a)); break; }
        case 'H': { const a = y0 + h * (R() < .5 ? .4 : .6); split(x0, x1, y0, a - q); split(x0, x1, a + q, y1); link(L(a), Q(a)); break; }
        case 'X': house(x0, y0, cx - q, cy - q); house(cx + q, y0, x1, cy - q); house(x0, cy + q, cx - q, y1); house(cx + q, cy + q, x1, y1); link(T(cx), [cx, cy], B(cx)); link(L(cy), [cx, cy], Q(cy)); break;
        case 'Y': { const t = 17, a = x0 + t + q + 2, b = y1 - t - q - 2; house(x0, y0, a - q, y0 + t); house(a + q, y0, x1, y0 + t); house(x0, y0 + t, x0 + t, y1); house(x0 + t, y1 - t, x1, y1); house(x1 - t, y0 + t, x1, b - q); yards.push({ x0: x0 + t, y0: y0 + t, x1: x1 - t, y1: y1 - t, kind: 'yard' }); link(T(a), [a, b], Q(b)); break; }
        case 'P': { const k = 10, d = 16, a = x0 + d, b = x1 - d, c = y0 + d, e = y1 - d; house(cx - k, cy - k, cx + k, cy + k, 7); yards.push({ x0, y0, x1, y1, kind: 'plaza' }); link(T(cx), [cx, c]); link(B(cx), [cx, e]); link(L(cy), [a, cy]); link(Q(cy), [b, cy]); link([cx, c], [b, c], [b, cy], [b, e], [cx, e], [a, e], [a, cy], [a, c], [cx, c]); break; }
        case 'D': { const s = .4, X = x0 + w * .72, x = x0 + w * .28, Y = y0 + h * .28, y = y0 + h * .72; split(x0, x0 + w * s, y0, y0 + h * s); split(x1 - w * s, x1, y1 - h * s, y1); yards.push({ x0, y0, x1, y1, kind: 'lot' }); link(T(X), [cx, cy], B(x)); link(L(y), [cx, cy], Q(Y)); break; }
      }
    }
    for (const s of streets) { const p = mouths.get(s.id).map(p => node(p[0], p[1])).filter((k, i, a) => a.indexOf(k) === i).sort((a, b) => s.v ? nodes[a].y - nodes[b].y : nodes[a].x - nodes[b].x); for (let i = 1; i < p.length; i++) edge(p[i - 1], p[i], s.w, s.id); }
    for (const [p, w, id] of links) for (let i = 1; i < p.length; i++) edge(node(...p[i - 1]), node(...p[i]), w, id);
    // край карты — сплошной ряд домов
    const D = 26; for (let x = lim.x0 - D; x < lim.x1 + D;) { const e = Math.min(lim.x1 + D, x + R.range(34, 62)); house(x, lim.y0 - D, e, lim.y0); house(x, lim.y1, e, lim.y1 + D); x = e; } for (let y = lim.y0; y < lim.y1;) { const e = Math.min(lim.y1, y + R.range(34, 62)); house(lim.x0 - D, y, lim.x0, e); house(lim.x1, y, lim.x1 + D, e); y = e; }
    for (const b of blocks) b.body = { id: b.id, kind: 'wall', x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, h: 0, hl: (b.x1 - b.x0) / 2, hw: (b.y1 - b.y0) / 2, vx: 0, vy: 0, r: 0, mass: Infinity };
    return { blocks, yards, streets, nodes, edges, lim, walk: WALK };
  }

  class City {
    constructor() {
      Object.assign(this, build()); const g = this.grid = new Map();
      for (const b of this.blocks) for (let i = Math.floor(b.x0 / CELL); i <= Math.floor(b.x1 / CELL); i++) for (let j = Math.floor(b.y0 / CELL); j <= Math.floor(b.y1 / CELL); j++) { const k = i * 4096 + j; if (!g.has(k)) g.set(k, []); g.get(k).push(b); }
      this.tick = 0;
    }
    near(x0, y0, x1, y1) { const out = [], t = ++this.tick; for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++) for (const b of this.grid.get(i * 4096 + j) || []) if (b.tick !== t && b.x0 < x1 && b.x1 > x0 && b.y0 < y1 && b.y1 > y0) { b.tick = t; out.push(b); } return out; }
    // Доля отрезка до первого дома, 1 — путь свободен.
    hit(x0, y0, x1, y1) {
      const dx = x1 - x0, dy = y1 - y0; let best = 1;
      for (const b of this.near(Math.min(x0, x1) - .01, Math.min(y0, y1) - .01, Math.max(x0, x1) + .01, Math.max(y0, y1) + .01)) {
        let a = 0, e = best; if (Math.abs(dx) < 1e-9) { if (x0 <= b.x0 || x0 >= b.x1) continue; } else { const p = (b.x0 - x0) / dx, q = (b.x1 - x0) / dx; a = Math.max(a, Math.min(p, q)); e = Math.min(e, Math.max(p, q)); }
        if (Math.abs(dy) < 1e-9) { if (y0 <= b.y0 || y0 >= b.y1) continue; } else { const p = (b.y0 - y0) / dy, q = (b.y1 - y0) / dy; a = Math.max(a, Math.min(p, q)); e = Math.min(e, Math.max(p, q)); }
        if (a < e) best = a;
      }
      return best;
    }
    sees(x0, y0, x1, y1) { return this.hit(x0, y0, x1, y1) >= 1; }
    ray(x, y, a, len) { return this.hit(x, y, x + Math.cos(a) * len, y + Math.sin(a) * len) * len; }
    // Путь свободен для кузова шириной 2w.
    clear(x0, y0, x1, y1, w) { const l = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / l * w, ny = (x1 - x0) / l * w; return this.sees(x0 + nx, y0 + ny, x1 + nx, y1 + ny) && this.sees(x0 - nx, y0 - ny, x1 - nx, y1 - ny); }
    // Ближайший участок дороги.
    locate(x, y) { let best = null; for (let i = 0; i < this.edges.length; i++) { const e = this.edges[i], a = this.nodes[e.a], b = this.nodes[e.b], ux = b.x - a.x, uy = b.y - a.y, t = clamp(((x - a.x) * ux + (y - a.y) * uy) / (e.len * e.len), 0, 1), px = a.x + ux * t, py = a.y + uy * t, d = Math.hypot(x - px, y - py) - (e.street[0] === 'b' ? 0 : 2); if (!best || d < best.d) best = { e, i, t, x: px, y: py, d }; } return best; }
    // Кратчайший путь по дорогам: точки поворота и сама цель. avoid — штраф за узел.
    route(from, to, avoid) {
      const A = this.locate(from.x, from.y), B = this.locate(to.x, to.y), N = this.nodes, end = { x: to.x, y: to.y }; if (A.i === B.i) return [end];
      const cost = new Float64Array(N.length).fill(Infinity), prev = new Int16Array(N.length).fill(-1), done = new Uint8Array(N.length); cost[A.e.a] = A.t * A.e.len; cost[A.e.b] = (1 - A.t) * A.e.len;
      const tail = { [B.e.a]: B.t * B.e.len, [B.e.b]: (1 - B.t) * B.e.len }; let best = Infinity, last = -1;
      for (;;) { let u = -1, m = best; for (let i = 0; i < N.length; i++) if (!done[i] && cost[i] < m) { m = cost[i]; u = i; } if (u < 0) break; done[u] = 1; if (tail[u] !== undefined && cost[u] + tail[u] < best) { best = cost[u] + tail[u]; last = u; } for (const k of N[u].e) { const e = this.edges[k], v = e.a === u ? e.b : e.a, c = cost[u] + e.len + (avoid ? avoid(v) : 0); if (c < cost[v]) { cost[v] = c; prev[v] = u; } } }
      const out = [end]; for (let u = last; u >= 0; u = prev[u]) out.unshift({ x: N[u].x, y: N[u].y, k: u }); out.cost = best; return out;
    }
  }
  DR.city = () => made || (made = new City());
})(typeof window !== 'undefined' ? window : globalThis);
