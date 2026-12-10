'use strict';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const QRCode = require('qrcode-terminal/vendor/QRCode');
const QRLevel = require('qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel');
const { COUNTRIES, TWINS, LOOKALIKES } = require('./countries');

const PORT = process.env.PORT || 3000;
const ADMIN_PIN = process.env.ADMIN_PIN || '';
const MAX_PLAYERS = 60;
const MAX_ROOMS = 200;
const COUNTDOWN_MS = 3500;
const SUSPENSE_MS = 3000; // réponses verrouillées, musique de suspense, avant la révélation
const REVEAL_MS = 8000; // durée d'affichage de la réponse avant le drapeau suivant
const AVATARS = ['🦊', '🐼', '🦁', '🐨', '🐧', '🦜', '🐫', '🦒', '🐯', '🐢', '🦘', '🐙'];

// Réglages propres à chaque niveau : grille, et part du temps au bout de laquelle le drapeau est complet.
const LEVELS = {
  1: { cols: 8, rows: 6, revealAt: 0.7 },
  2: { cols: 12, rows: 9, revealAt: 0.8 },
  3: { cols: 12, rows: 9, revealAt: 0.92 },
};

/* ---------- Drapeaux ---------- */
const FLAG_DIR = path.join(path.dirname(require.resolve('flag-icons/package.json')), 'flags', '4x3');
const POOL = COUNTRIES.filter((c) => fs.existsSync(path.join(FLAG_DIR, c.code + '.svg')));
if (POOL.length < COUNTRIES.length) {
  console.warn(`Attention : ${COUNTRIES.length - POOL.length} drapeau(x) introuvable(s), ignoré(s).`);
}
const byCode = new Map(POOL.map((c) => [c.code, c]));

/* ---------- Outils ---------- */
function shuffle(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const token = () => crypto.randomBytes(12).toString('hex');
const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);

function pickChoices(country, level) {
  const banned = new Set([country.code]);
  const ban = (code) => {
    banned.add(code);
    TWINS.filter((t) => t.includes(code)).forEach((t) => t.forEach((c) => banned.add(c)));
  };
  ban(country.code);
  const chosen = [];
  const take = (codes, max) => {
    for (const code of shuffle(codes)) {
      if (chosen.length >= max) return;
      if (banned.has(code) || !byCode.has(code)) continue;
      chosen.push(code);
      ban(code);
    }
  };
  const codes = (test) => POOL.filter(test).map((c) => c.code);
  if (level === 3) take(LOOKALIKES.filter((g) => g.includes(country.code)).flat(), 3);
  if (level === 2) take(codes((c) => c.continent === country.continent && c.level <= 2), 2);
  if (level === 3) take(codes((c) => c.continent === country.continent), 3);
  take(codes((c) => c.level <= level), 3);
  return shuffle([country.code, ...chosen]);
}

function buildQuestions({ level, count }) {
  const { cols, rows } = LEVELS[level];
  return shuffle(POOL.filter((c) => c.level === level)).slice(0, count).map((country) => {
    const choices = pickChoices(country, level);
    return {
      country,
      token: token(),
      choices: choices.map((c) => byCode.get(c).name),
      answer: choices.indexOf(country.code),
      cols,
      rows,
      order: shuffle([...Array(cols * rows).keys()]),
    };
  });
}

/* ---------- Salles ---------- */
const rooms = new Map();
const flagTokens = new Map(); // jeton de question -> code pays

function newCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code;
  do {
    code = Array.from({ length: 4 }, () => letters[crypto.randomInt(letters.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function createRoom(joinBase) {
  const room = {
    code: newCode(),
    key: token(),
    joinBase,
    host: null,
    players: new Map(),
    settings: { level: 1, count: 10, seconds: 20 },
    phase: 'lobby',
    index: -1,
    questions: [],
    startedAt: 0,
    timer: null, // minuterie en cours, avec son échéance (due) et son action (then)
    due: 0,
    then: null,
    pausedAt: 0, // 0 = pas en pause
    hostSeen: Date.now(),
  };
  rooms.set(room.code, room);
  return room;
}

function forgetFlags(room) {
  room.questions.forEach((q) => flagTokens.delete(q.token));
}

function closeRoom(room) {
  clearTimeout(room.timer);
  forgetFlags(room);
  for (const p of room.players.values()) {
    send(p.ws, { t: 'closed' });
    if (p.ws) p.ws.player = p.ws.room = null;
  }
  if (room.host) room.host.room = null;
  rooms.delete(room.code);
}

const send = (ws, msg) => {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
};

/* Minuterie unique par salle, que la pause peut figer puis relancer */
function schedule(room, ms, then) {
  clearTimeout(room.timer);
  room.due = Date.now() + ms;
  room.then = then;
  room.timer = setTimeout(then, ms);
}

function setPause(room, on) {
  if (on === !!room.pausedAt || !['countdown', 'question', 'locked', 'reveal'].includes(room.phase)) return;
  if (on) {
    clearTimeout(room.timer);
    room.pausedAt = Date.now();
  } else {
    const left = Math.max(0, room.due - room.pausedAt);
    room.startedAt += Date.now() - room.pausedAt;
    room.pausedAt = 0;
    schedule(room, left, room.then);
    checkAllAnswered(room);
  }
  pushAll(room);
}

function ranking(room) {
  const list = [...room.players.values()].sort((a, b) => b.score - a.score || a.joined - b.joined);
  let rank = 0;
  return list.map((p, i) => {
    if (i === 0 || p.score !== list[i - 1].score) rank = i + 1;
    return { p, rank };
  });
}

function baseState(room) {
  const s = {
    t: 'state',
    phase: room.phase,
    code: room.code,
    settings: room.settings,
    total: room.questions.length,
    index: room.index,
    playerCount: room.players.size,
    paused: !!room.pausedAt,
  };
  const now = room.pausedAt || Date.now();
  if (room.phase === 'reveal') s.next = { left: Math.max(0, room.due - now), total: REVEAL_MS };
  const q = room.questions[room.index];
  if (q && room.phase !== 'lobby' && room.phase !== 'end') {
    const duration = room.settings.seconds * 1000;
    s.q = {
      token: q.token,
      cols: q.cols,
      rows: q.rows,
      order: q.order,
      duration,
      revealMs: duration * LEVELS[room.settings.level].revealAt,
      // figé à la clôture des réponses ; négatif pendant le compte à rebours
      elapsed: room.phase === 'locked' || room.phase === 'reveal' ? room.lockElapsed : now - room.startedAt, // négatif pendant le compte à rebours
    };
    if (room.phase !== 'countdown') s.q.choices = q.choices;
    if (room.phase === 'reveal') {
      const { name, capital, continent } = q.country;
      s.q.answer = q.answer;
      s.q.anyRight = [...room.players.values()].some((p) => p.correct);
      s.q.country = { name, capital, continent };
    }
  }
  return s;
}

function pushHost(room) {
  if (!room.host) return;
  const s = baseState(room);
  s.joinUrl = `${room.joinBase}/?c=${room.code}`;
  s.players = ranking(room).map(({ p, rank }) => ({
    id: p.id, name: p.name, avatar: p.avatar, score: p.score, rank,
    online: !!p.ws, answered: p.answer !== null, gain: p.gain, correct: p.correct, move: p.move,
  }));
  if (room.phase === 'reveal') {
    s.q.votes = [0, 1, 2, 3].map((i) => [...room.players.values()].filter((p) => p.answer === i).length);
  }
  send(room.host, s);
}

// Extrait du classement pour un téléphone : la tête, plus le joueur et ses voisins.
function excerpt(room, list, me) {
  const at = list.findIndex((r) => r.p === me);
  const top = room.phase === 'end' ? 10 : 3;
  return list
    .map((r, i) => ({ i, rank: r.rank, name: r.p.name, avatar: r.p.avatar, score: r.p.score, move: r.p.move, me: r.p === me }))
    .filter((r) => r.i < top || Math.abs(r.i - at) <= 1);
}

function pushPlayer(room, p, list) {
  const s = baseState(room);
  const { rank } = list.find((r) => r.p === p);
  if (room.phase === 'reveal' || room.phase === 'end') s.board = excerpt(room, list, p);
  s.me = {
    name: p.name, avatar: p.avatar, score: p.score, streak: p.streak,
    rank, answer: p.answer,
  };
  // Juste ou faux ? Secret jusqu'à la correction.
  if (room.phase === 'reveal') Object.assign(s.me, { gain: p.gain, correct: p.correct });
  send(p.ws, s);
}

function pushAll(room) {
  pushHost(room);
  const list = ranking(room);
  list.forEach(({ p }) => pushPlayer(room, p, list));
}

const pushOne = (room, player) => pushPlayer(room, player, ranking(room));

/* ---------- Déroulé de la partie ---------- */
function startGame(room) {
  forgetFlags(room);
  room.questions = buildQuestions(room.settings);
  room.index = -1;
  for (const p of room.players.values()) Object.assign(p, { score: 0, streak: 0, move: 0 });
  nextQuestion(room);
}

function nextQuestion(room) {
  clearTimeout(room.timer);
  room.pausedAt = 0;
  for (const p of room.players.values()) Object.assign(p, { answer: null, gain: 0, correct: false });
  room.index++;
  if (room.index >= room.questions.length) return endGame(room);
  const q = room.questions[room.index];
  flagTokens.set(q.token, q.country.code);
  room.phase = 'countdown';
  room.startedAt = Date.now() + COUNTDOWN_MS;
  schedule(room, COUNTDOWN_MS, () => {
    room.phase = 'question';
    schedule(room, room.settings.seconds * 1000 + 300, () => lock(room));
    pushAll(room);
  });
  pushAll(room);
}

function lock(room) {
  if (room.phase !== 'question') return;
  room.phase = 'locked';
  room.lockElapsed = Math.min(Date.now() - room.startedAt, room.settings.seconds * 1000);
  schedule(room, SUSPENSE_MS, () => reveal(room));
  pushAll(room);
}

function reveal(room) {
  if (room.phase !== 'locked') return;
  room.phase = 'reveal';
  const before = new Map(ranking(room).map((r) => [r.p, r.rank]));
  for (const p of room.players.values()) {
    if (p.correct) {
      p.streak++;
      p.gain += Math.min(p.streak - 1, 3) * 50; // bonus de série : +50, +100, puis +150
      p.score += p.gain;
    } else {
      p.streak = 0;
    }
  }
  // Places gagnées ou perdues (sans objet à la première question, où tout le monde part de zéro)
  ranking(room).forEach(({ p, rank }) => { p.move = room.index ? before.get(p) - rank : 0; });
  schedule(room, REVEAL_MS, () => nextQuestion(room));
  pushAll(room);
}

function endGame(room) {
  clearTimeout(room.timer);
  room.pausedAt = 0;
  room.phase = 'end';
  pushAll(room);
}

function answer(room, player, choice) {
  const elapsed = Date.now() - room.startedAt;
  const duration = room.settings.seconds * 1000;
  if (room.phase !== 'question' || room.pausedAt || player.answer !== null) return;
  if (!Number.isInteger(choice) || choice < 0 || choice > 3) return;
  const q = room.questions[room.index];
  player.answer = choice;
  player.correct = choice === q.answer;
  player.gain = player.correct ? 500 + Math.round(500 * Math.max(0, 1 - elapsed / duration)) : 0;
  pushHost(room);
  // Le résultat n'est pas envoyé au joueur avant la correction.
  send(player.ws, { t: 'answered', choice });
  checkAllAnswered(room);
}

function checkAllAnswered(room) {
  if (room.phase !== 'question' || room.pausedAt) return;
  const online = [...room.players.values()].filter((p) => p.ws);
  if (online.length && online.every((p) => p.answer !== null)) {
    schedule(room, 500, () => lock(room));
  }
}

/* ---------- Messages ---------- */
function hostMessage(ws, m) {
  const room = ws.room;
  switch (m.t) {
    case 'settings':
      if (room.phase !== 'lobby') return;
      room.settings = {
        level: pick(m.level, [1, 2, 3], room.settings.level),
        count: pick(m.count, [5, 10, 15, 20], room.settings.count),
        seconds: pick(m.seconds, [15, 20, 30], room.settings.seconds),
      };
      return pushHost(room);
    case 'start':
      if (room.phase === 'lobby' && room.players.size) startGame(room);
      return;
    case 'pause':
      return setPause(room, !!m.on);
    case 'next':
      if (room.phase === 'reveal' && !room.pausedAt) nextQuestion(room);
      return;
    case 'skip':
      if (room.phase === 'question' && !room.pausedAt) lock(room);
      return;
    case 'stop':
      if (['countdown', 'question', 'locked', 'reveal'].includes(room.phase)) endGame(room);
      return;
    case 'lobby':
      if (room.phase !== 'end') return;
      forgetFlags(room);
      Object.assign(room, { phase: 'lobby', index: -1, questions: [] });
      for (const p of room.players.values()) {
        Object.assign(p, { score: 0, streak: 0, answer: null, gain: 0, correct: false });
      }
      return pushAll(room);
    case 'kick': {
      const p = room.players.get(m.id);
      if (!p) return;
      room.players.delete(p.id);
      if (p.ws) {
        send(p.ws, { t: 'kicked' });
        p.ws.room = p.ws.player = null;
      }
      pushHost(room);
      return checkAllAnswered(room);
    }
  }
}

function attachHost(ws, room) {
  if (room.host && room.host !== ws) {
    send(room.host, { t: 'replaced' });
    room.host.room = null;
  }
  ws.room = room;
  ws.isHost = true;
  room.host = ws;
  send(ws, { t: 'hosting', code: room.code, key: room.key });
  pushHost(room);
}

function attachPlayer(ws, room, player) {
  if (player.ws && player.ws !== ws) player.ws.player = player.ws.room = null;
  ws.room = room;
  ws.player = player;
  player.ws = ws;
  send(ws, { t: 'joined', code: room.code, id: player.id, secret: player.secret });
  pushOne(room, player);
  pushHost(room);
}

function onMessage(ws, m) {
  if (m.t === 'ping') return send(ws, { t: 'pong' });

  if (m.t === 'host') {
    if (ws.room) return;
    const existing = rooms.get(m.code);
    if (existing && existing.key === m.key) return attachHost(ws, existing);
    if (ADMIN_PIN && String(m.pin || '') !== ADMIN_PIN) {
      setTimeout(() => send(ws, { t: 'pin', wrong: !!m.pin }), m.pin ? 1000 : 0);
      return;
    }
    if (rooms.size >= MAX_ROOMS) return send(ws, { t: 'error', text: 'Trop de parties en cours, réessaie plus tard.' });
    return attachHost(ws, createRoom(ws.joinBase));
  }

  if (m.t === 'join' || m.t === 'rejoin') {
    if (ws.room) return;
    const room = rooms.get(String(m.code || '').toUpperCase().trim());
    if (m.t === 'rejoin') {
      const player = room && room.players.get(m.id);
      if (!player || player.secret !== m.secret) return send(ws, { t: 'closed' });
      return attachPlayer(ws, room, player);
    }
    if (!room) return send(ws, { t: 'error', text: 'Aucune classe ne porte ce code. Vérifie les 4 lettres au tableau.' });
    if (room.players.size >= MAX_PLAYERS) return send(ws, { t: 'error', text: 'La classe est complète.' });
    const base = [...String(m.name || '').replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, 14).join('');
    if (!base) return send(ws, { t: 'error', text: 'Écris ton prénom sur l’étiquette.' });
    const taken = new Set([...room.players.values()].map((p) => p.name.toLowerCase()));
    let name = base;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} ${n}`;
    const player = {
      id: token(), secret: token(), name, avatar: pick(m.avatar, AVATARS, AVATARS[0]),
      ws: null, score: 0, streak: 0, move: 0, answer: null, gain: 0, correct: false, joined: Date.now(),
    };
    room.players.set(player.id, player);
    return attachPlayer(ws, room, player);
  }

  if (!ws.room) return;
  if (ws.isHost) return hostMessage(ws, m);
  if (m.t === 'answer' && m.token === ws.room.questions[ws.room.index]?.token) answer(ws.room, ws.player, m.choice);
}

/* ---------- Serveur web ---------- */
function lanAddress() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list) if (a.family === 'IPv4' && !a.internal) return a.address;
  }
  return 'localhost';
}

function publicBase(req) {
  // L'en-tête Origin du navigateur donne le bon protocole (https sur Render, http en local).
  const proto = String(req.headers.origin || '').startsWith('https:') ? 'https' : 'http';
  // En test sur le PC, « localhost » ne marcherait pas depuis un téléphone : on met l'adresse du réseau local.
  const host = String(req.headers.host || '').replace(/^(localhost|127\.0\.0\.1)(?=:|$)/, lanAddress());
  return `${proto}://${host}`;
}

function qrSvg(text) {
  const qr = new QRCode(-1, QRLevel.M);
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + 8}v${n + 8}H0z"/><path fill="#14282b" d="${d}"/></svg>`;
}

const PUBLIC = path.join(__dirname, 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.mp3': 'audio/mpeg',
};

/* Musiques facultatives de public/sounds (nom en minuscules, sans accent, .mp3) */
const SOUNDS = path.join(__dirname, 'public', 'sounds');
function soundList() {
  try {
    return fs.readdirSync(SOUNDS).filter((f) => /\.mp3$/i.test(f) && fs.statSync(path.join(SOUNDS, f)).size > 0)
      .map((f) => f.slice(0, -4).toLowerCase());
  } catch {
    return [];
  }
}

// Envoie un MP3 par morceaux, pour que le navigateur puisse le rembobiner et le jouer en boucle.
function sendAudio(req, res, name) {
  const file = fs.readdirSync(SOUNDS).find((f) => f.toLowerCase() === name + '.mp3');
  const size = fs.statSync(path.join(SOUNDS, file)).size;
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  let start = 0;
  let end = size - 1;
  if (m) {
    start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` });
      return res.end();
    }
  }
  res.writeHead(m ? 206 : 200, {
    'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1,
    'Cache-Control': 'public, max-age=3600', ...(m ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
  });
  fs.createReadStream(path.join(SOUNDS, file), { start, end }).pipe(res);
}

const server = http.createServer((req, res) => {
  const reply = (status, type, body, cache = 'no-cache') => {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' });
    res.end(body);
  };
  const missing = () => reply(404, TYPES['.txt'], 'Page introuvable');
  const sendFile = (file, cache) => fs.readFile(file, (err, data) => (err ? missing() : reply(200, TYPES[path.extname(file)] || 'application/octet-stream', data, cache)));

  let url;
  try {
    url = decodeURIComponent(req.url.split('?')[0]);
  } catch {
    return missing();
  }
  if (url === '/health') return reply(200, TYPES['.txt'], 'ok');
  if (url === '/api/sounds') return reply(200, 'application/json', JSON.stringify(soundList()));
  if (url.startsWith('/sounds/')) {
    const name = url.slice(8).replace(/\.mp3$/i, '').toLowerCase();
    return soundList().includes(name) ? sendAudio(req, res, name) : missing();
  }
  if (url.startsWith('/flag/')) {
    const code = flagTokens.get(url.slice(6));
    return code ? sendFile(path.join(FLAG_DIR, code + '.svg'), 'private, max-age=600') : missing();
  }
  if (url.startsWith('/qr/')) {
    const room = rooms.get(url.slice(4));
    return room ? reply(200, TYPES['.svg'], qrSvg(`${room.joinBase}/?c=${room.code}`)) : missing();
  }
  if (url === '/') url = '/index.html';
  if (url === '/admin' || url === '/admin/') url = '/admin.html';
  const file = path.join(PUBLIC, url);
  if (!file.startsWith(PUBLIC + path.sep) || url.includes('\0')) return missing();
  sendFile(file);
});

const wss = new WebSocketServer({ server, maxPayload: 4096 });
wss.on('connection', (ws, req) => {
  ws.alive = true;
  ws.joinBase = publicBase(req);
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', (data) => {
    ws.alive = true;
    let m;
    try {
      m = JSON.parse(data);
    } catch {
      return;
    }
    if (m && typeof m === 'object') onMessage(ws, m);
  });
  ws.on('close', () => {
    const { room, player } = ws;
    if (!room) return;
    if (room.host === ws) {
      room.host = null;
      room.hostSeen = Date.now();
    } else if (player && player.ws === ws) {
      player.ws = null;
      pushHost(room);
      checkAllAnswered(room);
    }
  });
});

setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) {
      ws.terminate();
      continue;
    }
    ws.alive = false;
    ws.ping();
  }
  // Une salle sans animateur depuis 15 minutes est fermée.
  for (const room of rooms.values()) {
    if (!room.host && Date.now() - room.hostSeen > 15 * 60 * 1000) closeRoom(room);
  }
}, 30000);

server.listen(PORT, () => {
  console.log(`Carré Drapeau est ouvert : http://localhost:${PORT}/admin (${POOL.length} pays)`);
});
