// Полигон и мир: разметка, конусы, ограждения, столкновения, шаг симуляции.
// Мир ничего не знает о звуке и рендере: они только читают состояние и события.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {});
  const { clamp } = DR.util;

  // Размер площадки, м. Ось x вправо, y вниз (как экран).
  const LOT = { x0: -160, y0: -330, x1: 160, y1: 90 };
  const SPAWN = { x: 0, y: 40, h: -Math.PI / 2 };

  function buildTrack() {
    const t = { lot: LOT, spawn: SPAWN, lines: [], dashes: [], circles: [], texts: [], cones: [], zones: [] };
    // прямая для разгона вдоль x = -110 от y = 60 до y = -300
    const sx = -70;
    t.lines.push([sx - 7, 70, sx - 7, -310], [sx + 7, 70, sx + 7, -310]);
    t.lines.push([sx - 7, 55, sx + 7, 55]); // старт
    for (let d = 100; d <= 300; d += 100) {
      const y = 55 - d;
      t.lines.push([sx - 7, y, sx + 7, y]);
      t.texts.push([sx + 10, y, d + ' м']);
    }
    for (let y = 50; y > -305; y -= 12) t.dashes.push([sx, y, sx, y - 6]);
    t.texts.push([sx, 64, 'СТАРТ']);
    // восьмёрка: две окружности R=16 м, касаются в точке (0,-120)
    const R = 15, EY = -45;
    t.circles.push([0, EY - R, R, 'eight'], [0, EY + R, R, 'eight']);
    t.circles.push([0, EY - R, 1.2, 'dot'], [0, EY + R, 1.2, 'dot']);
    t.texts.push([22, EY, '8']);
    // перекладка: линия конусов через 14 м
    for (let i = 0; i < 9; i++) t.cones.push({ x: 48, y: 30 - i * 14 });
    t.texts.push([48, 42, 'ПЕРЕКЛАДКА']);
    // два широких поворота: дуга-дорога в верхней части, ширина 16 м
    const roads = [];
    roads.push({ cx: 60, cy: -235, r: 55, a0: Math.PI, a1: Math.PI * 2 });
    roads.push({ cx: -20, cy: -235, r: 25, a0: 0, a1: Math.PI });
    t.roads = roads;
    // конусы по внутренней кромке поворотов
    for (const rd of roads) {
      for (let k = 0; k <= 6; k++) {
        const a = rd.a0 + (rd.a1 - rd.a0) * k / 6;
        t.cones.push({ x: rd.cx + Math.cos(a) * (rd.r - 9), y: rd.cy + Math.sin(a) * (rd.r - 9) });
      }
    }
    // площадка «звуковой стенд» — просто зона, где удобно стоять и газовать
    t.zones.push({ x: -28, y: 50, w: 20, h: 14, label: 'СТОЯНКА' });
    for (const c of t.cones) { c.x0 = c.x; c.y0 = c.y; c.vx = 0; c.vy = 0; c.a = 0; c.va = 0; c.down = false; }
    return t;
  }

  class World {
    constructor(cfg) {
      this.cfg = cfg;
      this.track = buildTrack();
      this.car = new DR.Car(cfg);
      this.time = 0;
      this.events = this.car.pt.events; // общий поток событий
      this.tmpCorners = [];
      this.resetCar();
    }

    resetCar(at) {
      const s = at || this.track.spawn;
      this.car.reset(s.x, s.y, s.h);
      this.resetExhaust();
      this.events = this.car.pt.events;
      this.car.boost.t = this.time;
      for (const c of this.track.cones) { c.x = c.x0; c.y = c.y0; c.vx = c.vy = 0; c.a = 0; c.va = 0; c.down = false; }
      this.car.px = undefined;
      this.events.push({ type: 'reset', t: this.time });
    }

    resetExhaust() {
      this.car.flare=null;
      this.ex={armed:false,hot:0,last:-1,peak:0,wait:0,burst:[],cutAt:0,cuts:0,key:this.cfg.engine};
    }
    _exhaust(dt) {
      const p=this.car.pt, c=this.cfg, t=this.time;
      if(this.ex.key!==c.engine)this.resetExhaust();
      const e=this.ex, f=clamp((p.rpm-c.idleRpm)/(c.limiterRpm-c.idleRpm),0,1);
      const gas=p.throttle, drive=p.mode!=='shift', turbo=c.boostType==='turbo';
      if(this.car.flare && t-this.car.flare.t>this.car.flare.life)this.car.flare=null;
      e.hot+=(gas*f-e.hot)*(1-Math.exp(-dt*(gas>.4?4.3:1.8)));
      // Отслеживаем весь сброс на шаге физики. Порог пересекается даже при высоком FPS.
      if(gas>.32) e.burst.length=0;
      if(gas>.55 && drive && f>.25){
        e.armed=true; e.last=t; e.peak=Math.max(gas,e.peak);
      }
      if(e.armed && (t-e.last>.28 || f<.2)){ e.armed=false;e.peak=0; }
      if(e.armed && gas<.16 && drive){
        const sharp=clamp(1-(t-e.last)/.27,0,1);
        const energy=clamp(.43*f+.29*e.hot+.19*sharp+.09*e.peak+(turbo ? .055 : 0),0,1);
        if(f>.29 && p.rpm>2300 && t>=e.wait){
          const delay=.022+Math.random()*.036;
          e.burst.push({due:t+delay,a:energy});
          if(energy>.68 && Math.random()<.82) e.burst.push({due:t+delay+.093+Math.random()*.080,a:energy*(.49+Math.random()*.30)});
          if(energy>.86 && Math.random()<.46) e.burst.push({due:t+delay+.228+Math.random()*.078,a:energy*(.36+Math.random()*.28)});
          e.wait=t+.23;
        }
        e.armed=false;e.peak=0;
      }
      let a=0,limit=false;
      if(e.burst.length && t>=e.burst[0].due)a=e.burst.shift().a;
      if(p.cutCount!==e.cuts){
        e.cuts=p.cutCount;
        if(!a && gas>.8 && f>.86 && drive && t>e.cutAt){
          e.cutAt=t+.22+Math.random()*.40; a=.25+Math.random()*.26;limit=true;
        }
      }
      if(!a)return;
      const right=Math.random()<.5, pair=a>.66 && Math.random()<.67;
      const side=.43+Math.random()*.32;
      const shot={type:'afterfire', t, a, limit, index:Math.floor(Math.random()*5),
        left:right?(pair?side:0):1, right:right?1:(pair?side:0),
        life:.077+a*.07+Math.random()*.038, reach:.46+Math.random()*.63,
        blue:turbo?Math.random()<.53:Math.random()<.24, seed:Math.random()*6.28};
      this.car.flare=shot;
      this.events.push(shot);
    }

    // Общая часть шага для полигона и режимов: руль двух зон, машина, хлопки выхлопа.
    _drive(dt, inp) {
      const car = this.car;
      // В режиме двух зон поворот задаётся относительно текущего курса машины.
      if(inp.turn!==undefined && inp.hasDir){
        const course=car.speed>.6 && car.u>0 ? Math.atan2(car.vy,car.vx) : car.h;
        const aim=course+inp.turn*.86;
        inp.dirX=Math.cos(aim);inp.dirY=Math.sin(aim);
      }
      // поза до шага — для сглаживания отрисовки между шагами физики
      car.px = car.x; car.py = car.y; car.ph = car.h; car.pst = car.steer;
      car.step(dt, inp);
      this._exhaust(dt);
    }

    // У глухой стены нет отдельной педали заднего хода. Коротко сдаём назад
    // только при команде уйти от стены, затем возвращаем обычное руление.
    // (nx, ny) — направление от стены, нули — стены рядом нет.
    _unstick(dt, inp, nx, ny) {
      const car = this.car;
      const drive=inp.hasDir && inp.throttle>.08 && !inp.neutral;
      if(!drive)car.unstick=0;
      if(drive && car.speed<1.1 && !car.unstick && (nx||ny)
         && nx*Math.cos(car.h)+ny*Math.sin(car.h)<-.42
         && (inp.turn!==undefined || nx*inp.dirX+ny*inp.dirY>-.18)){
        car.unstick=.55;
        car.backX=nx/Math.hypot(nx,ny); car.backY=ny/Math.hypot(nx,ny);
      }
      if(car.unstick>0){
        car.unstick=Math.max(0,car.unstick-dt);
        const v=Math.min(4.7, (car.unstick+.005)*21,(.56-car.unstick)*30);
        car.vx=car.backX*v; car.vy=car.backY*v;
        car.r=0; car.arcTurn=0; car.h=DR.util.wrap(car.h);
        car.speed=v; car.beta=0; car.slipVel=0;
      }
    }

    step(dt, inp) {
      this.time += dt;
      // Режим подменяет границы и препятствия площадки, поток событий остаётся общим.
      if (this.arena) { this.arena.tick(dt, inp); this._trim(); return; }
      const car = this.car;
      this._drive(dt, inp);
      this._walls();
      if (this.cfg.handling === 'arcade') {
        const L=this.track.lot;
        let nx=0,ny=0;
        if(car.x>L.x1-2.52)nx=-1;else if(car.x<L.x0+2.52)nx=1;
        if(car.y>L.y1-2.52)ny=-1;else if(car.y<L.y0+2.52)ny=1;
        this._unstick(dt, inp, nx, ny);
      }
      this._cones(dt);
      this._trim();
    }
    _trim() { if (this.events.length > 400) this.events.splice(0, this.events.length - 400); }

    _walls() {
      const car = this.car, L = this.track.lot;
      const p = car.corners(this.tmpCorners);
      let hit = 0;
      for (let i = 0; i < p.length; i += 2) {
        const x = p[i], y = p[i + 1];
        let nx = 0, ny = 0, pen = 0;
        if (x < L.x0) { nx = 1; pen = L.x0 - x; }
        else if (x > L.x1) { nx = -1; pen = x - L.x1; }
        if (y < L.y0) { ny = 1; pen = Math.max(pen, L.y0 - y); }
        else if (y > L.y1) { ny = -1; pen = Math.max(pen, y - L.y1); }
        if (pen > 0) {
          const n = Math.hypot(nx, ny); nx /= n; ny /= n;
          car.x += nx * pen; car.y += ny * pen;
          hit = Math.max(hit, car.impulse(x, y, nx, ny, 0.25, 0.5));
        }
      }
      if (hit > 1.2) this.events.push({ type: 'impact', t: this.time, v: hit, kind: 'wall' });
    }

    _cones(dt) {
      const car = this.car;
      const c = Math.cos(car.h), s = Math.sin(car.h);
      for (const k of this.track.cones) {
        // локальные координаты конуса относительно машины
        const dx = k.x - car.x, dy = k.y - car.y;
        if (dx * dx + dy * dy < 16) {
          const lx = dx * c + dy * s, ly = -dx * s + dy * c;
          const hx = 2.2 + 0.25, hy = 0.92 + 0.25;
          if (Math.abs(lx) < hx && Math.abs(ly) < hy) {
            // вытолкнуть по ближайшей стороне
            const px = hx - Math.abs(lx), py = hy - Math.abs(ly);
            let nlx = 0, nly = 0;
            if (px < py) nlx = Math.sign(lx); else nly = Math.sign(ly);
            const nx = nlx * c - nly * s, ny = nlx * s + nly * c;
            const push = (px < py ? px : py) + 0.02;
            k.x += nx * push; k.y += ny * push;
            const vrx = k.vx - (car.vx - car.r * dy), vry = k.vy - (car.vy + car.r * dx);
            const vn = vrx * nx + vry * ny;
            if (vn < 0) {
              k.vx -= vn * nx * 1.6; k.vy -= vn * ny * 1.6;
              k.va += (lx * ly > 0 ? 1 : -1) * Math.min(20, -vn * 3);
              if (-vn > 2) k.down = true;
              car.vx *= 0.998; car.vy *= 0.998;
              if (-vn > 1) this.events.push({ type: 'impact', t: this.time, v: -vn * 0.25, kind: 'cone' });
            }
          }
        }
        if (k.vx || k.vy || k.va) {
          k.x += k.vx * dt; k.y += k.vy * dt; k.a += k.va * dt;
          const f = Math.exp(-(k.down ? 2.2 : 3.5) * dt);
          k.vx *= f; k.vy *= f; k.va *= Math.exp(-3 * dt);
          if (Math.abs(k.vx) + Math.abs(k.vy) < 0.02) { k.vx = 0; k.vy = 0; }
          if (Math.abs(k.va) < 0.05) k.va = 0;
          const L = this.track.lot;
          k.x = clamp(k.x, L.x0 + 0.3, L.x1 - 0.3); k.y = clamp(k.y, L.y0 + 0.3, L.y1 - 0.3);
        }
      }
    }
  }

  DR.World = World;
  DR.buildTrack = buildTrack;
})(typeof window !== 'undefined' ? window : globalThis);
