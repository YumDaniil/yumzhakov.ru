/* BlackUSA — мир: город 4×4 квартала с кольцевой дорогой, парк, набережная-озеро,
   холмы за городом, серпантин на вершину. Экспортирует геометрию для физики и мини-карты. */
(function (global) {
  'use strict';
  var T = global.THREE;

  var RING = 240;          // центр кольцевой дороги (полуразмер)
  var RING_W = 20;
  var STREETS = [-120, 0, 120];
  var STREET_W = 14;
  var BLOCK_EDGES = [[-230, -127], [-113, -7], [7, 113], [127, 230]];
  var SIDEWALK_H = 0.14;
  var WATER_Y = -1.6;
  var LAKE = { x: 520, z: 520, r: 190 };
  var PEAK = { x: -560, z: -520 };
  var WORLD_HALF = 800;

  var KIND = [
    ['park', 'towers', 'towers', 'res5'],
    ['res5', 'downtownA', 'downtownB', 'mall'],
    ['res9', 'downtownC', 'downtownD', 'res5'],
    ['industrial', 'shops', 'shops', 'hospital']
  ];

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function smoothstep(a, b, t) { t = clamp((t - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function bump(x, z, cx, cz, R, H, pw) {
    var d = Math.hypot(x - cx, z - cz) / R;
    return H * Math.exp(-Math.pow(d, pw || 2.4));
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------------- рельеф ---------------- */
  function terrainHeight(x, z) {
    var ax = Math.abs(x), az = Math.abs(z);
    if (ax <= 320 && az <= 320) return 0;
    var dx = Math.max(0, ax - 320), dz = Math.max(0, az - 320);
    var k = smoothstep(0, 110, Math.hypot(dx, dz));
    var h = 0;
    h += bump(x, z, PEAK.x, PEAK.z, 250, 36, 3.0);   // северо-западная гора (с серпантином)
    h += bump(x, z, 500, -500, 220, 18, 2.4);        // северо-восточные холмы
    h += bump(x, z, -520, 520, 210, 14, 2.4);        // юго-западные холмы
    h -= bump(x, z, LAKE.x, LAKE.z, LAKE.r, 7.2, 4.0);// озёрная чаша на юго-востоке
    h += 0.6 * Math.sin(x * 0.009) * Math.cos(z * 0.011);
    return h * k;
  }

  var _blockRects = null;
  function blockRects() {
    if (_blockRects) return _blockRects;
    _blockRects = [];
    for (var iz = 0; iz < 4; iz++) for (var ix = 0; ix < 4; ix++) {
      _blockRects.push({ ix: ix, iz: iz, kind: KIND[iz][ix], x0: BLOCK_EDGES[ix][0], x1: BLOCK_EDGES[ix][1], z0: BLOCK_EDGES[iz][0], z1: BLOCK_EDGES[iz][1] });
    }
    return _blockRects;
  }

  function groundHeight(x, z) {
    var h = terrainHeight(x, z);
    if (x >= -230 && x <= 230 && z >= -230 && z <= 230) {
      var br = blockRects();
      for (var i = 0; i < br.length; i++) {
        var b = br[i];
        if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) { if (SIDEWALK_H > h) h = SIDEWALK_H; break; }
      }
    }
    return h;
  }

  /* ---------------- текстуры окон ---------------- */
  function makeCanvas(size) { var c = document.createElement('canvas'); c.width = c.height = size; return c; }
  function windowTexture(style) {
    var c = makeCanvas(256), g = c.getContext('2d');
    if (style === 'office') {
      g.fillStyle = '#e3e3e3'; g.fillRect(0, 0, 256, 256);
      for (var fy = 0; fy < 4; fy++) {
        var y0 = fy * 64 + 14;
        g.fillStyle = '#5a626c'; g.fillRect(0, y0, 256, 36);
        for (var i = 0; i < 4; i++) {
          g.fillStyle = (i + fy) % 3 === 0 ? '#6d7682' : '#525a65';
          g.fillRect(i * 64 + 3, y0 + 2, 58, 32);
        }
        g.fillStyle = '#b9bdc2'; g.fillRect(0, y0 + 36, 256, 4);
      }
    } else if (style === 'res') {
      g.fillStyle = '#e6e6e6'; g.fillRect(0, 0, 256, 256);
      for (var ry = 0; ry < 2; ry++) for (var rx = 0; rx < 2; rx++) {
        var wx = rx * 128 + 34, wy = ry * 128 + 40;
        g.fillStyle = '#8d949c'; g.fillRect(wx - 3, wy - 3, 66, 52);
        g.fillStyle = '#59616b'; g.fillRect(wx, wy, 60, 46);
        g.fillStyle = '#7a838d'; g.fillRect(wx + 28, wy, 4, 46);
      }
    } else if (style === 'mall') {
      g.fillStyle = '#e2e2e2'; g.fillRect(0, 0, 256, 256);
      g.fillStyle = '#5d6772'; g.fillRect(0, 70, 256, 116);
      for (var k = 0; k < 4; k++) { g.fillStyle = '#cfd3d8'; g.fillRect(k * 64, 70, 6, 116); }
      g.fillStyle = '#c0c4c9'; g.fillRect(0, 66, 256, 5); g.fillRect(0, 186, 256, 5);
    } else { // ind — ребристый ангар
      g.fillStyle = '#e0e0e0'; g.fillRect(0, 0, 256, 256);
      for (var s = 0; s < 16; s++) { g.fillStyle = s % 2 ? '#d0d0d0' : '#e8e8e8'; g.fillRect(s * 16, 0, 16, 256); }
      g.fillStyle = '#9aa0a8'; g.fillRect(0, 180, 256, 6);
    }
    var tex = new T.CanvasTexture(c);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.encoding = T.sRGBEncoding;
    tex.anisotropy = 4;
    return tex;
  }

  function scaleBoxUV(geo, w, d, h, tileW, tileH) {
    var uv = geo.attributes.uv;
    for (var i = 0; i < 24; i++) {
      var face = Math.floor(i / 4); // 0 px,1 nx,2 py,3 ny,4 pz,5 nz
      var u = uv.getX(i), v = uv.getY(i);
      if (face === 0 || face === 1) uv.setXY(i, u * (d / tileW), v * (h / tileH));
      else if (face === 4 || face === 5) uv.setXY(i, u * (w / tileW), v * (h / tileH));
      else uv.setXY(i, u, v);
    }
    uv.needsUpdate = true;
  }

  /* ---------------- описания застройки (относительно центра квартала, размер блока ~105) ---------------- */
  var PLANS = {
    towers: { style: 'res', b: [
      { x: -20, z: -18, w: 24, d: 24, h: 34 }, { x: 16, z: -14, w: 24, d: 24, h: 30 }, { x: -12, z: 24, w: 44, d: 18, h: 9 }
    ] },
    res5: { style: 'res', b: [
      { x: 0, z: -28, w: 74, d: 14, h: 16 }, { x: 0, z: 0, w: 74, d: 14, h: 16 }, { x: -6, z: 26, w: 60, d: 14, h: 14 }
    ] },
    res9: { style: 'res', b: [
      { x: 0, z: -22, w: 78, d: 20, h: 29 }, { x: 0, z: 20, w: 78, d: 20, h: 29 }
    ] },
    park: { style: 'res', b: [] },
    downtownA: { style: 'office', b: [
      { x: -14, z: -10, w: 26, d: 26, h: 96 }, { x: 26, z: 22, w: 28, d: 24, h: 48 }, { x: 28, z: -24, w: 24, d: 22, h: 60 }
    ] },
    downtownB: { style: 'office', b: [
      { x: -18, z: -16, w: 32, d: 26, h: 64 }, { x: 20, z: -18, w: 26, d: 24, h: 78 }, { x: 0, z: 22, w: 44, d: 20, h: 44 }
    ] },
    downtownC: { style: 'office', b: [
      { x: -10, z: -8, w: 28, d: 28, h: 112, spire: true }, { x: 24, z: 28, w: 34, d: 20, h: 14 }, { x: -28, z: 26, w: 24, d: 22, h: 22 }
    ] },
    downtownD: { style: 'office', b: [
      { x: -16, z: -14, w: 30, d: 24, h: 68 }, { x: 22, z: 16, w: 28, d: 24, h: 54 }, { x: -18, z: 24, w: 32, d: 18, h: 10 }
    ] },
    mall: { style: 'mall', b: [
      { x: 0, z: -16, w: 78, d: 44, h: 13 }
    ], parking: { x: 0, z: 26, w: 82, d: 32 } },
    industrial: { style: 'ind', b: [
      { x: -18, z: -12, w: 52, d: 36, h: 9 }, { x: 24, z: -14, w: 30, d: 30, h: 11 }, { x: 0, z: 30, w: 60, d: 14, h: 7 }
    ], parking: { x: -22, z: 14, w: 40, d: 14 } },
    shops: { style: 'mall', b: [
      { x: -26, z: -14, w: 26, d: 22, h: 8 }, { x: 4, z: -14, w: 26, d: 22, h: 10 }, { x: 32, z: -14, w: 20, d: 22, h: 7 }, { x: -20, z: 24, w: 36, d: 18, h: 8 }
    ] },
    hospital: { style: 'mall', b: [
      { x: -12, z: -12, w: 52, d: 30, h: 22 }, { x: 28, z: 26, w: 26, d: 26, h: 12 }
    ] }
  };
  var COLORS = ['#9aa0a8', '#a8afb7', '#8e959e', '#b3ab9d', '#828a94', '#a09a91'];
  var TOWER_COLORS = ['#6f8db0', '#6584a8', '#7b98bb', '#7190b2', '#5f7ea2'];
  var ROOF_COLORS = ['#4a5058', '#565c64', '#40464d'];

  /* ---------------- сборка мира ---------------- */
  function build(scene) {
    var rnd = mulberry32(20261226);
    var world = {
      colliders: [], circles: [], buildings: [], blocks: [], parks: [], roads: [],
      trees: [], parkingSpots: [], water: { x: LAKE.x, z: LAKE.z, r: LAKE.r, visualR: 211, y: WATER_Y },
      bounds: WORLD_HALF, peak: { x: PEAK.x, z: PEAK.z, y: terrainHeight(PEAK.x, PEAK.z) },
      start: { x: 0, z: 46, yaw: 0 },
      groundHeight: groundHeight, terrainHeight: terrainHeight
    };

    var tex = { office: windowTexture('office'), res: windowTexture('res'), mall: windowTexture('mall'), ind: windowTexture('ind') };

    /* ---- рельеф ---- */
    var SIZE = 1700, SEG = 220;
    var tGeo = new T.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    tGeo.rotateX(-Math.PI / 2);
    var pos = tGeo.attributes.position;
    var colors = new Float32Array(pos.count * 3);
    for (var i = 0; i < pos.count; i++) {
      var vx = pos.getX(i), vz = pos.getZ(i);
      var h = terrainHeight(vx, vz);
      pos.setY(i, h);
      var r = 0.33, g = 0.45, b = 0.25;                    // трава
      var n = 0.5 + 0.5 * Math.sin(vx * 0.05 + Math.cos(vz * 0.04) * 2.1);
      r += n * 0.05; g += n * 0.06; b += n * 0.02;
      if (h > 16) { var t = clamp((h - 16) / 14, 0, 1); r = r * (1 - t) + 0.44 * t; g = g * (1 - t) + 0.45 * t; b = b * (1 - t) + 0.37 * t; }
      var dl = Math.hypot(vx - LAKE.x, vz - LAKE.z);
      if (dl < LAKE.r + 110 && h < 0.5 && h > WATER_Y - 1.0) { // песок у воды
        var ts = clamp(1 - Math.abs(h - (WATER_Y + 1.1)) / 1.2, 0, 1);
        r = r * (1 - ts) + 0.80 * ts; g = g * (1 - ts) + 0.73 * ts; b = b * (1 - ts) + 0.55 * ts;
      }
      if (h < WATER_Y - 0.4) { r = 0.16; g = 0.27; b = 0.33; }
      // в линейное пространство (three.js ждёт линейные значения вершинных цветов)
      colors[i * 3] = Math.pow(r, 2.2); colors[i * 3 + 1] = Math.pow(g, 2.2); colors[i * 3 + 2] = Math.pow(b, 2.2);
    }
    tGeo.setAttribute('color', new T.BufferAttribute(colors, 3));
    tGeo.computeVertexNormals();
    var terrain = new T.Mesh(tGeo, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }));
    terrain.receiveShadow = true;
    scene.add(terrain);

    /* ---- озеро ---- */
    var water = new T.Mesh(new T.CircleGeometry(211, 64), new T.MeshStandardMaterial({ color: 0x3d84bf, roughness: 0.12, metalness: 0.55 }));
    water.rotation.x = -Math.PI / 2;
    water.position.set(LAKE.x, WATER_Y, LAKE.z);
    scene.add(water);

    /* ---- дороги ---- */
    var roadMat = new T.MeshStandardMaterial({ color: 0x34383d, roughness: 0.96, metalness: 0.0 });
    function roadPlane(x0, x1, z0, z1, y, mat) {
      var m = new T.Mesh(new T.PlaneGeometry(x1 - x0, z1 - z0), mat || roadMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
      m.receiveShadow = true;
      scene.add(m);
      return m;
    }
    // кольцевая (4 полосы)
    var HW = RING_W / 2, HI = RING - HW; // 230
    roadPlane(-RING - HW, RING + HW, HI, RING + HW, 0.04);      // юг (+z)
    roadPlane(-RING - HW, RING + HW, -RING - HW, -HI, 0.04);    // север
    roadPlane(HI, RING + HW, -HI, HI, 0.04);                     // восток
    roadPlane(-RING - HW, -HI, -HI, HI, 0.04);                   // запад
    world.roads.push({ x0: -RING - HW, x1: RING + HW, z0: HI, z1: RING + HW, kind: 'ring' });
    world.roads.push({ x0: -RING - HW, x1: RING + HW, z0: -RING - HW, z1: -HI, kind: 'ring' });
    world.roads.push({ x0: HI, x1: RING + HW, z0: -HI, z1: HI, kind: 'ring' });
    world.roads.push({ x0: -RING - HW, x1: -HI, z0: -HI, z1: HI, kind: 'ring' });
    // внутренние улицы
    for (var si = 0; si < 3; si++) {
      var sx = STREETS[si];
      roadPlane(sx - STREET_W / 2, sx + STREET_W / 2, -HI, HI, 0.045);
      world.roads.push({ x0: sx - STREET_W / 2, x1: sx + STREET_W / 2, z0: -HI, z1: HI, kind: 'street' });
      roadPlane(-HI, HI, sx - STREET_W / 2, sx + STREET_W / 2, 0.045);
      world.roads.push({ x0: -HI, x1: HI, z0: sx - STREET_W / 2, z1: sx + STREET_W / 2, kind: 'street' });
    }

    /* ---- разметка ---- */
    var dashList = [];
    for (var s2 = 0; s2 < 3; s2++) {
      var c = STREETS[s2];
      for (var p = -222; p <= 222; p += 7) {
        var skip = false;
        for (var k2 = 0; k2 < 3; k2++) if (Math.abs(p - STREETS[k2]) < 10) skip = true;
        if (skip) continue;
        dashList.push({ x: c, z: p, rot: 0 });
        dashList.push({ x: p, z: c, rot: Math.PI / 2 });
      }
    }
    for (var side = 0; side < 4; side++) {
      for (var off = -5; off <= 5; off += 10) {
        for (var q = -212; q <= 212; q += 7) {
          if (side === 0) dashList.push({ x: RING + off, z: q, rot: 0 });
          else if (side === 1) dashList.push({ x: -RING + off, z: q, rot: 0 });
          else if (side === 2) dashList.push({ x: q, z: RING + off, rot: Math.PI / 2 });
          else dashList.push({ x: q, z: -RING - off, rot: Math.PI / 2 });
        }
      }
    }
    var dashGeo = new T.PlaneGeometry(0.17, 2.7); dashGeo.rotateX(-Math.PI / 2);
    var dashMat = new T.MeshStandardMaterial({ color: 0xd9dce0, roughness: 0.85 });
    var dashes = new T.InstancedMesh(dashGeo, dashMat, dashList.length);
    var dummy = new T.Object3D();
    for (var di = 0; di < dashList.length; di++) {
      var dd = dashList[di];
      dummy.position.set(dd.x, 0.06, dd.z);
      dummy.rotation.set(0, dd.rot, 0);
      dummy.updateMatrix();
      dashes.setMatrixAt(di, dummy.matrix);
    }
    dashes.instanceMatrix.needsUpdate = true;
    scene.add(dashes);

    // двойная жёлтая осевая на кольцевой
    var yellow = new T.MeshStandardMaterial({ color: 0xd8b73c, roughness: 0.85 });
    for (var yl = 0; yl < 4; yl++) {
      for (var o2 = -1; o2 <= 1; o2 += 2) {
        var bar;
        if (yl < 2) bar = new T.Mesh(new T.BoxGeometry(RING * 2, 0.02, 0.16), yellow);
        else bar = new T.Mesh(new T.BoxGeometry(0.16, 0.02, RING * 2), yellow);
        bar.position.set(
          yl === 0 ? 0 : (yl === 1 ? 0 : (yl === 2 ? RING + o2 * 0.3 : -RING - o2 * 0.3)),
          0.062,
          yl === 0 ? RING + o2 * 0.3 : (yl === 1 ? -RING - o2 * 0.3 : 0)
        );
        scene.add(bar);
      }
    }

    /* ---- кварталы: тротуары, парковки, здания ---- */
    var walkMat = new T.MeshStandardMaterial({ color: 0x7b8189, roughness: 0.97 });
    var grassMat = new T.MeshStandardMaterial({ color: 0x4e7a3d, roughness: 1 });
    var asphaltMat = new T.MeshStandardMaterial({ color: 0x3d4147, roughness: 0.96 });
    var pondMat = new T.MeshStandardMaterial({ color: 0x2f6f9e, roughness: 0.2, metalness: 0.4 });
    var roofMats = ROOF_COLORS.map(function (c) { return new T.MeshStandardMaterial({ color: c, roughness: 0.95 }); });

    var blocks = blockRects();
    for (var bi = 0; bi < blocks.length; bi++) {
      var blk = blocks[bi];
      var bw = blk.x1 - blk.x0, bd = blk.z1 - blk.z0;
      var bcx = (blk.x0 + blk.x1) / 2, bcz = (blk.z0 + blk.z1) / 2;
      world.blocks.push({ x0: blk.x0, x1: blk.x1, z0: blk.z0, z1: blk.z1, kind: blk.kind });

      var slab = new T.Mesh(new T.BoxGeometry(bw, SIDEWALK_H, bd), walkMat);
      slab.position.set(bcx, SIDEWALK_H / 2, bcz);
      slab.receiveShadow = true;
      scene.add(slab);

      var plan = PLANS[blk.kind];
      if (blk.kind === 'park') {
        world.parks.push({ x0: blk.x0, x1: blk.x1, z0: blk.z0, z1: blk.z1, kind: 'park' });
        var lawn = roadPlane(blk.x0 + 5, blk.x1 - 5, blk.z0 + 5, blk.z1 - 5, SIDEWALK_H + 0.012, grassMat);
        lawn.receiveShadow = true;
        // пруд в парке
        var pond = new T.Mesh(new T.CircleGeometry(11, 32), pondMat);
        pond.rotation.x = -Math.PI / 2; pond.position.set(bcx, SIDEWALK_H + 0.03, bcz + 4);
        scene.add(pond);
        world.ponds = world.ponds || [];
        world.ponds.push({ x: bcx, z: bcz + 4, r: 11 });
        // дорожки крест-накрест
        var pathMat = new T.MeshStandardMaterial({ color: 0xb9b2a3, roughness: 1 });
        roadPlane(bcx - 2, bcx + 2, blk.z0 + 5, blk.z1 - 5, SIDEWALK_H + 0.02, pathMat);
        roadPlane(blk.x0 + 5, blk.x1 - 5, bcz - 2, bcz + 2, SIDEWALK_H + 0.02, pathMat);
      }
      if (plan.parking) {
        var pk = plan.parking;
        roadPlane(bcx + pk.x - pk.w / 2, bcx + pk.x + pk.w / 2, bcz + pk.z - pk.d / 2, bcz + pk.z + pk.d / 2, SIDEWALK_H + 0.012, asphaltMat);
        world.parks.push({ x0: bcx + pk.x - pk.w / 2, x1: bcx + pk.x + pk.w / 2, z0: bcz + pk.z - pk.d / 2, z1: bcz + pk.z + pk.d / 2, kind: 'parking' });
      }
      // здания
      var isTower = blk.kind === 'downtownA' || blk.kind === 'downtownB' || blk.kind === 'downtownC' || blk.kind === 'downtownD' || blk.kind === 'towers';
      for (var bj = 0; bj < plan.b.length; bj++) {
        var bs = plan.b[bj];
        var bx = bcx + bs.x, bz = bcz + bs.z;
        var col = isTower ? TOWER_COLORS[Math.floor(rnd() * TOWER_COLORS.length)] : COLORS[Math.floor(rnd() * COLORS.length)];
        addBuilding(scene, world, tex, roofMats, bx, bz, bs.w, bs.d, bs.h, plan.style, col, rnd);
        if (bs.spire) {
          var spire = new T.Mesh(new T.CylinderGeometry(0.5, 1.2, 26, 8), new T.MeshStandardMaterial({ color: 0x5b6470, roughness: 0.5, metalness: 0.7 }));
          spire.position.set(bx, SIDEWALK_H + bs.h + 13, bz);
          scene.add(spire);
          var ball = new T.Mesh(new T.SphereGeometry(1.3, 12, 10), new T.MeshStandardMaterial({ color: 0xff4b4b, emissive: 0xff2020, emissiveIntensity: 1.2 }));
          ball.position.set(bx, SIDEWALK_H + bs.h + 26.5, bz);
          scene.add(ball);
        }
      }
    }

    /* ---- серпантин на гору и смотровая площадка ---- */
    buildClimbRoad(scene, world);

    /* ---- деревья ---- */
    buildTrees(scene, world, rnd);

    /* ---- фонари ---- */
    buildLamps(scene, world);

    /* ---- места для припаркованных машин (декор + препятствия) ---- */
    world.parkingSpots = [
      { x: 166, z: -30, yaw: Math.PI / 2, cat: 'camry' },
      { x: 174, z: -30, yaw: Math.PI / 2, cat: 'vaz2114' },
      { x: 182, z: -30, yaw: Math.PI / 2, cat: 'x5' },
      { x: 190, z: -30, yaw: Math.PI / 2, cat: 'mustang' },
      { x: -208, z: 180, yaw: 0, cat: 'granta' },
      { x: -198, z: 180, yaw: 0, cat: 'kia_k5' },
      { x: -188, z: 180, yaw: 0, cat: 'vesta' },
      { x: 78, z: 178, yaw: 0, cat: 'octavia_rs' }
    ];

    world.climbRoad = climbPointsCache;
    return world;
  }

  function addBuilding(scene, world, tex, roofMats, x, z, w, d, h, style, color, rnd) {
    var geo = new T.BoxGeometry(w, h, d);
    var tileW = style === 'office' ? 7 : (style === 'res' ? 6 : 10);
    var tileH = style === 'office' ? 3.8 : (style === 'res' ? 3.4 : 4.2);
    scaleBoxUV(geo, w, d, h, tileW, tileH);
    var side = new T.MeshStandardMaterial({
      map: tex[style], color: new T.Color(color),
      roughness: style === 'office' ? 0.35 : 0.85,
      metalness: style === 'office' ? 0.45 : 0.05
    });
    var roof = roofMats[Math.floor(rnd() * roofMats.length)];
    var mesh = new T.Mesh(geo, [side, side, roof, roof, side, side]);
    mesh.position.set(x, SIDEWALK_H + h / 2, z);
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
    var col = { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, h: h, x: x, z: z, w: w, d: d };
    world.colliders.push(col);
    world.buildings.push(col);
  }

  var climbPointsCache = null;
  function buildClimbRoad(scene, world) {
    var raw = [[-248, -248], [-295, -272], [-345, -330], [-308, -392], [-352, -448], [-425, -446], [-455, -495], [-540, -515], [-558, -520]];
    var pts = raw.map(function (p) { return new T.Vector3(p[0], 0, p[1]); });
    var curve = new T.CatmullRomCurve3(pts, false, 'catmullrom', 0.5);
    var N = 160, half = 5.2;
    var samples = curve.getPoints(N);
    climbPointsCache = samples.map(function (p) { return { x: p.x, z: p.z }; });
    var positions = [], uvs = [], indices = [];
    for (var i = 0; i <= N; i++) {
      var p = samples[i];
      var a = samples[Math.max(0, i - 1)], b = samples[Math.min(N, i + 1)];
      var tx = b.x - a.x, tz = b.z - a.z;
      var len = Math.hypot(tx, tz) || 1;
      tx /= len; tz /= len;
      var nx = -tz, nz = tx;
      var lx = p.x + nx * half, lz = p.z + nz * half;
      var rxp = p.x - nx * half, rzp = p.z - nz * half;
      positions.push(lx, terrainHeight(lx, lz) + 0.09, lz);
      positions.push(rxp, terrainHeight(rxp, rzp) + 0.09, rzp);
      uvs.push(0, i * 2, 1, i * 2);
      if (i < N) { var k = i * 2; indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    var geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    var mat = new T.MeshStandardMaterial({ color: 0x3a3e44, roughness: 0.96, side: T.DoubleSide });
    var road = new T.Mesh(geo, mat);
    road.receiveShadow = true;
    scene.add(road);

    // смотровая площадка на вершине
    var peakY = terrainHeight(PEAK.x, PEAK.z);
    var plat = new T.Mesh(new T.CircleGeometry(19, 28), new T.MeshStandardMaterial({ color: 0x5f656d, roughness: 0.95 }));
    plat.rotation.x = -Math.PI / 2;
    plat.position.set(PEAK.x, peakY + 0.08, PEAK.z);
    plat.receiveShadow = true;
    scene.add(plat);
    // ограждение площадки (кольцо из столбиков)
    var railMat = new T.MeshStandardMaterial({ color: 0xd9d9d9, roughness: 0.6, metalness: 0.4 });
    var railGeo = new T.CylinderGeometry(0.06, 0.06, 1.0, 6);
    var rail = new T.InstancedMesh(railGeo, railMat, 24);
    var d = new T.Object3D();
    for (var r = 0; r < 24; r++) {
      var ang = (r / 24) * Math.PI * 2;
      var px = PEAK.x + Math.cos(ang) * 18.5, pz = PEAK.z + Math.sin(ang) * 18.5;
      d.position.set(px, terrainHeight(px, pz) + 0.55, pz);
      d.updateMatrix(); rail.setMatrixAt(r, d.matrix);
    }
    scene.add(rail);
  }

  function buildTrees(scene, world, rnd) {
    var list = [];
    // парк
    for (var i = 0; i < 30; i++) {
      var px = -178.5 + (rnd() * 2 - 1) * 44, pz = -178.5 + (rnd() * 2 - 1) * 44;
      if (Math.hypot(px + 178.5, pz + 174) < 15) continue;   // не в пруд
      if (Math.abs(px + 178.5) < 4 || Math.abs(pz + 178.5) < 4) continue; // не на дорожке
      list.push({ x: px, z: pz, s: 0.8 + rnd() * 0.5, y: SIDEWALK_H });
    }
    // за городом
    for (var j = 0; j < 1400 && list.length < 430; j++) {
      var x = (rnd() * 2 - 1) * 770, z = (rnd() * 2 - 1) * 770;
      if (Math.abs(x) < 275 && Math.abs(z) < 275) continue;
      var h = terrainHeight(x, z);
      if (h < WATER_Y + 0.5 || h > 30) continue;
      if (rnd() < 0.25 && Math.abs(x) < 300 && Math.abs(z) < 300) continue;
      // не у дороги на гору
      var nearRoad = false;
      if (climbPointsCache) for (var c = 0; c < climbPointsCache.length; c += 6) {
        if (Math.hypot(x - climbPointsCache[c].x, z - climbPointsCache[c].z) < 12) { nearRoad = true; break; }
      }
      if (nearRoad) continue;
      list.push({ x: x, z: z, s: 1.0 + rnd() * 0.8, y: h });
    }
    world.trees = list;
    var trunkGeo = new T.CylinderGeometry(0.16, 0.24, 2.4, 6); trunkGeo.translate(0, 1.2, 0);
    var crownGeo = new T.IcosahedronGeometry(1.9, 0);
    var trunkMat = new T.MeshStandardMaterial({ color: 0x5a4632, roughness: 1 });
    var crownMat = new T.MeshStandardMaterial({ color: 0x38622f, roughness: 1, flatShading: true });
    var trunks = new T.InstancedMesh(trunkGeo, trunkMat, list.length);
    var crowns = new T.InstancedMesh(crownGeo, crownMat, list.length);
    crowns.castShadow = true;
    var o = new T.Object3D();
    for (var k = 0; k < list.length; k++) {
      var t = list[k];
      o.position.set(t.x, t.y, t.z); o.scale.set(t.s, t.s, t.s); o.rotation.set(0, rnd() * 6.28, 0);
      o.updateMatrix(); trunks.setMatrixAt(k, o.matrix);
      o.position.set(t.x, t.y + 2.4 * t.s + 1.3 * t.s, t.z); o.scale.set(t.s * (0.8 + rnd() * 0.4), t.s * (0.9 + rnd() * 0.5), t.s * (0.8 + rnd() * 0.4));
      o.updateMatrix(); crowns.setMatrixAt(k, o.matrix);
    }
    trunks.instanceMatrix.needsUpdate = true; crowns.instanceMatrix.needsUpdate = true;
    scene.add(trunks); scene.add(crowns);
  }

  function buildLamps(scene, world) {
    var poles = [], heads = [];
    // вдоль кольцевой с внешней стороны
    for (var side = 0; side < 4; side++) {
      for (var t = -220; t <= 220; t += 44) {
        var L = RING + RING_W / 2 + 1.6;
        if (side === 0) poles.push({ x: t, z: L, a: Math.PI });
        else if (side === 1) poles.push({ x: t, z: -L, a: 0 });
        else if (side === 2) poles.push({ x: L, z: t, a: Math.PI / 2 });
        else poles.push({ x: -L, z: t, a: -Math.PI / 2 });
      }
    }
    // вдоль внутренних улиц
    for (var s = 0; s < 3; s++) {
      for (var q = -180; q <= 180; q += 60) {
        poles.push({ x: STREETS[s] + 8.2, z: q, a: -Math.PI / 2 });
        poles.push({ x: STREETS[s] - 8.2, z: q + 30, a: Math.PI / 2 });
        poles.push({ x: q, z: STREETS[s] + 8.2, a: Math.PI });
        poles.push({ x: q + 30, z: STREETS[s] - 8.2, a: 0 });
      }
    }
    var poleGeo = new T.CylinderGeometry(0.06, 0.09, 7, 6); poleGeo.translate(0, 3.5, 0);
    var poleMat = new T.MeshStandardMaterial({ color: 0x4a4f55, roughness: 0.6, metalness: 0.5 });
    var headGeo = new T.BoxGeometry(0.22, 0.1, 0.8); headGeo.translate(0, 7.0, 0.4);
    var headMat = new T.MeshStandardMaterial({ color: 0xe8ecf0, roughness: 0.4, emissive: 0x6b6f66, emissiveIntensity: 0.25 });
    var ip = new T.InstancedMesh(poleGeo, poleMat, poles.length);
    var ih = new T.InstancedMesh(headGeo, headMat, poles.length);
    var o = new T.Object3D();
    for (var i = 0; i < poles.length; i++) {
      var p = poles[i];
      o.position.set(p.x, 0, p.z); o.rotation.set(0, p.a + Math.PI / 2, 0); o.updateMatrix();
      ip.setMatrixAt(i, o.matrix); ih.setMatrixAt(i, o.matrix);
    }
    scene.add(ip); scene.add(ih);
    world.lamps = poles;
  }

  global.BlackUSAWorld = {
    build: build,
    terrainHeight: terrainHeight,
    groundHeight: groundHeight,
    blockRects: blockRects,
    consts: { RING: RING, RING_W: RING_W, STREETS: STREETS, STREET_W: STREET_W, SIDEWALK_H: SIDEWALK_H, WATER_Y: WATER_Y, LAKE: LAKE, PEAK: PEAK, BOUNDS: WORLD_HALF }
  };
})(typeof window !== 'undefined' ? window : globalThis);
