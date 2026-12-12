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
  if (s.phase === 'question' && isRace(s) && s.index === 0) {
    // Course : sonnerie de départ avant la première haie
    Sound.play('depart');
    setTimeout(() => {
      if (state.phase === 'question' && state.index === 0) Sound.play('question', { loop: true, volume: 0.55 });
    }, 3200);
  } else if (s.phase === 'question') {
    if (lastPhase === 'countdown') Sound.play('question', { loop: true, volume: 0.55 });
    else {
      // Sans compte à rebours : petite transition, puis la musique de la question
      Sound.play('transition');
      const at = s.index;
      setTimeout(() => {
        if (state.phase === 'question' && state.index === at) Sound.play('question', { loop: true, volume: 0.55 });
      }, 900);
    }
  }
  if (s.phase === 'locked') Sound.play('suspense', { loop: true, volume: 0.9 });
  // En course, ce sont les sabots, la foule et les chevaux qu'on entend à la correction
  if (s.phase === 'reveal' && !isRace(s)) Sound.play(s.q.anyRight || !s.players.some((p) => p.answered) ? 'revelation' : 'mauvaise-reponse');
  if (s.phase === 'end') {
    if (isRace(s)) {
      Sound.play('foule');
      setTimeout(() => Sound.play('hennissement'), 900);
    }
    Sound.play('fanfare');
    Sound.play('applaudissements');
  }
  if (s.phase === 'lobby' && woke) Sound.play('generique', { volume: 0.8 });
}

const board = createBoard($('.game'), {
  onNext(n) {
    const text = `${nextLabel()} dans ${n} s`;
    if ($('#next').textContent !== text) $('#next').textContent = text;
  },
});

/* ---------- Connexion ---------- */
const send = connect({
  onOpen: () => send({ t: 'host', ...(store.get('host') || {}) }),
  onMessage(m) {
    if (m.t === 'hosting') {
      store.set('host', { code: m.code, key: m.key });
      // Les réglages de l'animateur, gardés sur ce PC
      const saved = local.get('carre-reglages');
      if (saved) send({ t: 'settings', ...saved });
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
  if (fresh) show(s.phase);
  document.querySelectorAll('.code-text').forEach((n) => { n.textContent = s.code; });
  document.body.classList.toggle('paused', s.paused);
  board.update(s);
  renderSettings(s);
  if (s.phase === 'lobby') renderLobby(s);
  else if (s.phase === 'end') renderEnd(s, fresh);
  else renderGame(s);
  soundtrack(s, fresh && s.phase);
  Sound.hold(s.paused);
  if (fresh && s.phase === 'reveal' && s.q.anyRight && !isRace(s)) confetti(1800);
  lastPhase = s.phase;
  lastIndex = s.index;
}

function renderLobby(s) {
  const qr = `/qr/${s.code}`;
  if ($('#qr').getAttribute('src') !== qr) $('#qr').src = qr;
  $('#join-host').textContent = new URL(s.joinUrl).host;
  if (s.catalogue) renderThemes(s.catalogue, s.settings);
  $(`[name="level"][value="${s.settings.level}"]`).checked = true;
  const { count, imageMode, jokers, jokerScope, autoNext } = s.settings;
  const quiz = (s.catalogue || []).find((t) => t.id === s.settings.theme);
  const available = quiz ? quiz.counts.reduce((a, b) => a + b, 0) : count;
  // Le choix du niveau n'a pas de sens pour un quiz à questions dans l'ordre ou sans niveaux
  $('#level-field').hidden = !quiz || quiz.ordered || quiz.counts.filter(Boolean).length < 2;
  if (quiz) {
    document.querySelectorAll('[name="level"]').forEach((i) => {
      i.nextElementSibling.dataset.count = `${quiz.counts[i.value - 1]} questions`;
    });
  }
  $('#problems').hidden = !(s.problems && s.problems.length);
  $('#summary').textContent = [
    s.settings.mode === 'course' ? `course de ${Math.min(count, available)} haies` : `${Math.min(count, available)} questions`,
    imageMode === 'progressif' ? 'images dévoilées petit à petit' : 'images affichées d’un coup',
    jokers ? `jokers ${jokerScope === 'partie' ? 'une fois par partie' : 'à chaque question'}` : 'sans jokers',
    autoNext ? 'enchaînement automatique' : 'question suivante au clic',
  ].join(' · ');
  const n = s.players.length;
  $('#start').disabled = !n;
  $('#lobby-count').textContent = n ? `${n} ${n > 1 ? 'joueurs connectés' : 'joueur connecté'}` : 'En attente du premier joueur…';
  $('#pupils').replaceChildren(...s.players.map((p) => {
    const li = el('li', p.online ? '' : 'away');
    const kick = el('button', 'kick', '×');
    kick.type = 'button';
    kick.setAttribute('aria-label', `Retirer ${p.name}`);
    kick.onclick = () => send({ t: 'kick', id: p.id });
    li.append(face(p, isRace(s)), el('span', 'name', p.name), kick);
    return li;
  }));
}

let themesKey = '';
function renderThemes(catalogue, settings) {
  const key = JSON.stringify(catalogue);
  if (key !== themesKey) {
    themesKey = key;
    const categories = [...new Set(catalogue.map((t) => t.category))];
    $('#themes').replaceChildren(...categories.map((cat) => {
      const box = el('fieldset', 'category');
      box.append(el('legend', '', cat));
      const row = el('div', 'options theme-list');
      for (const t of catalogue.filter((x) => x.category === cat)) {
        const label = el('label');
        const input = el('input');
        Object.assign(input, { type: 'radio', name: 'theme', value: t.id });
        input.dataset.setting = '';
        const card = el('span', 'hex');
        card.append(el('b', '', t.name), el('span', '', t.text));
        label.append(input, card);
        row.append(label);
      }
      box.append(row);
      return box;
    }));
  }
  const input = $(`[name="theme"][value="${settings.theme}"]`);
  if (input) input.checked = true;
}

// Le menu Paramètres reflète toujours les réglages en cours sur le serveur
function renderSettings(s) {
  const form = $('#settings');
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
  form.querySelectorAll('[name="count"], [name="jokers"], [name="jokerScope"]').forEach((i) => { i.disabled = s.phase !== 'lobby'; });
}

function nextLabel() {
  return state.index + 1 >= state.total ? 'Voir le podium' : 'Question suivante';
}

function rankLine(p, mark) {
  const li = el('li', `rk ${p.online ? '' : 'away'}`);
  li.dataset.key = p.id;
  const ranked = p.score || state.phase === 'reveal' || state.phase === 'end';
  li.append(el('span', 'rank', ranked ? p.rank : ''), face(p, isRace(state)), el('span', 'name', p.name), mark);
  return li;
}

function renderGame(s) {
  const { q, phase, players } = s;
  const race = isRace(s);
  $('#progress').textContent = race ? `Haie ${s.index + 1} sur ${s.total}` : `Question ${s.index + 1} sur ${s.total}`;
  // Course : à la correction, la piste prend la place de l'image
  const showRace = race && phase === 'reveal';
  $('.game .race').hidden = !showRace;
  document.body.classList.toggle('racing', showRace);
  if (showRace) {
    const key = `${s.index}`;
    const box = $('.game .lanes');
    const lanes = players.map((p) => ({ name: p.name, horse: p.horse, pos: p.pos, jump: p.jump }));
    renderRace(box, lanes, s.total, { animate: box.dataset.key !== key, key, map: $('.game .race-map'), onSound: (n) => Sound.play(n) });
  }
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
  next.classList.toggle('gold', phase === 'reveal' && !s.next);
  $('#pause').classList.toggle('gold', !(phase === 'reveal' && !s.next));
  if (phase !== 'reveal') next.textContent = 'Montrer la réponse';
  else if (!s.next) next.textContent = nextLabel();
  $('#prompt').textContent = q.prompt;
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
      const mark = el('span', 'score', race ? `${p.pos} ${p.pos > 1 ? 'haies' : 'haie'}` : p.score.toLocaleString('fr-FR'));
      mark.prepend(p.gain ? el('em', '', race ? '+1' : `+${p.gain}`) : '', moveMark(p.move));
      return rankLine(p, mark);
    }));
  } else {
    const done = players.filter((p) => p.answered).length;
    $('#book-title').textContent = `Réponses : ${done} sur ${players.length}`;
    $('#book').replaceChildren(...players.map((p) => {
      const mark = el('span', 'tick', p.answered ? '✓' : '');
      // Jokers utilisés sur cette question
      for (const j of p.jokers) mark.prepend(el('span', 'jk', j === 'fifty' ? '50:50' : 'Public'));
      return rankLine(p, mark);
    }));
  }
}

function renderEnd(s, fresh) {
  const race = isRace(s);
  $('.podium-wrap h1').textContent = race ? 'L’arrivée de la course !' : 'Bravo à nos champions !';
  $('#podium').replaceChildren(...s.players.slice(0, 3).map((p, i) => {
    const li = el('li', `pod p${i + 1}`);
    const st = el('div', 'st', p.rank);
    const detail = race ? `${p.pos} ${p.pos > 1 ? 'haies' : 'haie'} · ${points(p.score)}` : points(p.score);
    li.append(face(p, race), el('span', 'tn', p.name), el('span', 'tp', detail), st);
    if (race) li.classList.add('horse-pod');
    return li;
  }));
  $('#final-book').replaceChildren(...s.players.map((p) => rankLine(p, el('span', 'score', race ? `${p.pos} ${p.pos > 1 ? 'haies' : 'haie'}` : p.score.toLocaleString('fr-FR')))));
  if (fresh) confetti(4500);
}

/* ---------- Commandes ---------- */
$('#pin-form').onsubmit = (e) => {
  e.preventDefault();
  send({ t: 'host', pin: $('#pin').value });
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
  const value = input.type === 'checkbox' ? input.checked : input.name !== 'theme' && /^\d+$/.test(input.value) ? Number(input.value) : input.value;
  const saved = { ...(local.get('carre-reglages') || {}), [input.name]: value };
  local.set('carre-reglages', saved);
  send({ t: 'settings', [input.name]: value });
});
$('#settings').onsubmit = (e) => e.preventDefault();

const overlay = $('#settings-ov');
let opener = null;
function openSettings(e) {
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
$('#start').onclick = () => send({ t: 'start' });
$('#next').onclick = () => send({ t: state.phase === 'reveal' ? 'next' : 'skip' });
$('#pause').onclick = togglePause;
function togglePause() {
  send({ t: 'pause', on: !state.paused });
}
// Raccourcis : Échap ferme les Paramètres, Espace met en pause, Entrée montre la réponse puis passe à la suite
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !overlay.hidden) return closeSettings();
  if (!overlay.hidden || e.repeat || !state || !['countdown', 'question', 'locked', 'reveal'].includes(state.phase)) return;
  if (e.target.closest('button, input, a')) return;
  if (e.code === 'Space') {
    e.preventDefault();
    togglePause();
  }
  if (e.key === 'Enter' && !$('#next').disabled) $('#next').click();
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
