// Счётчик серии: подтверждённый счёт, база B, множитель и таймер в шагах физики.
// Порядок внутри шага: begin(шаг) → hit(шаг) при новом контакте → add(шаг, …) за манёвры.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {}), C = DR.MODES.series;

  DR.Series = class {
    constructor() {
      this.banked = 0; this.best = 0;       // получено за заезд; лучшая закрытая серия
      this.closed = null;                   // последнее закрытие для экрана: { sum, how, step }
      this.note = null;                     // подпись действия: { text, points, step }
      this.actions = 0; this.hitStep = -1; this._clear(); this.last = 0;
    }
    _clear() { this.base = 0; this.count = 0; this.epoch = (this.epoch || 0) + 1; }
    get quarters() { return Math.min(C.maxQuarters, 4 + C.quarter * Math.max(0, this.count - 1)); }
    get mult() { return this.quarters / 4; }
    get open() { return this.base > 0; }
    left(step) { return this.open ? Math.max(0, 1 - (step - this.last) / C.hold) : 0; }
    // epoch меняется при каждом закрытии: по нему цепочка обгонов узнаёт, что серия новая.
    _close(quarters, how, step) {
      if (!this.open) return 0;
      const sum = Math.round(this.base * quarters / 4);
      this.banked += sum; this.best = Math.max(this.best, sum); this.closed = { sum, how, step };
      this._clear();
      return sum;
    }
    begin(step) { return this.open && step - this.last >= C.hold ? this._close(this.quarters, 'full', step) : 0; }
    hit(step) { this.hitStep = step; return this._close(4, 'base', step); }
    drop() { this._clear(); }               // выход из заезда: незакрытая серия пропадает
    add(step, points, text, { count = true } = {}) {
      if (step === this.hitStep || !(points > 0)) return false;
      this.base += points; this.last = step;
      if (count || !this.count) { this.count++; this.actions++; }
      this.note = { text, points, step };
      return true;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
