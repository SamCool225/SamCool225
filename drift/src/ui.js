// Интерфейс: приборы, отладочная панель, панель настроек на ходу.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {});
  const { clamp } = DR.util;

  function h(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  // кнопки интерфейса не пропускают касание к игровому полю
  function shield(el) { for (const t of ['pointerdown', 'pointermove', 'pointerup']) el.addEventListener(t, e => e.stopPropagation()); }

  class UI {
    constructor(root, app) {
      this.app = app; this.cfg = app.cfg;
      this.root = root;
      // --- приборы ---
      const hud = h('div', 'hud');
      hud.innerHTML = `
        <div class="gauges">
          <div class="spd"><b id="spd">0</b><span>км/ч</span></div>
          <div class="gear" id="gear">1</div>
          <div class="bars">
            <div class="bar"><i id="rpmBar"></i><em class="red"></em><span id="rpmTxt">900</span></div>
            <div class="bar boost"><i id="boostBar"></i><span id="boostTxt">0.00 бар</span></div>
          </div>
        </div>`;
      root.appendChild(hud);
      this.el = {};
      for (const id of ['spd', 'gear', 'rpmBar', 'rpmTxt', 'boostBar', 'boostTxt']) this.el[id] = hud.querySelector('#' + id);

      // --- кнопки ---
      const btns = h('div', 'btns');
      const mk = (txt, title, fn) => { const b = h('button', 'btn', txt); b.title = title; b.addEventListener('click', fn); btns.appendChild(b); return b; };
      this.bMute = mk('🔊', 'Звук', () => { this.cfg.muted = !this.cfg.muted; this._sync(); app.settingsChanged(); });
      mk('↺', 'Сброс позиции', () => app.resetCar());
      this.bDbg = mk('i', 'Отладка', () => { this.cfg.showDebug = !this.cfg.showDebug; this._sync(); app.settingsChanged(); });
      mk('⚙', 'Настройки', () => this.toggleSettings(true));
      shield(btns); root.appendChild(btns);

      // --- отладка ---
      this.dbg = h('pre', 'dbg'); shield(this.dbg); root.appendChild(this.dbg);

      // --- площадка «Газ» ---
      const pad = h('div', 'pad', '<b>ГАЗ</b><span>нейтраль</span>');
      pad.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); try { pad.setPointerCapture(e.pointerId); } catch (x) {} app.input.padDown(e.pointerId); pad.classList.add('on'); });
      const up = e => { e.stopPropagation(); app.input.padUp(e.pointerId); pad.classList.remove('on'); };
      pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up); pad.addEventListener('lostpointercapture', up);
      pad.addEventListener('pointermove', e => e.stopPropagation());
      this.pad = pad; root.appendChild(pad);

      // --- подсказка ---
      this.hint = h('div', 'hint', 'Веди палец в сторону поворота. Дальше от центра — больше газ.<br>Для заноса резко смени направление на полном газу.');
      root.appendChild(this.hint);

      // --- настройки ---
      this._buildSettings();
      this._sync();
      this.t = 0;
    }

    hideHint() { if (this.hint) { this.hint.remove(); this.hint = null; } }

    _buildSettings() {
      const cfg = this.cfg, app = this.app;
      const panel = h('div', 'settings');
      shield(panel);
      const head = h('div', 'shead');
      head.innerHTML = '<b>Полигон · ARC 02</b>';
      const close = h('button', 'btn', '✕'); close.addEventListener('click', () => this.toggleSettings(false));
      head.appendChild(close); panel.appendChild(head);
      const body = h('div', 'sbody'); panel.appendChild(body);
      this.controls = [];
      let group = null, box = null;
      for (const s of DR.SLIDERS) {
        if (s.g !== group) {
          group = s.g;
          const det = h('details', 'grp'); if (group !== 'Физика' && group !== 'Двигатель') det.open = true;
          det.appendChild(h('summary', null, group));
          box = h('div', 'gbox'); det.appendChild(box); body.appendChild(det);
        }
        const row = h('div', 'row');
        const lab = h('label', null, `<span>${s.l}</span><output></output>`);
        row.appendChild(lab);
        let input;
        if (s.opts) {
          input = h('div', 'seg');
          for (const [v, t] of s.opts) {
            const b = h('button', 'segb', t); b.dataset.v = v;
            b.addEventListener('click', () => { cfg[s.k] = v; this._refreshControls(); app.settingsChanged(s.k); });
            input.appendChild(b);
          }
        } else if (s.bool) {
          input = h('button', 'segb tog', '');
          input.addEventListener('click', () => { cfg[s.k] = !cfg[s.k]; this._refreshControls(); app.settingsChanged(s.k); });
        } else {
          input = h('input'); input.type = 'range'; input.min = s.min; input.max = s.max; input.step = s.s;
          input.addEventListener('input', () => { cfg[s.k] = parseFloat(input.value); lab.querySelector('output').textContent = s.f(cfg[s.k]); app.settingsChanged(s.k); });
        }
        row.appendChild(input); box.appendChild(row);
        this.controls.push({ s, input, out: lab.querySelector('output') });
      }
      const foot = h('div', 'sfoot');
      const reset = h('button', 'btn wide', 'Вернуть исходные');
      reset.addEventListener('click', () => { DR.resetSettings(cfg); this._refreshControls(); this._sync(); app.settingsChanged('*'); });
      foot.appendChild(reset);
      this.storeNote = h('div', 'note', DR.store.available ? 'Настройки сохраняются на этом устройстве.' : 'Хранилище недоступно — настройки действуют до закрытия страницы.');
      foot.appendChild(this.storeNote);
      panel.appendChild(foot);
      this.settings = panel;
      this.root.appendChild(panel);
      this._refreshControls();
    }

    _refreshControls() {
      const cfg = this.cfg;
      for (const c of this.controls) {
        const v = cfg[c.s.k];
        if (c.s.opts) { for (const b of c.input.children) b.classList.toggle('on', b.dataset.v === v); c.out.textContent = ''; }
        else if (c.s.bool) { c.input.textContent = v ? 'Вкл' : 'Выкл'; c.input.classList.toggle('on', !!v); c.out.textContent = ''; }
        else { c.input.value = v; c.out.textContent = c.s.f(v); }
      }
      this._sync();
    }

    toggleSettings(open) {
      this.settings.classList.toggle('open', open);
      this.app.input.reset(); // касание интерфейса не должно оставить газ
    }

    _sync() {
      this.bMute.textContent = this.cfg.muted ? '🔇' : '🔊';
      this.bDbg.classList.toggle('on', this.cfg.showDebug);
      this.dbg.style.display = this.cfg.showDebug ? 'block' : 'none';
      this.pad.style.display = this.cfg.gasPad ? 'flex' : 'none';
    }

    update(dt, world, stats) {
      this.t += dt;
      if (this.t < 1 / 20) return; // DOM обновляем ~20 раз в секунду
      this.t = 0;
      const car = world.car, pt = car.pt, b = car.boost, cfg = this.cfg;
      this.el.spd.textContent = Math.round(car.speed * 3.6);
      this.el.gear.textContent = car.unstick>0 ? 'R' : pt.mode === 'neutral' ? 'N' : pt.mode === 'shift' ? '·' : String(pt.gear);
      const rf = clamp(pt.rpm / (cfg.limiterRpm + 300), 0, 1);
      this.el.rpmBar.style.width = (rf * 100).toFixed(1) + '%';
      this.el.rpmBar.classList.toggle('cut', pt.cut);
      this.el.rpmTxt.textContent = Math.round(pt.rpm / 10) * 10 + ' об/мин';
      const showBoost = cfg.boostType !== 'na';
      this.el.boostBar.parentNode.style.visibility = showBoost ? 'visible' : 'hidden';
      const maxBar = Math.max(b.maxBar, 0.01);
      this.el.boostBar.style.width = clamp(b.bar / maxBar * 100, 0, 110).toFixed(1) + '%';
      this.el.boostTxt.textContent = b.bar.toFixed(2) + ' бар' + (cfg.boostType === 'sc' ? ' · нагн.' : '');
      if (cfg.showDebug) {
        const deg = r => (r * 180 / Math.PI).toFixed(0);
        this.dbg.textContent =
          `газ      ${(pt.throttle * 100).toFixed(0)}%  факт ${(pt.thrEff * 100).toFixed(0)}%\n` +
          `занос    ${deg(car.beta)}°  руль ${deg(car.steer)}°\n` +
          `ротор    ${(b.rotor * 100).toFixed(0)}%  давл ${(b.pressure * 100).toFixed(0)}%\n` +
          `нагрузка ${(pt.load * 100).toFixed(0)}%  ${pt.locked ? 'сцепл' : pt.mode}\n` +
          `пробукс  ${car.slipVel.toFixed(1)} м/с\n` +
          `перепуск ${(b.wastegate * 100).toFixed(0)}%  ту ${b.pulseCount}\n` +
          `FPS      ${stats.fps.toFixed(0)}  кадр ${(stats.cpuMs || 0).toFixed(1)} мс  холст ${this.app.render.cv.width}×${this.app.render.cv.height}\n` +
          `звук     ${stats.audio}`;
      }
    }
  }

  DR.UI = UI;
})(typeof window !== 'undefined' ? window : globalThis);
