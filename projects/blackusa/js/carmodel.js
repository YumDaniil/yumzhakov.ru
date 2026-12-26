/* BlackUSA — процедурные 3D-модели автомобилей (three.js, без внешних ассетов).
   Кузов — боковой силуэт, «выдавленный» по ширине с фаской; стёкла, крыша, колёса,
   фары, зеркала, спойлеры — из простых форм. Начало координат — на земле, «вперёд» = +Z. */
(function (global) {
  'use strict';
  var T = global.THREE;

  /* Силуэты: [z (доля длины, -0.5 корма … +0.5 нос), y (доля высоты, 0 земля … 1 крыша)] */
  var SHAPES = {
    classic: {
      clr: 0.27,
      body: [[-0.50, 0.13], [0.50, 0.13], [0.50, 0.50], [0.47, 0.56], [0.20, 0.60], [-0.26, 0.61], [-0.46, 0.58], [-0.50, 0.50]],
      cabin: [[0.21, 0.60], [0.10, 0.97], [-0.25, 0.97], [-0.34, 0.61]],
      roof: [[0.12, 0.93], [0.085, 1.0], [-0.27, 1.0], [-0.30, 0.93]],
      wf: 0.305, wr: -0.31
    },
    hatch: {
      clr: 0.28,
      body: [[-0.50, 0.14], [0.50, 0.14], [0.50, 0.40], [0.46, 0.48], [0.16, 0.58], [-0.40, 0.60], [-0.47, 0.56], [-0.50, 0.48]],
      cabin: [[0.17, 0.57], [0.07, 0.95], [-0.38, 0.97], [-0.49, 0.74], [-0.44, 0.59]],
      roof: [[0.09, 0.92], [0.05, 1.0], [-0.39, 1.0], [-0.42, 0.93]],
      wf: 0.30, wr: -0.305
    },
    sedan: {
      clr: 0.27,
      body: [[-0.50, 0.14], [0.50, 0.14], [0.50, 0.42], [0.46, 0.50], [0.14, 0.62], [-0.30, 0.64], [-0.46, 0.56], [-0.50, 0.46]],
      cabin: [[0.15, 0.61], [0.05, 0.97], [-0.22, 0.97], [-0.35, 0.63]],
      roof: [[0.07, 0.94], [0.03, 1.0], [-0.24, 1.0], [-0.27, 0.94]],
      wf: 0.30, wr: -0.305
    },
    coupe: {
      clr: 0.25,
      body: [[-0.50, 0.13], [0.50, 0.13], [0.50, 0.40], [0.45, 0.48], [0.14, 0.58], [-0.20, 0.62], [-0.44, 0.58], [-0.50, 0.50]],
      cabin: [[0.15, 0.57], [0.02, 0.95], [-0.14, 0.96], [-0.30, 0.61]],
      roof: [[0.04, 0.92], [0.0, 1.0], [-0.16, 1.0], [-0.19, 0.92]],
      wf: 0.30, wr: -0.305
    },
    suv: {
      clr: 0.38,
      body: [[-0.50, 0.14], [0.50, 0.14], [0.50, 0.42], [0.46, 0.50], [0.16, 0.58], [-0.46, 0.60], [-0.50, 0.55]],
      cabin: [[0.17, 0.57], [0.08, 0.94], [-0.42, 0.96], [-0.50, 0.74], [-0.45, 0.59]],
      roof: [[0.10, 0.92], [0.06, 1.0], [-0.43, 1.0], [-0.45, 0.93]],
      wf: 0.30, wr: -0.30
    },
    super: {
      clr: 0.21,
      body: [[-0.50, 0.14], [0.50, 0.14], [0.50, 0.34], [0.44, 0.42], [0.18, 0.50], [0.04, 0.58], [-0.28, 0.62], [-0.46, 0.52], [-0.50, 0.40]],
      cabin: [[0.05, 0.56], [-0.09, 0.93], [-0.26, 0.93], [-0.37, 0.60]],
      roof: [[-0.07, 0.90], [-0.10, 0.98], [-0.27, 0.98], [-0.29, 0.90]],
      wf: 0.30, wr: -0.315, spoiler: { y: 0.70, z: -0.485, w: 0.92, d: 0.26 }
    },
    hyper: {
      clr: 0.20,
      body: [[-0.50, 0.14], [0.50, 0.14], [0.50, 0.33], [0.42, 0.42], [0.16, 0.48], [0.02, 0.56], [-0.30, 0.60], [-0.48, 0.50], [-0.50, 0.36]],
      cabin: [[0.03, 0.54], [-0.09, 0.90], [-0.25, 0.90], [-0.34, 0.58]],
      roof: [[-0.07, 0.87], [-0.10, 0.95], [-0.26, 0.95], [-0.28, 0.87]],
      wf: 0.30, wr: -0.315, spoiler: { y: 0.76, z: -0.475, w: 0.96, d: 0.30 }
    }
  };

  function extrudeProfile(pts, L, clrY, H, depth, bevel, material, shapeOffsetZ) {
    var shape = new T.Shape();
    for (var i = 0; i < pts.length; i++) {
      var x = pts[i][0] * L + (shapeOffsetZ || 0);
      var y = clrY + pts[i][1] * (H - clrY);
      if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
    shape.closePath();
    var b = bevel || 0;
    var geo = new T.ExtrudeGeometry(shape, {
      depth: Math.max(0.01, depth - 2 * b), bevelEnabled: b > 0,
      bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 2, steps: 1
    });
    geo.rotateY(-Math.PI / 2);          // ось силуэта (x) -> вперёд (+Z), выдавливание -> по X
    geo.translate((depth - 2 * b) / 2, 0, 0);
    var mesh = new T.Mesh(geo, material);
    mesh.castShadow = true;
    return mesh;
  }

  function buildGlass(spec, sh, W, L, clr) {
    var mat = new T.MeshStandardMaterial({ color: 0x0d1218, roughness: 0.12, metalness: 0.85 });
    return extrudeProfile(sh.cabin, L, clr, spec.H, W * 0.80, 0.03, mat, 0);
  }
  function buildRoof(spec, sh, W, L, clr, bodyMat) {
    return extrudeProfile(sh.roof, L, clr, spec.H, W * 0.84, 0.03, bodyMat, 0);
  }

  function buildWheel(R, width, rimColor) {
    var steer = new T.Group();
    var spin = new T.Group();
    steer.add(spin);
    var tireMat = new T.MeshStandardMaterial({ color: 0x14151a, roughness: 0.92, metalness: 0.05 });
    var rimMat = new T.MeshStandardMaterial({ color: rimColor || 0xc4c9d0, roughness: 0.35, metalness: 0.85 });
    var tire = new T.Mesh(new T.CylinderGeometry(R, R, width, 18), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    spin.add(tire);
    var rim = new T.Mesh(new T.CylinderGeometry(R * 0.62, R * 0.62, width + 0.015, 12), rimMat);
    rim.rotation.z = Math.PI / 2;
    spin.add(rim);
    // спицы, чтобы вращение было видно
    for (var k = 0; k < 5; k++) {
      var sp = new T.Mesh(new T.BoxGeometry(width + 0.03, R * 1.1, 0.055), rimMat);
      sp.rotation.x = (k / 5) * Math.PI;
      spin.add(sp);
    }
    steer.userData.spin = spin;
    return steer;
  }

  function buildCarModel(spec) {
    var sh = SHAPES[spec.type] || SHAPES.sedan;
    var L = spec.L, W = spec.W, H = spec.H, R = spec.wheelR || 0.33;
    var clr = Math.max(sh.clr, R * 0.55);
    var g = new T.Group();

    var bodyColor = new T.Color(spec.color || '#b0b4ba');
    var bodyMat = new T.MeshStandardMaterial({ color: bodyColor, roughness: 0.38, metalness: 0.55 });
    var darkMat = new T.MeshStandardMaterial({ color: 0x15171b, roughness: 0.7, metalness: 0.2 });
    var lightMat = new T.MeshStandardMaterial({ color: 0xfff4d6, emissive: 0xfff1c9, emissiveIntensity: 0.8, roughness: 0.3 });
    var tailMat = new T.MeshStandardMaterial({ color: 0x8f1010, emissive: 0xff1a1a, emissiveIntensity: 0.5, roughness: 0.35 });

    // кузов и «юбка» (чтобы снизу не просвечивало)
    g.add(extrudeProfile(sh.body, L, clr, H, W, 0.06, bodyMat, 0));
    var belly = new T.Mesh(new T.BoxGeometry(W * 0.82, 0.10, L * 0.84), darkMat);
    belly.position.y = clr + 0.015;
    g.add(belly);
    g.add(buildGlass(spec, sh, W, L, clr));
    g.add(buildRoof(spec, sh, W, L, clr, bodyMat));

    // зеркала
    var mirrorZ = (sh.cabin[0][0] + sh.cabin[1][0]) * 0.5 * L;
    var mirrorY = clr + sh.cabin[0][1] * (H - clr) + 0.05;
    for (var s = -1; s <= 1; s += 2) {
      var mir = new T.Mesh(new T.BoxGeometry(0.16, 0.09, 0.10), bodyMat);
      mir.position.set(s * (W / 2 + 0.05), mirrorY, mirrorZ);
      g.add(mir);
    }

    // фары и фонари (чуть выступают из скруглённого кузова, иначе их не видно)
    var headY = clr + 0.45 * (H - clr);
    var headZ = L * 0.5 + 0.04;
    for (var s2 = -1; s2 <= 1; s2 += 2) {
      var hl = new T.Mesh(new T.BoxGeometry(W * 0.20, 0.10, 0.06), lightMat);
      hl.position.set(s2 * W * 0.31, headY, headZ);
      g.add(hl);
      var tl = new T.Mesh(new T.BoxGeometry(W * 0.23, 0.10, 0.06), tailMat);
      tl.position.set(s2 * W * 0.29, headY + 0.03, -headZ);
      g.add(tl);
    }

    // решётка радиатора и номерной знак
    var grille = new T.Mesh(new T.BoxGeometry(W * 0.36, 0.11, 0.05), darkMat);
    grille.position.set(0, headY - 0.11, L * 0.5 + 0.045);
    g.add(grille);
    var plate = new T.Mesh(new T.BoxGeometry(0.46, 0.12, 0.03),
      new T.MeshStandardMaterial({ color: 0xe8e8e4, roughness: 0.6 }));
    plate.position.set(0, headY - 0.13, -(L * 0.5 + 0.05));
    g.add(plate);

    // спойлер
    if (sh.spoiler) {
      var sp = sh.spoiler;
      var wing = new T.Mesh(new T.BoxGeometry(W * sp.w, 0.045, sp.d), darkMat);
      wing.position.set(0, clr + sp.y * (H - clr), sp.z * L);
      g.add(wing);
      for (var s3 = -1; s3 <= 1; s3 += 2) {
        var leg = new T.Mesh(new T.BoxGeometry(0.05, sp.y * (H - clr) * 0.55, 0.12), darkMat);
        leg.position.set(s3 * W * 0.30, clr + sp.y * (H - clr) * 0.72, sp.z * L);
        g.add(leg);
      }
    }

    // колёса (широкая колея: шины чуть выступают из кузова — так их видно сзади и сбоку)
    var tx = W / 2 - 0.02;
    var ww = spec.type === 'suv' ? 0.28 : (spec.type === 'super' || spec.type === 'hyper' ? 0.32 : 0.25);
    var rimColor = (spec.cls === 'high') ? 0xd9dde2 : (spec.cls === 'mid' ? 0xb7bcc4 : 0x9aa0a8);
    var wheels = [];
    var defs = [
      { x: tx, z: sh.wf * L, front: true, i: 0 },
      { x: -tx, z: sh.wf * L, front: true, i: 1 },
      { x: tx, z: sh.wr * L, front: false, i: 2 },
      { x: -tx, z: sh.wr * L, front: false, i: 3 }
    ];
    for (var w = 0; w < 4; w++) {
      var d = defs[w];
      var wh = buildWheel(R, ww, rimColor);
      wh.position.set(d.x, R, d.z);
      wh.userData.front = d.front;
      g.add(wh);
      wheels.push(wh);
      // колёсная арка — тёмное кольцо-«расширитель» вокруг колеса (как на тюнингованных машинах)
      var flare = new T.Mesh(new T.CylinderGeometry(R * 1.14, R * 1.14, 0.20, 16), darkMat);
      flare.rotation.z = Math.PI / 2;
      flare.position.set(Math.sign(d.x) * (W / 2 + 0.005), R * 1.02, d.z);
      flare.castShadow = true;
      g.add(flare);
    }

    g.userData.wheels = wheels;
    g.userData.tailMat = tailMat;
    g.userData.dims = { L: L, W: W, H: H, R: R, tx: tx, zf: sh.wf * L, zr: sh.wr * L };
    return g;
  }

  global.CarModelBuilder = { build: buildCarModel, SHAPES: SHAPES };
})(typeof window !== 'undefined' ? window : globalThis);
