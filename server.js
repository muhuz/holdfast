'use strict';
// Holdfast LAN server. Run: node server.js   (optional: PORT=4000 node server.js)
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const crypto = require('crypto');
const { Game, CARD_INFO, KINGDOM, EXTRAS, SETS } = require('./game');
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

// Addresses friends on the same network can use to join (shown in the lobby as the invite link).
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
const game = new Game();
attachBots(game);
attachClock(game);
const clients = new Set(); // { send(event, data), close(), player, token, ... }

// Two ways to receive updates: a Server-Sent Events stream (normal), or long-polling (fallback for proxies and
// tunnels that hold back streamed responses). Both use the same client object; only send() differs.
function sseClient(res, p) {
  return { kind: 'sse', player: p, token: p.token, last: null, logSeq: 0, gen: null,
    send: (event, data) => res.write(`${event ? `event: ${event}\n` : ''}data: ${data}\n\n`),
    close: () => res.end() };
}
const pollers = new Map(); // client id -> long-poll client
function pollClient(id, p) {
  const c = { kind: 'poll', id, player: p, token: p.token, last: null, logSeq: 0, gen: null, queue: [], waiting: null, seen: Date.now(),
    send(event, data) { c.queue.push(`{"e":${JSON.stringify(event || 'message')},"d":${data}}`); c.flush(); },
    flush() { if (c.waiting && c.queue.length) { const r = c.waiting; c.waiting = null; clearTimeout(c.timer); r.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); r.end(`[${c.queue.splice(0).join(',')}]`); } },
    close() { c.closed = true; } };
  return c;
}
function dropClient(c) {
  if (!clients.delete(c)) return;
  if (c.kind === 'poll') pollers.delete(c.id);
  c.player.connections--;
  game.changed();
}
setInterval(() => { for (const c of pollers.values()) if (!c.waiting && Date.now() - c.seen > 40000) dropClient(c); }, 10000);

function push(c) {
  if (!game.players.includes(c.player) || c.player.token !== c.token) { // left, or kicked (bot took the seat)
    c.send('invalid', '{}');
    c.close();
    dropClient(c);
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
game.listeners.add(() => { for (const c of [...clients]) push(c); });
setInterval(() => { for (const c of clients) if (c.kind === 'sse') c.send('ping', '{}'); }, 15000);

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (d) => { data += d; if (data.length > 20000) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); } });
  });
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');

  if (req.method === 'POST' && url.pathname === '/api/join') {
    const b = await readBody(req);
    const existing = b.token && game.byToken(b.token);
    if (existing) return json(res, 200, { token: existing.token });
    let name = String(b.name || '').trim().slice(0, 20);
    if (!name) return json(res, 400, { error: 'Enter a name.' });
    if (game.state !== 'lobby') return json(res, 409, { error: 'A game is in progress. Wait for it to finish, then join.' });
    if (game.players.length >= 6) return json(res, 409, { error: 'The table is full (6 players max).' });
    const base = name;
    for (let i = 2; game.players.some((p) => p.name === name); i++) name = `${base} ${i}`;
    const p = game.addPlayer(name);
    console.log(`+ ${name} joined`);
    return json(res, 200, { token: p.token });
  }

  if (req.method === 'GET' && url.pathname === '/api/events') {
    const p = game.byToken(url.searchParams.get('token'));
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    if (!p) { res.write('event: invalid\ndata: {}\n\n'); return res.end(); }
    req.socket.setNoDelay(true); // push small updates immediately
    res.write(':' + ' '.repeat(2048) + '\n\n'); // padding: nudges proxies that hold back small responses into streaming
    const c = sseClient(res, p);
    c.send('static', STATIC());
    clients.add(c);
    p.connections++;
    game.changed();
    push(c);
    req.on('close', () => dropClient(c));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/poll') { // long-poll fallback: waits up to 25 s for news
    const id = String(url.searchParams.get('cid') || '').slice(0, 40);
    let c = pollers.get(id);
    const p = game.byToken(url.searchParams.get('token'));
    if (!c) {
      if (!p) return json(res, 200, [{ e: 'invalid', d: {} }]);
      c = pollClient(id, p);
      pollers.set(id, c); clients.add(c); p.connections++;
      c.send('static', STATIC());
      game.changed();
      push(c);
    }
    if (c.waiting) { const old = c.waiting; c.waiting = null; old.writeHead(200, { 'Content-Type': 'application/json' }); old.end('[]'); }
    c.seen = Date.now();
    c.waiting = res;
    c.timer = setTimeout(() => { if (c.waiting === res) { c.waiting = null; res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end('[]'); } }, 25000);
    req.on('close', () => { if (c.waiting === res) { c.waiting = null; clearTimeout(c.timer); } c.seen = Date.now(); });
    c.flush();
    if (c.closed) { pollers.delete(id); }
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/log') { // download the game log as a text file
    const p = game.byToken(url.searchParams.get('token'));
    if (!p) { res.writeHead(403); return res.end('Unknown player'); }
    const d = new Date(game.startedAt || Date.now()), pad = (n) => String(n).padStart(2, '0');
    const file = `holdfast-log-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.txt`;
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename="${file}"`, 'Cache-Control': 'no-store' });
    return res.end(game.exportLog());
  }

  if (req.method === 'POST' && url.pathname === '/api/action') {
    const b = await readBody(req);
    const p = game.byToken(b.token);
    if (!p) return json(res, 403, { error: 'unknown player' });
    json(res, 200, { ok: true });
    game.act(p, b).catch((e) => console.error(e));
    return;
  }

  if (req.method === 'GET') {
    const file = path.normalize(path.join(PUBLIC, url.pathname === '/' ? 'index.html' : url.pathname));
    if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end('Not found'); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    });
    return;
  }
  res.writeHead(405);
  res.end();
});

server.listen(PORT, '0.0.0.0', () => {
  const ip = primaryIp();
  if (ip) announceName(ip);
  console.log(`\nHoldfast server running on port ${PORT}.\n`);
  console.log(`  On this computer:  http://localhost:${PORT}`);
  setTimeout(() => { if (wordUrl) console.log(`\n  >>> Invite link for friends on your Wi-Fi:  ${wordUrl}\n`); }, 300);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal) console.log(`  Friends on your network:  http://${a.address}:${PORT}`);
    }
  }
  console.log('\nPress Ctrl+C to stop.\n');
});
