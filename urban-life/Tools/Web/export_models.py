"""Characters and cars for the browser, from the .blend files the art scripts save when UL_BLEND_DIR is set.
usage: python export_models.py <blend dir> <Characters dir> <output dir> <name>"""
import json, sys
import numpy as np
import bpy

blends, chars, out, name = sys.argv[1:5]
BONES = "Hips Spine Chest Neck Head Clavicle.L UpperArm.L LowerArm.L Hand.L Fingers1.L Fingers2.L Thumb.L UpperLeg.L LowerLeg.L Foot.L Toes.L".split()
BONES += [b[:-1] + "R" for b in BONES[5:]]
CAR = {"CarPaint": ((1, 1, 1), .25, .35), "CarGlass": ((.015, .02, .022), .05, 0), "CarTrim": ((.02, .02, .022), .55, 0), "CarChrome": ((.8, .8, .82), .15, 1), "CarRubber": ((.018, .018, .018), .85, 0),
       "CarHeadlight": ((.82, .85, .88), .08, .3), "CarTaillight": ((.42, .01, .012), .15, 0), "CarIndicator": ((.75, .28, .02), .2, 0), "CarInterior": ((.03, .03, .032), .9, 0), "CarPlate": ((.82, .82, .78), .5, 0), "CarRim": ((.52, .53, .55), .3, .9)}
person = name.startswith("P") and name != "Pickup"
bpy.ops.wm.read_factory_settings(use_empty=True)
with bpy.data.libraries.load(f"{blends}/{name}.blend") as (a, b):
    b.objects = list(a.objects)
objs = {o.name: o for o in bpy.data.objects}
data, heads = bytearray(), []


def put(a):
    while len(data) % 4: data.append(0)
    at = len(data); data.extend(a.tobytes()); return at


def corners(o):
    me = o.data; me.calc_loop_triangles()
    n = len(me.vertices); co = np.empty(n * 3, np.float32); me.vertices.foreach_get("co", co)
    M = np.array(o.matrix_basis); co = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
    L = len(me.loops); vi = np.empty(L, np.int32); me.loops.foreach_get("vertex_index", vi)
    nr = np.empty(L * 3, np.float32); me.corner_normals.foreach_get("vector", nr); nr = nr.reshape(-1, 3) @ M[:3, :3].T
    uv = np.zeros(L * 2, np.float32)
    if me.uv_layers: me.uv_layers[0].data.foreach_get("uv", uv)
    T = len(me.loop_triangles); t = np.empty(T * 3, np.int32); me.loop_triangles.foreach_get("loops", t)
    m = np.empty(T, np.int32); me.loop_triangles.foreach_get("material_index", m)
    flip = lambda v: np.stack([-v[:, 0], v[:, 2], v[:, 1]], 1)  # Blender (faces -Y) to WebGL (faces -Z)
    return flip(co)[vi], flip(nr), uv.reshape(-1, 2), t.reshape(-1, 3), m, vi


def write(label, pos, nor, uv, tri, mat, names, extra):
    """extra: per-corner arrays that travel with the vertex"""
    key = np.concatenate([np.round(pos * 2e4), np.round(nor * 90), np.round(uv * 8192)] + [np.round(e * 255) for e in extra], 1).astype(np.int32)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    order = np.argsort(mat, kind="stable"); idx = inv[tri[order]].ravel(); mat = mat[order]
    seen, rank = np.unique(idx, return_index=True); remap = np.empty(len(first), np.int64); s = seen[np.argsort(rank)]; remap[s] = np.arange(len(s)); idx = remap[idx]; f = first[s]
    groups = [dict(mat=names[k], start=int(np.argmax(mat == k)) * 3, count=int((mat == k).sum()) * 3) for k in np.unique(mat)]
    p, u = pos[f], uv[f]; lo, size = p.min(0), np.maximum(np.ptp(p, 0), 1e-4); ulo, us = u.min(0), np.maximum(np.ptp(u, 0), 1e-4)
    h = dict(name=label, v=len(f), i=len(idx), wide=len(f) > 65535, lo=lo.tolist(), size=size.tolist(), ulo=ulo.tolist(), usize=us.tolist(), groups=groups)
    h["p"] = put(np.round((p - lo) / size * 65535).astype("<u2")); nn = np.zeros((len(f), 4), np.int8); nn[:, :3] = np.round(nor[f] * 127); h["n"] = put(nn)
    h["u"] = put(np.round((u - ulo) / us * 65535).astype("<u2")); h["x"] = put(idx.astype("<u4" if h["wide"] else "<u2"))
    return h, f


if person:
    for lod in range(3):
        o = objs[f"{name}_LOD{lod}"]; pos, nor, uv, tri, mat, vi = corners(o)
        W = np.zeros((len(o.data.vertices), 27), np.float32); g = {x.index: BONES.index(x.name) for x in o.vertex_groups if x.name in BONES}
        for v in o.data.vertices:
            for x in v.groups:
                if x.group in g: W[v.index, g[x.group]] = x.weight
        top = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, top, 1); w /= w.sum(1, keepdims=True)
        h, f = write(f"lod{lod}", pos, nor, uv, tri, mat, [s.material.name.split("_")[-1] for s in o.material_slots], [])
        q = np.round(w * 255).astype(int); q[:, 0] += 255 - q.sum(1)
        h["joints"] = put(top[vi[f]].astype(np.uint8)); h["weights"] = put(q[vi[f]].astype(np.uint8)); heads.append(h)
    rig = json.load(open(f"{chars}/{name}/{name}_rig.json"))["bones"]
    extra = dict(rig=[x for b in BONES for x in rig[b]["head"] + rig[b]["tail"]], height=json.load(open(f"{chars}/{name}/{name}_rig.json"))["height"])
else:
    for lod in range(3):
        P, N, U, T, C, Z = [], [], [], [], [], []; at = 0
        for o in [objs[f"{name}_LOD{lod}"]] + ([x for x in objs.values() if x.name.startswith("Wheel_")] if lod < 2 or True else []):
            pos, nor, uv, tri, mat, _ = corners(o); names = [s.material.name.split(".")[0] for s in o.material_slots]
            cm = np.zeros(len(pos), np.int32); cm[tri.ravel()] = np.repeat(mat, 3)
            tab = np.array([[*CAR[n][0], CAR[n][1], CAR[n][2], n == "CarPaint"] for n in names], np.float32)[cm]
            P.append(pos); N.append(nor); U.append(uv * 0); T.append(tri + at); C.append(tab[:, :3] ** (1 / 2.2)); Z.append(tab[:, 3:]); at += len(pos)
        P, N, U, T, C, Z = map(np.concatenate, (P, N, U, T, C, Z))
        h, f = write(f"lod{lod}", P, N, U, T, np.zeros(len(T), int), ["Car"], [C, Z])
        h["color"] = put(np.round(np.c_[C[f], np.zeros(len(f))] * 255).astype(np.uint8)); h["surface"] = put(np.round(np.c_[Z[f], np.zeros(len(f))] * 255).astype(np.uint8)); heads.append(h)
    extra = dict(box=[P.min(0).tolist(), P.max(0).tolist()])
head = json.dumps(dict(meshes=heads, extra=extra)).encode(); head += b" " * (-len(head) % 4)
open(f"{out}/{name}.bin", "wb").write(np.int32(len(head)).tobytes() + head + data)
print(name, [(h["v"], h["i"] // 3) for h in heads], f"{len(data) / 1e6:.2f} MB", extra.get("box"))
