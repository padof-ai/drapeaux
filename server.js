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
const { HORSES, SILKS, COATS, MOTIFS, DRAWN_FACES } = require('./public/horses');
const DRAWN_IDS = new Set(DRAWN_FACES.map((f) => f.id));
const COAT_IDS = COATS.map((c) => c.id);

const PORT = process.env.PORT || 3000;
const ADMIN_PIN = process.env.ADMIN_PIN || '';
const MAX_PLAYERS = 60;
const MAX_ROOMS = 200;
const COUNTDOWN_MS = 3500; // « 3, 2, 1, Top ! », si l'option est activée
const SPEED_MS = 20000; // une bonne réponse vaut de 1 000 points (immédiate) à 500 points (après 20 s ou plus)
const VOTED_MS = 2200; // le thème gagnant reste affiché un instant avant la question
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
const randomOf = (list) => list[crypto.randomInt(list.length)];

/* ---------- Réglages d'une partie (accueil et menu Paramètres de l'animateur) ---------- */
const DEFAULTS = {
  mode: 'classique', themes: [FIRST_QUIZ], level: 1, count: 20, imageMode: 'progressif', jokers: true, jokerScope: 'partie',
  voteSeconds: 15, bonus: 'classique', countdown: false, autoNext: false, nextDelay: 8, suspense: 3, phoneSounds: true,
};
const ALLOWED = {
  mode: ['classique', 'course'], level: [1, 2, 3], count: [5, 10, 15, 20, 25, 30, 40, 50], imageMode: ['progressif', 'direct'],
  jokers: [true, false], jokerScope: ['partie', 'question'], voteSeconds: [10, 15, 20, 30], bonus: ['classique', 'explosif', 'aucun'],
  countdown: [true, false], autoNext: [true, false], nextDelay: [5, 8, 12, 20], suspense: [0, 3, 6], phoneSounds: [true, false],
};
// Réglages qui ne changent qu'entre deux parties
const BETWEEN_GAMES = ['mode', 'themes', 'level', 'count', 'jokers', 'jokerScope', 'bonus'];
const isRace = (room) => room.settings.mode === 'course';
const bonusOn = (room) => isRace(room) && room.settings.bonus !== 'aucun';
const jokersOn = (room) => room.settings.jokers && !isRace(room); // pas de jokers en course : il y a les bonus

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

/* ---------- Bonus de la course ----------
   Distribués après chaque correction, au hasard : plus un cheval est loin derrière, plus il en reçoit, et des plus forts.
   Les attaques ne visent qu'un cheval placé devant soi ; les chevaux de tête n'en reçoivent jamais. */
// Bonus de course : ils ne jouent que sur l'avancée des chevaux, et se cumulent
const MAX_ITEMS = 4;
const ITEMS = {
  carotte: { name: 'Carotte', icon: '🥕', text: 'Ton cheval avance d’une haie en plus, que tu aies juste ou non.', kind: 'self' },
  sprint: { name: 'Coup de cravache', icon: '⚡', text: 'Si tu as juste, ton cheval saute une haie de plus.', kind: 'self' },
  trefle: { name: 'Trèfle à quatre feuilles', icon: '🍀', text: 'Même si tu te trompes, ton cheval saute la haie.', kind: 'self' },
  geante: { name: 'Haie géante', icon: '🧱', text: 'Un cheval devant toi ne pourra pas sauter sa haie, même s’il a juste.', kind: 'attack' },
  boue: { name: 'Terrain boueux', icon: '🌧️', text: 'Un cheval devant toi glisse : il avance d’une haie de moins (ou recule d’une haie).', kind: 'attack' },
  chrono: { name: 'Voleur de chrono', icon: '⏱️', text: 'Prends le chrono du plus rapide : tu sautes deux haies à sa place. Pas dans la dernière ligne droite.', kind: 'self' },
  demitour: { name: 'Demi-tour', icon: '🔄', text: 'Un cheval devant toi se retourne : il recule à chaque bonne réponse, jusqu’à ce qu’il trouve une boussole.', kind: 'attack' },
  boussole: { name: 'Boussole', icon: '🧭', text: 'Remet ton cheval dans le bon sens.', kind: 'self' },
};
const ITEM_TABLE = {
  tete: { sprint: 3, trefle: 2 },
  milieu: { sprint: 3, trefle: 3, geante: 2, boue: 2, carotte: 1, chrono: 2 },
  queue: { geante: 4, carotte: 3, sprint: 3, trefle: 3, boue: 2, demitour: 2, chrono: 3 },
};
// Bonus « explosifs » : plus d'attaques et de coups de pouce, et la tête de course en reçoit aussi
const ITEM_TABLE_X = {
  tete: { sprint: 3, trefle: 2, boue: 1, chrono: 1 },
  milieu: { geante: 4, boue: 3, sprint: 3, carotte: 2, trefle: 2, demitour: 1, chrono: 2 },
  queue: { geante: 5, carotte: 4, sprint: 3, trefle: 3, boue: 3, demitour: 3, chrono: 3 },
};
function drawItem(group, explosive) {
  const table = Object.entries((explosive ? ITEM_TABLE_X : ITEM_TABLE)[group]);
  let r = Math.random() * table.reduce((a, [, w]) => a + w, 0);
  for (const [id, w] of table) if ((r -= w) < 0) return id;
  return table[0][0];
}
const itemInfo = (id) => (id ? { id, ...ITEMS[id] } : null);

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
    total: 0,
    questions: [],
    asked: new Map(), // quiz -> questions déjà posées
    history: [], // thème de chaque question
    vote: null,
    events: [], // ce qui s'est passé avec les bonus depuis la dernière correction
    startedAt: 0,
    timer: null, // minuterie en cours, avec son échéance (due) et son action (then)
    due: 0,
    then: null,
    pausedAt: 0, // 0 = pas en pause
    hostSeen: Date.now(),
    faces: new Map(), // visages ajoutés par l'animateur : id -> { name, joie, triste, fit, fitT }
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

const PLAYING = ['vote', 'voted', 'countdown', 'question', 'locked', 'reveal'];

function setPause(room, on) {
  if (on === !!room.pausedAt || !PLAYING.includes(room.phase)) return;
  if (on) {
    clearTimeout(room.timer);
    room.pausedAt = Date.now();
  } else {
    const left = Math.max(0, room.due - room.pausedAt);
    room.startedAt += Date.now() - room.pausedAt;
    room.pausedAt = 0;
    if (room.then) schedule(room, left, room.then);
    checkAllAnswered(room);
    checkAllVoted(room);
  }
  pushAll(room);
}

// Classement : aux points ; en course, d'abord au nombre de haies franchies, puis aux points (la rapidité)
// En course, à égalité de haies : photo finish, le plus rapide à avoir répondu juste à la dernière question passe devant
const finishTime = (room, p) => (['reveal', 'end'].includes(room.phase) && p.correct ? p.at : Infinity);
function ranking(room) {
  const race = isRace(room);
  const speed = (a, b) => {
    const x = finishTime(room, a);
    const y = finishTime(room, b);
    return x === y ? 0 : x < y ? -1 : 1;
  };
  const list = [...room.players.values()].sort((a, b) => (race ? b.pos - a.pos || speed(a, b) : 0) || b.score - a.score || a.joined - b.joined);
  let rank = 0;
  return list.map((p, i) => {
    const prev = list[i - 1];
    if (i === 0 || p.score !== prev.score || (race && (p.pos !== prev.pos || speed(prev, p)))) rank = i + 1;
    return { p, rank };
  });
}

/* Le jockey de chaque joueur : nom du cheval, robe, casaque (motif et deux couleurs) et visage.
   Au départ, un nom et des couleurs encore libres, choisis au hasard. */
function defaultLook(room, except) {
  const taken = new Set([...room.players.values()].filter((p) => p !== except).map((p) => p.look && p.look.horse));
  const free = HORSES.filter((h) => !taken.has(h.name));
  const h = randomOf(free.length ? free : HORSES);
  const c1 = randomOf(SILKS);
  const c2 = randomOf(SILKS.filter((c) => c !== c1));
  return { horse: h.name, coat: COAT_IDS.includes(h.coat) ? h.coat : randomOf(COAT_IDS), motif: randomOf(MOTIFS), c1, c2, face: null };
}

const faceOwner = (room, id, except) => [...room.players.values()].find((o) => o !== except && o.look.face === id);

function setLook(room, p, m) {
  if (room.phase !== 'lobby' && room.phase !== 'end') return;
  const L = { ...p.look };
  if (typeof m.horse === 'string') {
    const name = [...m.horse.replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, 16).join('');
    if (name) L.horse = name;
  }
  if (COAT_IDS.includes(m.coat)) L.coat = m.coat;
  if (MOTIFS.includes(m.motif)) L.motif = m.motif;
  if (SILKS.includes(m.c1)) L.c1 = m.c1;
  if (SILKS.includes(m.c2)) L.c2 = m.c2;
  if ('face' in m) {
    if (m.face === null) L.face = null;
    else if ((room.faces.has(m.face) || DRAWN_IDS.has(m.face)) && !faceOwner(room, m.face, p)) L.face = m.face;
  }
  p.look = L;
  pushAll(room);
}

/* Visages envoyés par l'animateur (images en data URL, déjà détourées et mesurées sur son PC) */
const MAX_FACES = 80;
function readImage(data) {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(data || ''));
  if (!m) return null;
  const buf = Buffer.from(m[2], 'base64');
  return buf.length && buf.length <= 1500000 ? { type: m[1], buf } : null;
}
function readFit(fit) {
  return Array.isArray(fit) && fit.length === 4 && fit.every((n) => Number.isFinite(n) && Math.abs(n) < 400) ? fit.map((n) => Math.round(n * 10) / 10) : null;
}
function addFace(room, m) {
  const id = String(m.id || '');
  if (!/^[a-z0-9]{6,24}$/.test(id)) return;
  if (!room.faces.has(id) && room.faces.size >= MAX_FACES) return;
  const joie = readImage(m.joie);
  if (!joie) return;
  const name = [...String(m.name || '').replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, 20).join('') || 'Visage';
  room.faces.set(id, { id, name, joie, triste: readImage(m.triste), fit: readFit(m.fit), fitT: readFit(m.fitT), v: Date.now().toString(36) });
  pushAll(room);
}
function removeFace(room, id) {
  if (!room.faces.delete(id)) return;
  for (const p of room.players.values()) if (p.look.face === id) p.look = { ...p.look, face: null };
  pushAll(room);
}
function faceList(room) {
  return [...room.faces.values()].map((f) => {
    const owner = faceOwner(room, f.id);
    return { id: f.id, name: f.name, v: f.v, sad: !!f.triste, fit: f.fit, fitT: f.fitT, owner: owner ? owner.id : null };
  });
}

const usedHere = (p) => Object.keys(p.jk).filter((k) => p.jk[k]);

function baseState(room) {
  const s = {
    t: 'state',
    phase: room.phase,
    code: room.code,
    settings: room.settings,
    total: room.total,
    index: room.index,
    playerCount: room.players.size,
    paused: !!room.pausedAt,
    theme: room.settings.themes.length === 1 ? QUIZZES.get(room.settings.themes[0])?.name || '' : 'Thèmes au choix',
  };
  const now = room.pausedAt || Date.now();
  if (room.phase === 'reveal' && room.then) s.next = { left: Math.max(0, room.due - now), total: room.settings.nextDelay * 1000 };
  if ((room.phase === 'vote' || room.phase === 'voted') && room.vote) {
    const v = room.vote;
    s.vote = {
      options: v.options.map((id) => ({ id, name: QUIZZES.get(id).name, category: QUIZZES.get(id).category })),
      left: room.phase === 'vote' ? Math.max(0, room.due - now) : 0,
      total: room.settings.voteSeconds * 1000,
      winner: v.winner || null,
      count: v.ballots.size,
    };
  }
  const q = room.questions[room.index];
  if (q && ['countdown', 'question', 'locked', 'reveal'].includes(room.phase)) {
    s.q = {
      token: q.token,
      quiz: q.quizName,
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
  if (isRace(room)) s.events = room.events.slice(-8);
  s.faces = faceList(room);
  if (isRace(room) && room.phase !== 'lobby') s.field = [...room.players.values()].map((p) => ({ name: p.name, look: p.look, pos: p.pos, reversed: p.reversed }));
  s.drawnTaken = Object.fromEntries([...room.players.values()].filter((p) => p.look && DRAWN_IDS.has(p.look.face)).map((p) => [p.look.face, p.id]));
  s.horseNames = [...room.players.values()].map((p) => p.look && p.look.horse);
  if (isRace(room) && room.phase === 'end') s.photoFinish = room.photoFinish || null;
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
    look: p.look, pos: p.pos, jump: p.jump, adv: p.adv, items: p.items, fx: Object.keys(p.fx), fastest: p.fastest, reversed: p.reversed, choosing: room.phase === 'question' && p.answer !== null && p.items.length > 0 && !p.bonusDone,
  }));
  if (room.phase === 'reveal') {
    s.q.votes = [0, 1, 2, 3].map((i) => [...room.players.values()].filter((p) => p.answer === i).length);
  }
  if (s.vote) s.vote.votes = room.vote.options.map((_, i) => [...room.vote.ballots.values()].filter((b) => b === i).length);
  send(room.host, s);
}

// Extrait du classement pour un téléphone : la tête, plus le joueur et ses voisins.
function excerpt(room, list, me) {
  const at = list.findIndex((r) => r.p === me);
  const top = room.phase === 'end' ? 10 : 3;
  return list
    .map((r, i) => ({ i, rank: r.rank, name: r.p.name, avatar: r.p.avatar, look: r.p.look, pos: r.p.pos, score: r.p.score, move: r.p.move, me: r.p === me }))
    .filter((r) => r.i < top || Math.abs(r.i - at) <= 1);
}

function jokerState(room, p) {
  const { jokerScope } = room.settings;
  const on = jokersOn(room);
  const can = (k) => on && !p.jk[k] && (jokerScope === 'question' || !p.used[k]);
  return {
    on,
    fifty: can('fifty'),
    public: can('public'),
    gone: p.jk.fifty || [],
    vote: p.jk.public || null,
    used: usedHere(p).length,
  };
}

function pushPlayer(room, p, list) {
  const s = baseState(room);
  const at = list.findIndex((r) => r.p === p);
  const { rank } = list[at];
  if (room.phase === 'reveal' || room.phase === 'end') s.board = excerpt(room, list, p);
  s.me = {
    name: p.name, avatar: p.avatar, score: p.score, streak: p.streak,
    rank, answer: p.answer, jokers: jokerState(room, p), look: p.look, pos: p.pos, id: p.id,
  };
  if (s.vote && room.vote.ballots.has(p.id)) s.me.ballot = room.vote.ballots.get(p.id);
  // Course : son bonus, les cibles possibles (les chevaux devant), ce qu'on lui a lancé
  if (bonusOn(room)) {
    s.me.items = p.items.map((id, k) => ({ ...itemInfo(id), k }));
    s.me.active = Object.keys(p.fx).filter((id) => ITEMS[id] && ITEMS[id].kind === 'self').map(itemInfo);
    s.me.newItems = room.phase === 'reveal' ? p.newItems.map(itemInfo) : [];
    s.me.reversed = p.reversed;
    s.me.hits = p.hits;
    s.me.sent = p.sent;
    s.me.lastStretch = lastStretch(room);
    if (p.items.some((id) => ITEMS[id].kind === 'attack')) {
      s.me.targets = list.filter((r) => r.p !== p && r.p.pos >= p.pos).map((r) => ({ id: r.p.id, name: r.p.name, avatar: r.p.avatar, look: r.p.look, pos: r.p.pos }));
    }
  }
  // Juste ou faux ? Secret jusqu'à la correction.
  if (room.phase === 'reveal') Object.assign(s.me, { gain: p.gain, correct: p.correct, jump: p.jump, adv: p.adv, fastest: p.fastest, stole: p.stole, robbed: p.robbed, refund: p.refund });
  send(p.ws, s);
}

function pushAll(room) {
  pushHost(room);
  const list = ranking(room);
  list.forEach(({ p }) => pushPlayer(room, p, list));
}

const pushOne = (room, player) => pushPlayer(room, player, ranking(room));

/* ---------- Déroulé de la partie ---------- */
const freshAnswer = () => ({
  answer: null, at: 0, base: 0, gain: 0, correct: false, jk: {}, jump: '', adv: 0, fx: {}, hits: [], sent: [], newItems: [], bonusDone: false, fastest: false, stole: null, robbed: null, refund: false,
});
const freshGame = () => ({ score: 0, streak: 0, move: 0, used: {}, pos: 0, items: [], reversed: false });

// Nombre de questions encore disponibles dans un quiz, pour ce niveau, sans répéter
const remaining = (room, id) => QUIZZES.get(id).size - (room.asked.get(id)?.size || 0);

function startGame(room) {
  const themes = room.settings.themes.filter((id) => QUIZZES.has(id));
  if (!themes.length) return;
  forgetQuestions(room);
  const available = themes.reduce((a, id) => a + QUIZZES.get(id).size, 0);
  Object.assign(room, {
    questions: [], asked: new Map(), history: [], vote: null, events: [], index: -1,
    total: isRace(room) ? room.settings.count : Math.min(room.settings.count, available),
    finished: false, photoFinish: null,
  });
  for (const p of room.players.values()) Object.assign(p, freshGame(), freshAnswer());
  nextQuestion(room);
}

function nextQuestion(room) {
  unschedule(room);
  // Course terminée : on garde les réponses de la dernière question, qui départagent les ex aequo (photo finish)
  if (isRace(room) && room.finished) return endGame(room);
  room.pausedAt = 0;
  room.vote = null;
  room.events = [];
  for (const p of room.players.values()) Object.assign(p, freshAnswer());
  room.index++;
  // La course continue tant qu'aucun cheval n'a franchi toutes les haies (avec une limite de sécurité)
  if (isRace(room) ? room.finished || room.index >= room.total * 4 : room.index >= room.total) return endGame(room);
  const themes = room.settings.themes.filter((id) => QUIZZES.has(id) && remaining(room, id) > 0);
  if (!themes.length) return endGame(room);
  if (themes.length === 1) return ask(room, themes[0]);
  startVote(room, themes);
}

/* ---------- Vote du thème de la question suivante ---------- */
function startVote(room, themes) {
  // Les thèmes des deux dernières questions ne sont pas proposés (s'il en reste assez)
  const recent = room.history.slice(-2);
  let pool = themes.filter((id) => !recent.includes(id));
  if (pool.length < 2) pool = themes.filter((id) => id !== room.history[room.history.length - 1]);
  if (pool.length < 2) pool = themes;
  const size = pool.length >= 10 ? 5 : 4;
  room.vote = { options: shuffle(pool).slice(0, size), ballots: new Map(), winner: null };
  room.phase = 'vote';
  schedule(room, room.settings.voteSeconds * 1000, () => closeVote(room));
  pushAll(room);
}

function castVote(room, p, i) {
  if (room.phase !== 'vote' || room.pausedAt || !Number.isInteger(i) || !room.vote.options[i]) return;
  room.vote.ballots.set(p.id, i);
  pushAll(room);
  checkAllVoted(room);
}

function checkAllVoted(room) {
  if (room.phase !== 'vote' || room.pausedAt) return;
  const online = [...room.players.values()].filter((p) => p.ws);
  if (online.length && online.every((p) => room.vote.ballots.has(p.id))) schedule(room, 800, () => closeVote(room));
}

function closeVote(room) {
  if (room.phase !== 'vote') return;
  const { options, ballots } = room.vote;
  const counts = options.map((_, i) => [...ballots.values()].filter((b) => b === i).length);
  const best = Math.max(...counts);
  // Égalité : le thème le moins joué jusqu'ici, puis le hasard
  const tied = options.filter((_, i) => counts[i] === best);
  const played = (id) => room.history.filter((h) => h === id).length;
  const fewest = Math.min(...tied.map(played));
  const winner = randomOf(tied.filter((id) => played(id) === fewest));
  room.vote.winner = winner;
  room.phase = 'voted';
  schedule(room, VOTED_MS, () => ask(room, winner));
  pushAll(room);
}

/* ---------- Questions ---------- */
function ask(room, themeId) {
  room.bonusWait = false;
  const quiz = QUIZZES.get(themeId);
  const { level, imageMode } = room.settings;
  if (!room.asked.has(themeId)) room.asked.set(themeId, new Set());
  const [built] = quiz.build(level, 1, room.asked.get(themeId));
  if (!built) return endGame(room);
  room.asked.get(themeId).add(built.key);
  room.history.push(themeId);
  const tiles = built.image && built.image.guess && imageMode === 'progressif';
  const grid = GRIDS[level];
  const q = {
    ...built,
    quizName: quiz.name,
    token: token(),
    cols: tiles ? grid.cols : 0,
    rows: tiles ? grid.rows : 0,
    order: tiles ? shuffle([...Array(grid.cols * grid.rows).keys()]) : [],
    revealMs: grid.revealMs,
  };
  room.questions[room.index] = q;
  questionTokens.set(q.token, q);
  room.vote = null;
  // Pas de temps limite : la question attend que tout le monde ait répondu, ou le clic de l'animateur
  const go = () => {
    room.phase = 'question';
    unschedule(room);
    pushAll(room);
  };
  if (!room.settings.countdown) {
    room.startedAt = Date.now();
    return go();
  }
  room.phase = 'countdown';
  room.startedAt = Date.now() + COUNTDOWN_MS;
  schedule(room, COUNTDOWN_MS, go);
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
  const race = isRace(room);
  const before = new Map(ranking(room).map((r) => [r.p, r.rank]));
  // Le plus rapide à répondre juste saute une haie de plus… sauf si un « voleur de chrono » lui prend sa place
  const all = [...room.players.values()];
  let fastest = race ? all.filter((p) => p.correct && !p.reversed && !p.fx.geante && !p.fx.chrono).sort((a, b) => a.at - b.at)[0] : null;
  let thief = null;
  const thieves = race ? all.filter((p) => p.fx.chrono).sort((a, b) => a.fx.chrono - b.fx.chrono) : [];
  thieves.forEach((p, k) => {
    if (fastest && k === 0) {
      thief = p;
      p.stole = fastest.name;
      fastest.robbed = p.name;
      room.events.push(`⏱️ ${p.name} vole le chrono de ${fastest.name} et saute deux haies à sa place !`);
    } else {
      // Personne à voler (ou un autre voleur a été plus rapide) : le bonus est rendu
      p.items.push('chrono');
      p.refund = true;
    }
  });
  if (thief) fastest = null;
  if (fastest) {
    fastest.fastest = true;
    room.events.push(`⏱️ ${fastest.name}, le plus rapide, saute une haie de plus`);
  }
  for (const p of room.players.values()) {
    if (p.correct) {
      p.streak++;
      const bonus = Math.min(p.streak - 1, 3) * 50; // série de bonnes réponses : +50, +100, puis +150
      // Chaque joker utilisé sur la question divise les points par deux
      p.gain = Math.round((p.base + bonus) / 2 ** (race ? 0 : usedHere(p).length));
    } else {
      p.streak = 0;
      p.gain = 0;
    }
    if (race) {
      // Bonne réponse : le cheval saute la haie ; sinon il la renverse et reste derrière. Les bonus se cumulent.
      let adv = p.correct || p.fx.trefle ? 1 : 0;
      if (p.correct && p.fx.sprint) adv++;
      if (p === fastest) adv++;
      if (p === thief) adv = Math.max(adv, 2); // le voleur de chrono saute deux haies, juste ou non
      if (p.fx.carotte) adv++;
      if (p.fx.boue) adv--; // le terrain boueux fait avancer d'une haie de moins, voire reculer
      if (p.fx.geante) adv = Math.min(adv, 0); // la haie géante l'arrête, même avec une bonne réponse
      adv = Math.min(adv, room.total - p.pos);
      if (p.reversed) {
        // Cheval à l'envers (attaque « demi-tour ») : une bonne réponse le fait reculer d'une haie
        const back = p.correct && p.pos > 0;
        p.adv = 0;
        p.jump = back ? 'recul' : 'demi';
        if (back) p.pos--;
      } else if (adv < 0 && p.pos > 0) {
        // Glissade dans la boue : il recule d'une haie
        p.adv = 0;
        p.jump = 'glisse';
        p.pos--;
      } else {
        adv = Math.max(0, adv);
        p.adv = adv;
        p.jump = adv ? 'saut' : p.fx.geante ? 'geante' : 'faute';
        p.pos += adv;
      }
    }
    p.score += p.gain;
  }
  // Places gagnées ou perdues (sans objet à la première question, où tout le monde part de zéro)
  const list = ranking(room);
  list.forEach(({ p, rank }) => { p.move = room.index ? before.get(p) - rank : 0; });
  if (race && list.some(({ p }) => p.pos >= room.total)) {
    room.finished = true;
    // Plusieurs chevaux franchissent la ligne ensemble : photo finish sur cette dernière question
    const arrived = list.filter(({ p }) => p.pos >= room.total);
    if (arrived.length > 1) room.photoFinish = { winner: arrived[0].p.name, others: arrived.slice(1).map(({ p }) => p.name) };
  }
  if (bonusOn(room) && !room.finished) giveItems(room, list);
  // Question suivante : au clic de l'animateur, ou toute seule si l'enchaînement automatique est activé
  if (room.settings.autoNext) schedule(room, room.settings.nextDelay * 1000, () => nextQuestion(room));
  else unschedule(room);
  pushAll(room);
}

// Distribution des bonus, selon la place : la tête en reçoit peu (et jamais d'attaque), la queue beaucoup
function giveItems(room, list) {
  const n = list.length;
  list.forEach(({ p }, i) => {
    if (p.items.length >= MAX_ITEMS || n < 2) return;
    // Un cheval à l'envers a une chance sur deux de recevoir la boussole qui le remet dans le bon sens
    if (p.reversed && !p.items.includes('boussole')) {
      if (Math.random() < 0.5) {
        p.items.push('boussole');
        p.newItems = ['boussole'];
      }
      return;
    }
    const r = i / (n - 1); // 0 = en tête, 1 = dernier
    const explosive = room.settings.bonus === 'explosif';
    if (Math.random() > (explosive ? 0.3 + 0.6 * r : 0.12 + 0.55 * r)) return;
    const leader = list[0].p.pos === p.pos;
    const group = r < 0.34 || leader ? 'tete' : r < 0.67 ? 'milieu' : 'queue';
    const id = drawItem(group, explosive);
    p.items.push(id);
    p.newItems = [id];
  });
}

function useItem(room, p, k, targetId) {
  if (!bonusOn(room) || room.phase !== 'question' || room.pausedAt) return;
  const id = p.items[k];
  if (!id) return;
  const item = ITEMS[id];
  const note = (text) => room.events.push(text);
  if (item.kind === 'attack') {
    // On ne vise qu'un cheval devant soi ou à égalité
    const target = room.players.get(targetId);
    const ahead = target && target !== p && target.pos >= p.pos;
    if (!ahead || target.fx[id] || (id === 'demitour' && target.reversed)) return;
    {
      target.fx[id] = p.name;
      if (id === 'demitour') target.reversed = true;
      const what = { geante: 'une haie géante', boue: 'un terrain boueux', demitour: 'un demi-tour' }[id];
      note(`${item.icon} ${p.name} lance ${what} sur ${target.name}${id === 'demitour' ? ' : son cheval part à l’envers !' : ''}`);
      target.hits.push({ icon: item.icon, name: item.name, from: p.name, blocked: false });
      p.sent.push({ icon: item.icon, name: item.name, to: target.name });
    }
  } else {
    if (p.fx[id]) return; // le même bonus ne sert qu'une fois par question ; des bonus différents se cumulent
    if (id === 'boussole' && !p.reversed) return; // garde-la pour plus tard
    if (id === 'chrono' && lastStretch(room)) return; // pas dans la dernière ligne droite
    if (id === 'boussole') p.reversed = false;
    p.fx[id] = id === 'chrono' ? Date.now() : true;
    note(`${item.icon} ${p.name} utilise ${item.name.toLowerCase()}`);
  }
  p.items.splice(k, 1);
  pushAll(room);
}

// Dernière ligne droite : un cheval peut franchir la ligne sur cette question
const lastStretch = (room) => [...room.players.values()].some((o) => o.pos >= room.total - 2);

function endGame(room) {
  unschedule(room);
  room.pausedAt = 0;
  room.vote = null;
  room.phase = 'end';
  pushAll(room);
}

function answer(room, player, choice) {
  if (room.phase !== 'question' || room.pausedAt || player.answer !== null) return;
  if (!Number.isInteger(choice) || choice < 0 || choice > 3 || (player.jk.fifty || []).includes(choice)) return;
  const q = room.questions[room.index];
  const elapsed = Date.now() - room.startedAt;
  player.answer = choice;
  player.at = elapsed;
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
  if (!online.length || !online.every((p) => p.answer !== null)) return;
  // En course avec bonus, on laisse à chacun le temps de choisir ses bonus après sa réponse (20 s au plus)
  const choosing = bonusOn(room) && online.some((p) => p.items.length && !p.bonusDone);
  if (!choosing) return schedule(room, 500, () => lock(room));
  if (!room.bonusWait) {
    room.bonusWait = true;
    schedule(room, BONUS_WAIT_MS, () => lock(room));
    pushHost(room);
  }
}
const BONUS_WAIT_MS = 20000;
function bonusDone(room, p) {
  if (room.phase !== 'question' || p.answer === null) return;
  p.bonusDone = true;
  pushHost(room);
  checkAllAnswered(room);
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
        if (key === 'themes') {
          const list = Array.isArray(m.themes) ? [...new Set(m.themes.filter((id) => QUIZZES.has(id)))] : [];
          if (list.length) next.themes = list;
          continue;
        }
        const value = key === 'bonus' && typeof m.bonus === 'boolean' ? (m.bonus ? 'classique' : 'aucun') : m[key]; // anciens réglages
        next[key] = pick(value, ALLOWED[key], before[key]);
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
    case 'face':
      return addFace(room, m);
    case 'faceDel':
      return removeFace(room, String(m.id || ''));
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
      if (room.phase === 'vote' && !room.pausedAt) closeVote(room);
      return;
    case 'stop':
      if (PLAYING.includes(room.phase)) endGame(room);
      return;
    case 'lobby':
      if (room.phase !== 'end') return;
      forgetQuestions(room);
      Object.assign(room, { phase: 'lobby', index: -1, questions: [], total: 0 });
      for (const p of room.players.values()) Object.assign(p, freshGame(), freshAnswer());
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
      checkAllVoted(room);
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
      ws: null, joined: Date.now(), ...freshGame(), ...freshAnswer(),
    };
    player.look = defaultLook(room, player);
    room.players.set(player.id, player);
    return attachPlayer(ws, room, player);
  }

  if (!ws.room) return;
  if (ws.isHost) return hostMessage(ws, m);
  if (m.t === 'look') return setLook(ws.room, ws.player, m);
  if (m.t === 'vote') return castVote(ws.room, ws.player, m.i);
  const current = ws.room.questions[ws.room.index];
  if (!current || m.token !== current.token) return;
  if (m.t === 'answer') answer(ws.room, ws.player, m.choice);
  if (m.t === 'joker') useJoker(ws.room, ws.player, m.kind);
  if (m.t === 'item') useItem(ws.room, ws.player, Number(m.k), m.target);
  if (m.t === 'bonusDone') bonusDone(ws.room, ws.player);
}

/* ---------- Serveur web ---------- */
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
  if (url.startsWith('/visage/')) {
    const [, code, id, mood] = url.split('/').slice(1);
    const f = rooms.get(code)?.faces.get(id);
    const img = f && (mood === 'triste' ? f.triste || f.joie : f.joie);
    if (!img) return missing();
    return reply(200, img.type, img.buf, 'private, max-age=86400');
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

const wss = new WebSocketServer({ server, maxPayload: 4 * 1024 * 1024 });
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
      checkAllVoted(room);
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
