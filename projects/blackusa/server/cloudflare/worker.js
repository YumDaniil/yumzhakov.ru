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

function json(obj) {
  return new Response(JSON.stringify(obj), {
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

  /* ---------- HTTP: апгрейд до WebSocket и /health ---------- */
  async fetch(req) {
    const url = new URL(req.url);
    const upgrade = (req.headers.get('upgrade') || '').toLowerCase();
    if (upgrade === 'websocket') {
      const pair = new WebSocketPair();
      const client = pair[0], server = pair[1];
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ id: 0, name: '', room: url.searchParams.get('room') || ROOM_DEFAULT, st: null, cars: [] });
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

    if (t === 'join') {
      if (!a.id) a.id = this.maxId() + 1;
      a.name = String(msg.name || 'Игрок').slice(0, 20);
      a.st = msg.st && typeof msg.st === 'object' ? { p: msg.st.p, a: msg.st.a, car: msg.st.car, d: msg.st.d ? 1 : undefined } : null;
      this.setAtt(ws, a);
      const players = [], cars = [];
      for (const other of this.ctx.getWebSockets()) {
        if (other === ws) continue;
        const b = other.deserializeAttachment();
        if (!b || !b.id) continue;
        players.push({ id: b.id, name: b.name, st: b.st });
        if (b.cars) for (const c of b.cars) cars.push({ n: c.n, o: b.id, c: c.c, st: c.st || null, l: c.l || 0 });
      }
      this.send(ws, { t: 'welcome', id: a.id, room: a.room, players: players, cars: cars });
      this.broadcast({ t: 'join', id: a.id, name: a.name, st: a.st }, ws);
      return;
    }
    if (!a.id) return;

    if (t === 'st') {
      a.st = { p: msg.p, a: msg.a };
      if (msg.d) a.st.d = 1;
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

  dropSocket(ws) {
    const a = this.att(ws);
    if (!a.id) return;
    for (const c of (a.cars || [])) this.broadcast({ t: 'rmv', n: c.n }, ws);
    this.broadcast({ t: 'leave', id: a.id }, ws);
  }

  async webSocketClose(ws) {
    this.dropSocket(ws);
  }
  async webSocketError(ws) {
    this.dropSocket(ws);
  }
}
