/*
 * BlackUSA — игровой сервер для Cloudflare Workers + Durable Objects.
 * Бесплатный план: 100 тыс. запросов/день (входящие сообщения WebSocket считаются 20:1).
 *
 * Как работает:
 *   - воркер принимает запросы на /ws?room=ИМЯ и /health;
 *   - на каждую комнату создаётся Durable Object (класс Room) — он один держит
 *     список игроков и машин и рассылает сообщения;
 *   - WebSocket подключён через Hibernation API: пока никто не пишет, объект спит
 *     и не тратит лимиты; всё состояние комнаты хранится в «вложениях» сокетов
 *     (serializeAttachment), поэтому переживает сон.
 *
 * Протокол — тот же, что у Node/Deno-версий (JSON-текст по WebSocket).
 */
const MAX_PLAYERS = 16;
const MAX_CARS = 80;
const ROOM_DEFAULT = 'gorod';
// ключ для административного удаления игроков из комнаты: GET /kick?room=gorod&ids=2,3&key=...
const KICK_KEY = 'busa-kick-7f3a9c2e';
// 4-значный код служебной панели в планшете
const ADMIN_CODE = '8632';
const BAN_MINUTES = 15;   // на сколько минут закрывать вход выгнанному по имени

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const roomName = (url.searchParams.get('room') || ROOM_DEFAULT).slice(0, 24) || ROOM_DEFAULT;

    if (url.pathname === '/health') {
      if (!url.searchParams.get('room')) {
        return json({ ok: true, service: 'blackusa-server', runtime: 'cloudflare' });
      }
      const id = env.ROOMS.idFromName(roomName);
      return env.ROOMS.get(id).fetch(req);
    }

    if (url.pathname === '/kick' || url.pathname === '/reset') {
      const id = env.ROOMS.idFromName(roomName);
      return env.ROOMS.get(id).fetch(req);
    }

    const upgrade = (req.headers.get('upgrade') || '').toLowerCase();
    if (url.pathname === '/ws' || upgrade === 'websocket') {
      const id = env.ROOMS.idFromName(roomName);
      return env.ROOMS.get(id).fetch(req);
    }

    return new Response('BlackUSA server: WebSocket at /ws?room=gorod, health at /health', {
      status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' }
    });
  }
};

function sendJsonTo(ws, obj) {
  try { ws.send(JSON.stringify(obj)); } catch (e) {}
}

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' }
  });
}

export class Room {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.nextCar = 0;
    this.stats = { connections: 0, messages: 0 };
  }

  /* ---------- HTTP: апгрейд до WebSocket, /health и /kick ---------- */
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/kick') {
      if ((url.searchParams.get('key') || '') !== KICK_KEY) return json({ ok: false, error: 'forbidden' }, 403);
      const name = url.searchParams.get('name');
      const ids = (url.searchParams.get('ids') || '').split(',').filter(Boolean).map(Number);
      const mins = Math.max(1, Math.min(240, Number(url.searchParams.get('minutes')) || BAN_MINUTES));
      const until = Date.now() + mins * 60000;
      const kicked = [];
      for (const ws of this.ctx.getWebSockets()) {
        const a0 = ws.deserializeAttachment() || {};
        if (!a0.id) continue;
        const match = ids.length ? ids.indexOf(a0.id) >= 0 : (name && a0.name === name);
        if (!match) continue;
        kicked.push({ id: a0.id, name: a0.name });
        if (a0.name) await this.ctx.storage.put('ban:' + a0.name, until);
        try { ws.close(4001, 'kicked'); } catch (e) {}
      }
      return json({ ok: true, kicked: kicked, banMinutes: mins });
    }
    if (url.pathname === '/reset') {
      if ((url.searchParams.get('key') || '') !== KICK_KEY) return json({ ok: false, error: 'forbidden' }, 403);
      // «выбить» всех из комнаты: Durable Object сбрасывается, все WebSocket закрываются
      try { this.ctx.abort('admin reset'); } catch (e) {}
      return json({ ok: true, reset: true });
    }
    const upgrade = (req.headers.get('upgrade') || '').toLowerCase();
    if (upgrade === 'websocket') {
      const pair = new WebSocketPair();
      const client = pair[0], server = pair[1];
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ id: 0, name: '', g: 'm', room: url.searchParams.get('room') || ROOM_DEFAULT, st: null, cars: [], adm: 0 });
      this.stats.connections++;
      return new Response(null, { status: 101, webSocket: client });
    }
    const sockets = this.ctx.getWebSockets();
    let cars = 0;
    for (const s of sockets) {
      const a = s.deserializeAttachment();
      if (a && a.cars) cars += a.cars.length;
    }
    return json({
      ok: true, service: 'blackusa-server', runtime: 'cloudflare',
      room: url.searchParams.get('room') || ROOM_DEFAULT,
      players: sockets.length, cars: cars,
      connections: this.stats.connections, messages: this.stats.messages
    });
  }

  /* ---------- вспомогательное ---------- */
  att(ws) {
    return ws.deserializeAttachment() || { id: 0, name: '', room: ROOM_DEFAULT, st: null, cars: [] };
  }
  setAtt(ws, a) {
    try { ws.serializeAttachment(a); } catch (e) { /* сокет закрыт */ }
  }
  send(ws, obj) {
    try { ws.send(JSON.stringify(obj)); } catch (e) {}
  }
  broadcast(obj, exceptWs) {
    const s = JSON.stringify(obj);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exceptWs) continue;
      if (ws.readyState !== 1) continue;
      try { ws.send(s); } catch (e) {}
    }
  }
  maxId() {
    let m = 0;
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a && a.id > m) m = a.id;
    }
    return m;
  }
  maxCar() {
    let m = 0;
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a && a.cars) for (const c of a.cars) if (c.n > m) m = c.n;
    }
    return m;
  }

  /* ---------- сообщения ---------- */
  async webSocketMessage(ws, raw) {
    this.stats.messages++;
    if (typeof raw !== 'string') return;
    let msg = null;
    try { msg = JSON.parse(raw); } catch (e) { return; }
    if (!msg || typeof msg !== 'object') return;
    const a = this.att(ws);
    const t = msg.t;

    // если этого игрока выгнали — закрываем при первом же сообщении
    const nowT = Date.now();
    if (a.name) {
      const bannedUntil = await this.ctx.storage.get('ban:' + a.name);
      if (bannedUntil && (bannedUntil < 0 || bannedUntil > nowT)) {
        sendJsonTo(ws, { t: 'error', m: 'banned' });
        try { ws.close(4003, 'banned'); } catch (e) {}
        return;
      }
    }
    // раз в 2 с проверяем остальные сокеты комнаты: вдруг кто-то из них выгнан и молчит
    if (!this._sweepAt || nowT - this._sweepAt > 2000) {
      this._sweepAt = nowT;
      for (const w of this.ctx.getWebSockets()) {
        if (w === ws) continue;
        const b2 = w.deserializeAttachment();
        if (!b2 || !b2.name) continue;
        const until2 = await this.ctx.storage.get('ban:' + b2.name);
        if (until2 && (until2 < 0 || until2 > nowT)) {
          sendJsonTo(w, { t: 'error', m: 'banned' });
          try { w.close(4003, 'banned'); } catch (e) {}
        }
      }
    }

    if (t === 'adm') { await this.handleAdm(ws, a, msg); return; }

    if (t === 'join') {
      if (!a.id) a.id = this.maxId() + 1;
      a.name = String(msg.name || 'Игрок').slice(0, 20);
      a.g = msg.g === 'f' ? 'f' : 'm';
      const banUntil = await this.ctx.storage.get('ban:' + a.name);
      if (banUntil && (banUntil < 0 || banUntil > Date.now())) {
        sendJsonTo(ws, { t: 'error', m: 'banned' });
        try { ws.close(4003, 'banned'); } catch (e) {}
        return;
      }
      a.st = msg.st && typeof msg.st === 'object' ? { p: msg.st.p, a: msg.st.a, car: msg.st.car, d: msg.st.d ? 1 : undefined, h: msg.st.h ? 1 : undefined } : null;
      this.setAtt(ws, a);
      const players = [], cars = [];
      for (const other of this.ctx.getWebSockets()) {
        if (other === ws) continue;
        const b = other.deserializeAttachment();
        if (!b || !b.id) continue;
        players.push({ id: b.id, name: b.name, g: b.g || 'm', st: b.st });
        if (b.cars) for (const c of b.cars) cars.push({ n: c.n, o: b.id, c: c.c, st: c.st || null, l: c.l || 0 });
      }
      this.send(ws, { t: 'welcome', id: a.id, room: a.room, players: players, cars: cars });
      this.broadcast({ t: 'join', id: a.id, name: a.name, g: a.g, st: a.st }, ws);
      return;
    }
    if (!a.id) return;

    if (t === 'st') {
      a.st = { p: msg.p, a: msg.a };
      if (msg.d) a.st.d = 1;
      if (msg.h) a.st.h = 1;
      if (msg.car && typeof msg.car === 'object') a.st.car = msg.car;
      this.setAtt(ws, a);
      this.broadcast({ t: 'st', id: a.id, st: a.st }, ws);
    } else if (t === 'spawn') {
      if (a.cars.length >= MAX_CARS) { this.send(ws, { t: 'error', m: 'too_many_cars' }); return; }
      const n = Math.max(this.nextCar, this.maxCar()) + 1;
      this.nextCar = n;
      const car = { n: n, c: msg.c || {}, st: msg.st || null, l: 0 };
      a.cars.push(car);
      this.setAtt(ws, a);
      this.broadcast({ t: 'spawn', n: n, o: a.id, c: car.c, st: car.st }, ws);
      this.send(ws, { t: 'spawnOk', n: n });
    } else if (t === 'car') {
      const car = (a.cars || []).find((c) => c.n === msg.n);
      if (!car) return;
      car.st = msg.d || null;
      this.setAtt(ws, a);
      this.broadcast({ t: 'car', n: msg.n, d: car.st }, ws);
    } else if (t === 'doors') {
      const car = (a.cars || []).find((c) => c.n === msg.n);
      if (!car) return;
      car.l = msg.l ? 1 : 0;
      this.setAtt(ws, a);
      this.broadcast({ t: 'doors', n: msg.n, l: car.l }, ws);
    } else if (t === 'rmv') {
      const idx = (a.cars || []).findIndex((c) => c.n === msg.n);
      if (idx < 0) return;
      a.cars.splice(idx, 1);
      this.setAtt(ws, a);
      this.broadcast({ t: 'rmv', n: msg.n });
    } else if (t === 'ping') {
      this.send(ws, { t: 'pong', k: msg.k });
    }
  }

  /* ---------- служебная панель (админ) ---------- */
  async handleAdm(ws, a, msg) {
    if (!a.adm) {
      if (msg.cmd === 'auth') {
        if (String(msg.code) === ADMIN_CODE) {
          a.adm = 1; this.setAtt(ws, a);
          sendJsonTo(ws, { t: 'admOk' });
          this.sendAdmPlayers(ws); this.sendAdmCars(ws); await this.sendAdmBans(ws);
        } else sendJsonTo(ws, { t: 'admErr', m: 'code' });
      } else sendJsonTo(ws, { t: 'admErr', m: 'auth' });
      return;
    }
    const cmd = msg.cmd;
    if (cmd === 'players') { this.sendAdmPlayers(ws); return; }
    if (cmd === 'cars') { this.sendAdmCars(ws); return; }
    if (cmd === 'bans') { await this.sendAdmBans(ws); return; }
    if (cmd === 'kick') {
      for (const w of this.ctx.getWebSockets()) {
        const b = w.deserializeAttachment();
        if (b && b.id === msg.id && w !== ws) { sendJsonTo(w, { t: 'error', m: 'kicked' }); try { w.close(4001, 'kicked'); } catch (e) {} }
      }
      this.sendAdmPlayers(ws);
      return;
    }
    if (cmd === 'ban') {
      let targetName = String(msg.name || '').trim().slice(0, 20);
      for (const w of this.ctx.getWebSockets()) {
        const b = w.deserializeAttachment();
        if (b && b.id === msg.id && b.name) {
          targetName = b.name;
          if (w !== ws) { sendJsonTo(w, { t: 'error', m: 'banned' }); try { w.close(4003, 'banned'); } catch (e) {} }
        }
      }
      if (targetName) await this.ctx.storage.put('ban:' + targetName, -1);
      this.sendAdmPlayers(ws); await this.sendAdmBans(ws);
      return;
    }
    if (cmd === 'banname') {
      const nm = String(msg.name || '').trim().slice(0, 20);
      if (!nm) return;
      await this.ctx.storage.put('ban:' + nm, -1);
      for (const w of this.ctx.getWebSockets()) {
        const b = w.deserializeAttachment();
        if (b && b.name === nm) { sendJsonTo(w, { t: 'error', m: 'banned' }); try { w.close(4003, 'banned'); } catch (e) {} }
      }
      await this.sendAdmBans(ws);
      return;
    }
    if (cmd === 'unban') {
      await this.ctx.storage.delete('ban:' + String(msg.name || '').slice(0, 20));
      await this.sendAdmBans(ws);
      return;
    }
    if (cmd === 'doors') {
      let done = false;
      for (const w of this.ctx.getWebSockets()) {
        const b = w.deserializeAttachment();
        if (!b || !b.cars) continue;
        const car = b.cars.find((c) => c.n === msg.n);
        if (!car) continue;
        car.l = msg.l ? 1 : 0;
        try { w.serializeAttachment(b); } catch (e) {}
        const s = JSON.stringify({ t: 'doors', n: msg.n, l: car.l });
        for (const w2 of this.ctx.getWebSockets()) { if (w2.readyState === 1) { try { w2.send(s); } catch (e) {} } }
        done = true; break;
      }
      this.sendAdmCars(ws);
      return;
    }
    if (cmd === 'rmv') {
      for (const w of this.ctx.getWebSockets()) {
        const b = w.deserializeAttachment();
        if (!b || !b.cars) continue;
        const idx = b.cars.findIndex((c) => c.n === msg.n);
        if (idx < 0) continue;
        b.cars.splice(idx, 1);
        try { w.serializeAttachment(b); } catch (e) {}
        const s = JSON.stringify({ t: 'rmv', n: msg.n });
        for (const w2 of this.ctx.getWebSockets()) { if (w2.readyState === 1) { try { w2.send(s); } catch (e) {} } }
        break;
      }
      this.sendAdmCars(ws);
      return;
    }
    if (cmd === 'tpto') {
      const p = Array.isArray(msg.p) ? msg.p : null;
      if (!p) return;
      for (const w of this.ctx.getWebSockets()) {
        const b = w.deserializeAttachment();
        if (b && b.id === msg.id && w !== ws) sendJsonTo(w, { t: 'tpto', p: p });
      }
      return;
    }
  }

  sendAdmPlayers(ws) {
    const list = [];
    for (const w of this.ctx.getWebSockets()) {
      const b = w.deserializeAttachment();
      if (!b || !b.id) continue;
      const st = b.st || {};
      const p = st.p || [0, 0, 0, 0];
      list.push({ id: b.id, name: b.name, g: b.g || 'm', drive: !!st.d, x: p[0], z: p[2], yaw: p[3], adm: !!b.adm });
    }
    list.sort((x, y) => x.id - y.id);
    sendJsonTo(ws, { t: 'admPlayers', players: list });
  }

  sendAdmCars(ws) {
    const list = [];
    for (const w of this.ctx.getWebSockets()) {
      const b = w.deserializeAttachment();
      if (!b || !b.cars) continue;
      for (const c of b.cars) {
        list.push({ n: c.n, o: b.id, owner: b.name, id: c.c && c.c.id, l: c.l || 0, x: c.st ? c.st.x : null, z: c.st ? c.st.z : null });
      }
    }
    list.sort((x, y) => x.n - y.n);
    sendJsonTo(ws, { t: 'admCars', cars: list });
  }

  async sendAdmBans(ws) {
    const list = [];
    const all = await this.ctx.storage.list({ prefix: 'ban:' });
    const now = Date.now();
    for (const [k, v] of all) {
      if (v && (v < 0 || v > now)) list.push({ name: k.slice(4), until: v });
    }
    list.sort((x, y) => x.name.localeCompare(y.name));
    sendJsonTo(ws, { t: 'admBans', bans: list });
  }

  dropSocket(ws) {
    const a = this.att(ws);
    if (!a.id) return;
    for (const c of (a.cars || [])) this.broadcast({ t: 'rmv', n: c.n }, ws);
    this.broadcast({ t: 'leave', id: a.id }, ws);
  }

  async webSocketClose(ws, code, reason, wasClean) {
    // с Hibernation API обязательно завершить закрытие сами: иначе браузер навсегда
    // остаётся в состоянии CLOSING (2) и не узнаёт, что соединение закрыто
    try { ws.close(code === 1000 ? 1000 : 1001, 'bye'); } catch (e) {}
    this.dropSocket(ws);
  }
  async webSocketError(ws) {
    this.dropSocket(ws);
  }
}
