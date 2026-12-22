/* Écran de l'animateur (PC, vidéoprojecteur) ; ou, avec ?tel=CODE, la télécommande sur le téléphone de l'animateur */
const REMOTE = (new URLSearchParams(location.search).get('tel') || '').toUpperCase().slice(0, 4);
if (REMOTE) document.body.classList.add('remote');
let state = null;
let lastPhase = '';
let lastIndex = -1;

/* ---------- Musiques ---------- */
// Le navigateur n'autorise le son qu'après un premier clic ou une touche.
let woke = false;
function wake() {
  Sound.unlock();
  if (RaceSound && !REMOTE) RaceSound.load();
  if (!woke && state && state.phase === 'lobby' && !isRace(state)) music(state, 'generique', { volume: 0.8 });
  woke = true;
}
document.addEventListener('pointerdown', wake, { capture: true });
document.addEventListener('keydown', wake, { capture: true });

const music = (s, name, opts) => Sound.play(name, opts);

/* Les sons du Grand Prix (sons-course.js), sur le PC seulement :
   - la trompette de départ à l'ouverture des stalles (on quitte l'accueil) ;
   - le coup de pistolet du starter au « C'est parti ! » (on quitte les règles) ; sans écran des règles,
     il part juste après la trompette ;
   - le galop en boucle pendant le vote des thèmes et la question ; à la correction, il continue tant que
     des chevaux courent (bonnes réponses), puis s'éteint ; sinon il s'arrête ;
   - à la correction (annoncés par renderRace) : le saut de chaque cheval qui décolle, la chute au choc
     (haie, rivière ou mur, avec le hennissement), l'arrêt et le broutage quand le premier cheval ralentit. */
const GALLOP_PHASES = ['vote', 'voted', 'countdown', 'question', 'locked'];
let raceStarting = false; // entre la trompette et le coup de pistolet (sans écran des règles)
let gallopUntil = 0; // à la correction : fin de la course des chevaux
function raceStart() {
  raceStarting = false;
  if (!state || !isRace(state) || !GALLOP_PHASES.includes(state.phase)) return;
  RaceSound.play('starter');
  RaceSound.gallopOn(0.15);
}
function raceSoundtrack(s, changed) {
  if (!changed || !RaceSound) return;
  Sound.stopAll(150);
  if (lastPhase === 'lobby' && s.phase !== 'lobby') {
    // Ouverture des stalles : la trompette ; sans écran des règles, le départ suit la trompette
    raceStarting = s.phase !== 'rules';
    RaceSound.play(NOEL ? 'departNoel' : 'depart', { then: raceStarting ? () => setTimeout(raceStart, 500) : null }); // à Noël : « Jingle Bells »
    if (raceStarting) return;
  }
  if (lastPhase === 'rules' && s.phase !== 'rules') return raceStart();
  if (GALLOP_PHASES.includes(s.phase)) {
    if (!raceStarting) RaceSound.gallopOn();
  } else if (s.phase === 'reveal') {
    // renderRace a déjà annoncé la course (raceOnSound) : sans chevaux qui courent, le galop s'arrête
    if (Date.now() > gallopUntil) RaceSound.gallopOff(0.5);
  } else {
    raceStarting = false;
    RaceSound.gallopOff(0.4);
  }
}
// Les sons annoncés par renderRace à la correction
function raceOnSound(name, ms) {
  if (name === 'saut') RaceSound.play('saut', { rate: 0.94 + Math.random() * 0.12, volume: 0.85 + Math.random() * 0.3 });
  if (['chute', 'plouf', 'mur', 'broute'].includes(name)) RaceSound.play(name, { rate: 0.97 + Math.random() * 0.06 });
  if (name === 'galop') {
    const at = state.index;
    gallopUntil = Date.now() + ms;
    RaceSound.gallopOn(0.1);
    setTimeout(() => { if (state.phase === 'reveal' && state.index === at) RaceSound.gallopOff(1); }, Math.max(0, ms - 400));
  }
}

function soundtrack(s, changed) {
  if (isRace(s)) return raceSoundtrack(s, changed);
  if (!changed) return;
  Sound.stopAll(changed === 'reveal' ? 150 : 400);
  const loopQuestion = () => music(s, 'question', { loop: true, volume: 0.55 });
  if (s.phase === 'vote') {
    music(s, 'transition');
    setTimeout(() => { if (state.phase === 'vote') music(s, 'question', { loop: true, volume: 0.35 }); }, 900);
  }
  if (s.phase === 'voted') music(s, 'transition');
  if (s.phase === 'countdown') music(s, 'transition');
  if (s.phase === 'question') {
    if (lastPhase === 'countdown' || lastPhase === 'voted') loopQuestion();
    else {
      // Sans compte à rebours : petite transition, puis la musique de la question
      music(s, 'transition');
      const at = s.index;
      setTimeout(() => { if (state.phase === 'question' && state.index === at) loopQuestion(); }, 900);
    }
  }
  if (s.phase === 'locked') music(s, 'suspense', { loop: true, volume: 0.9 });
  // En course, ce sont les sabots, la foule et les chevaux qu'on entend à la correction
  if (s.phase === 'reveal') Sound.play(s.q.anyRight || !s.players.some((p) => p.answered) ? 'revelation' : 'mauvaise-reponse');
  if (s.phase === 'end') {
    Sound.play('applaudissements');
    music(s, 'fanfare');
  }
  if (s.phase === 'lobby' && woke) music(s, 'generique', { volume: 0.8 });
  if (s.phase === 'rules') music(s, 'question', { loop: true, volume: 0.3 });
  if (s.phase === 'duel') music(s, 'suspense', { loop: true, volume: 0.7 });
}

const board = createBoard($('.game'), {
  onNext(n) {
    const text = `${nextLabel()} dans ${n} s`;
    if ($('#next').textContent !== text) $('#next').textContent = text;
  },
});

/* ---------- Connexion ---------- */
/* Sauvegarde de la partie sur ce PC : si le serveur redémarre (Render gratuit), la partie reprend où elle en était */
const SNAP_KEY = 'carre-sauvegarde';
function hostHello(extra) {
  if (REMOTE) return send({ t: 'remote', code: REMOTE, key: decodeURIComponent(location.hash.slice(1)) });
  const snap = local.get(SNAP_KEY);
  const fresh = snap && Date.now() - snap.at < 6 * 3600 * 1000;
  // Onglet rouvert : la sauvegarde donne le code de la salle, si elle est récente et toujours en cours
  const host = store.get('host') || (fresh && !['lobby', 'end'].includes(snap.phase) ? { code: snap.code, key: snap.key } : {});
  const restore = fresh && snap.code === host.code ? snap : null;
  send({ t: 'host', ...host, ...extra, restore, history: restore ? local.get(HISTORY_KEY) || {} : undefined });
}
const send = connect({
  onOpen: () => hostHello(),
  onMessage(m) {
    if (m.t === 'snapshot' && !REMOTE) local.set(SNAP_KEY, m.data);
    if (m.t === 'reconnect') showPersonalQr(m);
    if (m.t === 'remoteQr') $('#remote-qr').src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(m.svg)}`;
    if (m.t === 'screen') tvScreen(m.what);
    if (m.t === 'hosting' && m.remote) keepAwake(true);
    if (m.t === 'hosting' && !m.remote) {
      send({ t: 'history', history: local.get(HISTORY_KEY) || {} });
      remoteAsked = false;
      store.set('host', { code: m.code, key: m.key });
      sentFaces.clear(); // nouvelle salle ou serveur redémarré : les visages sont renvoyés
      if (typeof sendCustomQuizzes === 'function') sendCustomQuizzes();
      // Les réglages de l'animateur, gardés sur ce PC pour chacun des deux jeux
      const mode = currentMode();
      send({ t: 'settings', ...savedFor(mode), mode });
    }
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
  applyNoel(s);
  setFaces(s);
  syncFaces(s);
  if (s.phase === 'lobby') notedThisGame.clear();
  if (s.asked) rememberAsked(s.asked);
  if (fresh) show(s.phase);
  document.querySelectorAll('.code-text').forEach((n) => { n.textContent = s.code; });
  document.body.classList.toggle('paused', s.paused);
  board.update(s);
  renderSettings(s);
  document.body.classList.toggle('course', isRace(s));
  renderQrMenu();
  applyTv();
  if (s.phase !== 'end' && !$('#pf-ov').hidden) closePhotoFinish();
  watchPlayers(s);
  renderCheat(s);
  setTimeout(() => renderRemoteBar(s)); // après le rendu de l'écran (libellé du bouton « suivant »)
  if (fresh && s.phase === 'lobby' && !REMOTE) send({ t: 'history', history: local.get(HISTORY_KEY) || {} });
  if (s.phase === 'lobby') renderLobby(s);
  else if (s.phase === 'end') renderEnd(s, fresh);
  else if (s.phase === 'vote' || s.phase === 'voted') renderVote(s);
  else if (s.phase === 'rules') renderRules(s);
  else if (s.phase === 'duel') renderDuel(s);
  else if (s.phase === 'restored') renderRestored(s);
  else renderGame(s);
  soundtrack(s, fresh && s.phase);
  Sound.hold(s.paused);
  if (fresh && s.phase === 'reveal' && s.q.anyRight && !isRace(s)) confetti(1800);
  lastPhase = s.phase;
  lastIndex = s.index;
}

/* ---------- Accueil en trois étapes : le jeu, les réglages, le paddock ---------- */
const STEPS = ['jeu', 'reglages', 'paddock'];
let step = sessionStorage.getItem('carre-etape') || 'jeu';
function goStep(name) {
  step = STEPS.includes(name) ? name : 'jeu';
  sessionStorage.setItem('carre-etape', step);
  if (state && state.phase === 'lobby') renderLobby(state);
  const first = document.querySelector(`[data-step="${step}"] button, [data-step="${step}"] input`);
  if (first) first.focus({ preventScroll: true });
}
document.querySelectorAll('[data-goto]').forEach((b) => { b.onclick = () => goStep(b.dataset.goto); });
document.querySelectorAll('.game-card').forEach((b) => {
  b.onclick = () => {
    switchMode(b.dataset.mode);
    goStep('reglages');
  };
});
// Chaque jeu a son propre menu Paramètres (et ses réglages gardés à part)
document.querySelectorAll('[data-settings-mode]').forEach((b) => {
  b.onclick = (e) => {
    if (state && state.phase === 'lobby' && state.settings.mode !== b.dataset.settingsMode) switchMode(b.dataset.settingsMode);
    openSettings(e);
  };
});

/* Réglages gardés sur ce PC, séparément pour « Qui veut gagner des millions » et pour le Grand Prix */
function legacySettings() {
  const { theme, ...rest } = local.get('carre-reglages') || {}; // réglages des versions précédentes (communs aux deux jeux)
  delete rest.mode;
  if (theme && !rest.themes) rest.themes = [theme];
  return rest;
}
function savedFor(mode) {
  const saved = local.get(`carre-reglages-${mode}`);
  if (saved) return saved;
  // Première fois : le Grand Prix se court en 10 haies par défaut
  const legacy = legacySettings();
  if (mode === 'course') return { ...legacy, count: 10 };
  return legacy;
}
function currentMode() {
  return (state && state.settings.mode) || local.get('carre-mode') || (local.get('carre-reglages') || {}).mode || 'classique';
}
function saveSetting(change) {
  const mode = currentMode();
  local.set(`carre-reglages-${mode}`, { ...savedFor(mode), ...change });
}
function switchMode(mode) {
  local.set('carre-mode', mode);
  send({ t: 'settings', ...savedFor(mode), mode });
}
$('#gc-horse').innerHTML = horseSvg({ coat: '#a0522d', c1: '#e5232b', c2: '#ffffff', motif: 'rayures' }, { seed: 'Grand Prix', mood: 'joie' });

const COUNTS = [5, 10, 15, 20, 25, 30, 40, 50];
function stepCount(dir) {
  const i = COUNTS.indexOf(state.settings.count);
  const count = COUNTS[Math.max(0, Math.min(COUNTS.length - 1, i + dir))];
  saveSetting({ count });
  send({ t: 'settings', count });
}
$('#count-less').onclick = () => stepCount(-1);
$('#count-more').onclick = () => stepCount(1);

function renderLobby(s) {
  const race = isRace(s);
  // Un joueur est déjà là : on n'est plus à l'étape du choix du jeu… sauf si l'animateur y retourne lui-même
  document.querySelectorAll('[data-step]').forEach((n) => { n.hidden = n.dataset.step !== step; });
  document.querySelectorAll('[data-step-chip]').forEach((n) => n.classList.toggle('on', n.dataset.stepChip === step));
  document.body.classList.toggle('choosing', step === 'jeu');
  document.body.classList.toggle('course', race && step !== 'jeu');
  const qr = `/qr/${s.code}`;
  if ($('#qr').getAttribute('src') !== qr) $('#qr').src = qr;
  $('#join-host').textContent = new URL(s.joinUrl).host;
  if (s.catalogue) renderThemes(s.catalogue, s.settings);
  const setup = $('.step-reglages');
  setup.querySelectorAll('[data-setting]').forEach((i) => {
    const v = s.settings[i.name];
    if (i.type === 'checkbox') i.checked = !!v;
    else i.checked = String(i.value) === String(v);
  });
  const { count, imageMode, jokers, jokerScope, autoNext, themes, bonus } = s.settings;
  const chosen = (s.catalogue || []).filter((t) => themes.includes(t.id));
  const counts = [0, 1, 2].map((k) => chosen.reduce((a, t) => a + t.counts[k], 0));
  const available = counts.reduce((a, b) => a + b, 0) || count;
  // Le choix du niveau n'a pas de sens pour un quiz unique à questions dans l'ordre, ou sans niveaux
  $('#level-field').hidden = !chosen.length || (chosen.length === 1 && chosen[0].ordered) || counts.filter(Boolean).length < 2;
  document.querySelectorAll('[name="level"]').forEach((i) => {
    i.nextElementSibling.dataset.count = `${counts[i.value - 1]} questions`;
  });
  document.querySelectorAll('.only-race').forEach((n) => { n.hidden = !race; });
  document.querySelectorAll('.only-classic').forEach((n) => { n.hidden = race; });
  $('#setup-title').textContent = race ? 'Le Grand Prix · réglages' : 'Qui veut gagner des millions · réglages';
  $('#themes-note').textContent = chosen.length > 1 ? `${chosen.length} thèmes cochés : les joueurs votent entre ${Math.min(s.settings.voteChoices, chosen.length)} thèmes avant chaque ${race ? 'haie' : 'question'}.` : 'Un seul thème : pas de vote.';
  $('#count-label').textContent = race ? 'Nombre de haies' : 'Nombre de questions';
  $('#count-value').textContent = count;
  $('#go-paddock').textContent = race ? 'Ouvrir le paddock' : 'Ouvrir le plateau';
  $('#paddock-title').textContent = race ? 'Le paddock' : 'Le plateau';
  $('#runners-title').textContent = race ? 'Les partants' : 'Les candidats';
  $('#scan-text').textContent = race ? 'Scanne pour courir' : 'Scanne pour jouer';
  $('#start').textContent = race ? 'Ouvrir les stalles de départ' : 'Lancer la partie';
  $('#problems').hidden = !(s.problems && s.problems.length);
  const BONUS = { classique: 'bonus classiques', explosif: 'bonus explosifs', doux: 'bonus doux (sans attaque)', aucun: 'sans bonus' };
  $('#summary').textContent = [
    LEVEL_NAMES[s.settings.level],
    race ? `${Math.min(count, available)} haies` : `${Math.min(count, available)} questions`,
    chosen.length > 1 ? `${chosen.length} thèmes au vote` : chosen[0]?.name || '',
    imageMode === 'progressif' ? 'images petit à petit' : 'images d’un coup',
    race ? BONUS[bonus] : jokers ? `jokers ${jokerScope === 'partie' ? 'une fois par partie' : 'à chaque question'}` : 'sans jokers',
    autoNext ? 'enchaînement automatique' : 'suite au clic',
    s.settings.teams ? 'par équipes' : '',
    !race && s.settings.duel ? 'duel final' : '',
  ].filter(Boolean).join(' · ');
  const n = s.players.length;
  $('#start').disabled = !n;
  $('#lobby-count').textContent = n ? `${n} ${race ? (n > 1 ? 'jockeys inscrits' : 'jockey inscrit') : n > 1 ? 'joueurs connectés' : 'joueur connecté'}` : 'En attente du premier joueur…';
  $('#pupils').classList.toggle('jockeys', race);
  const key = JSON.stringify([race, s.settings.teams, s.players.map((p) => [p.id, p.name, p.online, p.look, p.team]), [...FACES.keys()]]);
  if ($('#pupils').dataset.key !== key) {
    $('#pupils').dataset.key = key;
    $('#pupils').replaceChildren(...s.players.map((p) => {
      const li = el('li', p.online ? '' : 'away');
      const kick = el('button', 'kick', '×');
      kick.type = 'button';
      kick.setAttribute('aria-label', `Retirer ${p.name}`);
      kick.onclick = () => send({ t: 'kick', id: p.id });
      if (race) {
        const plate = el('span', 'plate');
        plate.append(el('b', '', p.name), el('small', '', `sur ${p.look.horse}`));
        if (s.settings.teams && p.team) plate.append(el('small', 'team-tag', p.team));
        li.append(standingJockey(p), plate, kick);
      } else {
        li.append(face(p, false), el('span', 'name', p.name), kick);
        if (s.settings.teams && p.team) li.append(el('small', 'team-tag', p.team));
      }
      return li;
    }));
  }
  renderFacePanel(s);
}

let themesKey = '';
function renderThemes(catalogue, settings) {
  const key = JSON.stringify(catalogue);
  if (key !== themesKey) {
    themesKey = key;
    const categories = [...new Set(catalogue.map((t) => t.category))];
    $('#themes').replaceChildren(...categories.map((cat) => {
      const box = el('fieldset', 'category');
      const inCat = catalogue.filter((x) => x.category === cat).reduce((a, t) => a + t.counts.reduce((x, y) => x + y, 0), 0);
      const legend = el('legend', '', cat);
      legend.append(el('span', 'cat-count', ` · ${inCat} questions`));
      box.append(legend);
      const row = el('div', 'options theme-list');
      for (const t of catalogue.filter((x) => x.category === cat)) {
        const label = el('label');
        const input = el('input');
        Object.assign(input, { type: 'checkbox', name: 'themes', value: t.id });
        const card = el('span', 'hex');
        const name = el('b', '', t.name);
        name.append(el('small', 'q-count', ` ${t.counts.reduce((x, y) => x + y, 0)}`));
        card.append(name, el('span', '', t.text));
        label.title = t.text;
        label.append(input, card);
        row.append(label);
      }
      box.append(row);
      return box;
    }));
  }
  document.querySelectorAll('[name="themes"]').forEach((i) => { i.checked = settings.themes.includes(i.value); });
}

// Les quiz cochés : au moins un reste toujours coché
function sendThemes(list) {
  if (!list.length) return renderThemes(state.catalogue, state.settings);
  saveSetting({ themes: list });
  send({ t: 'settings', themes: list });
}
$('#themes').addEventListener('change', () => sendThemes([...document.querySelectorAll('[name="themes"]:checked')].map((i) => i.value)));
$('#all-themes').onclick = () => sendThemes(state.catalogue.map((t) => t.id));
$('#one-theme').onclick = () => sendThemes([state.settings.themes[0]]);

// Le menu Paramètres reflète toujours les réglages en cours sur le serveur
function renderSettings(s) {
  const form = $('#settings');
  // Un menu par jeu : seuls les réglages utiles au jeu en cours sont montrés
  const mode = s.settings.mode;
  form.dataset.mode = mode;
  form.querySelectorAll('[data-mode]').forEach((n) => { n.hidden = n.dataset.mode !== mode; });
  $('#settings-title').textContent = mode === 'course' ? 'Paramètres du Grand Prix' : 'Paramètres de « Qui veut gagner des millions »';
  $('#count-legend').textContent = mode === 'course' ? 'Nombre de haies (la course continue jusqu’à ce qu’un cheval les ait toutes franchies)' : 'Nombre de questions';
  $('#settings-other').hidden = s.phase !== 'lobby';
  $('#settings-other').textContent = mode === 'course' ? 'Voir les paramètres de « Qui veut gagner des millions »' : 'Voir les paramètres du Grand Prix';
  for (const [key, value] of Object.entries(s.settings)) {
    const inputs = form.querySelectorAll(`[name="${key}"]`);
    inputs.forEach((i) => {
      if (i.type === 'checkbox') i.checked = !!value;
      else i.checked = String(i.value) === String(value);
    });
  }
  $('#delay-field').hidden = !s.settings.autoNext;
  $('#scope-field').hidden = !s.settings.jokers;
  $('#between-note').hidden = s.phase === 'lobby';
  form.querySelectorAll('[name="count"], [name="jokers"], [name="jokerScope"], [name="teams"], [name="duel"], [name="bonus"]').forEach((i) => { i.disabled = s.phase !== 'lobby'; });
}

function nextLabel() {
  if (state.duel) return state.duel.winner ? 'Voir le podium' : 'Manche suivante';
  if (isRace(state)) return state.q && state.players.some((p) => p.pos >= state.total) ? 'Voir l’arrivée' : 'Question suivante';
  if (state.index + 1 >= state.total) return state.settings.duel && state.players.length >= 3 ? 'Place au duel final !' : 'Voir le podium';
  return 'Question suivante';
}

/* ---------- Vote du thème ---------- */
function renderVote(s) {
  const v = s.vote;
  if (!v) return;
  const race = isRace(s);
  $('#progress').textContent = race ? `Question ${s.index + 1} · arrivée après ${s.total} haies` : `Question ${s.index + 1} sur ${s.total}`;
  $('#level-tag').textContent = LEVEL_NAMES[s.settings.level];
  $('#vote-step').textContent = `Avant la question ${s.index + 1}`;
  const winner = v.options.find((o) => o.id === v.winner);
  $('#vote-title').textContent = winner ? `Thème choisi : ${winner.name}` : 'Votez pour le thème de la prochaine question';
  const top = Math.max(1, ...v.votes);
  $('#vote-options').replaceChildren(...v.options.map((o, i) => {
    const li = el('li', `vote-card ${o.id === v.winner ? 'won' : v.winner ? 'lost' : ''}`);
    const bar = el('i', 'vbar');
    bar.style.width = `${(v.votes[i] / top) * 100}%`;
    li.append(el('b', 'L', 'ABCDEF'[i]), el('span', 'vname', o.name), el('small', 'vcat', o.category), el('span', 'vnum', v.votes[i]), bar);
    return li;
  }));
  $('#vote-count').textContent = `${v.count} ${v.count > 1 ? 'votes' : 'vote'} sur ${s.playerCount}`;
  // Pendant le vote : où en est la partie (l'hippodrome en course, et les premiers du classement)
  const side = $('#vote-side');
  side.hidden = !s.index;
  if (s.index) {
    $('#vote-side-title').textContent = race ? 'Où en est la course ?' : 'Le classement';
    if (race && s.field) renderHippodrome($('#vote-hippo'), s.field, s.total, { key: `${s.index}-vote` });
    else $('#vote-hippo').hidden = true;
    $('#vote-rank').replaceChildren(...s.players.slice(0, race ? 5 : 8).map((p) => rankLine(p, el('span', 'score', race ? racePts(p.score) : p.score.toLocaleString('fr-FR')))));
  }
  // Barre du temps restant : elle se vide toute seule, et s'arrête pendant la pause
  const bar = $('.vote-time i');
  const key = `${s.index}-${s.phase}-${s.paused}`;
  if (bar.dataset.key !== key) {
    bar.dataset.key = key;
    bar.style.transition = 'none';
    bar.style.width = `${(v.left / v.total) * 100}%`;
    if (!s.paused && s.phase === 'vote') {
      bar.getBoundingClientRect();
      bar.style.transition = `width ${v.left}ms linear`;
      bar.style.width = '0%';
    }
  }
  $('#close-vote').disabled = s.paused || s.phase !== 'vote';
}
$('#close-vote').onclick = () => send({ t: 'skip' });

function rankLine(p, mark) {
  const waiting = ['question', 'countdown', 'locked'].includes(state.phase);
  const li = el('li', `rk ${p.online ? '' : 'away'} ${waiting ? (p.answered ? 'done' : 'todo') : ''}`);
  li.dataset.key = p.id;
  const ranked = p.score || state.phase === 'reveal' || state.phase === 'end';
  const fell = isRace(state) && state.phase === 'reveal' && (p.jump === 'faute' || p.jump === 'geante');
  li.append(el('span', 'rank', ranked ? p.rank : ''), face(p, isRace(state), fell ? 'triste' : 'joie'), el('span', 'name', p.name));
  if (p.choosing) li.append(el('span', 'choosing', '🎁 choisit ses bonus…'));
  // Course : les bonus en poche et le demi-tour, visibles de tous comme dans un jeu de course
  if (isRace(state) && ((p.items && p.items.length) || p.shield)) li.append(el('span', 'items', `${p.shield ? '🛡️' : ''}${(p.items || []).map((i) => ITEM_ICONS[i] || '').join('')}`));
  li.append(mark);
  return li;
}

function renderGame(s) {
  const { q, phase, players } = s;
  const race = isRace(s);
  $('#progress').textContent = s.duel ? `Duel final · manche ${s.duel.round + (phase === 'reveal' ? 0 : 1)}` : race ? `Question ${s.index + 1} · arrivée après ${s.total} haies (${(s.total * 1000).toLocaleString('fr-FR')} pts)` : `Question ${s.index + 1} sur ${s.total}`;
  renderDuelBar(s);
  // Course : l'hippodrome vu de haut, à tout moment (question et correction)
  const hippo = $('#hippo');
  if (!race || !s.field) hippo.hidden = true;
  else renderHippodrome(hippo, s.field, s.total, { animate: phase === 'reveal', key: `${s.index}-${phase}` });
  renderTeams($('#team-board'), s, phase === 'reveal');
  $('#report').textContent = reported.has(q.token) ? '🚩 Question signalée' : '🚩 Signaler cette question';
  $('#report').disabled = reported.has(q.token);
  // Course : le parcours, toujours vu de la même façon (cadré sur le cheval de tête) ; pendant la question
  // les chevaux galopent sur place, à la correction ils courent, sautent, broutent ou chutent, et le décor défile.
  // À la correction, la piste prend toute la place de l'image et des réponses.
  const showRace = race && phase === 'reveal';
  $('.game .race').hidden = !race;
  document.body.classList.toggle('racing', showRace);
  document.body.classList.toggle('race-q', race && !showRace);
  if (race) {
    const key = `${s.index}-${showRace ? 'r' : 'q'}`;
    const box = $('.game .lanes');
    const lanes = players.map((p) => ({ name: p.name, look: p.look, pos: p.pos, from: showRace ? p.from : p.pos, score: p.score, jump: showRace ? p.jump : '', fallAt: p.fallAt, fallCause: p.fallCause, shield: p.shield, miss: !p.correct }));
    $('.race-events').replaceChildren(...(showRace ? s.events || [] : []).slice(-5).map((t) => el('li', '', t)));
    const fresh = box.dataset.key !== key;
    if (fresh || showRace) renderRace(box, lanes, s.total, { animate: fresh && showRace, gallop: !showRace, key, controls: $('.race-controls'), onSound: RaceSound && !REMOTE ? raceOnSound : null });
    if (fresh && showRace) raceEffects(s.collective || []);
    renderBigNear($('.big-near'), s, null);
  }
  $('#level-tag').textContent = LEVEL_NAMES[s.settings.level];

  // Estimation : pas de A, B, C, D, chacun écrit un nombre sur son téléphone
  $('#slates').hidden = !!q.estimate;
  renderEstimate(s);
  if (!q.estimate) $('#slates').replaceChildren(...[0, 1, 2, 3].map((i) => {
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
  next.classList.toggle('gold', phase === 'reveal' && !s.next);
  $('#pause').classList.toggle('gold', !(phase === 'reveal' && !s.next));
  if (phase !== 'reveal') next.textContent = 'Montrer la réponse';
  else if (!s.next) next.textContent = nextLabel();
  $('#prompt').textContent = q.prompt;
  $('#quiz-name').hidden = s.settings.themes.length < 2;
  $('#quiz-name').textContent = q.quiz;
  $('.side .next-bar').classList.toggle('off', !s.next);
  $('#pause').textContent = s.paused ? 'Reprendre' : 'Mettre en pause';

  if (phase === 'reveal') {
    $('#country').textContent = q.title;
    $('#reveal-flag').hidden = !q.flag;
    if (q.flag && $('#reveal-flag').getAttribute('src') !== q.flag) $('#reveal-flag').src = q.flag;
    $('#facts').textContent = q.details;
    $('#facts').hidden = !q.details;
    $('#book-title').textContent = 'Classement';
    slideList($('#book'), players.map((p) => {
      const mark = el('span', 'score', race ? racePts(p.score) : p.score.toLocaleString('fr-FR'));
      const gainText = p.gain > 0 ? `+${p.gain}` : p.gain < 0 ? `${p.gain}` : '';
      mark.prepend(race ? (gainText ? el('em', p.gain < 0 ? 'neg' : '', `${p.fastest ? (q.estimate ? '🎯 ' : '⏱️ ') : ''}${p.jump === 'faute' ? '💥 ' : ''}${gainText}`) : '') : p.gain ? el('em', '', `+${p.gain}`) : '', moveMark(p.move));
      return rankLine(p, mark);
    }));
  } else {
    const done = players.filter((p) => p.answered).length;
    $('#book-title').textContent = `Réponses : ${done} sur ${players.length}`;
    const playing = s.duel ? players.filter((p) => s.duel.ids.includes(p.id)) : players;
    if (s.duel) $('#book-title').textContent = `Duel : ${playing.filter((p) => p.answered).length} réponse(s) sur 2`;
    $('#book').replaceChildren(...playing.map((p) => {
      const mark = el('span', 'tick', p.answered ? '✓' : '');
      // Jokers utilisés sur cette question
      for (const j of p.jokers) mark.prepend(el('span', 'jk', j === 'fifty' ? '50:50' : 'Public'));
      return rankLine(p, mark);
    }));
  }
}

function renderEnd(s, fresh) {
  const race = isRace(s);
  $('.podium-wrap h1').textContent = race ? 'Photo d’arrivée' : 'Bravo à nos champions !';
  $('#photo-date').textContent = `${race ? 'Le Grand Prix' : 'Qui veut gagner des millions'} · ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`;
  $('#podium').replaceChildren(...s.players.slice(0, 3).map((p, i) => {
    const li = el('li', `pod p${i + 1}`);
    const st = el('div', 'st', p.rank);
    const detail = race ? raceLabel(p.score, s.total) : points(p.score);
    li.append(race ? standingJockey(p) : face(p, false), el('span', 'tn', race ? `${p.name} · ${p.look.horse}` : p.name), el('span', 'tp', detail), st);
    if (race) li.classList.add('horse-pod');
    return li;
  }));
  const pf = $('#photo-finish');
  pf.hidden = !(race && s.photo);
  if (race && s.photo) pf.textContent = photoSentence(s.photo);
  renderPhotoFinish(s, fresh);
  $('#final-book').replaceChildren(...s.players.map((p) => rankLine(p, el('span', 'score', race ? raceLabel(p.score, s.total) : p.score.toLocaleString('fr-FR')))));
  if (s.duel && s.duel.winner) {
    const w = s.duel.players.find((p) => p.id === s.duel.winner);
    pf.hidden = false;
    pf.textContent = `⚔️ ${w ? w.name : ''} remporte le duel final ${Math.max(...s.duel.wins)} manche${Math.max(...s.duel.wins) > 1 ? 's' : ''} à ${Math.min(...s.duel.wins)} !`;
  }
  // Trophées de fin de soirée
  $('#trophies').replaceChildren(...(s.trophies || []).map((t) => {
    const card = el('div', 'trophy');
    card.append(el('span', 'tr-icon', t.icon), el('b', '', t.title), el('span', 'tr-name', andList(t.names)), el('small', '', t.detail));
    return card;
  }));
  renderTeams($('#final-teams'), s, true);
  // Les chiffres de la soirée
  $('#recap').replaceChildren(...(s.recap || []).map((r) => {
    const card = el('div', 'rc');
    card.append(el('span', 'rc-icon', r.icon), el('b', 'rc-value', r.value), el('span', 'rc-label', r.label), el('small', '', r.detail));
    return card;
  }));
  $('#tab-recap').hidden = !(s.recap || []).length;
  $('#tab-photo').hidden = !(race && s.photo);
  if (fresh) {
    confetti(4500);
    endTab('book');
  }
}
// Fin de partie : le classement, les chiffres de la soirée et la photo finish alternent toutes les 12 secondes (ou au clic)
const END_TABS = ['book', 'recap', 'photo'];
let endTimer = null;
function endTab(which, manual) {
  clearTimeout(endTimer);
  const open = END_TABS.filter((t) => t === 'book' || !$(`#tab-${t}`).hidden);
  const cur = open.includes(which) ? which : 'book';
  END_TABS.forEach((t) => {
    $(`#pane-${t}`).hidden = t !== cur;
    $(`#tab-${t}`).setAttribute('aria-selected', t === cur);
  });
  const next = open[(open.indexOf(cur) + 1) % open.length];
  if (!manual && open.length > 1) endTimer = setTimeout(() => { if (state && state.phase === 'end') endTab(next); }, 12000);
}
END_TABS.forEach((t) => { $(`#tab-${t}`).onclick = () => endTab(t, true); });

/* ---------- La photo finish : en grand dès l'arrivée, puis dans la synthèse finale ---------- */
let pfTimer = null;
const pfDate = () => new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
function renderPhotoFinish(s, fresh) {
  const ok = isRace(s) && s.photo && s.photo.lanes.length;
  if (!ok) return;
  const key = `${s.code}-${s.photo.lanes.map((l) => `${l.id}${l.d}`).join()}`;
  if ($('#pf-thumb').dataset.key !== key) {
    $('#pf-thumb').dataset.key = key;
    $('#pf-thumb').innerHTML = photoFinishSvg(s.photo, { date: pfDate() });
    $('#pf-big-img').innerHTML = photoFinishSvg(s.photo, { date: pfDate() });
    $('#pf-big-text').textContent = photoSentence(s.photo);
    $('#pf-list').replaceChildren(...s.photo.lanes.slice(0, 8).map((l) => {
      const li = el('li', l.rank === 1 ? 'win' : '');
      li.append(el('b', '', `${l.rank}. ${l.name}`), el('span', '', gapText(l.d - s.photo.lanes[0].d, l.rank)));
      return li;
    }));
  }
  // À l'arrivée : la photo finish en grand pendant 8 secondes (un clic la ferme)
  if (fresh) openPhotoFinish(8000);
}
function openPhotoFinish(ms) {
  $('#pf-ov').hidden = false;
  clearTimeout(pfTimer);
  if (ms) pfTimer = setTimeout(closePhotoFinish, ms);
}
function closePhotoFinish() {
  clearTimeout(pfTimer);
  $('#pf-ov').hidden = true;
}
$('#pf-thumb').onclick = () => openPhotoFinish(0);
$('#pf-close').onclick = closePhotoFinish;
$('#pf-ov').onclick = (e) => { if (e.target === $('#pf-ov') || e.target.closest('#pf-big-img')) closePhotoFinish(); };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#pf-ov').hidden) closePhotoFinish(); });

/* ---------- Course : les malus collectifs se voient sur la piste ---------- */
function raceEffects(list) {
  const fx = $('.race-fx');
  fx.className = 'race-fx';
  fx.replaceChildren();
  const ids = [...new Set(list)];
  if (!ids.length) return;
  setTimeout(() => {
    if (ids.includes('eclair')) fx.classList.add('eclair');
    if (ids.includes('lourd')) fx.classList.add('lourd');
    if (ids.includes('carapace')) fx.append(el('span', 'shell', '🐚'));
    if (ids.includes('encre')) {
      for (let i = 0; i < 4; i++) {
        const b = el('span', 'ink', '🐙');
        Object.assign(b.style, { left: `${10 + i * 22}%`, top: `${20 + (i % 2) * 35}%`, animationDelay: `${i * 0.2}s` });
        fx.append(b);
      }
    }
  }, 300);
  setTimeout(() => { fx.className = 'race-fx'; fx.replaceChildren(); }, 6000);
}

/* ---------- « Comment on joue ? », duel final, partie récupérée ---------- */
function timeBar(bar, key, left, total, running) {
  if (bar.dataset.key === key) return;
  bar.dataset.key = key;
  bar.style.transition = 'none';
  bar.style.width = `${(left / total) * 100}%`;
  if (running) {
    bar.getBoundingClientRect();
    bar.style.transition = `width ${left}ms linear`;
    bar.style.width = '0%';
  }
}
function renderRules(s) {
  const r = s.rules;
  if (!r) return;
  const two = r.page === 2;
  $('#rules-title').textContent = two ? 'Les bonus de la course' : isRace(s) ? 'Comment on court ?' : 'Comment on joue ?';
  $('#rules-page').textContent = r.pages > 1 ? `Mode d’emploi · ${r.page} / ${r.pages}` : '';
  $('#rules-go').textContent = r.page < r.pages ? 'Suite : les bonus →' : 'C’est parti !';
  $('#rules-list').hidden = two;
  $('#rules-bonus').hidden = !two;
  timeBar($('.rules-screen .vote-time i'), `rules-${r.page}-${s.paused}`, r.left, r.total, !s.paused);
  if (two) return bonusGuide($('#rules-bonus'), r.bonuses);
  const key = JSON.stringify(r.items);
  if ($('#rules-list').dataset.key !== key) {
    $('#rules-list').dataset.key = key;
    $('#rules-list').classList.toggle('many', r.items.length > 4);
    $('#rules-list').replaceChildren(...r.items.map((it, i) => {
      const li = el('li', 'rule');
      li.style.animationDelay = `${i * 0.35}s`;
      li.append(el('span', 'rule-icon', it.icon), el('span', 'rule-text', it.text));
      return li;
    }));
  }
}
$('#rules-go').onclick = () => send({ t: 'next' });

function renderDuel(s) {
  const d = s.duel;
  if (!d) return;
  $('#progress').textContent = 'Duel final';
  $('#duel-faces').replaceChildren(...d.players.flatMap((p, i) => {
    const box = el('div', 'duelist');
    const pic = face(p, false);
    pic.classList.add('huge');
    box.append(pic, el('b', '', p.name), el('small', '', points(p.score)));
    return i ? [el('span', 'vs', 'VS'), box] : [box];
  }));
}
$('#duel-go').onclick = () => send({ t: 'next' });

function renderDuelBar(s) {
  const bar = $('#duel-bar');
  bar.hidden = !s.duel;
  if (!s.duel) return;
  const d = s.duel;
  const parts = d.players.map((p, i) => {
    const side = el('span', `ds ${d.last === p.id && s.phase === 'reveal' ? 'won' : ''}`);
    side.append(face(p, false), el('b', '', p.name), el('span', 'wins', '●'.repeat(d.wins[i]) + '○'.repeat(Math.max(0, 2 - d.wins[i]))));
    return side;
  });
  const mid = el('span', 'dmid', `${d.wins[0]} – ${d.wins[1]}`);
  bar.replaceChildren(parts[0], mid, parts[1]);
  if (s.phase === 'reveal' && s.events && s.events[0]) bar.append(el('p', 'devent', s.events[0]));
}

function renderRestored(s) {
  const r = s.restored || {};
  const race = isRace(s);
  const online = s.players.filter((p) => p.online).length;
  $('#restored-text').textContent = `Le serveur a redémarré, mais la partie a été sauvegardée sur ce PC. ${r.index < 0 ? 'On reprend au départ, avec les mêmes joueurs.' : race ? `Les chevaux sont à leur place, après la question ${r.index + 1}.` : `Les scores sont ceux d’après la question ${r.index + 1} sur ${r.total}.`} Les téléphones se reconnectent tout seuls (${online} sur ${s.players.length} pour l’instant). La question en cours est sautée.`;
  $('#restored-list').replaceChildren(...s.players.map((p) => {
    const li = el('li', p.online ? 'on' : 'off');
    li.append(face(p, race), el('span', '', p.name), el('small', '', p.online ? 'connecté' : 'en attente…'));
    return li;
  }));
}
$('#restored-go').onclick = () => send({ t: 'next' });

/* ---------- Estimation : les nombres proposés, du plus proche au plus loin ---------- */
const fmtNum = (n) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 3 });
function renderEstimate(s) {
  const box = $('#estimate');
  const { q, phase, players } = s;
  box.hidden = !q.estimate;
  if (!q.estimate) return;
  const unit = q.estimate.unit ? ` ${q.estimate.unit}` : '';
  if (phase !== 'reveal') {
    box.replaceChildren(el('p', 'est-call', '🔢 Le juste nombre : écrivez votre réponse sur le téléphone. Le tiers le plus proche a juste !'));
    return;
  }
  const guesses = players.filter((p) => p.guess !== null && p.guess !== undefined)
    .sort((a, b) => Math.abs(a.guess - q.value) - Math.abs(b.guess - q.value));
  const list = el('ol', 'est-list');
  list.append(...guesses.slice(0, 12).map((p) => {
    const li = el('li', p.correct ? 'good' : '');
    li.append(face(p, isRace(s)), el('span', 'name', p.name), el('b', '', `${fmtNum(p.guess)}${unit}`));
    return li;
  }));
  box.replaceChildren(el('p', 'est-answer', `Réponse : ${fmtNum(q.value)}${unit}`), list);
}

/* ---------- Équipes ---------- */
function renderTeams(box, s, visible) {
  const teams = s.teams || [];
  box.hidden = !visible || !teams.length;
  if (box.hidden) return;
  $('ol', box).replaceChildren(...teams.map((t) => {
    const li = el('li', 'team');
    const v = `${Math.round(t.value).toLocaleString('fr-FR')} pts en moyenne`;
    li.append(el('span', 'rank', t.rank), el('b', '', t.name), el('small', '', `${t.size} joueur${t.size > 1 ? 's' : ''}`), el('span', 'score', v));
    return li;
  }));
}

/* ---------- Signaler une question (gardé sur ce PC) ---------- */
const REPORT_KEY = 'carre-signalements';
const reported = new Set();
$('#report').onclick = () => {
  const q = state && state.q;
  if (!q) return;
  const list = local.get(REPORT_KEY) || [];
  list.push({
    date: new Date().toISOString(), quiz: q.quiz || state.theme, question: q.prompt, sujet: q.subject || '',
    reponses: q.choices || [], bonne: q.title || (q.choices && q.answer !== undefined ? q.choices[q.answer] : ''),
  });
  local.set(REPORT_KEY, list.slice(-300));
  reported.add(q.token);
  renderReports();
  renderGame(state);
};
function renderReports() {
  const list = local.get(REPORT_KEY) || [];
  $('#reports').replaceChildren(...(list.length ? list.slice().reverse().map((r) => {
    const li = el('li');
    li.append(el('b', '', r.quiz || 'Quiz'), el('span', '', ` · ${r.question}${r.sujet ? ` (${r.sujet})` : ''}`), el('small', '', `${r.bonne ? ` · réponse donnée : ${r.bonne}` : ''} · ${new Date(r.date).toLocaleDateString('fr-FR')}`));
    return li;
  }) : [el('li', 'note', 'Aucune question signalée.')]));
  $('#reports-dl').disabled = !list.length;
  $('#reports-clear').disabled = !list.length;
}
$('#reports-dl').onclick = () => {
  const list = local.get(REPORT_KEY) || [];
  const txt = list.map((r) => `[${r.quiz}] ${r.question}${r.sujet ? ` (${r.sujet})` : ''}\n  Réponses : ${r.reponses.join(' | ')}\n  Bonne réponse affichée : ${r.bonne}\n  Signalée le ${new Date(r.date).toLocaleString('fr-FR')}`).join('\n\n');
  const a = el('a');
  a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain;charset=utf-8' }));
  a.download = 'questions-signalees.txt';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
let clearTimer = null;
$('#reports-clear').onclick = () => {
  const b = $('#reports-clear');
  if (!clearTimer) {
    b.textContent = 'Cliquer encore pour vider';
    clearTimer = setTimeout(() => { clearTimer = null; b.textContent = 'Vider la liste'; }, 3000);
    return;
  }
  clearTimeout(clearTimer);
  clearTimer = null;
  b.textContent = 'Vider la liste';
  local.set(REPORT_KEY, []);
  renderReports();
};
setTimeout(renderReports);

// Garde le serveur éveillé pendant que la page est ouverte (Render gratuit s'endort après 15 min sans visite)
setInterval(() => { fetch('/health', { cache: 'no-store' }).catch(() => {}); }, 4 * 60 * 1000);

/* ---------- Commandes ---------- */
$('#pin-form').onsubmit = (e) => {
  e.preventDefault();
  hostHello({ pin: $('#pin').value });
};
/* ---------- Réglages ---------- */
const local = {
  get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* navigation privée */ } },
};
// Tout champ marqué data-setting envoie sa valeur au serveur et la garde pour les prochaines fois
document.addEventListener('change', (e) => {
  const input = e.target;
  if (!input.matches('[data-setting]')) return;
  const value = input.type === 'checkbox' ? input.checked : /^\d+$/.test(input.value) ? Number(input.value) : input.value;
  saveSetting({ [input.name]: value });
  send({ t: 'settings', [input.name]: value });
});
$('#settings').onsubmit = (e) => e.preventDefault();
$('#settings-other').onclick = () => { if (state && state.phase === 'lobby') switchMode(state.settings.mode === 'course' ? 'classique' : 'course'); };
// Écouter les sons depuis les Paramètres
document.querySelectorAll('[data-try]').forEach((b) => {
  b.onclick = () => {
    Sound.unlock();
    const name = b.dataset.try;
    Sound.play(name, { loop: true });
    if (/question|suspense|vote/.test(name)) setTimeout(() => Sound.stop(name, 600), 4000);
  };
});

const overlay = $('#settings-ov');
let opener = null;
/* ---------- En cours de partie : le QR code, et un QR code personnel pour faire revenir un joueur déconnecté ---------- */
const qrOv = $('#qr-ov');
let qrOpener = null;
let qrPersonal = null; // joueur dont le QR personnel est affiché
function renderQrMenu() {
  if (qrOv.hidden || !state) return;
  $('#qr-host').textContent = new URL(state.joinUrl).host;
  $('#qr-code').textContent = state.code;
  if (!qrPersonal) {
    const src = `/qr/${state.code}`;
    if ($('#qr-ingame').getAttribute('src') !== src) $('#qr-ingame').src = src;
    $('#qr-name').textContent = 'Scanne pour jouer';
    $('#qr-hint').textContent = 'Les nouveaux joueurs peuvent aussi arriver en cours de partie : ils partent avec 0 point.';
  }
  $('#qr-back').hidden = !qrPersonal;
  const list = [...state.players].sort((a, b) => a.online - b.online || a.name.localeCompare(b.name, 'fr'));
  $('#qr-list').replaceChildren(...list.map((p) => {
    const li = el('li', p.online ? 'on' : 'off');
    li.append(face(p, isRace(state)), el('b', '', p.name), el('small', '', p.online ? '🟢 connecté' : '🔴 déconnecté'));
    const b = el('button', 'pill', 'QR perso');
    b.type = 'button';
    b.title = `Un QR code qui ramène ${p.name} dans la partie, avec ses points`;
    b.onclick = () => send({ t: 'reconnect', id: p.id });
    li.append(b);
    return li;
  }));
}
function showPersonalQr(m) {
  qrPersonal = m.id;
  $('#qr-ingame').src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(m.svg)}`;
  $('#qr-name').textContent = `QR code de ${m.name}`;
  $('#qr-hint').textContent = `${m.name} le scanne avec son téléphone : il revient dans la partie à sa place, avec ses points. Ce QR code est personnel, ne le montre qu’à lui.`;
  renderQrMenu();
}
$('#open-qr').onclick = (e) => {
  qrOpener = e.currentTarget;
  qrPersonal = null;
  qrOv.hidden = false;
  renderQrMenu();
  $('#close-qr').focus();
};
const closeQr = () => {
  qrOv.hidden = true;
  qrPersonal = null;
  if (qrOpener) qrOpener.focus();
};
$('#close-qr').onclick = closeQr;
$('#qr-back').onclick = () => { qrPersonal = null; renderQrMenu(); };
qrOv.onclick = (e) => { if (e.target === qrOv) closeQr(); };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !qrOv.hidden) closeQr(); });

function openSettings(e) {
  if (!REMOTE && !remoteAsked) {
    remoteAsked = true;
    send({ t: 'remoteQr' });
  }
  opener = e.currentTarget;
  overlay.hidden = false;
  $('#close-settings').focus();
}
function closeSettings() {
  overlay.hidden = true;
  if (opener) opener.focus();
}
$('#open-settings').onclick = openSettings;
$('#open-settings-2').onclick = openSettings;
$('#close-settings').onclick = closeSettings;
overlay.onclick = (e) => { if (e.target === overlay) closeSettings(); };

// Son du PC : bouton rapide en haut, ou case et volume dans les Paramètres
function setSound(on) {
  Sound.setMuted(!on);
  $('#sound').textContent = on ? 'Son activé' : 'Son coupé';
  $('#sound').setAttribute('aria-pressed', on);
  $('#sound-on').checked = on;
  local.set('carre-son', on);
}
$('#sound').onclick = () => setSound($('#sound').getAttribute('aria-pressed') !== 'true');
$('#sound-on').onchange = (e) => setSound(e.target.checked);
$('#volume').oninput = (e) => {
  Sound.setVolume(+e.target.value);
  local.set('carre-volume', +e.target.value);
};
if (local.get('carre-son') === false) setSound(false);
if (local.get('carre-volume') !== null) {
  $('#volume').value = local.get('carre-volume');
  Sound.setVolume(+$('#volume').value);
}
// Mémoire des questions déjà posées, partie après partie, gardée sur ce PC : le serveur pioche d'abord dans celles jamais vues
const HISTORY_KEY = 'carre-historique';
const notedThisGame = new Set();
function rememberAsked(asked) {
  if (!asked || REMOTE) return;
  const h = local.get(HISTORY_KEY) || {};
  let changed = false;
  for (const [id, keys] of Object.entries(asked)) {
    const list = h[id] || [];
    for (const k of keys) {
      if (notedThisGame.has(`${id}|${k}`)) continue;
      notedThisGame.add(`${id}|${k}`);
      const i = list.indexOf(k);
      if (i >= 0) list.splice(i, 1); // reposée : elle redevient la plus récente
      list.push(k);
      changed = true;
    }
    h[id] = list.slice(-1000);
  }
  if (changed) local.set(HISTORY_KEY, h);
}
$('#start').onclick = () => send({ t: 'start', history: local.get(HISTORY_KEY) || {} });
$('#next').onclick = () => send({ t: state.phase === 'reveal' ? 'next' : 'skip' });
$('#pause').onclick = togglePause;
function togglePause() {
  send({ t: 'pause', on: !state.paused });
}
// Raccourcis : Échap ferme les Paramètres, Espace met en pause, Entrée montre la réponse puis passe à la suite
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !overlay.hidden) return closeSettings();
  if (e.key === 'Escape' && !$('#custom-ov').hidden) return closeCustom();
  if (!overlay.hidden || !$('#custom-ov').hidden || e.repeat || !state || !['countdown', 'question', 'locked', 'reveal', 'rules', 'duel'].includes(state.phase)) return;
  if (['rules', 'duel'].includes(state.phase)) {
    if (e.key === 'Enter' && !e.target.closest('button, input, a')) send({ t: 'next' });
    return;
  }
  if (e.target.closest('button, input, a')) return;
  if (e.code === 'Space') {
    e.preventDefault();
    togglePause();
  }
  if (e.key === 'Enter' && !$('#next').disabled) $('#next').click();
});
// Plein écran : le bouton de la barre du haut, ou la touche F ; Échap (géré par le navigateur) en sort
const canFullscreen = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
const fullscreenOn = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
function toggleFullscreen() {
  const el = document.documentElement;
  if (fullscreenOn()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  else {
    const asked = (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
    if (asked && asked.catch) asked.catch(() => {});
  }
}
function markFullscreen() {
  const on = fullscreenOn();
  $('#fullscreen').textContent = on ? '⛶ Quitter le plein écran' : '⛶ Plein écran';
  $('#fullscreen').setAttribute('aria-pressed', on);
}
$('#fullscreen').hidden = !canFullscreen || REMOTE;
$('#fullscreen').onclick = toggleFullscreen;
document.addEventListener('fullscreenchange', markFullscreen);
document.addEventListener('webkitfullscreenchange', markFullscreen);
document.addEventListener('keydown', (e) => {
  if (!canFullscreen || REMOTE || e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.key !== 'f' && e.key !== 'F')) return;
  if (e.target.closest('input, textarea, select, [contenteditable]')) return;
  toggleFullscreen();
});
$('#again').onclick = () => { goStep('paddock'); send({ t: 'lobby' }); };
$('#photo').onclick = () => downloadPhoto(state);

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

/* ---------- Les visages des joueurs ----------
   Ajoutés depuis ce PC, détourés et mesurés ici, gardés dans le navigateur (IndexedDB)
   et renvoyés au serveur à chaque nouvelle salle. */
const faceDB = (() => {
  let db = null;
  const open = () => db || (db = new Promise((ok, ko) => {
    const req = indexedDB.open('carre-visages', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('faces', { keyPath: 'id' });
    req.onsuccess = () => ok(req.result);
    req.onerror = () => ko(req.error);
  }));
  const run = (mode, fn) => open().then((d) => new Promise((ok, ko) => {
    const tx = d.transaction('faces', mode);
    const out = fn(tx.objectStore('faces'));
    tx.oncomplete = () => ok(out && out.result);
    tx.onerror = () => ko(tx.error);
  }));
  return {
    all: () => run('readonly', (st) => st.getAll()),
    put: (f) => run('readwrite', (st) => st.put(f)),
    del: (id) => run('readwrite', (st) => st.delete(id)),
  };
})();
let localFaces = [];
const sentFaces = new Set();
faceDB.all().then(async (list) => {
  localFaces = (list || []).sort((a, b) => a.added - b.added);
  await splitOldFaces();
  if (state) { syncFaces(state); renderFacePanel(state); }
}).catch(() => { $('#face-msg').textContent = 'Ce navigateur ne peut pas garder les visages : ils seront à rajouter la prochaine fois.'; });

const facePayload = (f) => ({ t: 'face', id: f.id, name: f.name, joie: f.joie, triste: f.triste || null, fit: f.fit, fitT: f.fitT || null });
// Le serveur n'a pas encore ce visage (nouvelle salle, redémarrage) : on le lui renvoie
function syncFaces(s) {
  if (REMOTE) return; // les visages sont envoyés par le PC
  const there = new Set((s.faces || []).map((f) => f.id));
  for (const f of localFaces) {
    if (there.has(f.id) || sentFaces.has(f.id)) continue;
    sentFaces.add(f.id);
    send(facePayload(f));
  }
}

// Charge une image, la réduit, retire un fond blanc uni et la recadre au plus près
function loadImage(file) {
  return new Promise((ok, ko) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => ko(new Error('image illisible'));
    img.src = URL.createObjectURL(file);
  });
}
// Une image peut contenir deux visages côte à côte : à gauche celui qui sourit, à droite le triste.
// On cherche une bande verticale vide au milieu de l'image pour les séparer.
function splitColumn(px, w, h) {
  if (w < h * 1.3) return -1;
  const filled = new Array(w).fill(0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 40) filled[x]++;
  const empty = (x) => filled[x] <= h * 0.01;
  let best = -1; let bestLen = 0;
  for (let x = Math.floor(w * 0.3); x < w * 0.7; x++) {
    if (!empty(x)) continue;
    let e = x;
    while (e + 1 < w * 0.7 && empty(e + 1)) e++;
    if (e - x + 1 > bestLen) { bestLen = e - x + 1; best = Math.round((x + e) / 2); }
    x = e;
  }
  if (best < 0) return -1;
  const left = filled.slice(0, best).some((n) => n > h * 0.05);
  const right = filled.slice(best).some((n) => n > h * 0.05);
  return left && right ? best : -1;
}

// Recadre un morceau de l'image sur ce qui est visible et mesure la tête pour ajuster le casque
function finishFace(src, px, W, x0, x1, H) {
  let a = x1; let b = x0 - 1; let t = H; let u = -1;
  for (let y = 0; y < H; y++) {
    for (let x = x0; x < x1; x++) {
      if (px[(y * W + x) * 4 + 3] > 40) {
        if (x < a) a = x;
        if (x > b) b = x;
        if (y < t) t = y;
        if (y > u) u = y;
      }
    }
  }
  if (b < a) throw new Error('image vide');
  const cw = b - a + 1;
  const ch = u - t + 1;
  const out = document.createElement('canvas');
  out.width = cw;
  out.height = ch;
  out.getContext('2d').drawImage(src, a, t, cw, ch, 0, 0, cw, ch);
  // La tête est dessinée dans un repère de 128 × 128, le menton en bas
  const s = Math.min(128 / cw, 128 / ch);
  const ox = -14 + (128 - cw * s) / 2;
  const oy = 128 - ch * s;
  const row = Math.round(ch * 0.22);
  let l = cw; let r = 0;
  for (let x = 0; x < cw; x++) {
    if (px[((row + t) * W + x + a) * 4 + 3] > 128) {
      if (x < l) l = x;
      r = x;
    }
  }
  if (r <= l) { l = 0; r = cw - 1; }
  const fit = [ox + ((l + r) / 2) * s, oy, oy + row * s + 4, ((r - l) / 2) * s + 4];
  let url = out.toDataURL('image/webp', 0.9);
  if (!url.startsWith('data:image/webp')) url = out.toDataURL('image/png');
  return { url, fit };
}

// Charge une image, la réduit, retire un fond blanc uni ; rend un visage, ou deux (joie puis triste)
async function prepareFace(file) {
  const img = await loadImage(file);
  const k = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * k));
  const h = Math.max(1, Math.round(img.naturalHeight * k));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  URL.revokeObjectURL(img.src);
  const data = g.getImageData(0, 0, w, h);
  const px = data.data;
  const at = (x, y) => (y * w + x) * 4;
  // Déjà détourée (bords transparents) ? Sinon on retire le fond clair qui touche les bords.
  let clear = 0;
  for (let x = 0; x < w; x++) clear += px[at(x, 0) + 3] < 40 ? 1 : 0;
  if (clear < w * 0.5) {
    const light = (i) => px[i + 3] > 0 && px[i] > 225 && px[i + 1] > 225 && px[i + 2] > 225;
    const seen = new Uint8Array(w * h);
    const stack = [];
    for (let x = 0; x < w; x++) stack.push(x, 0, x, h - 1);
    for (let y = 0; y < h; y++) stack.push(0, y, w - 1, y);
    while (stack.length) {
      const y = stack.pop();
      const x = stack.pop();
      if (x < 0 || y < 0 || x >= w || y >= h || seen[y * w + x]) continue;
      seen[y * w + x] = 1;
      const i = at(x, y);
      if (!light(i)) continue;
      px[i + 3] = 0;
      stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
    }
    g.putImageData(data, 0, 0);
  }
  const cut = splitColumn(px, w, h);
  if (cut < 0) return [finishFace(c, px, w, 0, w, h)];
  return [finishFace(c, px, w, 0, cut, h), finishFace(c, px, w, cut, w, h)];
}

// Visages enregistrés avant que le jeu sache séparer les deux têtes d'un même fichier : on les sépare maintenant
async function splitOldFaces() {
  for (const f of localFaces) {
    if (f.triste || !f.joie) continue;
    try {
      const parts = await prepareFace(await (await fetch(f.joie)).blob());
      if (parts.length !== 2) continue;
      Object.assign(f, { joie: parts[0].url, fit: parts[0].fit, triste: parts[1].url, fitT: parts[1].fit });
      await faceDB.put(f).catch(() => {});
      sentFaces.delete(f.id);
      if (state) send(facePayload(f));
    } catch { /* image illisible : on la laisse telle quelle */ }
  }
}

// « Coline triste.png » va avec « Coline.png »
function faceName(file) {
  const base = file.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim();
  const sad = /\s*(triste|pleure|sad)$/i.test(base);
  const name = base.replace(/\s*(triste|pleure|sad|joie|sourire|content|heureux|happy)$/i, '').trim() || 'Visage';
  return { name: name.charAt(0).toUpperCase() + name.slice(1), sad };
}
const faceKey = (n) => n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

async function addFaceFiles(files) {
  const list = [...files].filter((f) => /^image\//.test(f.type));
  if (!list.length) return;
  const msg = $('#face-msg');
  msg.textContent = `Préparation de ${list.length} ${list.length > 1 ? 'images' : 'image'}…`;
  // Les visages joyeux d'abord, pour que les tristes trouvent leur paire
  list.sort((a, b) => faceName(a).sad - faceName(b).sad);
  let done = 0;
  for (const file of list) {
    try {
      const { name, sad } = faceName(file);
      const parts = await prepareFace(file);
      const { url, fit } = parts[0];
      let f = localFaces.find((x) => faceKey(x.name) === faceKey(name));
      if (!f) {
        f = { id: Math.random().toString(36).slice(2, 12) + Date.now().toString(36), name, added: Date.now() };
        localFaces.push(f);
      }
      if (parts.length === 2) Object.assign(f, { joie: url, fit, triste: parts[1].url, fitT: parts[1].fit }); // les deux visages dans un seul fichier
      else if (sad && f.joie) Object.assign(f, { triste: url, fitT: fit });
      else Object.assign(f, { joie: url, fit });
      await faceDB.put(f).catch(() => {});
      send(facePayload(f));
      done++;
    } catch {
      msg.textContent = `« ${file.name} » n’a pas pu être lue.`;
    }
  }
  if (done) msg.textContent = `${done} ${done > 1 ? 'images ajoutées' : 'image ajoutée'}.`;
  if (state) renderFacePanel(state);
}
$('#face-file').onchange = (e) => { addFaceFiles(e.target.files); e.target.value = ''; };
const panel = $('#faces-panel');
panel.addEventListener('dragover', (e) => { e.preventDefault(); panel.classList.add('drop'); });
panel.addEventListener('dragleave', () => panel.classList.remove('drop'));
panel.addEventListener('drop', (e) => {
  e.preventDefault();
  panel.classList.remove('drop');
  addFaceFiles(e.dataTransfer.files);
});

async function removeLocalFace(id) {
  localFaces = localFaces.filter((f) => f.id !== id);
  sentFaces.delete(id);
  await faceDB.del(id).catch(() => {});
  send({ t: 'faceDel', id });
  renderFacePanel(state);
}

function renderFacePanel(s) {
  const owners = new Map((s.faces || []).map((f) => [f.id, f.owner]));
  const names = new Map(s.players.map((p) => [p.id, p.name]));
  const key = JSON.stringify([localFaces.map((f) => [f.id, f.name, !!f.triste]), [...owners], [...names]]);
  const grid = $('#face-grid');
  if (grid.dataset.key === key) return;
  grid.dataset.key = key;
  grid.replaceChildren(...localFaces.map((f) => {
    const li = el('li', `face-item ${owners.get(f.id) ? 'taken' : ''}`);
    const pics = el('span', 'face-pics');
    const a = el('img');
    a.src = f.joie;
    a.alt = '';
    pics.append(a);
    if (f.triste) {
      const b = el('img', 'sad');
      b.src = f.triste;
      b.alt = '';
      pics.append(b);
    }
    const who = owners.get(f.id);
    const del = el('button', 'kick', '×');
    del.type = 'button';
    del.setAttribute('aria-label', `Retirer le visage ${f.name}`);
    del.onclick = () => removeLocalFace(f.id);
    li.append(pics, el('b', '', f.name), el('small', '', who ? `pris par ${names.get(who) || '…'}` : f.triste ? 'libre · joie et triste' : 'libre'), del);
    return li;
  }));
  if (!localFaces.length) grid.append(el('li', 'face-empty', 'Aucun visage pour l’instant.'));
}

/* ---------- L'image souvenir : le podium, les trophées et les chiffres de la soirée ---------- */
async function downloadPhoto(s) {
  const btn = $('#photo');
  btn.disabled = true;
  try {
    const blob = await souvenirBlob(s, { top: s.players.slice(0, 3), trophies: s.trophies || [], recap: s.recap || [], photo: s.photo });
    await saveSouvenir(blob, isRace(s) ? 'souvenir-grand-prix.png' : 'souvenir-quiz.png');
    btn.textContent = '📸 Image souvenir';
  } catch {
    btn.textContent = 'Image impossible, réessaie';
  } finally {
    btn.disabled = false;
  }
}

/* ---------- Mode écran TV : pendant la partie, le PC n'affiche que le jeu ; on pilote depuis la télécommande ---------- */
const TV_KEY = 'carre-tv';
let remoteAsked = false;
let peekTimer = null;
function applyTv() {
  const on = !REMOTE && !!local.get(TV_KEY);
  $('#tv-mode').checked = on;
  document.body.classList.toggle('tv', on && !!state && state.phase !== 'lobby');
  if (state && !REMOTE) {
    $('#remote-status').textContent = state.remotes ? `✅ Télécommande connectée${state.remotes > 1 ? ` (${state.remotes})` : ''}` : 'Aucune télécommande connectée pour l’instant.';
  }
}
$('#tv-mode').onchange = (e) => {
  local.set(TV_KEY, e.target.checked);
  applyTv();
};
// Bouger la souris fait réapparaître les boutons quelques secondes
document.addEventListener('mousemove', () => {
  if (!document.body.classList.contains('tv')) return;
  document.body.classList.add('tv-peek');
  clearTimeout(peekTimer);
  peekTimer = setTimeout(() => document.body.classList.remove('tv-peek'), 4000);
});
// La télécommande affiche ou ferme le QR code sur le grand écran
function tvScreen(what) {
  if (REMOTE) return;
  if (what === 'close') return qrOv.hidden || closeQr();
  qrPersonal = null;
  qrOv.hidden = false;
  renderQrMenu();
}
$('#qr-tv').onclick = () => send({ t: 'screen', what: 'qr' });
$('#qr-tv-close').onclick = () => send({ t: 'screen', what: 'close' });

/* ---------- Télécommande : la bonne réponse en avant-première (seulement sur le téléphone de l'animateur) ---------- */
const LETTERS = ['A', 'B', 'C', 'D'];
function renderCheat(s) {
  const box = $('#cheat');
  box.hidden = !s.cheat;
  if (!s.cheat) return;
  box.textContent = s.cheat.value !== undefined
    ? `🤫 Réponse : ${Number(s.cheat.value).toLocaleString('fr-FR')} ${s.cheat.unit}`.trim()
    : `🤫 Réponse : ${LETTERS[s.cheat.answer]} · ${s.cheat.text}${s.cheat.title && s.cheat.title !== s.cheat.text ? ` (${s.cheat.title})` : ''}`;
}
if (REMOTE) {
  Sound.setMuted(true); // la télécommande reste silencieuse : le son est sur le grand écran
} else keepAwake(true); // le PC branché sur la TV ne se met pas en veille

// Barre de la télécommande, toujours en bas de l'écran : pause, l'action du moment, le QR code
const MAIN_ACTION = { rules: '#rules-go', vote: '#close-vote', question: '#next', locked: '#next', reveal: '#next', duel: '#duel-go', restored: '#restored-go' };
function renderRemoteBar(s) {
  if (!REMOTE) return;
  const target = MAIN_ACTION[s.phase] && $(MAIN_ACTION[s.phase]);
  const main = $('#rb-main');
  main.hidden = !target;
  if (target) {
    main.textContent = target.textContent;
    main.disabled = target.disabled || s.phase === 'locked';
  }
  const playing = !['lobby', 'end', 'restored'].includes(s.phase);
  $('#remote-bar').hidden = !playing;
  document.body.classList.toggle('rb-on', playing);
  $('#rb-pause').textContent = s.paused ? '▶ Reprendre' : '⏸ Pause';
}
$('#rb-main').onclick = () => {
  const target = state && MAIN_ACTION[state.phase] && $(MAIN_ACTION[state.phase]);
  if (target && !target.disabled) target.click();
};
$('#rb-pause').onclick = () => togglePause();
$('#rb-qr').onclick = () => $('#open-qr').click();

/* ---------- Prévenir l'animateur : un joueur vient de se déconnecter (ou revient) ---------- */
const seenOnline = new Map();
const lostTimers = new Map();
function dropAlert(id) {
  const old = $(`#alerts [data-id="${id}"]`);
  if (old) old.remove();
}
function showAlert(p, back) {
  dropAlert(p.id);
  const box = el('div', `alert ${back ? 'back' : 'lost'}`);
  box.dataset.id = p.id;
  const text = el('p', '');
  text.append(el('b', '', back ? `🟢 ${p.name} est de retour` : `🔴 ${p.name} : téléphone déconnecté`));
  if (!back) text.append(el('small', '', 'Il rescanne le QR code et retape le même prénom, ou utilise son QR perso.'));
  box.append(text);
  if (!back) {
    const qr = el('button', 'pill', 'QR perso');
    qr.type = 'button';
    qr.onclick = () => {
      qrOpener = $('#open-qr');
      qrOv.hidden = false;
      send({ t: 'reconnect', id: p.id });
    };
    const x = el('button', 'pill x', '✕');
    x.type = 'button';
    x.setAttribute('aria-label', 'Fermer');
    x.onclick = () => box.remove();
    box.append(qr, x);
  } else setTimeout(() => box.remove(), 4000);
  $('#alerts').append(box);
}
function watchPlayers(s) {
  const playing = !['lobby', 'end'].includes(s.phase);
  const ids = new Set(s.players.map((p) => p.id));
  for (const id of [...seenOnline.keys()]) {
    if (!ids.has(id)) {
      seenOnline.delete(id);
      dropAlert(id);
    }
  }
  if (!playing) $('#alerts').replaceChildren();
  for (const p of s.players) {
    const was = seenOnline.get(p.id);
    seenOnline.set(p.id, p.online);
    if (!playing || was === undefined || was === p.online) continue;
    if (!p.online) {
      // Une coupure de quelques secondes (changement de Wi-Fi…) ne mérite pas d'alerte
      lostTimers.set(p.id, setTimeout(() => {
        lostTimers.delete(p.id);
        const now = state.players.find((x) => x.id === p.id);
        if (now && !now.online && !['lobby', 'end'].includes(state.phase)) showAlert(now, false);
      }, 5000));
    } else if (lostTimers.has(p.id)) {
      clearTimeout(lostTimers.get(p.id));
      lostTimers.delete(p.id);
    } else if ($(`#alerts [data-id="${p.id}"]`)) showAlert(p, true);
  }
}
