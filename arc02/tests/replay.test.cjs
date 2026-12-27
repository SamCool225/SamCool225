// Записанные заезды: node tests/replay.test.cjs            — проиграть tests/replays при 30, 60, 120 и 144 кадрах
//                    node tests/replay.test.cjs record      — записать заново (после правки чисел в modes-config.js)
// В файле зерно, сборка и ввод по кадрам. Одинаковый ввод обязан дать тот же заезд до последнего знака.
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), DIR = path.join(__dirname, 'replays');
Object.assign(globalThis, { window: globalThis, innerWidth: 412, innerHeight: 875, addEventListener() {}, location: { search: '' } });
eval(require('../tools/source.cjs').script().split('// ---- input.js')[0]);
const DR = globalThis.DR, H = 1 / 120, HOLD = 12; // ввод меняется раз в 0,1 с: граница кадра при любой частоте из списка
const src = f => fs.readFileSync(path.join(__dirname, f), 'utf8'), body = (s, a, b) => s.slice(s.indexOf(a), s.indexOf(b));
const drive = { traffic: new Function('DR', body(src('traffic.test.cjs'), 'function bot(r) {', 'globalThis.trafficBot') + 'return bot;')(DR), chase: new Function('DR', 'city', body(src('chase.test.cjs'), 'function driver(r) {', 'globalThis.chaseDriver') + 'return driver;')(DR, DR.city()) };

function make(o) {
  const b = DR.buildConfig(o.engine, o.inst || {}, 'free', 6), w = new DR.World(b.cfg); w.car.pt.tune = b.tune; const r = new (o.mode === 'traffic' ? DR.TrafficRun : DR.ChaseRun)(w, DR.challengeById(o.mode), { seed: o.seed });
  r.attach(); if (o.active) r.active = o.active; r.marks = []; r.was = {}; return r;
}
// Что случилось на этом шаге: события, по которым видно, что повтор тот же.
function watch(r, events) {
  const m = k => r.marks.push([r.n, k]), w = r.was; for (const e of events) if (e.type === 'spikes') m('шипы');
  if (r.state2 !== undefined) {
    if (w.st && w.st !== r.state2) m(r.state2 === 'search' ? 'поиск' : r.state2 === 'calm' ? 'отрыв' : w.st === 'search' ? 'обнаружен ' + w.t.toFixed(1) : 'волна'); w.st = r.state2; w.t = r.searchT;
    const out = r.crews.filter(q => q.out && q.hitN).length; if (out > (w.out || 0)) m('таран'); w.out = out; if (r.level !== w.lvl) m('розыск ' + r.level); w.lvl = r.level;
  }
  const note = r.series.note; if (note && note !== w.note && /носорог|блокпост/i.test(note.text)) m(note.text); w.note = note; if (r.over && !w.over) m(w.over = r.over.reason);
}
function step(r, inp) { r.world.step(H, inp); watch(r, r.world.events); r.world.events.length = 0; if (r.choice) r.next(); }
const digest = r => [r.n, r.series.banked, r.series.base, r.series.actions, r.hits, r.dist, r.car.x, r.car.y, r.car.h, r.car.pt.rpm, ...(r.list || r.crews).flatMap(q => [q.id, q.x, q.y])];
const PAD = { bot: (r, o) => drive[o.mode](r), stop: (r, o) => r.n < o.at ? drive.chase(r) : { throttle: 0, hasDir: false }, hunt: (r, o) => { const c = r.car, q = r.crews.filter(q => !q.out && !q.heavy && Math.hypot(q.x - c.x, q.y - c.y) < 45).sort((a, b) => a.id - b.id)[0]; return q && r.n > o.at ? { throttle: 1, hasDir: true, dirX: q.x + q.vx * .4 - c.x, dirY: q.y + q.vy * .4 - c.y } : drive.chase(r); } };
function record(o) {
  const r = make(o), keys = []; let inp = null; for (let i = 0; i < o.sec * 120 && !r.over; i++) { if (i % HOLD === 0) { const a = PAD[o.pad || 'bot'](r, o), d = Math.hypot(a.dirX || 0, a.dirY || 0) || 1; keys.push([+a.throttle.toFixed(2), a.hasDir ? 1 : 0, +((a.dirX || 0) / d).toFixed(3), +((a.dirY || 0) / d).toFixed(3)]); inp = unpack(keys[keys.length - 1]); } step(r, inp); } return Object.assign({}, o, { keys, marks: r.marks, end: digest(r), cars: (r.list || r.crews).length });
}
const unpack = k => ({ throttle: k[0], hasDir: !!k[1], dirX: k[2], dirY: k[3] });
function play(o, fps) { // тот же перевод времени в шаги, что в main.js
  const r = make(o), clock = new DR.Clock(), total = o.end[0]; for (let f = 0; r.n < total; f++) clock.advance(1 / fps, () => { step(r, unpack(o.keys[Math.floor(r.n / HOLD)])); return r.n >= total; }); return r;
}
module.exports = { record, play, make, step, digest, unpack, PAD };
if (require.main !== module) return;

if (process.argv[2] === 'record') {
  const list = JSON.parse(fs.readFileSync(path.join(DIR, 'list.json'), 'utf8'));
  for (const o of list) { const z = record(o); fs.writeFileSync(path.join(DIR, o.name + '.json'), JSON.stringify(z)); console.log(o.name, (z.end[0] / 120).toFixed(0) + ' с', z.marks.map(m => (m[0] / 120).toFixed(1) + ' ' + m[1]).join(', ')); } process.exit(0);
}
const files = fs.readdirSync(DIR).filter(f => f !== 'list.json' && f.endsWith('.json')), seen = new Set(), rows = []; assert(files.length >= 5);
for (const f of files) { const o = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); for (const fps of [30, 60, 120, 144]) { const r = play(o, fps); assert.deepEqual(r.marks, o.marks, `${o.name} при ${fps}: события`); assert.deepEqual(digest(r), o.end, `${o.name} при ${fps}: итог`); } for (const m of o.marks) seen.add(m[1].replace(/ [\d.]+$/, '')); rows.push({ повтор: o.name, секунд: Math.round(o.end[0] / 120), счёт: o.end[1], событий: o.marks.length, машин: o.cars }); }
console.table(rows); for (const k of ['поиск', 'обнаружен', 'таран', 'шипы', 'arrest', 'отрыв', 'Прорыв блокпоста']) assert(seen.has(k), 'нет события: ' + k);
const late = files.flatMap(f => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')).marks).filter(m => /^обнаружен/.test(m[1]) && +m[1].split(' ')[1] >= 7); assert(late.length, 'нет обнаружения на последней секунде поиска');
console.log(files.length, 'повторов совпали при 30, 60, 120 и 144 кадрах');
