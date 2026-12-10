/* Écran de l'animateur (PC, vidéoprojecteur) */
let state = null;
let lastPhase = '';
let lastIndex = -1;

/* ---------- Musiques ---------- */
// Le navigateur n'autorise le son qu'après un premier clic ou une touche.
let woke = false;
function wake() {
  Sound.unlock();
  if (!woke && state && state.phase === 'lobby') Sound.play('generique', { volume: 0.8 });
  woke = true;
}
document.addEventListener('pointerdown', wake, { capture: true });
document.addEventListener('keydown', wake, { capture: true });

function soundtrack(s, changed) {
  if (!changed) return;
  Sound.stopAll(changed === 'reveal' ? 150 : 400);
  if (s.phase === 'countdown') Sound.play('transition');
  if (s.phase === 'question') Sound.play('question', { loop: true, volume: 0.55 });
  if (s.phase === 'locked') Sound.play('suspense', { loop: true, volume: 0.9 });
  if (s.phase === 'reveal') Sound.play(s.q.anyRight || !s.players.some((p) => p.answered) ? 'revelation' : 'mauvaise-reponse');
  if (s.phase === 'end') {
    Sound.play('fanfare');
    Sound.play('applaudissements');
  }
  if (s.phase === 'lobby' && woke) Sound.play('generique', { volume: 0.8 });
}

const board = createBoard($('.game'), {
  onTick(kind, n) {
    if (kind === 'question' && n <= 5 && n > 0 && !Sound.has('question')) Sound.play('bip');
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
  const fresh = s.phase !== lastPhase || s.index !== lastIndex;
  state = s;
  if (fresh) show(s.phase);
  document.querySelectorAll('.code-text').forEach((n) => { n.textContent = s.code; });
  document.body.classList.toggle('paused', s.paused);
  board.update(s);
  if (s.phase === 'lobby') renderLobby(s);
  else if (s.phase === 'end') renderEnd(s, fresh);
  else renderGame(s);
  soundtrack(s, fresh && s.phase);
  Sound.hold(s.paused);
  if (fresh && s.phase === 'reveal' && s.q.anyRight) confetti(1800);
  lastPhase = s.phase;
  lastIndex = s.index;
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
  $('#lobby-count').textContent = n ? `${n} ${n > 1 ? 'joueurs connectés' : 'joueur connecté'}` : 'En attente du premier joueur…';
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

function rankLine(p, mark) {
  const li = el('li', `rk ${p.online ? '' : 'away'}`);
  li.dataset.key = p.id;
  const ranked = p.score || state.phase === 'reveal' || state.phase === 'end';
  li.append(el('span', 'rank', ranked ? p.rank : ''), ball(p.avatar), el('span', 'name', p.name), mark);
  return li;
}

function renderGame(s) {
  const { q, phase, players } = s;
  $('#progress').textContent = `Question ${s.index + 1} sur ${s.total}`;
  $('#level-tag').textContent = LEVEL_NAMES[s.settings.level];

  $('#slates').replaceChildren(...[0, 1, 2, 3].map((i) => {
    const li = el('li', 'ans hex');
    li.append(el('b', 'L', `${'ABCD'[i]} :`), el('span', 'text', q.choices ? q.choices[i] : ''));
    if (phase === 'reveal') {
      li.classList.add(i === q.answer ? 'good' : 'dim');
      li.append(el('span', 'votes', q.votes[i]));
    }
    return li;
  }));

  const next = $('#next');
  next.disabled = phase === 'countdown' || phase === 'locked' || s.paused;
  if (phase !== 'reveal') next.textContent = 'Montrer la réponse';
  $('#pause').textContent = s.paused ? 'Reprendre' : 'Mettre en pause';

  if (phase === 'reveal') {
    const { name, capital, continent } = q.country;
    $('#country').textContent = name;
    $('#facts').textContent = capital ? `Capitale : ${capital} · ${continent}` : continent;
    $('#book-title').textContent = 'Classement';
    slideList($('#book'), players.map((p) => {
      const mark = el('span', 'score', p.score.toLocaleString('fr-FR'));
      mark.prepend(p.gain ? el('em', '', `+${p.gain}`) : '', moveMark(p.move));
      return rankLine(p, mark);
    }));
  } else {
    const done = players.filter((p) => p.answered).length;
    $('#book-title').textContent = `Réponses : ${done} sur ${players.length}`;
    $('#book').replaceChildren(...players.map((p) => rankLine(p, el('span', 'tick', p.answered ? '✓' : ''))));
  }
}

function renderEnd(s, fresh) {
  $('#podium').replaceChildren(...s.players.slice(0, 3).map((p, i) => {
    const li = el('li', `pod p${i + 1}`);
    const st = el('div', 'st', p.rank);
    li.append(ball(p.avatar), el('span', 'tn', p.name), el('span', 'tp', points(p.score)), st);
    return li;
  }));
  $('#final-book').replaceChildren(...s.players.map((p) => rankLine(p, el('span', 'score', p.score.toLocaleString('fr-FR')))));
  if (fresh) confetti(4500);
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
$('#settings').onsubmit = (e) => e.preventDefault();
$('#start').onclick = () => send({ t: 'start' });
$('#next').onclick = () => send({ t: state.phase === 'reveal' ? 'next' : 'skip' });
$('#pause').onclick = togglePause;
function togglePause() {
  send({ t: 'pause', on: !state.paused });
}
// Barre d'espace : pause / reprise
document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.repeat || !state || !['countdown', 'question', 'locked', 'reveal'].includes(state.phase)) return;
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
  const on = $('#sound').getAttribute('aria-pressed') !== 'true';
  Sound.setMuted(!on);
  $('#sound').textContent = on ? 'Son activé' : 'Son coupé';
  $('#sound').setAttribute('aria-pressed', on);
};
