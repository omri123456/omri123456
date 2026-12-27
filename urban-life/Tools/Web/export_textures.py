"""Web copies of the textures: smaller files, and masks repacked to glTF order (R occlusion, G roughness, B metal).  python export_textures.py <Art dir> <output dir>"""
import glob, os, sys
import numpy as np
from PIL import Image

art, out = sys.argv[1:3]
os.makedirs(out, exist_ok=True)
for f in sorted(glob.glob(f"{art}/Textures/*")):
    n, e = os.path.splitext(os.path.basename(f)); im = Image.open(f)
    if n.endswith("_Mask"):
        a = np.array(im.convert("RGBA")); im = Image.fromarray(np.dstack([a[..., 1], 255 - a[..., 3], a[..., 0]])); im.resize((512, 512), Image.LANCZOS).save(f"{out}/{n}.jpg", quality=82)
    elif e == ".png": im.resize((512, 512) if im.width == im.height else im.size, Image.LANCZOS).save(f"{out}/{n}.webp", quality=84, alpha_quality=90)
    else: im.convert("RGB").save(f"{out}/{n}.jpg", quality=80)
for f in sorted(glob.glob(f"{art}/Characters/*/*_Albedo.*") + glob.glob(f"{art}/Characters/*/*_Normal.*")):
    n, e = os.path.splitext(os.path.basename(f)); im = Image.open(f); big = 1024 if n.startswith("Player") else 512
    if any(k in n for k in ("Brows", "Lashes", "Eyes")): big = 256
    im = im.resize((min(big, im.width), min(big, im.height)), Image.LANCZOS)
    if e == ".png": im.save(f"{out}/{n}.webp", quality=84, alpha_quality=90)
    else: im.convert("RGB").save(f"{out}/{n}.jpg", quality=84)
print(len(os.listdir(out)), "files", sum(os.path.getsize(f"{out}/{x}") for x in os.listdir(out)) / 1e6, "MB")
