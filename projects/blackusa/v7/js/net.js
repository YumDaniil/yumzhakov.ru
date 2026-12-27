/* BlackUSA — сетевой слой (WebSocket до сервера на Cloudflare Workers).
   Протокол: JSON-текст; см. README сервера (репозиторий blackusa-server). */
(function (global) {
  'use strict';

  var DEFAULT_URL = 'wss://blackusa-server.yumdaniil00.workers.dev/ws';
  var DEFAULT_ROOM = 'gorod';

  var Net = {
    url: DEFAULT_URL,
    room: DEFAULT_ROOM,
    name: '',
    gender: 'm',
    id: 0,
    status: 'off',          // off | connecting | online | retry
    players: 0,
    lastError: '',
    ws: null,
    handlers: {},
    queue: [],
    manualClose: false,
    retryMs: 1200,
    connectedOnce: false,
    pingTimer: 0,
    lastPing: 0,
    latency: 0,

    configure: function (opts) {
      if (opts.url) this.url = opts.url;
      if (opts.room) this.room = opts.room;
      if (opts.name) this.name = opts.name;
      if (opts.gender) this.gender = opts.gender;
    },

    on: function (type, fn) {
      (this.handlers[type] = this.handlers[type] || []).push(fn);
    },

    emit: function (type, msg) {
      var list = this.handlers[type];
      if (!list) return;
      for (var i = 0; i < list.length; i++) {
        try { list[i](msg); } catch (e) { if (global.console) console.error('net handler', type, e); }
      }
    },

    setStatus: function (s) {
      if (this.status === s) return;
      this.status = s;
      this.emit('status', { status: s });
    },

    connect: function () {
      var self = this;
      if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return;
      this.manualClose = false;
      this.setStatus(this.connectedOnce ? 'retry' : 'connecting');
      var wsUrl = this.url + (this.url.indexOf('?') >= 0 ? '&' : '?') + 'room=' + encodeURIComponent(this.room);
      var ws;
      try { ws = new WebSocket(wsUrl); } catch (e) { this.scheduleRetry(); return; }
      this.ws = ws;
      // если соединение «висит» в состоянии CONNECTING дольше 8 с — считаем, что связи нет
      var openTimer = setTimeout(function () {
        if (ws && ws.readyState === 0) { try { ws.close(); } catch (e) {} }
      }, 8000);

      ws.onopen = function () {
        clearTimeout(openTimer);
        self.retryMs = 1200;
        self.connectedOnce = true;
        self.emit('open', {});
        // вход в комнату с текущим состоянием игрока (координаты подставит игра через Net.joinState)
        var st = self.joinState || null;
        ws.send(JSON.stringify({ t: 'join', room: self.room, name: self.name, g: self.gender, st: st }));
        self.flushQueue();
        var sendPing = function () {
          if (self.ws && self.ws.readyState === 1) {
            self.lastPing = Date.now();
            try { self.ws.send(JSON.stringify({ t: 'ping', k: self.lastPing })); } catch (e) {}
          }
        };
        sendPing();                                   // задержка видна сразу после подключения
        self.pingTimer = setInterval(sendPing, 15000);
      };

      ws.onmessage = function (e) {
        var msg = null;
        try { msg = JSON.parse(e.data); } catch (err) { return; }
        if (!msg || typeof msg !== 'object') return;
        if (msg.t === 'welcome') {
          self.id = msg.id;
          self.players = 1 + (msg.players ? msg.players.length : 0);
          self.setStatus('online');
          self.emit('welcome', msg);
          return;
        }
        if (msg.t === 'join') self.players++;
        else if (msg.t === 'leave') self.players = Math.max(1, self.players - 1);
        if (msg.t === 'pong' && msg.k) { self.latency = Date.now() - msg.k; return; }
        self.emit(msg.t, msg);
      };

      ws.onclose = function () {
        clearTimeout(openTimer);
        clearInterval(self.pingTimer);
        if (self.ws === ws) self.ws = null;
        if (self.manualClose) { self.setStatus('off'); return; }
        self.scheduleRetry();
      };
      ws.onerror = function () { /* закроется сам, сработает onclose */ };
    },

    scheduleRetry: function () {
      var self = this;
      this.setStatus('retry');
      var delay = this.retryMs;
      this.retryMs = Math.min(8000, Math.round(this.retryMs * 1.6));
      setTimeout(function () { if (!self.manualClose) self.connect(); }, delay);
    },

    close: function () {
      this.manualClose = true;
      clearInterval(this.pingTimer);
      if (this.ws) { try { this.ws.close(); } catch (e) {} this.ws = null; }
      this.setStatus('off');
    },

    send: function (obj) {
      if (this.ws && this.ws.readyState === 1) {
        try { this.ws.send(JSON.stringify(obj)); return true; } catch (e) {}
      }
      if (this.queue.length < 60) this.queue.push(obj);
      return false;
    },

    flushQueue: function () {
      if (!this.ws || this.ws.readyState !== 1) return;
      var q = this.queue; this.queue = [];
      for (var i = 0; i < q.length; i++) {
        try { this.ws.send(JSON.stringify(q[i])); } catch (e) { break; }
      }
    },

    isOnline: function () { return this.status === 'online' && !!this.ws && this.ws.readyState === 1; }
  };

  global.BlackUSANet = Net;
})(window);
