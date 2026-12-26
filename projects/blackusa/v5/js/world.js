/* BlackUSA v2 — мир: город 4×4 квартала с кольцевой дорогой, парк, озеро, холмы, серпантин.
   Графика: небо-градиент + облака, асфальт и тротуарная плитка (canvas-текстуры), разметка и
   «зебры», фасады с окнами (стекло отражает окружение), парапеты и вентблоки на крышах,
   цоколи зданий, деревья с двумя кронами и кусты, вода с картой нормалей. */
(function (global) {
  'use strict';
  var T = global.THREE;

  var RING = 240, RING_W = 20, STREETS = [-120, 0, 120], STREET_W = 14;
  var BLOCK_EDGES = [[-230, -127], [-113, -7], [7, 113], [127, 230]];
  var SIDEWALK_H = 0.14, WATER_Y = -1.6, LAKE = { x: 520, z: 520, r: 190 }, PEAK = { x: -560, z: -520 }, WORLD_HALF = 800;

  var KIND = [
    ['park', 'towers', 'towers', 'res5'],
    ['res5', 'downtownA', 'downtownB', 'mall'],
    ['res9', 'downtownC', 'downtownD', 'res5'],
    ['industrial', 'shops', 'shops', 'hospital']
  ];

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function smoothstep(a, b, t) { t = clamp((t - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function lerp(a, b, t) { return a + (b - a) * t; }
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
  function lin(v) { return Math.pow(v, 2.2); }

  /* ---------------- рельеф ---------------- */
  function terrainHeight(x, z) {
    var ax = Math.abs(x), az = Math.abs(z);
    if (ax <= 320 && az <= 320) return 0;
    var dx = Math.max(0, ax - 320), dz = Math.max(0, az - 320);
    var k = smoothstep(0, 110, Math.hypot(dx, dz));
    var h = 0;
    h += bump(x, z, PEAK.x, PEAK.z, 250, 36, 3.0);
    h += bump(x, z, 500, -500, 220, 18, 2.4);
    h += bump(x, z, -520, 520, 210, 14, 2.4);
    h -= bump(x, z, LAKE.x, LAKE.z, LAKE.r, 7.2, 4.0);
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

  /* ---------------- текстуры ---------------- */
  function makeCanvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h || w; return c; }
  function canvasTex(c) {
    var tex = new T.CanvasTexture(c);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.encoding = T.sRGBEncoding;
    tex.anisotropy = 4;
    return tex;
  }

  function windowTexture(style) {
    var S = 512;
    var c = makeCanvas(S), g = c.getContext('2d');
    var rnd = mulberry32(style.length * 977 + 5);
    var x, y, bx, fy;
    if (style === 'office') {
      g.fillStyle = '#b9c3cd'; g.fillRect(0, 0, S, S);
      for (fy = 0; fy < 4; fy++) {
        var y0 = fy * 128;
        for (bx = 0; bx < 4; bx++) {
          var x0 = bx * 128 + 7;
          var v = (bx * 7 + fy * 5) % 4;
          var gr = g.createLinearGradient(0, y0 + 6, 0, y0 + 94);
          if (v === 0) { gr.addColorStop(0, '#a9c2da'); gr.addColorStop(0.55, '#6383a3'); gr.addColorStop(1, '#42607d'); }
          else if (v === 1) { gr.addColorStop(0, '#93aec8'); gr.addColorStop(0.55, '#557593'); gr.addColorStop(1, '#3a5670'); }
          else if (v === 2) { gr.addColorStop(0, '#b6cbe0'); gr.addColorStop(0.55, '#6e8dab'); gr.addColorStop(1, '#4a6885'); }
          else { gr.addColorStop(0, '#7f9bb7'); gr.addColorStop(0.55, '#4b6a88'); gr.addColorStop(1, '#33495f'); }
          g.fillStyle = gr; g.fillRect(x0, y0 + 6, 114, 88);
          g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(x0, y0 + 6, 114, 5);
          g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(x0 + 8, y0 + 6, 14, 88);
          g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(x0, y0 + 6, 3, 88); g.fillRect(x0 + 111, y0 + 6, 3, 88);
        }
        g.fillStyle = '#a7b1bb'; g.fillRect(0, y0 + 94, S, 34);
        g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(0, y0 + 94, S, 4);
        g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(0, y0 + 122, S, 6);
      }
    } else if (style === 'res') {
      g.fillStyle = '#ece8e1'; g.fillRect(0, 0, S, S);
      for (var i = 0; i < 2600; i++) { g.fillStyle = 'rgba(0,0,0,' + (0.02 + rnd() * 0.04) + ')'; g.fillRect(rnd() * S, rnd() * S, 2, 2); }
      for (fy = 0; fy < 2; fy++) {
        var yb = fy * 256;
        g.fillStyle = 'rgba(0,0,0,0.09)'; g.fillRect(0, yb + 250, S, 4);
        g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(0, yb + 246, S, 3);
        for (bx = 0; bx < 4; bx++) {
          var wx = bx * 128 + 34, wy = yb + 54, ww = 60, wh = 108;
          var seed = (bx * 13 + fy * 29) % 7;
          g.fillStyle = '#f9f8f4'; g.fillRect(wx - 5, wy - 5, ww + 10, wh + 10);
          var wg = g.createLinearGradient(0, wy, 0, wy + wh);
          wg.addColorStop(0, '#93abc2'); wg.addColorStop(0.45, '#4f677f'); wg.addColorStop(1, '#33475c');
          g.fillStyle = wg; g.fillRect(wx, wy, ww, wh);
          if (seed < 3) { g.fillStyle = 'rgba(238,229,210,0.85)'; g.fillRect(wx, wy, ww, 26 + seed * 6); g.fillStyle = 'rgba(0,0,0,0.10)'; for (y = wy + 6; y < wy + 26 + seed * 6; y += 7) g.fillRect(wx, y, ww, 2); }
          else if (seed === 4) { g.fillStyle = 'rgba(210,214,220,0.8)'; for (y = wy + 2; y < wy + wh - 4; y += 9) g.fillRect(wx + 2, y, ww - 4, 4); }
          g.fillStyle = '#f3f2ee'; g.fillRect(wx + ww / 2 - 2, wy, 4, wh); g.fillRect(wx, wy + 46, ww, 3);
          g.fillStyle = '#c9c4b9'; g.fillRect(wx - 9, wy + wh + 6, ww + 18, 6);
          g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(wx - 9, wy + wh + 12, ww + 18, 3);
          if (seed === 5 || seed === 2) {
            g.fillStyle = '#c6cacf'; g.fillRect(wx + ww - 6, wy + wh - 12, 30, 20);
            g.fillStyle = '#9aa0a7'; for (x = 0; x < 4; x++) g.fillRect(wx + ww + 2, wy + wh - 6 + x * 4, 16, 2);
          }
          if ((bx + fy * 2) % 2 === 0 && fy === 1) {
            g.fillStyle = 'rgba(28,38,48,0.45)'; g.fillRect(wx - 9, wy + 56, ww + 18, 52);
            g.fillStyle = '#d9d5cc'; for (var b2 = 0; b2 < 12; b2++) g.fillRect(wx - 7 + b2 * 7, wy + 58, 2.5, 48);
            g.fillStyle = '#c7c2b7'; g.fillRect(wx - 11, wy + 56, ww + 22, 4);
          }
        }
      }
      g.fillStyle = 'rgba(0,0,0,0.05)';
      for (x = 0; x < S; x += 128) g.fillRect(x, 0, 2, S);
    } else if (style === 'mall') {
      g.fillStyle = '#e2e6ea'; g.fillRect(0, 0, S, S);
      g.fillStyle = '#b4bcc4'; g.fillRect(0, 0, S, 26);
      g.fillStyle = 'rgba(0,0,0,0.07)';
      for (x = 0; x < S; x += 64) g.fillRect(x, 0, 2, 196);
      g.fillRect(0, 98, S, 2);
      var mg = g.createLinearGradient(0, 200, 0, 482);
      mg.addColorStop(0, '#94afc8'); mg.addColorStop(0.45, '#57738f'); mg.addColorStop(1, '#3a5169');
      g.fillStyle = mg; g.fillRect(0, 200, S, 282);
      g.fillStyle = 'rgba(255,255,255,0.20)'; g.fillRect(0, 200, S, 6);
      g.fillStyle = 'rgba(255,255,255,0.08)';
      for (bx = 0; bx < 4; bx++) { g.beginPath(); g.moveTo(bx * 128 + 14, 200); g.lineTo(bx * 128 + 54, 200); g.lineTo(bx * 128 + 24, 482); g.lineTo(bx * 128 + 2, 482); g.closePath(); g.fill(); }
      g.fillStyle = '#cdd3d9';
      for (bx = 0; bx <= 4; bx++) g.fillRect(bx * 128 - 5, 196, 10, 288);
      g.fillRect(0, 334, S, 5); g.fillRect(0, 196, S, 6);
      g.fillStyle = '#2c3e50'; g.fillRect(2 * 128 + 22, 292, 84, 190);
      g.fillStyle = '#5d7d9c'; g.fillRect(2 * 128 + 30, 300, 32, 176); g.fillRect(2 * 128 + 66, 300, 32, 176);
      g.fillStyle = '#dfe3e7'; g.fillRect(2 * 128 + 60, 380, 4, 26);
      g.fillStyle = '#9aa2aa'; g.fillRect(0, 482, S, 30);
    } else {
      g.fillStyle = '#dfe3e6'; g.fillRect(0, 0, S, S);
      for (var s = 0; s < 32; s++) { g.fillStyle = s % 2 ? '#d2d6da' : '#e4e8eb'; g.fillRect(s * 16, 0, 16, S); g.fillStyle = 'rgba(0,0,0,0.10)'; g.fillRect(s * 16, 0, 2, S); }
      g.fillStyle = '#b4bbc1'; g.fillRect(0, 256, S, 10); g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(0, 0, S, 8);
      for (bx = 0; bx < 4; bx++) {
        var wx2 = bx * 128 + 30, wy2 = 40;
        g.fillStyle = '#eceff1'; g.fillRect(wx2 - 4, wy2 - 4, 74, 52);
        var ig = g.createLinearGradient(0, wy2, 0, wy2 + 44); ig.addColorStop(0, '#8ea6bf'); ig.addColorStop(1, '#3f566e');
        g.fillStyle = ig; g.fillRect(wx2, wy2, 66, 44);
        g.fillStyle = '#f1f3f5'; g.fillRect(wx2 + 31, wy2, 4, 44);
      }
      g.fillStyle = '#c6cbd0'; g.fillRect(256 + 12, 132, 220, 350);
      g.fillStyle = '#a3aab1'; for (y = 132; y < 482; y += 44) g.fillRect(268, y, 220, 4);
      g.fillStyle = '#8d949b'; g.fillRect(268, 470, 220, 12);
    }
    return canvasTex(c);
  }

  /* ---- вывески и первые этажи (витрины, лобби, подъезды) ---- */
  var SHOP_NAMES = ['КАФЕ', 'МАГАЗИН', 'АПТЕКА', 'ЦВЕТЫ', 'ПЕКАРНЯ', 'СПОРТ', 'КНИГИ', 'ПИЦЦА', 'БАНК', 'МОЙКА', 'САЛОН', 'ТАКСИ'];
  var SHOP_COLS = ['#c0392b', '#1f6fb2', '#2e8b57', '#d68910', '#8e44ad', '#16a085', '#c2185b', '#2c3e50'];

  function storefrontTexture(kind, variant) {
    var W2 = 512, H2 = 192;
    var c = makeCanvas(W2, H2), g = c.getContext('2d');
    var x, y;
    if (kind === 'shop') {
      g.fillStyle = '#2b2e33'; g.fillRect(0, 0, W2, H2);
      var col = SHOP_COLS[variant % SHOP_COLS.length];
      g.fillStyle = col; g.fillRect(10, 8, 250, 46);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(10, 50, 250, 4);
      g.fillStyle = '#ffffff'; g.font = '900 32px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(SHOP_NAMES[variant % SHOP_NAMES.length], 135, 32);
      g.fillStyle = '#e8ebee'; g.font = '700 15px Arial, sans-serif'; g.fillText('ОТКРЫТО 09:00–22:00', 392, 32);
      for (var p = 0; p < 3; p++) {
        var px = 8 + p * 168, pw = 160;
        g.fillStyle = '#c9ced3'; g.fillRect(px, 66, pw, 104);
        var gg = g.createLinearGradient(0, 70, 0, 166);
        gg.addColorStop(0, '#9fb9d1'); gg.addColorStop(0.5, '#57738f'); gg.addColorStop(1, '#31465c');
        g.fillStyle = gg; g.fillRect(px + 5, 71, pw - 10, 94);
        g.fillStyle = 'rgba(255,255,255,0.10)';
        g.beginPath(); g.moveTo(px + 18, 71); g.lineTo(px + 52, 71); g.lineTo(px + 22, 165); g.lineTo(px + 5, 165); g.closePath(); g.fill();
        g.fillStyle = 'rgba(255,230,170,0.22)'; g.fillRect(px + 12, 84, pw - 24, 26);
      }
      g.fillStyle = '#20242a'; g.fillRect(178, 70, 54, 100);
      g.fillStyle = '#6f8ba6'; g.fillRect(184, 76, 42, 88);
      g.fillStyle = '#e0e4e8'; g.fillRect(216, 116, 4, 18);
      g.fillStyle = '#3a3e44'; g.fillRect(0, 174, W2, 18);
    } else if (kind === 'lobby') {
      g.fillStyle = '#5b6068'; g.fillRect(0, 0, W2, H2);
      g.fillStyle = '#2a2d32'; g.fillRect(0, 0, W2, 34);
      g.fillStyle = '#e8c547'; g.font = '800 22px Arial, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillText('БИЗНЕС-ЦЕНТР', 26, 18);
      for (var k = 0; k < 4; k++) {
        var kx = k * 128 + 16;
        var lg = g.createLinearGradient(0, 40, 0, 174);
        lg.addColorStop(0, '#9db8d0'); lg.addColorStop(0.55, '#56728e'); lg.addColorStop(1, '#354a60');
        g.fillStyle = lg; g.fillRect(kx, 42, 96, 134);
        g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(kx + 10, 42, 18, 134);
      }
      g.fillStyle = '#8e959d';
      for (var col2 = 0; col2 < 5; col2++) g.fillRect(col2 * 128 - 6, 34, 14, 150);
      g.fillStyle = '#3a3e44'; g.fillRect(0, 176, W2, 16);
      g.fillStyle = '#22262b'; g.fillRect(2 * 128 + 22, 78, 86, 100);
      g.fillStyle = '#7793ae'; g.fillRect(2 * 128 + 28, 84, 74, 92);
    } else {
      g.fillStyle = '#dedad2'; g.fillRect(0, 0, W2, H2);
      g.fillStyle = 'rgba(0,0,0,0.14)'; g.fillRect(0, 176, W2, 16);
      for (var w = 0; w < 3; w++) {
        var wx = 26 + w * 170, wy = 62;
        g.fillStyle = '#f6f5f1'; g.fillRect(wx - 5, wy - 5, 90, 74);
        var rg = g.createLinearGradient(0, wy, 0, wy + 64); rg.addColorStop(0, '#92aabf'); rg.addColorStop(1, '#394f64');
        g.fillStyle = rg; g.fillRect(wx, wy, 80, 64);
        g.fillStyle = '#f1f0ec'; g.fillRect(wx + 38, wy, 4, 64);
        g.fillStyle = '#c9c4b9'; g.fillRect(wx - 7, wy + 68, 104, 5);
      }
      g.fillStyle = '#4a3a2a'; g.fillRect(2 * 170 + 12, 56, 64, 122);
      g.fillStyle = '#2d2419'; g.fillRect(2 * 170 + 18, 62, 52, 114);
      g.fillStyle = '#b9c0c7'; g.fillRect(2 * 170 + 8, 46, 72, 10);
      g.fillStyle = '#d8d4cc'; g.fillRect(2 * 170 + 62, 120, 5, 16);
    }
    return canvasTex(c);
  }

  function billboardTexture(ad) {
    var c = makeCanvas(512, 160), g = c.getContext('2d');
    var gr = g.createLinearGradient(0, 0, 512, 160);
    gr.addColorStop(0, ad.c1); gr.addColorStop(1, ad.c2);
    g.fillStyle = gr; g.fillRect(0, 0, 512, 160);
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 8; g.strokeRect(8, 8, 496, 144);
    g.fillStyle = '#ffffff'; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.font = '900 58px Arial, sans-serif'; g.fillText(ad.title, 30, 60);
    g.font = '700 21px Arial, sans-serif'; g.fillStyle = 'rgba(255,255,255,0.92)'; g.fillText(ad.sub, 32, 102);
    g.fillStyle = '#ffd23f'; g.fillRect(0, 142, 512, 18);
    return canvasTex(c);
  }

  function asphaltTexture() {
    var c = makeCanvas(256), g = c.getContext('2d');
    g.fillStyle = '#3b3f44'; g.fillRect(0, 0, 256, 256);
    var rnd = mulberry32(77);
    for (var i = 0; i < 5200; i++) {
      var v = 48 + Math.floor(rnd() * 40);
      g.fillStyle = 'rgba(' + v + ',' + (v + 2) + ',' + (v + 5) + ',' + (0.25 + rnd() * 0.35) + ')';
      g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 1.6, 1 + rnd() * 1.6);
    }
    for (var p = 0; p < 6; p++) {
      g.fillStyle = 'rgba(0,0,0,' + (0.05 + rnd() * 0.05) + ')';
      g.beginPath(); g.arc(rnd() * 256, rnd() * 256, 14 + rnd() * 28, 0, 7); g.fill();
    }
    return canvasTex(c);
  }

  function paverTexture() {
    var c = makeCanvas(256), g = c.getContext('2d');
    g.fillStyle = '#9a9e9f'; g.fillRect(0, 0, 256, 256);
    var rnd = mulberry32(13);
    for (var ty = 0; ty < 4; ty++) for (var tx = 0; tx < 4; tx++) {
      var v = 148 + Math.floor(rnd() * 22);
      g.fillStyle = 'rgb(' + v + ',' + (v + 2) + ',' + (v + 3) + ')';
      g.fillRect(tx * 64 + 2, ty * 64 + 2, 60, 60);
    }
    g.fillStyle = 'rgba(60,64,68,0.55)';
    for (var k = 0; k < 4; k++) { g.fillRect(k * 64, 0, 3, 256); g.fillRect(0, k * 64, 256, 3); }
    for (var i = 0; i < 1500; i++) {
      g.fillStyle = 'rgba(0,0,0,' + rnd() * 0.08 + ')';
      g.fillRect(rnd() * 256, rnd() * 256, 2, 2);
    }
    return canvasTex(c);
  }

  function grassTexture() {
    var c = makeCanvas(256), g = c.getContext('2d');
    g.fillStyle = '#5a7c46'; g.fillRect(0, 0, 256, 256);
    var rnd = mulberry32(31);
    for (var i = 0; i < 3600; i++) {
      g.fillStyle = rnd() < 0.5 ? 'rgba(80,120,60,0.5)' : 'rgba(104,140,72,0.45)';
      g.fillRect(rnd() * 256, rnd() * 256, 1.5, 2 + rnd() * 2);
    }
    return canvasTex(c);
  }

  function cloudTexture() {
    var c = makeCanvas(256, 128), g = c.getContext('2d');
    var rnd = mulberry32(5);
    for (var i = 0; i < 16; i++) {
      var x = 50 + rnd() * 156, y = 42 + rnd() * 44, r = 22 + rnd() * 34;
      var gr = g.createRadialGradient(x, y, 2, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
    var tex = new T.CanvasTexture(c); tex.encoding = T.sRGBEncoding;
    return tex;
  }

  function waterNormalTexture() {
    var N = 128, c = makeCanvas(N), g = c.getContext('2d');
    var h = new Float32Array(N * N);
    var x, y;
    for (y = 0; y < N; y++) for (x = 0; x < N; x++) {
      var u = x / N * Math.PI * 2, v = y / N * Math.PI * 2;
      h[y * N + x] = Math.sin(u * 2 + Math.sin(v * 3) * 0.8) * 0.5 + Math.sin(v * 3 + u) * 0.35 + Math.sin((u + v) * 5) * 0.12;
    }
    var img = g.createImageData(N, N);
    for (y = 0; y < N; y++) for (x = 0; x < N; x++) {
      var dx = h[y * N + (x + 1) % N] - h[y * N + (x + N - 1) % N];
      var dy = h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x];
      var nx = -dx * 2.0, ny = -dy * 2.0, nz = 1;
      var l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      var o = (y * N + x) * 4;
      img.data[o] = (nx * 0.5 + 0.5) * 255; img.data[o + 1] = (ny * 0.5 + 0.5) * 255; img.data[o + 2] = (nz * 0.5 + 0.5) * 255; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    var tex = new T.CanvasTexture(c);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(16, 16);
    return tex;
  }

  function scaleBoxUV(geo, w, d, h, tileW, tileH, topTile) {
    var uv = geo.attributes.uv;
    for (var i = 0; i < 24; i++) {
      var face = Math.floor(i / 4); // 0 px,1 nx,2 py,3 ny,4 pz,5 nz
      var u = uv.getX(i), v = uv.getY(i);
      if (face === 0 || face === 1) uv.setXY(i, u * (d / tileW), v * (h / tileH));
      else if (face === 4 || face === 5) uv.setXY(i, u * (w / tileW), v * (h / tileH));
      else if (topTile && (face === 2 || face === 3)) uv.setXY(i, u * (w / topTile), v * (d / topTile));
    }
    uv.needsUpdate = true;
  }
  function scalePlaneUV(geo, w, h, tile) {
    var uv = geo.attributes.uv;
    for (var i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / tile), uv.getY(i) * (h / tile));
    uv.needsUpdate = true;
  }

  /* ---------------- застройка ---------------- */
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
  var COLORS = ['#a4a9b0', '#b2b8bf', '#979ea6', '#bdb5a7', '#8b939c', '#a9a39a'];
  var TOWER_COLORS = ['#7a97b8', '#7090b2', '#86a2c1', '#7c9ab9', '#6b8aad'];
  var ROOF_COLORS = ['#565c64', '#60666e', '#4c525a'];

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
    tex.store = {
      lobby: [storefrontTexture('lobby', 0), storefrontTexture('lobby', 1)],
      shop: [storefrontTexture('shop', 0), storefrontTexture('shop', 1), storefrontTexture('shop', 2), storefrontTexture('shop', 3), storefrontTexture('shop', 4), storefrontTexture('shop', 5)],
      entry: [storefrontTexture('entry', 0)]
    };
    var asphaltTex = asphaltTexture(), paverTex = paverTexture(), grassTex = grassTexture();
    world.waterNormal = waterNormalTexture();

    /* ---- небо-градиент и облака ---- */
    buildSky(scene, world);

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
      var r = 0.34, g = 0.46, b = 0.26;
      var n = 0.5 + 0.5 * Math.sin(vx * 0.05 + Math.cos(vz * 0.04) * 2.1);
      r += n * 0.05; g += n * 0.06; b += n * 0.02;
      var n2 = 0.5 + 0.5 * Math.sin(vx * 0.21 + vz * 0.17);
      r += n2 * 0.03; g += n2 * 0.035;
      if (h > 16) { var t = clamp((h - 16) / 14, 0, 1); r = r * (1 - t) + 0.44 * t; g = g * (1 - t) + 0.45 * t; b = b * (1 - t) + 0.37 * t; }
      var dl = Math.hypot(vx - LAKE.x, vz - LAKE.z);
      if (dl < LAKE.r + 110 && h < 0.5 && h > WATER_Y - 1.0) {
        var ts = clamp(1 - Math.abs(h - (WATER_Y + 1.1)) / 1.2, 0, 1);
        r = r * (1 - ts) + 0.82 * ts; g = g * (1 - ts) + 0.75 * ts; b = b * (1 - ts) + 0.56 * ts;
      }
      if (h < WATER_Y - 0.4) { r = 0.16; g = 0.27; b = 0.33; }
      colors[i * 3] = lin(r); colors[i * 3 + 1] = lin(g); colors[i * 3 + 2] = lin(b);
    }
    tGeo.setAttribute('color', new T.BufferAttribute(colors, 3));
    tGeo.computeVertexNormals();
    var terrain = new T.Mesh(tGeo, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }));
    terrain.receiveShadow = true;
    scene.add(terrain);

    /* ---- озеро ---- */
    var waterMat = new T.MeshStandardMaterial({
      color: 0x2e6f9e, roughness: 0.07, metalness: 0.55, envMapIntensity: 1.5,
      normalMap: world.waterNormal, normalScale: new T.Vector2(0.4, 0.4)
    });
    world.waterMat = waterMat;
    var water = new T.Mesh(new T.CircleGeometry(211, 72), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(LAKE.x, WATER_Y, LAKE.z);
    scene.add(water);

    /* ---- дороги ---- */
    var roadMat = new T.MeshStandardMaterial({ map: asphaltTex, roughness: 0.94, metalness: 0.0, envMapIntensity: 0.5 });
    var roadMat2 = roadMat.clone(); roadMat2.color = new T.Color(0xdfe3e8);
    function roadPlane(x0, x1, z0, z1, y, mat) {
      var w = x1 - x0, d = z1 - z0;
      var geo = new T.PlaneGeometry(w, d);
      scalePlaneUV(geo, w, d, 7);
      var m = new T.Mesh(geo, mat || roadMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
      m.receiveShadow = true;
      scene.add(m);
      return m;
    }
    var HW = RING_W / 2, HI = RING - HW;
    roadPlane(-RING - HW, RING + HW, HI, RING + HW, 0.04);
    roadPlane(-RING - HW, RING + HW, -RING - HW, -HI, 0.04);
    roadPlane(HI, RING + HW, -HI, HI, 0.04);
    roadPlane(-RING - HW, -HI, -HI, HI, 0.04);
    world.roads.push({ x0: -RING - HW, x1: RING + HW, z0: HI, z1: RING + HW, kind: 'ring' });
    world.roads.push({ x0: -RING - HW, x1: RING + HW, z0: -RING - HW, z1: -HI, kind: 'ring' });
    world.roads.push({ x0: HI, x1: RING + HW, z0: -HI, z1: HI, kind: 'ring' });
    world.roads.push({ x0: -RING - HW, x1: -HI, z0: -HI, z1: HI, kind: 'ring' });
    for (var si = 0; si < 3; si++) {
      var sx = STREETS[si];
      roadPlane(sx - STREET_W / 2, sx + STREET_W / 2, -HI, HI, 0.045);
      world.roads.push({ x0: sx - STREET_W / 2, x1: sx + STREET_W / 2, z0: -HI, z1: HI, kind: 'street' });
      roadPlane(-HI, HI, sx - STREET_W / 2, sx + STREET_W / 2, 0.045);
      world.roads.push({ x0: -HI, x1: HI, z0: sx - STREET_W / 2, z1: sx + STREET_W / 2, kind: 'street' });
    }

    /* ---- разметка: прерывистые линии, «зебры», жёлтая осевая ---- */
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
    var dashMat = new T.MeshStandardMaterial({ color: 0xe2e5e8, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    var dashes = new T.InstancedMesh(dashGeo, dashMat, dashList.length);
    var dummy = new T.Object3D();
    for (var di = 0; di < dashList.length; di++) {
      var dd = dashList[di];
      dummy.position.set(dd.x, 0.062, dd.z);
      dummy.rotation.set(0, dd.rot, 0);
      dummy.updateMatrix();
      dashes.setMatrixAt(di, dummy.matrix);
    }
    dashes.instanceMatrix.needsUpdate = true;
    scene.add(dashes);

    var zebra = [];
    var halfSt = STREET_W / 2, zOff = halfSt + 2.4;
    for (var zi = 0; zi < 3; zi++) for (var zj = 0; zj < 3; zj++) {
      var icx = STREETS[zi], icz = STREETS[zj];
      for (var sx2 = -5.4; sx2 <= 5.41; sx2 += 1.2) {
        zebra.push({ x: icx + sx2, z: icz - zOff, rot: 0 });
        zebra.push({ x: icx + sx2, z: icz + zOff, rot: 0 });
        zebra.push({ x: icx - zOff, z: icz + sx2, rot: Math.PI / 2 });
        zebra.push({ x: icx + zOff, z: icz + sx2, rot: Math.PI / 2 });
      }
    }
    var zebraGeo = new T.PlaneGeometry(0.62, 3.1); zebraGeo.rotateX(-Math.PI / 2);
    var zebraMesh = new T.InstancedMesh(zebraGeo, dashMat, zebra.length);
    for (var zb = 0; zb < zebra.length; zb++) {
      dummy.position.set(zebra[zb].x, 0.064, zebra[zb].z);
      dummy.rotation.set(0, zebra[zb].rot, 0);
      dummy.updateMatrix();
      zebraMesh.setMatrixAt(zb, dummy.matrix);
    }
    zebraMesh.instanceMatrix.needsUpdate = true;
    scene.add(zebraMesh);

    var yellow = new T.MeshStandardMaterial({ color: 0xd8b73c, roughness: 0.8 });
    for (var yl = 0; yl < 4; yl++) {
      for (var o2 = -1; o2 <= 1; o2 += 2) {
        var bar = yl < 2 ? new T.Mesh(new T.BoxGeometry(RING * 2, 0.02, 0.16), yellow) : new T.Mesh(new T.BoxGeometry(0.16, 0.02, RING * 2), yellow);
        bar.position.set(
          yl === 0 ? 0 : (yl === 1 ? 0 : (yl === 2 ? RING + o2 * 0.3 : -RING - o2 * 0.3)),
          0.064,
          yl === 0 ? RING + o2 * 0.3 : (yl === 1 ? -RING - o2 * 0.3 : 0)
        );
        scene.add(bar);
      }
    }

    /* ---- кварталы ---- */
    var walkMat = new T.MeshStandardMaterial({ map: paverTex, roughness: 0.95, metalness: 0.0, envMapIntensity: 0.4 });
    var grassMat = new T.MeshStandardMaterial({ map: grassTex, roughness: 1 });
    var asphaltMat = roadMat2;
    var pondMat = waterMat;
    var roofMats = ROOF_COLORS.map(function (c) { return new T.MeshStandardMaterial({ color: c, roughness: 0.95 }); });

    var blocks = blockRects();
    for (var bi = 0; bi < blocks.length; bi++) {
      var blk = blocks[bi];
      var bw = blk.x1 - blk.x0, bd = blk.z1 - blk.z0;
      var bcx = (blk.x0 + blk.x1) / 2, bcz = (blk.z0 + blk.z1) / 2;
      world.blocks.push({ x0: blk.x0, x1: blk.x1, z0: blk.z0, z1: blk.z1, kind: blk.kind });

      var slabGeo = new T.BoxGeometry(bw, SIDEWALK_H, bd);
      scaleBoxUV(slabGeo, bw, bd, SIDEWALK_H, 4, 4, 3.2);
      var slab = new T.Mesh(slabGeo, walkMat);
      slab.position.set(bcx, SIDEWALK_H / 2, bcz);
      slab.receiveShadow = true;
      scene.add(slab);

      var plan = PLANS[blk.kind];
      if (blk.kind === 'park') {
        world.parks.push({ x0: blk.x0, x1: blk.x1, z0: blk.z0, z1: blk.z1, kind: 'park' });
        var lawnGeo = new T.PlaneGeometry(bw - 10, bd - 10); scalePlaneUV(lawnGeo, bw - 10, bd - 10, 4);
        var lawn = new T.Mesh(lawnGeo, grassMat);
        lawn.rotation.x = -Math.PI / 2; lawn.position.set(bcx, SIDEWALK_H + 0.012, bcz); lawn.receiveShadow = true;
        scene.add(lawn);
        var pond = new T.Mesh(new T.CircleGeometry(11, 36), pondMat);
        pond.rotation.x = -Math.PI / 2; pond.position.set(bcx, SIDEWALK_H + 0.03, bcz + 4);
        scene.add(pond);
        world.ponds = world.ponds || [];
        world.ponds.push({ x: bcx, z: bcz + 4, r: 11 });
        var pathMat = new T.MeshStandardMaterial({ color: 0xc4bca8, roughness: 1 });
        roadPlane(bcx - 2, bcx + 2, blk.z0 + 5, blk.z1 - 5, SIDEWALK_H + 0.02, pathMat);
        roadPlane(blk.x0 + 5, blk.x1 - 5, bcz - 2, bcz + 2, SIDEWALK_H + 0.02, pathMat);
      }
      if (plan.parking) {
        var pk = plan.parking;
        roadPlane(bcx + pk.x - pk.w / 2, bcx + pk.x + pk.w / 2, bcz + pk.z - pk.d / 2, bcz + pk.z + pk.d / 2, SIDEWALK_H + 0.012, asphaltMat);
        world.parks.push({ x0: bcx + pk.x - pk.w / 2, x1: bcx + pk.x + pk.w / 2, z0: bcz + pk.z - pk.d / 2, z1: bcz + pk.z + pk.d / 2, kind: 'parking' });
      }
      var isTower = blk.kind === 'downtownA' || blk.kind === 'downtownB' || blk.kind === 'downtownC' || blk.kind === 'downtownD' || blk.kind === 'towers';
      for (var bj = 0; bj < plan.b.length; bj++) {
        var bs = plan.b[bj];
        var bx = bcx + bs.x, bz = bcz + bs.z;
        var col = isTower ? TOWER_COLORS[Math.floor(rnd() * TOWER_COLORS.length)] : COLORS[Math.floor(rnd() * COLORS.length)];
        addBuilding(scene, world, tex, roofMats, bx, bz, bs.w, bs.d, bs.h, plan.style, col, rnd);
        if (bs.spire) {
          var spireMat = new T.MeshStandardMaterial({ color: 0x6a7480, roughness: 0.35, metalness: 0.85, envMapIntensity: 1.2 });
          var spire = new T.Mesh(new T.CylinderGeometry(0.45, 1.1, 26, 10), spireMat);
          spire.position.set(bx, SIDEWALK_H + bs.h + 13.3, bz);
          scene.add(spire);
          var ball = new T.Mesh(new T.SphereGeometry(1.3, 14, 10), new T.MeshStandardMaterial({ color: 0xff4b4b, emissive: 0xff2020, emissiveIntensity: 1.4 }));
          ball.position.set(bx, SIDEWALK_H + bs.h + 26.8, bz);
          scene.add(ball);
        }
      }
    }

    buildClimbRoad(scene, world);
    buildTrees(scene, world, rnd);
    buildLamps(scene, world);
    buildTrafficLights(scene, world);
    buildParkProps(scene, world);
    buildBillboards(scene, world);
    buildStreetDetails(scene, world);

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

  /* ---------------- небо и облака ---------------- */
  function buildSky(scene, world) {
    var R = 1900;
    var geo = new T.SphereGeometry(R, 32, 20);
    var pos = geo.attributes.position;
    var col = new Float32Array(pos.count * 3);
    var top = [0.16, 0.38, 0.80], mid = [0.50, 0.72, 0.93], bot = [0.83, 0.89, 0.94];
    for (var i = 0; i < pos.count; i++) {
      var y = pos.getY(i) / R;
      var t1 = smoothstep(-0.05, 0.30, y), t2 = smoothstep(0.18, 0.9, y);
      var r = lerp(bot[0], mid[0], t1), g = lerp(bot[1], mid[1], t1), b = lerp(bot[2], mid[2], t1);
      r = lerp(r, top[0], t2); g = lerp(g, top[1], t2); b = lerp(b, top[2], t2);
      col[i * 3] = lin(r); col[i * 3 + 1] = lin(g); col[i * 3 + 2] = lin(b);
    }
    geo.setAttribute('color', new T.BufferAttribute(col, 3));
    var sky = new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, depthWrite: false, fog: false, toneMapped: false }));
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    scene.add(sky);

    var ctex = cloudTexture();
    var rnd = mulberry32(99);
    var clouds = [];
    for (var c = 0; c < 18; c++) {
      var mat = new T.SpriteMaterial({ map: ctex, transparent: true, opacity: 0.55 + rnd() * 0.3, depthWrite: false, fog: false });
      var sp = new T.Sprite(mat);
      var ang = rnd() * Math.PI * 2, dist = 520 + rnd() * 620;
      sp.position.set(Math.cos(ang) * dist, 190 + rnd() * 190, Math.sin(ang) * dist);
      var sc = 230 + rnd() * 240;
      sp.scale.set(sc, sc * (0.35 + rnd() * 0.15), 1);
      scene.add(sp);
      clouds.push(sp);
    }
    world.clouds = clouds;
  }

  /* ---------------- здание ---------------- */
  function addBuilding(scene, world, tex, roofMats, x, z, w, d, h, style, color, rnd) {
    var geo = new T.BoxGeometry(w, h, d);
    var tileW = style === 'office' ? 9.6 : (style === 'res' ? 14 : 12);
    var tileH = style === 'office' ? 14.4 : (style === 'res' ? 6.4 : 5.2);
    scaleBoxUV(geo, w, d, h, tileW, tileH);
    var side = new T.MeshStandardMaterial({
      map: tex[style], color: new T.Color(color),
      roughness: style === 'office' ? 0.28 : 0.85,
      metalness: style === 'office' ? 0.45 : 0.05,
      envMapIntensity: style === 'office' ? 1.25 : 0.4
    });
    var roof = roofMats[Math.floor(rnd() * roofMats.length)];
    var mesh = new T.Mesh(geo, [side, side, roof, roof, side, side]);
    mesh.position.set(x, SIDEWALK_H + h / 2, z);
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);

    // первый этаж: витрины / лобби / подъезд
    if (h >= 7 && tex.store) {
      var kind = style === 'office' ? 'lobby' : (style === 'res' ? 'entry' : 'shop');
      var list = tex.store[kind];
      var bandTex = list[Math.floor(rnd() * list.length)];
      var bGeo = new T.BoxGeometry(w + 0.35, 3.4, d + 0.35);
      scaleBoxUV(bGeo, w + 0.35, d + 0.35, 3.4, 12, 3.4);
      var bMat = new T.MeshStandardMaterial({ map: bandTex, roughness: 0.72, metalness: 0.06, envMapIntensity: 0.6 });
      var band = new T.Mesh(bGeo, [bMat, bMat, roof, roof, bMat, bMat]);
      band.position.set(x, SIDEWALK_H + 1.7, z);
      band.receiveShadow = true;
      scene.add(band);
    }

    // «отделка»: цоколь, парапет, вентблоки на крыше — одним мешем
    var MM = global.MeshMerge;
    if (MM) {
      var tb = new MM.Bucket();
      var T2 = T;
      tb.add('trim', new T2.BoxGeometry(w + 0.5, 0.9, d + 0.5), 0, 0.45, 0);
      tb.add('trim', new T2.BoxGeometry(w + 0.7, 0.55, 0.35), 0, h + 0.275, d / 2 + 0.02);
      tb.add('trim', new T2.BoxGeometry(w + 0.7, 0.55, 0.35), 0, h + 0.275, -d / 2 - 0.02);
      tb.add('trim', new T2.BoxGeometry(0.35, 0.55, d + 0.7), w / 2 + 0.02, h + 0.275, 0);
      tb.add('trim', new T2.BoxGeometry(0.35, 0.55, d + 0.7), -w / 2 - 0.02, h + 0.275, 0);
      var units = 1 + Math.floor(rnd() * 2.6);
      for (var u = 0; u < units; u++) {
        var uw = 2.2 + rnd() * 2.2, ud = 1.8 + rnd() * 1.6, uh = 0.9 + rnd() * 1.1;
        var ux = (rnd() - 0.5) * Math.max(1, w - 5.5), uz = (rnd() - 0.5) * Math.max(1, d - 5.5);
        tb.add('trim', new T2.BoxGeometry(uw, uh, ud), ux, h + 0.35 + uh / 2, uz);
      }
      // антенна на высотках, водяной бак на жилых
      if (h > 40) {
        tb.add('trim', new T2.CylinderGeometry(0.07, 0.11, 7, 6), w * 0.2, h + 3.5, -d * 0.2);
        tb.add('trim', new T2.BoxGeometry(1.6, 0.06, 0.06), w * 0.2, h + 6.2, -d * 0.2);
        tb.add('trim', new T2.BoxGeometry(0.06, 0.06, 1.1), w * 0.2, h + 5.6, -d * 0.2);
      } else if (style === 'res' && h > 8) {
        tb.add('trim', new T2.CylinderGeometry(1.1, 1.1, 2.0, 10), -w * 0.28, h + 1.35, d * 0.28);
      }
      var tGeo2 = tb.take('trim');
      if (tGeo2) {
        var tm = new T.Mesh(tGeo2, roof);
        tm.position.set(x, SIDEWALK_H, z);
        tm.castShadow = true; tm.receiveShadow = true;
        scene.add(tm);
      }
    }

    var col = { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, h: h, x: x, z: z, w: w, d: d };
    world.colliders.push(col);
    world.buildings.push(col);
  }

  /* ---------------- серпантин ---------------- */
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
      uvs.push(0, i * 1.6, 2, i * 1.6);
      if (i < N) { var k = i * 2; indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    var geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    var mat = new T.MeshStandardMaterial({ color: 0x4a4e53, roughness: 0.95, side: T.DoubleSide });
    var road = new T.Mesh(geo, mat);
    road.receiveShadow = true;
    scene.add(road);

    var peakY = terrainHeight(PEAK.x, PEAK.z);
    var plat = new T.Mesh(new T.CircleGeometry(19, 32), new T.MeshStandardMaterial({ color: 0x6b7178, roughness: 0.95 }));
    plat.rotation.x = -Math.PI / 2;
    plat.position.set(PEAK.x, peakY + 0.08, PEAK.z);
    plat.receiveShadow = true;
    scene.add(plat);
    var railMat = new T.MeshStandardMaterial({ color: 0xd9d9d9, roughness: 0.35, metalness: 0.7 });
    var railGeo = new T.CylinderGeometry(0.06, 0.06, 1.0, 8);
    var rail = new T.InstancedMesh(railGeo, railMat, 28);
    var d = new T.Object3D();
    for (var r = 0; r < 28; r++) {
      var ang = (r / 28) * Math.PI * 2;
      var px = PEAK.x + Math.cos(ang) * 18.5, pz = PEAK.z + Math.sin(ang) * 18.5;
      d.position.set(px, terrainHeight(px, pz) + 0.55, pz);
      d.updateMatrix(); rail.setMatrixAt(r, d.matrix);
    }
    scene.add(rail);
    var ring = new T.Mesh(new T.TorusGeometry(18.5, 0.045, 6, 48), railMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(PEAK.x, peakY + 1.05, PEAK.z);
    scene.add(ring);
  }

  /* ---------------- деревья и кусты ---------------- */
  function buildTrees(scene, world, rnd) {
    var list = [];
    for (var i = 0; i < 34; i++) {
      var px = -178.5 + (rnd() * 2 - 1) * 44, pz = -178.5 + (rnd() * 2 - 1) * 44;
      if (Math.hypot(px + 178.5, pz + 174) < 16) continue;
      if (Math.abs(px + 178.5) < 4.5 || Math.abs(pz + 178.5) < 4.5) continue;
      list.push({ x: px, z: pz, s: 0.85 + rnd() * 0.5, y: SIDEWALK_H });
    }
    for (var j = 0; j < 1500 && list.length < 440; j++) {
      var x = (rnd() * 2 - 1) * 770, z = (rnd() * 2 - 1) * 770;
      if (Math.abs(x) < 275 && Math.abs(z) < 275) continue;
      var h = terrainHeight(x, z);
      if (h < WATER_Y + 0.5 || h > 30) continue;
      if (rnd() < 0.25 && Math.abs(x) < 300 && Math.abs(z) < 300) continue;
      var nearRoad = false;
      if (climbPointsCache) for (var c = 0; c < climbPointsCache.length; c += 6) {
        if (Math.hypot(x - climbPointsCache[c].x, z - climbPointsCache[c].z) < 12) { nearRoad = true; break; }
      }
      if (nearRoad) continue;
      list.push({ x: x, z: z, s: 1.0 + rnd() * 0.85, y: h });
    }
    world.trees = list;

    var trunkGeo = new T.CylinderGeometry(0.13, 0.23, 2.6, 7); trunkGeo.translate(0, 1.3, 0);
    var crownGeo = new T.IcosahedronGeometry(1, 1);
    var trunkMat = new T.MeshStandardMaterial({ color: 0x5a4632, roughness: 1 });
    var crownMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
    var trunks = new T.InstancedMesh(trunkGeo, trunkMat, list.length);
    var conCount = Math.floor((list.length + 2) / 3);
    var crowns = new T.InstancedMesh(crownGeo, crownMat, (list.length - conCount) * 2);
    crowns.castShadow = true;
    var o = new T.Object3D();
    var col = new T.Color();
    var greens = [0x3d6a33, 0x456f36, 0x39602f, 0x4d7a3a, 0x44703b];
    var conGreens = [0x2c5a34, 0x255030, 0x31633a, 0x2a5636];
    var ci = 0, coni = 0, k, t;
    // ёлки: геометрия из трёх ярусов
    var coneParts = global.MeshMerge ? (function () {
      var cb = new global.MeshMerge.Bucket();
      var c1 = new T.ConeGeometry(1.6, 2.8, 9); cb.add('cone', c1, 0, 3.1, 0);
      var c2 = new T.ConeGeometry(1.2, 2.3, 9); cb.add('cone', c2, 0, 4.9, 0);
      var c3 = new T.ConeGeometry(0.78, 1.8, 9); cb.add('cone', c3, 0, 6.5, 0);
      return cb.take('cone');
    })() : null;
    var conifers = coneParts ? new T.InstancedMesh(coneParts, crownMat, conCount) : null;
    if (conifers) conifers.castShadow = true;
    for (k = 0; k < list.length; k++) {
      t = list[k];
      o.position.set(t.x, t.y, t.z); o.scale.set(t.s, t.s, t.s); o.rotation.set(0, rnd() * 6.28, 0);
      o.updateMatrix(); trunks.setMatrixAt(k, o.matrix);
      if (conifers && k % 3 === 0) {
        o.position.set(t.x, t.y - 0.5 * t.s, t.z);
        var cs = t.s * (0.9 + rnd() * 0.35);
        o.scale.set(cs, cs * (0.95 + rnd() * 0.3), cs);
        o.rotation.set(0, rnd() * 6.28, 0);
        o.updateMatrix(); conifers.setMatrixAt(coni, o.matrix);
        col.setHex(conGreens[Math.floor(rnd() * conGreens.length)]); conifers.setColorAt(coni, col); coni++;
        continue;
      }
      var cr = 1.75 * t.s;
      o.position.set(t.x, t.y + 2.6 * t.s + cr * 0.62, t.z);
      o.scale.set(cr * (0.85 + rnd() * 0.3), cr * (0.95 + rnd() * 0.35), cr * (0.85 + rnd() * 0.3));
      o.rotation.set(rnd() * 3, rnd() * 6.28, rnd() * 3);
      o.updateMatrix(); crowns.setMatrixAt(ci, o.matrix);
      col.setHex(greens[Math.floor(rnd() * greens.length)]); crowns.setColorAt(ci, col); ci++;
      var a2 = rnd() * 6.28, off2 = cr * 0.55;
      o.position.set(t.x + Math.cos(a2) * off2, t.y + 2.6 * t.s + cr * 1.05, t.z + Math.sin(a2) * off2);
      var cr2 = cr * (0.6 + rnd() * 0.2);
      o.scale.set(cr2, cr2 * (0.9 + rnd() * 0.2), cr2);
      o.rotation.set(rnd() * 3, rnd() * 6.28, rnd() * 3);
      o.updateMatrix(); crowns.setMatrixAt(ci, o.matrix);
      col.setHex(greens[Math.floor(rnd() * greens.length)]); crowns.setColorAt(ci, col); ci++;
    }
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    scene.add(trunks); scene.add(crowns);
    if (conifers) {
      conifers.instanceMatrix.needsUpdate = true;
      if (conifers.instanceColor) conifers.instanceColor.needsUpdate = true;
      scene.add(conifers);
    }

    var bushes = [];
    for (var b = 0; b < 46; b++) {
      var bx = -178.5 + (rnd() * 2 - 1) * 46, bz = -178.5 + (rnd() * 2 - 1) * 46;
      if (Math.hypot(bx + 178.5, bz + 174) < 14) continue;
      if (Math.abs(bx + 178.5) < 3.2 || Math.abs(bz + 178.5) < 3.2) continue;
      bushes.push({ x: bx, z: bz, y: SIDEWALK_H, s: 0.7 + rnd() * 0.7 });
    }
    for (var b2 = 0; b2 < 160; b2++) {
      var qx = (rnd() * 2 - 1) * 740, qz = (rnd() * 2 - 1) * 740;
      if (Math.abs(qx) < 272 && Math.abs(qz) < 272) continue;
      var qh = terrainHeight(qx, qz);
      if (qh < WATER_Y + 0.7 || qh > 28) continue;
      bushes.push({ x: qx, z: qz, y: qh, s: 0.8 + rnd() * 0.8 });
    }
    var bushGeo = new T.IcosahedronGeometry(0.62, 1);
    var bushMesh = new T.InstancedMesh(bushGeo, crownMat, bushes.length);
    bushMesh.castShadow = true;
    for (var m = 0; m < bushes.length; m++) {
      var bu = bushes[m];
      o.position.set(bu.x, bu.y + 0.42 * bu.s, bu.z);
      o.scale.set(bu.s * 1.15, bu.s * 0.8, bu.s * 1.15);
      o.rotation.set(rnd() * 3, rnd() * 6.28, rnd() * 3);
      o.updateMatrix(); bushMesh.setMatrixAt(m, o.matrix);
      col.setHex(greens[Math.floor(rnd() * greens.length)]); bushMesh.setColorAt(m, col);
    }
    bushMesh.instanceMatrix.needsUpdate = true;
    if (bushMesh.instanceColor) bushMesh.instanceColor.needsUpdate = true;
    scene.add(bushMesh);
  }

  /* ---------------- фонари ---------------- */
  function buildLamps(scene, world) {
    var poles = [];
    for (var side = 0; side < 4; side++) {
      for (var t = -220; t <= 220; t += 44) {
        var L = RING + RING_W / 2 + 1.6;
        if (side === 0) poles.push({ x: t, z: L, a: Math.PI });
        else if (side === 1) poles.push({ x: t, z: -L, a: 0 });
        else if (side === 2) poles.push({ x: L, z: t, a: Math.PI / 2 });
        else poles.push({ x: -L, z: t, a: -Math.PI / 2 });
      }
    }
    for (var s = 0; s < 3; s++) {
      for (var q = -180; q <= 180; q += 60) {
        poles.push({ x: STREETS[s] + 8.2, z: q, a: -Math.PI / 2 });
        poles.push({ x: STREETS[s] - 8.2, z: q + 30, a: Math.PI / 2 });
        poles.push({ x: q, z: STREETS[s] + 8.2, a: Math.PI });
        poles.push({ x: q + 30, z: STREETS[s] - 8.2, a: 0 });
      }
    }
    var MM = global.MeshMerge;
    if (MM) {
      var b = new MM.Bucket();
      var poleG = new T.CylinderGeometry(0.055, 0.085, 7.2, 8); poleG.translate(0, 3.6, 0);
      b.add('pole', poleG, 0, 0, 0);
      var baseG = new T.CylinderGeometry(0.16, 0.2, 0.45, 8); baseG.translate(0, 0.22, 0);
      b.add('pole', baseG, 0, 0, 0);
      var armG = new T.BoxGeometry(0.07, 0.07, 1.6); armG.translate(0, 7.15, 0.7);
      b.add('pole', armG, 0, 0, 0);
      var headG = new T.BoxGeometry(0.24, 0.1, 0.62); headG.translate(0, 7.08, 1.25);
      b.add('lamp', headG, 0, 0, 0);
      b.add('lamp', new T.BoxGeometry(0.20, 0.035, 0.5), 0, 7.02, 1.25);
      var poleMat = new T.MeshStandardMaterial({ color: 0x3f444a, roughness: 0.5, metalness: 0.65 });
      var lampMat = new T.MeshStandardMaterial({ color: 0xeef2f6, roughness: 0.3, emissive: 0x9a9f8a, emissiveIntensity: 0.35 });
      var pg = b.take('pole'), lg = b.take('lamp');
      var ipI = new T.InstancedMesh(pg, poleMat, poles.length);
      var ihI = new T.InstancedMesh(lg, lampMat, poles.length);
      ipI.castShadow = true;
      var o = new T.Object3D();
      for (var i = 0; i < poles.length; i++) {
        var p = poles[i];
        o.position.set(p.x, 0, p.z); o.rotation.set(0, p.a + Math.PI / 2, 0); o.updateMatrix();
        ipI.setMatrixAt(i, o.matrix); ihI.setMatrixAt(i, o.matrix);
      }
      scene.add(ipI); scene.add(ihI);
    }
    world.lamps = poles;
  }

  /* ---------------- светофоры ---------------- */
  function buildTrafficLights(scene, world) {
    var MM = global.MeshMerge;
    if (!MM) return;
    var b = new MM.Bucket();
    var poleG = new T.CylinderGeometry(0.07, 0.095, 5.2, 8); poleG.translate(0, 2.6, 0);
    b.add('pole', poleG, 0, 0, 0);
    var baseG = new T.CylinderGeometry(0.17, 0.22, 0.5, 8); baseG.translate(0, 0.25, 0);
    b.add('pole', baseG, 0, 0, 0);
    var armG = new T.BoxGeometry(0.08, 0.08, 2.0); armG.translate(0, 5.05, 1.0);
    b.add('pole', armG, 0, 0, 0);
    b.add('head', new T.BoxGeometry(0.32, 0.9, 0.22), 0, 4.52, 1.85);
    b.add('head', new T.BoxGeometry(0.36, 0.05, 0.3), 0, 5.0, 1.85);
    var lens = [['red', 4.79], ['yel', 4.52], ['grn', 4.25]];
    for (var i = 0; i < 3; i++) {
      var lg = new T.CylinderGeometry(0.095, 0.095, 0.05, 12); lg.rotateX(Math.PI / 2);
      b.add(lens[i][0], lg, 0, lens[i][1], 1.98);
    }
    var mats2 = {
      pole: new T.MeshStandardMaterial({ color: 0x33373c, roughness: 0.55, metalness: 0.6 }),
      head: new T.MeshStandardMaterial({ color: 0x1b1e21, roughness: 0.7, metalness: 0.2 }),
      red: new T.MeshStandardMaterial({ color: 0x2a0c0c, emissive: 0x551008, emissiveIntensity: 0.06, roughness: 0.5 }),
      yel: new T.MeshStandardMaterial({ color: 0x2a220c, emissive: 0x554208, emissiveIntensity: 0.05, roughness: 0.5 }),
      grn: new T.MeshStandardMaterial({ color: 0x0c3a18, emissive: 0x1fe04a, emissiveIntensity: 1.9, roughness: 0.4 })
    };
    var spots = [];
    var hs = STREET_W / 2 + 1.7;
    for (var zi = 0; zi < 3; zi++) for (var zj = 0; zj < 3; zj++) {
      for (var sx = -1; sx <= 1; sx += 2) for (var sz = -1; sz <= 1; sz += 2) {
        var px = STREETS[zi] + sx * hs, pz = STREETS[zj] + sz * hs;
        spots.push({ x: px, z: pz, a: Math.atan2(STREETS[zi] - px, STREETS[zj] - pz) });
      }
    }
    var o = new T.Object3D();
    ['pole', 'head', 'red', 'yel', 'grn'].forEach(function (key) {
      var geo = b.take(key);
      if (!geo) return;
      var inst = new T.InstancedMesh(geo, mats2[key], spots.length);
      if (key === 'pole' || key === 'head') inst.castShadow = true;
      for (var k = 0; k < spots.length; k++) {
        o.position.set(spots[k].x, SIDEWALK_H, spots[k].z);
        o.rotation.set(0, spots[k].a, 0);
        o.updateMatrix();
        inst.setMatrixAt(k, o.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      scene.add(inst);
    });
    world.trafficLights = spots.length;
  }

  /* ---------------- скамейки и урны в парке ---------------- */
  function buildParkProps(scene, world) {
    var MM = global.MeshMerge;
    if (!MM) return;
    var b = new MM.Bucket();
    var pcx = -178.5, pcz = -174.5;   // центр пруда
    function put(key, geo, lx, ly, lz, bx, bz, ang) {
      var wx = bx + lx * Math.cos(ang) + lz * Math.sin(ang);
      var wz = bz - lx * Math.sin(ang) + lz * Math.cos(ang);
      b.add(key, geo, wx, ly + SIDEWALK_H, wz, 0, ang, 0);
    }
    function bench(bx, bz, ang) {
      put('wood', new T.BoxGeometry(1.8, 0.07, 0.46), 0, 0.47, 0, bx, bz, ang);
      put('wood', new T.BoxGeometry(1.8, 0.42, 0.06), 0, 0.78, -0.23, bx, bz, ang);
      put('dark', new T.BoxGeometry(0.08, 0.47, 0.42), 0.78, 0.235, 0, bx, bz, ang);
      put('dark', new T.BoxGeometry(0.08, 0.47, 0.42), -0.78, 0.235, 0, bx, bz, ang);
      put('dark', new T.BoxGeometry(0.07, 0.06, 0.5), 0.86, 0.68, 0, bx, bz, ang);
      put('dark', new T.BoxGeometry(0.07, 0.06, 0.5), -0.86, 0.68, 0, bx, bz, ang);
    }
    var angs = [0, 45, 135, 180, 225, 315];
    for (var i = 0; i < angs.length; i++) {
      var a = angs[i] * Math.PI / 180;
      var bx = pcx + Math.cos(a) * 14.2, bz = pcz + Math.sin(a) * 14.2;
      var face = Math.atan2(pcx - bx, pcz - bz);
      bench(bx, bz, face);
      if (i % 2 === 0) {
        var bx2 = pcx + Math.cos(a + 0.16) * 14.4, bz2 = pcz + Math.sin(a + 0.16) * 14.4;
        b.add('dark', new T.CylinderGeometry(0.2, 0.17, 0.62, 8), bx2, SIDEWALK_H + 0.31, bz2);
      }
    }
    var woodG = b.take('wood'), darkG = b.take('dark');
    if (woodG) {
      var wm = new T.Mesh(woodG, new T.MeshStandardMaterial({ color: 0x8a6540, roughness: 0.85 }));
      wm.castShadow = true; wm.receiveShadow = true; scene.add(wm);
    }
    if (darkG) {
      var dm = new T.Mesh(darkG, new T.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.6, metalness: 0.5 }));
      dm.castShadow = true; scene.add(dm);
    }
  }

  /* ---------------- рекламные щиты у кольцевой ---------------- */
  function buildBillboards(scene, world) {
    var ads = [
      { x: 70, z: RING + RING_W / 2 + 17, ry: Math.PI, title: 'АВТОСАЛОН', sub: 'BLACK MOTORS · ТРЕЙД-ИН · КРЕДИТ', c1: '#0f2a4a', c2: '#1f6fb2' },
      { x: -RING - RING_W / 2 - 17, z: 80, ry: Math.PI / 2, title: 'МОЙКА 24', sub: 'РУЧНАЯ · ПЫЛЕСОС · ЧАЙ · КОФЕ', c1: '#16382a', c2: '#2e8b57' },
      { x: 130, z: -RING - RING_W / 2 - 17, ry: 0, title: 'ПИЦЦА', sub: 'ДОСТАВКА ЗА 30 МИНУТ', c1: '#4a1414', c2: '#c0392b' },
      { x: RING + RING_W / 2 + 17, z: -60, ry: -Math.PI / 2, title: 'ШИНЫ', sub: 'BALANCE · РАЗВАЛ-СХОЖДЕНИЕ', c1: '#231a3a', c2: '#6b4fbb' }
    ];
    var legMat = new T.MeshStandardMaterial({ color: 0x3a3f45, roughness: 0.5, metalness: 0.6 });
    for (var i = 0; i < ads.length; i++) {
      var ad = ads[i];
      var g = new T.Group();
      var panel = new T.Mesh(new T.BoxGeometry(12, 3.8, 0.3), [
        legMat, legMat, legMat, legMat,
        new T.MeshStandardMaterial({ map: billboardTexture(ad), roughness: 0.6, metalness: 0.05, envMapIntensity: 0.5 }),
        legMat
      ]);
      panel.position.y = 8.2;
      panel.castShadow = true;
      g.add(panel);
      for (var s = -1; s <= 1; s += 2) {
        var leg = new T.Mesh(new T.BoxGeometry(0.32, 6.6, 0.32), legMat);
        leg.position.set(s * 4.2, 3.3, 0);
        leg.castShadow = true;
        g.add(leg);
      }
      g.position.set(ad.x, 0, ad.z);
      g.rotation.y = ad.ry;
      scene.add(g);
    }
    world.billboards = ads.length;
  }

  /* ---------------- бордюры, линии у края дороги, парковочные места, люки, остановки, фонтан ---------------- */
  function buildStreetDetails(scene, world) {
    var MM = global.MeshMerge;
    if (!MM) return;
    var i;
    // бордюры кварталов
    var cb = new MM.Bucket();
    for (i = 0; i < world.blocks.length; i++) {
      var bl = world.blocks[i], bw = bl.x1 - bl.x0, bd = bl.z1 - bl.z0, cw = 0.36, chh = 0.09;
      var cy2 = SIDEWALK_H + chh / 2 - 0.01;
      cb.add('curb', new T.BoxGeometry(bw, chh, cw), (bl.x0 + bl.x1) / 2, cy2, bl.z0 + cw / 2);
      cb.add('curb', new T.BoxGeometry(bw, chh, cw), (bl.x0 + bl.x1) / 2, cy2, bl.z1 - cw / 2);
      cb.add('curb', new T.BoxGeometry(cw, chh, bd - 2 * cw), bl.x0 + cw / 2, cy2, (bl.z0 + bl.z1) / 2);
      cb.add('curb', new T.BoxGeometry(cw, chh, bd - 2 * cw), bl.x1 - cw / 2, cy2, (bl.z0 + bl.z1) / 2);
    }
    var curbG = cb.take('curb');
    if (curbG) {
      var cm = new T.Mesh(curbG, new T.MeshStandardMaterial({ color: 0xc6cacd, roughness: 0.9 }));
      cm.receiveShadow = true;
      scene.add(cm);
    }

    // линии у края дороги (сплошные) + парковочная разметка
    var lb = new MM.Bucket();
    function seg(x0, z0, x1, z1, y, wdt) {
      var len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(x1 - x0, z1 - z0);
      lb.add('line', new T.BoxGeometry(wdt || 0.15, 0.014, len), (x0 + x1) / 2, y, (z0 + z1) / 2, 0, ang, 0);
    }
    var HW2 = RING_W / 2, a1 = RING + HW2 - 0.55, a0 = RING - HW2 + 0.55, LY = 0.067;
    // кольцевая: внешний край — целиком, внутренний — с разрывами на въездах улиц
    seg(-a1, a1, a1, a1, LY); seg(a1, a1, a1, -a1, LY); seg(a1, -a1, -a1, -a1, LY); seg(-a1, -a1, -a1, a1, LY);
    var segs = [[-226, -128], [-112, -8], [8, 112], [128, 226]];
    for (i = 0; i < segs.length; i++) {
      var s0 = segs[i][0], s1 = segs[i][1];
      seg(s0, a0, s1, a0, LY); seg(s0, -a0, s1, -a0, LY);
      seg(a0, s0, a0, s1, LY); seg(-a0, s0, -a0, s1, LY);
    }
    // внутренние улицы: 4 отрезка между перекрёстками, по 2 края
    for (i = 0; i < 3; i++) {
      var c = STREETS[i], e = STREET_W / 2 - 0.6;
      for (var s = 0; s < segs.length; s++) {
        var q0 = segs[s][0], q1 = segs[s][1];
        seg(c - e, q0, c - e, q1, LY); seg(c + e, q0, c + e, q1, LY);
        seg(q0, c - e, q1, c - e, LY); seg(q0, c + e, q1, c + e, LY);
      }
    }
    // парковочные места
    for (i = 0; i < world.parks.length; i++) {
      var pk = world.parks[i];
      if (pk.kind !== 'parking') continue;
      var py = SIDEWALK_H + 0.022;
      for (var px = pk.x0 + 2.2; px <= pk.x1 - 2.2; px += 2.6) {
        seg(px, pk.z0 + 1.2, px, pk.z0 + 6.0, py, 0.12);
        seg(px, pk.z1 - 1.2, px, pk.z1 - 6.0, py, 0.12);
      }
    }
    var lineG = lb.take('line');
    if (lineG) {
      var lm = new T.Mesh(lineG, new T.MeshStandardMaterial({ color: 0xe4e7ea, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
      scene.add(lm);
    }

    // канализационные люки на дорогах
    var mhMat = new T.MeshStandardMaterial({ color: 0x2b2f35, roughness: 0.55, metalness: 0.55 });
    var mhGeo = new T.CircleGeometry(0.42, 14); mhGeo.rotateX(-Math.PI / 2);
    var mh = new T.InstancedMesh(mhGeo, mhMat, 36);
    var o = new T.Object3D(), mi = 0, guard = 0;
    var rr = mulberry32(4242);
    while (mi < 36 && guard++ < 400) {
      var along = (rr() * 2 - 1) * 222, pick = Math.floor(rr() * 3), mx, mz;
      if (pick === 0) { mx = STREETS[Math.floor(rr() * 3)] + (rr() * 2 - 1) * 5.2; mz = along; }
      else if (pick === 1) { mz = STREETS[Math.floor(rr() * 3)] + (rr() * 2 - 1) * 5.2; mx = along; }
      else {
        var side = Math.floor(rr() * 4), off = (rr() * 2 - 1) * 7.4;
        if (side === 0) { mx = along; mz = RING + off; }
        else if (side === 1) { mx = along; mz = -RING - off; }
        else if (side === 2) { mx = RING + off; mz = along; }
        else { mx = -RING - off; mz = along; }
      }
      if (Math.abs(mx) < 12 && Math.abs(mz) < 12) continue;
      o.position.set(mx, 0.071, mz); o.rotation.set(0, rr() * 6.28, 0); o.updateMatrix();
      mh.setMatrixAt(mi++, o.matrix);
    }
    mh.count = mi;
    mh.instanceMatrix.needsUpdate = true;
    scene.add(mh);

    // автобусные остановки у кольцевой
    var sb = new MM.Bucket();
    function stop(px, pz, ang) {
      function put(key, geo, lx, ly, lz, rx, ry, rz) {
        var wx = px + lx * Math.cos(ang) + lz * Math.sin(ang);
        var wz = pz - lx * Math.sin(ang) + lz * Math.cos(ang);
        sb.add(key, geo, wx, ly, wz, rx || 0, ang + (ry || 0), rz || 0);
      }
      put('roof', new T.BoxGeometry(4.6, 0.14, 2.0), 0, 2.62, 0);
      put('roof', new T.BoxGeometry(4.7, 0.07, 2.1), 0, 2.52, 0);
      put('frame', new T.BoxGeometry(4.0, 2.0, 0.06), 0, 1.42, -0.86);
      put('frame', new T.BoxGeometry(0.1, 2.5, 0.1), -2.05, 1.3, -0.86);
      put('frame', new T.BoxGeometry(0.1, 2.5, 0.1), 0, 1.3, -0.86);
      put('frame', new T.BoxGeometry(0.1, 2.5, 0.1), 2.05, 1.3, -0.86);
      put('glass', new T.BoxGeometry(0.06, 1.9, 1.6), -2.05, 1.42, -0.05);
      put('glass', new T.BoxGeometry(0.06, 1.9, 1.6), 2.05, 1.42, -0.05);
      put('frame', new T.BoxGeometry(0.1, 2.5, 0.1), -2.05, 1.3, 0.7);
      put('frame', new T.BoxGeometry(0.1, 2.5, 0.1), 2.05, 1.3, 0.7);
      put('wood', new T.BoxGeometry(3.2, 0.09, 0.46), 0, 0.52, -0.45);
      put('frame', new T.BoxGeometry(0.08, 0.5, 0.4), -1.3, 0.26, -0.45);
      put('frame', new T.BoxGeometry(0.08, 0.5, 0.4), 1.3, 0.26, -0.45);
      put('frame', new T.BoxGeometry(0.09, 3.3, 0.09), 2.55, 1.65, 0.55);
      put('sign', new T.BoxGeometry(0.72, 0.55, 0.09), 2.55, 3.1, 0.55);
    }
    stop(118, RING + RING_W / 2 + 4.4, Math.PI);
    stop(-96, -RING - RING_W / 2 - 4.4, 0);
    stop(RING + RING_W / 2 + 4.4, 96, -Math.PI / 2);
    stop(-RING - RING_W / 2 - 4.4, -118, Math.PI / 2);
    var stopMats = {
      roof: new T.MeshStandardMaterial({ color: 0xd9dde2, roughness: 0.5, metalness: 0.5 }),
      frame: new T.MeshStandardMaterial({ color: 0x2f343a, roughness: 0.5, metalness: 0.6 }),
      glass: new T.MeshStandardMaterial({ color: 0x8fb3cf, roughness: 0.12, metalness: 0.6, transparent: true, opacity: 0.38 }),
      wood: new T.MeshStandardMaterial({ color: 0x8a6540, roughness: 0.85 }),
      sign: new T.MeshStandardMaterial({ color: 0x1f6fb2, roughness: 0.5, emissive: 0x0c3557, emissiveIntensity: 0.4 })
    };
    ['roof', 'frame', 'glass', 'wood', 'sign'].forEach(function (key) {
      var geo = sb.take(key);
      if (!geo) return;
      var ms = new T.Mesh(geo, stopMats[key]);
      ms.castShadow = (key !== 'glass');
      scene.add(ms);
    });

    // фонтан в пруду парка
    if (world.ponds && world.ponds[0]) {
      var pd = world.ponds[0], fy = SIDEWALK_H + 0.03;
      var stone = new T.MeshStandardMaterial({ color: 0xb9b4a8, roughness: 0.85 });
      var fr = new T.Mesh(new T.CylinderGeometry(2.3, 2.5, 0.75, 18), stone); fr.position.set(pd.x, fy + 0.3, pd.z); fr.castShadow = true; scene.add(fr);
      var fb = new T.Mesh(new T.CylinderGeometry(1.5, 1.1, 0.3, 18), stone); fb.position.set(pd.x, fy + 1.35, pd.z); scene.add(fb);
      var fc = new T.Mesh(new T.CylinderGeometry(0.22, 0.3, 1.3, 12), stone); fc.position.set(pd.x, fy + 0.85, pd.z); scene.add(fc);
      var jet = new T.Mesh(new T.CylinderGeometry(0.09, 0.14, 1.5, 10), new T.MeshStandardMaterial({ color: 0xbfe0f5, roughness: 0.15, metalness: 0.2, emissive: 0x3a6f96, emissiveIntensity: 0.35 }));
      jet.position.set(pd.x, fy + 2.12, pd.z); scene.add(jet);
      var jb = new T.Mesh(new T.SphereGeometry(0.28, 10, 8), jet.material); jb.position.set(pd.x, fy + 2.95, pd.z); scene.add(jb);
    }
  }

  global.BlackUSAWorld = {
    build: build,
    terrainHeight: terrainHeight,
    groundHeight: groundHeight,
    blockRects: blockRects,
    consts: { RING: RING, RING_W: RING_W, STREETS: STREETS, STREET_W: STREET_W, SIDEWALK_H: SIDEWALK_H, WATER_Y: WATER_Y, LAKE: LAKE, PEAK: PEAK, BOUNDS: WORLD_HALF }
  };
})(typeof window !== 'undefined' ? window : globalThis);
