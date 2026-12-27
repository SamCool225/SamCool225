// Экран гаража: магазин моторов, детали, коробка, график, установка и педаль газа.
// Деньги и сборки считает progress.js, картинку рисует garage-scene.js.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {});
  const { clamp } = DR.util;
  const STEP = 1 / 120;
  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const btn = (cls, text, fn) => { const b = h('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };
  const num = v => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  const money = v => num(v) + '\u00a0кр';
  const sign = v => (Math.round(v) > 0 ? '+' : Math.round(v) < 0 ? '−' : '±') + num(Math.abs(v));
  const dec = (v, n) => v.toFixed(n).replace('.', ',');
  const BOOST = { na: 'атмосферный', turbo: 'турбо', twin: 'твин-турбо', sc: 'нагнетатель' };
  const SVG = 'http://www.w3.org/2000/svg';
  const svg = (tag, at, text) => { const e = document.createElementNS(SVG, tag); for (const k in at) e.setAttribute(k, at[k]); if (text != null) e.textContent = text; return e; };
  const factoryKit = def => def.boost === 'turbo' ? 'twin' : def.boost === 'sc' ? 'sc' : null;

  class Garage {
    constructor(root, career) {
      this.career = career; this.app = career.app; this.root = root;
      this.active = false; this.tab = 'parts'; this.part = null; this.lv = 0; this.eid = null; this.busy = false;
      this.thumbs = new Map(); this.queue = []; this.rev = { down: false, on: false, thr: 0, want: 0, tail: 0, plate: 0, cuts: 0, peak: 0 };
      this.bench = { cfg: Object.assign({}, this.app.cfg) }; this.bench.world = new DR.World(this.bench.cfg); this.acc = 0;
      this._dom();
    }
    get P() { return this.career.progress; }
    get free() { return this.career.mode === 'free'; }
    // Заводской наддув на картинке: в свободном режиме часть моторов приходит с турбиной.
    stockKit(id) { const d = DR.engineDef(id); if (!this.free) return factoryKit(d); const t = DR.factory(id, 'free').boostType; return t === 'na' ? null : t === 'sc' ? 'sc' : factoryKit(d) || 'turbo'; }
    installed(id) { return this.P.bought(id) ? this.P.installed(id) : {}; }

    _dom() {
      const g = this.el = h('div', 'gar'); g.hidden = true;
      this.pic = h('div', 'gcv'); g.append(this.pic); this._canvas();
      const top = h('div', 'gtop'), back = btn('btn', '←', () => this.back()); back.title = 'Назад'; this.bBack = back;
      this.hTitle = h('div', 'gname'); this.hBal = h('b', 'bal');
      this.bMute = btn('btn', '🔊', () => { const c = this.app.cfg; c.muted = !c.muted; this.app.settingsChanged(); this.app.ui._sync(); this.bench.cfg.muted = c.muted; this.app.audio.applyVolumes(); this._mute(); }); this.bMute.title = 'Звук';
      top.append(back, this.hTitle, this.hBal, this.bMute); g.append(top);
      // вид камеры
      const views = this.views = h('div', 'gviews');
      for (const [v, t] of [['car', 'Машина'], ['engine', 'Мотор'], ['rear', 'Выхлоп']]) { const b = btn('', t, () => this.look(v)); b.dataset.v = v; views.append(b); }
      g.append(views);
      // педаль
      const p = this.pedal = h('button', 'gpedal'); p.type = 'button'; p.append(h('b', null, 'ГАЗ'), h('small', null, 'удерживай'), h('i')); p.setAttribute('aria-label', 'Газ, удерживай. Вниз или влево — убавить'); this.pedalLabel=p.querySelector('small');
      p.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); try { p.setPointerCapture(e.pointerId); } catch (x) {} this.pid = e.pointerId; this.py = e.clientY; this.px = e.clientX; this.gas(1); });
      p.addEventListener('pointermove', e => { if (e.pointerId === this.pid && this.rev.down) this.rev.want = clamp(1 - Math.max(0, e.clientY-this.py-7, this.px-e.clientX-7)/108, .04, 1); });
      const up = e => { if (e.pointerId === this.pid) { this.pid = null; this.gas(0); } };
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) p.addEventListener(t, up);
      p.addEventListener('contextmenu', e => e.preventDefault());
      g.append(p);
      this.tach = h('div', 'gtach'); g.append(this.tach);
      this.panel = h('div', 'gpanel'); g.append(this.panel);
      this.hTitle.setAttribute('aria-live','polite');
      this.load = h('div', 'gload', 'Открываю гараж…'); g.append(this.load);
      // осмотр машины пальцем
      const pts = new Map(); let pinch = 0;
      this.pic.addEventListener('pointerdown', e => { e.preventDefault(); try { this.pic.setPointerCapture(e.pointerId); } catch (x) {} pts.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; if (this.scene && this.scene.anim) this.scene.skip(); });
      this.pic.addEventListener('pointermove', e => { const a = pts.get(e.pointerId); if (!a || !this.scene) return; const dx = e.clientX - a[0], dy = e.clientY - a[1]; a[0] = e.clientX; a[1] = e.clientY;
        if (pts.size === 1) this.scene.orbit(dx * .008, -dy * .006); else { const [m, n] = [...pts.values()], d = Math.hypot(m[0] - n[0], m[1] - n[1]); if (pinch) this.scene.zoom(pinch / Math.max(d, 1)); pinch = d; } });
      for (const t of ['pointerup', 'pointercancel']) this.pic.addEventListener(t, e => { pts.delete(e.pointerId); pinch = 0; });
      this.pic.addEventListener('wheel', e => { if (this.scene) this.scene.zoom(1 + Math.sign(e.deltaY) * .08); }, { passive: true });
      g.addEventListener('pointerdown', () => this.app.audio.unlock(), true);
      for (const t of ['pointerdown', 'pointermove', 'pointerup']) g.addEventListener(t, e => e.stopPropagation());
      G.addEventListener('keydown', e => { if (!this.active || e.repeat) return; if (e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp') { e.preventDefault(); this.app.audio.unlock(); this.gas(1); } else if (e.code === 'Escape') this.back(); });
      G.addEventListener('keyup', e => { if (this.active && ['Space', 'KeyW', 'ArrowUp'].includes(e.code)) this.gas(0); });
      G.addEventListener('blur', () => { if (this.active) this.gas(0); });
      this.root.append(g);
    }
    // Система может отобрать видеопамять у свёрнутой игры. Тогда сцена собирается заново на новом холсте.
    _canvas() {
      this.cv = h('canvas'); this.pic.replaceChildren(this.cv); this.scene = null; this.sizeKey = null; const cv = this.cv;
      cv.addEventListener('webglcontextlost', () => setTimeout(() => { if (this.cv !== cv) return; if (this.busy && this.scene && this.scene.anim) this.scene.anim.done(); this._canvas(); if (this.active) this._scene(); }, 60));
    }
    _scene() {
      this.load.textContent = 'Открываю гараж…'; this.load.hidden = false;
      setTimeout(() => {
        try { this.scene = new DR.GarageScene(this.cv); this.load.hidden = true; } catch (e) { this.noGL = true; this.err = String(e); this.el.classList.add('nogl'); this.load.textContent = 'Картинка гаража на этом устройстве недоступна. Покупки, график и звук работают.'; }
        if (this.active) { this.layout(); this.show(); this.render(); }
      }, 30);
    }
    _mute() { this.bMute.textContent = this.app.cfg.muted ? '🔇' : '🔊'; }

    // ---------- вход и выход ----------
    open(tab) {
      this.active = true; this.el.hidden = false; this.busy = false; this.part = null;
      this.eid = this.career.engineId || DR.starterId(); this.tab = tab || (this.career.engineId ? 'parts' : 'engines');
      this.app.audio.hush(.15); this._mute(); this.render(); this.layout();
      this.benchKey = null;                 // громкость могли сменить в настройках
      if (this.scene || this.noGL) this.show(); else { this.setBench(); this._scene(); }
    }
    close() {
      this.gas(0); this.stop(0); this.active = false; this.el.hidden = true; this.queue.length = 0; if (this.scene) this.scene.cancel();
      this.app.audio.use(this.app.cfg);
    }
    back() {
      if (this.busy) { if (this.scene) this.scene.skip(); return; }
      if (this.part) { this.part = null; this.render(); this.layout(); this.show(); return; }
      this.career.leaveGarage();
    }
    look(v) { this.viewSet = v; if (this.scene) this.scene.view(v); this._views(); }
    _views() { const v = this.scene ? this.scene.v.name : 'car'; for (const b of this.views.children) { const on = b.dataset.v === v || b.dataset.v === 'engine' && v === 'part'; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } }

    layout() {
      const W = G.innerWidth, H = G.innerHeight, land = W > H, on = this.rev.on && this.el.classList.contains('rev') || this.busy;
      this.el.classList.toggle('land', land);
      const pw = land ? Math.min(W * .48, 430) : W, ph = land ? H : Math.round(H * (this.part ? .60 : H < 700 ? .58 : .55));
      this.el.style.setProperty('--pw', pw + 'px'); this.el.style.setProperty('--ph', ph + 'px');
      if (!this.scene) return;
      const q = { hi: 2.5, mid: 2, eco: 1.4 }[this.app.cfg.quality] || 2, dpr = Math.min(G.devicePixelRatio || 1, q) * (this.scale || 1), key = W + '|' + H + '|' + dpr;
      if (key !== this.sizeKey) { this.sizeKey = key; this.scene.size(W, H, dpr); }
      if (land) this.scene.frameRect(0, 40, on ? W * .64 : W - pw, H - 48); else this.scene.frameRect(0, 54, W, on ? H * .56 : H - ph - 58);
    }
    // Привести сцену и стенд к тому, что выбрано на экране.
    show() {
      const id = this.eid, inst = this.installed(id), S = this.scene;
      if (S) {
        S.engine(id, inst, this.stockKit(id));
        if (this.part) { S.preview(this.part, this.lv || (DR.kitOf(inst) === this.part || !DR.partById(this.part).kit ? this.lv : null)); S.view('part'); }
        else if (this.viewSet && this.viewSet !== 'part') S.view(this.viewSet); else S.view(this.tab === 'engines' ? 'engine' : this.tab === 'gears' ? 'car' : 'engine');
      }
      this._views(); this.setBench();
    }
    // Стенд слушает то, что на экране: примеренная деталь уже меняет звук и отклик.
    setBench() {
      const id = this.eid, inst = this.part ? DR.withPart(this.installed(id), this.part, this.lv) : this.installed(id), key = id + JSON.stringify(inst) + this.career.mode;
      if (this.benchKey === key) return;
      if(this.rev.on) this.stop(.11);
      this.benchKey = key;
      const c = this.career.compose(id, inst), cfg = this.bench.cfg, w = this.bench.world;
      for (const k of Object.keys(cfg)) if (!(k in c.cfg)) delete cfg[k];
      Object.assign(cfg, c.cfg); w.resetCar(); w.car.pt.tune = c.tune; w.events.length = 0;
      this.tachKey = null; this.pedal.hidden = !DR.motorUsable(id);
      w.resetExhaust();
    }

    // ---------- газ ----------
    gas(v) {
      const r = this.rev; if (v && (this.pedal.hidden || this.busy)) return;
      r.down = !!v; r.want = v; this.pedal.classList.toggle('on', r.down);
      if (v && !r.on) {
        r.on = true; r.peak = 0; r.plate = 0; r.thr=0; this.acc = 0; const w = this.bench.world; w.resetCar(); w.car.pt.rpm = this.bench.cfg.idleRpm; w.car.pt.mode = 'neutral'; w.car.pt.tune = this.career.compose(this.eid, this.part ? DR.withPart(this.installed(this.eid), this.part, this.lv) : this.installed(this.eid)).tune;
        this.app.audio.use(this.bench.cfg); this._tach(); this.el.classList.add('rev'); this.layout();
      }
      if(v && !this.el.classList.contains('rev')){this.el.classList.add('rev'); this.layout();}
      r.released=0;r.idling=0;
      this.pedalLabel.textContent=v?'100%':'удерживай';
    }
    stop(tau = .4) { const r = this.rev; if (!r.on) return; r.on = r.down = false; r.thr = r.want = 0; this.pedalLabel.textContent='удерживай'; this.pedal.classList.remove('on'); this.app.audio.hush(tau || .05); this.el.classList.remove('rev'); this.layout(); }
    _run(dt) {
      const r = this.rev, w = this.bench.world, cfg = this.bench.cfg, pt = w.car.pt;
      this.acc = Math.min(this.acc + dt, .1);
      const span=cfg.limiterRpm-cfg.idleRpm;
      const inertia=clamp(Math.sqrt(cfg.engineInertia*(cfg.inertiaK||1)/.14),.70,1.34);
      // Только стенд. Обратная связь от оборотов позволяет удерживать неполный газ.
      while(this.acc>=STEP){
        this.acc-=STEP;
        const rate=r.want>r.thr ? 10 : 16;
        r.thr+=(r.want-r.thr)*(1-Math.exp(-STEP*rate));
        if(!r.down && r.thr<.012)r.thr=0;
        const old=pt.rpm;
        w.step(STEP,{throttle:r.thr,dirX:0,dirY:0,hasDir:false,turn:0,neutral:true});
        const delta=pt.rpm-old;
        const target=cfg.idleRpm+span*r.thr;
        if(!r.down || r.want<.985){
          const gap=target-old;
          const freq=clamp((old-cfg.idleRpm)/span,0,1);
          const fall=span*(.108+.48*freq)/inertia;
          const settle=clamp(gap*6.2,-fall,span*1.28/inertia);
          const step=settle>0 && gap>span*.06 && r.down ? Math.min(settle*STEP,Math.max(0,delta)) : settle*STEP;
          pt.rpm=clamp(old+step,cfg.idleRpm,cfg.limiterRpm);
        }else if(delta>0){
          pt.rpm=Math.min(pt.rpm,old+span*2.08/inertia*STEP);
        }
      }
      if(r.down){
        const shown=Math.round(r.thr*100)+'%';
        if(this.pedalLabel.textContent!==shown)this.pedalLabel.textContent=shown;
      }
      const plate=pt.plate;
      let bang=null;
      for(const e of w.events)if(e.type==='afterfire' && (!bang||e.a>bang.a))bang=e;
      if(bang && bang.a>.67 && G.navigator?.vibrate)try{G.navigator.vibrate(12);}catch(_){}
      const a=this.app.audio;a.simT=w.time;a.update(w,w.events);w.events.length=0;
      this._gauge(pt, w.car.boost, cfg);
      if(!r.down){
        r.released+=dt;
        if(r.released>.82 && this.el.classList.contains('rev')){this.el.classList.remove('rev');this.layout();}
        r.idling=pt.rpm<=cfg.idleRpm+85 ? r.idling+dt : 0;
        if(r.idling>.88)this.stop(.25);
      }
      return { run: { zoom:r.down||r.released<.82, rpm: pt.rpm, redline: cfg.redlineRpm, load: pt.load, rotor: clamp(w.car.boost.rotor, 0, 1), plate }, bang };
    }
    _tach() {
      const c = this.bench.cfg, key = c.redlineRpm + '|' + c.limiterRpm + '|' + c.boostType; if (this.tachKey === key) return; this.tachKey = key;
      const max = Math.ceil((c.limiterRpm + 250) / 1000) * 1000, s = svg('svg', { viewBox: '0 0 240 200' }), A = v => (-210 + 240 * v / max) * Math.PI / 180, pt = (v, r) => [120 + Math.cos(A(v)) * r, 118 + Math.sin(A(v)) * r];
      const arc = (a, b, r) => { const p = pt(a, r), q = pt(b, r); return `M${p[0]} ${p[1]}A${r} ${r} 0 ${(b - a) / max * 240 > 180 ? 1 : 0} 1 ${q[0]} ${q[1]}`; };
      s.append(svg('path', { d: arc(0, max, 100), class: 'ta' }), svg('path', { d: arc(c.redlineRpm, max, 100), class: 'tr' }));
      this.tVal = svg('path', { d: arc(0, max, 100), class: 'tv', pathLength: 1, 'stroke-dasharray': '0 2' }); s.append(this.tVal);
      const st = max > 9000 ? 2000 : 1000; for (let v = 0; v <= max; v += 500) { const M = v % 1000 === 0, p = pt(v, 90), q = pt(v, M ? 80 : 85); s.append(svg('line', { x1: p[0], y1: p[1], x2: q[0], y2: q[1], class: v >= c.redlineRpm ? 'tk red' : 'tk' })); if (v % st === 0) { const t = pt(v, 68); s.append(svg('text', { x: t[0], y: t[1] + 4.5, class: 'tn' }, v / 1000)); } }
      this.needle = svg('g', { class: 'tneedle' }); this.needle.append(svg('path', { d: 'M108 -3L112 0L108 3L-14 4L-14 -4Z' })); s.append(this.needle, svg('circle', { cx: 120, cy: 118, r: 9, class: 'thub' }));
      this.tRpm = svg('text', { x: 120, y: 160, class: 'trpm' }); s.append(this.tRpm, svg('text', { x: 120, y: 174, class: 'tunit' }, 'об/мин'));
      if (c.boostType !== 'na') { s.append(svg('rect', { x: 70, y: 184, width: 100, height: 5, rx: 2.5, class: 'tbb' })); this.tBar = svg('rect', { x: 70, y: 184, width: 0, height: 5, rx: 2.5, class: 'tb' }); this.tBarT = svg('text', { x: 178, y: 190, class: 'tbt' }); s.append(this.tBar, this.tBarT); } else this.tBar = null;
      this.tMax = max; this.tach.replaceChildren(s);
    }
    _gauge(pt, b, c) {
      const f = clamp(pt.rpm / this.tMax, 0, 1); this.needle.setAttribute('transform', `translate(120 118) rotate(${(-210 + 240 * f).toFixed(2)}) scale(.82)`);
      this.tVal.setAttribute('stroke-dasharray', f.toFixed(4) + ' 2'); this.tach.classList.toggle('cut', pt.cut || pt.rpm > c.redlineRpm);
      const t = num(Math.round(pt.rpm / 50) * 50); if (this.tRpm.textContent !== t) this.tRpm.textContent = t;
      if (this.tBar) { this.tBar.setAttribute('width', (clamp(b.pressure, 0, 1) * 100).toFixed(1)); const x = dec(b.bar, 1) + ' бар'; if (this.tBarT.textContent !== x) this.tBarT.textContent = x; }
    }

    frame(dt) {
      this.time = (this.time || 0) + dt; let run = null, bang = 0; if (this.rev.on) ({ run, bang } = this._run(dt));
      const S = this.scene; if (!S) return;
      if (!run && !S.anim && this.queue.length) { const q = this.queue.shift(); if (!this.thumbs.has(q)) this.thumbs.set(q, S.thumb(...q.split('|').map((v, i) => i === 2 ? +v : v)).toDataURL()); for (const i of this.panel.querySelectorAll('img[data-k]')) if (i.dataset.k === q) { i.src = this.thumbs.get(q); i.classList.add('ok'); } }
      S.frame(dt, run, bang);
      // если видеочип не успевает, снижаем чёткость, а не плавность
      this.fT = (this.fT || 0) + dt; this.fN = (this.fN || 0) + 1; if (this.fT > 1.2) { const fps = this.fN / this.fT; this.fps = fps; if (fps < 48 && (this.scale || 1) > .62 && this.time > 3) { this.scale = (this.scale || 1) * .84; this.layout(); } this.fT = this.fN = 0; }
    }
    thumb(id, part, lv) { const i = h('img', 'th'), k = id + '|' + part + '|' + lv; i.dataset.k = k; i.alt = ''; if (this.thumbs.has(k)) { i.src = this.thumbs.get(k); i.classList.add('ok'); } else if (!this.queue.includes(k)) this.queue.push(k); return i; }

    // ---------- панель ----------
    report(inst, id = this.eid) { return DR.report(id, inst, this.career.mode); }
    render() {
      const P = this.P, id = this.eid; this.hBal.textContent = this.free ? '' : money(P.balance);
      this.hTitle.replaceChildren(h('b', null, DR.motorTitle(id)), h('small', null, this.free ? 'Свободный гараж, всё бесплатно' : 'Карьера'));
      const body = h('div', 'gbody'), foot = h('div', 'gfoot'); const keep = this.panel.querySelector('.gbody'), y = keep && this.lastView === this.tab + this.part ? keep.scrollTop : 0; this.lastView = this.tab + this.part;
      const head = h('div', 'ghead');
      if (!this.part) { const t = h('div', 'gtabs'); for (const [k, n] of [['engines', 'Моторы'], ['parts', 'Детали'], ['gears', 'Коробка']]) { const b = btn(k === this.tab ? 'on' : '', n, () => this.go(k)); b.disabled = k !== 'engines' && !this.career.engineId; b.setAttribute('aria-pressed', String(k === this.tab)); t.append(b); } head.append(t); }
      this['_' + (this.part ? 'detail' : this.tab)](head, body, foot);
      this.panel.replaceChildren(head, body, foot); body.scrollTop = y;
    }
    go(tab) { this.tab = tab; this.part = null; this.viewSet = null; if (tab !== 'engines') this.eid = this.career.engineId; this.render(); this.show(); }
    summary(cur, next) {
      const a = this.report(cur), b = this.report(next), s = h('div', 'stats'), same = Math.abs(a.hp - b.hp) < .05 && Math.abs(a.tq - b.tq) < .05;
      const cell = (n, hp, tq, cls) => { const e = h('div', cls); e.append(h('small', null, n), h('b', null, num(hp) + ' л.с.'), h('small', null, tq)); s.append(e); };
      cell('Сейчас', a.hp, num(a.tq) + ' Н·м'); cell('После установки', b.hp, num(b.tq) + ' Н·м', same ? '' : b.hp >= a.hp ? 'up' : 'down'); cell('Предел мотора', DR.engineDef(this.eid).maxHp, same ? '' : sign(b.hp - a.hp) + ' л.с.');
      return s;
    }
    // --- моторы ---
    _engines(head, body, foot) {
      const P = this.P, id = this.eid, def = DR.engineDef(id), fac = DR.report(id, {}, this.career.mode), kit = this.stockKit(id);
      const s = h('div', 'stats'); for (const [n, v, x] of [['Завод', num(fac.hp) + ' л.с.', num(fac.tq) + ' Н·м'], ['Предел', num(def.maxHp) + ' л.с.', 'с деталями'], ['Наддув', kit ? { twin: '2 турбины', turbo: 'Турбина', sc: 'Компрессор' }[kit] : 'Атмо', num(DR.factory(id, 'free').redlineRpm) + ' об/мин']]) { const e = h('div'); e.append(h('small', null, n), h('b', null, v), h('small', null, x)); s.append(e); }
      head.append(s, h('p', 'sub', def.trait));
      for (const e of DR.CATALOG) {
        const ready = DR.motorUsable(e.id), own = P.bought(e.id), act = this.career.engineId === e.id && own, r = DR.report(e.id, {}, this.career.mode), row = btn('gitem' + (e.id === id ? ' sel' : '') + (ready ? '' : ' soon'), null, () => { this.eid = e.id; this.viewSet = null; this.render(); this.show(); });
        const t = h('div', 'gx'); t.append(h('b', null, DR.motorTitle(e.id)), h('small', null, num(r.hp) + ' → ' + num(e.maxHp) + ' л.с.'));
        const p = h('div', 'gr'); p.append(h('b', act ? 'cy' : own ? '' : ready ? 'gold' : 'dim', !ready ? 'Скоро' : act ? 'На машине' : own ? (this.free ? 'Доступен' : 'Куплен') : money(P.enginePrice(e.id))));
        row.setAttribute('aria-pressed', String(e.id === id)); row.append(this.thumb(e.id, 'engine', 0), t, p); body.append(row);
      }
      const ready = DR.motorUsable(id), own = P.bought(id), act = own && this.career.engineId === id, cost = ready ? P.enginePrice(id) : 0, lack = cost - P.balance;
      const a = btn('act', !ready ? 'Скоро: ждём звук мотора' : act ? 'Стоит на машине' : own ? 'Поставить на машину' : lack > 0 ? 'Не хватает ' + money(lack) : 'Купить · ' + money(cost), () => this.takeEngine(id)); a.disabled = !ready || act || lack > 0;
      if (ready && !own) foot.append(btn('act alt', 'Тест-драйв', () => this.career.testDrive(id)));
      foot.append(act ? this.goBtn() : a);
    }
    takeEngine(id) {
      if (this.busy) return; const buy = !this.P.bought(id), r = this.free ? (this.career.chooseFree(id), { ok: true }) : this.P.buyEngine(id); if (!r.ok) return this.render();
      this.career.commit(); this.benchKey = null; this.fx('clank', .9, .75); this.fx('thump', .8, 1, .12); this.render(); this.show(); if (this.scene) { this.scene.shake = 2.2; this.scene.burst({ x: this.scene.eng.x, y: .55, z: 0 }, 30, true); }
      this.showDone(buy ? 'Мотор куплен' : 'Мотор установлен');
    }
    goBtn() { const d = DR.challengeById(this.career.lastId); return btn('act', (this.career.everRan ? 'Повторить ' : 'На старт · ') + d.short, () => { if (this.calm()) this.career.start(d.id); }); }
    // Кнопки сменяют друг друга на одном месте: второй удар двойного касания не должен нажать следующую.
    calm() { return performance.now() > (this.hold || 0); }
    // --- список деталей ---
    _parts(head, body, foot) {
      const P = this.P, id = this.eid, cur = this.installed(id); head.append(this.summary(cur, cur)); let kits = false; const base = this.report(cur);
      for (const p0 of DR.PARTS) {
        const p = DR.partInfo(p0.id, id), now = cur[p.id] | 0, own = P.owned(id, p.id), lv = now === 2 ? 2 : !now && own && !this.free ? own : now + 1;
        if (p.kit && !kits) { kits = true; body.append(h('p', 'sec', 'Наддув. На моторе стоит один комплект')); body.append(this._factoryRow(id, cur, base)); }
        const row = btn('gitem', null, () => this.openPart(p.id, lv)), t = h('div', 'gx'), n = h('b', null, p.title), pips = h('span', 'pips'); for (let i = 1; i <= 2; i++) pips.append(h('i', i <= now ? 'on' : i <= own && !this.free ? 'own' : ''));
        n.append(pips); t.append(n); const r = h('div', 'gr');
        if (now === 2) { t.append(h('small', 'cy', 'II на машине')); r.append(h('small', 'dim', 'максимум')); }
        else { const b = this.report(DR.withPart(cur, p.id, lv)), d = b.hp - base.hp, q = b.tq - base.tq, cost = P.price(id, p.id, lv); t.append(h('small', d >= 0 ? 'cy' : 'or', sign(d) + ' л.с. · ' + sign(q) + ' Н·м')); r.append(h('b', cost ? (cost > P.balance ? 'dim' : 'gold') : 'cy', cost ? money(cost) : this.free ? 'Примерить' : 'Куплено'), h('small', 'dim', 'ступень ' + DR.LEVEL_NAMES[lv])); }
        row.append(this.thumb(id, p.id, lv), t, r); body.append(row);
      }
      if (this.career.tuned) body.append(h('p', 'warn', 'В настройках сдвинуты ползунки мотора или наддува. На трассе цифры будут другими, здесь показан расчёт от завода.'));
      body.append(h('p', 'sub', 'Мощность и момент — расчёт игры на стенде: полный газ, установившийся наддув.')); foot.append(this.goBtn());
    }
    _factoryRow(id, cur, base) {
      const k = DR.kitOf(cur), f = this.stockKit(id), row = btn('gitem', null, () => { if (k) this.openPart(k, 0); }), t = h('div', 'gx'), r = h('div', 'gr'); t.append(h('b', null, 'Завод'), h('small', null, { twin: 'Штатные две турбины', turbo: 'Штатная турбина', sc: 'Штатный нагнетатель' }[f] || 'Атмосферный, без наддува'));
      if (k) { const b = this.report(DR.withPart(cur, k, 0)); r.append(h('b', 'cy', 'Бесплатно'), h('small', b.hp < base.hp ? 'or' : 'cy', sign(b.hp - base.hp) + ' л.с.')); } else { r.append(h('small', 'cy', 'на машине')); row.disabled = true; }
      row.append(f ? this.thumb(id, f, f === 'sc' ? 0 : 1) : h('span', 'th na', 'АТМО'), t, r); return row;
    }
    openPart(part, lv) { this.listTop=this.panel.querySelector('.gbody')?.scrollTop||0; this.part = part; this.lv = lv; this.viewSet = null; this.render(); this.layout(); this.show(); }
    // --- деталь ---
    _detail(head, body, foot) {
      const P = this.P, id = this.eid, p = DR.partInfo(this.part, id), cur = this.installed(id), now = cur[p.id] | 0, lv = this.lv, next = DR.withPart(cur, p.id, lv), same = lv === now, a = this.report(cur), b = this.report(next);
      const ttl = h('div', 'gttl'); ttl.append(btn('btn', '←', () => this.back()), h('b', null, p.kit && !lv ? 'Завод' : p.title), h('span', 'bal', this.free ? '' : money(P.balance))); head.append(ttl, this.summary(cur, next));
      const seg = h('div', 'levels'); for (let i = 0; i <= 2; i++) { const cost = P.price(id, p.id, i), o = btn('lv' + (i === lv ? ' on' : ''), null, () => { this.lv = i; this.render(); this.show(); }); o.append(h('b', null, i ? 'Ступень ' + DR.LEVEL_NAMES[i] : p.kit ? 'Завод' : 'Сток'), h('small', i && cost ? 'gold' : '', i === now && (i || !p.kit || !DR.kitOf(cur)) ? 'на машине' : cost ? money(cost) : i && !this.free ? 'куплено' : 'бесплатно')); o.setAttribute('aria-pressed', String(i === lv)); seg.append(o); }
      const note = [h('p', 'gnote', lv ? p.levels[lv - 1] + '. ' + p.note : p.kit ? 'Вернуть заводскую конфигурацию. Комплект останется в гараже.' : 'Снять деталь. Она останется в гараже, вернуть можно бесплатно.')];
      const other = DR.kitOf(cur), fk = this.stockKit(id);
      if (p.kit && lv && !same && (other && other !== p.id || !other && fk)) note.push(h('p', 'warn', 'Будет снят: ' + (other && other !== p.id ? DR.partInfo(other, id).title + ' ' + DR.LEVEL_NAMES[cur[other]] : { twin: 'заводской твин-турбо', turbo: 'заводская турбина', sc: 'заводской нагнетатель' }[fk]) + '. Разница посчитана относительно него.'));
      // сравнение: полоса показывает «после», риска — «сейчас»
      const cmp = h('div', 'gcmp'), line = (n, x, y, f, less) => { if (x == null && y == null) return; const e = h('div'), m = Math.max(x || 0, y || 0) || 1, d = (y || 0) - (x || 0), good = Math.abs(d) < m * .003 ? '' : (less ? d < 0 : d > 0) ? 'cy' : 'or'; e.append(h('span', null, n)); const v = h('b'); v.append(h('small', null, x == null ? '—' : f(x)), h('i', null, ' → '), h('span', x == null || y == null ? '' : good, y == null ? '—' : f(y))); e.append(v); const bar = h('div', 'cb ' + (x == null || y == null ? '' : good)), u = h('i'); u.style.width = (y || 0) / m * 100 + '%'; bar.append(u); if (x != null) { const t = h('em'); t.style.left = x / m * 100 + '%'; bar.append(t); } e.append(bar); cmp.append(e); };
      const nm = v => num(v) + ' Н·м', sec = v => dec(v, 2) + ' с';
      line('Тяга внизу, ' + num(a.lowRpm) + ' об/мин', a.low, b.low, nm); line('Раскрутка до 90% оборотов', a.rev, b.rev, sec, true); line('Наддув после повторного газа', a.spool, b.spool, sec, true); if (a.bar || b.bar) line('Давление наддува', a.bar, b.bar, v => dec(v, 2) + ' бар');
      const g = this.P.gears(id), slot = h('div', 'gwait', 'Считаю заезд на 300 м…'); cmp.append(slot); const tk = this.testKey = {};
      setTimeout(() => { if (this.testKey !== tk || !slot.isConnected) return; const x = DR.testRun(id, cur, this.career.mode, g), y = DR.testRun(id, next, this.career.mode, g); slot.remove(); if (x && y) line('300 м, пробный заезд', x.time, y.time, v => dec(v, 2) + ' с', true); }, 260);
      body.append(seg, this.chart(a.dyno, same ? null : b.dyno), ...note, cmp, h('p', 'sub', 'Это расчёт игры: стенд на полном газу и пробный заезд той же физикой, что на трассе.'));
      const cost = P.price(id, p.id, lv), lack = cost - P.balance, act = btn('act', same ? 'Установлено' : lack > 0 ? 'Не хватает ' + money(lack) : cost ? 'Купить и установить · ' + money(cost) : lv ? 'Установить' : p.kit ? 'Вернуть завод' : 'Снять деталь', () => this.fit()); act.disabled = same || lack > 0; foot.append(act);
    }
    // Мощность и момент двумя панелями с общей шкалой оборотов. Палец показывает значения.
    chart(a, b) {
      const W = 340, L = 34, R = 8, Hp = 68, gap = 25, box = h('div', 'gchart'), lg = h('div', 'lg'), max = a.rpm[a.rpm.length - 1], min = a.rpm[0], X = r => L + (W - L - R) * (r - min) / (max - min), s = svg('svg', { viewBox: `0 0 ${W} ${Hp * 2 + gap + 42}` });
      const val = h('div', 'lv0'); lg.append(h('span', 'k0', 'сейчас')); if (b) lg.append(h('span', 'k1', 'после установки')); box.append(val, lg);
      const nice = m => { const p = Math.pow(10, Math.floor(Math.log10(m))); return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map(k => k * p).find(v => v >= m * 1.04); }, marks = [];
      [['Мощность, л.с.', 'hp'], ['Момент, Н·м', 'tq']].forEach(([name, k], i) => {
        const y0 = 16 + i * (Hp + gap), top = nice(Math.max(...a[k], ...(b ? b[k] : []))), Y = v => y0 + Hp * (1 - Math.max(0, v) / top); s.append(svg('text', { x: L, y: y0 - 5, class: 'cl' }, name));
        for (let g = 0; g <= 2; g++) { const v = top * g / 2; s.append(svg('line', { x1: L, x2: W - R, y1: Y(v), y2: Y(v), class: 'cg' }), svg('text', { x: L - 5, y: Y(v) + 3.5, class: 'cy0' }, num(v))); }
        const path = d => 'M' + d.rpm.map((r, j) => X(r).toFixed(1) + ' ' + Y(d[k][j]).toFixed(1)).join('L');
        if (b) s.append(svg('path', { d: path(b) + 'L' + a.rpm.slice().reverse().map((r, j) => X(r).toFixed(1) + ' ' + Y(a[k][a.rpm.length - 1 - j]).toFixed(1)).join('L') + 'Z', class: 'cfill' }));
        s.append(svg('path', { d: path(a), class: 'c0' })); if (b) s.append(svg('path', { d: path(b), class: 'c1' })); marks.push([k, Y]);
      });
      const yb = 16 + Hp * 2 + gap; for (let r = Math.ceil(min / 1000) * 1000; r <= max; r += max > 9000 ? 2000 : 1000) s.append(svg('text', { x: X(r), y: yb + 13, class: 'cx' }, r / 1000)); s.append(svg('text', { x: W - R, y: yb + 25, class: 'cxu' }, 'обороты, × 1 000 об/мин'));
      const cur = svg('line', { y1: 16, y2: yb, class: 'cc' }), dots = marks.map(([, Y]) => [svg('circle', { r: 4, class: 'd0' }), b && svg('circle', { r: 4, class: 'd1' })]); s.append(cur, ...dots.flat().filter(Boolean));
      const at = r => { const i = clamp(Math.round((r - min) / 100), 0, a.rpm.length - 1), x = X(a.rpm[i]); cur.setAttribute('x1', x); cur.setAttribute('x2', x); marks.forEach(([k, Y], j) => { dots[j][0].setAttribute('cx', x); dots[j][0].setAttribute('cy', Y(a[k][i])); if (b) { dots[j][1].setAttribute('cx', x); dots[j][1].setAttribute('cy', Y(b[k][i])); } }); const f = (k, u) => num(a[k][i]) + (b ? ' → ' + num(b[k][i]) : '') + ' ' + u; val.replaceChildren(h('b', null, num(a.rpm[i]) + ' об/мин'), h('span', null, f('hp', 'л.с.')), h('span', null, f('tq', 'Н·м'))); };
      at((b || a).peakHpRpm); const mv = e => { const q = s.getBoundingClientRect(); at(min + ((e.clientX - q.left) / q.width * W - L) / (W - L - R) * (max - min)); }; s.addEventListener('pointerdown', mv); s.addEventListener('pointermove', e => { if (e.pointerType !== 'touch' || e.buttons) mv(e); });
      box.append(s); return box;
    }
    // --- коробка ---
    _gears(head, body, foot) {
      const P = this.P, id = this.eid, n = this.career.gears(), c = this.career.compose(id, this.installed(id)).cfg; head.append(this.summary(this.installed(id), this.installed(id)));
      body.append(h('p', 'gnote', 'Больше передач держат мотор у пика, меньше — реже рвут тягу. Перенастройка бесплатная.')); const seg = h('div', 'gn'); for (let i = 4; i <= 10; i++) { const b = btn(i === n ? 'on' : '', String(i), () => { this.career.setGears(i); this.fx('click', .7, 1); this.benchKey = null; this.render(); this.setBench(); }); b.setAttribute('aria-pressed', String(i === n)); seg.append(b); } body.append(seg);
      const box = h('div', 'gcmp'), v = g => c.redlineRpm / 60 * 2 * Math.PI * c.wheelRadius / (g * c.finalDrive) * 3.6, top = v(c.gears[c.gears.length - 1]); c.gears.forEach((g, i) => { const e = h('div'); e.append(h('span', null, (i + 1) + '-я · ' + dec(g, 2)), h('b', null, 'до ' + num(v(g)) + ' км/ч')); const bar = h('div', 'cb'), u = h('i'); u.style.width = v(g) / top * 100 + '%'; bar.append(u); e.append(bar); box.append(e); });
      const w = h('div', 'gwait', 'Считаю заезд на 300 м…'), tk = this.testKey = {}; setTimeout(() => { if (this.testKey !== tk || !w.isConnected) return; const r = DR.testRun(id, this.installed(id), this.career.mode, n); w.className = 'kv'; w.replaceChildren(h('span', null, '300 м, пробный заезд'), h('b', null, r ? dec(r.time, 2) + ' с' : '—')); }, 200); body.append(w, box); foot.append(this.goBtn());
    }

    // ---------- установка ----------
    fx(name, gain, rate, delay) { this.app.audio.fx(name, gain, rate, delay); }
    fit() {
      if (this.busy) return; const id = this.eid, part = this.part, lv = this.lv, before = this.report(this.installed(id)), r = this.P.install(id, part, lv); if (!r.ok) return this.render();
      this.stop(.05); this.career.commit(); const inst = this.installed(id), after = this.report(inst), p = DR.partInfo(part, id); this.part = null; this.benchKey = null; this.busy = true;
      this.el.classList.add('busy'); this.hBal.textContent = this.free ? '' : money(this.P.balance); this.layout();
      const end = () => { this.busy = false; this.el.classList.remove('busy'); this.render(); this.setBench(); this.showDone(lv ? p.title + ' ' + DR.LEVEL_NAMES[lv] : p.kit ? 'Завод' : p.title + ': сток', null, null, before, after); if (G.navigator && navigator.vibrate) try { navigator.vibrate([20, 40, 60]); } catch (e) {} };
      if (this.scene) { this.scene.view('part'); this._views(); this.scene.install(part, lv, inst, (n, g, q) => this.fx(n, g, q), end); } else { this.fx('clank', .9, .8); setTimeout(end, 350); }
    }
    showDone(title, big, sub, a, b) {
      this.hold=performance.now()+330;
      this.viewSet=null;
      this.layout(); this.show();
      const body=this.panel.querySelector('.gbody');
      if(a && body)body.scrollTop=this.listTop||0;
      const n=this.hTitle.querySelector('small');
      if(!n)return;
      const normal=n.textContent;
      n.textContent=a ? title+' · '+sign(b.hp-a.hp)+' л.с.' : title;
      n.style.color='#62e6c6';
      setTimeout(()=>{if(n.isConnected){n.textContent=normal;n.style.color='';}},1900);
    }
  }
  DR.Garage = Garage;
})(typeof window !== 'undefined' ? window : globalThis);
