/*
 * BlackUSA — игровой сервер для Deno Deploy (и обычного `deno run`).
 * Запуск локально:  PORT=8000 deno run --allow-net main.js
 * Развёртывание: Deno Deploy, entrypoint — main.js, framework preset «No Preset», Dynamic.
 *
 * Протокол — тот же, что у Node-версии (server.js), JSON-текст по WebSocket.
 */
const rooms = new Map();
let nextId = 1;
let nextCarIdByRoom = new Map();
const startedAt = Date.now();
const stats = { totalConnections: 0, totalMessages: 0, bytesIn: 0, bytesOut: 0 };

const MAX_PLAYERS = 16;
const MAX_CARS = 80;
const MAX_ROOMS = 200;
const MAX_MSG = 64 * 1024;

function getRoom(name) {
  name = String(name == null ? 'gorod' : name).slice(0, 24) || 'gorod';
  let r = rooms.get(name);
  if (!r) {
    if (rooms.size >= MAX_ROOMS) return null;
    r = { name: name, clients: new Map(), players: new Map(), cars: new Map(), nextCar: 1 };
    rooms.set(name, r);
  }
  return r;
}

function sendJson(client, obj) {
  if (!client || client.socket.readyState !== 1) return;
  try {
    const s = JSON.stringify(obj);
    client.socket.send(s);
    stats.bytesOut += s.length;
  } catch (e) { /* соединение закрылось */ }
}

function broadcast(room, obj, exceptId) {
  const s = JSON.stringify(obj);
  for (const c of room.clients.values()) {
    if (c.id === exceptId) continue;
    if (c.socket.readyState !== 1) continue;
    try { c.socket.send(s); stats.bytesOut += s.length; } catch (e) {}
  }
}

function leaveRoom(client) {
  const room = client.room;
  if (!room) return;
  client.room = null;
  room.clients.delete(client.id);
  room.players.delete(client.id);
  for (const [n, car] of [...room.cars]) {
    if (car.o === client.id) {
      room.cars.delete(n);
      broadcast(room, { t: 'rmv', n: n });
    }
  }
  broadcast(room, { t: 'leave', id: client.id });
  if (room.clients.size === 0) rooms.delete(room.name);
}

function joinRoom(client, msg) {
  if (client.room) leaveRoom(client);
  const room = getRoom(msg.room);
  if (!room) { sendJson(client, { t: 'error', m: 'too_many_rooms' }); return; }
  if (room.clients.size >= MAX_PLAYERS) { sendJson(client, { t: 'error', m: 'room_full' }); return; }
  client.name = String(msg.name || 'Игрок').slice(0, 20);
  client.room = room;
  room.clients.set(client.id, client);
  const st = msg.st && typeof msg.st === 'object' ? msg.st : null;
  room.players.set(client.id, { name: client.name, st: st });
  const players = [];
  for (const [id, p] of room.players) if (id !== client.id) players.push({ id: id, name: p.name, st: p.st });
  const cars = [];
  for (const [n, c] of room.cars) cars.push({ n: n, o: c.o, c: c.c, st: c.st || null, l: c.l || 0 });
  sendJson(client, { t: 'welcome', id: client.id, room: room.name, players: players, cars: cars });
  broadcast(room, { t: 'join', id: client.id, name: client.name, st: st }, client.id);
}

function handleMessage(client, msg) {
  if (!msg || typeof msg !== 'object') return;
  stats.totalMessages++;
  const t = msg.t;
  if (t === 'join') { joinRoom(client, msg); return; }
  const room = client.room;
  if (!room) return;
  if (t === 'st') {
    const p = room.players.get(client.id);
    if (!p) return;
    const st = { p: msg.p, a: msg.a };
    if (msg.car && typeof msg.car === 'object') st.car = msg.car;
    p.st = st;
    broadcast(room, { t: 'st', id: client.id, st: st }, client.id);
  } else if (t === 'spawn') {
    if (room.cars.size >= MAX_CARS) { sendJson(client, { t: 'error', m: 'too_many_cars' }); return; }
    const n = room.nextCar++;
    const car = { o: client.id, c: msg.c || {}, st: msg.st || null, l: 0 };
    room.cars.set(n, car);
    broadcast(room, { t: 'spawn', n: n, o: client.id, c: car.c, st: car.st }, client.id);
    sendJson(client, { t: 'spawnOk', n: n });
  } else if (t === 'car') {
    const car = room.cars.get(msg.n);
    if (!car) return;
    car.st = msg.d || null;
    broadcast(room, { t: 'car', n: msg.n, d: car.st }, client.id);
  } else if (t === 'doors') {
    const car = room.cars.get(msg.n);
    if (!car || car.o !== client.id) return;
    car.l = msg.l ? 1 : 0;
    broadcast(room, { t: 'doors', n: msg.n, l: car.l }, client.id);
  } else if (t === 'rmv') {
    const car = room.cars.get(msg.n);
    if (!car) return;
    if (car.o !== client.id) return;
    room.cars.delete(msg.n);
    broadcast(room, { t: 'rmv', n: msg.n }, 0);
  } else if (t === 'ping') {
    sendJson(client, { t: 'pong', k: msg.k });
  }
}

function health() {
  const list = [];
  for (const r of rooms.values()) list.push({ room: r.name, players: r.players.size, cars: r.cars.size });
  return JSON.stringify({
    ok: true, service: 'blackusa-server', runtime: 'deno',
    up: Math.round((Date.now() - startedAt) / 1000),
    rooms: list, connections: stats.totalConnections, messages: stats.totalMessages,
    bytesIn: stats.bytesIn, bytesOut: stats.bytesOut
  });
}

function handler(req) {
  const url = new URL(req.url);
  if (req.headers.get('upgrade') === 'websocket') {
    const { socket, response } = Deno.upgradeWebSocket(req);
    const client = { id: nextId++, socket: socket, room: null, name: '' };
    stats.totalConnections++;
    socket.onopen = function () {};
    socket.onmessage = function (e) {
      stats.bytesIn += typeof e.data === 'string' ? e.data.length : (e.data && e.data.byteLength) || 0;
      if (typeof e.data !== 'string') return;
      let msg = null;
      try { msg = JSON.parse(e.data); } catch (err) { msg = null; }
      if (msg) handleMessage(client, msg);
    };
    socket.onclose = function () { leaveRoom(client); };
    socket.onerror = function () { leaveRoom(client); };
    return response;
  }
  if (url.pathname === '/health' || url.pathname === '/') {
    return new Response(health(), { headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' } });
  }
  return new Response('BlackUSA server: connect by WebSocket. Health: /health', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
}

const port = Number(Deno.env.get('PORT') || 8000);
Deno.serve({ port: port, hostname: '0.0.0.0' }, handler);

export { handler };
