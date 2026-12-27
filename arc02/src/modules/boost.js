// Модель наддува: одно состояние, которое читают тяга, приборы и звук.
// rotor    — относительные обороты вала турбины / привода нагнетателя (0..~1.1)
// pressure — относительное давление наддува (0..1 от максимума детали)
// bar      — показание, бар = pressure * maxBar текущей детали
// Флаттер (помпаж компрессора) и клапан сброса моделируются раздельно.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {});
  const { clamp } = DR.util;

  const WINDOW = 0.08;     // с, окно анализа сброса газа
  const CLOSED = 0.15;     // газ ниже этого считаем закрытым
  const REGAS = 0.165;      // газ выше этого отменяет серию импульсов
  const TWIN = [.45, 1.22, .25, .32]; // заводская пара турбин

  // Раскладка турбин: комплект из гаража задаёт её явно, иначе — заводская.
  DR.isTwin = cfg => cfg.turboLayout ? cfg.turboLayout==='twin' : cfg.engine==='skyline' || cfg.engine==='rx7';
  // Объёмный нагнетатель: заводской Hellcat и комплекты из гаража.
  DR.isRoots = cfg => cfg.engine==='hellcat' || cfg.scRoots===true;
  DR.maxBar = cfg => cfg.boostType==='na' ? 0
    : cfg.boostType==='sc' ? (DR.isRoots(cfg) ? 1 : cfg.scMaxBoostBar) * clamp(cfg.maxBoostBar,.3,cfg.scRoots ? 3 : 2)
    : cfg.maxBoostBar;

  class Boost {
    constructor() { this.reset(); }

    reset() {
      this.rotor = 0.08;
      this.pressure = 0;
      this.bar = 0;
      this.maxBar = 0;
      this.wastegate = 0;   // 0..1 открытие перепуска выхлопа
      this.bov = 0;         // 0..1 открытие клапана сброса (огибающая для звука)
      this.surge = { active: false, next: 0, n: 0, sharp: 0, seed: 1 };
      this.hist = [];       // [t, throttle] за последние WINDOW секунд
      this.t = 0;
      this.events = [];     // события для звука и тестов
      this.parasitic = 0;   // Н·м, затраты на привод нагнетателя
      this.pulseCount = 0; this.lastThr = 0; this.tail = false;
    }

    torqueMult(cfg) { return 1 + this.bar * cfg.boostTorqueGain; }

    // dt — фиксированный шаг; thr — газ после ограничителя (0..1);
    // rpm — обороты мотора; load — нагрузка 0..1; cfg — настройки.
    update(dt, thr, rpm, load, cfg) {
      this.t += dt;
      const type = cfg.boostType;
      const rpmF = clamp(rpm / cfg.redlineRpm, 0, 1.1);
      if (this.tail && (type !== 'turbo' || (thr > REGAS && thr>this.lastThr))) {
        this._cancel(); this.bov=0;
      }
      this.lastThr=thr;

      // история газа по времени симуляции, а не по событиям сенсора
      const h = this.hist;
      h.push(this.t, thr);
      while (h.length > 2 && h[0] < this.t - WINDOW) h.splice(0, 2);

      if (type === 'na') {
        this.rotor = 0; this.pressure = 0; this.bar = 0; this.maxBar = 0;
        this.wastegate = 0; this.bov = 0; this.parasitic = 0;
        if (this.surge.active) this._cancel();
        return;
      }

      if (type === 'sc') {
        // механический нагнетатель: ротор жёстко связан с коленвалом
        this.maxBar = DR.maxBar(cfg);
        const target = rpmF;
        this.rotor += (target - this.rotor) * (1 - Math.exp(-dt / 0.03));
        const open = thr > CLOSED ? 0.25 + 0.75 * thr : 0.0;   // байпас открыт на закрытом газу
        const fill=DR.isRoots(cfg) ? .22+.78*(1-Math.exp(-3.8*this.rotor)) : Math.pow(this.rotor,1.15);
        const pt = clamp(fill * open, 0, 1);
        const tau = pt > this.pressure ? 0.04 : 0.06;
        this.pressure += (pt - this.pressure) * (1 - Math.exp(-dt / tau));
        this.bar = this.pressure * this.maxBar;
        this.parasitic = cfg.scParasitic * cfg.peakTorque * cfg.power * this.rotor * this.rotor * (0.4 + 0.6 * open);
        this.wastegate = 0; this.bov = 0;
        if (this.surge.active) this._cancel();
        return;
      }

      // --- турбина ---
      this.parasitic = 0;
      this.maxBar = cfg.maxBoostBar;
      const inertia = cfg.turboBaseInertia * cfg.turboInertia;
      // энергия выхлопа растёт с оборотами и нагрузкой
      const exhaust = rpmF * (0.06 + 0.94 * load);
      const surging = this.surge.active;
      const drag = cfg.turboDrag * (surging ? 1.9 : 1);
      // spoolMap комплекта: [на низах, прибавка, порог, ширина] по доле красной зоны
      const map=cfg.spoolMap || (DR.isTwin(cfg) ? TWIN : null);
      const spool=map ? map[0]+map[1]*clamp((rpmF-map[2])/map[3],0,1) : 1;
      const drive=cfg.turboSpool*exhaust*spool*(1-.85*this.wastegate);
      this.rotor += (drive - drag * this.rotor * this.rotor - 0.01) / inertia * dt;
      this.rotor = clamp(this.rotor, 0, 1.2);

      const open = thr > CLOSED;
      let target = open ? clamp(this.rotor * this.rotor * 1.12 - 0.04, 0, 1.25) * (0.35 + 0.65 * thr) : 0;
      // перепуск выхлопа держит давление на уровне максимума
      const over = target - 1;
      const wgTarget = clamp(over * 4, 0, 1);
      this.wastegate += (wgTarget - this.wastegate) * (1 - Math.exp(-dt / 0.05));
      target = Math.min(target, 1 + Math.max(0, over) * 0.06);

      let tau;
      if (open) tau = target > this.pressure ? 0.07 : 0.12;
      else {
        const p = cfg.bovProfile;
        if (p === 'flutter') tau = cfg.surgeDropTau;
        else if (p === 'combo') tau = (cfg.surgeDropTau + cfg.bovDropTau) * 0.6;
        else tau = cfg.bovDropTau * (p === 'soft' ? 1.6 : 1);
      }
      this.pressure += (target - this.pressure) * (1 - Math.exp(-dt / tau));
      this.pressure = clamp(this.pressure, 0, 1.1);
      this.bar = this.pressure * this.maxBar;
      this.bov *= Math.exp(-dt / (cfg.bovProfile === 'soft' ? 0.35 : 0.12));

      // --- анализ сброса за окно ---
      let tmax = thr, tAtMax = this.t;
      for (let i = 0; i < h.length; i += 2) if (h[i + 1] > tmax) { tmax = h[i + 1]; tAtMax = h[i]; }
      const drop = tmax - thr;
      if (!this.surge.active && thr < CLOSED && drop > 0.45 && this.pressure > 0.082) {
        const rate = drop / Math.max(this.t - tAtMax, 0.008);
        const sharp = clamp(rate / 12, 0.3, 1);
        this._lift(sharp, cfg);
        h.length = 0; h.push(this.t, thr);   // один сброс — одно событие
      }

      // --- серия импульсов помпажа ---
      const s = this.surge;
      if (s.active) {
        if (thr > REGAS) this._cancel();
        else if (this.pressure < 0.060 || this.rotor < 0.15 || s.n >= 14) { s.active = false; this.events.push({ type: 'surgeEnd', t: this.t }); }
        else {
          s.next -= dt;
          if (s.next <= 0) {
            // Одна нисходящая фраза. Первый выдох длиннее, затем быстрая
            // очередь, к концу которой воздушные толчки расходятся.
            const n = s.n++;
            const p = clamp(this.pressure, 0, 1);
            const strength = clamp(this.bar, 0, 1.4);
            const amp = Math.pow(strength, .62) * (.64 + .36*s.sharp);
            const pitch = (.79 + .22*this.rotor + .09*p) * (.984 + .032*this._rand());
            const idx = Math.min(n, 6);
            this.events.push({ type:'pulse', t:this.t, idx, amp, pitch, n });
            this.pulseCount++;
            const spacing = n === 0 ? .143 - .041*p
              : .078 + .014*(n-1) + .038*(1 - Math.min(1,p*2));
            s.next += spacing * (.944 + .112*this._rand());
          }
        }
      }
    }

    _lift(sharp, cfg) {
      this.tail=true;
      const p = cfg.bovProfile;
      const flutter = p === 'flutter' || p === 'combo';
      const bovKind = p === 'soft' ? 'soft' : p === 'sharp' ? 'sharp' : p === 'combo' ? 'sharp' : null;
      this.events.push({ type: 'lift', t: this.t, pressure: this.pressure, rotor: this.rotor, sharp });
      if (bovKind) {
        this.bov = 1;
        this.events.push({ type: 'bov', t: this.t, kind: bovKind, amp: clamp(this.pressure, 0, 1) * (p === 'combo' ? 0.6 : 1), sharp });
      }
      if (flutter) {
        const s = this.surge;
        s.active = true; s.n = 0; s.sharp = sharp; s.next = 0;
      }
    }

    _cancel() {
      this.surge.active = false; this.tail=false;
      this.events.push({ type: 'cancel', t: this.t });
    }

    _rand() { // детерминированный генератор для микровариаций ритма и высоты
      let x = this.surge.seed | 0; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.surge.seed = x;
      return ((x >>> 0) % 10000) / 10000;
    }
  }

  DR.Boost = Boost;
})(typeof window !== 'undefined' ? window : globalThis);
