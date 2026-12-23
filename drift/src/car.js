// Физика автомобиля: курс кузова, вектор скорости и угловая скорость хранятся
// раздельно. Велосипедная модель с двумя осями, переносом веса, кругом трения
// задней оси и пробуксовкой ведущих колёс. Аркадная, но предсказуемая.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {});
  const { clamp, wrap, deg } = DR.util;
  const GRAV = 9.81;

  // Боковая сила шины: пик на peakSlip, дальше спад до slideGrip.
  function lateral(alpha, cfg) {
    const pk = deg(cfg.peakSlipDeg);
    const C = 1 + 2 * Math.acos(clamp(cfg.slideGrip, 0.05, 0.999)) / Math.PI; // sin(C·π/2) = slideGrip
    const B = Math.tan(Math.PI / (2 * C)) / pk;
    return Math.sin(C * Math.atan(B * alpha));
  }

  class Car {
    constructor(cfg) { this.cfg = cfg; this.pt = new DR.Powertrain(); this.reset(0, 0, -Math.PI / 2); }

    reset(x, y, h) {
      this.x = x; this.y = y; this.h = h;
      this.vx = 0; this.vy = 0; this.r = 0;
      this.steer = 0; this.steerSign = 1;
      this.slipVel = 0;
      this.ax = 0; this.ay = 0;           // сглаженные ускорения в осях кузова
      this.u = 0; this.w = 0; this.beta = 0; this.speed = 0;
      this.alphaF = 0; this.alphaR = 0;
      this.skidF = 0; this.skidR = 0;     // интенсивность следов 0..1
      this.contact = 0;
      this.pt.reset();
    }

    get boost() { return this.pt.boost; }

    // inp: { throttle 0..1, dirX, dirY (экранные=мировые), hasDir, neutral }
    step(dt, inp) {
      const cfg = this.cfg;
      const m = cfg.mass, a = cfg.cgToFront, b = cfg.cgToRear, L = a + b;
      const Iz = m * a * b * 1.05 * cfg.yawInertiaK;
      const c = Math.cos(this.h), s = Math.sin(this.h);
      let u = this.vx * c + this.vy * s;      // вперёд
      let w = -this.vx * s + this.vy * c;     // вправо (экран: y вниз)
      const speed = Math.hypot(u, w);

      // --- руль ---
      // Колёса направляются так, чтобы передняя ось тянула скорость к цели:
      // базой служит направление скорости передней оси, к нему добавляется
      // ограниченный угол увода (не больше ~1.3 пика). На малой скорости — от кузова.
      let want = 0;
      if (inp.hasDir) {
        const tgt = Math.atan2(inp.dirY, inp.dirX);
        let errBody = wrap(tgt - this.h);
        if (Math.abs(errBody) > deg(150)) errBody = this.steerSign * Math.abs(errBody);
        else if (Math.abs(errBody) > deg(3)) this.steerSign = Math.sign(errBody);
        const lowSpeed = clamp(errBody, -deg(cfg.steerLockDeg), deg(cfg.steerLockDeg));
        if (speed > 2.5 && u > 0.5) {
          const vdirF = Math.atan2(w + a * this.r, u);          // относительно кузова
          let errV = wrap(tgt - (this.h + Math.atan2(w, u)));   // от направления движения
          if (Math.abs(errV) > deg(150)) errV = this.steerSign * Math.abs(errV);
          const pk = deg(cfg.peakSlipDeg) * cfg.steerAssist;
          // если кузов уже вращается быстрее, чем позволяет сцепление на этой
          // скорости, передняя ось перестаёт докручивать и тянет против вращения
          const rGrip = cfg.tireMu * cfg.grip * 9.81 / Math.max(speed, 4);
          const sgn = errV >= 0 ? 1 : -1;
          let f = clamp(1 - (this.r * sgn - rGrip) / rGrip * cfg.yawAssist, -1, 1);
          // кузов уже развёрнут внутрь поворота сильнее предела — не докручивать
          const b0 = Math.atan2(w, u);
          if (b0 * sgn < 0) f = Math.min(f, clamp(1 - (Math.abs(b0) - deg(cfg.driftMaxDeg) * 0.6) / (deg(cfg.driftMaxDeg) * 0.4) * cfg.yawAssist * 0.5, -1, 1));
          const hi = vdirF + clamp(errV * 1.2, -pk, pk) * f;
          const k = clamp((speed - 2.5) / 4, 0, 1);
          want = lowSpeed + (hi - lowSpeed) * k;
        } else want = lowSpeed;
        const beta = speed > 2 ? Math.atan2(w, Math.abs(u) + 0.01) : 0;
        const lock = deg(Math.abs(beta) > deg(10) ? cfg.driftLockDeg : cfg.steerLockDeg);
        want = clamp(want, -lock, lock);
      }
      const rate = deg(260) * cfg.steerSpeed / (1 + speed / 45);
      const ds = want - this.steer;
      this.steer += clamp(ds, -rate * dt, rate * dt);

      // --- нагрузка на оси ---
      const wt = m * this.ax * cfg.cgHeight / L;
      const FzF = Math.max(0.15 * m * GRAV, m * GRAV * b / L - wt);
      const FzR = Math.max(0.15 * m * GRAV, m * GRAV * a / L + wt);
      const mu = cfg.tireMu * cfg.grip;
      const muF = mu * cfg.frontGrip * FzF, muR = mu * cfg.rearGrip * FzR;

      // --- привод (задний) ---
      const surf = u + this.slipVel;
      const d = this.pt.pre(dt, inp.throttle, !!inp.neutral, surf, cfg);
      let Fx;
      const FgripLimit = muR;
      if (d.locked && this.slipVel < 0.05) {
        // колёса держат: сила на дорогу с учётом инерции мотора
        const Fground = d.driveF * m / (m + d.meq);
        if (Math.abs(Fground) <= FgripLimit) { Fx = Fground; this.slipVel = 0; }
        else { Fx = Math.sign(Fground) * FgripLimit * cfg.spinGrip; this.slipVel = Fground > 0 ? 0.06 : 0; }
      } else if (this.slipVel > 0) {
        Fx = FgripLimit * cfg.spinGrip * (1 - 0.12 * clamp(this.slipVel / 10, 0, 1));
        const meqSpin = Math.max(d.meq, 30) + 25;
        this.slipVel += (d.driveF - Fx) / meqSpin * dt;
        if (this.slipVel <= 0) { this.slipVel = 0; Fx = Math.min(Fx, Math.max(0, d.driveF)); }
      } else {
        Fx = clamp(d.driveF, -FgripLimit, FgripLimit);
      }
      this.slipVel = clamp(this.slipVel, 0, 60);

      // --- боковые силы ---
      const uDen = Math.max(Math.abs(u), 2.5);
      const dirSign = u >= -0.5 ? 1 : -1;
      const alphaF = Math.atan2(w + a * this.r, uDen) - this.steer * dirSign * clamp(Math.abs(u) / 2.5, 0, 1);
      const alphaR = Math.atan2(w - b * this.r, uDen);
      let FyF = -muF * lateral(alphaF, cfg);
      let FyR = -muR * lateral(alphaR, cfg);
      const availR = Math.max(muR * cfg.driftLatGrip, Math.sqrt(Math.max(0, muR * muR - Fx * Fx)));
      FyR = clamp(FyR, -availR, availR);

      // --- сопротивления ---
      const roll = cfg.rollCrr * m * GRAV * clamp(u / 0.6, -1, 1);
      const aero = 0.5 * 1.2 * cfg.dragCdA * u * Math.abs(u);
      // торможение при скольжении: боковые силы с проекцией на скорость уже это дают,
      // плюс небольшие потери в пятне контакта
      const scrub = (Math.abs(alphaR) + Math.abs(alphaF)) * 0.02 * m * GRAV * clamp(u / 3, -1, 1);

      const cs = Math.cos(this.steer), sn = Math.sin(this.steer);
      const Fbx = Fx - roll - aero - scrub - FyF * sn;
      const Fby = FyR + FyF * cs;
      const Mz = a * FyF * cs - b * FyR - cfg.yawDamp * m * this.r * clamp(speed / 10, 0, 1);

      this.dbg = { FyF, FyR, Fx, Mz, FzF, FzR, availR };
      // --- интегрирование (полунеявный Эйлер) ---
      const Fwx = Fbx * c - Fby * s, Fwy = Fbx * s + Fby * c;
      this.vx += Fwx / m * dt;
      this.vy += Fwy / m * dt;
      this.r += Mz / Iz * dt;
      // на месте — без вращения и дрожи
      const sp2 = Math.hypot(this.vx, this.vy);
      if (sp2 < 0.4 && d.driveF < 50) { this.vx *= Math.exp(-6 * dt); this.vy *= Math.exp(-6 * dt); }
      if (sp2 < 1.5) this.r *= Math.exp(-(1.5 - sp2) * 8 * dt);
      this.h = wrap(this.h + this.r * dt);
      this.x += this.vx * dt;
      this.y += this.vy * dt;

      // --- телеметрия ---
      const c2 = Math.cos(this.h), s2 = Math.sin(this.h);
      const u2 = this.vx * c2 + this.vy * s2;
      const w2 = -this.vx * s2 + this.vy * c2;
      const axRaw = (u2 - u) / dt - this.r * w2, ayRaw = (w2 - w) / dt + this.r * u2;
      this.ax += (clamp(axRaw, -25, 25) - this.ax) * (1 - Math.exp(-dt / 0.12));
      this.ay += (clamp(ayRaw, -25, 25) - this.ay) * (1 - Math.exp(-dt / 0.12));
      this.u = u2; this.w = w2;
      this.speed = Math.hypot(u2, w2);
      this.beta = this.speed > 1.5 ? Math.atan2(w2, Math.abs(u2)) : 0;
      this.alphaF = alphaF; this.alphaR = alphaR;
      const pk = deg(cfg.peakSlipDeg);
      const sliding = Math.abs(this.beta) > deg(14) || this.slipVel > 2;
      this.skidR = clamp(Math.max((Math.abs(alphaR) - pk * 0.9) / (pk * 2.5), this.slipVel / 6) * clamp(this.speed / 4 + this.slipVel / 4, 0, 1), 0, 1);
      this.skidF = clamp((Math.abs(alphaF) - pk) / (pk * 3) * clamp(this.speed / 5, 0, 1), 0, 1);

      this.pt.post(dt, this.u + this.slipVel, sliding, cfg);
      this.pt.boost.update(dt, this.pt.plate, this.pt.rpm, this.pt.load, cfg);
    }

    // Импульсный контакт угла кузова с препятствием: n — нормаль от стены.
    impulse(px, py, nx, ny, e, mu) {
      const cfg = this.cfg;
      const m = cfg.mass, Iz = m * cfg.cgToFront * cfg.cgToRear * 1.05 * cfg.yawInertiaK;
      const rx = px - this.x, ry = py - this.y;
      const vpx = this.vx - this.r * ry, vpy = this.vy + this.r * rx;
      const vn = vpx * nx + vpy * ny;
      if (vn >= 0) return 0;
      const rn = rx * ny - ry * nx;
      const j = -(1 + e) * vn / (1 / m + rn * rn / Iz);
      // трение вдоль стены
      const tx = -ny, ty = nx;
      const vt = vpx * tx + vpy * ty;
      const rt = rx * ty - ry * tx;
      let jt = -vt / (1 / m + rt * rt / Iz);
      jt = clamp(jt, -mu * j, mu * j);
      const Jx = j * nx + jt * tx, Jy = j * ny + jt * ty;
      this.vx += Jx / m; this.vy += Jy / m;
      this.r += (rx * Jy - ry * Jx) / Iz;
      return -vn;
    }

    corners(out) {
      const hl = 2.2, hw = 0.92, c = Math.cos(this.h), s = Math.sin(this.h);
      const pts = [[hl, hw], [hl, -hw], [-hl, hw], [-hl, -hw], [hl, 0], [-hl, 0], [0, hw], [0, -hw]];
      out.length = 0;
      for (const [lx, ly] of pts) out.push(this.x + lx * c - ly * s, this.y + lx * s + ly * c);
      return out;
    }
  }

  DR.Car = Car;
  DR.tireLateral = lateral;
})(typeof window !== 'undefined' ? window : globalThis);
