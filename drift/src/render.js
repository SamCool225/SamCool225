// Отрисовка: камера сверху без вращения мира, полигон, следы шин, дым, машина.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {});
  const { clamp, lerp } = DR.util;
  const SKID_PPM = 5; // пикселей следов на метр

  class Renderer {
    constructor(canvas, world, cfg) {
      this.cv = canvas; this.ctx = canvas.getContext('2d', { alpha: false });
      this.world = world; this.cfg = cfg;
      this.cam = { x: world.car.x, y: world.car.y, zoom: 12 };
      this.smoke = [];
      this.lastSkid = { rl: null, rr: null, fl: null, fr: null };
      this._skidCanvas();
      this._asphalt();
      this.resize();
    }

    resize() {
      // чем меньше пикселей холста, тем легче держать 120 кадров/с;
      // «средняя» — 2 пикселя на точку, на глаз почти не отличается от полной
      const cap = { hi: 3, mid: 2, eco: 1.5 }[this.cfg.quality] || 2;
      const dpr = Math.min(G.devicePixelRatio || 1, cap);
      this.quality = this.cfg.quality;
      this.dpr = dpr;
      this.W = G.innerWidth; this.H = G.innerHeight;
      this.cv.width = Math.round(this.W * dpr); this.cv.height = Math.round(this.H * dpr);
      this.cv.style.width = this.W + 'px'; this.cv.style.height = this.H + 'px';
    }

    _skidCanvas() {
      const L = this.world.track.lot;
      const w = Math.ceil((L.x1 - L.x0) * SKID_PPM), h = Math.ceil((L.y1 - L.y0) * SKID_PPM);
      this.skid = document.createElement('canvas'); this.skid.width = w; this.skid.height = h;
      this.sctx = this.skid.getContext('2d');
      this.sctx.lineCap = 'round';
    }

    clearSkids() { this.sctx.clearRect(0, 0, this.skid.width, this.skid.height); for (const k in this.lastSkid) this.lastSkid[k] = null; }

    _asphalt() {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const x = c.getContext('2d');
      x.fillStyle = '#3b3f45'; x.fillRect(0, 0, 128, 128);
      let s = 7;
      const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 1400; i++) {
        const v = 50 + r() * 30 | 0;
        x.fillStyle = `rgba(${v},${v + 3},${v + 8},${0.25 + r() * 0.35})`;
        x.fillRect(r() * 128, r() * 128, 1 + r() * 1.5, 1 + r() * 1.5);
      }
      this.asphalt = this.ctx.createPattern(c, 'repeat');
    }

    // точка в мире → пиксели холста следов
    _sk(x, y) { const L = this.world.track.lot; return [(x - L.x0) * SKID_PPM, (y - L.y0) * SKID_PPM]; }

    // поза машины между двумя шагами физики: на 120 Гц кадр и шаг не совпадают по фазе,
    // без сглаживания машина дёргается (0 или 2 шага за кадр)
    _view(alpha) {
      const c = this.world.car;
      if (c.px === undefined) return c;
      const a = clamp(alpha, 0, 1);
      let dh = c.h - c.ph; dh -= Math.round(dh / (2 * Math.PI)) * 2 * Math.PI;
      const v = Object.create(c);
      v.x = c.px + (c.x - c.px) * a; v.y = c.py + (c.y - c.py) * a;
      v.h = c.ph + dh * a; v.steer = c.pst + (c.steer - c.pst) * a;
      return v;
    }

    update(dt, alpha) {
      const car = this._view(alpha === undefined ? 1 : alpha);
      this.view = car;
      // следы шин
      const c = Math.cos(car.h), s = Math.sin(car.h);
      const wheel = (lx, ly) => [car.x + lx * c - ly * s, car.y + lx * s + ly * c];
      const marks = [['rl', -1.35, -0.78, car.skidR], ['rr', -1.35, 0.78, car.skidR], ['fl', 1.25, -0.78, car.skidF], ['fr', 1.25, 0.78, car.skidF]];
      const sc = this.sctx;
      for (const [k, lx, ly, inten] of marks) {
        const p = wheel(lx, ly);
        if (inten > 0.08) {
          const prev = this.lastSkid[k];
          if (prev) {
            const a = this._sk(prev[0], prev[1]), b = this._sk(p[0], p[1]);
            sc.strokeStyle = `rgba(6,6,8,${clamp(0.25 + inten * 0.6, 0, 0.8)})`;
            sc.lineWidth = 0.34 * SKID_PPM;
            sc.beginPath(); sc.moveTo(a[0], a[1]); sc.lineTo(b[0], b[1]); sc.stroke();
          }
          this.lastSkid[k] = p;
        } else this.lastSkid[k] = null;
      }
      // дым от задних колёс при пробуксовке и заносе
      const smokeRate = clamp(car.skidR * 1.3 + car.slipVel / 10, 0, 2) * (car.speed > 1 || car.slipVel > 2 ? 1 : 0);
      if (smokeRate > 0.15) {
        const n = smokeRate * 28 * dt;
        this._smokeAcc = (this._smokeAcc || 0) + n;
        while (this._smokeAcc >= 1 && this.smoke.length < 260) {
          this._smokeAcc -= 1;
          const p = wheel(-1.5, (Math.random() - 0.5) * 1.8);
          this.smoke.push({ x: p[0], y: p[1], vx: car.vx * 0.25 + (Math.random() - 0.5) * 1.5, vy: car.vy * 0.25 + (Math.random() - 0.5) * 1.5, r: 0.5, life: 1.1 + Math.random() * 0.9, t: 0, a: 0.11 * clamp(smokeRate, 0.3, 1) });
        }
      }
      for (const p of this.smoke) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.exp(-1.5 * dt); p.vy *= Math.exp(-1.5 * dt); p.r += dt * 1.9; }
      this.smoke = this.smoke.filter(p => p.t < p.life);

      // камера: упреждение по скорости, плавно, без вращения
      const arcade = this.cfg.handling === 'arcade';
      const look = arcade ? .26 : .55;
      const tx = car.x + car.vx * look, ty = car.y + car.vy * look;
      const k = 1 - Math.exp(-dt * (arcade ? 8 : 5));
      this.cam.x += (tx - this.cam.x) * k; this.cam.y += (ty - this.cam.y) * k;
      const base = Math.min(this.W, this.H) / 400 * 15.5 * this.cfg.camZoom;
      const zt = arcade ? base*1.14/(1+clamp(car.speed/45,0,1.3)*.36)
                        : base / (1 + clamp(car.speed / 45, 0, 1.2) * 0.75);
      if(arcade){
        // Ограничиваем отставание камеры на узком экране даже при резком развороте.
        const lim = Math.max(1,Math.min(this.W,this.H)*.29/this.cam.zoom);
        this.cam.x = car.x + clamp(this.cam.x-car.x,-lim,lim);
        this.cam.y = car.y + clamp(this.cam.y-car.y,-lim,lim);
      }
      this.cam.zoom += (zt - this.cam.zoom) * (1 - Math.exp(-dt * 1.5));
    }

    draw(alpha, ui) {
      if (this.quality !== this.cfg.quality) this.resize();
      const x = this.ctx, W = this.W, H = this.H, dpr = this.dpr;
      const car = this.view || this.world.car, T = this.world.track, z = this.cam.zoom;
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      x.fillStyle = '#1d2a1f'; x.fillRect(0, 0, W, H);
      // мир
      x.setTransform(dpr * z, 0, 0, dpr * z, dpr * (W / 2 - this.cam.x * z), dpr * (H * 0.5 - this.cam.y * z));
      const L = T.lot;
      // рисуем только видимую часть площадки
      const vx0 = Math.max(L.x0, this.cam.x - W / z), vx1 = Math.min(L.x1, this.cam.x + W / z);
      const vy0 = Math.max(L.y0, this.cam.y - H / z), vy1 = Math.min(L.y1, this.cam.y + H / z);
      if (vx1 > vx0 && vy1 > vy0) {
        x.fillStyle = this.asphalt;
        x.save(); x.scale(0.12, 0.12); x.fillRect(vx0 / 0.12, vy0 / 0.12, (vx1 - vx0) / 0.12, (vy1 - vy0) / 0.12); x.restore();
      }
      // швы бетонных плит каждые 12 м — ощущение скорости на пустой площадке
      x.strokeStyle = 'rgba(0,0,0,0.22)'; x.lineWidth = 0.12;
      x.beginPath();
      for (let gx = Math.ceil(vx0 / 12) * 12; gx <= vx1; gx += 12) { x.moveTo(gx, vy0); x.lineTo(gx, vy1); }
      for (let gy = Math.ceil(vy0 / 12) * 12; gy <= vy1; gy += 12) { x.moveTo(vx0, gy); x.lineTo(vx1, gy); }
      x.stroke();
      x.strokeStyle = 'rgba(255,255,255,0.05)'; x.lineWidth = 0.08;
      x.beginPath();
      for (let gx = Math.ceil(vx0 / 12) * 12; gx <= vx1; gx += 12) { x.moveTo(gx + 0.12, vy0); x.lineTo(gx + 0.12, vy1); }
      for (let gy = Math.ceil(vy0 / 12) * 12; gy <= vy1; gy += 12) { x.moveTo(vx0, gy + 0.12); x.lineTo(vx1, gy + 0.12); }
      x.stroke();
      // дорога с поворотами — чуть темнее
      x.strokeStyle = 'rgba(20,22,26,0.45)'; x.lineWidth = 16;
      for (const rd of T.roads) { x.beginPath(); x.arc(rd.cx, rd.cy, rd.r, rd.a0, rd.a1); x.stroke(); }
      x.strokeStyle = 'rgba(255,255,255,0.75)'; x.lineWidth = 0.18;
      for (const rd of T.roads) {
        x.beginPath(); x.arc(rd.cx, rd.cy, rd.r - 8, rd.a0, rd.a1); x.stroke();
        x.beginPath(); x.arc(rd.cx, rd.cy, rd.r + 8, rd.a0, rd.a1); x.stroke();
      }
      // следы
      x.imageSmoothingEnabled = true;
      if (vx1 > vx0 && vy1 > vy0) {
        const sx = (vx0 - L.x0) * SKID_PPM, sy = (vy0 - L.y0) * SKID_PPM;
        x.drawImage(this.skid, sx, sy, (vx1 - vx0) * SKID_PPM, (vy1 - vy0) * SKID_PPM, vx0, vy0, vx1 - vx0, vy1 - vy0);
      }
      // разметка
      x.strokeStyle = 'rgba(255,255,255,0.8)'; x.lineWidth = 0.2;
      x.beginPath(); for (const l of T.lines) { x.moveTo(l[0], l[1]); x.lineTo(l[2], l[3]); } x.stroke();
      x.strokeStyle = 'rgba(255,214,64,0.85)'; x.lineWidth = 0.18;
      x.beginPath(); for (const l of T.dashes) { x.moveTo(l[0], l[1]); x.lineTo(l[2], l[3]); } x.stroke();
      for (const c of T.circles) {
        x.beginPath(); x.arc(c[0], c[1], c[2], 0, Math.PI * 2);
        if (c[3] === 'dot') { x.fillStyle = 'rgba(255,214,64,0.9)'; x.fill(); }
        else { x.strokeStyle = 'rgba(255,214,64,0.85)'; x.lineWidth = 0.3; x.stroke(); }
      }
      for (const zn of T.zones) {
        x.strokeStyle = 'rgba(120,200,255,0.6)'; x.lineWidth = 0.2; x.setLineDash([1, 0.8]);
        x.strokeRect(zn.x - zn.w / 2, zn.y - zn.h / 2, zn.w, zn.h); x.setLineDash([]);
      }
      x.fillStyle = 'rgba(255,255,255,0.55)'; x.font = '600 2.4px system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      for (const t of T.texts) x.fillText(t[2], t[0], t[1]);
      for (const zn of T.zones) x.fillText(zn.label, zn.x, zn.y);
      // ограждение из шин по периметру
      x.strokeStyle = '#d23b2e'; x.lineWidth = 1.2; x.setLineDash([2, 2]);
      x.strokeRect(L.x0 - 0.6, L.y0 - 0.6, L.x1 - L.x0 + 1.2, L.y1 - L.y0 + 1.2);
      x.strokeStyle = '#eeeeee'; x.lineDashOffset = 2; x.strokeRect(L.x0 - 0.6, L.y0 - 0.6, L.x1 - L.x0 + 1.2, L.y1 - L.y0 + 1.2);
      x.setLineDash([]); x.lineDashOffset = 0;
      // конусы
      for (const k of T.cones) this._cone(x, k);
      // дым под машиной не рисуем — сверху
      this._car(x, car);
      for (const p of this.smoke) {
        const a = p.a * (1 - p.t / p.life);
        x.fillStyle = `rgba(225,228,232,${a})`;
        x.beginPath(); x.arc(p.x, p.y, p.r, 0, Math.PI * 2); x.fill();
      }
      // экран
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (ui && ui.joy) this._joy(x, ui.joy);
    }

    _cone(x, k) {
      x.save(); x.translate(k.x, k.y);
      if (k.down) {
        x.rotate(k.a);
        x.fillStyle = '#ff6a1a'; x.beginPath(); x.moveTo(-0.35, -0.2); x.lineTo(0.4, 0); x.lineTo(-0.35, 0.2); x.closePath(); x.fill();
      } else {
        x.fillStyle = 'rgba(0,0,0,0.35)'; x.beginPath(); x.arc(0.1, 0.1, 0.32, 0, Math.PI * 2); x.fill();
        x.fillStyle = '#ff6a1a'; x.beginPath(); x.arc(0, 0, 0.28, 0, Math.PI * 2); x.fill();
        x.fillStyle = '#fff'; x.beginPath(); x.arc(0, 0, 0.14, 0, Math.PI * 2); x.fill();
        x.fillStyle = '#ff6a1a'; x.beginPath(); x.arc(0, 0, 0.07, 0, Math.PI * 2); x.fill();
      }
      x.restore();
    }

    _car(x, car) {
      const L = 4.4, Wd = 1.84;
      // крен и тангаж: смещение кузова против ускорения
      const ox = clamp(-car.ax * 0.012, -0.12, 0.12), oy = clamp(-car.ay * 0.014, -0.14, 0.14);
      x.save(); x.translate(car.x, car.y); x.rotate(car.h);
      // тень
      x.fillStyle = 'rgba(0,0,0,0.38)';
      this._rr(x, -L / 2 + 0.25, -Wd / 2 + 0.22, L, Wd, 0.45); x.fill();
      // колёса
      x.fillStyle = '#111';
      const wl = 0.68, ww = 0.26;
      for (const [lx, ly, st] of [[1.3, -0.82, 1], [1.3, 0.82, 1], [-1.35, -0.82, 0], [-1.35, 0.82, 0]]) {
        x.save(); x.translate(lx, ly); if (st) x.rotate(car.steer); x.fillRect(-wl / 2, -ww / 2, wl, ww); x.restore();
      }
      // кузов
      x.translate(ox, oy);
      x.fillStyle = '#e8542c';
      this._rr(x, -L / 2, -Wd / 2, L, Wd, 0.42); x.fill();
      x.strokeStyle = 'rgba(0,0,0,0.35)'; x.lineWidth = 0.05; x.stroke();
      // полоса по капоту к носу — направление видно сразу
      x.fillStyle = '#fff3e6';
      x.beginPath(); x.moveTo(2.15, 0); x.lineTo(1.0, -0.22); x.lineTo(1.0, 0.22); x.closePath(); x.fill();
      x.fillRect(-1.9, -0.12, 2.9, 0.24);
      // стекло и крыша
      x.fillStyle = '#22303c';
      this._rr(x, 0.2, -0.74, 0.75, 1.48, 0.22); x.fill();
      this._rr(x, -1.55, -0.68, 0.45, 1.36, 0.15); x.fill();
      x.fillStyle = '#d24a26';
      this._rr(x, -1.1, -0.72, 1.3, 1.44, 0.18); x.fill();
      // фары и фонари
      x.fillStyle = '#fffbd6';
      x.fillRect(2.05, -0.82, 0.15, 0.38); x.fillRect(2.05, 0.44, 0.15, 0.38);
      x.fillStyle = car.pt.throttle < 0.05 && car.speed > 2 ? '#ff2a2a' : '#8a1010';
      x.fillRect(-2.2, -0.8, 0.12, 0.42); x.fillRect(-2.2, 0.38, 0.12, 0.42);
      x.restore();
      // свет фар — короткий конус вперёд
      x.save(); x.translate(car.x, car.y); x.rotate(car.h);
      const g = x.createLinearGradient(2.2, 0, 9, 0);
      g.addColorStop(0, 'rgba(255,250,210,0.16)'); g.addColorStop(1, 'rgba(255,250,210,0)');
      x.fillStyle = g; x.beginPath(); x.moveTo(2.2, -0.8); x.lineTo(9, -2.4); x.lineTo(9, 2.4); x.lineTo(2.2, 0.8); x.closePath(); x.fill();
      x.restore();
    }

    _rr(x, X, Y, w, h, r) {
      x.beginPath(); x.moveTo(X + r, Y); x.lineTo(X + w - r, Y); x.quadraticCurveTo(X + w, Y, X + w, Y + r);
      x.lineTo(X + w, Y + h - r); x.quadraticCurveTo(X + w, Y + h, X + w - r, Y + h); x.lineTo(X + r, Y + h);
      x.quadraticCurveTo(X, Y + h, X, Y + h - r); x.lineTo(X, Y + r); x.quadraticCurveTo(X, Y, X + r, Y); x.closePath();
    }

    _joy(x, j) {
      x.strokeStyle = 'rgba(255,255,255,0.28)'; x.lineWidth = 2;
      x.beginPath(); x.arc(j.cx, j.cy, j.R, 0, Math.PI * 2); x.stroke();
      x.strokeStyle = 'rgba(255,255,255,0.12)';
      x.beginPath(); x.arc(j.cx, j.cy, j.R * j.dead, 0, Math.PI * 2); x.stroke();
      const dx = j.px - j.cx, dy = j.py - j.cy, d = Math.hypot(dx, dy), k = d > j.R ? j.R / d : 1;
      x.fillStyle = `rgba(255,${Math.round(255 - 140 * j.thr)},${Math.round(255 - 200 * j.thr)},0.35)`;
      x.beginPath(); x.arc(j.cx + dx * k, j.cy + dy * k, 14, 0, Math.PI * 2); x.fill();
      x.fillStyle = 'rgba(255,255,255,0.5)'; x.beginPath(); x.arc(j.cx, j.cy, 3, 0, Math.PI * 2); x.fill();
    }
  }

  DR.Renderer = Renderer;
})(typeof window !== 'undefined' ? window : globalThis);
