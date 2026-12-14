"""Le cheval qui s'arrête pour brouter, calé sur stopAndGraze : le son part quand le cheval commence à ralentir.
  0 → 1,2 s : les foulées ralentissent et s'adoucissent (mêmes sabots que le galop choisi) ;
  ~0,9 s : il pile (« ho ! ») : les antérieurs glissent un peu, il souffle ;
  ~1,8 s : la tête est dans l'herbe ; il broute : toutes les 1,6 s il arrache une touffe (comme l'animation « tug »),
           et mâche entre deux (une mâchée toutes les 0,8 s, comme l'animation « chew ») ;
  le son s'éteint doucement vers 6,5 s : le cheval continue de brouter en silence jusqu'à la question suivante."""
import numpy as np
import sys
import galop
from saut import filt, modes, debris, place, outdoor, write, irons, SR
from chute import blow, slide


def footfalls(phase0=0.3, duration=1.8, period=0.46):
    """Les instants des sabots pendant l'arrêt, avec la même courbe que l'animation (la cadence tombe à zéro)."""
    feet = [0.0, 0.11, 0.30, 0.41]
    ts = np.linspace(0, 1, 4000)
    ph = phase0 + (duration / period) * (1 - (1 - ts) ** 2.4) / 2.4
    amp = np.where(ts < 0.45, 1, np.maximum(0, 1 - (np.clip(ts - 0.45, 0, None) / 0.55) ** 1.3))
    out = []
    for off in feet:
        k = np.floor(ph - off)
        for i in np.nonzero(np.diff(k) > 0)[0]:
            if amp[i] > 0.08:
                out.append((ts[i] * duration, amp[i]))
    return sorted(out)


def rip(rng, dur=0.16):
    """Une touffe d'herbe arrachée : des dizaines de brins qui cèdent l'un après l'autre (« crrrrk »)."""
    n = int(dur * SR)
    x = np.zeros(n)
    for c in np.sort(rng.uniform(0, dur * 0.85, 55)):
        i = int(c * SR)
        k = int(rng.uniform(0.0008, 0.0025) * SR)
        if i + k < n:
            x[i:i + k] += rng.standard_normal(k) * np.hanning(k) * rng.uniform(0.3, 1)
    t = np.arange(n) / SR
    tear = filt(rng.standard_normal(n), 'bandpass', [1500, 6000]) * np.sin(np.pi * t / dur) * 0.25
    root = modes(rng, n, [(140, 220, 0.02, 0.3)]) * (t > dur * 0.8)  # la motte qui lâche
    return filt(x, 'bandpass', [1200, 8000]) + tear + root


def chew(rng, dur=0.3):
    """Une mâchée : l'herbe broyée entre les dents, un craquement humide et sourd."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    env = np.sin(np.pi * np.clip(t / (dur * 0.7), 0, 1)) ** 1.5
    grains = rng.standard_normal(n) * (rng.random(n) < 0.08)
    crunch = filt(grains, 'bandpass', [400, 3000]) * 0.8
    wet = filt(rng.standard_normal(n), 'bandpass', [200, 900]) * 0.3
    jaw = modes(rng, n, [(90, 140, 0.03, 0.25)])
    return (crunch + wet + jaw) * env * 1.3


def swish(rng, dur=0.35):
    """La queue qui fouette l'air, contre les mouches."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    return filt(rng.standard_normal(n), 'bandpass', [600, 4000]) * np.sin(np.pi * t / dur) ** 3 * 0.12


def nicker(rng, dur=0.7):
    """Un petit hennissement grave et doux, content (« hu-hu-hu-hu »), naseaux fermés."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f0 = 95 * (1.1 - 0.25 * t / dur)
    ph = np.cumsum(f0) / SR
    src = sum(np.sin(2 * np.pi * h * ph + rng.uniform(0, 6)) * h ** -1.1 for h in range(1, 16))
    pulses = 0.5 + 0.5 * np.sin(2 * np.pi * 9 * t - np.pi / 2)  # les petits coups de gorge
    env = np.clip(t / 0.04, 0, 1) * np.clip((dur - t) / 0.2, 0, 1)
    x = src * pulses ** 1.5 * env
    x = filt(x, 'bandpass', [120, 900]) + 0.3 * filt(x, 'bandpass', [1000, 1800]) + 0.08 * filt(rng.standard_normal(n), 'bandpass', [300, 2500]) * env * pulses
    return x / np.abs(x).max() * 0.5


def graze(seed, extra=False, voice=False):
    rng = np.random.default_rng(seed)
    buf = np.zeros((int(7.2 * SR), 2))
    # l'arrêt : les foulées qui ralentissent
    for at, a in footfalls(rng.uniform(0, 1)):
        place(buf, galop.hoof(rng, 'ferme', 0.4 + 0.75 * a), at, 1.0, rng.uniform(0.4, 0.6))
    # au pas, quelques derniers appuis plus doux, puis il se plante
    for at, f in [(0.95, 0.45), (1.2, 0.35), (1.42, 0.3), (1.6, 0.4)]:
        place(buf, galop.hoof(rng, 'gazon', f), at, 1.0, rng.uniform(0.4, 0.6))
    # il pile : les antérieurs glissent un peu dans l'herbe, il souffle
    place(buf, slide(rng, 0.25) * 0.6, 0.78, 1.0, 0.5)
    place(buf, blow(rng, 0.5) * 0.8, 1.05, 1.0, 0.5)
    # il broute : arrache une touffe toutes les 1,6 s, mâche toutes les 0,8 s
    start = 1.85
    for k in range(3):
        at = start + k * 1.6
        place(buf, rip(rng) * (1 - 0.15 * k), at + 0.55, 1.0, 0.55)
        for c in (0.85, 1.25, 1.65 if k < 2 else None):
            if c is not None:
                place(buf, chew(rng) * (0.9 - 0.12 * k), at + c, 1.0, 0.55)
                if extra and rng.random() < 0.6:
                    place(buf, irons(rng) * 0.6, at + c + 0.05, 1.0, 0.6)  # le mors qui cliquette en mâchant
    if extra:
        place(buf, blow(rng, 0.6) * 0.7, 2.2, 1.0, 0.5)  # un gros soupir content, la tête dans l'herbe
        place(buf, swish(rng), 3.4, 1.0, 0.3)
        place(buf, swish(rng), 5.0, 1.0, 0.3)
    if voice:
        place(buf, nicker(rng), 3.0, 1.0, 0.5)
    buf = outdoor(buf, rng, 0.2)
    # fondu de sortie : le cheval continue de brouter en silence
    n = len(buf)
    t = np.arange(n) / SR
    buf *= np.clip((6.8 - t) / 1.4, 0, 1)[:, None]
    buf = np.tanh(buf / np.abs(buf).max() * 1.3)
    return buf


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else '.'
    write(graze(51), f'{out}/broute-simple.wav')
    write(graze(51, extra=True), f'{out}/broute-mors.wav')
    write(graze(51, extra=True, voice=True), f'{out}/broute-hennissement.wav')
