'use strict';
/*
 * BlackUSA — игровой сервер (Node.js, без внешних зависимостей).
 * Запуск:  node server.js   (порт из переменной PORT, по умолчанию 8787)
 * Работает как «комната»: игроки подключаются по WebSocket, сервер хранит
 * список игроков и машин, пересылает состояние остальным и раздаёт снимок
 * состояния тем, кто подключился позже.
 *
 * Протокол (JSON-текст):
 *   клиент → сервер
 *     {t:'join', room:'gorod', name:'Кирилл'}       войти в комнату
 *     {t:'st', p:[x,y,z,yaw], a:0..1, car:{...}}     своё состояние 15–20 раз/с (car — если за рулём)
 *     {t:'spawn', c:{...}}                           заспавнить машину (c — описание машины)
 *     {t:'car', n:netId, ...}                        состояние своей машины (если её считает клиент)
 *     {t:'doors', n:netId, l:1}                      закрыть/открыть двери
 *     {t:'rmv', n:netId}                             выгрузить машину (свою)
 *     {t:'ping', k:число}                            измерить задержку
 *   сервер → клиент
 *     {t:'welcome', id, room, players:[{id,name,st}], cars:[{n,o,c,st,l}]}
 *     {t:'join', id, name, st} | {t:'leave', id}
 *     {t:'st', id, ...} | {t:'car', n, ...} | {t:'spawn', n, o, c} | {t:'rmv', n} | {t:'doors', n, l}
 *     {t:'pong', k}
 */
const http = require('http');
const crypto = require('crypto');

const PORT = process.env.PORT || 8787;
const HOST = '0.0.0.0';
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_PLAYERS = 16;
const MAX_CARS = 80;
const MAX_MSG = 64 * 1024;
const MAX_ROOMS = 200;

const rooms = new Map();       // имя комнаты -> { clients: Map(id->client), players: Map(id->{name,st}), cars: Map(netId->{o,c,st,l}), nextCar }
let nextId = 1;
let nextCarId = 1;
const startedAt = Date.now();
const stats = { totalConnections: 0, totalMessages: 0, totalBytesIn: 0, totalBytesOut: 0 };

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
function roomSummary(r) {
  return { room: r.name, players: r.players.size, cars: r.cars.size };
}

/* ---------------- WebSocket: кадры ---------------- */
function sendFrame(sock, opcode, payload) {
  if (!sock || sock.destroyed) return;
  const len = payload.length;
  let head;
  if (len < 126) { head = Buffer.allocUnsafe(2); head[1] = len; }
  else if (len < 65536) { head = Buffer.allocUnsafe(4); head[1] = 126; head.writeUInt16BE(len, 2); }
  else { head = Buffer.allocUnsafe(10); head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
  head[0] = 0x80 | opcode;
  try {
    sock.write(len < 8192 ? Buffer.concat([head, payload]) : head);
    if (len >= 8192) sock.write(payload);
  } catch (e) { /* соединение закрылось */ }
  stats.totalBytesOut += len + head.length;
}
function sendJson(client, obj) {
  sendFrame(client.sock, 0x1, Buffer.from(JSON.stringify(obj), 'utf8'));
}
function broadcast(room, obj, exceptId) {
  const str = JSON.stringify(obj);
  const buf = Buffer.from(str, 'utf8');
  for (const c of room.clients.values()) {
    if (c.id === exceptId) continue;
    sendFrame(c.sock, 0x1, buf);
  }
}

/* ---------------- игроки и комнаты ---------------- */
function leaveRoom(client) {
  const room = client.room;
  if (!room) return;
  room.clients.delete(client.id);
  room.players.delete(client.id);
  for (const [n, car] of room.cars) {
    if (car.o === client.id) {
      room.cars.delete(n);
      broadcast(room, { t: 'rmv', n: n });
    }
  }
  broadcast(room, { t: 'leave', id: client.id });
  client.room = null;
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
    if (msg.d) st.d = 1;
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
    if (car.o !== client.id && !client.admin) return;
    room.cars.delete(msg.n);
    broadcast(room, { t: 'rmv', n: msg.n }, 0);
  } else if (t === 'ping') {
    sendJson(client, { t: 'pong', k: msg.k });
  }
}

/* ---------------- приём кадров ---------------- */
function onData(client, chunk) {
  stats.totalBytesIn += chunk.length;
  client.buf = client.buf.length ? Buffer.concat([client.buf, chunk]) : chunk;
  if (client.buf.length > MAX_MSG * 4) { client.sock.destroy(); return; }
  for (;;) {
    const buf = client.buf;
    if (buf.length < 2) return;
    const b0 = buf[0], b1 = buf[1];
    const fin = (b0 & 0x80) !== 0, opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let len = b1 & 0x7f, off = 2;
    if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
    else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
    if (len > MAX_MSG) { client.sock.destroy(); return; }
    let mask = null;
    if (masked) { if (buf.length < off + 4) return; mask = buf.subarray(off, off + 4); off += 4; }
    if (buf.length < off + len) return;
    let payload = buf.subarray(off, off + len);
    if (masked) {
      const out = Buffer.allocUnsafe(len);
      for (let i = 0; i < len; i++) out[i] = payload[i] ^ mask[i & 3];
      payload = out;
    }
    client.buf = buf.subarray(off + len);
    if (opcode === 0x8) { // close
      sendFrame(client.sock, 0x8, Buffer.alloc(0));
      client.sock.end();
      return;
    } else if (opcode === 0x9) { sendFrame(client.sock, 0xA, payload); continue; }
    else if (opcode === 0xA) { client.alive = Date.now(); continue; }
    else if (opcode === 0x1 || opcode === 0x0) {
      if (client.frag && client.fragOp === null) { /* пусто */ }
      if (!fin) {
        if (!client.frag) { client.frag = [payload]; client.fragOp = opcode; }
        else client.frag.push(payload);
        if (client.fragLen == null) client.fragLen = 0;
        client.fragLen += payload.length;
        if (client.fragLen > MAX_MSG) { client.sock.destroy(); return; }
        continue;
      }
      let data = payload;
      if (client.frag) { client.frag.push(payload); data = Buffer.concat(client.frag); client.frag = null; client.fragLen = 0; }
      client.alive = Date.now();
      if ((client.fragOp != null ? client.fragOp : opcode) === 0x1) {
        let msg = null;
        try { msg = JSON.parse(data.toString('utf8')); } catch (e) { msg = null; }
        if (msg) handleMessage(client, msg);
      }
      client.fragOp = null;
    } else if (opcode === 0x2) {
      // двоичные кадры не используются
    }
  }
}

/* ---------------- HTTP + upgrade ---------------- */
const server = http.createServer((req, res) => {
  const url = (req.url || '/').split('?')[0];
  if (url === '/health' || url === '/') {
    const list = [];
    for (const r of rooms.values()) list.push(roomSummary(r));
    const body = JSON.stringify({
      ok: true, service: 'blackusa-server', up: Math.round((Date.now() - startedAt) / 1000),
      rooms: list, connections: stats.totalConnections, messages: stats.totalMessages,
      bytesIn: stats.totalBytesIn, bytesOut: stats.totalBytesOut
    });
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    res.end(body);
  } else {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('BlackUSA server: connect by WebSocket. Health: /health');
  }
});

server.on('upgrade', (req, socket, head) => {
  const key = req.headers['sec-websocket-key'];
  if (!key) { socket.destroy(); return; }
  const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    'Sec-WebSocket-Accept: ' + accept + '\r\n\r\n'
  );
  socket.setNoDelay(true);
  const client = { id: nextId++, sock: socket, room: null, name: '', alive: Date.now(), buf: Buffer.alloc(0), frag: null, fragOp: null, fragLen: 0 };
  stats.totalConnections++;
  socket.on('data', (d) => onData(client, d));
  socket.on('close', () => leaveRoom(client));
  socket.on('error', () => leaveRoom(client));
  if (head && head.length) onData(client, head);
});

// раз в 20 с — ping всем; молчащих дольше 50 с отключаем
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    for (const c of room.clients.values()) {
      if (now - c.alive > 50000) { try { c.sock.destroy(); } catch (e) {} leaveRoom(c); continue; }
      sendFrame(c.sock, 0x9, Buffer.alloc(0));
    }
  }
}, 20000).unref();

server.listen(PORT, HOST, () => {
  console.log('BlackUSA server listening on ' + HOST + ':' + PORT);
});
