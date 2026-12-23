// Ввод одним пальцем: плавающий джойстик. Направление от центра к пальцу —
// желаемое направление движения в координатах экрана, длина — газ 0..100%.
// Отдельная тестовая площадка «Газ» даёт перегазовку на нейтрали.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {});
  const { clamp } = DR.util;

  class Input {
    constructor(el, cfg) {
      this.el = el; this.cfg = cfg;
      this.pid = null;            // палец джойстика
      this.cx = 0; this.cy = 0;   // центр
      this.px = 0; this.py = 0;   // палец
      this.lastDir = null;
      this.pad = false; this.padId = null;
      this.keys = new Set();
      this.onGesture = null;      // колбэк первого жеста (звук)
      this.stats = { ignoredExtra: 0, resets: 0 };

      el.addEventListener('pointerdown', e => this._down(e), { passive: false });
      el.addEventListener('pointermove', e => this._move(e), { passive: false });
      el.addEventListener('pointerup', e => this._up(e));
      el.addEventListener('pointercancel', e => this._up(e));
      el.addEventListener('lostpointercapture', e => this._up(e));
      el.addEventListener('contextmenu', e => e.preventDefault());
      G.addEventListener('blur', () => this.reset());
      G.addEventListener('keydown', e => this._key(e, true));
      G.addEventListener('keyup', e => this._key(e, false));
    }

    _down(e) {
      e.preventDefault();
      if (this.onGesture) this.onGesture();
      if (this.pid !== null) { this.stats.ignoredExtra++; return; } // второй палец не перехватывает управление
      this.pid = e.pointerId;
      try { this.el.setPointerCapture(e.pointerId); } catch (err) {}
      this.cx = this.px = e.clientX; this.cy = this.py = e.clientY;
      this.lastDir = null;
    }

    _move(e) {
      if (e.pointerId !== this.pid) return;
      e.preventDefault();
      this.px = e.clientX; this.py = e.clientY;
      // центр подтягивается за пальцем, если тот ушёл далеко за радиус
      const R = this.cfg.joyRadius, dx = this.px - this.cx, dy = this.py - this.cy, d = Math.hypot(dx, dy);
      if (d > R * 1.35) { const k = (d - R * 1.35) / d; this.cx += dx * k; this.cy += dy * k; }
    }

    _up(e) {
      if (e.pointerId !== this.pid) return;
      this.pid = null;
      this.lastDir = null;
    }

    padDown(id) { if (this.onGesture) this.onGesture(); this.pad = true; this.padId = id; }
    padUp(id) { if (id === undefined || id === this.padId) { this.pad = false; this.padId = null; } }

    _key(e, down) {
      const k = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft'].includes(k)) {
        if (down && this.onGesture) this.onGesture();
        if (down) this.keys.add(k); else this.keys.delete(k);
        if (k === 'Space') this.pad = down;
        e.preventDefault();
      }
    }

    // Сброс при потере фокуса, уходе в фон, смене ориентации — газ не залипает.
    reset() {
      if (this.pid !== null) { try { this.el.releasePointerCapture(this.pid); } catch (e) {} }
      this.pid = null; this.pad = false; this.padId = null; this.keys.clear(); this.lastDir = null;
      this.stats.resets++;
    }

    get joyActive() { return this.pid !== null; }

    sample() {
      const c = this.cfg;
      let throttle = 0, dirX = 0, dirY = 0, hasDir = false;
      if (this.pid !== null) {
        const R = c.joyRadius, dx = this.px - this.cx, dy = this.py - this.cy, d = Math.hypot(dx, dy);
        const dead = c.joyDead * R;
        if (d > dead) {
          throttle = clamp((d - dead) / (R - dead), 0, 1);
          dirX = dx / d; dirY = dy / d; hasDir = true;
          this.lastDir = [dirX, dirY];
        } else if (this.lastDir) {
          // внутри мёртвой зоны держим последнее направление, но без газа
          dirX = this.lastDir[0]; dirY = this.lastDir[1]; hasDir = true;
        }
      } else if (this.keys.size) {
        const K = this.keys;
        const x = (K.has('ArrowRight') || K.has('KeyD') ? 1 : 0) - (K.has('ArrowLeft') || K.has('KeyA') ? 1 : 0);
        const y = (K.has('ArrowDown') || K.has('KeyS') ? 1 : 0) - (K.has('ArrowUp') || K.has('KeyW') ? 1 : 0);
        if (x || y) { const d = Math.hypot(x, y); dirX = x / d; dirY = y / d; hasDir = true; throttle = K.has('ShiftLeft') ? 0.5 : 1; }
      }
      let neutral = false;
      if (this.pad && c.gasPad) { neutral = true; throttle = Math.max(throttle, c.padThrottle); }
      return { throttle, dirX, dirY, hasDir, neutral };
    }
  }

  DR.Input = Input;
})(typeof window !== 'undefined' ? window : globalThis);
