/* BlackUSA — главный файл: сцена, игрок, боты, камера, ввод, планшет, игровой цикл. */
(function () {
  'use strict';
  var T = window.THREE;
  // корректное управление цветом: hex-цвета трактуются как sRGB и переводятся в линейные
  if (T.ColorManagement) {
    if ('legacyMode' in T.ColorManagement) T.ColorManagement.legacyMode = false;
    else T.ColorManagement.enabled = true;
  }
  var UI = window.BlackUSAUI;
  var Audio = window.BlackUSAAudio;
  var PHYS_DT = 1 / 120;
  var MAX_SERVER_CARS = 24;
  var PLAYER_COLORS = { skin: 0xe6b38c, jacket: 0x2b4f86, pants: 0x283248, shoes: 0x2f3338, cap: 0xd0442f, hair: 0x2a2018 };

  /* ================== рендерер, сцена, свет ================== */
  var canvas = document.getElementById('game');
  var renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  var scene = new T.Scene();
  scene.background = new T.Color(0xcfe0ee);
  scene.fog = new T.Fog(0xcfe0ee, 420, 1650);

  var camera = new T.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.15, 3200);

  var hemi = new T.HemisphereLight(0xcfe6ff, 0x5f6b52, 0.42);
  scene.add(hemi);
  var sun = new T.DirectionalLight(0xfff0d6, 1.7);
  sun.position.set(70, 150, 45);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -74; sun.shadow.camera.right = 74;
  sun.shadow.camera.top = 74; sun.shadow.camera.bottom = -74;
  sun.shadow.camera.near = 30; sun.shadow.camera.far = 360;
  sun.shadow.bias = -0.0007; sun.shadow.normalBias = 0.08;
  scene.add(sun); scene.add(sun.target);

  /* ================== мир ================== */
  var world = window.BlackUSAWorld.build(scene);
  var groundHeight = world.groundHeight;

  /* ================== карта окружения для отражений (IBL) ================== */
  function buildEnvironment() {
    var env = new T.Scene();
    var R = 60;
    var geo = new T.SphereGeometry(R, 24, 16);
    var pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
    var up = [0.30, 0.52, 0.95], hor = [0.98, 0.98, 0.96], dn = [0.20, 0.24, 0.16];
    for (var i = 0; i < pos.count; i++) {
      var y = pos.getY(i) / R;
      var r, g, b;
      if (y >= 0) { var t = Math.pow(y, 0.6); r = hor[0] + (up[0] - hor[0]) * t; g = hor[1] + (up[1] - hor[1]) * t; b = hor[2] + (up[2] - hor[2]) * t; }
      else { var t2 = Math.min(1, -y * 3); r = hor[0] + (dn[0] - hor[0]) * t2; g = hor[1] + (dn[1] - hor[1]) * t2; b = hor[2] + (dn[2] - hor[2]) * t2; }
      col[i * 3] = Math.pow(r, 2.2) * 1.5; col[i * 3 + 1] = Math.pow(g, 2.2) * 1.5; col[i * 3 + 2] = Math.pow(b, 2.2) * 1.5;
    }
    geo.setAttribute('color', new T.BufferAttribute(col, 3));
    env.add(new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })));
    var sunM = new T.Mesh(new T.SphereGeometry(4.2, 12, 8), new T.MeshBasicMaterial({ color: new T.Color(26, 24, 19) }));
    sunM.position.set(26, 42, 20);
    env.add(sunM);
    var pmrem = new T.PMREMGenerator(renderer);
    var rt = pmrem.fromScene(env, 0.03, 0.1, 200);
    scene.environment = rt.texture;
    pmrem.dispose();
  }
  buildEnvironment();

  /* ================== игровые объекты ================== */
  var cars = [];       // все динамические машины (заспавненные + ботов + машина игрока)
  var statics = [];    // припаркованные декорации
  var app = { started: false, time: 0, physAcc: 0, lastDt: 0.016 };
  var keys = {};
  var carInput = { throttle: 0, steer: 0, handbrake: false };
  var cam = { yaw: 0, pitch: 0.23, pos: new T.Vector3(), look: new T.Vector3(), init: false, lastMouse: -100 };

  var player = {
    name: 'Стас Ветров', x: world.start.x, z: world.start.z, y: 0, yaw: world.start.yaw || 0,
    speed: 0, mode: 'foot', car: null, animPhase: 0, rig: null, mesh: null
  };

  /* ================== персонаж (капсульный «реалистичный» человечек) ================== */
  function matC(c, r) { return new T.MeshStandardMaterial({ color: c, roughness: r == null ? 0.85 : r, metalness: 0.02 }); }

  function buildHuman(colors) {
    var group = new T.Group();
    var skin = matC(colors.skin, 0.62), jacket = matC(colors.jacket, 0.88), pants = matC(colors.pants, 0.92),
      shoes = matC(colors.shoes, 0.6), soleMat = matC(0xf2f2f0, 0.7), capMat = matC(colors.cap, 0.82),
      hairMat = matC(colors.hair || 0x2a2018, 0.92), dark = matC(0x14161a, 0.5);
    function capMesh(r, len, m, x, y, z) {
      var ms = new T.Mesh(new T.CapsuleGeometry(r, len, 4, 12), m);
      ms.position.set(x || 0, y || 0, z || 0); ms.castShadow = true; return ms;
    }
    function bx(w, h, d, m, x, y, z) { var ms = new T.Mesh(new T.BoxGeometry(w, h, d), m); ms.position.set(x || 0, y || 0, z || 0); ms.castShadow = true; return ms; }
    function sph(r, m, x, y, z, sx, sy, sz) {
      var ms = new T.Mesh(new T.SphereGeometry(r, 14, 10), m);
      ms.position.set(x || 0, y || 0, z || 0); ms.scale.set(sx || 1, sy || 1, sz || 1); ms.castShadow = true; return ms;
    }

    var HIP_Y = 0.96, THIGH = 0.43, SHIN = 0.40;
    function makeLeg(sign) {
      var hip = new T.Group(); hip.position.set(sign * 0.105, HIP_Y, 0);
      hip.add(capMesh(0.082, 0.27, pants, 0, -0.21, 0));
      var knee = new T.Group(); knee.position.set(0, -THIGH, 0);
      knee.add(capMesh(0.066, 0.26, pants, 0, -0.20, 0));
      var foot = new T.Group(); foot.position.set(0, -SHIN + 0.04, 0.015);
      foot.add(bx(0.112, 0.082, 0.25, shoes, 0, 0.018, 0.05));
      foot.add(bx(0.118, 0.032, 0.27, soleMat, 0, -0.036, 0.055));
      foot.add(sph(0.057, shoes, 0, 0.012, 0.172, 1, 0.72, 1));
      foot.add(bx(0.07, 0.01, 0.012, soleMat, 0, 0.058, 0.075));
      foot.add(bx(0.066, 0.01, 0.012, soleMat, 0, 0.055, 0.115));
      knee.add(foot);
      hip.add(knee);
      group.add(hip);
      return { hip: hip, knee: knee };
    }
    var legL = makeLeg(1), legR = makeLeg(-1);

    // таз
    group.add(bx(0.33, 0.15, 0.22, pants, 0, 0.99, 0));
    group.add(sph(0.13, pants, 0, 0.965, 0, 1.25, 0.82, 0.86));

    // торс — куртка (капсула, сплющенная спереди-назад)
    var torso = new T.Group(); torso.position.set(0, 1.33, 0);
    var chest = capMesh(0.175, 0.21, jacket, 0, 0.02, 0); chest.scale.set(1.16, 1, 0.74); torso.add(chest);
    torso.add(bx(0.21, 0.06, 0.16, matC(0x1d3557, 0.85), 0, 0.245, 0.015));   // ворот
    torso.add(bx(0.012, 0.36, 0.02, dark, 0, 0, 0.128));                          // молния
    torso.add(bx(0.375, 0.055, 0.235, jacket, 0, -0.15, 0));                     // резинка куртки
    torso.add(bx(0.012, 0.14, 0.012, matC(0xdfe3e8, 0.8), 0.042, 0.12, 0.118));  // шнурки капюшона
    torso.add(bx(0.012, 0.12, 0.012, matC(0xdfe3e8, 0.8), -0.042, 0.13, 0.118));
    group.add(torso);

    function makeArm(sign) {
      var sh = new T.Group(); sh.position.set(sign * 0.235, 1.44, 0);
      sh.add(capMesh(0.062, 0.19, jacket, 0, -0.12, 0));
      var el = new T.Group(); el.position.set(0, -0.29, 0);
      el.add(capMesh(0.052, 0.17, jacket, 0, -0.11, 0));
      el.add(sph(0.052, skin, 0, -0.25, 0.01, 1, 0.92, 0.92));
      if (sign === 1) el.add(bx(0.12, 0.028, 0.12, dark, 0, -0.175, 0));   // часы
      sh.add(el);
      group.add(sh);
      return { sh: sh, el: el };
    }
    var armL = makeArm(1), armR = makeArm(-1);

    // шея и голова
    var neck = new T.Mesh(new T.CylinderGeometry(0.05, 0.058, 0.10, 10), skin);
    neck.position.set(0, 1.525, 0); group.add(neck);
    var head = new T.Group(); head.position.set(0, 1.655, 0);
    head.add(sph(0.112, skin, 0, 0, 0, 1, 1.12, 1.02));
    head.add(sph(0.084, skin, 0, -0.052, 0.028, 1, 0.9, 0.95));
    head.add(sph(0.026, skin, 0.112, -0.006, 0, 0.5, 1, 0.8));
    head.add(sph(0.026, skin, -0.112, -0.006, 0, 0.5, 1, 0.8));
    head.add(sph(0.021, matC(0xd9a37f, 0.6), 0, -0.012, 0.112, 0.9, 1.1, 1));
    var white = matC(0xf6f6f4, 0.35), pupil = matC(0x1a1f27, 0.25);
    for (var s = -1; s <= 1; s += 2) {
      head.add(sph(0.023, white, s * 0.045, 0.022, 0.094, 1, 1, 0.62));
      head.add(sph(0.0115, pupil, s * 0.045, 0.022, 0.108, 1, 1, 0.62));
      head.add(bx(0.05, 0.011, 0.012, hairMat, s * 0.046, 0.058, 0.103));
    }
    head.add(bx(0.05, 0.010, 0.012, matC(0x9a5548, 0.7), 0, -0.064, 0.1));
    // волосы (верх черепа) и кепка с козырьком
    var hair = new T.Mesh(new T.SphereGeometry(0.118, 14, 8, 0, Math.PI * 2, 0, 1.35), hairMat);
    hair.scale.set(1.03, 1.12, 1.06); hair.position.set(0, 0.004, -0.004); hair.castShadow = true; head.add(hair);
    var capM = new T.Mesh(new T.SphereGeometry(0.128, 16, 8, 0, Math.PI * 2, 0, 1.2), capMat);
    capM.scale.set(1.02, 1.02, 1.09); capM.position.set(0, 0.024, -0.008); capM.castShadow = true; head.add(capM);
    var visor = bx(0.215, 0.022, 0.135, capMat, 0, 0.055, 0.142); visor.rotation.x = 0.14; head.add(visor);
    head.add(sph(0.018, capMat, 0, 0.155, -0.008));
    group.add(head);

    return { group: group, legL: legL.hip, legR: legR.hip, armL: armL.sh, armR: armR.sh,
      kneeL: legL.knee, kneeR: legR.knee, elbowL: armL.el, elbowR: armR.el, torso: torso, head: head };
  }

  function animHuman(rig, phase, amt, t) {
    var sw = Math.sin(phase) * amt;
    var idle = 1 - amt;
    var br = Math.sin((t || 0) * 1.9);
    rig.legL.rotation.x = -sw * 0.52;
    rig.legR.rotation.x = sw * 0.52;
    rig.kneeL.rotation.x = Math.max(0, Math.sin(phase + 0.9)) * 1.05 * amt + 0.04;
    rig.kneeR.rotation.x = Math.max(0, Math.sin(phase + 0.9 + Math.PI)) * 1.05 * amt + 0.04;
    rig.armL.rotation.x = sw * 0.5 + br * 0.02 * idle;
    rig.armR.rotation.x = -sw * 0.5 + br * 0.02 * idle;
    rig.armL.rotation.z = 0.06 * idle + br * 0.012 * idle;
    rig.armR.rotation.z = -0.06 * idle - br * 0.012 * idle;
    rig.elbowL.rotation.x = -(0.16 + Math.max(0, -sw) * 0.55);
    rig.elbowR.rotation.x = -(0.16 + Math.max(0, sw) * 0.55);
    rig.torso.rotation.x = -0.045 * amt + br * 0.006 * idle;
    rig.torso.rotation.z = sw * 0.03 + Math.sin((t || 0) * 0.7) * 0.01 * idle;
    rig.torso.position.y = 1.33 + br * 0.006 * idle;
    rig.head.rotation.x = br * 0.02 * idle + 0.02 * amt;
    rig.head.rotation.y = Math.sin((t || 0) * 0.45) * 0.08 * idle;
  }

  function makeLabel(text, color) {
    var c = document.createElement('canvas'); c.width = 512; c.height = 112;
    var g = c.getContext('2d');
    g.font = '800 56px -apple-system, "SF Pro Display", "Segoe UI", Roboto, Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 12; g.strokeStyle = 'rgba(0,0,0,.8)'; g.strokeText(text, 256, 58);
    g.fillStyle = color; g.fillText(text, 256, 58);
    var tex = new T.CanvasTexture(c);
    tex.encoding = T.sRGBEncoding;
    var sprite = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
    sprite.scale.set(3.2, 0.7, 1);
    sprite.renderOrder = 10;
    return sprite;
  }

  /* ================== боты (другие игроки) ================== */
  var bots = [
    { name: 'Кирилл', color: '#ff8a70', kind: 'driver', spec: 'vesta', cruise: 9.5,
      loop: [[123.5, 123.5], [-123.5, 123.5], [-123.5, -123.5], [123.5, -123.5]],
      start: { x: 123.5, z: 0, yaw: 0 } },
    { name: 'Максим', color: '#5fd6ea', kind: 'driver', spec: 'mustang', cruise: 13.5,
      loop: [[246, 246], [-246, 246], [-246, -246], [246, -246]],
      start: { x: 246, z: 0, yaw: 0 } },
    { name: 'Артём', color: '#ffd54f', kind: 'walker',
      loop: [[-226, 11], [-131, 11], [-131, 109], [-226, 109]],
      start: { x: -178, z: 11, yaw: Math.PI / 2 }, speed: 1.45 },
    { name: 'Егор', color: '#b99aff', kind: 'walker',
      loop: [[131, -226], [226, -226], [226, -131], [131, -131]],
      start: { x: 178, z: -226, yaw: Math.PI / 2 }, speed: 1.5 }
  ];

  function setupBots() {
    for (var i = 0; i < bots.length; i++) {
      var b = bots[i];
      if (b.kind === 'driver') {
        var spec = window.CAR_BY_ID[b.spec];
        var car = new window.CarEntity(spec, b.start.x, b.start.z, b.start.yaw, { bot: true, label: b.name });
        scene.add(car.model);
        b.label = makeLabel(b.name, b.color);
        scene.add(b.label);
        b.car = car;
        b.car.bot = b;
        b.stuck = 0;
        cars.push(car);
      } else {
        var shirtCol = parseInt(b.color.slice(1), 16);
        var rig = buildHuman({ skin: 0xd9a57e, jacket: shirtCol, pants: 0x2a3140, shoes: 0x24282e, cap: 0x222831, hair: 0x241c14 });
        b.rig = rig;
        b.x = b.start.x; b.z = b.start.z; b.yaw = b.start.yaw; b.wp = 1; b.wait = 0.5;
        b.phase = 0; b.moveAmt = 0;
        b.label = makeLabel(b.name, b.color);
        scene.add(rig.group); scene.add(b.label);
        rig.group.position.set(b.x, groundHeight(b.x, b.z), b.z);
        rig.group.rotation.y = b.yaw;
      }
    }
  }

  function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function botLookahead(bot, x, z, L) {
    var wps = bot.loop, n = wps.length;
    var bestSeg = 0, bestD = 1e9, bestT = 0;
    for (var i = 0; i < n; i++) {
      var a = wps[i], b = wps[(i + 1) % n];
      var abx = b[0] - a[0], abz = b[1] - a[1];
      var l2 = abx * abx + abz * abz;
      var t = ((x - a[0]) * abx + (z - a[1]) * abz) / l2;
      t = Math.max(0, Math.min(1, t));
      var px = a[0] + abx * t, pz = a[1] + abz * t;
      var d = Math.hypot(x - px, z - pz);
      if (d < bestD) { bestD = d; bestSeg = i; bestT = t; }
    }
    var seg = bestSeg;
    var a2 = wps[seg], b2 = wps[(seg + 1) % n];
    var cur = [a2[0] + (b2[0] - a2[0]) * bestT, a2[1] + (b2[1] - a2[1]) * bestT];
    var rem = L, guard = 0;
    while (guard++ < 10) {
      var segLen = Math.hypot(b2[0] - cur[0], b2[1] - cur[1]);
      if (segLen >= rem) {
        var t2 = segLen > 1e-6 ? rem / segLen : 0;
        return [cur[0] + (b2[0] - cur[0]) * t2, cur[1] + (b2[1] - cur[1]) * t2];
      }
      rem -= segLen;
      cur = [b2[0], b2[1]];
      seg = (seg + 1) % n;
      a2 = wps[seg]; b2 = wps[(seg + 1) % n];
    }
    return [b2[0], b2[1]];
  }

  function botDrive(bot, car, dt) {
    var p = car.phys;
    var tgt = botLookahead(bot, p.x, p.z, 11 + p.vLong * 0.55);
    var desired = Math.atan2(tgt[0] - p.x, tgt[1] - p.z);
    var err = wrapAngle(desired - p.yaw);
    var steer = clamp(err * 2.0, -1, 1);
    var far = botLookahead(bot, p.x, p.z, 36);
    var farAng = Math.abs(wrapAngle(Math.atan2(far[0] - p.x, far[1] - p.z) - p.yaw));
    var targetSpeed = bot.cruise * (farAng > 0.5 ? 0.42 : (farAng > 0.24 ? 0.68 : 1));
    var throttle = clamp((targetSpeed - p.vLong) * 0.55, -0.75, 0.55);
    // застрял — переставляем на следующую точку маршрута
    if (p.getSpeed() < 1.0) bot.stuck += dt; else bot.stuck = Math.max(0, bot.stuck - dt * 0.6);
    if (bot.stuck > 3.5) {
      bot.stuck = 0;
      var nearest = botLookahead(bot, p.x, p.z, 14);
      var ahead = botLookahead(bot, nearest[0], nearest[1], 14);
      p.x = nearest[0]; p.z = nearest[1];
      p.yaw = Math.atan2(ahead[0] - nearest[0], ahead[1] - nearest[1]);
      p.vLong = 3.5; p.vLat = 0; p.yawRate = 0; p.steer = 0; p.steerIn = 0;
      car.y = null; car.yVel = 0;
    }
    return { throttle: throttle, steer: steer, handbrake: false };
  }

  function updateWalkers(dt) {
    for (var i = 0; i < bots.length; i++) {
      var b = bots[i];
      if (b.kind !== 'walker') continue;
      if (b.wait > 0) {
        b.wait -= dt;
        b.moveAmt += (0 - b.moveAmt) * Math.min(1, dt * 8);
      } else {
        var wp = b.loop[b.wp];
        var dx = wp[0] - b.x, dz = wp[1] - b.z;
        var d = Math.hypot(dx, dz);
        if (d < 0.7) {
          b.wp = (b.wp + 1) % b.loop.length;
          b.wait = 0.8 + Math.random() * 2.4;
        } else {
          var ty = Math.atan2(dx, dz);
          var dyaw = wrapAngle(ty - b.yaw);
          b.yaw += clamp(dyaw, -4 * dt, 4 * dt);
          var sp = b.speed * Math.max(0.15, Math.cos(dyaw));
          b.x += Math.sin(b.yaw) * sp * dt;
          b.z += Math.cos(b.yaw) * sp * dt;
          b.phase += sp * dt * 3.4;
          b.moveAmt += (1 - b.moveAmt) * Math.min(1, dt * 8);
        }
      }
      // машины могут толкнуть пешехода
      for (var c = 0; c < cars.length; c++) {
        var p = cars[c].phys;
        if (Math.abs(p.x - b.x) > 8 || Math.abs(p.z - b.z) > 8) continue;
        var cs = cars[c].getCircles();
        for (var k = 0; k < 2; k++) {
          var ddx = b.x - cs[k].x, ddz = b.z - cs[k].z;
          var rr = cs[k].r + 0.4;
          var dd2 = ddx * ddx + ddz * ddz;
          if (dd2 < rr * rr && dd2 > 1e-6) {
            var dd = Math.sqrt(dd2);
            b.x = cs[k].x + (ddx / dd) * rr; b.z = cs[k].z + (ddz / dd) * rr;
          }
        }
      }
      var gy = groundHeight(b.x, b.z);
      b.rig.group.position.set(b.x, gy, b.z);
      b.rig.group.rotation.y = b.yaw;
      animHuman(b.rig, b.phase, b.moveAmt, app.time);
      b.label.position.set(b.x, gy + 2.08, b.z);
    }
  }

  /* ================== машины: статичные, спавн, сервер ================== */
  function disposeObject(obj) {
    obj.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        var mats = Array.isArray(o.material) ? o.material : [o.material];
        for (var i = 0; i < mats.length; i++) if (!mats[i].userData || !mats[i].userData.shared) mats[i].dispose();
      }
    });
  }

  function setupParkedCars() {
    for (var i = 0; i < world.parkingSpots.length; i++) {
      var sp = world.parkingSpots[i];
      var spec = window.CAR_BY_ID[sp.cat];
      if (!spec) continue;
      var ent = new window.CarEntity(spec, sp.x, sp.z, sp.yaw, { static: true });
      scene.add(ent.model);
      ent.updateVisual(0.016, groundHeight);
      statics.push(ent);
      var cs = ent.getCircles();
      world.circles.push({ x: cs[0].x, z: cs[0].z, r: cs[0].r });
      world.circles.push({ x: cs[1].x, z: cs[1].z, r: cs[1].r });
    }
  }

  function serverCars() {
    var out = [];
    for (var i = 0; i < cars.length; i++) if (!cars[i].isBot) out.push(cars[i]);
    return out;
  }

  function serverListData() {
    return serverCars().map(function (c) {
      return { id: c.id, name: c.spec.name, cls: c.spec.cls, locked: c.locked, driver: c.driver === 'player' ? 'Вы' : (c.driver || null) };
    });
  }

  function refreshServers() {
    UI.setServers(serverListData());
  }

  function findCar(id) {
    for (var i = 0; i < cars.length; i++) if (cars[i].id === id) return cars[i];
    return null;
  }

  function spotFree(x, z, r) {
    if (Math.abs(x) > world.bounds - 25 || Math.abs(z) > world.bounds - 25) return false;
    var i;
    if (Math.abs(x) < 300 && Math.abs(z) < 300) {
      for (i = 0; i < world.colliders.length; i++) {
        var b = world.colliders[i];
        if (x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) return false;
      }
    }
    for (i = 0; i < world.circles.length; i++) {
      var c = world.circles[i];
      if (Math.hypot(x - c.x, z - c.z) < c.r + r) return false;
    }
    for (i = 0; i < cars.length; i++) {
      var cs = cars[i].getCircles();
      for (var j = 0; j < 2; j++) if (Math.hypot(x - cs[j].x, z - cs[j].z) < cs[j].r + r) return false;
    }
    return true;
  }

  function spawnCarById(specId) {
    var spec = window.CAR_BY_ID[specId];
    if (!spec) return null;
    if (serverCars().length >= MAX_SERVER_CARS) {
      UI.toast('На сервере уже ' + MAX_SERVER_CARS + ' машин — выгрузите лишние');
      return null;
    }
    var anchor;
    if (player.mode === 'car' && player.car) {
      var cp = player.car.phys;
      anchor = { x: cp.x, z: cp.z, yaw: cp.yaw, base: 2.8 + player.car.spec.L / 2 + spec.L / 2 + 1.2 };
    } else {
      anchor = { x: player.x, z: player.z, yaw: player.yaw, base: 2.2 + spec.L / 2 + 0.9 };
    }
    var r = spec.W * 0.62;
    var sx = null, sz = null;
    for (var k = 0; k < 7; k++) {
      var dist = anchor.base + k * 3.4;
      var x = anchor.x + Math.sin(anchor.yaw) * dist;
      var z = anchor.z + Math.cos(anchor.yaw) * dist;
      if (spotFree(x, z, r)) { sx = x; sz = z; break; }
    }
    if (sx === null) {
      sx = anchor.x - Math.sin(anchor.yaw) * anchor.base;
      sz = anchor.z - Math.cos(anchor.yaw) * anchor.base;
    }
    var car = new window.CarEntity(spec, sx, sz, anchor.yaw);
    scene.add(car.model);
    cars.push(car);
    car.updateVisual(0.016, groundHeight);
    UI.toast('Заспавнено: ' + spec.name);
    refreshServers();
    return car;
  }

  function toggleLock(id) {
    var c = findCar(id);
    if (!c) return;
    c.locked = !c.locked;
    UI.toast((c.locked ? 'Двери закрыты: ' : 'Двери открыты: ') + c.spec.name);
    refreshServers();
  }

  function unloadCar(id) {
    var c = findCar(id);
    if (!c || c.isBot) return;
    if (player.car === c) exitCar(true);
    c.driver = null;
    scene.remove(c.model);
    disposeObject(c.model);
    var idx = cars.indexOf(c);
    if (idx >= 0) cars.splice(idx, 1);
    UI.toast('Автомобиль выгружен с сервера: ' + c.spec.name);
    refreshServers();
  }

  /* ================== посадка / высадка ================== */
  function nearestEnterable() {
    var best = null, bestD = 1e9;
    for (var i = 0; i < cars.length; i++) {
      var c = cars[i];
      if (c.driver) continue;
      var cs = c.getCircles();
      for (var j = 0; j < 2; j++) {
        var dd = Math.hypot(player.x - cs[j].x, player.z - cs[j].z) - cs[j].r;
        if (dd < bestD) { bestD = dd; best = c; }
      }
    }
    return (best && bestD < 1.9) ? best : null;
  }

  function spotFreePlayer(x, z) {
    if (Math.abs(x) > world.bounds - 10 || Math.abs(z) > world.bounds - 10) return false;
    var r = 0.45, i;
    if (Math.abs(x) < 300 && Math.abs(z) < 300) {
      for (i = 0; i < world.colliders.length; i++) {
        var b = world.colliders[i];
        if (x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) return false;
      }
      for (i = 0; i < world.circles.length; i++) {
        var c = world.circles[i];
        if (Math.hypot(x - c.x, z - c.z) < c.r + r) return false;
      }
    }
    for (i = 0; i < cars.length; i++) {
      var cs = cars[i].getCircles();
      for (var j = 0; j < 2; j++) if (Math.hypot(x - cs[j].x, z - cs[j].z) < cs[j].r + r) return false;
    }
    return true;
  }

  function enterCar(car) {
    player.mode = 'car';
    player.car = car;
    car.driver = 'player';
    player.mesh.visible = false;
    UI.showSpeedo(true);
    cam.yaw = car.phys.yaw;
    cam.lastMouse = -100;
    refreshServers();
    UI.toast('Вы за рулём: ' + car.spec.name);
  }

  function exitCar(silent) {
    var car = player.car;
    if (!car) return;
    var p = car.phys, yaw = p.yaw, d = car.dims;
    var cy = Math.cos(yaw), sy = Math.sin(yaw);
    var cands = [
      { lx: d.W / 2 + 0.8, lz: 0.2 },
      { lx: -(d.W / 2 + 0.8), lz: 0.2 },
      { lx: 0, lz: -(d.L / 2 + 1.0) },
      { lx: 0, lz: d.L / 2 + 1.0 }
    ];
    var pos = null;
    for (var i = 0; i < cands.length; i++) {
      var wx = p.x + cands[i].lx * cy + cands[i].lz * sy;
      var wz = p.z - cands[i].lx * sy + cands[i].lz * cy;
      if (spotFreePlayer(wx, wz)) { pos = { x: wx, z: wz }; break; }
    }
    if (!pos) pos = { x: p.x + d.W / 2 + 0.9, z: p.z };
    car.driver = null;
    player.mode = 'foot';
    player.car = null;
    player.x = pos.x; player.z = pos.z; player.yaw = yaw; player.speed = 0;
    player.y = groundHeight(player.x, player.z);
    player.mesh.visible = true;
    player.mesh.position.set(player.x, player.y, player.z);
    player.mesh.rotation.y = player.yaw;
    UI.showSpeedo(false);
    cam.yaw = yaw;
    refreshServers();
    if (!silent) UI.toast('Вы вышли из автомобиля');
  }

  function handleEnterExit() {
    if (!app.started || UI.isTabletOpen()) return;
    if (player.mode === 'foot') {
      var c = nearestEnterable();
      if (!c) return;
      if (c.locked) { UI.toast('Двери закрыты — этот автомобиль закрыт'); return; }
      enterCar(c);
    } else {
      if (player.car && Math.abs(player.car.phys.vLong) > 2.5) { UI.toast('Остановитесь, чтобы выйти из машины'); return; }
      exitCar(false);
    }
  }

  /* ================== физика ================== */
  function stepPhysics(dt) {
    var i, j;
    for (i = 0; i < cars.length; i++) {
      var c = cars[i], inp;
      if (c.driver === 'player') inp = carInput;
      else if (c.bot) inp = botDrive(c.bot, c, dt);
      else inp = { throttle: 0, steer: 0, handbrake: Math.abs(c.phys.vLong) < 0.8 };
      c.stepPhysics(dt, inp, world);
    }
    for (i = 0; i < cars.length; i++) window.CarCollision.resolveWorld(cars[i], world);
    for (i = 0; i < cars.length; i++) {
      for (j = i + 1; j < cars.length; j++) {
        var a = cars[i], b = cars[j];
        if (Math.abs(a.phys.x - b.phys.x) > 13 || Math.abs(a.phys.z - b.phys.z) > 13) continue;
        window.CarCollision.resolvePair(a, b);
      }
    }
  }

  /* ================== игрок пешком ================== */
  function updateFoot(dt, allowed) {
    var ix = 0, iz = 0;
    if (allowed) {
      if (keys.KeyW || keys.ArrowUp) { ix += Math.sin(cam.yaw); iz += Math.cos(cam.yaw); }
      if (keys.KeyS || keys.ArrowDown) { ix -= Math.sin(cam.yaw); iz -= Math.cos(cam.yaw); }
      if (keys.KeyD || keys.ArrowRight) { ix += -Math.cos(cam.yaw); iz += Math.sin(cam.yaw); }
      if (keys.KeyA || keys.ArrowLeft) { ix += Math.cos(cam.yaw); iz += -Math.sin(cam.yaw); }
    }
    var len = Math.hypot(ix, iz);
    var running = !!(keys.ShiftLeft || keys.ShiftRight);
    var targetSpeed = 0;
    if (len > 0.01) {
      ix /= len; iz /= len;
      targetSpeed = running ? 6.4 : 3.4;
      var ty = Math.atan2(ix, iz);
      player.yaw += clamp(wrapAngle(ty - player.yaw), -12 * dt, 12 * dt);
    }
    player.speed += (targetSpeed - player.speed) * Math.min(1, dt * 9);
    if (player.speed > 0.02 && len > 0.01) {
      player.x += ix * player.speed * dt;
      player.z += iz * player.speed * dt;
    }
    // столкновения пешехода
    var r = 0.42, i, j;
    if (Math.abs(player.x) < 300 && Math.abs(player.z) < 300) {
      for (i = 0; i < world.colliders.length; i++) {
        var b = world.colliders[i];
        if (player.x < b.x0 - r || player.x > b.x1 + r || player.z < b.z0 - r || player.z > b.z1 + r) continue;
        var cx = Math.max(b.x0, Math.min(player.x, b.x1));
        var cz = Math.max(b.z0, Math.min(player.z, b.z1));
        var dx = player.x - cx, dz = player.z - cz;
        var d2 = dx * dx + dz * dz;
        if (d2 < r * r) {
          if (d2 > 1e-6) { var d = Math.sqrt(d2); player.x = cx + dx / d * r; player.z = cz + dz / d * r; }
          else { player.x = b.x1 + r; }
        }
      }
      for (i = 0; i < world.circles.length; i++) {
        var sc = world.circles[i];
        var sx = player.x - sc.x, sz = player.z - sc.z;
        var sd = Math.hypot(sx, sz), rr = sc.r + r;
        if (sd < rr && sd > 1e-6) { player.x = sc.x + sx / sd * rr; player.z = sc.z + sz / sd * rr; }
      }
    }
    for (i = 0; i < cars.length; i++) {
      var cs = cars[i].getCircles();
      for (j = 0; j < 2; j++) {
        var ox = player.x - cs[j].x, oz = player.z - cs[j].z;
        var od = Math.hypot(ox, oz), orr = cs[j].r + r;
        if (od < orr && od > 1e-6) { player.x = cs[j].x + ox / od * orr; player.z = cs[j].z + oz / od * orr; }
      }
    }
    var lim = world.bounds - 8;
    player.x = clamp(player.x, -lim, lim); player.z = clamp(player.z, -lim, lim);

    var gh = groundHeight(player.x, player.z);
    player.y += (gh - player.y) * Math.min(1, dt * 16);
    player.animPhase += player.speed * dt * 3.1;
    var amt = Math.min(1, player.speed / 3.2);
    animHuman(player.rig, player.animPhase, amt, app.time);
    player.mesh.position.set(player.x, player.y, player.z);
    player.mesh.rotation.y = player.yaw;
  }

  /* ================== камера ================== */
  function updateCamera(dt) {
    var tx, ty, tz, dist;
    if (player.mode === 'car' && player.car) {
      var p = player.car.phys, cy = player.car.y || 0;
      if (app.time - cam.lastMouse > 1.3) {
        var diff = wrapAngle(p.yaw - cam.yaw);
        cam.yaw += diff * Math.min(1, dt * 2.6);
      }
      tx = p.x; ty = cy + 1.35; tz = p.z;
      dist = 6.4 + Math.min(2.6, p.getSpeed() * 0.012);
    } else {
      tx = player.x; ty = player.y + 1.45; tz = player.z;
      dist = 4.5;
    }
    cam.pitch = clamp(cam.pitch, -0.15, 0.9);
    var cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    var dirX = Math.sin(cam.yaw) * cp, dirY = -sp, dirZ = Math.cos(cam.yaw) * cp;
    var dx = tx - dirX * dist, dy = ty - dirY * dist, dz = tz - dirZ * dist;
    var gh = groundHeight(dx, dz) + 0.55;
    if (dy < gh) dy = gh;
    if (!cam.init) { cam.pos.set(dx, dy, dz); cam.look.set(tx, ty, tz); cam.init = true; }
    var k1 = 1 - Math.exp(-dt * 11), k2 = 1 - Math.exp(-dt * 16);
    cam.pos.x += (dx - cam.pos.x) * k1; cam.pos.y += (dy - cam.pos.y) * k1; cam.pos.z += (dz - cam.pos.z) * k1;
    cam.look.x += (tx - cam.look.x) * k2; cam.look.y += (ty - cam.look.y) * k2; cam.look.z += (tz - cam.look.z) * k2;
    camera.position.copy(cam.pos);
    camera.lookAt(cam.look);

    var fovT = 60;
    if (player.mode === 'car' && player.car) fovT = 62 + Math.min(13, player.car.phys.getSpeed() * 0.035);
    camera.fov += (fovT - camera.fov) * Math.min(1, dt * 3);
    camera.updateProjectionMatrix();

    sun.position.set(player.x + 70, 150, player.z + 45);
    sun.target.position.set(player.x, 0, player.z);
    sun.target.updateMatrixWorld();
  }

  /* ================== HUD, звук ================== */
  function updateHUD(dt) {
    UI.drawMinimap({ x: player.x, z: player.z, yaw: player.yaw }, collectOtherPlayers());
    if (player.mode === 'car' && player.car) UI.drawSpeedo(player.car, dt);

    if (!app.started || UI.isTabletOpen()) { UI.setHint(null); return; }
    if (player.mode === 'foot') {
      var c = nearestEnterable();
      if (c) {
        UI.setHint(c.locked ? 'Двери закрыты — откройте их в планшете' : '<kbd>E</kbd> сесть в машину · ' + c.spec.name);
      } else if (serverCars().length === 0) {
        UI.setHint('Откройте <kbd>Tab</kbd> → планшет → «Автомобили»');
      } else {
        UI.setHint(null);
      }
    } else {
      UI.setHint(Math.abs(player.car.phys.vLong) < 2.5 ? '<kbd>E</kbd> выйти из машины' : null);
    }
  }

  function collectOtherPlayers() {
    var out = [];
    for (var i = 0; i < bots.length; i++) {
      var b = bots[i];
      if (b.kind === 'driver' && b.car) out.push({ x: b.car.phys.x, z: b.car.phys.z, yaw: b.car.phys.yaw, color: b.color, kind: 'car' });
      else if (b.kind === 'walker') out.push({ x: b.x, z: b.z, yaw: b.yaw, color: b.color, kind: 'foot' });
    }
    return out;
  }

  function updateAudio(dt) {
    var car = player.car;
    var active = app.started && !!car;
    var p = { active: active, speed01: 0, rpm01: 0.14, throttle01: 0, slip01: 0, horn: !!keys.KeyH };
    if (active) {
      var ph = car.phys, spec = car.spec;
      var sp01 = Math.min(1, Math.abs(ph.vLong) / ph.vmax);
      var gearPos = (sp01 * 5.6) % 1;
      p.speed01 = sp01;
      p.rpm01 = Math.min(1, 0.16 + 0.58 * gearPos + 0.22 * Math.abs(carInput.throttle) * (sp01 < 0.03 ? 1 : 0.4));
      p.throttle01 = Math.abs(carInput.throttle);
      p.slip01 = ph.getSpeed() > 15 ? Math.max(ph.rearSlip * 0.85, ph.wheelspin * 0.45) : ph.wheelspin * 0.25;
      if (carInput.handbrake && ph.getSpeed() > 10) p.slip01 = Math.max(p.slip01, 0.65);
    }
    Audio.update(dt, p);
  }

  /* ================== следы шин и дым ================== */
  var SKID_MAX = 280;
  var skid = { ptr: 0, last: [null, null], car: null };
  var skidMesh = null, skidPos = null, smokePool = [], smokeIdx = 0;

  function setupEffects() {
    var geo = new T.BufferGeometry();
    skidPos = new Float32Array(SKID_MAX * 4 * 3);
    var idx = new Uint16Array(SKID_MAX * 6);
    for (var i = 0; i < SKID_MAX; i++) {
      var b = i * 4, o = i * 6;
      idx[o] = b; idx[o + 1] = b + 1; idx[o + 2] = b + 2; idx[o + 3] = b + 2; idx[o + 4] = b + 1; idx[o + 5] = b + 3;
    }
    geo.setAttribute('position', new T.BufferAttribute(skidPos, 3).setUsage(T.DynamicDrawUsage));
    geo.setIndex(new T.BufferAttribute(idx, 1));
    skidMesh = new T.Mesh(geo, new T.MeshBasicMaterial({ color: 0x0d0d0e, transparent: true, opacity: 0.5, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    skidMesh.frustumCulled = false;
    skidMesh.renderOrder = 2;
    scene.add(skidMesh);

    var c = document.createElement('canvas'); c.width = c.height = 64;
    var g = c.getContext('2d');
    var gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.5, 'rgba(240,240,240,0.42)'); gr.addColorStop(1, 'rgba(230,230,230,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    var tex = new T.CanvasTexture(c);
    for (var k = 0; k < 30; k++) {
      var sp = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false }));
      sp.visible = false;
      scene.add(sp);
      smokePool.push({ sp: sp, life: 0, ttl: 1, vx: 0, vy: 0, vz: 0, s0: 0.5, s1: 2.0 });
    }
  }

  function spawnSmoke(x, y, z, vx, vz) {
    var q = smokePool[smokeIdx]; smokeIdx = (smokeIdx + 1) % smokePool.length;
    q.sp.visible = true;
    q.sp.position.set(x + (Math.random() - 0.5) * 0.3, y + 0.15, z + (Math.random() - 0.5) * 0.3);
    q.life = 0; q.ttl = 0.8 + Math.random() * 0.5;
    q.vx = vx * 0.12 + (Math.random() - 0.5) * 0.8; q.vz = vz * 0.12 + (Math.random() - 0.5) * 0.8; q.vy = 0.6 + Math.random() * 0.8;
    q.s0 = 0.45 + Math.random() * 0.3; q.s1 = 1.9 + Math.random() * 0.9;
  }

  function updateSmoke(dt) {
    for (var i = 0; i < smokePool.length; i++) {
      var q = smokePool[i];
      if (!q.sp.visible) continue;
      q.life += dt;
      if (q.life >= q.ttl) { q.sp.visible = false; q.sp.material.opacity = 0; continue; }
      var t = q.life / q.ttl;
      q.sp.position.x += q.vx * dt; q.sp.position.y += q.vy * dt; q.sp.position.z += q.vz * dt;
      q.vy *= (1 - 0.8 * dt); q.vx *= (1 - 1.2 * dt); q.vz *= (1 - 1.2 * dt);
      var sc = q.s0 + (q.s1 - q.s0) * t;
      q.sp.scale.set(sc, sc, 1);
      q.sp.material.opacity = 0.34 * (1 - t) * Math.min(1, t * 8);
    }
  }

  function carEffects(car, dt) {
    var p = car.phys, d = car.dims;
    var speed = p.getSpeed();
    car._smT = (car._smT || 0) - dt;
    var slip = 0;
    if (speed > 8) {
      slip = Math.max(p.rearSlip * (p.vLong > 2 ? 1 : 0), p.wheelspin * 0.85);
      if (car.hb && speed > 12) slip = Math.max(slip, 0.8);
    }
    if (slip < 0.42) {
      if (skid.car === car) { skid.last[0] = null; skid.last[1] = null; }
      return;
    }
    var fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    var rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    for (var w = 0; w < 2; w++) {
      var sgn = w === 0 ? 1 : -1;
      var wx = p.x + rx * sgn * d.tx + fx * d.zr;
      var wz = p.z + rz * sgn * d.tx + fz * d.zr;
      var wy = groundHeight(wx, wz) + 0.035;
      var hw = 0.115, lx = rx * hw, lz = rz * hw;
      var cur = { x: wx, y: wy, z: wz, lx: lx, lz: lz };
      var last = (skid.car === car) ? skid.last[w] : null;
      if (last) {
        var dist = Math.hypot(wx - last.x, wz - last.z);
        if (dist > 0.22 && dist < 6) {
          var b = skid.ptr * 12;
          skidPos[b] = last.x + last.lx; skidPos[b + 1] = last.y; skidPos[b + 2] = last.z + last.lz;
          skidPos[b + 3] = last.x - last.lx; skidPos[b + 4] = last.y; skidPos[b + 5] = last.z - last.lz;
          skidPos[b + 6] = wx + lx; skidPos[b + 7] = wy; skidPos[b + 8] = wz + lz;
          skidPos[b + 9] = wx - lx; skidPos[b + 10] = wy; skidPos[b + 11] = wz - lz;
          skid.ptr = (skid.ptr + 1) % SKID_MAX;
          skidMesh.geometry.attributes.position.needsUpdate = true;
          skid.last[w] = cur;
        }
      } else {
        skid.last[w] = cur;
      }
      // дым
      if (car._smT <= 0 && (w === 0 || Math.random() < 0.5)) {
        var v = p.getWorldVelocity();
        spawnSmoke(wx, wy, wz, v.x, v.z);
        if (w === 1) car._smT = 0.05;
      }
    }
    skid.car = car;
  }

  /* ================== ввод ================== */
  function clearKeys() { for (var k in keys) keys[k] = false; }

  window.addEventListener('keydown', function (e) {
    if (e.code === 'Tab') {
      e.preventDefault();
      if (app.started) UI.toggleTablet();
      return;
    }
    if (e.code === 'Escape') {
      if (UI.isTabletOpen()) { e.preventDefault(); UI.closeTablet(); }
      return;
    }
    keys[e.code] = true;
    if (!app.started) return;
    if (e.code === 'KeyE' && !e.repeat) handleEnterExit();
    if (e.code === 'KeyM' && !e.repeat) UI.toast(Audio.toggleMute() ? 'Звук выключен' : 'Звук включён', 1100);
    if (e.code === 'Space') e.preventDefault();
  });
  window.addEventListener('keyup', function (e) { keys[e.code] = false; });
  window.addEventListener('blur', clearKeys);
  document.addEventListener('visibilitychange', function () { if (document.hidden) clearKeys(); });

  document.addEventListener('mousemove', function (e) {
    if (document.pointerLockElement === canvas) {
      cam.yaw -= e.movementX * 0.0024;
      cam.pitch = clamp(cam.pitch + e.movementY * 0.002, -0.15, 0.9);
      cam.lastMouse = app.time;
    }
  });
  canvas.addEventListener('mousedown', function () {
    if (app.started && !UI.isTabletOpen() && document.pointerLockElement !== canvas) {
      var pr = canvas.requestPointerLock && canvas.requestPointerLock();
      if (pr && pr.catch) pr.catch(function () {});
    }
  });
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  /* ================== API для планшета ================== */
  var uiGame = {
    world: world,
    spawnCar: spawnCarById,
    toggleLock: toggleLock,
    unloadCar: unloadCar,
    getServerCars: serverListData,
    onTabletToggle: function (open) {
      clearKeys();
      if (open) {
        if (document.pointerLockElement === canvas && document.exitPointerLock) document.exitPointerLock();
      } else if (app.started) {
        var pr = canvas.requestPointerLock && canvas.requestPointerLock();
        if (pr && pr.catch) pr.catch(function () {});
      }
    }
  };

  /* ================== запуск ================== */
  function startGame() {
    if (app.started) return;
    app.started = true;
    UI.hideStart();
    UI.showHUD();
    Audio.start();
    cam.yaw = player.yaw; cam.pitch = 0.23; cam.lastMouse = -100; cam.init = false;
    var pr = canvas.requestPointerLock && canvas.requestPointerLock();
    if (pr && pr.catch) pr.catch(function () {});
  }

  function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  }
  window.addEventListener('resize', onResize);

  /* ================== главный цикл ================== */
  function update(dt) {
    app.time += dt;
    app.lastDt = dt;
    var allowed = app.started && !UI.isTabletOpen();
    var thr = allowed ? ((keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0)) : 0;
    var st = allowed ? ((keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0)) : 0;
    var hb = allowed && !!keys.Space;
    carInput.throttle = thr; carInput.steer = st; carInput.handbrake = hb;

    app.physAcc += dt;
    var steps = 0;
    while (app.physAcc >= PHYS_DT && steps < 8) { stepPhysics(PHYS_DT); app.physAcc -= PHYS_DT; steps++; }
    if (steps >= 8) app.physAcc = 0;

    if (player.mode === 'foot') {
      updateFoot(dt, allowed);
    } else if (player.car) {
      var cp = player.car.phys;
      player.x = cp.x; player.z = cp.z; player.yaw = cp.yaw;
      player.y = player.car.y || 0;
    }

    for (var i = 0; i < cars.length; i++) {
      cars[i].updateVisual(dt, groundHeight);
      carEffects(cars[i], dt);
    }
    updateSmoke(dt);
    if (world.waterNormal) { world.waterNormal.offset.x -= dt * 0.010; world.waterNormal.offset.y -= dt * 0.006; }
    updateWalkers(dt);

    for (var b = 0; b < bots.length; b++) {
      if (bots[b].kind === 'driver' && bots[b].car) {
        var c = bots[b].car;
        bots[b].label.position.set(c.phys.x, (c.y || 0) + 2.35, c.phys.z);
      }
    }

    updateCamera(dt);
    updateHUD(dt);
    updateAudio(dt);
  }

  var lastT = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, Math.max(0.0005, (now - lastT) / 1000));
    lastT = now;
    if (!app.started) return;
    update(dt);
    renderer.render(scene, camera);
  }

  /* ================== инициализация ================== */
  player.rig = buildHuman(PLAYER_COLORS);
  player.mesh = player.rig.group;
  scene.add(player.mesh);
  player.y = groundHeight(player.x, player.z);
  player.mesh.position.set(player.x, player.y, player.z);
  player.mesh.rotation.y = player.yaw;

  setupParkedCars();
  setupBots();
  setupEffects();

  UI.init(uiGame);
  UI.showSpeedo(false);
  refreshServers();

  document.getElementById('playBtn').addEventListener('click', startGame);

  // отладочный доступ из консоли
  window.__blackusa = { app: app, player: player, cars: cars, bots: bots, world: world, cam: cam, spawn: spawnCarById, ui: UI, camera: camera, scene: scene, renderer: renderer };

  requestAnimationFrame(frame);
})();
