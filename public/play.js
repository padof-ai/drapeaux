/* Écran du joueur (téléphone) */
const AVATARS = ['🦊', '🐼', '🦁', '🐨', '🐧', '🦜', '🐫', '🦒', '🐯', '🐢', '🦘', '🐙'];
const AVATAR_NAMES = ['Renard', 'Panda', 'Lion', 'Koala', 'Manchot', 'Perroquet', 'Dromadaire', 'Girafe', 'Tigre', 'Tortue', 'Kangourou', 'Pieuvre'];
let state = null;
let lastKey = '';
const PHONE_SOUNDS = ['mauvaise-reponse', 'joker-5050', 'joker-public'];
let voteKey = '';
let inkToken = '';
let inkUntil = 0;
let lostAt = 0; // depuis quand la partie est introuvable (redémarrage du serveur)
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
// QR code personnel de reconnexion (donné par l'animateur) : on reprend la place du joueur, puis on nettoie l'adresse
{
  const params = new URLSearchParams(location.search);
  const r = (params.get('r') || '').split('.');
  if (r.length === 2 && /^[a-f0-9]{24}$/.test(r[0]) && /^[a-f0-9]{24}$/.test(r[1]) && $('#code').value) {
    store.set('player', { code: $('#code').value, id: r[0], secret: r[1] });
    history.replaceState(null, '', `${location.pathname}?c=${$('#code').value}`);
  }
}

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
    else peekRoom();
  },
  onMessage(m) {
    if (m.t === 'joined') store.set('player', { code: m.code, id: m.id, secret: m.secret });
    if (m.t === 'error') $('#join-error').textContent = m.text;
    if (m.t === 'closed') {
      // Le serveur vient peut-être de redémarrer : on attend que l'animateur récupère la partie (3 minutes au plus)
      const saved = store.get('player');
      if (!m.final && saved) {
        if (!lostAt) lostAt = Date.now();
        if (Date.now() - lostAt < 3 * 60 * 1000) {
          $('#offline').hidden = false;
          $('#offline').textContent = 'Le jeu redémarre… on attend l’animateur, ne ferme pas cette page.';
          setTimeout(() => send({ t: 'rejoin', ...saved }), 3000);
          return;
        }
      }
      lostAt = 0;
      backToJoin('Cette partie est terminée. Demande le nouveau code.');
    }
    if (m.t === 'joined') {
      keepAwake(true); // le téléphone ne se met plus en veille pendant la partie
      lostAt = 0;
      $('#offline').textContent = 'Connexion perdue, on se reconnecte…';
    }
    if (m.t === 'kicked') backToJoin('L’animateur t’a retiré de la partie.');
    if (m.t === 'answered' && state) {
      state.me.answer = m.choice;
      render(state, true);
    }
    if (m.t === 'peek' && !state) { peek = m; paintDraft(); paintTeams(); }
    if (m.t === 'state') render(m);
  },
});

/* Avant le départ : son visage, et en course son cheval et sa tenue */
let lookKey = '';
const COLOR_NAMES = { '#e5232b': 'rouge', '#f97316': 'orange', '#facc15': 'jaune', '#22c55e': 'vert', '#0ea5a4': 'turquoise', '#60a5fa': 'bleu ciel', '#2f6fff': 'bleu', '#0a0c62': 'bleu marine', '#8e44ad': 'violet', '#ff7ab6': 'rose', '#ffffff': 'blanc', '#1a1a1a': 'noir' };
const COAT_NAMES = { '#a0522d': 'alezan', '#6b3b1f': 'bai brun', '#2b2421': 'noir', '#d9a85a': 'palomino', '#b9bec6': 'gris', '#eeeae2': 'blanc' };
// Avant d'avoir rejoint, le jockey se prépare en local (brouillon) ; ensuite chaque changement part au serveur
let peek = null;
let draft = null;
const sendLook = (change) => {
  if (state) return send({ t: 'look', ...change });
  Object.assign(draft, change);
  paintDraft();
};
function newDraft() {
  const taken = new Set((peek && peek.horseNames) || []);
  const names = HORSE_NAMES.filter((n) => !taken.has(n));
  const any = (list) => list[Math.floor(Math.random() * list.length)];
  const c1 = any(SILKS);
  return { horse: any(names.length ? names : HORSE_NAMES), coat: any(COATS).id, motif: any(MOTIFS), c1, c2: any(SILKS.filter((c) => c !== c1)), face: null };
}
function peekRoom() {
  const code = $('#code').value.trim().toUpperCase();
  if (code.length === 4 && !state) send({ t: 'peek', code });
}
$('#code').addEventListener('input', peekRoom);
// Jeu par équipes : on écrit son équipe, ou on touche celle d'un autre joueur déjà arrivé
let teamsKey = '';
function paintTeams() {
  const on = !!(peek && peek.teamsOn);
  $('#team-field').hidden = !on;
  $('#team').required = on;
  const teams = (peek && peek.teams) || [];
  const key = JSON.stringify(teams);
  if (key === teamsKey) return;
  teamsKey = key;
  $('#team-list').replaceChildren(...teams.map((t) => Object.assign(el('option'), { value: t })));
  $('#team-chips').replaceChildren(...teams.map((t) => {
    const b = el('button', 'chip-b', t);
    b.type = 'button';
    b.onclick = () => { $('#team').value = t; };
    return b;
  }));
}
$('#name').addEventListener('input', () => { if (peek) paintDraft(); });
setInterval(() => { if (!state && !$('.join').hidden) peekRoom(); }, 5000);
// L'éditeur du jockey est le même bloc, sur l'écran d'arrivée puis dans la salle d'attente
function placeLook(where) {
  const look = $('#look');
  if (where === 'join' && look.parentElement !== $('#join-form')) $('#join-form').insertBefore(look, $('#join-error'));
  if (where === 'wait' && look.parentElement === $('#join-form')) $('.wait[data-view="lobby"] .panel').insertBefore(look, $('#edit-look'));
}
function paintDraft() {
  if (!peek || state) return;
  if (!draft) draft = newDraft();
  setFaces({ code: peek.code, faces: peek.faces });
  const race = peek.mode === 'course';
  $('#mascot-field').hidden = race;
  document.body.classList.toggle('course', race);
  $('.join h1').textContent = race ? 'Prépare ton jockey et en piste !' : 'Trouve la bonne réponse avant les autres !';
  placeLook('join');
  $('#look').classList.remove('collapsed');
  paintLook({ race, me: { id: null, name: $('#name').value.trim() || 'Toi', look: draft, avatar: '🦊' }, faces: peek.faces, drawnTaken: peek.drawnTaken, horseNames: peek.horseNames });
}
$('#edit-look').onclick = () => {
  const open = $('#look').classList.toggle('collapsed');
  $('#edit-look').textContent = open ? 'Modifier mon jockey' : 'C’est bon';
};
let nameTimer = null;
$('#horse-name').addEventListener('input', (e) => {
  clearTimeout(nameTimer);
  nameTimer = setTimeout(() => sendLook({ horse: e.target.value }), state ? 500 : 150);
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
  placeLook('wait');
  $('#edit-look').hidden = false;
  if (!lookPlaced) {
    lookPlaced = true;
    $('#look').classList.add('collapsed'); // déjà réglé sur l'écran d'arrivée : on peut le rouvrir
  }
  paintLook({ race: isRace(s), me: s.me, faces: s.faces || [], drawnTaken: s.drawnTaken, horseNames: s.horseNames });
}
let lookPlaced = false;

function paintLook({ race, me, faces, drawnTaken, horseNames }) {
  const L = me.look;
  const s = { drawnTaken, horseNames };
  $('#look').hidden = false;
  document.querySelectorAll('#look .only-race').forEach((n) => { n.hidden = !race; });
  const key = JSON.stringify([race, me.name, L, faces.map((f) => [f.id, f.owner, f.v]), s.drawnTaken, s.horseNames]);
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
      moveMark(state.phase === 'reveal' ? r.move : 0), el('span', 'score', isRace(state) ? raceLabel(r.score, state.total) : r.score.toLocaleString('fr-FR')));
    // Pointillés quand on saute des places entre la tête et le joueur
    const gap = k && r.i - rows[k - 1].i > 1 ? [el('li', 'gap')] : [];
    return [...gap, li];
  }));
}

/* ---------- Jokers ---------- */
function renderJokers(s) {
  const { me, q } = s;
  const J = me.jokers;
  const open = (s.phase === 'question' || s.phase === 'countdown') && me.answer === null && !(q && q.estimate) && !me.spectator;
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
  // Course : l'hippodrome reste visible pendant le choix du thème
  const hp = $('#pvote-hippo');
  if (isRace(s) && s.field && s.index) renderHippodrome(hp, s.field, s.total, { me: s.me.id, key: `${s.index}-vote` });
  else hp.hidden = true;
  const v = s.vote;
  if (!v) return;
  const mine = s.me.ballot;
  const winner = v.options.find((o) => o.id === v.winner);
  $('#pvote-step').textContent = isRace(s) ? `Avant la question ${s.index + 1} · arrivée après ${s.total} haies` : `Avant la question ${s.index + 1} sur ${s.total}`;
  $('#pvote-title').textContent = winner ? `Thème choisi : ${winner.name}` : 'Choisis le thème de la prochaine question';
  $('#pvote-buttons').replaceChildren(...v.options.map((o, i) => {
    const b = el('button', `ans pvote ${i === mine ? 'sel' : ''} ${winner ? (o.id === v.winner ? 'good' : 'gone') : ''}`);
    b.type = 'button';
    b.disabled = s.phase !== 'vote' || s.paused;
    b.append(el('b', 'L', 'ABCDEF'[i]), el('span', 'text', o.name));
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
    && (items.length || active.length || sent.length);
  document.body.classList.toggle('bonus-step', !!open);
  if (!open) {
    box.hidden = true;
    aiming = -1;
    return;
  }
  box.hidden = false;
  const parts = [el('p', 'bonus-ok', me.hurry ? '⏳ Tout le monde a répondu : vite, quelques secondes pour tes bonus !' : 'Réponse enregistrée ✓'), el('h2', 'bonus-title', items.length ? 'Tu veux utiliser un bonus ?' : 'Tes bonus')];
  parts[1].id = 'bonus-title';
  if (me.shield) parts.push(el('p', 'bonus-used', '🛡️ Ton bouclier est actif : il arrêtera la prochaine attaque.'));
  if (items.length) {
    parts.push(el('p', 'hint', 'Utilise-le maintenant, ou garde-le pour plus tard : tu ne peux en avoir qu’un à la fois.'));
    const grid = el('div', 'bonus-grid');
    for (const it of items) {
      const b = el('button', `bonus-btn ${it.kind} ${aiming === it.k ? 'aim' : ''}`);
      b.type = 'button';
      const blocked = it.id === 'bouclier' && me.shield;
      b.disabled = blocked;
      b.append(el('span', 'bonus-icon', it.icon), el('b', '', it.name), el('small', '', blocked ? 'Ton bouclier est déjà actif : garde celui-ci pour plus tard.' : it.text));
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
        b.append(face(t, true), el('span', '', t.name), el('small', '', raceLabel(t.score, s.total)));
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
  applyNoel(s);
  setFaces(s);
  const { me, q } = s;
  const answered = s.phase === 'question' && me.answer !== null;
  show(answered ? 'answered' : s.phase);
  const est = !!(q && q.estimate);
  const spectator = !!me.spectator;
  // Duel final : les autres joueurs regardent
  $('#spectator').hidden = !spectator || !s.duel;
  if (spectator && s.duel) {
    const [a, b] = s.duel.players;
    $('#spectator').textContent = `⚔️ Duel final entre ${a.name} et ${b.name} (${s.duel.wins[0]} – ${s.duel.wins[1]}) : regarde le grand écran et encourage-les !`;
  }
  document.body.classList.toggle('spectating', spectator);
  document.body.classList.toggle('estimating', est);
  $('#slates').hidden = est || !['countdown', 'question', 'answered', 'locked'].includes(document.body.dataset.screen);
  renderEstimateInput(s, est, spectator);
  // Son sur le téléphone à la révélation : petite fanfare si c'est juste, la musique « mauvaise réponse » sinon
  const key = `${s.phase}${s.index}`;
  if (key !== lastKey && s.phase === 'reveal' && me.answer !== null && s.settings.phoneSounds && !isRace(s)) Sound.play(me.correct ? 'bonne' : 'mauvaise-reponse');
  lastKey = key;
  document.body.classList.toggle('paused', s.paused);
  if (!local) board.update(s);
  const race = isRace(s);
  // Course : sa propre piste, la même vue pendant la question (il galope sur place) et à la correction
  // (il court, saute, broute ou chute, et le décor défile avec lui)
  const mr = $('#my-race');
  if (!race || !['countdown', 'question', 'locked', 'reveal'].includes(s.phase)) mr.hidden = true;
  else {
    mr.hidden = false;
    const rev = s.phase === 'reveal';
    const box = $('#my-race .lanes');
    const key = `${s.index}-${rev ? 'r' : 'q'}`;
    if (box.dataset.key !== key) {
      const lane = { name: me.name, look: me.look, pos: me.pos, from: rev ? me.from : me.pos, score: me.score, jump: rev ? me.jump : '', fallAt: me.fallAt, fallCause: me.fallCause, shield: me.shield, miss: !me.correct, me: true };
      renderRace(box, [lane], s.total, { animate: rev, gallop: !rev, key, camera: 'me', onSound: null }); // Grand Prix silencieux pour l'instant (sons à retravailler)
    }
  }
  renderBigNear($('#big-near-phone'), s, me.id);
  // L'hippodrome vu de haut, avec le visage de chacun
  const hp = $('#hippo-phone');
  if (!race || !s.field) hp.hidden = true;
  else if (['countdown', 'question', 'locked', 'reveal'].includes(s.phase)) renderHippodrome(hp, s.field, s.total, { me: me.id, animate: s.phase === 'reveal', key: `${s.index}-${s.phase}` });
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
  $('#my-score').textContent = race ? raceLabel(me.score, s.total) : points(me.score);

  if (s.phase === 'rules' && s.rules) {
    const two = s.rules.page === 2;
    $('#prules-title').textContent = two ? 'Les bonus de la course' : race ? 'Comment on court ?' : 'Comment on joue ?';
    $('#prules-page').textContent = s.rules.pages > 1 ? `Mode d’emploi · ${s.rules.page} / ${s.rules.pages}` : '';
    $('#prules').hidden = two;
    $('#pbonus').hidden = !two;
    if (two) bonusGuide($('#pbonus'), s.rules.bonuses);
  }
  if (s.phase === 'rules' && s.rules && s.rules.items) {
    const key = JSON.stringify(s.rules.items);
    if ($('#prules').dataset.key !== key) {
      $('#prules').dataset.key = key;
      $('#prules').replaceChildren(...s.rules.items.map((it) => {
        const li = el('li', 'rule');
        li.append(el('span', 'rule-icon', it.icon), el('span', 'rule-text', it.text));
        return li;
      }));
    }
  }
  if (s.phase === 'duel' && s.duel) {
    const mine = s.duel.ids.includes(me.id);
    const [a, b] = s.duel.players;
    $('#pduel-text').textContent = mine
      ? `Tu es en finale contre ${(a.id === me.id ? b : a).name} ! Trois manches : à chaque question, le plus rapide des deux à répondre juste gagne la manche.`
      : `${a.name} et ${b.name} s’affrontent en trois manches. Tu ne réponds pas : regarde le grand écran !`;
  }
  $('#my-team').hidden = !(s.settings.teams && me.team);
  $('#my-team').textContent = `Équipe ${me.team}`;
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

  // Encre lancée par un adversaire : les réponses n'apparaissent qu'au bout de 3 secondes
  if (s.phase === 'question' && me.ink && q && inkToken !== q.token) {
    inkToken = q.token;
    inkUntil = Date.now() + (me.inkLeft || 0);
    setTimeout(() => render(state, true), (me.inkLeft || 0) + 60);
  }
  const inked = s.phase === 'question' && !!me.ink && me.answer === null && Date.now() < inkUntil;
  if (s.phase === 'countdown' || s.phase === 'question' || s.phase === 'locked') {
    const cover = el('div', 'ink-cover', `🐙 Encre de ${me.ink} ! Les réponses arrivent dans un instant…`);
    cover.hidden = !inked;
    $('#slates').replaceChildren(cover, ...[0, 1, 2, 3].map((i) => {
      const b = el('button', 'ans');
      b.type = 'button';
      const removed = me.jokers.gone.includes(i); // retirée par le joker 50:50
      b.disabled = !q.choices || answered || s.paused || s.phase === 'locked' || removed || spectator || inked;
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
    $('#result-title').textContent = me.correct ? (est ? `Bien vu ! +${me.gain}` : `Juste ! +${me.gain}`) : me.answer === null ? 'Pas de réponse' : est ? 'Trop loin !' : 'Raté !';
    if (s.duel) {
      const mine = s.duel.ids.includes(me.id);
      const winner = s.duel.players.find((p) => p.id === s.duel.last);
      $('#result').className = `result ${mine ? (s.duel.last === me.id ? 'good' : 'bad') : ''}`;
      $('#result-title').textContent = winner ? (winner.id === me.id ? 'Manche gagnée !' : `Manche pour ${winner.name}`) : 'Personne n’a trouvé : on rejoue !';
    }
    const streak = me.correct && me.streak > 1 ? `${me.streak} bonnes réponses d’affilée. ` : '';
    const unit = est && q.estimate.unit ? ` ${q.estimate.unit}` : '';
    const wrong = est
      ? (me.answer !== null ? `Tu avais répondu ${Number(me.answer).toLocaleString('fr-FR')}${unit}${me.closest ? ' : le plus proche de tous !' : '.'} ` : '')
      : !me.correct && me.answer !== null ? `Tu avais répondu ${q.choices[me.answer]}. ` : '';
    const jokers = me.correct && me.jokers.used && !isRace(s) ? `Points divisés par ${2 ** me.jokers.used} (joker). ` : '';
    // Course : ce qui est arrivé au cheval
    if (isRace(s)) {
      const g = me.gain || 0;
      const pts = `${g > 0 ? '+' : ''}${g.toLocaleString('fr-FR')} pts`;
      const falls = {
        piege: `🪵 Haie piégée : tu chutes ! ${pts}`,
        precipitation: `💨 Trop lent : ton cheval accroche la haie et chute ! ${pts}`,
        riviere: `🌊 Plouf, dans la rivière ! ${pts}`,
        mur: `🧱 Ton cheval bute contre le mur ! ${pts}`,
      };
      const raceTitle = me.jump === 'faute' ? falls[me.fallCause] || `💥 Ton cheval chute ! ${pts}`
        : me.jump === 'demi' ? `🔄 Demi-tour : ${pts}`
          : g < 0 ? `Aïe : ${pts}`
            : me.correct ? `Juste ! ${pts}`
              : g > 0 ? `Raté… mais ${pts}`
                : null;
      if (raceTitle) $('#result-title').textContent = raceTitle;
      if (g > 0 && !me.correct) $('#result').className = 'result good';
      if (g < 0 || me.jump === 'faute') $('#result').className = 'result bad';
    }
    // Course : ce qui s'est passé avec les bonus
    const notes = [];
    if (race && me.series) notes.push(`🔥 Série de ${me.series} bonnes réponses : +200 points !`);
    if (race && me.fastest) notes.push('⏱️ Le plus rapide à répondre juste !');
    if (race) for (const h of me.hits || []) notes.push(h.blocked ? `🛡️ Ton bouclier a arrêté ${h.name.toLowerCase()} de ${h.from}.` : `${h.icon} ${h.from} t’a lancé : ${h.name}.`);
    const fast = notes.length ? `${notes.join(' ')} ` : '';
    $('#result-text').textContent = s.duel ? `Duel : ${s.duel.players[0].name} ${s.duel.wins[0]} – ${s.duel.wins[1]} ${s.duel.players[1].name}${s.duel.winner ? ` · ${s.duel.players.find((p) => p.id === s.duel.winner).name} remporte le duel !` : ''}`
      : `${fast}${race ? '' : streak}${jokers}${wrong}` || `${ordinal(me.rank)} place sur ${s.playerCount}.`;
    teamLine($('#team-line'), s);
    fillStandings($('#standings'), s.board);
    // Un nouveau bonus gagné à cette correction
    const fresh = s.me.newItems || [];
    $('#new-item').hidden = !fresh.length;
    if (fresh.length) $('#new-item').textContent = `🎁 ${s.me.catchUp ? 'Bonus de rattrapage' : 'Nouveau bonus'} : ${fresh.map((n) => `${n.icon} ${n.name}`).join(', ')} ! ${fresh[0].text}`;
    $('.standings-card .next-bar').classList.toggle('off', !s.next);
  }

  if (s.phase === 'end') {
    $('#end-avatar').replaceWith(Object.assign(race ? standingJockey(me) : face(me, race), { id: 'end-avatar' }));
    $('#end-avatar').classList.add('huge');
    const won = race ? 'Ton cheval gagne la course !' : 'Tu gagnes la partie !';
    $('#end-rank').textContent = me.rank === 1 ? won : `${ordinal(me.rank)} place sur ${s.playerCount}`;
    // Trophées de la soirée : les siens d'abord
    const all = (s.trophies || []).slice().sort((a, b) => b.ids.includes(me.id) - a.ids.includes(me.id));
    $('#my-trophies').replaceChildren(...all.map((t) => {
      const card = el('div', `trophy ${t.ids.includes(me.id) ? 'mine' : ''}`);
      card.append(el('span', 'tr-icon', t.icon), el('b', '', t.title), el('span', 'tr-name', t.ids.includes(me.id) ? 'Toi !' : andList(t.names)), el('small', '', t.detail));
      return card;
    }));
    teamLine($('#end-team'), s);
    $('#end-text').textContent = race
      ? `${me.look.horse} finit avec ${raceLabel(me.score, s.total)} sur ${s.total}.${s.photoFinish && me.rank <= 2 ? ' Arrivée groupée : départagés aux points.' : ''} Reste là pour la prochaine course.`
      : `Tu termines avec ${points(me.score)}. Reste là pour la prochaine partie.`;
    fillStandings($('#end-standings'), s.board);
    renderMyRecap(s);
    renderMyPhoto(s);
  }
}

// Grand Prix : la photo finish, et l'écart du joueur avec le vainqueur
function renderMyPhoto(s) {
  const box = $('#my-photo');
  box.hidden = !(isRace(s) && s.photo && s.photo.lanes.length);
  if (box.hidden) return;
  const key = s.photo.lanes.map((l) => `${l.id}${l.d}`).join();
  if (box.dataset.key !== key) {
    box.dataset.key = key;
    $('#my-photo-img').innerHTML = photoFinishSvg(s.photo, { date: new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) });
  }
  const mine = s.photo.lanes.find((l) => l.id === s.me.id);
  const gap = mine ? gapText(mine.d - s.photo.lanes[0].d, mine.rank) : '';
  $('#my-photo-text').textContent = `${photoSentence(s.photo)}${mine && mine.rank > 1 ? ` Toi : ${gap}.` : ''}`;
}

/* ---------- Fin de partie : « Ta soirée » et l'image souvenir ---------- */
function renderMyRecap(s) {
  const r = s.me.recap;
  const box = $('#my-recap');
  box.hidden = !r;
  if (!r) return;
  const race = isRace(s);
  const rows = [
    ['✅', 'Bonnes réponses', `${r.rights} sur ${r.answered}`],
    ['🔥', 'Meilleure série', `${r.bestStreak}`],
  ];
  if (r.fastMs) rows.push(['⏱️', 'Ta réponse la plus rapide', `${(r.fastMs / 1000).toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`]);
  if (r.fast) rows.push(['⚡', 'Le plus rapide de tous', `${r.fast} fois`]);
  if (race && s.settings.bonus !== 'aucun') rows.push(['💣', 'Attaques lancées · reçues', `${r.attacks} · ${r.hits}`]);
  if (race && r.grazes) rows.push(['🌿', 'Arrêts pour brouter', `${r.grazes}`]);
  $('#my-recap-list').replaceChildren(...rows.map(([icon, label, value]) => {
    const li = el('li');
    li.append(el('span', 'ic', icon), el('span', 'lb', label), el('b', '', value));
    return li;
  }));
}
$('#souvenir').onclick = async () => {
  const btn = $('#souvenir');
  const s = state;
  if (!s || s.phase !== 'end') return;
  btn.disabled = true;
  btn.textContent = 'Préparation de l’image…';
  try {
    const top = (s.board || []).filter((r) => r.rank <= 3).slice(0, 3);
    const blob = await souvenirBlob(s, { top, trophies: s.trophies || [], recap: s.recap || [], photo: s.photo, me: { name: s.me.name, rank: s.me.rank, count: s.playerCount } });
    await saveSouvenir(blob, isRace(s) ? 'souvenir-grand-prix.png' : 'souvenir-quiz.png');
    btn.textContent = '📸 Mon image souvenir';
  } catch {
    btn.textContent = 'Image impossible, réessaie';
  } finally {
    btn.disabled = false;
  }
};

function teamLine(node, s) {
  const t = (s.teams || []).find((x) => x.ids.includes(s.me.id));
  node.hidden = !t;
  if (!t) return;
  const n = s.teams.length;
  node.textContent = `👨‍👩‍👧 Équipe ${t.name} : ${t.rank === 1 ? 'en tête' : `${ordinal(t.rank)} sur ${n}`}${s.phase === 'end' && t.rank === 1 ? ', bravo à toute l’équipe !' : ''}`;
}

/* ---------- Estimation : un nombre à écrire ---------- */
let estimateKey = '';
function renderEstimateInput(s, est, spectator) {
  const form = $('#estimate');
  const screen = document.body.dataset.screen;
  form.hidden = !est || spectator || !['question', 'answered', 'locked'].includes(screen);
  if (form.hidden) return;
  const { me, q } = s;
  $('#estimate-unit').textContent = q.estimate.unit || '';
  const done = me.answer !== null || s.phase !== 'question' || s.paused;
  const input = $('#estimate-value');
  if (estimateKey !== q.token) {
    estimateKey = q.token;
    input.value = '';
  }
  input.disabled = done;
  form.querySelector('button').disabled = done;
  if (me.answer !== null) input.value = Number(me.answer).toLocaleString('fr-FR');
  $('#estimate-label').textContent = me.answer !== null ? 'Réponse enregistrée ✓' : 'Ta réponse';
}
$('#estimate').onsubmit = (e) => {
  e.preventDefault();
  const raw = $('#estimate-value').value.replace(/\s/g, '').replace(',', '.');
  if (!raw || !Number.isFinite(Number(raw)) || !state || !state.q) {
    $('#estimate-value').focus();
    return;
  }
  Sound.unlock(PHONE_SOUNDS);
  send({ t: 'answer', choice: Number(raw), token: state.q.token });
  $('#estimate-value').blur();
};

$('#join-form').onsubmit = (e) => {
  e.preventDefault();
  $('#join-error').textContent = '';
  Sound.unlock(PHONE_SOUNDS);
  clearTimeout(nameTimer);
  if (draft) draft.horse = $('#horse-name').value || draft.horse;
  send({
    t: 'join',
    code: $('#code').value,
    name: $('#name').value,
    look: draft,
    team: $('#team').value,
    avatar: new FormData(e.target).get('avatar'),
  });
};
