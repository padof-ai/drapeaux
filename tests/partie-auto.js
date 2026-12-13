'use strict';
/* Test automatique : lance le serveur, crée une partie comme l'animateur, fait jouer des robots,
   et vérifie qu'une partie entière se déroule jusqu'au podium, dans les deux jeux.
   Utilisation : npm test   (ou : node tests/partie-auto.js)
   Aucun navigateur n'est nécessaire : tout passe par les mêmes messages WebSocket que les vrais écrans. */
const { spawn } = require('child_process');
const path = require('path');
const WebSocket = require('ws');

const PORT = 3900 + Math.floor(Math.random() * 90);
const URL = `ws://localhost:${PORT}`;
const ROBOTS = ['Pad', 'Léa', 'Noé', 'Zoé', 'Max'];
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

function open() {
  return new Promise((ok, ko) => {
    const ws = new WebSocket(URL);
    ws.once('open', () => ok(ws));
    ws.once('error', ko);
  });
}
const send = (ws, m) => ws.send(JSON.stringify(m));

// Un robot : il vote, répond au hasard (parfois juste), et ferme la fenêtre des bonus
async function robot(code, name, i) {
  const ws = await open();
  const done = new Set();
  ws.on('message', (data) => {
    const m = JSON.parse(data);
    if (m.t !== 'state') return;
    if (m.phase === 'vote' && m.me.ballot === undefined && !done.has(`v${m.index}`)) {
      done.add(`v${m.index}`);
      setTimeout(() => send(ws, { t: 'vote', i: i % m.vote.options.length }), 50);
    }
    if (m.phase === 'question' && !m.paused && m.me.answer === null && m.q && !done.has(m.q.token)) {
      done.add(m.q.token);
      setTimeout(() => {
        send(ws, { t: 'answer', token: m.q.token, choice: m.q.estimate ? 10 * (i + 1) : (i + m.index) % 4 });
        // En course, un robot sur deux utilise son bonus (sur le premier cheval devant lui)
        if (m.me.items && m.me.items.length && i % 2 === 0) {
          const target = (m.me.targets || [])[0];
          send(ws, { t: 'item', token: m.q.token, k: 0, target: target && target.id });
        }
        send(ws, { t: 'bonusDone', token: m.q.token });
      }, 80 + 40 * i + (m.me.inkLeft || 0)); // l'encre retarde les réponses de 3 secondes
    }
  });
  send(ws, { t: 'join', code, name, avatar: '🦊' });
  return ws;
}

// L'animateur : règle la partie, la lance, puis fait avancer chaque écran jusqu'au podium
async function game(mode) {
  const host = await open();
  const seen = { phases: new Set(), end: null, questions: 0 };
  let code = null;
  const ready = new Promise((ok) => host.on('message', (data) => {
    const m = JSON.parse(data);
    if (m.t === 'hosting') {
      code = m.code;
      send(host, { t: 'settings', mode, themes: ['drapeaux', 'capitales', 'animaux'], count: 5, suspense: 0, rules: true, voteSeconds: 10, bonus: 'explosif', duel: mode === 'classique' });
      ok();
    }
    if (m.t !== 'state') return;
    seen.phases.add(m.phase);
    if (m.phase === 'rules' || m.phase === 'duel' || (m.phase === 'reveal' && m.q && m.q.token !== seen.last)) {
      if (m.phase === 'reveal') {
        seen.last = m.q.token;
        seen.questions++;
      }
      setTimeout(() => send(host, { t: 'next' }), 30);
    }
    if (m.phase === 'end') seen.end = m;
  }));
  send(host, { t: 'host' });
  await ready;
  const bots = await Promise.all(ROBOTS.map((n, i) => robot(code, n, i)));
  await wait(300);
  send(host, { t: 'start' });
  for (let t = 0; t < 2400 && !seen.end; t++) await wait(100); // 4 minutes au plus
  [host, ...bots].forEach((ws) => ws.close());
  if (!seen.end) throw new Error(`${mode} : la partie n'est pas arrivée au podium (écrans vus : ${[...seen.phases].join(', ')})`);
  if (mode === 'course' && !(seen.end.photo && seen.end.photo.lanes.length === ROBOTS.length)) throw new Error('course : la photo finish manque');
  const top = seen.end.players.slice(0, 3).map((p) => `${p.rank}. ${p.name} ${p.score}`).join(' · ');
  console.log(`✔ ${mode} : ${seen.questions} questions, podium ${top}, ${seen.end.trophies.length} trophées, ${seen.end.recap.length} chiffres de la soirée${seen.end.photo ? ', photo finish' : ''}`);
}

(async () => {
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, ADMIN_PIN: '' }, stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    await wait(1500);
    await game('classique');
    await game('course');
    console.log('Tout est bon.');
  } catch (e) {
    console.error(`✘ ${e.message}`);
    process.exitCode = 1;
  } finally {
    server.kill();
  }
})();
