// Игра целиком в Chromium касаниями: node tests/browser.test.cjs [career|garage|edge|traffic|wide|chase|chasewide|sound]
// Без аргумента все сценарии идут одновременно. SHOTS=папка — снимки экрана.
// Трёхмерная сцена рисуется программно, поэтому частота кадров здесь ничего не говорит о телефоне.
'use strict';
const assert = require('node:assert/strict'), path = require('node:path');
const { chromium, devices } = require('playwright');
const URL0 = 'file://' + path.join(__dirname, '../dist/index.html');
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

async function open(browser, { query = '', init, size = { width: 360, height: 780 }, ext = [], errors = [] } = {}) {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], viewport: size, deviceScaleFactor: 1, offline: true });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage(); page.setDefaultTimeout(45000);
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  page.on('request', r => /^(file|data|blob):/.test(r.url()) || ext.push(r.url()));
  const cdp = await ctx.newCDPSession(page);
  const t = {
    page, errors, ext,
    touch: (type, ...p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p.map(([x, y, id]) => ({ x, y, id })) }),
    // кнопка первого видимого слоя; полсекунды — защита игры от двойного касания
    tap: async name => { if (/старт|Повторить|Установить|Поставить/i.test(name)) await page.waitForTimeout(500); await page.locator('.gar:not([hidden]), .sheet:not([hidden])').first().getByRole('button', { name, exact: false }).first().tap(); },
    shot: n => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, n + '.png') }),
    get: () => page.evaluate(() => { const a = DRAPP, c = a.career; return { bal: c.prog.career.balance, mode: c.mode, view: c.view, garage: c.garage.active, st: c.challenge && c.challenge.state, el: c.challenge && c.challenge.elapsed, thr: a.input.sample().throttle, y: a.world.car.y, t: a.world.time, engine: a.cfg.engine, boost: a.cfg.boostType, tune: !!a.world.car.pt.tune, inst: c.progress.installed(a.cfg.engine), run: c.result && c.challenge && c.challenge.run.time }; }),
    ready: () => page.waitForFunction(() => { const g = DRAPP.career.garage; return g.active && (g.scene || g.noGL) && !g.busy; }),
    fits: async n => assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.sheet:not([hidden]), .gar:not([hidden]) .gbody, .gar:not([hidden]) .ghead, .gar:not([hidden]) .gfoot')].filter(s => s.scrollWidth > s.clientWidth + 1).map(s => s.className)), [], n + ': вылезает по ширине'),
    // у кнопок гаража касание не меньше 44 px
    big: async n => assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.gar:not([hidden]) button')].filter(b => b.offsetParent && (b.offsetHeight < 43.5 || b.offsetWidth < 40)).map(b => b.textContent + ' ' + b.offsetWidth + '×' + b.offsetHeight)), [], n + ': мелкая кнопка'),
  };
  await page.goto(URL0 + query); await page.waitForFunction(() => window.DRAPP);
  return t;
}
const button = (t, title) => t.page.locator(`.btn[title="${title}"]`).tap();

// Карьера: мотор за 1 000 → финиш → впуск → сравнение → сток, перезагрузка, защита от двойных списаний.
async function career(browser) {
  const t = await open(browser), { page, get, tap, touch, shot } = t;
  const finish = async () => {
    await touch('touchStart', [90, 500, 1], [270, 500, 2]);
    await page.waitForFunction(() => DRAPP.career.view === 'result', null, { timeout: 90000 }); await touch('touchEnd');
    await page.waitForFunction(() => DRAPP.career.paused);
  };
  let s = await get(); assert.equal(s.view, 'mode'); assert.equal(s.bal, 1000); await t.fits('выбор режима'); await shot('c1-mode');
  await tap('Карьера'); await t.ready(); await t.fits('магазин'); await t.big('магазин');
  assert.equal(await page.locator('.gbody').innerText().then(x => /Скоро/.test(x)), false, 'звук есть у всех моторов');
  await page.getByRole('button', { name: /^V12 GT/ }).tap(); assert.match(await page.locator('.gfoot').innerText(), /Не хватает/);
  await page.getByRole('button', { name: /^1\.6 DOHC/ }).tap(); await page.locator('.gfoot .act').last().dblclick();
  s = await get(); assert.equal(s.bal, 0); assert.equal(s.engine, 'i16'); assert.equal(s.boost, 'na'); await shot('c2-engine');
  await page.evaluate(() => { const c = DRAPP.career, F = c.free; F.controls = 'zones'; c.apply(); c.save(); }); await tap('На старт');
  assert.equal((await get()).st, 'countdown');

  // пауза и сворачивание останавливают таймер и сбрасывают касание
  await touch('touchStart', [90, 500, 1], [270, 500, 2]); await page.waitForFunction(() => DRAPP.career.challenge.elapsed > .5);
  await page.evaluate(() => { for (const v of [true, false]) { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); } });
  const a = await get(); await page.waitForTimeout(400); const b = await get();
  assert.equal(a.view, 'pause'); assert.equal(b.thr, 0); assert.equal(a.el, b.el); assert.equal(a.t, b.t); await touch('touchEnd'); await tap('Продолжить');
  await button(t, 'Сброс позиции'); s = await get(); assert.equal(s.st, null); assert.equal(s.bal, 0, 'прерванный заезд не платит');

  // первый финиш → 500 → впуск I → 100
  await button(t, 'Испытания'); await t.fits('список'); await tap('Старт'); await finish(); await t.fits('финиш');
  s = await get(); assert.equal(s.bal, 500);
  const plan = await page.evaluate(() => DR.testRun('i16', {}, 'career', 6).time); assert(Math.abs(s.run - plan) < .12, `пробный заезд ${plan} и живой ${s.run} расходятся`);
  await tap('В гараж'); await t.ready(); await page.getByRole('button', { name: /^Впуск/ }).tap(); await t.fits('деталь'); await t.big('деталь'); await shot('c3-preview');
  s = await get(); assert.equal(s.bal, 500, 'предпросмотр не списывает'); assert.equal(s.tune, false); assert.deepEqual(s.inst, {});
  await page.locator('.gfoot .act').dblclick(); assert.equal((await get()).bal, 100); await page.waitForFunction(() => /\+12/.test(document.querySelector('.gname small').textContent)); await shot('c4-done');
  assert.equal(await page.evaluate(() => !!DRAPP.career.garage.part), false, 'после установки сразу открыт список деталей'); s = await get(); assert.equal(s.tune, true); assert.equal(s.bal, 100);

  // перезагрузка хранит деталь, повтор даёт 200, сток возвращается бесплатно
  await page.reload(); await page.waitForFunction(() => window.DRAPP); s = await get(); assert.equal(s.mode, 'career'); assert.equal(s.view, null); assert.equal(s.bal, 100); assert.equal(s.tune, true);
  await button(t, 'Гараж'); await t.ready(); await tap('Повторить'); await finish(); await shot('c5-compare');
  assert.equal((await get()).bal, 300); assert.match(await page.locator('.cmp').innerText(), /Сток[\s\S]*Впуск I/);
  await tap('В гараж'); await t.ready(); await page.getByRole('button', { name: /^Впуск/ }).tap(); await tap('Сток'); await tap('Снять деталь'); await page.waitForFunction(() => !DRAPP.career.garage.busy);
  s = await get(); assert.equal(s.bal, 300); assert.equal(s.tune, false);
  // две детали подряд: без «ГАЗ», проверки и лишних окон между ними
  await page.evaluate(() => { const c = DRAPP.career; c.prog.career.data.balance = 5000; c.garage.render(); });
  for (const name of ['Впуск', 'Свечи']) { await page.locator('.gpanel').getByRole('button', { name: new RegExp('^' + name) }).tap(); await tap('Установить'); await page.waitForFunction(() => !DRAPP.career.garage.busy); }
  s = await get(); assert.deepEqual(s.inst, { intake: 1, plugs: 1 }); assert.equal(await page.evaluate(() => DRAPP.career.garage.rev.on), false);
  await page.waitForTimeout(500);
  await page.locator('.gtop .btn').first().tap(); s = await get(); assert.equal(s.garage, false); assert.equal(s.view, 'list', 'из гаража — к испытанию');

  // ползунки: в карьере нет инженерных, свободный режим хранит своё
  assert.equal(await page.evaluate(() => DRAPP.ui.controls.filter(c => !c.row.hidden).some(c => /mass|power|grip|boost|engine$/i.test(c.s.k))), false);
  await page.evaluate(() => { const c = DRAPP.career; c.setMode('free'); const F = DRAPP.cfg; F.power = 1.5; DRAPP.settingsChanged('power'); c.setMode('career'); });
  assert.equal(await page.evaluate(() => DRAPP.cfg.power), 1); await page.evaluate(() => DRAPP.career.setMode('free')); assert.equal(await page.evaluate(() => DRAPP.cfg.power), 1.5);
  return t;
}

// Гараж: газ на стенде слышен на каждом моторе и смолкает, три наддува заменяют друг друга, тест-драйв ничего не платит.
async function garage(browser) {
  const t = await open(browser), { page, get, tap, touch, shot } = t;
  await tap('Свободный'); await button(t, 'Гараж'); await t.ready(); await tap('Моторы');
  const box = await page.locator('.gpedal').boundingBox(), P = [box.x + 44, box.y + 44, 1];
  await touch('touchStart', P); await page.waitForTimeout(100); await touch('touchEnd');
  await page.evaluate(() => { const a = DRAPP.audio, n = window.AN = a.ctx.createAnalyser(); n.fftSize = 8192; a.master.connect(n); window.rms = () => { const d = new Float32Array(8192); n.getFloatTimeDomainData(d); return Math.sqrt(d.reduce((s, v) => s + v * v, 0) / 8192); }; });
  const loud = {};
  for (const id of ['i16', 'rx7', 'v8', 'camaro', 'skyline', 'hellcat', 'v12', 'race13']) {
    await page.evaluate(id => { const g = DRAPP.career.garage; g.stop(0); g.eid = id; g.render(); g.show(); }, id); await page.waitForTimeout(150);
    await touch('touchStart', P); await page.waitForFunction(() => { const g = DRAPP.career.garage; return g.rev.on && g.bench.world.car.pt.rpm > g.bench.cfg.redlineRpm * .8; }); await page.waitForTimeout(150);
    loud[id] = await page.evaluate(() => rms()); assert(loud[id] > .02, id + ' не слышно: ' + loud[id]); if (id === 'hellcat') await shot('g1-rev'); await touch('touchEnd');
  }
  await page.waitForFunction(() => !DRAPP.career.garage.rev.on); await page.waitForTimeout(1500); const quiet = await page.evaluate(() => rms()); assert(quiet < .002, 'звук не стих: ' + quiet);
  let s = await get(); const tm = s.t; await page.waitForTimeout(250); assert.equal((await get()).t, tm, 'полигон за гаражом стоит');
  // сдвиг пальца вниз или влево убавляет газ, на педали видно сколько
  for (const [dx, dy] of [[0, 70], [-70, 0]]) {
    await touch('touchStart', P); await page.waitForTimeout(200); await touch('touchMove', [P[0] + dx, P[1] + dy, 1]); await page.waitForTimeout(900);
    const r = await page.evaluate(() => ({ want: DRAPP.career.garage.rev.want, label: DRAPP.career.garage.pedalLabel.textContent })); assert(r.want > .3 && r.want < .5, 'частичный газ ' + r.want); assert.match(r.label, /%/); await touch('touchEnd');
    await page.waitForFunction(() => !DRAPP.career.garage.rev.on);
  }
  // банк бриджпорта включается деталью «Доработка каналов II»
  assert.deepEqual(await page.evaluate(() => { const c = DRAPP.career, k = i => DR.soundKey(c.compose('rx7', i).cfg); return [k({}), k({ head: 1 }), k({ head: 2 })]; }), ['rx7', 'rx7', 'rx7bp']);

  // комплекты наддува
  await page.evaluate(() => { const g = DRAPP.career.garage; g.eid = 'camaro'; g.render(); }); await tap('Поставить'); await tap('Детали');
  for (const [name, id, boost] of [['Турбо', 'turbo', 'turbo'], ['Твин-турбо', 'twin', 'turbo'], ['Нагнетатель', 'sc', 'sc']]) {
    await page.locator('.gpanel').getByRole('button', { name: new RegExp('^' + name) }).tap(); if (id !== 'turbo') assert.match(await page.locator('.warn').innerText(), /Будет снят/);
    await page.waitForFunction(() => /300 м/.test(document.querySelector('.gcmp').innerText)); await t.fits(name); if (id === 'twin') await shot('g2-twin');
    await tap('Установить'); await page.locator('.gcv').tap({ position: { x: 100, y: 200 } }); await page.waitForFunction(() => !DRAPP.career.garage.busy);
    const s = await get(); assert.deepEqual(s.inst, { [id]: 1 }); assert.equal(s.boost, boost);
  }
  await page.locator('.gitem', { hasText: 'Завод' }).tap(); await tap('Вернуть завод'); await page.waitForFunction(() => !DRAPP.career.garage.busy); assert.deepEqual((await get()).inst, {});
  await tap('Коробка'); await page.locator('.gn button', { hasText: '9' }).tap(); assert.equal(await page.evaluate(() => DRAPP.cfg.gears.length), 9);

  // горизонтально, затем тест-драйв из карьеры
  await page.setViewportSize({ width: 780, height: 360 }); await page.waitForTimeout(300); await t.fits('горизонтально'); await t.big('горизонтально'); await shot('g3-landscape'); await page.setViewportSize({ width: 360, height: 780 });
  await page.evaluate(() => DRAPP.career.setMode('career')); await t.ready(); await page.getByRole('button', { name: /^V12 13K/ }).tap(); await tap('Тест-драйв');
  s = await get(); assert.equal(s.engine, 'race13'); assert.equal(s.bal, 1000); assert.equal(s.garage, false); await page.waitForTimeout(300); await shot('g4-test');
  await page.locator('.chal:not([hidden]) .act').tap(); await t.ready(); s = await get(); assert.equal(s.bal, 1000); assert.notEqual(s.engine, 'race13');
  return t;
}

// Крайние случаи: ссылка на мотор, нет памяти, нет 3D, отобранная видеопамять.
async function edge(browser) {
  const t = await open(browser, { query: '?motor=camaro&gears=10&controls=zones' }), all = [t];
  let s = await t.get(); assert.equal(s.mode, 'free'); assert.equal(s.view, null); assert.equal(s.engine, 'camaro'); assert.equal(await t.page.evaluate(() => DRAPP.cfg.gears.length), 10);
  await button(t, 'Гараж'); await t.ready();
  await t.page.evaluate(() => DRAPP.career.garage.scene.r.getContext().getExtension('WEBGL_lose_context').loseContext());
  await t.page.waitForFunction(() => { const g = DRAPP.career.garage; return !g.scene; }); await t.ready(); await t.page.waitForTimeout(400); await t.shot('e1-restored');
  assert(await t.page.evaluate(() => !DRAPP.career.garage.scene.r.getContext().isContextLost()));
  const n = await open(browser, { init: () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : g.call(this, k, ...a); }; } });
  await n.tap('Карьера'); await n.ready(); await n.shot('e2-nogl'); await n.tap('Купить'); s = await n.get(); assert.equal(s.bal, 0); n.errors.length = 0;   // three.js сам пишет об ошибке контекста
  const m = await open(browser, { init: () => Object.defineProperty(window, 'localStorage', { get() { throw Error('нет'); } }) }); all.push(m);
  assert.equal(await m.page.locator('.sheet .warn').count(), 1); await m.tap('Карьера'); await m.ready(); await m.tap('Купить'); assert.equal((await m.get()).bal, 0);
  return { errors: all.flatMap(x => x.errors), ext: all.flatMap(x => x.ext) };
}

// «Трафик» касаниями: мультитач, пауза, сворачивание, счёт, авария, рекорд без повторной записи.
// size — вертикальный или горизонтальный экран.
const saved = { schema: 2, mode: 'career', balance: 50, active: 'v8', cleared: { straight300: true }, records: { straight300: { v8: 12.5 } }, last: {}, engines: { v8: { bought: true, owned: { intake: 1 }, installed: { intake: 1 }, gears: 6 } } };
const seed = d => `if(!sessionStorage.t){sessionStorage.t=1;localStorage.setItem('drpoligon.progress.v1',JSON.stringify(${JSON.stringify(d)}));}`;
async function traffic(browser, size = { width: 360, height: 800 }, tag = 't') {
  const t = await open(browser, { init: seed(saved), size }), { page, get, tap, touch, shot } = t, W = size.width, H = size.height, L = [W * .2, H * .72, 1], R = [W * .8, H * .72, 2]; page.setDefaultTimeout(12000);
  const run = () => page.evaluate(() => { const c = DRAPP.career.challenge, a = DRAPP, i = a.input.sample(); return c && { id: c.def.id, st: c.state, n: c.n, base: c.series.base, banked: c.series.banked, thr: i.throttle, turn: i.turn, over: c.over && c.over.reason, inst: a.world.car.pt.tune && c.run.build, road: !a.road.cv.hidden }; });
  const key = () => page.evaluate(() => JSON.parse(localStorage.getItem('drpoligon.progress.v1')));
  // мир без чужих машин: случайный поток не мешает проверке касаний
  const empty = () => page.evaluate(() => { const c = DRAPP.career.challenge; c.empty = true; c.list.length = 0; });
  await page.evaluate(() => { const c = DRAPP.career, F = c.free; F.controls = 'zones'; c.apply(); c.save(); });
  await button(t, 'Испытания'); await t.fits('список'); assert.equal(await page.locator('.item').count() >= 2, true); await page.locator('.item[data-id=traffic] .act').tap();
  let r = await run(); assert.equal(r.id, 'traffic'); assert.equal(r.st, 'running'); assert(r.road); assert.match(r.inst, /Впуск|впуск|Этап|Сток|\S/); await empty();

  // касания: обе половины, отпустить одну, отпустить обе, вторая рука во время поворота
  await touch('touchStart', L, R); r = await run(); assert.equal(r.thr, 1); assert.equal(r.turn, 0); await touch('touchEnd', L); r = await run(); assert.equal(r.turn, 1, 'остался правый палец'); assert.equal(r.thr, 1);
  await touch('touchStart', L, R); assert.equal((await run()).turn, 0); await touch('touchEnd', R); assert.equal((await run()).turn, -1, 'остался левый палец'); await touch('touchEnd'); r = await run(); assert.equal(r.thr, 0);
  // мотор звучит во время заезда
  await page.evaluate(() => { const a = DRAPP.audio, n = window.AN = a.ctx.createAnalyser(); n.fftSize = 8192; a.master.connect(n); window.rms = () => { const d = new Float32Array(8192); n.getFloatTimeDomainData(d); return Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length); }; });
  await touch('touchStart', L, R); await page.waitForTimeout(700); assert(await page.evaluate(() => rms()) > .01, 'мотор молчит');

  // сворачивание: газ сброшен, время и серия стоят
  await page.evaluate(() => { const c = DRAPP.career.challenge; c.series = new DR.Series(); c.series.add(c.n, 300, 'Обгон'); for (const v of [true, false]) { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); } });
  const a = await run(); await page.waitForTimeout(3300); const b = await run(); assert.equal((await get()).view, 'pause'); assert.equal(a.n, b.n); assert.equal(b.base, 300, 'пауза не закрывает серию'); assert.equal(b.thr, 0); await t.fits('пауза'); await shot(tag + '1-pause'); await touch('touchEnd');
  await tap('Продолжить'); assert.equal((await run()).thr, 0, 'газ не залип'); await shot(tag + '2-serie');
  await page.waitForFunction(() => DRAPP.career.challenge.series.banked === 300, null, { timeout: 20000 });
  assert.equal((await key()).records.traffic, undefined, 'до конца заезда рекорда нет');

  // тяжёлая авария → итог, рекорд один раз, деньги те же
  const crash = () => page.evaluate(() => { const c = DRAPP.career.challenge, car = c.car; c.series.add(c.n, 200, 'Обгон'); car.vy = -45; car.vx = 0; car.h = -Math.PI / 2; c.put({ type: 'suv', v: 5, x: car.x, ahead: 9 }).hold = true; });
  await crash(); await page.waitForFunction(() => DRAPP.career.challenge.over); await page.waitForTimeout(250); await shot(tag + '3-crash');
  await page.waitForFunction(() => DRAPP.career.view === 'result' && DRAPP.career.paused, null, { timeout: 30000 }); await t.fits('итог'); await shot(tag + '4-result');
  let d = await key(); assert.equal(d.records.traffic.v8, 500); assert.equal(d.balance, 50); assert.equal(d.records.straight300.v8, 12.5); assert.match(await page.locator('.card').innerText(), /Разбился[\s\S]*500[\s\S]*Лучшая серия[\s\S]*300[\s\S]*Дистанция/);
  await page.waitForTimeout(400); assert.equal((await key()).records.traffic.v8, 500);

  // «Ещё раз» — чистый счёт; «Заново» с табло не пишет рекорд; выход из паузы сохраняет только закрытые очки
  await tap('Ещё раз'); r = await run(); assert.equal(r.banked + r.base, 0); assert.equal(r.st, 'running'); await empty();
  await page.evaluate(() => { const s = DRAPP.career.challenge.series; s.banked = 9000; }); await page.locator('.chal .btn[title=Заново]').tap(); r = await run(); assert.equal(r.banked, 0); assert.equal((await key()).records.traffic.v8, 500); await empty();
  await page.locator('.chal .btn[title=Пауза]').tap(); await page.evaluate(() => { const c = DRAPP.career.challenge; c.series.banked = 700; c.series.add(c.n, 5000, 'Обгон'); }); await tap('Завершить заезд'); await page.waitForFunction(() => DRAPP.career.view === 'result' && DRAPP.career.paused, null, { timeout: 30000 });
  d = await key(); assert.equal(d.records.traffic.v8, 700, 'незакрытая серия не засчитана'); assert.equal(d.balance, 50);

  // выход: полигон, никаких следов режима; испытание 300 м запускается
  await button2(t, 'Закрыть'); let w = await page.evaluate(() => ({ arena: !!DRAPP.world.arena, road: DRAPP.road.cv.hidden, x: DRAPP.world.car.x, ev: DRAPP.world.events.filter(e => e.type === 'afterfire').length, cls: DRAPP.career.root.className })); assert.deepEqual([w.arena, w.road, w.ev], [false, true, 0]);
  await button(t, 'Испытания'); await page.locator('.item .act').first().tap(); assert.equal((await get()).st, 'countdown'); await button(t, 'Сброс позиции');

  // джойстик поверх шоссе и полная остановка газа при отпускании
  await page.evaluate(() => { const c = DRAPP.career; c.free.controls = 'joy'; c.apply(); DRAPP.settingsChanged('controls'); }); await button(t, 'Испытания'); await page.locator('.item[data-id=traffic] .act').tap(); await empty();
  await touch('touchStart', [W * .5, H * .7, 1]); await touch('touchMove', [W * .5 + 20, H * .7 - 70, 1]); await page.waitForTimeout(200); r = await run(); assert(r.thr > .8); assert(await page.locator('.stick').isVisible()); await shot(tag + '5-stick'); await touch('touchEnd'); assert.equal((await run()).thr, 0); await page.waitForTimeout(150); assert.equal(await page.locator('.stick').isVisible(), false);
  return t;
}
// Погоня: касания в городе, сворачивание, задержание, отрыв с выбором, авария, рекорд один раз, возврат на полигон.
async function chase(browser, size = { width: 360, height: 800 }, tag = 'p') {
  const t = await open(browser, { init: seed(saved), size }), { page, get, tap, touch, shot } = t, W = size.width, H = size.height, L = [W * .2, H * .72, 1], R = [W * .8, H * .72, 2]; page.setDefaultTimeout(12000);
  const run = () => page.evaluate(() => { const c = DRAPP.career.challenge, a = DRAPP, i = a.input.sample(); return c && { id: c.def.id, st: c.state, st2: c.state2, n: c.n, lvl: c.level, base: c.series.base, banked: c.series.banked, thr: i.throttle, turn: i.turn, over: c.over && c.over.reason, crews: c.crews.length, x: c.car.x, y: c.car.y, skin: !!a.render.skin }; });
  const key = () => page.evaluate(() => JSON.parse(localStorage.getItem('drpoligon.progress.v1')));
  // пустой город: полиция ставится вручную, чтобы проверка не зависела от случая
  const empty = () => page.evaluate(() => { const c = DRAPP.career.challenge; c.empty = true; c.crews.length = 0; });
  const start = async () => { await button(t, 'Испытания'); await page.locator('.item[data-id=chase] .act').tap(); };
  const result = () => page.waitForFunction(() => DRAPP.career.view === 'result' && DRAPP.career.paused, null, { timeout: 30000 });
  await page.evaluate(() => { const c = DRAPP.career; c.free.controls = 'zones'; c.apply(); c.save(); });
  await start(); let r = await run(); assert.equal(r.id, 'chase'); assert.equal(r.st, 'running'); assert(r.skin); assert.equal(r.crews, 2, 'патруль позади'); assert(await page.locator('.wanted').isVisible()); await page.waitForTimeout(500); await shot(tag + '1-start');
  await empty();

  await touch('touchStart', L, R); r = await run(); assert.equal(r.thr, 1); assert.equal(r.turn, 0); await page.evaluate(() => { const a = DRAPP.audio, n = window.AN = a.ctx.createAnalyser(); n.fftSize = 8192; a.master.connect(n); window.rms = () => { const d = new Float32Array(8192); n.getFloatTimeDomainData(d); return Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length); }; }); await page.waitForTimeout(700); assert(await page.evaluate(() => rms()) > .01, 'мотор молчит');
  await touch('touchEnd', L); assert.equal((await run()).turn, 1); await touch('touchEnd'); assert.equal((await run()).thr, 0);

  // сворачивание: погоня, розыск и серия стоят, газ отпущен
  await touch('touchStart', L, R);
  await page.evaluate(() => { const c = DRAPP.career.challenge; c.series = new DR.Series(); c.series.add(c.n, 300, 'Прорыв блокпоста'); for (const v of [true, false]) { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); } });
  const a = await run(); await page.waitForTimeout(3300); const b = await run(); assert.equal((await get()).view, 'pause'); assert.equal(a.n, b.n); assert.equal(b.base, 300); assert.equal(b.thr, 0); await touch('touchEnd'); await tap('Продолжить'); assert.equal((await run()).thr, 0);
  await page.waitForFunction(() => DRAPP.career.challenge.series.banked === 300);

  // отрыв: выбор ждёт игрока, заезд стоит, «Следующая волна» поднимает розыск
  await page.evaluate(() => { const c = DRAPP.career.challenge; c.state2 = 'search'; c.searchN = c.n; c.searchT = 7.7; }); await page.waitForTimeout(150); await shot(tag + '2-search');
  await page.waitForFunction(() => DRAPP.career.view === 'wave'); await t.fits('выбор'); await shot(tag + '3-wave'); r = await run(); await page.waitForTimeout(300); assert.equal((await run()).n, r.n, 'пока выбор открыт, время стоит'); assert.equal(r.banked, 800);
  await tap('Следующая волна'); r = await run(); assert.equal(r.st2, 'chase'); assert.equal(r.lvl, 2); assert.equal(r.banked, 800);

  // задержание: стоим вплотную к патрулям; база незакрытой серии засчитана
  await page.evaluate(() => { const c = DRAPP.career.challenge, k = c.car; k.x = -40; k.y = 60; k.h = -Math.PI / 2; k.vx = k.vy = k.r = 0; for (const [x, y, h] of [[-43.4, 60, -1.57], [-36.6, 60, -1.57]]) c.crew({ x, y, h }).hold = true; }); await page.waitForTimeout(1500);
  await page.evaluate(() => { const c = DRAPP.career.challenge; c.series.add(c.n, 200, 'Уход от «носорога»'); c.series.x = 1; }); await shot(tag + '4-arrest'); await result(); await t.fits('итог'); await shot(tag + '5-result');
  let d = await key(); assert.equal(d.records.chase.v8, 1000); assert.equal(d.balance, 50); assert.equal(d.records.straight300.v8, 12.5); assert.match(await page.locator('.card').innerText(), /Задержан[\s\S]*1[\s\S]?000[\s\S]*Лучшая серия[\s\S]*Розыск[\s\S]*Отрывов[\s\S]*1/);

  // «Завершить» после отрыва, затем авария: рекорд только растёт
  await tap('Ещё раз'); await empty(); r = await run(); assert.equal(r.banked + r.base, 0); assert.equal(r.lvl, 1);
  await page.evaluate(() => { const c = DRAPP.career.challenge; c.series.banked = 900; c.state2 = 'search'; c.searchT = 7.9; }); await page.waitForFunction(() => DRAPP.career.view === 'wave'); await tap('Завершить'); await result(); assert.match(await page.locator('.card').innerText(), /Ушёл от погони/); assert.equal((await key()).records.chase.v8, 1400);
  await tap('Ещё раз'); await empty(); await page.evaluate(() => { const c = DRAPP.career.challenge, k = c.car; k.vy = -45; k.vx = 0; const q = c.crew({ x: k.x, y: k.y - 11, h: Math.PI / 2, v: 5, heavy: true }); q.hold = true; }); await page.waitForFunction(() => DRAPP.career.challenge.over); await page.waitForTimeout(250); await shot(tag + '6-crash'); await result(); assert.match(await page.locator('.card').innerText(), /Разбился/); assert.equal((await key()).records.chase.v8, 1400);

  // выход: полигон, обычный рендер, сцепление и тяга как были
  await button2(t, 'Закрыть'); assert.deepEqual(await page.evaluate(() => [!!DRAPP.world.arena, !!DRAPP.render.skin, DRAPP.world.car.gripK, DRAPP.world.car.driveK, DRAPP.world.events.filter(e => e.type === 'afterfire').length]), [false, false, 1, 1, 0]); assert.equal(await page.locator('.wanted').isVisible(), false);

  // джойстик: газ в сторону пальца, отпускание снимает газ
  await page.evaluate(() => { const c = DRAPP.career; c.free.controls = 'joy'; c.apply(); DRAPP.settingsChanged('controls'); }); await start(); await empty();
  await touch('touchStart', [W * .5, H * .7, 1]); await touch('touchMove', [W * .5 + 20, H * .7 - 70, 1]); await page.waitForTimeout(200); assert((await run()).thr > .8); await shot(tag + '7-stick'); await touch('touchEnd'); assert.equal((await run()).thr, 0);
  return t;
}
// Звук в режимах: те же слои, что на полигоне. Мотор, наддув, сброс, выхлоп и вой SCG звучат, после выхода хвостов нет.
async function sound(browser) {
  const t = await open(browser, { init: seed(saved) }), { page, touch } = t; await touch('touchStart', [180, 560, 1]); await touch('touchEnd'); await page.waitForFunction(() => DRAPP.audio.ready, null, { timeout: 9000 });
  const listen = async mode => {
    await page.evaluate(mode => {
      const A = DRAPP, c = A.career, a = A.audio; c.setMode('free'); c.free.controls = 'zones'; c.apply(); c.chooseFree('camaro'); c.prog.free.install('camaro', 'twin', 2); Object.assign(c.free, { scg: true, otherScg: true, raceScg: true, scgTone: 'stw' }); c.commit(); const S = window.SND = { eng: 0, air: 0, stw: 0, shots: {}, rms: 0 };
      if (!window.RAW) window.RAW = a._oneShot.bind(a); a._oneShot = (...q) => { S.shots[q[5]] = (S.shots[q[5]] || 0) + 1; return RAW(...q); };
      if (!window.AN) { AN = a.ctx.createAnalyser(); AN.fftSize = 2048; a.master.connect(AN); }
      if (mode) { c.start(mode); const r = c.challenge; r.empty = true; (r.list || r.crews).length = 0; } else A.world.resetCar();
      const t0 = A.world.time; A.input.sample = () => { const k = A.world.time - t0; return { neutral: false, throttle: k % 3.2 < 2.6 ? 1 : 0, hasDir: true, turn: 0, dirX: 0, dirY: -1 }; };
      clearInterval(window.TM); const d = new Float32Array(2048); TM = setInterval(() => { S.eng = Math.max(S.eng, a.engBus.gain.value); S.air = Math.max(S.air, a.airG.gain.value + a.whG.gain.value); S.stw = Math.max(S.stw, a.stwPresence || 0); AN.getFloatTimeDomainData(d); S.rms = Math.max(S.rms, Math.sqrt(d.reduce((s, v) => s + v * v, 0) / 2048)); }, 40);
    }, mode); await page.waitForTimeout(7000); return page.evaluate(() => SND);
  };
  const base = await listen(null), rows = { полигон: base }; for (const m of ['traffic', 'chase']) { rows[m] = await listen(m); await page.evaluate(() => { const c = DRAPP.career; clearInterval(TM); c.quit(); }); await page.waitForFunction(() => DRAPP.career.view === 'result'); await page.evaluate(() => { DRAPP.career.close(); }); assert.equal(await page.evaluate(() => DRAPP.world.events.filter(e => /afterfire|pulse/.test(e.type)).length), 0); }
  console.log(JSON.stringify(rows, (k, v) => typeof v === 'number' ? +v.toFixed(3) : v));
  for (const m of ['traffic', 'chase']) { const s = rows[m]; for (const k of ['eng', 'air', 'stw', 'rms']) assert(s[k] > base[k] * .5 && s[k] > 0, `${m}: слой ${k} ${s[k]} против ${base[k]}`); assert(s.shots.exhaust > 0, m + ': выхлоп молчит'); assert(s.shots.pulse > 0 || s.shots.bov > 0, m + ': сброс молчит'); assert(s.shots.shift > 0, m + ': переключений SCG нет'); }
  return t;
}
const button2 = (t, title) => t.page.locator(`.sheet .btn[title="${title}"]`).tap();
const wide = browser => traffic(browser, { width: 800, height: 360 }, 'w'), chasewide = browser => chase(browser, { width: 800, height: 360 }, 'pw');

(async () => {
  const all = { career, garage, edge, traffic: b => traffic(b), wide, chase: b => chase(b), chasewide, sound }, names = process.argv[2] ? [process.argv[2]] : Object.keys(all);
  const res = await Promise.allSettled(names.map(async n => {
    const t0 = Date.now(), browser = await chromium.launch({ args: ARGS });
    try { const r = await all[n](browser); assert.deepEqual(r.errors, []); assert.deepEqual(r.ext, []); console.log(n, 'пройден,', ((Date.now() - t0) / 1000).toFixed(0), 'с'); } finally { await browser.close(); }
  }));
  res.forEach((r, i) => r.status === 'rejected' && console.error(names[i], 'НЕ ПРОЙДЕН\n', r.reason)); process.exit(res.some(r => r.status === 'rejected') ? 1 : 0);
})();
