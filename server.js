'use strict';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const QRCode = require('qrcode-terminal/vendor/QRCode');
const QRLevel = require('qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel');
const { loadQuizzes, shuffle, FLAG_DIR } = require('./quizzes');
const { COUNTRIES, ISO_NUM, SHAPE_LEVELS } = require('./countries');
const { shapeSvg, hasShape } = require('./shapes');
const { HORSES } = require('./public/horses');
const HORSE_IDS = HORSES.map((h) => h.id);

const PORT = process.env.PORT || 3000;
const ADMIN_PIN = process.env.ADMIN_PIN || '';
const MAX_PLAYERS = 60;
const MAX_ROOMS = 200;
const COUNTDOWN_MS = 3500; // « 3, 2, 1, Top ! », si l'option est activée
const SPEED_MS = 20000; // une bonne réponse vaut de 1 000 points (immédiate) à 500 points (après 20 s ou plus)
const AVATARS = ['🦊', '🐼', '🦁', '🐨', '🐧', '🦜', '🐫', '🦒', '🐯', '🐢', '🦘', '🐙'];

// Dévoilement progressif de l'image selon le niveau : grille, et temps pour que l'image soit complète
const GRIDS = {
  1: { cols: 8, rows: 6, revealMs: 14000 },
  2: { cols: 12, rows: 9, revealMs: 16000 },
  3: { cols: 12, rows: 9, revealMs: 18000 },
};

/* ---------- Quiz ---------- */
const { quizzes: QUIZZES, problems: QUIZ_PROBLEMS } = loadQuizzes();
const catalogue = [...QUIZZES.values()].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'fr'))
  .map(({ id, category, name, text, counts, ordered }) => ({ id, category, name, text, counts, ordered }));
const FIRST_QUIZ = catalogue.length ? catalogue[0].id : '';

const token = () => crypto.randomBytes(12).toString('hex');
const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);

/* ---------- Réglages d'une partie (menu Paramètres de l'animateur) ---------- */
const DEFAULTS = {
  mode: 'classique', theme: FIRST_QUIZ, level: 1, count: 20, imageMode: 'progressif', jokers: true, jokerScope: 'partie',
  countdown: false, autoNext: false, nextDelay: 8, suspense: 3, phoneSounds: true,
};
const ALLOWED = {
  mode: ['classique', 'course'], theme: [...QUIZZES.keys()], level: [1, 2, 3], count: [5, 10, 15, 20, 25, 30, 40, 50], imageMode: ['progressif', 'direct'],
  jokers: [true, false], jokerScope: ['partie', 'question'],
  countdown: [true, false], autoNext: [true, false], nextDelay: [5, 8, 12, 20], suspense: [0, 3, 6], phoneSounds: [true, false],
};
// Réglages qui ne changent qu'entre deux parties
const BETWEEN_GAMES = ['mode', 'theme', 'level', 'count', 'jokers', 'jokerScope'];

/* ---------- Jokers ---------- */
// Vote du public simulé, comme à la télévision : plus la question est difficile, plus le public hésite
function publicVote(correct, level, gone) {
  const R = (a, b) => a + Math.random() * (b - a);
  const live = [0, 1, 2, 3].filter((i) => !gone.includes(i));
  const wrong = live.filter((i) => i !== correct);
  const share = [0, 0, 0, 0];
  let c = { 1: R(64, 82), 2: R(44, 60), 3: R(32, 46) }[level] || 50;
  if (!wrong.length) c = 100;
  if (wrong.length === 1) c = Math.min(92, c + (level <= 2 ? 12 : 6));
  share[correct] = c;
  let rest = 100 - c;
  if (wrong.length) {
    const trap = wrong[crypto.randomInt(wrong.length)];
    let t = level === 3 ? (Math.random() < 0.35 ? c + R(2, 10) : c - R(4, 14)) : rest * R(0.4, 0.6);
    t = Math.max(3, Math.min(rest, t));
    share[trap] = t;
    rest -= t;
    const others = wrong.filter((i) => i !== trap);
    if (!others.length) share[trap] += rest;
    else {
      const w = others.map(() => R(0.5, 1.5));
      const sum = w.reduce((a, b) => a + b, 0);
      others.forEach((i, k) => { share[i] = (rest * w[k]) / sum; });
    }
  }
  const out = share.map(Math.floor);
  const order = share.map((v, i) => [v - out[i], i]).filter(([, i]) => live.includes(i)).sort((a, b) => b[0] - a[0]);
  for (let k = 0; k < 100 - out.reduce((a, b) => a + b, 0); k++) out[order[k % order.length][1]]++;
  return out;
}

/* ---------- Salles ---------- */
const rooms = new Map();
const questionTokens = new Map(); // jeton de question -> question (pour servir son image)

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
    settings: { ...DEFAULTS },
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

function forgetQuestions(room) {
  room.questions.forEach((q) => questionTokens.delete(q.token));
}

function closeRoom(room) {
  clearTimeout(room.timer);
  forgetQuestions(room);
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

// Rien de programmé : la question attend les réponses, ou la réponse attend le clic de l'animateur
function unschedule(room) {
  clearTimeout(room.timer);
  room.due = 0;
  room.then = null;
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
    if (room.then) schedule(room, left, room.then);
    checkAllAnswered(room);
  }
  pushAll(room);
}

// Classement : aux points ; en course, d'abord au nombre de haies franchies, puis aux points (la rapidité)
function ranking(room) {
  const race = room.settings.mode === 'course';
  const list = [...room.players.values()].sort((a, b) => (race ? b.pos - a.pos : 0) || b.score - a.score || a.joined - b.joined);
  let rank = 0;
  return list.map((p, i) => {
    const prev = list[i - 1];
    if (i === 0 || p.score !== prev.score || (race && p.pos !== prev.pos)) rank = i + 1;
    return { p, rank };
  });
}

// Chaque joueur a son cheval ; tant qu'il en reste de libres, deux joueurs n'ont pas le même
function freeHorse(room, except) {
  const taken = new Set([...room.players.values()].filter((p) => p !== except).map((p) => p.horse));
  const free = HORSE_IDS.filter((id) => !taken.has(id));
  return free.length ? free[crypto.randomInt(free.length)] : HORSE_IDS[crypto.randomInt(HORSE_IDS.length)];
}

function chooseHorse(room, p, id) {
  if (room.phase !== 'lobby' && room.phase !== 'end') return;
  if (!HORSE_IDS.includes(id)) return;
  const taken = [...room.players.values()].some((o) => o !== p && o.horse === id);
  const allTaken = room.players.size > HORSE_IDS.length;
  if (taken && !allTaken) return;
  p.horse = id;
  pushAll(room);
}

const usedHere = (p) => Object.keys(p.jk).filter((k) => p.jk[k]);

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
    theme: QUIZZES.get(room.settings.theme)?.name || '',
  };
  const now = room.pausedAt || Date.now();
  if (room.phase === 'reveal' && room.then) s.next = { left: Math.max(0, room.due - now), total: room.settings.nextDelay * 1000 };
  const q = room.questions[room.index];
  if (q && room.phase !== 'lobby' && room.phase !== 'end') {
    s.q = {
      token: q.token,
      prompt: q.prompt,
      subject: q.subject,
      image: !!q.image,
      cols: q.cols,
      rows: q.rows,
      order: q.order,
      revealMs: q.revealMs,
      // figé à la clôture des réponses ; négatif pendant le compte à rebours
      elapsed: room.phase === 'locked' || room.phase === 'reveal' ? room.lockElapsed : now - room.startedAt,
    };
    if (room.phase !== 'countdown') s.q.choices = q.choices;
    if (room.phase === 'reveal') {
      Object.assign(s.q, {
        answer: q.answer,
        anyRight: [...room.players.values()].some((p) => p.correct),
        title: q.reveal.title,
        details: q.reveal.details || '',
        flag: q.reveal.flag ? `/flag/${q.token}` : null,
      });
    }
  }
  return s;
}

function pushHost(room) {
  if (!room.host) return;
  const s = baseState(room);
  s.joinUrl = `${room.joinBase}/?c=${room.code}`;
  if (room.phase === 'lobby') Object.assign(s, { catalogue, problems: QUIZ_PROBLEMS });
  s.players = ranking(room).map(({ p, rank }) => ({
    id: p.id, name: p.name, avatar: p.avatar, score: p.score, rank,
    online: !!p.ws, answered: p.answer !== null, gain: p.gain, correct: p.correct, move: p.move, jokers: usedHere(p),
    horse: p.horse, pos: p.pos, jump: p.jump,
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
    .map((r, i) => ({ i, rank: r.rank, name: r.p.name, avatar: r.p.avatar, horse: r.p.horse, pos: r.p.pos, score: r.p.score, move: r.p.move, me: r.p === me }))
    .filter((r) => r.i < top || Math.abs(r.i - at) <= 1);
}

function jokerState(room, p) {
  const { jokers, jokerScope } = room.settings;
  const can = (k) => jokers && !p.jk[k] && (jokerScope === 'question' || !p.used[k]);
  return {
    on: jokers,
    fifty: can('fifty'),
    public: can('public'),
    gone: p.jk.fifty || [],
    vote: p.jk.public || null,
    used: usedHere(p).length,
  };
}

function pushPlayer(room, p, list) {
  const s = baseState(room);
  const { rank } = list.find((r) => r.p === p);
  if (room.phase === 'reveal' || room.phase === 'end') s.board = excerpt(room, list, p);
  s.me = {
    name: p.name, avatar: p.avatar, score: p.score, streak: p.streak,
    rank, answer: p.answer, jokers: jokerState(room, p), horse: p.horse, pos: p.pos,
  };
  // Dans la salle d'attente : quels chevaux sont déjà pris, et par qui
  if (room.phase === 'lobby' || room.phase === 'end') {
    s.stable = HORSE_IDS.map((id) => {
      const rider = [...room.players.values()].find((o) => o !== p && o.horse === id);
      return { id, rider: rider ? rider.name : null };
    });
    s.stableFull = room.players.size > HORSE_IDS.length;
  }
  // Juste ou faux ? Secret jusqu'à la correction.
  if (room.phase === 'reveal') Object.assign(s.me, { gain: p.gain, correct: p.correct, jump: p.jump });
  send(p.ws, s);
}

function pushAll(room) {
  pushHost(room);
  const list = ranking(room);
  list.forEach(({ p }) => pushPlayer(room, p, list));
}

const pushOne = (room, player) => pushPlayer(room, player, ranking(room));

/* ---------- Déroulé de la partie ---------- */
const freshAnswer = () => ({ answer: null, at: 0, base: 0, gain: 0, correct: false, jk: {}, jump: '' });

function startGame(room) {
  const quiz = QUIZZES.get(room.settings.theme);
  if (!quiz) return;
  forgetQuestions(room);
  const { level, count, imageMode } = room.settings;
  room.questions = quiz.build(level, count).map((q) => {
    const tiles = q.image && q.image.guess && imageMode === 'progressif';
    const grid = GRIDS[level];
    return {
      ...q,
      token: token(),
      cols: tiles ? grid.cols : 0,
      rows: tiles ? grid.rows : 0,
      order: tiles ? shuffle([...Array(grid.cols * grid.rows).keys()]) : [],
      revealMs: grid.revealMs,
    };
  });
  room.index = -1;
  for (const p of room.players.values()) Object.assign(p, { score: 0, streak: 0, move: 0, used: {}, pos: 0, jump: '' });
  nextQuestion(room);
}

function nextQuestion(room) {
  unschedule(room);
  room.pausedAt = 0;
  for (const p of room.players.values()) Object.assign(p, freshAnswer());
  room.index++;
  if (room.index >= room.questions.length) return endGame(room);
  const q = room.questions[room.index];
  questionTokens.set(q.token, q);
  // Pas de temps limite : la question attend que tout le monde ait répondu, ou le clic de l'animateur
  const ask = () => {
    room.phase = 'question';
    unschedule(room);
    pushAll(room);
  };
  if (!room.settings.countdown) {
    room.startedAt = Date.now();
    return ask();
  }
  room.phase = 'countdown';
  room.startedAt = Date.now() + COUNTDOWN_MS;
  schedule(room, COUNTDOWN_MS, ask);
  pushAll(room);
}

function lock(room) {
  if (room.phase !== 'question') return;
  room.phase = 'locked';
  room.lockElapsed = Date.now() - room.startedAt;
  if (!room.settings.suspense) return reveal(room);
  schedule(room, room.settings.suspense * 1000, () => reveal(room));
  pushAll(room);
}

function reveal(room) {
  if (room.phase !== 'locked') return;
  room.phase = 'reveal';
  room.questions[room.index].revealed = true;
  const before = new Map(ranking(room).map((r) => [r.p, r.rank]));
  for (const p of room.players.values()) {
    if (p.correct) {
      p.streak++;
      const bonus = Math.min(p.streak - 1, 3) * 50; // série de bonnes réponses : +50, +100, puis +150
      // Chaque joker utilisé sur la question divise les points par deux
      p.gain = Math.round((p.base + bonus) / 2 ** usedHere(p).length);
      p.score += p.gain;
    } else {
      p.streak = 0;
      p.gain = 0;
    }
    // Course : bonne réponse, le cheval saute la haie ; sinon, il la renverse et reste derrière
    if (room.settings.mode === 'course') {
      p.jump = p.correct ? 'saut' : 'faute';
      if (p.correct) p.pos++;
    }
  }
  // Places gagnées ou perdues (sans objet à la première question, où tout le monde part de zéro)
  ranking(room).forEach(({ p, rank }) => { p.move = room.index ? before.get(p) - rank : 0; });
  // Question suivante : au clic de l'animateur, ou toute seule si l'enchaînement automatique est activé
  if (room.settings.autoNext) schedule(room, room.settings.nextDelay * 1000, () => nextQuestion(room));
  else unschedule(room);
  pushAll(room);
}

function endGame(room) {
  unschedule(room);
  room.pausedAt = 0;
  room.phase = 'end';
  pushAll(room);
}

function answer(room, player, choice) {
  if (room.phase !== 'question' || room.pausedAt || player.answer !== null) return;
  if (!Number.isInteger(choice) || choice < 0 || choice > 3 || (player.jk.fifty || []).includes(choice)) return;
  const q = room.questions[room.index];
  const elapsed = Date.now() - room.startedAt;
  player.answer = choice;
  player.correct = choice === q.answer;
  player.base = player.correct ? 500 + Math.round(500 * Math.max(0, 1 - elapsed / SPEED_MS)) : 0;
  pushHost(room);
  // Le résultat n'est pas envoyé au joueur avant la correction.
  send(player.ws, { t: 'answered', choice });
  checkAllAnswered(room);
}

function useJoker(room, p, kind) {
  if (room.phase !== 'question' || room.pausedAt || p.answer !== null) return;
  if (!['fifty', 'public'].includes(kind) || !jokerState(room, p)[kind]) return;
  const q = room.questions[room.index];
  p.used[kind] = true;
  if (kind === 'fifty') {
    p.jk.fifty = shuffle([0, 1, 2, 3].filter((i) => i !== q.answer && !(p.jk.public || []).includes(i))).slice(0, 2);
  } else {
    p.jk.public = publicVote(q.answer, q.level || room.settings.level, p.jk.fifty || []);
  }
  pushOne(room, p);
  pushHost(room);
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
    case 'settings': {
      const before = room.settings;
      const next = { ...before };
      for (const key of Object.keys(DEFAULTS)) {
        if (!(key in m) || (BETWEEN_GAMES.includes(key) && room.phase !== 'lobby')) continue;
        next[key] = pick(m[key], ALLOWED[key], before[key]);
      }
      room.settings = next;
      // L'enchaînement automatique activé ou coupé pendant l'affichage d'une réponse
      if (room.phase === 'reveal' && next.autoNext !== before.autoNext) {
        if (next.autoNext) {
          room.then = () => nextQuestion(room);
          room.due = (room.pausedAt || Date.now()) + next.nextDelay * 1000;
          if (!room.pausedAt) schedule(room, next.nextDelay * 1000, room.then);
        } else {
          unschedule(room);
        }
      }
      return pushAll(room);
    }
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
      forgetQuestions(room);
      Object.assign(room, { phase: 'lobby', index: -1, questions: [] });
      for (const p of room.players.values()) Object.assign(p, { score: 0, streak: 0, move: 0, used: {}, pos: 0 }, freshAnswer());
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
    if (!QUIZZES.size) return send(ws, { t: 'error', text: 'Aucun quiz trouvé dans le dossier « quiz ».' });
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
    if (!room) return send(ws, { t: 'error', text: 'Aucune partie ne porte ce code. Vérifie les 4 lettres à l’écran.' });
    if (room.players.size >= MAX_PLAYERS) return send(ws, { t: 'error', text: 'La partie est complète.' });
    const base = [...String(m.name || '').replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, 14).join('');
    if (!base) return send(ws, { t: 'error', text: 'Écris ton prénom.' });
    const taken = new Set([...room.players.values()].map((p) => p.name.toLowerCase()));
    let name = base;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} ${n}`;
    const player = {
      id: token(), secret: token(), name, avatar: pick(m.avatar, AVATARS, AVATARS[0]),
      ws: null, score: 0, streak: 0, move: 0, used: {}, pos: 0, joined: Date.now(), ...freshAnswer(),
    };
    player.horse = freeHorse(room, player);
    room.players.set(player.id, player);
    return attachPlayer(ws, room, player);
  }

  if (!ws.room) return;
  if (ws.isHost) return hostMessage(ws, m);
  if (m.t === 'horse') return chooseHorse(ws.room, ws.player, m.id);
  const current = ws.room.questions[ws.room.index];
  if (!current || m.token !== current.token) return;
  if (m.t === 'answer') answer(ws.room, ws.player, m.choice);
  if (m.t === 'joker') useJoker(ws.room, ws.player, m.kind);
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
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif',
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

/* ---------- Images des quiz ---------- */
const remote = new Map(); // images trouvées sur le web, gardées en mémoire
function sendImage(img, reply, sendFile, missing) {
  const cache = 'private, max-age=600';
  if (img.file) return sendFile(img.file, cache);
  if (img.svg) return reply(200, TYPES['.svg'], img.svg, cache);
  if (img.buffer) return reply(200, img.type, img.buffer, cache);
  if (!img.url) return missing();
  const hit = remote.get(img.url);
  if (hit) return reply(200, hit.type, hit.data, cache);
  fetch(img.url, { headers: { 'User-Agent': 'CarreDrapeau/1.0' }, signal: AbortSignal.timeout(10000) })
    .then(async (r) => {
      const type = r.headers.get('content-type') || '';
      if (!r.ok || !type.startsWith('image/')) throw new Error(String(r.status));
      const data = Buffer.from(await r.arrayBuffer());
      if (remote.size > 300) remote.clear();
      remote.set(img.url, { type, data });
      reply(200, type, data, cache);
    })
    .catch(() => missing());
}

const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const page = (title, body) => `<!DOCTYPE html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>body{font-family:system-ui,sans-serif;background:#04052e;color:#d9e6ff;margin:24px;line-height:1.4}h1,h2{color:#fff}a{color:#f2c14e}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:14px}img{width:100%;display:block;background:#fff}figcaption{font-size:14px;margin-top:4px}table{border-collapse:collapse;width:100%;margin-bottom:24px}td,th{border:1px solid #2a2fc0;padding:6px 8px;text-align:left;vertical-align:top}td img{width:120px}.ok{color:#3ce68e;font-weight:700}.warn{color:#ff8a8f}</style><body>${body}</body></html>`;

// Page de vérification : les quiz chargés, leurs problèmes éventuels, et le détail des questions écrites
function previewPage() {
  let html = '<h1>Quiz chargés</h1>';
  html += QUIZ_PROBLEMS.length ? `<h2>À corriger</h2><ul>${QUIZ_PROBLEMS.map((p) => `<li class="warn">${esc(p)}</li>`).join('')}</ul>` : '<p class="ok">Tous les fichiers du dossier « quiz » sont valides.</p>';
  for (const c of catalogue) {
    const quiz = QUIZZES.get(c.id);
    html += `<h2>${esc(c.category)} · ${esc(c.name)}</h2><p>Fichier ${esc(quiz.file)} · ${quiz.size} questions (niveau 1 : ${c.counts[0]}, niveau 2 : ${c.counts[1]}, niveau 3 : ${c.counts[2]})${c.ordered ? ' · questions posées dans l’ordre du fichier' : ''}</p>`;
    if (!quiz.list) continue;
    html += '<table><tr><th>N°</th><th>Niveau</th><th>Question</th><th>Image</th><th>Réponses</th></tr>';
    for (const q of quiz.list) {
      html += `<tr><td>${q.n}</td><td>${q.level}</td><td>${esc(q.prompt)}${q.subject ? `<br><i>${esc(q.subject)}</i>` : ''}</td><td>${q.image ? `<img src="/apercu-img/${c.id}/${q.n}" alt="" loading="lazy">` : '—'}</td><td>${q.choices.map((a, i) => (i === q.answer ? `<b class="ok">${esc(a)}</b>` : esc(a))).join('<br>')}</td></tr>`;
    }
    html += '</table>';
  }
  return page('Quiz chargés', html);
}

const server = http.createServer((req, res) => {
  const reply = (status, type, body, cache = 'no-cache') => {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' });
    res.end(body);
  };
  const missing = () => reply(404, TYPES['.txt'], 'Page introuvable');
  const sendFile = (file, cache) => fs.readFile(file, (err, data) => (err ? missing() : reply(200, TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', data, cache)));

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
  // Image de la question : seul le jeton de la question est connu des joueurs
  if (url.startsWith('/img/')) {
    const q = questionTokens.get(url.slice(5));
    return q && q.image ? sendImage(q.image.get(), reply, sendFile, missing) : missing();
  }
  // Le drapeau du pays, montré avec la bonne réponse
  if (url.startsWith('/flag/')) {
    const q = questionTokens.get(url.slice(6));
    if (!q || !q.revealed || !q.reveal.flag) return missing();
    return sendFile(path.join(FLAG_DIR, q.reveal.flag + '.svg'), 'private, max-age=600');
  }
  // Pages de vérification pour l'animateur : les quiz chargés, et toutes les formes de pays
  if (url === '/apercu') return reply(200, TYPES['.html'], previewPage());
  if (url.startsWith('/apercu-img/')) {
    const [, id, n] = url.split('/').slice(1);
    const q = QUIZZES.get(id)?.list?.find((x) => String(x.n) === n);
    return q && q.image ? sendImage(q.image.get(), reply, sendFile, missing) : missing();
  }
  if (url === '/formes') {
    const pool = COUNTRIES.filter((c) => SHAPE_LEVELS[c.code] && hasShape(ISO_NUM[c.code]));
    const cells = pool.map((c) => `<figure><img src="/forme/${c.code}" alt="" loading="lazy"><figcaption>${c.name} · niveau ${SHAPE_LEVELS[c.code]}</figcaption></figure>`).join('');
    return reply(200, TYPES['.html'], page('Formes de pays', `<h1>Formes de pays (${pool.length})</h1><div class="grid">${cells}</div>`));
  }
  if (url.startsWith('/forme/')) {
    const c = COUNTRIES.find((x) => x.code === url.slice(7));
    const svg = c && SHAPE_LEVELS[c.code] && shapeSvg(ISO_NUM[c.code]);
    return svg ? reply(200, TYPES['.svg'], svg, 'public, max-age=3600') : missing();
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
  console.log(`Carré Drapeau est ouvert : http://localhost:${PORT}/admin `);
});
