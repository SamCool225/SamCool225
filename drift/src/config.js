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
    engineVol: 0.64,
    whistleVol: 0.8,
    flutterVol: 0.9,
    bovVol: 0.7,
    tireVol: 0.35,
    muted: false,
    joyRadius: 60,        // радиус джойстика, CSS-пиксели
    joyDead: 0.12,        // мёртвая зона, доля радиуса
    gasPad: true,         // тестовая площадка «Газ» (нейтраль)
    padThrottle: 1.0,     // газ площадки
    camZoom: 1.0,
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
    gears: [3.40, 2.15, 1.55, 1.20, 0.97, 0.80],
    finalDrive: 3.9,
    wheelRadius: 0.31,
    shiftTime: 0.2,       // с, разрыв потока при переключении
    upshiftFrac: 0.93,    // доля redline для переключения вверх
    downshiftFrac: 0.40,
    cylinders: 4,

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
    { g: 'Машина', k: 'handling', l: 'Управляемость', opts: [['arcade','Аркада'],['classic','Исходная']] },
    { g: 'Машина', k: 'driftAngle', l: 'Занос · аркада', min: 10, max: 50, s: 1, f: v => v + '°' },
    { g: 'Машина', k: 'flick', l: 'Перекладка · аркада', min: 0.5, max: 1.8, s: 0.05, f: x },
    { g: 'Машина', k: 'launch', l: 'Разгон · аркада', min: 0.65, max: 1.5, s: 0.05, f: x },
    { g: 'Машина', k: 'grip', l: 'Сцепление шин', min: 0.5, max: 1.6, s: 0.01, f: x },
    { g: 'Машина', k: 'steerSpeed', l: 'Реакция руля', min: 0.3, max: 2.5, s: 0.01, f: x },
    { g: 'Машина', k: 'power', l: 'Мощность двигателя', min: 0.3, max: 3, s: 0.01, f: x },
    { g: 'Наддув', k: 'boostType', l: 'Тип наддува', opts: [['na', 'Атмо'], ['turbo', 'Турбина'], ['sc', 'Нагнетатель']] },
    { g: 'Наддув', k: 'turboInertia', l: 'Инерция турбины', min: 0.3, max: 3, s: 0.01, f: x },
    { g: 'Наддув', k: 'maxBoostBar', l: 'Макс. наддув турбины', min: 0.3, max: 2.0, s: 0.05, f: v => v.toFixed(2) + ' бар' },
    { g: 'Наддув', k: 'bovProfile', l: 'Узел сброса', opts: [['soft', 'Мягкий пшшш'], ['sharp', 'Резкий'], ['flutter', 'Флаттер'], ['combo', 'Комби']] },
    { g: 'Звук', k: 'masterVol', l: 'Общая громкость', min: 0, max: 1, s: 0.01, f: pct },
    { g: 'Звук', k: 'engineVol', l: 'Двигатель', min: 0, max: 1, s: 0.01, f: pct },
    { g: 'Звук', k: 'whistleVol', l: 'Свист турбины', min: 0, max: 1, s: 0.01, f: pct },
    { g: 'Звук', k: 'flutterVol', l: 'Флаттер', min: 0, max: 1, s: 0.01, f: pct },
    { g: 'Звук', k: 'bovVol', l: 'Клапан сброса', min: 0, max: 1, s: 0.01, f: pct },
    { g: 'Звук', k: 'tireVol', l: 'Шины', min: 0, max: 1, s: 0.01, f: pct },
    { g: 'Управление', k: 'joyRadius', l: 'Радиус джойстика', min: 40, max: 140, s: 1, f: v => v + ' px' },
    { g: 'Управление', k: 'joyDead', l: 'Мёртвая зона', min: 0.02, max: 0.35, s: 0.01, f: pct },
    { g: 'Управление', k: 'gasPad', l: 'Площадка «Газ» (N)', bool: true },
    { g: 'Управление', k: 'padThrottle', l: 'Газ площадки', min: 0.1, max: 1, s: 0.01, f: pct },
    { g: 'Экран', k: 'quality', l: 'Чёткость картинки', opts: [['hi', 'Высокая'], ['mid', 'Средняя'], ['eco', 'Экономная']] },
    { g: 'Управление', k: 'camZoom', l: 'Масштаб камеры', min: 0.5, max: 1.8, s: 0.01, f: x },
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
    { g: 'Двигатель', k: 'finalDrive', l: 'Главная пара', min: 2.5, max: 5.5, s: 0.05, f: v => v.toFixed(2) },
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
  DR.loadSettings = function () {
    const s = Object.assign({}, DR.DEFAULTS);
    const saved = DR.store.load(KEY);
    if (saved && typeof saved === 'object') {
      for (const k of Object.keys(DR.DEFAULTS)) {
        if (k in saved && typeof saved[k] === typeof DR.DEFAULTS[k] && !Array.isArray(DR.DEFAULTS[k])) s[k] = saved[k];
      }
    }
    s.gears = DR.DEFAULTS.gears.slice();
    return s;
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
