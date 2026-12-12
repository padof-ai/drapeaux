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

// Motif de la casaque (et du casque) : uni, rayures, pois ou multicolore
function motifDef(id, look, size) {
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
const paint = (id, look) => (look.motif === 'unie' || !MOTIFS.includes(look.motif) ? look.c1 : `url(#${id})`);

// Casque de jockey posé sur la tête : fit = [centre, haut du crâne, bas du casque, demi-largeur], en unités du visage
function capSvg(fit, fill, c2) {
  const [cx, top, by, hw] = fit || GENERIC_FIT;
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
  return `${back}<circle cx="9" cy="72" r="10" fill="${skin}"/><circle cx="91" cy="72" r="10" fill="${skin}"/><ellipse cx="50" cy="70" rx="41" ry="55" fill="${skin}"/>${top}`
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
  return `<svg class="face-svg" viewBox="-16 -18 132 148" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs>${cap ? motifDef(id, L, 16) : ''}</defs>${faceInner(L, f, { cap, mood, seed, capFill: paint(id, L), c2: L.c2 })}</svg>`;
}

/* Cheval et jockey vus de profil, tournés vers la droite.
   pose 'course' : à cheval, les jambes sont des groupes animés (galop, saut) depuis la feuille de style ;
   pose 'debout' : le jockey debout sur le dos de son cheval (paddock, podium, téléphone). */
function horseSvg(look, { rider = true, pose = 'course', face = null, seed = '', mood = 'deux' } = {}) {
  const L = look || { coat: COATS[0].id, c1: '#e5232b', c2: '#ffffff', motif: 'unie' };
  const coat = COATS.find((c) => c.id === L.coat) || COATS[0];
  const dark = shade(coat.id, -0.28);
  const uid = ++svgUid;
  const body = `b${uid}`;
  const capId = `c${uid}`;
  const silk = paint(body, L);
  const leg = (cls, x, y, d, color) => `<g class="leg ${cls}" style="transform-origin:${x}px ${y}px"><path d="${d}" fill="none" stroke="${color}" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/><path d="${hoof(d)}" stroke="#1a1410" stroke-width="7" stroke-linecap="round"/></g>`;
  const front = 'M92 50 L95 70 L93 87';
  const back = 'M44 50 L38 68 L44 87';
  const standing = pose === 'debout';
  const head = (x, chin, w) => {
    const h = w * 1.42;
    return `<svg class="jface" x="${x - w / 2}" y="${chin - h}" width="${w}" height="${h}" viewBox="0 -14 100 142" overflow="visible">${faceInner(L, face, { cap: true, mood: standing ? (mood === 'triste' ? 'triste' : 'joie') : mood, seed, capFill: paint(capId, L), c2: L.c2 })}</svg>`;
  };
  let jockey = '';
  if (rider && !standing) {
    jockey = `
  <g class="jockey">
    <path d="M73 27 L80 37 L86 40" fill="none" stroke="#f4f1ea" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M84 39 L90 41" stroke="#1a1410" stroke-width="6.5" stroke-linecap="round"/>
    <ellipse cx="78" cy="19" rx="11.5" ry="7.5" transform="rotate(-22 78 19)" fill="${silk}" stroke="rgba(0,0,0,.3)" stroke-width=".6"/>
    <path d="M83 18 L99 23" stroke="${silk}" stroke-width="5.5" stroke-linecap="round"/>
    <circle cx="100" cy="24" r="2.8" fill="#fff"/>
    <path d="M100 24 L122 27" stroke="#1a1410" stroke-width="1" opacity=".7"/>
    ${head(90, 15.5, 37)}
  </g>`;
  } else if (rider) {
    jockey = `
  <g class="jockey">
    <rect x="55.5" y="9" width="5" height="18" rx="2" fill="#f4f1ea"/><rect x="63" y="9" width="5" height="18" rx="2" fill="#f4f1ea"/>
    <rect x="55" y="22" width="6" height="11" rx="2" fill="#1a1410"/><rect x="62.5" y="22" width="6" height="11" rx="2" fill="#1a1410"/>
    <path d="M56 -6 L45 -22" stroke="${silk}" stroke-width="5" stroke-linecap="round"/><circle cx="44.5" cy="-23" r="3" fill="#fff"/>
    <path d="M67.5 -6 L75 4 L69 10" stroke="${silk}" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="53.5" y="-10" width="16.5" height="24" rx="6" fill="${silk}" stroke="rgba(0,0,0,.3)" stroke-width=".6"/>
    ${head(61.8, -7, 36)}
  </g>`;
  }
  // Le cadre englobe la tête et la place du jockey qui tombe : rien n'est coupé, même sans débordement
  const vb = standing ? '0 -60 140 156' : '-15 -44 170 140';
  return `<svg class="horse-svg ${standing ? 'standing' : ''}" viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>${motifDef(body, L, 4)}${motifDef(capId, L, 16)}</defs>
  ${leg('far front', 92, 50, front, dark)}
  ${leg('far back', 44, 50, back, dark)}
  <path d="M38 42 C26 42 18 54 15 70 C23 61 30 55 38 51 Z" fill="${coat.mane}"/>
  <path d="M34 44 C34 32 50 28 66 29 C80 30 92 30 96 38 C99 46 93 55 80 56 C64 58 46 58 38 54 C34 52 34 48 34 44 Z" fill="${coat.id}"/>
  <path d="M86 36 C90 25 96 15 104 9 L113 14 C108 22 103 33 99 46 Z" fill="${coat.id}"/>
  <path d="M103 7 C110 3 117 6 120 12 L128 25 C130 30 126 33 121 31 L112 24 C107 20 103 14 103 7 Z" fill="${coat.id}"/>
  <path d="M106 8 L108 0 L111.5 7 Z" fill="${coat.id}"/>
  <path d="M103 8 C96 14 91 23 87 34" fill="none" stroke="${coat.mane}" stroke-width="5.5" stroke-linecap="round"/>
  <circle cx="114" cy="13" r="1.5" fill="#120c08"/>
  <path d="M40 40 C52 34 70 33 86 37" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".18"/>
  <rect x="53" y="32" width="17" height="13" rx="2" fill="#fff" stroke="rgba(0,0,0,.2)" stroke-width=".5"/>
  <rect x="53" y="32" width="17" height="3.4" rx="1.5" fill="${silk}"/>
  ${leg('near front', 90, 50, front, coat.id)}
  ${leg('near back', 46, 50, back, coat.id)}
  ${jockey}
</svg>`;
}

// Le bas de la jambe : le sabot
function hoof(d) {
  const pts = d.match(/-?\d+(\.\d+)?/g).map(Number);
  const [x, y] = pts.slice(-2);
  return `M${x - 1} ${y + 1.5} L${x + 2} ${y + 1.5}`;
}

function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.round(Math.max(0, Math.min(255, c + (k < 0 ? c * k : (255 - c) * k))));
  return `#${[n >> 16, (n >> 8) & 255, n & 255].map(f).map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

if (typeof module !== 'undefined') module.exports = { HORSES, SILKS, COATS, MOTIFS, DRAWN_FACES, HORSE_NAMES };
