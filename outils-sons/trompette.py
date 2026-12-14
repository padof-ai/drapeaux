"""Trompettes de départ du Grand Prix, fabriquées note par note (synthèse additive de cuivre)
puis placées dans l'acoustique d'un hippodrome en plein air. Écrit des .wav ; make.sh les passe en .mp3."""
import numpy as np
from scipy.signal import fftconvolve, butter, sosfilt
import wave, sys

SR = 44100
rng = np.random.default_rng(7)
NOTE = {'C4': 261.63, 'E4': 329.63, 'G4': 392.0, 'A4': 440.0, 'C5': 523.25, 'D5': 587.33, 'E5': 659.26, 'F5': 698.46, 'G5': 783.99, 'A5': 880.0, 'C6': 1046.5}


def brass(f, dur, vel=1.0, detune=0.0, swell=0.0, bright=1.0):
    """Une note de cuivre : attaque « soufflée » qui s'éclaircit, petit glissé vers la note, vibrato sur les notes tenues."""
    rel = 0.09
    n = int((dur + rel) * SR)
    t = np.arange(n) / SR
    # enveloppe : attaque rapide avec un léger excès (le coup de langue), tenue, relâche
    att = 0.03
    env = np.clip(t / att, 0, 1) ** 1.6
    env *= 1 + 0.25 * np.exp(-np.maximum(t - att, 0) / 0.05) * (t >= att)
    env *= 1 - 0.12 * np.clip((t - att) / max(dur, 0.1), 0, 1)  # la tenue faiblit un peu
    env *= 1 + swell * np.clip((t - 0.3) / max(dur - 0.3, 0.1), 0, 1)  # crescendo sur la dernière note
    env *= np.where(t > dur, np.exp(-(t - dur) / (rel / 3)), 1)
    env *= vel
    # hauteur : petit glissé par en dessous à l'attaque, vibrato qui arrive sur les notes longues
    cents = -35 * np.exp(-t / 0.025) + detune
    vib_amt = np.clip((t - 0.35) / 0.4, 0, 1) * (dur > 0.6)
    cents = cents + 9 * vib_amt * np.sin(2 * np.pi * 5.3 * t + rng.uniform(0, 6))
    freq = f * 2 ** (cents / 1200)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    # timbre : plus on souffle fort, plus les harmoniques aiguës sortent (le « cuivré »)
    e = env / max(vel, 1e-3)
    out = np.zeros(n)
    for h in range(1, 28):
        if f * h > 15000:
            break
        width = (1.2 + 7.5 * e ** 1.4 * vel * bright)
        amp = h ** -0.55 * np.exp(-(h - 1) / width)
        out += amp * np.sin(h * phase + rng.uniform(0, 6))
    out *= env
    # le souffle : un peu de bruit à l'attaque
    noise = rng.standard_normal(n) * np.exp(-t / 0.04) * 0.04 * vel
    out += sosfilt(butter(2, [1500, 6000], 'bandpass', fs=SR, output='sos'), noise)
    return out


def body(x):
    """Le pavillon : une bosse vers 1,3 kHz, les aigus extrêmes adoucis."""
    x = x + 0.6 * sosfilt(butter(2, [900, 2000], 'bandpass', fs=SR, output='sos'), x)
    return sosfilt(butter(2, 7500, 'lowpass', fs=SR, output='sos'), x)


def place(notes, beat, start=0.15, detune=0.0, late=0.0, vel=1.0, bright=1.0):
    """notes : [(nom ou None pour un silence, durée en temps, articulation 0→1, nuance)]"""
    total = start + sum(d for _, d, *_ in notes) * beat + 3.0
    out = np.zeros(int(total * SR))
    t = start + late
    for nm, d, *rest in notes:
        art = rest[0] if rest else 0.85
        v = (rest[1] if len(rest) > 1 else 1.0) * vel
        sw = rest[2] if len(rest) > 2 else 0.0
        if nm:
            x = brass(NOTE[nm], d * beat * art, v, detune + rng.normal(0, 2), sw, bright)
            i = int((t + rng.normal(0, 0.004)) * SR)
            out[i:i + len(x)] += x[:len(out) - i]
        t += d * beat
    return out


def hippodrome(x, wet=0.28):
    """Plein air : quelques échos sur les tribunes et une queue de réverbération courte."""
    n = int(1.9 * SR)
    t = np.arange(n) / SR
    ir = rng.standard_normal(n) * np.exp(-t / 0.38)
    ir = sosfilt(butter(1, 3500, 'lowpass', fs=SR, output='sos'), ir)
    ir[: int(0.025 * SR)] = 0
    for d, g in [(0.07, 0.5), (0.13, 0.35), (0.21, 0.25), (0.34, 0.15)]:  # les tribunes
        ir[int(d * SR)] += g * 30
    ir /= np.sqrt(np.sum(ir ** 2))
    rev = fftconvolve(x, ir)[: len(x)]
    return (1 - wet) * x + wet * rev * 1.4


def stereo(l, r):
    return np.stack([l, r], axis=1)


def finish(st, name):
    # couper le silence de la fin, fondu, normaliser
    a = np.abs(st).max(axis=1)
    last = np.nonzero(a > 1e-3 * a.max())[0][-1]
    st = st[: last + int(0.05 * SR)]
    fade = int(0.05 * SR)
    st[-fade:] *= np.linspace(1, 0, fade)[:, None]
    st = st / np.abs(st).max() * 0.89
    with wave.open(name, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((st * 32767).astype('<i2').tobytes())
    print(name, f'{len(st) / SR:.2f} s')


def solo(notes, beat, name):
    x = body(place(notes, beat))
    l, r = hippodrome(x), hippodrome(np.roll(x, 12))
    finish(stereo(l, r), name)


# 1. L'appel de l'hippodrome : la sonnerie classique, sur les notes du clairon (sans pistons)
APPEL = [('G4', .5, .8), ('C5', .5, .8), ('E5', .5, .8), ('G5', 1.5, .9),
         ('E5', 1 / 3, .7, .9), ('E5', 1 / 3, .7, .9), ('E5', 1 / 3, .7, .9), ('G5', 1, .85),
         ('E5', 1 / 3, .7, .9), ('C5', 1 / 3, .7, .9), ('E5', 1 / 3, .7, .9), ('G4', 1, .85),
         ('G4', .5, .8), ('C5', .5, .8), ('E5', .5, .8), ('G5', .5, .8), ('C6', 3, 1, 1.0, .25)]
# 2. La courte : un arpège qui monte, deux appels, la note tenue
COURTE = [('G4', .25, .75), ('C5', .25, .75), ('E5', .25, .75), ('G5', .75, .85),
          ('G5', .25, .6, .9), ('G5', .25, .6, .9), ('C6', 2.4, 1, 1.0, .3)]
# 3. La fanfare à deux trompettes : la mélodie et une seconde voix en dessous, plus festive
HAUT = [('C5', 1 / 3, .75), ('E5', 1 / 3, .75), ('G5', 1 / 3, .75), ('C6', 1, .9),
        ('A5', .5, .8), ('G5', .5, .8), ('E5', .5, .8), ('G5', 1, .85),
        ('F5', 1 / 3, .7), ('F5', 1 / 3, .7), ('F5', 1 / 3, .7), ('A5', .5, .8), ('G5', .5, .8),
        ('E5', .5, .8), ('D5', .5, .8), ('C6', 3, 1, 1.0, .25)]
BAS = [('G4', 1 / 3, .75), ('C5', 1 / 3, .75), ('E5', 1 / 3, .75), ('E5', 1, .9),
       ('F5', .5, .8), ('E5', .5, .8), ('C5', .5, .8), ('E5', 1, .85),
       ('C5', 1 / 3, .7), ('C5', 1 / 3, .7), ('C5', 1 / 3, .7), ('F5', .5, .8), ('E5', .5, .8),
       ('C5', .5, .8), ('G4', .5, .8), ('E5', 3, 1, 1.0, .25)]

if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else '.'
    solo(APPEL, 0.36, f'{out}/depart-appel.wav')
    solo(COURTE, 0.36, f'{out}/depart-courte.wav')
    hi = body(place(HAUT, 0.4, detune=3))
    lo = body(place(BAS, 0.4, detune=-4, late=0.012, vel=0.8))
    # chaque trompette un peu d'un côté
    finish(stereo(hippodrome(0.75 * hi + 0.45 * lo), hippodrome(0.45 * hi + 0.75 * lo)), f'{out}/depart-fanfare.wav')
