#!/usr/bin/env bash
# Builds the browser preview.  usage: Tools/Web/build.sh <output dir> <dir with three's build folder> <dir of .blend files>
# The .blend files come from the art scripts, run with UL_BLEND_DIR set.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; art="$here/../../Assets/_Project/Art"; out="$(mkdir -p "$1" && cd "$1" && pwd)"; three="$2"; blends="$3"
mkdir -p "$out"/{data,tex,img,audio,lib}
(cd "$here/Export" && dotnet run -- "$out/data") &
(cd "$here/Engine" && dotnet publish -c Release -nologo -v q -o "$out/../web-engine" && rm -rf "$out/engine" && cp -r "$out/../web-engine/wwwroot/_framework" "$out/engine") &
python3 "$here/export_textures.py" "$art" "$out/tex" &
wait
printf '%s\n' Player Ped_{A..G} Sedan Suv Pickup | xargs -P 3 -I{} python3 "$here/export_models.py" "$blends" "$art/Characters" "$out/data" {}
python3 - "$art" "$out" <<'P'
import json, sys, glob, os
B = "Hips Spine Chest Neck Head Clavicle.L UpperArm.L LowerArm.L Hand.L Fingers1.L Fingers2.L Thumb.L UpperLeg.L LowerLeg.L Foot.L Toes.L".split(); B += [b[:-1] + "R" for b in B[5:]]
r = {os.path.basename(f)[:-9]: [x for b in B for x in (lambda j: j["head"] + j["tail"])(json.load(open(f))["bones"][b])] for f in glob.glob(sys.argv[1] + "/Characters/*/*_rig.json")}
json.dump(r, open(sys.argv[2] + "/data/rigs.json", "w"))
P
python3 "$here/pack.py" "$out/tex" "$out/data"; rm -r "$out/tex"
cp "$three"/three.{module,core}.min.js "$out/lib/"; cp "$three/../LICENSE" "$out/lib/three-license.txt"; cp "$here"/site/*.{html,css,js} "$out/"
cp "$here/site/cover.jpg" "$out/img/"; cp "$art"/UI/{Jump,Sprint,Crouch,Interact,Perspective,Shoulder,Settings}.png "$out/img/"; cp "$art"/../Audio/Footsteps/*.wav "$out/audio/"
du -sh "$out"
