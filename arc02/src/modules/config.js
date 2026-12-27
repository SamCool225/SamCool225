// Настройки по умолчанию, описание ползунков и безопасное хранилище.
// Все коэффициенты физики, силовой установки, наддува и звука живут здесь,
// чтобы будущий гараж мог собирать их из деталей.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {});

  // Единицы: метры, секунды, килограммы, ньютоны, Н·м, об/мин.
  // rotor и pressure в модели наддува относительные (0..1),
  // показание в барах = pressure * maxBoostBar выбранной детали.
  DR.DEFAULTS = {
    // --- быстрые настройки игрока ---
    handling: 'arcade',   // 'classic' оставляет исходный расчёт шасси
    flick: 1,             // скорость перекладки
    driftAngle: 32,       // ориентир для управляемого скольжения в градусах
    launch: 1,            // усиление разгона аркадной модели
    grip: 1.0,            // множитель сцепления шин
    steerSpeed: 1.0,      // множитель скорости реакции руля
    power: 1.0,           // множитель крутящего момента двигателя
    turboInertia: 1.0,    // множитель инерции ротора турбины
    maxBoostBar: 1.0,     // максимальный наддув, бар (условно для детали «турбина»)
    boostType: 'turbo',   // 'na' | 'turbo' | 'sc'
    bovProfile: 'flutter',// 'soft' | 'sharp' | 'flutter' | 'combo'
    masterVol: 0.8,
    engineVol: 0.80,
    whistleVol: 0.8,
    whistlePitch: 1.0,
    airVol: 0.20,
    flutterVol: 0.9,
    bovVol: 0.7,
    tireVol: 0.35,
    muted: false,
    controls:'joy',
    joyRadius: 60,        // радиус джойстика, CSS-пиксели
    joyDead: 0.12,        // мёртвая зона, доля радиуса
    gasPad: true,         // тестовая площадка «Газ» (нейтраль)
    padThrottle: 1.0,     // газ площадки
    camZoom: 1.0,
    camPull: 1.0,
    autoResolution: true,
    quality: 'mid',      // чёткость отрисовки: hi / mid / eco
    showDebug: false,

    // --- кузов и шины ---
    mass: 1300,           // кг
    yawInertiaK: 1.0,     // множитель момента инерции по рысканию
    cgToFront: 1.25,      // м, центр масс → передняя ось
    cgToRear: 1.35,       // м, центр масс → задняя ось
    cgHeight: 0.5,        // м, для переноса веса
    tireMu: 1.05,         // базовый коэффициент трения
    frontGrip: 1.0,       // баланс сцепления передней оси
    rearGrip: 1.0,        // баланс сцепления задней оси
    peakSlipDeg: 8,       // угол увода с максимумом боковой силы
    slideGrip: 0.74,      // доля боковой силы в глубоком скольжении
    spinGrip: 0.85,       // доля продольной силы при пробуксовке
    driftLatGrip: 0.62,   // минимум боковой силы задней оси при пробуксовке
    yawDamp: 0.35,        // аркадное демпфирование рыскания
    rollCrr: 0.015,       // сопротивление качению
    dragCdA: 0.72,        // аэродинамика Cd·A, м²
    steerLockDeg: 34,     // максимальный угол колёс на месте
    driftLockDeg: 55,     // предел контрруления в заносе
    driftMaxDeg: 60,      // угол заноса, после которого руль помогает выйти
    yawAssist: 1.5,       // насколько руль сам гасит лишнее вращение
    steerAssist: 1.3,     // угол увода передней оси, который задаёт руль (в пиках)
    steerHighSpeed: 18,   // м/с, где руль заметно сужается
    driveEff: 0.88,       // КПД трансмиссии

    // --- двигатель и коробка ---
    peakTorque: 210,      // Н·м атмосферного мотора (наддув умножает)
    idleRpm: 900,
    redlineRpm: 7000,
    limiterRpm: 7300,
    launchRpm: 3200,
    engineInertia: 0.17,  // кг·м²
    engineFriction: 0.14, // доля пикового момента на торможение мотором
    gearCount:6, otherCount:6, raceCount:6, skyCount:6, catCount:6, ssCount:6,
    gears: [3.40, 2.15, 1.55, 1.20, 0.97, 0.80],
    finalDrive: 3.9,
    wheelRadius: 0.31,
    shiftTime: 0.2,       // с, разрыв потока при переключении
    upshiftFrac: 0.93,    // доля redline для переключения вверх
    downshiftFrac: 0.40,
    engine: 'v8',
    whineVol:.76,
    skyTorque:250, skyRedline:7900, skyInertia:.18, skyGearVol:.42, skyScg:false,
    ssTorque:615, ssRedline:6200, ssInertia:.24, ssGearVol:.42, ssScg:false,
    ssBoost:'na', ssBar:1, ssFinal:3.73,
    catTorque:600, catRedline:6200, catInertia:.29, catGearVol:.42, catScg:false,
    skyBoost:'turbo', skyBar:.85, catBoost:'sc', catBar:.8,
    // Новые моторы. Момент подобран на стенде: 1.6 — 110 л.с., 13B-REW — 280 л.с. с заводским твин-турбо.
    i16Count:6, i16Torque:129.67, i16Redline:7200, i16Inertia:.115, i16GearVol:.42, i16Scg:false,
    i16Final:4.3, i16Boost:'na', i16Bar:1,
    rx7Count:6, rx7Torque:177.94, rx7Redline:8000, rx7Inertia:.125, rx7GearVol:.42, rx7Scg:false,
    rx7Final:4.1, rx7Boost:'turbo', rx7Bar:.7,
    cylinders: 8,
    scgTone:'stw',
    gearVol: .42, scg:false, otherScg:true, raceScg:true,
    // При смене мотора текущие настройки меняются местами с запасными.
    raceTorque: 318, raceRedline: 12700, raceInertia: .135, raceGearVol: .48,
    otherTorque: 345, otherRedline: 9000, otherInertia: .21, otherGearVol: .42,

    // --- наддув ---
    turboSpool: 1.0,      // привод ротора от выхлопа
    turboDrag: 0.9,       // потери ротора (квадратичные)
    turboBaseInertia: 0.40,
    boostTorqueGain: 0.85,// прирост момента на 1 бар
    bovDropTau: 0.05,     // с, сброс давления через клапан
    surgeDropTau: 0.34,   // с, сброс давления через компрессор (флаттер)
    scMaxBoostBar: 0.7,
    scParasitic: 0.07,    // доля пикового момента на привод нагнетателя
    whistleMinHz: 900,
    whistleMaxHz: 4300,
  };

  // Описание ползунков: группа, подпись, пределы, формат.
  const pct = v => Math.round(v * 100) + '%';
  const x = v => '×' + v.toFixed(2);
  DR.SLIDERS = [
    { g:'Управление', k:'controls', l:'Режим', opts:[['joy','Джойстик'],['zones','Две зоны']] },
    { g: 'Машина', k: 'engine', l: 'Двигатель', opts: [['v8','V8'],['v12','V12 GT'],['race13','V12 13K'],['skyline','Skyline GT-R'],['hellcat','Dodge Hellcat'],['camaro','Camaro SS']] },
    { g: 'Машина', k: 'gearCount', l: 'Коробка передач', opts:[4,5,6,7,8,9,10].map(n=>[n,String(n)]) },
    { g: 'Машина', k: 'camPull', l: 'Отдаление при разгоне', min: 0, max: 1.5, s: .05, f: pct },
    { g: 'Машина', k: 'handling', l: 'Управляемость', opts: [['arcade','Аркада'],['classic','Исходная']] },
    { g: 'Машина', k: 'driftAngle', l: 'Занос · аркада', min: 10, max: 50, s: 1, f: v => v + '°' },
    { g: 'Машина', k: 'flick', l: 'Перекладка · аркада', min: 0.5, max: 1.8, s: 0.05, f: x },
    { g: 'Машина', k: 'launch', l: 'Разгон · аркада', min: 0.65, max: 1.5, s: 0.05, f: x },
    { g: 'Машина', k: 'grip', l: 'Сцепление шин', min: 0.5, max: 1.6, s: 0.01, f: x },
    { g: 'Машина', k: 'steerSpeed', l: 'Реакция руля', min: 0.3, max: 2.5, s: 0.01, f: x },
    { g: 'Машина', k: 'power', l: 'Мощность двигателя', min: 0.3, max: 3, s: 0.01, f: x },
    { g: 'Наддув', k: 'boostType', l: 'Тип наддува', opts: [['na', 'Атмо'], ['turbo', 'Турбина'], ['sc', 'Нагнетатель']] },
    { g: 'Наддув', k: 'turboInertia', l: 'Инерция турбины', min: 0.3, max: 3, s: 0.01, f: x },
    { g: 'Наддув', k: 'maxBoostBar', l: 'Наддув', min: 0.3, max: 2.0, s: 0.05, f: v => v.toFixed(2) + ' бар' },
    { g: 'Наддув', k: 'bovProfile', l: 'Узел сброса', opts: [['soft', 'Мягкий пшшш'], ['sharp', 'Резкий'], ['flutter', 'Флаттер'], ['combo', 'Комби']] },
    { g: 'Звук', k: 'masterVol', l: 'Общая громкость', min: 0, max: 1, s: 0.01, f: pct },
    { g: 'Звук', k: 'engineVol', l: 'Двигатель', min: 0, max: 1, s: 0.01, f: pct },
    { g: 'Звук', k: 'whineVol', l: 'Вой нагнетателя · Whine', min: 0, max: 1, s: .01, f: pct },
    { g: 'Звук', k: 'scg', l: 'SCG · Прямозубая КПП', bool: true },
    { g: 'Звук', k: 'scgTone', l: 'Звук КПП', opts: [['classic','Классика'],['stw','STW · 320']] },
    { g: 'Звук', k: 'gearVol', l: 'Громкость SCG', min: 0, max: 1, s: .01, f: pct },
    { g: 'Звук', k: 'whistleVol', l: 'Свист турбины', min: 0, max: 1, s: 0.01, f: pct },
    { g: 'Звук', k: 'whistlePitch', l: 'Высота свиста', min: 0.72, max: 1.22, s: 0.01, f: pct },
    { g: 'Звук', k: 'airVol', l: 'Шум воздуха', min: 0, max: 1, s: 0.01, f: pct },
    { g: 'Звук', k: 'flutterVol', l: 'Флаттер', min: 0, max: 1, s: 0.01, f: pct },
    { g: 'Звук', k: 'bovVol', l: 'Клапан сброса', min: 0, max: 1, s: 0.01, f: pct },
    { g: 'Звук', k: 'tireVol', l: 'Шины', min: 0, max: 1, s: 0.01, f: pct },
    { g: 'Настройки джойстика', k: 'joyRadius', l: 'Радиус джойстика', min: 40, max: 140, s: 1, f: v => v + ' px' },
    { g: 'Настройки джойстика', k: 'joyDead', l: 'Мёртвая зона', min: 0.02, max: 0.35, s: 0.01, f: pct },
    { g: 'Настройки джойстика', k: 'gasPad', l: 'Площадка «Газ» (N)', bool: true },
    { g: 'Настройки джойстика', k: 'padThrottle', l: 'Газ площадки', min: 0.1, max: 1, s: 0.01, f: pct },
    { g: 'Экран', k: 'quality', l: 'Чёткость картинки', opts: [['hi', 'Высокая'], ['mid', 'Средняя'], ['eco', 'Экономная']] },
    { g: 'Экран', k: 'autoResolution', l: 'Автомасштаб · цель 60 FPS', bool: true },
    { g: 'Экран', k: 'camZoom', l: 'Масштаб камеры', min: 0.5, max: 1.8, s: 0.01, f: x },
    { g: 'Физика', k: 'mass', l: 'Масса, кг', min: 600, max: 4000, s: 10, f: v => v + ' кг' },
    { g: 'Физика', k: 'yawInertiaK', l: 'Инерция рыскания', min: 0.5, max: 2, s: 0.01, f: x },
    { g: 'Физика', k: 'cgToFront', l: 'ЦМ → перед. ось', min: 0.8, max: 1.8, s: 0.01, f: v => v.toFixed(2) + ' м' },
    { g: 'Физика', k: 'cgToRear', l: 'ЦМ → задн. ось', min: 0.8, max: 1.8, s: 0.01, f: v => v.toFixed(2) + ' м' },
    { g: 'Физика', k: 'cgHeight', l: 'Высота ЦМ', min: 0.2, max: 1.0, s: 0.01, f: v => v.toFixed(2) + ' м' },
    { g: 'Физика', k: 'tireMu', l: 'Трение шин μ', min: 0.5, max: 1.6, s: 0.01, f: v => v.toFixed(2) },
    { g: 'Физика', k: 'frontGrip', l: 'Сцепление передней оси', min: 0.6, max: 1.4, s: 0.01, f: x },
    { g: 'Физика', k: 'rearGrip', l: 'Сцепление задней оси', min: 0.6, max: 1.4, s: 0.01, f: x },
    { g: 'Физика', k: 'peakSlipDeg', l: 'Пик угла увода', min: 3, max: 16, s: 0.1, f: v => v.toFixed(1) + '°' },
    { g: 'Физика', k: 'slideGrip', l: 'Сцепление в скольжении', min: 0.4, max: 1, s: 0.01, f: pct },
    { g: 'Физика', k: 'spinGrip', l: 'Тяга при пробуксовке', min: 0.4, max: 1, s: 0.01, f: pct },
    { g: 'Физика', k: 'driftLatGrip', l: 'Бок. сцепление в заносе', min: 0.2, max: 1, s: 0.01, f: pct },
    { g: 'Физика', k: 'yawDamp', l: 'Демпфер рыскания', min: 0, max: 1.5, s: 0.01, f: v => v.toFixed(2) },
    { g: 'Физика', k: 'steerLockDeg', l: 'Угол колёс', min: 15, max: 50, s: 0.5, f: v => v + '°' },
    { g: 'Физика', k: 'driftMaxDeg', l: 'Предел угла заноса', min: 15, max: 80, s: 1, f: v => v + '°' },
    { g: 'Физика', k: 'yawAssist', l: 'Стабилизация руля', min: 0, max: 3, s: 0.01, f: x },
    { g: 'Физика', k: 'steerAssist', l: 'Сила руления (увод)', min: 0.6, max: 2.5, s: 0.01, f: x },
    { g: 'Физика', k: 'driftLockDeg', l: 'Угол контрруления', min: 20, max: 70, s: 0.5, f: v => v + '°' },
    { g: 'Физика', k: 'steerHighSpeed', l: 'Сужение руля с, м/с', min: 6, max: 40, s: 0.5, f: v => v + ' м/с' },
    { g: 'Физика', k: 'rollCrr', l: 'Сопр. качению', min: 0, max: 0.05, s: 0.001, f: v => v.toFixed(3) },
    { g: 'Физика', k: 'dragCdA', l: 'Аэродинамика Cd·A', min: 0.2, max: 2, s: 0.01, f: v => v.toFixed(2) },
    { g: 'Двигатель', k: 'peakTorque', l: 'Пиковый момент (атмо)', min: 60, max: 700, s: 5, f: v => v + ' Н·м' },
    { g: 'Двигатель', k: 'redlineRpm', l: 'Красная зона', min: 4500, max: 9500, s: 100, f: v => v + ' об/мин' },
    { g: 'Двигатель', k: 'engineInertia', l: 'Инерция мотора', min: 0.05, max: 0.5, s: 0.01, f: v => v.toFixed(2) },
    { g: 'Двигатель', k: 'finalDrive', l: 'Главная пара', min: 2.5, max: 5.5, s: 0.01, f: v => v.toFixed(2) },
    { g: 'Двигатель', k: 'shiftTime', l: 'Время переключения', min: 0.05, max: 0.6, s: 0.01, f: v => Math.round(v * 1000) + ' мс' },
    { g: 'Двигатель', k: 'boostTorqueGain', l: 'Момент на 1 бар', min: 0.3, max: 1.2, s: 0.01, f: pct },
  ];

  // Хранилище, которое не падает при запрете localStorage.
  DR.store = (function () {
    let ok = false;
    try { const k = '__dr_probe__'; G.localStorage.setItem(k, '1'); G.localStorage.removeItem(k); ok = true; } catch (e) { ok = false; }
    return {
      get available() { return ok; },
      load(key) {
        if (!ok) return null;
        try { const v = G.localStorage.getItem(key); return v ? JSON.parse(v) : null; } catch (e) { return null; }
      },
      save(key, val) {
        if (!ok) return false;
        try { G.localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { ok = false; return false; }
      },
    };
  })();

  const KEY = 'drpoligon.arc.v2';
  const motors={
    v8:{title:'V8',prefix:'',idle:900,launch:3200,cyl:8},
    v12:{title:'V12 GT',prefix:'other',idle:1200,launch:4000,cyl:12},
    race13:{title:'V12 13K',prefix:'race',idle:1550,launch:5200,cyl:12,gears:[4.55,3.12,2.33,1.83,1.49,1.25]},
    skyline:{title:'Skyline GT-R · RB26DETT',prefix:'sky',idle:850,launch:3800,cyl:6,gears:[3.83,2.36,1.69,1.31,1,.79],boost:'turbo'},
    camaro:{title:'Chevrolet Camaro SS · 6.2 LT1',prefix:'ss',idle:775,launch:2950,cyl:8,gears:[2.66,1.78,1.30,1,.74,.50],boost:'na'},
    hellcat:{title:'Dodge Hellcat · 6.2 HEMI',prefix:'cat',idle:750,launch:2700,cyl:8,gears:[2.65,1.84,1.39,1.09,.86,.67],boost:'sc'},
    // needsBank: пока в bank.json нет звука, мотор остаётся в статусе «Скоро»
    i16:{title:'1.6 DOHC',prefix:'i16',idle:850,launch:3400,cyl:4,gears:[3.55,2.10,1.48,1.16,.94,.79],boost:'na',final:true,needsBank:true},
    // у двухроторного мотора две рабочие вспышки на оборот вала, как у четырёх цилиндров
    rx7:{title:'Mazda RX-7 FD · 13B-REW',prefix:'rx7',idle:900,launch:3700,cyl:4,gears:[3.48,2.02,1.39,1.10,.90,.72],boost:'turbo',final:true,needsBank:true}
  };
  const validMotor=key=>Object.prototype.hasOwnProperty.call(motors,key);
  // ?dev=1 — проверка физики и гаража без звукового банка
  DR.dev=/[?&]dev=1/.test((G.location && G.location.search)||'');
  DR.bankReady=key=>{ const b=DR.BANK_DATA && DR.BANK_DATA[key]; return !!(b && b.bands && b.bands.length); };
  DR.motorReady=id=>validMotor(id) && (!motors[id].needsBank || DR.bankReady(id));
  DR.motorUsable=id=>validMotor(id) && (DR.motorReady(id) || DR.dev);
  DR.motorTitle=id=>motors[id].title;
  {
    const list=DR.SLIDERS.find(x=>x.k==='engine').opts;
    if(DR.motorUsable('i16')) list.unshift(['i16','1.6 DOHC']);
    if(DR.motorUsable('rx7')) list.push(['rx7','Mazda RX-7']);
  }
  DR.loadSettings = function () {
    const s = Object.assign({}, DR.DEFAULTS);
    const saved = DR.store.load(KEY);
    if (saved && typeof saved === 'object') {
      for (const k of Object.keys(DR.DEFAULTS)) {
        if (k in saved && typeof saved[k] === typeof DR.DEFAULTS[k] && !Array.isArray(DR.DEFAULTS[k])) s[k] = saved[k];
      }
    }
    if (!DR.motorUsable(s.engine)) s.engine='v8';
    if (s.controls!=='zones') s.controls='joy';
    // Сохранения до появления переключателя SCG. У V8 раньше по умолчанию стоял ноль.
    if (!saved || typeof saved.scg!=='boolean') {
      const v8Vol=s.engine==='v8' ? 'gearVol' : s.engine==='v12' ? 'otherGearVol' : 'raceGearVol';
      const v8Switch=s.engine==='v8' ? 'scg' : s.engine==='v12' ? 'otherScg' : 'raceScg';
      s.scg=s.otherScg=s.raceScg=true;
      s[v8Switch]=!!saved && typeof saved[v8Vol]==='number' && saved[v8Vol]>0;
      if(!s[v8Switch]) s[v8Vol]=.42;
    }
    DR.syncEngine(s);
    return s;
  };
  DR.motorName=s=>motors[s.engine].title;
  DR.motorAudio=s=>DR.motorName(s)+' · '+(s.boostType==='sc'?'Whine':s.boostType==='turbo'?(DR.isTwin(s)?'Twin Turbo':'Turbo'):'Атмо');
  // Штатные ряды на шесть ступеней не изменяем. Для других коробок
  // распределяем ступени в логарифмической шкале с более тесными верхами.
  const upperRatio={v8:1.20, v12:1.25, race13:1.68, skyline:1.32, hellcat:.90, camaro:1.03, i16:1.18, rx7:1.12};
  DR.setGears = function(s,n) {
    s.gearCount=Number.isInteger(n) && n>=4 && n<=10 ? n : 6;
    const base=motors[s.engine].gears||DR.DEFAULTS.gears;
    if(s.gearCount===6){ s.gears=base.slice(); return; }
    const first=base[0]*(1+.052*(n-6));
    const upper=upperRatio[s.engine];
    const last=upper*(n<=5 ? .78 : s.engine==='hellcat' ? .80 : .85);
    const ratios=[];
    for(let j=0;j<n-1;j++){
      const t=j/(n-2), progress=t+.17*t*(1-t);
      ratios.push(+(first*Math.pow(upper/first,progress)).toFixed(4));
    }
    ratios.push(+last.toFixed(4));
    s.gears=ratios;
  };
  DR.syncEngine = function (s) {
    const m=motors[s.engine];
    s.cylinders=m.cyl; s.idleRpm=m.idle; s.launchRpm=m.launch;
    s.limiterRpm=s.redlineRpm+300;
    DR.setGears(s,s.gearCount);
  };
  DR.chooseEngine = function(s,key) {
    if(s.engine===key || !validMotor(key)) return;
    // Остальные три мотора по-прежнему делят общую настройку наддува.
    const swap=name=>{
      const m=motors[name], prefix=m.prefix;
      if(!prefix) return;
      const exchange=(a,b)=>{ const k=prefix+b; [s[a],s[k]]=[s[k],s[a]]; };
      exchange('gearCount','Count');
      exchange('peakTorque','Torque'); exchange('redlineRpm','Redline');
      exchange('engineInertia','Inertia'); exchange('gearVol','GearVol'); exchange('scg','Scg');
      if(name==='camaro' || m.final) exchange('finalDrive','Final');
      if(m.boost){ exchange('boostType','Boost'); exchange('maxBoostBar','Bar'); }
    };
    swap(s.engine);swap(key);s.engine=key;
    DR.syncEngine(s);
  };
  DR.saveSettings = function (s) {
    const out = {};
    for (const k of Object.keys(DR.DEFAULTS)) if (!Array.isArray(DR.DEFAULTS[k])) out[k] = s[k];
    return DR.store.save(KEY, out);
  };
  DR.resetSettings = function (s) {
    for (const k of Object.keys(DR.DEFAULTS)) s[k] = Array.isArray(DR.DEFAULTS[k]) ? DR.DEFAULTS[k].slice() : DR.DEFAULTS[k];
    return s;
  };

  DR.util = {
    clamp: (v, a, b) => (v < a ? a : v > b ? b : v),
    lerp: (a, b, t) => a + (b - a) * t,
    wrap: a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; },
    deg: d => d * Math.PI / 180,
  };
})(typeof window !== 'undefined' ? window : globalThis);
