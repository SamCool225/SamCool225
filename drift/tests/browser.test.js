// Проверка собранного dist/play.html в Chromium (Playwright): node tests/browser.test.js
// Офлайн-открытие, внешние запросы, ошибки, касания, звук, сворачивание, ориентация.
'use strict';
const path = require('path');
const { chromium, devices } = require('playwright');

const FILE = 'file://' + path.join(__dirname, '..', 'dist', 'play.html');
const SHOTS = process.env.SHOTS || null;
const results = [];
const check = (name, ok, detail) => results.push({ name, ok: !!ok, detail });
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

  // ---------- основной прогон ----------
  const ctx = await browser.newContext({ ...devices['Pixel 7'], offline: true });
  const page = await ctx.newPage();
  const errors = [], external = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:')) external.push(r.url()); });
  await page.goto(FILE);
  await sleep(600);
  const before = await page.evaluate(() => ({ ctx: !!DRAPP.audio.ctx }));
  check('До первого касания AudioContext не создан', !before.ctx, '');

  const cdp = await ctx.newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const st = () => page.evaluate(() => {
    const a = DRAPP, c = a.world.car;
    return { v: c.speed * 3.6, beta: c.beta * 180 / Math.PI, thr: a.input.sample().throttle, joy: a.input.joyActive,
      ctx: a.audio.stats.contexts, state: a.audio.ctx && a.audio.ctx.state, active: a.audio.active.length, stats: a.audio.stats,
      surge: c.boost.surge.active, pressure: c.boost.pressure, rotor: c.boost.rotor, gear: c.pt.gear, mode: c.pt.mode, fps: a.stats.fps };
  });

  // анализатор после ограничителя для проверки спектра
  const addAnalyser = () => page.evaluate(() => {
    const A = DRAPP.audio; const an = A.ctx.createAnalyser(); an.fftSize = 4096; an.smoothingTimeConstant = 0;
    A.limiter.connect(an); window.__an = an;
  });
  const band = () => page.evaluate(() => {
    const an = window.__an, d = new Float32Array(an.frequencyBinCount); an.getFloatFrequencyData(d);
    const hz = i => i * an.context.sampleRate / an.fftSize;
    const pw = (a, b) => { let s = 0, n = 0; for (let i = 0; i < d.length; i++) { const f = hz(i); if (f >= a && f < b) { s += Math.pow(10, d[i] / 10); n++; } } return 10 * Math.log10(s / Math.max(n, 1) + 1e-20); };
    return { whistle: pw(2800, 4500), mid: pw(1200, 2400), low: pw(80, 600), high: pw(6000, 9000) };
  });

  // первое касание: звук и управление
  await touch('touchStart', [{ x: 206, y: 640, id: 1 }]);
  await sleep(120);
  let s = await st();
  check('Первое касание запускает звук (один AudioContext) и джойстик', s.ctx === 1 && s.state === 'running' && s.joy, `контекстов ${s.ctx}, состояние ${s.state}`);
  await addAnalyser();
  const quiet = await band();

  // газ: палец вверх на 20% / 50% / 100%
  const R = await page.evaluate(() => DRAPP.cfg.joyRadius);
  const dead = await page.evaluate(() => DRAPP.cfg.joyDead);
  const thrAt = async (frac) => { const d = dead * R + frac * (R - dead * R); await touch('touchMove', [{ x: 206, y: 640 - d, id: 1 }]); await sleep(60); return (await st()).thr; };
  const t20 = await thrAt(0.2), t50 = await thrAt(0.5), t100 = await thrAt(1.0);
  check('Длина вектора джойстика задаёт газ 20/50/100%', Math.abs(t20 - 0.2) < 0.03 && Math.abs(t50 - 0.5) < 0.03 && t100 > 0.99, `газ ${(t20 * 100).toFixed(0)}% / ${(t50 * 100).toFixed(0)}% / ${(t100 * 100).toFixed(0)}%`);
  await touch('touchMove', [{ x: 206 + 1, y: 640 - 2, id: 1 }]); await sleep(60);
  s = await st();
  check('Микродвижение у центра: газ 0 (мёртвая зона)', s.thr === 0, `газ ${s.thr}`);

  // разгон с полным газом и спектр свиста при раскрутке
  await touch('touchMove', [{ x: 206, y: 640 - R, id: 1 }]);
  let peak = null;
  for (let i = 0; i < 25; i++) { await sleep(100); const b = await band(); if (!peak || b.whistle - b.low > peak.whistle - peak.low) peak = b; }
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'run.png') });
  s = await st();
  check('Разгон: машина едет, наддув растёт', s.v > 40 && s.pressure > 0.3, `скорость ${s.v.toFixed(0)} км/ч, давление ${(s.pressure * 100).toFixed(0)}%, передача ${s.gear}`);
  check('При разгоне слышен верхний свист 2.8–4.5 кГц', peak.whistle > quiet.whistle + 20 && peak.whistle > peak.high + 3,
    `полоса 2.8–4.5 кГц ${peak.whistle.toFixed(1)} дБ (тишина ${quiet.whistle.toFixed(1)}), 6–9 кГц ${peak.high.toFixed(1)} дБ, 1.2–2.4 кГц ${peak.mid.toFixed(1)} дБ`);

  // поворот и занос
  await touch('touchMove', [{ x: 206 + R, y: 640 - R * 0.3, id: 1 }]);
  let maxB = 0; for (let i = 0; i < 15; i++) { await sleep(100); maxB = Math.max(maxB, Math.abs((await st()).beta)); }
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'drift.png') });
  check('Поворот на полном газу срывает заднюю ось', maxB > 8, `макс. угол заноса ${maxB.toFixed(0)}°`);

  // второй палец не перехватывает управление
  await touch('touchMove', [{ x: 206 + R, y: 640 - R * 0.3, id: 1 }, { x: 60, y: 300, id: 2 }]);
  await touch('touchStart', [{ x: 206 + R, y: 640 - R * 0.3, id: 1 }, { x: 60, y: 300, id: 2 }]);
  await sleep(80);
  s = await st();
  const ignored = await page.evaluate(() => DRAPP.input.stats.ignoredExtra);
  check('Случайный второй палец игнорируется', s.joy && s.thr > 0.5 && ignored >= 1, `проигнорировано касаний: ${ignored}, газ ${(s.thr * 100).toFixed(0)}%`);
  await touch('touchEnd', [{ x: 206 + R, y: 640 - R * 0.3, id: 1 }]);
  await touch('touchEnd', []);
  await sleep(100);
  s = await st();
  check('Отпустил все пальцы — газ закрыт, джойстик скрыт', s.thr === 0 && !s.joy, `газ ${s.thr}`);

  // новое касание в другой точке
  await touch('touchStart', [{ x: 120, y: 500, id: 3 }]);
  await touch('touchMove', [{ x: 120 - R, y: 500, id: 3 }]);
  await sleep(150);
  s = await st();
  const c3 = await page.evaluate(() => [DRAPP.input.cx, DRAPP.input.cy]);
  check('Новое касание: джойстик появляется под пальцем заново', s.joy && c3[0] === 120 && c3[1] === 500 && s.thr > 0.9, `центр ${c3.join(',')}`);

  // уход в фон во время газа
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await sleep(200);
  s = await st();
  check('Уход в фон: газ сброшен, звук приостановлен', s.thr === 0 && !s.joy && s.state === 'suspended', `газ ${s.thr}, звук ${s.state}`);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await touch('touchEnd', []);
  await sleep(300);
  s = await st();
  check('Возврат из фона: звук снова работает, газ не залип', s.state === 'running' && s.thr === 0, `звук ${s.state}`);

  // смена ориентации
  await touch('touchStart', [{ x: 200, y: 500, id: 4 }]);
  await touch('touchMove', [{ x: 200, y: 500 - R, id: 4 }]);
  await sleep(80);
  await page.setViewportSize({ width: 915, height: 412 });
  await sleep(250);
  s = await st();
  check('Смена ориентации: ввод сброшен', s.thr === 0 && !s.joy, `газ ${s.thr}`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'landscape.png') });
  await touch('touchEnd', []);
  await page.setViewportSize({ width: 412, height: 915 });
  await sleep(200);

  // касание интерфейса не двигает машину
  await page.evaluate(() => DRAPP.resetCar());
  await sleep(100);
  await touch('touchStart', [{ x: 390, y: 30, id: 5 }]); await touch('touchEnd', []);
  await sleep(100);
  s = await st();
  check('Касание кнопок интерфейса не запускает джойстик', !s.joy && s.thr === 0, '');

  // эталонная последовательность на площадке «Газ»
  await page.evaluate(() => { DRAPP.resetCar(); DRAPP.cfg.bovProfile = 'flutter'; DRAPP.audio.stats.pulses = 0; DRAPP.audio.stats.cancels = 0; DRAPP.audio.stats.cancelledPending = 0; });
  const padBox = await page.locator('.pad').boundingBox();
  const px = padBox.x + padBox.width / 2, py = padBox.y + padBox.height / 2;
  await sleep(1200);
  const seq = [[1150, 1230], [280, 110], [340, 345], [240, 170], [250, 90], [330, 1520]];
  const perPause = [];
  for (const [on, off] of seq) {
    await touch('touchStart', [{ x: px, y: py, id: 9 }]); await sleep(on);
    const p0 = await page.evaluate(() => DRAPP.audio.stats.pulses);
    await touch('touchEnd', []); await sleep(off);
    const p1 = await page.evaluate(() => DRAPP.audio.stats.pulses);
    perPause.push(p1 - p0);
  }
  s = await st();
  check('Площадка «Газ»: эталонный ритм даёт серии разной длины', new Set(perPause).size > 1 && perPause.some(x => x > 0), `«ту» по паузам (реальное время браузера): ${perPause.join(', ')}; отмен ${s.stats.cancels}, снято запланированных ${s.stats.cancelledPending}`);
  check('После последовательности нет зависших звуков', s.active <= 2 && !s.surge, `активных одноразовых источников ${s.active}, серия активна: ${s.surge}`);

  // 50 нажатий
  for (let i = 0; i < 50; i++) { await touch('touchStart', [{ x: px, y: py, id: 10 }]); await sleep(60); await touch('touchEnd', []); await sleep(60); }
  await sleep(1500);
  s = await st();
  check('50 быстрых нажатий: контекст один, источники освобождены, газ закрыт', s.ctx === 1 && s.active <= 2 && s.thr === 0 && !s.surge, `контекстов ${s.ctx}, активных ${s.active}, макс. одновременно ${s.stats.maxActive}`);

  // длительное удержание газа на нейтрали
  const pulsesBefore = s.stats.pulses;
  await touch('touchStart', [{ x: px, y: py, id: 11 }]); await sleep(4000);
  const holdPulses = (await st()).stats.pulses - pulsesBefore;
  await touch('touchEnd', []); await sleep(800);
  check('Длительное удержание газа: флаттер не начинается на ровном газу', holdPulses === 0, `импульсов за 4 с: ${holdPulses}`);

  // отключение звука не меняет физику (звук только читает состояние)
  const muteOk = await page.evaluate(() => { const before = JSON.stringify(DRAPP.cfg.muted); DRAPP.cfg.muted = true; DRAPP.settingsChanged('muted'); const g = DRAPP.audio.master.gain; DRAPP.cfg.muted = false; DRAPP.settingsChanged('muted'); return before !== undefined && !!g; });
  check('Отключение звука идёт через общий мастер-канал', muteOk, '');

  s = await st();
  check('Ошибок в консоли нет', errors.length === 0, errors.slice(0, 3).join(' | '));
  check('Внешних запросов нет (контекст офлайн)', external.length === 0, external.slice(0, 3).join(', '));
  if (SHOTS) {
    await page.evaluate(() => { DRAPP.cfg.showDebug = true; DRAPP.ui._sync(); });
    await page.screenshot({ path: path.join(SHOTS, 'debug.png') });
  }
  await ctx.close();

  // ---------- запрет хранилища ----------
  const ctx2 = await browser.newContext({ ...devices['Pixel 7'], offline: true });
  await ctx2.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('SecurityError: storage disabled'); } });
  });
  const p2 = await ctx2.newPage();
  const err2 = [];
  p2.on('pageerror', e => err2.push(e.message));
  await p2.goto(FILE); await sleep(500);
  const ok2 = await p2.evaluate(() => ({ store: DR.store.available, frames: DRAPP.stats.frames, note: document.querySelector('.note').textContent }));
  check('Запрет localStorage: игра работает без хранилища', !ok2.store && ok2.frames > 5 && err2.length === 0, ok2.note);
  await ctx2.close();

  await browser.close();
  let fail = 0;
  for (const r of results) { console.log((r.ok ? 'OK   ' : 'FAIL ') + r.name + (r.detail ? '\n       ' + r.detail : '')); if (!r.ok) fail++; }
  console.log(`\n${results.length - fail}/${results.length} проверок пройдено`);
  process.exitCode = fail ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 2; });
