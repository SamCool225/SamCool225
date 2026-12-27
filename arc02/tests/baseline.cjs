// Контрольные замеры штатной машины: node tests/baseline.cjs [сборка.html ...]
// 0–100, поворот на 90° одной зоной после 2 с разгона. Нужны для сравнения сборок до и после правок.
'use strict';
const fs = require('node:fs'), vm = require('node:vm');
for (const f of process.argv.slice(2)) {
  const ctx = { innerWidth: 412, innerHeight: 875, addEventListener() {}, console }; ctx.window = ctx.globalThis = ctx; vm.createContext(ctx);
  const src = fs.readFileSync(f, 'utf8').split('<script>')[1].split('</script>')[0];
  vm.runInContext(src.split('// ---- input.js')[0], ctx);
  const DR = ctx.DR, H = 1 / 120; console.log(f);
  for (const e of ['v8', 'v12', 'race13', 'skyline', 'hellcat', 'camaro']) {
    const mk = () => { const c = DR.loadSettings(); DR.chooseEngine(c, e); return new DR.World(c); };
    const st = (w, turn) => { w.step(H, { throttle: 1, hasDir: true, turn, neutral: false }); w.events.length = 0; };
    let w = mk(), t = 0; while (w.car.speed * 3.6 < 100 && t < 30) { st(w, 0); t += H; }
    w = mk(); for (let i = 0; i < 240; i++) st(w, 0);
    const a = w.car.h; let n = 0; while (Math.abs(DR.util.wrap(w.car.h - a)) < Math.PI / 2 && n++ < 1200) st(w, 1);
    console.log(' ', e.padEnd(8), '0–100', t.toFixed(3), 'с   выход из поворота', (w.car.speed * 3.6).toFixed(2), 'км/ч');
  }
}
