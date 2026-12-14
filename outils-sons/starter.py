"""Coup de pistolet du starter, fabriqué couche par couche puis placé sur l'hippodrome.
Couches : la détonation (onde en N très brève), le claquement aigu, le souffle de la poudre, le coup sourd dans les graves ;
puis l'acoustique : réflexions proches, échos sur les tribunes, longue traîne qui roule au loin."""
import numpy as np
from scipy.signal import fftconvolve, butter, sosfilt
import wave, sys

SR = 44100
rng = np.random.default_rng(11)


def bp(x, lo, hi, order=2):
    return sosfilt(butter(order, [lo, hi], 'bandpass', fs=SR, output='sos'), x)


def lp(x, f, order=2):
    return sosfilt(butter(order, f, 'lowpass', fs=SR, output='sos'), x)


def hp(x, f, order=2):
    return sosfilt(butter(order, f, 'highpass', fs=SR, output='sos'), x)


def shot(cap=False):
    """Le coup sec (sans acoustique). cap=True : pistolet à amorce, plus léger et plus claquant."""
    n = int(0.6 * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    # le déclic du chien, juste avant
    k = int(0.004 * SR)
    x[:k] += hp(rng.standard_normal(k), 3000) * np.exp(-np.arange(k) / (0.0006 * SR)) * 0.25
    s = int(0.006 * SR)  # la détonation
    tt = t[s:] - t[s]
    # onde en N : surpression puis dépression, en 1 à 2 ms
    w = 0.0012 if cap else 0.0018
    nwave = np.where(tt < w, 1 - 2 * tt / w, 0.0)
    x[s:] += nwave * (0.8 if cap else 1.0)
    # le claquement aigu
    x[s:] += hp(rng.standard_normal(n - s), 2000) * np.exp(-tt / (0.006 if cap else 0.009)) * (0.9 if cap else 0.7)
    # le souffle de la poudre (médiums)
    x[s:] += bp(rng.standard_normal(n - s), 250, 3500) * np.exp(-tt / (0.018 if cap else 0.032)) * (0.5 if cap else 0.8)
    # le coup sourd dans les graves (absent ou presque pour l'amorce)
    f = 55 + 70 * np.exp(-tt / 0.02)
    thump = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt / 0.045)
    x[s:] += thump * (0.15 if cap else 0.9)
    x = np.tanh(1.5 * x / np.abs(x).max()) / np.tanh(1.5)  # saturé, comme un vrai coup de feu enregistré
    return x


def space(x, tail=1.0, echoes=(), early=0.4, dry=1.0, rev=0.3):
    """L'acoustique : le son direct, des réflexions proches, des échos (délai, force, assourdissement) et une traîne."""
    n = int((tail * 2.5 + 0.8) * SR)
    t = np.arange(n) / SR
    ir = np.zeros(n)
    ir[0] = dry
    for d in rng.uniform(0.004, 0.035, 10):  # le sol et les objets proches
        ir[int(d * SR)] += early * rng.uniform(0.15, 0.4) * rng.choice([-1, 1])
    for d, g, cut in echoes:  # les tribunes, au loin
        burst = np.zeros(int(0.02 * SR)); burst[0] = 1
        burst = lp(burst, cut)  # un écho est une copie du coup, assourdie par la distance
        i = int(d * SR)
        ir[i:i + len(burst)] += g * burst / burst.max() * (cut / 20000)
    diffuse = rng.standard_normal(n) * np.exp(-t / (tail / 6.9 * 2)) * np.clip(t / 0.05, 0, 1)
    diffuse = lp(diffuse, 1800)
    diffuse *= rev / np.sqrt(np.sum(diffuse ** 2))  # énergie de la traîne par rapport au coup direct
    ir += diffuse
    l = fftconvolve(x, ir)
    ir2 = ir.copy(); ir2[1:] = np.roll(diffuse, 9)[1:] + (ir[1:] - diffuse[1:])
    r = fftconvolve(x, ir2)
    return np.stack([l, r], axis=1)


def write(st, name):
    a = np.abs(st).max(axis=1)
    last = np.nonzero(a > 2e-3 * a.max())[0][-1]
    st = st[: last + int(0.05 * SR)]
    fade = int(0.15 * SR)
    st[-fade:] *= np.linspace(1, 0, fade)[:, None] ** 2
    st = st / np.abs(st).max() * 0.89
    with wave.open(name, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((st * 32767).astype('<i2').tobytes())
    print(name, f'{len(st) / SR:.2f} s')


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else '.'
    # 1. Sec et proche : le starter est juste à côté, peu d'écho
    write(space(shot(), tail=0.7, echoes=[(0.21, 0.35, 2500)], early=0.3, rev=0.15), f'{out}/starter-sec.wav')
    # 2. Avec l'écho des tribunes : le coup claque puis revient des tribunes et roule au loin
    write(space(shot(), tail=2.2, echoes=[(0.16, 0.9, 3000), (0.29, 0.7, 2200), (0.47, 0.55, 1600), (0.74, 0.4, 1200)], early=0.45, rev=0.4),
          f'{out}/starter-tribunes.wav')
    # 3. Pistolet à amorce : plus léger et plus claquant, avec un écho moyen
    write(space(shot(cap=True), tail=1.2, echoes=[(0.19, 0.9, 3500), (0.36, 0.6, 2200)], early=0.3, rev=0.35), f'{out}/starter-amorce.wav')
