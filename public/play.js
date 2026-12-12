/* Écran du joueur (téléphone) */
const AVATARS = ['🦊', '🐼', '🦁', '🐨', '🐧', '🦜', '🐫', '🦒', '🐯', '🐢', '🦘', '🐙'];
const AVATAR_NAMES = ['Renard', 'Panda', 'Lion', 'Koala', 'Manchot', 'Perroquet', 'Dromadaire', 'Girafe', 'Tigre', 'Tortue', 'Kangourou', 'Pieuvre'];
let state = null;
let lastKey = '';
const PHONE_SOUNDS = ['mauvaise-reponse', 'joker-5050', 'joker-public'];
let voteKey = '';
let voteReadyAt = 0;
const board = createBoard($('.play'));

const favourite = Math.floor(Math.random() * AVATARS.length);
$('#avatars').append(...AVATARS.map((a, i) => {
  const label = el('label');
  const input = el('input');
  Object.assign(input, { type: 'radio', name: 'avatar', value: a, checked: i === favourite });
  input.setAttribute('aria-label', AVATAR_NAMES[i]);
  label.append(input, el('span', '', a));
  return label;
}));
$('#code').value = (new URLSearchParams(location.search).get('c') || '').toUpperCase().slice(0, 4);

function backToJoin(text) {
  store.del('player');
  state = null;
  show('join');
  $('#join-error').textContent = text;
}

const send = connect({
  onOpen() {
    const saved = store.get('player');
    const wanted = $('#code').value;
    if (saved && (state || !wanted || wanted === saved.code)) send({ t: 'rejoin', ...saved });
  },
  onMessage(m) {
    if (m.t === 'joined') store.set('player', { code: m.code, id: m.id, secret: m.secret });
    if (m.t === 'error') $('#join-error').textContent = m.text;
    if (m.t === 'closed') backToJoin('Cette partie est terminée. Demande le nouveau code.');
    if (m.t === 'kicked') backToJoin('L’animateur t’a retiré de la partie.');
    if (m.t === 'answered' && state) {
      state.me.answer = m.choice;
      render(state, true);
    }
    if (m.t === 'state') render(m);
  },
});

/* Écurie : choix du cheval avant le départ */
let stableKey = '';
function renderStable(s) {
  const race = isRace(s);
  $('#stable').hidden = !race || !s.stable;
  if (!race || !s.stable) return;
  const key = JSON.stringify([s.stable, s.me.horse, s.stableFull]);
  if (key === stableKey) return;
  stableKey = key;
  $('#stable-grid').replaceChildren(...s.stable.map(({ id, rider }) => {
    const h = HORSE_BY_ID.get(id);
    const b = el('button', `stall ${id === s.me.horse ? 'mine' : ''}`);
    b.type = 'button';
    b.disabled = !!rider && !s.stableFull;
    b.setAttribute('aria-pressed', id === s.me.horse);
    const pic = el('span', 'pic');
    pic.innerHTML = horseSvg(h);
    b.append(pic, el('b', '', h.name), el('small', '', rider ? `pris par ${rider}` : id === s.me.horse ? 'ton cheval' : 'libre'));
    b.onclick = () => send({ t: 'horse', id });
    return b;
  }));
}

function fillStandings(list, rows) {
  list.replaceChildren(...rows.flatMap((r, k) => {
    const li = el('li', `rk ${r.me ? 'me' : ''}`);
    li.append(el('span', 'rank', r.rank), face(r, isRace(state)), el('span', 'name', r.me ? `${r.name} (toi)` : r.name),
      moveMark(state.phase === 'reveal' ? r.move : 0), el('span', 'score', isRace(state) ? `${r.pos} ${r.pos > 1 ? 'haies' : 'haie'}` : r.score.toLocaleString('fr-FR')));
    // Pointillés quand on saute des places entre la tête et le joueur
    const gap = k && r.i - rows[k - 1].i > 1 ? [el('li', 'gap')] : [];
    return [...gap, li];
  }));
}

/* ---------- Jokers ---------- */
function renderJokers(s) {
  const { me, q } = s;
  const J = me.jokers;
  const open = (s.phase === 'question' || s.phase === 'countdown') && me.answer === null;
  $('#jokers').hidden = !J.on || !open;
  $('#joker-fifty').disabled = !J.fifty || s.phase !== 'question' || s.paused;
  $('#joker-public').disabled = !J.public || s.phase !== 'question' || s.paused;
  const note = $('#joker-note');
  note.hidden = !J.on || !J.used || !['question', 'answered'].includes(document.body.dataset.screen);
  note.textContent = J.used ? `Joker utilisé : les points de cette question sont divisés par ${2 ** J.used}.` : '';
  // Vote du public : le public « vote » quelques secondes, puis les barres montent
  const vote = $('#vote');
  vote.hidden = !J.vote || !['question', 'answered', 'locked'].includes(document.body.dataset.screen);
  if (!J.vote) return;
  const key = `${q.token}`;
  if (voteKey !== key) {
    voteKey = key;
    voteReadyAt = performance.now() + 3500;
    setTimeout(() => { if (state) render(state, true); }, 3600);
  }
  const ready = performance.now() >= voteReadyAt;
  $('#vote-msg').textContent = ready ? '' : '· le public vote…';
  $('#vote-bars').replaceChildren(...[0, 1, 2, 3].map((i) => {
    const col = el('div', `vcol ${J.gone.includes(i) ? 'out' : ''}`);
    const bar = el('i', ready ? '' : 'wait');
    bar.style.height = ready ? `${Math.max(2, J.vote[i])}%` : '';
    col.append(el('b', 'pc', ready && !J.gone.includes(i) ? `${J.vote[i]} %` : ''), el('span', 'track'), el('b', 'L', 'ABCD'[i]));
    col.querySelector('.track').append(bar);
    return col;
  }));
}

function useJoker(kind) {
  if (!state) return;
  Sound.unlock(PHONE_SOUNDS);
  if (state.settings.phoneSounds) Sound.play(kind === 'fifty' ? 'joker-5050' : 'joker-public');
  send({ t: 'joker', kind, token: state.q.token });
}
$('#joker-fifty').onclick = () => useJoker('fifty');
$('#joker-public').onclick = () => useJoker('public');

function render(s, local) {
  state = s;
  const { me, q } = s;
  const answered = s.phase === 'question' && me.answer !== null;
  show(answered ? 'answered' : s.phase);
  // Son sur le téléphone à la révélation : petite fanfare si c'est juste, la musique « mauvaise réponse » sinon
  const key = `${s.phase}${s.index}`;
  if (key !== lastKey && s.phase === 'reveal' && me.answer !== null && s.settings.phoneSounds && !isRace(s)) Sound.play(me.correct ? 'bonne' : 'mauvaise-reponse');
  lastKey = key;
  document.body.classList.toggle('paused', s.paused);
  if (!local) board.update(s);
  const race = isRace(s);
  $('#my-avatar').replaceWith(Object.assign(face(me, race), { id: 'my-avatar' }));
  $('#my-name').textContent = me.name;
  $('#my-rank').hidden = s.phase === 'lobby' || (s.index === 0 && s.phase !== 'reveal');
  $('#my-rank').textContent = `${ordinal(me.rank)} sur ${s.playerCount}`;
  $('#my-score').textContent = points(me.score);

  if (s.phase === 'lobby') {
    const w = face(me, race);
    w.id = 'wait-avatar';
    w.classList.add('huge');
    $('#wait-avatar').replaceWith(w);
    renderStable(s);
  }
  if (q) $('#prompt').textContent = q.prompt;

  if (s.phase === 'countdown' || s.phase === 'question' || s.phase === 'locked') {
    $('#slates').replaceChildren(...[0, 1, 2, 3].map((i) => {
      const b = el('button', 'ans');
      b.type = 'button';
      const removed = me.jokers.gone.includes(i); // retirée par le joker 50:50
      b.disabled = !q.choices || answered || s.paused || s.phase === 'locked' || removed;
      if (me.answer !== null) b.classList.add(i === me.answer ? 'sel' : 'gone');
      else if (removed) b.classList.add('gone');
      b.append(el('b', 'L', 'ABCD'[i]), el('span', 'text', q.choices ? q.choices[i] : ''));
      // Résultat du vote du public, aussi rappelé sur chaque réponse
      const v = me.jokers.vote;
      if (v && !removed && performance.now() >= voteReadyAt) b.append(el('span', 'pct', `${v[i]} %`));
      b.onclick = () => {
        Sound.unlock(PHONE_SOUNDS);
        send({ t: 'answer', choice: i, token: q.token });
      };
      return b;
    }));
  }

  renderJokers(s);

  if (s.phase === 'reveal') {
    $('#country').textContent = q.title;
    $('#reveal-flag').hidden = !q.flag;
    if (q.flag && $('#reveal-flag').getAttribute('src') !== q.flag) $('#reveal-flag').src = q.flag;
    $('#facts').textContent = q.details;
    $('#facts').hidden = !q.details;
    $('#result').className = `result ${me.correct ? 'good' : me.answer === null ? '' : 'bad'}`;
    $('#result-title').textContent = me.correct ? `Juste ! +${me.gain}` : me.answer === null ? 'Pas de réponse' : 'Raté !';
    const streak = me.correct && me.streak > 1 ? `${me.streak} bonnes réponses d’affilée. ` : '';
    const wrong = !me.correct && me.answer !== null ? `Tu avais répondu ${q.choices[me.answer]}. ` : '';
    const jokers = me.correct && me.jokers.used ? `Points divisés par ${2 ** me.jokers.used} (joker). ` : '';
    $('#result-text').textContent = `${streak}${jokers}${wrong}` || `${ordinal(me.rank)} place sur ${s.playerCount}.`;
    fillStandings($('#standings'), s.board);
    // Course : sa propre piste, avec le saut ou la haie renversée
    $('#my-race').hidden = !race;
    if (race) {
      const box = $('#my-race .lanes');
      const key = `${s.index}`;
      renderRace(box, [{ name: me.name, horse: me.horse, pos: me.pos, jump: me.jump, me: true }], s.total, {
        animate: box.dataset.key !== key, key, onSound: s.settings.phoneSounds ? (n) => Sound.play(n) : null,
      });
    }
    $('.standings-card .next-bar').classList.toggle('off', !s.next);
  }

  if (s.phase === 'end') {
    $('#end-avatar').replaceWith(Object.assign(face(me, race), { id: 'end-avatar' }));
    $('#end-avatar').classList.add('huge');
    const won = race ? 'Ton cheval gagne la course !' : 'Tu gagnes la partie !';
    $('#end-rank').textContent = me.rank === 1 ? won : `${ordinal(me.rank)} place sur ${s.playerCount}`;
    $('#end-text').textContent = race
      ? `${HORSE_BY_ID.get(me.horse)?.name || 'Ton cheval'} a sauté ${me.pos} ${me.pos > 1 ? 'haies' : 'haie'}, avec ${points(me.score)}. Reste là pour la prochaine course.`
      : `Tu termines avec ${points(me.score)}. Reste là pour la prochaine partie.`;
    fillStandings($('#end-standings'), s.board);
  }
}

$('#join-form').onsubmit = (e) => {
  e.preventDefault();
  $('#join-error').textContent = '';
  Sound.unlock(PHONE_SOUNDS);
  send({
    t: 'join',
    code: $('#code').value,
    name: $('#name').value,
    avatar: new FormData(e.target).get('avatar'),
  });
};
