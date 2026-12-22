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
  let retry = null;
  let heard = Date.now(); // dernier message reçu du serveur
  const banner = $('#offline');
  function open() {
    clearTimeout(retry);
    retry = null;
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
    const me = ws;
    ws.onopen = () => {
      tries = 0;
      heard = Date.now();
      banner.hidden = true;
      onOpen();
    };
    ws.onmessage = (e) => {
      heard = Date.now();
      onMessage(JSON.parse(e.data));
    };
    ws.onclose = () => {
      if (me !== ws) return; // ancienne connexion, déjà remplacée
      banner.hidden = false;
      retry = setTimeout(open, Math.min(500 * 2 ** tries++, 5000));
    };
  }
  // Reconnexion instantanée : au retour sur l'onglet (après un SMS, l'écran rallumé…) ou quand le réseau revient.
  // Une connexion « fantôme » (morte pendant la veille sans que le navigateur s'en aperçoive) est remplacée aussitôt.
  function revive() {
    if (document.visibilityState === 'hidden') return;
    if (!ws || ws.readyState === 2 || ws.readyState === 3) {
      tries = 0;
      return open();
    }
    if (ws.readyState !== 1) return; // connexion en cours
    const asked = Date.now();
    send({ t: 'ping' });
    setTimeout(() => {
      if (heard >= asked || ws.readyState !== 1) return;
      const dead = ws;
      dead.onclose = null;
      try { dead.close(); } catch { /* déjà fermée */ }
      banner.hidden = false;
      tries = 0;
      open();
    }, 2500);
  }
  document.addEventListener('visibilitychange', revive);
  window.addEventListener('online', revive);
  window.addEventListener('pageshow', revive);
  window.addEventListener('focus', revive);
  open();
  const send = (msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
  setInterval(() => send({ t: 'ping' }), 25000); // garde la connexion (et Render) éveillée
  return send;
}

/* Écran toujours allumé pendant la partie (téléphones, et PC branché sur la TV) : le téléphone ne se met plus en veille */
const keepAwake = (() => {
  let lock = null;
  let wanted = false;
  async function grab() {
    if (!wanted || lock || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
    try {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => { lock = null; });
    } catch { /* refusé (économiseur de batterie…) : on réessaiera au prochain toucher */ }
  }
  document.addEventListener('visibilitychange', grab);
  // Certains navigateurs ne l'accordent qu'après un toucher de l'écran
  document.addEventListener('pointerdown', grab, { capture: true });
  return (on = true) => {
    wanted = on;
    if (on) grab();
    else if (lock) lock.release().catch(() => {});
  };
})();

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
  const loops = {}; // boucles synthétisées : nom -> minuterie, ou fonction d'arrêt (sons continus)
  const volumes = {}; // volume demandé pour chaque son en cours
  const volumeHooks = [];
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

  function stopLoop(name, fade) {
    const l = loops[name];
    delete loops[name];
    if (typeof l === 'function') l(fade);
    else clearInterval(l);
  }
  function stop(name, fade = 400) {
    playing.delete(name);
    stopLoop(name, fade);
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
    volumes[name] = volume;
    if (s.start) {
      // Son continu (foule, roulement de tambour…) : il tourne jusqu'à son arrêt
      loops[name] = s.start(volume);
    } else if (typeof s === 'function') {
      s(volume);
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
        } else if (SYNTH[name] && SYNTH[name].start) {
          if (on) stopLoop(name, 200);
          else loops[name] = SYNTH[name].start(volumes[name] || 1);
        } else if (SYNTH[name] && SYNTH[name].every) {
          clearInterval(loops[name]);
          if (!on) {
            SYNTH[name].play();
            loops[name] = setInterval(SYNTH[name].play, SYNTH[name].every * 1000);
          }
        }
      }
    },
    // Pour les sons fabriqués ailleurs (sons-course.js)
    define(name, def) { SYNTH[name] = def; },
    context: () => ac(),
    level: () => master,
    onVolume(fn) { volumeHooks.push(fn); },
    setVolume(v) {
      master = v;
      volumeHooks.forEach((fn) => fn(v));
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
const isRace = (s) => s && s.settings && s.settings.mode === 'course';

/* Visages ajoutés par l'animateur : chaque état de la partie en donne la liste */
let FACES = new Map();
function setFaces(s) {
  FACES = new Map((s.faces || []).map((f) => [f.id, {
    ...f,
    url: `/visage/${s.code}/${f.id}/joie?v=${f.v}`,
    sad: f.sad ? `/visage/${s.code}/${f.id}/triste?v=${f.v}` : null,
  }]));
}
const faceOf = (look) => {
  if (!look || !look.face) return null;
  if (DRAWN_BY_ID.has(look.face)) return { drawn: DRAWN_BY_ID.get(look.face), fit: GENERIC_FIT };
  return FACES.get(look.face) || null;
};

// Vignette du joueur : son visage (avec la toque en course), sinon sa mascotte
function face(p, race, mood = 'joie') {
  const f = faceOf(p.look);
  if (!f && !race) return ball(p.avatar);
  const box = el('span', `av face-av ${race ? 'capped' : ''}`);
  box.innerHTML = faceSvg(p.look, f, { cap: race, mood, seed: p.name });
  return box;
}

// Le jockey debout sur son cheval (paddock, podium, téléphone)
function standingJockey(p, mood = 'joie') {
  const box = el('span', 'stand-jockey');
  box.innerHTML = horseSvg(p.look, { pose: 'debout', face: faceOf(p.look), seed: p.name, mood });
  return box;
}

// Haie de steeple : poteaux blancs arrondis, barre rayée qui tombe, haie de buis, ombre sur la pelouse
let hurdleUid = 0;
function hurdleSvg() {
  const u = `hd${++hurdleUid}`;
  return `<svg viewBox="0 0 40 50" aria-hidden="true"><g class="nrl"><path d="M4 50V8M36 50V8" stroke="#f4f1ea" stroke-width="4" stroke-linecap="round"/><path d="M4 50V8M36 50V8" stroke="#c8c2b4" stroke-width="1.4" stroke-linecap="round" transform="translate(1.2 0)"/><g class="bar"><rect x="0" y="8" width="40" height="6" rx="2.5" fill="#fff"/><path d="M6 8h6v6H6zM18 8h6v6h-6zM30 8h6v6h-6z" fill="#e5232b"/></g><rect x="2" y="22" width="36" height="4" rx="2" fill="#fff" opacity=".9"/><path d="M0 50c2-14 8-19 20-19s18 5 20 19z" fill="#2c7a35"/><path d="M5 50c2-10 7-13 15-13s13 3 15 13z" fill="#3fa64b"/><path d="M10 40c3-3 6-4 10-4" stroke="#6cc96f" stroke-width="2" fill="none" stroke-linecap="round"/></g><g class="rl">
<defs><linearGradient id="${u}p" x1="0" x2="1"><stop offset="0" stop-color="#b9b3a6"/><stop offset=".35" stop-color="#fff"/><stop offset="1" stop-color="#9c9688"/></linearGradient>
<linearGradient id="${u}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#e9e5dc"/><stop offset="1" stop-color="#a8a294"/></linearGradient>
<linearGradient id="${u}r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff6b6f"/><stop offset=".55" stop-color="#e5232b"/><stop offset="1" stop-color="#8f1015"/></linearGradient>
<radialGradient id="${u}h" cx=".45" cy=".3" r=".75"><stop offset="0" stop-color="#7fd77f"/><stop offset=".55" stop-color="#2f9a45"/><stop offset="1" stop-color="#16602a"/></radialGradient></defs>
<ellipse cx="22" cy="49.4" rx="21" ry="2.2" fill="rgba(0,0,0,.35)"/>
<rect x="2.2" y="7" width="4" height="43" rx="2" fill="url(#${u}p)"/><rect x="34" y="7" width="4" height="43" rx="2" fill="url(#${u}p)"/>
<circle cx="4.2" cy="7.4" r="2.3" fill="#fff"/><circle cx="36" cy="7.4" r="2.3" fill="#fff"/>
<rect x="2" y="21.6" width="36" height="4.2" rx="2" fill="url(#${u}b)"/>
<g class="bar"><rect x="0" y="8" width="40" height="6.2" rx="3" fill="url(#${u}b)" stroke="rgba(0,0,0,.25)" stroke-width=".4"/><path d="M6 8h6v6.2H6zM18 8h6v6.2h-6zM30 8h6v6.2h-6z" fill="url(#${u}r)"/><path d="M2 9.4h36" stroke="#fff" stroke-width=".8" opacity=".8" stroke-linecap="round"/></g>
<path d="M0 50c1.6-13 8-19.4 20-19.4S38.4 37 40 50z" fill="url(#${u}h)"/>
<g fill="#9be39b" opacity=".55"><circle cx="12" cy="38" r="1.3"/><circle cx="18" cy="34.4" r="1.2"/><circle cx="25" cy="35.6" r="1.3"/><circle cx="9" cy="44" r="1.1"/><circle cx="30" cy="40.6" r="1.2"/></g>
<g fill="#0f4a1e" opacity=".45"><circle cx="16" cy="44.6" r="1.4"/><circle cx="27" cy="46" r="1.3"/><circle cx="33" cy="47" r="1.2"/><circle cx="21" cy="40.6" r="1.1"/></g>
${NOEL ? NOEL_HURDLE : ''}</g></svg>`;
}


// Grandes haies (comme sur le serveur) : toutes les 5 haies, la rivière puis le mur
const bigHurdle = (k) => (k % 5 === 0 ? ((k / 5) % 2 ? 'riviere' : 'mur') : null);
// La rivière : une haie de brousse, puis un bassin d'eau qui scintille
function riverSvg() {
  const u = `rv${++hurdleUid}`;
  return `<svg viewBox="0 0 100 50" aria-hidden="true"><defs>
<linearGradient id="${u}w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fd3ff"/><stop offset=".5" stop-color="#2f8fd8"/><stop offset="1" stop-color="#155a9c"/></linearGradient>
<radialGradient id="${u}h" cx=".45" cy=".3" r=".8"><stop offset="0" stop-color="#9ccf6a"/><stop offset=".6" stop-color="#4f8a2d"/><stop offset="1" stop-color="#2d5a17"/></radialGradient></defs>
<path d="M30 47c6-4 18-5 34-5s30 1 36 5c-4 3-18 4-36 4s-30-1-34-4z" fill="url(#${u}w)"/>
<path class="ripple" d="M44 45.5h14M66 44h16M52 48h20" stroke="#dff4ff" stroke-width="1.1" stroke-linecap="round" opacity=".8"/>
<ellipse cx="22" cy="49.3" rx="20" ry="2" fill="rgba(0,0,0,.35)"/>
<path d="M4 50V20M40 50V20" stroke="#f4f1ea" stroke-width="3.4" stroke-linecap="round"/>
<g class="bar"><path d="M2 22c3-9 9-13 20-13s17 4 20 13z" fill="url(#${u}h)"/><path d="M6 20l3-7M12 18l2-9M19 16l1-9M26 17l-1-9M33 18l-2-8M38 20l-3-7" stroke="#6b4a1f" stroke-width="1" stroke-linecap="round"/></g>
<path d="M2 50c1-15 8-24 20-24s19 9 20 24z" fill="url(#${u}h)"/>${NOEL ? NOEL_SNOWCAP : ''}
<g class="splash" fill="#dff4ff"><circle cx="58" cy="38" r="2.4"/><circle cx="66" cy="33" r="1.8"/><circle cx="73" cy="38" r="2.2"/><circle cx="62" cy="29" r="1.3"/></g>
</svg>`;
}
// Noël : neige sur la haie, houx en haut des poteaux, nœud rouge sur la barre
const NOEL_SNOWCAP = '<path d="M5 33.6c3-4.6 9.4-7.4 17-7.4s14 2.8 17 7.4c-2.4-1.2-4.4-.6-6 .6-1.8-1.8-4.4-1.4-6 .2-1.8-1.6-4.6-1.6-6.4 0-1.8-1.4-4.2-1.6-6 0-2.2-1.6-6-1.6-9.6-.8z" fill="#fbfdff"/><path d="M8 32.4c4-3 8.6-4.4 14-4.4" stroke="#fff" stroke-width=".8" fill="none" opacity=".8"/>';
const NOEL_HOLLY = (x, y) => `<path d="M${x} ${y}c-3.2-.4-5-2-5.6-4 2 .6 2.8-.8 4.2-.4-.2-1.6 1-2.6 1.4-3.8.4 1.4 1.8 2.2 1.4 3.8 1.4-.4 2.2 1 4.2.4-.6 2-2.4 3.6-5.6 4z" fill="#1f7a34" stroke="#0e4a1c" stroke-width=".3"/><circle cx="${x - 0.9}" cy="${y - 0.6}" r="1.1" fill="#d1162e"/><circle cx="${x + 0.9}" cy="${y - 0.4}" r="1.1" fill="#e23a3a"/><circle cx="${x}" cy="${y + 0.8}" r="1.1" fill="#b30f26"/>`;
const NOEL_HURDLE = `${NOEL_SNOWCAP.replace('M5 33.6', 'M1 37').replace('7.4s14', '8.6s14')}${NOEL_HOLLY(4.2, 7)}${NOEL_HOLLY(36, 7)}
<path d="M20 11c-3-3.6-7-3.4-6.6-.4.3 2.2 3.6 2.2 6.6.4zM20 11c3-3.6 7-3.4 6.6-.4-.3 2.2-3.6 2.2-6.6.4z" fill="#d1162e" stroke="#7a0a19" stroke-width=".4"/><path d="M19.4 11.4l-2.6 6.2M20.6 11.4l2.6 6.2" stroke="#d1162e" stroke-width="1.4" stroke-linecap="round"/><circle cx="20" cy="11" r="1.5" fill="#a50d24"/>`;
// Noël : le mur est une pile de paquets cadeaux, coiffée de neige
function giftWall() {
  const colors = ['#d1162e', '#1f8a3b', '#f2c14e', '#2f6fff', '#ffffff', '#8e44ad'];
  const ribbon = ['#f2c14e', '#d1162e', '#d1162e', '#f2c14e', '#d1162e', '#f2c14e'];
  const boxes = [[2, 36, 16, 14], [18, 34, 15, 16], [33, 37, 17, 13], [4, 22, 13, 14], [17, 20, 17, 14], [34, 24, 15, 13]];
  return boxes.map(([x, y, w, h], k) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx=".8" fill="${colors[k]}" stroke="rgba(0,0,0,.3)" stroke-width=".5"/>`
    + `<rect x="${x + w / 2 - 1.1}" y="${y}" width="2.2" height="${h}" fill="${ribbon[k]}"/><rect x="${x}" y="${y + h / 2 - 1.1}" width="${w}" height="2.2" fill="${ribbon[k]}"/>`
    + `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx=".8" fill="url(#gwshade)" opacity=".35"/>`).join('')
    + '<defs><linearGradient id="gwshade" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient></defs>';
}
// Le mur : un mur de briques coiffé de briques blanches, qui tombent quand un cheval s'y heurte
function wallSvg() {
  const u = `mr${++hurdleUid}`;
  let bricks = '';
  for (let r = 0; r < 6; r++) for (let c = -1; c < 4; c++) {
    const x = 2 + c * 12 + (r % 2 ? 6 : 0);
    const x1 = Math.max(2, x);
    const x2 = Math.min(50, x + 11.4);
    if (x2 - x1 > 1 && !NOEL) bricks += `<rect x="${x1}" y="${20 + r * 5}" width="${x2 - x1}" height="4.4" rx=".6" fill="url(#${u}b)"/>`;
  }
  return `<svg viewBox="0 0 52 50" aria-hidden="true"><defs>
<linearGradient id="${u}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9765a"/><stop offset="1" stop-color="#8e3a24"/></linearGradient>
<linearGradient id="${u}t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#b9b5ab"/></linearGradient></defs>
<ellipse cx="27" cy="49.4" rx="25" ry="2.2" fill="rgba(0,0,0,.35)"/>
${NOEL ? giftWall() : `<rect x="2" y="19.5" width="48" height="30.5" fill="#efe6d6"/>${bricks}`}
<g class="bar">${NOEL ? '<path d="M1 19.6c1-5 4-7.2 8-7.4 2.4-2.4 6-2.6 8.4-.6 2.6-2 6.4-1.8 8.8.4 2.6-1.8 6.4-1.6 8.6.6 3.4-1 7.6.6 8.6 4.2.8 1.4 1 2.4 1 2.8z" fill="#fbfdff" stroke="#c9d6e2" stroke-width=".5"/>' : ''}<rect x="1" y="12" width="16" height="7" rx="1.2" fill="url(#${u}t)"${NOEL ? ' opacity="0"' : ''}/><rect x="18" y="12" width="16" height="7" rx="1.2" fill="url(#${u}t)"${NOEL ? ' opacity="0"' : ''}/><rect x="35" y="12" width="16" height="7" rx="1.2" fill="url(#${u}t)"${NOEL ? ' opacity="0"' : ''}/></g>
</svg>`;
}

/* Course aux points : une haie tous les 1 000 points (la haie n° k est au point (k − ½) × 1 000), l'arrivée après la dernière.
   Une seule vue, pendant la question comme à la correction : la caméra cadre les deux haies qui entourent le cheval de tête
   (ou, sur le téléphone, le cheval du joueur). À la correction, elle le suit : le décor défile au rythme de sa course.
   --p = position d'un cheval, en haies (1 = 1 000 points) ; --cam = début de la vue ; --V = largeur de la vue (en haies). */
const hurdlesOf = (score, total) => Math.max(0, Math.min(total, Math.floor((score + 500) / 1000)));
const racePts = (score) => `${Math.round(score).toLocaleString('fr-FR')} pts`;
const raceLabel = (score, total) => `${Math.round(score).toLocaleString('fr-FR')} pts · ${hurdlesOf(score, total)} ${hurdlesOf(score, total) > 1 ? 'haies' : 'haie'}`;
const hashText = (t) => [...String(t || '')].reduce((h, ch) => (h * 31 + ch.codePointAt(0)) >>> 0, 7);
/* Le saut en plusieurs temps : approche, appel, suspension au-dessus de la barre, réception, reprise du galop.
   Les décalages (0 à 1) découpent la fenêtre du saut, qui va de JUMP_HALF haie avant la barre à JUMP_HALF après (0,5 = au-dessus). */
const JUMP_HALF = 0.3;
const JUMP = {
  // le cheval entier : hauteur (en % de sa taille) et bascule
  body: [[0, '0%', 0], [0.16, '2%', -4], [0.34, '-16%', -18], [0.5, '-38%', -3], [0.68, '-24%', 12], [0.8, '0%', 6], [0.9, '1.5%', -2], [1, '0%', 0]],
  // antérieurs : épaule, puis genou (replié bien serré au-dessus de la barre)
  foreUp: [[0, -20], [0.16, -8], [0.34, -76], [0.5, -86], [0.68, -46], [0.8, -24], [0.9, 2], [1, 12]],
  foreLo: [[0, 0], [0.16, 22], [0.34, 120], [0.5, 128], [0.68, 40], [0.8, -4], [0.9, 0], [1, 20]],
  // postérieurs : sous le ventre à l'appel, tendus vers l'arrière au-dessus de la barre, ramenés à la réception
  hindUp: [[0, -10], [0.16, -26], [0.34, 30], [0.5, 56], [0.68, 30], [0.8, -12], [0.9, -28], [1, -10]],
  hindLo: [[0, 0], [0.16, 10], [0.34, 16], [0.5, -6], [0.68, -60], [0.8, -76], [0.9, 0], [1, 0]],
  // encolure : la tête se relève à l'approche, s'allonge au-dessus de la barre, se redresse à la réception
  neck: [[0, 0], [0.16, -9], [0.34, -4], [0.5, 9], [0.68, 5], [0.8, -7], [1, 0]],
  tail: [[0, 0], [0.34, 8], [0.5, -22], [0.68, -12], [0.8, 12], [1, 0]],
  // jockey : couché sur l'encolure au-dessus de la barre, en arrière à la réception (x, y, angle)
  rider: [[0, 0, 0, 0], [0.16, 0, 0, -3], [0.34, 3, -1, -14], [0.5, 4, -1, -18], [0.68, 2, 0, -8], [0.8, -2, 1, 8], [0.9, -1, 0, 3], [1, 0, 0, 0]],
};
const jumpRot = (list) => list.map(([offset, a]) => ({ offset, transform: `rotate(${a}deg)` }));
function jumpAnimation(runner, { duration = 1000 } = {}) {
  const t = { duration, easing: 'linear' };
  const each = (sel, frames) => runner.querySelectorAll(sel).forEach((n) => n.animate(frames, t));
  runner.animate(JUMP.body.map(([offset, y, a]) => ({ offset, translate: `-50% ${y}`, rotate: `${a}deg` })), { ...t, easing: 'ease-in-out' });
  each('.front', jumpRot(JUMP.foreUp));
  each('.front .knee', jumpRot(JUMP.foreLo));
  each('.back', jumpRot(JUMP.hindUp));
  each('.back .knee', jumpRot(JUMP.hindLo));
  each('.nibble', jumpRot(JUMP.neck));
  each('.tail', jumpRot(JUMP.tail));
  each('.jockey', JUMP.rider.map(([offset, x, y, a]) => ({ offset, transform: `translate(${x}px, ${y}px) rotate(${a}deg)` })));
}

// Option « Décor de Noël » : la classe « noel » sur la page (neige, guirlandes, décor) et NOEL pour les dessins des chevaux
function applyNoel(s) {
  const on = !!(s && s.settings && s.settings.noel);
  if (on !== NOEL) {
    NOEL = on;
    document.querySelectorAll('.lanes').forEach((b) => { delete b.dataset.key; }); // redessiner les chevaux
  }
  document.body.classList.toggle('noel', on);
}

/* La chute, en plusieurs temps : le cheval prend son appel, les antérieurs accrochent la barre, il pique du nez
   (l'arrière-main se soulève), tombe sur le poitrail, glisse, puis l'arrière-main retombe ; il finit couché, jambes repliées,
   et relève la tête, sonné. Le jockey est éjecté par-dessus l'encolure, fait une culbute, roule et se retrouve assis.
   Chaque ligne : [instant (0 → 1), valeurs…]. L'instant 0,16 est le choc contre la barre (FALL_HIT). */
const FALL_LEAD = 380; // l'appel commence 0,38 s avant le choc
const FALL = {
  // le cheval entier : décalage (en % de sa largeur), hauteur (en % de sa taille), bascule
  body: [[0, 0, 0, 0], [0.08, 0, -4, -8], [0.16, 1, -7, -2], [0.24, 2, -2, 22], [0.31, 4, 6, 32], [0.37, 6, 12, 26], [0.44, 8, 19, 12], [0.52, 9.2, 22, 2], [0.58, 9.6, 20, 6], [0.66, 9.9, 21.3, 4], [1, 9.9, 21.3, 4]],
  foreUp: [[0, -20], [0.08, -60], [0.16, -40], [0.24, 10], [0.31, 30], [0.37, 40], [0.52, 30], [1, 30]],
  foreLo: [[0, 0], [0.08, 100], [0.16, 60], [0.24, 110], [0.37, 130], [1, 125]],
  hindUp: [[0, -10], [0.08, 25], [0.16, 40], [0.24, 30], [0.31, 10], [0.44, -20], [0.52, -50], [1, -50]],
  hindLo: [[0, 0], [0.08, 10], [0.16, -10], [0.24, -30], [0.44, -60], [0.52, -110], [1, -110]],
  neck: [[0, 0], [0.08, -10], [0.16, -4], [0.24, 18], [0.31, 28], [0.37, 20], [0.44, 30], [0.52, 26], [0.66, 10], [0.8, -6], [1, -6]],
  tail: [[0, 0], [0.16, -10], [0.24, -50], [0.31, -60], [0.44, -20], [0.52, 10], [0.6, -5], [1, 8]],
  // le jockey (x, y, angle) : éjecté, culbute, roule, s'assoit
  rider: [[0, 0, 0, 0], [0.08, 0, -1, -10], [0.16, 2, -3, -12], [0.22, 12, -22, 30], [0.3, 30, -36, 110], [0.38, 48, -26, 210], [0.46, 62, 2, 300], [0.52, 68, 24, 350], [0.58, 72, 20, 372], [0.66, 74, 27, 362], [1, 74, 27, 358]],
};
const FALL_HIT = 0.16;
function fallAnimation(runner, { duration = 2400 } = {}) {
  const t = { duration, easing: 'linear' };
  const anims = [];
  const each = (sel, frames) => runner.querySelectorAll(sel).forEach((n) => anims.push(n.animate(frames, t)));
  anims.push(runner.animate(FALL.body.map(([offset, x, y, a]) => ({ offset, translate: `${-50 + x}% ${y}%`, rotate: `${a}deg` })), t));
  each('.front', jumpRot(FALL.foreUp));
  each('.front .knee', jumpRot(FALL.foreLo));
  each('.back', jumpRot(FALL.hindUp));
  each('.back .knee', jumpRot(FALL.hindLo));
  each('.nibble', jumpRot(FALL.neck));
  each('.tail', jumpRot(FALL.tail));
  each('.jockey', FALL.rider.map(([offset, x, y, a]) => ({ offset, transform: `translate(${x}px, ${y}px) rotate(${a}deg)` })));
  return anims;
}

/* L'arrêt et le broutage : le galop ralentit jusqu'à l'arrêt (les foulées s'espacent et raccourcissent),
   le cheval se redresse un instant (« ho ! »), puis baisse l'encolure jusqu'à l'herbe ; ensuite il broute
   en boucle (classe « graze » : il tire sur l'herbe et mâche, la queue chasse les mouches, le jockey boude). */
const GAIT = {
  // les courbes du galop (les mêmes que dans la feuille de style), pour les ralentir pas à pas
  foreUp: [[0, -30], [0.18, -6], [0.34, 22], [0.48, 30], [0.66, 2], [0.84, -40], [1, -30]],
  foreLo: [[0, -6], [0.18, 0], [0.34, 14], [0.48, 78], [0.66, 92], [0.84, 14], [1, -6]],
  hindUp: [[0, -30], [0.2, -4], [0.38, 32], [0.52, 38], [0.7, 6], [0.88, -36], [1, -30]],
  hindLo: [[0, 4], [0.2, 0], [0.38, 10], [0.52, -52], [0.7, -70], [0.88, -10], [1, 4]],
  torso: [[0, -2], [0.25, 0], [0.45, 4], [0.72, -1.5], [1, -2]],
};
const LEG_OFFSET = { 'far back': 0, 'near back': 0.11, 'far front': 0.3, 'near front': 0.41 };
function gaitAt(curve, f) {
  const x = ((f % 1) + 1) % 1;
  for (let i = 1; i < curve.length; i++) {
    const [a, va] = curve[i - 1];
    const [b, vb] = curve[i];
    if (x <= b) return va + ((vb - va) * (x - a)) / (b - a);
  }
  return curve[0][1];
}
function stopAndGraze(runner, { duration = 1800, period = 460 } = {}) {
  if (!runner.isConnected) return;
  // Où en est la foulée au moment où l'on arrête l'animation du galop
  const torso = runner.querySelector('.torso');
  const anim = torso && torso.getAnimations()[0];
  const phase0 = anim ? (anim.currentTime % period) / period : 0;
  runner.classList.remove('run');
  const N = 48;
  const phase = (t) => phase0 + ((duration / period) * (1 - (1 - t) ** 2.4)) / 2.4; // la cadence tombe à zéro
  const amp = (t) => (t < 0.45 ? 1 : Math.max(0, 1 - ((t - 0.45) / 0.55) ** 1.3)); // les foulées raccourcissent
  const frames = (curve, off, extra = () => 0) => Array.from({ length: N + 1 }, (_, i) => {
    const t = i / N;
    return { offset: t, transform: `rotate(${(gaitAt(curve, phase(t) - off) * amp(t) + extra(t)).toFixed(2)}deg)` };
  });
  const opts = { duration, easing: 'linear', fill: 'forwards' };
  const anims = [];
  runner.querySelectorAll('.leg').forEach((leg) => {
    const off = LEG_OFFSET[[...leg.classList].filter((c) => c !== 'leg').join(' ')] ?? 0;
    const front = leg.classList.contains('front');
    anims.push(leg.animate(frames(front ? GAIT.foreUp : GAIT.hindUp, off), opts));
    anims.push(leg.querySelector('.knee').animate(frames(front ? GAIT.foreLo : GAIT.hindLo, off), opts));
  });
  // Le corps : le balancement s'éteint, puis le cheval se redresse un peu à l'arrêt
  const whoa = (t) => (t > 0.7 ? -6 * Math.sin(((t - 0.7) / 0.3) * Math.PI) : 0);
  if (torso) anims.push(torso.animate(frames(GAIT.torso, 0, whoa), opts));
  // L'encolure : la tête se relève à l'arrêt, puis descend jusqu'à l'herbe
  const lower = 900;
  runner.querySelectorAll('.neck').forEach((n) => anims.push(n.animate([
    { offset: 0, transform: 'rotate(0deg)' },
    { offset: 0.62, transform: 'rotate(-8deg)' },
    { offset: 0.78, transform: 'rotate(-6deg)' },
    { offset: 1, transform: 'rotate(95deg)' },
  ], { duration: duration + lower, easing: 'ease-in-out', fill: 'forwards' })));
  // Le jockey part un peu en avant quand le cheval pile
  const jockey = runner.querySelector('.jockey');
  if (jockey) anims.push(jockey.animate([
    { offset: 0, transform: 'none' }, { offset: 0.72, transform: 'none' },
    { offset: 0.85, transform: 'translate(3px, -1px) rotate(-8deg)' }, { offset: 1, transform: 'none' },
  ], { duration, easing: 'ease-out' }));
  // La tête touche l'herbe : il broute
  setTimeout(() => {
    runner.classList.add('graze');
    anims.forEach((a) => a.cancel());
  }, duration + lower);
}

const RACE_SPAN = 2.2; // la vue montre toujours la haie d'avant et celle d'après
const RACE_MIN_CAM = -1.1; // un peu d'herbe avant le départ
const RACE_VIEW = { cam: 0, follow: true };
const camFor = (pos, total) => Math.min(total + 1.1 - RACE_SPAN, Math.max(RACE_MIN_CAM, pos - RACE_SPAN / 2));
let lastJumpSound = 0;

// lanes : { name, look, pos, from, score, jump, fallAt, fallCause, shield, miss, me }
// camera : 'leader' (grand écran) ou 'me' (le cheval du joueur) ; gallop : pendant la question, les chevaux galopent sur place
function renderRace(box, lanes, total, { animate = false, key = '', onSound, camera = 'leader', gallop = false, controls = null } = {}) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  box.style.setProperty('--lanes', lanes.length);
  box.classList.add('fixed');
  box.classList.toggle('treadmill', gallop && !matchMedia('(prefers-reduced-motion: reduce)').matches);
  // Le cheval que suit la caméra
  const focus = camera === 'me' ? lanes.find((l) => l.me) || lanes[0] : lanes.reduce((a, l) => (l.pos > a.pos ? l : a), lanes[0]);
  const focusFrom = focus ? (focus.from ?? focus.pos) : 0;
  const cam = raceCamera(box, focus ? focus.pos : 0, total, controls);
  let falls = 0;
  let moves = 0;
  let grazes = 0;
  let grazeAt = Infinity; // le premier cheval qui s'arrête pour brouter (ms)
  let camAnim = null; // durée et départ du mouvement du cheval suivi, pour faire défiler le décor avec lui
  let runEnd = 0; // fin de la dernière course (ms) : le galop s'éteint à ce moment-là
  box.replaceChildren(...lanes.map((l, n) => {
    const lane = el('div', `lane ${l.me ? 'me' : ''}`);
    const world = el('div', 'world');
    const start = el('i', 'start');
    start.style.setProperty('--j', 0);
    world.append(start);
    const end = l.pos;
    let begin = l.from === undefined || l.from === null ? end : l.from;
    // Chute alors qu'il était déjà collé à la haie : on le voit quand même arriver dessus
    if (l.jump === 'faute' && end - begin < 0.35) begin = Math.max(0, end - 0.35);
    const hurdles = [];
    for (let j = 1; j <= total; j++) {
      const big = bigHurdle(j);
      const hd = el('i', `hurdle ${big ? `big ${big}` : ''} ${end >= j - 0.5 ? 'passed' : ''}`);
      hd.style.setProperty('--j', j - 0.5);
      hd.innerHTML = big === 'riviere' ? riverSvg() : big === 'mur' ? wallSvg() : hurdleSvg();
      hd.append(el('b', 'num', big === 'riviere' ? `🌊 ${j}` : big === 'mur' ? `🧱 ${j}` : j));
      hurdles.push(hd);
      world.append(hd);
    }
    const finish = el('i', 'finish');
    finish.style.setProperty('--j', total);
    world.append(finish);
    const runner = el('div', 'runner');
    // Mauvaise réponse : le cheval ralentit, s'arrête et broute, le jockey fait triste mine (voir stopAndGraze)
    const grazing = !gallop && l.jump === 'reste' && l.miss;
    runner.innerHTML = horseSvg(l.look, { face: faceOf(l.look), seed: l.name, lite: lanes.length > 14, pose: 'course' }); // très nombreux : sans le filtre de lumière
    // Chaque cheval galope à son rythme (une foulée de 0,42 à 0,5 s), et ses sabots projettent des mottes de terre
    const stride = 0.42 + (hashText(l.name) % 9) / 100;
    runner.style.setProperty('--T', `${stride.toFixed(2)}s`);
    if (gallop) runner.classList.add('run');
    if (grazing) {
      grazes++;
      if (animate && !reduce) {
        runner.classList.add('run');
        grazeAt = Math.min(grazeAt, (n * 173) % 520);
        setTimeout(() => stopAndGraze(runner, { period: stride * 1000 }), (n * 173) % 520);
      } else runner.classList.add('graze');
    }
    runner.insertAdjacentHTML('beforeend', '<div class="clods"><i></i><i></i><i></i><i></i></div>');
    if (l.jump === 'faute') runner.insertAdjacentHTML('beforeend', '<div class="stars"><i>★</i><i>✦</i><i>★</i></div>'); // le jockey sonné
    if (l.shield) runner.classList.add('shielded');
    const dust = el('i', 'dust');
    const tag = el('div', 'tag');
    tag.append(el('b', '', l.name), el('span', '', ` ${l.look ? l.look.horse : ''} · ${raceLabel(l.score ?? end * 1000, total)}`));
    lane.append(world, dust, runner, tag);

    const fell = l.jump === 'faute';
    const target = fell ? hurdles[l.fallAt - 1] : null;
    const water = fell && l.fallCause === 'riviere';
    lane.style.setProperty('--p', end);
    if (end < cam - 0.15) lane.classList.add('behind'); // hors de la vue : l'étiquette reste au bord
    if (fell) falls++;
    if (end !== begin) moves++;
    if (!animate || reduce || gallop || !l.jump || l.jump === 'reste' || begin === end) {
      if (fell) {
        if (target) target.classList.add('down');
        runner.classList.add('fallen');
        if (water) runner.classList.add('wet');
      }
      return lane;
    }

    const delay = (n * 173) % 520;
    const later = (ms, fn) => setTimeout(fn, delay + ms);
    // Recul (peau de banane, pickpocket…) ou demi-tour : le cheval repart vers l'arrière
    if (end < begin) {
      runner.classList.add('run');
      if (l.jump === 'demi') runner.classList.add('reverse');
      const dur = Math.min(2600, 900 + 1400 * (begin - end));
      lane.animate([{ '--p': begin }, { '--p': end }], { duration: dur, delay, easing: 'ease-in-out', fill: 'backwards' });
      if (l === focus) camAnim = { duration: dur, delay, easing: 'ease-in-out' };
      runEnd = Math.max(runEnd, delay + dur);
      later(dur, () => runner.classList.remove('run', 'reverse'));
      return lane;
    }
    runner.classList.add('run');
    const dist = end - begin;
    const run = Math.min(4200, Math.max(1100, 900 + 1500 * dist));
    // Les sauts en plusieurs temps, à chaque haie franchie (voir jumpAnimation) ; en cas de chute, avant la haie fatale
    const span = fell ? Math.max(1000, run) : run; // durée du trajet du cheval
    for (let j = 1; j <= total; j++) {
      const h = j - 0.5;
      if (h <= begin || h > end) continue;
      const from = Math.max(0, (h - JUMP_HALF - begin) / dist) * span;
      const to = Math.min(1, (h + JUMP_HALF - begin) / dist) * span;
      const dur = Math.max(450, to - from);
      later(from, () => {
        runner.classList.add('air');
        jumpAnimation(runner, { duration: dur });
        // Le bruit du saut (pas plus d'un tous les 0,2 s, même si plusieurs chevaux sautent ensemble)
        if (onSound && Date.now() - lastJumpSound > 200) {
          lastJumpSound = Date.now();
          onSound('saut');
        }
      });
      later(from + dur * 0.82, () => { dust.classList.remove('puff'); dust.getBoundingClientRect(); dust.classList.add('puff', 'small'); });
      later(from + dur * 0.9, () => runner.classList.remove('air'));
    }
    if (!fell) {
      lane.animate([{ '--p': begin }, { '--p': end }], { duration: run, delay, easing: 'cubic-bezier(.25,.1,.4,1)', fill: 'backwards' });
      if (l === focus) camAnim = { duration: run, delay, easing: 'cubic-bezier(.25,.1,.4,1)' };
      runEnd = Math.max(runEnd, delay + run);
      if (dist > 1.2) runner.classList.add('boost');
      later(run, () => runner.classList.remove('run', 'boost'));
      return lane;
    }
    // La chute en plusieurs temps (voir fallAnimation) : l'appel, le choc contre la barre, la culbute, le cheval couché et sonné
    const hit = span;
    lane.animate([{ '--p': begin }, { '--p': end }], { duration: hit, delay, easing: 'cubic-bezier(.3,.1,.7,1)', fill: 'backwards' });
    if (l === focus) camAnim = { duration: hit, delay, easing: 'cubic-bezier(.3,.1,.7,1)' };
    runEnd = Math.max(runEnd, delay + hit);
    const fallMs = FALL_LEAD / FALL_HIT;
    later(hit - FALL_LEAD, () => {
      runner.classList.add('air');
      fallAnimation(runner, { duration: fallMs });
    });
    later(hit, () => {
      if (target) target.classList.add('down');
      runner.classList.add('trip');
      if (onSound && falls <= 3) onSound(water ? 'plouf' : l.fallCause === 'mur' ? 'mur' : 'chute');
    });
    later(hit + fallMs * (0.37 - FALL_HIT), () => { dust.classList.add(water ? 'splash' : 'puff'); });
    later(hit + fallMs * (1 - FALL_HIT), () => {
      runner.classList.remove('run', 'air', 'trip');
      runner.classList.add('fallen');
      if (water) runner.classList.add('wet');
    });
    return lane;
  }));
  // Le décor sur plusieurs plans : en haut (ciel, collines, tribunes, lice) et la lice du premier plan
  const scenery = el('div', 'scenery');
  scenery.innerHTML = '<i class="sc-sky"></i><i class="sc-hills"></i><i class="sc-stands"></i><i class="sc-rail"></i>';
  box.prepend(scenery);
  box.append(el('div', 'frontrail'));
  // Le décor défile avec le cheval suivi, du début à la fin de sa course
  if (animate && !reduce && !gallop && camAnim && RACE_VIEW.follow) {
    const from = camFor(focusFrom, total);
    if (Math.abs(from - cam) > 0.01) box.animate([{ '--cam': from }, { '--cam': cam }], { ...camAnim, fill: 'backwards' });
  }
  if (animate && onSound && !reduce && !gallop) {
    if (moves || falls) onSound('galop', runEnd); // le galop, jusqu'à la fin de la dernière course
    if (grazes && grazeAt < Infinity) setTimeout(() => onSound('broute'), grazeAt); // quand le premier commence à ralentir
  }
  box.dataset.key = key;
}

/* La vue : elle suit le cheval de tête (ou celui du joueur). Sur le grand écran, on peut reculer pour voir les autres
   (ascenseur, glisser à la souris ou au doigt) ; « Suivre la tête » y ramène. Rend la position de la vue. */
function raceCamera(box, pos, total, controls) {
  const V = RACE_VIEW;
  const maxCam = total + 1.1 - RACE_SPAN;
  const clampCam = (c) => Math.min(maxCam, Math.max(RACE_MIN_CAM, c));
  const apply = () => {
    box.style.setProperty('--V', RACE_SPAN);
    box.style.setProperty('--cam', V.cam);
    if (controls) {
      const range = controls.querySelector('input[type=range]');
      range.max = Math.max(0, maxCam - RACE_MIN_CAM);
      range.value = V.cam - RACE_MIN_CAM;
      controls.querySelector('[data-follow]').setAttribute('aria-pressed', V.follow);
    }
  };
  if (!controls) V.follow = true; // téléphone : toujours sur son cheval
  V.cam = V.follow ? camFor(pos, total) : clampCam(V.cam);
  box.dataset.lead = pos;
  apply();
  if (!controls || controls.dataset.ready) return V.cam;
  controls.dataset.ready = '1';
  controls.querySelector('[data-follow]').onclick = () => {
    V.follow = true;
    V.cam = camFor(Number(box.dataset.lead) || 0, total);
    apply();
  };
  controls.querySelector('input[type=range]').oninput = (e) => {
    V.follow = false;
    V.cam = clampCam(Number(e.target.value) + RACE_MIN_CAM);
    box.classList.add('dragging');
    apply();
    box.classList.remove('dragging');
  };
  // Glisser la piste à la souris ou au doigt
  let drag = null;
  box.onpointerdown = (e) => {
    drag = { x: e.clientX, cam: V.cam, w: box.clientWidth };
    box.classList.add('dragging');
  };
  box.onpointermove = (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) < 3) return;
    V.follow = false;
    V.cam = clampCam(drag.cam - (dx / drag.w) * RACE_SPAN);
    apply();
  };
  box.onpointerup = box.onpointercancel = box.onpointerleave = () => {
    drag = null;
    box.classList.remove('dragging');
  };
  box.onwheel = (e) => {
    if (!e.deltaX && !e.shiftKey) return;
    e.preventDefault();
    V.follow = false;
    V.cam = clampCam(V.cam + ((e.deltaX || e.deltaY) / box.clientWidth) * RACE_SPAN);
    apply();
  };
  return V.cam;
}

/* Hippodrome vu de haut : une piste ovale, une haie tous les 1 000 points, le visage de chaque joueur comme repère.
   Le plus avancé passe au premier plan. À la correction, les visages glissent de leur ancienne place à la nouvelle. */
const HIPPO_PATH = 'M200 172 L300 172 A72 72 0 0 0 300 28 L100 28 A72 72 0 0 0 100 172 Z';
let hippoPathEl = null;
function hippoPoint(f, offset) {
  if (!hippoPathEl) {
    hippoPathEl = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    hippoPathEl.setAttribute('d', HIPPO_PATH);
  }
  const len = hippoPathEl.getTotalLength();
  const at = ((f % 1) + 1) % 1 * len;
  const p = hippoPathEl.getPointAtLength(at);
  const q = hippoPathEl.getPointAtLength(Math.min(len, at + 0.5));
  const dx = q.x - p.x || 0.0001;
  const dy = q.y - p.y;
  const n = Math.hypot(dx, dy) || 1;
  // Décalage vers l'intérieur ou l'extérieur de la piste (chaque joueur a son couloir)
  return { x: p.x - (dy / n) * offset, y: p.y + (dx / n) * offset };
}
// Noël : la piste enneigée, des sapins décorés au milieu et dans les coins, des traces de sabots dans la neige
const HIPPO_NOEL = (() => {
  const fir = (x, y, h) => `<path d="M${x} ${y - h}l${h * 0.32} ${h * 0.5}h${-h * 0.14}l${h * 0.24} ${h * 0.4}h${-h * 0.84}l${h * 0.24} ${-h * 0.4}h${-h * 0.14}z" fill="#1f6e35"/><path d="M${x} ${y - h}l${h * 0.16} ${h * 0.25}h${-h * 0.32}z" fill="#fff"/><rect x="${x - 1}" y="${y - h * 0.1}" width="2" height="${h * 0.14}" fill="#5a3a1e"/><circle cx="${x - h * 0.12}" cy="${y - h * 0.3}" r="1.3" fill="#e23a3a"/><circle cx="${x + h * 0.14}" cy="${y - h * 0.22}" r="1.3" fill="#f2c14e"/><path d="M${x} ${y - h - 3}l.9 1.8 2 .2-1.5 1.3.5 2-1.9-1.1-1.9 1.1.5-2-1.5-1.3 2-.2z" fill="#ffd23f"/>`;
  return `<g class="h-noel">${fir(150, 92, 20)}${fir(250, 92, 20)}${fir(165, 128, 14)}${fir(235, 128, 14)}${fir(-1, 30, 16)}${fir(401, 30, 16)}${fir(4, 196, 14)}${fir(396, 196, 14)}</g>`;
})();
function renderHippodrome(box, players, total, { me = null, animate = false, key = '' } = {}) {
  box.hidden = !players.length;
  if (!players.length) return;
  const shape = JSON.stringify([total, NOEL, players.map((p) => [p.id || p.name, p.look, p.avatar])]);
  if (box.dataset.shape !== shape) {
    box.dataset.shape = shape;
    const ticks = [];
    for (let k = 1; k <= total; k++) {
      const f = (k - 0.5) / total;
      const a = hippoPoint(f, -17);
      const b = hippoPoint(f, 17);
      const t = hippoPoint(f, total > 20 ? -26 : -27);
      ticks.push(`<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" class="h-hurdle"/>`);
      if (total <= 20 || k % 5 === 0) ticks.push(`<text x="${t.x.toFixed(1)}" y="${(t.y + 3).toFixed(1)}" class="h-num">${k}</text>`);
    }
    box.innerHTML = `<svg class="hippo-track" viewBox="-6 -6 412 212" aria-hidden="true">
      <defs><linearGradient id="hgrass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${NOEL ? '#f3f8fc' : '#3fae5f'}"/><stop offset="1" stop-color="${NOEL ? '#cddbe8' : '#23783d'}"/></linearGradient>
      <linearGradient id="hturf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${NOEL ? '#e4ebf2' : '#c79a62'}"/><stop offset="1" stop-color="${NOEL ? '#b7c6d4' : '#9a6d3c'}"/></linearGradient></defs>
      <rect x="-6" y="-6" width="412" height="212" rx="40" fill="url(#hgrass)"/>
      <path d="${HIPPO_PATH}" fill="none" stroke="rgba(0,0,0,.28)" stroke-width="40" transform="translate(0 4)"/>
      <path d="${HIPPO_PATH}" fill="none" stroke="url(#hturf)" stroke-width="38"/>
      <path d="${HIPPO_PATH}" fill="none" stroke="#fff" stroke-width="40" stroke-opacity=".9" class="h-rail"/>
      <path d="${HIPPO_PATH}" fill="none" stroke="url(#hturf)" stroke-width="36"/>
      <path d="${HIPPO_PATH}" fill="none" stroke="rgba(255,255,255,.35)" stroke-width=".8" stroke-dasharray="4 5"/>
      <path d="M128 70 h144 a30 30 0 0 1 0 60 h-144 a30 30 0 0 1 0 -60 z" fill="rgba(255,255,255,.08)"/>
      ${ticks.join('')}
      <g class="h-finish"><rect x="196" y="152" width="8" height="40" fill="#fff"/><path d="M196 152h4v5h-4zM200 157h4v5h-4zM196 162h4v5h-4zM200 167h4v5h-4zM196 172h4v5h-4zM200 177h4v5h-4zM196 182h4v5h-4zM200 187h4v5h-4z" fill="#111"/></g>
      <text x="200" y="104" class="h-label">ARRIVÉE APRÈS ${total} HAIES</text>${NOEL ? HIPPO_NOEL : ''}
    </svg>`;
    box.markers = new Map();
    players.forEach((p, i) => {
      const m = el('div', 'hmark');
      m.append(face(p, true));
      m.title = p.name;
      m.lane = ((i % 4) - 1.5) * 7.5; // son couloir sur la piste
      box.append(m);
      box.markers.set(p.id || p.name, m);
    });
  }
  const place = (m, pos) => {
    const f = Math.min(Math.max(pos, 0), total) / total;
    const pt = hippoPoint(f * 0.999, m.lane);
    m.style.left = `${((pt.x + 6) / 412) * 100}%`;
    m.style.top = `${((pt.y + 6) / 212) * 100}%`;
    m.style.zIndex = String(10 + Math.round(pos * 100)); // le plus avancé au premier plan
    m.dataset.pos = pos;
  };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const run = animate && !reduce && box.dataset.key !== key;
  box.dataset.key = key;
  cancelAnimationFrame(box.raf || 0);
  players.forEach((p) => {
    const m = box.markers.get(p.id || p.name);
    if (!m) return;
    m.classList.toggle('me', !!me && (p.id === me || p.name === me));
    m.classList.toggle('lead', p.pos === Math.max(...players.map((o) => o.pos)) && p.pos > 0);
  });
  if (!run) return players.forEach((p) => place(box.markers.get(p.id || p.name), p.pos));
  // Les visages glissent de leur ancienne place à la nouvelle, au rythme du galop des pistes
  const t0 = performance.now() + 250;
  const dur = 2600;
  const step = (now) => {
    const k = Math.min(1, Math.max(0, (now - t0) / dur));
    const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    players.forEach((p) => {
      const from = p.from ?? p.pos;
      place(box.markers.get(p.id || p.name), from + (p.pos - from) * e);
    });
    if (k < 1) box.raf = requestAnimationFrame(step);
  };
  players.forEach((p) => place(box.markers.get(p.id || p.name), p.from ?? p.pos));
  box.raf = requestAnimationFrame(step);
}

/* Mode d'emploi des bonus (2ᵉ écran avant la course) : pour soi, attaques, pour tous */
function bonusGuide(box, bonuses) {
  const key = JSON.stringify(bonuses.map((b) => b.id));
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  const groups = [
    ['self', '🎁 Pour toi', 'À utiliser sur ton propre cheval.'],
    ['attack', '🎯 Attaques', 'Sur un cheval devant toi : tu le choisis sur ton téléphone.'],
    ['collective', '🌍 Pour tous', 'Sur plusieurs joueurs d’un coup, comme dans Mario Kart.'],
  ];
  box.replaceChildren(...groups.filter(([k]) => bonuses.some((b) => b.kind === k)).map(([k, title, sub]) => {
    const g = el('section', `bg-group ${k}`);
    g.append(el('h2', '', title), el('p', 'bg-sub', sub));
    const list = el('ul', 'bg-list');
    list.append(...bonuses.filter((b) => b.kind === k).map((b, i) => {
      const li = el('li', 'bg-item');
      li.style.animationDelay = `${i * 0.12}s`;
      li.append(el('span', 'bg-icon', b.icon), el('b', '', b.name), el('span', 'bg-text', b.text));
      return li;
    }));
    g.append(list);
    return g;
  }));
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

const ITEM_ICONS = { carotte: '🥕', cravache: '🏇', trefle: '🍀', bouclier: '🛡️', piege: '🪵', banane: '🍌', boulet: '⛓️', demitour: '🔄', pickpocket: '👛', eclair: '⚡', carapace: '🐚', encre: '🐙', lourd: '🌧️' };
const LEVEL_NAMES = { 1: 'Facile', 2: 'Moyen', 3: 'Difficile' };
const ordinal = (n) => (n === 1 ? '1re' : `${n}e`);
// « Pad, Coline et Léa »
const andList = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} et ${list[list.length - 1]}` : list.join(''));
const points = (n) => `${n.toLocaleString('fr-FR')} ${n > 1 ? 'points' : 'point'}`;

/* ---------- L'image souvenir de la soirée : le podium, les trophées et les chiffres de la soirée (PC et téléphones) ---------- */
const svgSized = (svg, x, y, w, h) => svg.replace('<svg ', `<svg x="${x}" y="${y}" width="${w}" height="${h}" `);
const cut = (t, n) => { const a = [...String(t || '')]; return a.length > n ? `${a.slice(0, n - 1).join('')}…` : a.join(''); };
async function urlAsData(url) {
  const blob = await (await fetch(url)).blob();
  return new Promise((ok) => {
    const rd = new FileReader();
    rd.onload = () => ok(rd.result);
    rd.readAsDataURL(blob);
  });
}
// top : les trois premiers (name, score, look, avatar) ; me : { name, rank, count } pour l'image d'un joueur
// Option Noël : l'image souvenir prend un cadre de fête (guirlande de houx et d'ampoules, flocons, « Joyeux Noël ! »)
function noelFrame(W, H, race) {
  let x = '';
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 70; i++) {
    const fx = rnd() * W;
    const fy = rnd() * (race ? 330 : H - 420);
    x += `<circle cx="${fx.toFixed(0)}" cy="${fy.toFixed(0)}" r="${(2 + rnd() * 4).toFixed(1)}" fill="#fff" opacity="${(0.5 + rnd() * 0.45).toFixed(2)}"/>`;
  }
  let wave = 'M0 8';
  for (let k = 0; k < W / 100; k++) wave += ` Q${k * 100 + 50} 34 ${k * 100 + 100} 8`;
  x += `<path d="${wave}" fill="none" stroke="#14592a" stroke-width="18" stroke-linecap="round"/><path d="${wave}" fill="none" stroke="#2e8b45" stroke-width="7" stroke-dasharray="6 9" stroke-linecap="round"/>`;
  const bulbs = ['#ff3b3b', '#ffd23f', '#3ddc84', '#4da3ff', '#ff7ad9'];
  for (let k = 0; k < W / 100; k++) {
    const bx = k * 100 + 50;
    x += `<circle cx="${bx}" cy="30" r="12" fill="${bulbs[k % 5]}" opacity=".3"/><circle cx="${bx}" cy="30" r="7" fill="${bulbs[k % 5]}"/><rect x="${bx - 3.5}" y="19" width="7" height="5" fill="#2b3a2b"/>`;
    x += `<circle cx="${bx + 50}" cy="10" r="5.5" fill="#d1162e"/><circle cx="${bx + 57}" cy="13" r="5.5" fill="#b30f26"/>`;
  }
  x += `<text x="${W / 2}" y="152" text-anchor="middle" font-family="Georgia,serif" font-style="italic" font-weight="700" font-size="38" fill="#c8102e" stroke="#fff" stroke-width="6" paint-order="stroke">Joyeux Noël !</text>`;
  return x;
}
async function souvenirBlob(s, { top, trophies = [], recap = [], me = null, photo = null }) {
  const race = isRace(s);
  const W = 1600;
  const H = 1300;
  const base = 900;
  const slots = [[1, 470, 195], [0, 800, 245], [2, 1130, 160]]; // [place, centre, hauteur de la marche]
  const colors = ['#f6e3a3', '#e9eef2', '#efc29a'];
  const font = 'font-family="Arial,Helvetica,sans-serif"';
  const serif = 'font-family="Georgia,serif"';
  let art = '';
  for (const [k, cx, hh] of slots) {
    const p = top[k];
    if (!p) continue;
    art += `<rect x="${cx - 150}" y="${base - hh}" width="300" height="${hh}" rx="10" fill="${colors[k]}"/>`;
    art += `<text x="${cx}" y="${base - hh + 70}" text-anchor="middle" ${serif} font-size="64" font-weight="700" fill="#0d3b22">${k + 1}</text>`;
    const label = race ? `${cut(p.look.horse, 18)} · ${raceLabel(p.score, s.total)}` : points(p.score);
    art += `<text x="${cx}" y="${base - hh + 112}" text-anchor="middle" ${font} font-size="26" font-weight="700" fill="#0d3b22">${esc(cut(p.name, 18))}</text>`;
    art += `<text x="${cx}" y="${base - hh + 146}" text-anchor="middle" ${font} font-size="20" fill="#2f4f3c">${esc(label)}</text>`;
    const f = faceOf(p.look);
    if (race) art += svgSized(horseSvg(p.look, { pose: 'debout', face: f, seed: p.name, mood: 'joie' }), cx - 215, base - hh - 474, 430, 480);
    else if (f) art += svgSized(faceSvg(p.look, f, { seed: p.name }), cx - 160, base - hh - 360, 320, 360);
    else art += `<text x="${cx}" y="${base - hh - 40}" text-anchor="middle" font-size="200">${esc(p.avatar)}</text>`;
  }
  const bg = race
    ? '<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a9d8f0"/><stop offset="1" stop-color="#e4f3fa"/></linearGradient></defs><rect width="1600" height="330" fill="url(#sky)"/><rect y="260" width="1600" height="70" fill="#cfcfcf"/><rect y="330" width="1600" height="970" fill="#2f8a4a"/><rect y="372" width="1600" height="12" fill="#fff"/><rect y="404" width="1600" height="6" fill="#fff"/>'
    : '<defs><radialGradient id="tv" cx=".5" cy=".3" r=".8"><stop offset="0" stop-color="#3448c8"/><stop offset="1" stop-color="#0a1250"/></radialGradient></defs><rect width="1600" height="1300" fill="url(#tv)"/>';
  // Bandeau du bas : les trophées, puis les chiffres de la soirée
  let band = `<rect x="24" y="${base + 20}" width="${W - 48}" height="${H - base - 120}" rx="22" fill="#06231a" fill-opacity=".82"/>`;
  const tr = trophies.slice(0, 4);
  const tw = (W - 48 - 40 - 20 * Math.max(0, tr.length - 1)) / Math.max(1, tr.length);
  tr.forEach((t, i) => {
    const x = 44 + i * (tw + 20);
    const y = base + 40;
    band += `<rect x="${x}" y="${y}" width="${tw}" height="120" rx="14" fill="#ffffff" fill-opacity=".08" stroke="#f2c14e" stroke-opacity=".55"/>`;
    band += `<text x="${x + 22}" y="${y + 72}" font-size="50">${t.icon}</text>`;
    const room = (px) => Math.max(12, Math.floor((tw - 110) / px)); // caractères qui tiennent dans la carte
    band += `<text x="${x + 92}" y="${y + 40}" ${serif} font-size="26" font-weight="700" fill="#f2c14e">${esc(cut(t.title, room(14)))}</text>`;
    band += `<text x="${x + 92}" y="${y + 74}" ${font} font-size="23" font-weight="700" fill="#ffffff">${esc(cut(andList(t.names), room(13)))}</text>`;
    band += `<text x="${x + 92}" y="${y + 104}" ${font} font-size="18" fill="#cfe3d6">${esc(cut(t.detail, room(9.5)))}</text>`;
  });
  const rc = recap.slice(0, 4);
  const ry = tr.length ? base + 185 : base + 60;
  const rw = (W - 48 - 40) / Math.max(1, rc.length);
  rc.forEach((r, i) => {
    const x = 44 + i * rw;
    band += `<text x="${x + 10}" y="${ry + 30}" font-size="30">${r.icon}</text>`;
    band += `<text x="${x + 58}" y="${ry + 30}" ${serif} font-size="30" font-weight="700" fill="#ffffff">${esc(cut(r.value, 16))}</text>`;
    band += `<text x="${x + 58}" y="${ry + 60}" ${font} font-size="19" font-weight="700" fill="#f2c14e">${esc(cut(r.label, 26))}</text>`;
    band += `<text x="${x + 58}" y="${ry + 86}" ${font} font-size="17" fill="#cfe3d6">${esc(cut(r.detail, 34))}</text>`;
  });
  const title = race ? 'Photo d’arrivée' : 'Les grands gagnants';
  const date = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  // Grand Prix : la photo finish, en vignette dans le coin
  if (race && photo && photo.lanes.length) {
    art += `<rect x="1196" y="14" width="390" height="222" rx="6" fill="#fff" stroke="rgba(0,0,0,.35)"/>`;
    art += svgSized(photoFinishSvg(photo, { date }), 1201, 19, 380, 203);
  }
  const mine = me ? `<text x="${W / 2}" y="${H - 30}" text-anchor="middle" ${serif} font-weight="700" font-size="30" fill="#0d3b22">${esc(cut(me.name, 16))} · ${me.rank === 1 ? 'vainqueur !' : `${ordinal(me.rank)} sur ${me.count}`}</text>` : '';
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${bg}`
    + `<text x="800" y="105" text-anchor="middle" ${serif} font-style="italic" font-weight="700" font-size="84" fill="${race ? '#0d3b22' : '#ffd86b'}">${title}</text>${art}${band}`
    + `<rect y="${H - 80}" width="${W}" height="80" fill="#fbf7ec"/><text x="40" y="${H - 30}" ${serif} font-style="italic" font-size="30" fill="#333">${race ? 'Le Grand Prix' : 'Qui veut gagner des millions'} · Carré Drapeau</text>${mine}<text x="${W - 40}" y="${H - 30}" text-anchor="end" ${serif} font-style="italic" font-size="30" fill="#333">${date}</text></svg>`;
  if (NOEL) svg = svg.replace(/<\/svg>$/, `${noelFrame(W, H, race)}</svg>`);
  // Les visages (photos ajoutées par l'animateur) doivent être intégrés à l'image
  const urls = [...new Set([...svg.matchAll(/href="(\/visage\/[^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&')))];
  for (const u of urls) svg = svg.split(esc(u)).join(await urlAsData(u));
  const img = await new Promise((ok, ko) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = ko;
    i.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  });
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  c.getContext('2d').drawImage(img, 0, 0);
  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}
// Téléphone : la feuille de partage (« Enregistrer l'image ») ; sinon un simple téléchargement
async function saveSouvenir(blob, name) {
  const file = new File([blob], name, { type: 'image/png' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Carré Drapeau' });
      return;
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
  }
  const a = el('a');
  a.download = name;
  a.href = URL.createObjectURL(blob);
  document.body.append(a);
  a.click();
  a.remove();
}

// Une grande haie à portée : on prévient l'écran (meId = null) ou le joueur concerné
function renderBigNear(box, s, meId) {
  const b = s.bigNear;
  const show = !!b && ['vote', 'voted', 'countdown', 'question', 'locked'].includes(s.phase) && (!meId || b.ids.includes(meId));
  box.hidden = !show;
  if (!show) return;
  box.className = `big-near ${b.type}`;
  const what = b.type === 'riviere' ? '🌊 La rivière' : '🧱 Le mur';
  box.textContent = meId
    ? `${what} est devant toi : réponds juste en moins de ${b.seconds} secondes pour la franchir !`
    : `${what} approche pour ${b.names.length > 3 ? `${b.names.slice(0, 3).join(', ')}…` : b.names.join(', ').replace(/, ([^,]*)$/, ' et $1')} : bonne réponse en moins de ${b.seconds} secondes pour la franchir !`;
}

/* ---------- La photo finish du Grand Prix : comme la caméra de l'arrivée, en sépia, la ligne au milieu ----------
   photo = { finished, lanes: [{ id, name, look, rank, d }] }, d = écart avec la ligne en haies (0 pour le vainqueur). */
const PF_LENGTH = 0.3; // une longueur de cheval, en haies (à l'échelle des dessins)
function gapText(d, rank) {
  const gap = Math.max(0, -d);
  if (rank === 1) return 'vainqueur';
  if (gap < 0.01) return 'nez à nez';
  if (gap < 0.05) return 'à une courte tête';
  if (gap < 0.1) return 'à une tête';
  if (gap < 0.2) return 'à une encolure';
  if (gap >= 3) return `à ${Math.round(gap)} haies`;
  const n = Math.max(0.5, Math.round((gap / PF_LENGTH) * 2) / 2);
  const whole = Math.floor(n);
  if (n === 0.5) return 'à une demi-longueur';
  return `à ${whole === 1 ? 'une longueur' : `${whole} longueurs`}${n % 1 ? ' et demie' : ''}`;
}
// « à une encolure » → « d'une encolure » ; « à 2 longueurs » → « de 2 longueurs »
const byGap = (g) => (g.startsWith('à une') ? `d’${g.slice(2)}` : `de ${g.slice(2)}`);
// La phrase qui résume la photo : « Coline gagne d'une encolure devant Pad »
function photoSentence(photo) {
  if (!photo || !photo.lanes.length) return '';
  const [a, b] = photo.lanes;
  const g = b ? gapText(b.d - a.d, 2) : '';
  if (!photo.finished) return `📸 Course arrêtée : ${a.name} était en tête${b && g !== 'nez à nez' ? `, ${byGap(g)} devant ${b.name}` : ''}.`;
  if (!b) return `📸 Photo finish : ${a.name} franchit la ligne en vainqueur.`;
  if (g === 'nez à nez') return `📸 Photo finish : ${a.name} et ${b.name} nez à nez ! ${a.name} l’emporte aux points.`;
  return `📸 Photo finish : ${a.name} gagne ${byGap(g)} devant ${b.name}.`;
}
// La pose d'un cheval sur la photo : en pleine foulée (bonne réponse à la dernière question) ou la tête dans l'herbe (mauvaise réponse)
function photoPose(l) {
  if (l.gait === 'broute') return { graze: true, neck: 95, legs: { 'near back': [-4, -10] } };
  // La foulée « en extension », celle qu'on retient d'un cheval lancé : antérieurs projetés loin devant,
  // postérieurs tendus loin derrière, tête et encolure allongées, queue au vent ; un peu différente pour chaque cheval
  const v = (k) => ((hashText(l.name + k) % 13) - 6); // -6 à +6 degrés
  return {
    legs: {
      'far front': [-62 + v('a'), 8],
      'near front': [-44 + v('b'), 34 + v('c')],
      'far back': [48 + v('d'), -8],
      'near back': [34 + v('e'), -30 + v('f')],
    },
    torso: -3,
    neck: -6,
    tail: 34 + v('g'),
  };
}
function photoFinishSvg(photo, { date = '' } = {}) {
  const W = 1200;
  const H = 640;
  const LINE = 860; // la ligne d'arrivée
  const HW = 400; // largeur d'un cheval
  const HH = HW * 140 / 170;
  // Échelle : 1 000 pixels par haie ; resserrée (jusqu'à 3 haies d'écart) pour que le podium tienne dans la photo
  const lead = photo.lanes[0].d;
  const far = Math.max(0.01, ...photo.lanes.slice(1, 3).map((l) => lead - l.d).filter((g) => g <= 3));
  const S = Math.min(1000, (LINE - 40 - HW * 0.9) / far);
  const u = `pf${++hurdleUid}`; // identifiants uniques : plusieurs photos peuvent être dans la même page
  const shown = photo.lanes.filter((l) => l.d > -(LINE - 60) / S && l.d < 0.3).slice(0, 8);
  const out = photo.lanes.filter((l) => !shown.includes(l));
  const serif = 'font-family="Courier New,Courier,monospace"';
  let horses = '';
  let badges = ''; // les numéros d'arrivée, par-dessus tous les chevaux
  // Du plus loin (en haut, plus petit) au plus près (en bas) : le vainqueur au premier plan
  shown.map((l, k) => ({ l, k })).reverse().forEach(({ l, k }) => {
    const sc = 1 - k * 0.06;
    const w = HW * sc;
    const h = HH * sc;
    const nose = LINE + l.d * S;
    const x = nose - w * 0.835; // le bout du nez, dans le dessin du cheval au galop
    const ground = 575 - k * 30;
    const y = ground - h * 0.93;
    horses += `<ellipse cx="${x + w * 0.5}" cy="${ground}" rx="${w * 0.42}" ry="${6 * sc}" fill="rgba(0,0,0,.25)"/>`;
    const grazes = l.gait === 'broute';
    const opts = { face: faceOf(l.look), seed: l.name, lite: true, pose: 'course', mood: grazes ? 'triste' : 'joie', still: photoPose(l) };
    if (grazes) horses += svgSized(horseSvg(l.look, opts), x, y, w, h);
    else {
      // Au galop : le cheval est en l'air (temps de suspension), avec un flou de bougé derrière lui,
      // des traits de vitesse, un nuage de poussière et des mottes de terre projetées par les postérieurs
      const air = y - 16 * sc;
      horses += `<ellipse cx="${x + w * 0.12}" cy="${ground - 8 * sc}" rx="${w * 0.2}" ry="${14 * sc}" fill="#b8a888" opacity=".45"/><ellipse cx="${x - w * 0.02}" cy="${ground - 18 * sc}" rx="${w * 0.14}" ry="${16 * sc}" fill="#c8b998" opacity=".3"/>`;
      horses += [0.18, 0.3, 0.42, 0.54, 0.66, 0.78].map((f, i) => `<line x1="${x - (90 + (i % 3) * 30) * sc}" y1="${air + h * f}" x2="${x + w * (0.05 + (i % 2) * 0.1)}" y2="${air + h * f}" stroke="rgba(50,40,30,.45)" stroke-width="${(i % 2 ? 1.6 : 2.6) * sc}" stroke-linecap="round"/>`).join('');
      horses += [[0.07, 0.09], [0.15, 0.16], [0.24, 0.26]].map(([o, dx]) => `<g opacity="${o}">${svgSized(horseSvg(l.look, opts), x - w * dx, air, w, h)}</g>`).join('');
      horses += [[0.08, 0.86, 4.5], [0.0, 0.78, 3.5], [-0.07, 0.7, 3], [0.16, 0.8, 2.5], [-0.12, 0.84, 2.5], [-0.02, 0.62, 2]].map(([fx, fy, r]) => `<ellipse cx="${x + w * fx}" cy="${air + h * fy}" rx="${r * 1.4 * sc}" ry="${r * sc}" fill="#4a3a28" opacity=".85"/>`).join('');
      horses += svgSized(horseSvg(l.look, opts), x, air, w, h);
    }
    badges += `<g transform="translate(${nose + 14} ${y + h * 0.22})"><circle r="${15 * sc}" fill="#fff" stroke="#222" stroke-width="2"/><text y="${6 * sc}" text-anchor="middle" ${serif} font-weight="700" font-size="${18 * sc}" fill="#111">${l.rank}</text></g>`;
  });
  let ruler = '';
  for (let x = 20; x < W; x += 20) ruler += `<line x1="${x}" y1="${x % 100 === 0 ? 596 : 602}" x2="${x}" y2="612" stroke="#2b2b2b" stroke-width="${x % 100 === 0 ? 2 : 1}"/>`;
  const streaks = Array.from({ length: 60 }, (_, i) => `<rect x="${i * 20 + (i * 7) % 11}" y="190" width="${1 + (i % 3)}" height="400" fill="rgba(0,0,0,${0.03 + (i % 4) * 0.012})"/>`).join('');
  const caption = shown.slice(0, 4).map((l, i) => `<text x="${30 + i * 290}" y="${H - 6}" ${serif} font-size="17" font-weight="700" fill="#1d1a14">${l.rank}. ${esc(cut(l.name, 10))} · ${esc(gapText(l.d - shown[0].d, l.rank))}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="photo-finish-svg">
<defs><filter id="${u}sepia" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values=".393 .769 .189 0 0  .349 .686 .168 0 0  .272 .534 .131 0 0  0 0 0 1 0"/><feComponentTransfer><feFuncR type="linear" slope="1.08" intercept="-.03"/><feFuncG type="linear" slope="1.05" intercept="-.03"/><feFuncB type="linear" slope="1" intercept="-.03"/></feComponentTransfer></filter>
<linearGradient id="${u}stand" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b3834"/><stop offset="1" stop-color="#6c665d"/></linearGradient>
<linearGradient id="${u}track" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9c1b0"/><stop offset="1" stop-color="#e8e1d1"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="#efe8d8"/>
<rect width="${W}" height="190" fill="url(#${u}stand)"/>
${Array.from({ length: 24 }, (_, i) => `<rect x="${i * 50}" y="${40 + (i % 3) * 8}" width="30" height="${150 - (i % 3) * 8}" fill="rgba(255,255,255,.06)"/>`).join('')}
<rect y="182" width="${W}" height="8" fill="#f6f1e6"/>
<rect y="190" width="${W}" height="400" fill="url(#${u}track)"/>${streaks}
<g filter="url(#${u}sepia)">${horses}</g>${badges}
<rect x="${LINE - 1}" y="30" width="2.4" height="566" fill="#111"/>
<rect x="${LINE + 2}" y="30" width="5" height="566" fill="#fff" opacity=".7"/>
<rect y="590" width="${W}" height="${H - 590}" fill="#f6f1e6"/>${ruler}
<text x="24" y="38" ${serif} font-size="30" font-weight="700" fill="#f3ecdc" letter-spacing="4">PHOTO FINISH</text>
<text x="${W - 24}" y="38" text-anchor="end" ${serif} font-size="18" fill="#f3ecdc">LE GRAND PRIX${date ? ` · ${esc(date.toUpperCase())}` : ''}</text>
<text x="${LINE + 14}" y="62" ${serif} font-size="16" font-weight="700" fill="#f3ecdc">${photo.finished ? 'ARRIVÉE' : 'COURSE ARRÊTÉE'}</text>
${out.length ? `<text x="24" y="70" ${serif} font-size="15" fill="#d9d0bd">Hors du cadre : ${esc(out.slice(0, 6).map((l) => l.name).join(', '))}${out.length > 6 ? '…' : ''}</text>` : ''}
${caption}
</svg>`;
}
