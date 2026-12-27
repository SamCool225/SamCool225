// Силовая установка: двигатель (кривая момента, холостой ход, ограничитель,
// нагрузка), сцепление и автоматическая коробка. Наддув — в boost.js.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {});
  const { clamp, lerp } = DR.util;
  const RPM = 60 / (2 * Math.PI); // рад/с → об/мин

  // Кривая момента атмосферного мотора по доле красной зоны.
  const CURVE = [[0, 0.5], [0.13, 0.62], [0.3, 0.82], [0.5, 0.97], [0.62, 1.0], [0.78, 0.96], [0.92, 0.86], [1.0, 0.78], [1.1, 0.6]];
  const RB26=[[0,.38],[.12,.54],[.3,.71],[.48,.93],[.58,1],[.73,.98],[.87,.91],[1,.79],[1.1,.60]];
  // LT1. Учитываем вычитаемые ниже потери, пик тяги около 4400 об/мин.
  const LT1=[[0,.47],[.125,.62],[.26,.80],[.41,.91],[.56,.975],[.71,1.034],[.83,1.008],[.968,.917],[1,.89],[1.1,.755]];
  // 1.6: ровная середина и живой верх. 13B: слабый низ и длинная полка до отсечки.
  const I16=[[0,.46],[.13,.60],[.3,.79],[.48,.93],[.66,1],[.82,.985],[.93,.93],[1,.86],[1.1,.66]];
  const R13B=[[0,.36],[.12,.50],[.3,.70],[.5,.89],[.68,.99],[.82,1],[.93,.95],[1,.89],[1.1,.70]];
  const HEMI=[[0,.56],[.12,.72],[.29,.86],[.47,.96],[.65,1],[.78,.97],[.9,.90],[1,.83],[1.1,.66]];
  function curve(f,shape=CURVE) {
    if (f <= 0) return shape[0][1];
    for (let i = 1; i < shape.length; i++) {
      if (f <= shape[i][0]) {
        const [x0, y0] = shape[i - 1], [x1, y1] = shape[i];
        return lerp(y0, y1, (f - x0) / (x1 - x0));
      }
    }
    return shape[shape.length - 1][1];
  }

  const SHAPES={skyline:RB26,hellcat:HEMI,camaro:LT1,i16:I16,rx7:R13B};

  class Powertrain {
    constructor() { this.boost = new DR.Boost(); this.reset(); }

    reset() {
      this.rpm = 900;
      this.gear = 1;
      this.lastUpshiftRpm = 0;
      this.mode = 'engaged';   // engaged | shift | neutral
      this.shiftT = 0;
      this.shiftDir = 0;
      this.syncT = 0;          // плавное схождение оборотов после переключения
      this.cooldown = 0;
      this.cut = false;        // ограничитель
      this.cutCount = 0;
      this.throttle = 0;       // запрос газа
      this.thrEff = 0;         // фактическое открытие (с холостым ходом и отсечкой)
      this.plate = 0;          // положение дроссельной заслонки
      this.load = 0;
      this.torque = 0;         // момент на коленвале, Н·м
      this.clutchT = 0;        // момент через сцепление, Н·м
      this.locked = false;
      this.limiterHold = 0;
      this.boost.reset();
      this.events = this.boost.events;
    }

    ratio(cfg) { return this.gear > 0 ? cfg.gears[this.gear - 1] * cfg.finalDrive : 0; }

    engineTorque(rpm, thr, cfg) {
      const f = rpm / cfg.redlineRpm;
      const tpk = cfg.peakTorque * cfg.power;
      const shape=SHAPES[cfg.engine]||CURVE;
      // thrExp: свечи делают отклик на неполный газ острее
      let drive = Math.pow(thr,cfg.thrExp||.6)*curve(f,shape)*tpk*this.boost.torqueMult(cfg);
      // тюнинг: прибавка к тяге по форме деталей, коэффициент подобран на стенде (DR.buildTune)
      if (this.tune) drive *= 1 + this.tune.k * this.tune.shape(f);
      const fric = tpk * cfg.engineFriction * (0.35 + 0.65 * clamp(f, 0, 1.2)) * (1 - 0.7 * thr);
      return drive - fric - this.boost.parasitic;
    }

    // Шаг 1: момент к колёсам при текущем состоянии.
    // wheelSurf — скорость поверхности ведущих колёс, м/с.
    pre(dt, thr, neutralReq, wheelSurf, cfg) {
      this.throttle = thr;
      if (this.cooldown > 0) this.cooldown -= dt;
      if (neutralReq && this.mode !== 'neutral') { this.mode = 'neutral'; this.shiftT = 0; }
      if (!neutralReq && this.mode === 'neutral') { this.mode = 'engaged'; this.syncT = 0.12; this._pickGear(Math.max(0, wheelSurf), cfg); }

      // ограничитель с гистерезисом
      if (this.rpm > cfg.limiterRpm || (cfg.engine!=='v8' && this.rpm===cfg.limiterRpm)) { if (!this.cut) this.cutCount++; this.cut = true; }
      else if (this.rpm < cfg.limiterRpm - 180) this.cut = false;

      let t = this.mode === 'shift' ? 0 : thr;
      if (this.cut) t = 0;
      // регулятор холостого хода
      const idleValve = clamp((cfg.idleRpm - this.rpm) / 400 * 0.25 + 0.03, 0, 0.3);
      this.thrEff = Math.max(t, idleValve * (this.cut ? 0 : 1));
      // дроссель: отсечка ограничителя его не закрывает, переключение — закрывает
      this.plate = Math.max(this.mode === 'shift' ? 0 : thr, idleValve);

      const ratio = this.ratio(cfg);
      const drivelineRpm = Math.max(0, wheelSurf) / cfg.wheelRadius * ratio * RPM;
      this.drivelineRpm = drivelineRpm;
      // Выходной вал не перескакивает на другие обороты в момент смены передачи.
      this.outputHz = Math.max(0,wheelSurf)*cfg.finalDrive/(2*Math.PI*cfg.wheelRadius);
      const Te = this.engineTorque(this.rpm, this.thrEff, cfg);
      this.torque = Te;

      this.locked = false;
      this.clutchT = 0;
      if (this.mode === 'engaged') {
        if (drivelineRpm >= cfg.idleRpm * 1.02 || (thr < 0.05 && drivelineRpm > cfg.idleRpm * 0.8)) {
          this.locked = true;
          this.clutchT = Te;
        } else if (thr > 0.02) {
          // старт с пробуксовкой сцепления: мотор держится около оборотов старта
          const target = lerp(cfg.idleRpm * 1.3, cfg.launchRpm, clamp(thr * 1.2, 0, 1));
          const avail = this.engineTorque(this.rpm, this.thrEff, cfg) + cfg.peakTorque * cfg.power * cfg.engineFriction;
          const k = clamp((this.rpm - cfg.idleRpm * 0.9) / (target - cfg.idleRpm * 0.9), 0, 1.3);
          this.clutchT = Math.max(0, avail * k);
        }
      }
      // нагрузка: доля работы мотора относительно максимума
      // на нейтрали и в разрыве потока нагрузка меньше: воздух идёт по
      // положению дросселя, но мотор почти не совершает работы
      const loadRaw = this.mode === 'neutral' || this.mode === 'shift'
        ? this.plate * 0.55
        : this.thrEff * (this.locked ? 1 : 0.8);
      this.load += (loadRaw - this.load) * (1 - Math.exp(-dt / 0.05));

      const driveF = this.clutchT * ratio * cfg.driveEff / cfg.wheelRadius;
      const meq = cfg.engineInertia * (cfg.inertiaK||1) * ratio * ratio / (cfg.wheelRadius * cfg.wheelRadius);
      return { driveF, meq, locked: this.locked };
    }

    // Шаг 2: обновить обороты после интегрирования машины.
    post(dt, wheelSurf, sliding, cfg) {
      const ratio = this.ratio(cfg);
      const dl = Math.max(0, wheelSurf) / cfg.wheelRadius * ratio * RPM;
      if (this.locked && this.mode === 'engaged') {
        if (this.syncT > 0) { this.syncT -= dt; this.rpm += (dl - this.rpm) * clamp(dt / Math.max(this.syncT, dt), 0, 1) * 0.9; }
        else this.rpm = dl;
      } else {
        // свободный мотор: момент минус сцепление разгоняет маховик
        const Tnet = this.torque - this.clutchT;
        this.rpm += Tnet / (cfg.engineInertia * (cfg.inertiaK||1)) * dt * RPM;
      }
      this.rpm = clamp(this.rpm, 300, cfg.limiterRpm + (cfg.engine==='v8' ? 600 : 0));

      // автоматическая коробка
      if (this.mode === 'shift') {
        this.shiftT -= dt;
        if (this.shiftT <= 0) { this.mode = 'engaged'; this.syncT = 0.08; }
      } else if (this.mode === 'engaged' && this.locked && this.cooldown <= 0) {
        const red = cfg.redlineRpm;
        const n = cfg.gears.length;
        if (this.rpm > cfg.limiterRpm - 50) this.limiterHold += dt; else this.limiterHold = 0;
        const gas = clamp(this.throttle, 0, 1);
        let upAt = red * lerp(.42, cfg.upshiftFrac, Math.pow(gas, 1.5));
        if (cfg.engine!=='v8') {
          // Последние проценты хода сенсорного джойстика считаем полным газом.
          // Для любого выставленного предела оставляем запас до отсечки.
          const t = clamp((gas - .70) / .24, 0, 1);
          upAt = lerp(upAt, cfg.limiterRpm - 60, t*t*(3-2*t));
          if (cfg.engine==='race13') {
            // Не теряем верх диапазона из-за раннего переключения автомата.
            upAt = t>=1 ? cfg.limiterRpm : upAt+60*t*t*(3-2*t);
          }
        }
        // После смены ступени обороты должны остаться выше порога обратного переключения.
        if(n!==6 && this.gear<n){
          const floor=(gas>.85 ? .55:cfg.downshiftFrac)+.028;
          upAt=Math.max(upAt,Math.min(cfg.limiterRpm-60,red*floor*cfg.gears[this.gear-1]/cfg.gears[this.gear]));
        }
        const wantUp = this.gear < n && (
          ((this.rpm > upAt || (cfg.engine==='race13' && this.rpm>=cfg.limiterRpm)) && gas > .05 && !sliding) || this.limiterHold > .35);
        let wantDown = false;
        if (this.gear > 1) {
          const lowerRpm = this.rpm * cfg.gears[this.gear - 2] / cfg.gears[this.gear - 1];
          wantDown = (this.rpm < red * cfg.downshiftFrac && lowerRpm < red * 0.82) ||
            (this.throttle > 0.85 && this.rpm < red * 0.55 && lowerRpm < red * 0.78);
        }
        if (wantUp) this._shift(+1, cfg);
        else if (wantDown) this._shift(-1, cfg);
      }
    }

    _shift(dir, cfg) {
      this.shiftDir=dir;
      if (dir > 0) this.lastUpshiftRpm = Math.round(this.rpm);
      this.gear += dir;
      this.mode = 'shift';
      this.shiftT = cfg.shiftTime * (cfg.handling==="arcade" ? .55 : 1) * (dir < 0 ? 0.7 : 1);
      this.cooldown = cfg.gears.length>6 ? this.shiftT+.20 : cfg.shiftTime+.45;
      this.limiterHold = 0;
      this.events.push({ type: 'shift', dir, gear: this.gear, t: this.boost.t });
    }

    remesh(car,cfg) {
      // Не сбрасываем скорость, направление, нейтраль или состояние турбины.
      const surface=(cfg.handling==='arcade' ? Math.max(car.u,car.speed*.89) : car.u)+car.slipVel;
      const output=Math.max(0,surface)*cfg.finalDrive*RPM/cfg.wheelRadius;
      const target=clamp(this.rpm,cfg.idleRpm,cfg.limiterRpm*.94);
      let best=Infinity,gear=1;
      for(let i=0;i<cfg.gears.length;i++){
        const r=output*cfg.gears[i];
        const score=Math.abs(r-target)+4*Math.max(0,r-cfg.limiterRpm);
        if(score<best){best=score;gear=i+1;}
      }
      this.gear=gear;
      if(this.mode==='shift') this.mode='engaged';
      this.shiftT=this.shiftDir=this.limiterHold=this.lastUpshiftRpm=0;
      this.syncT=.10; this.cooldown=.1; this.cut=false;
      this.drivelineRpm=output*cfg.gears[gear-1];
    }

    _pickGear(v, cfg) {
      let g = 1;
      for (let i = 1; i <= cfg.gears.length; i++) {
        const r = v / cfg.wheelRadius * cfg.gears[i - 1] * cfg.finalDrive * RPM;
        if (r > cfg.redlineRpm * 0.45) g = i;
      }
      this.gear = g;
    }
  }

  DR.Powertrain = Powertrain;
  DR.torqueCurve = curve;
})(typeof window !== 'undefined' ? window : globalThis);
