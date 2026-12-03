'use strict';
// Holdfast server. Run: node server.js   (optional: PORT=4000 node server.js)
// Anyone who opens the site can create a game (a "room") and share its link, http://<host>/g/KQZP. Many games run
// side by side in this one process. Games live in memory only: restarting the server ends them.
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const crypto = require('crypto');
const { Game, CARD_INFO, KINGDOM, EXTRAS, SETS, gameCtx } = require('./game');
const { attachBots } = require('./bots');
const { attachClock } = require('./clock');
// ---- A fresh word-based link each time the server starts, e.g. http://brave-otter.local:3000 ----
// It's announced on the local network with mDNS (Bonjour), so nothing needs to be installed.
const ADJ = ['brave', 'clever', 'golden', 'jolly', 'lucky', 'mighty', 'noble', 'quick', 'royal', 'silver', 'swift', 'witty',
  'bold', 'cosmic', 'crimson', 'dapper', 'fuzzy', 'gentle', 'happy', 'merry', 'misty', 'proud', 'rusty', 'sly', 'sunny', 'tiny', 'wild', 'zesty'];
const NOUN = ['otter', 'falcon', 'badger', 'castle', 'dragon', 'fox', 'griffin', 'knight', 'lantern', 'meadow', 'owl', 'panda',
  'raven', 'river', 'tiger', 'walrus', 'wizard', 'yak', 'comet', 'goblin', 'harbor', 'kraken', 'moose', 'pirate', 'squire', 'turnip', 'unicorn', 'acorn'];
const GAME_NAME = `${ADJ[crypto.randomInt(ADJ.length)]}-${NOUN[crypto.randomInt(NOUN.length)]}`;
let wordUrl = null;
function announceName(ip) {
  const host = `${GAME_NAME}.local`;
  const [cmd, args] = process.platform === 'darwin'
    ? ['dns-sd', ['-P', `Holdfast ${GAME_NAME}`, '_http._tcp', 'local', String(PORT), host, ip]]
    : ['avahi-publish', ['-a', '-R', host, ip]];
  try {
    const child = spawn(cmd, args, { stdio: 'ignore' });
    child.on('error', () => { wordUrl = null; });
    child.on('exit', () => { wordUrl = null; });
    const stop = () => { try { child.kill(); } catch {} };
    process.on('exit', stop);
    for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { stop(); process.exit(0); });
    wordUrl = `http://${host}${PORT === 80 ? '' : ':' + PORT}`;
  } catch { wordUrl = null; }
}

// Addresses friends on the same network can use to join (the lobby adds /g/CODE to make the invite link).
function lanUrls() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      // Skip VPN/virtual adapters when possible; real Wi-Fi/Ethernet first.
      const virtual = /^(utun|tun|tap|vbox|vmnet|docker|br-|veth|zt|tailscale|awdl|llw|bridge)/i.test(name);
      out.push({ url: `http://${a.address}:${PORT}`, virtual });
    }
  }
  const ips = out.sort((x, y) => x.virtual - y.virtual).map((x) => x.url);
  return wordUrl ? [wordUrl, ...ips] : ips;
}
function primaryIp() {
  const u = lanUrls().find((x) => /^http:\/\/\d/.test(x));
  return u ? u.replace(/^http:\/\//, '').replace(/:\d+$/, '') : null;
}
const STATIC = () => JSON.stringify({ cards: CARD_INFO, allKingdom: KINGDOM, allExtras: EXTRAS, sets: SETS, lanUrls: lanUrls() });

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, 'public');
const MAX_ROOMS = Number(process.env.MAX_ROOMS) || 200;
const EMPTY_MS = 30 * 60000;    // a room nobody is connected to is deleted after 30 minutes
const IDLE_MS = 6 * 3600000;    // any room is deleted after 6 hours without a join, move or new connection

// ---- Rooms ----
// Codes: 4 letters, no vowels (no accidental words) and no lookalikes, 20^4 = 160,000 codes.
const CODE_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ';
const CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{4}$`);
const normCode = (s) => String(s || '').toUpperCase();
const rooms = new Map(); // code -> { code, game, clients:Set, pollers:Map, createdAt, lastActiveAt, emptySince, disposers }

function newCode() {
  for (;;) {
    let c = '';
    for (let i = 0; i < 4; i++) c += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    if (!rooms.has(c)) return c;
  }
}

function createRoom() {
  const now = Date.now();
  const game = new Game();
  const room = { code: newCode(), game, clients: new Set(), pollers: new Map(), createdAt: now, lastActiveAt: now, emptySince: now, disposers: [] };
  // Everything a room does runs inside gameCtx for its game (see game.js: Quack makes Curses Treasures per game).
  gameCtx.run(game, () => {
    room.disposers.push(attachBots(game));
    room.disposers.push(attachClock(game).dispose);
    game.listeners.add(() => { for (const c of [...room.clients]) push(room, c); });
  });
  rooms.set(room.code, room);
  return room;
}

function deleteRoom(room, why) {
  if (rooms.get(room.code) !== room) return;
  rooms.delete(room.code);
  gameCtx.run(room.game, () => {
    for (const c of [...room.clients]) { c.send('invalid', '{"gone":true}'); c.close(); }
    room.clients.clear();
    room.pollers.clear();
    for (const d of room.disposers) d();
    room.game.dispose();
  });
  console.log(`- room ${room.code} deleted (${why}); ${rooms.size} left`);
}

// Every minute: delete rooms nobody is connected to, and rooms nobody has touched for hours.
setInterval(() => {
  const now = Date.now();
  for (const room of [...rooms.values()]) {
    if (!room.clients.size && now - room.emptySince > EMPTY_MS) deleteRoom(room, 'nobody connected for 30 min');
    else if (now - room.lastActiveAt > IDLE_MS) deleteRoom(room, 'idle for 6 h');
  }
}, 60000).unref();

// ---- Live updates ----
// Two ways to receive updates: a Server-Sent Events stream (normal), or long-polling (fallback for proxies and
// tunnels that hold back streamed responses). Both use the same client object; only send() differs.
function sseClient(res, p) {
  return { kind: 'sse', player: p, token: p.token, last: null, logSeq: 0, gen: null,
    send: (event, data) => res.write(`${event ? `event: ${event}\n` : ''}data: ${data}\n\n`),
    close: () => res.end() };
}
function pollClient(id, p) {
  const c = { kind: 'poll', id, player: p, token: p.token, last: null, logSeq: 0, gen: null, queue: [], waiting: null, seen: Date.now(),
    send(event, data) { c.queue.push(`{"e":${JSON.stringify(event || 'message')},"d":${data}}`); c.flush(); },
    flush() { if (c.waiting && c.queue.length) { const r = c.waiting; c.waiting = null; clearTimeout(c.timer); r.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); r.end(`[${c.queue.splice(0).join(',')}]`); } },
    close() { c.closed = true; } };
  return c;
}
function addClient(room, c) {
  room.clients.add(c);
  c.player.connections++;
  room.lastActiveAt = Date.now();
  room.game.changed();
}
function dropClient(room, c) {
  if (!room.clients.delete(c)) return;
  if (c.kind === 'poll') room.pollers.delete(c.id);
  c.player.connections--;
  if (!room.clients.size) room.emptySince = Date.now();
  room.game.changed();
}
setInterval(() => {
  for (const room of rooms.values()) {
    gameCtx.run(room.game, () => { for (const c of room.pollers.values()) if (!c.waiting && Date.now() - c.seen > 40000) dropClient(room, c); });
  }
}, 10000).unref();

function push(room, c) {
  const game = room.game;
  if (!game.players.includes(c.player) || c.player.token !== c.token) { // left, or kicked (bot took the seat)
    c.send('invalid', '{}');
    c.close();
    dropClient(room, c);
    return;
  }
  // Only send what changed: the view if it differs from the last one sent, plus new log lines.
  const view = JSON.stringify(game.view(c.player));
  let log = game.logSince(c.logSeq);
  let reset = false;
  if (c.gen !== game.gen) { reset = true; c.gen = game.gen; log = game.logSince(0); }
  if (view === c.last && !log.length && !reset) return;
  c.logSeq = game.logSeq || 0;
  const parts = [];
  if (view !== c.last) parts.push(`"v":${view}`);
  if (log.length) parts.push(`"log":${JSON.stringify(log.slice(-200))}`);
  if (reset) parts.push('"reset":true');
  c.last = view;
  c.send(null, `{${parts.join(',')}}`);
}
setInterval(() => {
  for (const room of rooms.values()) for (const c of room.clients) if (c.kind === 'sse') c.send('ping', '{}');
}, 15000).unref();

// ---- Abuse limits: per-IP request counts over the last minute, in memory ----
const hits = new Map(); // "kind|ip" -> timestamps
function limited(kind, ip, max) {
  const key = `${kind}|${ip}`, now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < 60000);
  if (recent.length >= max) { hits.set(key, recent); return true; }
  recent.push(now);
  hits.set(key, recent);
  return false;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, ts] of hits) if (!ts.some((t) => now - t < 60000)) hits.delete(k);
}, 60000).unref();
// Behind Caddy every request comes from 127.0.0.1, and Caddy puts the real address first in X-Forwarded-For.
// The header is only trusted from the local proxy; anyone else could forge it.
function clientIp(req) {
  const sock = req.socket.remoteAddress || '';
  const xff = req.headers['x-forwarded-for'];
  if (xff && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(sock)) return String(xff).split(',')[0].trim();
  return sock;
}

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (d) => { data += d; if (data.length > 20000) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); } });
  });
}

// Player names: trimmed, at most 20 characters, unique at the table ("Sam", "Sam 2").
function cleanName(raw) { return String(raw || '').trim().slice(0, 20); }
function uniqueName(game, name) {
  const base = name;
  for (let i = 2; game.players.some((p) => p.name === name); i++) name = `${base} ${i}`;
  return name;
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const GONE = 'This game no longer exists.';

function serveFile(res, file) {
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}

// The per-room API: /api/g/CODE/join|events|poll|action|log. room is null when the code is unknown.
async function roomApi(room, op, req, res, url) {
  if (op === 'join' && req.method === 'POST') {
    if (limited('join', clientIp(req), 30)) return json(res, 429, { error: 'Too many attempts. Wait a minute and try again.' });
    const b = await readBody(req);
    if (!room || rooms.get(room.code) !== room) return json(res, 404, { error: GONE });
    const game = room.game;
    const existing = b.token && game.byToken(b.token);
    if (existing) return json(res, 200, { token: existing.token });
    const name = cleanName(b.name);
    if (!name) return json(res, 400, { error: 'Enter a name.' });
    if (game.state !== 'lobby') return json(res, 409, { error: 'A game is in progress. Wait for it to finish, then join.' });
    if (game.players.length >= 6) return json(res, 409, { error: 'The table is full (6 players max).' });
    const p = game.addPlayer(uniqueName(game, name));
    room.lastActiveAt = Date.now();
    console.log(`+ ${p.name} joined ${room.code}`);
    return json(res, 200, { token: p.token });
  }

  if (op === 'events' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    if (!room) { res.write('event: invalid\ndata: {"gone":true}\n\n'); return res.end(); }
    const p = room.game.byToken(url.searchParams.get('token'));
    if (!p) { res.write('event: invalid\ndata: {}\n\n'); return res.end(); }
    req.socket.setNoDelay(true); // push small updates immediately
    res.write(':' + ' '.repeat(2048) + '\n\n'); // padding: nudges proxies that hold back small responses into streaming
    const c = sseClient(res, p);
    c.send('static', STATIC());
    addClient(room, c);
    push(room, c);
    req.on('close', () => gameCtx.run(room.game, () => dropClient(room, c)));
    return;
  }

  if (op === 'poll' && req.method === 'GET') { // long-poll fallback: waits up to 25 s for news
    if (!room) return json(res, 200, [{ e: 'invalid', d: { gone: true } }]);
    const id = String(url.searchParams.get('cid') || '').slice(0, 40);
    let c = room.pollers.get(id);
    const p = room.game.byToken(url.searchParams.get('token'));
    if (!c) {
      if (!p) return json(res, 200, [{ e: 'invalid', d: {} }]);
      c = pollClient(id, p);
      room.pollers.set(id, c);
      c.send('static', STATIC());
      addClient(room, c);
      push(room, c);
    }
    if (c.waiting) { const old = c.waiting; c.waiting = null; old.writeHead(200, { 'Content-Type': 'application/json' }); old.end('[]'); }
    c.seen = Date.now();
    c.waiting = res;
    c.timer = setTimeout(() => { if (c.waiting === res) { c.waiting = null; res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end('[]'); } }, 25000);
    req.on('close', () => { if (c.waiting === res) { c.waiting = null; clearTimeout(c.timer); } c.seen = Date.now(); });
    c.flush();
    if (c.closed) room.pollers.delete(id);
    return;
  }

  if (op === 'log' && req.method === 'GET') { // download the game log as a text file
    if (!room) { res.writeHead(404); return res.end(GONE); }
    const game = room.game;
    const p = game.byToken(url.searchParams.get('token'));
    if (!p) { res.writeHead(403); return res.end('Unknown player'); }
    const d = new Date(game.startedAt || Date.now()), pad = (n) => String(n).padStart(2, '0');
    const file = `holdfast-log-${room.code}-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.txt`;
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename="${file}"`, 'Cache-Control': 'no-store' });
    return res.end(game.exportLog());
  }

  if (op === 'action' && req.method === 'POST') {
    const b = await readBody(req);
    if (!room || rooms.get(room.code) !== room) return json(res, 404, { error: GONE });
    const p = room.game.byToken(b.token);
    if (!p) return json(res, 403, { error: 'unknown player' });
    room.lastActiveAt = Date.now();
    json(res, 200, { ok: true });
    room.game.act(p, b).catch((e) => console.error(e));
    return;
  }

  res.writeHead(405);
  res.end();
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const pathname = url.pathname;
  let m;

  // Create a game: the creator joins it as host.
  if (pathname === '/api/rooms' && req.method === 'POST') {
    if (limited('create', clientIp(req), 5)) return json(res, 429, { error: 'Too many new games. Wait a minute and try again.' });
    const b = await readBody(req);
    const name = cleanName(b.name);
    if (!name) return json(res, 400, { error: 'Enter a name.' });
    if (rooms.size >= MAX_ROOMS) return json(res, 503, { error: 'Server is full, try again later.' });
    const room = createRoom();
    const p = gameCtx.run(room.game, () => room.game.addPlayer(name));
    console.log(`+ room ${room.code} created by ${name}; ${rooms.size} open`);
    return json(res, 200, { code: room.code, token: p.token });
  }

  // What the join screen needs to know about a game (no player names).
  if ((m = pathname.match(/^\/api\/rooms\/([^/]+)$/)) && req.method === 'GET') {
    const room = rooms.get(normCode(m[1]));
    if (!room) return json(res, 200, { exists: false });
    return json(res, 200, { exists: true, state: room.game.state, players: room.game.players.length });
  }

  // The per-room API. The old single-game paths (/api/join etc.) answer like a game that no longer exists, so a
  // page left open from before the upgrade sends its player home instead of retrying forever.
  if ((m = pathname.match(/^\/api\/(?:g\/([^/]+)\/)?(join|events|poll|action|log)$/))) {
    const code = normCode(m[1]);
    const room = CODE_RE.test(code) ? rooms.get(code) || null : null;
    if (!room) return roomApi(null, m[2], req, res, url);
    return gameCtx.run(room.game, () => roomApi(room, m[2], req, res, url));
  }

  if (req.method === 'GET') {
    // A game's link, /g/CODE: the same page; it reads the code from the address.
    if (/^\/g\/[^/]+\/?$/.test(pathname)) return serveFile(res, path.join(PUBLIC, 'index.html'));
    const file = path.normalize(path.join(PUBLIC, pathname === '/' ? 'index.html' : pathname));
    if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
    return serveFile(res, file);
  }
  res.writeHead(405);
  res.end();
});

server.listen(PORT, '0.0.0.0', () => {
  const ip = primaryIp();
  if (ip) announceName(ip);
  console.log(`\nHoldfast server running on port ${PORT}.\n`);
  console.log(`  Open http://localhost:${PORT} to create a game, then send your friends its invite link.`);
  setTimeout(() => { if (wordUrl) console.log(`\n  >>> Friends on your Wi-Fi can also open:  ${wordUrl}\n`); }, 300);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal) console.log(`  Friends on your network:  http://${a.address}:${PORT}`);
    }
  }
  console.log('\nPress Ctrl+C to stop.\n');
});
