/* Écran du joueur (téléphone) */
const AVATARS = ['🦊', '🐼', '🦁', '🐨', '🐧', '🦜', '🐫', '🦒', '🐯', '🐢', '🦘', '🐙'];
const AVATAR_NAMES = ['Renard', 'Panda', 'Lion', 'Koala', 'Manchot', 'Perroquet', 'Dromadaire', 'Girafe', 'Tigre', 'Tortue', 'Kangourou', 'Pieuvre'];
let state = null;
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

function render(s, local) {
  state = s;
  const { me, q } = s;
  const answered = s.phase === 'question' && me.answer !== null;
  show(answered ? 'answered' : s.phase);
  if (!local) board.update(s);
  $('#my-avatar').textContent = me.avatar;
  $('#my-name').textContent = me.name;
  $('#my-score').textContent = points(me.score);

  if (s.phase === 'lobby') $('#wait-avatar').textContent = me.avatar;

  if (s.phase === 'countdown' || s.phase === 'question') {
    $('#slates').replaceChildren(...[0, 1, 2, 3].map((i) => {
      const b = el('button', `slate s${i}`);
      b.type = 'button';
      b.disabled = !q.choices || answered;
      if (answered) b.classList.add(i === me.answer ? 'mine' : 'wrong');
      b.append(el('b', 'letter', 'ABCD'[i]), el('span', 'text', q.choices ? q.choices[i] : ''));
      b.onclick = () => send({ t: 'answer', choice: i, token: q.token });
      return b;
    }));
  }

  if (s.phase === 'reveal') {
    const { name, capital, continent } = q.country;
    $('#country').textContent = name;
    $('#facts').textContent = capital ? `Capitale : ${capital}. ${continent}.` : `${continent}.`;
    $('#result').classList.toggle('good', me.correct);
    $('#result-title').textContent = me.correct ? `Juste ! +${me.gain}` : me.answer === null ? 'Temps écoulé' : 'Raté !';
    const streak = me.correct && me.streak > 1 ? `${me.streak} bonnes réponses d’affilée. ` : '';
    const wrong = !me.correct && me.answer !== null ? `Tu avais répondu ${q.choices[me.answer]}. ` : '';
    $('#result-text').textContent = `${streak}${wrong}${ordinal(me.rank)} place sur ${s.playerCount}.`;
  }

  if (s.phase === 'end') {
    $('#end-avatar').textContent = me.avatar;
    $('#end-rank').textContent = me.rank === 1 ? 'Tu gagnes la partie !' : `${ordinal(me.rank)} place sur ${s.playerCount}`;
    $('#end-text').textContent = `Tu termines avec ${points(me.score)}. Reste là pour la prochaine partie.`;
  }
}

$('#join-form').onsubmit = (e) => {
  e.preventDefault();
  $('#join-error').textContent = '';
  send({
    t: 'join',
    code: $('#code').value,
    name: $('#name').value,
    avatar: new FormData(e.target).get('avatar'),
  });
};
