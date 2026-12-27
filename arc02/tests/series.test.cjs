// Счётчик серии и столкновения без браузера: node tests/series.test.cjs
'use strict';
const assert = require('node:assert/strict');
Object.assign(globalThis, { window: globalThis, innerWidth: 412, innerHeight: 875, addEventListener() {}, location: { search: '' } });
eval(require('../tools/source.cjs').script().split('// ---- input.js')[0]);
const DR = globalThis.DR, near = (a, b, eps, m) => assert(Math.abs(a - b) <= eps, `${m}: ${a} вместо ${b}`);
let n = 0; const test = (name, fn) => { try { fn(); n++; } catch (e) { console.error('НЕ ПРОЙДЕН:', name); throw e; } };

// 1 200 очков базы, девять действий: 1 + 0,25 × 8 = ×3. Последнее пополнение на шаге at.
const loaded = (at = 1000) => { const s = new DR.Series(); s.begin(at); for (let i = 0; i < 9; i++) s.add(at, i ? 100 : 400, 'Обгон'); assert.equal(s.base, 1200); assert.equal(s.mult, 3); return s; };

test('первое действие ×1, дальше по четверти до ×5', () => {
  const s = new DR.Series(), got = []; s.begin(0);
  for (let i = 0; i < 20; i++) { s.add(0, 1, ''); got.push(s.mult); }
  assert.deepEqual(got.slice(0, 5), [1, 1.25, 1.5, 1.75, 2]); assert.equal(got[16], 5); assert.equal(got[19], 5);
});
test('тишина 360 шагов закрывает серию с множителем ровно один раз', () => {
  const s = loaded(); s.begin(1359); assert.equal(s.banked, 0); s.begin(1360); assert.equal(s.banked, 3600);
  assert.equal(s.base, 0); assert.equal(s.count, 0); for (let k = 1361; k < 2000; k++) s.begin(k); assert.equal(s.banked, 3600); assert.equal(s.best, 3600);
});
test('касание на шаге 359 даёт только базу, серию можно начать снова', () => {
  const s = loaded(); s.begin(1359); s.hit(1359); assert.equal(s.banked, 1200); assert.equal(s.base, 0);
  s.begin(1360); assert.equal(s.banked, 1200); s.add(1360, 100, ''); assert.equal(s.mult, 1); assert.equal(s.base, 100);
});
test('удар на шаге 360 приходит уже после закрытия', () => {
  const s = loaded(); s.begin(1360); s.hit(1360); s.hit(1360); assert.equal(s.banked, 3600);
});
test('обгон на шаге 359 продлевает на 360 шагов от обгона', () => {
  const s = loaded(); s.begin(1359); s.add(1359, 100, ''); s.begin(1360); assert.equal(s.banked, 0);
  s.begin(1359 + 359); assert.equal(s.banked, 0); s.begin(1359 + 360); assert.equal(s.banked, Math.round(1300 * 3.25));
});
test('на шаге удара бонусов нет', () => {
  const s = loaded(); s.begin(1100); s.hit(1100); s.add(1100, 100, ''); assert.equal(s.base, 0); assert.equal(s.banked, 1200);
});
test('округление один раз при зачислении', () => {
  const s = new DR.Series(); s.begin(0); s.add(0, 33.3, ''); s.add(0, 33.3, ''); s.begin(360); assert.equal(s.banked, Math.round(66.6 * 1.25)); assert(Number.isInteger(s.banked));
});
test('действие без роста множителя продлевает таймер', () => {
  const s = new DR.Series(); s.begin(0); s.add(0, 20, 'Дрифт'); s.begin(24); s.add(24, 20, 'Дрифт', { count: false }); assert.equal(s.mult, 1); assert.equal(s.base, 40); assert.equal(s.last, 24);
});
test('остаток времени убывает от 1 до 0', () => { const s = loaded(0); assert.equal(s.left(0), 1); assert.equal(s.left(180), .5); assert.equal(s.left(360), 0); assert.equal(new DR.Series().left(5), 0); });

// ---------- контакты ----------
const box = (x, y, h = 0, hl = 2.2, hw = .92, o) => Object.assign({ x, y, h, hl, hw }, o);
test('зазор между контурами', () => {
  near(DR.contact.gap(box(0, 0), box(0, 3)), 3 - 1.84, 1e-9, 'борт к борту'); near(DR.contact.gap(box(0, 0), box(10, 0)), 5.6, 1e-9, 'нос к корме');
  near(DR.contact.gap(box(0, 0), box(4.4 + 3, 1.84 + 4)), 5, 1e-9, 'угол к углу'); assert.equal(DR.contact.gap(box(0, 0), box(1, 1)), 0);
  near(DR.contact.gap(box(0, 0), box(0, 4, Math.PI / 2)), 4 - .92 - 2.2, 1e-9, 'повёрнутая');
});
test('пересечение за шаг ловится на любой скорости', () => {
  // тонкая стенка 0,2 м, за шаг машина пролетает 6 м
  const c = DR.contact.sweep(box(0, 0), 6, 0, box(4, 0, 0, .1, 4)); assert(c); near(c.t, (4 - .1 - 2.2) / 6, 1e-9, 'момент'); near(c.nx, -1, 1e-9, 'нормаль к игроку'); near(c.ny, 0, 1e-9, 'нормаль');
  assert.equal(DR.contact.sweep(box(0, 0), 1, 0, box(4, 0, 0, .1, 4)), null); assert.equal(DR.contact.sweep(box(0, 0), 6, 0, box(4, 9, 0, .1, 4)), null);
  const o = DR.contact.sweep(box(0, 0), 0, 0, box(0, 1.8)); assert(o && o.t === 0); near(o.ny, -1, 1e-9, 'вбок'); near(o.depth, .04, 1e-9, 'глубина');
});
const car = (vx, vy, mass = 1300) => ({ x: 0, y: 0, h: Math.atan2(vy, vx), vx, vy, r: 0, mass });
const WALL = { vx: 0, vy: 0, mass: Infinity };
test('скорость сближения берётся по нормали до коррекции', () => {
  const s = DR.contact.severity(car(10, 0), { vx: 4, vy: 0, mass: 1300 }, -1, 0); near(s.closing, 6, 1e-9, 'сближение'); near(s.loss, 3, 1e-9, 'равные массы делят удар');
  assert.equal(DR.contact.severity(car(-10, 0), WALL, -1, 0).closing, 0); near(DR.contact.severity(car(10, 0), WALL, -1, 0).loss, 10, 1e-9, 'стена');
});
test('границы 3 и 15 м/с', () => {
  const k = v => DR.contact.severity(car(v, 0), WALL, -1, 0).kind; assert.equal(k(2.99), 'light'); assert.equal(k(3), 'push'); assert.equal(k(14.99), 'push'); assert.equal(k(15), 'wreck');
});
test('лёгкий конус не разрушает кузов на любой скорости', () => { assert.equal(DR.contact.severity(car(100, 0), { vx: 0, vy: 0, mass: DR.MODES.hit.coneMass }, -1, 0).kind, 'light'); });
test('боковое касание на 250 км/ч оставляет шанс', () => {
  const v = 250 / 3.6, a = 8 * Math.PI / 180; const s = DR.contact.severity(car(v * Math.cos(a), v * Math.sin(a)), WALL, 0, -1); assert.equal(s.kind, 'push');
  // чиркнул углом: перекрытие 5 см при разнице 40 м/с — не лобовой удар
  const c = DR.contact.sweep(box(0, 0), .33, 0, box(4.5, 1.79)); assert(c); const g = DR.contact.severity(car(40, 0), { vx: 0, vy: 0, mass: 1400 }, c.nx, c.ny); assert.notEqual(g.kind, 'wreck');
  // а перекрытие в полмашины — лобовой
  const f = DR.contact.sweep(box(0, 0), .33, 0, box(4.5, .9)); assert.equal(DR.contact.severity(car(40, 0), { vx: 0, vy: 0, mass: 1400 }, f.nx, f.ny).kind, 'wreck');
});
test('прочность, поглощение и усиленный передок снижают потерю', () => {
  const base = DR.contact.severity(car(16, 0), WALL, -1, 0), p = o => DR.contact.severity(Object.assign(car(16, 0), { body: Object.assign({ strength: 1, absorb: 0, front: 1 }, o) }), WALL, -1, 0);
  assert.equal(base.kind, 'wreck'); assert.equal(p({ strength: 1.3 }).kind, 'push'); assert.equal(p({ absorb: .3 }).kind, 'push'); assert.equal(p({ front: 1.4 }).kind, 'push');
  const side = Object.assign(car(0, 16), { h: 0, body: { strength: 1, absorb: 0, front: 1.4 } }); assert.equal(DR.contact.severity(side, WALL, 0, -1).kind, 'wreck', 'передок не защищает борт');
});
test('импульс сохраняет количество движения', () => {
  const a = Object.assign(car(20, 0), { x: 0, y: 0 }), b = { x: 4.4, y: 0, h: 0, vx: 5, vy: 0, r: 0, mass: 2600, hl: 2.2, hw: .92 }; const p0 = a.vx * 1300 + b.vx * 2600;
  DR.contact.impulse(a, b, -1, 0, 2.2, 0); near(a.vx * 1300 + b.vx * 2600, p0, 1e-6, 'импульс'); assert(b.vx > 5); assert(a.vx < b.vx + 1e-9);
});
test('разрушение: четыре колеса, бампер и капот летят по движению и останавливаются', () => {
  const run = () => { const d = new DR.Debris(); d.burst({ x: 0, y: 0, h: 0, vx: 25, vy: 0, r: 1 }, { x: 2.2, y: .3, nx: -1, ny: 0, closing: 25 }, DR.rng(5)); return d; }, d = run();
  assert.deepEqual(d.items.filter(p => p.on).map(p => p.kind).filter(k => k !== 'shard').sort(), ['bumper', 'hood', 'wheel', 'wheel', 'wheel', 'wheel']);
  for (let i = 0; i < 120; i++) d.step(1 / 120); for (const p of d.items) assert(!p.on || [p.x, p.y, p.z, p.a].every(Number.isFinite) && p.z >= 0);
  assert(d.items.some(p => p.x > 6)); assert.deepEqual(run().items, run().items, 'одинаковое зерно — одинаковый разлёт');
  const size = d.items.length; d.burst({ x: 0, y: 0, h: 0, vx: 1, vy: 0, r: 0 }, { x: 2, y: 0, nx: -1, ny: 0, closing: 16 }, DR.rng(6)); assert.equal(d.items.length, size, 'обломки берутся из пула');
});

// ---------- заезд целиком: машина, препятствия и счёт на общем шаге ----------
const H = 1 / 120;
class Yard extends DR.ModeRun { // пустая площадка с заданными препятствиями
  constructor(w, list = []) { super(w, { id: 'yard', title: 'Проба' }, { seed: 1 }); this.list = list.map((o, i) => Object.assign({ id: i + 1, h: 0, vx: 0, vy: 0, r: 0, mass: Infinity, kind: 'wall', px: o.x, py: o.y }, o)); }
  obstacles() { return this.list; }
  maneuvers() { if (this.bonus) this.bonus(); }
}
const yard = (list, vx = 0, vy = 0, engine = 'camaro') => {
  const c = DR.buildConfig(engine, {}, 'free', 6).cfg, w = new DR.World(c), r = new Yard(w, list); r.attach({ x: 0, y: 0, h: Math.atan2(vy, vx) }); Object.assign(w.car, { vx, vy, u: Math.hypot(vx, vy), speed: Math.hypot(vx, vy) });
  r.events = []; r.go = (steps, inp = { throttle: 0, hasDir: false, dirX: 0, dirY: 0 }) => { for (let i = 0; i < steps; i++) { w.step(H, Object.assign({}, typeof inp === 'function' ? inp(i) : inp)); r.events.push(...w.events); w.events.length = 0; } return r; }; return r;
};
const stake = (r, B = 1200) => { for (let i = 0; i < 9; i++) r.series.add(r.n, B / 9, 'Обгон'); };

test('два касания за шаг: одна выплата, последствия по сильнейшему', () => {
  const r = yard([{ x: 2.2 + .15 + .2, y: -1.2, hl: .2, hw: .8 }, { x: 2.2 + .15 + .2, y: 1.2, hl: .2, hw: .8, mass: 40 }], 20, 0); stake(r); r.go(1);
  assert.equal(r.series.banked, 1200); assert.equal(r.hits, 1); assert.equal(r.over.reason, 'wreck', 'стена сильнее ящика');
});
test('длинное трение о стену: одна выплата, серия не растёт, после отрыва растёт снова', () => {
  const r = yard([{ x: 60, y: -1.4, hl: 80, hw: .4 }], 25, -1.5); stake(r); r.bonus = () => r.series.add(r.n, 100, 'Проба');
  let first = 0; for (let i = 0; i < 90; i++) { r.go(1, { throttle: .4, hasDir: true, dirX: 1, dirY: -.35 }); if (r.hits && !first) { first = r.n; r.mark = r.series.banked; } if (first) assert.equal(r.series.base, 0, 'шаг ' + r.n); }
  assert(first > 0 && first < 60); assert.equal(r.series.banked, r.mark, 'трение не платит повторно'); assert.equal(r.over, null);
  r.go(80, { throttle: .4, hasDir: true, dirX: 1, dirY: .5 }); assert(r.series.base > 0, 'после отрыва серия снова растёт');
});
test('удар на границе таймера внутри заезда', () => {
  // стена стоит так, что касание приходится на заданный шаг
  const at = k => { const v = 6, r = yard([{ x: 0, y: 0, hl: .2, hw: 6 }], v, 0); r.list[0].x = r.list[0].px = 1e4; r.go(1); stake(r); const n0 = r.n; r.go(k - 1); r.list[0].x = r.list[0].px = r.car.x + 2.2 + .2 + .001; r.go(1); assert.equal(r.n - n0, k); assert.equal(r.hits, 1); return r.series.banked; };
  assert.equal(at(359), 1200); assert.equal(at(360), 3600); assert.equal(at(361), 3600);
});
test('разрушение: ввод выключен, итог один раз через 1,3 с', () => {
  const r = yard([{ x: 30, y: 0, hl: .5, hw: 9 }], 28, 0); stake(r); let done = 0, thr = 0; for (let i = 0; i < 600; i++) { r.go(1, { throttle: 1, hasDir: true, dirX: 1, dirY: 0 }); if (r.over && r.n > r.over.step) thr = Math.max(thr, r.car.pt.throttle); if (r.step(r.world, H) === 'finish') { done++; assert.equal(r.n - r.over.step, 156); } }
  assert.equal(done, 1); assert.equal(thr, 0); assert.equal(r.over.reason, 'wreck'); assert.equal(r.series.banked, 1200); assert.equal(r.run.score, 1200); assert(r.debris.items.filter(p => p.on).length >= 6);
  assert(r.car.x < 30 - 2.2 + .1, 'разбитая машина не проходит сквозь стену'); r.end('arrest'); assert.equal(r.over.reason, 'wreck');
});
test('лёгкий конус сбивает серию, машина едет дальше', () => {
  const r = yard([{ x: 3, y: 0, hl: .2, hw: .2, mass: DR.MODES.hit.coneMass, kind: 'cone' }], 40, 0); stake(r); r.go(30); assert.equal(r.series.banked, 1200); assert.equal(r.over, null); assert(r.car.speed > 36); assert(r.list[0].vx > 20);
});
test('дрифт: порог 0,35 с, тик 0,2 с, множитель раз в секунду, перекладка до 0,2 с', () => {
  const r = yard([]), d = r.drift, S = r.series; let n = 0; const slide = (steps, deg, kmh = 80) => { for (let i = 0; i < steps; i++) { n++; S.begin(n); r.driftStep(n, deg * Math.PI / 180, kmh / 3.6, 1, n * .1, 0, 0); } };
  slide(41, 20); assert.equal(S.base, 0); slide(1, 20); assert.equal(S.base, 20); slide(24, 20); assert.equal(S.base, 40); assert.equal(S.count, 1, 'множитель не чаще раза в секунду'); slide(96, 20); assert.equal(S.count, 2); assert.equal(S.base, 120);
  slide(20, 0); slide(4, -20); assert.equal(S.base, 120); slide(20, -20); assert.equal(S.base, 140, 'перекладка не сбрасывает занос'); slide(25, 0); slide(41, -20); assert.equal(S.base, 140); slide(1, -20); assert.equal(S.base, 160, 'после паузы нужно снова 0,35 с');
  slide(30, 9); assert(S.base > 160, 'выход из заноса на 8°'); const b = S.base; slide(60, 7); slide(80, 60); slide(80, 20, 40); assert.equal(S.base, b, 'угол больше 50° и малая скорость не платят');
});
test('пончики на месте не платят бесконечно', () => {
  const r = yard([]), S = r.series; let n = 0, sum = 0; const R = 6, v = 13; for (let i = 0; i < 120 * 12; i++) { n++; S.begin(n); const a = v / R * n / 120; r.driftStep(n, .5, v, 1, Math.cos(a) * R, Math.sin(a) * R, a); if (n === 360) sum = S.banked + S.base; } assert(sum > 0); assert(S.banked < 900, 'круги дали ' + S.banked); assert.equal(S.base, 0);
});
test('настоящий занос на газу засчитывается и даёт одинаковый счёт при 30, 60 и 120 FPS', () => {
  const play = fps => { const r = yard([{ x: 40, y: 55, hl: 3, hw: 3 }], 18, 0), clock = new DR.Clock(); let t = 0;
    for (let f = 0; f < fps * 12; f++) { const k = Math.floor(t * 2 + 1e-6) % 4, inp = { throttle: 1, hasDir: true, dirX: [1, .2, 1, .3][k], dirY: [.4, 1, -.6, .9][k] }; clock.advance(1 / fps, () => r.go(1, inp)); t += 1 / fps; } return [r.n, r.series.banked, r.series.base, r.series.count, r.hits, r.car.x, r.car.y, r.car.h, r.car.pt.rpm]; };
  const a = play(120); assert(a[0] === 1440); assert(a[1] + a[2] > 100, 'дрифт не засчитан ' + a); assert.deepEqual(play(60), a); assert.deepEqual(play(30), a);
});
test('замер кадров: медиана, p95 и худший кадр', () => {
  const m = new DR.FrameMeter(); assert.equal(m.median, 0); for (let i = 0; i < 95; i++) m.add(8.3, 5); for (let i = 0; i < 5; i++) m.add(25, 9); assert(Math.abs(m.median - 8.3) <= .15); assert(Math.abs(m.p95 - 8.3) <= .15); m.add(25, 12); assert(Math.abs(m.p95 - 25) <= .15); assert.equal(m.worst, 25); assert.equal(m.cars, 12); m.add(4000, 1); assert.equal(m.worst, 4000); m.reset(); assert.equal(m.n + m.cars + m.worst, 0);
});
test('пауза на 2,99 с: таймер стоит, после возврата доигрывает остаток', () => {
  const r = yard([]), c = new DR.Clock(), step = () => r.go(1); c.advance(H, step); stake(r); for (let i = 0; i < 359; i++) c.advance(H, step); assert.equal(r.series.banked, 0); c.advance(H * .6, step);
  c.reset(); for (let i = 0; i < 5; i++) c.advance(H * .1, step); assert.equal(r.series.banked, 0, 'накопленный интервал обнулён'); c.advance(H * .5, step); assert.equal(r.series.banked, 3600);
});
test('выход сбрасывает незакрытую серию, задержание отдаёт базу, авария главнее', () => {
  const q = yard([]); stake(q); q.end('quit', .2); q.go(400); assert.equal(q.series.banked, 0); assert.equal(q.series.base, 0);
  const a = yard([]); stake(a); const base = a.series.base; a.end('arrest'); assert.equal(a.series.banked, base); a.go(400); assert.equal(a.series.banked, base);
  const w = yard([]); w.end('wreck'); assert.equal(w.end('arrest'), false); assert.equal(w.over.reason, 'wreck');
});
console.log(n, 'проверок счётчика и столкновений пройдено');
