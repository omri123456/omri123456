"""Original HUD icons (white on transparent) and footstep sounds, made from scratch.  python build_ui_audio.py <Art dir> <Audio dir>"""
import math, os, sys, wave
import numpy as np
from PIL import Image, ImageDraw
from scipy.signal import butter, sosfilt

art, audio = sys.argv[1:3]
ui = f"{art}/UI"; os.makedirs(ui, exist_ok=True); os.makedirs(audio, exist_ok=True)
N, K = 256, 4
Z = N * K


def icon(name, draw):
    im = Image.new("L", (Z, Z), 0); draw(ImageDraw.Draw(im))
    a = im.resize((N, N), Image.LANCZOS); out = Image.new("RGBA", (N, N), (255, 255, 255, 0)); out.putalpha(a); out.save(f"{ui}/{name}.png", optimize=True)


def P(*pts): return [(x * Z, y * Z) for x, y in pts]
def stroke(d, pts, w=.075):
    d.line(P(*pts), fill=255, width=int(w * Z), joint="curve")
    for x, y in (pts[0], pts[-1]): dot(d, x, y, w / 2)
def dot(d, x, y, r, f=255): d.ellipse([(x - r) * Z, (y - r) * Z, (x + r) * Z, (y + r) * Z], fill=f)


def jump(d): stroke(d, [(.26, .5), (.5, .24), (.74, .5)], .09); stroke(d, [(.26, .72), (.5, .46), (.74, .72)], .09)
def sprint(d):
    dot(d, .62, .17, .085); stroke(d, [(.56, .33), (.46, .55)], .13)
    stroke(d, [(.56, .33), (.4, .33), (.3, .46)]); stroke(d, [(.57, .35), (.67, .46), (.8, .43)])
    stroke(d, [(.47, .56), (.63, .66), (.6, .86)], .085); stroke(d, [(.45, .57), (.37, .74), (.18, .76)], .085)
def crouch(d):
    dot(d, .6, .25, .085); stroke(d, [(.55, .42), (.36, .6)], .13); stroke(d, [(.36, .61), (.64, .6), (.56, .84)], .085)
    stroke(d, [(.36, .63), (.42, .84)], .085); stroke(d, [(.56, .43), (.74, .52)])
def interact(d):
    for x, t in ((.36, .3), (.47, .2), (.58, .23), (.69, .33)): stroke(d, [(x, t), (x, .6)], .085)
    d.rounded_rectangle([.318 * Z, .5 * Z, .732 * Z, .84 * Z], .13 * Z, fill=255); stroke(d, [(.36, .7), (.2, .53)], .09)
def perspective(d):
    n = 40; up = [(.1 + .8 * i / n, .5 - .25 * math.sin(math.pi * i / n)) for i in range(n + 1)]; lo = [(x, 1 - y) for x, y in up]
    stroke(d, up, .06); stroke(d, lo, .06); dot(d, .5, .5, .13)
def shoulder(d):
    dot(d, .5, .32, .11); d.pieslice([.29 * Z, .48 * Z, .71 * Z, 1.0 * Z], 180, 360, fill=255)
    for s in (1, -1):
        f = lambda x: .5 + s * (x - .5)
        stroke(d, [(f(.8), .42), (f(.92), .54), (f(.8), .66)], .06)
def gear(d):
    for i in range(8):
        a = i * math.pi / 4; c, s = math.cos(a), math.sin(a); stroke(d, [(.5 + .2 * c, .5 + .2 * s), (.5 + .34 * c, .5 + .34 * s)], .12)
    dot(d, .5, .5, .27); dot(d, .5, .5, .12, 0)
def ring(d): dot(d, .5, .5, .49); dot(d, .5, .5, .47, 0)


for n, f in dict(Jump=jump, Sprint=sprint, Crouch=crouch, Interact=interact, Perspective=perspective, Shoulder=shoulder, Settings=gear, Disc=lambda d: dot(d, .5, .5, .49), Ring=ring).items(): icon(n, f)

SR = 44100
def band(x, lo, hi): return sosfilt(butter(2, [lo, hi], "band", fs=SR, output="sos"), x)
for i in range(6):
    r = np.random.default_rng(40 + i); n = int(SR * .26); t = np.arange(n) / SR; noise = r.standard_normal(n)
    env = lambda at, up, down: np.where(t < at, 0, (1 - np.exp(-(t - at) / up)) * np.exp(-(t - at) / down))
    roll = r.uniform(.045, .07)  # heel, then the sole rolling down with a little grit
    y = band(noise, 70, 260) * env(.002, .002, .022) * 2.6 + band(noise, 500, 2600) * env(.002, .0008, .009) * .9
    y += band(noise, 300, 1500) * env(roll, .006, .03) * .55 + band(noise, 2500, 8000) * env(roll, .01, .035) * .16
    y *= np.minimum(1, (n - np.arange(n)) / 400); y = y / np.abs(y).max() * .8
    with wave.open(f"{audio}/Footstep_{i + 1}.wav", "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((y * 32767).astype("<i2").tobytes())
