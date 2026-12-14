"""Le galop du Grand Prix : une boucle sans couture de plusieurs chevaux au galop.
Chaque foulée = quatre posers (postérieur, postérieur, antérieur, antérieur) puis un temps de suspension,
comme l'animation des chevaux. Chaque cheval a sa cadence, sa place (gauche/droite, près/loin) et ses petites irrégularités.
Pour que la boucle n'ait pas de couture, chaque cheval fait un nombre entier de foulées dans la boucle,
et tout ce qui dépasse la fin (traînes, échos) est replié au début."""
import numpy as np
from scipy.signal import fftconvolve, butter, sosfilt
import wave, sys

SR = 44100
LOOP = 7.2  # secondes
FEET = [(0.0, 0.95), (0.11, 0.8), (0.30, 1.0), (0.41, 0.85)]  # instant dans la foulée, force (mêmes décalages que les jambes)


def filt(x, kind, f, order=2):
    return sosfilt(butter(order, f, kind, fs=SR, output='sos'), x)


def hoof(rng, ground='gazon', force=1.0):
    """Un sabot qui frappe le sol : coup sourd, terre/herbe écrasée, mottes qui retombent ; « ferme » ajoute le claquement."""
    n = int(0.16 * SR)
    t = np.arange(n) / SR
    f = rng.uniform(70, 95) * (1 + 0.8 * np.exp(-t / 0.012))
    thud = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / rng.uniform(0.028, 0.04))
    turf = filt(rng.standard_normal(n), 'bandpass', [250, 1600]) * np.exp(-t / 0.018) * 0.55
    clods = filt(rng.standard_normal(n), 'bandpass', [1500, 5000]) * np.exp(-np.maximum(t - 0.03, 0) / 0.025) * (t > 0.03) * 0.08
    x = thud + turf + clods
    if ground == 'ferme':
        click = filt(rng.standard_normal(n), 'highpass', 2200) * np.exp(-t / 0.003) * 0.6
        x = 0.7 * thud + 0.7 * turf + click + clods
    return x * force


def breath(rng):
    """Le souffle du cheval au galop : une expiration par foulée, par les naseaux."""
    n = int(0.22 * SR)
    t = np.arange(n) / SR
    env = np.sin(np.pi * np.clip(t / 0.2, 0, 1)) ** 1.5
    x = filt(rng.standard_normal(n), 'bandpass', [350, 1300]) + 0.5 * filt(rng.standard_normal(n), 'bandpass', [1800, 2600])
    return x * env * 0.22


def jingle(rng):
    """Le mors et les boucles du harnachement : un petit tintement métallique."""
    n = int(0.12 * SR)
    t = np.arange(n) / SR
    x = sum(np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) * np.exp(-t / rng.uniform(0.02, 0.05)) for f in rng.uniform(2800, 7500, 4))
    return x * 0.03


def add(buf, x, at, gain, pan):
    i = int(at * SR) % (len(buf) // 2)
    seg = x * gain
    end = i + len(seg)
    buf_l, buf_r = buf[:, 0], buf[:, 1]
    buf_l[i:end] += seg * np.cos(pan * np.pi / 2)
    buf_r[i:end] += seg * np.sin(pan * np.pi / 2)


def gallop(horses, ground='gazon', breathing=False, tack=False, seed=1):
    rng = np.random.default_rng(seed)
    L = int(LOOP * SR)
    buf = np.zeros((2 * L, 2))  # deux longueurs : la deuxième est repliée sur la première
    for h in range(horses):
        strides = rng.integers(15, 18)  # 15 à 17 foulées dans 7,2 s : 0,42 à 0,48 s par foulée
        period = LOOP / strides
        start = rng.uniform(0, period)
        pan = rng.uniform(0.2, 0.8)
        dist = rng.uniform(0.0, 1.0)  # 0 = tout près, 1 = au fond
        gain = 1.0 - 0.55 * dist
        layer = np.zeros((2 * L, 2))
        for s in range(strides):
            t0 = start + s * period
            accent = 1 + 0.15 * np.sin(2 * np.pi * s / strides * 2 + h)
            for off, force in FEET:
                at = t0 + off * period + rng.normal(0, 0.006)
                add(layer, hoof(rng, ground, force * accent * rng.uniform(0.85, 1.1)), at, gain, pan)
            if breathing:
                add(layer, breath(rng), t0 + 0.5 * period, gain, pan)
            if tack and rng.random() < 0.7:
                add(layer, jingle(rng), t0 + 0.32 * period, gain, pan)
        # plus loin = plus sourd
        cut = 5000 - 3200 * dist
        layer = np.stack([filt(layer[:, c], 'lowpass', cut) for c in range(2)], axis=1)
        buf += layer
    # un peu d'air : réverbération courte de plein air, sans couture (repliée aussi)
    n = int(0.9 * SR)
    t = np.arange(n) / SR
    ir = filt(rng.standard_normal(n), 'lowpass', 2500) * np.exp(-t / 0.18)
    ir /= np.sqrt((ir ** 2).sum())
    wet = np.stack([fftconvolve(buf[:, c], ir)[: 2 * L] for c in range(2)], axis=1)
    buf = buf + 0.35 * wet
    loop = buf[:L] + buf[L:]
    loop -= loop.mean(axis=0)
    # graves propres : pas de bourdonnement sous 40 Hz
    loop = np.stack([filt(loop[:, c], 'highpass', 40) for c in range(2)], axis=1)
    # le filtre a une mémoire : on le refait sur trois tours et on garde celui du milieu pour une boucle parfaite
    tri = np.concatenate([buf[:L] + buf[L:]] * 3)
    tri -= tri.mean(axis=0)
    tri = np.stack([filt(tri[:, c], 'highpass', 40) for c in range(2)], axis=1)
    loop = tri[L:2 * L]
    # même volume moyen pour toutes les versions
    loop = loop / np.sqrt((loop ** 2).mean()) * 0.12
    peak = np.abs(loop).max()
    if peak > 0.95:
        loop = np.tanh(loop / peak * 1.3) / np.tanh(1.3) * 0.95
    return loop


def write(st, name):
    with wave.open(name, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(st, -1, 1) * 32767).astype('<i2').tobytes())
    print(name, f'{len(st) / SR:.2f} s', 'crête', round(float(np.abs(st).max()), 2))


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else '.'
    write(gallop(5, 'gazon', seed=3), f'{out}/galop-peloton.wav')
    write(gallop(2, 'ferme', seed=5), f'{out}/galop-net.wav')
    write(gallop(5, 'gazon', breathing=True, tack=True, seed=3), f'{out}/galop-souffles.wav')
