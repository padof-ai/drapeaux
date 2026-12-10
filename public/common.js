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

/* Drapeau caché sous des carrés, règle qui raccourcit, compte à rebours */
function createBoard(root, { onTick, onNext } = {}) {
  const flag = $('.flag', root);
  const img = $('.flag img', root);
  const tiles = $('.tiles', root);
  const count = $('.count', root);
  const ruler = $('.ruler', root);
  const left = $('.ruler-left', root);
  let q = null;
  let zero = 0;
  let paused = false;
  let frozen = 0; // position du chrono pendant la pause
  let next = null;
  let opened = 0;
  let phase = '';
  let lastSecond = null;

  function setup(fresh) {
    q = fresh;
    opened = 0;
    flag.style.setProperty('--cols', q.cols);
    const frag = document.createDocumentFragment();
    for (let i = 0; i < q.cols * q.rows; i++) {
      const t = el('i');
      if ((i + Math.floor(i / q.cols)) % 2) t.className = 'alt';
      frag.append(t);
    }
    tiles.replaceChildren(frag);
    img.src = `/flag/${q.token}`;
  }

  function frame() {
    requestAnimationFrame(frame);
    if (!q || phase === 'lobby' || phase === 'end') return;
    const t = paused ? frozen : performance.now() - zero;
    const waiting = phase === 'countdown';
    const n = Math.ceil(-t / 1000);
    count.hidden = !waiting;
    if (waiting) count.textContent = n > 0 ? Math.min(n, 3) : 'Top !';

    const goal = phase === 'reveal' ? q.order.length
      : waiting ? 0 : Math.min(q.order.length, Math.floor((t / q.revealMs) * q.order.length) + 1);
    while (opened < goal) tiles.children[q.order[opened++]].classList.add('open');

    if (phase === 'reveal' && next) {
      const left = Math.max(0, paused ? next.left : next.end - performance.now());
      root.style.setProperty('--next', left / next.total);
      if (onNext) onNext(Math.ceil(left / 1000));
    }

    if (phase !== 'reveal') {
      const remain = Math.max(0, Math.min(1, 1 - t / q.duration));
      const seconds = Math.ceil(remain * q.duration / 1000);
      ruler.style.setProperty('--left', remain);
      ruler.classList.toggle('late', seconds <= 5);
      left.textContent = seconds;
      const beat = waiting ? `c${n}` : `q${seconds}`;
      if (beat !== lastSecond) {
        lastSecond = beat;
        if (onTick) onTick(waiting ? 'countdown' : 'question', waiting ? n : seconds);
      }
    }
  }
  requestAnimationFrame(frame);

  return {
    update(state) {
      phase = state.phase;
      if (!state.q) return;
      if (!q || q.token !== state.q.token) setup(state.q);
      paused = state.paused;
      frozen = state.q.elapsed;
      zero = performance.now() - frozen;
      next = state.next && { ...state.next, end: performance.now() + state.next.left };
      img.alt = state.q.country ? `Drapeau : ${state.q.country.name}` : 'Drapeau à deviner';
    },
  };
}

/* Pastille ronde avec la mascotte */
const ball = (avatar) => el('span', 'ball avatar', avatar);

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
