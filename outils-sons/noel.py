"""Les sons de Noël du Grand Prix (option « Décor de Noël ») :
  - grelots-noel.wav : des grelots de traîneau secoués au rythme du galop, en boucle sans couture de 7,2 s
    (même longueur que galop.wav, joués ensemble) ;
  - depart-noel.wav : la trompette de départ sur l'air de « Jingle Bells » (James Lord Pierpont, 1857, domaine public),
    avec la même trompette et la même acoustique que l'appel habituel."""
import numpy as np
import sys
from scipy.signal import butter, sosfilt
import trompette
from galop import LOOP, write as write_loop

SR = 44100


def bell(rng, base):
    """Un grelot : quelques partiels métalliques qui ne tombent pas juste, et qui s'éteignent vite."""
    n = int(0.35 * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    for ratio, g, tau in [(1, 1, 0.12), (1.47, 0.7, 0.09), (2.09, 0.5, 0.07), (2.76, 0.35, 0.05), (3.6, 0.2, 0.035)]:
        f = base * ratio * rng.uniform(0.99, 1.01)
        x += g * np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) * np.exp(-t / (tau * rng.uniform(0.8, 1.2)))
    return x * np.clip(t / 0.0015, 0, 1)


def shake(rng, force):
    """Une secousse du collier : une quinzaine de grelots qui tintent presque en même temps, et le cliquetis des billes."""
    n = int(0.45 * SR)
    x = np.zeros(n)
    for _ in range(15):
        b = bell(rng, rng.uniform(2300, 3600))
        i = int(rng.uniform(0, 0.035) * SR)
        k = min(len(b), n - i)
        x[i:i + k] += b[:k] * rng.uniform(0.3, 1)
    t = np.arange(n) / SR
    rattle = sosfilt(butter(2, [4000, 11000], 'bandpass', fs=SR, output='sos'), rng.standard_normal(n)) * np.exp(-t / 0.03) * 0.6
    return (x * 0.12 + rattle) * force


def sleigh_bells(seed=7):
    rng = np.random.default_rng(seed)
    L = int(LOOP * SR)
    buf = np.zeros((2 * L, 2))
    strides = 16  # 0,45 s par foulée, comme le galop
    period = LOOP / strides
    for s in range(strides):
        for off, f in [(0.0, 1.0), (0.3, 0.6)]:  # deux secousses par foulée, la première plus forte
            at = s * period + off * period + rng.normal(0, 0.004)
            x = shake(rng, f * rng.uniform(0.85, 1.1))
            i = int(at * SR)
            pan = rng.uniform(0.35, 0.65)
            buf[i:i + len(x), 0] += x * np.cos(pan * np.pi / 2)
            buf[i:i + len(x), 1] += x * np.sin(pan * np.pi / 2)
    loop = buf[:L] + buf[L:]
    loop -= loop.mean(axis=0)
    return loop / np.abs(loop).max() * 0.6


# « Jingle Bells », le refrain : Jingle bells, jingle bells, jingle all the way…
JINGLE = [('E5', .5), ('E5', .5), ('E5', 1), ('E5', .5), ('E5', .5), ('E5', 1),
          ('E5', .5), ('G5', .5), ('C5', .75), ('D5', .25), ('E5', 2),
          ('F5', .5), ('F5', .5), ('F5', .75), ('F5', .25), ('F5', .5), ('E5', .5), ('E5', .5), ('E5', .25), ('E5', .25),
          ('G5', .5), ('G5', .5), ('F5', .5), ('D5', .5), ('C5', 3)]


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else '.'
    write_loop(sleigh_bells(), f'{out}/grelots-noel.wav')
    notes = [(n, d, 0.82, 1.0, 0.3 if i == len(JINGLE) - 1 else 0.0) for i, (n, d) in enumerate(JINGLE)]
    trompette.solo(notes, 0.3, f'{out}/depart-noel.wav')
