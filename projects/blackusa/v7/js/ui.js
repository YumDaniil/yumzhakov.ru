/* BlackUSA — интерфейс: мини-карта, спидометр, планшет, подсказки. */
(function (global) {
  'use strict';

  var UI = {};
  var el = {}, ctxMini = null, ctxSpeedo = null;
  var state = {
    game: null, tabletOpen: false, screen: 'home', classTab: 'low',
    servers: [], staticMap: null, toastTimer: null, hintText: '',
    speedShown: 0, speedCar: 0, gear: 'N', mapScaleWorld: 1,
    admAuthed: false, admPlayers: [], admBans: [], admCars: []
  };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  /* ====================== мини-карта ====================== */
  function buildMinimapStatic(world) {
    var S = 2048, W = world.bounds * 2, k = S / W;
    var c = document.createElement('canvas'); c.width = c.height = S;
    var g = c.getContext('2d');
    function X(v) { return (v + world.bounds) * k; }
    function L(v) { return v * k; }

    g.fillStyle = '#1c2a1d'; g.fillRect(0, 0, S, S);            // лес за городом
    // лёгкие пятна рельефа (не высоты, просто фактура)
    g.fillStyle = '#213322';
    g.beginPath(); g.arc(X(-560), X(-520), L(300), 0, 6.283); g.fill();
    g.beginPath(); g.arc(X(500), X(-500), L(250), 0, 6.283); g.fill();
    g.beginPath(); g.arc(X(-520), X(520), L(250), 0, 6.283); g.fill();

    // озеро
    g.fillStyle = '#2c6ea6';
    g.beginPath(); g.arc(X(world.water.x), X(world.water.z), L(world.water.visualR || world.water.r - 24), 0, 6.283); g.fill();

    // низина города
    g.fillStyle = '#263428';
    g.fillRect(X(-320), X(-320), L(640), L(640));

    // дороги: тёмная обводка + полотно
    var i, pass;
    for (pass = 0; pass < 2; pass++) {
      var pad = pass === 0 ? L(3.2) : 0;
      for (i = 0; i < world.roads.length; i++) {
        var r = world.roads[i];
        g.fillStyle = pass === 0 ? '#11171d' : (r.kind === 'ring' ? '#9da9b7' : '#8d98a6');
        g.fillRect(X(r.x0) - pad, X(r.z0) - pad, L(r.x1 - r.x0) + pad * 2, L(r.z1 - r.z0) + pad * 2);
      }
    }
    // осевые пунктиром
    g.fillStyle = 'rgba(240,244,248,0.55)';
    for (i = 0; i < world.roads.length; i++) {
      var rr = world.roads[i];
      var horiz = (rr.x1 - rr.x0) > (rr.z1 - rr.z0);
      var cx0 = (rr.x0 + rr.x1) / 2, cz0 = (rr.z0 + rr.z1) / 2;
      if (horiz) { for (var t0 = rr.x0 + 8; t0 < rr.x1 - 8; t0 += 16) g.fillRect(X(t0), X(cz0) - L(0.9), L(7), L(1.8)); }
      else { for (var t1 = rr.z0 + 8; t1 < rr.z1 - 8; t1 += 16) g.fillRect(X(cx0) - L(0.9), X(t1), L(1.8), L(7)); }
    }
    // серпантин
    if (world.climbRoad && world.climbRoad.length > 1) {
      g.strokeStyle = '#929eac'; g.lineWidth = L(9); g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath();
      for (var p = 0; p < world.climbRoad.length; p++) {
        var pt = world.climbRoad[p];
        if (p === 0) g.moveTo(X(pt.x), X(pt.z)); else g.lineTo(X(pt.x), X(pt.z));
      }
      g.stroke();
      g.fillStyle = '#a7b2bf';
      g.beginPath(); g.arc(X(world.peak.x), X(world.peak.z), L(17), 0, 6.283); g.fill();
    }

    // кварталы
    for (var b = 0; b < world.blocks.length; b++) {
      var bl = world.blocks[b];
      g.fillStyle = '#3b454f';
      g.fillRect(X(bl.x0), X(bl.z0), L(bl.x1 - bl.x0), L(bl.z1 - bl.z0));
    }
    // парки и парковки
    for (var q = 0; q < world.parks.length; q++) {
      var pk = world.parks[q];
      g.fillStyle = pk.kind === 'park' ? '#3f7d4a' : '#4c5762';
      g.fillRect(X(pk.x0), X(pk.z0), L(pk.x1 - pk.x0), L(pk.z1 - pk.z0));
    }
    if (world.ponds) for (var d = 0; d < world.ponds.length; d++) {
      g.fillStyle = '#2f76ad';
      g.beginPath(); g.arc(X(world.ponds[d].x), X(world.ponds[d].z), L(world.ponds[d].r), 0, 6.283); g.fill();
      g.fillStyle = '#bfd9ee';
      g.beginPath(); g.arc(X(world.ponds[d].x), X(world.ponds[d].z), L(2.2), 0, 6.283); g.fill();
    }
    // деревья парка (точки)
    if (world.trees) {
      for (var ti = 0; ti < world.trees.length; ti++) {
        var tr = world.trees[ti];
        if (Math.abs(tr.x) < 232 && Math.abs(tr.z) < 232) {
          g.fillStyle = 'rgba(22,60,32,0.75)';
          g.beginPath(); g.arc(X(tr.x), X(tr.z), L(2.4), 0, 6.283); g.fill();
        }
      }
    }
    // здания
    g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 6; g.shadowOffsetY = 2;
    for (var j = 0; j < world.buildings.length; j++) {
      var bb = world.buildings[j];
      g.fillStyle = '#e3eaf1';
      g.fillRect(X(bb.x0), X(bb.z0), L(bb.w), L(bb.d));
      g.fillStyle = '#ffffff';
      g.fillRect(X(bb.x0), X(bb.z0), L(bb.w), L(bb.d) * 0.35);
      g.strokeStyle = 'rgba(18,28,38,0.45)'; g.lineWidth = 3;
      g.strokeRect(X(bb.x0), X(bb.z0), L(bb.w), L(bb.d));
    }
    g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetY = 0;

    state.staticMap = c;
    state.mapScale = k; // пикселей на метр
    state.worldBounds = world.bounds;
  }

  function roundRectPath(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  /* player: {x, z, yaw}; others: [{x, z, yaw, color}] */
  UI.drawMinimap = function (player, others) {
    var cv = el.minimap; if (!cv || !state.staticMap) return;
    var g = ctxMini, S = cv.width;
    var viewMeters = 310;
    var scale = S / viewMeters;                       // пикселей канвы на метр
    var k = state.mapScale;
    var B = state.worldBounds;

    g.clearRect(0, 0, S, S);
    g.save();
    roundRectPath(g, 0, 0, S, S, 36); g.clip();
    g.fillStyle = '#10151a'; g.fillRect(0, 0, S, S);

    // статическая карта
    g.save();
    g.translate(S / 2, S / 2);
    g.scale(scale / k, scale / k);
    g.translate(-(player.x + B) * k, -(player.z + B) * k);
    g.imageSmoothingEnabled = true;
    g.drawImage(state.staticMap, 0, 0);
    g.restore();

    // другие игроки
    if (others) {
      for (var i = 0; i < others.length; i++) {
        var o = others[i];
        var dx = (o.x - player.x) * scale, dz = (o.z - player.z) * scale;
        if (Math.abs(dx) > S / 2 - 8 || Math.abs(dz) > S / 2 - 8) continue;
        var px = S / 2 + dx, py = S / 2 + dz;
        g.save();
        g.translate(px, py);
        g.rotate(Math.PI - (o.yaw || 0));
        g.fillStyle = o.color || '#4dd0e1';
        g.strokeStyle = 'rgba(0,0,0,.75)'; g.lineWidth = 3;
        g.beginPath();
        if (o.kind === 'car') {
          g.moveTo(0, -13); g.lineTo(9, 10); g.lineTo(0, 5); g.lineTo(-9, 10);
        } else {
          g.moveTo(0, -10); g.lineTo(8, 8); g.lineTo(-8, 8);
        }
        g.closePath(); g.fill(); g.stroke();
        g.restore();
      }
    }

    // игрок — в центре
    g.save();
    g.translate(S / 2, S / 2);
    // лучик направления
    g.rotate(Math.PI - player.yaw);
    g.fillStyle = 'rgba(120, 190, 255, .22)';
    g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 96, -Math.PI / 2 - 0.42, -Math.PI / 2 + 0.42); g.closePath(); g.fill();
    g.fillStyle = '#ffffff';
    g.strokeStyle = 'rgba(0,0,0,.85)'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(0, -19); g.lineTo(13, 14); g.lineTo(0, 7); g.lineTo(-13, 14); g.closePath();
    g.fill(); g.stroke();
    g.restore();

    // внутренняя тень по краям
    var grad = g.createRadialGradient(S / 2, S / 2, S * 0.30, S / 2, S / 2, S * 0.52);
    grad.addColorStop(0, 'rgba(0,0,0,0)'); grad.addColorStop(1, 'rgba(0,0,0,.42)');
    g.fillStyle = grad; g.fillRect(0, 0, S, S);
    g.restore();
  };

  /* ====================== спидометр ====================== */
  function niceMax(vmax) {
    var arr = [160, 180, 200, 220, 240, 260, 300, 340, 380, 420, 480, 520];
    for (var i = 0; i < arr.length; i++) if (arr[i] >= vmax) return arr[i];
    return 560;
  }

  UI.showSpeedo = function (visible) {
    if (!el.speedo) return;
    el.speedo.classList.toggle('hidden', !visible);
    if (!visible) { state.speedShown = 0; state.speedCar = 0; }
  };

  UI.drawSpeedo = function (car, dt) {
    if (!car || !ctxSpeedo) return;
    var g = ctxSpeedo, cv = el.speedo, S = cv.width, R = S / 2;
    var p = car.phys, spec = car.spec;
    var cls = global.CAR_CLASSES[spec.cls] || { color: '#8ab4ff', short: '' };
    if (state.speedCar !== car.id) { state.speedCar = car.id; state.speedShown = 0; }

    var max = niceMax(spec.vmax);
    var speed = p.getSpeed();
    state.speedShown += (speed - state.speedShown) * Math.min(1, dt * 12);
    var shown = state.speedShown;

    g.clearRect(0, 0, S, S);
    var cx = R, cy = R + 4;

    // корпус
    g.beginPath(); g.arc(R, R, R - 10, 0, Math.PI * 2);
    g.fillStyle = 'rgba(8, 11, 16, .84)'; g.fill();
    g.lineWidth = 4; g.strokeStyle = 'rgba(255,255,255,.16)'; g.stroke();
    g.beginPath(); g.arc(R, R, R - 26, 0, Math.PI * 2);
    g.lineWidth = 1.5; g.strokeStyle = 'rgba(255,255,255,.06)'; g.stroke();

    var a0 = Math.PI * 0.75, sweep = Math.PI * 1.5;
    var rArc = R - 44;
    // дуга шкалы
    g.lineCap = 'round';
    g.beginPath(); g.arc(cx, cy, rArc, a0, a0 + sweep);
    g.lineWidth = 10; g.strokeStyle = 'rgba(255,255,255,.09)'; g.stroke();
    var frac = Math.max(0, Math.min(1, shown / max));
    if (frac > 0.002) {
      g.beginPath(); g.arc(cx, cy, rArc, a0, a0 + sweep * frac);
      g.lineWidth = 10; g.strokeStyle = cls.color;
      g.shadowColor = cls.color; g.shadowBlur = 20; g.stroke(); g.shadowBlur = 0;
    }

    // деления и цифры
    var step = Math.max(10, Math.round(max / 7 / 10) * 10);
    var minor = step / 2;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (var v = 0; v <= max + 0.01; v += minor) {
      var ang = a0 + sweep * (v / max);
      var isMajor = Math.abs(v / step - Math.round(v / step)) < 1e-6;
      var r1 = rArc - 12, r2 = rArc - (isMajor ? 26 : 19);
      g.beginPath();
      g.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      g.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2);
      g.lineWidth = isMajor ? 3.5 : 2;
      g.strokeStyle = isMajor ? 'rgba(255,255,255,.78)' : 'rgba(255,255,255,.28)';
      g.stroke();
      if (isMajor) {
        var rt = rArc - 46;
        g.fillStyle = 'rgba(255,255,255,.62)';
        g.font = '700 17px -apple-system, "SF Pro Display", "Segoe UI", Roboto, Arial, sans-serif';
        g.fillText(String(v), cx + Math.cos(ang) * rt, cy + Math.sin(ang) * rt);
      }
    }

    // стрелка
    var nAng = a0 + sweep * Math.min(1, shown / max);
    g.save();
    g.translate(cx, cy);
    g.rotate(nAng);
    g.beginPath();
    g.moveTo(-22, 0); g.lineTo(rArc - 34, 0);
    g.lineWidth = 5; g.lineCap = 'round'; g.strokeStyle = '#ff5a36';
    g.shadowColor = 'rgba(255,90,54,.7)'; g.shadowBlur = 12; g.stroke();
    g.shadowBlur = 0;
    g.restore();
    g.beginPath(); g.arc(cx, cy, 13, 0, Math.PI * 2);
    g.fillStyle = '#1b222b'; g.fill();
    g.lineWidth = 2.5; g.strokeStyle = 'rgba(255,255,255,.35)'; g.stroke();

    // название машины
    g.fillStyle = cls.color;
    g.font = '700 15px -apple-system, "SF Pro Display", "Segoe UI", Roboto, Arial, sans-serif';
    g.fillText(spec.name.length > 24 ? spec.name.slice(0, 23) + '…' : spec.name, cx, cy - 62);

    // скорость
    g.fillStyle = '#ffffff';
    g.font = '800 74px -apple-system, "SF Pro Display", "Segoe UI", Roboto, Arial, sans-serif';
    g.fillText(String(Math.round(shown)), cx, cy + 26);
    g.fillStyle = 'rgba(255,255,255,.55)';
    g.font = '600 17px -apple-system, "SF Pro Display", "Segoe UI", Roboto, Arial, sans-serif';
    g.fillText('км/ч', cx, cy + 72);

    // передача
    var gear;
    if (p.reverse && p.vLong < -0.3) gear = 'R';
    else if (speed < 1) gear = 'N';
    else gear = 'A' + Math.min(6, 1 + Math.floor((speed / spec.vmax) * 5.4));
    if (gear !== state.gear) state.gear = gear;
    var pillW = 64, pillH = 30, pillY = cy + 96;
    roundRectPath(g, cx - pillW / 2, pillY - pillH / 2, pillW, pillH, 10);
    g.fillStyle = 'rgba(255,255,255,.09)'; g.fill();
    g.lineWidth = 1.5; g.strokeStyle = 'rgba(255,255,255,.18)'; g.stroke();
    g.fillStyle = '#e8eef5';
    g.font = '800 18px -apple-system, "SF Pro Display", "Segoe UI", Roboto, Arial, sans-serif';
    g.fillText(gear, cx, pillY + 1);
  };

  /* ====================== подсказки / тосты ====================== */
  UI.setHint = function (html) {
    if (!el.hint) return;
    if (!html) { el.hint.classList.add('hidden'); state.hintText = ''; return; }
    if (state.hintText !== html) { state.hintText = html; el.hint.innerHTML = html; }
    el.hint.classList.remove('hidden');
  };

  UI.toast = function (text, ms) {
    if (!el.toast) return;
    el.toast.textContent = text;
    el.toast.classList.add('show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, ms || 1900);
  };

  /* ====================== планшет ====================== */
  function updateClock() {
    var d = new Date();
    var hh = String(d.getHours()).padStart(2, '0'), mm = String(d.getMinutes()).padStart(2, '0');
    if (el.tabClock) el.tabClock.textContent = hh + ':' + mm;
    if (el.tabDate) {
      var s = d.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
      el.tabDate.textContent = s.charAt(0).toUpperCase() + s.slice(1);
    }
    if (el.tabBattery) el.tabBattery.textContent = '▮▮▮ 86%';
  }

  function setScreen(name) {
    state.screen = name;
    if (el.tabHome) el.tabHome.classList.toggle('hidden', name !== 'home');
    if (el.tabCars) el.tabCars.classList.toggle('hidden', name !== 'cars');
    if (el.tabCode) el.tabCode.classList.toggle('hidden', name !== 'code');
    if (el.tabAdmin) el.tabAdmin.classList.toggle('hidden', name !== 'admin');
    if (el.tabletClose) el.tabletClose.classList.toggle('hidden', name !== 'home');
    if (name === 'cars') { renderCatalog(); UI.setServers(state.game.getServerCars()); }
    if (name === 'admin') UI.admRequest();
  }
  UI.getScreen = function () { return state.screen; };

  UI.openTablet = function () {
    if (!el.tablet) return;
    state.tabletOpen = true;
    el.tablet.classList.remove('hidden');
    updateClock();
    setScreen('home');
    if (state.game.onTabletToggle) state.game.onTabletToggle(true);
  };
  UI.closeTablet = function () {
    if (!el.tablet || !state.tabletOpen) return;
    state.tabletOpen = false;
    el.tablet.classList.add('hidden');
    if (state.game.onTabletToggle) state.game.onTabletToggle(false);
  };
  UI.toggleTablet = function () { if (state.tabletOpen) UI.closeTablet(); else UI.openTablet(); };
  UI.isTabletOpen = function () { return state.tabletOpen; };

  function renderClassTabs() {
    var html = '';
    var order = ['low', 'mid', 'high'];
    for (var i = 0; i < order.length; i++) {
      var c = global.CAR_CLASSES[order[i]];
      var n = global.CAR_CATALOG.filter(function (s) { return s.cls === order[i]; }).length;
      html += '<button class="classTab' + (state.classTab === c.id ? ' active' : '') + '" data-cls="' + c.id + '" style="--c:' + c.color + '">' +
        '<i></i>' + c.title + ' <span>' + n + '</span></button>';
    }
    el.classTabs.innerHTML = html;
  }

  function renderCatalog() {
    renderClassTabs();
    var cls = global.CAR_CLASSES[state.classTab];
    var html = '';
    for (var i = 0; i < global.CAR_CATALOG.length; i++) {
      var s = global.CAR_CATALOG[i];
      if (s.cls !== state.classTab) continue;
      html += '<button class="carCard" data-id="' + s.id + '" style="--c:' + cls.color + '">' +
        '<div class="ccName">' + esc(s.name) + '</div>' +
        '<div class="ccSpec">' + s.hp + ' л.с. · ' + s.vmax + ' км/ч · ' + s.drive + '<br>' + esc(s.engine) + '</div>' +
        '<div class="ccGo">ЗАСПАВНИТЬ →</div></button>';
    }
    el.catalogGrid.innerHTML = html;
  }

  UI.setServers = function (list) {
    state.servers = list || [];
    if (!el.serverList) return;
    el.serverCount.textContent = state.servers.length;
    if (!state.servers.length) {
      el.serverList.innerHTML = '<div class="srvEmpty">На сервере пока нет машин.<br>Выберите автомобиль слева — он появится перед персонажем.</div>';
      return;
    }
    var html = '';
    for (var i = 0; i < state.servers.length; i++) {
      var s = state.servers[i];
      var cls = global.CAR_CLASSES[s.cls] || { color: '#8ab4ff', short: '' };
      html += '<div class="srvItem">' +
        '<div class="srvTop"><span>' + esc(s.name) + '</span><span class="srvClass" style="color:' + cls.color + '">' + cls.short + '</span></div>' +
        '<div class="srvWho">Водитель: ' + (s.driver ? esc(s.driver) : 'никто') + ' · двери ' + (s.locked ? 'закрыты' : 'открыты') + '</div>' +
        '<div class="srvBtns">' +
        '<button class="srvBtn ' + (s.locked ? 'open' : 'lock') + '" data-act="lock" data-id="' + s.id + '">' + (s.locked ? 'Открыть двери' : 'Закрыть двери') + '</button>' +
        '<button class="srvBtn warn" data-act="unload" data-id="' + s.id + '">Выгрузить</button>' +
        '</div></div>';
    }
    el.serverList.innerHTML = html;
  };

  /* ====================== служебная панель ====================== */
  UI.setAdmAuthed = function (v) { state.admAuthed = !!v; };
  UI.admRequest = function () { if (state.game && state.game.admRefresh) state.game.admRefresh(); };

  function openAdminOrCode() {
    if (state.admAuthed) { setScreen('admin'); return; }
    setScreen('code');
    if (el.codeErr) el.codeErr.textContent = '';
    if (el.codeInput) { el.codeInput.value = ''; setTimeout(function () { try { el.codeInput.focus(); } catch (e) {} }, 40); }
  }
  function submitCode() {
    if (!el.codeInput) return;
    var code = String(el.codeInput.value || '').replace(/\D/g, '');
    if (code.length !== 4) { el.codeErr.textContent = 'Нужно 4 цифры'; return; }
    el.codeErr.textContent = 'Проверяем…';
    state.game.admSubmit(code);
  }
  UI.admCodeResult = function (ok, reason) {
    if (ok) {
      state.admAuthed = true;
      if (el.codeErr) el.codeErr.textContent = '';
      setScreen('admin');
      return;
    }
    if (el.codeErr) {
      el.codeErr.textContent = reason === 'code' ? 'Неверный код' : (reason === 'offline' ? 'Нет связи с сервером' : 'Не удалось войти');
    }
  };

  UI.admRenderPlayers = function (list) {
    state.admPlayers = list || [];
    if (!el.admPlayers) return;
    if (el.admPlayerCount) el.admPlayerCount.textContent = state.admPlayers.length;
    var myId = state.game.myNetId ? state.game.myNetId() : 0;
    var html = '';
    for (var i = 0; i < state.admPlayers.length; i++) {
      var p = state.admPlayers[i];
      var me = p.id === myId;
      html += '<div class="admItem"><div class="admTop"><span>' + esc(p.name) +
        (p.adm ? ' <b class="admTag">админ</b>' : '') + (me ? ' <b class="admTag me">вы</b>' : '') + '</span>' +
        '<span class="admId">#' + p.id + (p.drive ? ' · за рулём' : '') + '</span></div>';
      if (!me) {
        html += '<div class="admBtns">' +
          '<button class="srvBtn" data-adm="kick" data-id="' + p.id + '">Кик</button>' +
          '<button class="srvBtn" data-adm="tpto" data-id="' + p.id + '">Его ко мне</button>' +
          '<button class="srvBtn" data-adm="goto" data-id="' + p.id + '">Меня к нему</button>' +
          '<button class="srvBtn warn" data-adm="ban" data-id="' + p.id + '" data-name="' + esc(p.name) + '">Бан навсегда</button>' +
          '</div>';
      }
      html += '</div>';
    }
    el.admPlayers.innerHTML = html || '<div class="srvEmpty">В комнате никого нет</div>';
  };

  UI.admRenderBans = function (list) {
    state.admBans = list || [];
    if (!el.admBans) return;
    if (el.admBanCount) el.admBanCount.textContent = state.admBans.length;
    var html = '', now = Date.now();
    for (var i = 0; i < state.admBans.length; i++) {
      var b = state.admBans[i];
      var left = b.until < 0 ? 'навсегда' : ('ещё ' + Math.max(1, Math.ceil((b.until - now) / 60000)) + ' мин');
      html += '<div class="admItem"><div class="admTop"><span>' + esc(b.name) + '</span><span class="admId">' + left + '</span></div>' +
        '<div class="admBtns"><button class="srvBtn open" data-adm="unban" data-name="' + esc(b.name) + '">Снять бан</button></div></div>';
    }
    el.admBans.innerHTML = html || '<div class="srvEmpty">Банов нет</div>';
  };

  UI.admRenderCars = function (list) {
    state.admCars = list || [];
    if (!el.admCars) return;
    if (el.admCarCount) el.admCarCount.textContent = state.admCars.length;
    var html = '';
    for (var i = 0; i < state.admCars.length; i++) {
      var c = state.admCars[i];
      var spec = global.CAR_BY_ID && global.CAR_BY_ID[c.id];
      html += '<div class="admItem"><div class="admTop"><span>' + esc(spec ? spec.name : c.id) + '</span>' +
        '<span class="admId">#' + c.n + ' · двери ' + (c.l ? 'закрыты' : 'открыты') + '</span></div>' +
        '<div class="admBtns"><span class="admId" style="margin-right:auto">владелец: ' + esc(c.owner || '?') + '</span>' +
        '<button class="srvBtn ' + (c.l ? 'open' : 'lock') + '" data-adm="doors" data-n="' + c.n + '">' + (c.l ? 'Открыть двери' : 'Закрыть двери') + '</button>' +
        '<button class="srvBtn warn" data-adm="rmv" data-n="' + c.n + '">Выгрузить</button>' +
        '</div></div>';
    }
    el.admCars.innerHTML = html || '<div class="srvEmpty">Машин на сервере нет</div>';
  };

  UI.setAdmButtons = function (invis, fly) {
    if (el.admInvis) {
      el.admInvis.textContent = 'Невидимость: ' + (invis ? 'вкл' : 'выкл');
      el.admInvis.classList.toggle('on', !!invis);
    }
    if (el.admFly) {
      el.admFly.textContent = 'Полёт: ' + (fly ? 'вкл' : 'выкл');
      el.admFly.classList.toggle('on', !!fly);
    }
  };

  function onAdmListClick(e) {
    var b = e.target.closest('[data-adm]');
    if (!b) return;
    var act = b.getAttribute('data-adm');
    var id = parseInt(b.getAttribute('data-id') || '0', 10);
    var n = parseInt(b.getAttribute('data-n') || '0', 10);
    if (act === 'kick') state.game.admKick(id);
    else if (act === 'ban') state.game.admBan(id, b.getAttribute('data-name'));
    else if (act === 'tpto') state.game.admBringToMe(id);
    else if (act === 'goto') state.game.admGoTo(id);
    else if (act === 'unban') state.game.admUnban(b.getAttribute('data-name'));
    else if (act === 'doors') state.game.admDoors(n);
    else if (act === 'rmv') state.game.admRm(n);
  }

  function bind() {
    el.tabletBtn.addEventListener('click', function () { UI.openTablet(); });
    el.openCars.addEventListener('click', function () { setScreen('cars'); });
    el.carsBack.addEventListener('click', function () { setScreen('home'); });
    el.tabletClose.addEventListener('click', function () { UI.closeTablet(); });
    el.tabletClose2.addEventListener('click', function () { UI.closeTablet(); });
    el.tabletBackdrop.addEventListener('click', function () { UI.closeTablet(); });
    if (el.admCorner) el.admCorner.addEventListener('click', openAdminOrCode);
    if (el.codeBack) el.codeBack.addEventListener('click', function () { setScreen('home'); });
    if (el.codeGo) el.codeGo.addEventListener('click', submitCode);
    if (el.codeInput) el.codeInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submitCode(); } });
    if (el.tabletClose3) el.tabletClose3.addEventListener('click', function () { UI.closeTablet(); });
    if (el.tabletClose4) el.tabletClose4.addEventListener('click', function () { UI.closeTablet(); });
    if (el.admBack) el.admBack.addEventListener('click', function () { setScreen('home'); });
    if (el.admRefresh) el.admRefresh.addEventListener('click', function () { UI.admRequest(); });
    if (el.admPlayers) el.admPlayers.addEventListener('click', onAdmListClick);
    if (el.admBans) el.admBans.addEventListener('click', onAdmListClick);
    if (el.admCars) el.admCars.addEventListener('click', onAdmListClick);
    if (el.admBanBtn) el.admBanBtn.addEventListener('click', function () {
      var nm = (el.admBanName && el.admBanName.value || '').trim();
      if (!nm) { UI.toast('Введите имя для бана'); return; }
      state.game.admBanName(nm);
      el.admBanName.value = '';
    });
    if (el.admInvis) el.admInvis.addEventListener('click', function () { state.game.admToggleInvis(); });
    if (el.admFly) el.admFly.addEventListener('click', function () { state.game.admToggleFly(); });
    setInterval(function () { if (state.tabletOpen && state.screen === 'admin') UI.admRequest(); }, 2000);

    el.classTabs.addEventListener('click', function (e) {
      var b = e.target.closest('.classTab');
      if (!b) return;
      state.classTab = b.getAttribute('data-cls');
      renderCatalog();
    });
    el.catalogGrid.addEventListener('click', function (e) {
      var b = e.target.closest('.carCard');
      if (!b) return;
      var id = b.getAttribute('data-id');
      state.game.spawnCar(id);
    });
    el.serverList.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var id = parseInt(b.getAttribute('data-id'), 10);
      var act = b.getAttribute('data-act');
      if (act === 'lock') state.game.toggleLock(id);
      else if (act === 'unload') state.game.unloadCar(id);
    });
    window.addEventListener('resize', function () { /* канвы фиксированного размера, всё масштабируется CSS */ });
  }

  UI.init = function (game) {
    state.game = game;
    el.hud = $('hud'); el.minimap = $('minimap'); el.speedo = $('speedo');
    el.tabletBtn = $('tabletBtn'); el.hint = $('hint'); el.toast = $('toast');
    el.tablet = $('tablet'); el.tabletBackdrop = $('tabletBackdrop');
    el.tabHome = $('tabHome'); el.tabCars = $('tabCars');
    el.openCars = $('openCars'); el.carsBack = $('carsBack');
    el.tabletClose = $('tabletClose'); el.tabletClose2 = $('tabletClose2');
    el.classTabs = $('classTabs'); el.catalogGrid = $('catalogGrid');
    el.serverList = $('serverList'); el.serverCount = $('serverCount');
    el.tabClock = $('tabClock'); el.tabDate = $('tabDate'); el.tabBattery = $('tabBattery');
    el.tabCode = $('tabCode'); el.tabAdmin = $('tabAdmin');
    el.admCorner = $('admCorner'); el.codeBack = $('codeBack'); el.codeGo = $('codeGo'); el.codeInput = $('codeInput'); el.codeErr = $('codeErr');
    el.tabletClose3 = $('tabletClose3'); el.tabletClose4 = $('tabletClose4');
    el.admBack = $('admBack'); el.admRefresh = $('admRefresh');
    el.admPlayers = $('admPlayers'); el.admPlayerCount = $('admPlayerCount');
    el.admBans = $('admBans'); el.admBanCount = $('admBanCount'); el.admBanName = $('admBanName'); el.admBanBtn = $('admBanBtn');
    el.admCars = $('admCars'); el.admCarCount = $('admCarCount');
    el.admInvis = $('admInvis'); el.admFly = $('admFly');
    el.start = $('start'); el.playBtn = $('playBtn');

    ctxMini = el.minimap.getContext('2d');
    ctxSpeedo = el.speedo.getContext('2d');
    buildMinimapStatic(game.world);
    bind();
  };

  UI.showHUD = function () { el.hud.classList.remove('hidden'); };
  UI.hideStart = function () { el.start.classList.add('fade'); setTimeout(function () { el.start.classList.add('hidden'); }, 380); };

  /* данные о состоянии — для отладки из консоли */
  UI.debugState = state;

  global.BlackUSAUI = UI;
})(typeof window !== 'undefined' ? window : globalThis);
