/* Outils partagés par l'écran animateur et les téléphones */
const $ = (sel, root = document) => root.querySelector(sel);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function show(name) {
  document.body.dataset.screen = name;
  document.querySelectorAll('[data-view]').forEach((v) => {
    v.hidden = !v.dataset.view.split(' ').includes(name);
  });
}

const store = {
  get(key) { try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; } },
  set(key, value) { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* navigation privée */ } },
  del(key) { try { sessionStorage.removeItem(key); } catch { /* navigation privée */ } },
};

/* Connexion temps réel, avec reconnexion automatique */
function connect({ onOpen, onMessage }) {
  let ws;
  let tries = 0;
  const banner = $('#offline');
  function open() {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
    ws.onopen = () => {
      tries = 0;
      banner.hidden = true;
      onOpen();
    };
    ws.onmessage = (e) => onMessage(JSON.parse(e.data));
    ws.onclose = () => {
      banner.hidden = false;
      setTimeout(open, Math.min(500 * 2 ** tries++, 5000));
    };
  }
  open();
  const send = (msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
  setInterval(() => send({ t: 'ping' }), 25000); // garde la connexion (et Render) éveillée
  return send;
}

/* L'image à deviner, cachée sous des carrés qui s'ouvrent peu à peu ; ou, sans image, le sujet de la question écrit en grand */
function createBoard(root, { onNext } = {}) {
  const chart = $('.flag-chart', root);
  const flag = $('.flag', root);
  const img = $('.flag img', root);
  const tiles = $('.tiles', root);
  const count = $('.count', root);
  const card = $('.subject-card', root);
  const caption = $('.subject-caption', root);
  let q = null;
  let zero = 0;
  let still = false; // dévoilement arrêté (pause ou réponses verrouillées)
  let frozen = 0;
  let paused = false;
  let next = null;
  let opened = 0;
  let phase = '';

  function setup(fresh) {
    q = fresh;
    opened = 0;
    chart.hidden = !q.image;
    card.hidden = !!q.image || !q.subject;
    $('.subject', card).textContent = q.subject || '';
    // Taille du texte selon sa longueur : un nom de ville en très grand, un indice plus petit
    const len = (q.subject || '').length;
    card.dataset.size = len > 90 ? 's' : len > 40 ? 'm' : 'l';
    caption.textContent = q.image && q.subject ? q.subject : '';
    caption.hidden = !caption.textContent;
    flag.style.setProperty('--cols', q.cols || 1);
    const frag = document.createDocumentFragment();
    for (let i = 0; i < q.cols * q.rows; i++) frag.append(el('i'));
    tiles.replaceChildren(frag);
    if (q.image) img.src = `/img/${q.token}`;
    else img.removeAttribute('src');
  }

  function frame() {
    requestAnimationFrame(frame);
    if (!q || phase === 'lobby' || phase === 'end') return;
    const t = still ? frozen : performance.now() - zero;
    const waiting = phase === 'countdown';
    const n = Math.ceil(-t / 1000);
    count.hidden = !waiting;
    if (waiting) count.textContent = n > 0 ? Math.min(n, 3) : 'Top !';
    root.classList.toggle('waiting', waiting);

    const goal = phase === 'reveal' ? q.order.length
      : waiting ? 0 : Math.min(q.order.length, Math.floor((t / q.revealMs) * q.order.length) + 1);
    while (opened < goal) tiles.children[q.order[opened++]].classList.add('open');

    if (phase === 'reveal' && next) {
      const rest = Math.max(0, paused ? next.left : next.end - performance.now());
      root.style.setProperty('--next', rest / next.total);
      if (onNext) onNext(Math.ceil(rest / 1000));
    }
  }
  requestAnimationFrame(frame);

  return {
    update(state) {
      phase = state.phase;
      if (!state.q) return;
      if (!q || q.token !== state.q.token) setup(state.q);
      paused = state.paused;
      still = state.paused || phase === 'locked';
      frozen = state.q.elapsed;
      zero = performance.now() - frozen;
      next = state.next && { ...state.next, end: performance.now() + state.next.left };
      img.alt = state.q.title ? `Réponse : ${state.q.title}` : 'Image à deviner';
    },
  };
}

/* ---------- Sons ----------
   Les musiques MP3 de public/sounds sont utilisées si elles sont présentes,
   sinon le navigateur fabrique un son de remplacement. */
const Sound = (() => {
  let ctx = null;
  let muted = false;
  let held = false;
  let master = 1; // volume général
  const files = new Set();
  const audios = {};
  const loops = {}; // boucles synthétisées : nom -> minuterie
  const playing = new Set();
  fetch('/api/sounds').then((r) => r.json()).then((list) => list.forEach((n) => files.add(n))).catch(() => {});

  function ac() {
    if (!ctx) {
      try { ctx = new AudioContext(); } catch { return null; }
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function tone(freq, at, length, type = 'sine', volume = 0.12, to) {
    const c = ac();
    if (!c) return;
    const t = c.currentTime + at;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t + length);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume * master), t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + length + 0.05);
  }
  function noise(at, length, volume, freq, q = 1) {
    const c = ac();
    if (!c) return;
    const buf = c.createBuffer(1, Math.ceil(c.sampleRate * length), c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    const filter = c.createBiquadFilter();
    const gain = c.createGain();
    src.buffer = buf;
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;
    const t = c.currentTime + at;
    gain.gain.setValueAtTime(Math.max(0.0001, volume * master), t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    src.connect(filter).connect(gain).connect(c.destination);
    src.start(t);
  }

  // Sons de remplacement ; « every » = durée d'une boucle en secondes
  const SYNTH = {
    generique: () => { [392, 523, 659, 784].forEach((f, i) => tone(f, i * 0.18, 0.9, 'sawtooth', 0.05)); tone(98, 0, 2.2, 'sine', 0.2); tone(1047, 0.8, 1.4, 'triangle', 0.1); },
    transition: () => { noise(0, 0.6, 0.12, 1500, 0.5); tone(220, 0.1, 0.6, 'triangle', 0.1, 440); },
    question: { every: 2, play: () => { tone(110, 0, 0.5, 'sine', 0.14); tone(110, 1, 0.5, 'sine', 0.1); tone(880, 0.5, 0.12, 'triangle', 0.03); tone(988, 1.5, 0.12, 'triangle', 0.03); } },
    suspense: { every: 2.6, play: () => { for (let i = 0; i < 10; i++) tone(110 + (i % 2) * 6, i * 0.25, 0.26, 'sawtooth', 0.05); tone(55, 0, 2.6, 'sine', 0.18, 110); } },
    revelation: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.5, 'triangle', 0.18)); tone(1568, 0.45, 0.9, 'sine', 0.1); },
    'mauvaise-reponse': () => [[392, 370, 0, 0.42], [370, 349, 0.48, 0.42], [349, 330, 0.96, 0.42], [330, 247, 1.44, 1.3]].forEach(([a, b, t, d]) => { tone(a, t, d, 'sawtooth', 0.09, b); tone(a / 2, t, d, 'triangle', 0.1, b / 2); }),
    applaudissements: () => { for (let i = 0; i < 100; i++) noise(i / 30 + Math.random() * 0.02, 0.06, 0.05 + Math.random() * 0.08, 1800 + Math.random() * 2500, 1.2); },
    fanfare: () => { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i * 0.13, i === 5 ? 0.9 : 0.2, 'triangle', 0.17)); tone(262, 0, 1.4, 'sine', 0.12); },
    galop: () => { for (let k = 0; k < 6; k++) [0, 0.09, 0.17].forEach((d, i) => noise(k * 0.34 + d, 0.07, 0.22 - i * 0.04, 260 + i * 40, 2)); },
    chute: () => { noise(0, 0.12, 0.35, 900, 1.5); tone(140, 0.02, 0.35, 'sine', 0.25, 60); noise(0.12, 0.25, 0.15, 300, 1); },
    bonne: () => { tone(784, 0, 0.12, 'triangle', 0.16); tone(1047, 0.12, 0.4, 'triangle', 0.18); },
    bip: () => tone(1400, 0, 0.04, 'square', 0.05),
    'joker-5050': () => { tone(880, 0, 0.15, 'sine', 0.18, 440); tone(440, 0.18, 0.3, 'sine', 0.15, 220); noise(0.05, 0.35, 0.08, 2500); },
    'joker-public': () => { for (let i = 0; i < 18; i++) tone(i % 4 === 0 ? 880 : 660, i * 0.25, 0.08, 'triangle', 0.08); tone(196, 0, 4.4, 'sine', 0.06); [523, 659, 784].forEach((f, i) => tone(f, 4.5 + i * 0.06, 0.9, 'triangle', 0.14)); },
    compte: () => tone(520, 0, 0.18, 'sine', 0.12),
  };

  function audioFor(name) {
    if (!audios[name]) {
      audios[name] = new Audio(`/sounds/${name}.mp3`);
      audios[name].preload = 'auto';
    }
    return audios[name];
  }

  function stop(name, fade = 400) {
    playing.delete(name);
    clearInterval(loops[name]);
    delete loops[name];
    const a = audios[name];
    if (!a || a.paused) return;
    clearInterval(a.fader);
    const v0 = a.volume;
    const steps = Math.max(1, Math.round(fade / 50));
    let i = 0;
    a.fader = setInterval(() => {
      a.volume = Math.max(0, v0 * (1 - ++i / steps));
      if (i >= steps) {
        clearInterval(a.fader);
        a.pause();
        a.volume = v0;
      }
    }, 50);
  }

  function play(name, { loop = false, volume = 1 } = {}) {
    if (muted) return;
    stop(name, 0);
    playing.add(name);
    if (held) return; // démarrera à la reprise
    if (files.has(name)) {
      const a = audioFor(name);
      clearInterval(a.fader);
      a.loop = loop;
      a.base = volume;
      a.volume = volume * master;
      a.currentTime = 0;
      a.onended = () => playing.delete(name);
      a.play().catch(() => {});
      return;
    }
    const s = SYNTH[name];
    if (!s) return;
    if (typeof s === 'function') {
      s();
      playing.delete(name);
    } else {
      s.play();
      if (loop) loops[name] = setInterval(s.play, s.every * 1000);
    }
  }

  return {
    play,
    stop,
    stopAll(fade = 300) { [...playing].forEach((n) => stop(n, fade)); },
    has: (name) => files.has(name),
    isPlaying: (name) => playing.has(name),
    // Débloque le son : à appeler pendant un appui (exigence des navigateurs, surtout sur iPhone)
    unlock(names = []) {
      ac();
      names.filter((n) => files.has(n)).forEach((n) => {
        const a = audioFor(n);
        if (a.unlocked) return;
        a.unlocked = true;
        a.muted = true;
        a.play().then(() => { a.pause(); a.muted = false; a.currentTime = 0; }).catch(() => { a.muted = false; });
      });
    },
    // Pause du jeu : les musiques s'interrompent et reprennent là où elles en étaient
    hold(on) {
      if (on === held) return;
      held = on;
      for (const name of playing) {
        const a = audios[name];
        if (files.has(name) && a) {
          if (on) a.pause();
          else a.play().catch(() => {});
        } else if (SYNTH[name] && SYNTH[name].every) {
          clearInterval(loops[name]);
          if (!on) {
            SYNTH[name].play();
            loops[name] = setInterval(SYNTH[name].play, SYNTH[name].every * 1000);
          }
        }
      }
    },
    setVolume(v) {
      master = v;
      Object.values(audios).forEach((a) => { if (a.base !== undefined) a.volume = a.base * master; });
    },
    setMuted(on) {
      muted = on;
      if (on) this.stopAll(200);
    },
  };
})();

/* ---------- Ciel étoilé et confettis ---------- */
function starrySky(canvas) {
  if (!canvas) return;
  const cx = canvas.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let stars = [];
  function size() {
    canvas.width = innerWidth * devicePixelRatio;
    canvas.height = innerHeight * devicePixelRatio;
    stars = Array.from({ length: 160 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.6 + 0.3, p: Math.random() * 6 }));
  }
  function draw(t) {
    cx.clearRect(0, 0, canvas.width, canvas.height);
    for (const s of stars) {
      cx.fillStyle = `rgba(220,230,255,${reduce ? 0.7 : 0.35 + 0.5 * Math.abs(Math.sin(t / 1400 + s.p))})`;
      cx.beginPath();
      cx.arc(s.x * canvas.width, s.y * canvas.height, s.r * devicePixelRatio, 0, 7);
      cx.fill();
    }
    if (!reduce) requestAnimationFrame(draw);
  }
  addEventListener('resize', size);
  size();
  requestAnimationFrame(draw);
}
starrySky($('#stars'));

function confetti(ms) {
  const canvas = $('#confetti');
  if (!canvas || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cx = canvas.getContext('2d');
  canvas.width = innerWidth;
  canvas.height = innerHeight;
  const colors = ['#f2c14e', '#ffffff', '#4a64ff', '#00b050', '#e97132', '#ff5a8a'];
  const bits = Array.from({ length: 160 }, () => ({
    x: Math.random() * canvas.width, y: -20 - Math.random() * canvas.height * 0.5,
    vx: (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 4, r: Math.random() * 6.3, s: 4 + Math.random() * 6,
    c: colors[Math.floor(Math.random() * colors.length)],
  }));
  const end = performance.now() + ms;
  (function frame(t) {
    cx.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of bits) {
      p.x += p.vx;
      p.y += p.vy;
      p.r += 0.1;
      cx.save();
      cx.translate(p.x, p.y);
      cx.rotate(p.r);
      cx.fillStyle = p.c;
      cx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      cx.restore();
    }
    if (t < end) requestAnimationFrame(frame);
    else cx.clearRect(0, 0, canvas.width, canvas.height);
  })(performance.now());
}


/* ---------- Course de chevaux ---------- */
const HORSE_BY_ID = new Map(HORSES.map((h) => [h.id, h]));
const isRace = (s) => s && s.settings && s.settings.mode === 'course';

// Vignette du joueur : sa mascotte, ou son cheval en mode course
function face(p, race) {
  if (!race || !HORSE_BY_ID.has(p.horse)) return ball(p.avatar);
  const box = el('span', 'av horse-av');
  box.innerHTML = horseSvg(HORSE_BY_ID.get(p.horse));
  return box;
}

const hurdleSvg = '<svg viewBox="0 0 30 40" aria-hidden="true"><path d="M3 40V12M27 40V12" stroke="#f4f1ea" stroke-width="3.4" stroke-linecap="round"/><g class="bar"><rect x="0" y="12" width="30" height="5" rx="2" fill="#fff"/><path d="M5 12h5v5H5zM15 12h5v5h-5zM25 12h5v5h-5z" fill="#e5232b"/></g><path d="M1 40c2-12 6-15 14-15s12 3 14 15z" fill="#2f8a3a"/><path d="M5 40c2-8 5-10 10-10s8 2 10 10z" fill="#3fa64b"/></svg>';

/* Une piste par joueur. Chaque piste : le nom du jockey, la pelouse, les haies et le cheval.
   x(s) : position du cheval après s haies, en % de la pelouse. */
function renderRace(box, lanes, total, { animate = false, key = '', onSound } = {}) {
  // Position sur la pelouse, de 0 (départ) à 1 (dernière haie) : la feuille de style la convertit en place à l'écran
  const f = (s) => s / Math.max(1, total);
  const at = (node, s) => node.style.setProperty('--f', f(s));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  box.style.setProperty('--lanes', lanes.length);
  box.replaceChildren(...lanes.map((l, n) => {
    const h = HORSE_BY_ID.get(l.horse) || HORSES[0];
    const lane = el('div', `lane ${l.me ? 'me' : ''}`);
    const gate = el('div', 'gate');
    gate.append(el('b', '', l.name), el('span', '', `${h.name} · ${l.pos} ${l.pos > 1 ? 'haies' : 'haie'}`));
    const turf = el('div', 'turf');
    const hurdles = [];
    for (let j = 1; j <= total; j++) {
      const hd = el('i', `hurdle ${j <= l.pos ? 'passed' : ''}`);
      at(hd, j - 0.5);
      hd.innerHTML = hurdleSvg;
      hurdles.push(hd);
      turf.append(hd);
    }
    const finish = el('i', 'finish');
    at(finish, total + 0.15);
    turf.append(finish);
    const runner = el('div', 'runner');
    runner.innerHTML = horseSvg(h);
    at(runner, l.pos);
    turf.append(runner);
    lane.append(gate, turf);

    // Animation de la question qui vient d'être corrigée
    const target = hurdles[l.jump === 'saut' ? l.pos - 1 : l.pos];
    if (animate && l.jump && !reduce) {
      const delay = 150 + ((n * 137) % 450);
      const opts = { duration: 1500, delay, easing: 'ease-in-out', fill: 'backwards' };
      runner.classList.add('run');
      if (l.jump === 'saut') {
        runner.animate([{ '--f': f(l.pos - 1) }, { '--f': f(l.pos) }], opts);
        runner.animate([
          { translate: '0 0' }, { translate: '0 0', offset: 0.3 },
          { translate: '0 -45%', rotate: '-8deg', offset: 0.5 }, { translate: '0 0', rotate: '0deg', offset: 0.72 }, { translate: '0 0' },
        ], { duration: 1500, delay, fill: 'backwards' });
        setTimeout(() => runner.classList.add('air'), delay + 420);
        setTimeout(() => runner.classList.remove('air'), delay + 1080);
      } else if (target) {
        const near = f(l.pos + 0.3);
        runner.animate([{ '--f': f(l.pos) }, { '--f': near, offset: 0.45 }, { '--f': near, offset: 0.55 }, { '--f': f(l.pos) }], opts);
        runner.animate([{ rotate: '0deg' }, { rotate: '0deg', offset: 0.45 }, { rotate: '10deg', translate: '0 -6%', offset: 0.52 }, { rotate: '0deg', translate: '0 0', offset: 0.7 }, { rotate: '0deg' }], { duration: 1500, delay });
        target.classList.remove('passed');
        setTimeout(() => target.classList.add('down'), delay + 650);
        if (onSound) setTimeout(() => onSound('chute'), delay + 650);
      }
      setTimeout(() => runner.classList.remove('run'), delay + 1500);
    } else if (l.jump === 'faute' && target) {
      target.classList.add('down');
    }
    return lane;
  }));
  if (animate && onSound && lanes.some((l) => l.jump)) onSound('galop');
  box.dataset.key = key;
}

/* Vignette de la mascotte */
const ball = (avatar) => el('span', 'av avatar', avatar);

/* Flèche d'évolution au classement */
function moveMark(move) {
  const m = el('span', `move ${move > 0 ? 'up' : move < 0 ? 'down' : ''}`, move > 0 ? `▲${move}` : move < 0 ? `▼${-move}` : '');
  if (move) m.role = 'img';
  if (move) m.setAttribute('aria-label', `${Math.abs(move)} ${Math.abs(move) > 1 ? 'places' : 'place'} ${move > 0 ? 'gagnées' : 'perdues'}`.replace(/(place (gagnée|perdue))s/, '$1'));
  return m;
}

/* Remplace une liste en faisant glisser chaque ligne de son ancienne place à la nouvelle */
function slideList(list, rows) {
  const old = new Map([...list.children].map((n) => [n.dataset.key, n.offsetTop]));
  list.replaceChildren(...rows);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const row of rows) {
    const dy = old.has(row.dataset.key) ? old.get(row.dataset.key) - row.offsetTop : 0;
    if (dy) row.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 700, easing: 'cubic-bezier(.3,1.3,.5,1)' });
  }
}

const LEVEL_NAMES = { 1: 'Facile', 2: 'Moyen', 3: 'Difficile' };
const ordinal = (n) => (n === 1 ? '1re' : `${n}e`);
const points = (n) => `${n.toLocaleString('fr-FR')} ${n > 1 ? 'points' : 'point'}`;
