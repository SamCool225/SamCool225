// Главный цикл: физика с фиксированным шагом, отрисовка через requestAnimationFrame.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {});
  const STEP = 1 / 120;
  const MAX_FRAME = 0.1;

  function start() {
    const cfg = DR.loadSettings(); let linked = false; // linked — открыто по ссылке на мотор или коробку
    // Прямая ссылка выбирает гоночный пресет при первом открытии.
    const preset=G.location.hash==='#13k'?'13k':new URLSearchParams(G.location.search).get('motor');
    if (['13k','skyline','hellcat','camaro','i16','rx7'].includes(preset)) {
      linked = true;
      DR.chooseEngine(cfg,preset==='13k'?'race13':preset);
      if(preset==='13k') cfg.redlineRpm=12700;
      else cfg.boostType=(preset==='camaro'||preset==='i16')?'na':preset==='hellcat'?'sc':'turbo';
      DR.syncEngine(cfg);
      try {
        const url = new URL(G.location.href);
        url.searchParams.delete('motor');
        const tone=url.searchParams.get('scg');
        if(tone==='stw' || tone==='classic') {
          cfg.scgTone=tone;
          cfg.scg=true;
          if(cfg.gearVol===0) cfg.gearVol=.48;
          url.searchParams.delete('scg');
        }
        if (url.hash==='#13k') url.hash='';
        G.history.replaceState(null,'',url);
      } catch(e) {}
    }
    const custom=new URL(G.location.href);
    if(custom.searchParams.has('gears')||custom.searchParams.has('controls')){
      const count=Number(custom.searchParams.get('gears'));
      if(custom.searchParams.has('gears')) linked = true;
      if(Number.isInteger(count)&&count>=4&&count<=10) DR.setGears(cfg,count);
      const controls=custom.searchParams.get('controls');
      if(controls==='zones'||controls==='joy') cfg.controls=controls;
      custom.searchParams.delete('gears');custom.searchParams.delete('controls');
      try{G.history.replaceState(null,'',custom);}catch(e){}
    }
    const canvas = document.getElementById('game');
    const app = { cfg };
    app.world = new DR.World(cfg);
    app.input = new DR.Input(canvas, cfg);
    app.audio = new DR.Audio(cfg);
    app.render = new DR.Renderer(canvas, app.world, cfg);
    app.stats = { fps: 60, steps: 0, audio: 'ожидает касания', frames: 0 };

    let saveTimer = 0;
    app.settingsChanged = (key) => {
      if (app.career) app.career.settingsChanged(key); // первым: собирает итоговую настройку машины
      if(key==='controls'||key==='*'){
        app.input.reset();
        app.ui.pad.classList.remove('on');
      }
      if(key==='gearCount'){
        DR.setGears(cfg,cfg.gearCount);
        app.world.car.pt.remesh(app.world.car,cfg);
      }
      if (key==='redlineRpm') {DR.syncEngine(cfg); app.ui._refreshControls();}
      if(key==='engine'||key==='*'||key==='boostType'){
        const car=app.world.car, b=car.boost;
        b.reset(); b.t=app.world.time; car.pt.events=app.world.events=b.events;
        if(app.audio.ready) app.audio._killAll(.016);
      }
      if (key==='engine' || key==='*') {
        const pt=app.world.car.pt;
        const car=app.world.car;
        pt.mode='engaged';pt.shiftT=0;pt.cooldown=0;pt.load=0;pt.locked=false;pt.syncT=.1;
        if(car.speed<1){pt.rpm=cfg.idleRpm;pt.gear=1;}
        else {pt._pickGear(Math.max(car.u,0),cfg);pt.rpm=DR.util.clamp(pt.rpm,cfg.idleRpm,cfg.limiterRpm);}
        pt.cut=false; pt.limiterHold=0; pt.lastUpshiftRpm=0;
        if (app.audio.ready) app.stats.audio=DR.motorAudio(cfg);
      }
      if(key==='boostType' && app.audio.ready) app.stats.audio=DR.motorAudio(cfg);
      app.audio.applyVolumes();
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => app.career ? app.career.save() : DR.saveSettings(cfg), 300);
      if (key === 'boostType' || key === '*' || key === 'bovProfile') app.world.car.boost._cancel();
      if (key === 'handling' || key==='controls' || key==='*') { app.world.car.arcTurn = 0; app.world.car.unstick = 0; }
    };
    app.placeCar = at => { app.world.resetCar(at); app.render.clearSkids(); app.input.reset();
      Object.assign(app.render.cam,{x:app.world.car.x,y:app.world.car.y,init:false,surge:0,lastSpeed:0}); };
    // ручной сброс позиции прерывает испытание
    app.resetCar = () => { app.career.abort(); app.placeCar(); };
    app.ui = new DR.UI(document.getElementById('ui'), app);
    app.career = new DR.Career(document.getElementById('ui'), app, linked);
    app.ui._refreshControls(); app.ui.showCareer(app.career.mode === 'career');

    app.input.onGesture = () => {
      app.audio.unlock();
      app.ui.hideHint();
      if (app.audio.ready) app.stats.audio = app.audio.bank.source === 'embedded' ? DR.motorAudio(cfg) : 'временный банк';
    };

    const onResize = () => { app.render.resize(); app.input.reset(); if (app.career.garage.active) { app.career.garage.gas(0); app.career.garage.layout(); } };
    G.addEventListener('resize', onResize);
    G.addEventListener('orientationchange', onResize);
    document.addEventListener('visibilitychange', () => {
      const hidden = document.hidden;
      app.input.reset();
      app.audio.setHidden(hidden);
      // пропущенные за время сна события не воспроизводим
      app.world.events.length = 0;
      if(hidden) {
        app.career.open('pause'); // срабатывает только во время заезда
        app.career.garage.gas(0); app.career.garage.stop(0);
        const b=app.world.car.boost;
        b.tail=false; b.surge.active=false; b.hist.length=0;
      }
      last = performance.now(); acc = fpsT = fpsN = 0;
    });

    let last = performance.now(), acc = 0, fpsT = 0, fpsN = 0;
    function frame(now) {
      const tStart = performance.now();
      let dt = (now - last) / 1000; last = now;
      if (!(dt >= 0)) dt = 0;
      const elapsed = dt;
      dt = Math.min(dt, MAX_FRAME);
      // В гараже полигон стоит: считаем только стенд и сцену.
      if (app.career.garage.active) {
        acc = fpsT = fpsN = 0; app.world.events.length = 0;
        app.career.garage.frame(dt); app.career.update(); app.stats.frames++;
        requestAnimationFrame(frame); return;
      }
      acc += dt;
      let steps = 0;
      const inp = app.career.filter(app.input.sample());
      if (app.career.paused) acc = 0;
      while (acc >= STEP) {
        app.world.step(STEP, inp); acc -= STEP; steps++;
        app.career.step(STEP);
        if (app.career.paused) { acc = 0; break; }
      }
      app.stats.steps = steps;
      fpsT += elapsed; fpsN++;
      if (fpsT >= .5) {
        app.stats.fps = fpsN / fpsT;
        app.render.tune(app.stats.fps, fpsT);
        fpsT = 0; fpsN = 0;
      }

      const ev = app.world.events;
      app.audio.simT = app.world.time;
      app.audio.update(app.world, ev);
      ev.length = 0;

      app.render.update(dt, acc / STEP);
      const I = app.input;
      const joy = I.joyActive ? { cx: I.cx, cy: I.cy, px: I.px, py: I.py, R: cfg.joyRadius, dead: cfg.joyDead, thr: inp.throttle } : null;
      app.render.draw(acc / STEP, { joy });
      app.ui.update(dt, app.world, app.stats);
      app.career.update();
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
