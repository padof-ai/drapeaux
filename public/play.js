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

/* Avant le départ : son visage, et en course son cheval et sa tenue */
let lookKey = '';
const COLOR_NAMES = { '#e5232b': 'rouge', '#f97316': 'orange', '#facc15': 'jaune', '#22c55e': 'vert', '#0ea5a4': 'turquoise', '#60a5fa': 'bleu ciel', '#2f6fff': 'bleu', '#0a0c62': 'bleu marine', '#8e44ad': 'violet', '#ff7ab6': 'rose', '#ffffff': 'blanc', '#1a1a1a': 'noir' };
const COAT_NAMES = { '#a0522d': 'alezan', '#6b3b1f': 'bai brun', '#2b2421': 'noir', '#d9a85a': 'palomino', '#b9bec6': 'gris', '#eeeae2': 'blanc' };
const sendLook = (change) => send({ t: 'look', ...change });
let nameTimer = null;
$('#horse-name').addEventListener('input', (e) => {
  clearTimeout(nameTimer);
  nameTimer = setTimeout(() => sendLook({ horse: e.target.value }), 500);
});
$('#horse-name').addEventListener('change', (e) => { clearTimeout(nameTimer); sendLook({ horse: e.target.value }); });

function swatches(box, list, current, field, names) {
  box.replaceChildren(...list.map((c) => {
    const b = el('button', `sw ${c === current ? 'on' : ''}`);
    b.type = 'button';
    b.style.background = c;
    b.setAttribute('aria-label', names[c] || c);
    b.setAttribute('aria-pressed', c === current);
    b.onclick = () => sendLook({ [field]: c });
    return b;
  }));
}

function renderLook(s) {
  const race = isRace(s);
  const me = s.me;
  const L = me.look;
  const faces = s.faces || [];
  $('#look').hidden = false;
  document.querySelectorAll('#look .only-race').forEach((n) => { n.hidden = !race; });
  const key = JSON.stringify([race, L, faces.map((f) => [f.id, f.owner, f.v]), s.drawnTaken, s.horseNames]);
  if (key === lookKey) return;
  lookKey = key;
  const pic = standingJockey(me);
  pic.id = 'look-jockey';
  pic.classList.add('look-jockey');
  $('#look-jockey').replaceWith(pic);
  $('#look-name').textContent = me.name;
  $('#look-horse').textContent = `sur ${L.horse}`;
  if (document.activeElement !== $('#horse-name')) $('#horse-name').value = L.horse;
  $('#face-lbl').textContent = faces.length ? 'Mon visage' : 'Mon visage dessiné';
  $('#drawn-pick').previousElementSibling.hidden = !faces.length;
  $('#face-pick').hidden = !faces.length;
  $('#face-pick').replaceChildren(...faces.map((f) => {
    const info = FACES.get(f.id);
    const mine = L.face === f.id;
    const other = f.owner && f.owner !== me.id;
    const b = el('button', `fp ${mine ? 'on' : ''}`);
    b.type = 'button';
    b.disabled = !!other;
    b.setAttribute('aria-pressed', mine);
    const img = el('img');
    img.src = info.url;
    img.alt = '';
    b.append(img, el('small', '', other ? 'pris' : f.name));
    b.onclick = () => sendLook({ face: mine ? null : f.id });
    return b;
  }));
  // Visages dessinés : un déjà pris par un autre joueur n'est plus proposé
  const takenDrawn = s.drawnTaken || {};
  $('#drawn-pick').replaceChildren(...DRAWN_FACES.map((d) => {
    const mine = L.face === d.id;
    const other = takenDrawn[d.id] && takenDrawn[d.id] !== me.id;
    const b = el('button', `fp drawn ${mine ? 'on' : ''}`);
    b.type = 'button';
    b.disabled = !!other;
    b.setAttribute('aria-pressed', mine);
    const pic = el('span', 'fp-pic');
    pic.innerHTML = faceSvg(L, { drawn: d, fit: GENERIC_FIT }, { cap: false });
    b.append(pic, el('small', '', other ? 'pris' : d.name));
    b.onclick = () => sendLook({ face: mine ? null : d.id });
    return b;
  }));
  // Noms de chevaux proposés (ceux déjà pris par les autres sont grisés)
  const usedNames = new Set((s.horseNames || []).filter((n) => n !== L.horse));
  $('#name-pick').replaceChildren(...HORSE_NAMES.map((n) => {
    const b = el('button', `chip-b ${n === L.horse ? 'on' : ''}`, n);
    b.type = 'button';
    b.disabled = usedNames.has(n);
    b.onclick = () => { $('#horse-name').value = n; sendLook({ horse: n }); };
    return b;
  }));
  $('#motif-pick').replaceChildren(...MOTIFS.map((m) => {
    const b = el('button', `seg-b ${L.motif === m ? 'on' : ''}`, MOTIF_NAMES[m]);
    b.type = 'button';
    b.setAttribute('aria-pressed', L.motif === m);
    b.onclick = () => sendLook({ motif: m });
    return b;
  }));
  swatches($('#c1-pick'), SILKS, L.c1, 'c1', COLOR_NAMES);
  swatches($('#c2-pick'), SILKS, L.c2, 'c2', COLOR_NAMES);
  swatches($('#coat-pick'), COATS.map((c) => c.id), L.coat, 'coat', COAT_NAMES);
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

/* ---------- Vote du thème ---------- */
function renderVote(s) {
  const v = s.vote;
  if (!v) return;
  const mine = s.me.ballot;
  const winner = v.options.find((o) => o.id === v.winner);
  $('#pvote-step').textContent = isRace(s) ? `Avant la question ${s.index + 1} · arrivée à la haie ${s.total}` : `Avant la question ${s.index + 1} sur ${s.total}`;
  $('#pvote-title').textContent = winner ? `Thème choisi : ${winner.name}` : 'Choisis le thème de la prochaine question';
  $('#pvote-buttons').replaceChildren(...v.options.map((o, i) => {
    const b = el('button', `ans pvote ${i === mine ? 'sel' : ''} ${winner ? (o.id === v.winner ? 'good' : 'gone') : ''}`);
    b.type = 'button';
    b.disabled = s.phase !== 'vote' || s.paused;
    b.append(el('b', 'L', 'ABCDE'[i]), el('span', 'text', o.name));
    b.onclick = () => send({ t: 'vote', i });
    return b;
  }));
  $('#pvote-status').textContent = winner ? 'C’est parti !' : mine !== undefined ? 'Vote enregistré. Tu peux encore changer d’avis.' : 'Le thème qui a le plus de voix l’emporte.';
}

/* ---------- Bonus de la course : tous ceux du joueur, cumulables, en un geste ---------- */
let aiming = -1; // bonus d'attaque en train de viser un cheval
function renderBonus(s) {
  const { me } = s;
  const box = $('#bonus');
  const race = bonusOnFor(s);
  const hits = (me.hits || []).filter(Boolean);
  // Une attaque reçue pendant cette question
  $('#hit').hidden = !race || !hits.length || s.phase === 'reveal';
  $('#hit').textContent = hits.map((h) => (h.blocked
    ? `🛡️ Ton bouclier a arrêté ${h.name.toLowerCase()} de ${h.from} !`
    : `${h.icon} ${h.from} t’a lancé : ${h.name} !`)).join(' ');
  $('#hit').classList.toggle('blocked', hits.length > 0 && hits.every((h) => h.blocked));
  const items = me.items || [];
  const active = me.active || [];
  const sent = me.sent || [];
  const token = s.q ? s.q.token : '';
  // Avant de répondre : seulement un rappel. Les bonus se choisissent après la réponse, dans leur propre fenêtre.
  const teaser = $('#bonus-teaser');
  const waiting = me.answer === null;
  teaser.hidden = !race || !items.length || s.phase !== 'question' || s.paused || (!waiting && !bonusClosed.has(token));
  teaser.disabled = waiting;
  if (!teaser.hidden) teaser.textContent = waiting ? `🎁 ${items.length} bonus à utiliser juste après ta réponse` : '🎁 Rouvrir mes bonus';
  teaser.onclick = () => { bonusClosed.delete(token); render(state, true); };
  const open = race && s.phase === 'question' && !s.paused && me.answer !== null && !bonusClosed.has(token)
    && (items.length || active.length || sent.length || me.reversed);
  document.body.classList.toggle('bonus-step', !!open);
  if (!open) {
    box.hidden = true;
    aiming = -1;
    return;
  }
  box.hidden = false;
  const parts = [el('p', 'bonus-ok', 'Réponse enregistrée ✓'), el('h2', 'bonus-title', items.length ? 'Tu veux utiliser un bonus ?' : 'Tes bonus')];
  parts[1].id = 'bonus-title';
  if (me.reversed) parts.push(el('p', 'reversed-note', '🔄 Ton cheval est à l’envers : chaque bonne réponse le fait reculer. Il te faut une boussole 🧭 !'));
  if (items.length) {
    parts.push(el('p', 'hint', 'Tu peux en utiliser plusieurs différents : ils se cumulent.'));
    const grid = el('div', 'bonus-grid');
    for (const it of items) {
      const b = el('button', `bonus-btn ${it.kind} ${aiming === it.k ? 'aim' : ''}`);
      b.type = 'button';
      const blocked = it.id === 'chrono' && me.lastStretch;
      b.disabled = blocked;
      b.append(el('span', 'bonus-icon', it.icon), el('b', '', it.name), el('small', '', blocked ? 'Pas utilisable dans la dernière ligne droite.' : it.text));
      b.onclick = () => {
        if (it.kind === 'attack') {
          aiming = aiming === it.k ? -1 : it.k;
          render(state, true);
        } else send({ t: 'item', k: it.k, token });
      };
      grid.append(b);
    }
    parts.push(grid);
    if (aiming >= 0) {
      const list = el('div', 'targets');
      list.append(el('p', 'hint', 'Touche le cheval à viser :'));
      if (!me.targets || !me.targets.length) list.append(el('p', 'hint', 'Personne devant toi pour l’instant : garde ce bonus pour plus tard.'));
      for (const t of me.targets || []) {
        const b = el('button', 'target');
        b.type = 'button';
        b.append(face(t, true), el('span', '', t.name), el('small', '', `${t.pos} ${t.pos > 1 ? 'haies' : 'haie'}`));
        b.onclick = () => { const k = aiming; aiming = -1; send({ t: 'item', k, target: t.id, token }); };
        list.append(b);
      }
      parts.push(list);
    }
  }
  for (const x of sent) parts.push(el('p', 'bonus-used', `${x.icon} ${x.name} lancé sur ${x.to} ✓`));
  if (active.length) parts.push(el('p', 'bonus-used', `Activés : ${active.map((a) => `${a.icon} ${a.name}`).join(', ')} ✓`));
  const done = el('button', 'btn gold bonus-done', items.length && !active.length && !sent.length ? 'Pas de bonus cette fois' : 'C’est bon !');
  done.type = 'button';
  done.onclick = () => { bonusClosed.add(token); aiming = -1; send({ t: 'bonusDone' }); render(state, true); };
  parts.push(done);
  box.replaceChildren(...parts);
}
const bonusClosed = new Set(); // questions pour lesquelles le joueur a fermé la fenêtre des bonus
const bonusOnFor = (s) => isRace(s) && s.settings.bonus !== 'aucun';

function render(s, local) {
  state = s;
  setFaces(s);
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
  // Course : tous les chevaux sur le champ de course (pas de haies pendant la question)
  const pp = $('#pel-phone');
  if (!race || !s.field) pp.hidden = true;
  else if (['countdown', 'question', 'locked', 'reveal'].includes(s.phase)) renderPeloton(pp, s.field, s.total, { me: me.name, spread: 56 });
  document.body.classList.toggle('course', race);
  if (s.phase === 'vote' || s.phase === 'voted') renderVote(s);
  if (q) {
    $('#pquiz').hidden = s.settings.themes.length < 2;
    $('#pquiz').textContent = q.quiz;
  }
  renderBonus(s);
  $('#my-avatar').replaceWith(Object.assign(face(me, race), { id: 'my-avatar' }));
  $('#my-name').textContent = me.name;
  $('#my-rank').hidden = s.phase === 'lobby' || (s.index === 0 && s.phase !== 'reveal');
  $('#my-rank').textContent = `${ordinal(me.rank)} sur ${s.playerCount}`;
  $('#my-score').textContent = race ? `${me.pos} ${me.pos > 1 ? 'haies' : 'haie'}` : points(me.score);

  if (s.phase === 'lobby') {
    const w = face(me, race);
    w.id = 'wait-avatar';
    w.classList.add('huge');
    w.hidden = race;
    $('#wait-avatar').replaceWith(w);
    renderLook(s);
    $('[data-view="lobby"] h1').textContent = race ? 'Tu es au paddock !' : 'Tu es sur le plateau !';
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
    const jokers = me.correct && me.jokers.used && !isRace(s) ? `Points divisés par ${2 ** me.jokers.used} (joker). ` : '';
    // Course : ce qui est arrivé au cheval
    if (isRace(s)) {
      const haies = `${me.adv} ${me.adv > 1 ? 'haies' : 'haie'}`;
      const raceTitle = me.jump === 'glisse' ? '🌧️ Glissade dans la boue : tu recules !' : me.stole ? `⏱️ Chrono volé ! +${me.adv} haies` : me.jump === 'recul' ? '🔄 Juste… mais ton cheval recule !' : me.jump === 'demi' ? '🔄 Ton cheval est à l’envers' : me.jump === 'geante' ? '🧱 Bloqué par une haie géante !'
        : me.adv && me.correct ? `Juste ! +${haies}`
          : me.adv ? `Raté… mais tu avances de ${haies} !`
            : null;
      if (raceTitle) $('#result-title').textContent = raceTitle;
      if (me.adv && !me.correct) $('#result').className = 'result good';
    }
    // Course : ce qui s'est passé avec les bonus
    const notes = [];
    if (race && me.fastest) notes.push('⏱️ Le plus rapide : une haie de plus !');
    if (race && me.stole) notes.push(`⏱️ Tu as volé le chrono de ${me.stole}.`);
    if (race && me.robbed) notes.push(`⏱️ ${me.robbed} t’a volé ton chrono de plus rapide !`);
    if (race && me.refund) notes.push('⏱️ Pas de chrono à voler cette fois : ton bonus t’est rendu.');
    if (race) for (const h of me.hits || []) notes.push(`${h.icon} ${h.from} t’a lancé : ${h.name}.`);
    const fast = notes.length ? `${notes.join(' ')} ` : '';
    $('#result-text').textContent = `${fast}${race ? '' : streak}${jokers}${wrong}` || `${ordinal(me.rank)} place sur ${s.playerCount}.`;
    fillStandings($('#standings'), s.board);
    // Un nouveau bonus gagné à cette correction
    const fresh = s.me.newItems || [];
    $('#new-item').hidden = !fresh.length;
    if (fresh.length) $('#new-item').textContent = `🎁 Nouveau bonus : ${fresh.map((n) => `${n.icon} ${n.name}`).join(', ')} ! ${fresh[0].text}`;
    // Course : sa propre piste, avec le saut ou la haie renversée
    $('#my-race').hidden = !race;
    if (race) {
      const box = $('#my-race .lanes');
      const key = `${s.index}`;
      renderRace(box, [{ name: me.name, look: me.look, pos: me.pos, jump: me.jump, adv: me.adv, reversed: me.reversed || me.jump === 'recul' || me.jump === 'demi', me: true }], s.total, {
        animate: box.dataset.key !== key, key, onSound: s.settings.phoneSounds ? (n) => Sound.play(n) : null,
      });
    }
    $('.standings-card .next-bar').classList.toggle('off', !s.next);
  }

  if (s.phase === 'end') {
    $('#end-avatar').replaceWith(Object.assign(race ? standingJockey(me) : face(me, race), { id: 'end-avatar' }));
    $('#end-avatar').classList.add('huge');
    const won = race ? 'Ton cheval gagne la course !' : 'Tu gagnes la partie !';
    $('#end-rank').textContent = me.rank === 1 ? won : `${ordinal(me.rank)} place sur ${s.playerCount}`;
    $('#end-text').textContent = race
      ? `${me.look.horse} a sauté ${me.pos} ${me.pos > 1 ? 'haies' : 'haie'} sur ${s.total}.${s.photoFinish && me.rank <= 2 ? ' Photo finish : départagé par la vitesse de réponse à la dernière question.' : ''} Reste là pour la prochaine course.`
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
