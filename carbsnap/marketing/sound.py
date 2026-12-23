"""Writes the film's music and sound effects: python3 sound.py out/sound.wav

Everything is made here from sine waves and noise, so there is no recording and no licence to clear.
120 beats a minute. One bar is two seconds, and the hits sit on the cuts in film.js.
If vo.wav (a voice recording, 30 seconds from the start of the film) is beside this file, the music makes room for it.
"""
import os
import sys
import wave

import numpy as np

SR, LEN = 48000, 30.0
N = int(SR * LEN)
rng = np.random.default_rng(7)
dry, wet = np.zeros((N, 2)), np.zeros((N, 2))   # wet goes through the room
beat = np.zeros((N, 2))                          # drums, which push the rest down
note = lambda m: 440 * 2 ** ((m - 69) / 12)


def put(bus, at, x, gain=1.0, pan=0.0):
    i = int(at * SR)
    if i >= N:
        return
    x = x[: N - i]
    a = (pan + 1) * np.pi / 4
    bus[i:i + len(x)] += gain * x[:, None] * np.array([np.cos(a), np.sin(a)]) * 1.2


def band(x, lo, hi, soft=0.25):
    f = np.fft.rfftfreq(len(x), 1 / SR) + 1e-9
    up = 1 / (1 + np.exp(-np.log2(f / lo) / soft))
    down = 1 / (1 + np.exp(np.log2(f / hi) / soft))
    return np.fft.irfft(np.fft.rfft(x) * up * down, len(x))


T = lambda d: np.arange(int(d * SR)) / SR
noise = lambda d: rng.standard_normal(int(d * SR))
fade = lambda x, a=0.004: x * np.minimum(1, np.arange(len(x)) / (a * SR)) * np.minimum(1, np.arange(len(x))[::-1] / (0.01 * SR))


def kick(power=1.0):
    t = T(0.34)
    return fade(np.sin(2 * np.pi * (48 * t + 5.4 * (1 - np.exp(-t * 34)))) * np.exp(-t * 9.5) + 0.22 * band(noise(0.34), 2000, 7000) * np.exp(-t * 260), 0.001) * power


def clap():
    t = T(0.24)
    e = sum(np.where(t >= d, np.exp(-(t - d) * r), 0) for d, r in ((0, 190), (0.011, 190), (0.022, 24)))
    return band(noise(0.24), 900, 6500) * e * 0.55


def hat(open_=False):
    t = T(0.22 if open_ else 0.06)
    return band(noise(len(t) / SR), 7500, 16000) * np.exp(-t * (17 if open_ else 75)) * 0.6


def pluck(m, d=0.5, bright=9.0, detune=0.004):
    t, f = T(d), note(m)
    x = np.zeros_like(t)
    for k in range(1, 15):
        if f * k > 15000:
            break
        for s in (-detune, 0, detune):
            x += np.sin(2 * np.pi * f * k * (1 + s) * t + k * s * 90) / k * np.exp(-t * (3.2 + bright * 0.16 * k * k ** 0.5))
    return fade(x / 4, 0.003)


def bass(m, d=0.22):
    t, f = T(d), note(m)
    x = np.sin(2 * np.pi * f * t) + 0.45 * np.sin(4 * np.pi * f * t) * np.exp(-t * 9) + 0.25 * np.sin(6 * np.pi * f * t) * np.exp(-t * 16)
    return fade(np.tanh(1.4 * x) * np.exp(-t * 3.2), 0.005)


def pad(ms, d):
    t = T(d)
    x = sum(np.sin(2 * np.pi * note(m) * (1 + s) * t + s * 700) + 0.3 * np.sin(4 * np.pi * note(m) * (1 + s) * t) for m in ms for s in (-0.0025, 0, 0.003))
    return x / (3 * len(ms)) * np.minimum(1, t / 0.35) * np.minimum(1, t[::-1] / 0.5)


def bell(m, d=1.6):
    t, f = T(d), note(m)
    return fade(sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t * k) for r, a, k in ((1, 1, 3.4), (2, 0.45, 5), (3.01, 0.2, 9), (5.4, 0.1, 17))), 0.002) / 1.6


def whoosh(d=0.7, peak=0.55, low=250, high=6000):
    """Noise whose colour climbs to the peak and falls after it."""
    n, t, x = noise(d), T(d) / d, 0
    for i, f in enumerate(np.geomspace(low, high, 7)):
        c = peak * (i + 0.6) / 7
        x = x + band(n, f * 0.7, f * 1.5) * np.exp(-((t - c) / 0.17) ** 2) * 1.2
    return x * np.sin(np.pi * np.clip(t, 0, 1)) ** 0.7


def riser(d):
    t = T(d) / d
    n = noise(d)
    x = sum(band(n, f, f * 1.7) * np.exp(-((t - (i + 1) / 7) / 0.22) ** 2) for i, f in enumerate(np.geomspace(400, 9000, 7)))
    return x * t ** 1.6 + 0.12 * np.sin(2 * np.pi * np.cumsum(note(57) * 2 ** (t * 2)) / SR) * t ** 2


def boom():
    t = T(1.4)
    return fade(np.sin(2 * np.pi * (38 * t + 3.2 * (1 - np.exp(-t * 16)))) * np.exp(-t * 3) + 0.25 * band(noise(1.4), 60, 900) * np.exp(-t * 9), 0.001)


def click(f=2400, d=0.03):
    t = T(d)
    return np.sin(2 * np.pi * f * t) * np.exp(-t * 190)


def pop(m=79):
    t = T(0.13)
    return fade(np.sin(2 * np.pi * np.cumsum(note(m) * (0.6 + 0.4 * np.minimum(1, t * 26))) / SR) * np.exp(-t * 28), 0.001)


def shutter():
    a, b = T(0.05), T(0.09)
    return np.concatenate([band(noise(0.05), 1400, 9000) * np.exp(-a * 90), np.zeros(int(0.035 * SR)), band(noise(0.09), 800, 6000) * np.exp(-b * 55) * 0.8])


# ---- 0–2: the question
put(dry, 0, boom(), 0.8)
put(wet, 0, pluck(57, 1.2, 4), 0.5)
for i, at in enumerate((0.5, 0.75, 1.0, 1.25)):
    put(beat, at, kick(0.8), 0.7)
    put(beat, at, clap(), 0.5)
    put(wet, at, pluck(69 + (0, 3, 7, 10)[i], 0.4), 0.55, (-0.5, 0.5, -0.3, 0.3)[i])
put(dry, 1.5, shutter(), 0.7)
t = T(0.5)
put(wet, 1.5, np.sin(2 * np.pi * np.cumsum(note(69) * 2 ** (-3 * t / 0.5)) / SR) * np.exp(-t * 4) * 0.6, 0.5)   # the record stops

# ---- 2–4: four plates, four hits
for i in range(4):
    at = 2 + i * 0.5
    put(beat, at, kick(), 0.95)
    put(beat, at + 0.25, hat(True), 0.45)
    put(dry, at, bass((45, 45, 41, 43)[i], 0.4), 0.55)
    put(wet, at, pluck((69, 72, 65, 67)[i], 0.5), 0.5)
    put(dry, at - 0.12, whoosh(0.3, 0.5, 500, 7000), 0.3, (-1) ** i * 0.6)
    put(wet, at + 0.14, pop(74 + i * 2), 0.35)

# ---- 4–6: every meal
put(wet, 4, pad([45, 52, 57, 60], 2.1), 0.5)
for i in range(8):
    put(dry, 4 + i * 0.25, click(1900 if i % 2 else 2700, 0.04), 0.32, 0.3 if i % 2 else -0.3)
    put(dry, 4 + i * 0.25, bass(33, 0.2), 0.34)
put(beat, 4, kick(), 0.9)
put(beat, 5, kick(), 0.8)

# ---- 6–8: the picture
put(wet, 6, pad([53, 57, 60, 64], 1.7), 0.5)
for i in range(6):
    put(dry, 6 + i * 0.25, hat(), 0.3)
    put(wet, 6 + i * 0.25, pluck((65, 69, 72, 76, 72, 77)[i], 0.35, 14), 0.3, (-1) ** i * 0.4)
put(dry, 6.2, whoosh(0.7), 0.4, 0.3)
put(dry, 5.9, riser(1.6), 0.42)
put(dry, 7.5, shutter(), 1.25)
put(wet, 7.5, shutter(), 0.5)

# ---- 8–19 and 22–25: the tune. One chord to a bar.
CHORDS = [([53, 57, 60, 64], 41), ([55, 59, 62, 67], 43), ([57, 60, 64, 67], 45), ([55, 60, 64, 67], 36)]
LEAD = [[76, 72, 76, 77], [79, 74, 71, 74], [76, 72, 69, 72], [79, 76, 72, 74]]


def bar(at, i, end=99.0, full=True):
    (chord, root), lead = CHORDS[i % 4], LEAD[i % 4]
    for b in range(4):
        t0 = at + b * 0.5
        if t0 >= end:
            return
        put(beat, t0, kick(), 1.0)
        if b % 2:
            put(beat, t0, clap(), 0.75)
        put(beat, t0 + 0.25, hat(True), 0.42, 0.15)
        for q in (0.125, 0.375):
            put(beat, t0 + q, hat(), 0.26, -0.25)
        for q in (0.25, 0.375):
            put(dry, t0 + q, bass(root, 0.17), 0.5)
        put(dry, t0, bass(root, 0.2), 0.36)
        for m in chord:
            put(wet, t0 + 0.25 * (b % 2), pluck(m, 0.4, 7), 0.2, (m % 3 - 1) * 0.5)
        if full:
            put(wet, t0 + (0.125 if b == 1 else 0), pluck(lead[b], 0.55, 12, 0.002), 0.34, 0.2)
            put(wet, t0 + 0.375, pluck(lead[(b + 1) % 4] + 12, 0.25, 18, 0.002), 0.13, -0.5)
    put(wet, at, pad(chord, min(2.1, max(0.6, end - at))), 0.22)


put(dry, 8, boom(), 0.9)
for i in range(6):
    bar(8 + 2 * i, i, 19.0, i > 0)
put(dry, 22, boom(), 0.6)
bar(22, 0, 25)
bar(24, 1, 25)

# ---- sounds that belong to what is seen
for i, m in enumerate((72, 76)):
    put(wet, 8.72 + i * 0.25, pluck(m + 12, 0.4, 20), 0.4)                       # an arc lands
for i in range(14):
    put(dry, 8.75 + 0.75 * (i / 14) ** 1.5, click(1500 + i * 110, 0.03), 0.26)   # the number runs up
put(wet, 9.5, bell(84), 0.5)
put(wet, 9.6, pop(81), 0.4, 0.4)
put(wet, 9.85, pop(77), 0.4, -0.4)
put(dry, 11.6, whoosh(0.6), 0.42)
for i in range(12):
    put(dry, 12.8 + i * 0.066, click(2900 + rng.integers(-500, 500), 0.02), 0.22, -0.2)
put(wet, 13.68, whoosh(0.3, 0.6, 700, 8000), 0.35)
put(wet, 13.9, bell(81), 0.45)
for at in (3.75, 5.75, 14.75, 24.75):
    put(dry, at, whoosh(0.8, 0.5), 0.5)                                         # the rings open
put(dry, 16.25, whoosh(0.5), 0.35, -0.5)
put(dry, 17.5, click(1300, 0.05), 0.7)
for i in range(5):
    put(wet, 17.55 + i * 0.09, bell((72, 76, 79, 84, 88)[i], 0.7), 0.22, -0.6 + i * 0.3)   # from one phone to the other
put(wet, 18.02, bell(84), 0.5, 0.5)

# ---- 19–22: slower, quieter
put(wet, 19, pad([45, 52, 57, 64], 3.2), 0.75)
put(dry, 19, np.sin(2 * np.pi * note(33) * T(3)) * np.exp(-T(3) * 0.7) * fade(np.ones(int(3 * SR)), 0.05), 0.35)
put(wet, 19.05, bell(76, 2), 0.42)
put(wet, 19.3, bell(71, 2), 0.42)
for i in range(3):
    put(dry, 19.5 + i, kick(0.6), 0.5)
put(wet, 20, pop(64), 0.6)
put(wet, 20.5, bell(69, 2), 0.3)
put(dry, 21, riser(1.0), 0.3)
put(dry, 23.9, riser(1.1), 0.42)

# ---- 25–30: three arcs, three notes. This is the sound of the logo.
for at, m, p in ((25.34, 67, 0.5), (25.59, 72, -0.4), (25.84, 76, 0)):
    put(wet, at, bell(m + 12), 0.5, p)
    put(wet, at, pluck(m, 0.7, 9), 0.5, p)
    put(beat, at, kick(0.7), 0.7)
put(dry, 26, boom(), 1.0)
put(beat, 26, clap(), 0.6)
put(wet, 26, pad([48, 55, 60, 64, 67], 4.0), 0.6)
for m in (60, 64, 67, 72, 79):
    put(wet, 26, pluck(m, 1.6, 4), 0.32, (m % 5 - 2) * 0.25)
put(wet, 26, bell(91, 2.4), 0.45)
for i in range(4):
    put(beat, 26.5 + i * 0.5, kick(0.8), 0.7)
    put(beat, 26.75 + i * 0.5, hat(True), 0.28)
    put(wet, 26.5 + i * 0.5, pluck((67, 72, 76, 79)[i], 0.6, 9), 0.34)
put(wet, 27, pop(76), 0.5)
put(dry, 28.5, click(1100, 0.06), 0.9)
for at, m, p in ((28.5, 67, 0.4), (28.75, 72, -0.4), (29.0, 76, 0)):
    put(wet, at, bell(m + 12, 1.0), 0.3, p)

# ---- room, push and level
ir = rng.standard_normal((int(1.5 * SR), 2)) * np.exp(-np.arange(int(1.5 * SR)) / SR * 4.6)[:, None]
ir = np.stack([band(ir[:, c], 300, 7000) for c in (0, 1)], 1)
ir /= np.sqrt((ir ** 2).sum(0))
size = N + len(ir)
room = np.fft.irfft(np.fft.rfft(wet, size, axis=0) * np.fft.rfft(ir, size, axis=0), size, axis=0)[:N]
loud = np.abs(beat).max(1)
win = int(0.012 * SR)
env = np.maximum.reduceat(loud, np.arange(0, N, win))
held = np.zeros_like(env)
for i, e in enumerate(env):
    held[i] = max(e, held[i - 1] * 0.92 if i else 0)
push = 1 - 0.5 * np.clip(np.interp(np.arange(N), np.arange(len(held)) * win, held), 0, 1)
tune = (dry + wet * 0.85 + room * 0.34) * push[:, None]

voice = np.zeros((N, 2))
vo = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'vo.wav')
if os.path.exists(vo):
    with wave.open(vo) as w:
        assert w.getsampwidth() == 2, 'vo.wav must be 16-bit'
        x = np.frombuffer(w.readframes(w.getnframes()), '<i2').reshape(-1, w.getnchannels()).mean(1) / 32768
        x = np.interp(np.arange(int(len(x) * SR / w.getframerate())) * w.getframerate() / SR, np.arange(len(x)), x)[:N]
    voice[:len(x)] = (x / max(1e-6, np.abs(x).max()) * 0.95)[:, None]
    talk = np.convolve((np.abs(voice[:, 0]) > 0.03).astype(float), np.ones(int(0.3 * SR)) / (0.3 * SR), 'same')
    tune *= (1 - 0.55 * np.clip(talk * 3, 0, 1))[:, None]
    beat *= (1 - 0.4 * np.clip(talk * 3, 0, 1))[:, None]

music = beat * 0.62 + tune * 0.62
# Most people hear this from a phone: less of what its speaker cannot play, more of the notes and the air.
f = np.fft.rfftfreq(N, 1 / SR) + 1e-9
curve = np.interp(np.log2(f), np.log2([20, 32, 60, 110, 200, 400, 1200, 3000, 8000, 16000, 24000]), [-30, -8, -5.5, -4, -1, 1.5, 5, 6.5, 6, 4, 0])
music = np.fft.irfft(np.fft.rfft(music, axis=0) * 10 ** (curve / 20)[:, None], N, axis=0)
mix = np.tanh(music * 1.25) * 0.8 + voice * 0.9
mix[-int(0.25 * SR):] *= np.linspace(1, 0, int(0.25 * SR))[:, None]
mix = mix / np.abs(mix).max() * 0.76
with wave.open(sys.argv[1], 'wb') as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((mix * 32767).astype('<i2').tobytes())
