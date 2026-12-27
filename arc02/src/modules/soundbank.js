// Звуковой банк. Буферы готовятся один раз при запуске звука.
// Если в сборку встроен DR.BANK_DATA (PCM16 LE, моно, обычно 32 000 Гц,
// ключи air, whistle, p0…p4, по желанию blowoff и valvehiss), используется он.
// Иначе слои генерируются процедурно — это временная замена эталонного банка.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {});

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function decodePCM16(b64, ctx, rate) {
    const bin = G.atob(b64);
    const n = bin.length >> 1;
    const buf = ctx.createBuffer(1, Math.max(1, n), rate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) {
      let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8);
      if (v >= 32768) v -= 65536;
      d[i] = v / 32768;
    }
    return buf;
  }

  function mk(ctx, n) { return ctx.createBuffer(1, Math.max(1, n | 0), ctx.sampleRate); }

  // плавная склейка петли: последние x сэмплов переходят в начало
  function loopify(data, x) {
    const n = data.length - x;
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = data[i];
    for (let i = 0; i < x; i++) {
      const t = i / x;
      out[i] = data[n + i] * (1 - t) + data[i] * t;
    }
    return out;
  }

  function normalize(d, peak) {
    let m = 0;
    for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i]));
    if (m > 0) for (let i = 0; i < d.length; i++) d[i] *= peak / m;
    return d;
  }

  function fill(ctx, arr) { const b = mk(ctx, arr.length); b.getChannelData(0).set(arr); return b; }

  function genAir(ctx) {
    const sr = ctx.sampleRate, n = sr * 2, x = (sr * 0.08) | 0;
    const r = rng(11), d = new Float32Array(n + x);
    let lp = 0, lp2 = 0;
    for (let i = 0; i < d.length; i++) {
      const w = r() * 2 - 1;
      lp += (w - lp) * 0.35; lp2 += (lp - lp2) * 0.5;
      d[i] = w * 0.35 + lp2 * 0.9;
    }
    return fill(ctx, normalize(loopify(d, x), 0.7));
  }

  // свист: точная периодичность, чтобы петля не давала шва
  function genWhistle(ctx) {
    const sr = ctx.sampleRate;
    const period = Math.round(sr / 1000);
    const base = sr / period;
    const N = period * 1000;
    const d = new Float32Array(N);
    const TAU = Math.PI * 2;
    for (let i = 0; i < N; i++) {
      const ph = TAU * i / period;
      const am = 1 + 0.14 * Math.sin(TAU * 7 * i / N) + 0.08 * Math.sin(TAU * 13 * i / N + 1.3);
      d[i] = am * (Math.sin(ph) + 0.22 * Math.sin(2 * ph + 0.4) + 0.07 * Math.sin(3 * ph + 1.1))
        + 0.35 * Math.sin(TAU * 1003 * i / N + 0.7)       // биения → металлический отлив
        + 0.12 * Math.sin(TAU * 1997 * i / N + 2.1);
    }
    return { buf: fill(ctx, normalize(d, 0.7)), base };
  }

  // «ту» — отдельный импульс помпажа: щелчок «т» + тональное «у» + выдох
  function genPulse(ctx, idx) {
    const sr = ctx.sampleRate;
    const P = [
      { f: 410, f1: 300, dur: 0.15, click: 1.0, noise: 0.55, tau: 0.040 },
      { f: 350, f1: 270, dur: 0.11, click: 0.6, noise: 0.45, tau: 0.030 },
      { f: 330, f1: 255, dur: 0.11, click: 0.5, noise: 0.5, tau: 0.028 },
      { f: 365, f1: 285, dur: 0.10, click: 0.55, noise: 0.4, tau: 0.026 },
      { f: 310, f1: 240, dur: 0.12, click: 0.45, noise: 0.55, tau: 0.032 },
    ][idx];
    const n = (sr * P.dur) | 0, d = new Float32Array(n), r = rng(100 + idx);
    let ph = 0, bp1 = 0, bp2 = 0, hp = 0, prev = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const att = Math.min(1, t / 0.003);
      const env = att * Math.exp(-t / P.tau);
      const f = P.f1 + (P.f - P.f1) * Math.exp(-t / 0.03);
      ph += 2 * Math.PI * f / sr;
      let tone = 0;
      for (let k = 1; k <= 5; k++) tone += Math.sin(k * ph + k * 0.3) / (k * 1.3);
      const w = r() * 2 - 1;
      // полосовой шум ~1.3 кГц (выдох)
      bp1 += (w - bp1) * 0.28; bp2 += (bp1 - bp2) * 0.28;
      const puff = (bp1 - bp2) * 3 * P.noise * Math.exp(-t / (P.tau * 0.8));
      // «т»: короткий высокий щелчок
      hp = 0.9 * (hp + w - prev); prev = w;
      const click = hp * P.click * Math.exp(-t / 0.0035);
      d[i] = tone * env * 0.8 + puff * att + click;
    }
    // мягкий хвост в конце, чтобы не было щелчка
    const tail = Math.min(n, (sr * 0.01) | 0);
    for (let i = 0; i < tail; i++) d[n - 1 - i] *= i / tail;
    return fill(ctx, normalize(d, idx === 0 ? 0.95 : 0.8));
  }

  function genBov(ctx, soft) {
    const sr = ctx.sampleRate, dur = soft ? 0.8 : 0.24, n = (sr * dur) | 0;
    const d = new Float32Array(n), r = rng(soft ? 7 : 8);
    let lp = 0, hp = 0, prev = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const env = Math.min(1, t / (soft ? 0.012 : 0.004)) * Math.exp(-t / (soft ? 0.22 : 0.055));
      const cut = soft ? 0.55 * Math.exp(-t / 0.5) + 0.12 : 0.8 * Math.exp(-t / 0.15) + 0.25;
      const w = r() * 2 - 1;
      lp += (w - lp) * cut;
      hp = 0.97 * (hp + lp - prev); prev = lp;
      d[i] = hp * env;
    }
    for (let i = 0; i < 200 && i < n; i++) d[n - 1 - i] *= i / 200;
    return fill(ctx, normalize(d, 0.8));
  }

  // Двигатель: петля из 32 вспышек (8 циклов 4-цилиндрового мотора).
  function genEngine(ctx, onLoad) {
    const sr = ctx.sampleRate;
    const period = Math.round(sr / 55);
    const fire = sr / period;
    const pulses = 32, N = period * pulses;
    const d = new Float32Array(N), r = rng(onLoad ? 21 : 22);
    const cylAmp = [1, 0.82, 0.93, 0.78];
    const T = period / sr;
    const tau1 = T * (onLoad ? 0.42 : 0.26), tau2 = T * (onLoad ? 0.12 : 0.06);
    for (let p = 0; p < pulses; p++) {
      const amp = cylAmp[p % 4] * (0.92 + 0.16 * r());
      const f1 = fire * (2.1 + 0.15 * r()), f2 = fire * (4.3 + 0.3 * r()), f3 = fire * 7.7;
      const start = p * period;
      const len = period * 3;
      let nlp = 0;
      for (let j = 0; j < len; j++) {
        const t = j / sr;
        const e1 = Math.exp(-t / tau1), e2 = Math.exp(-t / tau2);
        const w = r() * 2 - 1;
        nlp += (w - nlp) * (onLoad ? 0.5 : 0.2);
        let v = e1 * (Math.sin(2 * Math.PI * f1 * t) + 0.55 * Math.sin(2 * Math.PI * f2 * t + 0.5))
          + (onLoad ? 0.25 : 0.06) * e2 * Math.sin(2 * Math.PI * f3 * t)
          + e2 * nlp * (onLoad ? 0.9 : 0.35);
        d[(start + j) % N] += v * amp;
      }
    }
    // гул цикла (полупорядок) для «тела» мотора
    for (let i = 0; i < N; i++) d[i] += 0.35 * Math.sin(2 * Math.PI * (fire / 2) * i / sr) + 0.2 * Math.sin(2 * Math.PI * fire * i / sr + 0.7);
    return { buf: fill(ctx, normalize(d, 0.8)), fire };
  }

  function genTire(ctx) {
    const sr = ctx.sampleRate, n = sr, x = (sr * 0.06) | 0;
    const d = new Float32Array(n + x), r = rng(31);
    let ph = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      const f = 980 + 60 * Math.sin(2 * Math.PI * 5.3 * t) + 25 * Math.sin(2 * Math.PI * 11.7 * t);
      ph += 2 * Math.PI * f / sr;
      const w = r() * 2 - 1;
      b1 += (w - b1) * 0.3; b2 += (b1 - b2) * 0.3;
      d[i] = 0.55 * Math.sin(ph) * (0.7 + 0.3 * Math.sin(2 * Math.PI * 3.1 * t)) + 0.25 * Math.sin(2.02 * ph) + (b1 - b2) * 1.5;
    }
    return fill(ctx, normalize(loopify(d, x), 0.7));
  }

  function genThump(ctx, dur, f0) {
    const sr = ctx.sampleRate, n = (sr * dur) | 0, d = new Float32Array(n), r = rng(41);
    let lp = 0, ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const w = r() * 2 - 1; lp += (w - lp) * 0.08;
      ph += 2 * Math.PI * (f0 * (1 + 2 * Math.exp(-t / 0.01))) / sr;
      d[i] = (Math.sin(ph) * 0.8 + lp * 2.5) * Math.min(1, t / 0.002) * Math.exp(-t / (dur * 0.3));
    }
    return fill(ctx, normalize(d, 0.9));
  }

  // Какая запись звучит у текущей сборки. У 13B-REW с Bridge Port своя.
  DR.soundKey = cfg => cfg.engine==='rx7' && cfg.bridgePort && DR.bankReady('rx7bp') ? 'rx7bp' : cfg.engine;

  DR.SoundBank = {
    create(ctx) {
      const bank = { source: 'procedural', missing: [] };
      const E = G.DR && G.DR.BANK_DATA;
      if (E && E.v8 && E.air && E.whistle &&
          E.blowoff && E.valvehiss && [0,1,2,3,4].every(i=>E['p'+i])) {
        const pcm = key=>decodePCM16(E[key],ctx,E.sampleRate);
        bank.source='embedded';
        bank.air=pcm('air'); bank.whistle=pcm('whistle'); bank.whistleBaseHz=E.whistleBaseHz;
        bank.p=[0,1,2,3,4,5,6].filter(i=>E['p'+i]).map(i=>pcm('p'+i));
        if (E.wash) bank.wash=pcm('wash');
        if (E.intake) bank.intake=pcm('intake');
        bank.bovSoft=pcm('valvehiss');bank.bovSharp=pcm('blowoff');
        const decode = data => decodePCM16(data,ctx,E.sampleRate);
        const cache = new Map();
        bank.engine = key => {
          if(!cache.has(key)){
            const data=E[key];
            // Нет записи — мотор молчит. Чужой звук вместо него не подставляем.
            if(!data) cache.set(key,{rpm:[],bands:[],coast:null,snaps:[]});
            else if(key==='race13'){
              const base=bank.engine('v12');
              cache.set(key,{...base, rpm:base.rpm.concat(data.rpm),
                bands:base.bands.concat(data.bands.map(decode))});
            } else {
              cache.set(key,{rpm:data.rpm, bands:data.bands.map(decode),
                coast:decode(data.coast), snaps:data.snaps.map(decode), tone:data.tone||null});
            }
          }
          return cache.get(key);
        };
        bank.overrun=(E.overrun||[]).map(decode);
        bank.blower=pcm('blower');
        bank.gearMesh = pcm('gearMesh');
        bank.gearOutput = pcm('gearOutput');
        bank.stw={roots:E.stw.roots,bands:E.stw.bands.map(decode),hits:E.stw.hits.map(decode)};
        bank.motorSamples=true;
      } else {
      const w = genWhistle(ctx);
      bank.whistle = w.buf; bank.whistleBaseHz = w.base;
      bank.air = genAir(ctx);
      bank.p = [0, 1, 2, 3, 4].map(i => genPulse(ctx, i));
      bank.bovSoft = genBov(ctx, true);
      bank.bovSharp = genBov(ctx, false);
      if (E && E.air && E.whistle) {
        const rate = E.sampleRate || 32000;
        try {
          bank.air = decodePCM16(E.air, ctx, rate);
          bank.whistle = decodePCM16(E.whistle, ctx, rate);
          bank.whistleBaseHz = E.whistleBaseHz || 1000;
          bank.p = [0, 1, 2, 3, 4].map(i => (E['p' + i] ? decodePCM16(E['p' + i], ctx, rate) : bank.p[i]));
          if (E.blowoff) bank.bovSharp = decodePCM16(E.blowoff, ctx, rate);
          if (E.valvehiss) bank.bovSoft = decodePCM16(E.valvehiss, ctx, rate);
          bank.source = 'embedded';
        } catch (e) { bank.source = 'procedural'; bank.error = String(e); }
      } else {
        bank.missing = ['air', 'whistle', 'p0', 'p1', 'p2', 'p3', 'p4'];
      }
      const eOn = genEngine(ctx, true), eOff = genEngine(ctx, false);
      bank.engineOn = eOn.buf; bank.engineOff = eOff.buf; bank.engineFireHz = eOn.fire;
      }
      bank.tire = genTire(ctx);
      bank.clunk = genThump(ctx, 0.07, 140);
      bank.thump = genThump(ctx, 0.25, 70);
      return bank;
    },
    decodePCM16,
  };
})(typeof window !== 'undefined' ? window : globalThis);
