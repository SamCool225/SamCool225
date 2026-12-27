// Звук. Один AudioContext на всю игру, запускается первым жестом.
// Звук только читает состояние машины и события — на физику не влияет.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {});
  const { clamp } = DR.util;

  // Эти шесть банков сведены вручную ниже. Новые (rx7, rx7bp, i16) берут
  // параметры сведения из поля tone своего банка, формат — в tools/BANK_FORMAT.md.
  const BUILTIN = new Set(['v8','v12','race13','skyline','hellcat','camaro']);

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
      // Короткие пики при максимальном наддуве и громкости всех каналов.
      // Ниже 0.72 сигнал проходит без изменений.
      const safety = ctx.createWaveShaper();
      const curve = new Float32Array(4097);
      for (let i=0; i<curve.length; i++) {
        const x = i/2048-1, a = Math.abs(x);
        curve[i] = a <= .72 ? x : Math.sign(x)*(.72+.25*Math.tanh((a-.72)/.25));
      }
      safety.curve = curve;
      this.master.connect(this.limiter); this.limiter.connect(safety); safety.connect(ctx.destination);

      // В каждый момент играют только петли выбранного двигателя.
      this.engLP = filt('lowpass', 1200, 0.7);
      this.engBus = g(0);
      this.engLP.connect(this.engBus); this.engBus.connect(this.master);
      this.engineSources=[];
      const layer = (buf, rate) => {
        const src=loop(buf,rate), amp=g(0);
        src.connect(amp); amp.connect(this.engLP);
        this.engineSources.push(src);
        return {src,amp,asleep:true};
      };
      if (this.bank.engine) {
        this.motorLayer=layer;
        this._selectMotor(DR.soundKey(cfg),ctx.currentTime);
        // Отдельная шина позволяет слушать КПП и регулировать её независимо от мотора.
        const gearboxVoice=buf=>{
          const src=loop(buf),amp=g(0);
          src.connect(amp); amp.connect(this.master);
          src.start(ctx.currentTime+.02);
          return {src,amp,asleep:true};
        };
        this.gearMesh=gearboxVoice(this.bank.gearMesh);
        this.gearOutput=gearboxVoice(this.bank.gearOutput);
        this.stwLayers=this.bank.stw.bands.map(gearboxVoice);
        this.stwPresence=0;
      } else {
        const a=layer(this.bank.engineOn,1), b=layer(this.bank.engineOff,1);
        this.engOn=a.src; this.engOnG=a.amp;
        this.engOff=b.src; this.engOffG=b.amp;
      }

      // турбина: свист и воздух микшируются независимо
      this.whistle = loop(this.bank.whistle);
      this.whHP = filt('highpass', 1400, 0.7);
      this.whPeak = filt('peaking', 3600, 1.2); this.whPeak.gain.value = .3;
      this.whG = g(0);
      this.whistle.connect(this.whHP); this.whHP.connect(this.whPeak); this.whPeak.connect(this.whG); this.whG.connect(this.master);
      this.air = loop(this.bank.intake || this.bank.air);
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
      if(this.bank.blower){
        this.blower=loop(this.bank.blower);
        this.blowerG=g(0);
        this.blower.connect(this.blowerG);this.blowerG.connect(this.master);
        this.blower.start(ctx.currentTime+.02);
      }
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
      this.flutterBus = g(1);
      this.chirpBus = g(0); this.chirpBus.connect(this.flutterBus);
      this.washBus = g(0); this.washBus.connect(this.flutterBus); this.flutterLP = filt('lowpass', 10500, 0.7);
      this.flutterBus.connect(this.flutterLP); this.flutterLP.connect(this.master);
      this.bovBus = g(1); this.bovBus.connect(this.master);
      this.fxBus = g(0.8); this.fxBus.connect(this.master);

      const t = ctx.currentTime + 0.02;
      for (const s of [...this.engineSources, this.whistle, this.air, this.wg, this.sc, this.sc2, this.tire, this.scrub]) s.start(t);
      this.ready = true;
      this.applyVolumes();
    }

    // приглушение за меню
    setDuck(v) { this.duck = v; this.applyVolumes(); }

    // Гараж слушает собственный стенд: другие настройки мотора, тот же микшер.
    use(cfg) {
      if (this.cfg === cfg) return;
      this.cfg = cfg; this.lastPlate = 0;
      if (this.ready) { this._killAll(.03); this.applyVolumes(); }
    }
    // Плавно заглушить все непрерывные слои. Одноразовые звуки остаются слышны.
    hush(tau = .12) {
      if (!this.ready) return;
      const now = this.ctx.currentTime, z = p => { p.cancelScheduledValues(now); p.setTargetAtTime(0, now, tau); };
      for (const l of [...(this.voices || []), this.coast, this.gearMesh, this.gearOutput, ...(this.stwLayers || [])]) if (l) { z(l.amp.gain); l.asleep = true; }
      for (const g of [this.engOnG, this.engOffG, this.whG, this.airG, this.wgG, this.scG, this.blowerG, this.tireG, this.scrubG]) if (g) z(g.gain);
      this.lastPlate = 0;
    }
    // Звуки установки деталей — из уже записанных ударов металла.
    fx(name, gain = 1, rate = 1, delay = 0) {
      if (!this.ready || this.hidden) return;
      const hits = this.bank.stw && this.bank.stw.hits;
      const buf = name === 'thump' ? this.bank.thump : name === 'clunk' || !hits ? this.bank.clunk : hits[name === 'click' ? 1 : name === 'clank' ? 0 : 2];
      this._oneShot(buf, gain, rate, this.ctx.currentTime + .005 + delay, this.fxBus, 'fx');
    }

    applyVolumes() {
      if (!this.ready) return;
      const c = this.cfg, now = this.ctx.currentTime;
      const v = c.muted ? 0 : c.masterVol * (this.duck === undefined ? 1 : this.duck);
      this.master.gain.setTargetAtTime(v, now, this.duck === 0 ? 0.12 : 0.03);
      this.engBus.gain.setTargetAtTime(this.bank.engine ? c.engineVol : .6,now,.02);
      this.flutterBus.gain.setTargetAtTime(c.flutterVol, now, 0.03);
      this.chirpBus.gain.setTargetAtTime(c.whistleVol, now, 0.015);
      this.washBus.gain.setTargetAtTime(c.airVol, now, 0.015);
      this.bovBus.gain.setTargetAtTime(c.bovVol, now, 0.03);
    }

    setHidden(h) {
      this.hidden = h;
      if (!this.ctx) return;
      if (h) {
        this._killAll(0.01); this.lastPlate=0;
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
      if (this.bank.engine) {
        const key=DR.soundKey(c);
        if (key!==this.motorKey) this._selectMotor(key,now);
        this._gearbox(pt,load,now,events);
        this._motor(pt,load,now,events);
      } else {
      const fire = pt.rpm / 60 * c.cylinders / 2;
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
      const hemiSC=type==='sc' && DR.isRoots(c) && this.blower;
      if(this.blower){
        // Обороты ротора следуют за ремнём даже при открытом байпасе.
        const rev=clamp((pt.rpm-650)/5750,0,1.1);
        const open=clamp(.68*pt.plate+.32*b.pressure,0,1);
        const whine=c.whineVol*(.015+.94*Math.pow(open,.83))*(.078+.89*Math.pow(rev,.84));
        if(hemiSC) set(this.blower.playbackRate,clamp(pt.rpm/4340,.12,1.9),.015);
        set(this.blowerG.gain,hemiSC ? whine : 0,hemiSC && pt.plate>.12 ? .019 : .029);
      }
      if (type === 'turbo') {
        if(this.bank.motorSamples){
          const gas=clamp(pt.plate,0,1), r=clamp(rotor,0,1);
          const mod=1+.002*Math.sin(17*now)+.002*Math.sin(8*now);
          const boost=clamp(b.pressure,0,1);
          // Один непрерывный свист вала, включая выбег при закрытии дросселя.
          const hz=(1620 + 2820*r)*c.whistlePitch;
          set(this.whistle.playbackRate,hz*mod/this.bank.whistleBaseHz,.023);
          set(this.whG.gain,c.whistleVol*r*(.088+.295*gas+.165*boost-.09*gas*boost*boost*boost+.19*gas*(1-r)),.024);
          set(this.air.playbackRate,.63+.47*r,.022);
          set(this.airBP.frequency,3650+5750*r,.033);
          set(this.airG.gain,c.airVol*(gas*(.09+.48*r)+.107*r*r),.033);
        } else {
        const f = c.whistleMinHz + (c.whistleMaxHz - c.whistleMinHz) * clamp(rotor, 0, 1.1);
        set(this.whistle.playbackRate, clamp(f / this.bank.whistleBaseHz, 0.1, 8), 0.02);
        const wv = c.whistleVol * 0.26 * rotor * rotor * (0.3 + 0.7 * clamp(b.pressure, 0, 1)) * (0.55 + 0.45 * load);
        set(this.whG.gain, wv, 0.03);
        set(this.airBP.frequency, 450 + 2600 * rotor, 0.04);
        set(this.airG.gain, c.whistleVol * 0.2 * rotor * (0.25 + 0.75 * clamp(b.pressure, 0, 1)), 0.04);
        }
        set(this.wgG.gain, c.airVol * 0.12 * b.wastegate * clamp(b.pressure, 0, 1), 0.04);
        set(this.scG.gain, 0, 0.05);
      } else if (hemiSC) {
        set(this.scG.gain,0,.014); set(this.whG.gain,0,.014); set(this.wgG.gain,0,.012);
        set(this.air.playbackRate,.52+.57*rotor,.024);
        set(this.airBP.frequency,2500+4600*rotor,.035);
        set(this.airG.gain,c.airVol*.39*rotor*b.pressure,.024);
      } else if (type === 'sc') {
        const f = pt.rpm * 0.55;
        set(this.sc.frequency, f, 0.015); set(this.sc2.frequency, f * 2.01, 0.015);
        set(this.scBP.frequency, clamp(f * 1.6, 300, 9000), 0.02);
        set(this.scG.gain, c.whineVol * 0.07 * Math.pow(rotor, 1.4) * (0.35 + 0.65 * clamp(pt.thrEff, 0, 1)), 0.03);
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
      // При закрытии газа водителем сброс остаётся полным. При разрыве тяги даём услышать КПП.
      const shiftMix=pt.mode==='shift' && pt.throttle>.2 && c.scg && c.scgTone==='stw'
        ? 1-.71*clamp(c.gearVol/.42,0,1) : 1;
      for (const e of events) {
        const at = Math.max(now + 0.005, base + (e.t - this.simT));
        if (e.type==='afterfire' && this.bank.overrun?.length) {
          const pop=this.bank.overrun[e.index%this.bank.overrun.length];
          const rate=(c.engine==='i16'?1.24:c.engine==='rx7'?1.12:c.engine==='hellcat'||c.engine==='camaro' ? .84:.96)*(.87+.16*e.a+.09*Math.sin(e.seed));
          this._oneShot(pop,(e.limit ? .48:1)*(.16+.75*e.a),rate,at,this.engBus,'exhaust');
        }
        else if (e.type === 'pulse' && type === 'turbo') this._pulse(e, at, shiftMix);
        else if (e.type === 'cancel') this._cancel(now);
        else if (e.type === 'bov' && type === 'turbo') this._bov(e, at, shiftMix);
        else if (e.type === 'shift') {
          const bite=this.bank.stw && c.scg && c.scgTone==='stw' ? c.gearVol : 0;
          this._oneShot(this.bank.clunk,.18*ev+.26*bite,1+e.dir*.1,at,this.fxBus,'fx');
          if(bite>0){
            const hit=e.dir<0 ? 0 : (e.gear%2 ? 1 : 2);
            this._oneShot(this.bank.stw.hits[hit],bite*.81,.96+e.gear*.018,at,this.fxBus,'shift');
          }
        }
        else if (e.type === 'impact') this._oneShot(this.bank.thump, clamp(e.v / 12, 0.05, 1) * (e.kind === 'cone' ? 0.3 : 1), e.kind === 'cone' ? 1.8 : 1, at, this.fxBus, 'fx');
        else if (e.type === 'reset') this._killAll(0.02);
      }
      // освобождение отыгравших
      this.active = this.active.filter(a => !a.done);
      this.stats.maxActive = Math.max(this.stats.maxActive, this.active.length);
    }

    _selectMotor(key,now) {
      const v=this.bank.engine(key);
      if (this.voices) {
        for (const old of [...this.voices,this.coast]) if (old) {
          old.amp.gain.setTargetAtTime(0,now,.012);
          old.src.onended=()=>{ old.src.disconnect(); old.amp.disconnect(); };
          old.src.stop(now+.065);
        }
        for(const a of this.active) if(a.kind==='exhaust') this._stop(a,now,.018);
      }
      this.engineSources.length=0;
      this.motorKey=key; this.motor=v;
      this.voices=v.bands.map((buf,i)=>this.motorLayer(buf,clamp(this.cfg.idleRpm/v.rpm[i],.5,1.7)));
      this.coast=v.coast ? this.motorLayer(v.coast,.5) : null;
      this.lastPlate=0; this.barkIndex=0; this.nextBark=0;
      if (this.ready) for(const src of this.engineSources) src.start(now);
    }

    _engineLayer(v,rate,gain,now) {
      if (gain<.0001 && v.asleep) return;
      const speed=v.src.playbackRate;
      if (v.asleep) {
        speed.cancelScheduledValues(now);
        speed.setValueAtTime(rate,now);
      } else speed.setTargetAtTime(rate,now,.017);
      v.amp.gain.setTargetAtTime(gain,now,.018);
      v.asleep=gain<.0001;
    }

    _hushGear(layer,now,tau=.012) {
      if (layer.asleep) return;
      layer.amp.gain.setTargetAtTime(0,now,tau);
      layer.asleep=true;
    }

    // ARC02: ringing as torque comes back through the straight-cut gears.
    _gearRebound(pt,load,now,events,enabled) {
      if (!enabled || this.gearPT!==pt || events.some(e=>e.type==='reset')) {
        this.gearPT=pt; this.gearKick=null; this.kickIndex=0;
      }
      if(!enabled || pt.mode==='neutral' || pt.throttle<.30){this.gearKick=null;return 0;}
      for(const e of events) if(e.type==='shift'){
        this.gearKick=null;
        if(e.dir>0 && pt.throttle>.55){
          // Not every upshift excites the transmission. No random changes per audio frame.
          const n=this.kickIndex++%7;
          const depth=[1,0,.84,.50,0,.95,0][n];
          if(depth) this.gearKick={gear:e.gear,start:null,pending:now,depth,hz:6.55+(e.gear%3)*.54};
        }
      }
      const k=this.gearKick;
      if(!k)return 0;
      if(pt.gear!==k.gear || now-k.pending>1.35){this.gearKick=null;return 0;}
      if(k.start===null){
        if(pt.mode!=='engaged'||!pt.locked||pt.plate<.22)return 0;
        k.start=now;
      }
      const t=now-k.start;
      if(t>.76 || !pt.locked){this.gearKick=null;return 0;}
      const drive=clamp(.55*pt.plate+.55*load,0,1);
      const env=(1-Math.exp(-t*62))*Math.exp(-t*2.15)*clamp((.76-t)/.19,0,1);
      return Math.sin(2*Math.PI*(k.hz*t-.98*t*t))*env*k.depth*drive;
    }

    _gearbox(pt,load,now,events=[]) {
      const c=this.cfg;
      const stw=c.scgTone==='stw';
      const enabled=c.scg && c.gearVol>0;
      const rebound=this._gearRebound(pt,load,now,events,enabled);
      const coupled=enabled && pt.mode==='engaged' && pt.locked;
      this.stwPresence=0;
      if(stw || !coupled) {
        this._hushGear(this.gearMesh,now,.010);
        this._hushGear(this.gearOutput,now,.010);
      }
      if(stw && enabled && (coupled || pt.mode==='shift') && pt.outputHz>7) {
        this._stw(pt,load,now,rebound);
        return;
      }
      for(const layer of this.stwLayers) this._hushGear(layer,now,.014);
      if(stw || !coupled) return;
      const shaft=Math.max(0,pt.drivelineRpm || 0)/60;
      // Тон зацепления зависит от пары шестерён, тон выходного вала от ведущих колёс.
      const meshHz=shaft*(7.4+pt.gear*.76);
      const outputHz=shaft/c.gears[pt.gear-1]*10;
      const rev=clamp(shaft*60/c.limiterRpm,0,1);
      const roll=clamp((shaft-15)/32,0,1);
      const drive=clamp(.72*load+.28*pt.plate,0,1);
      const coast=(1-drive)*clamp(-pt.clutchT/(c.peakTorque*c.power*.12),0,1);
      const amp=roll*c.gearVol*(.49+.51*rev)*(1-.73*rebound);
      this._engineLayer(this.gearMesh,clamp(meshHz*(1+.027*rebound)/1900,.08,2.1),
        amp*(.16+.72*drive+.12*coast),now);
      this._engineLayer(this.gearOutput,clamp(outputHz*(1+.021*rebound)/1810,.07,1.9),
        amp*(.16+.20*drive+.31*coast)*clamp(outputHz/490,0,1),now);
    }

    _stw(pt,load,now,rebound=0) {
      // В записи основная частота проходит через 650–1250 Гц. Наверху сильнее вторая гармоника.
      const hz=Math.min(pt.outputHz*10,1460);
      const roll=clamp((hz-80)/330,0,1);
      const level=clamp((hz-410)/720,0,1);
      const drive=clamp(.64*pt.plate+.36*load,0,1);
      const traction=pt.mode==='shift' ? .37 : .19+.81*Math.sqrt(drive);
      const amount=this.cfg.gearVol*roll*traction;
      const amp=amount*(1.16+.87*level)*(1-.94*rebound);
      this.stwPresence=clamp(amount*1.8,0,1)*(.24+.76*level);
      const roots=this.bank.stw.roots;
      let i=0;
      while(i<roots.length-2 && hz>roots[i+1]) i++;
      const f=clamp((hz-roots[i])/(roots[i+1]-roots[i]),0,1);
      const theta=f*f*(3-2*f)*Math.PI*.5;
      for(let k=0;k<roots.length;k++){
        const weight=k===i ? Math.cos(theta) : k===i+1 ? Math.sin(theta) : 0;
        const layer=this.stwLayers[k];
        if(weight*amp<.0001) this._hushGear(layer,now,.018);
        else this._engineLayer(layer,clamp(hz*(1+.033*rebound)/roots[k],.1,1.4),amp*weight,now);
      }
    }

    _motor(pt,load,now,events) {
      if(!this.voices.length) return;
      const own=!BUILTIN.has(this.motorKey), t=own ? this.motor.tone||{} : null, c=this.cfg;
      const race=this.motorKey==='race13', gt=race || this.motorKey==='v12', v=this.motor, rpm=pt.rpm, gas=clamp(pt.plate,0,1);
      const requested=clamp(.65*gas+.45*load,0,1);
      const elapsed=clamp(now-(this.mixTime??now),0,.12);
      if(this.mixPT!==pt || this.mixKey!==this.motorKey || events.some(e=>e.type==='reset')){
        this.driveMix=requested;this.mixPT=pt;this.mixKey=this.motorKey;
      }
      this.mixTime=now;
      const tau=pt.mode==='shift' ? .032:requested>this.driveMix ? .048:pt.mode==='neutral' ? .215:.165;
      this.driveMix+=(requested-this.driveMix)*(1-Math.exp(-elapsed/tau));
      const power=this.driveMix;
      const sky=this.motorKey==='skyline', cat=this.motorKey==='hellcat', ss=this.motorKey==='camaro';
      const rev=clamp(own ? (rpm-c.idleRpm)/(c.redlineRpm-c.idleRpm) : ss ? (rpm-775)/5425 : sky ? (rpm-850)/7050 : cat ? (rpm-750)/5450 : race ? (rpm-1550)/11150 : gt ? (rpm-1200)/7800 : (rpm-950)/6000,0,1);
      const moving=clamp(own ? (rpm-1.15*c.idleRpm)/1150 : ss ? (rpm-990)/1200 : sky ? (rpm-1000)/1200 : cat ? (rpm-900)/1080 : race ? (rpm-1700)/1400 : gt ? (rpm-1350)/1150 : (rpm-1050)/1050,0,1);
      let lo=0;
      while(lo<v.rpm.length-2 && rpm>v.rpm[lo+1]) lo++;
      // Интерполяция по высоте тона, с постоянной суммарной мощностью.
      const f=clamp(Math.log(rpm/v.rpm[lo])/Math.log(v.rpm[lo+1]/v.rpm[lo]),0,1);
      const angle=f*Math.PI*.5;
      // Умеренный накат оставляет слышимым основной тон при закрытии дросселя.
      const coast=moving*Math.pow(1-power,1.22);
      const coastAngle=coast*(.64+.30*rev);
      const vol=(.46+.17*rev+.50*power+.105*coast)*(gt ? 1-.15*rev : 1)*(pt.cut ? .62 : 1);
      const live=vol*(own ? t.level||1 : 1)*Math.cos(coastAngle)*(1-.48*this.stwPresence);
      for (let i=0; i<this.voices.length; i++) {
        const weight=i===lo ? Math.cos(angle) : i===lo+1 ? Math.sin(angle) : 0;
        this._engineLayer(this.voices[i],clamp(rpm/v.rpm[i],.46,2.1),live*weight,now);
      }
      this._engineLayer(this.coast,clamp(rpm/(own ? t.coastRpm||.5*c.redlineRpm : ss ? 3250 : sky ? 4220 : cat ? 3550 : race ? 6800 : gt ? 5100 : 3780),.56,1.94),Math.sin(coastAngle)*vol*.89*(own ? t.level||1 : 1),now);
      this.engLP.frequency.setTargetAtTime(1240+1570*rev+power*(3060+1130*rev)*(1-.64*this.stwPresence),now,.026);
      if (events.some(e=>e.type==='reset')) {
        this.lastPlate=0; this.nextBark=0; return;
      }
      // Короткий отклик выхлопа только при закрытии заслонки. Отсечка его не запускает.
      if ((pt.mode==='shift' && this.lastPlate>.48 && gas<.16 || events.some(e=>e.type==='afterfire'&&!e.limit&&e.a>.6)) && rpm>2350 && now>=this.nextBark) {
        // Сильный хлопок LT1 оставляем для резкого сброса с высоких оборотов.
        const pop=ss && pt.mode!=='shift' && rev>.75 && now>=(this.nextPop||0);
        if(pop) this.nextPop=now+2.2;
        const id=pop ? 2 : this.barkIndex++%(ss ? 2 : v.snaps.length);
        const gain=(.25+.36*rev)*(pt.mode==='shift' ? .58 : .60);
        if(v.snaps[id]) this._oneShot(v.snaps[id],own ? (t.snapGain||1)*gain : gt ? .64*gain : sky ? .53*gain : ss ? (id===2 ? .78:1.08)*gain : gain,own ? (t.snapRate||[.82,.32])[0]+(t.snapRate||[.82,.32])[1]*rev : ss ? .80+.29*rev : sky ? .87+.22*rev : cat ? .82+.30*rev : race ? .47+.86*rev : gt ? .45+.54*rev : .82+.34*rev,now+.008,this.engBus,'exhaust');
        this.nextBark=now+.16;
      }
      if (gas>.24 && this.lastPlate<=.24) {
        for(const a of this.active) if(a.kind==='exhaust') this._stop(a,now,.02);
      }
      this.lastPlate=gas;
    }

    _oneShot(buf, gain, rate, at, bus, kind, offset = null) {
      const ctx = this.ctx;
      if (this.active.length > 24) { const old = this.active.shift(); this._stop(old, ctx.currentTime, 0.01); }
      const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate;
      const g = ctx.createGain(); g.gain.value = gain;
      const envelope = offset === null ? null : ctx.createGain();
      if (envelope) { envelope.gain.value = 0; src.connect(envelope); envelope.connect(g); }
      else src.connect(g);
      g.connect(bus);
      const a = { src, g, envelope, kind, at, done: false };
      src.onended = () => { a.done = true; try { src.disconnect(); if(envelope) envelope.disconnect(); g.disconnect(); } catch (e) {} };
      src.start(at, offset || 0);
      this.active.push(a);
      return a;
    }

    _pulse(e, at, mix=1) {
      this.stats.pulses++;
      // Короткие акценты поверх общего выдоха. Оба слоя прерываются газом.
      const amp = clamp(e.amp, 0, 1.17)*mix;
      if (e.n === 0 && this.bank.wash) {
        this._oneShot(this.bank.wash, 1.12*amp, e.pitch*.91, at, this.washBus, 'pulse');
      }
      const buf = this.bank.p[Math.min(e.idx, this.bank.p.length-1)];
      const gain = amp * (e.n === 0 ? .29 : .34);
      this._oneShot(buf, gain, e.pitch*.95, at+.014, this.flutterBus, 'pulse');
      if (this.bank.motorSamples) this._chirp(e, at+.014, amp);
    }

    _chirp(e, at, amp) {
      // У каждого импульса короткий подъём, резкий свист и спад по частоте.
      // Отдельная огибающая позволяет заглушить всю серию при новом газе.
      const n = e.idx, first = n===0;
      const buf=this.bank.whistle;
      const peakHz = [4120,3780,3580,3430,3290,3170,3050][n] * e.pitch * this.cfg.whistlePitch;
      const rate = peakHz / this.bank.whistleBaseHz;
      const len = (first ? .137 : .092+.007*n) / e.pitch;
      const attack = first ? .022 : .013;
      const voice = this._oneShot(buf, amp*(first ? 1.13 : 1.07), rate, at,
                                  this.chirpBus, 'pulse', (n*.173+.09)%1.12);
      const r=voice.src.playbackRate;
      r.setValueAtTime(rate*.92,at);
      r.linearRampToValueAtTime(rate,at+attack);
      r.exponentialRampToValueAtTime(rate*.86,at+len*.42);
      r.exponentialRampToValueAtTime(rate*(first ? .55 : .63),at+len);
      const v=voice.envelope.gain;
      v.setValueAtTime(0,at);
      v.linearRampToValueAtTime(1,at+attack);
      v.exponentialRampToValueAtTime(.74,at+len*.52);
      v.exponentialRampToValueAtTime(.032,at+len);
      v.linearRampToValueAtTime(0,at+len+.004);
      voice.src.stop(at+len+.006);
    }

    _bov(e, at, mix=1) {
      this.stats.bov++;
      const buf = e.kind === 'soft' ? this.bank.bovSoft : this.bank.bovSharp;
      this._oneShot(buf, clamp(e.amp, 0, 1) * 0.6*mix, 0.92 + 0.16 * e.sharp, at, this.bovBus, 'bov');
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
