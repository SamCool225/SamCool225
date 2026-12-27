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
      this.fingers = new Map(); // pointerId -> левая (1) или правая (2) половина
      this.zoneMask = 0;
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

    _updateZones() {
      let mask=0;
      for (const side of this.fingers.values()) mask|=side;
      this.zoneMask=mask;
    }
    _down(e) {
      e.preventDefault();
      if (this.onGesture) this.onGesture();
      if(this.cfg.controls==='zones'){
        this.fingers.set(e.pointerId,e.clientX<G.innerWidth/2 ? 1 : 2);
        this._updateZones();
        try{this.el.setPointerCapture(e.pointerId);}catch(err){}
        return;
      }
      if (this.pid !== null) { this.stats.ignoredExtra++; return; } // второй палец не перехватывает управление
      this.pid = e.pointerId;
      try { this.el.setPointerCapture(e.pointerId); } catch (err) {}
      this.cx = this.px = e.clientX; this.cy = this.py = e.clientY;
      this.lastDir = null;
    }

    _move(e) {
      if(this.fingers.has(e.pointerId)){
        e.preventDefault();
        const x=e.clientX-G.innerWidth/2;
        if(Math.abs(x)>5){
          const side=x<0 ? 1 : 2;
          if(this.fingers.get(e.pointerId)!==side){
            this.fingers.set(e.pointerId,side);
            this._updateZones();
          }
        }
        return;
      }
      if (e.pointerId !== this.pid) return;
      e.preventDefault();
      this.px = e.clientX; this.py = e.clientY;
      // центр подтягивается за пальцем, если тот ушёл далеко за радиус
      const R = this.cfg.joyRadius, dx = this.px - this.cx, dy = this.py - this.cy, d = Math.hypot(dx, dy);
      if (d > R * 1.35) { const k = (d - R * 1.35) / d; this.cx += dx * k; this.cy += dy * k; }
    }

    _up(e) {
      if(this.fingers.delete(e.pointerId)){this._updateZones(); return;}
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
      for (const id of this.fingers.keys()) {try {this.el.releasePointerCapture(id);}catch(err){}}
      this.fingers.clear();this.zoneMask=0;
      this.stats.resets++;
    }

    get zones() {
      if(this.cfg.controls!=='zones') return 0;
      if(this.zoneMask) return this.zoneMask;
      const k=this.keys;
      if(k.has('KeyW')||k.has('ArrowUp')) return 3;
      return (k.has('KeyA')||k.has('ArrowLeft') ? 1 : 0) |
             (k.has('KeyD')||k.has('ArrowRight') ? 2 : 0);
    }
    get joyActive() { return this.pid !== null; }

    sample() {
      const c = this.cfg;
      if(c.controls==='zones'){
        const mask=this.zones;
        return {throttle:mask ? 1 : 0, hasDir:mask!==0, neutral:false,
                turn:mask===1?-1:mask===2?1:0, dirX:0,dirY:0};
      }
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
