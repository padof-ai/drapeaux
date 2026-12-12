'use strict';
/* Chargement des quiz du dossier « quiz »
   Chaque fichier .json de ce dossier est un quiz. Les fichiers dont le nom commence par « _ » sont ignorés
   (exemple : _modele.json). Le format est expliqué dans le README et dans quiz/_modele.json. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { COUNTRIES, TWINS, LOOKALIKES, ISO_NUM, SHAPE_LEVELS } = require('./countries');
const { shapeSvg, hasShape, warmUp } = require('./shapes');

const QUIZ_DIR = path.join(__dirname, 'quiz');
const IMAGE_DIR = path.join(QUIZ_DIR, 'images');
const FLAG_DIR = path.join(path.dirname(require.resolve('flag-icons/package.json')), 'flags', '4x3');
const hasFlag = (code) => fs.existsSync(path.join(FLAG_DIR, code + '.svg'));
const flagImage = (code) => ({ file: path.join(FLAG_DIR, code + '.svg') });

/* ---------- Outils ---------- */
function shuffle(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const plain = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
const cleanCapital = (s) => String(s || '').replace(/\s*\(.*?\)\s*/g, '').trim();
const text = (v, max = 300) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '');
// Prend d'abord le niveau demandé, puis les niveaux voisins s'il n'y a pas assez de questions
// Tirage : au hasard parmi les questions du niveau demandé, en passant d'abord par celles jamais posées
// lors des parties précédentes, puis par les plus anciennes (past : clé -> rang, 0 = la plus ancienne).
function byLevel(items, level, count, exclude, past) {
  const dist = (x) => Math.abs(x.level - level);
  const age = (x) => (past && past.has(x.key) ? past.get(x.key) + 1 : 0);
  return shuffle(items.filter((x) => !exclude || !exclude.has(x.key)))
    .sort((a, b) => dist(a) - dist(b) || age(a) - age(b)).slice(0, count);
}

/* ---------- Quiz sur les pays (générés à partir de countries.js) ---------- */
// Capitales trop discutées pour un quiz (plusieurs capitales, ou capitale contestée)
const NO_CAPITAL_QUIZ = new Set(['il', 'ps', 'bo', 'za', 'lk', 'nr']);

// Capitales qui portent le nom de leur pays (Luxembourg, Tunis, Koweït…) : trop faciles, on les écarte
const sameName = (c) => plain(cleanCapital(c.capital)).includes(plain(c.name)) || plain(c.name).includes(plain(cleanCapital(c.capital)));

const COUNTRY_GAMES = {
  drapeau: {
    prompt: 'À quel pays appartient ce drapeau ?',
    pool: () => COUNTRIES.filter((c) => hasFlag(c.code)),
    lookalikes: true,
    image: (c) => ({ guess: true, get: () => flagImage(c.code) }),
    answer: (c) => c.name,
    reveal: (c) => ({ title: c.name, details: c.capital ? `Capitale : ${cleanCapital(c.capital)} · ${c.continent}` : c.continent }),
  },
  forme: {
    prompt: 'Quel pays a cette forme ?',
    pool: () => COUNTRIES.filter((c) => SHAPE_LEVELS[c.code] && hasShape(ISO_NUM[c.code]) && hasFlag(c.code))
      .map((c) => ({ ...c, level: SHAPE_LEVELS[c.code] })),
    image: (c) => ({ guess: true, get: () => ({ svg: shapeSvg(ISO_NUM[c.code]) }) }),
    answer: (c) => c.name,
    reveal: (c) => ({ title: c.name, details: c.capital ? `Capitale : ${cleanCapital(c.capital)} · ${c.continent}` : c.continent, flag: c.code }),
  },
  // Capitales 1 : on donne la capitale, il faut trouver le pays
  'pays-de-la-capitale': {
    prompt: 'De quel pays est-ce la capitale ?',
    pool: () => COUNTRIES.filter((c) => c.capital && !NO_CAPITAL_QUIZ.has(c.code) && hasFlag(c.code))
      .filter((c) => !sameName(c)),
    subject: (c) => cleanCapital(c.capital),
    answer: (c) => c.name,
    reveal: (c) => ({ title: c.name, details: `Sa capitale est ${cleanCapital(c.capital)} · ${c.continent}`, flag: c.code }),
  },
  // Capitales 2 : on donne le pays, il faut trouver sa capitale
  capitale: {
    prompt: 'Quelle est la capitale de ce pays ?',
    pool: () => COUNTRIES.filter((c) => c.capital && !NO_CAPITAL_QUIZ.has(c.code) && hasFlag(c.code) && !sameName(c)),
    subject: (c) => c.name,
    image: (c) => ({ guess: false, get: () => flagImage(c.code) }), // le drapeau sert de décor
    answer: (c) => cleanCapital(c.capital),
    reveal: (c) => ({ title: cleanCapital(c.capital), details: `Capitale : ${c.name} · ${c.continent}` }),
  },
};

function countryQuiz(game) {
  const def = COUNTRY_GAMES[game];
  if (!def) return null;
  const pool = def.pool().map((c) => ({ ...c, key: c.code }));
  const byCode = new Map(pool.map((c) => [c.code, c]));

  function choicesFor(country, level) {
    const banned = new Set();
    const ban = (code) => {
      banned.add(code);
      if (def.lookalikes) TWINS.filter((t) => t.includes(code)).forEach((t) => t.forEach((c) => banned.add(c)));
    };
    ban(country.code);
    const chosen = [];
    const answers = new Set([plain(def.answer(country))]);
    const take = (codes, max) => {
      for (const code of shuffle(codes)) {
        if (chosen.length >= max) return;
        const c = byCode.get(code);
        if (!c || banned.has(code) || answers.has(plain(def.answer(c)))) continue;
        chosen.push(code);
        answers.add(plain(def.answer(c)));
        ban(code);
      }
    };
    const codes = (test) => pool.filter(test).map((c) => c.code);
    if (level === 3 && def.lookalikes) take(LOOKALIKES.filter((g) => g.includes(country.code)).flat(), 3);
    if (level === 2) take(codes((c) => c.continent === country.continent && c.level <= 2), 2);
    if (level === 3) take(codes((c) => c.continent === country.continent), 3);
    take(codes((c) => c.level <= level), 3);
    take(codes(() => true), 3);
    return shuffle([country.code, ...chosen]);
  }

  return {
    size: pool.length,
    counts: [1, 2, 3].map((l) => pool.filter((c) => c.level === l).length),
    // exclude : questions déjà posées dans la partie (par leur clé)
    build(level, count, exclude, past) {
      return byLevel(pool, level, count, exclude, past).map((country) => {
        const codes = choicesFor(country, level);
        return {
          key: country.key,
          level: country.level,
          prompt: def.prompt,
          subject: def.subject ? def.subject(country) : null,
          image: def.image ? def.image(country) : null,
          choices: codes.map((c) => def.answer(byCode.get(c))),
          answer: codes.indexOf(country.code),
          reveal: def.reveal(country),
        };
      });
    },
    warm: game === 'forme' ? () => warmUp(pool.map((c) => ISO_NUM[c.code])) : null,
  };
}

// « Capitales » : les deux sens mélangés (le pays → sa capitale, la capitale → son pays).
// Un même pays ne revient pas dans l'autre sens au cours de la partie.
function capitalsQuiz() {
  const parts = [['c:', countryQuiz('capitale')], ['p:', countryQuiz('pays-de-la-capitale')]];
  return {
    size: parts.reduce((a, [, e]) => a + e.size, 0),
    counts: [0, 1, 2].map((k) => parts.reduce((a, [, e]) => a + e.counts[k], 0)),
    build(level, count, exclude, past) {
      const out = [];
      const done = new Set([...(exclude || [])].map((k) => String(k).replace(/^[cp]:/, '')));
      // Un pays déjà vu dans un sens compte aussi pour l'autre
      const old = new Map();
      for (const [k, r] of past || []) {
        const code = String(k).replace(/^[cp]:/, '');
        old.set(code, Math.max(r, old.get(code) ?? -1));
      }
      for (let n = 0; n < count; n++) {
        for (const [pre, engine] of shuffle(parts.slice())) {
          const [q] = engine.build(level, 1, done, old);
          if (!q) continue;
          done.add(q.key);
          out.push({ ...q, key: pre + q.key });
          break;
        }
      }
      return out;
    },
    warm: null,
  };
}

/* ---------- Quiz à questions écrites dans le fichier ---------- */
// Image d'une question : nom d'un fichier du dossier quiz/images, adresse web, ou image intégrée (data:)
function imageFrom(value, warn) {
  const v = text(value, 20_000_000);
  if (!v) return null;
  const m = /^data:(image\/[\w.+-]+);base64,(.+)$/s.exec(v);
  if (m) {
    const buffer = Buffer.from(m[2], 'base64');
    return () => ({ buffer, type: m[1] });
  }
  if (/^https?:\/\//i.test(v)) return () => ({ url: v });
  const file = path.join(IMAGE_DIR, path.basename(v));
  if (!fs.existsSync(file)) {
    warn(`image « ${v} » introuvable dans quiz/images`);
    return null;
  }
  return () => ({ file });
}

function letterIndex(v, n) {
  if (typeof v === 'string' && /^[A-Da-d]$/.test(v.trim())) return v.trim().toUpperCase().charCodeAt(0) - 65;
  const k = Number(v);
  return Number.isInteger(k) && k >= 1 && k <= n ? k - 1 : -1;
}

function questionQuiz(data, warn) {
  // Format du quiz « Qui veut gagner… » (title, questions[].text / answers / correct à partir de 0) accepté tel quel
  const original = Array.isArray(data.questions) && data.questions.some((q) => q && q.text !== undefined && q.answers);
  const list = [];
  (data.questions || []).forEach((q, i) => {
    const n = i + 1;
    const bad = (why) => warn(`question ${n} ignorée : ${why}`);
    if (!q || typeof q !== 'object') return bad('format illisible');
    // Question d'estimation : on écrit un nombre, le plus proche gagne
    if (q.valeur !== undefined || q.estimation !== undefined) {
      const value = Number(String(q.valeur ?? q.estimation).replace(/\s/g, '').replace(',', '.'));
      if (!Number.isFinite(value)) return bad('« valeur » doit être un nombre');
      const prompt = text(q.question || q.text, 300);
      const image = imageFrom(q.image || q.img, (w) => warn(`question ${n} : ${w}`));
      if (!prompt) return bad('question manquante');
      const unit = text(q.unite || q.unit, 20);
      return list.push({
        n,
        key: n,
        level: Math.max(1, Math.min(3, Number(q.niveau || q.difficulty) || 1)),
        prompt,
        subject: image ? null : text(q.indice, 300) || null,
        image: image ? { guess: false, get: image } : null,
        estimate: { value, unit },
        choices: null,
        answer: null,
        reveal: { title: `${value.toLocaleString('fr-FR')}${unit ? ` ${unit}` : ''}`, details: text(q.explication || q.note, 400) },
      });
    }
    const answers = (q.reponses || q.answers || []).map((a) => text(a, 120));
    if (answers.length !== 4 || answers.some((a) => !a)) return bad('il faut exactement 4 réponses');
    const good = q.correct !== undefined && q.bonne === undefined ? Number(q.correct) : letterIndex(q.bonne, 4);
    if (!Number.isInteger(good) || good < 0 || good > 3) return bad('bonne réponse manquante (« bonne » : 1 à 4, ou A à D)');
    const prompt = text(q.question || q.text, 300);
    const image = imageFrom(q.image || q.img, (w) => warn(`question ${n} : ${w}`));
    const clue = text(q.indice, 300);
    if (!prompt && !image && !clue) return bad('ni texte, ni image');
    const difficulty = Number(q.niveau || q.difficulty) || 1;
    list.push({
      n,
      key: n,
      level: Math.max(1, Math.min(3, difficulty)),
      prompt: prompt || 'Quelle est la bonne réponse ?',
      // L'indice n'est montré que s'il n'y a pas d'image (sinon, il donnerait la réponse)
      subject: image ? null : clue || null,
      image: image ? { guess: q.devinette !== false, get: image } : null,
      choices: answers,
      answer: good,
      reveal: { title: answers[good], details: text(q.explication || q.note, 400) },
    });
  });
  const ordered = data.ordre === 'fixe' || (original && data.ordre !== 'aleatoire');
  return {
    size: list.length,
    counts: [1, 2, 3].map((l) => list.filter((q) => q.level === l).length),
    ordered,
    list,
    build(level, count, exclude, past) {
      if (ordered) return list.filter((q) => !exclude || !exclude.has(q.key)).slice(0, count);
      return byLevel(list, level, count, exclude, past);
    },
  };
}

/* ---------- Lecture du dossier ---------- */
function loadQuizzes() {
  const quizzes = new Map();
  const problems = [];
  let files = [];
  try {
    files = fs.readdirSync(QUIZ_DIR).filter((f) => /\.json$/i.test(f) && !/^[_.]/.test(f)).sort();
  } catch {
    problems.push('Dossier « quiz » introuvable.');
  }
  for (const file of files) {
    const id = file.replace(/\.json$/i, '').toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    const warnings = [];
    const warn = (w) => warnings.push(w);
    let data;
    try {
      data = JSON.parse(fs.readFileSync(path.join(QUIZ_DIR, file), 'utf8').replace(/^﻿/, ''));
    } catch (e) {
      problems.push(`${file} : fichier illisible (${e.message.split('\n')[0]})`);
      continue;
    }
    const engine = data.pays === 'capitales' ? capitalsQuiz() : data.pays ? countryQuiz(data.pays) : questionQuiz(data, warn);
    if (!engine) {
      problems.push(`${file} : type « ${data.pays} » inconnu (drapeau, forme, capitales, capitale ou pays-de-la-capitale)`);
      continue;
    }
    if (engine.size < 4) {
      problems.push(`${file} : moins de 4 questions utilisables, quiz ignoré`);
      warnings.slice(0, 5).forEach((w) => problems.push(`${file} : ${w}`));
      continue;
    }
    warnings.slice(0, 5).forEach((w) => problems.push(`${file} : ${w}`));
    if (warnings.length > 5) problems.push(`${file} : et ${warnings.length - 5} autre(s) remarque(s)`);
    const subtitle = text(data.subtitle).replace(/^spécial\s*/i, '');
    quizzes.set(id, {
      id,
      file,
      category: text(data.categorie || data.category, 60) || 'Autres quiz',
      name: text(data.titre || (subtitle && subtitle[0].toUpperCase() + subtitle.slice(1)) || data.title, 60) || id,
      text: text(data.description, 140),
      order: Number(data.ordre_affichage) || 100,
      ...engine,
    });
    if (engine.warm) engine.warm();
  }
  for (const q of quizzes.values()) console.log(`Quiz « ${q.name} » (${q.file}) : ${q.size} questions`);
  problems.forEach((p) => console.warn(`Attention : ${p}`));
  return { quizzes, problems };
}

/* ---------- Quiz « Spécial invités », créés sur le PC de l'animateur (gardés dans son navigateur) ---------- */
function customQuiz(data, id) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.questions)) return null;
  const warnings = [];
  const engine = questionQuiz({ questions: data.questions.slice(0, 200), ordre: data.ordre === 'fixe' ? 'fixe' : 'aleatoire' }, (w) => warnings.push(w));
  if (!engine.size) return null;
  return {
    id,
    file: '',
    custom: true,
    category: 'Spécial invités',
    name: text(data.titre, 60) || 'Quiz des invités',
    text: text(data.description, 140),
    order: 0,
    warnings,
    ...engine,
  };
}

module.exports = { loadQuizzes, customQuiz, shuffle, FLAG_DIR };
