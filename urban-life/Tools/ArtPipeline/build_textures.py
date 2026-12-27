"""Original procedural PBR textures: albedo, normal (OpenGL, as Unity expects) and URP mask (R metal, G occlusion, A smoothness).

usage: python build_textures.py <output dir>
All tiles wrap: noise is built from periodic lattices.
"""
import os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd

N = 1024
from scipy.ndimage import gaussian_filter
OUT = sys.argv[1]
rng = np.random.default_rng(42)
yy, xx = np.mgrid[0:N, 0:N] / N


def noise(cells, seed=None, sx=1, sy=1):
    """Periodic smooth noise, 0..1."""
    r = np.random.default_rng(seed) if seed is not None else rng
    g = r.random((max(2, int(cells * sy)), max(2, int(cells * sx))))
    big = nd.zoom(np.pad(g, 3, mode="wrap"), (N / g.shape[0], N / g.shape[1]), order=3, mode="grid-wrap", grid_mode=True)
    oy, ox = int(3 * N / g.shape[0]), int(3 * N / g.shape[1])
    return np.clip(big[oy:oy + N, ox:ox + N], 0, 1)


def fbm(cells, octaves=5, gain=.5, **k):
    s = a = 0
    w = 1
    for _ in range(octaves):
        if cells * max(k.get("sx", 1), k.get("sy", 1)) > N:
            break
        s = s + w * noise(cells, **k); a += w; w *= gain; cells *= 2
    return s / a


def white(blur=0):
    n = rng.random((N, N))
    if blur:
        n = nd.gaussian_filter(n, blur, mode="wrap"); n = (n - n.min()) / (n.max() - n.min())
    return n


def cracks(points, width, seed):
    """Distance to the borders of a wrapped Voronoi diagram, warped: 1 on a crack."""
    r = np.random.default_rng(seed)
    p = r.random((points, 2))
    from scipy.spatial import cKDTree
    t = cKDTree(p, boxsize=1)
    wx = (xx + (fbm(6, 4, seed=seed) - .5) * .12) % 1; wy = (yy + (fbm(6, 4, seed=seed + 1) - .5) * .12) % 1
    d, _ = t.query(np.stack([wy.ravel(), wx.ravel()], 1), k=2)
    e = (d[:, 1] - d[:, 0]).reshape(N, N)
    return np.clip(1 - e / width, 0, 1)


def mix(a, b, t):
    t = np.asarray(t)[..., None] if np.ndim(t) == 2 else t
    return np.asarray(a, float) * (1 - t) + np.asarray(b, float) * t


def save(name, albedo, height=None, strength=2.0, smooth=.2, metal=0.0, occ=None, alpha=None, size=N, quality=88):
    a = np.clip(albedo, 0, 1)
    if a.ndim == 2:
        a = np.repeat(a[..., None], 3, 2)
    im = Image.fromarray((a * 255).astype(np.uint8))
    if alpha is not None:
        im.putalpha(Image.fromarray((np.clip(alpha, 0, 1) * 255).astype(np.uint8)))
        im.resize((size, size), Image.LANCZOS).save(f"{OUT}/{name}_Albedo.png")
    else:
        im.resize((size, size), Image.LANCZOS).save(f"{OUT}/{name}_Albedo.jpg", quality=quality)
    if height is not None:
        gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength * N / 512
        gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength * N / 512
        n = np.stack([-gx, gy, np.ones_like(gx)], -1)
        n /= np.linalg.norm(n, axis=-1, keepdims=True)
        Image.fromarray(((n * .5 + .5) * 255).astype(np.uint8)).resize((size, size), Image.LANCZOS).save(f"{OUT}/{name}_Normal.jpg", quality=92)
    one = np.ones((N, N))
    m = np.stack([one * metal, one if occ is None else occ, np.zeros((N, N)), one * smooth], -1)
    Image.fromarray((np.clip(m, 0, 1) * 255).astype(np.uint8), "RGBA").resize((size // 2, size // 2), Image.LANCZOS).save(f"{OUT}/{name}_Mask.png")


def asphalt():
    stones = white(1.1); stones = np.clip((stones - .42) * 4, 0, 1)
    big, wear = fbm(3, 5), fbm(5, 4)
    cr = cracks(26, .006, 9) * np.clip((fbm(4, 3) - .47) * 8, 0, 1)
    g = .135 + .05 * (big - .5) + .085 * stones ** 2 + .03 * white(.6)
    # repair patches and oil
    stain = np.clip((fbm(6, 3) - .66) * 5, 0, 1)
    g = g * (1 - .35 * stain) - .07 * cr
    col = np.stack([g * 1.02, g, g * .975], -1)
    h = stones * .5 + .2 * fbm(64, 3) - cr * 1.6
    save("Asphalt", col, h, 1.5, smooth=.16 + .1 * wear + .22 * stain, occ=1 - .6 * cr)


def concrete(name, tint, joints=0, strength=1.1, panel=False):
    b = fbm(4, 6); fine = fbm(80, 3); pits = np.clip((white(1.4) - .73) * 9, 0, 1)
    streak = fbm(8, 4, sx=4, sy=.5)
    g = .86 + .2 * (b - .5) + .1 * (fine - .5) - .22 * pits + .12 * (streak - .5) * (1 if panel else .3)
    h = .35 * fine - .6 * pits + .15 * b
    occ = 1 - .4 * pits
    if joints:
        d = np.minimum(np.abs((xx * joints) % 1 - .5), np.abs((yy * joints) % 1 - .5))
        edge = .5 - d
        j = np.clip(1 - edge / (.006 * joints), 0, 1)
        cell = rng.random((joints, joints))[(yy * joints).astype(int) % joints, (xx * joints).astype(int) % joints]
        soft = np.clip(1 - edge / (.02 * joints), 0, 1)
        g = g * (.93 + .12 * cell) * (1 - .55 * j) * (1 - .12 * soft)
        h = h - 1.8 * j; occ = occ * (1 - .6 * j)
        gum = np.clip((white(4) - .8) * 12, 0, 1); g *= 1 - .3 * gum
        g = g - .1 * cracks(9, .004, 77) * np.clip((fbm(3, 2, seed=8) - .5) * 6, 0, 1)
    save(name, np.asarray(tint) * g[..., None], h, strength, smooth=.14 + .12 * b, occ=occ)


def stucco(name, tint):
    grain = white(1.6); trowel = fbm(26, 4); dirt = fbm(3, 5)
    drips = np.clip((fbm(18, 3, sx=2.5, sy=.18) - .5) * 1.6, 0, 1)
    g = .92 + .12 * (trowel - .5) + .08 * (grain - .5) - .1 * drips * dirt - .1 * (dirt - .5)
    save(name, np.asarray(tint) * g[..., None], grain * .45 + trowel * .5, 1.8, smooth=.1)


def brick():
    rows, cols = 16, 8
    ry = yy * rows; r = ry.astype(int)
    rx = xx * cols + (r % 2) * .5; c = np.floor(rx).astype(int) % cols
    wob = (fbm(24, 3) - .5) * .05
    fx, fy = np.abs(rx % 1 - .5) + wob * .4, np.abs(ry % 1 - .5) + wob
    m = np.clip(np.maximum((fx - .47) / .015, (fy - .425) / .03), 0, 1)
    tone = rng.random((rows, cols))[r % rows, c]; warm = rng.random((rows, cols))[r % rows, c]
    face = fbm(48, 4)
    base = mix([.36, .15, .105], [.5, .25, .17], tone)
    base = mix(base, [.23, .13, .11], (warm > .87) * .75) * (.8 + .4 * face)[..., None]
    mortar = np.array([.52, .49, .45]) * (.8 + .35 * fbm(60, 3))[..., None]
    grime = fbm(3, 5)
    col = mix(base, mortar, m) * (.82 + .3 * grime)[..., None]
    save("Brick", col, (1 - m) * (.8 + .15 * tone) + .25 * face, 1.9, smooth=.12 + .05 * tone, occ=1 - .45 * m)


def metals():
    s = fbm(3, 5, sx=1, sy=1); brushed = fbm(200, 2, sx=.05, sy=1); sc = np.clip((white(.8) - .82) * 6, 0, 1)
    sp = cracks(160, .2, 5)
    save("MetalGalvanized", np.repeat((.52 + .1 * sp + .1 * (s - .5) + .04 * brushed)[..., None], 3, 2) * [.98, 1, 1.02], .3 * brushed, .4, smooth=.45 + .15 * s, metal=.85, size=512)
    for n, t, sm, me in (("MetalPainted", (.2, .215, .21), .42, .1), ("MetalDark", (.055, .058, .062), .45, .3), ("PanelDark", (.075, .08, .088), .5, .35),
                         ("PlasticRed", (.55, .05, .04), .5, 0), ("PlasticBlue", (.05, .12, .3), .45, .1), ("PlasticGreen", (.1, .2, .14), .35, .05), ("PaintYellow", (.72, .47, .04), .42, .05)):
        chips = np.clip((fbm(40, 3) - .82) * 12, 0, 1)
        g = (.92 + .16 * (s - .5) + .05 * white(2))[..., None]
        save(n, mix(np.asarray(t) * g, [.25, .19, .15], chips * .5), .25 * fbm(90, 2) - .3 * chips, .5, smooth=sm - .2 * chips + .08 * (s - .5), metal=me, size=512)


def wood():
    planks = 5
    v = yy * planks; p = v.astype(int)
    off = rng.random(planks)[p % planks]
    grain = fbm(6, 6, sx=.5, sy=7); ring = .5 + .5 * np.sin((yy * 40 + fbm(3, 4, sx=.6, sy=3) * 7 + off * 9) * 6.28)
    gap = np.clip((np.abs(v % 1 - .5) - .475) / .012, 0, 1)
    g = .75 + .35 * (grain - .5) + .16 * ring + .18 * (off - .5)
    save("Wood", np.array([.42, .255, .145]) * (g * (1 - .75 * gap))[..., None], .5 * grain + .2 * ring - 1.5 * gap, 1.2, smooth=.3 + .12 * grain, occ=1 - .6 * gap, size=512)


def ground():
    blades = fbm(140, 2, sx=1.6, sy=.5); clump, patch = fbm(14, 4), fbm(3, 4)
    col = mix([.07, .13, .03], [.2, .28, .08], np.clip(blades * .7 + clump * .4 - .1, 0, 1))
    col = mix(col, [.33, .29, .14], np.clip((patch - .55) * 2.4, 0, .6))
    save("Grass", col, blades + .5 * clump, 2.4, smooth=.12, occ=.65 + .35 * blades)
    st = np.clip((white(2.2) - .35) * 2.4, 0, 1)
    save("RoofGravel", np.repeat((.27 + .3 * st * (.7 + .5 * white(6)))[..., None], 3, 2) * [1.03, 1, .95], st, 2.2, smooth=.08, occ=.6 + .4 * st, size=512)
    # raised domes, six by six to a tile of 0.6 m
    fx, fy = (xx * 6) % 1 - .5, (yy * 6) % 1 - .5
    dome = np.clip(1 - (fx ** 2 + fy ** 2) / .075, 0, 1) ** .5
    save("Tactile", np.array([.78, .55, .1]) * (.75 + .2 * dome + .15 * (fbm(5, 5) - .5))[..., None], dome * 4, 1, smooth=.25, size=512)


def paint():
    # alpha wears off in chips
    chip = np.clip((fbm(30, 5) + .3 * white(1) - .3) * 7, 0, 1) * np.clip(1.15 - .45 * cracks(14, .006, 4), 0, 1)
    for n, c in (("RoadPaint", (.78, .78, .75)), ("RoadPaintYellow", (.8, .53, .07))):
        save(n, np.asarray(c) * (.88 + .2 * (fbm(5, 4) - .5))[..., None], alpha=chip, smooth=.3, size=512)


def bark():
    f = cracks(70, .3, 12); s = fbm(8, 5, sx=3, sy=.6)
    save("Bark", np.array([.27, .215, .165]) * (.65 + .5 * s - .35 * f)[..., None], s - f, 2.2, smooth=.1, occ=1 - .5 * f, size=512)
    r = (yy * 14 + (fbm(5, 3) - .5) * .9) % 1; ringed = np.clip(np.abs(r - .5) * 2.4 - .6, 0, 1); fib = fbm(10, 4, sx=8, sy=.8)
    save("PalmTrunk", np.array([.36, .3, .235]) * (.7 + .45 * fib - .35 * ringed)[..., None], fib * .5 - ringed, 2, smooth=.1, size=512)


def leaves():
    S = 1024
    im = Image.new("RGBA", (S, S), (60, 85, 30, 0)); d = ImageDraw.Draw(im)
    r = np.random.default_rng(3)
    for k in range(9):  # twigs with paired leaves
        a = r.uniform(0, 6.28); x, y = S / 2 + r.normal(0, 60), S / 2 + r.normal(0, 60)
        for i in range(17):
            nx, ny = x + np.cos(a) * 28, y + np.sin(a) * 28
            d.line([x, y, nx, ny], fill=(74, 58, 38, 255), width=5)
            x, y = nx, ny; a += r.normal(0, .13)
            for s in (-1, 1):
                b = a + s * r.uniform(.6, 1.1); L = r.uniform(58, 88); W = L * .27
                g = r.uniform(.7, 1.25)
                tone = tuple(int(np.clip(q * g, 0, 255)) for q in (66 + r.integers(0, 22), 98, 34)) + (255,)
                t = np.linspace(0, 1, 9); w = W * np.sin(np.pi * t ** .8)
                px, py = np.cos(b), np.sin(b)
                pts = [(x + px * L * q - py * z, y + py * L * q + px * z) for q, z in zip(t, w)] + [(x + px * L * q + py * z, y + py * L * q - px * z) for q, z in zip(t[::-1], w[::-1])]
                d.polygon(pts, fill=tone); d.line([x, y, x + px * L * .9, y + py * L * .9], fill=(118, 138, 74, 255), width=2)
    finish_card(im, "Leaves")
    im = Image.new("RGBA", (S, S), (86, 104, 44, 0)); d = ImageDraw.Draw(im)
    for i in range(90):  # a frond from base (bottom) to tip
        t = i / 90; y = S * (.99 - t * .95); L = S * .49 * np.sin(np.pi * min(1, .16 + t * .86)) ** .6
        for s in (-1, 1):
            g = r.uniform(.75, 1.2); ex = S / 2 + s * L; ey = y - L * r.uniform(.42, .62)
            c = tuple(int(v * g) for v in (84, 108, 42)) if r.random() > .06 else (150, 128, 70)
            d.polygon([(S / 2, y - 6), (S / 2 + s * L * .5, (y + ey) / 2 - 9), (ex, ey), (S / 2 + s * L * .5, (y + ey) / 2 + 6), (S / 2, y + 6)], fill=c + (255,))
    d.line([S / 2, S, S / 2, S * .04], fill=(142, 134, 78, 255), width=12)
    finish_card(im, "PalmLeaf")


def finish_card(im, name):
    """Bleeds colour into the transparent area so mipmaps do not get dark fringes."""
    a = np.array(im).astype(float); m = a[..., 3] > 127
    idx = nd.distance_transform_edt(~m, return_distances=False, return_indices=True)
    a[..., :3] = a[..., :3][idx[0], idx[1]]
    a[..., :3] *= (.85 + .3 * fbm(20, 3))[..., None]
    Image.fromarray(a.clip(0, 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS).save(f"{OUT}/{name}_Albedo.png")


def windows():
    """4x4 rooms behind glass: blinds, curtains, dim interiors. The lit version is the same rooms with lights on."""
    S = N // 4
    r = np.random.default_rng(12)
    dark, lit = np.zeros((N, N, 3)), np.zeros((N, N, 3))
    v, u = np.mgrid[0:S, 0:S] / S
    for k in range(16):
        base = .035 + .05 * (1 - v)
        room = np.stack([base * 1.0, base * 1.05, base * 1.15], -1)
        warm = np.array([[1, .74, .44], [1, .85, .62], [.86, .94, 1]][r.integers(0, 3)])
        glow = (.32 + .55 * np.exp(-((u - r.uniform(.3, .7)) ** 2 + (v - .12) ** 2) * 4))[..., None] * warm
        # furniture silhouettes
        for _ in range(3):
            x0, w, h = r.uniform(0, .8), r.uniform(.08, .3), r.uniform(.2, .5)
            q = ((u > x0) & (u < x0 + w) & (v > 1 - h))[..., None]
            room = np.where(q, room * .55, room); glow = np.where(q, glow * .4, glow)
        kind = k % 4
        if kind == 1:  # venetian blind part way down
            q = (v < r.uniform(.35, .95))[..., None]; sl = (.55 + .45 * np.sin(v * 170))[..., None]
            c = np.array([.5, .49, .46]); room = np.where(q, c * (.35 + .5 * sl), room); glow = np.where(q, glow * .3 + c * sl * .6, glow)
        elif kind == 2:  # curtains
            e = r.uniform(.18, .34); q = ((u < e) | (u > 1 - e))[..., None]; f = (.65 + .35 * np.sin(u * 95 + np.sin(v * 5)))[..., None]
            c = np.array([[.55, .52, .46], [.4, .3, .27], [.32, .38, .43]][r.integers(0, 3)]); room = np.where(q, c * f * .6, room); glow = np.where(q, c * f * warm * 1.3, glow)
        elif kind == 3:  # roller shade
            q = (v < r.uniform(.25, .6))[..., None]; room = np.where(q, np.array([.46, .45, .42]) * .8, room); glow = np.where(q, warm * .7, glow)
        y, x = k // 4 * S, k % 4 * S
        dark[y:y + S, x:x + S] = room; lit[y:y + S, x:x + S] = glow
    save("Window", dark, smooth=.93, metal=0)
    save("WindowLit", dark, smooth=.93, metal=0)
    Image.fromarray((lit.clip(0, 1) * 255).astype(np.uint8)).save(f"{OUT}/WindowLit_Emission.jpg", quality=88)
    # shop window: a deep, softly lit room with a display table, a counter, framed pictures and pendant lamps
    room = np.zeros((N, N, 3)); y, x = np.mgrid[0:N, 0:N] / N
    room[:] = np.array([.21, .19, .165]) * (.5 + .55 * np.exp(-((y - .3) ** 2) * 9))[..., None]
    def box(x0, x1, y0, y1, c, shade=.35):
        q = (x > x0) & (x < x1) & (y > y0) & (y < y1); room[q] = np.array(c) * (1 - shade * ((y[q] - y0) / (y1 - y0)))[..., None]
    box(0, 1, 0, .07, (.1, .095, .09)); box(0, 1, .74, 1, (.15, .125, .1), .6)  # ceiling, floor
    for k in range(5):  # pictures and mirrors on the back wall
        x0 = .06 + k * .19 + r.uniform(-.02, .02); w, h = r.uniform(.07, .13), r.uniform(.12, .22)
        box(x0 - .006, x0 + w + .006, .27, .27 + h + .012, (.07, .055, .04)); box(x0, x0 + w, .276, .276 + h, np.array([.26, .24, .21]) * r.uniform(.6, 1.2, 3))
    box(.55, .95, .55, .78, (.17, .12, .075)); box(.54, .96, .535, .555, (.32, .28, .23))
    for x0, w in ((.05, .4),):  # table with folded goods in quiet colours
        box(x0, x0 + w, .64, .665, (.3, .22, .14)); box(x0 + .02, x0 + .04, .665, .82, (.1, .075, .05)); box(x0 + w - .04, x0 + w - .02, .665, .82, (.1, .075, .05))
        for k in range(6):
            c = [(.32, .3, .27), (.12, .15, .2), (.26, .17, .12), (.16, .19, .14), (.34, .32, .3), (.2, .1, .09)][k]
            x1 = x0 + .02 + k * .063; box(x1, x1 + .05, .64 - r.uniform(.03, .09), .64, c)
    box(.6, .66, .46, .535, (.1, .1, .1)); box(.8, .86, .43, .535, (.25, .31, .2))
    for lx in (.14, .36, .6, .84):
        room[(np.abs(x - lx) < .002) & (y < .17)] = .03; q = ((x - lx) / .03) ** 2 + ((y - .19) / .022) ** 2 < 1; room[q] = [.9, .74, .5]
        room += (np.exp(-((x - lx) ** 2 * 70 + (y - .2) ** 2 * 60))[..., None] * np.array([.3, .235, .15]))
    room = np.dstack([gaussian_filter(room[..., c], 1.1) for c in range(3)])
    save("Storefront", room, smooth=.92)
    Image.fromarray(((room * [1.25, 1.1, .85]).clip(0, 1) * 255).astype(np.uint8)).resize((512, 512)).save(f"{OUT}/Storefront_Emission.jpg", quality=88)
    tint = fbm(3, 3)
    save("CurtainGlass", np.array([.06, .1, .125]) * (.85 + .3 * tint)[..., None], fbm(3, 2), .12, smooth=.95, metal=.6, size=512)


def signs():
    """2 columns x 8 rows of 4:1 fascia signs. Every name is invented. Rows count from the bottom, as UVs do."""
    W = Image.new("RGB", (2048, 2048)); d = ImageDraw.Draw(W)
    def font(size, bold=True, serif=False):
        for f in (("LiberationSerif-Bold.ttf" if serif else "LiberationSans-Bold.ttf"), "DejaVuSerif-Bold.ttf" if serif else "DejaVuSans-Bold.ttf"):
            try:
                return ImageFont.truetype(f, size)
            except OSError:
                pass
        return ImageFont.load_default(size)
    shops = [("BRIO COFFEE", (38, 24, 18), (238, 214, 170), 1), ("Meridian Bank", (12, 40, 74), (235, 240, 245), 1), ("PALOMA TAQUERIA", (176, 48, 30), (255, 232, 170), 0), ("NOVA PHARMACY", (240, 244, 240), (20, 120, 70), 0),
             ("Juniper Books", (28, 62, 50), (236, 226, 196), 1), ("SUNDOWN VINYL", (24, 20, 40), (246, 120, 60), 0), ("KESTREL GYM", (18, 18, 20), (240, 196, 30), 0), ("Ola Market", (222, 226, 214), (40, 92, 44), 1)]
    names = ["Alder St", "Solana Ave", "Juniper St", "Marlow St"]
    blocks = ["3rd St", "Meridian Blvd", "5th St", "6th St"]
    def cell(cx, row, bg, fg, text, serif, rule=True):
        x, y = cx * 1024, 2048 - (row + 1) * 256
        d.rectangle([x, y, x + 1023, y + 255], fill=bg)
        size = 150
        while d.textlength(text, font(size, serif=serif)) > 900:
            size -= 6
        d.text((x + 512, y + 122), text, fill=fg, font=font(size, serif=serif), anchor="mm")
        if rule:
            d.rectangle([x + 14, y + 14, x + 1009, y + 241], outline=fg, width=4)
    for i, (t, bg, fg, serif) in enumerate(shops):
        cell(i % 2, i // 2, bg, fg, t, serif)
    more = [("HARBOR & PINE", (232, 226, 212), (52, 46, 40), 1), ("LUX LAUNDRY", (28, 108, 150), (255, 255, 255), 0), ("Cielo Bakery", (246, 206, 190), (120, 44, 40), 1), ("ROOK HARDWARE", (190, 120, 20), (30, 24, 20), 0)]
    # street-name blades fill the left column of the top half
    for i in range(4):
        cell(0, 4 + i, (18, 84, 52), (240, 244, 240), names[i] if i % 2 == 0 else blocks[i], 0)
        cell(1, 4 + i, *[more[i][k] for k in (1, 2, 0, 3)])
    # the speed sign takes u .5-.75, v .75-1
    x, y = 1024, 0
    d.rectangle([x, y, x + 511, y + 511], fill=(236, 236, 232)); d.rounded_rectangle([x + 16, y + 16, x + 495, y + 495], 34, outline=(20, 20, 20), width=10)
    d.text((x + 256, y + 92), "SPEED", fill=(20, 20, 20), font=font(96), anchor="mm"); d.text((x + 256, y + 190), "LIMIT", fill=(20, 20, 20), font=font(96), anchor="mm")
    d.text((x + 256, y + 360), "30", fill=(20, 20, 20), font=font(240), anchor="mm")
    W.save(f"{OUT}/Signs_Albedo.jpg", quality=90)


def soft():
    st = ((xx * 4) % 1 < .5)
    save("Awning", mix([.42, .09, .07], [.8, .76, .68], st * 1.0) * (.85 + .3 * (fbm(5, 4) - .5) + .06 * white(.8))[..., None], white(1), .8, smooth=.12, size=512)


JOBS = [(asphalt,), (paint,), (brick,), (metals,), (wood,), (ground,), (bark,), (leaves,), (windows,), (signs,), (soft,),
        (concrete, "Sidewalk", (.56, .545, .515), 2), (concrete, "Concrete", (.5, .49, .465)), (concrete, "Curb", (.6, .59, .565)),
        (concrete, "FacadeConcrete", (.55, .53, .495), 0, 1.1, True), (concrete, "Trim", (.74, .72, .67), 0, .6),
        (stucco, "Stucco", (.79, .755, .68)), (stucco, "StuccoWarm", (.74, .56, .42))]


def run(i):
    global rng
    rng = np.random.default_rng(1000 + i)  # each job repeats exactly, whatever order they finish in
    JOBS[i][0](*JOBS[i][1:])


if __name__ == "__main__":
    from multiprocessing import Pool
    os.makedirs(OUT, exist_ok=True)
    with Pool() as pool:
        pool.map(run, range(len(JOBS)), chunksize=1)
    print(len(os.listdir(OUT)), "files")
