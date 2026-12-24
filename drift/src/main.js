// Главный цикл: физика с фиксированным шагом, отрисовка через requestAnimationFrame.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {});
  const STEP = 1 / 120;
  const MAX_FRAME = 0.1;

  function start() {
    const cfg = DR.loadSettings();
    const canvas = document.getElementById('game');
    const app = { cfg };
    app.world = new DR.World(cfg);
    app.input = new DR.Input(canvas, cfg);
    app.audio = new DR.Audio(cfg);
    app.render = new DR.Renderer(canvas, app.world, cfg);
    app.stats = { fps: 60, steps: 0, audio: 'ожидает касания', frames: 0 };

    let saveTimer = 0;
    app.settingsChanged = (key) => {
      app.audio.applyVolumes();
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => DR.saveSettings(cfg), 300);
      if (key === 'boostType' || key === '*' || key === 'bovProfile') app.world.car.boost._cancel();
      if (key === 'handling' || key==='*') { app.world.car.arcTurn = 0; app.world.car.unstick = 0; }
    };
    app.resetCar = () => { app.world.resetCar(); app.render.clearSkids(); app.input.reset(); };
    app.ui = new DR.UI(document.getElementById('ui'), app);

    app.input.onGesture = () => {
      app.audio.unlock();
      app.ui.hideHint();
      if (app.audio.ready) app.stats.audio = app.audio.bank.source === 'embedded' ? 'Turbo Live · PCM16' : 'временный банк';
    };

    const onResize = () => { app.render.resize(); app.input.reset(); };
    G.addEventListener('resize', onResize);
    G.addEventListener('orientationchange', onResize);
    document.addEventListener('visibilitychange', () => {
      const hidden = document.hidden;
      app.input.reset();
      app.audio.setHidden(hidden);
      // пропущенные за время сна события не воспроизводим
      app.world.events.length = 0;
      if(hidden) {
        const b=app.world.car.boost;
        b.tail=false; b.surge.active=false; b.hist.length=0;
      }
      last = performance.now(); acc = 0;
    });

    let last = performance.now(), acc = 0, fpsT = 0, fpsN = 0;
    function frame(now) {
      const tStart = performance.now();
      let dt = (now - last) / 1000; last = now;
      if (!(dt >= 0)) dt = 0;
      dt = Math.min(dt, MAX_FRAME);
      acc += dt;
      let steps = 0;
      const inp = app.input.sample();
      while (acc >= STEP) { app.world.step(STEP, inp); acc -= STEP; steps++; }
      app.stats.steps = steps;
      fpsT += dt; fpsN++;
      if (fpsT >= 0.5) { app.stats.fps = fpsN / fpsT; fpsT = 0; fpsN = 0; }

      const ev = app.world.events;
      app.audio.simT = app.world.time;
      app.audio.update(app.world, ev);
      ev.length = 0;

      app.render.update(dt, acc / STEP);
      const I = app.input;
      const joy = I.joyActive ? { cx: I.cx, cy: I.cy, px: I.px, py: I.py, R: cfg.joyRadius, dead: cfg.joyDead, thr: inp.throttle } : null;
      app.render.draw(acc / STEP, { joy });
      app.ui.update(dt, app.world, app.stats);
      app.stats.frames++;
      // время работы кадра в JS (без работы видеочипа) — для отладки
      const ms = performance.now() - tStart;
      app.stats.cpuMs = app.stats.cpuMs === undefined ? ms : app.stats.cpuMs + (ms - app.stats.cpuMs) * 0.05;
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    G.DRAPP = app; // для тестов и отладки
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})(typeof window !== 'undefined' ? window : globalThis);