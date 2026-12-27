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
      this.steer = 0; this.steerSign = 1; this.arcTurn = 0; this.arcSlip = 0; this.unstick = 0;
      this.slipVel = 0;
      this.ax = 0; this.ay = 0;           // сглаженные ускорения в осях кузова
      this.u = 0; this.w = 0; this.beta = 0; this.speed = 0;
      this.alphaF = 0; this.alphaR = 0;
      this.skidF = 0; this.skidR = 0;     // интенсивность следов 0..1
      this.contact = 0;
      this.gripK = 1; this.driveK = 1;    // временные помехи режимов: шипы под колёсами
      this.pt.reset();
      if(!['v8','v12','race13'].includes(this.cfg.engine)) this.pt.rpm=this.cfg.idleRpm;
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

      if(cfg.handling==='arcade' && this.unstick>0 && inp.hasDir && inp.throttle>.08 && !inp.neutral){
        this.x+=this.vx*dt; this.y+=this.vy*dt;
        this.pt.pre(dt,.16,true,0,cfg);
        this.pt.post(dt,0,false,cfg);
        this.boost.update(dt,.16,this.pt.rpm,this.pt.load,cfg);
        this.skidF=this.skidR=0;return;
      }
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
      const grip = cfg.grip * this.gripK, mu = cfg.tireMu * grip;
      const muF = mu * cfg.frontGrip * FzF, muR = mu * cfg.rearGrip * FzR;

      // --- привод (задний) ---
      const surf = (cfg.handling==='arcade' ? Math.max(u,speed*.89) : u) + this.slipVel;
      const d = this.pt.pre(dt, inp.throttle, !!inp.neutral, surf, cfg);
      if (this.driveK !== 1 && d.driveF > 0) d.driveF *= this.driveK;
      const arcade = cfg.handling === 'arcade';
      let Fx;
      const FgripLimit = muR;
      if (!arcade) {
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
      }

      // В аркаде передача меняется по скорости, а короткое проскальзывание
      // в повороте добавляется к оборотам ведущих колёс. Нет зависания на отсечке.
      if (arcade) {
        const pedal = inp.neutral ? 0 : inp.throttle;
        const slide = clamp(Math.abs(this.beta) / deg(30),0,1);
        const wheelSpin = Math.max(0, d.driveF - muR) / m;
        const wheelTarget = pedal * (Math.min(1.45, wheelSpin * .38) + slide * Math.min(3.4,speed*.16));
        
        this.slipVel = this.arcSlip = (this.arcSlip || 0) + (wheelTarget - (this.arcSlip || 0)) * (1-Math.exp(-dt*12));
        const delivered = d.driveF * m / (m + (d.locked ? d.meq : 0));
        const gain = (1.43 + .68 * clamp(1-speed/25,0,1))*cfg.launch;
        const cap = m * 11.7 * (muR / (m*GRAV*a/L))**.6;
        Fx = delivered > 0 ? Math.min(cap,delivered*gain) : Math.max(-muR,delivered);
      }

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
      if (arcade) {
        // У траектории и кузова разные ограничения. Курс сближается с
        // вектором пальца, а кузов опережает траекторию под тягой.
        const gas = inp.neutral ? 0 : inp.throttle;
        const course = speed > .45 ? Math.atan2(this.vy,this.vx) : this.h;
        let err = inp.hasDir ? wrap(Math.atan2(inp.dirY,inp.dirX)-course) : 0;
        if (Math.abs(err)>deg(165)) err = this.steerSign*Math.abs(err);
        if (!inp.hasDir && u>0) err = wrap(this.h-course)*.16;
        const scale = clamp(Math.pow(1300/m,.24)*Math.sqrt(2.6/L),.65,1.32);
        const moving = clamp(speed/6,0,1);
        const sensitivity = Math.sqrt(cfg.steerSpeed)*scale;
        const maxTurn = Math.min(speed/L*Math.tan(deg(cfg.steerLockDeg)), 3.9/(1+speed*.047)) *
          Math.sqrt(mu*cfg.frontGrip/1.05)*sensitivity;
        const command = clamp(err*5.2,-maxTurn,maxTurn);
        const changing = command*this.arcTurn<0;
        const tauTurn = (changing ? .048:.081) / Math.sqrt(cfg.flick*cfg.steerSpeed);
        this.arcTurn += (command-this.arcTurn)*(1-Math.exp(-dt/tauTurn));
        const turn = clamp(this.arcTurn,-maxTurn,maxTurn);
        const demand = clamp(Math.abs(err)/deg(50),0,1);
        const breakaway = clamp((speed-3)/10,0,1) * Math.pow(gas,.78) *
          clamp((cfg.power*cfg.peakTorque/210)**.32*(1+this.boost.bar*.15),.35,1.4);
        const desiredSlip = Math.sign(err) * deg(Math.min(cfg.driftMaxDeg,cfg.driftAngle*breakaway /
          Math.sqrt(grip*cfg.rearGrip))) * Math.sin(demand*Math.PI/2);
        const newDir = course + turn*dt;
        const slipErr = wrap(course + desiredSlip - this.h);
        const yawCap = (4.65 + 1.05 * gas) * moving * sensitivity * Math.sqrt(cfg.flick);
        const yaw = clamp(turn+slipErr*9.6*cfg.flick,-yawCap,yawCap);
        const time = (changing ? .032 : .054)*Math.sqrt(cfg.yawInertiaK)/Math.sqrt(cfg.flick);
        this.r += (yaw-this.r)*(1-Math.exp(-dt/time));
        this.r *= Math.exp(-dt*(1-moving)*3);
        const cornerLoss = Math.abs(turn)*speed*(.045+.071*clamp(Math.abs(this.beta)/.6,0,1));
        const resist = cfg.rollCrr*GRAV+.6*cfg.dragCdA*speed*speed/m;
        const forward = Math.max(0,Math.cos(wrap(course-this.h)));
        const accel = Fx/m * (Fx>0 ? .68+.32*forward : 1);
        const nextSpeed = Math.max(0,speed + (accel-resist-cornerLoss)*dt);
        this.vx = nextSpeed*Math.cos(newDir); this.vy = nextSpeed*Math.sin(newDir);
      } else {
      this.arcTurn = 0; this.arcSlip = 0;
      this.vx += Fwx / m * dt;
      this.vy += Fwy / m * dt;
      this.r += Mz / Iz * dt;
      }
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

      const wheelV = arcade ? Math.max(this.u,this.speed*.89) : this.u;
      this.pt.post(dt, wheelV + this.slipVel, arcade ? false : sliding, cfg);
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
