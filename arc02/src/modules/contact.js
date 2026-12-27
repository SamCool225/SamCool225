// Столкновения режимов: прямоугольные кузова, поиск пересечения за шаг, тяжесть удара,
// импульс двух тел и разлёт обломков. Без отрисовки и звука.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {}), C = DR.MODES.hit, { clamp } = DR.util;

  // Тело: { x, y, h, hl, hw } — центр, курс, половина длины и ширины.
  const corners = b => { const c = Math.cos(b.h), s = Math.sin(b.h); return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => [b.x + i * b.hl * c - j * b.hw * s, b.y + i * b.hl * s + j * b.hw * c]); };
  const radius = (b, x, y) => { const c = Math.cos(b.h), s = Math.sin(b.h); return b.hl * Math.abs(c * x + s * y) + b.hw * Math.abs(-s * x + c * y); };
  const far = (a, b, extra) => { const r = Math.hypot(a.hl, a.hw) + Math.hypot(b.hl, b.hw) + extra, dx = b.x - a.x, dy = b.y - a.y; return dx * dx + dy * dy > r * r; };

  // a движется относительно b на (dx, dy). Возвращает долю шага t, нормаль от b к a и глубину.
  function sweep(a, dx, dy, b) {
    if (far(a, b, Math.hypot(dx, dy))) return null;
    let enter = -Infinity, exit = Infinity, nx = 0, ny = 0, deep = Infinity, mx = 0, my = 0;
    for (const h of [a.h, a.h + Math.PI / 2, b.h, b.h + Math.PI / 2]) {
      const x = Math.cos(h), y = Math.sin(h), d = (a.x - b.x) * x + (a.y - b.y) * y, v = dx * x + dy * y, R = radius(a, x, y) + radius(b, x, y), side = d < 0 ? -1 : 1;
      const pen = R - Math.abs(d);
      if (pen <= 0) {
        if (v * side >= 0) return null;
        const t = -pen / Math.abs(v); if (t > enter) { enter = t; nx = x * side; ny = y * side; }
      } else if (pen < deep) { deep = pen; mx = x * side; my = y * side; }
      if (v) exit = Math.min(exit, (R + (v > 0 ? -d : d)) / Math.abs(v));
    }
    if (enter > 1 || enter > exit) return null;
    if (enter < 0) return { t: 0, nx: mx, ny: my, depth: deep };     // уже касались
    // Скруглённый угол: чем меньше перекрытие поперёк удара, тем ближе нормаль к боковой.
    const ax = a.x + dx * enter, ay = a.y + dy * enter, tx = -ny, ty = nx, d = (ax - b.x) * tx + (ay - b.y) * ty;
    const over = radius(a, tx, ty) + radius(b, tx, ty) - Math.abs(d);
    if (over < C.round) { const c = clamp(1 - over / C.round, 0, 1), s = Math.sqrt(1 - c * c), k = d < 0 ? -1 : 1; [nx, ny] = [nx * s + tx * k * c, ny * s + ty * k * c]; }
    return { t: enter, nx, ny, depth: 0 };
  }

  const segDist = (px, py, a, b) => { const ux = b[0] - a[0], uy = b[1] - a[1], t = clamp(((px - a[0]) * ux + (py - a[1]) * uy) / (ux * ux + uy * uy), 0, 1); return Math.hypot(px - a[0] - ux * t, py - a[1] - uy * t); };
  // Кратчайшее расстояние между контурами, 0 при пересечении.
  function gap(a, b) {
    let apart = false;
    for (const h of [a.h, a.h + Math.PI / 2, b.h, b.h + Math.PI / 2]) { const x = Math.cos(h), y = Math.sin(h); if (Math.abs((a.x - b.x) * x + (a.y - b.y) * y) > radius(a, x, y) + radius(b, x, y)) { apart = true; break; } }
    if (!apart) return 0;
    const p = corners(a), q = corners(b); let d = Infinity;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const n = (j + 1) % 4; d = Math.min(d, segDist(p[i][0], p[i][1], q[j], q[n]), segDist(q[i][0], q[i][1], p[j], p[n])); }
    return d;
  }

  // Точка касания по нормали от b к a.
  function point(a, b, nx, ny) {
    const pick = (box, s) => { const p = corners(box).map(c => [c, (c[0] * nx + c[1] * ny) * s]), best = Math.min(...p.map(e => e[1])); return p.filter(e => e[1] < best + .04).map(e => e[0]); };
    const p = pick(a, 1), q = pick(b, -1);
    if (p.length === 1) return p[0]; if (q.length === 1) return q[0];
    const t = c => -c[0] * ny + c[1] * nx, A = p.map(t).sort((x, y) => x - y), B = q.map(t).sort((x, y) => x - y), m = (Math.max(A[0], B[0]) + Math.min(A[1], B[1])) / 2, k = clamp((m - t(p[0])) / ((t(p[1]) - t(p[0])) || 1), 0, 1);
    return [p[0][0] + (p[1][0] - p[0][0]) * k, p[0][1] + (p[1][1] - p[0][1]) * k];
  }

  // Тяжесть удара для игрока. Скорости берутся до коррекции, n направлена от препятствия к игроку.
  function severity(player, other, nx, ny) {
    const closing = Math.max(0, -((player.vx - other.vx) * nx + (player.vy - other.vy) * ny));
    const share = other.mass === Infinity ? 1 : other.mass / (other.mass + player.mass), b = player.body || C.body;
    const frontal = -(nx * Math.cos(player.h) + ny * Math.sin(player.h)) > .7;
    const loss = closing * share * (1 - b.absorb) / (b.strength * (frontal ? b.front : 1));
    return { closing, loss, kind: loss >= C.wreck ? 'wreck' : loss >= C.light ? 'push' : 'light' };
  }

  const inertia = b => b.mass * ((b.hl || 2.2) ** 2 + (b.hw || .92) ** 2) / 3;
  // Обмен импульсом в точке (px, py). Меняет vx, vy, r обоих тел, возвращает импульс.
  function impulse(a, b, nx, ny, px, py, e = C.restitution, mu = C.friction) {
    const A = { x: px - a.x, y: py - a.y }, B = { x: px - b.x, y: py - b.y }, fixed = b.mass === Infinity;
    const ia = 1 / a.mass, ib = fixed ? 0 : 1 / b.mass, ja = 1 / inertia(a), jb = fixed ? 0 : 1 / inertia(b);
    const vx = a.vx - a.r * A.y - b.vx + b.r * B.y, vy = a.vy + a.r * A.x - b.vy - b.r * B.x, vn = vx * nx + vy * ny;
    if (vn >= 0) return 0;
    const ra = A.x * ny - A.y * nx, rb = B.x * ny - B.y * nx, j = -(1 + e) * vn / (ia + ib + ra * ra * ja + rb * rb * jb);
    const tx = -ny, ty = nx, ta = A.x * ty - A.y * tx, tb = B.x * ty - B.y * tx, jt = clamp(-(vx * tx + vy * ty) / (ia + ib + ta * ta * ja + tb * tb * jb), -mu * j, mu * j);
    const Jx = j * nx + jt * tx, Jy = j * ny + jt * ty;
    a.vx += Jx * ia; a.vy += Jy * ia; a.r += (A.x * Jy - A.y * Jx) * ja;
    if (!fixed) { b.vx -= Jx * ib; b.vy -= Jy * ib; b.r -= (B.x * Jy - B.y * Jx) * jb; }
    return j;
  }
  DR.contact = { sweep, gap, corners, point, severity, impulse };

  // ---------- обломки ----------
  // Декоративные: на машины и счёт не влияют. Пул постоянного размера.
  const PARTS = [['wheel', 1.3, -.8], ['wheel', 1.3, .8], ['wheel', -1.35, -.8], ['wheel', -1.35, .8], ['bumper', 2.15, 0], ['hood', 1.45, 0]];
  DR.Debris = class {
    constructor(shards = 14) { this.items = []; for (let i = 0; i < PARTS.length + shards; i++) this.items.push({ on: false, kind: PARTS[i] ? PARTS[i][0] : 'shard', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, a: 0, va: 0, p: 0, vp: 0 }); }
    clear() { for (const p of this.items) p.on = false; }
    burst(car, hit, rng) {
      const c = Math.cos(car.h), s = Math.sin(car.h), power = clamp(hit.closing / 25, .5, 1.6);
      this.items.forEach((p, i) => {
        const part = PARTS[i], lx = part ? part[1] : 0, ly = part ? part[2] : 0;
        p.on = true; p.x = part ? car.x + lx * c - ly * s : hit.x; p.y = part ? car.y + lx * s + ly * c : hit.y; p.z = part ? p.kind === 'hood' ? .8 : .35 : .5;
        // дальше от точки удара — слабее толчок
        const dx = p.x - hit.x, dy = p.y - hit.y, d = Math.hypot(dx, dy) || 1, k = power * (part ? 7 / (1 + d * .7) : 6);
        const a = rng() * Math.PI * 2, side = part && ly ? Math.sign(ly) * 2.4 : 0;
        p.vx = car.vx * rng.range(.55, .95) + (part ? dx / d : Math.cos(a)) * k * rng.range(.5, 1) + hit.nx * k * .35 - s * side;
        p.vy = car.vy * rng.range(.55, .95) + (part ? dy / d : Math.sin(a)) * k * rng.range(.5, 1) + hit.ny * k * .35 + c * side;
        p.vz = rng.range(1.5, 4.5) * power + (p.kind === 'hood' ? 3 : 0);
        p.a = car.h; p.va = car.r + rng.range(-9, 9) * power; p.p = 0; p.vp = rng.range(-10, 10) * power;
      });
    }
    step(dt) {
      for (const p of this.items) {
        if (!p.on) continue;
        p.vz -= 9.81 * dt; p.z += p.vz * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt; p.p += p.vp * dt;
        if (p.z <= 0) { p.z = 0; if (p.vz < 0) p.vz = p.vz < -.8 ? -p.vz * .38 : 0; const f = Math.exp(-(p.kind === 'wheel' ? 1.1 : 3.2) * dt); p.vx *= f; p.vy *= f; p.va *= Math.exp(-2.5 * dt); if (!p.vz) p.vp *= Math.exp(-7 * dt); }
      }
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
