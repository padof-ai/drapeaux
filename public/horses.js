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

/* Cheval et jockey vus de profil, tournés vers la droite.
   Les jambes sont des groupes animés (galop, saut) depuis la feuille de style. */
function horseSvg(h, { rider = true } = {}) {
  const dark = shade(h.coat, -0.28);
  const leg = (cls, x, y, d, color) => `<g class="leg ${cls}" style="transform-origin:${x}px ${y}px"><path d="${d}" fill="none" stroke="${color}" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/><path d="${hoof(d)}" stroke="#1a1410" stroke-width="7" stroke-linecap="round"/></g>`;
  const front = 'M92 50 L95 70 L93 87';
  const back = 'M44 50 L38 68 L44 87';
  const jockey = rider ? `
  <g class="jockey">
    <path d="M70 31 C70 26 80 25 82 30 L80 34 Z" fill="#1a1410"/>
    <path d="M73 27 L80 37 L86 40" fill="none" stroke="#f4f1ea" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M84 39 L90 41" stroke="#1a1410" stroke-width="6.5" stroke-linecap="round"/>
    <ellipse cx="78" cy="19" rx="11" ry="7" transform="rotate(-22 78 19)" fill="${h.silk}"/>
    <path d="M70 21 C74 15 80 12 86 12" fill="none" stroke="${shade(h.silk, -0.25)}" stroke-width="2" stroke-linecap="round" opacity=".6"/>
    <path d="M83 18 L99 23" stroke="${h.silk}" stroke-width="5" stroke-linecap="round"/>
    <circle cx="100" cy="24" r="2.6" fill="#f1c7a0"/>
    <path d="M100 24 L122 27" stroke="#1a1410" stroke-width="1" opacity=".7"/>
    <circle cx="90" cy="9" r="5.4" fill="#f1c7a0"/>
    <path d="M84.4 8.5 A5.8 5.8 0 0 1 95.8 7.6 L99 8.6 L95.4 9.6 Z" fill="${h.cap}"/>
  </g>` : '';
  return `<svg class="horse-svg" viewBox="0 0 140 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  ${leg('far front', 92, 50, front, dark)}
  ${leg('far back', 44, 50, back, dark)}
  <path d="M38 42 C26 42 18 54 15 70 C23 61 30 55 38 51 Z" fill="${h.mane}"/>
  <path d="M34 44 C34 32 50 28 66 29 C80 30 92 30 96 38 C99 46 93 55 80 56 C64 58 46 58 38 54 C34 52 34 48 34 44 Z" fill="${h.coat}"/>
  <path d="M86 36 C90 25 96 15 104 9 L113 14 C108 22 103 33 99 46 Z" fill="${h.coat}"/>
  <path d="M103 7 C110 3 117 6 120 12 L128 25 C130 30 126 33 121 31 L112 24 C107 20 103 14 103 7 Z" fill="${h.coat}"/>
  <path d="M106 8 L108 0 L111.5 7 Z" fill="${h.coat}"/>
  <path d="M103 8 C96 14 91 23 87 34" fill="none" stroke="${h.mane}" stroke-width="5.5" stroke-linecap="round"/>
  <circle cx="114" cy="13" r="1.5" fill="#120c08"/>
  <path d="M40 40 C52 34 70 33 86 37" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".18"/>
  <rect x="54" y="33" width="15" height="12" rx="2" fill="${h.silk}" opacity=".95"/>
  ${leg('near front', 90, 50, front, h.coat)}
  ${leg('near back', 46, 50, back, h.coat)}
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

if (typeof module !== 'undefined') module.exports = { HORSES };
