'use strict';
/* Silhouettes de pays, dessinées à partir de la carte du monde « world-atlas » (Natural Earth, 1:50 000 000).
   Chaque pays est centré sur lui-même (projection azimutale équivalente), sans ses territoires lointains :
   la France sans la Guyane, les États-Unis sans l'Alaska ni Hawaï… */
const fs = require('fs');

const W = 400;
const H = 300;
const PAD = 26;
const GAP = (5 * Math.PI) / 180; // au-delà de ~550 km du reste du pays, une île n'est pas dessinée
const RAD = Math.PI / 180;

let features = new Map();
try {
  const topo = JSON.parse(fs.readFileSync(require.resolve('world-atlas/countries-50m.json'), 'utf8'));
  features = decode(topo);
} catch (e) {
  console.warn(`Formes de pays indisponibles : ${e.message}`);
}

/* ---------- Lecture du format TopoJSON ---------- */
function decode(topo) {
  const t = topo.transform;
  const arcs = topo.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    return arc.map((p) => {
      if (!t) return [p[0], p[1]];
      x += p[0];
      y += p[1];
      return [x * t.scale[0] + t.translate[0], y * t.scale[1] + t.translate[1]];
    });
  });
  const ring = (ids) => {
    const pts = [];
    ids.forEach((i, k) => {
      const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i];
      pts.push(...(k ? a.slice(1) : a));
    });
    return pts;
  };
  const out = new Map();
  const object = topo.objects.countries || Object.values(topo.objects)[0];
  for (const g of object.geometries) {
    if (g.id === undefined || !g.arcs) continue;
    const polys = g.type === 'Polygon' ? [g.arcs] : g.type === 'MultiPolygon' ? g.arcs : [];
    // Plusieurs territoires peuvent porter le même code de pays (l'Australie et ses îlots Ashmore et Cartier, par exemple) :
    // on les réunit, au lieu de garder seulement le dernier lu (qui remplaçait alors tout le pays par un îlot)
    const key = String(Number(g.id));
    out.set(key, (out.get(key) || []).concat(polys.map((p) => p.map(ring))));
  }
  return out;
}

/* ---------- Géométrie sur la sphère ---------- */
const vec = ([lon, lat]) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
function unit(v) {
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
}
const toLonLat = (v) => [Math.atan2(v[1], v[0]) / RAD, Math.asin(Math.max(-1, Math.min(1, v[2]))) / RAD];

// Projection azimutale équivalente de Lambert centrée sur (lon0, lat0)
function projector([lon0, lat0]) {
  const l0 = lon0 * RAD;
  const p0 = lat0 * RAD;
  return ([lon, lat]) => {
    const l = lon * RAD - l0;
    const p = lat * RAD;
    const k = Math.sqrt(2 / (1 + Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(l)));
    return [k * Math.cos(p) * Math.sin(l), -k * (Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(l))];
  };
}
function planarArea(pts) {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]);
  return Math.abs(a / 2);
}

// Deux morceaux sont proches si au moins deux de leurs points sont à moins de GAP l'un de l'autre
const COS_GAP = Math.cos(GAP);
function close(a, b) {
  if (angle(a.c, b.c) - a.r - b.r >= GAP) return false;
  for (const u of a.vs) {
    if (angle(u, b.c) - b.r >= GAP) continue;
    for (const v of b.vs) if (u[0] * v[0] + u[1] * v[1] + u[2] * v[2] > COS_GAP) return true;
  }
  return false;
}

// Garde l'île principale et tout ce qui s'y rattache de proche en proche
function mainland(polys) {
  const info = polys.map((rings) => {
    const vs = rings[0].map(vec);
    const c = unit(vs.reduce((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]));
    const project = projector(toLonLat(c));
    return { rings, vs, c, r: Math.max(...vs.map((v) => angle(v, c))), area: planarArea(rings[0].map(project)) };
  }).sort((a, b) => b.area - a.area);
  const kept = [info[0]];
  const rest = new Set(info.slice(1));
  let grew = true;
  while (grew) {
    grew = false;
    for (const p of rest) {
      if (kept.some((k) => close(p, k))) {
        kept.push(p);
        rest.delete(p);
        grew = true;
      }
    }
  }
  return kept;
}

const cache = new Map();
function shapeSvg(isoNum) {
  const key = String(Number(isoNum));
  if (cache.has(key)) return cache.get(key);
  const polys = features.get(key);
  if (!polys || !polys.length) return null;
  const kept = mainland(polys);
  const center = unit(kept.reduce((s, p) => s.map((x, i) => x + p.c[i] * p.area), [0, 0, 0]));
  const project = projector(toLonLat(center));
  const rings = kept.flatMap((p) => p.rings.map((r) => r.map(project)));
  const xs = rings.flat().map((p) => p[0]);
  const ys = rings.flat().map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const s = Math.min((W - 2 * PAD) / (x1 - x0 || 1), (H - 2 * PAD) / (y1 - y0 || 1));
  const ox = (W - (x1 - x0) * s) / 2;
  const oy = (H - (y1 - y0) * s) / 2;
  let d = '';
  for (const r of rings) {
    let last = null;
    let part = '';
    let n = 0;
    for (const [x, y] of r) {
      const px = Math.round(((x - x0) * s + ox) * 10) / 10;
      const py = Math.round(((y - y0) * s + oy) * 10) / 10;
      if (last && Math.abs(px - last[0]) + Math.abs(py - last[1]) < 0.6) continue;
      part += `${n ? 'L' : 'M'}${px} ${py}`;
      last = [px, py];
      n++;
    }
    // Une île plus petite qu'un point est tout de même marquée d'un petit rond
    if (n < 3 && last) part = `M${last[0] - 1.6} ${last[1]}a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0`;
    d += part + 'Z';
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">
<defs><radialGradient id="sea" cx=".5" cy=".42" r=".75"><stop offset="0" stop-color="#e6efff"/><stop offset="1" stop-color="#a9c0f0"/></radialGradient>
<linearGradient id="land" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd979"/><stop offset="1" stop-color="#e0a237"/></linearGradient>
<pattern id="grid" width="25" height="25" patternUnits="userSpaceOnUse"><path d="M25 0H0V25" fill="none" stroke="#7f98d6" stroke-opacity=".35"/></pattern></defs>
<rect width="${W}" height="${H}" fill="url(#sea)"/><rect width="${W}" height="${H}" fill="url(#grid)"/>
<path d="${d}" transform="translate(2.5 3.5)" fill="#0a0c62" fill-opacity=".22" fill-rule="evenodd"/>
<path d="${d}" fill="url(#land)" stroke="#7a4f0c" stroke-width="1.4" stroke-linejoin="round" fill-rule="evenodd"/>
</svg>`;
  cache.set(key, svg);
  return svg;
}

// Prépare toutes les formes en arrière-plan après le démarrage, pour qu'aucune question n'attende
function warmUp(isoNums) {
  const list = [...isoNums];
  (function step() {
    const n = list.shift();
    if (n === undefined) return;
    shapeSvg(n);
    setImmediate(step);
  })();
}

module.exports = { shapeSvg, warmUp, hasShape: (isoNum) => features.has(String(Number(isoNum))) };
