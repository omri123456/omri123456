"""Builds the game's rigged humans from MakeHuman CC0 data files (data only; no third-party code is run).

usage: python build_characters.py <ara3d-data assets dir> <output dir> [name ...]

Per character: morph the base body, fit clothes/hair/shoes to it, drop skin hidden under clothes, collapse
MakeHuman's 163 bones to a mobile rig, weight everything, make LOD0-2 and write FBX + textures.
Coordinates here are MakeHuman's: metres, +Y up, facing +Z, the character's left is +X.
"""
import gzip, json, os, struct, sys
import numpy as np
from PIL import Image

DT = {"Uint32Array": "<u4", "Uint16Array": "<u2", "Uint8Array": "u1", "Float32Array": "<f4"}


def load_pack(path):
    raw = gzip.decompress(open(path, "rb").read())
    assert raw[:4] == b"MHP1", path
    n = struct.unpack("<I", raw[4:8])[0]
    head = json.loads(raw[8:8 + n])
    # array offsets count from the first 4-byte boundary after the header
    start = (8 + n + 3) & ~3
    arrays = {a["name"]: np.frombuffer(raw, DT[a["type"]], a["length"], start + a["offset"]) for a in head["arrays"]}
    return head["meta"], arrays


# ---- rig -------------------------------------------------------------------------------------------------------
# game bone: (parent, head joint, tail joint, MakeHuman bones whose weights it takes)
def side(s):
    return {
        f"Clavicle.{s}": ("Chest", f"clavicle.{s}____head", f"upperarm01.{s}____head", [f"clavicle.{s}", f"shoulder01.{s}"]),
        f"UpperArm.{s}": (f"Clavicle.{s}", f"upperarm01.{s}____head", f"lowerarm01.{s}____head", [f"upperarm01.{s}", f"upperarm02.{s}"]),
        f"LowerArm.{s}": (f"UpperArm.{s}", f"lowerarm01.{s}____head", f"wrist.{s}____head", [f"lowerarm01.{s}", f"lowerarm02.{s}"]),
        f"Hand.{s}": (f"LowerArm.{s}", f"wrist.{s}____head", f"finger3-1.{s}____head", [f"wrist.{s}"] + [f"metacarpal{i}.{s}" for i in range(1, 5)]),
        f"Fingers1.{s}": (f"Hand.{s}", f"finger3-1.{s}____head", f"finger3-2.{s}____head", [f"finger{i}-1.{s}" for i in range(2, 6)]),
        f"Fingers2.{s}": (f"Fingers1.{s}", f"finger3-2.{s}____head", f"finger3-3.{s}____tail", [f"finger{i}-{j}.{s}" for i in range(2, 6) for j in (2, 3)]),
        f"Thumb.{s}": (f"Hand.{s}", f"finger1-1.{s}____head", f"finger1-3.{s}____tail", [f"finger1-{j}.{s}" for j in (1, 2, 3)]),
        f"UpperLeg.{s}": ("Hips", f"upperleg01.{s}____head", f"lowerleg01.{s}____head", [f"pelvis.{s}", f"upperleg01.{s}", f"upperleg02.{s}"]),
        f"LowerLeg.{s}": (f"UpperLeg.{s}", f"lowerleg01.{s}____head", f"foot.{s}____head", [f"lowerleg01.{s}", f"lowerleg02.{s}"]),
        f"Foot.{s}": (f"LowerLeg.{s}", f"foot.{s}____head", f"toe2-1.{s}____head", [f"foot.{s}"]),
        f"Toes.{s}": (f"Foot.{s}", f"toe2-1.{s}____head", f"toe2-3.{s}____tail", [f"toe{i}-{j}.{s}" for i in range(1, 6) for j in (1, 2, 3)]),
    }


RIG = {
    "Hips": (None, "root____head", "spine04____head", ["root", "spine05"]),
    "Spine": ("Hips", "spine04____head", "spine02____head", ["spine04", "spine03"]),
    "Chest": ("Spine", "spine02____head", "neck01____head", ["spine02", "spine01", "breast.L", "breast.R"]),
    "Neck": ("Chest", "neck01____head", "head____head", ["neck01", "neck02", "neck03"]),
    "Head": ("Neck", "head____head", "head____tail", ["head"]),
    **side("L"), **side("R"),
}

# ---- cast ------------------------------------------------------------------------------------------------------
CAST = {
    # stature is the standing height in metres; plain = (texture boxes as fractions, colour) painted over printed logos
    "Player": dict(g="male", eth={"caucasian": .7, "african": .3}, muscle=.45, weight=-.1, stature=1.83, skin="young_caucasian_male2", eyes="brown", outfit="male_casualsuit05", shoes="shoes02", hair="short02", brow="eyebrow001"),
    "Ped_A": dict(g="female", eth={"caucasian": 1}, muscle=.1, weight=-.2, stature=1.68, skin="young_caucasian_female", eyes="green", outfit="female_sportsuit01_racer", shoes="shoes05", hair="ponytail01", brow="eyebrow006"),
    "Ped_B": dict(g="male", eth={"african": 1}, muscle=.4, weight=.1, stature=1.86, skin="young_african_male", eyes="darkbrown", outfit="male_casualsuit06", shoes="shoes04", hair="short04", brow="eyebrow002", plain=([(0, 0, 1, .42)], (168, 164, 154))),
    "Ped_C": dict(g="male", eth={"asian": 1}, muscle=0, weight=0, stature=1.74, skin="middleage_asian_male", eyes="darkbrown", outfit="male_elegantsuit01", shoes="shoes01", hair="short01", brow="eyebrow003"),
    "Ped_D": dict(g="female", eth={"african": .8, "caucasian": .2}, muscle=.1, weight=.25, stature=1.67, skin="young_african_female", eyes="brown", outfit="female_casualsuit01", shoes="shoes05", hair="afro01", brow="eyebrow007", plain=([(0, 0, 1, .43), (.72, .56, 1, .86)], (150, 52, 44))),
    "Ped_E": dict(g="male", eth={"caucasian": 1}, muscle=.1, weight=.6, stature=1.79, skin="middleage_caucasian_male", eyes="blue", outfit="male_worksuit01", shoes="shoes06", hair="short04", brow="eyebrow004"),
    "Ped_F": dict(g="female", eth={"asian": .8, "caucasian": .2}, muscle=0, weight=-.1, stature=1.64, skin="young_asian_female", eyes="darkbrown", outfit="female_elegantsuit01", shoes="shoes03", hair="bob01", brow="eyebrow008"),
    "Ped_G": dict(g="male", eth={"caucasian": .6, "asian": .4}, muscle=.2, weight=-.3, stature=1.77, skin="young_caucasian_male", eyes="brown", outfit="male_casualsuit03", shoes="shoes02", hair="short01", brow="eyebrow005"),
}


class Human:
    def __init__(self, src, spec):
        self.src, self.spec = src, spec
        self.catalog = json.load(open(f"{src}/catalog.json"))
        self.meta, self.a = load_pack(f"{src}/base.pack")
        self.v = self.a["positions"].reshape(-1, 3).astype(np.float64).copy()
        self.tm, self.t = load_pack(f"{src}/targets.pack")
        self.morph()

    def target(self, name, w):
        if abs(w) < 1e-4 or name not in self.tm["targets"]:
            if name not in self.tm["targets"]:
                raise KeyError(name)
            return
        o, n, s = self.tm["targets"][name]
        if n == 0:
            return  # an average target holds no offsets
        t = self.t
        d = np.stack([(t[f"{c}lo"][o:o + n].astype(np.int32) | (t[f"{c}hi"][o:o + n].astype(np.int32) << 8)) for c in "xyz"], 1)
        d = np.cumsum(d, 0).astype(np.uint16).astype(np.int16)  # stored as 16-bit differences too
        idx = np.cumsum(t["idx"][o:o + n].astype(np.int64))  # vertex indices are stored as differences
        np.add.at(self.v, idx, d * s * w)

    @staticmethod
    def axis(x, lo, mid, hi):
        return {lo: max(0, -x), mid: 1 - abs(x), hi: max(0, x)}

    def morph(self):
        s = self.spec
        g = s["g"]
        for e, w in s["eth"].items():
            self.target(f"macrodetails/{e}-{g}-young", w)
        for m, mw in self.axis(s["muscle"], "minmuscle", "averagemuscle", "maxmuscle").items():
            for f, fw in self.axis(s["weight"], "minweight", "averageweight", "maxweight").items():
                w = mw * fw
                if w <= 1e-4:
                    continue
                self.target(f"macrodetails/universal-{g}-young-{m}-{f}", w)
                self.target(f"macrodetails/proportions/{g}-young-{m}-{f}-idealproportions", w * .6)

    def joint(self, name):
        return self.v[self.meta["joints"][name]].mean(0)

    def bone_weights(self):
        names = [b["name"] for b in self.meta["bones"]]
        parent = {b["name"]: b["parent"] for b in self.meta["bones"]}
        owner = {m: i for i, (_, r) in enumerate(RIG.items()) for m in r[3]}
        game = list(RIG)
        remap = []
        for n in names:
            m = n
            while m is not None and m not in owner:
                m = parent.get(m)
            remap.append(owner[m] if m else game.index("Head"))
        W = np.zeros((len(self.v), len(game)))
        off = self.a["wOff"]
        rows = np.repeat(np.arange(len(self.v)), np.diff(off.astype(np.int64)))
        np.add.at(W, (rows, np.array(remap)[self.a["wBone"]]), self.a["wVal"])
        return W / np.maximum(W.sum(1, keepdims=True), 1e-6)

    def item(self, group, id_):
        for e in self.catalog[group]:
            if e["id"] == id_:
                return e
        raise KeyError((group, id_))

    def proxy(self, file):
        m, a = load_pack(f"{self.src}/{file}")
        ref, w = a["refs"].reshape(-1, 3), a["weights"].reshape(-1, 3)
        sc = np.array([abs(self.v[p][k] - self.v[q][k]) / d for k, (p, q, d) in enumerate(m["scale"])])
        pos = (self.v[ref] * w[..., None]).sum(1) + a["offsets"].reshape(-1, 3) * sc
        W = (self.W[ref] * np.maximum(w, 0)[..., None]).sum(1)
        W /= np.maximum(W.sum(1, keepdims=True), 1e-6)
        n = a["faceSizes"].astype(int)
        s = np.concatenate([[0], np.cumsum(n)])
        faces = [a["faceVerts"][s[i]:s[i + 1]].tolist() for i in range(len(n))]
        fuv = [a["faceUVs"][s[i]:s[i + 1]].tolist() for i in range(len(n))]
        return dict(pos=pos, W=W, faces=faces, fuv=fuv, uv=a["uvs"].reshape(-1, 2), delete=a["deleteVerts"])

    def body(self, hidden):
        fv, fu = self.a["faceVerts"].reshape(-1, 4), self.a["faceUVs"].reshape(-1, 4)
        hid = np.zeros(len(self.v), bool)
        hid[hidden] = True
        keep = ~hid[fv].all(1)
        faces = [list(dict.fromkeys(f)) if len(set(f)) < 4 else f for f in fv[keep].tolist()]
        fuv = [u[:len(f)] for u, f in zip(fu[keep].tolist(), faces)]
        return dict(pos=self.v, W=self.W, faces=faces, fuv=fuv, uv=self.a["uvs"].reshape(-1, 2))

    def parts(self):
        s = self.spec
        self.W = self.bone_weights()
        out, hidden = [], []
        for group, id_, mat in (("outfits", s["outfit"], "Outfit"), ("shoes", s["shoes"], "Shoes"), ("hair", s["hair"], "Hair"),
                                ("eyebrows", s["brow"], "Brows"), ("eyelashes", "eyelashes01", "Lashes")):
            e = self.item(group, id_)
            p = self.proxy(e["file"])
            p.update(mat=mat, info=e["material"])
            hidden += p["delete"].tolist()
            out.append(p)
        eyes = self.proxy("proxies/eyes_low-poly.pack")
        eyes.update(mat="Eyes", info=self.item("eyes", s["eyes"])["material"])
        skin = self.body(np.array(hidden, int))
        info = dict(self.item("skins", s["skin"])["material"])
        skin.update(mat="Skin", info=info)
        return [skin, eyes] + out


def texture(src, file, dst, size, alpha=False, plain=None):
    im = Image.open(f"{src}/textures/{file}")
    im = im.convert("RGBA" if alpha else "RGB")
    if plain:
        a = np.array(im, np.float32)
        rng = np.random.default_rng(5)
        for x0, y0, x1, y1 in plain[0]:
            box = a[int(y0 * im.height):int(y1 * im.height), int(x0 * im.width):int(x1 * im.width)]
            weave = rng.normal(1, .045, box.shape[:2])[..., None]
            box[:] = np.array(plain[1]) * weave
        im = Image.fromarray(a.clip(0, 255).astype(np.uint8))
    if max(im.size) > size:
        im = im.resize((min(size, im.width), min(size, im.height)), Image.LANCZOS)
    im.save(dst, **({} if alpha else dict(quality=88)))


def build(src, out, name):
    import bpy
    from mathutils import Vector
    spec = CAST[name]
    h = Human(src, spec)
    parts = h.parts()
    ground = min(p["pos"][np.unique(np.concatenate([np.array(f) for f in p["faces"]]))][:, 1].min() for p in parts)
    top = parts[0]["pos"][:13380, 1].max()
    S = spec["stature"] / (top - ground)  # MakeHuman works in decimetres; this also sets the standing height
    conv = lambda p: Vector((p[0] * S, -p[2] * S, (p[1] - ground) * S))  # to Blender: Z up, facing -Y

    bpy.ops.wm.read_factory_settings(use_empty=True)
    d = f"{out}/{name}"
    os.makedirs(d, exist_ok=True)

    arm = bpy.data.objects.new("Rig", bpy.data.armatures.new("Rig"))
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    for b, (par, hd, tl, _) in RIG.items():
        e = arm.data.edit_bones.new(b)
        e.head, e.tail = conv(h.joint(hd)), conv(h.joint(tl))
        if par:
            e.parent = arm.data.edit_bones[par]
    bpy.ops.object.mode_set(mode="OBJECT")

    verts, faces, uvs, mats, W = [], [], [], [], []
    slots = []
    for p in parts:
        used = np.unique(np.concatenate([np.array(f) for f in p["faces"]]))
        remap = np.full(len(p["pos"]), -1)
        remap[used] = np.arange(len(used)) + len(verts)
        verts += [conv(q) for q in p["pos"][used]]
        W.append(p["W"][used])
        faces += [[int(remap[i]) for i in f] for f in p["faces"]]
        uvs += [tuple(p["uv"][i]) for f in p["fuv"] for i in f]
        mats += [len(slots)] * len(p["faces"])
        m = bpy.data.materials.new(f"{name}_{p['mat']}")
        slots.append(m)
        info = p["info"]
        alpha = p["mat"] in ("Hair", "Brows", "Lashes", "Eyes")
        tex = f"{name}_{p['mat']}_Albedo.{'png' if alpha else 'jpg'}"
        texture(src, info["diffuse"], f"{d}/{tex}", 2048 if p["mat"] in ("Skin", "Outfit") and name == "Player" else 1024 if p["mat"] in ("Skin", "Outfit", "Hair") else 512, alpha,
                spec.get("plain") if p["mat"] == "Outfit" else None)
        m.use_nodes = True
        nt = m.node_tree
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        img = nt.nodes.new("ShaderNodeTexImage")
        img.image = bpy.data.images.load(f"{d}/{tex}")
        nt.links.new(img.outputs[0], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = info["roughness"]
        if alpha:
            nt.links.new(img.outputs[1], bsdf.inputs["Alpha"])
        if info.get("normal"):
            nf = f"{name}_{p['mat']}_Normal.jpg"
            texture(src, info["normal"], f"{d}/{nf}", 1024)
            ni = nt.nodes.new("ShaderNodeTexImage"); ni.image = bpy.data.images.load(f"{d}/{nf}"); ni.image.colorspace_settings.name = "Non-Color"
            nm = nt.nodes.new("ShaderNodeNormalMap")
            nt.links.new(ni.outputs[0], nm.inputs[1]); nt.links.new(nm.outputs[0], bsdf.inputs["Normal"])
    W = np.concatenate(W)
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    for m in slots:
        me.materials.append(m)
    me.polygons.foreach_set("material_index", mats)
    me.polygons.foreach_set("use_smooth", [True] * len(faces))
    me.uv_layers.new(name="UVMap").data.foreach_set("uv", np.array(uvs, np.float32).ravel())
    if me.validate():
        print("  note: mesh had invalid faces, repaired")
    order = np.argsort(-W, 1)[:, :4]
    lods = []
    for lod, ratio in enumerate((1, .4, .12)):
        ob = bpy.data.objects.new(f"{name}_LOD{lod}", me if lod == 0 else me.copy())
        bpy.context.scene.collection.objects.link(ob)
        groups = [ob.vertex_groups.new(name=b) for b in RIG]
        for i in range(len(W)):
            ws = W[i, order[i]]
            ws = ws / ws.sum()
            for b, w in zip(order[i], ws):
                if w > .005:
                    groups[b].add([i], float(w), "REPLACE")
        if ratio < 1:
            dm = ob.modifiers.new("Decimate", "DECIMATE"); dm.ratio = ratio
            bpy.context.view_layer.objects.active = ob
            ob.select_set(True)
            bpy.ops.object.modifier_apply(modifier="Decimate")
            ob.select_set(False)
        ob.parent = arm
        ob.modifiers.new("Armature", "ARMATURE").object = arm
        ob.data.calc_loop_triangles()
        lods.append(len(ob.data.loop_triangles))
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.fbx(filepath=f"{d}/{name}.fbx", use_selection=True, add_leaf_bones=False, bake_anim=False,
                             apply_scale_options="FBX_SCALE_UNITS", axis_forward="-Z", axis_up="Y", mesh_smooth_type="FACE", path_mode="STRIP")
    # bind-pose joints in Unity space (left-handed: x is mirrored), read by the .NET animation tests and the preview renderer
    U = lambda p: [round(-p[0] * S, 5), round((p[1] - ground) * S, 5), round(p[2] * S, 5)]
    rig = {b: dict(parent=r[0], head=U(h.joint(r[1])), tail=U(h.joint(r[2]))) for b, r in RIG.items()}
    height = top
    json.dump(dict(name=name, height=round((height - ground) * S, 3), triangles=lods, bones=rig), open(f"{d}/{name}_rig.json", "w"), indent=1)
    bpy.ops.wm.save_as_mainfile(filepath=f"{os.environ.get('UL_BLEND_DIR', d)}/{name}.blend") if os.environ.get("UL_BLEND_DIR") else None
    print(name, "height", round((height - ground) * S, 3), "tris", lods, flush=True)


if __name__ == "__main__":
    src, out = sys.argv[1:3]
    for n in sys.argv[3:] or CAST:
        build(src, out, n)
