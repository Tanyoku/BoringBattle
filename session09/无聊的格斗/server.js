/* ============================================================
   BORING FIGHT — static server + room signaling relay
   Run: node server.js  (or use start-game.bat)
   ============================================================ */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 8765;
const HOST = process.env.HOST || '0.0.0.0';
const rooms = new Map();
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8'
};
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function json(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}
function randomCode() {
  let code;
  do {
    code = '';
    for (let i = 0; i < 6; i++) code += CODE_CHARS[crypto.randomInt(0, CODE_CHARS.length)];
  } while (rooms.has(code));
  return code;
}
function token() { return crypto.randomBytes(18).toString('base64url'); }
function newRoom() {
  const code = randomCode();
  const room = {
    code,
    host: token(),
    guest: null,
    nextId: 1,
    messages: [],
    createdAt: Date.now(),
    lastAt: Date.now(),
    hostSeen: Date.now(),
    guestSeen: 0
  };
  rooms.set(code, room);
  return room;
}
function roleOf(room, tok) {
  if (!room || !tok) return null;
  if (room.host === tok) return 'host';
  if (room.guest === tok) return 'guest';
  return null;
}
function push(room, from, to, payload) {
  const msg = { id: room.nextId++, from, to, payload, at: Date.now() };
  room.messages.push(msg);
  room.lastAt = Date.now();
  if (room.messages.length > 400) room.messages.splice(0, room.messages.length - 400);
  return msg;
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > (limit || 1024 * 1024)) { reject(new Error('Payload too large')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch (err) { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}
function cleanRooms() {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (now - room.lastAt > 1000 * 60 * 90) rooms.delete(code);
  }
}
setInterval(cleanRooms, 1000 * 60 * 5).unref();

async function handleApi(req, res, url) {
  const route = url.pathname;
  try {
    if (route === '/api/health' && req.method === 'GET') {
      return json(res, 200, { ok: true, game: 'boring-fight', rooms: rooms.size });
    }
    if (route === '/api/room/create' && req.method === 'POST') {
      const room = newRoom();
      return json(res, 200, { code: room.code, token: room.host, role: 'host' });
    }
    if (route === '/api/room/join' && req.method === 'POST') {
      const body = await readBody(req, 64 * 1024);
      const room = rooms.get(String(body.code || '').trim().toUpperCase());
      if (!room) return json(res, 404, { error: 'Room not found or host closed it.' });
      if (room.guest) return json(res, 409, { error: 'Room is full. Another player has already joined.' });
      room.guest = token();
      room.guestSeen = Date.now();
      room.lastAt = Date.now();
      push(room, 'system', 'host', { type: 'peer-joined' });
      return json(res, 200, { code: room.code, token: room.guest, role: 'guest', host: 'host' });
    }
    if (route === '/api/room/send' && req.method === 'POST') {
      const body = await readBody(req, 512 * 1024);
      const room = rooms.get(String(body.code || '').trim().toUpperCase());
      const role = roleOf(room, body.token);
      if (!room || !role) return json(res, 403, { error: 'Room or credentials are no longer valid.' });
      const to = body.to === 'host' ? 'host' : 'guest';
      if (!room[to]) return json(res, 409, { error: 'The other player is not connected yet.' });
      const msg = push(room, role, to, body.payload || {});
      return json(res, 200, { ok: true, id: msg.id });
    }
    if (route === '/api/room/poll' && req.method === 'GET') {
      const code = String(url.searchParams.get('code') || '').trim().toUpperCase();
      const tok = String(url.searchParams.get('token') || '');
      const room = rooms.get(code);
      const role = roleOf(room, tok);
      if (!room || !role) return json(res, 403, { error: 'Room or credentials are no longer valid.', closed: true });
      const since = Number(url.searchParams.get('since') || 0) || 0;
      room.lastAt = Date.now();
      if (role === 'host') room.hostSeen = Date.now(); else room.guestSeen = Date.now();
      const messages = room.messages.filter((m) => m.to === role && m.id > since).map((m) => ({ id: m.id, from: m.from, payload: m.payload }));
      return json(res, 200, { messages, next: room.nextId - 1, peer: role === 'host' ? !!room.guest : !!room.host });
    }
    if (route === '/api/room/leave' && req.method === 'POST') {
      const body = await readBody(req, 64 * 1024);
      const room = rooms.get(String(body.code || '').trim().toUpperCase());
      const role = roleOf(room, body.token);
      if (!room || !role) return json(res, 200, { ok: true });
      if (role === 'host') {
        if (room.guest) push(room, 'system', 'guest', { type: 'host-left' });
        rooms.delete(room.code);
      } else {
        room.guest = null;
        push(room, 'system', 'host', { type: 'peer-left' });
      }
      return json(res, 200, { ok: true });
    }
    if (route.startsWith('/api/')) return json(res, 404, { error: 'Unknown API' });
  } catch (err) {
    return json(res, 400, { error: err.message || 'Bad request' });
  }
  return false;
}

function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405); res.end('Method Not Allowed'); return;
  }
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  const filePath = path.resolve(ROOT, '.' + rel);
  if (!filePath.startsWith(ROOT + path.sep) && filePath !== path.join(ROOT, 'index.html')) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Not found'); return; }
    const ext = path.extname(filePath).toLowerCase();
    const head = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'no-cache'
    };
    res.writeHead(200, head);
    if (req.method === 'HEAD') { res.end(); return; }
    const stream = fs.createReadStream(filePath);
    stream.pipe(res);
    stream.on('error', () => { try { res.destroy(); } catch (_) {} });
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname.startsWith('/api/')) {
    handleApi(req, res, url).catch((err) => {
      try { json(res, 500, { error: err.message || 'Server error' }); } catch (_) {}
    });
    return;
  }
  serveStatic(req, res, url);
});

function localUrls() {
  const urls = new Set([`http://127.0.0.1:${PORT}/`]);
  try {
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
      for (const info of interfaces[name] || []) {
        if (info && info.family === 'IPv4' && !info.internal) urls.add(`http://${info.address}:${PORT}/`);
      }
    }
  } catch (_) {}
  return Array.from(urls);
}

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\nPort ${PORT} is already in use. Close the process using it or set the PORT environment variable and retry.`);
  } else {
    console.error(err);
  }
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  console.log('');
  console.log('  ██ BORING FIGHT');
  console.log('  Local game server and room signaling are running.');
  console.log('');
  localUrls().forEach((u) => console.log('  → ' + u));
  console.log('');
  console.log('  On the same LAN, ask your friend to open one of the LAN URLs above.');
  console.log('  Internet play requires both players to reach this address (or a tunnel).');
  console.log('  Press Ctrl+C to stop the server.');
  console.log('');
});
