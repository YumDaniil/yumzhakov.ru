/* BlackUSA v2 — процедурные 3D-модели автомобилей (three.js, без внешних ассетов).
   Кузов — силуэт с настоящими колёсными арками (вырезы в контуре), стёкла, крыша, стойки,
   зеркала, ручки, швы дверей, бамперы/сплиттеры, решётка, фары, фонари, номер, выхлопы,
   спойлеры; колёса — шина с профилем (Lathe), диск со спицами, тормозной диск и суппорт.
   Детали одного материала сливаются в один меш (мало draw calls). */
(function (global) {
  'use strict';
  var T = global.THREE;

  /* ================= слияние геометрий ================= */
  function mergeGeos(list) {
    var i, g, total = 0, tmp = [];
    for (i = 0; i < list.length; i++) {
      g = list[i].index ? list[i].toNonIndexed() : list[i];
      tmp.push(g);
      total += g.attributes.position.count;
    }
    var P = new Float32Array(total * 3), N = new Float32Array(total * 3), U = new Float32Array(total * 2);
    var o = 0;
    for (i = 0; i < tmp.length; i++) {
      g = tmp[i];
      var gp = g.attributes.position, gn = g.attributes.normal, gu = g.attributes.uv;
      P.set(gp.array, o * 3);
      if (gn) N.set(gn.array, o * 3);
      if (gu) U.set(gu.array, o * 2);
      o += gp.count;
    }
    var out = new T.BufferGeometry();
    out.setAttribute('position', new T.BufferAttribute(P, 3));
    out.setAttribute('normal', new T.BufferAttribute(N, 3));
    out.setAttribute('uv', new T.BufferAttribute(U, 2));
    out.computeBoundingSphere();
    return out;
  }

  function Bucket() { this.parts = {}; }
  Bucket.prototype.add = function (key, geo, x, y, z, rx, ry, rz) {
    var q = new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0));
    var m = new T.Matrix4().compose(new T.Vector3(x || 0, y || 0, z || 0), q, new T.Vector3(1, 1, 1));
    geo.applyMatrix4(m);
    (this.parts[key] = this.parts[key] || []).push(geo);
  };
  Bucket.prototype.take = function (key) {
    var p = this.parts[key];
    if (!p || !p.length) return null;
    this.parts[key] = [];
    var merged = mergeGeos(p);
    for (var i = 0; i < p.length; i++) p[i].dispose();
    return merged;
  };

  /* ================= материалы (общие, помечены shared) ================= */
  var SHARED = {};
  function sharedMat(key, make) {
    if (!SHARED[key]) {
      var m = make();
      m.userData.shared = true;
      SHARED[key] = m;
    }
    return SHARED[key];
  }
  var _M = null;
  function mats() {
    if (_M) return _M;
    _M = {
      glass: sharedMat('glass', function () {
        return new T.MeshPhysicalMaterial({ color: 0x0a1016, roughness: 0.05, metalness: 0.85, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.3 });
      }),
      dark: sharedMat('dark', function () {
        return new T.MeshStandardMaterial({ color: 0x15171b, roughness: 0.62, metalness: 0.25 });
      }),
      well: sharedMat('well', function () {
        return new T.MeshStandardMaterial({ color: 0x0a0b0e, roughness: 0.95, metalness: 0.0, side: T.DoubleSide });
      }),
      chrome: sharedMat('chrome', function () {
        return new T.MeshStandardMaterial({ color: 0xd8dde3, roughness: 0.14, metalness: 1.0, envMapIntensity: 1.35 });
      }),
      steel: sharedMat('steel', function () {
        return new T.MeshStandardMaterial({ color: 0x80868d, roughness: 0.4, metalness: 0.9 });
      }),
      head: sharedMat('head', function () {
        return new T.MeshStandardMaterial({ color: 0xf6f9ff, emissive: 0xdfe9ff, emissiveIntensity: 0.7, roughness: 0.15, metalness: 0.3 });
      }),
      tire: sharedMat('tire', function () {
        return new T.MeshStandardMaterial({ color: 0x121317, roughness: 0.95, metalness: 0.0 });
      }),
      rimSilver: sharedMat('rimSilver', function () {
        return new T.MeshStandardMaterial({ color: 0xbcc2cb, roughness: 0.28, metalness: 0.95, envMapIntensity: 1.2 });
      }),
      rimDark: sharedMat('rimDark', function () {
        return new T.MeshStandardMaterial({ color: 0x363b42, roughness: 0.35, metalness: 0.9, envMapIntensity: 1.1 });
      }),
      rimBronze: sharedMat('rimBronze', function () {
        return new T.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.3, metalness: 0.95, envMapIntensity: 1.2 });
      }),
      caliper: sharedMat('caliper', function () {
        return new T.MeshStandardMaterial({ color: 0xd62a2a, roughness: 0.4, metalness: 0.4 });
      }),
      sunroof: sharedMat('sunroof', function () {
        return new T.MeshPhysicalMaterial({ color: 0x07090d, roughness: 0.18, metalness: 0.35, clearcoat: 0.9, clearcoatRoughness: 0.08, envMapIntensity: 0.9 });
      }),
      grille: sharedMat('grille', function () {
        var c = document.createElement('canvas'); c.width = c.height = 64;
        var g = c.getContext('2d');
        g.fillStyle = '#101216'; g.fillRect(0, 0, 64, 64);
        g.strokeStyle = '#3d434b'; g.lineWidth = 2;
        for (var k = -64; k < 128; k += 10) {
          g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 64, 64); g.stroke();
          g.beginPath(); g.moveTo(k + 64, 0); g.lineTo(k, 64); g.stroke();
        }
        var tex = new T.CanvasTexture(c); tex.encoding = T.sRGBEncoding;
        tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.set(3, 2);
        return new T.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.45 });
      }),
      plate: sharedMat('plate', function () {
        var c = document.createElement('canvas'); c.width = 256; c.height = 64;
        var g = c.getContext('2d');
        g.fillStyle = '#f4f4ee'; g.fillRect(0, 0, 256, 64);
        g.strokeStyle = '#111'; g.lineWidth = 6; g.strokeRect(4, 4, 248, 56);
        g.fillStyle = '#12233f'; g.fillRect(232, 10, 16, 44);
        g.fillStyle = '#111'; g.font = '800 38px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('B 777 US', 122, 34);
        var tex = new T.CanvasTexture(c); tex.encoding = T.sRGBEncoding; tex.anisotropy = 4;
        return new T.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.1 });
      })
    };
    return _M;
  }

  /* ================= силуэты кузовов =================
     body — контур от заднего низа вверх по корме, по крышке/капоту к переду и вниз к переднему низу;
     cabin — стёкла [ветровое основание, крыша-перед, крыша-зад, заднее стекло-низ];
     roof — крыша; pillars — пары индексов cabin (передняя и задняя стойки). */
  var SHAPES = {
    classic: {
      clr: 0.30, wf: 0.300, wr: -0.300, arch: [1.12, 0.06], tireW: 0.20,
      body: [[-0.500, 0.03], [-0.500, 0.26], [-0.494, 0.44], [-0.474, 0.55], [-0.430, 0.585], [-0.330, 0.595],
        [0.130, 0.605], [0.230, 0.560], [0.420, 0.505], [0.488, 0.455], [0.500, 0.28], [0.492, 0.03]],
      cabin: [[0.165, 0.600], [0.058, 0.975], [-0.262, 0.985], [-0.348, 0.600]],
      roof: [[0.072, 0.940], [0.032, 0.998], [-0.272, 0.998], [-0.298, 0.945]],
      pillars: [[0, 1], [2, 3]], classic: true
    },
    sedan: {
      clr: 0.29, wf: 0.302, wr: -0.304, arch: [1.09, 0.05], tireW: 0.24,
      body: [[-0.500, 0.03], [-0.500, 0.24], [-0.495, 0.42], [-0.472, 0.545], [-0.420, 0.590], [-0.310, 0.605],
        [0.150, 0.615], [0.250, 0.560], [0.420, 0.505], [0.488, 0.445], [0.500, 0.250], [0.492, 0.03]],
      cabin: [[0.155, 0.605], [0.045, 0.965], [-0.215, 0.978], [-0.330, 0.605]],
      roof: [[0.058, 0.935], [0.022, 0.998], [-0.232, 0.998], [-0.258, 0.935]],
      pillars: [[0, 1], [2, 3]], lip: true, sunroof: true, doorSeams: [0.095, -0.065, -0.250]
    },
    hatch: {
      clr: 0.30, wf: 0.300, wr: -0.303, arch: [1.09, 0.05], tireW: 0.21,
      body: [[-0.500, 0.03], [-0.500, 0.28], [-0.495, 0.48], [-0.470, 0.585], [-0.430, 0.620], [-0.380, 0.628],
        [0.160, 0.600], [0.250, 0.550], [0.420, 0.495], [0.488, 0.430], [0.500, 0.25], [0.492, 0.03]],
      cabin: [[0.162, 0.598], [0.050, 0.955], [-0.375, 0.972], [-0.478, 0.745], [-0.442, 0.612]],
      roof: [[0.062, 0.925], [0.028, 0.998], [-0.385, 0.998], [-0.412, 0.930]],
      pillars: [[0, 1], [2, 4]], lipRoof: true, doorSeams: [0.080, -0.095, -0.270]
    },
    coupe: {
      clr: 0.27, wf: 0.302, wr: -0.304, arch: [1.09, 0.05], tireW: 0.26,
      body: [[-0.500, 0.03], [-0.500, 0.28], [-0.495, 0.48], [-0.470, 0.590], [-0.410, 0.625], [-0.260, 0.640],
        [0.135, 0.600], [0.245, 0.545], [0.420, 0.480], [0.488, 0.405], [0.500, 0.235], [0.492, 0.03]],
      cabin: [[0.140, 0.598], [0.028, 0.952], [-0.145, 0.962], [-0.348, 0.638]],
      roof: [[0.042, 0.928], [0.008, 0.996], [-0.162, 0.996], [-0.188, 0.925]],
      pillars: [[0, 1], [2, 3]], lip: true, doorSeams: [0.090, -0.220], sport: 'coupe'
    },
    suv: {
      clr: 0.40, wf: 0.300, wr: -0.300, arch: [1.17, 0.06], tireW: 0.27,
      body: [[-0.500, 0.03], [-0.500, 0.25], [-0.495, 0.46], [-0.470, 0.575], [-0.425, 0.615], [-0.385, 0.620],
        [0.168, 0.600], [0.262, 0.545], [0.432, 0.500], [0.488, 0.420], [0.500, 0.26], [0.492, 0.03]],
      cabin: [[0.172, 0.598], [0.058, 0.952], [-0.402, 0.972], [-0.476, 0.780], [-0.456, 0.622]],
      roof: [[0.068, 0.925], [0.034, 0.998], [-0.414, 0.998], [-0.438, 0.930]],
      pillars: [[0, 1], [2, 4]], roofRails: true, lipRoof: true, sunroof: true, doorSeams: [0.085, -0.080, -0.265]
    },
    super: {
      clr: 0.205, wf: 0.300, wr: -0.312, arch: [1.09, 0.045], tireW: 0.30,
      body: [[-0.500, 0.04], [-0.500, 0.32], [-0.492, 0.52], [-0.460, 0.620], [-0.400, 0.655], [-0.300, 0.665],
        [0.040, 0.672], [0.170, 0.505], [0.350, 0.420], [0.462, 0.365], [0.498, 0.290], [0.500, 0.160], [0.490, 0.04]],
      cabin: [[0.040, 0.678], [-0.085, 0.925], [-0.245, 0.925], [-0.360, 0.678]],
      roof: [[-0.064, 0.892], [-0.094, 0.978], [-0.254, 0.978], [-0.276, 0.892]],
      pillars: [[0, 1], [2, 3]], sport: 'super', doorSeams: [0.075, -0.215],
      wing: { y: 0.80, z: -0.468, w: 0.86, d: 0.25 }
    },
    hyper: {
      clr: 0.195, wf: 0.300, wr: -0.318, arch: [1.085, 0.045], tireW: 0.31,
      body: [[-0.500, 0.04], [-0.500, 0.30], [-0.492, 0.50], [-0.462, 0.605], [-0.405, 0.645], [-0.310, 0.655],
        [0.030, 0.668], [0.160, 0.500], [0.345, 0.415], [0.458, 0.355], [0.498, 0.280], [0.500, 0.155], [0.490, 0.04]],
      cabin: [[0.034, 0.674], [-0.085, 0.915], [-0.240, 0.915], [-0.345, 0.674]],
      roof: [[-0.064, 0.882], [-0.094, 0.968], [-0.249, 0.968], [-0.271, 0.882]],
      pillars: [[0, 1], [2, 3]], sport: 'hyper', doorSeams: [0.070, -0.210],
      wing: { y: 0.86, z: -0.470, w: 0.96, d: 0.32 }
    }
  };

  /* ================= геометрии-помощники ================= */
  function box(w, h, d) { return new T.BoxGeometry(w, h, d); }
  function cyl(rt, rb, h, seg, open) { return new T.CylinderGeometry(rt, rb, h, seg || 12, 1, !!open); }

  /* сглаживание профиля (открытый / замкнутый сплайн) */
  function smoothOpen(pts, n) {
    var v = [], i;
    for (i = 0; i < pts.length; i++) v.push(new T.Vector3(pts[i][0], pts[i][1], 0));
    var curve = new T.CatmullRomCurve3(v, false, 'catmullrom', 0.5);
    var out = curve.getPoints(Math.max(n || 60, pts.length * 6));
    var r = [];
    for (i = 0; i < out.length; i++) r.push([out[i].x, out[i].y]);
    return r;
  }
  function smoothClosed(pts, n) {
    var v = [], i;
    for (i = 0; i < pts.length; i++) v.push(new T.Vector3(pts[i][0], pts[i][1], 0));
    var curve = new T.CatmullRomCurve3(v, true, 'catmullrom', 0.5);
    var out = curve.getPoints(Math.max(n || 30, pts.length * 8));
    var r = [];
    for (i = 0; i < out.length; i++) r.push([out[i].x, out[i].y]);
    return r;
  }

  /* контур кузова с вырезами арок (для ExtrudeGeometry) */
  function bodyShape(pts, L, clr, H, wfZ, wrZ, R, archR) {
    var ab = [], i;
    for (i = 0; i < pts.length; i++) ab.push([pts[i][0] * L, clr + pts[i][1] * (H - clr)]);
    ab = smoothOpen(ab, 72);
    for (i = 1; i < ab.length; i++) if (ab[i][1] < clr) ab[i][1] = clr;
    var sh = new T.Shape();
    for (i = 0; i < ab.length; i++) {
      if (i === 0) sh.moveTo(ab[i][0], ab[i][1]); else sh.lineTo(ab[i][0], ab[i][1]);
    }
    var dy = clr - R;
    var hc = Math.sqrt(Math.max(0.0001, archR * archR - dy * dy));
    var th0 = Math.atan2(dy, hc);
    sh.lineTo(wfZ + hc, clr);
    sh.absarc(wfZ, R, archR, th0, Math.PI - th0, false);
    sh.lineTo(wrZ + hc, clr);
    sh.absarc(wrZ, R, archR, th0, Math.PI - th0, false);
    sh.lineTo(pts[0][0] * L, clr + pts[0][1] * (H - clr));
    sh.closePath();
    return sh;
  }

  /* профиль (в долях L и H) -> геометрия, отцентрованная по X */
  function profGeo(pts, L, clr, H, width, bevel) {
    var ab = [], i;
    for (i = 0; i < pts.length; i++) ab.push([pts[i][0] * L, clr + pts[i][1] * (H - clr)]);
    ab = smoothClosed(ab, 34);
    var sh = new T.Shape();
    for (i = 0; i < ab.length; i++) {
      if (i === 0) sh.moveTo(ab[i][0], ab[i][1]); else sh.lineTo(ab[i][0], ab[i][1]);
    }
    sh.closePath();
    var b = bevel || 0;
    var geo = new T.ExtrudeGeometry(sh, {
      depth: Math.max(0.02, width - 2 * b), bevelEnabled: b > 0,
      bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 4, steps: 1
    });
    geo.rotateY(-Math.PI / 2);
    geo.computeBoundingBox();
    var bb = geo.boundingBox;
    geo.translate(-(bb.min.x + bb.max.x) / 2, 0, 0);
    return geo;
  }

  /* ================= колесо ================= */
  function buildWheel(spec, shape, rimKey, cls) {
    var R = spec.wheelR || 0.33, ww = shape.tireW, hw = ww / 2;
    var steer = new T.Group(), spin = new T.Group();
    steer.add(spin);
    var M = mats();

    // шина — тело вращения с профилем
    var prof = [
      new T.Vector2(R - 0.085, -hw), new T.Vector2(R - 0.03, -hw), new T.Vector2(R, -hw + 0.035),
      new T.Vector2(R, hw - 0.035), new T.Vector2(R - 0.03, hw), new T.Vector2(R - 0.085, hw)
    ];
    var tireGeo = new T.LatheGeometry(prof, 26);
    tireGeo.rotateZ(Math.PI / 2);
    var tireB = new Bucket();
    tireB.add('tire', tireGeo, 0, 0, 0);
    for (var tr = -1; tr <= 1; tr += 2) {   // бортики-протекторы по бокам шины
      var ringG = new T.TorusGeometry(R - 0.10, 0.02, 6, 24); ringG.rotateY(Math.PI / 2);
      tireB.add('tire', ringG, tr * (hw - 0.016), 0, 0);
    }
    var tire = new T.Mesh(tireB.take('tire'), M.tire);
    tire.castShadow = true;
    spin.add(tire);

    // диск: закраины, подложка, спицы, ступица, колпачок
    var b = new Bucket();
    var rR = R * 0.635;
    var lipG = new T.TorusGeometry(rR, 0.026, 6, 24); lipG.rotateY(Math.PI / 2);
    b.add('rim', lipG, hw - 0.045, 0, 0);
    var lipG2 = new T.TorusGeometry(rR, 0.026, 6, 24); lipG2.rotateY(Math.PI / 2);
    b.add('rim', lipG2, -(hw - 0.045), 0, 0);
    var back = cyl(rR * 0.94, rR * 0.94, 0.03, 18); back.rotateZ(Math.PI / 2);
    b.add('dark', back, hw - 0.115, 0, 0);
    var nSp = cls === 'high' ? 10 : 5;
    var spLen = rR * 0.84, spW = cls === 'high' ? 0.034 : 0.056;
    for (var i = 0; i < nSp; i++) {
      var sg = box(0.034, spLen, spW);
      sg.translate(0, spLen / 2 + rR * 0.08, 0);
      b.add('rim', sg, hw - 0.055, 0, 0, (i / nSp) * Math.PI * 2, 0, 0);
    }
    var hubG = cyl(rR * 0.27, rR * 0.31, 0.06, 14); hubG.rotateZ(Math.PI / 2);
    b.add('rim', hubG, hw - 0.05, 0, 0);
    var capG = cyl(rR * 0.12, rR * 0.15, 0.03, 12); capG.rotateZ(Math.PI / 2);
    b.add('chrome', capG, hw - 0.022, 0, 0);
    for (var lg = 0; lg < 5; lg++) {          // колёсные гайки
      var la = (lg / 5) * Math.PI * 2 + 0.3;
      var lugG = cyl(0.016, 0.016, 0.03, 6); lugG.rotateZ(Math.PI / 2);
      b.add('chrome', lugG, hw - 0.03, Math.cos(la) * rR * 0.2, Math.sin(la) * rR * 0.2);
    }

    var rimGeo = b.take('rim');
    if (rimGeo) { var rim = new T.Mesh(rimGeo, M[rimKey]); rim.castShadow = true; spin.add(rim); }
    var darkGeo = b.take('dark');
    if (darkGeo) spin.add(new T.Mesh(darkGeo, M.dark));
    var chGeo = b.take('chrome');
    if (chGeo) spin.add(new T.Mesh(chGeo, M.chrome));

    // тормозной диск + суппорт
    var db = new Bucket();
    var discG = cyl(R * 0.46, R * 0.46, 0.028, 18); discG.rotateZ(Math.PI / 2);
    db.add('steel', discG, hw - 0.145, 0, 0);
    var steelGeo = db.take('steel');
    if (steelGeo) spin.add(new T.Mesh(steelGeo, M.steel));
    if (cls === 'high') {
      var cb = new Bucket();
      cb.add('cal', box(0.055, R * 0.26, 0.15), hw - 0.14, R * 0.33, 0.02);
      var calGeo = cb.take('cal');
      if (calGeo) spin.add(new T.Mesh(calGeo, M.caliper));
    }

    steer.userData.spin = spin;
    return steer;
  }

  /* ================= сборка машины ================= */
  function buildCarModel(spec) {
    var type = SHAPES[spec.type] ? spec.type : 'sedan';
    var sh = SHAPES[type];
    var L = spec.L, W = spec.W, H = spec.H, R = spec.wheelR || 0.33;
    var clr = sh.clr, cls = spec.cls;
    var wfZ = sh.wf * L, wrZ = sh.wr * L;
    var BEV = 0.055;
    // радиус арки: шина + зазор (у внедорожников больше) + фаска; сверху ограничен линией борта
    var beltY = clr + sh.cabin[0][1] * (H - clr);
    var archGap = sh.sport ? 0.050 : (type === 'suv' ? 0.075 : 0.065);
    var archR = Math.min(R + archGap + BEV, beltY - R - 0.015);
    var g = new T.Group();
    var M = mats();
    var b = new Bucket();

    // стиль дисков
    var rimKey = 'rimSilver';
    if (cls === 'low') rimKey = 'rimDark';
    else if (cls === 'mid') rimKey = /BMW|Mercedes|Audi|Kia/i.test(spec.name) ? 'rimDark' : 'rimSilver';
    else if (cls === 'high') rimKey = /Jesko|Huayra/i.test(spec.name) ? 'rimBronze' : 'rimSilver';

    /* ---- кузов: силуэт с арками ---- */
    var bodyG = new T.ExtrudeGeometry(bodyShape(sh.body, L, clr, H, wfZ, wrZ, R, archR), {
      depth: W - 2 * BEV, bevelEnabled: true, bevelThickness: BEV, bevelSize: BEV, bevelSegments: 3, curveSegments: 12, steps: 1
    });
    bodyG.rotateY(-Math.PI / 2);
    bodyG.translate((W - 2 * BEV) / 2, 0, 0);
    b.add('paint', bodyG, 0, 0, 0);

    /* ---- стёкла, крыша, стойки ---- */
    b.add('glass', profGeo(sh.cabin, L, clr, H, W * 0.78, 0.035), 0, 0, 0);
    b.add('paint', profGeo(sh.roof, L, clr, H, W * 0.86, 0.045), 0, 0, 0);
    var roofTopY = clr + 0.998 * (H - clr) + 0.045;

    for (var pi = 0; pi < sh.pillars.length; pi++) {
      var pA = sh.cabin[sh.pillars[pi][0]], pB = sh.cabin[sh.pillars[pi][1]];
      var z0 = pA[0] * L, y0 = clr + pA[1] * (H - clr);
      var z1 = pB[0] * L, y1 = clr + pB[1] * (H - clr);
      var dzp = z1 - z0, dyp = y1 - y0;
      var lenP = Math.hypot(dzp, dyp) + 0.05;
      var angP = Math.atan2(dzp, dyp);
      for (var s = -1; s <= 1; s += 2) {
        b.add('paint', box(0.07, lenP, 0.055), s * W * 0.415, (y0 + y1) / 2, (z0 + z1) / 2, angP, 0, 0);
      }
    }

    // чёрная B-стойка у четырёхдверных (визуально делит боковое стекло)
    if (type === 'sedan' || type === 'hatch' || type === 'suv') {
      var zB = (sh.cabin[1][0] + sh.cabin[2][0]) * 0.5 * L;
      var yB1 = clr + (sh.roof[3][1] - 0.02) * (H - clr);
      for (var sb = -1; sb <= 1; sb += 2) {
        b.add('dark', box(0.05, yB1 - beltY, 0.052), sb * W * 0.414, (beltY + yB1) / 2, zB);
      }
    }

    if (sh.sunroof) {
      var srY = clr + 0.992 * (H - clr) + 0.043;
      b.add('sunroof', box(W * 0.40, 0.018, L * 0.16), 0, srY, (sh.roof[0][0] + sh.roof[3][0]) * 0.5 * L);
      b.add('dark', box(W * 0.44, 0.012, L * 0.18), 0, srY - 0.006, (sh.roof[0][0] + sh.roof[3][0]) * 0.5 * L);
    }
    if (sh.roofRails) {
      for (var sr = -1; sr <= 1; sr += 2) {
        b.add('chrome', box(0.045, 0.035, L * 0.38), sr * W * 0.37, roofTopY + 0.03, -0.19 * L);
      }
    }

    /* ---- хром-окантовка стёкол, дворники ---- */
    for (var s13 = -1; s13 <= 1; s13 += 2) {
      var zGA = sh.cabin[0][0] * L - 0.03, zGB = sh.cabin[sh.cabin.length - 1][0] * L + 0.03;
      b.add('chrome', box(0.022, 0.024, zGA - zGB), s13 * (W * 0.39 + 0.05), beltY + 0.008, (zGA + zGB) / 2);
    }
    if (!sh.sport) {
      var wsDz = (sh.cabin[1][0] - sh.cabin[0][0]) * L, wsDy = (sh.cabin[1][1] - sh.cabin[0][1]) * (H - clr);
      var wsLen = Math.hypot(wsDz, wsDy), wsAng = Math.atan2(wsDz, wsDy);
      var wsNz = wsDy / wsLen, wsNy = -wsDz / wsLen;
      for (var wip = 0; wip < 2; wip++) {
        var wt = 0.16 + wip * 0.15;
        b.add('dark', box(0.46, 0.016, 0.026), (wip === 0 ? -0.17 : 0.16) * W,
          beltY + wsDy * wt + wsNy * 0.028, sh.cabin[0][0] * L + wsDz * wt + wsNz * 0.028, wsAng, 0, 0.32);
      }
    }

    /* ---- зеркала ---- */
    var mz = sh.cabin[0][0] * L - L * 0.06, my = clr + sh.cabin[0][1] * (H - clr) + 0.075;
    for (var sm = -1; sm <= 1; sm += 2) {
      b.add('dark', box(0.07, 0.025, 0.03), sm * (W / 2 + 0.02), my - 0.01, mz);
      b.add('paint', box(0.16, 0.085, 0.10), sm * (W / 2 + 0.095), my + 0.015, mz);
      b.add('glass', box(0.10, 0.055, 0.012), sm * (W / 2 + 0.095), my + 0.015, mz - 0.056);
    }

    /* ---- швы дверей и ручки ---- */
    if (sh.doorSeams) {
      var beltY = clr + sh.cabin[0][1] * (H - clr);
      for (var ds = 0; ds < sh.doorSeams.length; ds++) {
        var zS = sh.doorSeams[ds] * L;
        for (var s2 = -1; s2 <= 1; s2 += 2) {
          b.add('dark', box(0.012, beltY - clr - 0.13, 0.012), s2 * (W / 2 + BEV - 0.004), (clr + 0.09 + beltY - 0.04) / 2, zS);
        }
      }
      var hz = [sh.doorSeams[0] * L + 0.36, (sh.doorSeams[1] || 0) * L + 0.36];
      var hy = beltY - 0.115 * (H - clr);
      var twoDoors = type === 'sedan' || type === 'hatch' || type === 'suv';
      for (var si = 0; si < (twoDoors ? 2 : 1); si++) for (var s3 = -1; s3 <= 1; s3 += 2) {
        b.add(cls === 'high' ? 'dark' : 'chrome', box(0.028, 0.032, 0.14), s3 * (W / 2 + BEV - 0.002), hy, hz[si]);
      }
    }

    /* ---- пороги / сплиттеры ---- */
    if (sh.sport) {
      var skZ0 = wrZ + archR + 0.05, skZ1 = wfZ - archR - 0.05;
      for (var s4 = -1; s4 <= 1; s4 += 2) {
        b.add('dark', box(0.075, 0.075, skZ1 - skZ0), s4 * (W / 2 + BEV - 0.03), clr - 0.005, (skZ0 + skZ1) / 2);
      }
      b.add('dark', box(W * 0.86, 0.035, 0.22), 0, clr - 0.01, L * 0.5 - 0.03);
      b.add('dark', box(W * 0.80, 0.05, 0.16), 0, clr + 0.02, -L * 0.5 + 0.03);
    } else {
      var skZ0b = wrZ + archR * 0.70, skZ1b = wfZ - archR * 0.70;
      b.add('dark', box(W * 0.95, 0.05, skZ1b - skZ0b), 0, clr + 0.015, (skZ0b + skZ1b) / 2);
    }

    /* ---- перед: решётка, фары ---- */
    var frontZ = L * 0.5 + BEV;
    var tailZ = -L * 0.5 - BEV;
    var noseTopY = clr + sh.body[sh.body.length - 4][1] * (H - clr);
    var grilleY = clr + (noseTopY - clr) * (sh.sport ? 0.42 : 0.52);

    if (sh.sport) {
      b.add('grille', box(W * 0.50, 0.085, 0.06), 0, grilleY - 0.055, frontZ - 0.012);
      b.add('dark', box(W * 0.15, 0.05, 0.05), 0, grilleY - 0.07, frontZ + 0.002);
      for (var s5 = -1; s5 <= 1; s5 += 2) {
        b.add('dark', box(W * 0.185, 0.062, 0.05), s5 * W * 0.345, grilleY + 0.075, frontZ - 0.03, 0, 0, s5 * 0.10);
        b.add('head', box(W * 0.17, 0.048, 0.07), s5 * W * 0.345, grilleY + 0.075, frontZ - 0.02, 0, 0, s5 * 0.10);
        b.add('head', box(W * 0.13, 0.02, 0.06), s5 * W * 0.35, grilleY + 0.034, frontZ - 0.012, 0, 0, s5 * 0.10);
      }
    } else if (sh.classic) {
      b.add('grille', box(W * 0.46, 0.15, 0.05), 0, grilleY, frontZ - 0.012);
      for (var sg2 = -1; sg2 <= 1; sg2 += 2) {
        b.add('chrome', box(W * 0.035, 0.155, 0.06), sg2 * W * 0.115, grilleY, frontZ - 0.008);
        b.add('chrome', box(W * 0.46, 0.022, 0.06), 0, grilleY + 0.08, frontZ - 0.008);
        b.add('head', box(W * 0.155, 0.10, 0.07), sg2 * W * 0.335, grilleY + 0.03, frontZ - 0.02);
      }
    } else {
      b.add('grille', box(W * 0.42, 0.10, 0.05), 0, grilleY + 0.01, frontZ - 0.012);
      b.add('chrome', box(W * 0.43, 0.022, 0.05), 0, grilleY + 0.068, frontZ - 0.01);
      b.add('dark', box(W * 0.60, 0.085, 0.05), 0, grilleY - 0.10, frontZ - 0.014);
      for (var s6 = -1; s6 <= 1; s6 += 2) {
        b.add('dark', box(W * 0.21, 0.095, 0.05), s6 * W * 0.325, grilleY + 0.085, frontZ - 0.032, 0, 0, s6 * 0.07);
        b.add('head', box(W * 0.19, 0.075, 0.07), s6 * W * 0.325, grilleY + 0.085, frontZ - 0.022, 0, 0, s6 * 0.07);
        b.add('head', box(W * 0.14, 0.02, 0.055), s6 * W * 0.325, grilleY + 0.038, frontZ - 0.014, 0, 0, s6 * 0.07);
      }
      b.add('chrome', box(W * 0.34, 0.012, 0.02), 0, grilleY + 0.03, frontZ + 0.016);
      b.add('chrome', box(W * 0.34, 0.012, 0.02), 0, grilleY - 0.005, frontZ + 0.016);
      var emG = cyl(0.042, 0.042, 0.02, 14); emG.rotateX(Math.PI / 2);
      b.add('chrome', emG, 0, grilleY + 0.012, frontZ + 0.03);
    }

    /* ---- зад: фонари, диффузор, выхлоп, номера ---- */
    var tailY = clr + sh.body[2][1] * (H - clr);
    if (sh.sport) {
      b.add('tail', box(W * 0.72, 0.032, 0.05), 0, tailY + 0.075, tailZ + 0.014);
      for (var s7 = -1; s7 <= 1; s7 += 2) {
        b.add('tail', box(W * 0.05, 0.11, 0.05), s7 * W * 0.365, tailY + 0.025, tailZ + 0.014);
      }
    } else {
      for (var s8 = -1; s8 <= 1; s8 += 2) {
        b.add('tail', box(W * 0.24, sh.classic ? 0.13 : 0.085, 0.07), s8 * W * 0.30, tailY + (sh.classic ? 0.0 : 0.035), tailZ + 0.02, 0, 0, s8 * (sh.classic ? 0 : 0.06));
        if (!sh.classic) b.add('head', box(W * 0.06, 0.03, 0.06), s8 * W * 0.168, tailY + 0.035, tailZ + 0.02, 0, 0, s8 * 0.06);
      }
      if (!sh.classic) {
        b.add('chrome', box(W * 0.11, 0.018, 0.03), 0, tailY + 0.058, tailZ + 0.012);
        var emG2 = cyl(0.045, 0.045, 0.02, 14); emG2.rotateX(Math.PI / 2);
        b.add('chrome', emG2, 0, tailY + 0.058, tailZ - 0.004);
      }
    }
    b.add('dark', box(W * 0.64, 0.075, 0.06), 0, clr + 0.035, tailZ + 0.018);

    // глушители
    var pipes = cls === 'high' ? [-0.20, 0.20] : [-0.22];
    for (var ex = 0; ex < pipes.length; ex++) {
      var exG = cyl(0.045, 0.045, 0.14, 10, true); exG.rotateX(Math.PI / 2);
      b.add('chrome', exG, pipes[ex] * W, clr + 0.03, tailZ + 0.012);
    }
    // номерные знаки
    b.add('plate', box(0.46, 0.11, 0.022), 0, sh.sport ? grilleY - 0.115 : grilleY - 0.15, frontZ + 0.006);
    b.add('plate', box(0.46, 0.11, 0.022), 0, tailY - 0.075, tailZ - 0.006, 0, Math.PI, 0);

    /* ---- хром-бамперы классики ---- */
    if (sh.classic) {
      var bmpY = clr + 0.185 * (H - clr);
      b.add('chrome', box(W * 0.99, 0.065, 0.13), 0, bmpY, frontZ + 0.015);
      b.add('chrome', box(W * 0.99, 0.065, 0.13), 0, bmpY, tailZ - 0.015);
    }

    /* ---- спойлеры ---- */
    if (sh.wing) {
      var wy = clr + sh.wing.y * (H - clr);
      var wz = sh.wing.z * L;
      var deckY = clr + sh.body[3][1] * (H - clr);
      b.add('dark', box(W * sh.wing.w, 0.04, sh.wing.d), 0, wy, wz, 0.10, 0, 0);
      var legH = Math.max(0.07, wy - deckY + 0.025);
      for (var sw = -1; sw <= 1; sw += 2) {
        b.add('dark', box(0.045, legH, 0.10), sw * W * 0.29, deckY + legH / 2 - 0.02, wz + 0.05);
        b.add('dark', box(0.03, 0.13, sh.wing.d * 1.06), sw * W * sh.wing.w * 0.5, wy + 0.035, wz, 0.10, 0, 0);
      }
      if (sh.sport === 'hyper') {
        b.add('paint', box(0.035, 0.16, L * 0.28), 0, clr + 0.70 * (H - clr), -0.375 * L);
      }
    } else if (sh.lip) {
      b.add('paint', box(W * 0.82, 0.035, 0.16), 0, clr + sh.body[4][1] * (H - clr) + 0.045, -L * 0.5 + 0.09, -0.16, 0, 0);
    } else if (sh.lipRoof) {
      b.add('paint', box(W * 0.74, 0.035, 0.17), 0, roofTopY - 0.005, sh.roof[3][0] * L - 0.055, 0.22, 0, 0);
    }

    /* ---- ободки колёсных арок ---- */
    var lipKey = (type === 'suv' || type === 'classic') ? 'dark' : 'paint';
    for (var al = 0; al < 2; al++) {
      var lz = al === 0 ? wfZ : wrZ;
      for (var sa = -1; sa <= 1; sa += 2) {
        var lipG = new T.TorusGeometry(archR - BEV + 0.004, 0.028, 6, 28, Math.PI);
        lipG.rotateY(Math.PI / 2);
        b.add(lipKey, lipG, sa * (W / 2 + BEV - 0.03), R, lz);
      }
    }

    /* ---- лючок бензобака ---- */
    var fcG = cyl(0.06, 0.06, 0.012, 14); fcG.rotateZ(Math.PI / 2);
    b.add('paint', fcG, -(W / 2 + BEV + 0.001), clr + 0.55 * (H - clr), -0.2 * L);

    /* ---- антенна-плавник на крыше ---- */
    if (!sh.sport && !sh.classic) {
      b.add('paint', box(0.05, 0.075, 0.2), 0, roofTopY + 0.03, sh.roof[2][0] * L + 0.16, -0.24, 0, 0);
    }

    /* ---- колёсные ниши (тёмные трубы, спрятаны внутри арок) ---- */
    var wellR = archR - BEV - 0.005;
    for (var wn = 0; wn < 2; wn++) {
      var well = cyl(wellR, wellR, W * 0.86, 24, true);
      well.rotateZ(Math.PI / 2);
      b.add('well', well, 0, R, wn === 0 ? wfZ : wrZ);
    }

    /* ---- боковые воздухозаборники суперкаров ---- */
    if (sh.sport) {
      for (var s9 = -1; s9 <= 1; s9 += 2) {
        b.add('dark', box(0.04, 0.085, 0.22), s9 * (W / 2 + BEV - 0.02), clr + 0.48 * (H - clr), -0.175 * L);
      }
    }

    /* ---- сшиваем «вёдра» ---- */
    var paintMat = new T.MeshPhysicalMaterial({
      color: new T.Color(spec.color || '#b0b4ba'), metalness: 0.58, roughness: 0.26,
      clearcoat: 1.0, clearcoatRoughness: 0.07, envMapIntensity: 1.25
    });
    paintMat.userData.own = true;   // своя на машину, но чистится вместе с моделью
    var tailMat = new T.MeshStandardMaterial({ color: 0x9a0f14, emissive: 0xff2020, emissiveIntensity: 0.55, roughness: 0.3 });
    tailMat.userData.own = true;
    var map = { paint: paintMat, glass: M.glass, dark: M.dark, chrome: M.chrome, head: M.head, tail: tailMat, plate: M.plate, well: M.well, grille: M.grille, sunroof: M.sunroof };
    for (var key in map) {
      var geo = b.take(key);
      if (!geo) continue;
      var mesh = new T.Mesh(geo, map[key]);
      mesh.castShadow = (key !== 'glass' && key !== 'plate');
      mesh.receiveShadow = true;
      g.add(mesh);
    }
    g.userData.tailMat = tailMat;
    g.userData.paintMat = paintMat;

    /* ---- колёса (спрятаны в арках, наружная грань чуть внутри борта) ---- */
    var tx = W / 2 + BEV - sh.tireW / 2 - 0.025;
    var wheels = [];
    var defs = [[tx, wfZ, true], [-tx, wfZ, true], [tx, wrZ, false], [-tx, wrZ, false]];
    for (var w = 0; w < 4; w++) {
      var wh = buildWheel(spec, sh, rimKey, cls);
      wh.position.set(defs[w][0], R, defs[w][1]);
      wh.userData.front = defs[w][2];
      g.add(wh);
      wheels.push(wh);
    }
    g.userData.wheels = wheels;
    g.userData.dims = { L: L, W: W, H: H, R: R, tx: tx, zf: wfZ, zr: wrZ };
    return g;
  }

  global.CarModelBuilder = { build: buildCarModel, SHAPES: SHAPES, mergeGeos: mergeGeos, sharedMat: sharedMat };
  global.MeshMerge = { merge: mergeGeos, Bucket: Bucket };
})(typeof window !== 'undefined' ? window : globalThis);
