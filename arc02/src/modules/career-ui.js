// Режимы «Карьера» и «Свободный заезд», экраны испытаний и результата, вход в гараж.
// Здесь собирается рабочая настройка машины: free — сохранённые настройки игрока,
// career — заводской мотор и купленные детали. Цены и расчёты — в progress.js.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {});
  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const btn = (cls, text, fn) => { const b = h('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };
  const money = v => String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + '\u00a0кр';
  // Заезды со счётом серии. Каждый знает свою карту и картинку: def.view.
  const RUNS = () => ({ traffic: DR.TrafficRun, chase: DR.ChaseRun });
  const ENDING = { wreck: 'Разбился', arrest: 'Задержан', quit: 'Заезд завершён', escape: 'Ушёл от погони' };
  // Настройки игрока, общие для обоих режимов: управление, звук, экран.
  const SHARED = Object.keys(DR.DEFAULTS).filter(k => /^(controls|handling|driftAngle|flick|steerSpeed|camPull|bovProfile|masterVol|engineVol|whistleVol|whistlePitch|airVol|flutterVol|bovVol|tireVol|whineVol|muted|scgTone|joyRadius|joyDead|gasPad|padThrottle|quality|autoResolution|camZoom|showDebug)$/.test(k));
  const PER_ENGINE = ['scg', 'gearVol'];                      // общие, но у каждого мотора свои
  const ENGINE_KEYS = ['power', 'peakTorque', 'redlineRpm', 'boostTorqueGain', 'boostType', 'maxBoostBar', 'turboInertia'];
  const KIT_KEYS = ['boostType', 'maxBoostBar', 'turboInertia'];
  // смена остальных настроек во время заезда делает результат несравнимым
  const SAFE_KEYS = /Vol$|^(muted|quality|autoResolution|camZoom|camPull|showDebug|joyRadius|joyDead|gasPad|padThrottle|scg|scgTone|whistlePitch|controls)$/;

  class Career {
    constructor(root, app, linked) {
      this.app = app; this.root = root;
      this.free = Object.assign({}, app.cfg);                  // настройки свободного режима
      this.prog = { career: new DR.Progress(), free: new DR.Progress(null, true) };
      const saved = this.prog.career.data.mode;
      this.mode = linked ? 'free' : saved || 'free';           // ссылка на мотор открывает свободный режим
      this.challenge = null; this.result = null; this.view = null; this.test = null; this.from = null;
      this.lastId = DR.CHALLENGES[0].id;
      this.freezeT = 0; this.wasPaused = false;
      const bar = root.querySelector('.btns');
      this.bGarage = btn('btn', '🔧', () => this.open('garage')); this.bGarage.title = 'Гараж';
      this.bRace = btn('btn', '🏁', () => this.open('list')); this.bRace.title = 'Испытания';
      bar.prepend(this.bRace, this.bGarage);
      // строка заезда
      const hud = this.hud = h('div', 'chal'); hud.hidden = true;
      this.hTime = h('b', null, '0.00'); this.hInfo = h('span');
      hud.append(this.hTime, this.hInfo,
        btn('btn', '⟲', () => this.start(this.challenge.def.id)), btn('btn', '⏸', () => this.open('pause')));
      hud.children[2].title = 'Заново'; hud.children[3].title = 'Пауза';
      this.count = h('div', 'count'); this.count.hidden = true;
      this.demo = h('div', 'chal'); this.demo.hidden = true; this.hDemo = h('span'); this.demo.append(this.hDemo, btn('act', 'В гараж', () => this.open('garage')));
      this.sheet = h('div', 'sheet'); this.sheet.hidden = true;
      root.append(hud, this.demo, this.count, this.sheet);
      this.garage = new DR.Garage(root, this);
      if (linked && this.free.engine) this.prog.free.activate(this.free.engine);
      this.apply();
      if (!linked && !saved) this.open('mode'); else if (this.mode === 'career' && !this.engineId) this.open('mode');
    }

    get progress() { return this.prog[this.mode]; }
    get engineId() { return this.mode === 'free' ? this.free.engine : this.prog.career.active; }
    get everRan() { return Object.keys(this.progress.data.last).length > 0; }
    get running() { const c = this.challenge; return !!c && c.state !== 'done' && c.state !== 'aborted'; }
    get paused() {
      if (this.garage.active) return true;
      if (this.view === 'result') return this.freezeT <= 0;
      return !!this.view || (this.running && this.app.ui.settings.classList.contains('open'));
    }

    // ---------- настройка машины ----------
    _freeFor(id) { const f = Object.assign({}, this.free); f.gears = this.free.gears.slice(); DR.chooseEngine(f, id); return f; }
    // Полная настройка мотора id с набором деталей inst в текущем режиме.
    compose(id, inst) {
      const f = this._freeFor(id), b = DR.build(id, inst, this.mode);
      let c;
      if (this.mode === 'free') c = Object.assign(f, b.set);
      else {
        c = Object.assign({}, DR.factory(id, 'career'), b.set);
        for (const k of SHARED) c[k] = f[k];
        for (const k of PER_ENGINE) c[k] = f[k];
        DR.setGears(c, this.prog.career.gears(id));
      }
      return { cfg: c, tune: b.tune };
    }
    // Привести машину к активному мотору. cfg меняется на месте: на него смотрят физика, звук и экран.
    apply() {
      const cfg = this.app.cfg, id = this.test || this.engineId || DR.starterId();
      const c = this.compose(id, this.test ? {} : this.progress.installed(id));
      for (const k of Object.keys(cfg)) if (!(k in c.cfg)) delete cfg[k];
      Object.assign(cfg, c.cfg);
      this.app.world.car.pt.tune = c.tune;
    }
    // Сменился мотор или сборка: пересобрать машину и сбросить состояние силовой установки.
    commit() { this.apply(); this.app.ui._refreshControls(); this.app.settingsChanged('engine'); this.save(); }
    save() { return DR.saveSettings(this.free); }
    chooseFree(id) {
      if (!DR.motorUsable(id)) return;
      DR.chooseEngine(this.free, id); this.prog.free.activate(id); this.apply();
    }
    gears() { return this.mode === 'free' ? this.free.gearCount : this.prog.career.gears(this.engineId); }
    setGears(n) {
      if (this.mode === 'free') DR.setGears(this.free, n); else this.prog.career.setGears(this.engineId, n);
      this.apply(); this.app.ui._refreshControls(); this.app.settingsChanged('gearCount'); this.save();
    }
    // Ползунок сдвинут: cfg уже изменён, переносим значение в сохраняемые настройки.
    settingsChanged(key) {
      const { cfg } = this.app, F = this.free;
      if (key === '*') {
        if (this.mode === 'free') { DR.resetSettings(F); DR.syncEngine(F); for (const e of Object.values(this.prog.free.data.engines)) e.installed = {}; this.prog.free.activate(F.engine); }
        else for (const k of SHARED) F[k] = DR.DEFAULTS[k];
        this.apply(); this.app.ui._refreshControls();
      } else if (key === 'engine') { /* мотор сменили через chooseFree или гараж */ }
      else if (!key) for (const k of SHARED) F[k] = cfg[k];
      else if (SHARED.includes(key)) F[key] = cfg[key];
      else if (PER_ENGINE.includes(key)) { const back = F.engine; DR.chooseEngine(F, cfg.engine); F[key] = cfg[key]; DR.chooseEngine(F, back); }
      else if (this.mode === 'free') {
        // ручной наддув отменяет комплект из свободного гаража, остальные детали остаются
        const id = F.engine, P = this.prog.free, kit = DR.kitOf(P.installed(id));
        if (kit && KIT_KEYS.includes(key)) { for (const k of KIT_KEYS) F[k] = cfg[k]; P.install(id, kit, 0); } else F[key] = cfg[key];
        if (key === 'gearCount' || key === 'redlineRpm') DR.syncEngine(F);
        if (kit && KIT_KEYS.includes(key) || key === 'gearCount' || key === 'redlineRpm') { this.apply(); this.app.ui._refreshControls(); }
      }
      if (key && SAFE_KEYS.test(key)) return;
      if (key && this.running) this.abort();
    }
    // Свободный режим: ползунки мощности сдвинуты относительно завода.
    get tuned() {
      if (this.mode !== 'free' || !this.engineId) return false;
      const f = DR.factory(this.engineId, 'free'); return ENGINE_KEYS.some(k => this.free[k] !== f[k]);
    }

    setMode(m) {
      this.abort(); this.test = null; this.mode = m; this.prog.career.data.mode = m; this.prog.career.save();
      this.commit(); this.close(); this.app.resetCar(); this.app.ui.showCareer(m === 'career');
      if (m === 'career' && !this.engineId) this.open('garage');
    }

    // ---------- ввод и заезд ----------
    // На отсчёте можно газовать на нейтрали, после финиша газ закрыт.
    filter(inp) {
      const c = this.challenge;
      if (!c) return inp;
      if (c.state === 'done') return { throttle: 0, dirX: 0, dirY: 0, hasDir: false, neutral: false };
      if (c.blocksDrive) return { throttle: inp.throttle, dirX: 0, dirY: 0, hasDir: false, neutral: true };
      return inp;
    }
    step(dt) {
      const c = this.challenge;
      if (!c) return;
      if (c.state === 'done') { this.freezeT -= dt; return; }
      if (c.step(this.app.world, dt) === 'finish') this._finish(c);
    }
    _finish(c) {
      {
        this.result = this.progress.finish(c.run);
        this.freezeT = 0.5;                // машина докатывается за карточкой результата
        this.app.input.reset();
        this.open('result');
      }
    }
    start(id) {
      const def = DR.challengeById(id); if (!def) return;
      const app = this.app, eng = this.engineId;
      if (!eng) return this.open('garage');
      this.lastId = id; this.result = null; this.test = null;
      this.save();                         // мотор, выбранный по ссылке, должен пережить перезагрузку
      this.abort(); this.close();
      app.ui.toggleSettings(false);
      this.apply();
      if (def.kind === 'mode') {
        const run = new (RUNS()[id])(app.world, def, { engine: eng, build: this.progress.buildLabel(eng), seed: this.seed });
        if (!app.showRun(run)) { app.placeCar(); return this.open('nogl'); }
        app.placeCar(); run.attach(); this.challenge = run; app.ui.hideHint(); return;
      }
      app.placeCar({ x: def.x, y: def.spawnY, h: -Math.PI / 2 });
      this.challenge = new DR.Challenge(def, eng, this.progress.buildLabel(eng));
      app.ui.hideHint();
    }
    // Бесплатная поездка на любом готовом моторе: без денег и рекордов.
    testDrive(id) {
      this.close(); this.abort(); this.test = id;
      this.commit(); this.app.resetCar(); this.app.ui.hideHint();
      this.hDemo.textContent = 'Тест-драйв: ' + DR.motorTitle(id) + '. Без денег и рекордов.';
    }
    // Заезд режима держит машину на своей карте: при выходе возвращаем её на полигон.
    abort() { const c = this.challenge; this.challenge = null; if (!c) return; c.abort(); if (c.def.kind === 'mode') { this.app.showRun(null); this.app.placeCar(); } }
    leave() { this.abort(); this.close(); this.app.resetCar(); }
    // Завершить заезд из паузы: в итог идут только закрытые очки.
    quit() { const c = this.challenge; this.close(); c.end('quit', .2); }

    // ---------- экраны ----------
    open(view) {
      if (view === 'pause' && (!this.running || this.garage.active)) return;
      const test = this.test;
      if (view === 'garage' || view === 'list' || view === 'mode') { if (this.running) this.abort(); if (test) { this.test = null; this.commit(); this.app.resetCar(); } }
      this.app.input.reset(); this.app.ui.settings.classList.remove('open');
      if (view === 'garage') {
        this.from = this.view; this.close(); if (this.from === 'result') this.app.resetCar();
        this.garage.open(test ? 'engines' : null); if (test) { this.garage.eid = test; this.garage.render(); this.garage.show(); }
        return;
      }
      this.view = view;
      this.sheet.hidden = false; this.sheet.dataset.view = view;
      this.render();
    }
    close() {
      if (this.garage.active) this.garage.close();
      if (this.challenge && this.challenge.state === 'done') this.abort();
      this.view = null; this.sheet.hidden = true; this.sheet.replaceChildren(); this.app.input.reset();
    }
    // Из гаража — туда, откуда пришли: после финиша к последнему испытанию, иначе на полигон.
    leaveGarage() {
      this.garage.close();
      if (!this.engineId) return this.open('mode');
      if (this.from === 'result' || this.from === 'list') this.open('list');
    }
    // Закрыть меню: после остановленного заезда вернуть машину на полигон.
    exit() { const moved = this.view === 'result'; this.close(); if (moved) this.app.resetCar(); }

    render() {
      const card = h('div', 'card');
      const head = h('div', 'chead');
      const over = this.view === 'result' && this.challenge.run.reason;
      const title = over ? ENDING[over] : { list: 'Испытания', result: 'Финиш', pause: 'Пауза', mode: 'ARC 02', nogl: 'Нет 3D', wave: 'Отрыв!' }[this.view];
      head.append(h('b', null, title));
      if (this.view !== 'mode' && this.mode === 'career') head.append(h('span', 'bal', money(this.progress.balance)));
      if (this.view !== 'pause' && this.view !== 'wave' && !(this.view === 'mode' && (!this.prog.career.data.mode || !this.engineId))) { const x = btn('btn', '✕', () => this.exit()); x.title = 'Закрыть'; head.append(x); }
      card.append(head);
      this['_' + this.view](card);
      if (!this.progress.persistent) card.append(h('div', 'warn', 'Память браузера недоступна: деньги и детали сохранятся только до закрытия игры.'));
      this.sheet.replaceChildren(card);
    }

    _mode(card) {
      const C = this.prog.career, card2 = (m, title, text, sub, act) => { const b = btn('mode' + (m === 'career' ? ' main' : ''), null, () => this.setMode(m)); b.append(h('b', null, title), h('span', null, text), h('small', null, sub), h('i', null, act)); card.append(b); };
      const own = C.active;
      card2('career', 'Карьера', 'Купи первый мотор, проезжай испытания, собирай машину по деталям.',
        own ? DR.motorTitle(own) + ' · ' + C.buildLabel(own) + ' · ' + money(C.balance) : 'На старте ' + money(C.balance), own ? 'Продолжить' : 'Начать');
      card2('free', 'Свободный заезд', 'Все моторы, детали и ползунки открыты. Без денег и рекордов.', DR.motorName(this.free), 'Кататься');
    }

    _list(card) {
      const id = this.engineId, P = this.progress, career = this.mode === 'career';
      const m = h('div', 'mline'); m.append(h('p', 'sub', (id ? DR.motorTitle(id) + ' · ' + P.buildLabel(id) : 'Мотор ещё не куплен')), btn('lnk', career ? 'Карьера ⇄' : 'Свободный ⇄', () => this.open('mode'))); m.lastChild.title = 'Сменить режим'; card.append(m);
      for (const d of DR.CHALLENGES) {
        const row = h('div', 'item'), txt = h('div', 'grow'), first = !P.data.cleared[d.id], last = id && P.lastResult(d.id, id);
        txt.append(h('b', null, d.title), h('small', null, d.goal));
        if (d.kind === 'mode') {
          const best = career ? P.modeRecord(d.id) : last ? last.score : null;
          txt.append(h('small', null, (career ? 'Рекорд: ' : 'Прошлый заезд: ') + (best === null || best === undefined ? '—' : DR.fmtNum(best) + ' очков')));
          row.append(txt, btn('act', id ? 'Старт' : 'В гараж', () => this.start(d.id))); row.dataset.id = d.id; card.append(row); continue;
        }
        if (career) txt.append(h('small', null, 'Рекорд: ' + DR.fmtTime(id ? P.record(d.id, id) : null)), h('small', 'gold', 'Награда: ' + money(first ? d.reward.first : d.reward.repeat)));
        else txt.append(h('small', null, 'Прошлый заезд: ' + DR.fmtTime(last ? last.time : null)), h('small', null, 'Без денег и рекордов'));
        row.append(txt, btn('act', id ? 'Старт' : 'В гараж', () => this.start(d.id)));
        card.append(row);
      }
      card.append(btn('act alt', 'Гараж', () => this.open('garage')));
    }

    _pause(card) {
      const c = this.challenge, mode = c.def.kind === 'mode';
      card.append(btn('act', 'Продолжить', () => this.close()),
        btn('act alt', 'Заново', () => this.start(c.def.id)));
      if (mode) { card.append(btn('act alt', 'Завершить заезд', () => this.quit())); if (c.series.base) card.append(h('p', 'sub', 'Незакрытая серия при выходе не засчитывается. В итог пойдёт ' + DR.fmtNum(c.series.banked) + '.')); }
      card.append(
        btn('act alt', 'Выйти на полигон', () => this.leave()));
    }

    _result(card) {
      const r = this.result, run = this.challenge.run, def = this.challenge.def;
      const row = (a, b, cls) => { const e = h('div', 'kv'); e.append(h('span', null, a), h('b', cls, b)); card.append(e); };
      if (def.kind === 'mode') return this._score(card, r, run, def, row);
      card.append(h('div', 'big', DR.fmtTime(run.time)));
      if (r.pb) card.append(h('div', 'badge', r.prevBest === null ? 'Первый результат' : 'Новый рекорд'));
      row('Скорость на финише', Math.round(run.speed) + ' км/ч');
      if (r.sandbox) card.append(h('p', 'sub', 'Свободный заезд: без денег и рекордов.'));
      else { row('Личный рекорд', DR.fmtTime(r.best)); row('Заработано', '+' + money(r.reward), 'gold'); }
      if (r.prev) {
        const d = run.time - r.prev.time;
        const cmp = h('div', 'cmp');
        const line = (n, b, t) => { const e = h('div', 'kv'); e.append(h('span', null, n + ' · ' + b), h('b', null, DR.fmtTime(t))); return e; };
        cmp.append(line('Прошлый', String(r.prev.build), r.prev.time), line('Сейчас', run.build, run.time),
          h('div', d <= 0 ? 'good' : 'bad', (d <= 0 ? '−' : '+') + Math.abs(d).toFixed(3) + ' с'));
        card.append(cmp);
      } else row('Сборка', run.build);
      const f = h('div', 'two');
      f.append(btn('act alt', 'В гараж', () => this.open('garage')), btn('act', 'Ещё раз', () => this.start(def.id)));
      card.append(f);
    }

    _score(card, r, run, def, row) {
      card.append(h('div', 'big', DR.fmtNum(run.score)));
      if (r.pb) card.append(h('div', 'badge', r.prevBest === null ? 'Первый рекорд' : 'Новый рекорд'));
      row('Лучшая серия', DR.fmtNum(run.best)); row('Дистанция', DR.fmtDist(run.dist)); row('Время', Math.floor(run.time / 60) + ':' + String(Math.floor(run.time % 60)).padStart(2, '0'));
      for (const [a, b] of run.extra || []) row(a, b); const m = this.app.meter; if (this.app.cfg.showDebug && m.n) { row('Кадр: середина / p95 / худший', m.text); row('Машин и память', m.cars + (m.mem ? ' · ' + Math.round(m.mem) + ' МБ' : '')); }
      if (r.sandbox) card.append(h('p', 'sub', 'Свободный заезд: рекорд карьеры не меняется.')); else if (!r.pb) row('Рекорд', r.best === null ? '—' : DR.fmtNum(r.best));
      const f = h('div', 'two'); f.append(btn('act alt', 'В гараж', () => this.open('garage')), btn('act', 'Ещё раз', () => this.start(def.id))); card.append(f);
    }
    _wave(card) {
      const c = this.challenge, L = Math.min(5, c.level + 1); card.append(h('div', 'big', '+' + DR.fmtNum(DR.MODES.chase.escape)), h('p', 'sub', 'Полиция потеряла тебя. Очки заезда: ' + DR.fmtNum(c.series.banked) + '. Следующая волна начнётся с розыска ' + '★'.repeat(L) + '.'));
      const f = h('div', 'two'); f.append(btn('act alt', 'Завершить', () => { this.close(); c.finish(); }), btn('act', 'Следующая волна', () => { this.close(); c.next(); })); card.append(f);
    }
    _nogl(card) { card.append(h('p', 'sub', 'Браузер не дал включить 3D-графику. Закрой лишние вкладки и попробуй ещё раз. Остальные заезды работают.'), btn('act alt', 'К испытаниям', () => this.open('list'))); }

    // Раз в кадр.
    update() {
      if (this.running && this.challenge.choice && !this.view) this.open('wave');
      const c = this.challenge, on = this.running, set = (e, v) => { if (e.textContent !== v) e.textContent = v; };
      if (this.hud.hidden === on) { this.hud.hidden = !on; this.root.classList.toggle('run', on); }
      const demo = !!this.test && !on; if (this.demo.hidden === demo) { this.demo.hidden = !demo; this.root.classList.toggle('run', on || demo); }
      const counting = on && c.state === 'countdown';
      if (this.count.hidden === counting) this.count.hidden = !counting;
      if (counting) set(this.count, String(Math.max(1, Math.ceil(c.t))));
      const mode = on && c.def.kind === 'mode'; if (this.hud.classList.contains('pts') !== mode) { this.hud.classList.toggle('pts', mode); this.root.classList.toggle('arena', mode); }
      if (mode) { set(this.hTime, DR.fmtNum(c.series.banked)); set(this.hInfo, c.info ? c.info() : DR.fmtDist(c.dist)); }
      else if (on) {
        set(this.hTime, c.elapsed.toFixed(2));
        const left = Math.max(0, Math.round(this.app.world.car.y - c.def.finishY));
        set(this.hInfo, counting ? c.def.goal : c.state === 'armed' ? 'Вперёд! Время пойдёт с линии' : 'до финиша ' + left + ' м');
      }
      const p = this.paused && !this.garage.active;   // в гараже звук идёт со стенда
      if (p !== this.wasPaused) { this.wasPaused = p; this.app.audio.setDuck(p ? 0 : 1); }
    }
  }
  Career.SHARED = SHARED.concat(PER_ENGINE);
  DR.Career = Career;
})(typeof window !== 'undefined' ? window : globalThis);
