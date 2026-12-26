/* BlackUSA — сущность автомобиля (физика + 3D-модель + столкновения). */
(function (global) {
  'use strict';
  var T = global.THREE;
  var nextId = 1;

  function CarEntity(spec, x, z, yaw, opts) {
    opts = opts || {};
    this.id = nextId++;
    this.spec = spec;
    this.phys = new global.CarPhysics(spec, x, z, yaw);
    this.model = global.CarModelBuilder.build(spec);
    this.wheels = this.model.userData.wheels;
    this.dims = this.model.userData.dims;
    this.tailMat = this.model.userData.tailMat;
    this.locked = false;            // двери закрыты
    this.driver = null;             // 'player' | имя бота | null
    this.isStatic = !!opts.static;  // припаркованная декорация
    this.isBot = !!opts.bot;
    this.label = opts.label || null;   // подпись (имя бота) — 3D-спрайт
    this.y = null; this.yVel = 0;
    this.pitch = 0; this.roll = 0;
    this.wheelSpin = 0;
    this.hb = false;
    this.lastH = [0, 0, 0, 0];
    this.accelPitch = 0;
  }

  CarEntity.prototype.stepPhysics = function (dt, input, world) {
    var p = this.phys, d = this.dims;
    var fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    var zf = d.L * 0.3;
    var hF = world.groundHeight(p.x + fx * zf, p.z + fz * zf);
    var hR = world.groundHeight(p.x - fx * zf, p.z - fz * zf);
    var slope = (hF - hR) / (2 * zf);
    this.hb = !!(input && input.handbrake);
    p.step(dt, input || {}, { slope: slope });
  };

  CarEntity.prototype.updateVisual = function (dt, groundFn) {
    var p = this.phys, d = this.dims;
    var cy = Math.cos(p.yaw), sy = Math.sin(p.yaw);
    var lx = [d.tx, -d.tx, d.tx, -d.tx];
    var lz = [d.zf, d.zf, d.zr, d.zr];
    var h = [0, 0, 0, 0];
    for (var i = 0; i < 4; i++) {
      var gx = p.x + lx[i] * cy + lz[i] * sy;
      var gz = p.z - lx[i] * sy + lz[i] * cy;
      h[i] = groundFn(gx, gz);
      this.lastH[i] = h[i];
    }
    var avg = (h[0] + h[1] + h[2] + h[3]) / 4;
    if (this.y === null) { this.y = avg; this.yVel = 0; }
    // пружинка кузова
    this.yVel += ((avg - this.y) * 90 - this.yVel * 16) * dt;
    this.y += this.yVel * dt;

    var front = (h[0] + h[1]) / 2, rear = (h[2] + h[3]) / 2;
    var pitchT = Math.atan2(front - rear, d.zf - d.zr);
    var rollT = Math.atan2((h[0] + h[2]) / 2 - (h[1] + h[3]) / 2, 2 * d.tx);
    var k = Math.min(1, dt * 9);
    this.pitch += (pitchT - this.pitch) * k;
    this.roll += (rollT - this.roll) * k;
    var ap = Math.max(-0.035, Math.min(0.035, p.ax * 0.0022));
    this.accelPitch += (ap - this.accelPitch) * Math.min(1, dt * 6);

    this.model.position.set(p.x, this.y, p.z);
    this.model.rotation.order = 'YXZ';
    this.model.rotation.set(-this.pitch - this.accelPitch, p.yaw, this.roll);

    this.wheelSpin += (p.vLong / d.R) * dt;
    for (var w = 0; w < 4; w++) {
      var wh = this.wheels[w];
      wh.position.y = h[w] + d.R - this.y;
      wh.rotation.y = wh.userData.front ? p.steer : 0;
      wh.userData.spin.rotation.x = this.wheelSpin;
    }
    var braking = p.braking > 0.05 || this.hb || (p.reverse && Math.abs(p.vLong) > 0.2 && p.ax < -0.3);
    this.tailMat.emissiveIntensity = braking ? 2.6 : 0.5;
  };

  CarEntity.prototype.getCircles = function () {
    var p = this.phys, d = this.dims;
    var off = d.L * 0.24, r = d.W * 0.56;
    var fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    return [
      { x: p.x + fx * off, z: p.z + fz * off, r: r },
      { x: p.x - fx * off, z: p.z - fz * off, r: r }
    ];
  };

  /* ---------------- столкновения ---------------- */
  var e = 0.18;

  function resolveCircleAABB(c, box) {
    var cx = Math.max(box.x0, Math.min(c.x, box.x1));
    var cz = Math.max(box.z0, Math.min(c.z, box.z1));
    var dx = c.x - cx, dz = c.z - cz;
    var d2 = dx * dx + dz * dz;
    if (d2 >= c.r * c.r) return null;
    if (d2 > 1e-8) {
      var d = Math.sqrt(d2);
      return { nx: dx / d, nz: dz / d, depth: c.r - d };
    }
    // центр внутри прямоугольника — выталкиваем по ближайшей стороне
    var l = c.x - box.x0, r = box.x1 - c.x, t = c.z - box.z0, b = box.z1 - c.z;
    var m = Math.min(l, r, t, b);
    if (m === l) return { nx: -1, nz: 0, depth: c.r + l };
    if (m === r) return { nx: 1, nz: 0, depth: c.r + r };
    if (m === t) return { nx: 0, nz: -1, depth: c.r + t };
    return { nx: 0, nz: 1, depth: c.r + b };
  }

  function pushCar(car, nx, nz, depth, bounce) {
    var p = car.phys;
    p.x += nx * depth; p.z += nz * depth;
    var v = p.getWorldVelocity();
    var vn = v.x * nx + v.z * nz;
    if (vn < 0) {
      var j = -(1 + (bounce == null ? e : bounce)) * vn;
      p.setWorldVelocity(v.x + nx * j, v.z + nz * j);
      p.yawRate *= 0.86;
    }
  }

  var CarCollision = {
    resolveWorld: function (car, world) {
      if (car.isStatic) return;
      var p = car.phys;
      var circles = car.getCircles();
      for (var c = 0; c < 2; c++) {
        var cc = circles[c];
        for (var i = 0; i < world.colliders.length; i++) {
          var box = world.colliders[i];
          if (cc.x < box.x0 - cc.r || cc.x > box.x1 + cc.r || cc.z < box.z0 - cc.r || cc.z > box.z1 + cc.r) continue;
          var hit = resolveCircleAABB(cc, box);
          if (hit) {
            pushCar(car, hit.nx, hit.nz, hit.depth, 0.12);
            cc = car.getCircles()[c];
          }
        }
        for (var s = 0; s < world.circles.length; s++) {
          var sp = world.circles[s];
          var dx = cc.x - sp.x, dz = cc.z - sp.z;
          var rr = cc.r + sp.r;
          var d2 = dx * dx + dz * dz;
          if (d2 < rr * rr && d2 > 1e-6) {
            var d = Math.sqrt(d2);
            pushCar(car, dx / d, dz / d, rr - d, 0.1);
            cc = car.getCircles()[c];
          }
        }
      }
      var lim = world.bounds - 6;
      if (p.x < -lim) { p.x = -lim; var v1 = p.getWorldVelocity(); if (v1.x < 0) p.setWorldVelocity(0, v1.z); }
      if (p.x > lim) { p.x = lim; var v2 = p.getWorldVelocity(); if (v2.x > 0) p.setWorldVelocity(0, v2.z); }
      if (p.z < -lim) { p.z = -lim; var v3 = p.getWorldVelocity(); if (v3.z < 0) p.setWorldVelocity(v3.x, 0); }
      if (p.z > lim) { p.z = lim; var v4 = p.getWorldVelocity(); if (v4.z > 0) p.setWorldVelocity(v4.x, 0); }
    },

    resolvePair: function (a, b) {
      if (a.isStatic && b.isStatic) return;
      var ca = a.getCircles(), cb = b.getCircles();
      var ma = a.phys.mass, mb = b.phys.mass;
      var ia = a.isStatic ? 0 : 1 / ma, ib = b.isStatic ? 0 : 1 / mb;
      for (var i = 0; i < 2; i++) for (var j = 0; j < 2; j++) {
        var dx = cb[j].x - ca[i].x, dz = cb[j].z - ca[i].z;
        var rr = ca[i].r + cb[j].r;
        var d2 = dx * dx + dz * dz;
        if (d2 >= rr * rr) continue;
        var d = Math.sqrt(d2) || 0.001;
        var nx = dx / d, nz = dz / d;
        var depth = rr - d;
        var totalInv = ia + ib;
        if (totalInv <= 0) continue;
        a.phys.x -= nx * depth * (ia / totalInv); a.phys.z -= nz * depth * (ia / totalInv);
        b.phys.x += nx * depth * (ib / totalInv); b.phys.z += nz * depth * (ib / totalInv);
        var va = a.isStatic ? { x: 0, z: 0 } : a.phys.getWorldVelocity();
        var vb = b.isStatic ? { x: 0, z: 0 } : b.phys.getWorldVelocity();
        var vrel = (vb.x - va.x) * nx + (vb.z - va.z) * nz;
        if (vrel < 0) {
          var imp = -(1 + e) * vrel / totalInv;
          if (!a.isStatic) a.phys.setWorldVelocity(va.x - nx * imp * ia, va.z - nz * imp * ia);
          if (!b.isStatic) b.phys.setWorldVelocity(vb.x + nx * imp * ib, vb.z + nz * imp * ib);
          if (!a.isStatic) a.phys.yawRate *= 0.92;
          if (!b.isStatic) b.phys.yawRate *= 0.92;
        }
        ca = a.getCircles(); cb = b.getCircles();
      }
    }
  };

  global.CarEntity = CarEntity;
  global.CarCollision = CarCollision;
})(typeof window !== 'undefined' ? window : globalThis);
