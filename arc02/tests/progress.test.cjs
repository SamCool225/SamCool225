// Деньги, моторы, детали, стенд и испытание без браузера: node tests/progress.test.cjs
'use strict';
const assert = require('node:assert/strict');
Object.assign(globalThis, { window: globalThis, innerWidth: 412, innerHeight: 875, addEventListener() {}, location: { search: '?dev=1' } });
const src = require('../tools/source.cjs').script();
eval(src.split('// ---- input.js')[0]);
const DR = globalThis.DR, H = 1 / 120, IDS = DR.CATALOG.map(e => e.id);
const memory = () => { const m = {}; return { available: true, load: k => m[k] ? JSON.parse(m[k]) : null, save: (k, v) => { m[k] = JSON.stringify(v); return true; } }; };
const near = (a, b, eps, msg) => assert(Math.abs(a - b) <= eps, `${msg}: ${a} вместо ${b}`);
const peak = (id, inst, mode = 'career') => { const b = DR.buildConfig(id, inst, mode); return DR.dyno(b.cfg, b.tune).peakHp; };
const MECH = ['intake', 'plugs', 'pistons', 'crank', 'head'], KITS = ['turbo', 'twin', 'sc'];
const all = Object.fromEntries(MECH.map(k => [k, 2]));

// --- контрольные числа 1.6 из ТЗ ---
near(peak('i16', {}), 110, .1, '1.6 сток');
near(peak('i16', { intake: 1 }), 122.4, .1, '1.6 впуск I');
near(peak('i16', all), 265, .1, '1.6 пять деталей II');
near(peak('i16', { ...all, sc: 2 }), 389, .1, '1.6 + нагнетатель II');
near(peak('i16', { ...all, turbo: 2 }), 404.5, .1, '1.6 + турбо II');
near(peak('i16', { ...all, twin: 2 }), 420, .1, '1.6 + твин II');
near(peak('i16', { twin: 2, ...all }), 420, .1, 'порядок покупок');
near(peak('rx7', {}), 280, .1, '13B-REW сток');

// --- впуск: прибавка этапа 1 закреплена и не зависит от предела мотора ---
const PIN = { v8: [24.1, 48.1], v12: [38.8, 77.5], race13: [43.2, 86.4], skyline: [28.9, 57.9], hellcat: [33.0, 66.1], camaro: [21.6, 43.2] };
const STOCK_FREE = { v8: 298.5, v12: 631.0, race13: 820.8, skyline: 375.8, hellcat: 674.0, camaro: 460.4 };
for (const id of Object.keys(PIN)) for (const mode of ['free', 'career']) {
  const s = peak(id, {}, mode);
  if (mode === 'free') near(s, STOCK_FREE[id], .06, id + ': сток свободного режима');
  near(peak(id, { intake: 1 }, mode) - s, PIN[id][0], .06, id + ' впуск I ' + mode);
  near(peak(id, { intake: 2 }, mode) - s, PIN[id][1], .06, id + ' впуск II ' + mode);
}

// --- все сочетания уровней и наддува: предел, рост каждой ступени ---
let combos = 0;
for (const id of IDS) {
  const max = DR.engineDef(id).maxHp, hp = new Map(), key = i => [...MECH, ...KITS].map(k => i[k] | 0).join('');
  for (let n = 0; n < 243; n++) for (const kit of [null, ...KITS]) for (const kl of kit ? [1, 2] : [0]) {
    const inst = {}; let m = n; for (const k of MECH) { const lv = m % 3; m = (m / 3) | 0; if (lv) inst[k] = lv; }
    if (kit) inst[kit] = kl;
    const v = peak(id, inst); hp.set(key(inst), v); combos++;
    assert(v <= max + .05, `${id} ${key(inst)}: ${v} выше предела ${max}`);
    near(v, DR.build(id, inst, 'career').targetHp, .05, id + ' ' + key(inst) + ' цель');
  }
  for (const [k, v] of hp) for (let i = 0; i < 8; i++) if (k[i] !== '0') {
    const lower = k.slice(0, i) + (k[i] - 1) + k.slice(i + 1);
    assert(v > hp.get(lower) + .5, `${id}: ступень ${lower} → ${k} не прибавляет`);
  }
  near(hp.get('22222020'), max, .05, id + ': полная сборка с твин-турбо = предел');
}
console.log(combos, 'сборок проверено: предел не превышен, каждая ступень прибавляет');

// --- характер наддува и деталей ---
console.log('\nмотор     сток  впуск I   5 дет. II  +турбо II  +твин II  +нагн. II  предел | 300 м: сток → впуск I → максимум');
for (const id of IDS) {
  const r = i => DR.report(id, i, 'career'), T = r({ turbo: 2 }), W = r({ twin: 2 }), S = r({ sc: 2 }), s = r({});
  assert(S.low > W.low && W.low > T.low, id + ': внизу нагнетатель > твин > турбо');
  assert(S.spool < W.spool && W.spool < T.spool * .7, id + ': повторный набор давления');
  assert(W.hp > T.hp && T.hp > S.hp, id + ': пик твин > турбо > нагнетатель');
  assert(r({ crank: 2 }).rev < r({ crank: 1 }).rev && r({ crank: 1 }).rev < s.rev, id + ': коленвал ускоряет раскрутку');
  const thr = i => { const b = DR.buildConfig(id, i, 'career'), p = new DR.Powertrain(); p.tune = b.tune; return p.engineTorque(3000, .4, b.cfg) / p.engineTorque(3000, 1, b.cfg); };
  assert(thr({ plugs: 2 }) > thr({ plugs: 1 }) && thr({ plugs: 1 }) > thr({}), id + ': свечи обостряют газ');
  const t = i => DR.testRun(id, i, 'career').time, t0 = t({}), t1 = t({ intake: 1 }), t2 = t({ ...all, twin: 2 });
  assert(t1 < t0 && t2 < t1, id + ': 300 м');
  const f = x => String(Math.round(x)).padStart(8);
  console.log(id.padEnd(8), f(s.hp), f(r({ intake: 1 }).hp), f(r(all).hp), ' ', f(r({ ...all, turbo: 2 }).hp), ' ', f(r({ ...all, twin: 2 }).hp), ' ', f(r({ ...all, sc: 2 }).hp), f(DR.engineDef(id).maxHp), ' |', t0.toFixed(2), '→', t1.toFixed(2), '→', t2.toFixed(2));
}

// --- покупка моторов: 1 000 → 1.6 → 0 → +500 → впуск I → 100 ---
{
  const st = memory(), P = new DR.Progress(st);
  assert.equal(P.balance, 1000); assert.equal(P.active, null); assert.equal(DR.starterId(), 'i16');
  assert.equal(P.install('i16', 'intake', 1).ok, false);
  assert.equal(P.buyEngine('camaro').need, 9000); assert.equal(P.balance, 1000);
  assert.equal(P.buyEngine('i16').cost, 1000); assert.equal(P.balance, 0); assert.equal(P.buyEngine('i16').cost, 0);
  const run = { ch: 'straight300', engine: 'i16', build: 'Сток', time: 10, speed: 200, paid: false };
  const r = P.finish(run); assert(r.reward === 500 && r.first && r.pb);
  assert.equal(P.finish(run), null); assert.equal(P.balance, 500);                         // повторный финиш не платит
  assert.equal(P.install('i16', 'intake', 1).cost, 400); assert.equal(P.balance, 100);
  assert.equal(P.install('i16', 'intake', 1).cost, 0); assert.equal(P.balance, 100);       // двойной тап
  assert.equal(P.install('i16', 'turbo', 1).need, 1400);
  const Q = new DR.Progress(st);                                                           // перезагрузка
  assert.equal(Q.balance, 100); assert.equal(Q.active, 'i16'); assert.equal(Q.level('i16', 'intake'), 1); assert.equal(Q.level('v12', 'intake'), 0);
  const r2 = Q.finish({ ...run, build: 'Впуск I', time: 9.8, paid: false });
  assert(r2.reward === 200 && r2.pb && r2.prev.build === 'Сток'); assert.equal(Q.balance, 300);
  assert.equal(Q.install('i16', 'intake', 0).cost, 0); assert.equal(Q.level('i16', 'intake'), 0);
  assert.equal(Q.install('i16', 'intake', 1).cost, 0); assert.equal(Q.price('i16', 'intake', 2), 500);
}
// --- комплекты наддува исключают друг друга, 20 смен моторов ничего не накапливают ---
{
  const st = memory(), P = new DR.Progress(st); P.data.balance = 1e6;
  for (const id of IDS) assert(P.buyEngine(id).ok, id);
  assert.equal(P.install('v12', 'turbo', 1).cost, 3300); assert.equal(P.install('v12', 'twin', 2).removed, 'turbo');
  assert.equal(P.level('v12', 'turbo'), 0); assert.equal(P.owned('v12', 'turbo'), 1);
  const b0 = P.balance; assert.equal(P.install('v12', 'turbo', 1).cost, 0); assert.equal(P.balance, b0);
  P.install('i16', 'sc', 2); P.install('i16', 'crank', 1); P.setGears('i16', 8);
  const was = IDS.map(id => peak(id, P.installed(id)));
  for (let i = 0; i < 20; i++) { P.activate(IDS[i % IDS.length]); new DR.Progress(st); }
  const Q = new DR.Progress(st);
  IDS.forEach((id, i) => assert.equal(peak(id, Q.installed(id)), was[i], id + ' после 20 смен'));
  assert.equal(Q.gears('i16'), 8); assert.equal(Q.gears('v12'), 6); assert.deepEqual(Q.installed('i16'), { sc: 2, crank: 1 });
  for (const id of IDS) assert(DR.factory(id, 'free').peakTorque === DR.resetSettings({}).peakTorque || id !== 'v8');
}
// --- миграция сохранения этапа 1 и повреждённые данные ---
{
  const st = memory(), K = 'drpoligon.progress.v1';
  st.save(K, { schema: 1, balance: 100, cleared: { straight300: true }, records: { straight300: { camaro: 6.9 } }, last: {}, engines: { camaro: { owned: { intake: 1 }, installed: { intake: 1 } } } });
  let P = new DR.Progress(st);
  assert.equal(P.balance, 100); assert.equal(P.active, 'camaro'); assert.equal(P.level('camaro', 'intake'), 1); assert(!P.bought('v8')); assert.equal(P.record('straight300', 'camaro'), 6.9);
  st.save(K, { schema: 1, balance: 0, engines: {} }); assert.equal(new DR.Progress(st).balance, 1000);
  st.save(K, { schema: 2, balance: 'много', engines: { v8: { bought: true, owned: { turbo: 1 }, installed: { turbo: 2, twin: 2, чужое: 1 }, gears: 99 } } });
  P = new DR.Progress(st); assert.equal(P.balance, 1000); assert.deepEqual(P.installed('v8'), {}); assert.equal(P.gears('v8'), 6); assert.equal(P.active, 'v8');
}
// --- свободный гараж: всё открыто, ни денег, ни рекордов ---
{
  const st = memory(), F = new DR.Progress(st, true);
  assert.equal(F.price('v12', 'twin', 2), 0); assert(F.install('v12', 'twin', 2).ok);
  const r = F.finish({ ch: 'straight300', engine: 'v12', build: 'x', time: 5, speed: 300, paid: false });
  assert(r.reward === 0 && r.sandbox && !r.pb); assert.equal(F.record('straight300', 'v12'), null);
  assert.equal(new DR.Progress(st, true).level('v12', 'twin'), 2); assert.equal(new DR.Progress(st).balance, 1000);
}

// --- режимы: свой рекорд очков, без кредитов, одна выплата за заезд ---
{
  const st = memory(), P = new DR.Progress(st), run = (score, engine = 'v8') => ({ ch: 'traffic', engine, build: 'Сток', score, dist: 900, best: 400, time: 60, paid: false });
  const a = run(700), r = P.finish(a); assert(r.pb && r.prevBest === null); assert.equal(r.best, 700); assert.equal(r.reward, 0); assert.equal(P.finish(a), null, 'второй раз не засчитан');
  let q = P.finish(run(500, 'camaro')); assert(!q.pb); assert.equal(q.best, 700); q = P.finish(run(900, 'camaro')); assert(q.pb); assert.equal(q.prevBest, 700);
  assert(!P.finish(run(0)).pb, 'ноль очков — не рекорд');
  const L = new DR.Progress(st); assert.equal(L.modeRecord('traffic'), 900); assert.equal(L.modeRecord('chase'), null); assert.equal(L.balance, 1000, 'очки не превращаются в деньги'); assert.equal(L.record('straight300', 'v8'), null);
  const F = new DR.Progress(st, true), f = F.finish(run(5000)); assert(f.sandbox && !f.pb); assert.equal(F.modeRecord('traffic'), null); assert.equal(F.lastResult('traffic', 'v8').score, 5000); assert.equal(new DR.Progress(st).modeRecord('traffic'), 900);
}

// --- линия: быстрый проезд, обратное направление, мимо полосы ---
{
  const def = DR.CHALLENGES[0], w = { time: 0, car: {} };
  const go = (c, y0, y1, x) => { w.time += H; Object.assign(w.car, { py: y0, y: y1, px: x, x, speed: 90 }); return c.step(w, H); };
  const c = new DR.Challenge(def, 'v8', ''); c.state = 'armed';
  go(c, 50, 60, -70); assert.equal(c.state, 'armed'); go(c, 60, 50, -20); assert.equal(c.state, 'armed');
  go(c, 60, 50, -70); assert.equal(c.state, 'running');
  assert.equal(go(c, -240, -250, -70), 'finish'); near(c.run.time, H, 1e-9, 'время между линиями');
}
console.log('\nпокупки, миграция, свободный гараж и линии: всё сошлось');
