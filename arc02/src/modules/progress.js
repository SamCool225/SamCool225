// Карьерные данные и логика без DOM: каталог моторов и деталей, стенд, калибровка,
// прогресс игрока, испытания. Все цены и коэффициенты — данные для быстрой правки.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {});
  const { clamp } = DR.util;
  const HP_PER_KW = 1.35962, H = 1 / 120;

  // Испытания. Координаты в метрах, движение к меньшему Y.
  DR.CHALLENGES = [
    { id: 'straight300', title: 'Прямая 300 м', short: '300 м', goal: 'Проехать 300 м на время',
      x: -70, startY: 55, finishY: -245, halfWidth: 14, spawnY: 63, countdown: 3,
      reward: { first: 500, repeat: 200 } },
    // kind: 'mode' — счёт серии вместо времени, без кредитов
    { id: 'traffic', kind: 'mode', title: 'Трафик', short: 'Трафик', goal: 'Обгоняй впритирку, держи серию, не разбейся', view: 'road' },
    { id: 'chase', kind: 'mode', title: 'Погоня', short: 'Погоня', goal: 'Уходи от полиции: дрифт, прорывы, отрыв', view: 'city' },
  ];
  DR.challengeById = id => DR.CHALLENGES.find(c => c.id === id) || null;

  // ---------- моторы ----------
  // maxHp — предел мотора. costMult — множитель цен деталей. boost — заводской наддув в карьере.
  // intakePin — прибавка впуска I / II в л.с., закреплённая автором после этапа 1.
  // Она не меняется, даже если пересмотреть maxHp. Без intakePin действует доля из таблицы.
  DR.START_CREDITS = 1000;
  DR.CATALOG = [
    { id: 'i16', price: 1000, maxHp: 420, costMult: 1, mass: 1120, boost: 'na', layout: 'i4',
      trait: 'Лёгкий и отзывчивый. Живёт на верхах, просит турбину.' },
    { id: 'v8', price: 4000, maxHp: 900, costMult: 1, mass: 1300, boost: 'na', layout: 'v8', intakePin: [24.1, 48.1],
      trait: 'Ровная тяга с самого низа. Прощает ошибки.' },
    { id: 'rx7', price: 9000, maxHp: 900, costMult: 1.4, mass: 1230, boost: 'turbo', layout: 'rotary',
      trait: 'Два ротора и две турбины. Слабый низ, длинная полка до отсечки.' },
    { id: 'camaro', price: 10000, maxHp: 1000, costMult: 1.5, mass: 1300, boost: 'na', layout: 'v8', intakePin: [21.6, 43.2],
      trait: 'Большой атмосферный V8. Тянет сразу и везде.' },
    { id: 'skyline', price: 12000, maxHp: 1100, costMult: 1.6, mass: 1300, boost: 'turbo', layout: 'i6', intakePin: [28.9, 57.9],
      trait: 'Рядная шестёрка с двумя турбинами. Подхват в середине.' },
    { id: 'hellcat', price: 18000, maxHp: 1500, costMult: 2, mass: 1300, boost: 'sc', layout: 'v8', intakePin: [33.0, 66.1],
      trait: 'Компрессор воет с холостых. Момент как у тягача.' },
    { id: 'v12', price: 22000, maxHp: 1600, costMult: 2.2, mass: 1300, boost: 'na', layout: 'v12', intakePin: [38.8, 77.5],
      trait: 'Двенадцать цилиндров, гладкий разгон до 9 000.' },
    { id: 'race13', price: 30000, maxHp: 1900, costMult: 2.6, mass: 1300, boost: 'na', layout: 'v12', intakePin: [43.2, 86.4],
      trait: 'Гоночный V12. Вся мощность живёт выше 10 000.' },
  ];
  DR.engineDef = id => DR.CATALOG.find(e => e.id === id) || null;
  // Пока для 1.6 нет звука, первым мотором карьеры временно служит V8 за те же 1 000.
  DR.starterId = () => DR.motorUsable('i16') ? 'i16' : 'v8';

  // ---------- детали ----------
  // share — доля запаса мощности на ступени II, ступень I даёт половину.
  // shape(f) — где по оборотам (f = rpm/redline) работает прибавка.
  // set(lv) — что ещё меняется в силовой установке. kit — комплект наддува, ставится один.
  const smooth = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  DR.PARTS = [
    { id: 'intake', title: 'Впуск', prices: [400, 900], share: .08,
      note: 'Больше воздуха на средних и высоких оборотах.',
      levels: ['Спортивный фильтр и алюминиевый патрубок', 'Карбоновый ресивер с короткими дудками'],
      shape: f => .25 + .75 * smooth(f, .3, .72) },
    { id: 'plugs', title: 'Свечи', prices: [200, 450], share: .04,
      note: 'Небольшая прибавка везде, газ отзывается острее.',
      levels: ['Иридиевые свечи', 'Гоночные свечи и усиленные катушки'],
      shape: () => 1, set: lv => ({ thrExp: lv === 2 ? .48 : .54 }) },
    { id: 'pistons', title: 'Поршневая', prices: [600, 1200], share: .15,
      note: 'Плотнее сжатие, больше тяги в середине диапазона.',
      levels: ['Кованые поршни', 'Кованые поршни и H-образные шатуны'],
      shape: f => .62 + .38 * Math.exp(-Math.pow((f - .5) / .22, 2)) },
    { id: 'crank', title: 'Коленвал', prices: [700, 1400], share: .09,
      note: 'Легче вращающиеся массы, мотор быстрее набирает обороты.',
      levels: ['Облегчённый вал', 'Вал из цельной заготовки, лёгкий маховик'],
      shape: f => .7 + .3 * smooth(f, .2, .6), set: lv => ({ inertiaK: lv === 2 ? .66 : .82 }) },
    { id: 'head', title: 'Головка блока', prices: [800, 1600], share: .14,
      note: 'Момент дольше держится перед отсечкой.',
      levels: ['Доработанные каналы, спортивные валы', 'Фрезерованная головка, злые валы, разрезные шестерни'],
      shape: f => .45 + .55 * smooth(f, .5, .95), set: lv => ({ bridgePort: lv === 2 }) }, // bridgePort читает только звук 13B
    { id: 'turbo', kit: true, title: 'Турбо', prices: [1500, 3000], share: .45,
      note: 'Сначала ждёт, потом бьёт.',
      levels: ['Одна турбина среднего размера', 'Одна огромная турбина и толстый интеркулер'],
      set: lv => ({ boostType: 'turbo', turboLayout: 'single', turboInertia: lv === 2 ? 1.55 : 1.25,
        spoolMap: lv === 2 ? [.24, 1.38, .40, .24] : [.32, 1.26, .34, .24], surgeDropTau: .40 }) },
    { id: 'twin', kit: true, title: 'Твин-турбо', prices: [2200, 4400], share: .50,
      note: 'Давление возвращается почти сразу, пик выше всех.',
      levels: ['Две компактные турбины', 'Две турбины на шарикоподшипниках'],
      set: lv => ({ boostType: 'turbo', turboLayout: 'twin', turboInertia: lv === 2 ? .52 : .60,
        spoolMap: [.62, 1.12, .20, .26], surgeDropTau: .27 }) },
    { id: 'sc', kit: true, title: 'Нагнетатель', prices: [1800, 3600], share: .40,
      note: 'Тянет с самого низа без паузы. Отбирает часть силы на привод и воет.',
      levels: ['Компактный нагнетатель', 'Большой двухроторный нагнетатель'],
      set: () => ({ boostType: 'sc', scRoots: true }) },
  ];
  // У роторного мотора свои названия тех же покупок.
  const ROTARY = {
    pistons: { title: 'Роторы и уплотнения', note: 'Плотнее камеры, больше тяги в середине диапазона.',
      levels: ['Усиленные уплотнения', 'Облегчённые роторы и керамические уплотнения'] },
    crank: { title: 'Эксцентриковый вал', levels: ['Облегчённый вал', 'Вал из цельной заготовки, лёгкий маховик'] },
    head: { title: 'Доработка каналов', note: 'Окна больше, мотор дольше тянет перед отсечкой.',
      levels: ['Street Port', 'Bridge Port. Рваный холостой ход'] },
  };
  const KITS = DR.PARTS.filter(p => p.kit).map(p => p.id);
  DR.partById = id => DR.PARTS.find(p => p.id === id) || null;
  DR.partInfo = (id, engine) => {
    const p = DR.partById(id), e = DR.engineDef(engine);
    return p && e && e.layout === 'rotary' && ROTARY[id] ? Object.assign({}, p, ROTARY[id])
      : p && id === 'head' && e && /^v/.test(e.layout) ? Object.assign({}, p, { title: 'Головки блока' }) : p;
  };
  DR.LEVEL_NAMES = ['Сток', 'I', 'II'];
  DR.kitOf = inst => KITS.find(k => inst && inst[k] > 0) || null;
  // Новый набор деталей после установки ступени. Комплекты наддува исключают друг друга.
  DR.withPart = (inst, part, lv) => {
    const next = Object.assign({}, inst);
    if (KITS.includes(part) && lv > 0) for (const k of KITS) delete next[k];
    if (lv > 0) next[part] = lv; else delete next[part];
    return next;
  };

  // ---------- стенд ----------
  // Установившийся наддув по оборотам при полном газе. Доля давления от величины
  // наддува не зависит, поэтому один прогон годится для подбора любого давления.
  const sweeps = new Map();
  function sweep(cfg) {
    const key = [cfg.engine, cfg.boostType, cfg.turboLayout || '', cfg.spoolMap || '', cfg.turboInertia, cfg.turboBaseInertia,
      cfg.turboSpool, cfg.turboDrag, cfg.redlineRpm, cfg.limiterRpm, cfg.idleRpm, !!cfg.scRoots, cfg.scParasitic, cfg.peakTorque, cfg.power].join('|');
    let s = sweeps.get(key);
    if (s) return s;
    s = { rpm: [], p: [], par: [] };
    const b = new DR.Boost();
    for (let rpm = Math.ceil(cfg.idleRpm / 100) * 100; rpm <= cfg.limiterRpm; rpm += 100) {
      b.reset();
      if (cfg.boostType !== 'na') for (let i = 0; i < 360; i++) b.update(H, 1, rpm, 1, cfg);
      s.rpm.push(rpm); s.p.push(b.pressure); s.par.push(b.parasitic);
    }
    if (sweeps.size > 200) sweeps.clear();
    sweeps.set(key, s);
    return s;
  }
  // Кривые момента и мощности. Считает тот же Powertrain.engineTorque, что и заезд.
  const bench = new DR.Powertrain();
  DR.dyno = function (cfg, tune) {
    const s = sweep(cfg), bar = DR.maxBar(cfg);
    const out = { rpm: s.rpm, tq: [], hp: [], bar: [], peakHp: 0, peakTq: 0, peakHpRpm: 0, peakTqRpm: 0 };
    bench.tune = tune || null;
    for (let i = 0; i < s.rpm.length; i++) {
      const rpm = s.rpm[i];
      bench.boost.bar = s.p[i] * bar; bench.boost.parasitic = s.par[i];
      const tq = bench.engineTorque(rpm, 1, cfg), hp = tq * rpm / 9550 * HP_PER_KW;
      out.tq.push(tq); out.hp.push(hp); out.bar.push(bench.boost.bar);
      if (hp > out.peakHp) { out.peakHp = hp; out.peakHpRpm = rpm; }
      if (tq > out.peakTq) { out.peakTq = tq; out.peakTqRpm = rpm; }
    }
    return out;
  };

  // Заводское состояние мотора. Свободный режим сохраняет прежние настройки без изменений.
  const factories = {};
  DR.factory = function (id, mode) {
    const key = id + '|' + mode;
    if (factories[key]) return factories[key];
    const c = DR.resetSettings({}), def = DR.engineDef(id);
    DR.chooseEngine(c, id); DR.syncEngine(c);
    if (mode === 'career') { c.boostType = def.boost; c.mass = def.mass; }
    return factories[key] = Object.freeze(c);
  };

  const solve = (fn, target, lo, hi) => {
    for (let i = 0; i < 46; i++) { const m = (lo + hi) / 2; if (fn(m) < target) lo = m; else hi = m; }
    return (lo + hi) / 2;
  };
  // Сборка: набор установленных деталей → изменения настроек и тюнинг тяги.
  // Целевой пик = сток + впуск + запас × сумма долей. Порядок покупок не важен.
  const builds = new Map();
  DR.build = function (id, installed, mode) {
    const list = DR.PARTS.filter(p => installed && installed[p.id] > 0);
    const key = id + '|' + mode + '|' + list.map(p => p.id + installed[p.id]).join();
    if (builds.has(key)) return builds.get(key);
    const fac = DR.factory(id, mode), def = DR.engineDef(id), stock = DR.dyno(fac).peakHp;
    const intake = DR.partById('intake');
    const pin = def.intakePin || [(def.maxHp - stock) * intake.share / 2, (def.maxHp - stock) * intake.share];
    const room = def.maxHp - stock - pin[1], rest = 1 - intake.share;
    const set = {}, mech = []; let hp = stock, w = 0, kit = null;
    for (const p of list) {
      const lv = installed[p.id], s = p.share * (lv === 1 ? .5 : 1);
      if (p.set) Object.assign(set, p.set(lv));
      if (p.kit) { kit = { p, s }; continue; }
      hp += p === intake ? pin[lv - 1] : room * s / rest;
      mech.push({ p, s }); w += s;
    }
    // Заводской наддув при установке комплекта снят: давление подбираем так,
    // чтобы сам комплект давал свою долю запаса сверх заводского пика.
    if (kit) {
      const gain = room * kit.s / rest, c = Object.assign({}, fac, set);
      set.maxBoostBar = solve(b => { c.maxBoostBar = b; return DR.dyno(c).peakHp; }, stock + gain, kit.p.id === 'sc' ? .3 : .1, 3);
      hp += gain;
    }
    let tune = null;
    if (list.length) {
      const shape = w ? f => { let v = 0; for (const { p, s } of mech) v += s * p.shape(f); return v / w; } : () => 1;
      const c = Object.assign({}, fac, set);
      const k = solve(k => DR.dyno(c, { k, shape }).peakHp, hp, -.5, 6);
      if (mech.length || Math.abs(k) > 1e-6) tune = { k, shape };
    }
    const res = { set, tune, stockHp: stock, targetHp: hp };
    builds.set(key, res);
    return res;
  };
  DR.buildConfig = (id, installed, mode, gears) => {
    const b = DR.build(id, installed, mode), c = Object.assign({}, DR.factory(id, mode), b.set);
    if (gears) DR.setGears(c, gears);
    return { cfg: c, tune: b.tune };
  };

  // ---------- замеры для сравнения «до и после» ----------
  const memo = (map, key, fn) => { if (!map.has(key)) map.set(key, fn()); return map.get(key); };
  const keyOf = (id, inst, mode) => id + mode + DR.PARTS.map(p => (inst[p.id] | 0)).join('');
  const reports = new Map(), runs = new Map();
  // Кривые, тяга внизу, раскрутка вхолостую и повторный набор давления.
  DR.report = (id, installed, mode) => memo(reports, keyOf(id, installed, mode), () => {
    const { cfg, tune } = DR.buildConfig(id, installed, mode), d = DR.dyno(cfg, tune);
    const lowRpm = Math.round(cfg.redlineRpm * .33 / 100) * 100;
    const r = { dyno: d, hp: d.peakHp, tq: d.peakTq, lowRpm, low: d.tq[d.rpm.indexOf(lowRpm)], bar: Math.max(...d.bar), rev: 0, spool: null };
    const car = new DR.Car(cfg); car.pt.tune = tune; car.pt.rpm = cfg.idleRpm;
    const gas = { throttle: 1, hasDir: false, dirX: 0, dirY: 0, neutral: true };
    while (car.pt.rpm < cfg.redlineRpm * .9 && r.rev < 4) { car.step(H, gas); car.pt.events.length = 0; r.rev += H; }
    if (cfg.boostType !== 'na') {
      const b = new DR.Boost(), rpm = cfg.redlineRpm * .7;
      for (let i = 0; i < 480; i++) b.update(H, 1, rpm, 1, cfg);
      const full = b.pressure;
      for (let i = 0; i < 60; i++) b.update(H, 0, rpm, .05, cfg);
      r.spool = 0;
      while (b.pressure < full * .9 && r.spool < 4) { b.update(H, 1, rpm, 1, cfg); r.spool += H; }
    }
    return r;
  });
  // Время 300 м. Детерминированный заезд той же физикой, газ в пол.
  DR.testRun = (id, installed, mode, gears) => memo(runs, keyOf(id, installed, mode) + (gears || 6), () => {
    const { cfg, tune } = DR.buildConfig(id, installed, mode, gears), w = new DR.World(cfg), def = DR.CHALLENGES[0];
    w.car.pt.tune = tune;
    w.resetCar({ x: def.x, y: def.spawnY, h: -Math.PI / 2 });
    const c = new DR.Challenge(def, id, '');
    for (let i = 0; i < 120 * 40; i++) {
      const hold = c.blocksDrive;
      w.step(H, { throttle: hold ? 0 : 1, hasDir: !hold, turn: 0, dirX: 0, dirY: -1, neutral: hold }); w.events.length = 0;
      if (c.step(w, H) === 'finish') return { time: c.run.time, speed: c.run.speed };
    }
    return null;
  });

  // ---------- прогресс ----------
  // Карьера хранит деньги, моторы и рекорды. Свободный гараж — отдельная запись,
  // где всё открыто и бесплатно, без денег и рекордов.
  const PKEY = 'drpoligon.progress.v1', FKEY = 'drpoligon.free.v1', SCHEMA = 2;
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const GEARS_OK = n => Number.isInteger(n) && n >= 4 && n <= 10;
  DR.Progress = class {
    constructor(store, sandbox) {
      this.store = store || DR.store; this.sandbox = !!sandbox;
      this.key = sandbox ? FKEY : PKEY;
      const d = this.data = { schema: SCHEMA, mode: null, balance: sandbox ? 0 : DR.START_CREDITS, active: null, cleared: {}, records: {}, last: {}, engines: {} };
      const s = this.store.load(this.key);
      if (!isObj(s) || !(s.schema === 1 || s.schema === SCHEMA)) return;
      if (Number.isFinite(s.balance) && s.balance >= 0) d.balance = Math.floor(s.balance);
      for (const k of ['cleared', 'records', 'last']) if (isObj(s[k])) d[k] = s[k];
      if (s.mode === 'career' || s.mode === 'free') d.mode = s.mode;
      for (const def of DR.CATALOG) {
        const e = isObj(s.engines) && s.engines[def.id];
        const rec = Object.values(d.records).some(r => isObj(r) && Number.isFinite(r[def.id]));
        if (!isObj(e) && !rec) continue;
        const n = this.eng(def.id), levels = o => { const r = {}; for (const p of DR.PARTS) { const v = isObj(o) && o[p.id]; if (v === 1 || v === 2) r[p.id] = v; } return r; };
        n.owned = levels(e && e.owned); n.installed = {};
        const inst = levels(e && e.installed);
        for (const p of DR.PARTS) if (inst[p.id] && (sandbox || inst[p.id] <= (n.owned[p.id] | 0))) n.installed = DR.withPart(n.installed, p.id, inst[p.id]);
        if (e && GEARS_OK(e.gears)) n.gears = e.gears;
        // Сохранение этапа 1: мотор с деталью или рекордом считается купленным.
        n.bought = s.schema === 1 ? rec || Object.keys(n.owned).length > 0 : !!(e && e.bought);
      }
      const own = DR.CATALOG.filter(x => this.bought(x.id)).map(x => x.id);
      d.active = own.includes(s.active) ? s.active : own[0] || null;
      if (s.schema === 1 && !own.length && !sandbox) d.balance += DR.START_CREDITS;
    }
    get persistent() { return this.store.available; }
    save() { return this.store.save(this.key, this.data); }
    get balance() { return this.sandbox ? Infinity : this.data.balance; }
    get active() { return this.data.active; }
    eng(id) { return this.data.engines[id] || (this.data.engines[id] = { bought: false, owned: {}, installed: {}, gears: 6 }); }
    // --- моторы ---
    bought(id) { return this.sandbox ? DR.motorUsable(id) : !!(this.data.engines[id] && this.data.engines[id].bought); }
    get anyBought() { return DR.CATALOG.some(e => this.bought(e.id)); }
    enginePrice(id) {
      if (this.bought(id)) return 0;
      return !this.anyBought && id === DR.starterId() ? DR.START_CREDITS : DR.engineDef(id).price;
    }
    buyEngine(id) {
      if (!DR.engineDef(id) || !DR.motorUsable(id)) return { ok: false, reason: 'Мотор ещё не готов' };
      if (this.bought(id)) return this.activate(id);
      const cost = this.enginePrice(id), need = cost - this.data.balance;
      if (need > 0) return { ok: false, reason: 'Не хватает ' + need + ' кр', need };
      this.data.balance -= cost; this.eng(id).bought = true; this.data.active = id;
      this.save();
      return { ok: true, cost };
    }
    activate(id) {
      if (!this.bought(id)) return { ok: false, reason: 'Мотор не куплен' };
      this.data.active = id; this.save();
      return { ok: true, cost: 0 };
    }
    gears(id) { const g = this.eng(id).gears; return GEARS_OK(g) ? g : 6; }
    setGears(id, n) { if (!GEARS_OK(n)) return false; this.eng(id).gears = n; this.save(); return true; }
    // --- детали ---
    installed(id) { return Object.assign({}, this.eng(id).installed); }
    owned(id, part) { return this.sandbox ? 2 : this.eng(id).owned[part] | 0; }
    level(id, part) { return this.eng(id).installed[part] | 0; }
    price(id, part, lv) {
      const p = DR.partById(part), have = this.owned(id, part);
      if (!p || lv < 1 || have >= lv) return 0;
      const cost = l => Math.round(p.prices[l - 1] * DR.engineDef(id).costMult / 10) * 10;
      return have > 0 ? cost(lv) - cost(have) : cost(lv);   // II при купленной I стоит разницу
    }
    // Купить (если нужно) и установить ступень lv. lv = 0 — снять деталь, бесплатно.
    install(id, part, lv) {
      const p = DR.partById(part);
      if (!p || !(lv >= 0 && lv <= p.prices.length)) return { ok: false, reason: 'Нет такой детали' };
      if (!this.bought(id)) return { ok: false, reason: 'Сначала купи мотор' };
      const e = this.eng(id), cost = this.price(id, part, lv), need = cost - this.balance;
      if (need > 0) return { ok: false, reason: 'Не хватает ' + need + ' кр', need };
      this.data.balance -= cost;
      if (!this.sandbox && lv > (e.owned[part] | 0)) e.owned[part] = lv;
      const removed = p.kit && lv ? DR.kitOf(e.installed) : null;
      e.installed = DR.withPart(e.installed, part, lv);
      this.save();
      return { ok: true, cost, removed: removed && removed !== part ? removed : null };
    }
    buildLabel(id) {
      const inst = this.eng(id).installed, parts = [];
      for (const p of DR.PARTS) if (inst[p.id]) parts.push(DR.partInfo(p.id, id).title + ' ' + DR.LEVEL_NAMES[inst[p.id]]);
      return parts.length > 3 ? parts.slice(0, 2).join(', ') + ' и ещё ' + (parts.length - 2) : parts.length ? parts.join(', ') : 'Сток';
    }
    // --- заезды ---
    record(ch, id) { const r = this.data.records[ch]; return r && Number.isFinite(r[id]) ? r[id] : null; }
    // Лучший счёт режима среди всех моторов.
    modeRecord(ch) { const v = Object.values(this.data.records[ch] || {}).filter(Number.isFinite); return v.length ? Math.max(...v) : null; }
    lastResult(ch, id) { const r = this.data.last[ch]; return r && r[id] ? r[id] : null; }
    // Зачесть финиш. Вызывается ровно один раз на заезд (run.paid защищает от повтора).
    finish(run) {
      if (!run || run.paid) return null;
      run.paid = true;
      const def = DR.challengeById(run.ch), d = this.data, prev = this.lastResult(run.ch, run.engine);
      const res = { reward: 0, first: false, pb: false, prevBest: null, prev, best: null, balance: d.balance, sandbox: this.sandbox };
      if (def.kind === 'mode') { // очки: один рекорд на режим, без кредитов
        if (!this.sandbox) {
          res.prevBest = this.modeRecord(run.ch); res.pb = run.score > (res.prevBest || 0);
          if (res.pb) (d.records[run.ch] = d.records[run.ch] || {})[run.engine] = run.score;
          res.best = this.modeRecord(run.ch);
        }
        (d.last[run.ch] = d.last[run.ch] || {})[run.engine] = { score: run.score, dist: run.dist, build: run.build };
        this.save(); return res;
      }
      if (!this.sandbox) {
        res.first = !d.cleared[run.ch];
        res.reward = res.first ? def.reward.first : def.reward.repeat;
        res.prevBest = this.record(run.ch, run.engine);
        res.balance = d.balance += res.reward;
        d.cleared[run.ch] = true;
        const recs = d.records[run.ch] = d.records[run.ch] || {};
        res.pb = res.prevBest === null || run.time < res.prevBest;
        if (res.pb) recs[run.engine] = run.time;
        res.best = recs[run.engine];
      }
      (d.last[run.ch] = d.last[run.ch] || {})[run.engine] = { time: run.time, build: run.build, speed: run.speed };
      this.save();
      return res;
    }
  };

  // ---------- испытание ----------
  // Состояния: countdown → armed (ждём линию старта) → running → done | aborted.
  DR.Challenge = class {
    constructor(def, engine, build) {
      this.def = def; this.state = 'countdown'; this.t = def.countdown;
      this.run = { ch: def.id, engine, build, time: 0, speed: 0, paid: false };
      this.t0 = 0; this.elapsed = 0;
    }
    get blocksDrive() { return this.state === 'countdown'; }
    // Пересечение горизонтальной линии Y по отрезку между двумя шагами.
    _cross(y0, y1, x0, x1, Y) {
      if (!(y0 > Y && y1 <= Y)) return -1;
      const f = (y0 - Y) / (y0 - y1);
      const x = x0 + (x1 - x0) * f;
      return Math.abs(x - this.def.x) <= this.def.halfWidth ? f : -1;
    }
    // Вызывается после каждого шага физики.
    step(world, dt) {
      const car = world.car, d = this.def;
      if (this.state === 'countdown') {
        this.t -= dt;
        if (this.t <= 0) { this.state = 'armed'; this.t = 0; }
        return null;
      }
      if (car.px === undefined) return null;
      if (this.state === 'armed') {
        const f = this._cross(car.py, car.y, car.px, car.x, d.startY);
        if (f >= 0) { this.state = 'running'; this.t0 = world.time - dt * (1 - f); }
      }
      if (this.state === 'running') {
        this.elapsed = world.time - this.t0;
        const f = this._cross(car.py, car.y, car.px, car.x, d.finishY);
        if (f >= 0) {
          this.state = 'done';
          this.run.time = world.time - dt * (1 - f) - this.t0;
          this.run.speed = car.speed * 3.6;
          this.elapsed = this.run.time;
          return 'finish';
        }
      }
      return null;
    }
    abort() { if (this.state !== 'done') this.state = 'aborted'; }
  };

  DR.fmtTime = t => (t === null || t === undefined) ? '—' : t.toFixed(3) + ' с';
})(typeof window !== 'undefined' ? window : globalThis);
