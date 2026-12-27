"""Renders the generated district in Blender from the dump written by Tools/DotNet/Preview. It shows the same meshes,
textures, layout and poses that Unity uses, but it is NOT a Unity screenshot.

usage: python render_preview.py <dump dir> <Assets/_Project/Art> <blend dir> <out.png> <shot> [width height samples]
"""
import json, math, os, struct, sys
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

DUMP, ART, BLENDS, OUTPNG, SHOT = sys.argv[1:6]
W, H, SPP = (int(x) for x in (sys.argv[6:9] or (1280, 720, 40)))
# metres per texture repeat; the Unity material builder has the same table
TILE = dict(Asphalt=5, Sidewalk=3, Concrete=4, Curb=2, Grass=4, Stucco=4, StuccoWarm=4, Brick=2.08, FacadeConcrete=5, Trim=2, RoofGravel=3, Tactile=.6, Wood=1, Bark=.8, PalmTrunk=1.2,
            Awning=1.6, RoadPaint=2.5, RoadPaintYellow=2.5, CurtainGlass=8, MetalPainted=1, MetalGalvanized=1, MetalDark=1, PanelDark=2, PlasticRed=2, PlasticBlue=1, PlasticGreen=1, PaintYellow=1, Leaves=.5)
TEX = f"{ART}/Textures"
EMIT = dict(LampGlass=((1, .93, .8), 1.2), SignalRed=((1, .06, .03), 5), SignalAmber=((.16, .09, .01), .1), SignalGreen=((.01, .12, .05), .1), SignalWalk=((.1, .1, .1), .1), SignalStop=((1, .28, .05), 4))
PAINTS = [(.72, .73, .74), (.03, .032, .036), (.36, .37, .39), (.55, .56, .57), (.045, .1, .24), (.36, .025, .025), (.8, .79, .75), (.09, .14, .11)]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
B = lambda p: Vector((p[0], p[2], p[1]))  # Unity to Blender: swap up and forward


def material(name):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    if name in EMIT:
        c, e = EMIT[name]
        b.inputs["Base Color"].default_value = (*c, 1); b.inputs["Emission Color"].default_value = (*c, 1); b.inputs["Emission Strength"].default_value = e; return m
    uv = nt.nodes.new("ShaderNodeUVMap"); mp = nt.nodes.new("ShaderNodeMapping"); t = 1 / TILE.get(name, 1); mp.inputs["Scale"].default_value = (t, t, 1); nt.links.new(uv.outputs[0], mp.inputs[0])
    def tex(suffix, data=False):
        for ext in ("jpg", "png"):
            f = f"{TEX}/{name}_{suffix}.{ext}"
            if os.path.exists(f):
                n = nt.nodes.new("ShaderNodeTexImage"); n.image = bpy.data.images.load(f, check_existing=True)
                if data:
                    n.image.colorspace_settings.name = "Non-Color"
                nt.links.new(mp.outputs[0], n.inputs[0]); return n
    a = tex("Albedo"); nt.links.new(a.outputs[0], b.inputs["Base Color"])
    if a.image.filepath.endswith("png"):
        nt.links.new(a.outputs[1], b.inputs["Alpha"])
    k = tex("Mask", True)
    if k:
        inv = nt.nodes.new("ShaderNodeInvert"); nt.links.new(k.outputs[1], inv.inputs[1]); nt.links.new(inv.outputs[0], b.inputs["Roughness"])
        sep = nt.nodes.new("ShaderNodeSeparateColor"); nt.links.new(k.outputs[0], sep.inputs[0]); nt.links.new(sep.outputs[0], b.inputs["Metallic"])
    n = tex("Normal", True)
    if n:
        nm = nt.nodes.new("ShaderNodeNormalMap"); nt.links.new(n.outputs[0], nm.inputs[1]); nt.links.new(nm.outputs[0], b.inputs["Normal"])
    if name in ("Leaves", "PalmLeaf"):
        # URP uses the stored normal on both sides of a card; Cycles flips it on the back, so flip it again
        g = nt.nodes.new("ShaderNodeNewGeometry"); sc_ = nt.nodes.new("ShaderNodeVectorMath"); sc_.operation = "SCALE"; ma = nt.nodes.new("ShaderNodeMath"); ma.operation = "MULTIPLY_ADD"; ma.inputs[1].default_value = -2; ma.inputs[2].default_value = 1
        nt.links.new(g.outputs["Backfacing"], ma.inputs[0]); nt.links.new(g.outputs["Normal"], sc_.inputs[0]); nt.links.new(ma.outputs[0], sc_.inputs["Scale"]); nt.links.new(sc_.outputs[0], b.inputs["Normal"])
        b.inputs["Transmission Weight"].default_value = 0; b.inputs["Subsurface Weight"].default_value = 0
        tl = nt.nodes.new("ShaderNodeBsdfTranslucent"); ad = nt.nodes.new("ShaderNodeMixShader"); tr = nt.nodes.new("ShaderNodeBsdfTransparent"); cut = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(a.outputs[0], tl.inputs[0]); b.inputs["Alpha"].default_value = 1
        for l in list(b.inputs["Alpha"].links): nt.links.remove(l)
        ad.inputs[0].default_value = .45; nt.links.new(b.outputs[0], ad.inputs[1]); nt.links.new(tl.outputs[0], ad.inputs[2])
        th = nt.nodes.new("ShaderNodeMath"); th.operation = "GREATER_THAN"; th.inputs[1].default_value = .4; nt.links.new(a.outputs[1], th.inputs[0]); nt.links.new(th.outputs[0], cut.inputs[0])
        nt.links.new(tr.outputs[0], cut.inputs[1]); nt.links.new(ad.outputs[0], cut.inputs[2]); nt.links.new(cut.outputs[0], next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL").inputs[0])
    e = tex("Emission")
    if e:
        nt.links.new(e.outputs[0], b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = .3 if name == "Storefront" else .25
    return m


def mesh(name):
    if name in bpy.data.meshes:
        return bpy.data.meshes[name]
    raw = open(f"{DUMP}/{name}.ulm", "rb").read(); o = 4; n = struct.unpack_from("<i", raw)[0]
    def take(c):
        nonlocal o
        a = np.frombuffer(raw, "<f4", n * c, o).reshape(n, c); o += n * c * 4; return a
    pos, nor, uv = take(3), take(3), take(2)
    k = struct.unpack_from("<i", raw, o)[0]; o += 4
    tris, mats, slots = [], [], []
    for i in range(k):
        l = raw[o]; s = raw[o + 1:o + 1 + l].decode(); o += 1 + l
        c = struct.unpack_from("<i", raw, o)[0]; o += 4
        tris.append(np.frombuffer(raw, "<i4", c, o).reshape(-1, 3)); o += c * 4
        mats += [i] * (c // 3); slots.append(s)
    t = np.concatenate(tris)[:, ::-1]  # swapping axes mirrors the scene, so the winding flips
    me = bpy.data.meshes.new(name); me.vertices.add(n); me.vertices.foreach_set("co", pos[:, [0, 2, 1]].ravel())
    me.loops.add(t.size); me.loops.foreach_set("vertex_index", t.ravel()); me.polygons.add(len(t)); me.polygons.foreach_set("loop_start", np.arange(0, t.size, 3))
    for s in slots:
        me.materials.append(material(s))
    me.polygons.foreach_set("material_index", mats); me.uv_layers.new(name="UVMap").data.foreach_set("uv", uv[t.ravel()].ravel())
    me.update(calc_edges=True); me.normals_split_custom_set(nor[t.ravel()][:, [0, 2, 1]].tolist())
    return me


def place(me, p=(0, 0, 0), yaw=0):
    o = bpy.data.objects.new(me.name, me); sc.collection.objects.link(o); o.location = B(p); o.rotation_euler.z = -math.radians(yaw); return o


S = json.load(open(f"{DUMP}/scene.json"))
if SHOT != "poses":
    for f in os.listdir(DUMP):
        if f.startswith(("street_", "buildings_")):
            place(mesh(f[:-4]))
    for i in S["instances"]:
        place(mesh(i["mesh"]), i["p"], i["yaw"])

cars = {}
def car(model, paint):
    if (model, paint) not in cars:
        n = ("Sedan", "Suv", "Pickup")[model]
        with bpy.data.libraries.load(f"{BLENDS}/{n}.blend") as (a, b):
            b.objects = [o for o in a.objects if "LOD1" not in o and "LOD2" not in o]
        for o in b.objects:
            for s in o.material_slots:
                if s.material.name.startswith("CarPaint"):
                    s.material = s.material.copy(); q = next(x for x in s.material.node_tree.nodes if x.type == "BSDF_PRINCIPLED"); q.inputs["Base Color"].default_value = (*PAINTS[paint], 1)
        cars[model, paint] = [(o.data, o.location.copy(), [s.material for s in o.material_slots]) for o in b.objects]
    return cars[model, paint]
if SHOT != "poses":
    for c in S["cars"]:
        # Blender models face -Y; in Unity they face +Z, which this preview maps to +Y
        M = Matrix.Translation(B(c["p"])) @ Matrix.Rotation(-math.radians(c["yaw"]) + math.pi, 4, "Z")
        for me, loc, _ in car(c["model"], c["paint"]):
            o = bpy.data.objects.new("car", me); sc.collection.objects.link(o); o.matrix_world = M @ Matrix.Translation(loc)


def person(d, at=None, yaw=None, lod=0):
    n = d["name"]
    with bpy.data.libraries.load(f"{BLENDS}/{n}.blend") as (a, b):
        b.objects = [f"{n}_LOD{lod}", "Rig"]
    ob, rig = b.objects if b.objects[0].type == "MESH" else b.objects[::-1]
    sc.collection.objects.link(ob); sc.collection.objects.link(rig)
    # characters face -Y with their left at +X in Blender; Unity character space has left at -X and faces +Z
    C = Matrix(((-1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
    for bone in rig.pose.bones:
        k = d["bones"][bone.name]; x, y, z, w = k["q"]
        R = Quaternion((w, x, y, z)).to_matrix().to_4x4()
        delta = Matrix.Translation(k["p"]) @ R @ Matrix.Translation(-Vector(k["h"]))
        bone.matrix = C @ delta @ C.inverted() @ bone.bone.matrix_local
        bpy.context.view_layer.update()
    rig.matrix_world = Matrix.Translation(B(at or d["p"])) @ Matrix.Rotation(-math.radians(d["yaw"] if yaw is None else yaw) + math.pi, 4, "Z")
    return rig


def look(eye, target, lens=30):
    c = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(c); sc.camera = c; c.data.lens = lens; c.data.clip_end = 900
    c.location = B(eye); c.rotation_euler = (B(target) - B(eye)).to_track_quat("-Z", "Y").to_euler()


blocks = {(b["Column"], b["Row"]): b["kerb"] for b in S["blocks"]}
k = blocks[(1, 1)]
SHOTS = {
    # eye, target, lens, player position and yaw
    "third": ((k[0] - 1.2 + 3.55, 2.05, k[1] - 14.6), (k[0] + 2.0, 1.35, k[1] + 6), 26, ((k[0] + 1.75, .0, k[1] - 11.4), 4)),
    "street": ((k[0] + 3.2, 1.75, k[1] + 4), (k[0] - 2.5, 3.2, k[3] + 30), 24, None),
    "aerial": ((S["playable"][0] - 10, 74, S["playable"][1] - 40), (0, 0, 0), 27, None),
    "corner": ((k[2] + 9.0, 1.7, k[1] - 9.5), (k[0] + 20, 7.5, k[1] + 10), 22, None),
    "park": ((blocks[(0, 2)][0] + 7, 2.2, blocks[(0, 2)][1] + 7), (blocks[(0, 2)][2] - 20, 1.8, blocks[(0, 2)][3] - 20), 24, None),
}
if SHOT == "poses":
    bpy.ops.mesh.primitive_plane_add(size=60); bpy.context.object.data.materials.append(material("Concrete"))
    for d in S["line"]:
        person(d)
    look((5, 1.5, -8.2), (5, .92, 0), 26)
else:
    eye, target, lens, pl = SHOTS[SHOT]
    if pl:
        person(S["player"], *pl)
    near = sorted(S["people"], key=lambda d: (Vector(d["p"]) - Vector(eye)).length)
    for d in near[:26]:
        person(d, lod=0 if (Vector(d["p"]) - Vector(eye)).length < 22 else 1)
    look(eye, target, lens)

w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; nt = w.node_tree
sky = nt.nodes.new("ShaderNodeTexSky"); sky.sun_elevation = math.radians(40); sky.sun_rotation = math.radians(215); sky.sun_disc = False
nt.links.new(sky.outputs[0], nt.nodes["Background"].inputs[0]); nt.nodes["Background"].inputs[1].default_value = .2
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sun.data.energy = 5.2; sun.data.angle = .012; sun.data.color = (1, .87, .72); sc.collection.objects.link(sun)
sun.rotation_euler = Vector((.569, .513, -.643)).to_track_quat("-Z", "Y").to_euler() if SHOT != "poses" else Vector((.4, .7, -.7)).to_track_quat("-Z", "Y").to_euler()
sc.render.engine = "CYCLES"; sc.cycles.samples = SPP; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 5; sc.cycles.transparent_max_bounces = 12
sc.view_settings.exposure = .75; sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"
sc.render.resolution_x, sc.render.resolution_y, sc.render.filepath = W, H, OUTPNG
bpy.ops.render.render(write_still=True)
