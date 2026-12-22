'use strict';
/* Carré Drapeau : le serveur du jeu (Node.js).
   - Sert les pages : /admin (écran de l'animateur, ou télécommande avec ?tel=CODE) et / (téléphone des joueurs).
   - Tient les salles de jeu en mémoire et parle aux écrans par WebSocket (messages JSON { t: 'type', … }).
   - Deux jeux : « Qui veut gagner des millions » (mode « classique ») et « Le Grand Prix » (mode « course »).
   Plan du fichier : quiz et réglages, jokers, bonus de course, salles, état envoyé aux écrans, sauvegarde,
   déroulé (vote, question, correction, course), règles, trophées et récap, duel, messages, serveur web. */
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const QRCode = require('qrcode-terminal/vendor/QRCode');
const QRLevel = require('qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel');
const { loadQuizzes, customQuiz, shuffle, FLAG_DIR } = require('./quizzes');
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
const RULES_MS = 30000; // écran « Comment on joue ? » avant la première question
const DUEL_INTRO_MS = 7000; // présentation du duel final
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
// Les quiz « Spécial invités » n'existent que dans la salle de l'animateur qui les a créés
const getQuiz = (room, id) => (room.custom && room.custom.get(id)) || QUIZZES.get(id);
const hasQuiz = (room, id) => !!getQuiz(room, id);
const catalogueFor = (room) => [
  ...[...(room.custom || new Map()).values()].map(({ id, category, name, text, counts, ordered }) => ({ id, category, name, text, counts, ordered, custom: true })),
  ...catalogue,
];

const token = () => crypto.randomBytes(12).toString('hex');
const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
const randomOf = (list) => list[crypto.randomInt(list.length)];

/* ---------- Réglages d'une partie (accueil et menu Paramètres de l'animateur) ---------- */
const DEFAULTS = {
  mode: 'classique', themes: [FIRST_QUIZ], level: 1, count: 20, imageMode: 'progressif', jokers: true, jokerScope: 'partie',
  voteSeconds: 15, bonus: 'classique', countdown: false, autoNext: false, nextDelay: 8, suspense: 3, phoneSounds: true,
  rules: true, teams: false, duel: false, voteChoices: 4, noel: false,
};
const ALLOWED = {
  mode: ['classique', 'course'], level: [1, 2, 3], count: [5, 10, 15, 20, 25, 30, 40, 50], imageMode: ['progressif', 'direct'],
  jokers: [true, false], jokerScope: ['partie', 'question'], voteSeconds: [10, 15, 20, 30], bonus: ['classique', 'explosif', 'doux', 'aucun'],
  countdown: [true, false], autoNext: [true, false], nextDelay: [5, 8, 12, 20], suspense: [0, 3, 6], phoneSounds: [true, false],
  rules: [true, false], teams: [true, false], duel: [true, false], voteChoices: [2, 3, 4, 5, 6], noel: [true, false],
};
// Réglages qui ne changent qu'entre deux parties
const BETWEEN_GAMES = ['mode', 'themes', 'level', 'count', 'jokers', 'jokerScope', 'bonus', 'teams', 'duel'];
const isRace = (room) => room.settings.mode === 'course';
const bonusOn = (room) => isRace(room) && room.settings.bonus !== 'aucun';
const jokersOn = (room) => room.settings.jokers && !isRace(room) && !room.duel; // pas de jokers en course (il y a les bonus), ni en duel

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
// Course aux points : chaque haie est espacée de 1 000 points, une question rapporte jusqu'à 1 000 points
const HURDLE_PTS = 1000;
const RACE_MIN = 300; // une bonne réponse lente rapporte au moins 300 points
const cleared = (score, total) => Math.max(0, Math.min(total, Math.floor((score + HURDLE_PTS / 2) / HURDLE_PTS))); // haie k au point (k - ½) × 1 000
// Bonus : « self » pour soi, « attack » sur un cheval devant soi, « collective » sur plusieurs joueurs (façon Mario Kart)
const ITEMS = {
  carotte: { name: 'Carotte', icon: '🥕', text: '+300 points tout de suite.', kind: 'self' },
  cravache: { name: 'Cravache', icon: '🏇', text: 'Tes points de cette question sont doublés (jusqu’à 2 000).', kind: 'self' },
  trefle: { name: 'Trèfle à quatre feuilles', icon: '🍀', text: 'Même si tu te trompes, tu gagnes 500 points.', kind: 'self' },
  bouclier: { name: 'Bouclier', icon: '🛡️', text: 'Arrête la prochaine attaque lancée contre toi, même collective.', kind: 'self' },
  piege: { name: 'Haie piégée', icon: '🪵', text: 'Un cheval devant toi rate sa prochaine haie : il chute devant.', kind: 'attack' },
  banane: { name: 'Peau de banane', icon: '🍌', text: 'Un cheval devant toi perd 300 points.', kind: 'attack' },
  boulet: { name: 'Boulet', icon: '⛓️', text: 'Un cheval devant toi : ses points de cette question sont divisés par deux.', kind: 'attack' },
  demitour: { name: 'Demi-tour', icon: '🔄', text: 'Un cheval devant toi part à l’envers : ses points de cette question comptent en moins.', kind: 'attack' },
  pickpocket: { name: 'Pickpocket', icon: '👛', text: 'Prends 300 points à un cheval devant toi.', kind: 'attack' },
  eclair: { name: 'Éclair', icon: '⚡', text: 'Tous les autres joueurs : leurs points de cette question sont divisés par deux.', kind: 'collective' },
  carapace: { name: 'Carapace bleue', icon: '🐚', text: 'Le premier de la course perd 600 points et renverse sa prochaine haie.', kind: 'collective' },
  encre: { name: 'Encre', icon: '🐙', text: 'À la question suivante, les réponses des autres apparaissent 3 secondes plus tard.', kind: 'collective' },
  lourd: { name: 'Terrain lourd', icon: '🌧️', text: 'Tous les chevaux devant toi gagnent 30 % de points en moins à cette question.', kind: 'collective' },
};
const MAX_ITEMS = 1; // un seul bonus en poche (essai grandeur nature : il y en avait trop)
// Tirage par groupe (voir TIERS) : la tête n'a jamais d'attaque, les plus loin ont les bonus de rattrapage
const ITEM_TABLE = {
  tete: { bouclier: 3, cravache: 2, trefle: 2, carotte: 2 },
  milieu: { cravache: 3, trefle: 2, carotte: 2, bouclier: 2, banane: 2, boulet: 2, piege: 2, pickpocket: 1, lourd: 1 },
  queue: { cravache: 3, carotte: 3, piege: 3, banane: 2, boulet: 2, demitour: 2, pickpocket: 2, eclair: 2, carapace: 2, encre: 2, lourd: 2 },
  loin: { eclair: 3, carapace: 3, cravache: 3, carotte: 2, lourd: 2, pickpocket: 2, piege: 1 }, // très loin derrière : les bonus de rattrapage
};
// Bonus « explosifs » : plus de malus collectifs, et la tête de course en reçoit aussi
const ITEM_TABLE_X = {
  tete: { bouclier: 3, cravache: 2, banane: 1, encre: 1 },
  milieu: { cravache: 3, bouclier: 2, banane: 2, boulet: 2, piege: 2, pickpocket: 2, eclair: 2, encre: 2, lourd: 2, carapace: 1 },
  queue: { eclair: 4, carapace: 4, encre: 3, lourd: 3, demitour: 3, piege: 3, cravache: 2, carotte: 2, pickpocket: 2, boulet: 2 },
  loin: { eclair: 4, carapace: 4, lourd: 3, cravache: 3, demitour: 2, pickpocket: 2 },
};
// Bonus selon le rang, façon Mario Kart : plus on est loin du premier (en haies), plus on reçoit de bonus, et des plus puissants
const TIERS = [
  { id: 'tete', upTo: 0.5, chance: 0.05, chanceX: 0.2 },
  { id: 'milieu', upTo: 1.5, chance: 0.18, chanceX: 0.35 },
  { id: 'queue', upTo: 3, chance: 0.32, chanceX: 0.5 },
  { id: 'loin', upTo: Infinity, chance: 0.45, chanceX: 0.65 },
];
// Grandes haies : toutes les 5 haies, une rivière puis un mur, en alternance. Pour les franchir,
// il faut une bonne réponse, et rapide (moins de 8 secondes, sauf pour une question « juste nombre »).
const BIG_EVERY = 5;
const BIG_MS = 8000;
const bigHurdle = (k) => (k % BIG_EVERY === 0 ? ((k / BIG_EVERY) % 2 ? 'riviere' : 'mur') : null);
// Faute de précipitation : on franchit une haie avec une bonne réponse, mais trop lente
// (plus de 15 secondes, ou la plus lente de 3 bonnes réponses au moins) : le cheval accroche la barre et tombe.
const RUSH_MS = 15000;
const RUSH_MIN_RIGHT = 3;
const SERIES_FROM = 3; // série de bonnes réponses en course : à partir de la 3e d'affilée…
const SERIES_PTS = 200; // … +200 points à chaque bonne réponse
// Bonus « doux » : seulement les coups de pouce et le bouclier
const GENTLE = (id) => ITEMS[id].kind === 'self';
function drawItem(group, explosive, soft) {
  let table = Object.entries((explosive ? ITEM_TABLE_X : ITEM_TABLE)[group]).filter(([id]) => !soft || GENTLE(id));
  if (!table.length && soft) table = Object.entries(ITEM_TABLE[group]).filter(([id]) => GENTLE(id));
  if (!table.length) table = Object.entries(ITEM_TABLE.tete);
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

function createRoom(joinBase, code, key) {
  const room = {
    code: code || newCode(),
    key: key || token(),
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
    custom: new Map(), // quiz « Spécial invités » envoyés par l'animateur
    duel: null,
    trophies: null,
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
    send(p.ws, { t: 'closed', final: true });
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

const PLAYING = ['rules', 'duel', 'vote', 'voted', 'countdown', 'question', 'locked', 'reveal'];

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
  // Duel final terminé : le vainqueur du duel est premier, l'autre finaliste deuxième
  const d = room.duel && room.duel.winner ? room.duel : null;
  const duelRank = (p) => (!d ? 0 : p.id === d.winner ? 0 : d.ids.includes(p.id) ? 1 : 2);
  // Course : la position du cheval, ce sont ses points ; à égalité, le plus rapide à la dernière question passe devant
  const list = [...room.players.values()].sort((a, b) => duelRank(a) - duelRank(b) || b.score - a.score || (race ? speed(a, b) : 0) || a.joined - b.joined);
  let rank = 0;
  return list.map((p, i) => {
    const prev = list[i - 1];
    if (i === 0 || p.score !== prev.score || duelRank(p) !== duelRank(prev) || (race && speed(prev, p))) rank = i + 1;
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
  applyLook(room, p, m);
  pushAll(room);
}
function applyLook(room, p, m) {
  if (!m || typeof m !== 'object') return;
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
    theme: room.settings.themes.length === 1 ? getQuiz(room, room.settings.themes[0])?.name || '' : 'Thèmes au choix',
  };
  const now = room.pausedAt || Date.now();
  if (room.phase === 'reveal' && room.then) s.next = { left: Math.max(0, room.due - now), total: room.settings.nextDelay * 1000 };
  if (room.phase === 'rules') {
    const guide = bonusGuide(room);
    s.rules = room.rulesPage === 2
      ? { page: 2, pages: 2, left: Math.max(0, room.due - now), total: BONUS_RULES_MS, bonuses: guide }
      : { page: 1, pages: guide.length ? 2 : 1, left: Math.max(0, room.due - now), total: RULES_MS, items: rulesFor(room) };
  }
  if (room.duel) {
    const d = room.duel;
    const two = d.ids.map((id) => room.players.get(id)).filter(Boolean);
    s.duel = {
      ids: d.ids, round: d.round, wins: d.wins, last: d.last, winner: d.winner,
      players: two.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, look: p.look, score: p.score })),
    };
  }
  if (room.settings.teams) s.teams = teamRanking(room);
  if (room.phase === 'end' && room.trophies) s.trophies = room.trophies;
  if (room.phase === 'end' && room.recap) s.recap = room.recap;
  if ((room.phase === 'vote' || room.phase === 'voted') && room.vote) {
    const v = room.vote;
    s.vote = {
      options: v.options.map((id) => ({ id, name: getQuiz(room, id).name, category: getQuiz(room, id).category })),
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
      estimate: q.estimate ? { unit: q.estimate.unit } : null,
      // figé à la clôture des réponses ; négatif pendant le compte à rebours
      elapsed: room.phase === 'locked' || room.phase === 'reveal' ? room.lockElapsed : now - room.startedAt,
    };
    if (room.phase !== 'countdown') s.q.choices = q.choices;
    if (room.phase === 'reveal') {
      if (q.estimate) s.q.value = q.estimate.value;
      Object.assign(s.q, {
        answer: q.answer,
        anyRight: [...room.players.values()].some((p) => p.correct),
        title: q.reveal.title,
        details: q.reveal.details || '',
        flag: q.reveal.flag ? `/flag/${q.token}` : null,
      });
    }
  }
  if (isRace(room) || room.duel) s.events = room.events.slice(-8);
  s.faces = faceList(room);
  if (room.phase !== 'lobby') s.asked = Object.fromEntries([...room.asked].map(([id, set]) => [id, [...set]]));
  if (isRace(room) && room.phase !== 'lobby') s.field = [...room.players.values()].map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, look: p.look, pos: p.pos, from: room.phase === 'reveal' ? p.from : p.pos, score: p.score }));
  if (isRace(room) && room.phase === 'reveal') s.collective = room.collective || [];
  // Une grande haie à portée (moins de 1 000 points devant) : on prévient avant et pendant la question
  if (isRace(room) && ['vote', 'voted', 'countdown', 'question', 'locked'].includes(room.phase)) {
    const near = [...room.players.values()].map((p) => ({ p, k: cleared(p.score, room.total) + 1 }))
      .filter(({ p, k }) => k <= room.total && bigHurdle(k) && (k - 0.5) * HURDLE_PTS - p.score <= HURDLE_PTS);
    if (near.length) s.bigNear = { type: bigHurdle(near[0].k), names: near.map(({ p }) => p.name), ids: near.map(({ p }) => p.id), seconds: BIG_MS / 1000 };
  }
  s.drawnTaken = Object.fromEntries([...room.players.values()].filter((p) => p.look && DRAWN_IDS.has(p.look.face)).map((p) => [p.look.face, p.id]));
  s.horseNames = [...room.players.values()].map((p) => p.look && p.look.horse);
  if (isRace(room) && room.phase === 'end') {
    s.photoFinish = room.photoFinish || null;
    s.photo = room.photo || null;
  }
  return s;
}

/* ---------- Équipes (par table, par famille…) : la moyenne de l'équipe, pour que les petites équipes aient leur chance ---------- */
const teamKey = (name) => String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
function teamRanking(room) {
  const teams = new Map();
  for (const p of room.players.values()) {
    const k = teamKey(p.team);
    if (!k) continue;
    if (!teams.has(k)) teams.set(k, { name: p.team, members: [] });
    teams.get(k).members.push(p);
  }
  const list = [...teams.values()].map((t) => {
    const sum = t.members.reduce((a, p) => a + p.score, 0); // course comme « millions » : les points
    const value = Math.round((sum / t.members.length) * 10) / 10;
    return { name: t.name, size: t.members.length, value, ids: t.members.map((p) => p.id), names: t.members.map((p) => p.name) };
  }).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'fr'));
  let rank = 0;
  list.forEach((t, i) => { if (i === 0 || t.value !== list[i - 1].value) rank = i + 1; t.rank = rank; });
  return list;
}
const cleanTeam = (v) => [...String(v || '').replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, 18).join('');

/* ---------- Sauvegarde de la partie sur le PC de l'animateur, pour la reprendre si le serveur redémarre ---------- */
function snapshot(room) {
  return {
    v: 1, at: Date.now(), code: room.code, key: room.key, settings: room.settings,
    phase: room.phase, index: room.index, total: room.total, history: room.history,
    asked: Object.fromEntries([...room.asked].map(([id, set]) => [id, [...set]])),
    finished: room.finished, photoFinish: room.photoFinish, duel: room.duel, trophies: room.trophies,
    players: [...room.players.values()].map((p) => ({
      id: p.id, secret: p.secret, name: p.name, avatar: p.avatar, look: p.look, joined: p.joined, team: p.team || '',
      score: p.score, streak: p.streak, used: p.used, pos: p.pos, items: p.items, shield: p.shield, trap: p.trap, stats: p.stats,
    })),
  };
}
function saveSnapshot(room) {
  send(room.host, { t: 'snapshot', data: snapshot(room) });
}
const num = (v, min, max, fallback = 0) => (Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback);
function restoreRoom(ws, m) {
  const d = m.restore;
  const code = String(m.code || '');
  if (!d || typeof d !== 'object' || d.v !== 1 || d.code !== code || d.key !== m.key || !/^[A-Z]{4}$/.test(code) || rooms.has(code)) return null;
  if (typeof d.key !== 'string' || !/^[a-f0-9]{24}$/.test(d.key) || !Array.isArray(d.players)) return null;
  const room = createRoom(ws.joinBase, code, d.key);
  const st = d.settings && typeof d.settings === 'object' ? d.settings : {};
  for (const key of Object.keys(DEFAULTS)) {
    if (key === 'themes') room.settings.themes = Array.isArray(st.themes) ? st.themes.filter((id) => typeof id === 'string').slice(0, 100) : room.settings.themes;
    else if (key in st) room.settings[key] = pick(st[key], ALLOWED[key], DEFAULTS[key]);
  }
  for (const x of d.players.slice(0, MAX_PLAYERS)) {
    if (!x || typeof x.id !== 'string' || typeof x.secret !== 'string' || !/^[a-f0-9]{24}$/.test(x.id) || !/^[a-f0-9]{24}$/.test(x.secret)) continue;
    const p = {
      id: x.id, secret: x.secret, name: [...String(x.name || 'Joueur')].slice(0, 16).join(''), avatar: pick(x.avatar, AVATARS, AVATARS[0]),
      ws: null, joined: num(x.joined, 0, Date.now() + 1e9, Date.now()), team: cleanTeam(x.team), ...freshGame(), ...freshAnswer(),
    };
    p.look = defaultLook(room, p);
    applyLook(room, p, x.look);
    // Les visages reviennent juste après, envoyés par le PC de l'animateur
    if (x.look && typeof x.look.face === 'string' && /^(d:)?[a-z0-9-]{1,24}$/.test(x.look.face)) p.look.face = x.look.face;
    p.score = num(x.score, -1e9, 1e9);
    p.streak = num(x.streak, 0, 1000);
    p.pos = num(x.pos, 0, 1000);
    p.used = x.used && typeof x.used === 'object' ? { fifty: !!x.used.fifty, public: !!x.used.public } : {};
    p.items = Array.isArray(x.items) ? x.items.filter((id) => ITEMS[id]).slice(0, MAX_ITEMS) : [];
    p.shield = !!x.shield;
    p.trap = !!x.trap;
    if (x.stats && typeof x.stats === 'object') for (const k of Object.keys(p.stats)) p.stats[k] = num(x.stats[k], 0, 1e6);
    room.players.set(p.id, p);
  }
  room.total = num(d.total, 0, 1000);
  room.index = num(d.index, -1, 10000, -1);
  room.history = Array.isArray(d.history) ? d.history.filter((h) => typeof h === 'string').slice(-2000) : [];
  if (d.asked && typeof d.asked === 'object') {
    for (const [id, keys] of Object.entries(d.asked)) if (Array.isArray(keys)) room.asked.set(id, new Set(keys.filter((k) => typeof k === 'number' || typeof k === 'string')));
  }
  room.finished = !!d.finished;
  room.photoFinish = d.photoFinish && typeof d.photoFinish === 'object' ? { winner: String(d.photoFinish.winner || ''), others: (d.photoFinish.others || []).map(String) } : null;
  const ids = [...room.players.keys()];
  if (d.duel && Array.isArray(d.duel.ids) && d.duel.ids.every((id) => ids.includes(id)) && d.duel.ids.length === 2) {
    room.duel = { ids: d.duel.ids, wins: (d.duel.wins || [0, 0]).map((n) => num(n, 0, 10)), round: num(d.duel.round, 0, 10), winner: ids.includes(d.duel.winner) ? d.duel.winner : null, last: null };
  }
  room.past = readHistory(room, m.history);
  if (d.phase === 'lobby' || !room.players.size) room.phase = 'lobby';
  else if (d.phase === 'end') {
    room.phase = 'end';
    room.trophies = trophies(room);
  } else {
    room.phase = 'restored';
    room.restoredFrom = { index: d.phase === 'reveal' ? room.index : room.index - 1, total: room.total }; // dernière question terminée
  }
  return room;
}

/* ---------- Envoi de l'état : à l'animateur (et à sa télécommande), puis à chaque téléphone ---------- */
function pushHost(room) {
  if (!room.host) return;
  const s = baseState(room);
  s.joinUrl = `${room.joinBase}/?c=${room.code}`;
  if (room.phase === 'lobby' || room.phase === 'end') Object.assign(s, { catalogue: catalogueFor(room), problems: QUIZ_PROBLEMS });
  if (room.phase === 'restored') s.restored = room.restoredFrom;
  s.players = ranking(room).map(({ p, rank }) => ({
    id: p.id, name: p.name, avatar: p.avatar, score: p.score, rank,
    online: !!p.ws, answered: p.answer !== null, gain: p.gain, correct: p.correct, move: p.move, jokers: usedHere(p),
    team: p.team || '', guess: room.phase === 'reveal' && p.answer !== null && room.questions[room.index]?.estimate ? p.answer : null,
    look: p.look, pos: p.pos, from: p.from, fallAt: p.fallAt, fallCause: p.fallCause, jump: p.jump, items: p.items, fx: Object.keys(p.fx), fastest: p.fastest, shield: p.shield, ink: !!p.ink,
    choosing: room.phase === 'question' && p.answer !== null && p.items.length > 0 && !p.bonusDone, series: p.series,
  }));
  s.remotes = room.remotes ? room.remotes.size : 0;
  if (room.phase === 'reveal' && !s.q.estimate) {
    s.q.votes = [0, 1, 2, 3].map((i) => [...room.players.values()].filter((p) => p.answer === i).length);
  }
  if (room.phase === 'reveal' && s.q.estimate) s.q.votes = [0, 0, 0, 0];
  if (s.vote) s.vote.votes = room.vote.options.map((_, i) => [...room.vote.ballots.values()].filter((b) => b === i).length);
  send(room.host, s);
  if (!room.remotes || !room.remotes.size) return;
  // Télécommande (téléphone de l'animateur) : la bonne réponse en avant-première, pour lui seul
  const q = room.questions[room.index];
  if (q && ['countdown', 'question', 'locked'].includes(room.phase)) {
    s.cheat = q.estimate ? { value: q.estimate.value, unit: q.estimate.unit || '' } : { answer: q.answer, text: q.choices[q.answer], title: q.reveal.title };
  }
  for (const r of room.remotes) send(r, s);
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
    rank, answer: p.answer, jokers: jokerState(room, p), look: p.look, pos: p.pos, id: p.id, team: p.team || '',
    spectator: !inDuel(room, p),
  };
  if (s.vote && room.vote.ballots.has(p.id)) s.me.ballot = room.vote.ballots.get(p.id);
  // Course : son bonus, les cibles possibles (les chevaux devant), ce qu'on lui a lancé
  if (bonusOn(room)) {
    s.me.items = p.items.map((id, k) => ({ ...itemInfo(id), k }));
    s.me.active = [...Object.keys(p.fx).filter((id) => ITEMS[id] && ITEMS[id].kind === 'self'), ...(p.shield ? ['bouclier'] : [])].map(itemInfo);
    s.me.shield = p.shield;
    s.me.ink = room.phase === 'question' || room.phase === 'countdown' ? p.ink : null;
    s.me.inkLeft = s.me.ink ? Math.max(0, INK_MS - (Date.now() - room.startedAt)) : 0;
    s.me.newItems = room.phase === 'reveal' ? p.newItems.map(itemInfo) : [];
    s.me.hits = p.hits;
    s.me.sent = p.sent;
    s.me.hurry = room.phase === 'question' && !!room.bonusWait;
    if (p.items.some((id) => ITEMS[id].kind === 'attack')) {
      s.me.targets = list.filter((r) => r.p !== p && r.p.score >= p.score).map((r) => ({ id: r.p.id, name: r.p.name, avatar: r.p.avatar, look: r.p.look, pos: r.p.pos, score: r.p.score }));
    }
  }
  // Juste ou faux ? Secret jusqu'à la correction.
  if (room.phase === 'reveal') Object.assign(s.me, { closest: p.closest, gain: p.gain, correct: p.correct, jump: p.jump, from: p.from, fallAt: p.fallAt, fallCause: p.fallCause, fastest: p.fastest, fx: Object.keys(p.fx), series: p.series, catchUp: p.catchUp });
  if (room.phase === 'end') s.me.recap = myRecap(p);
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
  answer: null, at: 0, base: 0, gain: 0, correct: false, closest: false, jk: {}, jump: '', adv: 0, fx: {}, hits: [], sent: [], newItems: [], bonusDone: false, fastest: false,
  from: 0, fallAt: 0, fallCause: '', ink: null, effects: [], series: 0, catchUp: false,
});
// Statistiques de la soirée (trophées et récap) ; fastMs = 0 : pas encore de bonne réponse
const freshStats = () => ({ noel: 0, fast: 0, attacks: 0, falls: 0, misses: 0, rights: 0, bestStreak: 0, worst: 0, hits: 0, grazes: 0, answered: 0, fastMs: 0 });
const freshGame = () => ({ score: 0, streak: 0, move: 0, used: {}, pos: 0, items: [], shield: false, trap: false, rushSafe: false, stats: freshStats() });

// Nombre de questions encore disponibles dans un quiz, pour ce niveau, sans répéter
const remaining = (room, id) => getQuiz(room, id).size - (room.asked.get(id)?.size || 0);

function startGame(room) {
  const themes = room.settings.themes.filter((id) => hasQuiz(room, id));
  if (!themes.length) return;
  forgetQuestions(room);
  const available = themes.reduce((a, id) => a + getQuiz(room, id).size, 0);
  Object.assign(room, {
    questions: [], asked: new Map(), history: [], vote: null, events: [], index: -1,
    total: isRace(room) ? room.settings.count : Math.min(room.settings.count, available),
    finished: false, photoFinish: null, photo: null, duel: null, trophies: null, recap: null, log: [], fastest: null,
  });
  for (const p of room.players.values()) Object.assign(p, freshGame(), freshAnswer());
  if (!room.settings.rules) return nextQuestion(room);
  // « Comment on joue ? » : les règles essentielles, 30 secondes (l'animateur peut passer)
  room.phase = 'rules';
  room.rulesPage = 1;
  schedule(room, RULES_MS, () => rulesNext(room));
  pushAll(room);
}

// Deuxième écran du mode d'emploi (course avec bonus) : chaque bonus expliqué
const BONUS_RULES_MS = 45000;
const bonusGuide = (room) => (bonusOn(room) ? Object.entries(ITEMS)
  .filter(([id]) => room.settings.bonus !== 'doux' || GENTLE(id))
  .map(([id, it]) => ({ id, icon: it.icon, name: it.name, text: it.text, kind: it.kind })) : []);
function rulesNext(room) {
  if (room.phase !== 'rules') return;
  if (room.rulesPage === 1 && bonusGuide(room).length) {
    room.rulesPage = 2;
    schedule(room, BONUS_RULES_MS, () => rulesNext(room));
    return pushAll(room);
  }
  nextQuestion(room);
}

function nextQuestion(room) {
  unschedule(room);
  // Course terminée : on garde les réponses de la dernière question, qui départagent les ex aequo (photo finish)
  if (isRace(room) && room.finished) return endGame(room);
  if (room.duel && room.duel.winner) return endGame(room);
  room.pausedAt = 0;
  room.vote = null;
  room.events = [];
  room.collective = [];
  for (const p of room.players.values()) Object.assign(p, freshAnswer());
  room.index++;
  const themes = room.settings.themes.filter((id) => hasQuiz(room, id) && remaining(room, id) > 0);
  // Option Noël au Grand Prix : le thème Noël est proposé au vote à chaque question, même s'il n'a pas été choisi
  const noel = noelVote(room);
  if (noel && !themes.includes(NOEL_QUIZ)) themes.push(NOEL_QUIZ);
  // Duel final : une question tirée au hasard parmi les thèmes, sans vote
  if (room.duel) return themes.length ? ask(room, randomOf(themes)) : endGame(room);
  // La course continue tant qu'aucun cheval n'a franchi toutes les haies (avec une limite de sécurité)
  const over = isRace(room) ? room.finished || room.index >= room.total * 4 : room.index >= room.total;
  if (over || !themes.length) {
    if (!isRace(room) && room.settings.duel && room.players.size >= 3 && themes.length) return startDuel(room);
    return endGame(room);
  }
  if (themes.length === 1) return ask(room, themes[0]);
  startVote(room, themes, noel);
}

/* ---------- Vote du thème de la question suivante ---------- */
const NOEL_QUIZ = 'noel'; // quiz/noel.json
const noelVote = (room) => isRace(room) && room.settings.noel && !room.duel && hasQuiz(room, NOEL_QUIZ) && remaining(room, NOEL_QUIZ) > 0;
function startVote(room, themes, noel = false) {
  // Les thèmes des deux dernières questions ne sont pas proposés (s'il en reste assez)
  const recent = room.history.slice(-2);
  let pool = themes.filter((id) => !recent.includes(id));
  if (pool.length < 2) pool = themes.filter((id) => id !== room.history[room.history.length - 1]);
  if (pool.length < 2) pool = themes;
  const size = room.settings.voteChoices; // réglable dans les Paramètres (2 à 6 thèmes proposés)
  let options = shuffle(pool).slice(0, size);
  // Option Noël : le thème Noël est toujours dans les choix (à la place d'un autre s'il le faut)
  if (noel && !options.includes(NOEL_QUIZ)) options = shuffle([...options.slice(0, size - 1), NOEL_QUIZ]);
  room.vote = { options, ballots: new Map(), winner: null };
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
  const quiz = getQuiz(room, themeId);
  const { level, imageMode } = room.settings;
  if (!room.asked.has(themeId)) room.asked.set(themeId, new Set());
  const [built] = quiz.build(level, 1, room.asked.get(themeId), room.past && room.past.get(themeId));
  if (!built) return endGame(room);
  room.asked.get(themeId).add(built.key);
  room.history.push(themeId);
  const tiles = built.image && built.image.guess && imageMode === 'progressif';
  const grid = GRIDS[level];
  const q = {
    ...built,
    quizName: quiz.name,
    themeId,
    token: token(),
    cols: tiles ? grid.cols : 0,
    rows: tiles ? grid.rows : 0,
    order: tiles ? shuffle([...Array(grid.cols * grid.rows).keys()]) : [],
    revealMs: grid.revealMs,
  };
  room.questions[room.index] = q;
  questionTokens.set(q.token, q);
  room.vote = null;
  // Encre lancée à la question précédente : les réponses de ces joueurs apparaissent 3 s plus tard
  const ink = room.inkNext;
  room.inkNext = null;
  for (const p of room.players.values()) p.ink = ink && ink.ids.includes(p.id) ? ink.from : null;
  saveSnapshot(room);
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
  const q = room.questions[room.index];
  // Estimation : le tiers des joueurs le plus proche de la bonne valeur a « juste » (au moins un joueur, ex aequo compris)
  if (q.estimate) {
    const guessed = [...room.players.values()].filter((p) => p.answer !== null);
    const dist = (p) => Math.abs(p.answer - q.estimate.value);
    guessed.sort((a, b) => dist(a) - dist(b) || a.at - b.at);
    const keep = Math.max(1, Math.ceil(guessed.length / 3));
    const limit = guessed.length ? dist(guessed[keep - 1]) : 0;
    guessed.forEach((p, i) => {
      p.correct = dist(p) <= limit;
      p.closest = i === 0;
      p.base = p.correct ? (dist(p) === dist(guessed[0]) ? 1000 : 700) : 0;
    });
  }
  // Journal de la soirée (récap de fin) : réussite de chaque question, réponse juste la plus rapide
  const takers = [...room.players.values()].filter((p) => p.answer !== null);
  if (!room.log) room.log = []; // partie reprise après un redémarrage du serveur
  room.log.push({ title: q.reveal.title, quiz: q.quizName, rights: takers.filter((p) => p.correct).length, answered: takers.length });
  for (const p of takers) {
    p.stats.answered++;
    if (p.correct && !q.estimate) {
      p.stats.fastMs = p.stats.fastMs ? Math.min(p.stats.fastMs, p.at) : p.at;
      if (!room.fastest || p.at < room.fastest.ms) room.fastest = { name: p.name, id: p.id, ms: p.at, title: q.reveal.title };
    }
    if (isRace(room) && !p.correct) p.stats.grazes++;
    if (p.correct && q.themeId === NOEL_QUIZ) p.stats.noel++;
  }
  if (room.duel) return revealDuel(room, q);
  const all = [...room.players.values()];
  // (estimation : le plus proche plutôt que le plus rapide)
  const speedOrder = (a, b) => (q.estimate ? Math.abs(a.answer - q.estimate.value) - Math.abs(b.answer - q.estimate.value) : 0) || a.at - b.at;
  // Pour les trophées de fin de soirée : le plus rapide à répondre juste (dans les deux jeux)
  const quickest = all.filter((p) => p.correct).sort(speedOrder)[0];
  if (quickest) {
    quickest.stats.fast++;
    if (race) quickest.fastest = true;
  }
  if (race) {
    raceMoves(room, all);
  } else {
    for (const p of all) {
      if (p.correct) {
        p.streak++;
        const bonus = Math.min(p.streak - 1, 3) * 50; // série de bonnes réponses : +50, +100, puis +150
        // Chaque joker utilisé sur la question divise les points par deux
        p.gain = Math.round((p.base + bonus) / 2 ** usedHere(p).length);
      } else {
        p.streak = 0;
        p.gain = 0;
      }
      p.score += p.gain;
    }
  }
  for (const p of all) {
    const st = p.stats;
    if (p.correct) st.rights++;
    else if (p.answer !== null) st.misses++;
    st.bestStreak = Math.max(st.bestStreak, p.streak);
    if (race && p.jump === 'faute') st.falls++;
  }
  // Places gagnées ou perdues (sans objet à la première question, où tout le monde part de zéro)
  const list = ranking(room);
  list.forEach(({ p, rank }) => {
    p.move = room.index ? before.get(p) - rank : 0;
    if (room.index >= 2) p.stats.worst = Math.max(p.stats.worst, rank); // pour la « plus belle remontée »
  });
  if (race && list.some(({ p }) => p.score >= room.total * HURDLE_PTS)) {
    room.finished = true;
    // Plusieurs chevaux franchissent la ligne ensemble : le plus de points l'emporte
    const arrived = list.filter(({ p }) => p.score >= room.total * HURDLE_PTS);
    if (arrived.length > 1) room.photoFinish = { winner: arrived[0].p.name, others: arrived.slice(1).map(({ p }) => p.name) };
  }
  if (bonusOn(room) && !room.finished) giveItems(room, list);
  saveSnapshot(room);
  // Question suivante : au clic de l'animateur, ou toute seule si l'enchaînement automatique est activé
  if (room.settings.autoNext) schedule(room, room.settings.nextDelay * 1000, () => nextQuestion(room));
  else unschedule(room);
  pushAll(room);
}

/* Course : les points de la question, les bonus, puis le mouvement du cheval (saut, chute, recul) */
function raceMoves(room, all) {
  const finish = room.total * HURDLE_PTS;
  const q = room.questions[room.index];
  const estimate = !!(q && q.estimate);
  // Le plus lent des joueurs qui ont juste (s'ils sont au moins 3), pour la faute de précipitation
  const right = all.filter((p) => p.correct && p.answer !== null).sort((a, b) => b.at - a.at);
  const slowest = !estimate && right.length >= RUSH_MIN_RIGHT && right[0].at > right[1].at ? right[0] : null;
  const gains = new Map();
  for (const p of all) {
    if (p.correct) p.streak++;
    else p.streak = 0;
    let base = p.correct ? p.base : 0;
    const fx = p.fx;
    if (!p.correct && fx.trefle) base = 500;
    if (fx.cravache) base *= 2;
    if (fx.boulet) base /= 2;
    if (fx.eclair) base /= 2;
    if (fx.lourd) base *= 0.7;
    let gain = Math.round(base);
    if (fx.demitour) gain = -Math.max(gain, RACE_MIN);
    if (fx.carotte) gain += 300;
    if (fx.banane) gain -= 300;
    if (fx.carapace) gain -= 600;
    // Série : à partir de la 3e bonne réponse d'affilée, +200 points
    if (p.correct && p.streak >= SERIES_FROM) {
      gain += SERIES_PTS;
      p.series = p.streak;
      room.events.push(`🔥 ${p.name} : ${p.streak} bonnes réponses d’affilée, +${SERIES_PTS} points`);
    }
    gains.set(p, gain);
  }
  // Pickpocket : 300 points passent de la victime au voleur
  for (const p of all) {
    if (!p.fx.pickpocket) continue;
    const thief = all.find((o) => o.name === p.fx.pickpocket);
    const take = Math.min(300, Math.max(0, p.score + gains.get(p)));
    gains.set(p, gains.get(p) - take);
    if (thief) gains.set(thief, gains.get(thief) + take);
  }
  for (const p of all) {
    const from = p.score;
    let to = Math.max(0, from + gains.get(p));
    p.from = from / HURDLE_PTS;
    p.jump = to > from ? 'course' : to < from ? (p.fx.demitour ? 'demi' : 'recul') : 'reste';
    if (to > from) {
      // Les haies franchies : le cheval saute. Il chute devant une haie (sans reculer) sur une haie piégée
      // ou la carapace bleue d'un adversaire, sur une faute de précipitation, ou sur une grande haie mal abordée.
      const first = cleared(from, room.total) + 1;
      const last = cleared(to, room.total);
      if (first <= last) p.jump = 'saut';
      // (un cheval qui vient de chuter par précipitation repart tranquille : pas deux fois de suite)
      const rushed = p.correct && !estimate && !p.rushSafe && (p.at > RUSH_MS || p === slowest);
      for (let k = first; k <= last; k++) {
        const big = bigHurdle(k);
        let cause = '';
        if (k === first && p.trap) cause = 'piege';
        else if (big && !(p.correct && (estimate || p.at < BIG_MS))) cause = big;
        else if (k === first && rushed) cause = big || 'precipitation';
        if (!cause) continue;
        if (k === first && rushed && !p.trap) p.rushSafe = true;
        to = Math.max(from, (k - 0.5) * HURDLE_PTS - 100);
        p.jump = 'faute';
        p.fallAt = k;
        p.fallCause = cause;
        if (cause === 'piege') p.trap = false;
        const hurry = p.rushSafe && k === first && rushed ? 'se précipite et ' : '';
        room.events.push({
          piege: `🪵 ${p.name} tombe dans la haie piégée n° ${k} !`,
          precipitation: `💨 ${p.name} se précipite et accroche la haie n° ${k} !`,
          riviere: `🌊 ${p.name} ${hurry}tombe dans la rivière !`,
          mur: `🧱 ${p.name} ${hurry}bute contre le mur !`,
        }[cause]);
        break;
      }
      if (p.jump === 'saut') p.rushSafe = false; // une haie franchie : la précipitation peut de nouveau le faire tomber
    }
    p.gain = to - from;
    p.score = to;
    p.pos = Math.min(to, finish + 300) / HURDLE_PTS;
  }
}

// Distribution des bonus, selon la place : la tête en reçoit peu (et jamais d'attaque), la queue beaucoup
function giveItems(room, list) {
  if (list.length < 2) return;
  const lead = list[0].p.score;
  const explosive = room.settings.bonus === 'explosif';
  list.forEach(({ p }) => {
    if (p.items.length >= MAX_ITEMS) return;
    const gap = (lead - p.score) / HURDLE_PTS; // retard sur le premier, en haies
    const tier = TIERS.find((t) => gap < t.upTo);
    if (Math.random() > (explosive ? tier.chanceX : tier.chance)) return;
    const id = drawItem(tier.id, explosive, room.settings.bonus === 'doux');
    p.items.push(id);
    p.newItems = [id];
    p.catchUp = tier.id === 'loin';
  });
}

// Une attaque sur un joueur : son bouclier l'arrête, sinon elle porte
function strike(room, from, target, id) {
  const item = ITEMS[id];
  if (target.shield) {
    target.shield = false;
    target.hits.push({ icon: item.icon, name: item.name, from: from.name, blocked: true });
    room.events.push(`🛡️ Le bouclier de ${target.name} arrête ${item.name.toLowerCase()} de ${from.name}`);
    return false;
  }
  target.fx[id] = from.name;
  target.stats.hits++;
  if (id === 'piege' || id === 'carapace') target.trap = true;
  target.hits.push({ icon: item.icon, name: item.name, from: from.name, blocked: false });
  return true;
}

function useItem(room, p, k, targetId) {
  if (!bonusOn(room) || room.phase !== 'question' || room.pausedAt) return;
  const id = p.items[k];
  if (!id) return;
  const item = ITEMS[id];
  const others = [...room.players.values()].filter((o) => o !== p);
  if (item.kind === 'attack') {
    // On ne vise qu'un cheval devant soi ou à égalité
    const target = room.players.get(targetId);
    if (!target || target === p || target.score < p.score || target.fx[id]) return;
    strike(room, p, target, id);
    room.events.push(`${item.icon} ${p.name} lance ${item.name.toLowerCase()} sur ${target.name}`);
    p.sent.push({ icon: item.icon, name: item.name, to: target.name });
    p.stats.attacks++;
  } else if (item.kind === 'collective') {
    let hit = [];
    if (id === 'eclair') hit = others;
    if (id === 'lourd') hit = others.filter((o) => o.score > p.score);
    if (id === 'carapace') {
      const leader = ranking(room).map((r) => r.p).find((o) => o !== p);
      hit = leader ? [leader] : [];
    }
    if (id === 'encre') {
      // L'encre agit à la question suivante (les boucliers l'arrêtent tout de suite)
      const ids = others.filter((o) => {
        if (!o.shield) return true;
        o.shield = false;
        o.hits.push({ icon: item.icon, name: item.name, from: p.name, blocked: true });
        return false;
      }).map((o) => o.id);
      room.inkNext = { from: p.name, ids: [...new Set([...(room.inkNext ? room.inkNext.ids : []), ...ids])] };
      hit = [];
    }
    if (id !== 'encre' && !hit.length) return; // personne à toucher : il garde son bonus
    hit.forEach((o) => strike(room, p, o, id));
    room.events.push(`${item.icon} ${p.name} déclenche ${item.name.toLowerCase()} !`);
    room.collective = [...(room.collective || []), id];
    p.sent.push({ icon: item.icon, name: item.name, to: id === 'carapace' ? hit[0].name : id === 'lourd' ? 'les chevaux devant' : 'tous les autres' });
    p.stats.attacks++;
  } else {
    if (id === 'bouclier') {
      if (p.shield) return;
      p.shield = true;
    } else {
      if (p.fx[id]) return; // le même bonus ne sert qu'une fois par question ; des bonus différents se cumulent
      p.fx[id] = true;
    }
    room.events.push(`${item.icon} ${p.name} utilise ${item.name.toLowerCase()}`);
  }
  p.items.splice(k, 1);
  pushAll(room);
  checkAllAnswered(room); // plus de bonus en poche : inutile de l'attendre
}


// Questions posées lors des parties précédentes, gardées sur le PC de l'animateur : { quiz: [clés, de la plus ancienne à la plus récente] }
function readHistory(room, h) {
  const past = new Map();
  if (!h || typeof h !== 'object') return past;
  for (const [id, keys] of Object.entries(h).slice(0, 300)) {
    if (!Array.isArray(keys)) continue;
    const list = keys.slice(-1000).filter((k) => (typeof k === 'number' && Number.isFinite(k)) || (typeof k === 'string' && k.length <= 40));
    past.set(id, new Map(list.map((k, i) => [k, i])));
  }
  return past;
}

function endGame(room) {
  unschedule(room);
  room.pausedAt = 0;
  room.vote = null;
  room.phase = 'end';
  room.trophies = trophies(room);
  room.recap = recap(room);
  room.photo = isRace(room) ? photoFinish(room) : null;
  saveSnapshot(room);
  pushAll(room);
}

/* ---------- « Comment on joue ? » : trois ou quatre règles essentielles, selon les réglages ---------- */
function rulesFor(room) {
  const st = room.settings;
  const themes = st.themes.map((id) => getQuiz(room, id)).filter(Boolean);
  const out = [];
  if (isRace(room)) {
    out.push(['📱', 'Réponds sur ton téléphone. Une bonne réponse rapporte de 300 à 1 000 points : plus tu es rapide, plus tu en gagnes.']);
    out.push(['🏇', 'Ton cheval avance avec tes points : une haie tous les 1 000 points. Une mauvaise réponse ? Il s’arrête pour brouter…']);
    out.push(['🏁', `Le premier qui passe la ligne d’arrivée, après ${room.total} haies (${(room.total * HURDLE_PTS).toLocaleString('fr-FR')} points), gagne la course.`]);
    out.push(['💨', `Attention à la précipitation : franchir une haie avec la plus lente des bonnes réponses (ou après ${RUSH_MS / 1000} s), c’est accrocher la barre et tomber.`]);
    out.push(['🌊', `Toutes les ${BIG_EVERY} haies, une grande haie (la rivière, puis le mur) : pour la franchir, il faut une bonne réponse en moins de ${BIG_MS / 1000} secondes.`]);
    out.push(['🔥', `Série : à partir de ${SERIES_FROM} bonnes réponses d’affilée, chaque bonne réponse rapporte ${SERIES_PTS} points de plus.`]);
    if (st.bonus === 'doux') out.push(['🎁', 'Plus tu es loin du premier, plus tu reçois de bonus (carotte, cravache, trèfle, bouclier) : on les choisit juste après avoir répondu.']);
    else if (st.bonus !== 'aucun') out.push(['🎁', 'Plus tu es loin du premier, plus tu reçois de bonus, et des plus puissants (comme dans Mario Kart). On les choisit juste après avoir répondu. Le bouclier protège de tout !']);
  } else {
    out.push(['📱', 'Réponds sur ton téléphone en touchant A, B, C ou D. Une seule réponse, pas de retour en arrière.']);
    out.push(['⚡', 'Une bonne réponse rapporte de 500 à 1 000 points : plus tu es rapide, plus tu gagnes. Les séries rapportent un bonus.']);
    if (st.jokers) out.push(['🃏', `Jokers 50:50 et vote du public, ${st.jokerScope === 'partie' ? 'une fois par partie' : 'à chaque question'} : chacun divise les points de la question par deux.`]);
    if (st.duel && room.players.size >= 3) out.push(['⚔️', 'À la fin, les deux premiers s’affrontent en duel, en trois manches : le vainqueur du duel gagne la partie.']);
  }
  if (themes.some((q) => q.list && q.list.some((x) => x.estimate))) out.push(['🔢', 'Questions « juste nombre » : écris un nombre, le tiers le plus proche a juste.']);
  if (noelVote(room)) out.push(['🎄', 'Avant chaque question, votez pour le thème : « Noël » est toujours proposé !']);
  else if (themes.length > 1) out.push(['🗳️', 'Avant chaque question, votez pour le thème : celui qui a le plus de voix l’emporte.']);
  if (st.teams) out.push(['👨‍👩‍👧', 'Par équipes : chaque équipe est classée à la moyenne de ses joueurs, les petites équipes ont donc leur chance.']);
  return out.map(([icon, text]) => ({ icon, text }));
}

/* ---------- Trophées de fin de soirée ---------- */
function trophies(room) {
  const list = ranking(room);
  const race = isRace(room);
  const out = [];
  const best = (value, min, icon, title, detail) => {
    const top = Math.max(...list.map(({ p }) => value(p)));
    if (!(top >= min)) return;
    const who = list.filter(({ p }) => value(p) === top).map(({ p }) => p);
    if (who.length > 3) return; // trop d'ex aequo : pas de trophée
    out.push({ icon, title, ids: who.map((p) => p.id), names: who.map((p) => p.name), detail: detail(top) });
  };
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  // Option Noël : les mêmes trophées, rebaptisés pour les fêtes, et un trophée de plus pour le roi du thème « Noël »
  const N = room.settings.noel;
  const T = (normal, noel) => (N ? noel : normal);
  best((p) => p.stats.fast, 2, ...T(['⚡', 'L’éclair'], ['🦌', 'Le renne fusée']), (n) => `le plus rapide à répondre juste ${plural(n, 'fois', 'fois')}`);
  best((p) => p.stats.bestStreak, 3, ...T(['🎯', 'Sans faute'], ['⭐', 'L’étoile du sapin']), (n) => `${n} bonnes réponses d’affilée`);
  if (N) best((p) => p.stats.noel, 2, '🎄', 'Le roi de Noël', (n) => plural(n, 'bonne réponse', 'bonnes réponses') + ' sur Noël');
  if (bonusOn(room)) best((p) => p.stats.attacks, 1, ...T(['💣', 'Roi des attaques'], ['❄️', 'Boules de neige']), (n) => plural(n, 'attaque lancée', 'attaques lancées'));
  if (race) best((p) => p.stats.falls, 2, ...T(['🤕', 'Le cascadeur'], ['⛸️', 'Roi de la glissade']), (n) => plural(n, 'chute', 'chutes'));
  else best((p) => p.stats.misses, 3, ...T(['🍀', 'Pas de chance'], ['🪨', 'Du charbon !']), (n) => plural(n, 'réponse fausse', 'réponses fausses'));
  if (bonusOn(room)) best((p) => p.stats.hits, 2, ...T(['🎯', 'Le plus visé'], ['🧝', 'Cible des lutins']), (n) => plural(n, 'attaque reçue', 'attaques reçues'));
  if (race) best((p) => p.stats.grazes, 3, ...T(['🌿', 'Le gourmand'], ['🥕', 'Le renne gourmand']), (n) => `${plural(n, 'arrêt', 'arrêts')} pour brouter`);
  const final = new Map(list.map(({ p, rank }) => [p, rank]));
  best((p) => (p.stats.worst ? p.stats.worst - final.get(p) : 0), 2, ...T(['🚀', 'Plus belle remontée'], ['🛷', 'Le traîneau fou']), (n) => `${plural(n, 'place gagnée', 'places gagnées')} depuis son plus mauvais classement`);
  return out;
}

/* ---------- La photo finish (Grand Prix) : l'instant où le premier passe la ligne ----------
   Pendant la dernière correction, chaque cheval va de « from » à son score ; on cherche la fraction de cette course
   où le vainqueur touche la ligne, et l'on place les autres au même instant. Course arrêtée avant l'arrivée :
   la « ligne » est le nez du cheval de tête. d = écart avec la ligne, en haies (0 pour le vainqueur, négatif derrière). */
function photoFinish(room) {
  const list = ranking(room);
  if (!list.length) return null;
  const finish = room.total;
  const first = list[0].p;
  const end = (p) => p.score / HURDLE_PTS;
  const start = (p) => (room.questions[room.index] && room.questions[room.index].revealed && Number.isFinite(p.from) ? Math.min(p.from, end(p)) : end(p));
  const finished = !!room.finished;
  const q = room.questions[room.index];
  const revealed = !!(q && q.revealed);
  const line = finished ? finish : end(first);
  const s0 = start(first);
  const frac = finished && end(first) > s0 ? Math.min(1, Math.max(0, (finish - s0) / (end(first) - s0))) : 1;
  return {
    finished,
    lanes: list.map(({ p, rank }) => {
      const at = start(p) + frac * (end(p) - start(p));
      // gait : le cheval galope (bonne réponse à la dernière question) ou broute (mauvaise réponse)
      return { id: p.id, name: p.name, look: p.look, rank, d: Math.round((at - line) * 1000) / 1000, gait: revealed && !p.correct ? 'broute' : 'galop' };
    }),
  };
}

/* ---------- Le récap de la soirée : les chiffres à retenir ---------- */
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const secs = (ms) => `${(ms / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} s`;
function recap(room) {
  const log = room.log || [];
  if (!log.length) return [];
  const out = [];
  const rights = log.reduce((a, l) => a + l.rights, 0);
  const answered = log.reduce((a, l) => a + l.answered, 0);
  out.push({ icon: '❓', label: 'Questions posées', value: String(log.length), detail: `${pct(rights, answered)} % de bonnes réponses` });
  if (room.fastest) out.push({ icon: '⏱️', label: 'Réponse la plus rapide', value: secs(room.fastest.ms), detail: `${room.fastest.name} · ${room.fastest.title}` });
  const rated = log.filter((l) => l.answered >= 2);
  if (rated.length >= 2) {
    const sorted = rated.slice().sort((a, b) => a.rights / a.answered - b.rights / b.answered);
    const hard = sorted[0];
    const easy = sorted[sorted.length - 1];
    out.push({ icon: '🧠', label: 'La plus difficile', value: `${pct(hard.rights, hard.answered)} %`, detail: `${hard.title} (${hard.quiz})` });
    if (easy !== hard && easy.rights / easy.answered > hard.rights / hard.answered) out.push({ icon: '😎', label: 'La plus facile', value: `${pct(easy.rights, easy.answered)} %`, detail: `${easy.title} (${easy.quiz})` });
  }
  const themes = new Map();
  log.forEach((l) => themes.set(l.quiz, (themes.get(l.quiz) || 0) + 1));
  if (themes.size > 1) {
    const [name, n] = [...themes].sort((a, b) => b[1] - a[1])[0];
    out.push({ icon: '🗳️', label: 'Thème préféré', value: name, detail: `${n} question${n > 1 ? 's' : ''}` });
  }
  if (bonusOn(room)) {
    const used = [...room.players.values()].reduce((a, p) => a + p.stats.attacks, 0);
    out.push({ icon: '🎁', label: 'Attaques lancées', value: String(used), detail: 'bonus contre les autres chevaux' });
  }
  return out;
}
const myRecap = (p) => ({ ...p.stats, fastMs: p.stats.fastMs || 0 });

/* ---------- Duel final (« Qui veut gagner des millions ») : les deux premiers, en trois manches ---------- */
function startDuel(room) {
  const [a, b] = ranking(room).map(({ p }) => p);
  room.duel = { ids: [a.id, b.id], wins: [0, 0], round: 0, winner: null, last: null };
  room.phase = 'duel';
  room.events = [];
  room.index--; // la présentation ne compte pas comme une question
  schedule(room, DUEL_INTRO_MS, () => nextQuestion(room));
  pushAll(room);
}

function revealDuel(room, q) {
  const d = room.duel;
  const [a, b] = d.ids.map((id) => room.players.get(id));
  // La manche revient au plus rapide (au plus proche pour une estimation) des deux à avoir juste
  const order = (x, y) => (q.estimate ? Math.abs(x.answer - q.estimate.value) - Math.abs(y.answer - q.estimate.value) : 0) || x.at - y.at;
  const right = [a, b].filter((p) => p && p.correct).sort(order);
  d.round++;
  d.last = right.length ? right[0].id : null;
  if (right.length) {
    d.wins[d.ids.indexOf(right[0].id)]++;
    room.events = [`🏆 Manche ${d.round} pour ${right[0].name} !`];
  } else room.events = [`Manche ${d.round} : personne n’a trouvé, on rejoue !`];
  for (const p of room.players.values()) p.gain = 0;
  // Deux manches gagnées ; après trois manches, une manche d'avance suffit ; au bout de sept, les points départagent
  const [x, y] = d.wins;
  if (x >= 2 || y >= 2 || (d.round >= 3 && x !== y) || d.round >= 7) {
    d.winner = x > y ? d.ids[0] : y > x ? d.ids[1] : (a.score >= b.score ? a.id : b.id);
  }
  if (room.settings.autoNext) schedule(room, room.settings.nextDelay * 1000, () => nextQuestion(room));
  else unschedule(room);
  pushAll(room);
}

const inDuel = (room, p) => !room.duel || room.duel.ids.includes(p.id);
function answer(room, player, choice) {
  if (room.phase !== 'question' || room.pausedAt || player.answer !== null || !inDuel(room, player)) return;
  const q = room.questions[room.index];
  const elapsed = Date.now() - room.startedAt;
  if (player.ink && elapsed < INK_MS - 300) return; // encre : les réponses n'apparaissent qu'au bout de 3 s
  if (q.estimate) {
    // Estimation : un nombre ; qui est juste (le tiers le plus proche) se décide à la correction
    const value = Number(String(choice).replace(/\s/g, '').replace(',', '.'));
    if (!Number.isFinite(value) || Math.abs(value) > 1e15) return;
    player.answer = value;
    player.at = elapsed;
    pushHost(room);
    send(player.ws, { t: 'answered', choice: value });
    return checkAllAnswered(room);
  }
  if (!Number.isInteger(choice) || choice < 0 || choice > 3 || (player.jk.fifty || []).includes(choice)) return;
  player.answer = choice;
  player.at = elapsed;
  player.correct = choice === q.answer;
  const quick = Math.max(0, 1 - elapsed / SPEED_MS);
  // Course : de 1 000 points (réponse immédiate) à 300 points ; « millions » : de 1 000 à 500
  player.base = !player.correct ? 0 : isRace(room) ? RACE_MIN + Math.round((1000 - RACE_MIN) * quick) : 500 + Math.round(500 * quick);
  pushHost(room);
  // Le résultat n'est pas envoyé au joueur avant la correction.
  send(player.ws, { t: 'answered', choice });
  checkAllAnswered(room);
}

function useJoker(room, p, kind) {
  if (room.phase !== 'question' || room.pausedAt || p.answer !== null) return;
  if (!['fifty', 'public'].includes(kind) || !jokerState(room, p)[kind]) return;
  const q = room.questions[room.index];
  if (q.estimate) return;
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
  const online = [...room.players.values()].filter((p) => p.ws && inDuel(room, p));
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
const BONUS_WAIT_MS = 8000;
const INK_MS = 3000;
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
          const list = Array.isArray(m.themes) ? [...new Set(m.themes.filter((id) => hasQuiz(room, id)))] : [];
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
    case 'remoteQr': {
      // QR code de la télécommande : réservé à l'animateur (il contient la clé de la partie)
      if (ws.isRemote) return;
      const url = `${room.joinBase}/admin?tel=${room.code}#${room.key}`;
      return send(ws, { t: 'remoteQr', url, svg: qrSvg(url) });
    }
    case 'screen':
      // La télécommande demande au grand écran d'afficher (ou de fermer) le QR code
      return send(room.host, { t: 'screen', what: m.what === 'close' ? 'close' : 'qr' });
    case 'reconnect': {
      // QR code personnel : il ramène ce joueur dans la partie, avec ses points (contient son code secret : seul l'animateur le reçoit)
      const p = room.players.get(m.id);
      if (!p) return;
      const url = `${room.joinBase}/?c=${room.code}&r=${p.id}.${p.secret}`;
      return send(ws, { t: 'reconnect', id: p.id, name: p.name, url, svg: qrSvg(url) });
    }
    case 'custom': {
      // Les quiz « Spécial invités » de l'animateur (remplacent les précédents) : seulement entre deux parties
      if (room.phase !== 'lobby' && room.phase !== 'end' && room.phase !== 'restored') return;
      room.custom = new Map();
      for (const data of (Array.isArray(m.quizzes) ? m.quizzes : []).slice(0, 40)) {
        const id = `invites-${String(data && data.id || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16)}`;
        if (id === 'invites-' || room.custom.has(id)) continue;
        const quiz = customQuiz(data, id);
        if (quiz) room.custom.set(id, quiz);
      }
      // Un quiz d'invités supprimé ne reste pas coché
      const themes = room.settings.themes.filter((id) => hasQuiz(room, id));
      room.settings = { ...room.settings, themes: themes.length ? themes : [FIRST_QUIZ] };
      return pushAll(room);
    }
    case 'faceDel':
      return removeFace(room, String(m.id || ''));
    case 'history':
      // Questions déjà posées les soirs précédents (gardées sur le PC) : pour un lancement depuis la télécommande
      if (!ws.isRemote) room.hostHistory = m.history;
      return;
    case 'start':
      if (room.phase === 'lobby' && room.players.size) {
        room.past = readHistory(room, ws.isRemote ? room.hostHistory : m.history);
        startGame(room);
      }
      return;
    case 'pause':
      return setPause(room, !!m.on);
    case 'next':
      if (room.phase === 'rules' && !room.pausedAt) return rulesNext(room);
      if (['reveal', 'duel', 'restored'].includes(room.phase) && !room.pausedAt) nextQuestion(room);
      return;
    case 'skip':
      if (room.phase === 'question' && !room.pausedAt) lock(room);
      if (room.phase === 'vote' && !room.pausedAt) closeVote(room);
      return;
    case 'stop':
      if (PLAYING.includes(room.phase) || room.phase === 'restored') endGame(room);
      return;
    case 'lobby':
      if (room.phase !== 'end') return;
      forgetQuestions(room);
      Object.assign(room, { phase: 'lobby', index: -1, questions: [], total: 0, duel: null, trophies: null });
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

function attachHost(ws, room, restored) {
  if (room.host && room.host !== ws) {
    send(room.host, { t: 'replaced' });
    room.host.room = null;
  }
  ws.room = room;
  ws.isHost = true;
  room.host = ws;
  send(ws, { t: 'hosting', code: room.code, key: room.key, restored: !!restored });
  pushHost(room);
}

// La télécommande : le téléphone de l'animateur pilote la partie, sans remplacer le grand écran
function attachRemote(ws, room) {
  ws.room = room;
  ws.isHost = true;
  ws.isRemote = true;
  if (!room.remotes) room.remotes = new Set();
  room.remotes.add(ws);
  send(ws, { t: 'hosting', code: room.code, key: room.key, remote: true });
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
    // Le serveur a redémarré pendant la partie : on la reprend à partir de la sauvegarde gardée sur le PC
    const restored = m.restore ? restoreRoom(ws, m) : null;
    if (restored) return attachHost(ws, restored, true);
    return attachHost(ws, createRoom(ws.joinBase));
  }

  if (m.t === 'remote') {
    if (ws.room) return;
    const room = rooms.get(String(m.code || '').toUpperCase().trim());
    if (!room || typeof m.key !== 'string' || room.key !== m.key) return send(ws, { t: 'error', text: 'Cette télécommande ne correspond à aucune partie en cours. Rescanne le QR code dans les Paramètres du grand écran.' });
    return attachRemote(ws, room);
  }

  // Avant de rejoindre : ce qu'il faut pour préparer son jockey sur le même écran que son prénom
  if (m.t === 'peek') {
    const room = rooms.get(String(m.code || '').toUpperCase().trim());
    if (!room || ws.room) return;
    const players = [...room.players.values()];
    return send(ws, {
      t: 'peek', code: room.code, mode: room.settings.mode, faces: faceList(room),
      teamsOn: room.settings.teams, teams: teamRanking(room).map((t) => t.name).sort((a, b) => a.localeCompare(b, 'fr')),
      drawnTaken: Object.fromEntries(players.filter((p) => DRAWN_IDS.has(p.look.face)).map((p) => [p.look.face, p.id])),
      horseNames: players.map((p) => p.look.horse),
    });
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
    const team = cleanTeam(m.team);
    if (room.settings.teams && !team) return send(ws, { t: 'error', text: 'Écris le nom de ton équipe (ta table, ta famille…).' });
    // Un joueur déconnecté (téléphone changé, page fermée) qui revient avec le même prénom retrouve sa place et ses points
    const away = [...room.players.values()].find((p) => !p.ws && p.name.toLowerCase() === base.toLowerCase());
    if (away && room.phase !== 'lobby') return attachPlayer(ws, room, away);
    const taken = new Set([...room.players.values()].map((p) => p.name.toLowerCase()));
    let name = base;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} ${n}`;
    const player = {
      id: token(), secret: token(), name, avatar: pick(m.avatar, AVATARS, AVATARS[0]),
      ws: null, joined: Date.now(), team, ...freshGame(), ...freshAnswer(),
    };
    player.look = defaultLook(room, player);
    applyLook(room, player, m.look); // le jockey préparé sur l'écran d'arrivée
    room.players.set(player.id, player);
    attachPlayer(ws, room, player);
    return saveSnapshot(room);
  }

  if (!ws.room) return;
  if (ws.isHost) return hostMessage(ws, m);
  if (m.t === 'look') return setLook(ws.room, ws.player, m);
  if (m.t === 'team') {
    if (ws.room.phase !== 'lobby' && ws.room.phase !== 'end') return;
    const team = cleanTeam(m.team);
    if (team) ws.player.team = team;
    return pushAll(ws.room);
  }
  if (m.t === 'vote') return castVote(ws.room, ws.player, m.i);
  const current = ws.room.questions[ws.room.index];
  if (!current || m.token !== current.token) return;
  if (m.t === 'answer') answer(ws.room, ws.player, m.choice);
  if (m.t === 'joker') useJoker(ws.room, ws.player, m.kind);
  if (m.t === 'item') useItem(ws.room, ws.player, Number(m.k), m.target);
  if (m.t === 'bonusDone') bonusDone(ws.room, ws.player);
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
  '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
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

const wss = new WebSocketServer({ server, maxPayload: 12 * 1024 * 1024 });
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
    if (ws.isRemote) {
      if (room.remotes) room.remotes.delete(ws);
      pushHost(room);
    } else if (room.host === ws) {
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
