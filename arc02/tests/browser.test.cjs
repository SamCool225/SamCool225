// Полный цикл этапа 1 в Chromium касаниями: node tests/browser.test.cjs  (SHOTS=папка — снимки)
'use strict';
const assert = require('node:assert/strict'), path = require('node:path');
const { chromium, devices } = require('playwright');
const URL0 = 'file://' + path.join(__dirname, '../dist/index.html');
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['Pixel 7'], viewport: { width: 360, height: 780 }, offline: true });
  const page = await ctx.newPage(), errors = [], ext = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  page.on('request', r => /^(file|data|blob):/.test(r.url()) || ext.push(r.url()));
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, ...p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p.map(([x, y, id]) => ({ x, y, id })) });
  const shot = n => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, n + '.png') });
  const get = () => page.evaluate(() => { const a = DRAPP, c = a.career; return { bal: c.progress.balance, view: c.view, st: c.challenge && c.challenge.state, el: c.challenge && c.challenge.elapsed, thr: a.input.sample().throttle, y: a.world.car.y, t: a.world.time, tune: !!a.world.car.pt.tune, paused: c.paused }; });
  const tap = name => page.getByRole('button', { name, exact: false }).first().tap();
  const noScroll = async n => assert(await page.evaluate(() => { const s = document.querySelector('.sheet'); return s.scrollWidth <= s.clientWidth; }), n + ': вылезает по ширине');
  async function finish() {
    await touch('touchStart', [90, 500, 1], [270, 500, 2]);
    await page.waitForFunction(() => DRAPP.career.view === 'result', null, { timeout: 90000 });
    await touch('touchEnd');
    await page.waitForFunction(() => DRAPP.career.paused, null, { timeout: 20000 });
  }
  await page.goto(URL0 + '?motor=camaro&gears=10&controls=zones'); await page.waitForTimeout(400);
  assert.equal((await get()).bal, 0);
  await page.locator('.btn[title="Испытания"]').tap(); await noScroll('список'); await shot('1-list');
  await tap('Старт'); assert.equal((await get()).st, 'countdown'); await page.waitForTimeout(300); await shot('2-countdown');

  // пауза и сворачивание останавливают таймер и сбрасывают касание
  await touch('touchStart', [90, 500, 1], [270, 500, 2]);
  await page.waitForFunction(() => DRAPP.career.challenge.elapsed > .8, null, { timeout: 60000 }); await shot('3-run');
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  const a = await get(); await page.waitForTimeout(500); const b = await get();
  assert.equal(a.view, 'pause'); assert.equal(b.thr, 0); assert.equal(a.el, b.el); assert.equal(a.t, b.t);
  await touch('touchEnd'); await tap('Продолжить');

  // сброс прерывает заезд без выплаты
  await page.locator('.btn[title="Сброс позиции"]').tap(); assert.equal((await get()).st, null); assert.equal((await get()).bal, 0);

  // первый финиш → 500 → впуск I → 100
  await page.locator('.btn[title="Испытания"]').tap(); await tap('Старт'); await finish(); await noScroll('финиш'); await shot('4-result');
  assert.equal((await get()).bal, 500);
  const y0 = (await get()).y; await page.waitForTimeout(300); assert.equal((await get()).y, y0);
  await tap('В гараж'); await page.locator('.lv').nth(1).tap(); await noScroll('гараж'); await shot('5-preview');
  assert.equal((await get()).bal, 500, 'предпросмотр не списывает'); assert.equal((await get()).tune, false);
  await page.locator('.part .act').dblclick(); assert.equal((await get()).bal, 100); assert.equal((await get()).tune, true); await shot('6-bought');

  // перезагрузка хранит деталь, повтор даёт 200, сток возвращается бесплатно
  await page.reload(); await page.waitForTimeout(400); let s = await get(); assert.equal(s.bal, 100); assert.equal(s.tune, true);
  await page.locator('.btn[title="Гараж"]').tap(); await tap('Повторить'); await finish(); await shot('7-compare');
  assert.equal((await get()).bal, 300); assert.match(await page.locator('.cmp').innerText(), /Сток[\s\S]*Впуск I/);
  await tap('В гараж'); await page.locator('.lv').nth(0).tap(); await page.locator('.part .act').tap(); s = await get();
  assert.equal(s.bal, 300); assert.equal(s.tune, false);
  await page.setViewportSize({ width: 780, height: 360 }); await page.waitForTimeout(200); await noScroll('горизонтально'); await shot('8-landscape');
  assert.deepEqual(errors, []); assert.deepEqual(ext, []);

  // без хранилища
  const c2 = await browser.newContext({ ...devices['Pixel 7'] });
  await c2.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw Error('нет'); } }));
  const p2 = await c2.newPage(); await p2.goto(URL0); await p2.waitForTimeout(300);
  await p2.locator('.btn[title="Гараж"]').tap(); assert.equal(await p2.locator('.warn').count(), 1);
  await browser.close(); console.log('Браузерный сценарий этапа 1 пройден');
})().catch(e => { console.error(e); process.exit(1); });
