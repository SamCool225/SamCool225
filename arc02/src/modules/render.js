// Отрисовка: камера сверху без вращения мира, полигон, следы шин, дым, машина.
(function (G) {
  'use strict';
  const DR = (G.DR = G.DR || {});
  const { clamp, lerp } = DR.util;
  // 256 текселей на 30.72 м. Кайма исключает швы при плавном движении камеры.
  const TILE = 256, PAD = 2, TEXEL = .12, SIDE = TILE * TEXEL;
  const SIZE = TILE + 2 * PAD;

  class Renderer {
    constructor(canvas, world, cfg) {
      this.cv = canvas; this.ctx = canvas.getContext('2d', { alpha: false });
      this.world = world; this.cfg = cfg;
      this.cam = { x: world.car.x, y: world.car.y, zoom: 12, lastSpeed:0, surge:0, init:false };
      this.smoke = [];
      this.lastSkid = { rl: null, rr: null, fl: null, fr: null };
      this.tiles = new Map();
      this._asphalt();
      this.resize();
    }

    resize() {
      this.quality = this.cfg.quality;
      this.auto = this.cfg.autoResolution;
      this.W = Math.max(1,G.innerWidth); this.H = Math.max(1,G.innerHeight);
      this.cv.style.width = this.W+'px'; this.cv.style.height = this.H+'px';
      // Сохраняем исходный максимум выбранного режима.
      const cap = { hi:3, mid:2, eco:1.5 }[this.quality] || 2;
      this.baseDpr = Math.min(G.devicePixelRatio || 1,cap);
      this.goodTime = this.slowTime = this.sinceScale = this.noGain = 0;
      this.holdRate = this.lastRate = this.blockUpscale = 0; this.recovering=false;
      this._resolution(0);
    }

    _resolution(level) {
      this.level = level;
      this.dpr = this.baseDpr * [1,.85,.72,.61][level];
      const w = Math.max(1,Math.round(this.W*this.dpr));
      const h = Math.max(1,Math.round(this.H*this.dpr));
      if (w!==this.cv.width) this.cv.width=w;
      if (h!==this.cv.height) this.cv.height=h;
      this.goodTime = this.slowTime = this.sinceScale = 0;
    }

    tune(fps,seconds) {
      // Меняется только число пикселей. Масштаб камеры и ввод остаются в CSS-пикселях.
      if (!this.auto || !Number.isFinite(fps) || seconds>1.2) return;
      this.sinceScale += seconds;
      this.blockUpscale = Math.max(0,this.blockUpscale-seconds);
      if (this.sinceScale < 1) return;
      const moving = this.world.car.speed>1 || this.smoke.length>0;
      if (!moving) { this.goodTime=this.slowTime=0; return; }
      this.slowTime = fps < 52 ? this.slowTime+seconds : 0;
      this.goodTime = fps >= 58 ? this.goodTime+seconds : 0;
      if (this.slowTime >= 1 && this.level<3 && this.dpr>.95) {
        // Остановка на фиксированной частоте браузера: не размываем сцену дальше.
        if (this.lastRate && Math.abs(fps-this.lastRate)<2) {
          this.noGain += seconds;
          if (this.noGain >= 1.5) {
            this.lastRate=0; this.noGain=0;
            this._resolution(Math.max(0,this.level-1));
            this.holdRate=fps;
          }
          return;
        }
        if (this.holdRate && Math.abs(this.holdRate-fps)<3) return;
        this.holdRate=0; this.noGain=0;
        if (this.sinceScale<4 && this.recovering) this.blockUpscale=35;
        this.recovering=false; this.lastRate=fps;
        this._resolution(this.level+1);
      } else if (this.goodTime >= 8 && this.level && !this.blockUpscale) {
        this.lastRate=this.noGain=this.holdRate=0;
        this.recovering=true;
        this._resolution(this.level-1);
      } else if (fps>=52) {
        this.noGain=this.lastRate=this.holdRate=0;
      }
    }

    clearSkids() {
      if (this.skin) this.skin.clear();
      this.tiles.clear();
      for (const k in this.lastSkid) this.lastSkid[k] = null;
    }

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
      // Все чистые участки используют один непрозрачный исходник.
      this.asphalt = document.createElement('canvas');
      this.asphalt.width = this.asphalt.height = SIZE;
      const base = this.asphalt.getContext('2d', {alpha:false});
      for (let j=-128; j<=TILE; j+=128) for (let i=-128; i<=TILE; i+=128)
        base.drawImage(c, i+PAD, j+PAD);
    }

    // skin — другая карта вместо площадки: рисует землю и препятствия сама
    _mark(x0,y0,x1,y1,intensity) {
      if (this.skin) return this.skin.mark(x0,y0,x1,y1,intensity);
      // Отдельный кусок выделяется только под уже оставленные следы.
      const margin = PAD*TEXEL+.21;
      const left = Math.floor((Math.min(x0,x1)-margin)/SIDE);
      const right = Math.floor((Math.max(x0,x1)+margin)/SIDE);
      const top = Math.floor((Math.min(y0,y1)-margin)/SIDE);
      const bottom = Math.floor((Math.max(y0,y1)+margin)/SIDE);
      for (let j=top;j<=bottom;j++) for (let i=left;i<=right;i++) {
        const key = j*1024+i;
        let sc = this.tiles.get(key);
        if (!sc) {
          const c = document.createElement('canvas');
          c.width = c.height = SIZE;
          sc = c.getContext('2d', {alpha:false});
          sc.drawImage(this.asphalt,0,0);
          sc.lineCap = 'round'; sc.lineWidth = .34/TEXEL;
          sc.strokeStyle = '#060608';
          this.tiles.set(key,sc);
        }
        const dx = PAD-i*TILE, dy = PAD-j*TILE;
        sc.globalAlpha = Math.min(.8,.25+intensity*.6);
        sc.beginPath(); sc.moveTo(x0/TEXEL+dx,y0/TEXEL+dy);
        sc.lineTo(x1/TEXEL+dx,y1/TEXEL+dy); sc.stroke();
      }
    }

    _ground(x,L,scale,tx,ty) {
      // Границы в целых пикселях экрана, координаты выборки дробные.
      const w = this.cv.width, h = this.cv.height;
      const left = Math.max(0,Math.round(tx+L.x0*scale));
      const right = Math.min(w,Math.round(tx+L.x1*scale));
      const top = Math.max(0,Math.round(ty+L.y0*scale));
      const bottom = Math.min(h,Math.round(ty+L.y1*scale));
      x.setTransform(1,0,0,1,0,0);
      if (left>0 || top>0 || right<w || bottom<h) {
        x.fillStyle='#1d2a1f'; x.fillRect(0,0,w,h);
      }
      const unit = scale*TEXEL, step = TILE*unit;
      const first = Math.floor((left-tx)/step);
      for(let j=Math.floor((top-ty)/step); ty+j*step<bottom; j++){
        const y0 = Math.max(top,Math.round(ty+j*step));
        const y1 = Math.min(bottom,Math.round(ty+(j+1)*step));
        if(y1<=y0) continue;
        for(let i=first; tx+i*step<right; i++){
          const x0 = Math.max(left,Math.round(tx+i*step));
          const x1 = Math.min(right,Math.round(tx+(i+1)*step));
          if(x1<=x0) continue;
          const sc = this.tiles.get(j*1024+i);
          x.drawImage(sc ? sc.canvas : this.asphalt,
            PAD+(x0-tx)/unit-i*TILE,PAD+(y0-ty)/unit-j*TILE,
            (x1-x0)/unit,(y1-y0)/unit,x0,y0,x1-x0,y1-y0);
        }
      }
    }

    // поза машины между двумя шагами физики: на 120 Гц кадр и шаг не совпадают по фазе,
    // без сглаживания машина дёргается (0 или 2 шага за кадр)
    _view(alpha) {
      const c = this.world.car;
      if (c.px === undefined) return c;
      const a = clamp(alpha, 0, 1);
      let dh = c.h - c.ph; dh -= Math.round(dh / (2 * Math.PI)) * 2 * Math.PI;
      const v = this.pose || (this.pose = Object.create(c));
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

      for (const [k, lx, ly, inten] of marks) {
        const p = wheel(lx, ly);
        if (inten > 0.08) {
          const prev = this.lastSkid[k];
          if (prev) this._mark(prev[0],prev[1],p[0],p[1],inten);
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
      const decay = Math.exp(-1.5*dt);
      for (const p of this.smoke) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= decay; p.vy *= decay; p.r += dt * 1.9; }
      let live=0;
      for (const p of this.smoke) if (p.t<p.life) this.smoke[live++]=p;
      this.smoke.length=live;

      // камера: упреждение по скорости, плавно, без вращения
      const arcade = this.cfg.handling === 'arcade';
      const cam=this.cam, velocity=car.speed, short=Math.min(this.W,this.H);
      const base=short/400*15.5*this.cfg.camZoom*(arcade?1.14:1);
      // Реагируем на ускорение машины, а не на обороты или буксующие колёса.
      const accel = dt>0 ? clamp((velocity-cam.lastSpeed)/dt,0,12) : 0;
      cam.lastSpeed=velocity;
      const push=clamp(accel/10,0,1)*clamp(velocity/7,0,1);
      cam.surge+=(push-cam.surge)*(1-Math.exp(-dt*(push>cam.surge?5:1.8)));
      const speedPull=Math.min(.97,1.06*velocity/(velocity+26)+.005*velocity);
      const pull=this.cfg.camPull*(speedPull+.115*cam.surge);
      const target=base/(1+pull);
      if(!cam.init){cam.zoom=target; cam.init=true;}
      cam.zoom+=(target-cam.zoom)*(1-Math.exp(-dt*(target<cam.zoom?4.1:2.2)));
      const look=(arcade ? .26 : .40)+Math.min(.19,pull*.24);
      const k=1-Math.exp(-dt*(arcade?8:6));
      cam.x+=(car.x+car.vx*look-cam.x)*k;
      cam.y+=(car.y+car.vy*look-cam.y)*k;
      // Центр машины остаётся в кадре и на резкой перекладке в портретном режиме.
      const lim=short*.27/cam.zoom;
      cam.x=car.x+clamp(cam.x-car.x,-lim,lim);
      cam.y=car.y+clamp(cam.y-car.y,-lim,lim);
    }

    draw(alpha, ui) {
      if (this.quality !== this.cfg.quality || this.auto !== this.cfg.autoResolution) this.resize();
      if (this.skin) return this.skin.draw(this, alpha, ui);
      const x = this.ctx, W = this.W, H = this.H, dpr = this.dpr;
      const car = this.view || this.world.car, T = this.world.track, z = this.cam.zoom;
      const L = T.lot, scale = dpr*z;
      const tx = this.cv.width*.5-this.cam.x*scale, ty = this.cv.height*.5-this.cam.y*scale;
      this._ground(x,L,scale,tx,ty);
      x.setTransform(scale,0,0,scale,tx,ty);
      const left=-tx/scale-1, right=(this.cv.width-tx)/scale+1;
      const top=-ty/scale-1, bottom=(this.cv.height-ty)/scale+1;
      const vx0=Math.max(L.x0,left), vx1=Math.min(L.x1,right);
      const vy0=Math.max(L.y0,top), vy1=Math.min(L.y1,bottom);
      const visible=(cx,cy,r)=>cx+r>=left && cx-r<=right && cy+r>=top && cy-r<=bottom;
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
      for (const rd of T.roads) if (visible(rd.cx,rd.cy,rd.r+9)) { x.beginPath(); x.arc(rd.cx, rd.cy, rd.r, rd.a0, rd.a1); x.stroke(); }
      x.strokeStyle = 'rgba(255,255,255,0.75)'; x.lineWidth = 0.18;
      for (const rd of T.roads) if (visible(rd.cx,rd.cy,rd.r+9)) {
        x.beginPath(); x.arc(rd.cx, rd.cy, rd.r - 8, rd.a0, rd.a1); x.stroke();
        x.beginPath(); x.arc(rd.cx, rd.cy, rd.r + 8, rd.a0, rd.a1); x.stroke();
      }
      // разметка
      if(left < -62 && right > -78 && top < 71 && bottom > -311) {
      x.strokeStyle = 'rgba(255,255,255,0.8)'; x.lineWidth = 0.2;
      x.beginPath(); for (const l of T.lines) { x.moveTo(l[0], l[1]); x.lineTo(l[2], l[3]); } x.stroke();
      x.strokeStyle = 'rgba(255,214,64,0.85)'; x.lineWidth = 0.18;
      x.beginPath(); for (const l of T.dashes) { x.moveTo(l[0], l[1]); x.lineTo(l[2], l[3]); } x.stroke();
      }
      for (const c of T.circles) if (visible(c[0],c[1],c[2]+.2)) {
        x.beginPath(); x.arc(c[0], c[1], c[2], 0, Math.PI * 2);
        if (c[3] === 'dot') { x.fillStyle = 'rgba(255,214,64,0.9)'; x.fill(); }
        else { x.strokeStyle = 'rgba(255,214,64,0.85)'; x.lineWidth = 0.3; x.stroke(); }
      }
      for (const zn of T.zones) if (visible(zn.x,zn.y,zn.w)) {
        x.strokeStyle = 'rgba(120,200,255,0.6)'; x.lineWidth = 0.2; x.setLineDash([1, 0.8]);
        x.strokeRect(zn.x - zn.w / 2, zn.y - zn.h / 2, zn.w, zn.h); x.setLineDash([]);
      }
      x.fillStyle = 'rgba(255,255,255,0.55)'; x.font = '600 2.4px system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      for (const t of T.texts) if (visible(t[0],t[1],12)) x.fillText(t[2], t[0], t[1]);
      for (const zn of T.zones) if (visible(zn.x,zn.y,zn.w)) x.fillText(zn.label, zn.x, zn.y);
      if(left<=L.x0 || top<=L.y0 || right>=L.x1 || bottom>=L.y1) {
      x.strokeStyle = '#d23b2e'; x.lineWidth = 1.2; x.setLineDash([2, 2]);
      x.strokeRect(L.x0 - 0.6, L.y0 - 0.6, L.x1 - L.x0 + 1.2, L.y1 - L.y0 + 1.2);
      x.strokeStyle = '#eeeeee'; x.lineDashOffset = 2; x.strokeRect(L.x0 - 0.6, L.y0 - 0.6, L.x1 - L.x0 + 1.2, L.y1 - L.y0 + 1.2);
      x.setLineDash([]); x.lineDashOffset = 0;
      }
      for (const k of T.cones) if (visible(k.x,k.y,.5)) this._cone(x, k);
      // дым под машиной не рисуем — сверху
      this._car(x, car);
      x.fillStyle = '#e1e4e8';
      for (const p of this.smoke) {
        if (!visible(p.x,p.y,p.r)) continue;
        const a = p.a * (1 - p.t / p.life);
        x.globalAlpha = a;
        x.beginPath(); x.arc(p.x, p.y, p.r, 0, Math.PI * 2); x.fill();
      }
      x.globalAlpha=1;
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
      const j=car.flare;
      if(j){
        const life=clamp(1-(this.world.time-j.t)/j.life,0,1);
        for(const z of [-.5,.5]){
          const w=j.a*life*(z>0?j.right:j.left);if(w<.02)continue;
          x.save();x.translate(-2.2,z);
          x.scale((.4+1.2*j.reach)*w,.09+.15*w);
          const grad=x.createLinearGradient(0,0,-1,0);
          grad.addColorStop(0,'#f9fdff');grad.addColorStop(.38,j.blue?'#93abff':'#ffdc57');grad.addColorStop(1,'#ff590000');
          x.fillStyle=grad;x.beginPath();x.moveTo(0,-.55);x.quadraticCurveTo(-.46,-1,-1,.16);x.quadraticCurveTo(-.48,.92,0,.55);x.fill();x.restore();
        }
      }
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
