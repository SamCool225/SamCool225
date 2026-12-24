// Загрузка исходников симуляции в Node без браузера.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SIM_FILES = ['config.js', 'boost.js', 'powertrain.js', 'car.js', 'world.js'];

function load() {
  const ctx = { console, Math, JSON, Object, Array, Number, String };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of SIM_FILES) {
    const code = fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
    vm.runInContext(code, ctx, { filename: f });
  }
  return ctx.DR;
}

function makeWorld(overrides) {
  const DR = load();
  // HANDLING=arcade|classic — какую модель шасси проверять (по умолчанию как в игре)
  const base = process.env.HANDLING ? { handling: process.env.HANDLING } : {};
  const cfg = Object.assign(DR.loadSettings(), base, overrides || {});
  const world = new DR.World(cfg);
  world.events.length = 0;
  return { DR, cfg, world };
}

const H = 1 / 120;
// Прогон сценария: inputAt(t) → вход; onStep(world, t) для замеров.
function run(world, seconds, inputAt, onStep) {
  const n = Math.round(seconds / H);
  for (let i = 0; i < n; i++) {
    const t = world.time;
    world.step(H, inputAt(t, world));
    if (onStep) onStep(world, world.time);
  }
}

module.exports = { load, makeWorld, run, H };
