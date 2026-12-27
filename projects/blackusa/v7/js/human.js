/* BlackUSA — процедурный человек: гладкие поверхности (лофты), скиннинг по костям,
 * вершинные цвета. Без внешних ассетов. Контракт: BlackUSAHuman.build(colors) → rig,
 * BlackUSAHuman.anim(rig, phase, amt, t).
 * colors: skin, jacket, pants, shoes, cap (null — без кепки), hair, iris?, lips?, glasses?, sex? ('m'|'f').
 * Все координаты геометрии — в позе покоя, метры, рост ≈ 1.80, «вперёд» = +Z, «лево» = +X. */
(function (global) {
  'use strict';
  var T = global.THREE;
  var PI = Math.PI, TAU = PI * 2;
  var HY = 1.625;                 // высота опорной точки головы в позе покоя
  var FEMALE_JACKET = 0xe06a9a;

  /* кости: порядок = индексы скиннинга */
  var HIPS = 0, TORSO = 1, HEAD = 2, ARM_L = 3, ELB_L = 4, ARM_R = 5, ELB_R = 6,
    LEG_L = 7, KNEE_L = 8, FOOT_L = 9, LEG_R = 10, KNEE_R = 11, FOOT_R = 12;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function gauss(x, s) { var q = x / s; return Math.exp(-q * q); }
  function spow(v, e) { return v < 0 ? -Math.pow(-v, e) : Math.pow(v, e); }
  function col(hex) { return new T.Color(hex); }
  function mul(c, k) { return new T.Color(c.r * k, c.g * k, c.b * k); }
  function mix(a, b, k) { return new T.Color(a.r + (b.r - a.r) * k, a.g + (b.g - a.g) * k, a.b + (b.b - a.b) * k); }

  /* кубический сплайн по ключам [[t, v1, v2, ...], ...] (t по возрастанию) */
  function spline(keys) {
    var n = keys.length, m = keys[0].length, slopes = [], i, k;
    for (i = 0; i < n; i++) {
      var a = keys[Math.max(0, i - 1)], b = keys[Math.min(n - 1, i + 1)], s = [0];
      for (k = 1; k < m; k++) s.push((b[k] - a[k]) / ((b[0] - a[0]) || 1));
      slopes.push(s);
    }
    var out = new Array(m - 1);
    return function (t) {
      var j = 0;
      while (j < n - 2 && t > keys[j + 1][0]) j++;
      var p = keys[j], q = keys[j + 1], h = q[0] - p[0];
      var u = clamp((t - p[0]) / h, 0, 1), u2 = u * u, u3 = u2 * u;
      var h1 = 2 * u3 - 3 * u2 + 1, h2 = u3 - 2 * u2 + u, h3 = -2 * u3 + 3 * u2, h4 = u3 - u2;
      for (var c = 1; c < m; c++) out[c - 1] = h1 * p[c] + h2 * h * slopes[j][c] + h3 * q[c] + h4 * h * slopes[j + 1][c];
      return out;
    };
  }

  /* ряды высот: куски [от, до, число_шагов] — гуще там, где детали */
  function rows(list) {
    var out = [list[0][0]];
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      for (var j = 1; j <= s[2]; j++) out.push(lerp(s[0], s[1], j / s[2]));
    }
    return out;
  }

  /* ================== сборщик: по одному мешу на материал ================== */
  function Builder() { this.b = {}; }
  Builder.prototype.bucket = function (k) {
    return this.b[k] || (this.b[k] = { p: [], n: [], u: [], c: [], si: [], sw: [], i: [], count: 0 });
  };
  /* параметрическая сетка: fn(i, j) → [x, y, z, color, weights, tu, tv]
   * weights: номер кости или [a, b, доляB]. Нормаль = d/di × d/dj (flip — наоборот). */
  Builder.prototype.grid = function (key, nu, nv, fn, closed, flip) {
    var B = this.bucket(key), base = B.count, W = nu + 1, H = nv + 1, i, j;
    var P = new Float32Array(W * H * 3), N = new Float32Array(W * H * 3);
    for (j = 0; j < H; j++) {
      for (i = 0; i < W; i++) {
        var v = fn(i, j), o = (j * W + i) * 3, w = v[4], c = v[3];
        P[o] = v[0]; P[o + 1] = v[1]; P[o + 2] = v[2];
        B.c.push(c.r, c.g, c.b);
        B.u.push(v[5] || 0, v[6] || 0);
        if (typeof w === 'number') { B.si.push(w, 0, 0, 0); B.sw.push(1, 0, 0, 0); }
        else { var t = clamp(w[2], 0, 1); B.si.push(w[0], w[1], 0, 0); B.sw.push(1 - t, t, 0, 0); }
      }
    }
    function tri(a, b, c) {
      var ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
      var ux = P[b * 3] - ax, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az;
      var vx = P[c * 3] - ax, vy = P[c * 3 + 1] - ay, vz = P[c * 3 + 2] - az;
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * nx + ny * ny + nz * nz < 1e-18) return;    // вырожденный (полюс)
      N[a * 3] += nx; N[a * 3 + 1] += ny; N[a * 3 + 2] += nz;
      N[b * 3] += nx; N[b * 3 + 1] += ny; N[b * 3 + 2] += nz;
      N[c * 3] += nx; N[c * 3 + 1] += ny; N[c * 3 + 2] += nz;
      B.i.push(base + a, base + b, base + c);
    }
    for (j = 0; j < nv; j++) {
      for (i = 0; i < nu; i++) {
        var a = j * W + i, b = a + 1, c = a + W, d = c + 1;
        if (flip) { tri(a, c, b); tri(b, c, d); } else { tri(a, b, c); tri(b, d, c); }
      }
    }
    function weld(list) {   // усреднить нормали совпадающих вершин (шов и полюса)
      var x = 0, y = 0, z = 0, q;
      for (q = 0; q < list.length; q++) { x += N[list[q] * 3]; y += N[list[q] * 3 + 1]; z += N[list[q] * 3 + 2]; }
      for (q = 0; q < list.length; q++) { N[list[q] * 3] = x; N[list[q] * 3 + 1] = y; N[list[q] * 3 + 2] = z; }
    }
    if (closed) for (j = 0; j < H; j++) weld([j * W, j * W + nu]);
    for (j = 0; j < H; j += nv) {
      var o0 = j * W * 3, pole = true, row = [];
      for (i = 0; i < W; i++) {
        var o1 = (j * W + i) * 3;
        if (Math.abs(P[o1] - P[o0]) + Math.abs(P[o1 + 1] - P[o0 + 1]) + Math.abs(P[o1 + 2] - P[o0 + 2]) > 1e-4) pole = false;
        row.push(j * W + i);
      }
      if (pole) weld(row);
    }
    for (i = 0; i < W * H; i++) {
      var x = N[i * 3], y = N[i * 3 + 1], z = N[i * 3 + 2], l = Math.sqrt(x * x + y * y + z * z) || 1;
      B.p.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      B.n.push(x / l, y / l, z / l);
    }
    B.count += W * H;
  };
  /* трубка по точкам: r(t) → [r1, r2]; side задаёт направление оси r1; концы скруглены */
  Builder.prototype.tube = function (key, pts, r, seg, len, color, weights, side, capA, capB) {
    var curve = new T.CatmullRomCurve3(pts.map(function (p) { return new T.Vector3(p[0], p[1], p[2]); }), false, 'centripetal');
    var rings = [], i, L = curve.getLength();
    var sideV = side ? new T.Vector3(side[0], side[1], side[2]) : null;
    function frame(t) {
      var c = curve.getPointAt(t), d = curve.getTangentAt(t).normalize();
      var s = sideV ? sideV.clone() : (Math.abs(d.y) > 0.9 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0));
      var n = s.addScaledVector(d, -s.dot(d)).normalize();
      return { c: c, d: d, n: n, b: new T.Vector3().crossVectors(d, n), t: t };
    }
    function rad(t) { var v = typeof r === 'function' ? r(t) : r; return typeof v === 'number' ? [v, v] : v; }
    var a0 = frame(0), a1 = frame(1), r0 = rad(0), r1 = rad(1);
    function capRing(f, rr, ang, dir) {
      var m = Math.min(rr[0], rr[1]);
      return { c: f.c.clone().addScaledVector(f.d, dir * Math.sin(ang) * m), n: f.n, b: f.b, t: f.t, r: [rr[0] * Math.cos(ang), rr[1] * Math.cos(ang)] };
    }
    if (capA !== false) { rings.push(capRing(a0, r0, PI / 2, -1), capRing(a0, r0, PI / 4, -1)); }
    for (i = 0; i <= len; i++) { var f = frame(i / len); f.r = rad(i / len); rings.push(f); }
    if (capB !== false) { rings.push(capRing(a1, r1, PI / 4, 1), capRing(a1, r1, PI / 2, 1)); }
    this.grid(key, seg, rings.length - 1, function (i2, j) {
      var g = rings[j], a = i2 / seg * TAU, ca = Math.cos(a) * g.r[0], sa = Math.sin(a) * g.r[1];
      var x = g.c.x + g.n.x * ca + g.b.x * sa, y = g.c.y + g.n.y * ca + g.b.y * sa, z = g.c.z + g.n.z * ca + g.b.z * sa;
      return [x, y, z, typeof color === 'function' ? color(g.t, a) : color,
        typeof weights === 'function' ? weights(y, g.t) : weights, i2 / seg * TAU * g.r[0], g.t * L];
    }, true);
  };
  /* эллипсоид */
  Builder.prototype.ball = function (key, x, y, z, rx, ry, rz, color, weight, nu, nv) {
    nu = nu || 10; nv = nv || 7;
    this.grid(key, nu, nv, function (i, j) {
      var a = i / nu * TAU, b = -PI / 2 + j / nv * PI, cb = Math.cos(b);
      return [x + rx * Math.sin(a) * cb, y + ry * Math.sin(b), z + rz * Math.cos(a) * cb, color, weight, a * rx, y + ry * Math.sin(b)];
    }, true);
  };

  /* ================== процедурные текстуры (бесшовные) ================== */
  var TEX = {};
  function makeTex(kind, tile) {
    if (TEX[kind]) return TEX[kind];
    var S = 256, c = document.createElement('canvas'); c.width = c.height = S;
    var g = c.getContext('2d'), i, x, y, seed = 11 + kind.length * 97;
    function rnd() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }
    function wrap(fn) { for (var dx = -S; dx <= S; dx += S) for (var dy = -S; dy <= S; dy += S) { g.save(); g.translate(dx, dy); fn(); g.restore(); } }
    function dot(px, py, r, style) {
      g.fillStyle = style;
      if (px > r && py > r && px < S - r && py < S - r) { g.beginPath(); g.arc(px, py, r, 0, TAU); g.fill(); }
      else wrap(function () { g.beginPath(); g.arc(px, py, r, 0, TAU); g.fill(); });
    }
    g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, S, S);
    if (kind === 'skin') {
      for (i = 0; i < 260; i++) dot(rnd() * S, rnd() * S, 3 + rnd() * 9, rnd() < 0.5 ? 'rgba(200,120,105,0.05)' : 'rgba(255,238,215,0.10)');
      for (i = 0; i < 2600; i++) dot(rnd() * S, rnd() * S, 0.6 + rnd() * 0.7, 'rgba(150,95,75,' + (0.05 + rnd() * 0.09) + ')');
    } else if (kind === 'knit') {          // трикотаж: вертикальные «косички»
      for (x = 0; x < S; x += 8) {
        g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(x, 0, 1.6, S);
        for (y = 0; y < S; y += 6) {
          g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 1.6;
          g.beginPath(); g.moveTo(x + 2.5, y); g.lineTo(x + 4.5, y + 4); g.lineTo(x + 6.5, y); g.stroke();
          g.strokeStyle = 'rgba(0,0,0,0.10)';
          g.beginPath(); g.moveTo(x + 2.5, y + 3); g.lineTo(x + 4.5, y + 7); g.lineTo(x + 6.5, y + 3); g.stroke();
        }
      }
      for (i = 0; i < 1800; i++) dot(rnd() * S, rnd() * S, 0.7, rnd() < 0.5 ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.35)');
    } else if (kind === 'denim') {         // саржа
      g.lineWidth = 1.7;
      for (x = -S; x < S * 2; x += 8) {
        g.strokeStyle = 'rgba(0,0,0,0.20)'; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + S, S); g.stroke();
        g.strokeStyle = 'rgba(255,255,255,0.45)'; g.beginPath(); g.moveTo(x + 3.5, 0); g.lineTo(x + S + 3.5, S); g.stroke();
      }
      for (i = 0; i < 2400; i++) { var px = rnd() * (S - 2), py = rnd() * (S - 8); g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.40)' : 'rgba(0,0,0,0.13)'; g.fillRect(px, py, 1.2, 2 + rnd() * 6); }
    } else if (kind === 'hair') {          // пряди вдоль вертикали
      g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, S, S);
      for (i = 0; i < 1100; i++) {
        var hx = rnd() * S, hy = rnd() * S, hl = 25 + rnd() * 60, bend = (rnd() - 0.5) * 8;
        g.strokeStyle = rnd() < 0.55 ? 'rgba(0,0,0,' + (0.18 + rnd() * 0.3) + ')' : 'rgba(255,255,255,' + (0.25 + rnd() * 0.45) + ')';
        g.lineWidth = 0.7 + rnd() * 1.2;
        /* jshint loopfunc:true */
        var path = function () { g.beginPath(); g.moveTo(hx, hy); g.quadraticCurveTo(hx + bend, hy + hl / 2, hx + bend * 0.4, hy + hl); g.stroke(); };
        if (hx > 8 && hx < S - 8 && hy + hl < S) path(); else wrap(path);
      }
    } else {                               // leather / резина
      for (i = 0; i < 1500; i++) dot(rnd() * S, rnd() * S, 1 + rnd() * 2.4, rnd() < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.20)');
    }
    var t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping; t.encoding = T.sRGBEncoding; t.anisotropy = 4;
    t.repeat.set(1 / tile, 1 / tile);
    TEX[kind] = t;
    return t;
  }

  function material(key) {
    function std(o) { o.vertexColors = true; return new T.MeshStandardMaterial(o); }
    function tx(kind, tile, rough, bump, extra) {
      var t = makeTex(kind, tile), o = { roughness: rough, metalness: 0, map: t };
      if ((API.quality || 1) >= 1) { o.bumpMap = t; o.bumpScale = bump; }   // на телефоне без рельефа
      for (var k in extra) o[k] = extra[k];
      return std(o);
    }
    if (key === 'skin') return tx('skin', 0.11, 0.6, 0.00045, { envMapIntensity: 0.75 });
    if (key === 'knit') return tx('knit', 0.055, 0.94, 0.0016, { envMapIntensity: 0.7 });
    if (key === 'denim') return tx('denim', 0.06, 0.86, 0.0012, { envMapIntensity: 0.8 });
    if (key === 'hair') return tx('hair', 0.07, 0.62, 0.0022, { envMapIntensity: 0.6 });
    if (key === 'leather') return tx('leather', 0.07, 0.46, 0.0007, {});
    if (key === 'eye') return std({ roughness: 0.14, metalness: 0, envMapIntensity: 0.7 });
    if (key === 'metal') return std({ roughness: 0.32, metalness: 0.85 });
    return new T.MeshStandardMaterial({ color: 0x9fb4c8, roughness: 0.05, metalness: 0.4, transparent: true, opacity: 0.22, depthWrite: false }); // lens
  }

  /* ================== построение ================== */
  function build(colors) {
    var female = colors.sex ? colors.sex === 'f' : colors.jacket === FEMALE_JACKET;
    var q = API.quality || 1;                       // < 1 на телефонах: меньше сегментов
    function N(n) { return Math.max(6, Math.round(n * q / 2) * 2); }
    var bd = new Builder();
    var skin = col(colors.skin).multiply(new T.Color().setRGB(0.93, 0.84, 0.80)),   // теплее под ACES
      jacket = col(colors.jacket), pants = col(colors.pants),
      shoes = col(colors.shoes), hair = col(colors.hair || 0x2a2018),
      capC = colors.cap == null ? null : col(colors.cap),
      lips = colors.lips ? col(colors.lips) : mix(skin, col(female ? 0xa8404e : 0x9a4f48), female ? 0.72 : 0.5),
      iris = col(colors.iris || (female ? 0x3f5a48 : 0x4a3220));
    var jacketD = mul(jacket, 0.55), pantsD = mul(pants, 0.55), pantsL = mix(pants, col(0x8fa0b8), 0.13),
      stitch = mix(pants, col(0xc79a55), 0.35), dark = col(0x16181c), offWhite = col(0xe4e2dc),
      steel = col(0xb9bfc7), blush = mix(skin, col(0xc4605a), 0.5), shadeSkin = mul(skin, 0.74);

    /* ------------------------------------------------ голова ------------------------------------------------ */
    // [y, z_перед, z_зад, полуширина, z_центра]  (локально от опоры головы)
    var headK = spline([
      [-0.066, 0.058, 0.038, 0.004, 0.048], [-0.061, 0.076, 0.012, 0.025, 0.044],
      [-0.052, 0.085, -0.004, female ? 0.034 : 0.043, 0.034], [-0.037, 0.0855, -0.016, female ? 0.048 : 0.056, 0.024],
      [-0.020, 0.087, -0.036, female ? 0.058 : 0.064, 0.016], [-0.002, 0.088, -0.060, female ? 0.066 : 0.069, 0.010],
      [0.022, 0.087, -0.082, 0.0725, 0.004], [0.046, 0.085, -0.094, 0.0745, 0.000],
      [0.070, 0.089, -0.101, 0.0765, -0.004], [0.100, 0.087, -0.103, 0.078, -0.006],
      [0.130, 0.076, -0.098, 0.0745, -0.008], [0.150, 0.059, -0.085, 0.065, -0.009],
      [0.164, 0.037, -0.065, 0.049, -0.010], [0.173, 0.013, -0.042, 0.029, -0.011], [0.177, -0.011, -0.012, 0.001, -0.012]
    ]);
    function headBase(th, y) {
      var k = headK(y), zF = k[0], zB = k[1], rx = Math.max(0.0005, k[2]), cz = k[3];
      var c = Math.cos(th), s = Math.sin(th), e = c > 0 ? 2 / 2.25 : 1;
      return [rx * spow(s, e), y, cz + (c > 0 ? (zF - cz) * spow(c, e) : (cz - zB) * c)];
    }
    function noseH(y) {
      if (y > 0.062) return 0;
      if (y >= 0.006) { var t = (y - 0.006) / 0.056; return (female ? 0.017 : 0.0215) * Math.pow(1 - t, 1.15) + 0.0015 * (1 - t); }
      return (female ? 0.018 : 0.023) * smooth(-0.0085, 0.006, y);
    }
    function mouthHalf() { return female ? 0.0225 : 0.0245; }
    function headSurf(th, y) {
      var p = headBase(th, y), x = p[0], ax = Math.abs(x);
      if (Math.cos(th) > 0.05) {
        var f = smooth(0.05, 0.35, Math.cos(th)), d = 0;
        d -= 0.0135 * gauss(ax - 0.0315, 0.0150) * gauss(y - 0.0455, 0.0110);                  // глазницы
        d += (female ? 0.0022 : 0.0042) * gauss(y - 0.064, 0.0075) * smooth(0.062, 0.035, ax);  // надбровья
        var nw = lerp(0.0105, 0.0068, smooth(0.008, 0.055, y)) * (female ? 0.9 : 1);
        d += noseH(y) * Math.exp(-Math.pow(ax / nw, 2.3));                                       // нос
        d += 0.0085 * gauss(ax - 0.0118, 0.0052) * gauss(y - 0.0045, 0.0058);                   // крылья
        d += 0.0038 * gauss(ax - 0.047, 0.018) * gauss(y - 0.022, 0.016);                        // скулы
        var mw = smooth(mouthHalf() * 1.3, mouthHalf() * 0.45, ax);
        d += (female ? 0.0058 : 0.0045) * gauss(y + 0.0178 + ax * 0.04, 0.0042) * mw;            // верхняя губа
        d += (female ? 0.0062 : 0.0050) * gauss(y + 0.0305, 0.0048) * mw;                        // нижняя губа
        d -= 0.0046 * gauss(y + 0.0240, 0.0020) * mw;                                            // смыкание
        d -= 0.0015 * gauss(ax - mouthHalf(), 0.004) * gauss(y + 0.0238, 0.004);                 // уголки
        d -= 0.0012 * gauss(x, 0.0035) * gauss(y + 0.0105, 0.0055);                              // желобок
        d -= 0.0022 * gauss(ax, 0.022) * gauss(y + 0.0405, 0.0045);                              // складка под губой
        d += 0.0042 * gauss(ax, 0.019) * gauss(y + 0.051, 0.0095);                               // подбородок
        p[2] += d * f;
      }
      return p;
    }
    /* точка на лице по x (для бровей, усов) */
    function face(x, y, off) {
      var lo = -1.55, hi = 1.55, i, m;
      for (i = 0; i < 22; i++) { m = (lo + hi) / 2; if (headBase(m, y)[0] < x) lo = m; else hi = m; }
      var p = headSurf((lo + hi) / 2, y);
      return [p[0], p[1] + HY, p[2] + (off || 0)];
    }
    var hairK = spline([                             // линия волос по |θ|
      [0, female ? 0.122 : 0.130, 0], [0.55, female ? 0.112 : 0.124, 0], [0.95, 0.098, 0], [1.2, 0.072, 0],
      [1.33, female ? 0.026 : 0.040, 0], [1.46, 0.079, 0], [1.75, 0.078, 0], [2.0, 0.034, 0], [2.4, -0.004, 0], [PI, -0.016, 0]
    ]);
    function hairline(th) { return hairK(Math.abs(th))[0]; }
    var capK = spline([[0, 0.112, 0], [0.9, 0.103, 0], [1.6, 0.090, 0], [2.3, 0.064, 0], [PI, 0.052, 0]]);
    function capLine(th) { return capK(Math.abs(th))[0]; }

    function headColor(th, y, p) {
      var x = p[0], ax = Math.abs(x), c = skin, front = Math.cos(th);
      c = mix(c, blush, 0.20 * gauss(ax - 0.046, 0.018) * gauss(y - 0.016, 0.017));       // румянец
      c = mix(c, blush, 0.22 * gauss(x, 0.012) * gauss(y - 0.008, 0.010) * (front > 0 ? 1 : 0));
      if (front > 0.3) {
        c = mix(c, shadeSkin, 0.55 * gauss(ax - 0.031, 0.017) * gauss(y - 0.050, 0.010));  // тень глазницы
        c = mix(c, shadeSkin, 0.40 * gauss(ax - 0.0125, 0.004) * gauss(y - 0.020, 0.018));
        if (!female) {                                                                    // щетина
          var st = smooth(0.006, -0.028, y) * smooth(-0.064, -0.05, y) + 0.8 * gauss(y + 0.009, 0.007) * gauss(x, 0.022);
          c = mix(c, mix(shadeSkin, col(0x343a40), 0.55), 0.26 * clamp(st, 0, 1));
        }
        // ноздри
        c = mix(c, mul(skin, 0.22), clamp(1.5 * gauss(ax - 0.0068, 0.0038) * gauss(y + 0.0028, 0.0028), 0, 1));
        // губы
        var mh = mouthHalf(), k = 1 - (x / mh) * (x / mh);
        if (k > -0.2) {
          var seam = -0.0238 + 0.0012 * Math.pow(ax / mh, 2);
          var up = seam + (female ? 0.0100 : 0.0082) * Math.pow(Math.max(0, k), 0.7) - 0.0017 * gauss(x, 0.0042);
          var dn = seam - (female ? 0.0118 : 0.0102) * Math.pow(Math.max(0, k), 0.65);
          if (k > 0) {
            var inU = smooth(up + 0.0016, up - 0.0008, y) * (y >= seam ? 1 : 0), inL = smooth(dn - 0.0016, dn + 0.0008, y) * (y < seam ? 1 : 0);
            c = mix(c, mul(lips, 0.86), inU); c = mix(c, lips, inL);
          }
          c = mix(c, mul(lips, 0.28), gauss(y - seam, 0.0013) * smooth(-0.15, 0.12, k));
        }
      }
      // кожа головы под волосами
      var hl = hairline(th);
      c = mix(c, mix(hair, skin, 0.18), smooth(hl - 0.006, hl + 0.008, y) * 0.9);
      return c;
    }
    (function () {
      var nu = N(76), ys = rows([[-0.066, -0.05, N(6)], [-0.05, 0.012, N(36)], [0.012, 0.075, N(24)], [0.075, 0.150, N(10)], [0.150, 0.177, N(8)]]);
      bd.grid('skin', nu, ys.length - 1, function (i, j) {
        var u = i / nu * 2 - 1, th = PI * (0.38 * u + 0.62 * u * u * u), y = ys[j], p = headSurf(th, y);
        return [p[0], p[1] + HY, p[2], headColor(th, y, p), HEAD, th * 0.075, y];
      }, true);
    })();

    /* --- глаза --- */
    function eye(s) {
      var cx = s * 0.0312, cy = HY + 0.0455, cz = 0.0645, R = 0.0128;
      var al = [0, 0.09, 0.175, 0.205, 0.30, 0.40, 0.455, 0.49, 0.56, 0.8, 1.1, 1.45, 1.9], nu = N(18);
      var sclera = col(0xd9d4cf);
      bd.grid('eye', nu, al.length - 1, function (i, j) {
        var a = al[j], ph = i / nu * TAU, bulge = a < 0.47 ? 0.0006 * Math.cos(a / 0.47 * PI / 2) : 0;
        var c = a < 0.19 ? col(0x060607) : (a < 0.41 ? mix(iris, col(0xb98a50), a < 0.28 ? 0.18 : 0) : (a < 0.47 ? mul(iris, 0.45) : mix(sclera, blush, smooth(0.7, 1.4, a) * 0.6)));
        // i = -φ, j = угол от оси +Z: нормаль смотрит наружу
        return [cx + Math.sin(a) * Math.cos(ph) * R, cy - Math.sin(a) * Math.sin(ph) * R, cz + Math.cos(a) * R + bulge, c, HEAD];
      }, true);
      bd.ball('eye', cx + 0.0028, cy + 0.0026, cz + R + 0.00045, 0.0011, 0.0011, 0.0006, col(0xffffff), HEAD, 8, 5);
      // веки: сферические «лепестки» с миндалевидным разрезом
      var A = 1.12, LR = R + 0.0012, na = N(16);
      function eUp(a) { var k = Math.max(0, 1 - (a / A) * (a / A)); return (female ? 0.40 : 0.33) * Math.pow(k, 0.75) + 0.05 * s * a / A; }
      function eLo(a) { var k = Math.max(0, 1 - (a / A) * (a / A)); return -(female ? 0.38 : 0.34) * Math.pow(k, 0.8) + 0.05 * s * a / A; }
      function lidPt(a, e, r) { return [cx + Math.sin(a) * Math.cos(e) * r, cy + Math.sin(e) * r, cz + Math.cos(a) * Math.cos(e) * r]; }
      [1, -1].forEach(function (up) {
        bd.grid('skin', na, 5, function (i, j) {
          var a = -1.45 + 2.9 * i / na, edge = up > 0 ? eUp(a) : eLo(a), far = up * (up > 0 ? 1.25 : 1.1);
          var t = j / 5, e = lerp(edge, far, t);
          var p = lidPt(a, e, LR - 0.0016 * t * t);
          var c = t < 0.01 ? mul(skin, 0.45) : (up > 0 && j === 2 ? shadeSkin : mix(skin, shadeSkin, up > 0 ? 0.35 : 0.2));
          return [p[0], p[1], p[2], c, HEAD, a * 0.013, e * 0.013];
        }, false, up < 0);
      });
      var lash = [], low = [], i;
      for (i = 0; i <= 10; i++) { var a = -A + 2 * A * i / 10; lash.push(lidPt(a, eUp(a), LR + 0.0003)); low.push(lidPt(a, eLo(a), LR)); }
      bd.tube('leather', lash, female ? 0.00105 : 0.0008, 5, 12, mix(hair, dark, 0.6), HEAD);
      bd.tube('leather', low, 0.00035, 4, 10, mix(hair, skin, 0.4), HEAD);
      // бровь
      var br = [], bx = [0.0105, 0.022, 0.034, 0.046, 0.056], by = female ? [0.0618, 0.0672, 0.0708, 0.0710, 0.0655] : [0.0625, 0.0655, 0.0678, 0.0668, 0.0620];
      for (i = 0; i < 5; i++) br.push(face(s * bx[i], by[i], -0.0001));
      bd.tube('hair', br, function (t) { var th = (female ? 0.0018 : 0.0033) * (1 - 0.65 * t * t) * (0.6 + 0.4 * smooth(0, 0.2, t)); return [th, 0.0011]; },
        7, 12, mix(hair, dark, 0.15), HEAD, [0, 1, 0]);
    }
    eye(1); eye(-1);

    /* --- уши --- */
    [1, -1].forEach(function (s) {
      var nu = N(18), nr = [0, 0.25, 0.45, 0.62, 0.78, 0.9, 1.0, 1.04], lift = [0.0025, 0.0015, 0.004, 0.0065, 0.0125, 0.0135, 0.009, -0.006];
      bd.grid('skin', nu, nr.length - 1, function (i, j) {
        var ph = i / nu * TAU, r = nr[j], sy = Math.sin(ph), cz = Math.cos(ph);
        var y = 0.033 + 0.030 * r * sy, z = -0.012 + 0.0185 * r * cz * (1 + 0.18 * sy) - 0.20 * (y - 0.033);
        var x = s * (headK(clamp(y, -0.02, 0.1))[2] - 0.0035 + lift[j] * (1 - 0.35 * smooth(0, -1, sy)));
        var c = r < 0.7 ? mix(shadeSkin, blush, 0.35) : mix(skin, blush, 0.18);
        return [x, y + HY, z, c, HEAD, z, y];
      }, true, s < 0);
    });

    /* ------------------------------------------------ волосы ------------------------------------------------ */
    function radial(p, off) {                      // сдвиг точки головы наружу от центра черепа
      var dx = p[0], dy = p[1] - 0.055, dz = p[2] + 0.006, l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      return [p[0] + dx / l * off, p[1] + dy / l * off + HY, p[2] + dz / l * off];
    }
    function hairShell(topFn, thick) {
      var nu = N(56), nv = N(16);
      bd.grid('hair', nu, nv, function (i, j) {
        var th = -PI + i / nu * TAU, t = j / nv, ath = Math.abs(th);
        var lo = hairline(th) + 0.0028 * Math.sin(th * 31) * Math.sin(th * 13 + 1) * (ath > 1.7 || ath < 1.0 ? 1 : 0);
        var hi = topFn(th); if (hi < lo) hi = lo;
        var y = lerp(lo, hi, t);
        var clump = Math.sin(th * 17 + y * 90) * Math.sin(th * 7 - y * 55);
        var off = 0.0006 + thick(th, y) * smooth(0, 0.34, t) + 0.0022 * clump * smooth(0.05, 0.4, t);
        var p = headSurf(th, y), w = radial(p, off);
        var c = mul(hair, 1 + 0.28 * clump + 0.35 * gauss(y - 0.14, 0.03));
        if (t < 0.12) c = mix(c, mix(hair, skin, 0.35), 1 - t / 0.12);
        return [w[0], w[1], w[2], c, HEAD, th * 0.09, y + th * 0.012];
      }, true);
    }
    if (capC) {
      hairShell(function (th) { return capLine(th) + 0.006; }, function () { return female ? 0.008 : 0.0045; });
    } else {
      hairShell(function () { return 0.177; }, function (th, y) {
        var top = smooth(0.09, 0.15, y), front = gauss(th, 0.9);
        return female ? 0.011 + 0.012 * top : 0.0045 + 0.013 * top + 0.007 * front * top;
      });
    }
    if (female && !capC) {
      // длинные волосы: «занавес» по затылку и бокам до плеч
      var lockK = spline([[-0.155, 0.070, 0.066, 0], [-0.10, 0.092, 0.092, 0], [-0.04, 0.091, 0.109, 0], [0.02, 0.0915, 0.113, 0], [0.07, 0.087, 0.108, 0], [0.11, 0.074, 0.092, 0]]);
      var nu = N(36), nv = N(18);
      [0, 1].forEach(function (inner) {
        bd.grid('hair', nu, nv, function (i, j) {
          var ph = 1.22 + (TAU - 2.44) * i / nu, t = j / nv;
          var front = smooth(1.0, 0.0, Math.min(ph - 1.22, TAU - 1.22 - ph));
          var y = lerp(-0.150 + 0.016 * Math.sin(ph * 9) + 0.03 * front, 0.105, t);
          var k = lockK(y), wave = 0.0045 * Math.sin(ph * 13 + y * 34) * (1 - t * 0.6);
          var shrink = inner ? 0.010 : 0;
          var x = Math.sin(ph) * (k[0] + wave - shrink), z = -0.010 + Math.cos(ph) * (k[1] + wave - shrink);
          if (y < -0.07) z -= 0.03 * smooth(-0.07, -0.15, y) * smooth(0, -0.6, Math.cos(ph));
          var c = mul(hair, (inner ? 0.6 : 1) * (1 + 0.25 * Math.sin(ph * 13 + y * 34) + 0.2 * gauss(y - 0.05, 0.03)));
          return [x, y + HY, z, c, [HEAD, TORSO, smooth(-0.04, -0.14, y) * 0.75], ph * 0.11, y];
        }, false, !!inner);
      });
    }
    if (female && capC) {
      bd.tube('hair', [[0, HY + 0.062, -0.094], [0, HY + 0.062, -0.135], [0, HY + 0.005, -0.158], [0, HY - 0.085, -0.150], [0, HY - 0.16, -0.156]],
        function (t) { var r = 0.012 + 0.026 * Math.sin(PI * Math.min(1, t * 0.95 + 0.05)); return [r * 1.15, r * 0.8]; },
        N(14), 16, function (t, a) { return mul(hair, 1 + 0.3 * Math.sin(a * 7 + t * 5)); },
        function (y) { return [HEAD, TORSO, smooth(HY - 0.02, HY - 0.15, y) * 0.7]; }, [1, 0, 0]);
      bd.ball('knit', 0, HY + 0.062, -0.112, 0.020, 0.020, 0.013, jacketD, HEAD);
    }

    /* ------------------------------------------------ кепка ------------------------------------------------ */
    if (capC) {
      var cnu = N(48), cnv = N(10);
      function capPt(th, t, extra) {
        if (th > PI) th -= TAU;
        var y = lerp(capLine(th), 0.177, t), p = headSurf(th, y);
        var w = radial(p, 0.0085 + (extra || 0) + 0.007 * smooth(0.2, 0.9, t));
        return w;
      }
      bd.grid('knit', cnu, cnv, function (i, j) {
        var th = -PI + i / cnu * TAU, t = j / cnv, w = capPt(th, t);
        var c = j === 0 ? mul(capC, 0.45) : (j === 1 ? mul(capC, 0.78) : capC);
        return [w[0], w[1], w[2], c, HEAD, th * 0.08, lerp(capLine(th), 0.19, t)];
      }, true);
      for (var sm = 0; sm < 6; sm++) {                 // швы клиньев
        var th0 = sm * PI / 3 + PI / 6, pts = [], k;
        for (k = 1; k <= 8; k++) pts.push(capPt(th0, k / 8, 0.0002));
        bd.tube('knit', pts, 0.0011, 4, 10, mul(capC, 0.62), HEAD);
      }
      bd.ball('knit', 0, capPt(0, 1)[1] + 0.001, -0.012, 0.010, 0.006, 0.010, mul(capC, 0.8), HEAD);
      // козырёк: верх, низ и кант
      var bn = N(20);
      function brim(u, v, dy) {
        var th = u * 1.02, p = radial(headSurf(th, capLine(th)), 0.008);
        var ext = 0.078 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.6)), 0.55);
        return [p[0] * (1 + 0.10 * v), p[1] + 0.003 + dy - 0.012 * v - 0.014 * u * u * v, p[2] + ext * v];
      }
      [[0.0024, false, 1], [-0.0024, true, 0.55]].forEach(function (s) {
        bd.grid('knit', bn, 6, function (i, j) {
          var u = i / bn * 2 - 1, v = j / 6, p = brim(u, v, s[0]);
          return [p[0], p[1], p[2], mul(capC, s[2]), HEAD, u * 0.09, v * 0.08];
        }, false, !s[1]);
      });
      var edge = [], e;
      for (e = 0; e <= 16; e++) edge.push(brim(e / 8 - 1, 1, 0));
      bd.tube('knit', edge, 0.0028, 6, 24, mul(capC, 0.8), HEAD);
    }

    /* ------------------------------------------------ очки ------------------------------------------------ */
    if (colors.glasses) {
      var frame = col(0x1b1d22);
      [1, -1].forEach(function (s) {
        var pts = [], k, cx = s * 0.033, cy = HY + 0.045, z = 0.0945;
        for (k = 0; k <= 16; k++) {
          var a = k / 16 * TAU, px = 0.0235 * spow(Math.cos(a), 0.6), py = 0.0160 * spow(Math.sin(a), 0.6);
          pts.push([cx + px, cy + py, z - Math.abs(px) * 0.12]);
        }
        bd.tube('leather', pts, 0.0017, 6, 32, frame, HEAD);
        bd.grid('lens', 16, 1, function (i, j) {
          var a = i / 16 * TAU, r = j ? 0.001 : 1, px = 0.0232 * spow(Math.cos(a), 0.6) * r;
          return [cx + px, cy + 0.0157 * spow(Math.sin(a), 0.6) * r, z - Math.abs(px) * 0.12, frame, HEAD];
        }, true);
        bd.tube('leather', [[s * 0.056, cy + 0.008, 0.090], [s * 0.076, cy + 0.009, 0.062], [s * 0.084, cy + 0.008, 0.012], [s * 0.083, cy + 0.002, -0.022], [s * 0.080, cy - 0.014, -0.036]],
          0.0015, 5, 14, frame, HEAD);
      });
      bd.tube('leather', [[-0.011, HY + 0.050, 0.095], [0, HY + 0.055, 0.108], [0.011, HY + 0.050, 0.095]], 0.0015, 5, 8, frame, HEAD);
    }

    /* ------------------------------------------------ шея ------------------------------------------------ */
    (function () {
      var k = female ? 0.85 : 1.08;
      var nk = spline([[1.455, 0.074, 0.060, 0.072, -0.016], [1.49, 0.060, 0.050, 0.060, -0.010], [1.53, 0.0525, 0.049, 0.052, -0.006],
        [1.575, 0.052, 0.052, 0.054, -0.002], [1.62, 0.054, 0.052, 0.062, 0.000], [1.65, 0.030, 0.030, 0.040, -0.004]]);
      var nu = N(24), ys = rows([[1.455, 1.65, N(14)]]);
      bd.grid('skin', nu, ys.length - 1, function (i, j) {
        var th = -PI + i / nu * TAU, y = ys[j], v = nk(y), c = Math.cos(th), s = Math.sin(th);
        var x = v[0] * k * s, z = v[3] + (c > 0 ? v[1] : v[2]) * c * k;
        if (!female) z += 0.0065 * gauss(y - 1.527, 0.011) * gauss(th, 0.22);       // кадык
        z += 0.003 * gauss(Math.abs(th) - (0.35 + (y - 1.49) * 9), 0.2);            // грудино-ключичные мышцы
        var color = mix(skin, shadeSkin, smooth(1.55, 1.585, y) * 0.55);
        return [x, y, z, color, [TORSO, HEAD, smooth(1.50, 1.60, y)], th * 0.055, y];
      }, true);
    })();

    /* ------------------------------------------------ торс (толстовка) ------------------------------------------------ */
    // [y, полуширина, вперёд, назад, z_центра]
    var torsoK = spline(female ? [
      [0.952, 0.164, 0.103, 0.116, -0.008], [0.975, 0.168, 0.107, 0.119, -0.008], [1.00, 0.158, 0.102, 0.109, -0.007],
      [1.08, 0.128, 0.087, 0.086, -0.004], [1.15, 0.126, 0.087, 0.086, -0.004], [1.24, 0.140, 0.095, 0.092, -0.006],
      [1.31, 0.150, 0.098, 0.096, -0.010], [1.38, 0.156, 0.090, 0.096, -0.014], [1.43, 0.158, 0.074, 0.090, -0.016],
      [1.465, 0.130, 0.064, 0.082, -0.016], [1.497, 0.090, 0.056, 0.070, -0.014], [1.522, 0.052, 0.049, 0.055, -0.008]
    ] : [
      [0.952, 0.160, 0.108, 0.118, -0.006], [0.975, 0.165, 0.113, 0.121, -0.006], [1.00, 0.156, 0.106, 0.110, -0.005],
      [1.08, 0.147, 0.101, 0.097, -0.003], [1.16, 0.152, 0.106, 0.098, -0.004], [1.26, 0.170, 0.116, 0.108, -0.008],
      [1.34, 0.184, 0.121, 0.114, -0.012], [1.405, 0.190, 0.108, 0.112, -0.015], [1.448, 0.183, 0.088, 0.104, -0.018],
      [1.482, 0.146, 0.074, 0.092, -0.018], [1.508, 0.100, 0.065, 0.078, -0.015], [1.532, 0.063, 0.059, 0.064, -0.009]
    ]);
    var topY = female ? 1.522 : 1.532;
    function torsoSurf(th, y, off) {
      var v = torsoK(y), c = Math.cos(th), s = Math.sin(th), e = 2 / 2.35;
      var x = v[0] * spow(s, e), z = v[3] + (c > 0 ? v[1] : v[2]) * spow(c, e);
      var d = off || 0, ax = Math.abs(x);
      // складки: у пояса и подмышек
      d += 0.0048 * Math.sin(y * 165 + 2.6 * Math.sin(th * 3)) * smooth(1.0, 1.04, y) * smooth(1.17, 1.06, y);
      d += 0.0035 * Math.sin((y - ax * 0.75) * 120) * gauss(y - 1.30, 0.06) * gauss(ax - 0.14, 0.04);
      d += 0.0018 * Math.sin(th * 7 + y * 31) * Math.sin(y * 47 - th * 3);
      if (y < 1.0) d -= 0.003 * smooth(1.0, 0.99, y);
      if (c > 0) {
        d += female ? 0.030 * gauss(ax - 0.062, 0.046) * gauss(y - 1.300, y > 1.3 ? 0.062 : 0.042)
          : 0.006 * gauss(ax - 0.075, 0.06) * gauss(y - 1.345, 0.05);
        d -= 0.003 * gauss(x, 0.012) * smooth(1.45, 1.40, y);
      } else {
        d -= 0.006 * gauss(x, 0.02) * gauss(y - 1.28, 0.10);                  // ложбинка позвоночника
        d += 0.005 * gauss(ax - 0.085, 0.045) * gauss(y - 1.37, 0.055);       // лопатки
      }
      var nx = s / v[0], nz = c / (c > 0 ? v[1] : v[2]), l = Math.sqrt(nx * nx + nz * nz) || 1;
      return [x + nx / l * d, y, z + nz / l * d];
    }
    function torsoW(y) { return [HIPS, TORSO, smooth(0.975, 1.13, y)]; }
    function tw(y) { return torsoW(y); }
    (function () {
      var nu = N(56), ys = rows([[0.952, 1.0, 4], [1.0, 1.17, N(20)], [1.17, 1.44, N(22)], [1.44, topY, N(8)]]);
      bd.grid('knit', nu, ys.length - 1, function (i, j) {
        var th = -PI + i / nu * TAU, y = ys[j], p = torsoSurf(th, y);
        var color = jacket;
        if (y < 0.998) color = mul(jacket, 0.62 + 0.14 * ((i % 2) ? 1 : 0));       // резинка по низу
        else {
          color = mul(jacket, 1 - 0.22 * gauss(Math.abs(th) - PI / 2, 0.20) * smooth(1.42, 1.28, y));   // тень под рукой
          color = mul(color, 1 - 0.06 * Math.max(0, Math.sin(y * 165 + 2.6 * Math.sin(th * 3))) * smooth(1.17, 1.05, y));
        }
        return [p[0], p[1], p[2], color, torsoW(y), th * 0.15, y];
      }, true);
      // низ подола (изнанка), чтобы не было щели
      bd.grid('knit', nu, 1, function (i, j) {
        var th = -PI + i / nu * TAU, p = torsoSurf(th, 0.954);
        return [p[0] * (j ? 1 : 0.8), 0.954, j ? p[2] : p[2] * 0.8, mul(jacket, 0.25), HIPS];
      }, true);
    })();
    function seam(list, r, color, off, key, n, side) {      // шов/канат по поверхности торса [[th, y], ...]
      var pts = list.map(function (a) { return torsoSurf(a[0], a[1], off == null ? 0.0012 : off); });
      bd.tube(key || 'knit', pts, r, 5, n || 14, color, tw, side);
    }
    function thFor(x, y) {                                  // угол θ спереди по координате x
      var lo = -1.4, hi = 1.4, m, i;
      for (i = 0; i < 20; i++) { m = (lo + hi) / 2; if (torsoSurf(m, y)[0] < x) lo = m; else hi = m; }
      return (lo + hi) / 2;
    }
    // молния: две планки и зубчики
    var zys = [0.955, 1.0, 1.05, 1.10, 1.15, 1.20, 1.25, 1.30, 1.35, 1.40, 1.44, 1.47, topY - 0.012];
    seam(zys.map(function (y) { return [0, y]; }), [0.0035, 0.0035], mul(jacket, 0.45), 0.001, 'knit', 30);
    (function () {
      var pts = zys.map(function (y) { return torsoSurf(0, y, 0.0042); });
      bd.tube('metal', pts, 0.0017, 5, 60, function (t) { return (Math.floor(t * 60) % 2) ? mul(steel, 0.35) : mul(steel, 0.75); }, tw);
      var top = torsoSurf(0, topY - 0.02, 0.008);
      bd.tube('metal', [[0, top[1], top[2]], [0, top[1] - 0.028, top[2] + 0.004]], [0.0048, 0.0018], 6, 3, steel, TORSO, [1, 0, 0]);
    })();
    // ворот-резинка
    (function () {
      var pts = [], i;
      for (i = -12; i <= 12; i++) {
        var th = i / 12 * PI, p = torsoSurf(th, topY - 0.001, 0.0005);
        pts.push([p[0], p[1] + 0.003 - 0.009 * Math.max(0, Math.cos(th)), p[2]]);
      }
      bd.tube('knit', pts, function () { return [0.0075, 0.006]; }, 8, 48, function (t) { return (Math.floor(t * 90) % 2) ? jacketD : mul(jacket, 0.72); }, TORSO);
    })();
    // капюшон, лежащий на спине: округлый мягкий «мешок» от ворота до лопаток
    (function () {
      var nu = N(28), nv = N(16), depth = female ? 0.150 : 0.172, wk = female ? 0.86 : 1;
      function hood(u, t, extra) {                      // u: -1..1 поперёк, t: 0 низ → 1 у ворота
        var au = Math.abs(u), side = Math.pow(au, 4);
        var bottom = topY - 0.016 - depth * Math.pow(Math.max(0, 1 - au * au * au), 0.55);
        var top = topY + 0.014 - 0.030 * au * au;
        var y = lerp(bottom, top, t);
        var th = PI - u * lerp(1.0, 1.55, smooth(0.15, 1, t)) * wk;
        var puff = Math.pow(Math.max(0, Math.sin(PI * clamp(t * 0.9 + 0.04, 0, 1))), 0.6);
        var bulge = 0.003 + puff * 0.030 * wk * (1 - side) + 0.0035 * Math.sin(u * 8 + t * 2) * Math.sin(t * 6) + (extra || 0);
        var p = torsoSurf(th, Math.min(y, topY), bulge);
        return [p[0], y, p[2]];
      }
      bd.grid('knit', nu, nv, function (i, j) {
        var u = i / nu * 2 - 1, t = j / nv, p = hood(u, t);
        var color = mul(jacket, 0.88 + 0.12 * Math.sin(PI * t) - 0.20 * gauss(u, 0.05) - 0.16 * smooth(0.85, 1, Math.abs(u)) - 0.3 * smooth(0.86, 1, t));
        return [p[0], p[1], p[2], color, TORSO, u * 0.14, p[1]];
      }, false, true);
      var rim = [], low = [], k;
      for (k = -10; k <= 10; k++) { rim.push(hood(k / 10 * 0.9, 0.9)); low.push(hood(k / 10 * 0.98, 0.01)); }
      bd.tube('knit', rim, 0.0035, 6, 24, mul(jacket, 0.8), TORSO);
      bd.tube('knit', low, 0.0025, 5, 30, mul(jacket, 0.62), TORSO);
    })();
    // шнурки капюшона
    [1, -1].forEach(function (s) {
      var pts = [], ys = [topY - 0.012, 1.455, 1.41, 1.36, 1.315], xs = [0.030, 0.036, 0.040, 0.043, 0.041], k;
      for (k = 0; k < ys.length; k++) pts.push(torsoSurf(thFor(s * xs[k], ys[k]), ys[k], 0.0075));
      bd.tube('knit', pts, 0.0032, 6, 16, offWhite, TORSO);
      var e = pts[pts.length - 1];
      bd.tube('metal', [[e[0], e[1], e[2]], [e[0], e[1] - 0.022, e[2]]], 0.0042, 7, 2, steel, TORSO);
    });
    // карман-кенгуру и плечевые швы
    [1, -1].forEach(function (s) {
      seam([[s * 0.55, 1.155], [s * 0.72, 1.12], [s * 0.95, 1.075], [s * 1.02, 1.025]], 0.0042, mul(jacket, 0.5), 0.0022);
      seam([[0, 1.163], [s * 0.3, 1.163], [s * 0.55, 1.155]], 0.0018, mul(jacket, 0.6), 0.0016);
      seam([[s * 0.6, 1.495], [s * 1.2, 1.478], [s * 1.62, 1.45]], 0.0016, mul(jacket, 0.62));
    });
    seam([[-PI, 1.003], [-2.2, 1.003], [-1.2, 1.003], [0, 1.003], [1.2, 1.003], [2.2, 1.003], [PI, 1.003]], 0.0022, mul(jacket, 0.55), 0.0015, 'knit', 40);

    /* ------------------------------------------------ руки ------------------------------------------------ */
    function arm(s) {
      var A = s > 0 ? ARM_L : ARM_R, E = s > 0 ? ELB_L : ELB_R;
      var rk = female ? 0.85 : 1.08, dx = female ? -0.026 : 0.004;
      // [y, x_центра, радиус_x, радиус_z]
      var ak = spline([[0.893, 0.237, 0.0255, 0.0285], [0.915, 0.237, 0.0285, 0.0325], [0.935, 0.2368, 0.033, 0.037], [1.00, 0.236, 0.036, 0.039],
        [1.075, 0.233, 0.042, 0.046], [1.145, 0.229, 0.041, 0.044], [1.20, 0.225, 0.043, 0.047], [1.29, 0.217, 0.0475, 0.053],
        [1.37, 0.208, 0.052, 0.060], [1.42, 0.198, 0.052, 0.061], [1.452, 0.183, 0.042, 0.052], [1.468, 0.170, 0.024, 0.032], [1.475, 0.162, 0.002, 0.004]]);
      var nu = N(22), ys = rows([[0.893, 0.93, 5], [0.93, 1.08, N(16)], [1.08, 1.22, N(14)], [1.22, 1.40, N(10)], [1.40, 1.475, 7]]);
      function wAt(y) {
        if (y > 1.33) return [A, TORSO, smooth(1.38, 1.475, y) * 0.85];
        return [E, A, smooth(1.105, 1.195, y)];
      }
      bd.grid('knit', nu, ys.length - 1, function (i, j) {
        var th = -PI + i / nu * TAU, y = ys[j], v = ak(y), c = Math.cos(th), sn = Math.sin(th);
        var fold = 0.0042 * Math.sin(y * 210 + 2.4 * Math.sin(th + s)) * (gauss(y - 1.145, 0.045) + 0.8 * gauss(y - 0.955, 0.022))
          + 0.0016 * Math.sin(th * 5 + y * 40) * Math.sin(y * 63);
        var rx = v[1] * rk + fold, rz = v[2] * rk + fold;
        var x = s * (v[0] + dx) + rx * sn, z = -0.014 + rz * c;
        var color = jacket;
        if (y < 0.931) color = mul(jacket, 0.62 + 0.14 * (i % 2));                          // манжета
        else {
          color = mul(jacket, 1 - 0.20 * Math.max(0, -sn * s) * smooth(1.44, 1.30, y));     // внутренняя сторона
          color = mul(color, 1 + 0.07 * Math.sin(y * 210 + 2.4 * Math.sin(th + s)) * (gauss(y - 1.145, 0.045) + gauss(y - 0.955, 0.022)));
        }
        return [x, y, z, color, wAt(y), th * 0.045, y];
      }, true);
      // шов по внешней стороне рукава
      var pts = [1.43, 1.35, 1.25, 1.15, 1.05, 0.935].map(function (y) { var v = ak(y); return [s * (v[0] + dx + v[1] * rk * 0.93), y, -0.014 - v[2] * rk * 0.42]; });
      bd.tube('knit', pts, 0.0017, 4, 20, mul(jacket, 0.6), wAt);

      /* --- кисть --- */
      var hk = female ? 0.88 : 1, wx = s * (0.237 + dx), wz = -0.012;
      // ладонь: [y, толщина(x), ширина(z), смещение_z]
      var pk = spline([[0.797, 0.008, 0.033, 0.001], [0.806, 0.0135, 0.0395, 0.001], [0.835, 0.0165, 0.0405, 0.002], [0.865, 0.0175, 0.031, 0.000], [0.892, 0.0195, 0.0245, -0.001], [0.93, 0.019, 0.0235, -0.001]]);
      var pys = rows([[0.797, 0.806, 2], [0.806, 0.93, N(12)]]), pn = N(18);
      bd.grid('skin', pn, pys.length - 1, function (i, j) {
        var th = -PI + i / pn * TAU, y = pys[j], v = pk(y), c = Math.cos(th), sn = Math.sin(th);
        var x = wx + v[0] * hk * spow(sn, 0.8), z = wz + v[2] + v[1] * hk * spow(c, 0.75);
        var color = mix(skin, blush, 0.20 * smooth(0.83, 0.80, y) + 0.18 * Math.max(0, -sn * s));
        return [x, y, z, color, E, th * 0.022, y];
      }, true);
      var fz = [0.0285, 0.0095, -0.0095, -0.027], fl = [0.072, 0.081, 0.074, 0.058], fr = [0.0098, 0.0102, 0.0097, 0.0087];
      for (var f = 0; f < 4; f++) {
        var z0 = wz + fz[f] * hk, L = fl[f] * hk, r = fr[f] * hk, y0 = 0.818;
        bd.tube('skin', [[wx, y0, z0], [wx - s * 0.002, y0 - L * 0.40, z0 * 1.0], [wx - s * 0.008, y0 - L * 0.73, z0], [wx - s * 0.018, y0 - L, z0]],
          (function (r0) { return function (t) { return r0 * (1 - 0.22 * t + 0.07 * gauss(t - 0.4, 0.07) + 0.06 * gauss(t - 0.72, 0.07)); }; })(r),
          N(9), 9, (function () { return function (t) { return mix(skin, blush, 0.10 + 0.30 * gauss(t - 0.42, 0.06) + 0.25 * gauss(t - 0.73, 0.05) + 0.15 * smooth(0.85, 1, t)); }; })(), E, [0, 0, 1]);
      }
      bd.tube('skin', [[wx - s * 0.002, 0.875, wz + 0.012 * hk], [wx - s * 0.006, 0.846, wz + 0.040 * hk], [wx - s * 0.011, 0.815, wz + 0.052 * hk], [wx - s * 0.018, 0.788, wz + 0.054 * hk]],
        function (t) { return hk * (0.0165 - 0.0078 * t); }, N(10), 9, function (t) { return mix(skin, blush, 0.12 + 0.2 * gauss(t - 0.65, 0.07)); }, E);
      if (s > 0) {       // часы на левой руке
        var ring = [], k;
        for (k = 0; k <= 14; k++) { var a = k / 14 * TAU; ring.push([wx + 0.0215 * hk * Math.cos(a), 0.884, wz + 0.028 * hk * Math.sin(a)]); }
        bd.tube('leather', ring, [0.008, 0.0026], 6, 28, dark, E, [0, 1, 0], false, false);
        bd.ball('metal', wx + 0.0225 * hk, 0.884, wz, 0.0055, 0.0155, 0.0155, steel, E, 14, 8);
        bd.ball('eye', wx + 0.0272 * hk, 0.884, wz, 0.0015, 0.0118, 0.0118, col(0x0d1620), E, 14, 6);
      }
    }
    arm(1); arm(-1);

    /* ------------------------------------------------ таз и ноги (джинсы) ------------------------------------------------ */
    var hw = female ? 1.07 : 1;
    var pk2 = spline([[0.848, 0.010, 0.075, 0.070, -0.004], [0.870, 0.085, 0.080, 0.080, -0.006], [0.91, 0.142, 0.093, 0.108, -0.010],
      [0.955, 0.156, 0.101, 0.114, -0.008], [1.00, female ? 0.142 : 0.150, 0.098, 0.102, -0.006], [1.06, female ? 0.108 : 0.135, 0.084, 0.084, -0.004]]);
    (function () {
      var nu = N(36), ys = rows([[0.848, 0.88, 4], [0.88, 1.06, N(12)]]);
      bd.grid('denim', nu, ys.length - 1, function (i, j) {
        var th = -PI + i / nu * TAU, y = ys[j], v = pk2(y), c = Math.cos(th), sn = Math.sin(th);
        var x = v[0] * hw * spow(sn, 0.9), z = v[3] + (c > 0 ? v[1] : v[2]) * spow(c, 0.9);
        if (c < 0) z += 0.012 * gauss(x, 0.012) * gauss(y - 0.915, 0.04) - 0.006 * gauss(Math.abs(x) - 0.065, 0.04) * gauss(y - 0.92, 0.035);
        var color = mix(mul(pants, 1 - 0.1 * gauss(x, 0.01) * smooth(1.0, 0.9, y)), pantsL, 0.25 * Math.max(0, c) * gauss(y - 0.93, 0.05));
        var leg = x > 0 ? LEG_L : LEG_R;
        return [x, y, z, color, [HIPS, leg, 0.6 * smooth(0.96, 0.87, y) * smooth(0.0, 0.07, Math.abs(x))], th * 0.13, y];
      }, true);
    })();
    function leg(s) {
      var LG = s > 0 ? LEG_L : LEG_R, KN = s > 0 ? KNEE_L : KNEE_R;
      var rk = female ? 0.98 : 1.06;
      // [y, x_центра, rx, вперёд, назад, z_центра]
      var lk = spline([[0.092, 0.103, 0.047, 0.052, 0.049, -0.014], [0.14, 0.103, 0.0465, 0.050, 0.047, -0.014], [0.24, 0.103, 0.047, 0.048, 0.049, -0.014],
        [0.36, 0.102, 0.054, 0.051, 0.064, -0.012], [0.45, 0.101, 0.052, 0.053, 0.054, -0.006], [0.505, 0.100, 0.0535, 0.062, 0.050, -0.004],
        [0.60, 0.099, 0.059, 0.062, 0.060, -0.003], [0.73, 0.097, 0.070, 0.070, 0.074, -0.003], [0.85, 0.092, female ? 0.084 : 0.078, 0.078, 0.092, -0.007],
        [0.93, female ? 0.090 : 0.084, female ? 0.082 : 0.076, 0.080, 0.096, -0.010], [0.99, 0.070, 0.056, 0.062, 0.068, -0.008]]);
      function surf(th, y, off) {
        var v = lk(y), c = Math.cos(th), sn = Math.sin(th);
        var taper = smooth(0.60, 0.90, y), k = lerp(rk, 1, taper);
        var fold = 0.0055 * Math.sin(y * 190 + 2.2 * Math.sin(th * 2 + s)) * gauss(y - 0.155, 0.045)
          + 0.0042 * Math.sin(y * 170 + 2 * sn) * gauss(y - 0.50, 0.04) * (c < 0 ? 1 : 0.4)
          + 0.0035 * Math.sin((y + sn * s * 0.05) * 150) * gauss(y - 0.83, 0.05) * Math.max(0, c)
          + 0.0014 * Math.sin(th * 5 + y * 23) * Math.sin(y * 71) + (off || 0);
        var rx = v[1] * k + fold, rz = (c > 0 ? v[2] : v[3]) * k + fold;
        return [s * v[0] + rx * sn, y, v[4] + rz * c];
      }
      function wAt(y) {
        if (y > 0.70) return [LG, HIPS, smooth(0.86, 0.99, y)];
        return [KN, LG, smooth(0.45, 0.56, y)];
      }
      var nu = N(28), ys = rows([[0.092, 0.20, N(14)], [0.20, 0.42, N(8)], [0.42, 0.60, N(16)], [0.60, 0.99, N(20)]]);
      bd.grid('denim', nu, ys.length - 1, function (i, j) {
        var th = -PI + i / nu * TAU, y = ys[j], p = surf(th, y);
        var color = mix(pants, pantsL, clamp((gauss(y - 0.70, 0.13) + 0.6 * gauss(y - 0.50, 0.05)) * Math.max(0, Math.cos(th)), 0, 1)); // потёртости
        color = mul(color, 1 - 0.08 * Math.max(0, -Math.sin(th) * s) * smooth(0.6, 0.9, y));
        color = mul(color, 1 + 0.12 * Math.sin(y * 190 + 2.2 * Math.sin(th * 2 + s)) * gauss(y - 0.155, 0.045));
        return [p[0], p[1], p[2], color, wAt(y), th * 0.07, y];
      }, true);
      // боковые швы (внутренний и наружный) и подгиб
      [PI / 2 * s, -PI / 2 * s].forEach(function (th) {
        bd.tube('denim', [0.93, 0.83, 0.70, 0.55, 0.45, 0.32, 0.20, 0.105].map(function (y) { return surf(th, y, 0.0006); }), 0.0022, 4, 26, pantsD, wAt);
      });
      [[0.098, 0.0035, pantsD], [0.116, 0.0010, stitch]].forEach(function (h) {
        var pts = [], k;
        for (k = -8; k <= 8; k++) pts.push(surf(k / 8 * PI, h[0], 0.0008));
        bd.tube('denim', pts, h[1], 4, 32, h[2], KN, [0, 1, 0], false, false);
      });
      // низ штанины изнутри
      bd.grid('denim', nu, 1, function (i, j) {
        var th = -PI + i / nu * TAU, p = surf(th, 0.093);
        return [j ? p[0] : s * 0.103, 0.093 + (j ? 0 : 0.03), j ? p[2] : -0.014, mul(pants, 0.2), KN];
      }, true);
      // задний карман
      var pocket = [[2.95, 0.955], [2.35, 0.955], [2.40, 0.885], [2.68, 0.858], [2.95, 0.885], [2.95, 0.955]];
      var pp = pocket.map(function (a) {
        var th = a[0] * s, v = pk2(a[1]), c = Math.cos(th), sn = Math.sin(th);
        var x = v[0] * hw * spow(sn, 0.9), z = v[3] + v[2] * spow(c, 0.9);
        return [x * 1.015, a[1], z - 0.004];
      });
      for (var q2 = 0; q2 < pp.length - 1; q2++) bd.tube('denim', [pp[q2], pp[q2 + 1]], 0.0021, 4, 2, stitch, HIPS);
      // передний карман
      bd.tube('denim', [surf(0.25 * s, 0.950, 0.004), surf(0.75 * s, 0.940, 0.003), surf(1.25 * s, 0.875, 0.002)], 0.0022, 4, 12, pantsD, wAt);
    }
    leg(1); leg(-1);

    /* ------------------------------------------------ обувь (кроссовки) ------------------------------------------------ */
    function shoe(s) {
      var F = s > 0 ? FOOT_L : FOOT_R, cx = s * 0.103, k = female ? 0.9 : 1;
      // [z, полуширина, высота_верха]
      var uk = spline([[-0.092, 0.006, 0.060], [-0.087, 0.029, 0.096], [-0.070, 0.043, 0.112], [-0.040, 0.049, 0.108], [-0.005, 0.049, 0.116],
        [0.030, 0.050, 0.098], [0.070, 0.053, 0.076], [0.110, 0.053, 0.064], [0.145, 0.049, 0.056], [0.172, 0.036, 0.047], [0.184, 0.008, 0.034]]);
      function zScale(z) { return (z * (female ? 0.93 : 1)); }
      function spring(z) { return 0.016 * smooth(0.09, 0.19, z); }         // подъём носка
      function upper(a, z, off) {
        var v = uk(z), sn = Math.sin(a), c = Math.cos(a), base = 0.030 + spring(z);
        var w = v[0] * k + (off || 0), h = v[1] + spring(z) * 0.5 + (off || 0);
        return [cx - w * spow(sn, 0.75), c > 0 ? base + (h - base) * spow(c, 0.8) : base + 0.006 * c, zScale(z)];
      }
      var nu = N(26), zs = rows([[-0.092, -0.07, 4], [-0.07, 0.15, N(22)], [0.15, 0.184, 6]]);
      var light = mix(shoes, offWhite, 0.22);
      bd.grid('leather', nu, zs.length - 1, function (i, j) {
        var a = -PI + i / nu * TAU, z = zs[j], p = upper(a, z);
        var color = shoes;
        if (z > 0.135) color = light;                                                   // мыс
        else if (z < -0.06) color = mul(shoes, 0.7);                                    // задник
        else if (Math.abs(Math.abs(a) - 1.15) < 0.2 && z > -0.04 && z < 0.09) color = light;   // боковая вставка
        if (Math.cos(a) > 0.88 && z > -0.02 && z < 0.10) color = mul(shoes, 0.5);       // язычок
        return [p[0], p[1], p[2], color, F, a * 0.05, z];
      }, true);
      // подошва
      var sole = offWhite, outsole = col(0x2a2b2e);
      var prof = [[0, -0.008, outsole], [0.0015, 0, outsole], [0.008, 0.0025, outsole], [0.0085, 0.0028, sole], [0.020, 0.0065, sole], [0.030, 0.0035, sole], [0.0325, -0.004, mul(sole, 0.7)]];
      var sn2 = N(34), sz = rows([[-0.096, -0.08, 4], [-0.08, 0.16, N(20)], [0.16, 0.19, 5]]);
      var sk = spline([[-0.096, 0.004, 0], [-0.089, 0.030, 0], [-0.070, 0.045, 0], [-0.030, 0.047, 0], [0.020, 0.045, 0], [0.080, 0.054, 0], [0.130, 0.053, 0], [0.165, 0.043, 0], [0.183, 0.027, 0], [0.190, 0.002, 0]]);
      [1, -1].forEach(function (side) {
        bd.grid('leather', prof.length - 1, sz.length - 1, function (i, j) {
          var pr = prof[i], z = sz[j], w = Math.max(0, sk(z)[0] * k + pr[1] * smooth(0.0, 0.02, sk(z)[0]));
          return [cx + side * w, pr[0] + spring(z), zScale(z), pr[2], F, z, pr[0] * 3];
        }, false, side < 0);
      });
      [[0, outsole, true], [0.0325, mul(sole, 0.7), false]].forEach(function (cap) {
        bd.grid('leather', 2, sz.length - 1, function (i, j) {
          var z = sz[j], w = sk(z)[0] * k - (cap[2] ? 0.008 : 0.004);
          return [cx + (i - 1) * Math.max(0, w), cap[0] + spring(z), zScale(z), cap[1], F, z, i * 0.04];
        }, false, !cap[2]);
      });
      // шнуровка
      var lace = mix(offWhite, shoes, 0.08), n;
      for (n = 0; n < 5; n++) {
        var z = 0.004 + n * 0.019;
        bd.tube('knit', [upper(-0.55, z, 0.002), upper(-0.2, z + 0.008, 0.004), upper(0.2, z + 0.010, 0.004), upper(0.55, z + 0.016, 0.002)], 0.0025, 5, 8, lace, F);
        bd.tube('knit', [upper(0.55, z, 0.002), upper(0.2, z + 0.008, 0.0035), upper(-0.2, z + 0.010, 0.0035), upper(-0.55, z + 0.016, 0.002)], 0.0025, 5, 8, lace, F);
      }
      [-1, 1].forEach(function (sd) {
        bd.tube('knit', [upper(0, 0.004, 0.003), upper(sd * 0.65, -0.006, 0.010), upper(sd * 1.15, 0.008, 0.006), upper(sd * 1.0, 0.030, 0.003)], 0.0022, 5, 14, lace, F);
      });
      // кант голенища
      var ring = [], r;
      for (r = 0; r <= 14; r++) { var a = r / 14 * TAU; ring.push([cx + 0.040 * k * Math.sin(a), 0.103 + 0.006 * Math.cos(a), zScale(-0.035 + 0.047 * Math.cos(a))]); }
      bd.tube('leather', ring, 0.006, 6, 28, mul(shoes, 0.55), F, [0, 1, 0], false, false);
    }
    shoe(1); shoe(-1);

    return assemble(bd, female);
  }

  /* ================== кости и меши ================== */
  function assemble(bd, female) {
    var group = new T.Group(), bones = [], world = [];
    function bone(i, parent, x, y, z) {
      var b = new T.Bone(), pw = parent == null ? [0, 0, 0] : world[parent];
      b.position.set(x - pw[0], y - pw[1], z - pw[2]);
      (parent == null ? group : bones[parent]).add(b);
      bones[i] = b; world[i] = [x, y, z];
      return b;
    }
    var ax = female ? 0.176 : 0.202, ex = female ? 0.203 : 0.229;
    bone(HIPS, null, 0, 0, 0);
    bone(TORSO, HIPS, 0, 1.12, 0);
    bone(HEAD, TORSO, 0, HY, -0.004);
    bone(ARM_L, TORSO, ax, 1.42, -0.014); bone(ELB_L, ARM_L, ex, 1.15, -0.014);
    bone(ARM_R, TORSO, -ax, 1.42, -0.014); bone(ELB_R, ARM_R, -ex, 1.15, -0.014);
    bone(LEG_L, HIPS, 0.094, 0.94, -0.006); bone(KNEE_L, LEG_L, 0.100, 0.505, -0.002); bone(FOOT_L, KNEE_L, 0.103, 0.095, -0.018);
    bone(LEG_R, HIPS, -0.094, 0.94, -0.006); bone(KNEE_R, LEG_R, -0.100, 0.505, -0.002); bone(FOOT_R, KNEE_R, -0.103, 0.095, -0.018);
    group.updateMatrixWorld(true);
    var skeleton = new T.Skeleton(bones), identity = new T.Matrix4();
    var casts = { skin: 1, knit: 1, denim: 1, hair: 1, leather: 1 };
    for (var key in bd.b) {
      var B = bd.b[key];
      var g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(B.p, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(B.n, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(B.u, 2));
      g.setAttribute('color', new T.Float32BufferAttribute(B.c, 3));
      g.setAttribute('skinIndex', new T.Uint16BufferAttribute(B.si, 4));
      g.setAttribute('skinWeight', new T.Float32BufferAttribute(B.sw, 4));
      g.setIndex(B.count > 65535 ? new T.Uint32BufferAttribute(B.i, 1) : new T.Uint16BufferAttribute(B.i, 1));
      // общая сфера с запасом на анимацию (для отсечения по камере)
      g.boundingSphere = new T.Sphere(new T.Vector3(0, 0.92, 0), 1.25);
      var mesh = new T.SkinnedMesh(g, material(key));
      mesh.name = key;
      mesh.castShadow = !!casts[key];
      group.add(mesh);
      mesh.bind(skeleton, identity);
    }
    if (female) group.scale.set(0.955, 0.955, 0.955);
    return {
      group: group, hips: bones[HIPS], torso: bones[TORSO], head: bones[HEAD],
      armL: bones[ARM_L], elbowL: bones[ELB_L], armR: bones[ARM_R], elbowR: bones[ELB_R],
      legL: bones[LEG_L], kneeL: bones[KNEE_L], footL: bones[FOOT_L],
      legR: bones[LEG_R], kneeR: bones[KNEE_R], footR: bones[FOOT_R]
    };
  }

  /* ================== анимация: походка и покой ================== */
  function anim(rig, phase, amt, t) {
    var tt = t || 0;
    var sn = Math.sin(phase), sw = sn * amt;
    var idle = 1 - amt;
    var br = Math.sin(tt * 1.9);
    var hipL = -sw * 0.52, hipR = sw * 0.52;
    // колено сгибается в фазе переноса ноги (когда она идёт вперёд)
    var cL = Math.max(0, Math.cos(phase - 0.1)), cR = Math.max(0, -Math.cos(phase - 0.1));
    var kL = (Math.pow(cL, 1.3) * 1.05 + 0.07) * amt + 0.025;
    var kR = (Math.pow(cR, 1.3) * 1.05 + 0.07) * amt + 0.025;
    rig.legL.rotation.x = hipL; rig.legR.rotation.x = hipR;
    rig.kneeL.rotation.x = kL; rig.kneeR.rotation.x = kR;
    // стопа остаётся почти параллельной земле, чуть толкается носком
    if (rig.footL) {
      rig.footL.rotation.x = -(hipL + kL) * 0.78 + Math.max(0, -sn) * 0.12 * amt;
      rig.footR.rotation.x = -(hipR + kR) * 0.78 + Math.max(0, sn) * 0.12 * amt;
    }
    // опорная нога стоит на земле: опускаем таз на «укорочение» ноги (отсюда естественное покачивание)
    if (rig.hips) {
      var aL = 0.94 - 0.435 * Math.cos(hipL) - 0.41 * Math.cos(hipL + kL);
      var aR = 0.94 - 0.435 * Math.cos(hipR) - 0.41 * Math.cos(hipR + kR);
      rig.hips.position.y = -(Math.min(aL, aR) - 0.095) * 0.9;
      rig.hips.position.x = Math.cos(phase - 0.1) * 0.012 * amt + Math.sin(tt * 0.55) * 0.006 * idle;
      rig.hips.rotation.y = -sw * 0.07;
    }
    rig.armL.rotation.x = sw * 0.46 + br * 0.018 * idle;
    rig.armR.rotation.x = -sw * 0.46 + br * 0.018 * idle;
    rig.armL.rotation.z = 0.075 + br * 0.010 * idle;
    rig.armR.rotation.z = -0.075 - br * 0.010 * idle;
    rig.elbowL.rotation.x = -(0.14 + 0.10 * amt + Math.max(0, -sw) * 0.55);
    rig.elbowR.rotation.x = -(0.14 + 0.10 * amt + Math.max(0, sw) * 0.55);
    rig.torso.rotation.x = 0.045 * amt + br * 0.005 * idle;
    rig.torso.rotation.y = sw * 0.12;
    rig.torso.rotation.z = Math.sin(tt * 0.7) * 0.010 * idle;
    rig.torso.position.y = 1.12 + br * 0.003 * idle;
    rig.head.rotation.x = br * 0.015 * idle - 0.02 * amt;
    rig.head.rotation.y = Math.sin(tt * 0.45) * 0.09 * idle - sw * 0.05;
  }

  var API = { build: build, anim: anim, quality: 1 };
  global.BlackUSAHuman = API;
})(typeof window !== 'undefined' ? window : globalThis);
