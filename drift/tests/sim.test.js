// Проверки симуляции без браузера: node tests/sim.test.js
// Покрывают пункты 2–6 раздела 8 задания в части физики и модели наддува.
'use strict';
const { makeWorld, run, H } = require('./harness');

const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail }); }
const deg = r => r * 180 / Math.PI;
const kmh = v => v * 3.6;
const finite = w => { const c = w.car; return [c.x, c.y, c.h, c.vx, c.vy, c.r, c.pt.rpm, c.boost.rotor, c.boost.pressure].every(Number.isFinite); };

// разгон до заданной скорости прямо вверх
function launchTo(world, v, thr = 0.7) {
  let t = 0;
  while (kmh(world.car.speed) < v && t < 20) { world.step(H, { throttle: thr, dirX: 0, dirY: -1, hasDir: true }); t += H; }
  return t;
}
const dir = a => ({ dirX: Math.cos(a), dirY: Math.sin(a) });
const UP = -Math.PI / 2;

// 1. 20 / 50 / 100 % газа
{
  const v = {};
  for (const thr of [0.2, 0.5, 1]) {
    const { world } = makeWorld();
    run(world, 5, () => ({ throttle: thr, dirX: 0, dirY: -1, hasDir: true }));
    v[thr] = kmh(world.car.speed);
  }
  check('Газ 20/50/100%: скорость за 5 с растёт с газом', v[0.2] < v[0.5] && v[0.5] < v[1], `20%: ${v[0.2].toFixed(0)} км/ч, 50%: ${v[0.5].toFixed(0)} км/ч, 100%: ${v[1].toFixed(0)} км/ч`);
}

// 2. плавный поворот на малом газу
{
  const { world } = makeWorld(); launchTo(world, 50);
  let maxB = 0; const h0 = world.car.h;
  run(world, 3, () => Object.assign({ throttle: 0.25, hasDir: true }, dir(UP + 0.9)), w => { maxB = Math.max(maxB, Math.abs(deg(w.car.beta))); });
  const turned = deg(world.car.h - h0);
  check('Плавный поворот на малом газу без заноса', maxB < 8 && turned > 30, `макс. угол заноса ${maxB.toFixed(1)}°, поворот кузова ${turned.toFixed(0)}°`);
}

// 3. удержание заноса газом, 4. восстановление сбросом
{
  const { world } = makeWorld(); launchTo(world, 55);
  let sum = 0, n = 0, maxB = 0;
  const t0 = world.time;
  run(world, 4, (t) => Object.assign({ throttle: 0.9, hasDir: true }, dir(UP + 0.6 + 0.4 * (t - t0))), w => {
    if (w.time - t0 > 1.5) { const b = Math.abs(deg(w.car.beta)); sum += b; n++; maxB = Math.max(maxB, b); }
  });
  const held = sum / n;
  check('Газом держится занос без разворота', held > 10 && maxB < 75, `средний угол ${held.toFixed(0)}°, максимум ${maxB.toFixed(0)}°`);
  const a = UP + 0.6 + 0.4 * 4;
  let tRec = null; const t1 = world.time;
  run(world, 2.5, () => Object.assign({ throttle: 0.1, hasDir: true }, dir(a)), w => { if (tRec === null && Math.abs(deg(w.car.beta)) < 6) tRec = w.time - t1; });
  check('Сброс газа и руль возвращают сцепление', tRec !== null && tRec < 2, tRec === null ? 'не восстановилось' : `за ${tRec.toFixed(2)} с`);
}

// 5. восьмёрка: попеременное вращение цели
{
  const { world } = makeWorld(); launchTo(world, 40);
  let maxR = 0, ok = true; const t0 = world.time; let spinT = 0;
  run(world, 16, (t) => {
    const k = t - t0, side = Math.floor(k / 4) % 2 ? -1 : 1;
    const ph = (k % 4);
    return Object.assign({ throttle: 0.55, hasDir: true }, dir(UP + side * (0.3 + 1.4 * ph)));
  }, w => { maxR = Math.max(maxR, Math.abs(w.car.r)); if (Math.abs(deg(w.car.beta)) > 80) spinT += H; if (!finite(w)) ok = false; });
  check('Восьмёрка: без разворота и NaN', ok && spinT < 0.3, `макс. рыскание ${maxR.toFixed(2)} рад/с, время с углом >80°: ${spinT.toFixed(2)} с`);
}

// 6. резкая перекладка
{
  const { world } = makeWorld(); launchTo(world, 60);
  const signs = [];
  run(world, 2, () => Object.assign({ throttle: 0.9, hasDir: true }, dir(UP + 0.9)));
  signs.push(Math.sign(world.car.beta));
  run(world, 2.2, () => Object.assign({ throttle: 0.9, hasDir: true }, dir(UP - 0.9)));
  signs.push(Math.sign(world.car.beta));
  check('Перекладка меняет сторону заноса', signs[0] !== signs[1] && signs[0] !== 0, `знак угла до/после: ${signs.join(' → ')}`);
}

// 7. отпускание пальца и новое касание в другой точке
{
  const { world } = makeWorld(); launchTo(world, 60);
  const v0 = world.car.speed;
  run(world, 1, () => ({ throttle: 0, hasDir: false, dirX: 0, dirY: 0 }));
  const v1 = world.car.speed;
  const thrOk = world.car.pt.throttle === 0;
  const h0 = world.car.h;
  run(world, 1.5, () => Object.assign({ throttle: 0.4, hasDir: true }, dir(0)));
  check('Отпустил палец — газ 0, машина катится; новое касание снова рулит', thrOk && v1 < v0 && v1 > v0 * 0.75 && deg(world.car.h - h0) > 20,
    `скорость ${kmh(v0).toFixed(0)} → ${kmh(v1).toFixed(0)} км/ч за 1 с, затем поворот на ${deg(world.car.h - h0).toFixed(0)}°`);
}

// 8. противоположное направление на ходу — разворот по дуге, без телепортации угла
{
  const { world } = makeWorld(); launchTo(world, 50);
  let maxDh = 0, prevH = world.car.h, minSpeed = 1e9;
  run(world, 7, () => Object.assign({ throttle: 0.5, hasDir: true }, dir(Math.PI / 2)), w => {
    let dh = Math.abs(w.car.h - prevH); if (dh > Math.PI) dh = 2 * Math.PI - dh; maxDh = Math.max(maxDh, dh); prevH = w.car.h; minSpeed = Math.min(minSpeed, w.car.speed);
  });
  const headingErr = Math.abs(deg(((world.car.h - Math.PI / 2 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI));
  check('Резкий разворот: по дуге, без мгновенного угла и заднего хода', maxDh < 0.06 && world.car.u > 0 && headingErr < 30,
    `макс. изменение курса за шаг ${deg(maxDh).toFixed(2)}°, через 7 с курс отличается от цели на ${headingErr.toFixed(0)}°`);
}

// 9. на месте машина не вращается
{
  const { world } = makeWorld();
  const h0 = world.car.h;
  run(world, 2, () => ({ throttle: 0, hasDir: true, dirX: 1, dirY: 0 }));
  check('На месте без газа кузов не вращается', Math.abs(deg(world.car.h - h0)) < 0.5, `изменение курса ${deg(world.car.h - h0).toFixed(3)}°`);
}

// 10. холодная раскрутка против повторного открытия через 150 мс (нейтраль)
{
  const timeTo = (world, p) => { let t = 0; while (world.car.boost.pressure < p && t < 5) { world.step(H, { throttle: 1, neutral: true, hasDir: false }); t += H; } return t; };
  const { world } = makeWorld();
  run(world, 1, () => ({ throttle: 0, neutral: true }));
  const cold = timeTo(world, 0.35);
  run(world, 1.0, () => ({ throttle: 1, neutral: true }));
  const rotorBefore = world.car.boost.rotor;
  run(world, 0.15, () => ({ throttle: 0, neutral: true }));
  const rotorAfter = world.car.boost.rotor, pAfter = world.car.boost.pressure;
  const warm = timeTo(world, 0.35);
  check('Повторный газ через 150 мс использует остаточные обороты ротора', warm < cold * 0.7 && rotorAfter > rotorBefore * 0.6 && pAfter < 0.35,
    `до 35% давления: холодный ${(cold * 1000).toFixed(0)} мс, повторный ${(warm * 1000).toFixed(0)} мс; ротор ${(rotorBefore * 100).toFixed(0)}% → ${(rotorAfter * 100).toFixed(0)}% за 150 мс, давление упало до ${(pAfter * 100).toFixed(0)}%`);
}
// то же в движении на 3-й передаче
{
  const { world } = makeWorld();
  launchTo(world, 70, 0.5);
  run(world, 0.5, () => ({ throttle: 0.0, hasDir: true, dirX: 0, dirY: -1 }));
  const st = () => { let t = 0; while (world.car.boost.pressure < 0.35 && t < 5) { world.step(H, { throttle: 1, hasDir: true, dirX: 0, dirY: -1 }); t += H; } return t; };
  run(world, 2, () => ({ throttle: 0, hasDir: true, dirX: 0, dirY: -1 }));
  const cold = st();
  run(world, 0.15, () => ({ throttle: 0, hasDir: true, dirX: 0, dirY: -1 }));
  const warm = st();
  check('В движении: повторное открытие быстрее холодного', warm < cold, `холодный ${(cold * 1000).toFixed(0)} мс, повторный ${(warm * 1000).toFixed(0)} мс`);
}

// 11. эталонная последовательность «газ / пауза», мс
function tapSequence(overrides) {
  const { world } = makeWorld(overrides);
  const seq = [[1150, 1230], [280, 110], [340, 345], [240, 170], [250, 90], [330, 1520]];
  const marks = []; let t = 0;
  for (const [on, off] of seq) { marks.push([t, t + on / 1000, t + (on + off) / 1000]); t += (on + off) / 1000; }
  const thrAt = (tt) => { for (const [a, b] of marks) if (tt >= a && tt < b) return 1; return 0; };
  const evs = [];
  run(world, 0.5, () => ({ throttle: 0, neutral: true }));
  world.events.length = 0;
  const T0 = world.time;
  const n = Math.round(t / H) + 60;
  for (let i = 0; i < n; i++) {
    const tt = world.time - T0;
    world.step(H, { throttle: thrAt(tt), neutral: true });
    for (const e of world.events) evs.push(Object.assign({ rel: e.t - T0 }, e));
    world.events.length = 0;
  }
  // разложить импульсы по паузам
  const perPause = marks.map(([a, b, c]) => evs.filter(e => e.type === 'pulse' && e.rel >= b && e.rel < c + 0.001).length);
  const duringGas = evs.filter(e => e.type === 'pulse' && marks.some(([a, b]) => e.rel > a + 0.03 && e.rel < b)).length;
  const cancels = evs.filter(e => e.type === 'cancel').length;
  return { perPause, duringGas, cancels, evs, marks };
}
{
  const r = tapSequence();
  const varied = new Set(r.perPause).size > 1;
  check('Эталонный тест: число «ту» зависит от паузы и давления', varied && r.perPause.some(x => x > 0), `импульсов по паузам: ${r.perPause.join(', ')}`);
  check('Эталонный тест: импульсов поверх газа нет', r.duringGas === 0, `во время газа: ${r.duringGas}; отмен серий при новом газе: ${r.cancels}`);
  // после каждой отмены нет импульсов до следующего сброса
  let bad = 0;
  for (const e of r.evs.filter(e => e.type === 'cancel')) {
    const next = r.marks.find(([a, b]) => b > e.rel);
    if (next && r.evs.some(p => p.type === 'pulse' && p.rel > e.rel && p.rel < next[1])) bad++;
  }
  check('Прошлый сброс не доигрывает после нового газа', bad === 0, `нарушений: ${bad}`);
  const prof = {};
  for (const p of ['soft', 'sharp', 'flutter', 'combo']) {
    const x = tapSequence({ bovProfile: p });
    prof[p] = { pulses: x.perPause.reduce((s, v) => s + v, 0), bov: x.evs.filter(e => e.type === 'bov').length };
  }
  check('Профили узла сброса различаются (клапан и флаттер раздельно)', prof.soft.pulses === 0 && prof.soft.bov > 0 && prof.flutter.bov === 0 && prof.flutter.pulses > 0 && prof.combo.bov > 0 && prof.combo.pulses > 0,
    Object.entries(prof).map(([k, v]) => `${k}: ту ${v.pulses}, клапан ${v.bov}`).join('; '));
  const na = tapSequence({ boostType: 'na' });
  check('Атмосферный мотор: турбинных событий нет', na.evs.filter(e => e.type === 'pulse' || e.type === 'bov').length === 0, 'импульсов 0');
}

// 12. длительное удержание и серия из 50 нажатий
{
  const { world } = makeWorld();
  let pulses = 0;
  run(world, 10, () => ({ throttle: 1, neutral: true }), w => { pulses += w.events.filter(e => e.type === 'pulse').length; w.events.length = 0; });
  check('Ровный газ 10 с: флаттер не начинается', pulses === 0, `импульсов ${pulses}`);
  let ok = true, maxQ = 0;
  const T0 = world.time;
  run(world, 10, (t) => ({ throttle: Math.floor((t - T0) / 0.1) % 2 ? 0 : 1, neutral: true }), w => { if (!finite(w)) ok = false; maxQ = Math.max(maxQ, w.events.length); w.events.length = 0; });
  run(world, 3, () => ({ throttle: 0, neutral: true }));
  const s = world.car.boost.surge.active;
  check('50 нажатий: без NaN, очередь событий ограничена, серия завершается', ok && maxQ < 10 && !s, `макс. событий за шаг ${maxQ}, серия активна после паузы: ${s}`);
}

// 13. одинаковый сценарий при разной частоте кадров
{
  const scenario = (t) => {
    if (t < 3) return { throttle: 0.8, hasDir: true, dirX: 0, dirY: -1 };
    if (t < 6) return Object.assign({ throttle: 0.9, hasDir: true }, dir(UP + 0.6 + 0.4 * (t - 3)));
    if (t < 7) return { throttle: 0, hasDir: false, dirX: 0, dirY: 0 };
    return Object.assign({ throttle: 0.6, hasDir: true }, dir(Math.PI));
  };
  const go = (fps, perFrame) => {
    const { world } = makeWorld();
    let acc = 0, simT = 0;
    const frame = 1 / fps;
    const nFrames = Math.round(9 * fps);
    for (let i = 0; i < nFrames; i++) {
      const ft = i * frame;
      const inpFrame = scenario(ft);
      acc += frame;
      while (acc >= H - 1e-12) { world.step(H, perFrame ? inpFrame : scenario(simT)); acc -= H; simT += H; }
    }
    return { x: world.car.x, y: world.car.y, steps: Math.round(simT / H) };
  };
  const fpsList = [30, 60, 90, 120, 144];
  const strict = fpsList.map(f => go(f, false));
  const same = strict.every(o => o.x === strict[0].x && o.y === strict[0].y && o.steps === strict[0].steps);
  check('Фиксированный шаг: при 30/60/90/120/144 Гц результат совпадает побитово', same, `шагов физики: ${strict.map(o => o.steps).join('/')}`);
  const pf = fpsList.map(f => [f, go(f, true)]);
  const ref = pf.find(p => p[0] === 120)[1];
  const diffs = pf.map(([f, o]) => [f, Math.hypot(o.x - ref.x, o.y - ref.y)]);
  const maxD = Math.max(...diffs.map(d => d[1]));
  check('Ввод раз в кадр: расхождение траектории за 9 с с заносом < 2.5 м', maxD < 2.5, diffs.map(([f, d]) => `${f} Гц: ${d.toFixed(2)} м`).join(', ') + ' (ввод при 30 Гц запаздывает до 33 мс)');
}

// 14. физика не зависит от звука: события не читаются — результат тот же
{
  const a = makeWorld().world, b = makeWorld().world;
  const sc = (t) => Object.assign({ throttle: (Math.floor(t * 3) % 2) ? 1 : 0.2, hasDir: true }, dir(UP + Math.sin(t)));
  run(a, 6, sc, w => { w.events.length = 0; });     // «звук включён» — события забираются
  run(b, 6, sc);                                      // «звук выключен» — никто не читает
  check('Физика одинакова со звуком и без', a.car.x === b.car.x && a.car.y === b.car.y && a.car.pt.rpm === b.car.pt.rpm, `Δx=${Math.abs(a.car.x - b.car.x)}, Δrpm=${Math.abs(a.car.pt.rpm - b.car.pt.rpm)}`);
}

// 15. атмо / турбина / нагнетатель в сопоставимых условиях
{
  const r = {};
  for (const type of ['na', 'turbo', 'sc']) {
    const { world } = makeWorld({ boostType: type });
    const t100 = launchTo(world, 100, 1);
    const w2 = makeWorld({ boostType: type }).world;
    run(w2, 1, () => ({ throttle: 0, neutral: true }));
    let t = 0; while (w2.car.boost.pressure < 0.5 && t < 3) { w2.step(H, { throttle: 1, neutral: true }); t += H; }
    r[type] = { t100, resp: type === 'na' ? null : t, parasitic: w2.car.boost.parasitic };
  }
  check('Наддув: нагнетатель откликается быстрее турбины и тратит мощность на привод', r.sc.resp < r.turbo.resp && r.sc.parasitic > 0 && r.turbo.parasitic === 0,
    `до 50% давления: турбина ${(r.turbo.resp * 1000).toFixed(0)} мс, нагнетатель ${(r.sc.resp * 1000).toFixed(0)} мс; привод нагнетателя ${r.sc.parasitic.toFixed(1)} Н·м`);
  check('0–100 км/ч: наддув быстрее атмосферного', r.turbo.t100 < r.na.t100 && r.sc.t100 < r.na.t100,
    `атмо ${r.na.t100.toFixed(2)} с, турбина ${r.turbo.t100.toFixed(2)} с, нагнетатель ${r.sc.t100.toFixed(2)} с`);
}

// 16. переключение передач слышно: обороты падают
{
  const { world } = makeWorld();
  let drop = 0, prev = null;
  run(world, 6, () => ({ throttle: 1, hasDir: true, dirX: 0, dirY: -1 }), w => {
    for (const e of w.events) if (e.type === 'shift' && e.dir > 0) prev = w.car.pt.rpm;
    w.events.length = 0;
    if (prev !== null && w.car.pt.mode === 'engaged' && w.car.pt.syncT <= 0) { drop = Math.max(drop, prev - w.car.pt.rpm); prev = null; }
  });
  check('Переключение вверх: заметное падение оборотов', drop > 1000, `падение ${drop.toFixed(0)} об/мин`);
}

// вывод
let fail = 0;
for (const r of results) { console.log((r.ok ? 'OK   ' : 'FAIL ') + r.name + (r.detail ? '\n       ' + r.detail : '')); if (!r.ok) fail++; }
console.log(`\n${results.length - fail}/${results.length} проверок пройдено`);
if (process.argv.includes('--json')) require('fs').writeFileSync(require('path').join(__dirname, 'sim-results.json'), JSON.stringify(results, null, 2));
process.exitCode = fail ? 1 : 0;
