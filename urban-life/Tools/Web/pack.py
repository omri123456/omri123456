"""Packs loose textures into one file per scene part, so a phone makes a handful of requests.  python pack.py <tex dir> <data dir>"""
import json, os, re, sys

tex, data = sys.argv[1:3]
groups = {}
for f in sorted(os.listdir(tex)):
    m = re.match(r"(Player|Ped_[A-G])_", f); groups.setdefault(m.group(1) if m else "city", []).append(f)
for g, files in groups.items():
    table, blob = {}, b""
    for f in files:
        b = open(f"{tex}/{f}", "rb").read(); table[f] = [len(blob), len(b)]; blob += b
    h = json.dumps(table).encode(); h += b" " * (-len(h) % 4)
    open(f"{data}/{g}.pack.bin", "wb").write(len(h).to_bytes(4, "little") + h + blob); print(g, len(files), round(len(blob) / 1e6, 2), "MB")
