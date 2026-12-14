"""Le saut de haie, deuxième essai : plus proche d'un vrai enregistrement de steeple.
Ce qui faisait « synthétique » : des coups au son de grosse caisse (une note qui descend) et le souffle de l'air (on ne l'entend pas en vrai).
Ici :
  - les sabots sont des impacts sans note : plusieurs résonances graves amorties (le sol, le poitrail du cheval),
    un craquement de gazon arraché, puis une pluie de terre et de touffes qui retombe ;
  - le vol est presque silencieux ; ce qu'on entend, c'est le cheval qui traverse le haut de la haie (branches sèches balayées,
    avec plein de petites cassures), et le cuir de la selle qui grince quand le jockey se couche ;
  - la réception est lourde (on sent le poids du cheval dans les graves), le cheval lâche un grognement d'effort,
    les étriers tintent, puis la foulée repart.
Le son part au moment où le saut commence (comme jumpAnimation) : appel vers 0,10 s, haie vers 0,30 s, réception vers 0,52 s."""
import numpy as np
from scipy.signal import fftconvolve, butter, sosfilt
import wave, sys

SR = 44100


def filt(x, kind, f, order=2):
    return sosfilt(butter(order, f, kind, fs=SR, output='sos'), x)


def modes(rng, n, spec):
    """Des résonances amorties (fréquence min/max, amortissement, force), excitées par un choc : un impact sans note précise."""
    t = np.arange(n) / SR
    x = np.zeros(n)
    for lo, hi, tau, g in spec:
        for _ in range(3):
            f = rng.uniform(lo, hi)
            x += g / 3 * np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) * np.exp(-t / (tau * rng.uniform(0.7, 1.3)))
    return x


def debris(rng, n, start, dur, density, gain):
    """Une pluie de terre et de touffes : des centaines de petits grains qui retombent."""
    x = np.zeros(n)
    count = int(density * dur)
    for c in rng.uniform(start, start + dur, count):
        i = int(c * SR)
        k = int(rng.uniform(0.001, 0.004) * SR)
        if i + k >= n:
            continue
        g = gain * np.exp(-(c - start) / (dur / 2.5)) * rng.uniform(0.2, 1)
        x[i:i + k] += rng.standard_normal(k) * np.hanning(k) * g
    return filt(x, 'bandpass', [600, 6000])


def hoof(rng, force=1.0, heavy=False):
    """Un sabot sur le gazon : choc sourd, gazon qui craque, terre projetée."""
    n = int(0.45 * SR)
    t = np.arange(n) / SR
    knock = filt(rng.standard_normal(n) * np.exp(-t / 0.0025), 'lowpass', 1800) * 0.9  # le choc lui-même, très bref
    body = modes(rng, n, [(48, 75, 0.07 if heavy else 0.045, 1.0), (95, 160, 0.035, 0.55), (230, 420, 0.014, 0.35)])
    crunch = filt(rng.standard_normal(n) * (rng.random(n) < 0.25), 'bandpass', [700, 3500]) * np.exp(-t / 0.02) * 0.5  # gazon arraché
    dirt = debris(rng, n, 0.02, 0.18 if heavy else 0.1, 900 if heavy else 500, 0.25)
    x = knock + body * (1.5 if heavy else 1.0) + crunch + dirt
    return x * force


def brush_fence(rng, dur=0.32):
    """Le cheval traverse le haut de la haie : un balayage de branches sèches, très dense, avec des cassures nettes."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    env = np.clip(t / 0.015, 0, 1) * np.exp(-t / 0.075)
    sweep = filt(rng.standard_normal(n), 'bandpass', [900, 9000]) * env * 0.55
    snaps = np.zeros(n)
    for c in np.sort(rng.uniform(0, dur * 0.6, 40)):
        i = int(c * SR)
        k = int(rng.uniform(0.0008, 0.003) * SR)
        if i + k < n:
            snaps[i:i + k] += rng.standard_normal(k) * rng.uniform(0.4, 1.2) * np.exp(-c / 0.08)
    snaps = filt(snaps, 'highpass', 1800)
    thump = modes(rng, n, [(110, 190, 0.03, 0.35)]) * np.clip(t / 0.005, 0, 1)  # les antérieurs qui tapent dans la haie
    return sweep + snaps + thump


def creak(rng, dur=0.18):
    """Le cuir de la selle qui grince : une friction qui vibre vite et irrégulièrement."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    rate = 90 + 60 * np.sin(np.pi * t / dur) + rng.normal(0, 8, n).cumsum() / 50
    pulses = (np.sin(2 * np.pi * np.cumsum(rate) / SR) > 0.92).astype(float)
    x = filt(pulses + 0.2 * rng.standard_normal(n), 'bandpass', [700, 2600])
    return x * np.sin(np.pi * t / dur) ** 2 * 0.25


def grunt(rng, dur=0.22, pitch=75):
    """Le grognement d'effort du cheval à la réception : un souffle bref et voisé, par les naseaux et le poitrail."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f0 = pitch * (1.15 - 0.3 * t / dur) * (1 + 0.03 * rng.standard_normal(n).cumsum() / 200)
    ph = np.cumsum(f0) / SR
    pulse = (np.mod(ph, 1) < 0.08).astype(float)  # vibrations des cordes vocales
    src = pulse * 0.8 + 0.6 * rng.standard_normal(n)
    vt = filt(src, 'bandpass', [180, 520]) * 1.0 + filt(src, 'bandpass', [700, 1300]) * 0.5 + filt(rng.standard_normal(n), 'bandpass', [1800, 3500]) * 0.25
    env = np.clip(t / 0.018, 0, 1) * np.exp(-t / (dur / 3))
    return vt * env * 0.5


def irons(rng):
    """Les étriers et les boucles qui tintent à la réception."""
    n = int(0.3 * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    for d in [0.0, 0.03, 0.07]:
        i = int(d * SR)
        part = sum(np.sin(2 * np.pi * f * t[: n - i]) * np.exp(-t[: n - i] / rng.uniform(0.04, 0.12)) for f in rng.uniform(2200, 6500, 3))
        x[i:] += part * rng.uniform(0.3, 1)
    return x * 0.025


def place(buf, x, at, gain=1.0, pan=0.5):
    i = int(at * SR)
    seg = x[: len(buf) - i] * gain
    buf[i:i + len(seg), 0] += seg * np.cos(pan * np.pi / 2)
    buf[i:i + len(seg), 1] += seg * np.sin(pan * np.pi / 2)


def outdoor(buf, rng, wet=0.22):
    """L'air de l'hippodrome : quelques réflexions et une traîne courte, un peu différentes à gauche et à droite."""
    n = int(0.8 * SR)
    t = np.arange(n) / SR
    for c in range(2):
        ir = filt(rng.standard_normal(n), 'lowpass', 3000) * np.exp(-t / 0.16) * np.clip(t / 0.01, 0, 1)
        ir /= np.sqrt((ir ** 2).sum())
        buf[:, c] = buf[:, c] + wet * fftconvolve(buf[:, c], ir)[: len(buf)]
    return buf


def jump(seed, fence='steeple', grunt_on=True):
    rng = np.random.default_rng(seed)
    buf = np.zeros((int(1.5 * SR), 2))
    # l'appel : les deux postérieurs plantés ensemble, le gazon qui part
    place(buf, hoof(rng, 0.9), 0.085, 1.0, 0.45)
    place(buf, hoof(rng, 0.8), 0.105, 1.0, 0.55)
    place(buf, creak(rng), 0.16, 1.0, 0.5)
    # la haie
    if fence == 'steeple':
        place(buf, brush_fence(rng), 0.27, 1.0, 0.5)
    else:  # haie basse : à peine frôlée
        place(buf, brush_fence(rng, 0.2) * 0.35, 0.3, 1.0, 0.5)
    # la réception : antérieur, antérieur (lourds), puis les postérieurs qui reprennent la foulée
    place(buf, hoof(rng, 1.25, heavy=True), 0.52, 1.0, 0.5)
    place(buf, hoof(rng, 1.05, heavy=True), 0.565, 1.0, 0.55)
    if grunt_on:
        place(buf, grunt(rng, pitch=rng.uniform(65, 85)), 0.53, 1.0, 0.5)
    place(buf, irons(rng), 0.535, 1.0, 0.5)
    place(buf, hoof(rng, 0.85), 0.69, 1.0, 0.45)
    place(buf, hoof(rng, 0.75), 0.74, 1.0, 0.55)
    buf = outdoor(buf, rng)
    # un peu de saturation douce, comme un micro au bord de la piste
    buf = np.tanh(buf / np.abs(buf).max() * 1.6)
    return buf


def write(st, name, level=0.85):
    a = np.abs(st).max(axis=1)
    last = np.nonzero(a > 3e-3 * a.max())[0][-1]
    st = st[: last + int(0.03 * SR)]
    fade = int(0.1 * SR)
    st[-fade:] *= np.linspace(1, 0, fade)[:, None]
    st = st - st.mean(axis=0)
    st = st / np.abs(st).max() * level
    with wave.open(name, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((st * 32767).astype('<i2').tobytes())
    print(name, f'{len(st) / SR:.2f} s')


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else '.'
    write(jump(31, 'steeple', True), f'{out}/saut-steeple.wav')
    write(jump(32, 'haie', True), f'{out}/saut-haie-basse.wav')
    write(jump(33, 'steeple', False), f'{out}/saut-sans-souffle.wav')
