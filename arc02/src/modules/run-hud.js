// Табло режимов: очки серии × множитель, полоса трёх секунд, подпись действия, джойстик поверх 3D.
// Только читает заезд. Время берёт из шагов заезда, поэтому на паузе всё стоит.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {}), M = DR.MODES, { clamp } = DR.util;
  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const num = v => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  const mult = v => '×' + (Number.isInteger(v) ? v : String(v).replace('.', ','));
  DR.fmtNum = num; DR.fmtMult = mult;
  DR.fmtDist = m => m < 1000 ? Math.round(m) + ' м' : (m / 1000).toFixed(2).replace('.', ',') + ' км';

  DR.RunHud = class {
    constructor(root, app) {
      this.app = app; const e = this.el = h('div', 'serie'); e.hidden = true; e.setAttribute('aria-hidden', 'true');
      const top = h('div', 'sm'); this.b = h('b'); this.m = h('i'); top.append(this.b, this.m); const bar = h('div', 'sbar'); this.bar = h('i'); bar.append(this.bar); this.cap = h('p'); this.top = h('div', 'stop'); this.top.append(top, bar); e.append(this.top, this.cap);
      this.stick = h('div', 'stick'); this.knob = h('i'); this.stick.append(this.knob); this.stick.hidden = true; this.want = h('div', 'wanted'); this.want.hidden = true; this.stars = h('span'); this.lost = h('s'); this.say = h('small'); this.want.append(this.stars, this.lost, this.say); root.append(e, this.stick, this.want); this.root = root; this.memo = new Map();
    }
    set(el, key, v) { const k = this.memo.get(el) || {}; if (k[key] === v) return; k[key] = v; this.memo.set(el, k); if (key === 'text') el.textContent = v; else if (key === 'hidden') el.hidden = v; else if (key === 'class') el.className = v; else el.style[key] = v; }
    update(run, joy) {
      this.set(this.el, 'hidden', !run); this.set(this.stick, 'hidden', !(run && joy && run.def.view === 'road'));
      this.set(this.want, 'hidden', !(run && run.levelInfo)); if (!!(run && run.levelInfo) !== this.root.classList.contains('city')) this.root.classList.toggle('city');
      if (!run) return; if (run.levelInfo) this._chase(run);
      const S = run.series, n = run.n, C = M.series.caption, on = S.base > 0;
      this.set(this.top, 'visibility', on ? 'visible' : 'hidden');
      if (on) { this.set(this.b, 'text', num(S.base)); this.set(this.m, 'text', mult(S.mult)); const k = S.left(n); this.set(this.bar, 'transform', 'scaleX(' + k.toFixed(3) + ')'); this.set(this.bar, 'background', k < .34 ? '#ff7a4a' : '#ffd640'); }
      // подпись: свежее действие или итог закрытой серии
      const a = S.note, c = S.closed, at = a ? a.step : -1e9, ct = c ? c.step : -1e9; let text = '', age = 9, cls = '';
      if (c && ct >= at && c.sum) { age = (n - ct) / 120 / 1.6; text = (c.how === 'full' ? 'Серия ' : 'Удар · без множителя ') + '+' + num(c.sum); cls = c.how === 'full' ? 'ok' : 'bad'; }
      else if (a) { age = (n - at) / 120 / C; text = a.text + ' +' + num(a.points); }
      this.set(this.cap, 'text', age < 1 ? text : ''); this.set(this.cap, 'class', cls); this.set(this.cap, 'opacity', age < 1 ? String(Math.round((1 - age * age) * 20) / 20) : '0');
      if (joy) { const R = joy.R, d = Math.hypot(joy.px - joy.cx, joy.py - joy.cy), k = d > R ? R / d : 1; this.set(this.stick, 'width', R * 2 + 'px'); this.set(this.stick, 'height', R * 2 + 'px'); this.set(this.stick, 'transform', `translate(${joy.cx - R}px,${joy.cy - R}px)`); this.set(this.knob, 'transform', `translate(${(joy.px - joy.cx) * k}px,${(joy.py - joy.cy) * k}px)`); }
    }
    _chase(run) {
      const st = run.state2, L = run.level; this.set(this.stars, 'text', '★'.repeat(L)); this.set(this.lost, 'text', '★'.repeat(5 - L)); let t = '', hot = false;
      if (run.arrest) { t = 'Задержание: вырывайся'; hot = true; } else if (st === 'search') t = 'Поиск · ' + Math.max(1, Math.ceil(M.chase.search.time - run.searchT)) + ' с'; else if (st === 'calm') t = 'Ушёл!'; else if (run.spiked > 0) { t = 'Шины пробиты · ' + Math.ceil(run.spiked) + ' с'; hot = true; } else if (!run.seen) t = 'Тебя потеряли из виду';
      this.set(this.say, 'text', t); this.set(this.want, 'class', 'wanted' + (hot ? ' hot' : ''));
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
