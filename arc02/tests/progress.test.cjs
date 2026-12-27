// Деньги, детали, стенд и испытание без браузера: node tests/progress.test.cjs
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
Object.assign(globalThis, { window: globalThis, innerWidth: 412, innerHeight: 875, addEventListener() {} });
const src = fs.readFileSync(path.join(__dirname, '../src/game.html'), 'utf8').replace('/*__ARC02_AUDIO__*/', 'null').split('<script>')[1].split('</script>')[0];
eval(src.split('// ---- input.js')[0]);
const DR = globalThis.DR, H = 1 / 120, ENGINES = Object.keys(DR.ENGINE_LIMITS);
const memory = () => { const m = {}; return { available: true, load: k => m[k] ? JSON.parse(m[k]) : null, save: (k, v) => { m[k] = JSON.stringify(v); return true; } }; };
const conf = e => { const c = Object.assign(DR.loadSettings()); DR.chooseEngine(c, e); return c; };

function race(engine, installed) {
  const cfg = conf(engine), w = new DR.World(cfg), def = DR.CHALLENGES[0];
  w.car.pt.tune = DR.buildTune(cfg, installed).tune;
  w.resetCar({ x: def.x, y: def.spawnY, h: -Math.PI / 2 });
  const c = new DR.Challenge(def, engine, 'тест'); let finishes = 0;
  for (let i = 0; i < 120 * 40 && !finishes; i++) {
    const hold = c.blocksDrive;
    w.step(H, { throttle: hold ? 0 : 1, hasDir: !hold, turn: 0, neutral: hold }); w.events.length = 0;
    if (c.step(w, H) === 'finish') finishes++;
  }
  assert.equal(finishes, 1, engine + ': финиш не достигнут');
  return c.run;
}

console.log('мотор     сток л.с.  впуск I  впуск II  предел   300 м сток → впуск I');
for (const e of ENGINES) {
  const cfg = conf(e), hp = i => DR.dyno(cfg, DR.buildTune(cfg, i).tune).peakHp;
  const s = hp({}), a = hp({ intake: 1 }), b = hp({ intake: 2 }), max = DR.ENGINE_LIMITS[e].maxHp;
  assert(max > s && a > s && b > a && b <= max);
  assert(Math.abs(a - (s + (max - s) * .04)) < .1, 'впуск I = 4% запаса');
  assert(Math.abs(b - (s + (max - s) * .08)) < .1, 'впуск II = 8% запаса');
  assert.equal(hp({}), s);
  const t0 = race(e, {}), t1 = race(e, { intake: 1 });
  assert(t1.time < t0.time, e + ': с впуском должно быть быстрее');
  console.log(e.padEnd(9), s.toFixed(1).padStart(8), a.toFixed(1).padStart(9), b.toFixed(1).padStart(9), String(max).padStart(7), '  ', t0.time.toFixed(3), '→', t1.time.toFixed(3), 'с');
}

// цикл: 500 → впуск I за 400 → остаток 100 → повтор +200
{
  const st = memory(), P = new DR.Progress(st), run = { ch: 'straight300', engine: 'camaro', build: 'Сток', time: 10, speed: 200, paid: false };
  assert.equal(P.install('camaro', 'intake', 1).ok, false); assert.equal(P.balance, 0);
  const r = P.finish(run); assert.equal(r.reward, 500); assert(r.first && r.pb);
  assert.equal(P.finish(run), null); assert.equal(P.balance, 500);            // повторный финиш не платит
  assert.equal(P.install('camaro', 'intake', 1).cost, 400); assert.equal(P.balance, 100);
  assert.equal(P.install('camaro', 'intake', 1).cost, 0); assert.equal(P.balance, 100); // двойной тап
  const Q = new DR.Progress(st);                                              // перезагрузка
  assert.equal(Q.balance, 100); assert.equal(Q.level('camaro', 'intake'), 1); assert.equal(Q.level('v8', 'intake'), 0);
  const r2 = Q.finish({ ...run, build: 'Впуск I', time: 9.8, paid: false });
  assert.equal(r2.reward, 200); assert.equal(Q.balance, 300); assert.equal(r2.prev.build, 'Сток'); assert(r2.pb);
  assert.equal(Q.install('camaro', 'intake', 0).cost, 0); assert.equal(Q.level('camaro', 'intake'), 0);
  assert.equal(Q.install('camaro', 'intake', 1).cost, 0); assert.equal(Q.price('camaro', 'intake', 2), 500);
  st.save('drpoligon.progress.v1', { schema: 1, balance: 'много', engines: null }); assert.equal(new DR.Progress(st).balance, 0);
}

// линия: быстрый проезд, обратное направление, мимо полосы
{
  const def = DR.CHALLENGES[0], w = { time: 0, car: {} };
  const go = (c, y0, y1, x) => { w.time += H; Object.assign(w.car, { py: y0, y: y1, px: x, x, speed: 90 }); return c.step(w, H); };
  const c = new DR.Challenge(def, 'v8', ''); c.state = 'armed';
  go(c, 50, 60, -70); assert.equal(c.state, 'armed'); go(c, 60, 50, -20); assert.equal(c.state, 'armed');
  go(c, 60, 50, -70); assert.equal(c.state, 'running'); const t0 = c.t0;
  assert.equal(go(c, -250, -240, -70), null); assert.equal(go(c, -240, -250, -70), 'finish'); assert.equal(go(c, -240, -250, -70), null);
  assert(Math.abs(t0 - 2.5 * H) < 1e-9 && Math.abs(c.run.time - 2 * H) < 1e-9);
}
console.log('Деньги, детали, сохранение и линии: пройдено');
