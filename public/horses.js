/* Les chevaux de la course : partagé entre le serveur et les écrans.
   coat = robe, mane = crinière, silk = casaque du jockey, cap = toque. */
const HORSES = [
  { id: 'eclair', name: 'Éclair', coat: '#a0522d', mane: '#3b1d0c', silk: '#f2c14e', cap: '#e5232b' },
  { id: 'tornade', name: 'Tornade', coat: '#2b2421', mane: '#120e0c', silk: '#e5232b', cap: '#ffffff' },
  { id: 'caramel', name: 'Caramel', coat: '#c47a3a', mane: '#f1dcb4', silk: '#2f6fff', cap: '#f2c14e' },
  { id: 'neige', name: 'Neige', coat: '#eeeae2', mane: '#b9b2a6', silk: '#00a65a', cap: '#ffffff' },
  { id: 'pepite', name: 'Pépite', coat: '#d9a85a', mane: '#fbf1d6', silk: '#8e44ad', cap: '#f2c14e' },
  { id: 'tonnerre', name: 'Tonnerre', coat: '#6b3b1f', mane: '#1a0f08', silk: '#ffffff', cap: '#0a0c62' },
  { id: 'comete', name: 'Comète', coat: '#b9bec6', mane: '#6d727a', silk: '#ff7ab6', cap: '#ffffff' },
  { id: 'reglisse', name: 'Réglisse', coat: '#3a2a22', mane: '#0f0a08', silk: '#f97316', cap: '#0a0c62' },
  { id: 'sirocco', name: 'Sirocco', coat: '#b5652e', mane: '#b5652e', silk: '#0ea5a4', cap: '#e5232b' },
  { id: 'mistral', name: 'Mistral', coat: '#8f969f', mane: '#3d4148', silk: '#facc15', cap: '#2f6fff' },
  { id: 'galopin', name: 'Galopin', coat: '#7a4a2a', mane: '#2a170b', silk: '#22c55e', cap: '#facc15' },
  { id: 'cannelle', name: 'Cannelle', coat: '#9c4f2c', mane: '#e8c9a0', silk: '#ec4899', cap: '#0a0c62' },
  { id: 'orage', name: 'Orage', coat: '#55565c', mane: '#1d1e22', silk: '#60a5fa', cap: '#ffffff' },
  { id: 'bijou', name: 'Bijou', coat: '#e6c48a', mane: '#ffffff', silk: '#dc2626', cap: '#22c55e' },
  { id: 'zephyr', name: 'Zéphyr', coat: '#d8d2c6', mane: '#8b7f6c', silk: '#6366f1', cap: '#f97316' },
  { id: 'fripon', name: 'Fripon', coat: '#86522f', mane: '#86522f', silk: '#a3e635', cap: '#7c3aed' },
];

/* Tenue du jockey choisie sur le téléphone */
const SILKS = ['#e5232b', '#f97316', '#facc15', '#22c55e', '#0ea5a4', '#60a5fa', '#2f6fff', '#0a0c62', '#8e44ad', '#ff7ab6', '#ffffff', '#1a1a1a'];
const COATS = [
  { id: '#a0522d', mane: '#3b1d0c' }, { id: '#6b3b1f', mane: '#1a0f08' }, { id: '#2b2421', mane: '#120e0c' },
  { id: '#d9a85a', mane: '#fbf1d6' }, { id: '#b9bec6', mane: '#6d727a' }, { id: '#eeeae2', mane: '#b9b2a6' },
];
const MOTIFS = ['unie', 'rayures', 'pois', 'multicolore'];
const MOTIF_NAMES = { unie: 'Unie', rayures: 'Rayures', pois: 'Pois', multicolore: 'Multi' };
const SKINS = ['#f1c7a3', '#e0ac85', '#c68c62', '#8d5a3b', '#f6d5b8'];
const HAIRS = ['#2b1a0e', '#5a3a1e', '#c2462b', '#e0b44c', '#111111', '#8a8a8a'];
const GENERIC_FIT = [50, 6, 42, 45];

/* Noms de chevaux proposés sur le téléphone (on peut aussi écrire le sien) */
const HORSE_NAMES = [
  'Éclair', 'Tornade', 'Caramel', 'Neige', 'Pépite', 'Tonnerre', 'Comète', 'Réglisse', 'Sirocco', 'Mistral',
  'Galopin', 'Cannelle', 'Orage', 'Bijou', 'Zéphyr', 'Fripon', 'Tempête', 'Pégase', 'Bucéphale', 'Sabot d’or',
  'Flèche d’argent', 'Roi du turf', 'Crinière folle', 'Cacahuète', 'Biscotte', 'Nuage', 'Pistache', 'Gribouille',
  'Hercule', 'Brindille', 'Petit Tonnerre', 'Fusée', 'Trottinette', 'Chocolat', 'Plume', 'Turbo',
];

/* Visages dessinés, au choix sur le téléphone en plus des caricatures ajoutées par l'animateur */
const DRAWN_FACES = [
  { id: 'd:rouquin', name: 'Le rouquin', skin: '#f6d5b8', hair: '#c2462b', style: 'court', freckles: true },
  { id: 'd:lunettes', name: 'L’intello', skin: '#f1c7a3', hair: '#2b1a0e', style: 'frange', glasses: true },
  { id: 'd:barbu', name: 'Le barbu', skin: '#e0ac85', hair: '#3b2412', style: 'court', beard: true },
  { id: 'd:blonde', name: 'La blonde', skin: '#f6d5b8', hair: '#e0b44c', style: 'long' },
  { id: 'd:boucles', name: 'Les boucles', skin: '#8d5a3b', hair: '#111111', style: 'boucles' },
  { id: 'd:mamie', name: 'Mamie', skin: '#f1c7a3', hair: '#c9c9c9', style: 'chignon', glasses: true },
  { id: 'd:papy', name: 'Papy', skin: '#e0ac85', hair: '#d6d6d6', style: 'chauve', moustache: true },
  { id: 'd:brune', name: 'La brune', skin: '#c68c62', hair: '#2b1a0e', style: 'long', freckles: true },
  { id: 'd:punk', name: 'Le punk', skin: '#f1c7a3', hair: '#8e44ad', style: 'crete' },
  { id: 'd:moustache', name: 'Le moustachu', skin: '#c68c62', hair: '#1a1a1a', style: 'court', moustache: true },
  { id: 'd:queue', name: 'La sportive', skin: '#8d5a3b', hair: '#3b2412', style: 'chignon' },
  { id: 'd:chauve', name: 'Crâne lisse', skin: '#f1c7a3', hair: '#5a3a1e', style: 'chauve', glasses: true, beard: true },
];
const DRAWN_BY_ID = new Map(DRAWN_FACES.map((f) => [f.id, f]));

let svgUid = 0;
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hashOf = (t) => [...String(t)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

/* Décor de Noël (option des Paramètres) : les jockeys portent un pull de Noël et un bonnet à pompon,
   les chevaux des bois de renne, un collier de grelots, un tapis de selle rouge et un nœud dans la queue.
   NOEL est mis à jour par le PC et les téléphones d'après les réglages de la partie. */
var NOEL = false;
// Le pull de Noël : la couleur du joueur, tricotée d'un zigzag blanc, de flocons et d'une bande de sa deuxième couleur
function sweaterDef(id, look, size) {
  const { c1, c2 } = look;
  const s = Math.max(10, size * 2.5);
  const pale = parseInt(c1.slice(1, 3), 16) > 220 && parseInt(c1.slice(3, 5), 16) > 220;
  const ink = pale ? '#c8102e' : '#fff';
  const band = c2 === c1 || (pale && c2 === '#ffffff') ? '#1f8a3b' : c2;
  const k = s / 10;
  return `<pattern id="${id}" width="${s}" height="${s}" patternUnits="userSpaceOnUse"><rect width="${s}" height="${s}" fill="${c1}"/>`
    + `<rect y="${7.6 * k}" width="${s}" height="${1.6 * k}" fill="${band}"/>`
    + `<path d="M0 ${5 * k} L${2.5 * k} ${3 * k} L${5 * k} ${5 * k} L${7.5 * k} ${3 * k} L${s} ${5 * k}" fill="none" stroke="${ink}" stroke-width="${0.9 * k}"/>`
    + `<g fill="${ink}"><circle cx="${2.5 * k}" cy="${1.1 * k}" r="${0.55 * k}"/><circle cx="${7.5 * k}" cy="${1.1 * k}" r="${0.55 * k}"/><circle cx="${5 * k}" cy="${8.4 * k}" r="${0.45 * k}"/><circle cx="0" cy="${8.4 * k}" r="${0.45 * k}"/><circle cx="${s}" cy="${8.4 * k}" r="${0.45 * k}"/></g></pattern>`;
}
// Motif de la casaque (et du casque) : uni, rayures, pois ou multicolore
function motifDef(id, look, size) {
  if (NOEL) return sweaterDef(id, look, size);
  const { c1, c2, motif } = look;
  const s = size;
  const h = s / 2;
  if (motif === 'rayures') return `<pattern id="${id}" width="${s}" height="${s}" patternUnits="userSpaceOnUse"><rect width="${s}" height="${s}" fill="${c1}"/><rect width="${h}" height="${s}" fill="${c2}"/></pattern>`;
  if (motif === 'pois') return `<pattern id="${id}" width="${s}" height="${s}" patternUnits="userSpaceOnUse"><rect width="${s}" height="${s}" fill="${c1}"/><circle cx="${h}" cy="${h}" r="${s * 0.27}" fill="${c2}"/></pattern>`;
  if (motif === 'multicolore') {
    const extra = [c1, c2].includes('#facc15') ? '#ff7ab6' : '#facc15';
    const extra2 = [c1, c2].includes('#22c55e') ? '#60a5fa' : '#22c55e';
    return `<pattern id="${id}" width="${2 * s}" height="${2 * s}" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">${[c1, c2, extra, extra2].map((c, k) => `<rect x="${k * h}" width="${h}" height="${2 * s}" fill="${c}"/>`).join('')}</pattern>`;
  }
  return '';
}
const paint = (id, look) => (!NOEL && (look.motif === 'unie' || !MOTIFS.includes(look.motif)) ? look.c1 : `url(#${id})`);

// Casque de jockey posé sur la tête : fit = [centre, haut du crâne, bas du casque, demi-largeur], en unités du visage
function capSvg(fit, fill, c2) {
  const [cx, top, by, hw] = fit || GENERIC_FIT;
  if (NOEL) {
    // Bonnet de Noël tricoté : il retombe sur le côté, bordure de fourrure blanche et gros pompon
    const ty = top - 8;
    return `<path d="M${cx - hw} ${by} C${cx - hw * 0.9} ${ty + 6} ${cx - hw * 0.2} ${ty - 6} ${cx + hw * 0.55} ${ty - 4} C${cx + hw * 1.05} ${ty - 2} ${cx + hw * 1.35} ${ty + 10} ${cx + hw * 1.42} ${ty + 22} C${cx + hw * 1.2} ${ty + 16} ${cx + hw * 0.95} ${ty + 12} ${cx + hw * 0.8} ${ty + 14} C${cx + hw * 0.95} ${by - 14} ${cx + hw} ${by - 6} ${cx + hw} ${by}Z" fill="${fill}" stroke="rgba(0,0,0,.3)" stroke-width="1.5"/>`
      + `<rect x="${cx - hw * 1.08}" y="${by - 7}" width="${hw * 2.16}" height="13" rx="6.5" fill="#fff" stroke="rgba(0,0,0,.22)" stroke-width="1.5"/>`
      + `<circle cx="${cx + hw * 1.42}" cy="${ty + 25}" r="8" fill="#fff" stroke="rgba(0,0,0,.22)" stroke-width="1.5"/>`;
  }
  const ty = top - 6;
  const side = ty + (by - ty) * 0.4;
  return `<path d="M${cx - hw} ${by} C${cx - hw} ${side} ${cx - hw * 0.62} ${ty} ${cx} ${ty} C${cx + hw * 0.62} ${ty} ${cx + hw} ${side} ${cx + hw} ${by}Z" fill="${fill}" stroke="rgba(0,0,0,.3)" stroke-width="1.5"/>`
    + `<ellipse cx="${cx}" cy="${by}" rx="${hw * 1.03}" ry="6" fill="${c2}" stroke="rgba(0,0,0,.3)" stroke-width="1.5"/><circle cx="${cx}" cy="${ty + 3}" r="4.5" fill="${c2}"/>`;
}

// Visage dessiné : un des visages proposés (spec), ou un visage tiré du prénom pour un joueur sans visage
function drawnFace(spec, sad) {
  const { skin, hair, style = 'court' } = spec;
  const back = {
    long: `<path d="M6 60 Q2 6 50 4 Q98 6 94 60 L98 122 Q76 132 72 112 L28 112 Q24 132 2 122Z" fill="${hair}"/>`,
    chignon: `<circle cx="50" cy="2" r="16" fill="${hair}"/>`,
  }[style] || '';
  const top = {
    court: `<path d="M8 66 Q4 8 50 6 Q96 8 92 66 Q86 32 50 30 Q16 32 8 66Z" fill="${hair}"/>`,
    frange: `<path d="M8 70 Q2 6 50 6 Q98 6 92 70 Q90 46 80 44 Q60 52 40 44 Q22 40 14 50 Q10 58 8 70Z" fill="${hair}"/>`,
    long: `<path d="M10 70 Q6 10 50 8 Q94 10 90 70 Q82 34 54 30 Q40 44 18 46 Q12 56 10 70Z" fill="${hair}"/>`,
    boucles: [[18, 30], [34, 16], [50, 12], [66, 16], [82, 30], [12, 48], [88, 48]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="15" fill="${hair}"/>`).join(''),
    chignon: `<path d="M8 64 Q6 10 50 8 Q94 10 92 64 Q84 30 50 28 Q16 30 8 64Z" fill="${hair}"/>`,
    chauve: `<path d="M6 72 Q4 50 14 42 L16 64Z M94 72 Q96 50 86 42 L84 64Z" fill="${hair}"/>`,
    crete: `<path d="M38 30 L42 -8 L50 24 L56 -12 L62 26 L70 -4 L68 32Z" fill="${hair}"/><path d="M12 60 Q14 40 30 34 L70 34 Q86 40 88 60 Q80 42 50 40 Q20 42 12 60Z" fill="${hair}" opacity=".5"/>`,
  }[style] || '';
  const mouth = sad ? '<path d="M34 110 Q50 98 66 110" stroke="#7a2b2b" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M70 80 q-3 8 0 12 q3 -4 0 -12" fill="#8fd3ff"/>'
    : '<path d="M32 102 Q50 118 68 102" stroke="#7a2b2b" stroke-width="4" fill="#fff" stroke-linecap="round"/>';
  const brows = sad ? 'M24 58 Q34 62 44 56 M56 56 Q66 62 76 58' : 'M24 60 Q34 54 44 60 M56 60 Q66 54 76 60';
  const extra = [
    spec.beard ? `<path d="M14 84 Q16 126 50 128 Q84 126 86 84 Q80 104 68 104 Q50 96 32 104 Q20 104 14 84Z" fill="${hair}"/>` : '',
    spec.moustache ? `<path d="M30 96 Q40 88 50 94 Q60 88 70 96 Q60 100 50 97 Q40 100 30 96Z" fill="${hair}"/>` : '',
    spec.freckles ? [[24, 86], [30, 90], [20, 92], [76, 86], [70, 90], [80, 92]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.8" fill="#b5653a" opacity=".7"/>`).join('') : '',
    spec.glasses ? '<g fill="none" stroke="#2b1a0e" stroke-width="3"><circle cx="34" cy="72" r="11"/><circle cx="66" cy="72" r="11"/><path d="M45 72 L55 72 M23 70 L10 66 M77 70 L90 66"/></g>' : '',
  ].join('');
  // Relief : ombre douce sur le bord du visage, reflet sur le front, joues rosées
  const g = `fr${++svgUid}`;
  const relief = `<g class="rl"><defs><radialGradient id="${g}" cx=".4" cy=".34" r=".72"><stop offset=".6" stop-color="#3a1a08" stop-opacity="0"/><stop offset="1" stop-color="#3a1a08" stop-opacity=".32"/></radialGradient></defs>`
    + `<ellipse cx="50" cy="70" rx="41" ry="55" fill="url(#${g})"/><ellipse cx="40" cy="44" rx="16" ry="9" fill="#fff" opacity=".22"/>`
    + '<ellipse cx="24" cy="90" rx="8" ry="5" fill="#ff7a7a" opacity=".22"/><ellipse cx="76" cy="90" rx="8" ry="5" fill="#ff7a7a" opacity=".22"/>'
    + '<circle cx="9" cy="72" r="10" fill="#3a1a08" opacity=".12"/><circle cx="91" cy="72" r="10" fill="#3a1a08" opacity=".12"/></g>';
  return `${back}<circle cx="9" cy="72" r="10" fill="${skin}"/><circle cx="91" cy="72" r="10" fill="${skin}"/><ellipse cx="50" cy="70" rx="41" ry="55" fill="${skin}"/>${relief}${top}`
    + `<path d="${brows}" stroke="${style === 'chauve' ? '#5a3a1e' : hair}" stroke-width="5" fill="none" stroke-linecap="round"/>`
    + '<ellipse cx="34" cy="72" rx="7" ry="6" fill="#fff"/><ellipse cx="66" cy="72" rx="7" ry="6" fill="#fff"/><circle cx="35" cy="73" r="3.6" fill="#2b1a0e"/><circle cx="65" cy="73" r="3.6" fill="#2b1a0e"/>'
    + `<path d="M50 76 Q44 92 52 94" stroke="rgba(0,0,0,.3)" stroke-width="3" fill="none" stroke-linecap="round"/>${spec.beard ? '' : mouth}${extra}${spec.beard ? mouth : ''}`;
}
function genericFace(seed, sad) {
  const n = hashOf(seed);
  return drawnFace({ skin: SKINS[n % SKINS.length], hair: HAIRS[(n >> 3) % HAIRS.length], style: 'court' }, sad);
}

/* Le visage, dans un repère de 100 × 128 (le menton en bas). f = { url, sad, fit, fitT } ou null.
   mood : 'joie', 'triste', ou 'deux' (les deux, la feuille de style montre le bon selon la chute). */
function faceInner(look, f, { cap = true, mood = 'joie', seed = '', capFill = '#999', c2 = '#fff' } = {}) {
  const one = (sad) => {
    const url = f && (sad && f.sad ? f.sad : f.url);
    const fit = f ? (sad && f.sad ? f.fitT || f.fit : f.fit) : GENERIC_FIT;
    const pic = f && f.drawn ? drawnFace(f.drawn, sad) : url ? `<image href="${esc(url)}" x="-14" y="0" width="128" height="128" preserveAspectRatio="xMidYMax meet"/>` : genericFace(seed, sad);
    return pic + (cap ? capSvg(fit, capFill, c2) : '');
  };
  if (mood === 'deux') return `<g class="fj">${one(false)}</g><g class="ft">${one(true)}</g>`;
  return one(mood === 'triste');
}

// Petite tête ronde : classement, votes, podium…
function faceSvg(look, f, { cap = false, mood = 'joie', seed = '' } = {}) {
  const id = `fm${++svgUid}`;
  const L = look || { c1: '#999', c2: '#fff', motif: 'unie' };
  const hat = cap || NOEL; // à Noël, tout le monde a son bonnet
  return `<svg class="face-svg" viewBox="-16 -18 132 148" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs>${hat ? motifDef(id, L, 16) : ''}</defs>${faceInner(L, f, { cap: hat, mood, seed, capFill: paint(id, L), c2: L.c2 })}</svg>`;
}

/* Cheval et jockey vus de profil, tournés vers la droite : un pur-sang en relief.
   pose 'course' : à cheval, les jambes sont des groupes animés (galop, saut, arrêt, broutage) ;
   pose 'debout' : le jockey debout sur le dos de son cheval (paddock, podium, téléphone) ;
   lite : sans le filtre de lumière (petits chevaux nombreux, pour rester fluide).
   Silhouette affinée (poitrine profonde, ventre qui remonte vers les flancs, encolure et tête longues),
   éclairage calculé par le navigateur (filtre de lumière spéculaire : l'arrondi du corps brille comme un poil lustré),
   muscles modelés par des ombres et reflets flous, et le même repère que horseSvg (mêmes jambes animées, même jockey). */
/* still : une pose figée, écrite dans le dessin (pour une image, où la feuille de style ne s'applique pas) :
   { legs: { 'far back': [hanche, jarret], 'near front': [épaule, genou], … }, torso, neck, tail, graze } (angles en degrés) ;
   graze : l'herbe dans la bouche et au sol, les rênes lâches. */
function horseSvg(look, { rider = true, pose = 'course', face = null, seed = '', mood = 'deux', lite = false, still = null } = {}) {
  const L = look || { coat: COATS[0].id, c1: '#e5232b', c2: '#ffffff', motif: 'unie' };
  const coat = COATS.find((c) => c.id === L.coat) || COATS[0];
  const u = `h${++svgUid}`;
  const C = coat.id;
  const light = shade(C, 0.3);
  const dark = shade(C, -0.36);
  const deep = shade(C, -0.62);
  const mane = coat.mane;
  const maneLight = shade(mane, 0.4);
  const maneDark = shade(mane, -0.5);
  const silk = paint(`${u}s`, L);
  const capId = `${u}c`;
  const standing = pose === 'debout';
  // L'encolure et la tête pivotent au garrot (« .neck ») : la feuille de style les baisse jusqu'à l'herbe quand le cheval broute
  const GRAZE = { x: 92, y: 44 };
  // le pivot est déjà donné par transform-origin (style) : la rotation se fait autour de lui
  const rot = (a) => (still && a ? ` transform="rotate(${Number(a).toFixed(1)})"` : '');
  const gz = !!(still && still.graze);
  const neckAttr = ` style="transform-origin:${GRAZE.x}px ${GRAZE.y}px"${rot(still && still.neck)}`;
  const bit = [119.2, 22.9];
  // Pelage clair (gris, blanc) : reflets plus discrets, ombres un peu plus marquées
  const pale = parseInt(C.slice(1, 3), 16) > 200;
  const lit = lite ? '' : `filter="url(#${u}lit)"`;
  const soft = `filter="url(#${u}soft)"`;

  const defs = `
    ${motifDef(`${u}s`, L, 4)}${motifDef(capId, L, 16)}
    <linearGradient id="${u}coat" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${light}"/><stop offset=".38" stop-color="${C}"/><stop offset=".85" stop-color="${dark}"/><stop offset="1" stop-color="${deep}"/></linearGradient>
    <linearGradient id="${u}coatH" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${light}"/><stop offset=".45" stop-color="${C}"/><stop offset="1" stop-color="${dark}"/></linearGradient>
    <linearGradient id="${u}legN" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${dark}"/><stop offset=".3" stop-color="${light}"/><stop offset=".62" stop-color="${C}"/><stop offset="1" stop-color="${deep}"/></linearGradient>
    <linearGradient id="${u}legF" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${deep}"/><stop offset=".4" stop-color="${dark}"/><stop offset="1" stop-color="${deep}"/></linearGradient>
    <linearGradient id="${u}hoof" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a4a3e"/><stop offset=".45" stop-color="#241a14"/><stop offset="1" stop-color="#0b0806"/></linearGradient>
    <linearGradient id="${u}mane" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${maneLight}"/><stop offset=".5" stop-color="${mane}"/><stop offset="1" stop-color="${maneDark}"/></linearGradient>
    <linearGradient id="${u}fold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".4"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".4"/></linearGradient>
    <linearGradient id="${u}foldH" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".4"/></linearGradient>
    <linearGradient id="${u}boot" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2a2a2a"/><stop offset=".3" stop-color="#8a8a8a"/><stop offset=".55" stop-color="#1a1a1a"/><stop offset="1" stop-color="#050505"/></linearGradient>
    <linearGradient id="${u}leather" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9a6638"/><stop offset="1" stop-color="#3a200f"/></linearGradient>
    <linearGradient id="${u}breech" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#c9c4b8"/></linearGradient>
    <filter id="${u}soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.8"/></filter>
    <!-- Lumière : le relief est déduit de la silhouette floutée, puis éclairé d'en haut à gauche -->
    <filter id="${u}lit" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB">
      <feGaussianBlur in="SourceAlpha" stdDeviation="2.6" result="bump"/>
      <feDiffuseLighting in="bump" surfaceScale="5" diffuseConstant="1.05" lighting-color="#fff" result="diff"><feDistantLight azimuth="235" elevation="${pale ? 58 : 62}"/></feDiffuseLighting>
      <feComposite in="SourceGraphic" in2="diff" operator="arithmetic" k1=".88" k2=".3" k3="0" k4="0" result="shaded"/>
      <feSpecularLighting in="bump" surfaceScale="5" specularConstant="${pale ? 0.35 : 0.75}" specularExponent="22" lighting-color="#fff" result="spec"><feDistantLight azimuth="235" elevation="48"/></feSpecularLighting>
      <feComposite in="spec" in2="SourceAlpha" operator="in" result="specIn"/>
      <feComposite in="shaded" in2="specIn" operator="arithmetic" k1="0" k2="1" k3="${pale ? 0.35 : 0.6}" k4="0" result="all"/>
      <feComposite in="all" in2="SourceAlpha" operator="in"/>
    </filter>
    <clipPath id="${u}fu"><rect x="-60" y="-60" width="300" height="130.6"/></clipPath><clipPath id="${u}fl"><rect x="-60" y="68.4" width="300" height="80"/></clipPath>
    <clipPath id="${u}bu"><rect x="-60" y="-60" width="300" height="126"/></clipPath><clipPath id="${u}bl"><rect x="-60" y="63.8" width="300" height="80"/></clipPath>
    <clipPath id="${u}clip"><path d="${HORSE_BODY}"/></clipPath>
    <clipPath id="${u}nclip"><path d="${HORSE_NECK}"/><path d="${HORSE_HEAD}"/></clipPath>`;

  // Jambes : formes pleines (avant-bras musclé, genou, canon fin, boulet, paturon) et sabot verni.
  // Chaque jambe est articulée : le haut pivote à l'épaule (ou à la hanche), le bas au genou (ou au jarret, « .knee »).
  const leg = (cls, x, y, d, hoofD, fill, near, dx, kx, ky, part) => {
    const skin = `<path d="${d}" fill="url(#${u}${fill})" stroke="rgba(20,10,5,.55)" stroke-width="1"/>
    ${near ? `<path d="${d}" fill="none" stroke="${light}" stroke-width=".8" opacity=".35" transform="translate(-.6 0)"/>` : ''}`;
    const [up, lo] = (still && still.legs && still.legs[cls]) || [0, 0];
    return `<g class="leg ${cls}" style="transform-origin:${x}px ${y}px"${rot(up)}><g transform="translate(${dx} 0)">
    <g ${near ? lit : ''}><g clip-path="url(#${u}${part}u)">${skin}</g></g>
    <g class="knee" style="transform-origin:${kx}px ${ky}px"${rot(lo)}>
    <g ${near ? lit : ''}><g clip-path="url(#${u}${part}l)">${skin}</g></g>
    <path d="${hoofD}" fill="url(#${u}hoof)" stroke="#000" stroke-width=".5"/>
    ${near ? `<path d="${hoofD.split(' L')[0]} L${hoofD.split(' L')[1]}" fill="none" stroke="rgba(255,255,255,.45)" stroke-width=".7" transform="translate(0 .9)"/>` : ''}
    </g></g></g>`;
  };
  const FRONT = 'M84.6 44 C84 52 87 60 89.4 66 C90.6 68.4 90.6 70.4 90.4 72.4 C90.2 75.6 90.4 78.4 90.6 80.6 C90.4 82 90.4 83 90.6 84.2 L96.8 84.2 C96.2 82.6 95.6 81.4 95.6 80 C96.2 78.6 96 75.8 95.8 72.6 C95.6 70.4 95.8 68.8 96.6 66.6 C98 59 98.6 51 98 43 Z';
  const FRONT_HOOF = 'M90 83.4 L97 83.4 L99.2 88.6 L88.8 88.6 Z';
  const BACK = 'M35 42 C32.4 51 33 58 36 63.6 C37.4 66 38.6 68.6 39.4 71.4 C40.2 74.8 40.4 78 40.4 80.8 C40.2 82 40.2 83.2 40.4 84.2 L46.6 84.2 C45.8 82.8 45.2 81.6 45 80.2 C44.6 76.6 44 72.6 43.6 69.6 C43.2 67.4 43.6 65.6 44.8 63.6 C48.4 58 51.8 52 52.6 44 Z';
  const BACK_HOOF = 'M40 83.4 L47 83.4 L49 88.6 L38.6 88.6 Z';

  const head = (x, chin, w) => {
    const h = w * 1.42;
    return `<svg class="jface" x="${x - w / 2}" y="${chin - h}" width="${w}" height="${h}" viewBox="0 -14 100 142" overflow="visible">${faceInner(L, face, { cap: true, mood: standing ? (mood === 'triste' ? 'triste' : 'joie') : mood, seed, capFill: paint(capId, L), c2: L.c2 })}</svg>`;
  };
  const sleeve = silk === `url(#${u}s)` ? L.c1 : silk;

  let jockey = '';
  if (rider && !standing) {
    jockey = `
  <g class="jockey">
    <path d="M70.6 25 C74.6 29.4 77.8 34 79.8 37.2 L86 40.6" fill="none" stroke="url(#${u}breech)" stroke-width="6.6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M71.6 27.6 C75 31.4 77.6 35 79.4 38" fill="none" stroke="rgba(0,0,0,.16)" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M83.4 38.2 L91.6 41.8" stroke="url(#${u}boot)" stroke-width="7" stroke-linecap="round"/>
    <path d="M84.4 37.4 L90 39.6" stroke="rgba(255,255,255,.5)" stroke-width="1" stroke-linecap="round"/>
    <g ${lit}>
      <path d="M65.6 23.6 C65.4 15 73.6 9.4 82 10.4 C88.4 11.2 91 15.8 89.2 20 C86.8 25.4 76.8 28.8 70.4 27.8 C67.4 27.4 65.6 25.8 65.6 23.6 Z" fill="${silk}" stroke="rgba(0,0,0,.4)" stroke-width=".7"/>
      <path d="M83.6 16.8 C89 18.6 94 20.6 98.6 22.6" fill="none" stroke="${sleeve}" stroke-width="5.6" stroke-linecap="round"/>
    </g>
    <path d="M65.6 23.6 C65.4 15 73.6 9.4 82 10.4 C88.4 11.2 91 15.8 89.2 20 C86.8 25.4 76.8 28.8 70.4 27.8 C67.4 27.4 65.6 25.8 65.6 23.6 Z" fill="url(#${u}fold)" opacity=".7"/>
    <path d="M84 18.6 C89 20.2 94 22.2 98.6 24.2" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="1.5" stroke-linecap="round"/>
    <circle cx="100" cy="23.6" r="2.9" fill="#fbfbfb" stroke="rgba(0,0,0,.35)" stroke-width=".5"/>
    <path class="rein"${gz ? ' opacity="0"' : ''} d="M100.6 24.6 L${bit[0] - 0.6} ${bit[1] - 0.3}" stroke="#2b1a0e" stroke-width=".9"/>
    <path class="slack" d="M100.6 24.6 C103 34 104 46 105 58" fill="none" stroke="#2b1a0e" stroke-width=".9" opacity="${gz ? 1 : 0}"/>
    <path d="M97.4 24.6 L88 33.6" stroke="#2b1a0e" stroke-width=".8" opacity=".9"/>
    ${head(90, 15.5, 37)}
  </g>`;
  } else if (rider) {
    jockey = `
  <g class="jockey">
    <path d="M55.5 9 h5 v14 h-5 z M63 9 h5 v14 h-5 z" fill="url(#${u}breech)"/><path d="M58.8 9 h1.7 v14 h-1.7 z M66.3 9 h1.7 v14 h-1.7 z" fill="rgba(0,0,0,.14)"/>
    <rect x="55" y="21" width="6" height="12" rx="2" fill="url(#${u}boot)"/><rect x="62.5" y="21" width="6" height="12" rx="2" fill="url(#${u}boot)"/>
    <g ${lit}>
      <path d="M56 -6 L45 -22" stroke="${sleeve}" stroke-width="5" stroke-linecap="round"/>
      <path d="M67.5 -6 L75 4 L69 10" stroke="${sleeve}" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="53.5" y="-10" width="16.5" height="24" rx="6" fill="${silk}" stroke="rgba(0,0,0,.4)" stroke-width=".7"/>
    </g>
    <circle cx="44.5" cy="-23" r="3" fill="#fbfbfb" stroke="rgba(0,0,0,.3)" stroke-width=".5"/>
    <rect x="53.5" y="-10" width="16.5" height="24" rx="6" fill="url(#${u}foldH)" opacity=".7"/>
    <rect x="53.5" y="10" width="16.5" height="4" rx="2" fill="rgba(0,0,0,.22)"/>
    ${head(61.8, -7, 36)}
  </g>`;
  }
  const vb = standing ? '0 -60 140 156' : '-15 -44 170 140';
  const num = (hashOf(seed || L.horse || '') % 99) + 1; // numéro du tapis de selle, tiré du prénom
  return `<svg class="horse-svg horse3d ${standing ? 'standing' : ''}" viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>${defs}</defs>
  ${standing ? `<ellipse cx="68" cy="89.2" rx="42" ry="3.6" fill="rgba(0,0,0,.35)" ${soft}/>` : ''}
  <g class="torso" style="transform-origin:68px 44px"${rot(still && still.torso)}>
  ${leg('far front', 92, 50, FRONT, FRONT_HOOF, 'legF', false, -3.5, 93.2, 69.4, 'f')}
  ${leg('far back', 44, 50, BACK, BACK_HOOF, 'legF', false, 3.5, 41.4, 64.8, 'b')}
  <!-- Queue : mèches qui flottent, plus fines vers le bout -->
  <g class="tail" style="transform-origin:38px 37px"${rot(still && still.tail)}><path d="M38 36 C29 36.6 22 44 18 55 C15.6 62 14.4 69 15.4 75 C18.4 69.6 21.4 64.8 25 61 C22.6 67 22 72.6 23.4 78 C26.6 70.6 30.6 62.6 35.6 55 C35 49 36 42 38 36 Z" fill="url(#${u}mane)" stroke="rgba(20,10,5,.5)" stroke-width=".6"/>
  <path d="M35.4 40 C28 45 23 53 20 63.4 M36 45.6 C31 52.4 27.6 60 26 68.6 M34.4 50 C30.6 56 28.6 62 27.6 70" fill="none" stroke="${maneLight}" stroke-width=".55" opacity=".7"/>${NOEL ? NOEL_BOW : ''}</g>
  ${leg('near front', 90, 50, FRONT, FRONT_HOOF, 'legN', true, 1.5, 93.2, 69.4, 'f')}
  ${leg('near back', 46, 50, BACK, BACK_HOOF, 'legN', true, 1.5, 41.4, 64.8, 'b')}
  <!-- Corps, encolure et tête : contour d'un seul tenant, puis le pelage éclairé -->
  <g fill="none" stroke="rgba(20,10,5,.6)" stroke-width="1.4" stroke-linejoin="round"><g class="neck"${neckAttr}><g class="nibble" style="transform-origin:${GRAZE.x}px ${GRAZE.y}px"><path d="${HORSE_NECK}"/><path d="${HORSE_HEAD}"/></g></g><path d="${HORSE_BODY}"/></g>
  <g ${lit}>
    <g class="neck"${neckAttr}><g class="nibble" style="transform-origin:${GRAZE.x}px ${GRAZE.y}px"><path d="${HORSE_NECK}" fill="url(#${u}coatH)"/><path d="${HORSE_HEAD}" fill="url(#${u}coatH)"/></g></g>
    <path d="${HORSE_BODY}" fill="url(#${u}coat)"/>
  </g>
  <!-- Muscles : ombres et reflets flous -->
  <g clip-path="url(#${u}clip)">
    <g ${soft} fill="${deep}" opacity="${pale ? 0.3 : 0.42}">
      <path d="M86 31 C89 37 91 44 90.4 52 C88.6 50 87.4 44 86 38 Z"/>
      <path d="M52 31.6 C48 38 47 46 48.6 53.6 C50.6 47 51.4 40 54 33 Z"/>
      <path d="M58 53 C64 56.4 72 57.6 80 56.6 C74 58.8 64 58.6 58 53 Z"/>
      <ellipse cx="66" cy="58.6" rx="22" ry="3"/>
    </g>
    <g ${soft} fill="#fff" opacity="${pale ? 0.35 : 0.5}">
      <ellipse cx="44" cy="35.6" rx="7.6" ry="4.4" transform="rotate(-12 44 35.6)"/>
      <ellipse cx="91.4" cy="37" rx="4" ry="6.2" transform="rotate(-18 91.4 37)"/>
      <path d="M58 32.6 C64 33.6 70 33.4 76 32.4" stroke="#fff" stroke-width="1.6" fill="none"/>
    </g>
  </g>
  <g class="neck"${neckAttr}><g class="nibble" style="transform-origin:${GRAZE.x}px ${GRAZE.y}px">
  <!-- Muscles de l'encolure et de la tête : ils suivent la tête quand elle bouge -->
  <g clip-path="url(#${u}nclip)">
    <path d="M104.6 12 C106 18 109 21.6 114 23.4 C109 23.6 105.4 20 104.6 12 Z" fill="${deep}" opacity="${pale ? 0.3 : 0.42}" ${soft}/>
    <g ${soft} fill="#fff" opacity="${pale ? 0.35 : 0.5}">
      <path d="M86 27.6 C90 19 95.6 11 101.6 6.4 C97 12 92.4 20 88.6 29 Z"/>
      <ellipse cx="111.6" cy="16" rx="3.2" ry="2.4"/>
      <ellipse cx="120" cy="14.6" rx="3.4" ry="1.4" transform="rotate(48 120 14.6)"/>
    </g>
  </g>
  <!-- Oreilles, œil, naseau, bouche -->
  <path d="M102.4 5.6 L100.6 -3.4 L105.6 3 Z" fill="${dark}" stroke="rgba(20,10,5,.6)" stroke-width=".6"/>
  <path d="M105.6 4.2 L106.2 -5.4 L110.6 2.6 Z" fill="url(#${u}coatH)" stroke="rgba(20,10,5,.6)" stroke-width=".6"/>
  <path d="M106.6 -2.6 L107.2 2.4 L108.8 2.4" fill="none" stroke="${deep}" stroke-width=".7" opacity=".6"/>
  <path d="M110 9.6 C111.4 7.6 114.4 7.4 115.8 9.2 C114.4 11 111.6 11.2 110 9.6 Z" fill="#120a06"/>
  <path d="M110.6 9.6 C111.8 8.6 113.6 8.4 114.8 9" fill="none" stroke="#5a3a20" stroke-width=".7" opacity=".9"/>
  <circle cx="113.8" cy="8.8" r=".8" fill="#fff" opacity=".95"/>
  <path d="M109.6 7.6 C111.4 6.2 114.2 6.2 116 7.6" fill="none" stroke="${deep}" stroke-width=".6" opacity=".6"/>
  <path d="M125 22.4 C126.6 22.6 127.6 24.6 127 26.4 C125.8 25.8 124.8 24.4 125 22.4 Z" fill="#120a06"/>
  <path d="M118.6 29 C120.6 29.8 123.2 29.8 125.4 28.8" fill="none" stroke="${deep}" stroke-width=".8"/>
  <!-- Filet : têtière, frontal, muserolle, mors, rênes -->
  <g fill="none" stroke="#3a200f" stroke-width="1.3" stroke-linecap="round">
    <path d="M104 4 C105.2 9.6 106.6 14.8 108.4 19.4"/>
    <path d="M104.2 5.8 C106.8 4.8 109.4 5.2 111.2 6.6"/>
    <path d="M115 21 C118 19.6 121.4 19.6 124 20.8"/>
    <path d="M108.4 19.4 C111 21.6 114.4 23 119 22.8"/>
  </g>
  <path d="M104.4 5.4 C106.8 4.6 109 5 110.6 6" fill="none" stroke="${L.c2 === '#ffffff' ? L.c1 : L.c2}" stroke-width=".9"/>
  <circle cx="119.2" cy="22.9" r="1.4" fill="#d9d9d9" stroke="#555" stroke-width=".4"/>
  <g class="mouthgrass" opacity="${gz ? 1 : 0}" style="transform-origin:121px 29px"><path d="M121 29.2 C124.6 30.4 128 31.4 132 31.8 M121.6 28.6 C125 28.2 128.6 27 132.4 25.6 M121.4 29.8 C124.4 31.8 126.8 34.4 128.6 37.4 M121.2 29 C124 29 127 28.6 130.6 28.8" fill="none" stroke="#3fa64b" stroke-width="1.3" stroke-linecap="round"/><path d="M121 29.2 C124.6 30.4 128 31.4 132 31.8" fill="none" stroke="#7fd77f" stroke-width=".5"/></g>
  <g class="crumbs" opacity="${gz ? 1 : 0}"><circle cx="129" cy="29" r=".9" fill="#3fa64b"/><circle cx="130" cy="33" r=".7" fill="#5cbf5c"/><circle cx="127" cy="35" r=".8" fill="#2f8a3e"/></g>
  <!-- Crinière : mèches dans le vent, et le toupet -->
  <path d="M101 4.6 C96.6 8.8 92.6 14.6 88.8 20.6 C86 25 84 28.2 82 31.4 C79 29.4 77 26.2 76.2 22.6 C79.8 22.2 82.8 19.8 85.2 16.2 C82.2 16.8 80.2 15.6 79.4 13.2 C83.4 13.6 86.8 11.6 89.4 8.6 C87.4 8.2 86.2 6.8 86.2 4.8 C90.8 6 96 4.4 101 4.6 Z" fill="url(#${u}mane)" stroke="rgba(20,10,5,.5)" stroke-width=".6"/>
  <path d="M98.6 6.4 C92.6 9.8 87.6 15.4 83.6 21.8 M95.6 6 C89.6 8.4 85.6 12.2 82.2 16.8 M92 5.6 C88 7 85 9 83 11.6" fill="none" stroke="${maneLight}" stroke-width=".55" opacity=".75"/>
  <path d="M103.6 3.2 C106.6 2.4 108.8 3.8 109.6 6.6 C107.4 5.8 105.2 5.8 103.4 7 Z" fill="url(#${u}mane)"/>
  ${NOEL ? NOEL_HEAD : ''}
  </g></g>
  ${standing ? '' : `<path class="tuft" d="M108 88.6 l1.4 -5 l1 4.6 l1.6 -6 l1.2 5.8 l1.8 -5.2 l.8 5.6 l1.8 -4.4 l.6 4.6 Z" fill="#3c9a4e" stroke="#226b31" stroke-width=".5" opacity="${gz ? 1 : 0}"/>`}
  <!-- Tapis de selle numéroté, selle, sangle -->
  <g ${lit}>
    <path d="M51.4 30.8 C58 32 65 32.6 72.6 31.8 L74 46.4 C66 47.4 58.6 47.4 51 46.4 Z" fill="${NOEL ? '#c8102e' : '#fbfbf8'}" stroke="rgba(0,0,0,.4)" stroke-width=".6"/>${NOEL ? '<path d="M51 45 C58.6 46 66 46 74 45 L74 47.4 C66 48.4 58.6 48.4 51 47.4 Z" fill="#fff"/>' : ''}
    <path d="M51.4 30.8 C58 32 65 32.6 72.6 31.8 L73 35.2 C65 36 58 35.6 51.2 34.4 Z" fill="${silk}"/>
  </g>
  <path d="M51.4 30.8 C58 32 65 32.6 72.6 31.8 L74 46.4 C66 47.4 58.6 47.4 51 46.4 Z" fill="url(#${u}fold)" opacity=".8"/>
  <text x="62.4" y="44.2" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="6.6" fill="${NOEL ? '#fff' : '#1a1a1a'}" opacity=".9">${num}</text>
  <path d="M56.8 30.6 C61 28.6 67 28.6 71.2 30.2 L70.8 33.6 C66 32.6 62 32.6 57.4 33.6 Z" fill="url(#${u}leather)" stroke="#2a170b" stroke-width=".5"/>
  <path d="M58 30.4 C62 29.2 66.6 29.2 70 30.2" fill="none" stroke="#fff" stroke-width=".5" opacity=".4"/>
  <path d="M71 33 L73.6 55.4" stroke="#2a170b" stroke-width="2.4" opacity=".85"/>
  ${jockey}
  </g>
</svg>`;
}
// Noël : bois de renne (l'un derrière l'oreille, l'autre devant) et collier rouge à grelots dorés
const NOEL_HEAD = `<g fill="none" stroke-linecap="round" stroke-linejoin="round">
  <path d="M103 1.4 C101.2 -3.6 98.6 -7.6 95.4 -11.4 M100.6 -4.6 C102.6 -7.6 103.6 -10 104 -13.2 M97.8 -8.4 C97.8 -11.4 98.2 -13.8 99 -16.4 M95.4 -11.4 C94 -13 92.6 -14 90.8 -14.6" stroke="#5e3a1a" stroke-width="1.7"/>
  <path d="M107.4 0.6 C106.6 -4.4 104.8 -8.8 102.4 -13.4 M105.6 -5.2 C108.2 -7.4 109.8 -9.8 110.6 -12.8 M103.8 -9.8 C105.2 -12.4 106 -14.8 106.2 -17.6 M102.4 -13.4 C101.2 -15.4 99.8 -16.8 97.8 -17.8" stroke="#8a5a2b" stroke-width="2"/>
  <path d="M107 -0.6 C106.2 -4.6 104.8 -8.4 102.8 -12.2" stroke="#c08a55" stroke-width=".6" opacity=".8"/></g>
  <path d="M86.6 19.6 C91 24.6 97 27.6 103.8 27.8" fill="none" stroke="#a50d24" stroke-width="3.2" stroke-linecap="round"/>
  <path d="M86.6 19.6 C91 24.6 97 27.6 103.8 27.8" fill="none" stroke="#e23a3a" stroke-width="1.2" stroke-linecap="round" opacity=".8"/>
  ${[[90.4, 24.4], [94.8, 27], [99.4, 28.4]].map(([x, y]) => `<circle cx="${x}" cy="${y + 1.6}" r="1.75" fill="#f2c14e" stroke="#8a6410" stroke-width=".4"/><circle cx="${x - 0.5}" cy="${y + 1}" r=".5" fill="#fff6c8"/><path d="M${x - 0.9} ${y + 2.4} h1.8" stroke="#6b4a08" stroke-width=".45"/>`).join('')}`;
// Noël : un nœud rouge à la naissance de la queue
const NOEL_BOW = '<path d="M37.6 36.8 C34 33.4 31 34.6 31.6 37.4 C32 39.6 35 39 37.6 36.8 Z M38.4 36.8 C41.4 32.8 44.6 33.4 44.4 36.2 C44.2 38.6 41 38.6 38.4 36.8 Z" fill="#d1162e" stroke="#7a0a19" stroke-width=".4"/><path d="M37.8 37.4 L35.4 43 M38.4 37.4 L40.4 43.2" stroke="#d1162e" stroke-width="1.3" stroke-linecap="round"/><circle cx="38" cy="37" r="1.2" fill="#a50d24"/>';
// Pur-sang : poitrine profonde, ventre qui remonte vers les flancs, encolure longue et tête fine
const HORSE_BODY = 'M44 29 C53 27.5 61 31 70 31.2 C77 31.4 81 28.2 86.5 28.4 C93 29 98.6 33.6 99.6 40.6 C100.4 47 97.6 52.4 91.8 55.4 C86 58 78 58.6 70 57.8 C62 57 56 54.6 51 53.4 C46 55 40 53.6 37 49.6 C33.6 44.6 34.8 31.4 44 29 Z';
const HORSE_NECK = 'M79 33.5 C83 23 90 11.6 101 3.6 L110.4 7.2 C108.6 16.4 104.4 28 100.6 41 C93.6 41 85.6 38.2 79 33.5 Z';
const HORSE_HEAD = 'M100.6 4.4 C105 -0.2 112 0.8 116.4 6.6 L127.4 20.2 C130.2 23.4 129.8 28.8 125 30.4 C122.4 31.2 120.2 30 118.6 28.4 C115.6 26.8 112.6 25.4 110.4 23.2 C106 22.8 103.2 18.6 102.6 14.4 C102 11 100.4 8 100.6 4.4 Z';

function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.round(Math.max(0, Math.min(255, c + (k < 0 ? c * k : (255 - c) * k))));
  return `#${[n >> 16, (n >> 8) & 255, n & 255].map(f).map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

if (typeof module !== 'undefined') module.exports = { HORSES, SILKS, COATS, MOTIFS, DRAWN_FACES, HORSE_NAMES };
