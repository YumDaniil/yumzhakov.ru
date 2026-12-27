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
  var Net = window.BlackUSANet;
  var QS = new URLSearchParams(window.location.search);
  var NET_ROOM = (QS.get('room') || 'gorod').slice(0, 24) || 'gorod';
  var NET_URL = QS.get('server') || null;
  // ---- мобильное устройство (телефон/планшет) ----
  var MOBILE = (function () {
    try {
      var q = QS.get('touch');
      if (q === '1') return true;
      if (q === '0') return false;
      var ua = navigator.userAgent || '';
      var touch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
      var uaMob = /Android|iPhone|iPad|iPod|Mobile|Tablet|PlayBook|Silk|HarmonyOS/i.test(ua) ||
                  (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
      var coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
      return !!(touch && (uaMob || coarse));
    } catch (e) { return false; }
  })();
  if (window.BlackUSAHuman) window.BlackUSAHuman.quality = MOBILE ? 0.7 : 1;   // на телефоне меньше сегментов, без рельефа
  var stick = { active: false, id: -1, x: 0, y: 0 };   // x: -1..1 (вправо +), y: -1..1 (вверх -)
  var mobGas = false, mobBrake = false;

  var ADM_CODE = '8632';                 // служебный код (совпадает с серверным)
  var admAuthedFlag = false;             // вход в служебную панель подтверждён в этой сессии
  var admInvis = false;                  // невидимость
  var admFly = false;                    // полёт
  var PHYS_DT = 1 / 120;
  var MAX_SERVER_CARS = 24;
  var PLAYER_COLORS = { skin: 0xe6b38c, jacket: 0x2b4f86, pants: 0x283248, shoes: 0x2f3338, cap: 0xd0442f, hair: 0x2a2018, sex: 'm' };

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
    name: 'Стас Ветров', firstName: 'Стас', surname: 'Ветров', sex: 'm',
    x: world.start.x, z: world.start.z, y: 0, yaw: world.start.yaw || 0,
    speed: 0, moveAmt: 0, mode: 'foot', car: null, animPhase: 0, rig: null, mesh: null
  };

  /* ================== персонаж (детальная «человеческая» фигура v5) ================== */
  function matC(c, r) { return new T.MeshStandardMaterial({ color: c, roughness: r == null ? 0.85 : r, metalness: 0.02 }); }

  var _humanTex = null;
  function humanTex(kind) {
    if (!_humanTex) _humanTex = {};
    if (_humanTex[kind]) return _humanTex[kind];
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var g = c.getContext('2d'), i;
    var seed = 7;
    function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128);
    if (kind === 'skin') {
      for (i = 0; i < 900; i++) { g.fillStyle = 'rgba(150,100,80,' + (0.03 + rnd() * 0.05) + ')'; g.fillRect(rnd() * 128, rnd() * 128, 2, 2); }
    } else if (kind === 'denim') {
      g.strokeStyle = 'rgba(0,0,0,0.16)'; g.lineWidth = 1;
      for (var k = -128; k < 256; k += 4) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 128, 128); g.stroke(); }
      for (i = 0; i < 600; i++) { g.fillStyle = 'rgba(255,255,255,' + rnd() * 0.10 + ')'; g.fillRect(rnd() * 128, rnd() * 128, 2, 1); }
    } else if (kind === 'jacket') {
      for (var q = 0; q < 128; q += 4) { g.fillStyle = (q / 4) % 2 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.05)'; g.fillRect(0, q, 128, 2); }
      for (i = 0; i < 900; i++) { g.fillStyle = 'rgba(0,0,0,' + rnd() * 0.09 + ')'; g.fillRect(rnd() * 128, rnd() * 128, 1.5, 1.5); }
    } else if (kind === 'canvas') {
      for (i = 0; i < 1400; i++) { g.fillStyle = 'rgba(0,0,0,' + (0.04 + rnd() * 0.08) + ')'; g.fillRect(rnd() * 128, rnd() * 128, 1.5, 1.5); }
      g.strokeStyle = 'rgba(255,255,255,0.14)'; for (var n = 0; n < 128; n += 8) { g.beginPath(); g.moveTo(0, n); g.lineTo(128, n); g.stroke(); }
    } else { // hair — штрихи волос
      g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 1;
      for (i = 0; i < 260; i++) { var hx = rnd() * 128, hy = rnd() * 128; g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx + (rnd() - 0.5) * 4, hy + 8 + rnd() * 8); g.stroke(); }
    }
    var t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping; t.encoding = T.sRGBEncoding; t.repeat.set(2, 2);
    _humanTex[kind] = t;
    return t;
  }

  function matT(c, r, tex) { return new T.MeshStandardMaterial({ color: c, roughness: r == null ? 0.85 : r, metalness: 0.02, map: humanTex(tex) }); }

  function buildHuman(colors) {
    if (window.BlackUSAHuman) return window.BlackUSAHuman.build(colors);   // новый человек (human.js)
    var MMc = window.MeshMerge;
    function darken(hex, k) { var c = new T.Color(hex); c.multiplyScalar(k); return c.getHex(); }
    function lighten(hex, k) { var c = new T.Color(hex); c.lerp(new T.Color(0xffffff), k); return c.getHex(); }
    var mats = {
      skin: matT(colors.skin, 0.56, 'skin'), skinD: matT(darken(colors.skin, 0.84), 0.6, 'skin'),
      jacket: matT(colors.jacket, 0.84, 'jacket'), jacketD: matT(darken(colors.jacket, 0.68), 0.88, 'jacket'),
      pants: matT(colors.pants, 0.92, 'denim'), pantsD: matT(darken(colors.pants, 0.68), 0.92, 'denim'),
      shoes: matT(colors.shoes, 0.55, 'canvas'), sole: matC(0xeeeee9, 0.7), white: matC(0xf6f6f4, 0.35),
      cap: matC(colors.cap == null ? 0x222831 : colors.cap, 0.82),
      capD: matC(darken(colors.cap == null ? 0x222831 : colors.cap, 0.72), 0.85),
      hair: matT(colors.hair || 0x2a2018, 0.88, 'hair'),
      dark: matC(0x14161a, 0.5), light: matC(0xdfe3e8, 0.8), steel: matC(0xb9bfc7, 0.3, 0.9),
      pupil: matC(0x12151a, 0.2), iris: matC(colors.iris || 0x4a3220, 0.22),
      lip: matC(colors.lips || 0xb0605a, 0.55), lip2: matC(lighten(colors.lips || 0xb0605a, 0.15), 0.5),
      lens: matC(0x1d2c3c, 0.08, 0.6)
    };
    function bx(w, h, d) { return new T.BoxGeometry(w, h, d); }
    function sp(r) { return new T.SphereGeometry(r, 16, 12); }
    function cap(r, len) { return new T.CapsuleGeometry(r, len, 4, 12); }
    function cy(rt, rb, h, seg) { return new T.CylinderGeometry(rt, rb, h, seg || 14); }
    function tor(r, tube) { return new T.TorusGeometry(r, tube, 8, 18); }
    function sc(g, x, y, z) { if (x != null) g.scale(x, y == null ? x : y, z == null ? x : z); return g; }
    function rot(g, x, y, z) { g.rotateX(x || 0); g.rotateY(y || 0); g.rotateZ(z || 0); return g; }
    function P(key, geo, x, y, z, rx, ry, rz) { return [key, geo, x, y, z, rx, ry, rz]; }

    function pack(parts) {
      var b = new MMc.Bucket(), keys = {}, i;
      for (i = 0; i < parts.length; i++) {
        var p = parts[i];
        b.add(p[0], p[1], p[2], p[3], p[4], p[5] || 0, p[6] || 0, p[7] || 0);
        keys[p[0]] = 1;
      }
      var g = new T.Group();
      for (var k in keys) {
        var geo = b.take(k);
        if (!geo) continue;
        var ms = new T.Mesh(geo, mats[k]);
        ms.castShadow = (k === 'jacket' || k === 'pants' || k === 'shoes' || k === 'skin' || k === 'cap' || k === 'hair');
        g.add(ms);
      }
      return g;
    }

    var group = new T.Group();

    /* ================= ноги ================= */
    function makeLeg(sign) {
      var hip = pack([
        P('pants', sc(sp(0.088), 1, 0.92, 1), 0, -0.055, 0),
        P('pants', cap(0.078, 0.27), 0, -0.215, 0)
      ]);
      hip.position.set(sign * 0.098, 0.95, 0);

      var knee = pack([
        P('pants', sp(0.058), 0, 0, 0.012),
        P('pants', cap(0.055, 0.245), 0, -0.175, 0),
        P('pants', sc(sp(0.052), 0.92, 1.35, 0.95), 0, -0.105, -0.02),
        P('pantsD', cy(0.06, 0.062, 0.05, 12), 0, -0.305, 0),
        P('light', cy(0.042, 0.044, 0.055, 12), 0, -0.36, 0)
      ]);
      knee.position.set(0, -0.44, 0);

      var foot = pack([
        P('shoes', sc(sp(0.056), 0.95, 0.62, 2.05), 0, 0.014, 0.065),
        P('shoes', sc(sp(0.048), 0.95, 0.95, 0.85), 0, 0.036, -0.04),
        P('white', sc(sp(0.045), 1.0, 0.5, 0.75), 0, 0.006, 0.168),
        P('light', cap(0.02, 0.04), 0, 0.052, 0.03, 0.35, 0, 0),
        P('sole', bx(0.098, 0.026, 0.27), 0, -0.03, 0.05),
        P('sole', sc(sp(0.03), 1.55, 0.42, 0.9), 0, -0.028, 0.183),
        P('sole', bx(0.094, 0.03, 0.055), 0, -0.028, -0.055),
        P('white', rot(cap(0.0032, 0.026), 0, 0, Math.PI / 2), 0, 0.056, 0.012),
        P('white', rot(cap(0.0032, 0.026), 0, 0, Math.PI / 2), 0, 0.048, 0.032),
        P('white', rot(cap(0.0032, 0.026), 0, 0, Math.PI / 2), 0, 0.04, 0.052),
        P('white', rot(cap(0.0032, 0.026), 0, 0, Math.PI / 2), 0, 0.032, 0.072),
        P('white', bx(0.03, 0.032, 0.01), 0, 0.078, -0.072)
      ]);
      foot.position.set(0, -0.467, 0.012);
      knee.add(foot);
      hip.add(knee);
      group.add(hip);
      return { hip: hip, knee: knee };
    }
    var legL = makeLeg(1), legR = makeLeg(-1);

    /* ================= таз, ремень, карманы ================= */
    group.add(pack([
      P('pants', sc(sp(0.145), 1.05, 0.72, 0.8), 0, 0.97, -0.005),
      P('dark', sc(cy(0.15, 0.152, 0.04, 18), 1, 1, 0.78), 0, 1.045, 0),
      P('steel', bx(0.045, 0.03, 0.016), 0, 1.045, 0.113),
      P('pantsD', bx(0.012, 0.045, 0.016), 0.095, 1.04, 0.098),
      P('pantsD', bx(0.012, 0.045, 0.016), -0.095, 1.04, 0.098),
      P('pantsD', bx(0.012, 0.045, 0.016), 0.095, 1.04, -0.098),
      P('pantsD', bx(0.012, 0.045, 0.016), -0.095, 1.04, -0.098),
      P('pantsD', bx(0.01, 0.075, 0.012), 0, 0.99, 0.105),
      P('pantsD', bx(0.08, 0.012, 0.014), 0.1, 0.985, 0.09, 0, 0, 0.4),
      P('pantsD', bx(0.08, 0.012, 0.014), -0.1, 0.985, 0.09, 0, 0, -0.4),
      P('pantsD', bx(0.08, 0.07, 0.012), 0.07, 0.955, -0.108),
      P('pantsD', bx(0.08, 0.07, 0.012), -0.07, 0.955, -0.108)
    ]));

    /* ================= торс (точка вращения — талия, 1.12 м) ================= */
    var torso = new T.Group();
    torso.position.set(0, 1.12, 0);
    group.add(torso);

    /* --- куртка --- */
    torso.add(pack([
      P('jacket', sc(sp(0.135), 1.02, 0.85, 0.72), 0, 0.04, 0),
      P('jacket', sc(sp(0.152), 1.14, 1.02, 0.68), 0, 0.21, 0.006),
      P('jacket', sc(sp(0.138), 1.04, 0.88, 0.66), 0, 0.275, -0.018),
      P('jacket', sc(sp(0.05), 2.0, 0.62, 0.8), 0, 0.4, -0.02),                     // трапеции (переход к шее)
      P('jacketD', sc(cy(0.150, 0.16, 0.075, 18), 1, 1, 0.72), 0, -0.02, 0),
      P('jacketD', rot(tor(0.062, 0.017), Math.PI / 2, 0, 0), 0, 0.408, 0.006),     // ворот
      P('jacketD', sc(sp(0.1), 1.28, 0.58, 0.74), 0, 0.375, -0.105),                // капюшон
      // молния по изгибу груди
      P('dark', bx(0.012, 0.065, 0.016), 0, 0.318, 0.1, 0.55, 0, 0),
      P('dark', bx(0.012, 0.065, 0.016), 0, 0.272, 0.122, 0.32, 0, 0),
      P('dark', bx(0.012, 0.075, 0.016), 0, 0.215, 0.137, 0.1, 0, 0),
      P('dark', bx(0.012, 0.075, 0.016), 0, 0.155, 0.134, -0.14, 0, 0),
      P('dark', bx(0.012, 0.07, 0.016), 0, 0.095, 0.116, -0.38, 0, 0),
      P('dark', bx(0.012, 0.06, 0.016), 0, 0.05, 0.104, -0.2, 0, 0),
      P('steel', bx(0.016, 0.028, 0.018), 0, 0.345, 0.088, 0.55, 0, 0),             // бегунок
      P('light', cap(0.0052, 0.075), 0.034, 0.3, 0.113, 0.3, 0, 0.05),              // шнурки
      P('light', cap(0.0052, 0.07), -0.034, 0.295, 0.115, 0.3, 0, -0.05),
      P('steel', cy(0.0065, 0.0065, 0.02, 8), 0.036, 0.243, 0.106),
      P('steel', cy(0.0065, 0.0065, 0.02, 8), -0.036, 0.24, 0.109),
      P('jacketD', bx(0.095, 0.014, 0.018), 0.082, 0.05, 0.108, 0, 0, 0.28),        // карманы
      P('jacketD', bx(0.095, 0.014, 0.018), -0.082, 0.05, 0.108, 0, 0, -0.28)
    ]));

    /* --- шея --- */
    torso.add(pack([
      P('skin', cy(0.044, 0.05, 0.11, 14), 0, 0.465, 0.006),
      P('skinD', cy(0.048, 0.055, 0.02, 14), 0, 0.42, 0.005)
    ]));

    /* --- руки --- */
    function makeArm(sign) {
      var sh = new T.Group();
      sh.position.set(sign * 0.235, 0.345, 0);
      sh.add(pack([
        P('jacket', sc(sp(0.06), 1.05, 0.95, 0.95), 0, 0, 0),
        P('jacket', cap(0.05, 0.16), 0, -0.115, 0)
      ]));
      var ep = [
        P('jacket', sp(0.046), 0, 0, 0),
        P('jacket', cap(0.043, 0.15), 0, -0.095, 0),
        P('jacketD', rot(tor(0.043, 0.011), Math.PI / 2, 0, 0), 0, -0.18, 0),
        P('skin', cy(0.028, 0.03, 0.035, 12), 0, -0.205, 0),
        P('skin', sc(sp(0.047), 0.55, 1.05, 0.95), 0, -0.256, 0.004),
        P('skin', cap(0.0088, 0.034), -0.028, -0.33, 0.004, 0.15, 0, 0),
        P('skin', cap(0.0088, 0.034), -0.0095, -0.333, 0.005, 0.15, 0, 0),
        P('skin', cap(0.0088, 0.034), 0.0095, -0.333, 0.005, 0.15, 0, 0),
        P('skin', cap(0.0088, 0.034), 0.028, -0.33, 0.004, 0.15, 0, 0),
        P('skin', cap(0.01, 0.03), -sign * 0.014, -0.272, 0.04, -0.55, 0, -sign * 0.35)
      ];
      if (sign === 1) {
        ep.push(P('dark', rot(tor(0.034, 0.011), Math.PI / 2, 0, 0), 0, -0.192, 0));
        ep.push(P('steel', rot(cy(0.02, 0.02, 0.014, 14), 0, 0, Math.PI / 2), sign * 0.036, -0.192, 0));
        ep.push(P('lens', rot(cy(0.015, 0.015, 0.004, 14), 0, 0, Math.PI / 2), sign * 0.044, -0.192, 0));
      }
      var el = pack(ep);
      el.position.set(0, -0.265, 0);
      sh.add(el);
      torso.add(sh);
      return { sh: sh, el: el };
    }
    var armL = makeArm(1), armR = makeArm(-1);

    /* ================= голова ================= */
    var head = new T.Group();
    head.position.set(0, 0.505, 0);
    torso.add(head);

    var hp = [
      // череп + лицо: одна основа и челюсть
      P('skin', sc(sp(0.098), 0.92, 1.12, 1.02), 0, 0.075, 0.004),
      P('skin', sc(sp(0.066), 1.0, 0.78, 1.03), 0, -0.015, 0.02),
      P('skin', sc(sp(0.03), 1.0, 0.82, 0.8), 0, -0.055, 0.058),              // подбородок
      // нос
      P('skin', cap(0.0095, 0.022), 0, 0.036, 0.093, -0.3, 0, 0),              // переносица
      P('skin', sc(sp(0.0145), 0.95, 0.85, 1.05), 0, 0.008, 0.103),            // кончик
      P('skinD', sp(0.0085), 0.011, 0.002, 0.094),                             // ноздри
      P('skinD', sp(0.0085), -0.011, 0.002, 0.094),
      // глаза
      P('white', sc(sp(0.018), 1, 1, 0.92), 0.034, 0.042, 0.074),
      P('white', sc(sp(0.018), 1, 1, 0.92), -0.034, 0.042, 0.074),
      P('iris', sc(sp(0.0092), 1, 1, 0.45), 0.034, 0.042, 0.0862),
      P('iris', sc(sp(0.0092), 1, 1, 0.45), -0.034, 0.042, 0.0862),
      P('pupil', sc(sp(0.0044), 1, 1, 0.45), 0.034, 0.042, 0.0895),
      P('pupil', sc(sp(0.0044), 1, 1, 0.45), -0.034, 0.042, 0.0895),
      P('white', sp(0.0022), 0.031, 0.0455, 0.0912),
      P('white', sp(0.0022), -0.037, 0.0455, 0.0912),
      P('skinD', sc(sp(0.019), 1.12, 0.5, 0.6), 0.034, 0.0515, 0.0742),        // верхнее веко
      P('skinD', sc(sp(0.019), 1.12, 0.5, 0.6), -0.034, 0.0515, 0.0742),
      P('skin', sc(sp(0.018), 1.08, 0.3, 0.5), 0.034, 0.031, 0.0742),          // нижнее веко
      P('skin', sc(sp(0.018), 1.08, 0.3, 0.5), -0.034, 0.031, 0.0742),
      // брови (горизонтальные, чуть наклонены)
      P('hair', rot(cap(0.0046, 0.026), 0, -0.22, Math.PI / 2 - 0.08), 0.037, 0.068, 0.0915),
      P('hair', rot(cap(0.0046, 0.026), 0, 0.22, Math.PI / 2 + 0.08), -0.037, 0.068, 0.0915),
      // губы и линия рта
      P('lip', sc(sp(0.016), 1.3, 0.32, 0.5), 0, -0.028, 0.079),
      P('lip2', sc(sp(0.015), 1.2, 0.4, 0.5), 0, -0.038, 0.077),
      P('skinD', bx(0.03, 0.003, 0.01), 0, -0.033, 0.0835),
      // уши
      P('skin', sc(sp(0.029), 0.3, 1.1, 0.68), 0.089, 0.042, -0.004),
      P('skin', sc(sp(0.029), 0.3, 1.1, 0.68), -0.089, 0.042, -0.004),
      P('skinD', sc(sp(0.016), 0.28, 0.85, 0.45), 0.092, 0.04, 0.0),
      P('skinD', sc(sp(0.016), 0.28, 0.85, 0.45), -0.092, 0.04, 0.0),
      P('skin', sp(0.0115), 0.088, 0.022, 0.0),
      P('skin', sp(0.0115), -0.088, 0.022, 0.0)
    ];
    if (colors.cap != null) {
      var dome = new T.SphereGeometry(0.106, 20, 10, 0, Math.PI * 2, 0, 1.15);
      dome.scale(1.0, 0.95, 1.02);
      hp.push(P('cap', dome, 0, 0.095, 0.0));
      hp.push(P('capD', rot(tor(0.094, 0.01), Math.PI / 2, 0, 0), 0, 0.13, 0.0));
      hp.push(P('cap', sc(sp(0.074), 1.3, 0.11, 1.0), 0, 0.132, 0.092, 0.16, 0, 0));
      hp.push(P('cap', sp(0.011), 0, 0.196, 0.0));
    } else {
      hp.push(P('hair', sc(sp(0.1), 0.95, 0.86, 1.0), 0, 0.113, -0.006));
      hp.push(P('hair', sc(sp(0.09), 0.92, 0.95, 0.7), 0, 0.05, -0.045));
      hp.push(P('hair', sc(sp(0.026), 0.55, 1.2, 0.95), 0.083, 0.068, 0.014));
      hp.push(P('hair', sc(sp(0.026), 0.55, 1.2, 0.95), -0.083, 0.068, 0.014));
      hp.push(P('hair', bx(0.011, 0.042, 0.024), 0.086, 0.036, 0.024));
      hp.push(P('hair', bx(0.011, 0.042, 0.024), -0.086, 0.036, 0.024));
      for (var fi = -2; fi <= 2; fi++) {
        var fx = fi * 0.025;
        hp.push(P('hair', cap(0.013, 0.016), fx, 0.124 - Math.abs(fx) * 0.12, 0.086 - Math.abs(fx) * 0.18, 0.5, 0, -fx * 1.1));
      }
    }
    if (colors.glasses) {
      hp.push(P('dark', bx(0.048, 0.03, 0.007), 0.034, 0.042, 0.0945));
      hp.push(P('dark', bx(0.048, 0.03, 0.007), -0.034, 0.042, 0.0945));
      hp.push(P('lens', bx(0.04, 0.023, 0.004), 0.034, 0.042, 0.0975));
      hp.push(P('lens', bx(0.04, 0.023, 0.004), -0.034, 0.042, 0.0975));
      hp.push(P('dark', bx(0.016, 0.006, 0.007), 0, 0.046, 0.095));
      hp.push(P('dark', bx(0.006, 0.007, 0.095), 0.086, 0.048, 0.04));
      hp.push(P('dark', bx(0.006, 0.007, 0.095), -0.086, 0.048, 0.04));
    }
    head.add(pack(hp));

    return { group: group, legL: legL.hip, legR: legR.hip, armL: armL.sh, armR: armR.sh,
      kneeL: legL.knee, kneeR: legR.knee, elbowL: armL.el, elbowR: armR.el, torso: torso, head: head };
  }

  function animHuman(rig, phase, amt, t) {
    if (window.BlackUSAHuman) { window.BlackUSAHuman.anim(rig, phase, amt, t); return; }
    var tt = t || 0;
    var sw = Math.sin(phase) * amt;
    var idle = 1 - amt;
    var br = Math.sin(tt * 1.9);
    rig.legL.rotation.x = -sw * 0.55;
    rig.legR.rotation.x = sw * 0.55;
    rig.kneeL.rotation.x = Math.max(0, Math.sin(phase + 0.85)) * 1.05 * amt + 0.05;
    rig.kneeR.rotation.x = Math.max(0, Math.sin(phase + 0.85 + Math.PI)) * 1.05 * amt + 0.05;
    rig.armL.rotation.x = sw * 0.52 + br * 0.018 * idle;
    rig.armR.rotation.x = -sw * 0.52 + br * 0.018 * idle;
    rig.armL.rotation.z = 0.09 * idle + br * 0.012 * idle;
    rig.armR.rotation.z = -0.09 * idle - br * 0.012 * idle;
    rig.elbowL.rotation.x = -(0.18 + Math.max(0, -sw) * 0.62);
    rig.elbowR.rotation.x = -(0.18 + Math.max(0, sw) * 0.62);
    rig.torso.rotation.x = -0.05 * amt + br * 0.006 * idle;
    rig.torso.rotation.y = sw * 0.06;
    rig.torso.rotation.z = Math.sin(tt * 0.7) * 0.012 * idle;
    rig.torso.position.y = 1.12 + Math.abs(Math.sin(phase)) * 0.018 * amt + br * 0.005 * idle;
    rig.head.rotation.x = br * 0.02 * idle + 0.03 * amt;
    rig.head.rotation.y = Math.sin(tt * 0.45) * 0.09 * idle - sw * 0.06;
  }

  function makeLabel(text, color) {
    var c = document.createElement('canvas'); c.width = 512; c.height = 112;
    var g = c.getContext('2d');
    var ff = '-apple-system, "SF Pro Display", "Segoe UI", Roboto, Arial, sans-serif';
    var fs = 56;
    g.font = '800 ' + fs + 'px ' + ff;
    var tw = g.measureText(text).width;
    if (tw > 460) fs = Math.max(26, Math.floor(56 * 460 / tw));
    g.font = '800 ' + fs + 'px ' + ff;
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
        var walkerLook = (b.name === 'Артём')
          ? { skin: 0xd9a57e, jacket: shirtCol, pants: 0x2a3140, shoes: 0xc9c9c4, cap: 0x222831, hair: 0x241c14, sex: 'm' }
          : { skin: 0xc9906a, jacket: shirtCol, pants: 0x3a3f4a, shoes: 0x1f2328, cap: null, hair: 0x120d09, glasses: true, sex: 'm' };
        var rig = buildHuman(walkerLook);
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
    queueSpawnNet(car);
    refreshServers();
    return car;
  }

  function toggleLock(id) {
    var c = findCar(id);
    if (!c) return;
    c.locked = !c.locked;
    if (c.netId && Net.isOnline()) Net.send({ t: 'doors', n: c.netId, l: c.locked ? 1 : 0 });
    UI.toast((c.locked ? 'Двери закрыты: ' : 'Двери открыты: ') + c.spec.name);
    refreshServers();
  }

  function unloadCar(id) {
    var c = findCar(id);
    if (!c || c.isBot) return;
    if (c.netId && Net.isOnline()) Net.send({ t: 'rmv', n: c.netId });
    var pIdx = pendingSpawns.indexOf(c); if (pIdx >= 0) pendingSpawns.splice(pIdx, 1);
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
    for (i = 0; i < cars.length; i++) {
      for (var rn in remoteCars) {
        var rce = remoteCars[rn].ent;
        if (Math.abs(cars[i].phys.x - rce.phys.x) > 13 || Math.abs(cars[i].phys.z - rce.phys.z) > 13) continue;
        window.CarCollision.resolvePair(cars[i], rce);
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
      if (MOBILE && stick.active) {
        var sm = Math.hypot(stick.x, stick.y);
        if (sm > 0.16) {
          var sxn = stick.x, syn = stick.y;
          ix += Math.sin(cam.yaw) * (-syn) + (-Math.cos(cam.yaw)) * sxn;
          iz += Math.cos(cam.yaw) * (-syn) + Math.sin(cam.yaw) * sxn;
        }
      }
    }
    var len = Math.hypot(ix, iz);
    var running = !!(keys.ShiftLeft || keys.ShiftRight);
    var analog = 1;
    if (MOBILE && stick.active) analog = clamp(Math.hypot(stick.x, stick.y), 0, 1);
    var targetSpeed = 0;
    if (len > 0.01) {
      ix /= len; iz /= len;
      targetSpeed = (running ? 6.4 : 3.4) * (analog < 0.25 ? 0.25 : analog);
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
    for (var rn in remoteCars) {
      var rcs = remoteCars[rn].ent.getCircles();
      for (j = 0; j < 2; j++) {
        var rox = player.x - rcs[j].x, roz = player.z - rcs[j].z;
        var rod = Math.hypot(rox, roz), rorr = rcs[j].r + r;
        if (rod < rorr && rod > 1e-6) { player.x = rcs[j].x + rox / rod * rorr; player.z = rcs[j].z + roz / rod * rorr; }
      }
    }
    var lim = world.bounds - 8;
    player.x = clamp(player.x, -lim, lim); player.z = clamp(player.z, -lim, lim);

    var gh = groundHeight(player.x, player.z);
    player.y += (gh - player.y) * Math.min(1, dt * 16);
    player.animPhase += player.speed * dt * 3.1;
    var amt = Math.min(1, player.speed / 3.2);
    player.moveAmt = amt;
    animHuman(player.rig, player.animPhase, amt, app.time);
    player.mesh.visible = !admInvis;
    player.mesh.position.set(player.x, player.y, player.z);
    player.mesh.rotation.y = player.yaw;
  }

  /* ================== полёт (служебный режим) ================== */
  function updateFly(dt, allowed) {
    var fwd = 0, side = 0, up = 0;
    if (allowed) {
      if (keys.KeyW) { fwd += 1; up += 1; }      // W (у) — вверх и вперёд
      if (keys.KeyE) up += 1;                    // E — вверх
      if (keys.KeyQ) up -= 1;                    // Q (й) — вниз
      if (keys.KeyS) { up -= 1; fwd -= 1; }      // S — вниз и назад
      if (keys.KeyA || keys.ArrowLeft) side += 1;
      if (keys.KeyD || keys.ArrowRight) side -= 1;
    }
    var fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
    var vx = fx * fwd + Math.cos(cam.yaw) * side;
    var vz = fz * fwd - Math.sin(cam.yaw) * side;
    var hsp = 13, vsp = 9;
    player.x += vx * hsp * dt; player.z += vz * hsp * dt;
    var lim = world.bounds - 8;
    player.x = clamp(player.x, -lim, lim); player.z = clamp(player.z, -lim, lim);
    player.y += up * vsp * dt;
    var gh = groundHeight(player.x, player.z) + 0.02;
    if (player.y < gh) player.y = gh;
    if (player.y > 420) player.y = 420;
    if (fwd !== 0 || side !== 0) {
      var ty = Math.atan2(vx, vz);
      player.yaw += clamp(wrapAngle(ty - player.yaw), -10 * dt, 10 * dt);
    }
    player.speed = 0; player.moveAmt = 0;
    animHuman(player.rig, player.animPhase, 0, app.time);
    player.mesh.visible = !admInvis;
    player.mesh.position.set(player.x, player.y, player.z);
    player.mesh.rotation.y = player.yaw;
  }

  function teleportPlayerTo(p) {
    if (!p || p.length < 4) return;
    var x = +p[0], y = +p[1], z = +p[2], yaw = +p[3];
    if (!isFinite(x) || !isFinite(z)) return;
    if (player.mode === 'car' && player.car) {
      var cp = player.car.phys;
      cp.x = x; cp.z = z; cp.yaw = yaw; cp.vLong = 0; cp.vLat = 0; cp.yawRate = 0; cp.steer = 0;
      player.car.y = null; player.car.yVel = 0;
    } else {
      player.x = x; player.z = z; player.yaw = isFinite(yaw) ? yaw : player.yaw;
      var gh = groundHeight(x, z);
      player.y = Math.max(gh, isFinite(y) ? y : gh);
      player.mesh.position.set(player.x, player.y, player.z);
      player.mesh.rotation.y = player.yaw;
    }
    cam.init = false;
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
    for (var id in remotePlayers) {
      var rp = remotePlayers[id];
      if (rp.init && !rp.drive && !rp.hidden) out.push({ x: rp.x, z: rp.z, yaw: rp.yaw, color: rp.color, kind: 'foot' });
    }
    for (var n in remoteCars) {
      var rc = remoteCars[n];
      out.push({ x: rc.x, z: rc.z, yaw: rc.yaw, color: '#ff9d5c', kind: 'car' });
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

  /* ================== сеть (мультиплеер) ================== */
  var remotePlayers = {};   // id -> { id, name, color, rig, label, x, z, y, yaw, tx, tz, ty, tyaw, amt, phase, drive, init }
  var remoteCars = {};      // netId -> { n, owner, ent, x, z, yaw, tx, tz, tyaw, v, steer, brake, locked, synced }
  var pendingSpawns = [];   // свои машины, ждущие ответа spawnOk
  var netSendAcc = 0, netSnapAcc = 0, netChipLast = '';

  var NET_JACKETS = [0x2b4f86, 0x3d7a4f, 0x8a4b2a, 0x5a3f7a, 0xb03a3a, 0x2f7d8c, 0xa8862c, 0x444a56];
  var NET_SKIN = [0xe6b38c, 0xd9a57e, 0xc9906a, 0xf0c7a2, 0x9c6a48];
  var NET_COLOR_LIST = ['#7fd4ff', '#ffb86b', '#9be28a', '#ff8fa3', '#c9a2ff', '#ffe07a'];
  var NET_CAPS = [0x222831, 0xd0442f, 0x2e6f4f, 0x3c4f8a, 0x6a6a6a];

  function hashStr(str) { var h = 0; for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0; return Math.abs(h); }

  var JACKET_MALE = 0x2b4f86, JACKET_FEMALE = 0xe06a9a;

  function netLook(name, id, gender) {
    var h = hashStr(name + '#' + id);
    return {
      skin: NET_SKIN[(h >> 3) % NET_SKIN.length],
      jacket: gender === 'f' ? JACKET_FEMALE : JACKET_MALE,
      pants: 0x2a3140, shoes: 0x2b2f35, hair: 0x2a2018,
      cap: (h & 1) ? NET_CAPS[(h >> 4) % NET_CAPS.length] : null,
      glasses: !(h & 1) && (((h >> 6) & 1) === 1),
      sex: gender === 'f' ? 'f' : 'm'
    };
  }

  function visibleOthersCount() {
    var n = 0;
    for (var id in remotePlayers) { var rp = remotePlayers[id]; if (rp && !rp.hidden) n++; }
    return n;
  }

  function refreshNetChip() {
    var el = document.getElementById('netChip');
    if (!el) return;
    var st = Net.status, txt, cls;
    if (st === 'online') {
      var others = visibleOthersCount();
      if (admInvis) {
        // невидимый админ виден на сервере только себе: остальные считают, что они одни
        txt = 'Сеть: ' + (others === 0 ? 'вы один' : (others === 1 ? '1 игрок' : others + ' игроков') + ' + вы');
      } else {
        var total = others + 1;   // скрытые (невидимые) другие игроки не считаются
        txt = 'Сеть: ' + (total > 1 ? 'игроков ' + total : 'вы один');
      }
      if (Net.latency > 0) txt += ' · ' + Net.latency + ' мс';
      cls = 'on';
    } else if (st === 'connecting') { txt = 'Сеть: подключение…'; cls = 'wait'; }
    else if (st === 'retry') { txt = 'Сеть: нет связи с сервером — переподключение…'; cls = 'wait'; }
    else { txt = 'Сеть: выкл'; cls = ''; }
    if (txt !== netChipLast) {
      netChipLast = txt;
      el.textContent = txt;
      el.className = 'netChip ' + cls;
    }
  }

  function ensureRemotePlayer(m) {
    if (!m || !m.id) return null;
    var name0 = String(m.name || 'Игрок').slice(0, 24);
    var rp0 = remotePlayers[m.id];
    if (rp0) {
      if (m.name && rp0.name !== name0) {
        rp0.name = name0;
        rp0.color = NET_COLOR_LIST[hashStr(name0 + '#' + m.id) % NET_COLOR_LIST.length];
        scene.remove(rp0.label);
        try { rp0.label.material.dispose(); } catch (e) {}
        rp0.label = makeLabel(name0, rp0.color);
        scene.add(rp0.label);
      }
      return rp0;
    }
    var name = name0;
    var gender = m.g === 'f' ? 'f' : 'm';
    var color = NET_COLOR_LIST[hashStr(name + '#' + m.id) % NET_COLOR_LIST.length];
    var rig = buildHuman(netLook(name, m.id, gender));
    var label = makeLabel(name, color);
    scene.add(rig.group); scene.add(label);
    var rp = { id: m.id, name: name, gender: gender, color: color, rig: rig, label: label,
      x: 0, z: 0, y: 0, yaw: 0, tx: 0, tz: 0, ty: 0, tyaw: 0, amt: 0, phase: 0, drive: false, hidden: false, init: false };
    remotePlayers[m.id] = rp;
    if (m.st) applyRemoteState(rp, m.st);
    return rp;
  }

  function applyRemoteState(rp, st) {
    if (!st || !rp) return;
    if (st.p && st.p.length >= 4) {
      var x = +st.p[0], y = +st.p[1], z = +st.p[2], yaw = +st.p[3];
      if (isFinite(x) && isFinite(z)) {
        rp.tx = x; rp.tz = z; rp.ty = isFinite(y) ? y : 0; rp.tyaw = isFinite(yaw) ? yaw : 0;
        if (!rp.init) { rp.x = rp.tx; rp.z = rp.tz; rp.y = rp.ty; rp.yaw = rp.tyaw; rp.init = true; }
      }
    }
    rp.amt = clamp(+st.a || 0, 0, 1);
    rp.drive = !!st.d;
    rp.hidden = !!st.h;
  }

  function removeRemotePlayer(id) {
    var rp = remotePlayers[id];
    if (!rp) return;
    scene.remove(rp.rig.group); scene.remove(rp.label);
    disposeObject(rp.rig.group);
    try { rp.label.material.dispose(); } catch (e) {}
    delete remotePlayers[id];
  }

  function addRemoteCar(m) {
    if (!m || m.n == null) return null;
    if (remoteCars[m.n]) return remoteCars[m.n];
    var specId = m.c && m.c.id;
    var spec = window.CAR_BY_ID[specId];
    if (!spec) return null;
    var x = +(m.c && m.c.x) || 0, z = +(m.c && m.c.z) || 0, yaw = +(m.c && m.c.yaw) || 0;
    var ent = new window.CarEntity(spec, x, z, yaw);
    ent.remote = true;
    scene.add(ent.model);
    var rc = { n: m.n, owner: m.o, ent: ent, x: x, z: z, yaw: yaw, tx: x, tz: z, tyaw: yaw,
      v: 0, steer: 0, brake: false, locked: !!m.l, synced: false };
    remoteCars[m.n] = rc;
    if (m.st) applyRemoteCarState(rc, m.st);
    ent.updateVisual(0.016, groundHeight);
    return rc;
  }

  function applyRemoteCarState(rc, st) {
    if (!st || !rc) return;
    var x = +st.x, z = +st.z, yaw = +st.yaw;
    if (isFinite(x) && isFinite(z)) { rc.tx = x; rc.tz = z; }
    if (isFinite(yaw)) rc.tyaw = yaw;
    rc.v = +st.v || 0; rc.steer = +st.s || 0; rc.brake = !!st.b;
    if (!rc.synced) { rc.x = rc.tx; rc.z = rc.tz; rc.yaw = rc.tyaw; rc.synced = true; }
  }

  function removeRemoteCar(n) {
    var rc = remoteCars[n];
    if (!rc) return;
    scene.remove(rc.ent.model);
    disposeObject(rc.ent.model);
    delete remoteCars[n];
  }

  function queueSpawnNet(car) {
    if (!car || !Net.ws) return;
    car._spawnAsked = true;
    pendingSpawns.push(car);
    Net.send({ t: 'spawn', c: { id: car.spec.id, x: +car.phys.x.toFixed(2), z: +car.phys.z.toFixed(2), yaw: +car.phys.yaw.toFixed(3) } });
  }

  function sendCarState(car) {
    var p = car.phys;
    Net.send({ t: 'car', n: car.netId, d: {
      x: +p.x.toFixed(2), z: +p.z.toFixed(2), yaw: +p.yaw.toFixed(3),
      v: +p.vLong.toFixed(1), s: +p.steer.toFixed(3), b: (p.braking > 0.05 || p.vLong < -0.2) ? 1 : 0
    } });
  }

  function updateRemote(dt) {
    var k = Math.min(1, dt * 11), k2 = Math.min(1, dt * 14);
    for (var id in remotePlayers) {
      var rp = remotePlayers[id];
      if (!rp.init) continue;
      rp.x += (rp.tx - rp.x) * k; rp.z += (rp.tz - rp.z) * k;
      rp.y += (rp.ty - rp.y) * k2;
      rp.yaw += wrapAngle(rp.tyaw - rp.yaw) * k2;
      var gy = groundHeight(rp.x, rp.z);
      rp.rig.group.visible = !rp.drive && !rp.hidden;
      rp.label.visible = !rp.drive && !rp.hidden;
      if (!rp.drive) {
        rp.phase += rp.amt * dt * 7.4;
        animHuman(rp.rig, rp.phase, rp.amt, app.time);
        rp.rig.group.position.set(rp.x, gy, rp.z);
        rp.rig.group.rotation.y = rp.yaw;
        rp.label.position.set(rp.x, gy + 2.1, rp.z);
      }
    }
    for (var n in remoteCars) {
      var rc = remoteCars[n], ent = rc.ent, cp = ent.phys;
      rc.x += (rc.tx - rc.x) * k; rc.z += (rc.tz - rc.z) * k;
      rc.yaw += wrapAngle(rc.tyaw - rc.yaw) * k2;
      cp.x = rc.x; cp.z = rc.z; cp.yaw = rc.yaw;
      cp.vLong = rc.v; cp.vLat = 0; cp.steer = rc.steer;
      cp.braking = rc.brake ? 1 : 0;
      cp.ax = 0;
      ent.hb = rc.brake;
      ent.updateVisual(dt, groundHeight);
    }
  }

  function netTick(dt) {
    if (!Net.isOnline()) return;
    netSendAcc += dt; netSnapAcc += dt;
    if (netSendAcc >= 1 / 15) {
      netSendAcc = 0;
      var msg = { t: 'st',
        p: [+player.x.toFixed(2), +player.y.toFixed(2), +player.z.toFixed(2), +player.yaw.toFixed(3)],
        a: +(player.mode === 'foot' ? player.moveAmt : 0).toFixed(2) };
      if (admInvis) msg.h = 1;
      if (player.mode === 'car' && player.car) {
        msg.d = 1;
        if (player.car.netId) {
          var cp = player.car.phys;
          msg.car = { n: player.car.netId, x: +cp.x.toFixed(2), z: +cp.z.toFixed(2), yaw: +cp.yaw.toFixed(3),
            v: +cp.vLong.toFixed(1), s: +cp.steer.toFixed(3), b: (cp.braking > 0.05 || cp.vLong < -0.2) ? 1 : 0 };
        }
      }
      Net.send(msg);
      refreshNetChip();   // счётчик игроков зависит от невидимости (hidden) — обновляем на лету
    }
    if (netSnapAcc >= 0.5) {
      netSnapAcc = 0;
      var own = serverCars();
      for (var i = 0; i < own.length; i++) if (own[i].netId) sendCarState(own[i]);
    }
  }

  function UItq(c) {
    UI.toast((c.locked ? 'Двери закрыты: ' : 'Двери открыты: ') + c.spec.name, 1500);
  }

  function setupNet() {
    Net.on('status', function () {
      refreshNetChip();
      // при потере связи убираем «замороженных» чужих игроков и машины с сервера
      if (Net.status === 'retry' || Net.status === 'off') {
        for (var rid in remotePlayers) removeRemotePlayer(rid);
        for (var rn in remoteCars) removeRemoteCar(rn);
      }
    });
    Net.on('error', function (m) {
      if (!m) return;
      if (m.m === 'room_full') UI.toast('Комната заполнена');
      else if (m.m === 'too_many_cars') UI.toast('На сервере слишком много машин');
      else if (m.m === 'banned') { UI.toast('Вас удалили с сервера — вход временно закрыт', 4000); Net.close(); }
      else if (m.m === 'kicked') { UI.toast('Вас кикнули с сервера', 3500); Net.close(); }
    });
    Net.on('welcome', function (m) {
      pendingSpawns = [];
      var ids = {}, i;
      if (m.players) for (i = 0; i < m.players.length; i++) ids[m.players[i].id] = 1;
      for (var id in remotePlayers) if (!ids[id]) removeRemotePlayer(id);
      if (m.players) for (i = 0; i < m.players.length; i++) {
        var rpW = ensureRemotePlayer(m.players[i]);
        if (rpW && m.players[i].st) applyRemoteState(rpW, m.players[i].st);
      }
      for (var n in remoteCars) removeRemoteCar(n);
      if (m.cars) for (i = 0; i < m.cars.length; i++) addRemoteCar(m.cars[i]);
      // свои машины заново регистрируем на сервере (после переподключения)
      var own = serverCars();
      for (i = 0; i < own.length; i++) { own[i].netId = 0; queueSpawnNet(own[i]); }
      if (admAuthedFlag) Net.send({ t: 'adm', cmd: 'auth', code: ADM_CODE });
      refreshNetChip();
    });
    Net.on('join', function (m) { var rpJ = ensureRemotePlayer(m); if (rpJ && m.st) applyRemoteState(rpJ, m.st); refreshNetChip(); });
    Net.on('leave', function (m) { removeRemotePlayer(m.id); refreshNetChip(); });
    Net.on('st', function (m) {
      var rp = remotePlayers[m.id] || ensureRemotePlayer({ id: m.id, name: 'Игрок', st: m.st });
      applyRemoteState(rp, m.st);
    });
    Net.on('spawn', function (m) { addRemoteCar(m); });
    Net.on('car', function (m) { var rc = remoteCars[m.n]; if (rc) applyRemoteCarState(rc, m.d); });
    Net.on('rmv', function (m) {
      removeRemoteCar(m.n);
      for (var i = 0; i < cars.length; i++) {
        if (cars[i].netId === m.n) {
          var c = cars[i];
          if (player.car === c) exitCar(true);
          c.driver = null;
          scene.remove(c.model); disposeObject(c.model);
          cars.splice(i, 1);
          refreshServers();
          break;
        }
      }
    });
    Net.on('doors', function (m) {
      var rc = remoteCars[m.n]; if (rc) rc.locked = !!m.l;
      for (var i = 0; i < cars.length; i++) {
        if (cars[i].netId === m.n) {
          var c = cars[i];
          if (c.locked !== !!m.l) { c.locked = !!m.l; UItq(c); refreshServers(); }
        }
      }
    });
    Net.on('tpto', function (m) { teleportPlayerTo(m.p); });
    Net.on('admOk', function () {
      admAuthedFlag = true;
      try { sessionStorage.setItem('blackusa_adm_' + player.name, '1'); } catch (e) {}
      UI.setAdmAuthed(true);
      UI.admCodeResult(true);
      UI.toast('Служебный доступ подтверждён', 1500);
    });
    Net.on('admErr', function (m) { UI.admCodeResult(false, m && m.m); });
    Net.on('admPlayers', function (m) { UI.admRenderPlayers(m.players); });
    Net.on('admCars', function (m) { UI.admRenderCars(m.cars); });
    Net.on('admBans', function (m) { UI.admRenderBans(m.bans); });
    Net.on('spawnOk', function (m) {
      var car = pendingSpawns.shift();
      if (!car) return;
      car.netId = m.n;
      if (car.locked) Net.send({ t: 'doors', n: m.n, l: 1 });
      sendCarState(car);
    });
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
    if (MOBILE) return;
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
    myNetId: function () { return Net.id; },
    admRefresh: function () {
      if (!Net.isOnline()) return;
      Net.send({ t: 'adm', cmd: 'players' });
      Net.send({ t: 'adm', cmd: 'cars' });
      Net.send({ t: 'adm', cmd: 'bans' });
    },
    admSubmit: function (code) {
      if (!Net.isOnline()) { UI.admCodeResult(false, 'offline'); return; }
      Net.send({ t: 'adm', cmd: 'auth', code: String(code) });
    },
    admKick: function (id) { Net.send({ t: 'adm', cmd: 'kick', id: id }); },
    admBan: function (id, name) { Net.send({ t: 'adm', cmd: 'ban', id: id, name: name || '' }); },
    admBanName: function (name) { Net.send({ t: 'adm', cmd: 'banname', name: name }); },
    admUnban: function (name) { Net.send({ t: 'adm', cmd: 'unban', name: name }); },
    admBringToMe: function (id) {
      Net.send({ t: 'adm', cmd: 'tpto', id: id, p: [+player.x.toFixed(2), +player.y.toFixed(2), +player.z.toFixed(2), +player.yaw.toFixed(3)] });
    },
    admGoTo: function (id) {
      var rp = remotePlayers[id];
      if (rp && rp.init) { teleportPlayerTo([rp.x, rp.y || 0, rp.z, rp.yaw]); return; }
      var list = (UI.debugState && UI.debugState.admPlayers) || [];
      for (var i = 0; i < list.length; i++) if (list[i].id === id) { teleportPlayerTo([list[i].x, 0, list[i].z, list[i].yaw || 0]); return; }
    },
    admDoors: function (n) {
      var list = (UI.debugState && UI.debugState.admCars) || [];
      for (var i = 0; i < list.length; i++) if (list[i].n === n) { Net.send({ t: 'adm', cmd: 'doors', n: n, l: list[i].l ? 0 : 1 }); return; }
    },
    admRm: function (n) { Net.send({ t: 'adm', cmd: 'rmv', n: n }); },
    admToggleInvis: function () {
      admInvis = !admInvis;
      refreshNetChip();
      UI.setAdmButtons(admInvis, admFly);
      UI.toast(admInvis ? 'Невидимость включена' : 'Невидимость выключена', 1500);
    },
    admToggleFly: function () {
      admFly = !admFly;
      UI.setAdmButtons(admInvis, admFly);
      UI.toast(admFly ? 'Полёт включён: W/E — вверх, Q — вниз' : 'Полёт выключен', 2200);
    },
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
    // сеть: подключаемся к серверу и входим в комнату под именем персонажа
    Net.configure({ room: NET_ROOM, name: player.name, gender: player.sex, url: NET_URL || undefined });
    Net.joinState = { p: [player.x, player.y, player.z, player.yaw], a: 0 };
    Net.connect();
    refreshNetChip();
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
    if (MOBILE) {
      var cv = document.getElementById('mobControls');
      if (cv) cv.classList.toggle('incar', player.mode === 'car');
      if (allowed && player.mode === 'car') {
        if (mobGas) thr += 1;
        if (mobBrake) thr -= 1;
        if (stick.active && Math.abs(stick.x) > 0.12) st += -clamp(stick.x, -1, 1);
        thr = clamp(thr, -1, 1); st = clamp(st, -1, 1);
      }
    }
    carInput.throttle = thr; carInput.steer = st; carInput.handbrake = hb;

    app.physAcc += dt;
    var steps = 0;
    while (app.physAcc >= PHYS_DT && steps < 8) { stepPhysics(PHYS_DT); app.physAcc -= PHYS_DT; steps++; }
    if (steps >= 8) app.physAcc = 0;

    if (player.mode === 'foot') {
      if (admFly) updateFly(dt, allowed); else updateFoot(dt, allowed);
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
    updateRemote(dt);
    netTick(dt);
    refreshNetChip();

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

  /* ================== экран создания персонажа ================== */
  var charNameEl = document.getElementById('charName');
  var charSurnameEl = document.getElementById('charSurname');
  var charErrEl = document.getElementById('charErr');
  var sex = 'm';
  var sexBtns = document.querySelectorAll('.sexBtn');
  function selectSex(sx) {
    sex = sx === 'f' ? 'f' : 'm';
    for (var i = 0; i < sexBtns.length; i++) sexBtns[i].classList.toggle('active', sexBtns[i].getAttribute('data-sex') === sex);
  }
  for (var sb = 0; sb < sexBtns.length; sb++) {
    (function (btn) { btn.addEventListener('click', function () { selectSex(btn.getAttribute('data-sex')); }); })(sexBtns[sb]);
  }
  try {
    var savedChar = JSON.parse(localStorage.getItem('blackusa_char') || 'null');
    if (savedChar && savedChar.name) {
      if (charNameEl) charNameEl.value = savedChar.name || '';
      if (charSurnameEl) charSurnameEl.value = savedChar.surname || '';
      selectSex(savedChar.sex === 'f' ? 'f' : 'm');
    }
  } catch (e) {}
  function showCharErr(t) {
    if (!charErrEl) return;
    charErrEl.textContent = t;
  }
  function submitCharacter() {
    var nm = (charNameEl && charNameEl.value || '').trim();
    var sn = (charSurnameEl && charSurnameEl.value || '').trim();
    var re = /^[А-Яа-яЁёA-Za-z][А-Яа-яЁёA-Za-z-]{1,15}$/;
    if (!re.test(nm)) { showCharErr('Имя: 2–16 букв, без пробелов и цифр'); if (charNameEl) charNameEl.focus(); return; }
    if (!re.test(sn)) { showCharErr('Фамилия: 2–16 букв, без пробелов и цифр'); if (charSurnameEl) charSurnameEl.focus(); return; }
    showCharErr('');
    player.firstName = nm; player.surname = sn; player.name = nm + ' ' + sn; player.sex = sex;
    try { localStorage.setItem('blackusa_char', JSON.stringify({ name: nm, surname: sn, sex: sex })); } catch (e) {}
    rebuildPlayerLook();
    try { admAuthedFlag = sessionStorage.getItem('blackusa_adm_' + player.name) === '1'; } catch (e) { admAuthedFlag = false; }
    if (UI.setAdmAuthed) UI.setAdmAuthed(admAuthedFlag);
    startGame();
  }

  // пересобрать персонажа под выбранный пол (синяя кофта у мужчин, розовая у женщин)
  function rebuildPlayerLook() {
    var cols = { skin: 0xe6b38c, jacket: player.sex === 'f' ? JACKET_FEMALE : JACKET_MALE, pants: 0x283248, shoes: 0x2f3338, cap: 0xd0442f, hair: 0x2a2018, sex: player.sex === 'f' ? 'f' : 'm' };
    if (player.mesh) { scene.remove(player.mesh); disposeObject(player.mesh); }
    player.rig = buildHuman(cols);
    player.mesh = player.rig.group;
    scene.add(player.mesh);
    player.mesh.position.set(player.x, player.y, player.z);
    player.mesh.rotation.y = player.yaw;
  }
  /* ================== мобильное управление ================== */
  function initMobile() {
    if (!MOBILE) return;
    document.body.classList.add('mobile');
    var stEl = document.getElementById('mobStick'), knob = document.getElementById('mobKnob');
    var R = 46;
    function applyStick(e) {
      var r = stEl.getBoundingClientRect();
      var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      var dx = e.clientX - cx, dy = e.clientY - cy;
      var d = Math.hypot(dx, dy);
      if (d > R) { dx = dx / d * R; dy = dy / d * R; }
      if (knob) knob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
      stick.x = dx / R; stick.y = dy / R;
    }
    function resetStick() {
      stick.active = false; stick.id = -1; stick.x = 0; stick.y = 0;
      if (knob) knob.style.transform = 'translate(0px,0px)';
    }
    stEl.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      stick.active = true; stick.id = e.pointerId;
      try { stEl.setPointerCapture(e.pointerId); } catch (err) {}
      applyStick(e);
    });
    stEl.addEventListener('pointermove', function (e) { if (stick.active && e.pointerId === stick.id) { e.preventDefault(); applyStick(e); } });
    stEl.addEventListener('pointerup', function (e) { if (e.pointerId === stick.id) resetStick(); });
    stEl.addEventListener('pointercancel', function (e) { if (e.pointerId === stick.id) resetStick(); });
    stEl.addEventListener('lostpointercapture', function (e) { if (e.pointerId === stick.id) resetStick(); });

    function bindHold(id, setter) {
      var b = document.getElementById(id);
      if (!b) return;
      b.addEventListener('pointerdown', function (e) {
        e.preventDefault(); setter(true); b.classList.add('down');
        try { b.setPointerCapture(e.pointerId); } catch (err) {}
      });
      var up = function () { setter(false); b.classList.remove('down'); };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    }
    bindHold('mobGas', function (v) { mobGas = v; });
    bindHold('mobBrake', function (v) { mobBrake = v; });

    var useBtn = document.getElementById('mobUse');
    if (useBtn) useBtn.addEventListener('pointerdown', function (e) {
      e.preventDefault(); e.stopPropagation();
      if (app.started && !UI.isTabletOpen()) handleEnterExit();
    });

    // обзор: перетаскивание пальцем по экрану (не по элементам управления)
    var lookId = -1, lx = 0, ly = 0;
    canvas.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse') return;
      if (!app.started || UI.isTabletOpen()) return;
      lookId = e.pointerId; lx = e.clientX; ly = e.clientY;
    });
    canvas.addEventListener('pointermove', function (e) {
      if (lookId !== e.pointerId) return;
      cam.yaw -= (e.clientX - lx) * 0.0045;
      cam.pitch = clamp(cam.pitch + (e.clientY - ly) * 0.003, -0.15, 0.9);
      cam.lastMouse = app.time;
      lx = e.clientX; ly = e.clientY;
    });
    function endLook(e) { if (e.pointerId === lookId) lookId = -1; }
    canvas.addEventListener('pointerup', endLook);
    canvas.addEventListener('pointercancel', endLook);
  }
  initMobile();

  document.getElementById('playBtn').addEventListener('click', submitCharacter);
  if (charNameEl) charNameEl.addEventListener('keydown', function (e) { if (e.code === 'Enter') { e.preventDefault(); if (charSurnameEl && charSurnameEl.value.trim() === '') charSurnameEl.focus(); else submitCharacter(); } });
  if (charSurnameEl) charSurnameEl.addEventListener('keydown', function (e) { if (e.code === 'Enter') { e.preventDefault(); submitCharacter(); } });
  setupNet();

  // отладочный доступ из консоли
  window.__blackusa = { app: app, player: player, cars: cars, bots: bots, world: world, cam: cam, spawn: spawnCarById, ui: UI, camera: camera, scene: scene, renderer: renderer, net: Net, remotePlayers: remotePlayers, remoteCars: remoteCars, pendingSpawns: pendingSpawns, toggleLock: toggleLock, unloadCar: unloadCar, adm: { state: function () { return { authed: admAuthedFlag, invis: admInvis, fly: admFly }; }, code: ADM_CODE }, mobile: MOBILE, stick: stick, mobFlags: function () { return { gas: mobGas, brake: mobBrake }; } };

  requestAnimationFrame(frame);
})();
