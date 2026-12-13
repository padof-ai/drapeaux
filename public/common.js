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

  // Cuivre : dent de scie adoucie, avec une petite attaque
  function brass(freq, at, length) {
    const c = ac();
    if (!c) return;
    const t = c.currentTime + at;
    const osc = c.createOscillator();
    const filter = c.createBiquadFilter();
    const gain = c.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq * 0.97, t);
    osc.frequency.linearRampToValueAtTime(freq, t + 0.04);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, t);
    filter.frequency.linearRampToValueAtTime(2600, t + 0.06);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, 0.16 * master), t + 0.04);
    gain.gain.setValueAtTime(Math.max(0.0001, 0.13 * master), t + length);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length + 0.12);
    osc.connect(filter).connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + length + 0.15);
  }
  // Hennissement synthétisé : hauteur qui grimpe puis redescend, vibrato rapide et tremblement du souffle
  function whinny(at, volume) {
    const c = ac();
    if (!c) return;
    const t = c.currentTime + at;
    const osc = c.createOscillator();
    const vib = c.createOscillator();
    const vibGain = c.createGain();
    const trem = c.createOscillator();
    const tremGain = c.createGain();
    const band = c.createBiquadFilter();
    const gain = c.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(480, t);
    osc.frequency.linearRampToValueAtTime(1150, t + 0.16);
    osc.frequency.linearRampToValueAtTime(980, t + 0.5);
    osc.frequency.linearRampToValueAtTime(700, t + 0.95);
    osc.frequency.linearRampToValueAtTime(380, t + 1.35);
    vib.frequency.value = 11;
    vibGain.gain.setValueAtTime(40, t);
    vibGain.gain.linearRampToValueAtTime(140, t + 0.9);
    trem.frequency.value = 14;
    tremGain.gain.value = 0.35;
    band.type = 'bandpass';
    band.frequency.value = 1500;
    band.Q.value = 2.2;
    const v = Math.max(0.0001, 0.42 * volume * master);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(v, t + 0.08);
    gain.gain.setValueAtTime(v, t + 0.9);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.45);
    vib.connect(vibGain).connect(osc.frequency);
    const amp = c.createGain();
    amp.gain.value = 0.65;
    trem.connect(tremGain).connect(amp.gain);
    osc.connect(band).connect(amp).connect(gain).connect(c.destination);
    [osc, vib, trem].forEach((o) => { o.start(t); o.stop(t + 1.5); });
    noise(at, 0.3, 0.06 * volume, 3000, 0.8);
    noise(at + 1.2, 0.35, 0.05 * volume, 900, 0.7); // l'ébrouement à la fin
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
    /* Ambiance « hippodrome » du mode course (remplaçables par des fichiers course-….mp3) */
    // Accueil : air de cor de chasse et timbales
    'course-generique': () => {
      [[587, 0, 0.22], [440, 0.25, 0.22], [587, 0.5, 0.22], [740, 0.75, 0.35], [880, 1.15, 0.22], [740, 1.4, 0.22], [880, 1.65, 0.22], [1175, 1.9, 0.9]]
        .forEach(([f, t, d]) => brass(f, t, d));
      for (let i = 0; i < 14; i++) tone(73, 2.2 + i * 0.05, 0.12, 'sine', 0.06 + i * 0.008);
      tone(73, 2.9, 1.2, 'sine', 0.3, 60);
    },
    // Pendant la question : la rumeur des tribunes
    'course-question': { every: 3.6, play: () => {
      [380, 620, 900, 1300].forEach((f, i) => noise(i * 0.2, 4.4, 0.035, f, 0.8));
      for (let i = 0; i < 4; i++) noise(Math.random() * 3.4, 0.25, 0.02, 500 + Math.random() * 900, 2);
    } },
    // Réponses verrouillées : roulement de caisse claire et timbale
    'course-suspense': { every: 1.3, play: () => {
      for (let i = 0; i < 32; i++) noise(i * 0.04, 0.035, 0.03 + i * 0.0016, 2600, 0.8);
      tone(82, 0, 1.25, 'sine', 0.18, 78);
    } },
    // Entre deux étapes : deux notes de trompette et la cloche
    'course-transition': () => {
      brass(440, 0, 0.18);
      brass(587, 0.2, 0.42);
      [1, 2.76, 5.4].forEach((m, k) => tone(1320 * m, 0.7, 0.9, 'sine', [0.12, 0.06, 0.03][k]));
    },
    // Podium : grande fanfare de cuivres
    'course-fanfare': () => {
      [[523, 0, 0.18], [523, 0.2, 0.18], [523, 0.4, 0.18], [659, 0.6, 0.5], [587, 1.15, 0.18], [659, 1.35, 0.18], [784, 1.55, 1.1]]
        .forEach(([f, t, d]) => { brass(f, t, d); brass(f / 2, t, d); });
      for (let i = 0; i < 20; i++) tone(65, 2.7 + i * 0.05, 0.12, 'sine', 0.05 + i * 0.008);
    },
    // Sonnerie de départ : appel de trompette, puis la cloche du starter
    depart: () => {
      [[392, 0, 0.16], [523, 0.18, 0.16], [659, 0.36, 0.16], [784, 0.54, 0.34], [659, 0.92, 0.14], [784, 1.08, 0.6]]
        .forEach(([f, t, d]) => { brass(f, t, d); });
      for (let i = 0; i < 12; i++) [1, 2.76, 5.4].forEach((m, k) => tone(1180 * m, 1.9 + i * 0.07, 0.5, 'sine', [0.09, 0.05, 0.025][k]));
    },
    // Sabots au galop : quatre battements par foulée, sourds sur la pelouse
    galop: () => {
      for (let k = 0; k < 8; k++) {
        [0, 0.075, 0.15, 0.25].forEach((d, i) => {
          const t = k * 0.36 + d + Math.random() * 0.012;
          tone(95 - i * 6, t, 0.09, 'sine', 0.32 - k * 0.012, 48);
          noise(t, 0.05, 0.09, 700 + i * 120, 1.3);
        });
      }
    },
    // Hennissement : voix nasale qui monte puis descend en tremblant
    hennissement: () => whinny(0, 1),
    // Chute : la barre qui claque, le choc sourd, la terre qui vole
    chute: () => {
      [0, 0.06, 0.15].forEach((t, i) => noise(t, 0.08, 0.3 - i * 0.07, 1300 + i * 300, 3));
      tone(130, 0.2, 0.5, 'sine', 0.4, 38);
      noise(0.2, 0.6, 0.22, 260, 0.8);
      tone(85, 0.55, 0.4, 'sine', 0.25, 40);
    },
    // La foule des tribunes
    foule: () => {
      for (let i = 0; i < 6; i++) noise(i * 0.05, 1.6 - i * 0.12, 0.05, 700 + i * 260, 0.9);
      for (let i = 0; i < 30; i++) noise(0.1 + Math.random() * 1.2, 0.05, 0.03 + Math.random() * 0.03, 1800 + Math.random() * 2000, 1.4);
    },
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
</g></svg>`;
}

const FALL_MS = 2800; // durée d'une chute

/* Course aux points : une haie tous les 1 000 points (la haie n° k est au point (k − ½) × 1 000), l'arrivée après la dernière.
   Deux caméras : « fixe » (grand écran : toutes les pistes montrent le même morceau du parcours, avec zoom et ascenseur)
   et « suivi » (téléphone : la caméra suit le cheval). --p = position du cheval, en haies (1 = 1 000 points). */
const hurdlesOf = (score, total) => Math.max(0, Math.min(total, Math.floor((score + 500) / 1000)));
const racePts = (score) => `${Math.round(score).toLocaleString('fr-FR')} pts`;
const raceLabel = (score, total) => `${Math.round(score).toLocaleString('fr-FR')} pts · ${hurdlesOf(score, total)} ${hurdlesOf(score, total) > 1 ? 'haies' : 'haie'}`;
const RACE_VIEW = { span: 0, cam: 0, follow: true, total: 0 };

function renderRace(box, lanes, total, { animate = false, key = '', onSound, map, follow = false, controls = null } = {}) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  box.style.setProperty('--lanes', lanes.length);
  box.classList.toggle('fixed', !follow);
  if (map) renderRaceMap(map, lanes, total);
  if (!follow) raceCamera(box, lanes, total, controls);
  let falls = 0;
  let jumps = 0;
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
      const hd = el('i', `hurdle ${end >= j - 0.5 ? 'passed' : ''}`);
      hd.style.setProperty('--j', j - 0.5);
      hd.innerHTML = hurdleSvg();
      hd.append(el('b', 'num', j));
      hurdles.push(hd);
      world.append(hd);
    }
    const finish = el('i', 'finish');
    finish.style.setProperty('--j', total);
    world.append(finish);
    const runner = el('div', 'runner');
    // Mauvaise réponse : le cheval s'arrête et broute, le jockey fait triste mine
    const grazing = l.jump === 'reste' && l.miss;
    runner.innerHTML = horseSvg(l.look, { face: faceOf(l.look), seed: l.name, lite: lanes.length > 14, pose: grazing ? 'broute' : 'course' }); // très nombreux : sans le filtre de lumière
    if (grazing) runner.classList.add('graze');
    if (l.shield) runner.classList.add('shielded');
    const dust = el('i', 'dust');
    const tag = el('div', 'tag');
    tag.append(el('b', '', l.name), el('span', '', ` ${l.look ? l.look.horse : ''} · ${raceLabel(l.score ?? end * 1000, total)}`));
    lane.append(world, dust, runner, tag);

    const fell = l.jump === 'faute';
    const target = fell ? hurdles[l.fallAt - 1] : null;
    lane.style.setProperty('--p', end);
    if (fell) falls++;
    if (l.jump === 'saut' || l.jump === 'course') jumps++;
    if (!animate || reduce || !l.jump || l.jump === 'reste' || begin === end) {
      if (fell) {
        if (target) target.classList.add('down');
        runner.classList.add('fallen');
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
      later(dur, () => runner.classList.remove('run', 'reverse'));
      return lane;
    }
    runner.classList.add('run');
    const dist = end - begin;
    const run = Math.min(4200, Math.max(1100, 900 + 1500 * dist));
    // Les sauts : à chaque haie franchie, élan, appel, les jambes repliées au-dessus de la barre, réception
    const frames = [{ translate: '-50% 0', rotate: '0deg', offset: 0 }];
    const arc = [[0.27, '0', '0deg'], [0.34, '-6.9%', '-16deg'], [0.49, '-37.7%', '-3deg'], [0.62, '-23.3%', '11deg'], [0.71, '1.4%', '5deg'], [0.8, '0', '0deg']];
    let last = 0;
    for (let j = 1; j <= total; j++) {
      const h = j - 0.5;
      if (h <= begin || h > end) continue;
      for (const [o, y, a] of arc) {
        const f = Math.min(0.999, Math.max(0.001, (h + o - 0.49 - begin) / dist));
        if (f <= last) continue;
        frames.push({ translate: `-50% ${y}`, rotate: a, offset: f });
        last = f;
      }
      const up = Math.max(0, (h - 0.19 - begin) / dist);
      const down = Math.min(1, (h + 0.21 - begin) / dist);
      later(run * up, () => runner.classList.add('air'));
      later(run * down, () => { runner.classList.remove('air'); dust.classList.remove('puff'); dust.getBoundingClientRect(); dust.classList.add('puff', 'small'); });
    }
    frames.push({ translate: '-50% 0', rotate: '0deg', offset: 1 });
    if (!fell) {
      lane.animate([{ '--p': begin }, { '--p': end }], { duration: run, delay, easing: 'cubic-bezier(.25,.1,.4,1)', fill: 'backwards' });
      runner.animate(frames, { duration: run, delay, fill: 'backwards' });
      if (dist > 1.2) runner.classList.add('boost');
      later(run, () => runner.classList.remove('run', 'boost'));
      return lane;
    }
    // La chute : le cheval arrive sur la haie, bute dans la barre, s'effondre ; le jockey passe par-dessus
    const hit = Math.max(1000, run);
    lane.animate([{ '--p': begin }, { '--p': end }], { duration: hit, delay, easing: 'cubic-bezier(.3,.1,.7,1)', fill: 'backwards' });
    const total2 = hit + FALL_MS - 1150;
    // Les sauts éventuels avant la haie fatale, puis la chute
    const before = frames.slice(0, -1).map((f) => ({ ...f, offset: (f.offset * hit) / total2 }));
    runner.animate([
      ...before,
      { translate: '-50% 0', rotate: '0deg', offset: hit / total2 },
      { translate: '-48.4% 4.1%', rotate: '30deg', offset: (hit + 280) / total2 },
      { translate: '-41.8% 17.8%', rotate: '14deg', offset: (hit + 620) / total2 },
      { translate: '-40.1% 21.3%', rotate: '6deg', offset: (hit + 900) / total2 },
      { translate: '-40.1% 20.6%', rotate: '6deg' },
    ], { duration: total2, delay, fill: 'backwards' });
    const jockey = runner.querySelector('.jockey');
    if (jockey) {
      jockey.animate([
        { transform: 'none' },
        { transform: 'none', offset: hit / total2 },
        { transform: 'translate(22px, -26px) rotate(70deg)', offset: (hit + 300) / total2 },
        { transform: 'translate(40px, -10px) rotate(190deg)', offset: (hit + 650) / total2 },
        { transform: 'translate(45px, 40px) rotate(345deg)', offset: (hit + 950) / total2 },
        { transform: 'translate(45px, 40px) rotate(345deg)' },
      ], { duration: total2, delay, fill: 'backwards' });
    }
    later(hit, () => {
      if (target) target.classList.add('down');
      runner.classList.add('trip');
      if (onSound && falls <= 3) onSound('chute');
    });
    later(hit + 500, () => {
      runner.classList.remove('run', 'trip');
      runner.classList.add('fallen');
      dust.classList.add('puff');
    });
    return lane;
  }));
  if (animate && onSound && !reduce && (jumps || falls)) {
    onSound('galop');
    if (falls) setTimeout(() => onSound('hennissement'), 1900);
    if (jumps) setTimeout(() => onSound('foule'), 2100);
  }
  box.dataset.key = key;
}

/* Caméra du grand écran : combien de haies on voit (zoom), où l'on regarde (ascenseur, glisser),
   et par défaut elle suit la tête de la course. */
function raceCamera(box, lanes, total, controls) {
  const V = RACE_VIEW;
  if (V.total !== total) Object.assign(V, { total, span: Math.min(total + 2, 11.4), follow: true });
  const MIN_CAM = -1.1; // un peu d'herbe avant le départ : les chevaux restés au départ se voient en entier
  const maxCam = () => Math.max(MIN_CAM, total + 0.9 - V.span);
  const clampCam = (c) => Math.min(maxCam(), Math.max(MIN_CAM, c));
  const apply = () => {
    box.style.setProperty('--V', V.span);
    box.style.setProperty('--cam', V.cam);
    if (controls) {
      const range = controls.querySelector('input[type=range]');
      range.max = Math.max(0, maxCam() - MIN_CAM);
      range.value = V.cam - MIN_CAM;
      range.disabled = maxCam() <= MIN_CAM;
      controls.querySelector('[data-follow]').setAttribute('aria-pressed', V.follow);
      controls.querySelector('.zoom-val').textContent = `${Math.min(total, Math.round(V.span - 1.4))} haies`;
    }
  };
  if (V.follow) {
    const lead = Math.max(0, ...lanes.map((l) => l.pos));
    V.cam = clampCam(lead - V.span * 0.72);
  } else V.cam = clampCam(V.cam);
  apply();
  if (!controls || controls.dataset.ready) return;
  controls.dataset.ready = '1';
  const zoom = (k) => {
    V.span = Math.min(total + 2, Math.max(3, V.span * k));
    V.cam = clampCam(V.cam);
    apply();
  };
  controls.querySelector('[data-zoom-in]').onclick = () => zoom(1 / 1.35);
  controls.querySelector('[data-zoom-out]').onclick = () => zoom(1.35);
  controls.querySelector('[data-follow]').onclick = () => {
    V.follow = !V.follow;
    if (V.follow) V.cam = clampCam(Math.max(0, ...[...box.querySelectorAll('.lane')].map((ln) => parseFloat(ln.style.getPropertyValue('--p')) || 0)) - V.span * 0.72);
    apply();
  };
  controls.querySelector('input[type=range]').oninput = (e) => {
    V.follow = false;
    V.cam = clampCam(Number(e.target.value) + MIN_CAM);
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
    V.cam = clampCam(drag.cam - (dx / drag.w) * V.span);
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
    V.cam = clampCam(V.cam + ((e.deltaX || e.deltaY) / box.clientWidth) * V.span);
    apply();
  };
}

// Petite carte de tout le parcours, au-dessus des pistes : où en est chaque cheval
function renderRaceMap(map, lanes, total) {
  const line = el('div', 'map-line');
  for (let j = 1; j <= total; j++) {
    const t = el('i', 'tick');
    t.style.left = `${((j - 0.5) / total) * 100}%`;
    line.append(t);
  }
  const flagEl = el('i', 'map-finish');
  line.append(flagEl);
  // Les chevaux au même endroit sont un peu décalés pour rester visibles
  const seen = new Map();
  for (const l of [...lanes].reverse()) {
    const near = Math.round(l.pos * 4);
    const k = seen.get(near) || 0;
    seen.set(near, k + 1);
    const dot = el('i', `map-dot ${l.me ? 'me' : ''}`);
    dot.style.left = `${(Math.min(l.pos, total) / total) * 100}%`;
    dot.style.setProperty('--k', k % 4);
    dot.style.background = l.look ? l.look.c1 : '#fff';
    dot.style.borderColor = l.look ? l.look.c2 : '#fff';
    dot.title = l.name;
    line.append(dot);
  }
  map.replaceChildren(el('span', 'map-start', 'Départ'), line, el('span', 'map-end', 'Arrivée'));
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
function renderHippodrome(box, players, total, { me = null, animate = false, key = '' } = {}) {
  box.hidden = !players.length;
  if (!players.length) return;
  const shape = JSON.stringify([total, players.map((p) => [p.id || p.name, p.look, p.avatar])]);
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
      <defs><linearGradient id="hgrass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3fae5f"/><stop offset="1" stop-color="#23783d"/></linearGradient>
      <linearGradient id="hturf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c79a62"/><stop offset="1" stop-color="#9a6d3c"/></linearGradient></defs>
      <rect x="-6" y="-6" width="412" height="212" rx="40" fill="url(#hgrass)"/>
      <path d="${HIPPO_PATH}" fill="none" stroke="rgba(0,0,0,.28)" stroke-width="40" transform="translate(0 4)"/>
      <path d="${HIPPO_PATH}" fill="none" stroke="url(#hturf)" stroke-width="38"/>
      <path d="${HIPPO_PATH}" fill="none" stroke="#fff" stroke-width="40" stroke-opacity=".9" class="h-rail"/>
      <path d="${HIPPO_PATH}" fill="none" stroke="url(#hturf)" stroke-width="36"/>
      <path d="${HIPPO_PATH}" fill="none" stroke="rgba(255,255,255,.35)" stroke-width=".8" stroke-dasharray="4 5"/>
      <path d="M128 70 h144 a30 30 0 0 1 0 60 h-144 a30 30 0 0 1 0 -60 z" fill="rgba(255,255,255,.08)"/>
      ${ticks.join('')}
      <g class="h-finish"><rect x="196" y="152" width="8" height="40" fill="#fff"/><path d="M196 152h4v5h-4zM200 157h4v5h-4zM196 162h4v5h-4zM200 167h4v5h-4zM196 172h4v5h-4zM200 177h4v5h-4zM196 182h4v5h-4zM200 187h4v5h-4z" fill="#111"/></g>
      <text x="200" y="104" class="h-label">ARRIVÉE APRÈS ${total} HAIES</text>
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
const points = (n) => `${n.toLocaleString('fr-FR')} ${n > 1 ? 'points' : 'point'}`;


/* Le peloton pendant la question : tous les chevaux galopent, chacun à sa place dans la course,
   sans aucune haie (la suivante n'apparaît qu'à la correction). */
const PELOTON_LITE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
function renderPeloton(box, lanes, total, { me = null, spread = 40 } = {}) {
  const key = JSON.stringify([total, lanes.map((l) => [l.name, l.look, l.pos]), [...FACES.keys()]]);
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  const order = lanes.slice().sort((a, b) => a.pos - b.pos);
  const rows = 1;
  box.style.setProperty('--rows', rows);
  // Les écarts entre chevaux sont étalés sur toute la largeur : le dernier à gauche, le premier à droite
  const lo = order.length ? order[0].pos : 0;
  const hi = order.length ? order[order.length - 1].pos : 0;
  const same = new Map();
  box.replaceChildren(el('div', 'pel-rail'), ...order.map((l, i) => {
    // Chevaux à égalité : en file, légèrement décalés en profondeur
    const k = same.get(l.pos) || 0;
    same.set(l.pos, k + 1);
    const tied = order.filter((o) => o.pos === l.pos).length;
    const base = hi > lo ? 14 + 66 * (l.pos - lo) / (hi - lo) : 48;
    const wrap = el('div', `pel-horse ${l.name === me ? 'me' : ''}`);
    const gap = Math.min(spread / 4, spread / tied);
    const half = ((tied - 1) / 2) * gap;
    const mid = Math.min(90 - half, Math.max(9 + half, base)); // la file reste dans la piste
    wrap.style.setProperty('--x', `${mid + (k - (tied - 1) / 2) * gap}%`);
    wrap.style.setProperty('--row', k % 3);
    wrap.style.zIndex = 10 + (k % 3);
    const runner = el('div', 'runner run');
    // Peloton : sans le filtre de lumière quand il y a beaucoup de chevaux ou sur téléphone, pour rester fluide
    runner.innerHTML = horseSvg(l.look, { face: faceOf(l.look), seed: l.name, mood: 'joie', lite: PELOTON_LITE || lanes.length > 10 });
    runner.style.animationDelay = `${-(i * 0.07)}s`;
    const tag = el('span', 'pel-tag');
    tag.append(el('b', '', l.name), el('small', '', raceLabel(l.score ?? l.pos * 1000, total)));
    wrap.append(tag, runner);
    return wrap;
  }));
}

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
async function souvenirBlob(s, { top, trophies = [], recap = [], me = null }) {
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
    band += `<text x="${x + 92}" y="${y + 74}" ${font} font-size="23" font-weight="700" fill="#ffffff">${esc(cut(t.names.join(' et '), room(13)))}</text>`;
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
  const mine = me ? `<text x="${W / 2}" y="${H - 30}" text-anchor="middle" ${serif} font-weight="700" font-size="30" fill="#0d3b22">${esc(cut(me.name, 16))} · ${me.rank === 1 ? 'vainqueur !' : `${ordinal(me.rank)} sur ${me.count}`}</text>` : '';
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${bg}`
    + `<text x="800" y="105" text-anchor="middle" ${serif} font-style="italic" font-weight="700" font-size="84" fill="${race ? '#0d3b22' : '#ffd86b'}">${title}</text>${art}${band}`
    + `<rect y="${H - 80}" width="${W}" height="80" fill="#fbf7ec"/><text x="40" y="${H - 30}" ${serif} font-style="italic" font-size="30" fill="#333">${race ? 'Le Grand Prix' : 'Qui veut gagner des millions'} · Carré Drapeau</text>${mine}<text x="${W - 40}" y="${H - 30}" text-anchor="end" ${serif} font-style="italic" font-size="30" fill="#333">${date}</text></svg>`;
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
