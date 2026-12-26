/* BlackUSA — физика автомобиля (аркадно-реалистичная, без зависимостей от three.js).
   Модель: велосипедная с углами увода колёс (упрощённая формула Пацейки), переносом веса,
   кругом трения, аэродинамикой (подобрана так, чтобы максималка совпадала с паспортной),
   гравитацией на уклонах. Машина не ломается и не переворачивается. */
(function (global) {
  'use strict';

  var G = 9.81;
  var FRONT_BIAS = { FWD: 0.60, RWD: 0.46, AWD: 0.53 };
  var DRIVE_SPLIT = { FWD: [1, 0], RWD: [0, 1], AWD: [0.42, 0.58] };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  function tireForce(alpha, mu, Fz) {
    // упрощённая «магическая формула»: пик сцепления примерно на 8.5° увода
    return -mu * Fz * Math.sin(1.7 * Math.atan(8.5 * alpha));
  }

  function CarPhysics(spec, x, z, yaw) {
    this.spec = spec;
    this.mass = spec.mass;
    this.powerW = spec.hp * 735.5 * 0.90;       // Вт (0.90 — потери в трансмиссии)
    this.vmax = spec.vmax / 3.6;                // м/с
    this.mu = spec.grip;
    this.downforce = spec.downforce || 0;       // Н на (м/с)^2
    this.L = spec.L; this.W = spec.W; this.H = spec.H;
    this.wb = spec.L * 0.60;                    // база
    this.a = this.wb * 0.47;                    // ЦМ -> передняя ось
    this.b = this.wb - this.a;                  // ЦМ -> задняя ось
    this.cgH = Math.max(0.34, spec.H * 0.30);   // высота центра масс
    this.Iz = this.mass * (spec.L * spec.L + spec.W * spec.W) / 12 * 1.05;
    // сопротивление воздуха: на максималке мощность уходит ровно в аэродинамику
    this.kDrag = this.powerW / Math.pow(this.vmax, 3) * 0.99;
    this.crr = 0.014;                           // сопротивление качению
    this.drive = spec.drive;
    this.frontBias = FRONT_BIAS[spec.drive] || 0.5;
    this.split = DRIVE_SPLIT[spec.drive] || [0, 1];

    this.x = x; this.z = z; this.yaw = yaw;
    this.vLong = 0; this.vLat = 0; this.yawRate = 0;
    this.steer = 0;                              // реальный угол передних колёс, + = влево
    this.steerIn = 0;                            // сглаженный ввод руля
    this.ax = 0; this.ay = 0;
    this.frontSlip = 0; this.rearSlip = 0;
    this.wheelspin = 0;
    this.braking = 0;
    this.reverse = false;
  }

  CarPhysics.prototype.getSpeed = function () {
    return Math.hypot(this.vLong, this.vLat) * 3.6; // км/ч
  };

  CarPhysics.prototype.getWorldVelocity = function () {
    var fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    var rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    return { x: this.vLong * fx + this.vLat * rx, z: this.vLong * fz + this.vLat * rz };
  };

  CarPhysics.prototype.setWorldVelocity = function (vx, vz) {
    var fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    var rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    this.vLong = clamp(vx * fx + vz * fz, -this.vmax * 1.1, this.vmax * 1.1);
    this.vLat = vx * rx + vz * rz;
  };

  /* dt — секунды (рекомендуется 1/120), input = {throttle:-1..1, steer:-1..1 (+влево), handbrake}
     env = { slope: sin(угла подъёма), grip: множитель сцепления (по умолчанию 1) } */
  CarPhysics.prototype.step = function (dt, input, env) {
    env = env || {};
    var throttle = clamp(input.throttle || 0, -1, 1);
    var steerIn = clamp(input.steer || 0, -1, 1);
    var hb = !!input.handbrake;
    var slope = env.slope || 0;
    var gripMul = env.grip == null ? 1 : env.grip;

    var speed = Math.hypot(this.vLong, this.vLat);
    var vAbs = Math.abs(this.vLong);
    // «аэродинамика»: с ростом скорости машина прижимается к дороге — поворот остаётся живым
    // и на 200–300+ км/ч (до 100 км/ч множитель = 1, дальше растёт до 2.2)
    var aeroBoost = 1 + Math.min(1.2, Math.max(0, (speed - 26) / 46));

    /* --- руль: плавный ввод + угол тем меньше, чем выше скорость --- */
    this.steerIn += (steerIn - this.steerIn) * Math.min(1, dt * 10);
    var maxSteer = 0.60 / (1 + speed * 0.075);
    // предел руля по сцеплению: до 0.95 от максимума шин (поворот ощутимо живее)
    var gripSteer = this.wb * this.mu * gripMul * G * 0.95 * aeroBoost / Math.max(speed * speed, 4);
    if (gripSteer < maxSteer) maxSteer = gripSteer;
    var targetSteer = this.steerIn * maxSteer;
    var steerRate = (Math.abs(targetSteer) < Math.abs(this.steer) ? 11.0 : 9.0) * dt;
    this.steer += clamp(targetSteer - this.steer, -steerRate, steerRate);

    /* --- газ / тормоз / задний ход --- */
    var throttleDrive = 0, brakeReq = 0;
    if (throttle > 0.02) {
      if (this.vLong < -0.6) brakeReq = throttle; else throttleDrive = throttle;
    } else if (throttle < -0.02) {
      if (this.vLong > 0.6) brakeReq = -throttle; else throttleDrive = throttle;
    }
    this.reverse = throttleDrive < 0 && this.vLong < 0.6;
    var vLimit = this.vmax * 0.16;

    /* --- нагрузки на оси (статическая развесовка + перенос веса + прижим) --- */
    var FzF0 = this.mass * G * this.frontBias;
    var FzR0 = this.mass * G * (1 - this.frontBias);
    var transfer = clamp(this.mass * this.ax * this.cgH / this.wb, -this.mass * G * 0.45, this.mass * G * 0.45);
    var down = this.downforce * this.vLong * this.vLong + (aeroBoost - 1) * this.mass * G;
    var FzF = Math.max(0.12 * this.mass * G, FzF0 - transfer) + down * 0.45;
    var FzR = Math.max(0.12 * this.mass * G, FzR0 + transfer) + down * 0.55;

    var muF = this.mu * gripMul;
    var muR = this.mu * gripMul * (hb ? 0.55 : 1.06);   // чуть больше запаса сзади — меньше заносов

    /* --- продольные силы на осях --- */
    var FxF = 0, FxR = 0;
    var wantF = 0, wheelspin = 0;
    if (throttleDrive !== 0) {
      var vEff = Math.max(vAbs, 3.0);
      var Fwant = throttleDrive * this.powerW / vEff;
      if (this.reverse && -this.vLong > vLimit) Fwant = 0;   // ограничитель заднего хода
      // «трекшн-контроль» в повороте: на ведущей оси оставляем запас сцепления на боковое
      // (в заносе и с ручником не вмешивается — там работает чистая физика)
      var tcMul = 1;
      var beta0 = Math.atan2(Math.abs(this.vLat), Math.abs(this.vLong) + 0.5);
      if (!hb && beta0 < 0.20 && Math.abs(this.steerIn) > 0.2) tcMul = 0.86;
      var capF = muF * FzF * (this.split[0] > 0 ? tcMul : 1);
      var capR = muR * FzR * (this.split[1] > 0 ? tcMul : 1);
      var wantF_ax = Fwant * this.split[0];
      var wantR_ax = Fwant * this.split[1];
      var gotF = clamp(wantF_ax, -capF, capF);
      var gotR = clamp(wantR_ax, -capR, capR);
      FxF += gotF; FxR += gotR;
      wantF = Math.abs(wantF_ax) + Math.abs(wantR_ax);
      wheelspin = Math.abs(wantF_ax - gotF) + Math.abs(wantR_ax - gotR);
    }
    this.wheelspin = lerp(this.wheelspin, clamp(wheelspin / 4000, 0, 1), Math.min(1, dt * 12));

    var brakeFx = 0;
    if (brakeReq > 0.02) {
      var Fb = brakeReq * this.mu * gripMul * this.mass * G;
      var dir = this.vLong >= 0 ? -1 : 1;
      var maxByStep = Math.abs(this.vLong) * this.mass / dt * 0.9;   // шаг не «перекидывает» назад
      if (Fb > maxByStep) Fb = maxByStep;
      // ABS-эффект: перед тормозит сильнее (70/30), каждая ось — не сильнее своего сцепления
      var fbF = Math.min(Fb * 0.77, muF * FzF * 0.97);
      var fbR = Math.min(Fb * 0.23, muR * FzR * 0.80);   // EBD: сзади запас сцепления на поворот
      brakeFx = dir * (fbF + fbR);
      FxF += dir * fbF;
      FxR += dir * fbR;
    }
    if (hb) {
      var d2 = this.vLong >= 0 ? -1 : 1;
      var Fhb = Math.min(0.55 * this.mass * G, muR * FzR * 0.95, Math.abs(this.vLong) * this.mass / dt * 0.9);
      FxR += d2 * Fhb;
    }
    this.braking = brakeReq;

    /* --- боковые силы: углы увода + круг трения --- */
    var dirSign = this.vLong >= 0 ? 1 : -1;
    var vLatF = this.vLat + this.yawRate * this.a;
    var vLatR = this.vLat - this.yawRate * this.b;
    var alphaF = Math.atan2(vLatF, vAbs + 0.8) - this.steer * dirSign;
    var alphaR = Math.atan2(vLatR, vAbs + 0.8);
    this.frontSlip = Math.min(1, Math.abs(alphaF) * 2.4);
    this.rearSlip = Math.min(1, Math.abs(alphaR) * 2.4);

    var latScale = clamp(speed / 1.6, 0, 1);
    var FxTotF = FxF, FxTotR = FxR;
    var capLatF = Math.sqrt(Math.max(0, (muF * FzF) * (muF * FzF) - FxTotF * FxTotF));
    var capLatR = Math.sqrt(Math.max(0, (muR * FzR) * (muR * FzR) - FxTotR * FxTotR));
    var FyF = clamp(tireForce(alphaF, muF, FzF), -capLatF, capLatF) * latScale;
    var FyR = clamp(tireForce(alphaR, muR, FzR), -capLatR, capLatR) * latScale;

    /* --- сопротивление воздуха и качению --- */
    var drag = this.kDrag * this.vLong * vAbs;
    var rollF = this.crr * this.mass * G * Math.tanh(this.vLong * 2.5);
    if (throttleDrive === 0) rollF += 0.30 * this.mass * clamp(speed / 12, 0, 1) * Math.tanh(this.vLong * 2.5); // торможение двигателем

    /* --- ускорения в связанных осях --- */
    var cosS = Math.cos(this.steer);
    var FxSum = FxF * cosS + FxR - drag - rollF;
    var aLong = FxSum / this.mass + this.yawRate * this.vLat - G * slope;
    var aLat = (FyF * cosS + FyR) / this.mass - this.yawRate * this.vLong;

    var v0 = this.vLong;
    this.vLong += aLong * dt;
    this.vLat += aLat * dt;
    if (brakeReq > 0.02 && throttleDrive === 0 && v0 !== 0 && this.vLong * v0 < 0) this.vLong = 0;

    var Mz = this.a * FyF * cosS - this.b * FyR;
    this.yawRate += (Mz / this.Iz) * dt;

    /* --- рулевой ассистент: пока машина не в заносе, угловая скорость следует за рулём
           (как у настоящего автомобиля: повернул руль — машина поехала по дуге).
           В заносе (ручник, пробуксовка) ассистент отключается, и работает чистая физика. --- */
    if (speed > 1.5) {
      var omegaTarget = (this.vLong * Math.tan(this.steer)) / this.wb;
      var betaNow = Math.abs(Math.atan2(this.vLat, Math.abs(this.vLong) + 0.5));
      var assist = clamp(1 - (betaNow - 0.09) / 0.22, 0, 1);
      if (hb) assist = 0;
      if (assist > 0) this.yawRate += (omegaTarget - this.yawRate) * Math.min(1, dt * 11) * assist;
    }

    /* --- электронная стабилизация (ESP): гасит зарождающийся занос (2°..8°),
           пока он мал; в ручнике и глубоком заносе не вмешивается. --- */
    if (!hb && speed > 3) {
      var betaE = Math.abs(Math.atan2(this.vLat, Math.abs(this.vLong) + 0.5));
      var esc = clamp((betaE - 0.035) / 0.09, 0, 1);
      if (esc > 0) {
        var omE = (this.vLong * Math.tan(this.steer)) / this.wb;
        this.yawRate += (omE - this.yawRate) * Math.min(1, dt * 9) * esc;
        this.vLat *= Math.max(0, 1 - esc * 5 * dt);
      }
    }

    /* --- устойчивость на малой скорости --- */
    if (speed < 1.2) this.vLat *= Math.max(0, 1 - 5 * dt);
    if (hb && speed < 0.4) this.yawRate *= Math.max(0, 1 - 6 * dt);
    if (throttleDrive === 0 && speed < 0.35 && Math.abs(slope) < 0.03) {
      this.vLong *= Math.max(0, 1 - 9 * dt);
      this.vLat *= Math.max(0, 1 - 9 * dt);
      this.yawRate *= Math.max(0, 1 - 5 * dt);
    }
    if (throttleDrive === 0 && Math.abs(this.vLong) < 0.04 && Math.abs(slope) < 0.03) this.vLong = 0;
    // ограничитель вращения: не даём машине крутиться быстрее, чем позволяют шины (с запасом на дрифт)
    var yawCap = Math.max(1.1, this.mu * gripMul * G * 1.45 * aeroBoost / Math.max(speed, 4));
    this.yawRate = clamp(this.yawRate, -yawCap, yawCap);
    // если машину уже развернуло боком сильнее 26° — мягко гасим скольжение (электронный «ошейник»)
    if (speed > 3) {
      var beta = Math.atan2(Math.abs(this.vLat), Math.abs(this.vLong) + 0.5);
      if (beta > 0.46) {
        var k = Math.min(1, (beta - 0.46) * 5);
        this.vLat *= Math.max(0, 1 - k * 5 * dt);
        this.yawRate *= Math.max(0, 1 - k * 4 * dt);
      }
    }

    /* --- положение в мире --- */
    var fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    var rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    this.x += (this.vLong * fx + this.vLat * rx) * dt;
    this.z += (this.vLong * fz + this.vLat * rz) * dt;
    this.yaw += this.yawRate * dt;
    if (this.yaw > Math.PI) this.yaw -= Math.PI * 2;
    if (this.yaw < -Math.PI) this.yaw += Math.PI * 2;

    var inst = dt > 0 ? (this.vLong - v0) / dt : 0;
    this.ax = lerp(this.ax, inst, 0.25);
    this.ay = lerp(this.ay, FyF * cosS + FyR, 0.25);
  };

  /* Удар/толчок: изменение скорости в мировых координатах */
  CarPhysics.prototype.applyVelocityDelta = function (dvx, dvz) {
    var v = this.getWorldVelocity();
    this.setWorldVelocity(v.x + dvx, v.z + dvz);
  };

  global.CarPhysics = CarPhysics;
  global.CarPhysicsUtil = { clamp: clamp, lerp: lerp };
})(typeof window !== 'undefined' ? window : globalThis);
