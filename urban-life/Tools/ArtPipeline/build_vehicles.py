"""Original car models, built from body profiles: a subdivided shell, an inset glasshouse, cut wheel arches, shut lines and wheels.

usage: python build_vehicles.py <output dir> [Sedan Suv Pickup]
Modelled with +X forward, +Y left, +Z up; turned at the end to face -Y, which the FBX exporter maps to Unity's +Z.
"""
import math, os, sys
import bpy  # must load before bmesh
import bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

MATS = ["CarPaint", "CarGlass", "CarTrim", "CarChrome", "CarRubber", "CarHeadlight", "CarTaillight", "CarIndicator", "CarInterior", "CarPlate", "CarRim"]

# station: x, half width, underside, shoulder height, top height
SPECS = {
    "Sedan": dict(wheel=.335, tyre=.225, axles=(1.42, -1.38), track=.80,
        body=[(2.36, .60, .30, .50, .56), (2.30, .74, .22, .60, .67), (2.05, .86, .19, .67, .76), (1.42, .915, .19, .74, .86), (.85, .925, .19, .80, .95), (0, .93, .19, .84, .97),
              (-.8, .93, .19, .87, .98), (-1.38, .92, .20, .89, .99), (-1.95, .88, .22, .90, 1.0), (-2.30, .80, .27, .86, .97), (-2.40, .66, .36, .72, .82)],
        glass=dict(base=(1.12, -1.72), roof=(.28, -.92), pillars=(-.22, ), z0=.90, z1=1.445, w0=.80, w1=.585), doors=[(.93, -.20), (-.22, -1.08)], hood=1.02, boot=-1.80),
    "Suv": dict(wheel=.375, tyre=.245, axles=(1.42, -1.38), track=.83,
        body=[(2.32, .66, .40, .66, .74), (2.26, .80, .30, .78, .88), (2.02, .91, .26, .86, .98), (1.42, .955, .26, .92, 1.06), (.95, .965, .26, .97, 1.11), (0, .97, .26, 1.00, 1.12),
              (-.8, .97, .26, 1.02, 1.13), (-1.38, .965, .27, 1.04, 1.14), (-1.95, .94, .29, 1.05, 1.14), (-2.24, .88, .33, 1.02, 1.12), (-2.33, .76, .42, .90, 1.02)],
        glass=dict(base=(1.18, -2.24), roof=(.45, -1.88), pillars=(-.15, -1.22), z0=1.05, z1=1.72, w0=.86, w1=.68), doors=[(1.0, -.13), (-.15, -1.10)], hood=1.12, boot=None),
    "Pickup": dict(wheel=.395, tyre=.265, axles=(1.78, -1.78), track=.85,
        body=[(2.78, .72, .44, .74, .84), (2.72, .86, .34, .86, .98), (2.45, .95, .30, .93, 1.06), (1.78, .985, .30, .98, 1.13), (1.30, .99, .30, 1.01, 1.17), (.4, .99, .30, 1.03, 1.18),
              (-.55, .99, .30, 1.04, 1.18), (-1.2, .985, .30, 1.05, 1.18), (-1.78, .985, .31, 1.05, 1.18), (-2.60, .97, .33, 1.05, 1.18), (-2.80, .94, .38, 1.03, 1.16)],
        glass=dict(base=(1.42, -.62), roof=(.72, -.42), pillars=(.22, ), z0=1.10, z1=1.80, w0=.87, w1=.69), doors=[(1.28, .24), (.22, -.52)], hood=1.40, boot=None, bed=(-.78, -2.70)),
}


def mat(name):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    col, rough, metal = {"CarPaint": ((.32, .33, .35), .25, .5), "CarGlass": ((.015, .02, .022), .04, 0), "CarTrim": ((.02, .02, .022), .55, 0), "CarChrome": ((.8, .8, .82), .15, 1),
        "CarRubber": ((.018, .018, .018), .85, 0), "CarHeadlight": ((.82, .85, .88), .08, .3), "CarTaillight": ((.42, .01, .012), .15, 0), "CarIndicator": ((.75, .28, .02), .2, 0),
        "CarInterior": ((.03, .03, .032), .9, 0), "CarPlate": ((.82, .82, .78), .5, 0), "CarRim": ((.52, .53, .55), .3, .9)}[name]
    b.inputs["Base Color"].default_value = (*col, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    if name == "CarPaint":
        b.inputs["Coat Weight"].default_value = 1; b.inputs["Coat Roughness"].default_value = .03
    return m


def obj(name, bm=None):
    me = bpy.data.meshes.new(name)
    for m in MATS:
        me.materials.append(mat(m))
    if bm:
        bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return o


def apply(o, kind, **kw):
    m = o.modifiers.new(kind, kind)
    for k, v in kw.items():
        setattr(m, k, v)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier=m.name)


def grid(bm, rows, closed_ends=False):
    vs = [[bm.verts.new(p) for p in r] for r in rows]
    faces = [[bm.faces.new((a[j], a[j + 1], b[j + 1], b[j])) for j in range(len(a) - 1)] for a, b in zip(vs, vs[1:])]
    if closed_ends:
        bm.faces.new(vs[0][::-1]); bm.faces.new(vs[-1])
    return vs, faces


def shell(s):
    """Lower body: half sections mirrored across the centre line."""
    bm = bmesh.new()
    rows = []
    for x, w, z0, zs, zt in s["body"]:
        half = [(0, z0), (w * .80, z0), (w * .955, z0 + .05), (w * .985, z0 + (zs - z0) * .30), (w, z0 + (zs - z0) * .62), (w * .985, zs - .035), (w * .945, zs + (zt - zs) * .45), (w * .80, zt - .012), (w * .45, zt + .012), (0, zt + .02)]
        ring = [(x, -y, z) for y, z in half] + [(x, y, z) for y, z in half[-2:0:-1]]
        rows.append(ring)
    vs = [[bm.verts.new(p) for p in r] for r in rows]
    n = len(rows[0])
    for a, b in zip(vs, vs[1:]):
        for j in range(n):
            bm.faces.new((a[j], a[(j + 1) % n], b[(j + 1) % n], b[j]))
    bm.faces.new(vs[0][::-1]); bm.faces.new(vs[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # hold the character line along the shoulder and the sill
    crease = bm.edges.layers.float.new("crease_edge")
    for r0, r1 in zip(vs, vs[1:]):
        for j, c in ((5, .55), (n - 5, .55), (2, .5), (n - 2, .5)):
            e = bm.edges.get((r0[j], r1[j]))
            if e:
                e[crease] = c
    o = obj("Body", bm)
    apply(o, "SUBSURF", levels=3, render_levels=3)
    return o


def cut(o, cutter):
    m = o.modifiers.new("Cut", "BOOLEAN"); m.operation = "DIFFERENCE"; m.object = cutter; m.solver = "EXACT"
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.data.objects.remove(cutter)


def arches(o, s):
    for x in s["axles"]:
        for sy in (-1, 1):
            bm = bmesh.new()
            r = s["wheel"] + .055
            bmesh.ops.create_cone(bm, cap_ends=True, segments=40, radius1=r, radius2=r, depth=.62)
            bmesh.ops.transform(bm, matrix=Matrix.Translation((x, sy * (s["track"] + .09), s["wheel"] + .012)) @ Matrix.Rotation(math.pi / 2, 4, "X"), verts=bm.verts)
            for f in bm.faces:
                f.material_index = MATS.index("CarInterior")
            cut(o, obj("Cutter", bm))
    if "bed" in s:
        x0, x1 = s["bed"]; w = .80
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.transform(bm, matrix=Matrix.Translation(((x0 + x1) / 2, 0, 1.2)) @ Matrix.Diagonal((x0 - x1, 2 * w, 1.0, 1)), verts=bm.verts)
        for f in bm.faces:
            f.material_index = MATS.index("CarTrim")
        cut(o, obj("Cutter", bm))


def glasshouse(s):
    g = s["glass"]
    (bx0, bx1), (rx0, rx1), z0, z1, w0, w1 = g["base"], g["roof"], g["z0"], g["z1"], g["w0"], g["w1"]
    cols = [rx0, *g["pillars"], rx1]
    bm = bmesh.new()
    roofz = lambda x: z1 - .035 * ((x - (rx0 + rx1) / 2) / ((rx0 - rx1) / 2)) ** 2
    span = lambda x: (rx0 - x) / (rx0 - rx1)
    basex = lambda x: bx0 + (bx1 - bx0) * (span(x) * .72 + .14)
    # roof, windscreen, rear screen and one pane per door, each inset to leave its frame
    rowsY = (-1, -.5, 0, .5, 1)
    top = [[bm.verts.new((x - .05 * abs(k) ** 2 * (1 if x == rx0 else -1 if x == rx1 else 0), k * w1, roofz(x) - .03 * k * k)) for k in rowsY] for x in cols]
    front = [bm.verts.new((bx0 - .20 * k * k, k * w0 * .93, z0 + .02 * (1 - k * k))) for k in rowsY]
    rear = [bm.verts.new((bx1 + .12 * k * k, k * w0 * .93, z0 + .03 * (1 - k * k))) for k in rowsY]
    screens, sides = [[], []], []
    for a, b in zip(top, top[1:]):
        for j in range(4):
            bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
    for j in range(4):
        screens[0].append(bm.faces.new((front[j], front[j + 1], top[0][j + 1], top[0][j])))
        screens[1].append(bm.faces.new((top[-1][j], top[-1][j + 1], rear[j + 1], rear[j])))
    for k, e in ((0, -1), (4, 1)):
        low = [front[k]] + [bm.verts.new((basex(x), e * w0, z0)) for x in cols[1:-1]] + [rear[k]]
        up = [t[k] for t in top]
        for i in range(len(cols) - 1):
            f = bm.faces.new((low[i], low[i + 1], up[i + 1], up[i]))
            sides.append([f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bm.faces[0].normal.z < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    crease = bm.edges.layers.float.new("crease_edge")
    corner = bm.verts.layers.float.new("crease_vert")
    for f in (x[0] for x in sides):  # straight window tops and upright pillars
        for e in f.edges:
            e[crease] = .8
    for group, inset in [(screens[0], .055), (screens[1], .06)] + [(x, .038) for x in sides]:
        res = bmesh.ops.inset_region(bm, faces=group, thickness=inset, depth=-.012, use_even_offset=True)
        for f in group:
            f.material_index = MATS.index("CarGlass")
        for f in res["faces"]:
            f.material_index = MATS.index("CarTrim") if inset < .05 else MATS.index("CarPaint")
        inner = set(group)
        for f in group:
            for e in f.edges:
                if any(q not in inner for q in e.link_faces):
                    e[crease] = .95
            for v in f.verts:
                if len(group) == 1:
                    v[corner] = .72
    # the frames themselves stay fairly crisp
    for e in bm.edges:
        if e.is_boundary:
            e[crease] = 1
    o = obj("House", bm)
    apply(o, "SUBSURF", levels=2, render_levels=2)
    return o


def rounded(name, size, at, material, bevel=.02, rot=None, segs=2):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.transform(bm, matrix=Matrix.Diagonal((*size, 1)), verts=bm.verts)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(size) * .45), segments=segs, affect="EDGES", profile=.6)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(at) @ (rot or Matrix()), verts=bm.verts)
    for f in bm.faces:
        f.material_index = MATS.index(material); f.smooth = True
    return obj(name, bm)


def conform(tree, name, material, axis, u, v, lift=.006, segs=(8, 4), sign=1):
    """A thin patch laid onto the body: axis x projects from front (sign 1) or rear, y from a side, z from above."""
    bm = bmesh.new(); rows = []
    for i in range(segs[0] + 1):
        r = []
        for j in range(segs[1] + 1):
            a, b = u[0] + (u[1] - u[0]) * i / segs[0], v[0] + (v[1] - v[0]) * j / segs[1]
            o, d = {"x": (Vector((4 * sign, a, b)), Vector((-sign, 0, 0))), "y": (Vector((a, 3 * sign, b)), Vector((0, -sign, 0))), "z": (Vector((a, b, 4)), Vector((0, 0, -1)))}[axis]
            hit, n, _, _ = tree.ray_cast(o, d)
            if hit is None:
                bm.free(); return None
            r.append(hit + n * lift)
        rows.append(r)
    _, faces = grid(bm, rows)
    for r in faces:
        for f in r:
            f.material_index = MATS.index(material); f.smooth = True
            f.normal_update()
            d = {"x": Vector((sign, 0, 0)), "y": Vector((0, sign, 0)), "z": Vector((0, 0, 1))}[axis]
            if f.normal.dot(d) < 0:
                f.normal_flip()
    return obj(name, bm)


def line(tree, pts, axis, sign=1, width=.007):
    out = []
    for (a0, b0), (a1, b1) in zip(pts, pts[1:]):
        n = max(2, int(math.hypot(a1 - a0, b1 - b0) / .05)); prev = None
        bm = bmesh.new(); du, dv = a1 - a0, b1 - b0; L = math.hypot(du, dv); pu, pv = -dv / L * width / 2, du / L * width / 2
        rows = []
        for i in range(n + 1):
            r = []
            for q in (-1, 1):
                a, b = a0 + du * i / n + pu * q, b0 + dv * i / n + pv * q
                o, d = (Vector((a, 3 * sign, b)), Vector((0, -sign, 0))) if axis == "y" else (Vector((a, b, 4)), Vector((0, 0, -1)))
                hit, nn, _, _ = tree.ray_cast(o, d)
                if hit is not None:
                    r.append(hit + nn * .0015)
            if len(r) == 2:
                rows.append(r)
        if len(rows) > 1:
            _, faces = grid(bm, rows)
            want = Vector((0, sign, 0)) if axis == "y" else Vector((0, 0, 1))
            for fr in faces:
                for f in fr:
                    f.material_index = MATS.index("CarInterior"); f.normal_update()
                    if f.normal.dot(want) < 0:
                        f.normal_flip()
            out.append(obj("Line", bm))
        else:
            bm.free()
    return out


def wheel(s):
    r, w = s["wheel"], s["tyre"]; rim = r * .70
    bm = bmesh.new()
    def lathe(profile, material, segs=36):
        rings = []
        for (rad, y) in profile:
            rings.append([bm.verts.new((math.cos(2 * math.pi * k / segs) * rad, y, math.sin(2 * math.pi * k / segs) * rad)) for k in range(segs)])
        for a, b in zip(rings, rings[1:]):
            for k in range(segs):
                f = bm.faces.new((a[k], a[(k + 1) % segs], b[(k + 1) % segs], b[k])); f.material_index = MATS.index(material); f.smooth = True
    h = w / 2  # +Y is the outer side
    lathe([(rim, -h * .8), (r * .93, -h), (r * .985, -h * .82), (r, -h * .5), (r, h * .5), (r * .985, h * .82), (r * .93, h), (rim * 1.02, h * .86), (rim, h * .8)], "CarRubber")
    lathe([(rim, h * .8), (rim * .96, h * .84), (rim * .92, h * .6), (rim * .90, -h * .8)], "CarRim")
    lathe([(rim * .62, -h * .1), (rim * .62, -h * .3), (.02, -h * .3)], "CarChrome", 24)  # brake disc
    lathe([(rim * .24, h * .2), (rim * .22, h * .62), (.02, h * .66)], "CarRim", 20)
    for k in range(5):
        for off in (-.16, .16):
            a = 2 * math.pi * k / 5; pts = []
            for rad, wd, y in ((rim * .16, .024, h * .60), (rim * .55, .017, h * .64), (rim * .95, .021, h * .74)):
                t = a + off * (.55 + rad / rim * .7)
                c = Vector((math.cos(t) * rad, y, math.sin(t) * rad)); q = Vector((-math.sin(t), 0, math.cos(t))) * wd
                pts.append((c, q))
            prof = [[bm.verts.new(p) for p in (c - q + Vector((0, -.03, 0)), c - q * .8, c + q * .8, c + q + Vector((0, -.03, 0)))] for c, q in pts]
            for u, v in zip(prof, prof[1:]):
                for j in range(3):
                    f = bm.faces.new((u[j], u[j + 1], v[j + 1], v[j])); f.material_index = MATS.index("CarRim")
    bmesh.ops.recalc_face_normals(bm, faces=[f for f in bm.faces if f.material_index == MATS.index("CarRubber")])
    for f in bm.faces:  # open parts: point rims and spokes outwards
        if f.material_index != MATS.index("CarRubber"):
            f.normal_update(); c = f.calc_center_median()
            inner = abs(f.normal.y) < .5 and f.material_index == MATS.index("CarRim") and Vector((c.x, 0, c.z)).length > rim * .85
            d = -Vector((c.x, 0, c.z)) if inner else Vector((c.x * .2, 1, c.z * .2))
            if f.normal.dot(d) < 0:
                f.normal_flip()
    return obj("Wheel", bm)


def build(name, out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = SPECS[name]
    body = shell(s)
    whole = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    front, back = s["body"][0], s["body"][-1]
    parts = []
    add = lambda o: parts.append(o) if o else None
    zt, w = s["body"][1][4], s["body"][1][1]
    lamp = zt - (.12 if name == "Sedan" else .16); low = s["body"][1][2]
    for y in (-1, 1):
        a, b = sorted((y * w * .50, y * w * 1.02)); add(conform(whole, "Lamp", "CarHeadlight", "x", (a, b), (lamp - .055, lamp + .05), .012, (12, 5)))
        add(conform(whole, "Ind", "CarIndicator", "x", (a, b), (lamp - .085, lamp - .063), .010, (12, 2)))
        a, b = sorted((y * w * .40, y * w * 1.05)); tz = s["body"][-2][4] - (.17 if name == "Sedan" else .3)
        h = .06 if name == "Sedan" else .14
        add(conform(whole, "Tail", "CarTaillight", "x", (a, b), (tz - h, tz + h * .8), .012, (12, 5), sign=-1))
        a, b = sorted((y * w * .55, y * w * .85)); add(conform(whole, "Fog", "CarTrim", "x", (a, b), (low + .10, low + .20), .008, (6, 3)))
    add(conform(whole, "Grille", "CarTrim", "x", (-w * .46, w * .46), (lamp - .13, lamp + .045), .010, (14, 6)))
    for k in range(4):
        z = lamp - .105 + k * .04; add(conform(whole, "Bar", "CarChrome", "x", (-w * .44, w * .44), (z, z + .010), .018, (14, 1)))
    add(conform(whole, "Intake", "CarTrim", "x", (-w * .5, w * .5), (low + .07, low + .19), .009, (14, 4)))
    add(conform(whole, "PlateF", "CarPlate", "x", (-.15, .15), (low + .22, low + .30), .02, (4, 2)))
    add(conform(whole, "PlateR", "CarPlate", "x", (-.15, .15), (back[3] - .22, back[3] - .08), .014, (4, 2), sign=-1))
    add(conform(whole, "ValanceR", "CarTrim", "x", (-w * .8, w * .8), (s["body"][-2][2] + .06, s["body"][-2][2] + .17), .008, (14, 3), sign=-1))
    zs = s["body"][5][3]
    for y in (-1, 1):
        d0, d1 = s["doors"][0][0], s["doors"][-1][1]; sill = s["body"][5][2] + .13; belt = zs + .06
        rear_foot = max(d1, s["axles"][1] + s["wheel"] + .10)
        for a, b in s["doors"]:
            last = b == d1
            pts = [(a, belt), (a, sill + .06), (a - .05, sill), ((rear_foot if last else b + .02), sill), (b if not last else rear_foot, sill + .10), (b, belt)]
            parts += line(whole, pts, "y", y)
            hx = b + .17; hit = whole.ray_cast(Vector((hx, 3 * y, zs - .10)), Vector((0, -y, 0)))[0]
            if hit:
                parts.append(rounded("Handle", (.17, .035, .026), hit + Vector((0, y * .012, 0)), "CarChrome" if name != "Pickup" else "CarTrim", .01))
        add(conform(whole, "Sill", "CarTrim", "y", (s["axles"][1] + s["wheel"] + .1, s["axles"][0] - s["wheel"] - .1), (sill - .10, sill - .035), .006, (20, 2), sign=y))
        hit = whole.ray_cast(Vector((s["glass"]["base"][0] - .32, 3 * y, zs)), Vector((0, -y, 0)))[0]
        m = hit + Vector((0, y * .09, .155))
        parts.append(rounded("Mirror", (.13, .20, .135), m, "CarPaint", .04, segs=3))
        parts.append(rounded("MirrorGlass", (.012, .165, .10), m + Vector((-.064, 0, 0)), "CarGlass", .004))
        parts.append(rounded("MirrorArm", (.06, .14, .03), m + Vector((.01, -y * .10, -.07)), "CarTrim", .01))
    hw = s["body"][3][1]
    parts += line(whole, [(front[0] - .14, -hw * .62), (s["hood"], -hw * .84), (s["hood"], hw * .84), (front[0] - .14, hw * .62)], "z")
    if s["boot"]:
        parts += line(whole, [(back[0] + .16, -hw * .74), (s["boot"], -hw * .80), (s["boot"], hw * .80), (back[0] + .16, hw * .74)], "z")
    for y in (-.2, .2):
        ex = back[0] + .05
        bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=14, radius1=.032, radius2=.032, depth=.14)
        bmesh.ops.transform(bm, matrix=Matrix.Translation((ex, y * 2.4, back[2] - .06)) @ Matrix.Rotation(math.pi / 2, 4, "Y"), verts=bm.verts)
        for f in bm.faces:
            f.material_index = MATS.index("CarChrome")
        parts.append(obj("Exhaust", bm))
    arches(body, s)
    house = glasshouse(s)
    g = s["glass"]
    if name == "Suv":
        for y in (-1, 1):
            parts.append(rounded("Rail", (2.0, .035, .035), Vector((-.75, y * (g["w1"] - .13), g["z1"] - .012)), "CarTrim", .012))
    apply(body, "DECIMATE", ratio=.40)
    for f in body.data.polygons:
        f.use_smooth = True
    for f in house.data.polygons:
        f.use_smooth = True
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts + [house, body]:
        o.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    turn = Matrix.Rotation(-math.pi / 2, 4, "Z")
    body.data.transform(turn); body.data.set_sharp_from_angle(angle=math.radians(38)); body.name = f"{name}_LOD0"
    tris = []
    for lod, ratio in ((1, .35), (2, .10)):
        o = bpy.data.objects.new(f"{name}_LOD{lod}", body.data.copy()); bpy.context.scene.collection.objects.link(o); apply(o, "DECIMATE", ratio=ratio)
        o.data.calc_loop_triangles(); tris.append(len(o.data.loop_triangles))
    body.data.calc_loop_triangles(); tris.insert(0, len(body.data.loop_triangles))
    wh = wheel(s); wh.data.set_sharp_from_angle(angle=math.radians(40))
    wh.data.calc_loop_triangles(); wt = len(wh.data.loop_triangles)
    for tag, x, y in (("FL", s["axles"][0], 1), ("FR", s["axles"][0], -1), ("RL", s["axles"][1], 1), ("RR", s["axles"][1], -1)):
        o = bpy.data.objects.new(f"Wheel_{tag}", wh.data.copy() if y < 0 else wh.data); bpy.context.scene.collection.objects.link(o)
        o.data.transform(turn if y > 0 and tag == "FL" else (Matrix.Rotation(math.pi / 2, 4, "Z") if y < 0 else Matrix()))
        o.location = turn @ Vector((x, y * s["track"], s["wheel"]))
    bpy.data.objects.remove(wh)
    d = f"{out}/{name}"; os.makedirs(d, exist_ok=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.fbx(filepath=f"{d}/{name}.fbx", use_selection=True, bake_anim=False, apply_scale_options="FBX_SCALE_UNITS", axis_forward="-Z", axis_up="Y", mesh_smooth_type="FACE", path_mode="STRIP")
    if os.environ.get("UL_BLEND_DIR"):
        bpy.ops.wm.save_as_mainfile(filepath=f"{os.environ['UL_BLEND_DIR']}/{name}.blend")
    print(name, "tris", tris, "wheel", wt, flush=True)


if __name__ == "__main__":
    for n in sys.argv[2:] or SPECS:
        build(n, sys.argv[1])
