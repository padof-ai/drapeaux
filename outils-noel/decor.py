"""Fabrique le bloc « Décor de Noël » de public/style.css à partir des dessins du décor normal :
collines enneigées, neige sur le toit des tribunes, guirlande lumineuse qui clignote, « Joyeux Noël » sur la façade,
sapins décorés, lices entourées de houx et d'ampoules. Usage : python3 outils-noel/decor.py (réécrit le bloc entre les deux repères)."""
import os, re, math, urllib.parse

CSS = os.path.join(os.path.dirname(__file__), '..', 'public', 'style.css')
css = open(CSS).read()


def svg_of(cls):
    i = css.index('.' + cls + ' {')
    m = re.search(r'url\("data:image/svg\+xml,([^"]+)"\)', css[i:i + 80000])
    return urllib.parse.unquote(m.group(1))


def uri(svg):
    return 'url("data:image/svg+xml,' + urllib.parse.quote(svg, safe=" =:/;,'()-.") + '")'


BULBS = ['#ff3b3b', '#ffd23f', '#3ddc84', '#4da3ff', '#ff7ad9']


def bulbs(points, r=2.2, base_dur=1.6):
    """Des ampoules de couleur, en deux groupes qui clignotent en alternance."""
    groups = ['', '']
    for k, (x, y) in enumerate(points):
        c = BULBS[k % len(BULBS)]
        groups[k % 2] += f'<circle cx="{x:.1f}" cy="{y + 1.2:.1f}" r="{r * 1.9:.1f}" fill="{c}" opacity=".28"/><circle cx="{x:.1f}" cy="{y + 1.2:.1f}" r="{r:.1f}" fill="{c}"/><rect x="{x - r * 0.45:.1f}" y="{y - r * 0.9:.1f}" width="{r * 0.9:.1f}" height="{r * 0.8:.1f}" fill="#2b3a2b"/>'
    return ''.join(f'<g>{g}<animate attributeName="opacity" values="1;.35;1" dur="{base_dur}s" begin="{i * base_dur / 2}s" repeatCount="indefinite"/></g>' for i, g in enumerate(groups))


def wire(x0, x1, y, sag, n):
    """Un fil qui pend entre deux points, et n positions d'ampoules le long."""
    pts = [(x0 + (x1 - x0) * t, y + sag * 4 * t * (1 - t)) for t in [(i + 0.5) / n for i in range(n)]]
    path = f'<path d="M{x0} {y} Q{(x0 + x1) / 2} {y + 2 * sag} {x1} {y}" fill="none" stroke="#2b3a2b" stroke-width=".8"/>'
    return path, pts


def fir(x, base, h, seed):
    """Un sapin enneigé, avec ses boules et son étoile."""
    w = h * 0.62
    tiers = ''
    for k, f in enumerate([0.0, 0.3, 0.55]):
        top = base - h + h * f * 0.9
        bot = base - h * (0.62 - f * 0.9) * (1 if k < 2 else 0) if k < 2 else base
        bot = base - (2 - k) * h * 0.22
        ww = w * (0.55 + k * 0.22)
        tiers += f'<path d="M{x} {top:.1f} L{x - ww / 2:.1f} {bot:.1f} Q{x} {bot + 3:.1f} {x + ww / 2:.1f} {bot:.1f} Z" fill="{["#1f6e35", "#1b6330", "#175a2b"][k]}"/>'
        tiers += f'<path d="M{x - ww / 2:.1f} {bot:.1f} Q{x} {bot + 3:.1f} {x + ww / 2:.1f} {bot:.1f} Q{x} {bot + 0.6:.1f} {x - ww / 2:.1f} {bot:.1f}Z" fill="#fff" opacity=".9"/>'
    balls = ''.join(f'<circle cx="{x + dx:.1f}" cy="{base - h * fy:.1f}" r="1.5" fill="{c}"/>' for dx, fy, c in [(-4, 0.25, '#e23a3a'), (5, 0.3, '#f2c14e'), (-2, 0.55, '#4da3ff'), (3, 0.6, '#e23a3a'), (0, 0.4, '#fff')])
    trunk = f'<rect x="{x - 2:.1f}" y="{base - 2:.1f}" width="4" height="5" fill="#5a3a1e"/>'
    star = f'<path d="M{x} {base - h - 4:.1f} l1.3 2.8 3 .3 -2.3 2 .7 3 -2.7 -1.6 -2.7 1.6 .7 -3 -2.3 -2 3 -.3z" fill="#ffd23f"/>'
    return trunk + tiers + balls + star


# Les collines enneigées
hills = svg_of('sc-hills').replace('#7fae8a', '#eef4f9').replace('#6a9c77', '#dde7f0')
hills = hills.replace('</svg>', ''.join(f'<ellipse cx="{x}" cy="{y}" rx="6" ry="2.4" fill="#fff" opacity=".9"/>' for x, y in [(291, 55), (447, 58), (598, 53), (739, 52), (105, 56), (190, 54)]) + '</svg>')

# Les tribunes : neige sur le toit, guirlande, « Joyeux Noël », sapins à la place des massifs
st = svg_of('sc-stands')
poles = [8, 109, 211, 313, 415, 517]
garland = ''
pts_all = []
for a, b in zip(poles, poles[1:]):
    path, pts = wire(a, b, 43, 6, 9)
    garland += path
    pts_all += pts
snow_roof = '<path d="M-6 31 C-2 25 6 26 12 27 C30 23 52 26 70 26 C100 22 130 27 160 25 C200 22 240 27 280 25 C320 22 360 27 400 25 C440 22 480 27 510 25 C518 25 524 27 528 31 Z" fill="#fbfdff"/>'
banner = '<text x="260" y="40.2" text-anchor="middle" font-family="Georgia, serif" font-size="8.6" font-weight="700" fill="#ffd23f" letter-spacing="2">JOYEUX NOËL</text>'
firs = '<rect x="522" y="60" width="118" height="40" fill="none"/>' + fir(536, 97, 34, 1) + fir(566, 95, 44, 2) + fir(598, 97, 36, 3) + fir(624, 98, 28, 4)
st = st.replace('</svg>', snow_roof + banner + garland + bulbs(pts_all, 1.7) + firs + '</svg>')

# La lice derrière les pistes : une guirlande de houx et de petites boules
rail = svg_of('sc-rail')
holly = '<path d="M0 64 Q15 58 30 64 T60 64 T90 64 T120 64" fill="none" stroke="#1f7a34" stroke-width="3.4" stroke-linecap="round"/><path d="M0 64 Q15 58 30 64 T60 64 T90 64 T120 64" fill="none" stroke="#3fa64b" stroke-width="1.2" stroke-dasharray="2 3"/>'
holly += ''.join(f'<circle cx="{x}" cy="{y}" r="2" fill="{c}"/>' for x, y, c in [(15, 61.4, '#d1162e'), (45, 66.6, '#f2c14e'), (75, 61.4, '#d1162e'), (105, 66.6, '#f2c14e')])
rail = rail.replace('</svg>', holly + '<rect x="7" y="55" width="8" height="4" rx="2" fill="#fbfdff"/></svg>')

# La lice du premier plan : un fil d'ampoules qui clignote, de la neige au pied
front = svg_of('frontrail')
path, pts = wire(0, 220, 19, 5, 10)
front = front.replace('fill="#2f7d40"/>', 'fill="#2f7d40"/>' + path + bulbs(pts, 2.6, 1.3) + '<path d="M0 60 C20 52 40 56 60 54 C90 51 120 57 150 54 C180 52 200 56 220 54 L220 60 Z" fill="#fbfdff"/>')

# Les sapins enneigés du jeu « Qui veut gagner des millions »
def silhouette(x, h, c):
    w = h * 0.6
    out = ''
    for k in range(3):
        top = 160 - h + k * h * 0.24
        bot = 160 - h * 0.08 - (2 - k) * h * 0.25
        ww = w * (0.5 + k * 0.25)
        out += f'<path d="M{x} {top:.0f} L{x - ww / 2:.0f} {bot:.0f} L{x + ww / 2:.0f} {bot:.0f} Z" fill="{c}"/><path d="M{x} {top:.0f} L{x - ww * 0.18:.0f} {top + h * 0.12:.0f} L{x + ww * 0.12:.0f} {top + h * 0.1:.0f} Z" fill="#eaf2ff" opacity=".85"/>'
    return out
FIRS = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="160" viewBox="0 0 640 160">' + ''.join(silhouette(x, h, c) for x, h, c in [(40, 90, '#16325a'), (110, 130, '#0f2748'), (170, 80, '#1a3a66'), (260, 110, '#13305a'), (330, 70, '#1a3a66'), (420, 140, '#0f2748'), (500, 95, '#16325a'), (580, 120, '#13305a')]) + '<path d="M0 150 C80 140 160 152 240 146 C340 138 420 152 520 144 C580 140 620 146 640 150 L640 160 L0 160 Z" fill="#eaf2ff"/></svg>'

block = f"""/* ================= Décor de Noël (option des Paramètres, classe « noel » sur la page) ================= */
/* Fabriqué par outils-noel/decor.py : collines enneigées, tribunes illuminées avec « Joyeux Noël » et sapins,
   lices entourées de houx et d'ampoules, neige sur la piste ; et la neige qui tombe sur tout l'écran. */
body.noel .scenery {{ background: linear-gradient(#9db8d3, #dce7f2 70%, #eef3f9); }}
body.noel .sc-hills {{ background-image: {uri(hills)}; }}
body.noel .sc-stands {{ background-image: {uri(st)}; }}
body.noel .sc-rail {{ background-image: {uri(rail)}; }}
body.noel .frontrail {{ background-image: {uri(front)}; }}
/* La piste saupoudrée de neige : des plaques blanches attachées au parcours */
body.noel .lanes.fixed .world::after {{
  background: radial-gradient(ellipse 16px 3.5px at 12% 74%, rgba(255, 255, 255, .55) 60%, transparent), radial-gradient(ellipse 7px 2px at 38% 40%, rgba(255, 255, 255, .4) 60%, transparent), radial-gradient(ellipse 11px 2.6px at 57% 90%, rgba(255, 255, 255, .5) 60%, transparent), radial-gradient(ellipse 5px 1.6px at 81% 58%, rgba(255, 255, 255, .45) 60%, transparent), radial-gradient(ellipse 9px 2.2px at 93% 20%, rgba(255, 255, 255, .35) 60%, transparent);
  background-size: calc(var(--S) / 1.7) 100%; }}
body.noel .lane {{ box-shadow: inset 0 4px 10px rgba(255, 255, 255, .35); }}
/* La neige qui tombe sur tout l'écran (les deux jeux, PC et téléphones), sous les fenêtres des Paramètres et du QR code */
body.noel::before, body.noel::after {{ content: ""; position: fixed; inset: -260px 0 0; z-index: 30; pointer-events: none; }}
body.noel::before {{ background-image: radial-gradient(2.4px 2.4px at 20px 30px, #fff 50%, transparent 55%), radial-gradient(1.8px 1.8px at 90px 130px, rgba(255, 255, 255, .9) 50%, transparent 55%), radial-gradient(2.8px 2.8px at 160px 70px, #fff 50%, transparent 55%), radial-gradient(1.6px 1.6px at 210px 190px, rgba(255, 255, 255, .85) 50%, transparent 55%), radial-gradient(2.2px 2.2px at 120px 220px, #fff 50%, transparent 55%);
  background-size: 260px 260px; opacity: .8; }}
body.noel::after {{ background-image: radial-gradient(3.6px 3.6px at 60px 80px, rgba(255, 255, 255, .95) 50%, transparent 55%), radial-gradient(3px 3px at 300px 260px, rgba(255, 255, 255, .85) 50%, transparent 55%), radial-gradient(4px 4px at 200px 380px, #fff 50%, transparent 55%);
  background-size: 420px 420px; opacity: .7; filter: blur(.4px); }}
@media (prefers-reduced-motion: no-preference) {{
  body.noel::before {{ animation: noel-snow-a 14s linear infinite; }}
  body.noel::after {{ animation: noel-snow-b 22s linear infinite; }}
}}
@keyframes noel-snow-a {{ to {{ transform: translateY(260px); background-position: 40px 0; }} }}
@keyframes noel-snow-b {{ to {{ transform: translateY(420px); background-position: -60px 0; }} }}
/* Une guirlande lumineuse sous la barre du haut, et un sapin devant le nom du jeu */
body.noel .topbar::before, body.noel .topbar::after {{ content: ""; position: absolute; left: 0; right: 0; bottom: -9px; height: 14px; pointer-events: none; z-index: 3; }}
body.noel .topbar::before {{ background: radial-gradient(circle at 16px 8px, #ff3b3b 3.4px, rgba(255, 59, 59, .35) 5px, transparent 7px), radial-gradient(circle at 64px 8px, #3ddc84 3.4px, rgba(61, 220, 132, .35) 5px, transparent 7px), linear-gradient(transparent 3px, #1e2b1e 3px 4.2px, transparent 4.2px);
  background-size: 96px 14px; }}
body.noel .topbar::after {{ background: radial-gradient(circle at 40px 8px, #ffd23f 3.4px, rgba(255, 210, 63, .35) 5px, transparent 7px), radial-gradient(circle at 88px 8px, #4da3ff 3.4px, rgba(77, 163, 255, .35) 5px, transparent 7px);
  background-size: 96px 14px; }}
@media (prefers-reduced-motion: no-preference) {{
  body.noel .topbar::before {{ animation: noel-blink 1.6s ease-in-out infinite; }}
  body.noel .topbar::after {{ animation: noel-blink 1.6s ease-in-out -.8s infinite; }}
}}
@keyframes noel-blink {{ 50% {{ opacity: .3; }} }}
body.noel .brand::before {{ content: "🎄 "; }}
/* La piste vue de dessus, enneigée : haies en rouge, texte en vert sapin */
body.noel .h-hurdle {{ stroke: #c8102e; }}
body.noel .h-label {{ fill: rgba(20, 80, 45, .85); }}
/* « Qui veut gagner des millions » : une rangée de sapins enneigés au bas de l'écran, derrière le jeu */
body.noel:not(.course) main::before {{ content: ""; position: fixed; left: 0; right: 0; bottom: 0; height: min(40vh, 20rem); z-index: -1; pointer-events: none;
  background: {uri(FIRS)} repeat-x left bottom / auto 100%; opacity: .8; }}
"""
start = css.find('/* ================= Décor de Noël')
end_mark = '/* ================= Fin du décor de Noël ================= */\n'
if start >= 0:
    css = css[:start] + css[css.index(end_mark) + len(end_mark):]
css = css.rstrip() + '\n\n' + block + end_mark
open(CSS, 'w').write(css)
print('décor de Noël :', len(block) // 1024, 'Ko')
