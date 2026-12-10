/* Écran de l'animateur (PC) */
let state = null;
let lastPhase = '';

/* ---------- Sons, fabriqués par le navigateur ---------- */
let audio = null;
let soundOn = true;
function tone(freq, at, length, volume = 0.12, type = 'sine') {
  const t = audio.currentTime + at;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(gain).connect(audio.destination);
  osc.start(t);
  osc.stop(t + length);
}
const sounds = {
  tick: () => tone(900, 0, 0.06, 0.08, 'square'),
  count: () => tone(520, 0, 0.18),
  top: () => tone(1040, 0, 0.4),
  reveal: () => [523, 659, 784].forEach((f, i) => tone(f, i * 0.09, 0.45)),
  bell: () => { for (let i = 0; i < 22; i++) { tone(1480, i * 0.055, 0.12, 0.07); tone(2210, i * 0.055, 0.1, 0.04); } },
};
function play(name) {
  if (soundOn && audio) sounds[name]();
}
document.addEventListener('pointerdown', wakeAudio);
document.addEventListener('keydown', wakeAudio);
function wakeAudio() {
  audio = audio || new AudioContext();
  if (audio.state === 'suspended') audio.resume();
}

const board = createBoard($('.game'), {
  onTick(kind, n) {
    if (kind === 'countdown' && n >= 1 && n <= 3) play('count');
    if (kind === 'question' && n === state.settings.seconds) play('top');
    if (kind === 'question' && n <= 5 && n > 0) play('tick');
  },
  onNext(n) {
    const last = state.index + 1 >= state.total;
    const text = `${last ? 'Podium' : 'Drapeau suivant'} dans ${n} s`;
    if ($('#next').textContent !== text) $('#next').textContent = text;
  },
});

/* ---------- Connexion ---------- */
const send = connect({
  onOpen: () => send({ t: 'host', ...(store.get('host') || {}) }),
  onMessage(m) {
    if (m.t === 'hosting') store.set('host', { code: m.code, key: m.key });
    if (m.t === 'replaced') show('replaced');
    if (m.t === 'pin') {
      show('pin');
      $('#pin-error').textContent = m.wrong ? 'Ce code n’est pas le bon.' : '';
      $('#pin').focus();
    }
    if (m.t === 'error') {
      show('replaced');
      $('[data-view="replaced"] p').textContent = m.text;
    }
    if (m.t === 'state') render(m);
  },
});

/* ---------- Affichage ---------- */
function render(s) {
  state = s;
  const changed = lastPhase !== s.phase;
  if (changed) show(s.phase);
  document.querySelectorAll('.code-text').forEach((n) => { n.textContent = s.code; });
  document.body.classList.toggle('paused', s.paused);
  board.update(s);
  if (s.phase === 'lobby') renderLobby(s);
  else if (s.phase === 'end') renderEnd(s, changed);
  else renderGame(s);
  if (changed && lastPhase) {
    if (s.phase === 'reveal') play('reveal');
    if (s.phase === 'end') play('bell');
  }
  lastPhase = s.phase;
}

function renderLobby(s) {
  const qr = `/qr/${s.code}`;
  if ($('#qr').getAttribute('src') !== qr) $('#qr').src = qr;
  $('#join-host').textContent = new URL(s.joinUrl).host;
  for (const [key, value] of Object.entries(s.settings)) {
    $(`#settings [name="${key}"][value="${value}"]`).checked = true;
  }
  const n = s.players.length;
  $('#start').disabled = !n;
  $('#lobby-count').textContent = n ? `${n} ${n > 1 ? 'joueurs' : 'joueur'} en classe` : 'En attente du premier joueur';
  $('#pupils').replaceChildren(...s.players.map((p) => {
    const li = el('li', p.online ? '' : 'away');
    const kick = el('button', 'kick', '×');
    kick.type = 'button';
    kick.setAttribute('aria-label', `Retirer ${p.name}`);
    kick.onclick = () => send({ t: 'kick', id: p.id });
    li.append(ball(p.avatar), el('span', 'name', p.name), kick);
    return li;
  }));
}

function bookLine(p, mark) {
  const li = el('li', p.online ? '' : 'away');
  li.dataset.key = p.id;
  if (p.score) li.classList.add(`r${p.rank}`);
  li.append(el('span', 'rank', p.score || state.phase === 'reveal' || state.phase === 'end' ? p.rank : ''), ball(p.avatar), el('span', 'name', p.name), mark);
  return li;
}

function renderGame(s) {
  const { q, phase, players } = s;
  $('#progress').textContent = `Question ${s.index + 1} sur ${s.total}`;
  $('#level-tag').textContent = LEVEL_NAMES[s.settings.level];

  $('#slates').replaceChildren(...[0, 1, 2, 3].map((i) => {
    const li = el('li', `slate s${i}`);
    li.append(el('b', 'letter', 'ABCD'[i]), el('span', 'text', q.choices ? q.choices[i] : ''));
    if (phase === 'reveal') {
      li.classList.add(i === q.answer ? 'right' : 'wrong');
      li.append(el('span', 'votes', q.votes[i]));
    }
    return li;
  }));

  const next = $('#next');
  next.disabled = phase === 'countdown' || s.paused;
  if (phase !== 'reveal') next.textContent = 'Montrer la réponse';
  $('#pause').textContent = s.paused ? 'Reprendre' : 'Mettre en pause';

  if (phase === 'reveal') {
    const { name, capital, continent } = q.country;
    $('#country').textContent = name;
    $('#facts').textContent = capital ? `Capitale : ${capital}. ${continent}.` : `${continent}.`;
    $('#book-title').textContent = 'Classement';
    slideList($('#book'), players.map((p) => {
      const mark = el('span', 'score', p.score.toLocaleString('fr-FR'));
      mark.prepend(p.gain ? el('em', '', `+${p.gain}`) : '', moveMark(p.move));
      return bookLine(p, mark);
    }));
  } else {
    const done = players.filter((p) => p.answered).length;
    $('#book-title').textContent = `Copies rendues : ${done} sur ${players.length}`;
    $('#book').replaceChildren(...players.map((p) => bookLine(p, el('span', 'tick', p.answered ? '✓' : ''))));
  }
}

function renderEnd(s, changed) {
  const top = s.players.slice(0, 3);
  $('#podium').replaceChildren(...top.map((p, i) => {
    const li = el('li', `place p${i + 1}`);
    const block = el('div', 'block');
    block.append(el('b', '', p.rank));
    li.append(ball(p.avatar), el('span', 'name', p.name), el('span', 'score', points(p.score)), block);
    return li;
  }));
  $('#final-book').replaceChildren(...s.players.map((p) => bookLine(p, el('span', 'score', p.score.toLocaleString('fr-FR')))));
  if (changed) confetti();
}

function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = el('div', 'confetti');
  for (let i = 0; i < 90; i++) {
    const c = el('i');
    c.style.cssText = `left:${Math.random() * 100}%;--c:var(--s${i % 4});--d:${Math.random() * 1.5}s;--r:${Math.random() * 720 - 360}deg;--x:${Math.random() * 160 - 80}px`;
    box.append(c);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 6000);
}

/* ---------- Commandes ---------- */
$('#pin-form').onsubmit = (e) => {
  e.preventDefault();
  send({ t: 'host', pin: $('#pin').value });
};
$('#settings').onchange = () => {
  const data = new FormData($('#settings'));
  send({ t: 'settings', level: +data.get('level'), count: +data.get('count'), seconds: +data.get('seconds') });
};
$('#start').onclick = () => send({ t: 'start' });
$('#next').onclick = () => send({ t: state.phase === 'reveal' ? 'next' : 'skip' });
$('#pause').onclick = togglePause;
function togglePause() {
  send({ t: 'pause', on: !state.paused });
}
// Barre d'espace : pause / reprise
document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.repeat || !state || !['countdown', 'question', 'reveal'].includes(state.phase)) return;
  if (e.target.closest('button') && e.target.id !== 'pause') return;
  e.preventDefault();
  togglePause();
});
$('#again').onclick = () => send({ t: 'lobby' });

// « Terminer » demande un second clic, pour éviter d'arrêter la partie par accident.
let stopTimer = null;
$('#stop').onclick = () => {
  const b = $('#stop');
  const confirmed = !!stopTimer;
  clearTimeout(stopTimer);
  stopTimer = null;
  b.textContent = 'Terminer';
  if (confirmed) return send({ t: 'stop' });
  b.textContent = 'Cliquer encore pour terminer';
  stopTimer = setTimeout(() => { stopTimer = null; b.textContent = 'Terminer'; }, 3000);
};
$('#sound').onclick = () => {
  soundOn = !soundOn;
  $('#sound').textContent = soundOn ? 'Son activé' : 'Son coupé';
  $('#sound').setAttribute('aria-pressed', soundOn);
};
