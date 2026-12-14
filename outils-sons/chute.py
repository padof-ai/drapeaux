"""La chute d'un cheval, calée sur fallAnimation : le son part au choc contre l'obstacle (instant 0).
  0,00 s : les antérieurs accrochent la barre (bois qui claque, branches de la haie), la barre rebondit au sol ;
  0,50 s : le poitrail touche le sol, gros choc sourd et gerbe de terre ; le cheval glisse dans l'herbe ;
  0,85 s : l'arrière-main retombe ; le jockey touche le sol, roule (0,85 → 1,2 s), étriers ;
  1,0 s  : petit rebond ; puis le cheval, sonné, s'ébroue (« brrr »).
Variantes : la foule qui fait « ohhh », un hennissement ; pour les grandes haies, la rivière (plouf) et le mur (briques)."""
import numpy as np
from scipy.signal import fftconvolve
import sys
from saut import filt, modes, debris, hoof, brush_fence, irons, grunt, place, outdoor, write, SR


def wood(rng, force=1.0, n_sec=0.3):
    """La barre en bois frappée : un « toc » creux, plusieurs résonances qui s'éteignent vite."""
    n = int(n_sec * SR)
    t = np.arange(n) / SR
    knock = filt(rng.standard_normal(n) * np.exp(-t / 0.0015), 'bandpass', [500, 5000])
    body = modes(rng, n, [(380, 520, 0.06, 1.0), (900, 1300, 0.03, 0.6), (1900, 2600, 0.015, 0.35)])
    return (knock * 0.8 + body) * force * 0.6


def bar_crash(rng, buf, at):
    """Les antérieurs dans la haie : branches, barre qui claque, tombe et rebondit."""
    place(buf, brush_fence(rng, 0.35), at, 0.9, 0.5)
    place(buf, modes(rng, int(0.2 * SR), [(90, 150, 0.04, 0.8)]), at, 1.0, 0.5)  # les jambes qui tapent
    place(buf, wood(rng, 1.0), at + 0.01, 1.0, 0.55)
    place(buf, wood(rng, 0.7), at + 0.26, 1.0, 0.6)  # la barre touche le sol
    place(buf, wood(rng, 0.35), at + 0.36, 1.0, 0.62)  # et rebondit
    place(buf, wood(rng, 0.15), at + 0.42, 1.0, 0.63)


def body_slam(rng, force=1.0):
    """Le cheval s'écrase sur le poitrail : très grave, lourd, avec une grosse gerbe de terre."""
    n = int(0.7 * SR)
    t = np.arange(n) / SR
    knock = filt(rng.standard_normal(n) * np.exp(-t / 0.004), 'lowpass', 1200)
    body = modes(rng, n, [(32, 50, 0.16, 1.3), (60, 95, 0.09, 0.9), (130, 220, 0.04, 0.5)])
    dirt = debris(rng, n, 0.02, 0.4, 1400, 0.3)
    return (knock + body + dirt) * force


def slide(rng, dur=0.36):
    """La glissade sur le gazon : un frottement qui accroche, de l'herbe arrachée, qui ralentit."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    env = np.clip(t / 0.02, 0, 1) * (1 - t / dur) ** 1.5
    grit = rng.standard_normal(n) * (1 + 3 * (rng.random(n) < 0.03))
    x = filt(grit, 'bandpass', [250, 2800]) * 0.6 + filt(rng.standard_normal(n), 'bandpass', [2800, 7000]) * 0.15
    wobble = 1 + 0.4 * np.sin(2 * np.pi * 9 * t)  # le corps qui accroche et relâche
    return x * env * wobble * 0.5


def rider(rng, buf, land):
    """Le jockey touche le sol, roule, et les étriers tintent."""
    place(buf, modes(rng, int(0.3 * SR), [(70, 120, 0.06, 0.8), (160, 260, 0.03, 0.4)]) + debris(rng, int(0.3 * SR), 0.01, 0.12, 400, 0.15), land, 0.8, 0.65)
    for k, d in enumerate([0.12, 0.22, 0.31]):
        place(buf, modes(rng, int(0.2 * SR), [(90, 150, 0.03, 0.5)]) * (0.6 - 0.15 * k), land + d, 1.0, 0.68)
    place(buf, slide(rng, 0.3) * 0.5, land + 0.08, 1.0, 0.68)
    place(buf, irons(rng) * 1.5, land + 0.02, 1.0, 0.62)


def blow(rng, dur=0.55):
    """Le cheval s'ébroue : il souffle fort en faisant vibrer ses naseaux (« brrrr »)."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    rate = 28 + 6 * np.sin(np.pi * t / dur)
    flutter = 0.5 + 0.5 * np.sin(2 * np.pi * np.cumsum(rate) / SR) ** 2
    env = np.clip(t / 0.04, 0, 1) * np.exp(-t / (dur / 2.5))
    x = filt(rng.standard_normal(n), 'bandpass', [150, 1100]) + 0.3 * filt(rng.standard_normal(n), 'bandpass', [1500, 3500])
    return x * flutter * env * 0.5


def crowd(rng, dur=2.0):
    """La foule des tribunes : « ohhh ! » — une soixantaine de voix sur un « o », qui montent puis retombent."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for _ in range(60):
        f0 = rng.uniform(105, 260) * (1 + 0.02 * np.sin(2 * np.pi * rng.uniform(3, 6) * t + rng.uniform(0, 6)))
        f0 = f0 * (1.06 - 0.14 * np.clip((t - 0.5) / 1.2, 0, 1))  # le « ohhh » qui descend
        ph = np.cumsum(f0) / SR
        src = sum(np.sin(2 * np.pi * h * ph) / h for h in range(1, 14))
        on = rng.uniform(0.0, 0.25)
        env = np.clip((t - on) / rng.uniform(0.12, 0.3), 0, 1) * np.exp(-np.maximum(t - on - 0.45, 0) / rng.uniform(0.35, 0.6))
        out += src * env * rng.uniform(0.5, 1)
    # la voyelle « o » : deux formants
    vow = filt(out, 'bandpass', [350, 600]) + 0.6 * filt(out, 'bandpass', [700, 1000]) + 0.1 * filt(out, 'bandpass', [2300, 2900])
    vow += 0.05 * filt(rng.standard_normal(n), 'bandpass', [400, 3000]) * np.clip(t / 0.2, 0, 1) * np.exp(-t / 1.0)  # le souffle de la foule
    vow = filt(vow, 'lowpass', 2500)  # c'est loin
    return vow / np.abs(vow).max() * 0.55


def whinny(rng, dur=1.15):
    """Un hennissement d'alarme : une note aiguë qui monte, puis redescend en tremblant (« hiiii-hi-hi-hi »)."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    rise = np.clip(t / 0.12, 0, 1)
    fall = np.clip((t - 0.25) / (dur - 0.25), 0, 1)
    f0 = 620 + 480 * rise - 620 * fall ** 1.3
    trem = 12 + 4 * fall
    f0 = f0 * (1 + 0.045 * np.sin(2 * np.pi * np.cumsum(trem) / SR) * np.clip((t - 0.2) / 0.2, 0, 1))
    ph = np.cumsum(f0) / SR
    src = sum(np.sin(2 * np.pi * h * ph + rng.uniform(0, 6)) * h ** -0.9 for h in range(1, 12))
    am = 1 - 0.65 * (0.5 + 0.5 * np.sin(2 * np.pi * np.cumsum(trem) / SR)) * np.clip((t - 0.3) / 0.2, 0, 1)
    env = np.clip(t / 0.05, 0, 1) * np.clip((dur - t) / 0.15, 0, 1)
    x = src * am * env
    x = x + 0.7 * filt(x, 'bandpass', [1800, 3200]) + 0.25 * filt(rng.standard_normal(n), 'bandpass', [1500, 5000]) * env * am
    x = filt(x, 'lowpass', 6000)
    return x / np.abs(x).max() * 0.35


def splash(rng):
    """Le cheval tombe dans la rivière : gros plouf, gerbe d'eau qui retombe en gouttes."""
    n = int(1.4 * SR)
    t = np.arange(n) / SR
    hit = modes(rng, n, [(40, 70, 0.12, 1.0), (90, 160, 0.06, 0.6)])
    sheet = filt(rng.standard_normal(n), 'bandpass', [400, 6000]) * np.clip(t / 0.01, 0, 1) * np.exp(-t / 0.18) * 0.8
    drops = np.zeros(n)
    for c in rng.uniform(0.1, 1.1, 260):  # des centaines de gouttes : chacune un petit « plic » qui monte
        i = int(c * SR)
        k = int(0.012 * SR)
        if i + k >= n:
            continue
        tt = np.arange(k) / SR
        f = rng.uniform(900, 3000) * (1 + 3 * tt / 0.012)
        drops[i:i + k] += np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt / 0.004) * rng.uniform(0.1, 0.5) * np.exp(-(c - 0.1) / 0.45)
    bubble = filt(rng.standard_normal(n), 'lowpass', 500) * np.exp(-t / 0.3) * 0.3
    return hit + sheet + drops * 0.6 + bubble


def bricks(rng, buf, at):
    """Le mur : le cheval percute, des briques dégringolent et rebondissent."""
    place(buf, modes(rng, int(0.3 * SR), [(70, 120, 0.05, 1.0)]), at, 1.0, 0.5)
    for c in np.sort(rng.uniform(0.02, 0.6, 14)):
        b = modes(rng, int(0.15 * SR), [(700, 1600, 0.025, 1.0), (2200, 3800, 0.01, 0.5)])
        b += filt(rng.standard_normal(int(0.15 * SR)), 'bandpass', [1000, 5000]) * np.exp(-np.arange(int(0.15 * SR)) / (0.003 * SR))
        place(buf, b * rng.uniform(0.25, 0.6) * (1.2 - c), at + c, 1.0, rng.uniform(0.35, 0.75))
    place(buf, debris(rng, int(0.8 * SR), 0.0, 0.6, 600, 0.25), at + 0.05, 1.0, 0.5)  # gravats


def fall(seed, kind='haie', voice=None):
    rng = np.random.default_rng(seed)
    buf = np.zeros((int(3.0 * SR), 2))
    if kind == 'haie':
        bar_crash(rng, buf, 0.0)
    elif kind == 'mur':
        bricks(rng, buf, 0.0)
    else:  # rivière : la haie devant, puis l'eau
        place(buf, brush_fence(rng, 0.3), 0.0, 0.8, 0.5)
    if kind == 'riviere':
        place(buf, splash(rng), 0.48, 1.1, 0.5)
        place(buf, splash(rng) * 0.4, 0.84, 1.0, 0.55)  # l'arrière-main
        place(buf, splash(rng) * 0.25, 0.86, 1.0, 0.68)  # le jockey
    else:
        place(buf, body_slam(rng, 1.0), 0.5, 1.0, 0.5)
        place(buf, slide(rng), 0.53, 1.0, 0.5)
        place(buf, body_slam(rng, 0.55), 0.855, 1.0, 0.45)
        place(buf, modes(rng, int(0.2 * SR), [(40, 60, 0.06, 0.4)]), 1.0, 1.0, 0.5)
        rider(rng, buf, 0.84)
    place(buf, grunt(rng, 0.3, 60), 0.51, 1.0, 0.5)  # l'air chassé des poumons au choc
    place(buf, blow(rng), 1.75, 1.0, 0.45)
    if voice == 'foule':
        c = crowd(rng)
        place(buf, c, 0.05, 1.0, 0.4)
        place(buf, np.roll(c, 900), 0.05, 1.0, 0.6)
    if voice == 'hennissement':
        place(buf, whinny(rng), 0.12, 1.0, 0.5)
    buf = outdoor(buf, rng, 0.25)
    buf = np.tanh(buf / np.abs(buf).max() * 1.5)
    return buf


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else '.'
    write(fall(41), f'{out}/chute-seche.wav')
    write(fall(41, voice='foule'), f'{out}/chute-foule.wav')
    write(fall(41, voice='hennissement'), f'{out}/chute-hennissement.wav')
    write(fall(42, 'riviere'), f'{out}/chute-riviere.wav')
    write(fall(43, 'mur'), f'{out}/chute-mur.wav')
    write(fall(42, 'riviere', voice='hennissement'), f'{out}/chute-riviere-hennissement.wav')
    write(fall(43, 'mur', voice='hennissement'), f'{out}/chute-mur-hennissement.wav')
