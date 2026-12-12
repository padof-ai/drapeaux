/* Quiz « Spécial invités » : créés sur le PC de l'animateur, sans toucher aux fichiers.
   Gardés dans le navigateur (IndexedDB) et envoyés au serveur à chaque nouvelle salle. */
const customDB = (() => {
  let db = null;
  const open = () => db || (db = new Promise((ok, ko) => {
    const req = indexedDB.open('carre-invites', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('quiz', { keyPath: 'id' });
    req.onsuccess = () => ok(req.result);
    req.onerror = () => ko(req.error);
  }));
  const run = (mode, fn) => open().then((d) => new Promise((ok, ko) => {
    const tx = d.transaction('quiz', mode);
    const out = fn(tx.objectStore('quiz'));
    tx.oncomplete = () => ok(out && out.result);
    tx.onerror = () => ko(tx.error);
  }));
  return {
    all: () => run('readonly', (st) => st.getAll()),
    put: (q) => run('readwrite', (st) => st.put(q)),
    del: (id) => run('readwrite', (st) => st.delete(id)),
  };
})();

let customQuizzes = [];
let editing = null; // id du quiz ouvert dans l'éditeur
const customReady = customDB.all().then((list) => {
  customQuizzes = (list || []).sort((a, b) => a.created - b.created);
}).catch(() => {
  customQuizzes = [];
  $('#custom-msg').textContent = 'Ce navigateur ne peut pas garder les quiz des invités : exporte-les pour ne pas les perdre.';
});

const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const blankQuestion = (type = 'choix', question = '') => ({ type, niveau: 1, question, image: null, reponses: ['', '', '', ''], bonne: 0, valeur: '', unite: '', explication: '' });

// Une question est prête quand le serveur pourra la poser
function ready(q) {
  if (!q.question.trim() && !q.image) return false;
  if (q.type === 'nombre') return q.valeur !== '' && Number.isFinite(Number(String(q.valeur).replace(',', '.')));
  return q.reponses.every((r) => r.trim()) && q.bonne >= 1 && q.bonne <= 4;
}

// Format des fichiers de quiz (le même que dans le dossier « quiz »)
function toFile(quiz) {
  return {
    categorie: 'Spécial invités',
    titre: quiz.titre || 'Quiz des invités',
    description: quiz.description || '',
    questions: quiz.questions.filter(ready).map((q) => {
      const base = { niveau: q.niveau, question: q.question.trim() || 'Quelle est la bonne réponse ?', explication: q.explication || undefined };
      if (q.image) base.image = q.image;
      if (q.type === 'nombre') return { ...base, valeur: Number(String(q.valeur).replace(',', '.')), unite: q.unite || undefined };
      return { ...base, reponses: q.reponses.map((r) => r.trim()), bonne: q.bonne };
    }),
  };
}

// Envoi au serveur (à la connexion, et après chaque modification, entre deux parties)
function sendCustomQuizzes() {
  customReady.then(() => {
    const quizzes = customQuizzes.map((q) => ({ id: q.id, ...toFile(q) })).filter((q) => q.questions.length);
    send({ t: 'custom', quizzes });
  });
}
let sendTimer = null;
let saveTimer = null;
function changed(rerender) {
  const quiz = current();
  if (!quiz) return;
  quiz.updated = Date.now();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => customDB.put(quiz).catch(() => { $('#custom-msg').textContent = 'Enregistrement impossible (mémoire du navigateur pleine ?). Pense à exporter le quiz.'; }), 300);
  clearTimeout(sendTimer);
  sendTimer = setTimeout(sendCustomQuizzes, 900);
  if (rerender) renderEditor();
  else renderList();
}
const current = () => customQuizzes.find((q) => q.id === editing);

/* ---------- Fenêtre de l'éditeur ---------- */
let customOpener = null;
function openCustom(e) {
  customOpener = e && e.currentTarget;
  $('#custom-ov').hidden = false;
  customReady.then(() => {
    if (!current() && customQuizzes.length) editing = customQuizzes[0].id;
    renderEditor();
    $('#close-custom').focus();
  });
}
function closeCustom() {
  $('#custom-ov').hidden = true;
  sendCustomQuizzes();
  if (customOpener) customOpener.focus();
}
$('#open-custom').onclick = openCustom;
$('#close-custom').onclick = closeCustom;
$('#custom-ov').onclick = (e) => { if (e.target === $('#custom-ov')) closeCustom(); };

function addQuiz(titre, description, questions) {
  const quiz = { id: newId(), titre, description, questions, created: Date.now(), updated: Date.now() };
  customQuizzes.push(quiz);
  editing = quiz.id;
  customDB.put(quiz).catch(() => {});
  changed(true);
}
$('#custom-new').onclick = () => addQuiz('Mon quiz', '', [blankQuestion()]);
$('#custom-baby').onclick = () => addQuiz('Qui est ce bébé ?', 'Des photos d’enfance des invités : à vous de les reconnaître !',
  [1, 2, 3].map(() => ({ ...blankQuestion('choix', 'Qui est ce bébé ?') })));
$('#custom-quote').onclick = () => addQuiz('Qui a dit ça ?', 'Des phrases cultes des invités : qui les a prononcées ?',
  [1, 2, 3].map(() => blankQuestion('choix', 'Qui a dit : « … » ?')));

function renderList() {
  $('#custom-quizzes').replaceChildren(...customQuizzes.map((q) => {
    const li = el('li', q.id === editing ? 'on' : '');
    const b = el('button', 'linkbtn', q.titre || 'Sans titre');
    b.type = 'button';
    b.onclick = () => { editing = q.id; renderEditor(); };
    const n = q.questions.filter(ready).length;
    li.append(b, el('small', '', ` ${n} question${n > 1 ? 's' : ''} prête${n > 1 ? 's' : ''}`));
    return li;
  }));
  if (!customQuizzes.length) $('#custom-quizzes').append(el('li', 'note', 'Pas encore de quiz.'));
}

function input(value, onInput, attrs = {}) {
  const i = el(attrs.multiline ? 'textarea' : 'input');
  if (!attrs.multiline) i.type = attrs.type || 'text';
  i.value = value;
  if (attrs.placeholder) i.placeholder = attrs.placeholder;
  if (attrs.maxLength) i.maxLength = attrs.maxLength;
  if (attrs.label) i.setAttribute('aria-label', attrs.label);
  if (attrs.inputmode) i.inputMode = attrs.inputmode;
  i.addEventListener('input', () => { onInput(i.value); changed(false); });
  return i;
}

function renderEditor() {
  renderList();
  const box = $('#custom-edit');
  const quiz = current();
  if (!quiz) {
    box.replaceChildren(el('p', 'note', 'Choisis un quiz à gauche, ou crée-en un nouveau. Astuce : le modèle « Qui est ce bébé ? » est prêt à recevoir les photos d’enfance.'));
    return;
  }
  const head = el('div', 'ce-head');
  head.append(
    el('label', 'lbl', 'Titre du quiz'), input(quiz.titre, (v) => { quiz.titre = v; }, { maxLength: 60, label: 'Titre du quiz' }),
    el('label', 'lbl', 'Petite description'), input(quiz.description, (v) => { quiz.description = v; }, { maxLength: 140, label: 'Description' }),
  );
  const list = el('ol', 'ce-questions');
  quiz.questions.forEach((q, n) => list.append(questionCard(quiz, q, n)));
  const add = el('button', 'btn small gold', '+ Ajouter une question');
  add.type = 'button';
  add.onclick = () => {
    const last = quiz.questions[quiz.questions.length - 1];
    quiz.questions.push(blankQuestion(last ? last.type : 'choix', last && /^Qui est ce bébé/.test(last.question) ? last.question : ''));
    changed(true);
    const cards = $('#custom-edit').querySelectorAll('.ce-q');
    cards[cards.length - 1].scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  const foot = el('div', 'ce-foot');
  const exp = el('button', 'btn small', 'Exporter (.json)');
  exp.type = 'button';
  exp.onclick = () => {
    const a = el('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(toFile(quiz), null, 1)], { type: 'application/json' }));
    a.download = `${(quiz.titre || 'quiz').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'quiz'}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const del = el('button', 'btn small danger', 'Supprimer ce quiz');
  del.type = 'button';
  del.onclick = () => {
    if (del.dataset.sure !== '1') {
      del.dataset.sure = '1';
      del.textContent = 'Cliquer encore pour supprimer';
      setTimeout(() => { del.dataset.sure = ''; del.textContent = 'Supprimer ce quiz'; }, 3000);
      return;
    }
    customQuizzes = customQuizzes.filter((x) => x.id !== quiz.id);
    customDB.del(quiz.id).catch(() => {});
    editing = customQuizzes.length ? customQuizzes[0].id : null;
    renderEditor();
    sendCustomQuizzes();
  };
  const ok = quiz.questions.filter(ready).length;
  foot.append(el('p', 'note', `${ok} question${ok > 1 ? 's' : ''} prête${ok > 1 ? 's' : ''} sur ${quiz.questions.length}. Il en faut au moins une. Le quiz apparaît dans les thèmes, catégorie « Spécial invités ».`), exp, del);
  box.replaceChildren(head, list, add, foot);
}

function questionCard(quiz, q, n) {
  const li = el('li', `ce-q ${ready(q) ? '' : 'todo'}`);
  const top = el('div', 'ce-top');
  top.append(el('b', '', `Question ${n + 1}`));
  const type = el('select');
  type.setAttribute('aria-label', 'Type de question');
  [['choix', '4 réponses (A, B, C, D)'], ['nombre', 'Le juste nombre (estimation)']].forEach(([v, t]) => {
    const o = el('option', '', t);
    o.value = v;
    o.selected = q.type === v;
    type.append(o);
  });
  type.onchange = () => { q.type = type.value; changed(true); };
  const level = el('select');
  level.setAttribute('aria-label', 'Difficulté');
  [1, 2, 3].forEach((v) => {
    const o = el('option', '', LEVEL_NAMES[v]);
    o.value = v;
    o.selected = q.niveau === v;
    level.append(o);
  });
  level.onchange = () => { q.niveau = Number(level.value); changed(false); };
  const up = el('button', 'pill', '↑');
  up.type = 'button';
  up.disabled = !n;
  up.setAttribute('aria-label', 'Monter la question');
  up.onclick = () => { [quiz.questions[n - 1], quiz.questions[n]] = [quiz.questions[n], quiz.questions[n - 1]]; changed(true); };
  const rm = el('button', 'pill', 'Supprimer');
  rm.type = 'button';
  rm.onclick = () => { quiz.questions.splice(n, 1); changed(true); };
  top.append(type, level, up, rm);
  li.append(top);

  const body = el('div', 'ce-body');
  const left = el('div', 'ce-text');
  left.append(input(q.question, (v) => { q.question = v; refresh(); }, { placeholder: 'La question (ex. : Qui est ce bébé ?)', maxLength: 300, label: `Question ${n + 1}` }));
  if (q.type === 'nombre') {
    const row = el('div', 'ce-num');
    row.append(
      input(q.valeur, (v) => { q.valeur = v; refresh(); }, { placeholder: 'Bonne valeur (ex. : 1987)', inputmode: 'decimal', label: 'Bonne valeur' }),
      input(q.unite, (v) => { q.unite = v; }, { placeholder: 'Unité (facultatif : ans, km…)', maxLength: 20, label: 'Unité' }),
    );
    left.append(row);
  } else {
    const grid = el('div', 'ce-answers');
    q.reponses.forEach((r, i) => {
      const lab = el('label', `ce-ans ${q.bonne === i + 1 ? 'good' : ''}`);
      const radio = el('input');
      Object.assign(radio, { type: 'radio', name: `bonne-${quiz.id}-${n}`, checked: q.bonne === i + 1 });
      radio.setAttribute('aria-label', `La bonne réponse est ${'ABCD'[i]}`);
      radio.onchange = () => { q.bonne = i + 1; changed(true); };
      lab.append(radio, el('b', '', 'ABCD'[i]), input(r, (v) => { q.reponses[i] = v; refresh(); }, { placeholder: i ? 'Autre réponse' : 'Réponse (ex. : un prénom)', maxLength: 120, label: `Réponse ${'ABCD'[i]}` }));
      grid.append(lab);
    });
    left.append(grid, el('p', 'note small', 'Coche le rond de la bonne réponse.'));
  }
  left.append(input(q.explication, (v) => { q.explication = v; }, { placeholder: 'Petit mot affiché avec la réponse (facultatif)', maxLength: 400, label: 'Explication' }));
  const pic = el('div', 'ce-pic');
  if (q.image) {
    const img = el('img');
    img.src = q.image;
    img.alt = '';
    const off = el('button', 'pill', 'Retirer la photo');
    off.type = 'button';
    off.onclick = () => { q.image = null; changed(true); };
    pic.append(img, off);
  }
  const file = el('label', 'btn small file-btn', q.image ? 'Changer la photo' : '+ Photo');
  const fi = el('input');
  Object.assign(fi, { type: 'file', accept: 'image/*' });
  fi.onchange = async () => {
    if (!fi.files[0]) return;
    try {
      q.image = await shrinkPhoto(fi.files[0]);
      changed(true);
    } catch {
      $('#custom-msg').textContent = 'Cette image n’a pas pu être lue.';
    }
  };
  file.append(fi);
  pic.append(file);
  body.append(left, pic);
  li.append(body);
  // Bordure « à compléter » mise à jour sans tout redessiner (le curseur reste dans le champ)
  function refresh() {
    li.classList.toggle('todo', !ready(q));
  }
  return li;
}

// Photo réduite (640 px au plus, JPEG) : légère à envoyer et à garder dans le navigateur
function shrinkPhoto(file) {
  return new Promise((ok, ko) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 640 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k);
      c.height = Math.round(img.naturalHeight * k);
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      ok(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => ko(new Error('image illisible'));
    img.src = URL.createObjectURL(file);
  });
}

// Import d'un fichier exporté (ou d'un fichier de quiz du dossier « quiz »)
$('#custom-import').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    const questions = (data.questions || []).map((x) => {
      const q = blankQuestion(x.valeur !== undefined ? 'nombre' : 'choix', String(x.question || x.text || ''));
      q.niveau = [1, 2, 3].includes(Number(x.niveau)) ? Number(x.niveau) : 1;
      q.image = typeof x.image === 'string' && x.image.startsWith('data:image/') ? x.image : null;
      q.explication = String(x.explication || '');
      if (q.type === 'nombre') {
        q.valeur = String(x.valeur);
        q.unite = String(x.unite || '');
      } else {
        const r = (x.reponses || x.answers || []).map(String);
        q.reponses = [0, 1, 2, 3].map((i) => r[i] || '');
        const b = x.bonne !== undefined ? x.bonne : x.correct !== undefined ? Number(x.correct) + 1 : 0;
        q.bonne = /^[A-Da-d]$/.test(String(b)) ? String(b).toUpperCase().charCodeAt(0) - 64 : Number(b) || 0;
      }
      return q;
    });
    if (!questions.length) throw new Error('vide');
    addQuiz(String(data.titre || data.title || 'Quiz importé').slice(0, 60), String(data.description || '').slice(0, 140), questions);
    $('#custom-msg').textContent = `Quiz importé : ${questions.length} questions.`;
  } catch {
    $('#custom-msg').textContent = 'Ce fichier n’est pas un quiz lisible.';
  }
};
