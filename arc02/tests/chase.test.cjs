// «Погоня» без браузера: node tests/chase.test.cjs [map|rules|bot]. Без аргумента идёт всё.
'use strict';
const assert = require('node:assert/strict');
Object.assign(globalThis, { window: globalThis, innerWidth: 412, innerHeight: 875, addEventListener() {}, location: { search: '' } });
eval(require('../tools/source.cjs').script().split('// ---- input.js')[0]);
const DR = globalThis.DR, H = 1 / 120, P = DR.MODES.chase, UP = -Math.PI / 2;
const only = process.argv[2]; let n = 0; const test = (group, name, fn) => { if (only && only !== group) return; try { fn(); n++; } catch (e) { console.error('НЕ ПРОЙДЕН:', name, '\n   ', String(e.message).slice(0, 300), (String(e.stack).match(/chase\.test\.cjs:\d+:\d+/g) || [])[0]); process.exitCode = 1; } };
const make = (o = {}) => { const b = DR.buildConfig(o.engine || 'camaro', o.inst || {}, 'free', 6), w = new DR.World(b.cfg); w.car.pt.tune = b.tune; const r = new DR.ChaseRun(w, DR.challengeById('chase'), { seed: o.seed || 5, empty: o.empty !== false }); r.attach(); r.log = []; r.go = (k, inp) => { for (let i = 0; i < k; i++) { w.step(H, Object.assign({ throttle: 0, hasDir: false, dirX: 0, dirY: 0 }, typeof inp === 'function' ? inp(r) : inp)); r.log.push(...w.events); w.events.length = 0; } return r; }; return r; };
const put = (r, x, y, h, v) => Object.assign(r.car, { x, y, h, px: x, py: y, ph: h, vx: Math.cos(h) * v, vy: Math.sin(h) * v, u: v, w: 0, r: 0, speed: v });
const sec = s => Math.round(s * 120), hold = { throttle: 0, hasDir: false }, up = { throttle: .6, hasDir: true, dirX: 0, dirY: -1 };
const city = DR.city(), AV = city.streets.find(s => s.v && s.main);

test('map', 'дороги свободны от домов, дворы и проезды шире машины', () => {
  assert(city.edges.length > 60); for (const e of city.edges) { const a = city.nodes[e.a], b = city.nodes[e.b], l = Math.hypot(b.x - a.x, b.y - a.y), tx = -(b.y - a.y) / l, ty = (b.x - a.x) / l; assert(e.w >= 10); for (let s = 0; s <= l; s += 2) for (const o of [-1, 0, 1]) { const x = a.x + (b.x - a.x) * s / l + tx * o * (e.w / 2 - 1), y = a.y + (b.y - a.y) * s / l + ty * o * (e.w / 2 - 1); if (o && (s < 14 || s > l - 14)) continue; assert(!city.blocks.some(q => x > q.x0 && x < q.x1 && y > q.y0 && y < q.y1), `${e.street}: дом на дороге ${x},${y}`); } }
});
test('map', 'граф связный, есть длинные прямые, дворы и срезы', () => {
  const seen = new Set([0]), q = [0]; while (q.length) for (const e of city.nodes[q.pop()].e) for (const k of [city.edges[e].a, city.edges[e].b]) if (!seen.has(k)) { seen.add(k); q.push(k); } assert.equal(seen.size, city.nodes.length);
  assert(city.streets.length >= 10); assert(city.streets.every(s => s.b - s.a >= 480)); assert(city.edges.filter(e => /^b/.test(e.street)).length >= 24, 'срезы');
  const route = city.route(city.nodes[0], city.nodes[city.nodes.length - 1]); assert(route.length > 2);
});
test('map', 'дом закрывает обзор, улица — нет', () => {
  assert(city.sees(AV.c, 200, AV.c, -200)); const b = city.blocks.find(b => b.x0 > -200 && b.x1 < 200 && b.y0 > -200 && b.y1 < 200), y = (b.y0 + b.y1) / 2; assert(!city.sees(b.x0 - 5, y, b.x1 + 5, y));
});

test('rules', 'уровень растёт по времени активной погони и ограничивает число машин', () => {
  const r = make({ empty: false }); r.invisible = false; let last = 0; const at = {};
  for (const [t, lv] of [[0, 1], [29.9, 1], [30, 2], [74.9, 2], [75, 3], [135, 4], [210, 5], [900, 5]]) { r.active = t; assert.equal(r.level, lv, 'на ' + t + ' с'); }
  assert.deepEqual(P.levels.map(l => l.at), [0, 30, 75, 135, 210]); assert.deepEqual(P.levels.map(l => l.max), [2, 3, 4, 5, 6]);
});
test('rules', 'старт: патруль позади и видит игрока', () => { const r = make({ empty: false }), c = r.car; assert.equal(r.state2, 'chase'); const b = r.crews[0]; assert(b.y > c.y + 15 && b.y < c.y + 45 && Math.abs(b.x - c.x) < 6); r.go(sec(1), up); assert(r.crews.length <= 2); assert(r.seen); });
test('rules', 'подкрепление появляется далеко, вне видимости, и ездит без скачков', () => {
  const r = make({ empty: false, seed: 9 }), known = new Set(r.crews.map(q => q.id)), was = new Map(); r.active = 74; let born = 0, worst = 0;
  for (let i = 0; i < sec(40) && !r.over; i++) { r.go(1, driver); for (const q of r.crews) { if (!known.has(q.id)) { known.add(q.id); born++; const d = Math.hypot(q.x - r.car.x, q.y - r.car.y); assert(d >= P.spawn.min - 1, 'рядом: ' + d); assert(!city.sees(q.x, q.y, r.car.x, r.car.y), 'на глазах'); } else if (was.has(q.id)) { const o = was.get(q.id); worst = Math.max(worst, Math.hypot(q.x - o[0], q.y - o[1])); } was.set(q.id, [q.x, q.y]); } assert(r.crews.filter(q => !q.out).length <= r.levelInfo.max); }
  assert(born > 0); assert(worst < .75, 'скачок ' + worst);
});
test('rules', 'поиск: 2 с без видимости и дальше 40 м, затем 8 с до отрыва, +500, выбор после закрытия серии', () => {
  const r = make(), q = r.crew({ x: AV.c, y: 60, h: UP }); q.hold = true; put(r, AV.c, 20, UP, 0); r.go(sec(.5), hold); assert.equal(r.state2, 'chase'); const t = r.active; assert(t > .3);
  put(r, 200, -200, UP, 0); r.go(sec(1.9), hold); assert.equal(r.state2, 'chase'); r.go(sec(.3), hold); assert.equal(r.state2, 'search'); const a = r.active, n0 = r.nextId; r.go(sec(7.6), hold); assert.equal(r.state2, 'search'); assert.equal(r.active, a, 'в поиске розыск не растёт'); assert.equal(r.nextId, n0, 'в поиске нет подкрепления');
  r.go(sec(.6), hold); assert.equal(r.state2, 'calm'); assert.equal(r.series.base, 500); assert.equal(r.choice, false); r.go(sec(2.4), hold); assert.equal(r.choice, false); r.go(sec(.4), hold); assert.equal(r.choice, true); assert.equal(r.series.banked, 500);
  const lv = r.level; r.next(); assert.equal(r.level, lv + 1); assert.equal(r.state2, 'chase'); assert.equal(r.choice, false); assert.equal(r.wave, 2);
  for (let i = 0; i < 6; i++) { r.state2 = 'calm'; r.choice = true; r.next(); } assert.equal(r.level, 5);
});
test('rules', 'ближе 40 м за углом поиск не включается', () => { const r = make(), b = city.blocks.find(b => b.x1 - b.x0 < 45 && b.x0 > -200 && b.x1 < 200 && b.y1 - b.y0 > 20) || city.blocks[0], y = (b.y0 + b.y1) / 2; const q = r.crew({ x: b.x0 - 2.4, y, h: UP }); q.hold = true; put(r, b.x0 - 2.4 + 30, b.y0 - 2, UP, 0); if (city.sees(q.x, q.y, r.car.x, r.car.y)) put(r, b.x1 + 2.4, y, UP, 0); if (Math.hypot(q.x - r.car.x, q.y - r.car.y) < 40) { r.go(sec(4), hold); assert.equal(r.state2, 'chase'); } });
test('rules', 'видимость в последнюю секунду поиска возвращает погоню на том же уровне', () => {
  const r = make(), q = r.crew({ x: AV.c, y: 60, h: UP }); q.hold = true; r.active = 80; put(r, 200, -200, UP, 0); r.go(sec(2.1), hold); assert.equal(r.state2, 'search'); r.go(sec(7.4), hold); put(r, AV.c, 10, UP, 0); r.go(sec(.2), hold); assert.equal(r.state2, 'chase'); assert.equal(r.level, 3); assert.equal(r.series.base, 0); r.go(sec(2), hold); assert.equal(r.state2, 'chase');
});
test('rules', 'задержание: 3 с рядом с патрулём, прорыв обнуляет, база серии выплачивается', () => {
  const r = make(); put(r, AV.c, 20, UP, 0); const q = r.crew({ x: AV.c + 4, y: 20, h: UP }); q.hold = true; r.go(sec(2.8), hold); assert(r.arrest > .9 && !r.over); put(r, AV.c - 9, 20, UP, 8); r.go(sec(.4), up); assert.equal(r.arrest, 0);
  put(r, AV.c, 20, UP, 0); r.series.add(r.n, 700, 'Проверка'); r.go(sec(2.95), hold); assert(!r.over); r.go(sec(.1), hold); assert.equal(r.over.reason, 'arrest'); assert.equal(r.series.banked, 700); assert.equal(r.series.base, 0);
});
test('rules', 'авария главнее задержания в тот же момент', () => { const r = make(); put(r, AV.c, 20, UP, 0); const q = r.crew({ x: AV.c + 4, y: 20, h: UP }); q.hold = true; r.go(sec(2.95), hold); r.arrestT = P.arrest.time - H / 2; put(r, AV.c, 20, UP, 0); const b = r.crew({ x: AV.c, y: 20 - 2.2 - P.rhino.hl - .25, h: Math.PI / 2, v: 60, heavy: true }); b.hold = true; b.vy = 60; r.go(1, hold); assert.equal(r.over.reason, 'wreck'); });
test('rules', 'прорыв блокпоста без касания +300 один раз, касание не платит', () => {
  const go = dx => { const r = make(), b = r.block(city.edges.find(e => e.street === AV.id && Math.abs(city.nodes[e.a].y - city.nodes[e.b].y) > 40)); assert(b, 'блокпост встал'); assert(b.gap >= P.block.gap, 'объезд ' + b.gap); put(r, b.free + dx, b.y + 30, UP, 25); r.go(sec(2.2), i => ({ throttle: .3, hasDir: true, dirX: 0, dirY: -1 })); return r; };
  const r = go(0); assert.equal(r.series.base + r.series.banked, 300); const b = r.blocks[0]; if (b) { put(r, b.free, b.y + 25, UP, 25); r.go(sec(2), up); assert(r.series.base + r.series.banked <= 300 * 1.01); }
  const s = make(), e = s.block(city.edges.find(e => e.street === AV.id && Math.abs(city.nodes[e.a].y - city.nodes[e.b].y) > 40)), k = e.parts[e.parts.length - 1]; put(s, k.x, e.y + 25, UP, 22); s.go(sec(2), up); assert.equal(s.series.base + s.series.banked, 0);
});
test('rules', '«носорог»: 2 с предупреждения, курс закреплён за 0,8 с, промах уходит на разворот, +200 один раз', () => {
  const r = make(); put(r, AV.c - 6, 210, UP, 22); const q = r.rhino({ x: AV.c, y: 40, h: Math.PI / 2 }); let warn = null, lock = null, pass = null, h0 = 0, turned = false;
  for (let i = 0; i < sec(9) && !r.over; i++) { r.go(1, R => ({ throttle: R.car.speed > 22 ? 0 : .5, hasDir: true, dirX: q.locked ? .5 : 0, dirY: -1 })); if (R0(q, 'aim') && warn === null) { warn = r.n; assert(r.warns.some(w => w.kind === 'rhino')); } if (q.locked && lock === null) { lock = r.n; h0 = q.course; } if (q.locked && lock && q.mode === 'charge') assert(Math.abs(q.course - h0) < 1e-9, 'курс закреплён'); if (pass === null && lock && q.y > r.car.y) pass = r.n; if (q.mode === 'turn') turned = true; }
  assert(warn && lock && pass, JSON.stringify([warn, lock, pass, q.mode, r.over])); assert((pass - warn) / 120 >= 2, 'предупреждение ' + (pass - warn) / 120); assert((pass - lock) / 120 >= .6 && (pass - lock) / 120 <= 1.15, 'закрепление ' + (pass - lock) / 120); assert(turned); assert.equal(r.series.base + r.series.banked, 200); assert.equal(r.hits, 0);
});
function R0(q, m) { return q.mode === m; }
test('rules', 'шипы: 5 с слабее сцепление и тяга, объезд виден, не вместе с лобовой атакой', () => {
  const e = city.edges.find(e => e.street === AV.id && Math.abs(city.nodes[e.a].y - city.nodes[e.b].y) > 40), r = make(), s = r.spike(e); assert(s && s.gap >= P.spikes.gap); put(r, s.x, s.y + 12, UP, 20); r.go(sec(.9), up); assert.equal(r.car.gripK, P.spikes.grip); assert.equal(r.car.driveK, P.spikes.drive); r.go(sec(4), up); assert.equal(r.car.gripK, P.spikes.grip); r.go(sec(1.2), hold); assert.equal(r.car.gripK, 1); assert.equal(r.car.driveK, 1);
  const c = make(), z = c.spike(e); put(c, z.free, z.y + 12, UP, 20); c.go(sec(1), up); assert.equal(c.car.gripK, 1);
  const d = make(), q = d.rhino({ x: AV.c, y: 40, h: Math.PI / 2 }); q.mode = 'aim'; q.street = AV.id; assert.equal(d.spike(e), null, 'та же улица занята атакой'); const f = make(); assert(f.spike(e)); const g = f.rhino({ x: AV.c, y: 40, h: Math.PI / 2 }); put(f, AV.c, 200, UP, 20); f.go(sec(3), { throttle: .2, hasDir: true, dirX: 0, dirY: -1 }); assert.notEqual(g.mode, 'charge', 'атака по улице с шипами');
});
test('rules', 'объезд блокпоста и шипов доступен на полной скорости с противоположного края улицы', () => {
  const v = 60, far = Math.max(P.spikes.far[0], v * P.spikes.lead); let k = 0; for (const e of city.edges) { if (e.street[0] === 'b' || e.len < 34) continue; const a = city.nodes[e.a], b = city.nodes[e.b], vert = Math.abs(a.x - b.x) < .1; for (const kind of ['block', 'spike']) for (const dir of [1, -1]) {
    const r = make({ engine: 'camaro', inst: { intake: 2, plugs: 2, pistons: 2, crank: 2, head: 2, twin: 2 } }), o = r[kind](e), c = vert ? a.x : a.y, edge = c - Math.sign(o.free - c) * (e.w / 2 - 1.2), s0 = o.s - dir * far, end = vert ? [city.lim.y0, city.lim.y1] : [city.lim.x0, city.lim.x1]; if (s0 < end[0] + 6 || s0 > end[1] - 6) continue;
    const h = vert ? dir * Math.PI / 2 : dir > 0 ? 0 : Math.PI; put(r, vert ? edge : s0, vert ? s0 : edge, h, v); let past = false; for (let i = 0; i < sec(5) && !past && !r.over; i++) { const C0 = r.car, l = o.free - (vert ? C0.x : C0.y), run = 34; r.go(1, { throttle: .7, hasDir: true, dirX: vert ? l : dir * run, dirY: vert ? dir * run : l }); past = ((vert ? C0.y : C0.x) - o.s) * dir > 4; }
    assert(past && r.hits === 0 && !r.spiked, `${kind} на ${e.street}, ход ${dir}: ударов ${r.hits}, шипы ${r.spiked}`); k++;
  } } assert(k > 100, 'случаев ' + k);
});
test('rules', 'таран: экипаж выведен из строя, +5 с к розыску, масса и передок помогают', () => {
  const ram = (mass, front) => { const r = make(); r.car.mass = mass; r.car.body.front = front; const q = r.crew({ x: AV.c, y: 0, h: 0 }); q.hold = true; put(r, AV.c, 14, UP, 24); const a = r.active; r.go(sec(.8), up); return { out: !!q.out, plus: r.active - a, loss: r.lastLoss, dmg: q.dmg, end: r.over && r.over.reason }; };
  const a = ram(1300, 1), b = ram(1900, 1.4), c = ram(1000, 1); assert(a.out, JSON.stringify(a)); assert(a.plus > 5 && a.plus < 6); assert(b.loss < a.loss && b.dmg > a.dmg); assert(c.loss > a.loss && c.dmg < a.dmg);
});
test('rules', 'экипажи не проходят друг сквозь друга и сквозь дома', () => {
  const r = make({ empty: false, seed: 4 }); r.active = 212; let worst = 0, wall = 0; for (let i = 0; i < sec(50) && !r.over; i++) { r.go(1, driver); if (i % 6) continue; for (const q of r.crews) { if (city.blocks.some(b => q.x > b.x0 && q.x < b.x1 && q.y > b.y0 && q.y < b.y1)) wall++; for (const o of r.crews) if (o !== q) { const c = DR.contact.sweep(q, 0, 0, o); if (c) worst = Math.max(worst, c.depth); } } } assert.equal(wall, 0); assert(worst < .6, 'перекрытие ' + worst);
});
// Водитель для прогонов: едет по улицам вперёд, на перекрёстках выбирает свободный путь, домов не задевает.
function driver(r) {
  const c = r.car, h = c.speed > 3 ? Math.atan2(c.vy, c.vx) : c.h; if (r.auto === undefined || r.n - r.auto.n > 12) {
    let best = null; for (let k = -10; k <= 10; k++) { const a = h + k * .16, reach = Math.min(...[-1.6, 0, 1.6].map(o => city.ray(c.x - Math.sin(a) * o, c.y + Math.cos(a) * o, a, 110))); let s = reach - Math.abs(k) * 2.2; for (const q of r.crews) { const dx = q.x - c.x, dy = q.y - c.y, f = dx * Math.cos(a) + dy * Math.sin(a), w = Math.abs(-dx * Math.sin(a) + dy * Math.cos(a)); if (f > 0 && f < 45 && w < 3.4) s -= (45 - f) * 2.4; } for (const b of r.blocks) for (const q of b.parts) { const dx = q.x - c.x, dy = q.y - c.y, f = dx * Math.cos(a) + dy * Math.sin(a), w = Math.abs(-dx * Math.sin(a) + dy * Math.cos(a)); if (f > 0 && f < 60 && w < 3.4) s -= 60; } if (!best || s > best.s) best = { s, a, reach }; }
    r.auto = { n: r.n, a: best.a, reach: best.reach };
  }
  const v = c.speed, lim = Math.sqrt(Math.max(0, r.auto.reach - 9) * 2 * 6) + 5; return { throttle: v > Math.min(lim, 34) ? 0 : 1, hasDir: true, dirX: Math.cos(r.auto.a), dirY: Math.sin(r.auto.a) };
}
globalThis.chaseDriver = driver;
test('bot', 'повтор с зерном: одинаковый ввод даёт одинаковую погоню', () => { const play = () => { const r = make({ empty: false, seed: 11 }); r.go(sec(40), driver); return [r.n, r.series.banked, r.dist, r.state2, r.active, r.crews.map(q => [q.id, q.x, q.y, q.job])]; }; assert.deepEqual(play(), play()); });
test('bot', 'экипажи держатся рядом, не застревают, погоня играбельна', () => {
  const res = []; for (const [engine, seed] of [['i16', 1], ['i16', 2], ['camaro', 3], ['camaro', 4]]) { const r = make({ engine, seed, empty: false }); let stuck = 0, live = 0, near = 0, esc = 0; for (let i = 0; i < sec(90) && !r.over; i++) { r.go(1, driver); if (r.choice) { esc++; r.next(); } if (i % 60 === 0) { const L = r.crews.filter(q => !q.out && q.job !== 'block'); live += L.length; stuck += L.filter(q => Math.hypot(q.vx, q.vy) < 1).length; if (L.some(q => Math.hypot(q.x - r.car.x, q.y - r.car.y) < 45)) near++; } } res.push({ engine, seed, сек: r.n / 120 | 0, уровень: r.level, рядом: Math.round(near / (r.n / 60) * 100) + '%', стоят: Math.round(stuck / live * 100) + '%', отрывов: esc, ударов: r.hits, счёт: r.series.banked, итог: r.over ? r.over.reason : 'едет' }); assert(stuck / live < .2, 'застряли ' + stuck / live); }
  console.table(res);
});
console.log(n, 'проверок погони пройдено');
