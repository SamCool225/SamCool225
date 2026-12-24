// Звук. Один AudioContext на всю игру, запускается первым жестом.
// Звук только читает состояние машины и события — на физику не влияет.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {});
  const { clamp } = DR.util;

  class Audio {
    constructor(cfg) {
      this.cfg = cfg;
      this.ctx = null;
      this.ready = false;
      this.active = [];       // активные одноразовые источники {src, g, kind, at}
      this.stats = { contexts: 0, pulses: 0, cancels: 0, bov: 0, maxActive: 0, cancelledPending: 0 };
      this.simT = 0;
    }

    // Вызывать только из обработчика жеста.
    unlock() {
      if (this.ctx) { if (this.ctx.state === 'suspended' && !this.hidden) this.ctx.resume(); return; }
      const AC = G.AudioContext || G.webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { this.ctx = new AC(); }
      this.stats.contexts++;
      this._build();
      if (this.ctx.state === "suspended") this.ctx.resume();
    }

    _build() {
      const ctx = this.ctx, cfg = this.cfg;
      this.bank = DR.SoundBank.create(ctx);
      const g = (v) => { const n = ctx.createGain(); n.gain.value = v; return n; };
      const filt = (type, f, q) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; if (q) n.Q.value = q; return n; };
      const loop = (buf, rate) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate || 1; return s; };

      // мастер и ограничитель пиков
      this.limiter = ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -8; this.limiter.knee.value = 4; this.limiter.ratio.value = 14;
      this.limiter.attack.value = 0.002; this.limiter.release.value = 0.12;
      this.master = g(0);
      this.master.connect(this.limiter); this.limiter.connect(ctx.destination);

      // двигатель: два слоя (под нагрузкой / сброс), общий фильтр
      this.engLP = filt('lowpass', 1200, 0.7);
      this.engBus = g(0.6);
      this.engLP.connect(this.engBus); this.engBus.connect(this.master);
      this.engOn = loop(this.bank.engineOn); this.engOnG = g(0);
      this.engOff = loop(this.bank.engineOff); this.engOffG = g(0);
      this.engOn.connect(this.engOnG); this.engOnG.connect(this.engLP);
      this.engOff.connect(this.engOffG); this.engOffG.connect(this.engLP);

      // турбина: свист и воздух микшируются независимо
      this.whistle = loop(this.bank.whistle);
      this.whHP = filt('highpass', 1400, 0.7);
      this.whPeak = filt('peaking', 3600, 1.2); this.whPeak.gain.value = .3;
      this.whG = g(0);
      this.whistle.connect(this.whHP); this.whHP.connect(this.whPeak); this.whPeak.connect(this.whG); this.whG.connect(this.master);
      this.air = loop(this.bank.air);
      this.airBP = filt('lowpass', 8600, 0.7);
      this.airG = g(0);
      this.air.connect(this.airBP); this.airBP.connect(this.airG); this.airG.connect(this.master);
      // перепуск выхлопа (wastegate) — отдельный шипящий слой
      this.wg = loop(this.bank.air, 1.3);
      this.wgHP = filt('highpass', 3000, 0.7);
      this.wgG = g(0);
      this.wg.connect(this.wgHP); this.wgHP.connect(this.wgG); this.wgG.connect(this.master);
      // механический нагнетатель: вой, связанный с оборотами привода
      this.sc = ctx.createOscillator(); this.sc.type = 'sawtooth';
      this.sc2 = ctx.createOscillator(); this.sc2.type = 'triangle';
      this.scBP = filt('bandpass', 2000, 3);
      this.scG = g(0);
      this.sc.connect(this.scBP); this.sc2.connect(this.scBP); this.scBP.connect(this.scG); this.scG.connect(this.master);
      // шины
      this.tire = loop(this.bank.tire);
      this.tireBP = filt('bandpass', 1100, 1.2);
      this.tireG = g(0);
      this.tire.connect(this.tireBP); this.tireBP.connect(this.tireG); this.tireG.connect(this.master);
      // шины: низкий шорох пробуксовки
      this.scrub = loop(this.bank.air, 0.5);
      this.scrubLP = filt('lowpass', 500, 0.7);
      this.scrubG = g(0);
      this.scrub.connect(this.scrubLP); this.scrubLP.connect(this.scrubG); this.scrubG.connect(this.master);

      // шины одноразовых событий
      this.flutterBus = g(1); this.flutterLP = filt('lowpass', 10500, 0.7);
      this.flutterBus.connect(this.flutterLP); this.flutterLP.connect(this.master);
      this.bovBus = g(1); this.bovBus.connect(this.master);
      this.fxBus = g(0.8); this.fxBus.connect(this.master);

      const t = ctx.currentTime + 0.02;
      for (const s of [this.engOn, this.engOff, this.whistle, this.air, this.wg, this.sc, this.sc2, this.tire, this.scrub]) s.start(t);
      this.ready = true;
      this.applyVolumes();
    }

    applyVolumes() {
      if (!this.ready) return;
      const c = this.cfg, now = this.ctx.currentTime;
      const v = c.muted ? 0 : c.masterVol;
      this.master.gain.setTargetAtTime(v, now, 0.03);
      this.flutterBus.gain.setTargetAtTime(c.flutterVol, now, 0.03);
      this.bovBus.gain.setTargetAtTime(c.bovVol, now, 0.03);
    }

    setHidden(h) {
      this.hidden = h;
      if (!this.ctx) return;
      if (h) {
        this._killAll(0.01);
        this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.01);
        try { this.ctx.suspend(); } catch (e) {}
      } else {
        try { this.ctx.resume(); } catch (e) {}
        this.applyVolumes();
      }
    }

    // Каждый кадр: непрерывные слои + события симуляции.
    update(world, events) {
      if (!this.ready || this.hidden) { return; }
      const ctx = this.ctx, now = ctx.currentTime, c = this.cfg;
      const car = world.car, pt = car.pt, b = car.boost;
      const set = (p, v, tau) => p.setTargetAtTime(v, now, tau || 0.025);
      const rpmF = clamp(pt.rpm / c.redlineRpm, 0, 1.15);
      const load = clamp(pt.load, 0, 1);
      const ev = c.engineVol;

      // --- двигатель ---
      const fire = pt.rpm / 60 * c.cylinders / 2;
      if(this.bank.motorSamples){
        const ratio=clamp((pt.rpm-1250)/2350,0,1);
        const blend=ratio*ratio*(3-2*ratio);
        const vol=(.37+.23*rpmF+.36*load)*ev*(pt.cut ? .48:1);
        set(this.engOn.playbackRate,clamp(fire/135,.27,2.5),.022);
        set(this.engOff.playbackRate,clamp(fire/62,.35,2.25),.022);
        set(this.engOnG.gain,vol*Math.sqrt(blend)*.83,.022);
        set(this.engOffG.gain,vol*Math.sqrt(1-blend)*.93,.025);
        set(this.engLP.frequency,670+load*1200+rpmF*670,.028);
      } else {
      const rate = clamp(fire / this.bank.engineFireHz, 0.2, 6);
      set(this.engOn.playbackRate, rate, 0.012); set(this.engOff.playbackRate, rate, 0.012);
      const loud = (0.32 + 0.68 * rpmF) * ev;
      const cutDip = pt.cut ? 0.35 : 1;
      set(this.engOnG.gain, loud * (0.15 + 0.85 * Math.pow(load, 0.7)) * 0.55 * cutDip, 0.02);
      set(this.engOffG.gain, loud * (1 - 0.65 * load) * 0.38, 0.03);
      set(this.engLP.frequency, 450 + 3800 * (0.35 * load + 0.65 * rpmF * (0.4 + 0.6 * load)), 0.03);

      }
      // --- турбина ---
      const type = c.boostType;
      const rotor = clamp(b.rotor, 0, 1.15);
      if (type === 'turbo') {
        if(this.bank.motorSamples){
          const gas=clamp(pt.plate,0,1), r=clamp(rotor,0,1);
          const mod=1+.004*Math.sin(17*now)+.003*Math.sin(8*now);
          set(this.whistle.playbackRate,(.365+.897*r)*mod,.017);
          set(this.whG.gain,c.whistleVol*r*(.13+.41*gas+.27*gas*Math.sin(r*Math.PI)),.026);
          set(this.air.playbackRate,.56+.6*r,.017);
          set(this.airBP.frequency,9300,.035);
          set(this.airG.gain,c.whistleVol*(.57*gas*(.3+.7*r)+.125*r*r),.023);
        } else {
        const f = c.whistleMinHz + (c.whistleMaxHz - c.whistleMinHz) * clamp(rotor, 0, 1.1);
        set(this.whistle.playbackRate, clamp(f / this.bank.whistleBaseHz, 0.1, 8), 0.02);
        const wv = c.whistleVol * 0.26 * rotor * rotor * (0.3 + 0.7 * clamp(b.pressure, 0, 1)) * (0.55 + 0.45 * load);
        set(this.whG.gain, wv, 0.03);
        set(this.airBP.frequency, 450 + 2600 * rotor, 0.04);
        set(this.airG.gain, c.whistleVol * 0.2 * rotor * (0.25 + 0.75 * clamp(b.pressure, 0, 1)), 0.04);
        }
        set(this.wgG.gain, c.whistleVol * 0.12 * b.wastegate * clamp(b.pressure, 0, 1), 0.04);
        set(this.scG.gain, 0, 0.05);
      } else if (type === 'sc') {
        const f = pt.rpm * 0.55;
        set(this.sc.frequency, f, 0.015); set(this.sc2.frequency, f * 2.01, 0.015);
        set(this.scBP.frequency, clamp(f * 1.6, 300, 9000), 0.02);
        set(this.scG.gain, c.whistleVol * 0.07 * Math.pow(rotor, 1.4) * (0.35 + 0.65 * clamp(pt.thrEff, 0, 1)), 0.03);
        set(this.whG.gain, 0, 0.05); set(this.airG.gain, c.whistleVol * 0.05 * rotor * b.pressure, 0.05); set(this.wgG.gain, 0, 0.05);
      } else {
        set(this.whG.gain, 0, 0.05); set(this.airG.gain, 0, 0.05); set(this.wgG.gain, 0, 0.05); set(this.scG.gain, 0, 0.05);
      }

      // --- шины ---
      const sk = Math.max(car.skidR, car.skidF * 0.7);
      const sp = clamp(car.speed / 8, 0, 1);
      set(this.tireG.gain, c.tireVol * 0.32 * Math.pow(sk, 1.3) * sp, 0.04);
      set(this.tire.playbackRate, 0.85 + 0.35 * clamp(Math.abs(car.beta) / 0.8, 0, 1), 0.06);
      set(this.tireBP.frequency, 800 + 700 * sk, 0.05);
      set(this.scrubG.gain, c.tireVol * 0.25 * clamp(car.slipVel / 8, 0, 1), 0.04);

      // --- события ---
      const base = now + 0.010;
      for (const e of events) {
        const at = Math.max(now + 0.005, base + (e.t - this.simT));
        if (e.type === 'pulse' && type === 'turbo') this._pulse(e, at);
        else if (e.type === 'cancel') this._cancel(now);
        else if (e.type === 'bov' && type === 'turbo') this._bov(e, at);
        else if (e.type === 'shift') this._oneShot(this.bank.clunk, 0.18 * ev, 1 + e.dir * 0.1, at, this.fxBus, 'fx');
        else if (e.type === 'impact') this._oneShot(this.bank.thump, clamp(e.v / 12, 0.05, 1) * (e.kind === 'cone' ? 0.3 : 1), e.kind === 'cone' ? 1.8 : 1, at, this.fxBus, 'fx');
        else if (e.type === 'reset') this._killAll(0.02);
      }
      // освобождение отыгравших
      this.active = this.active.filter(a => !a.done);
      this.stats.maxActive = Math.max(this.stats.maxActive, this.active.length);
    }

    _oneShot(buf, gain, rate, at, bus, kind) {
      const ctx = this.ctx;
      if (this.active.length > 24) { const old = this.active.shift(); this._stop(old, ctx.currentTime, 0.01); }
      const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate;
      const g = ctx.createGain(); g.gain.value = gain;
      src.connect(g); g.connect(bus);
      const a = { src, g, kind, at, done: false };
      src.onended = () => { a.done = true; try { src.disconnect(); g.disconnect(); } catch (e) {} };
      src.start(at);
      this.active.push(a);
      return a;
    }

    _pulse(e, at) {
      this.stats.pulses++;
      const amp = clamp(.9*e.amp+.06, 0, 1.2) * (e.idx === 0 ? 1.08 : .89);
      this._oneShot(this.bank.p[e.idx], amp, e.pitch, at, this.flutterBus, 'pulse');
    }

    _bov(e, at) {
      this.stats.bov++;
      const buf = e.kind === 'soft' ? this.bank.bovSoft : this.bank.bovSharp;
      this._oneShot(buf, clamp(e.amp, 0, 1) * 0.6, 0.92 + 0.16 * e.sharp, at, this.bovBus, 'bov');
    }

    _stop(a, now, fade) {
      if (a.done) return;
      try {
        if (a.at > now) { a.src.stop(now); this.stats.cancelledPending++; }
        else {
          a.g.gain.cancelScheduledValues(now);
          a.g.gain.setValueAtTime(a.g.gain.value, now);
          a.g.gain.linearRampToValueAtTime(0, now + fade);
          a.src.stop(now + fade + 0.005);
        }
      } catch (e) {}
    }

    // Газ снова открыт: гасим хвосты импульсов и клапана без щелчка.
    _cancel(now) {
      this.stats.cancels++;
      for (const a of this.active) if (a.kind === 'pulse' || a.kind === 'bov') this._stop(a, now, 0.018);
    }

    _killAll(fade) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      for (const a of this.active) this._stop(a, now, fade);
    }
  }

  DR.Audio = Audio;
})(typeof window !== 'undefined' ? window : globalThis);
