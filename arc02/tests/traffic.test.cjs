// «Трафик» без браузера: node tests/traffic.test.cjs [rules|flow|bot]. Без аргумента идёт всё.
'use strict';
const assert = require('node:assert/strict');
Object.assign(globalThis, { window: globalThis, innerWidth: 412, innerHeight: 875, addEventListener() {}, location: { search: '' } });
eval(require('../tools/source.cjs').script().split('// ---- input.js')[0]);
const DR = globalThis.DR, H = 1 / 120, KMH = 1 / 3.6, T = DR.MODES.traffic, FULL = { intake: 2, plugs: 2, pistons: 2, crank: 2, head: 2, twin: 2 };
const near = (a, b, eps, m) => assert(Math.abs(a - b) <= eps, `${m}: ${a} вместо ${b}`);
const only = process.argv[2]; let n = 0; const test = (group, name, fn) => { if (only && only !== group) return; try { fn(); n++; } catch (e) { console.error('НЕ ПРОЙДЕН:', name); throw e; } };
const make = (o = {}) => { const b = DR.buildConfig(o.engine || 'camaro', o.inst || {}, 'free', 6), w = new DR.World(b.cfg); w.car.pt.tune = b.tune; const r = new DR.TrafficRun(w, DR.challengeById('traffic'), { seed: o.seed || 7, empty: o.empty }); r.attach(); r.log = []; r.go = (k, inp) => { for (let i = 0; i < k; i++) { w.step(H, Object.assign({ throttle: 0, hasDir: false, dirX: 0, dirY: 0 }, typeof inp === 'function' ? inp(r) : inp)); r.log.push(...w.events); w.events.length = 0; } return r; }; return r; };
// пустая дорога, машина едет ровно со скоростью v; чужая стоит в d метрах впереди и смещена вбок
const lane = (v, list) => { const r = make({ empty: true }), c = r.car; Object.assign(c, { x: 0, vx: 0, vy: -v, h: -Math.PI / 2, u: v, speed: v }); r.list = list.map(o => r.put(Object.assign({ type: 'sedan', v: 20, x: 3, ahead: 20 }, o))); for (const q of r.list) q.hold = true; return r; };
const cruise = r => ({ throttle: .5, hasDir: true, dirX: 0, dirY: -1 });
const LAT = .92 + .9; // половины ширины игрока и легковушки

test('rules', 'обгон 100, один раз за машину', () => {
  const r = lane(40, [{ x: 4 }]); r.go(240, cruise); assert.equal(r.series.base, 100); assert.equal(r.series.count, 1); assert.equal(r.stats.passes, 1);
  // откатиться назад и обогнать ту же машину снова
  const q = r.list[0]; for (let k = 0; k < 3; k++) { q.y = r.car.y - 20; q.py = q.y; r.go(240, cruise); } assert.equal(r.stats.passes, 1); assert.equal(r.series.base + r.series.banked >= 100 && r.series.count <= 1, true);
});
test('rules', 'медленный обгон и малая скорость не платят', () => {
  const r = lane(22, [{ x: 4 }]); r.go(1400, () => { r.list[0].vy = r.car.vy + 9 * KMH; return cruise(); }); assert.equal(r.rel(r.list[0]), 'ahead'); assert.equal(r.stats.passes, 0);
  const s = lane(14, [{ x: 4, v: 5 }]); s.car.pt.gear = 2; s.go(300, () => ({ throttle: 0, hasDir: true, dirX: 0, dirY: -1 })); assert(s.car.speed < 55 * KMH); assert.equal(s.stats.passes, 0);
});
test('rules', 'впритирку +100, на волоске +250 вместо +100', () => {
  for (const [g, sum] of [[1.0, 100], [.6, 200], [.2, 350]]) { const r = lane(40, [{ x: LAT + g }]); r.go(240, cruise); assert.equal(r.hits, 0); assert.equal(r.series.base, sum, 'просвет ' + g); assert.equal(r.series.count, 1, 'сближение и обгон — одно действие'); }
});
test('rules', 'сближение без завершённого обгона платится один раз, обгон потом даёт только базу', () => {
  const r = lane(40, [{ x: LAT + .5, v: 30, ahead: 6 }]), q = r.list[0]; let k = 0; while (r.rel(q) !== 'over' && k++ < 400) r.go(1, cruise); r.go(12, cruise);
  r.car.x -= 1.6; r.car.px = r.car.x; r.go(4, cruise); assert.equal(r.series.base, 100, 'ушёл вбок — сближение засчитано'); assert.equal(r.series.note.text, 'Впритирку'); r.go(300, cruise); assert.equal(r.series.base, 200); assert.equal(r.series.count, 2);
});
test('rules', 'движение вровень и касание сближением не считаются', () => {
  const r = lane(30, [{ x: LAT + .3, v: 30, ahead: 0 }]); for (let i = 0; i < 400; i++) { r.list[0].vy = r.car.vy; r.go(1, () => ({ throttle: .15, hasDir: true, dirX: 0, dirY: -1 })); } r.car.x -= 3; r.car.px = r.car.x; r.go(5, cruise); assert.equal(r.series.base, 0);
  const t = lane(40, [{ x: LAT + .05 }]); let c = 0; t.go(240, s => (c++ > 20 && c < 70 ? { throttle: .5, hasDir: true, dirX: .25, dirY: -1 } : cruise())); assert(t.hits > 0); assert.equal(t.stats.passes, 0, 'грязный обгон не платит'); assert.equal(t.over, null);
});
test('rules', 'цепочка: +50 за звено, не больше +250, рвётся через 1,5 с', () => {
  const r = lane(40, Array.from({ length: 8 }, (_, i) => ({ x: i % 2 ? 4 : -4, ahead: 15 + i * 18 }))), got = []; let b = 0; for (let i = 0; i < 1200; i++) { r.go(1, cruise); const s = r.series.base; if (s > b) got.push(s - b); b = s; }
  assert.deepEqual(got.slice(0, 8), [100, 150, 200, 250, 300, 350, 350, 350]);
  const t = lane(40, [{ x: 4, ahead: 10 }, { x: -4, ahead: 55 }]); t.go(500, cruise); assert.equal(t.stats.passes, 2); assert.equal(t.series.base, 200);
});
test('rules', 'два обгона за один шаг идут по моменту пересечения', () => {
  const r = lane(90, [{ x: 4, v: 5, ahead: 10 }, { x: -4, v: 5, ahead: 10.2 }]); r.go(60, cruise); const o = r.log.filter(e => e.type === 'pass').map(e => e.id); assert.deepEqual(o, [r.list[0].id, r.list[1].id]); assert.equal(r.series.base, 250); assert.equal(r.series.count, 2);
  const s = lane(90, [{ x: 4, v: 5, ahead: 10.2 }, { x: -4, v: 5, ahead: 10 }]); s.go(60, cruise); assert.deepEqual(s.log.filter(e => e.type === 'pass').map(e => e.id), [s.list[1].id, s.list[0].id]);
});
test('rules', 'событие пролёта хранит дистанцию и относительную скорость', () => { const r = lane(40, [{ x: LAT + .6 }]); r.go(240, cruise); const e = r.log.find(e => e.type === 'pass'); near(e.dist, .6, .1, 'просвет'); assert(e.rel > 15); assert.equal(e.side, 1); });

test('rules', 'коридор: сплошная стена, щель, недосягаемая щель', () => {
  const xs = [-5.4, -1.8, 1.8, 5.4], me = { x: 0, y: 0, v: 60 }, car = (x, d, v = 20) => ({ x, tx: x, y: -d, vy: -v, hl: 2.25, hw: .9 }), wall = xs.map(x => car(x, 100)).concat([car(-8.7, 100), car(8.7, 100)]);
  assert.equal(DR.corridor(wall, me).ok, false); assert.equal(DR.corridor(wall.filter((_, i) => i !== 2), me).ok, true); assert.equal(DR.corridor([], me).ok, true);
  // проход справа, следом проход слева: на 60 м/с между рядами нужно место
  const a = [car(-8.7, 100), car(-5.4, 100), car(-1.8, 100), car(1.8, 100)], b = d => [car(8.7, d), car(5.4, d), car(1.8, d), car(-1.8, d)];
  assert.equal(DR.corridor([...a, ...b(112)], me).ok, false); assert.equal(DR.corridor([...a, ...b(220)], me).ok, true);
});
test('rules', 'дорога держит обе схемы управления и не даёт развернуться', () => {
  for (const mk of [t => ({ throttle: 1, hasDir: true, turn: t, dirX: 0, dirY: 0 }), t => ({ throttle: 1, hasDir: true, dirX: t, dirY: t ? .3 : -1 })]) {
    const r = make({ empty: true, inst: FULL }); r.go(600, () => mk(0)); near(r.car.x, r.spawnX, 1.6, 'прямо по дороге'); const x0 = r.car.x; r.go(40, () => mk(1)); assert(r.car.x > x0 + .5, 'вправо'); r.go(200, () => mk(-1)); assert(r.car.vy < 0); r.go(2400, () => mk(1)); assert.equal(r.over, null, 'прижатие к отбойнику не разрушает'); assert(Math.abs(r.car.x) < T.rail); assert(r.car.vy < -5);
  }
});
test('rules', 'изгибы: обе половины ведут машину по дороге на любой скорости', () => {
  for (const [engine, inst] of [['i16', {}], ['camaro', FULL]]) { const r = make({ empty: true, engine, inst }); let k = 0, out = 0; for (let i = 0; i < 120 * 60; i++) { r.go(1, { throttle: 1, hasDir: true, turn: 0 }); k = Math.max(k, Math.abs(r.curve(r.travelled))); out = Math.max(out, Math.abs(r.car.x - r.spawnX)); } assert(k > .0008, 'изгибов нет'); assert(out < 1.8, engine + ' ушёл на ' + out); }
});
test('rules', 'накат: газ отпущен, мотор тормозит, машина держится дороги', () => { const r = make({ empty: true }); r.go(900, { throttle: 1, hasDir: true, turn: 0 }); const v = r.car.speed; r.go(240, { throttle: 0, hasDir: false, turn: 0 }); assert(r.car.speed < v - 3); assert.equal(r.car.pt.throttle, 0); assert(Math.abs(r.car.x) < 4); });
test('rules', 'локальные координаты и отдельный счётчик дистанции', () => { const r = make({ empty: true }); r.go(120 * 60, { throttle: 1, hasDir: true, turn: 0 }); assert(r.dist > 3000); assert(Math.abs(r.car.y) <= T.rebase + 2); near(r.travelled, r.dist, 30, 'пройденное'); });
test('rules', 'дрифт достижим и на шоссе', () => { const r = make({ empty: true, inst: FULL }); r.go(240, { throttle: 1, hasDir: true, turn: 0 }); let k = 0; r.go(1200, () => ({ throttle: 1, hasDir: true, turn: Math.floor(k++ / 62) % 2 ? 1 : -1 })); assert(r.stats.drift > 40, 'очков за занос ' + r.stats.drift); });

test('flow', 'поток: первые 5 с свободны, никого перед носом, плотность растёт, нет стены', () => {
  for (const seed of [1, 2, 3]) {
    const r = make({ seed, engine: 'camaro' }), known = new Set(r.list.map(q => q.id)), dens = []; let bad = 0, signal = 0; assert(r.list.every(q => r.car.y - q.y >= T.first - 1));
    for (let i = 0; i < 120 * 90; i++) {
      r.go(1, bot); if (r.over) break;
      for (const q of r.list) { if (!known.has(q.id)) { known.add(q.id); const d = r.car.y - q.y; assert(d > T.hidden || d < -T.behind + 25, 'появился в кадре: ' + d); } if (q.change && !q.told) { q.told = 1; signal++; assert(q.blinked >= T.change.blink - H, 'перестроение без поворотника'); } }
      if (i < 600) assert(!r.list.some(q => r.car.y - q.y > 0 && r.car.y - q.y < 60), 'первые 5 с');
      if (i % 120 === 0) { dens.push(r.list.length); if (!DR.corridor(r.list, { x: r.car.x, y: r.car.y, v: Math.max(r.car.speed, 30) }).ok) bad++; }
    }
    assert(known.size > 30); assert(signal > 2, 'перестроений ' + signal); assert(dens.slice(-20).reduce((a, b) => a + b, 0) > dens.slice(5, 25).reduce((a, b) => a + b, 0), 'плотность не растёт'); assert(bad <= 3, `перекрыто секунд: ${bad}`);
  }
});
// Простой водитель: смотрит вперёд и едет в самый свободный просвет. Служит доказательством, что объезд есть.
function bot(r) {
  const c = r.car, v = c.speed; let best = null;
  for (let x = -8.6; x <= 8.61; x += .4) {
    let free = 260, cost = Math.abs(x - c.x) * 1.4; const need = Math.abs(x - c.x) / 9;
    for (const q of r.list) { const d = c.y - q.y - q.hl - c.hl, close = v + q.vy; if (d < -(q.hl + c.hl) * 2) continue; const w = q.hw + c.hw + .3, tx = q.change || q.blink ? q.tx : q.x, on = Math.abs(x - q.x) < w || Math.abs(x - tx) < w, mid = (Math.min(x, c.x) - w < q.x && q.x < Math.max(x, c.x) + w); if (on) free = Math.min(free, d <= 0 ? 0 : close > 0 ? d / close * v : 260); if (mid && d < close * need && !(on && d > 0 && close <= 0)) cost += d < 1 ? 400 : 120; }
    const s = Math.min(free, v * 4 + 20) - cost; if (!best || s > best.s) best = { s, x, free };
  }
  const dx = best.x - c.x, a = Math.max(-1, Math.min(1, dx * 2.2 / Math.max(6, v * .25)));
  return { throttle: best.free < v * 1.1 && v > 26 ? 0 : 1, hasDir: true, dirX: Math.sin(a), dirY: -Math.cos(a) };
}
globalThis.trafficBot = bot;
test('bot', 'повтор с зерном: одинаковый ввод даёт одинаковый заезд', () => { const play = () => { const r = make({ seed: 11 }); r.go(120 * 25, bot); return [r.n, r.series.banked, r.dist, r.car.x, r.list.map(q => [q.id, q.x, q.y])]; }; assert.deepEqual(play(), play()); });
test('bot', 'объезд есть на максимальной скорости', () => {
  const res = []; for (const [engine, inst] of [['i16', {}], ['camaro', FULL]]) for (const seed of [21, 22, 23]) { const r = make({ seed, engine, inst }); let top = 0, closed = 0, checks = 0; for (let i = 0; i < 120 * 60 && !r.over; i++) { r.go(1, bot); top = Math.max(top, r.car.speed); if (i % 30 === 0) { checks++; if (!DR.corridor(r.list, { x: r.car.x, y: r.car.y, v: r.car.speed }).ok) closed++; } } res.push({ engine, seed, сек: +(r.n / 120).toFixed(0), макс: +(top * 3.6).toFixed(0), обгонов: r.stats.passes, счёт: r.series.banked, ударов: r.hits, итог: r.over ? r.over.reason : 'едет', закрыто: closed + '/' + checks }); }
  console.table(res); assert(res.filter(x => x.сек >= 60).length >= 4, 'бот не проезжает'); assert(res.every(x => parseInt(x.закрыто) <= 6));
});
console.log(n, 'проверок трафика пройдено');
