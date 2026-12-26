"""Glimmer (a dog-sized invented pet) and its woven nest, the level 3 Animal Habitat.

Run: /tmp/bpyenv/bin/python creature_glimmer.py [--out DIR]
Blender Z-up, it faces -Y (glTF +Z), origin on the ground between its feet. Sizes in metres; the shapes and colours
are those of the approved concept renders.

Model: one skinned mesh with materials glimmer_fur (vertex colour; custom attributes _FURLEN and _FLOW drive the
game's shell fur, render/glimmer.ts), glimmer_eye, glimmer_wet (nose, mouth, claws), glimmer_glow (flank spots),
glimmer_lantern (the tail light) and glimmer_glint. Bones the game also turns: head, neck, jaw, lid±1, ear±1,
eartip±1, tail1..4, lantern. Feet are two-bone IK targets, so they stay planted.
Clips: stand, sit, lie, sleep, walk, trot, run, sniff, dig, drop, bow, shake, scratch, pet, belly, bounce.
"""
import bpy, bmesh, math, os, sys, random
from mathutils import Vector, Matrix, Quaternion, noise as mnoise
from mathutils.kdtree import KDTree

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "public", "models", "machines")
if "--out" in sys.argv:
    OUT = sys.argv[sys.argv.index("--out") + 1]
FPS = 30
rng = random.Random(4)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.fps = FPS


def V(*a):
    return Vector(a)


def D(a):
    return math.radians(a)


def lin(c):
    return tuple((x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c)


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def step(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------ materials
def mat(name, rough=0.8, emit=None, spec=0.3):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bs = nt.nodes["Principled BSDF"]
    bs.inputs["Roughness"].default_value = rough
    bs.inputs["Specular IOR Level"].default_value = spec
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Col"
    nt.links.new(vc.outputs["Color"], bs.inputs["Base Color"])
    if emit:
        bs.inputs["Emission Color"].default_value = (*lin(emit), 1)
        bs.inputs["Emission Strength"].default_value = 1.0
    return m


FUR = mat("glimmer_fur", 0.9, spec=0.15)
EYE = mat("glimmer_eye", 0.06, spec=0.7)
WET = mat("glimmer_wet", 0.35, spec=0.45)
GLOW = mat("glimmer_glow", 0.4, emit=(1.0, 0.72, 0.34))
LAMP = mat("glimmer_lantern", 0.2, emit=(1.0, 0.58, 0.18), spec=0.6)
GLINT = mat("glimmer_glint", 0.2, emit=(1.0, 0.98, 0.95))


# ------------------------------------------------------------------ mesh helpers
def link(me, name="o"):
    o = bpy.data.objects.new(name, me)
    sc.collection.objects.link(o)
    return o


def smooth_shade(o):
    for p in o.data.polygons:
        p.use_smooth = True


def ell(c, r, rot=(0, 0, 0), seg=16):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2 + 2, radius=1)
    me = bpy.data.meshes.new("e")
    bm.to_mesh(me)
    bm.free()
    r = r if hasattr(r, "__len__") else (r, r, r)
    M = Matrix.Translation(c) @ Matrix.Rotation(D(rot[2]), 4, "Z") @ Matrix.Rotation(D(rot[1]), 4, "Y") \
        @ Matrix.Rotation(D(rot[0]), 4, "X") @ Matrix.Diagonal((*r, 1))
    me.transform(M)
    o = link(me)
    smooth_shade(o)
    return o


def catmull(pts, radii, n=10):
    pts = [Vector(p) for p in pts]
    path, rad = [], []
    for i in range(len(pts) - 1):
        p0, p1, p2, p3 = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, len(pts) - 1)]
        for k in range(n):
            t = k / n
            path.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                               + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
            rad.append(radii[i] + (radii[i + 1] - radii[i]) * t)
    path.append(pts[-1])
    rad.append(radii[-1])
    return path, rad


def tube(pts, radii, seg=10, n=4):
    path, rad = catmull(pts, radii, n)
    bm = bmesh.new()
    rings, side = [], None
    for i, p in enumerate(path):
        d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        if side is None:
            side = d.cross(V(0, 0, 1) if abs(d.z) < 0.9 else V(1, 0, 0)).normalized()
        else:
            side = (side - d * side.dot(d)).normalized()
        o2 = d.cross(side)
        rings.append([bm.verts.new(p + (side * math.cos(a) + o2 * math.sin(a)) * rad[i])
                      for a in (2 * math.pi * j / seg for j in range(seg))])
    for a, b in zip(rings, rings[1:]):
        for j in range(seg):
            bm.faces.new((a[j], a[(j + 1) % seg], b[(j + 1) % seg], b[j]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("t")
    bm.to_mesh(me)
    bm.free()
    o = link(me)
    smooth_shade(o)
    return o


def join(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    objs[0].name = name
    return objs[0]


def apply_mod(o, name, kind, **kw):
    bpy.context.view_layer.objects.active = o
    md = o.modifiers.new(name, kind)
    for k, v in kw.items():
        setattr(md, k, v)
    bpy.ops.object.modifier_apply(modifier=md.name)


def blob(parts, voxel=0.003, sm=8, name="body"):
    objs = []
    for p in parts:
        if p[0] == "cap":
            _, a, b, ra, rb = p
            a, b = Vector(a), Vector(b)
            n = max(5, int((b - a).length / (min(ra, rb) * 0.35)) + 1)
            for i in range(n + 1):
                u = i / n
                objs.append(ell(a.lerp(b, u), ra + (rb - ra) * u, seg=12))
        else:
            objs.append(ell(p[0], p[1], p[2] if len(p) > 2 else (0, 0, 0), seg=20))
    body = join(objs, name)
    apply_mod(body, "rm", "REMESH", mode="VOXEL", voxel_size=voxel)
    apply_mod(body, "sm", "SMOOTH", factor=0.6, iterations=sm)
    smooth_shade(body)
    return body


def carve(o, centre, radius, depth, axis=None):
    me = o.data
    me.update()
    c = Vector(centre)
    ns = [v.normal.copy() for v in me.vertices]
    for i, v in enumerate(me.vertices):
        d = (v.co - c).length
        if d < radius:
            w = 1 - step(0, 1, d / radius)
            v.co -= (Vector(axis) if axis else ns[i]) * depth * w
    me.update()


def decimate(o, tris):
    n = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if n > tris:
        apply_mod(o, "dec", "DECIMATE", ratio=tris / n)
    smooth_shade(o)


def paint(o, material, col, furlen=None, flow=None):
    """Vertex colour (given as sRGB), fur length (m) and comb direction (Blender axes) from position and normal."""
    me = o.data
    me.update()
    ns = [v.normal.copy() for v in me.vertices]
    cols, lens, flows = [], [], []
    for i, v in enumerate(me.vertices):
        p, n = v.co, ns[i]
        cols += [*lin(col(p, n)), 1.0]
        lens.append(furlen(p, n) if furlen else 0.0)
        f = Vector(flow(p, n)) if flow else V(0, 0, -1)
        f = f - n * f.dot(n)
        f = f.normalized() if f.length > 1e-5 else V(0, 0, 0)
        flows += [f.x, f.z, -f.y]  # glTF axes: the exporter leaves custom attributes as they are
    for a in ("Col", "_furlen", "_flow"):
        if a in me.attributes:
            me.attributes.remove(me.attributes[a])
    me.color_attributes.new("Col", "FLOAT_COLOR", "POINT").data.foreach_set("color", cols)
    me.attributes.new("_furlen", "FLOAT", "POINT").data.foreach_set("value", lens)
    me.attributes.new("_flow", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", flows)
    me.color_attributes.active_color = me.color_attributes["Col"]
    me.materials.clear()
    me.materials.append(material)


# ------------------------------------------------------------------ anatomy (the concept's rest pose, head straight)
COAT, BACK, CREAM = (0.43, 0.42, 0.52), (0.18, 0.18, 0.28), (0.86, 0.80, 0.73)
WARM = (0.58, 0.45, 0.36)
H = V(0.0, -0.205, 0.425)
YAW = Matrix.Rotation(D(7), 3, "X")
T = lambda x, y, z: H + YAW @ V(x, y, z)
Ti = YAW.inverted()


def g_leg(kind, s):
    if kind == "f":
        return [V(s * 0.054, -0.092, 0.248), V(s * 0.058, -0.07, 0.17), V(s * 0.057, -0.095, 0.052),
                V(s * 0.057, -0.108, 0.022)]
    return [V(s * 0.058, 0.125, 0.235), V(s * 0.063, 0.085, 0.168), V(s * 0.062, 0.172, 0.095),
            V(s * 0.062, 0.142, 0.028)]


head_parts = [(T(0, 0.01, 0.01), (0.062, 0.062, 0.058)),
              ("cap", T(0, -0.032, -0.008), T(0, -0.102, -0.016), 0.033, 0.0215)]
for s in (-1, 1):
    head_parts += [(T(s * 0.036, -0.012, -0.02), (0.033, 0.036, 0.031)),
                   (T(s * 0.015, -0.088, -0.022), (0.019, 0.022, 0.018))]
head = blob(head_parts, voxel=0.0024, sm=6, name="head")
EYES = []
for s in (-1, 1):
    look = (YAW @ V(s * 0.36, -1, 0.03)).normalized()
    ec = T(s * 0.0305, -0.049, 0.008)
    carve(head, ec + look * 0.015, 0.023, 0.0078, axis=tuple(look))
    EYES.append((ec, look, s))
for s in (-1, 1):
    carve(head, T(s * 0.02, -0.052, 0.033), 0.022, -0.0032)
decimate(head, 5200)

parts = [
    ((0, -0.082, 0.262), (0.068, 0.082, 0.094), (8, 0, 0)),
    ((0, -0.02, 0.268), (0.068, 0.1, 0.08)),
    ("cap", (0, 0.02, 0.278), (0, 0.11, 0.278), 0.056, 0.053),
    ((0, 0.128, 0.276), (0.064, 0.066, 0.062)),
    ("cap", (0, -0.105, 0.30), tuple(T(0, 0.028, -0.022)), 0.054, 0.04),
    ("cap", (0, -0.13, 0.27), tuple(T(0, 0.0, -0.035)), 0.04, 0.026),
]
for s in (-1, 1):
    for kind in ("f", "h"):
        j = g_leg(kind, s)
        if kind == "f":
            parts.append(((s * 0.052, -0.09, 0.262), (0.028, 0.045, 0.062), (20, 0, 0)))
            radii = ((0.039, 0.025), (0.023, 0.0175), (0.018, 0.019))
            parts.append(((s * 0.057, -0.116, 0.019), (0.027, 0.033, 0.019)))
            tx, ty, dx, r = s * 0.057, -0.136, 0.0105, (0.0068, 0.0105, 0.0095)
        else:
            parts.append(((s * 0.053, 0.125, 0.248), (0.033, 0.052, 0.062), (-22, 0, 0)))
            radii = ((0.04, 0.024), (0.027, 0.017), (0.017, 0.017))
            parts.append(((s * 0.062, 0.13, 0.018), (0.026, 0.033, 0.018)))
            tx, ty, dx, r = s * 0.062, 0.11, 0.01, (0.0065, 0.01, 0.009)
        for i, (ra, rb) in enumerate(radii):
            parts.append(("cap", tuple(j[i]), tuple(j[i + 1]), ra, rb))
        for k in range(4):
            parts.append(((tx + (k - 1.5) * dx, ty + abs(k - 1.5) * 0.004, 0.0105), r))
body = blob(parts, voxel=0.0036, sm=6)
decimate(body, 7000)


def coat(p, n):
    hp = Ti @ (p - H)
    headness = hp.length < 0.11 and hp.z > -0.062
    v = mnoise.noise(p * 38) * 0.5 + mnoise.noise(p * 130) * 0.5
    if headness:
        c = mix(COAT, BACK, step(0.02, 0.055, hp.z) * 0.8)
        blaze = step(0.012, 0.004, abs(hp.x)) * step(-0.03, -0.06, hp.y)
        c = mix(c, BACK, blaze * 0.7)
        c = mix(c, CREAM, step(-0.008, -0.03, hp.z))
        c = mix(c, CREAM, step(-0.055, -0.082, hp.y) * step(0.004, -0.012, hp.z))
        for s in (-1, 1):
            c = mix(c, CREAM, 0.6 * step(0.014, 0.004, (hp - V(s * 0.022, -0.05, 0.036)).length))
    else:
        sad = step(0.30, 0.345, p.z + v * 0.02) * step(-0.14, -0.07, p.y)
        c = mix(COAT, BACK, sad * 0.9)
        c = mix(c, WARM, step(0.03, 0.06, abs(p.x)) * step(0.27, 0.22, p.z) * 0.55)
        c = mix(c, CREAM, step(0.235, 0.175, p.z + v * 0.012) * step(-0.15, 0.3, -n.z + 0.1 - (abs(n.x) - 0.6)))
        c = mix(c, CREAM, step(-0.11, -0.145, p.y) * step(0.37, 0.3, p.z))
        c = mix(c, CREAM, step(0.06, 0.035, p.z + v * 0.012))
    c = mix(c, (c[0] * 0.72, c[1] * 0.7, c[2] * 0.72), max(0, v))
    return tuple(x * 0.85 for x in c)


nose_tip = T(0, -0.122, -0.012)


def head_len(p, n):
    hp = Ti @ (p - H)
    d = (p - nose_tip).length
    near = False
    for ec, look, s in EYES:
        if (p - ec).length < 0.026:
            near = True
            if (p - ec).length < 0.0205:
                return 0.0
    if d < 0.024:
        return 0.0
    base = 0.004 + 0.011 * step(0.03, 0.11, d)
    base += 0.011 * step(0.035, 0.055, abs(hp.x)) * step(0.0, -0.02, hp.z)  # cheek fluff
    return min(base, 0.003) if near else base


def body_len(p, n):
    if p.z < 0.035:
        return 0.004
    if p.z < 0.17 and abs(p.x) > 0.02:
        return 0.006
    ruff = step(-0.06, -0.12, p.y) * step(0.23, 0.27, p.z)
    belly = step(0.23, 0.19, p.z)
    thigh = step(0.1, 0.16, p.y) * step(0.15, 0.22, p.z)
    return 0.014 + 0.016 * ruff + 0.007 * belly + 0.007 * thigh


def body_flow(p, n):
    if p.z < 0.2:
        return V(0, 0.15, -1)
    if p.y < -0.09:
        return V(n.x * 0.3, 0.25, -1)
    return V(0, 1, -0.42)


paint(head, FUR, coat, head_len, lambda p, n: (p - nose_tip) + V(0, 0.02, -0.008))
paint(body, FUR, coat, body_len, body_flow)

# ---- tail
TAIL = [V(0, 0.17, 0.292), V(0.004, 0.25, 0.292), V(0.012, 0.32, 0.335), V(0.012, 0.345, 0.415),
        V(0.006, 0.315, 0.482), V(0.0, 0.265, 0.497)]
tail = tube(TAIL, [0.031, 0.023, 0.018, 0.014, 0.01, 0.007], seg=12, n=5)
tail_path = catmull(TAIL, [0] * 6, 16)[0]
kdp = KDTree(len(tail_path))
for i, q in enumerate(tail_path):
    kdp.insert(q, i)
kdp.balance()


def tail_col(p, n):
    d = (p - TAIL[-1]).length
    c = mix(COAT, BACK, step(0.0, 0.6, n.z + 0.2))
    c = mix(c, CREAM, step(0.02, -0.5, n.z) * 0.6)
    return tuple(x * 0.85 for x in mix(c, BACK, step(0.1, 0.04, d)))


def tail_flow(p, n):
    i = kdp.find(p)[1]
    return (tail_path[min(i + 1, len(tail_path) - 1)] - tail_path[max(i - 1, 0)]).normalized() + V(0, 0, 0.15)


paint(tail, FUR, tail_col,
      lambda p, n: 0.011 + 0.02 * step(0.0, 0.07, (p - TAIL[0]).length) * step(0.02, 0.1, (p - TAIL[-1]).length),
      tail_flow)


# ---- ears
def make_ear(s):
    base = T(s * 0.037, 0.012, 0.03)
    tip = T(s * 0.124, 0.03, 0.163)
    front = (YAW @ V(s * 0.38, -1, 0.06)).normalized()
    d = tip - base
    side = d.cross(front).normalized()
    front = side.cross(d).normalized()
    if front.dot(YAW @ V(0, -1, 0)) < 0:
        front = -front
    dhat, length = d.normalized(), d.length
    fold_axis = side.normalized()
    if (Matrix.Rotation(0.5, 3, fold_axis) @ dhat).dot(front) < dhat.dot(front):
        fold_axis = -fold_axis
    NS = 60
    spine, frames, p_ = [], [], base.copy()
    for i in range(NS + 1):
        u = i / NS
        rot = Matrix.Rotation(D(150) * step(0.47, 0.8, u), 3, fold_axis)
        dd, ff = rot @ dhat, rot @ front
        spine.append(p_.copy())
        frames.append((dd, ff))
        p_ += dd * (length / NS)

    def width(u):
        return 0.041 * (math.sin(math.pi * min(1, 0.34 + u * 0.66)) ** 1.15) + 0.0006

    def pt(u, v, off=0.0):
        k = min(NS - 1, int(u * NS))
        f = u * NS - k
        c = spine[k].lerp(spine[k + 1], f)
        dd, ff = frames[k]
        w = width(u)
        return c + side * (v * w) + ff * ((v * v - 0.45) * w * 0.55 * (1 - 0.5 * step(0.55, 0.9, u)) + off)

    out, uvs = [], {}
    for offset, inner in ((-0.0022, False), (0.0018, True)):
        bm = bmesh.new()
        R, S = 18, 8
        g = [[bm.verts.new(pt(i / R, j / S * 2 - 1, offset)) for j in range(S + 1)] for i in range(R + 1)]
        for i in range(R):
            for j in range(S):
                bm.faces.new((g[i][j], g[i][j + 1], g[i + 1][j + 1], g[i + 1][j]))
        me = bpy.data.meshes.new("ear")
        bm.to_mesh(me)
        bm.free()
        me.update()
        want = front if inner else -front
        low = [p.normal for p in me.polygons if (p.center - base).length < length * 0.45]
        if sum(low, Vector()).dot(want) < 0:
            me.flip_normals()
        o = link(me)
        smooth_shade(o)
        uv = [(i / R, j / S * 2 - 1) for i in range(R + 1) for j in range(S + 1)]
        lookup = {tuple(round(x, 6) for x in o.data.vertices[k].co): uv[k] for k in range(len(uv))}
        key = lambda p, lookup=lookup: lookup[tuple(round(x, 6) for x in p)]

        def col(p, n, key=key, inner=inner):
            u, v = key(p)
            back = mix(mix(COAT, BACK, step(0.25, 0.8, u)), CREAM, step(0.85, 1.0, abs(v)) * (1 - u) * 0.6)
            if not inner:
                return tuple(x * 0.85 for x in back)
            vein = max(0, 1 - abs(mnoise.noise(Vector((v * 3.5, u * 2.2, s)))) * 7) * 0.35
            c = mix((0.64, 0.45, 0.43), (0.40, 0.26, 0.28), step(0.55, 0.0, u) * (1 - abs(v)) + vein)
            return mix(c, tuple(x * 0.85 for x in mix(COAT, BACK, step(0.3, 0.8, u))), step(0.66, 0.92, abs(v)))

        def ln(p, n, key=key, inner=inner):
            u, v = key(p)
            if not inner:
                return 0.009 - 0.003 * u
            # long pale hairs at the edges of the hollow, short fur round the rim
            return max(0.014 * (1 - u) * step(0.45, 0.8, abs(v)), 0.005 * step(0.76, 0.95, abs(v)))

        def fl(p, n, key=key):
            return frames[min(NS, int(key(p)[0] * NS))][0]

        us = [u for u, v in uv]
        paint(o, FUR, col, ln, fl)
        out.append((o, us))
    edge = [pt(i / 18, -1) for i in range(19)] + [pt(1 - i / 18, 1) for i in range(19)]
    rim = tube(edge, [0.0026] * len(edge), seg=6, n=1)
    paint(rim, FUR, lambda p, n: tuple(x * 0.85 for x in mix(COAT, BACK, step(0.02, 0.14, (p - base).length))),
          lambda p, n: 0.004, lambda p, n: dhat)
    out.append((rim, [min(1.0, (v.co - base).length / length) for v in rim.data.vertices]))
    mid = spine[int(NS * 0.5)]
    return out, base, mid, spine[-1]


EARS = {s: make_ear(s) for s in (-1, 1)}

# ---- eyes, lids
rigid = []  # (object, bone)


def frame(look):
    l = look.normalized()
    right = l.cross(V(0, 0, 1)).normalized()
    return l, right, right.cross(l)


def shell(c, r, look, keep, col, material, bone, segs=(24, 18)):
    l, right, up = frame(look)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs[0], v_segments=segs[1], radius=r)
    bmesh.ops.transform(bm, matrix=l.to_track_quat("Z", "Y").to_matrix().to_4x4(), verts=bm.verts)
    if keep:
        dead = [f for f in bm.faces if not keep(f.calc_center_median().normalized(), l, right, up)]
        bmesh.ops.delete(bm, geom=dead, context="FACES")
    bmesh.ops.translate(bm, verts=bm.verts, vec=c)
    me = bpy.data.meshes.new("s")
    bm.to_mesh(me)
    bm.free()
    o = link(me)
    smooth_shade(o)
    paint(o, material, lambda p, n: col((p - c).normalized(), l, right, up))
    rigid.append((o, bone))
    return o


for ec, look, s in EYES:
    c = ec - look * 0.0022
    r = 0.0158
    gaze = look.lerp(V(0, -1, 0.0), 0.6).normalized()

    def eye_col(d, l, right, up, gaze=gaze):
        ang = math.degrees(math.acos(max(-1, min(1, d.dot(gaze)))))
        if ang < 26:
            return (0.02, 0.012, 0.01)
        if ang < 54:
            k = (ang - 26) / 28
            low = step(0.1, -0.7, d.dot(up))
            c_ = mix((0.34, 0.19, 0.06), (0.48, 0.31, 0.10), step(0.0, 0.4, k))
            c_ = mix(c_, (0.72, 0.52, 0.16), low * step(0.05, 0.5, k))
            return mix(c_, (0.07, 0.035, 0.02), step(0.75, 1.0, k))
        return mix((0.2, 0.12, 0.09), (0.55, 0.42, 0.36), step(57, 76, ang))

    shell(c, r, gaze, None, eye_col, EYE, "head", segs=(32, 24))
    to_eye = (gaze + V(0, -0.2, 0)).normalized()
    for off, size in ((V(0.3 * 1, 0, 0.36), 0.17), (V(-0.3, 0, -0.32), 0.07)):
        gd = (to_eye + off).normalized()
        g = ell((0, 0, 0), (r * size, r * size, r * size * 0.35), seg=10)
        g.data.transform(gd.to_track_quat("Z", "Y").to_matrix().to_4x4())
        g.data.transform(Matrix.Translation(c + gd * r * 1.01))
        paint(g, GLINT, lambda p, n: (1, 0.98, 0.95))
        rigid.append((g, "head"))
    skin = tuple(x * 0.9 for x in coat(ec + V(0, -0.02, 0.012), V(0, -1, 0)))

    def opening(d, l, right, up, s=s):
        z = d.dot(l)
        if z <= 0:
            return 9.0
        az = math.degrees(math.atan2(d.dot(right), z))
        el = math.degrees(math.asin(max(-1, min(1, d.dot(up)))))
        t = D(7) * (1 if right.x * s > 0 else -1)
        a2 = az * math.cos(t) + el * math.sin(t)
        e2 = -az * math.sin(t) + el * math.cos(t)
        return (abs(a2) / 49) ** 2 + (abs(e2) / (41 if e2 > 0 else 29)) ** 2

    # the lids that are always there, leaving an almond opening with a dark rim
    shell(c, r * 1.075, look, lambda d, l, right, up, opening=opening: opening(d, l, right, up) > 0.95 and d.dot(l) > -0.15,
          lambda d, l, right, up, opening=opening, skin=skin: mix((0.05, 0.032, 0.038), skin, step(1.05, 1.6, opening(d, l, right, up))),
          FUR, "head", segs=(40, 30))
    # the upper lid that blinks: rests above the opening and swings down over it
    phi = lambda d, l, right, up: math.degrees(math.atan2(d.dot(up), d.dot(l)))
    shell(c, r * 1.12, look, lambda d, l, right, up, phi=phi, k=None: 42 < phi(d, l, right, up) < 156 and abs(d.dot(right)) < 0.93,
          lambda d, l, right, up, phi=phi, skin=skin: mix((0.05, 0.032, 0.038), skin, step(46, 58, phi(d, l, right, up))),
          FUR, f"lid{s}", segs=(32, 24))

# ---- nose, mouth, claws, whiskers
nose = blob([(T(0, -0.1170, -0.011), (0.0162, 0.0115, 0.0128)), (T(0, -0.1140, -0.019), (0.009, 0.009, 0.01))],
            voxel=0.0012, sm=3, name="nose")
for s in (-1, 1):
    carve(nose, T(s * 0.0092, -0.1290, -0.012), 0.0068, 0.0065, axis=tuple(YAW @ V(s * 0.3, -1, 0)))
decimate(nose, 500)
paint(nose, WET, lambda p, n: (0.13, 0.095, 0.105))
rigid.append((nose, "head"))
jaw = blob([("cap", T(0, -0.02, -0.03), T(0, -0.088, -0.034), 0.0205, 0.0105)], voxel=0.0018, sm=4, name="jaw")
decimate(jaw, 500)
paint(jaw, FUR, lambda p, n: (0.16, 0.09, 0.11) if (Ti @ (p - H)).z > -0.031 else coat(p, n),
      lambda p, n: 0.0 if (Ti @ (p - H)).z > -0.036 else 0.0035, lambda p, n: V(0, 1, -0.2))
rigid.append((jaw, "jaw"))
tongue = blob([("cap", T(0, -0.035, -0.030), T(0, -0.088, -0.029), 0.0085, 0.0068)], voxel=0.0012, sm=3, name="tongue")
tongue.data.transform(Matrix.Translation(T(0, -0.06, -0.03)) @ Matrix.Diagonal((1.15, 1, 0.55, 1))
                      @ Matrix.Translation(-T(0, -0.06, -0.03)))
decimate(tongue, 260)
paint(tongue, WET, lambda p, n: (0.80, 0.40, 0.45))
rigid.append((tongue, "jaw"))
inside = ell(T(0, -0.05, -0.031), (0.015, 0.03, 0.005), seg=12)
paint(inside, WET, lambda p, n: (0.22, 0.07, 0.09))
rigid.append((inside, "head"))
for s in (-1, 1):
    for x, y, z in ((0.012, -0.108, -0.032),):
        lip = tube([T(0, -0.1185, -0.029), T(s * 0.012, -0.108, -0.035), T(s * 0.022, -0.086, -0.035),
                    T(s * 0.028, -0.068, -0.030)], [0.0012, 0.0017, 0.0014, 0.0004], seg=6, n=3)
        paint(lip, WET, lambda p, n: (0.17, 0.10, 0.12))
        rigid.append((lip, "head"))
    # whiskers
    for row, dz in enumerate((-0.012, -0.019)):
        for j in range(4):
            a = T(s * (0.014 + 0.003 * j), -0.092 + 0.009 * j + 0.003 * row, dz)
            d = YAW @ V(s * 1.0, -0.25 + 0.15 * j, -0.1 - 0.12 * row)
            ln = rng.uniform(0.026, 0.046)
            w = tube([a, a + d * ln * 0.5 + V(0, 0, 0.002), a + d * ln + V(0, 0.004, -0.006)], [0.0005, 0.0004, 0.0001], seg=3, n=2)
            paint(w, FUR, lambda p, n: (0.86, 0.82, 0.76))
            rigid.append((w, "head"))
claws = []
for s in (-1, 1):
    for k in range(4):
        for kind, tx, ty in (("f", s * 0.057 + (k - 1.5) * 0.0105, -0.145), ("h", s * 0.062 + (k - 1.5) * 0.01, 0.1)):
            ty += abs(k - 1.5) * 0.004
            c_ = tube([V(tx, ty + 0.002, 0.012), V(tx, ty - 0.005, 0.0095), V(tx, ty - 0.0085, 0.0035)],
                      [0.0027, 0.0019, 0.0005], seg=5, n=2)
            paint(c_, WET, lambda p, n: (0.16, 0.12, 0.10))
            rigid.append((c_, f"{'paw' if kind == 'f' else 'foot'}{s}"))

# ---- golden flank spots
from mathutils.bvhtree import BVHTree

bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
spots = []
for s in (-1, 1):
    for i in range(11):
        u = i / 10
        q = V(s * 0.25, -0.06 + 0.2 * u + rng.uniform(-0.008, 0.008), 0.296 + 0.012 * math.sin(u * 4) + rng.uniform(-0.012, 0.012))
        hit = bvh.ray_cast(q, V(-s, 0, 0))
        if hit[0]:
            r = rng.uniform(0.0022, 0.004) * (1 - 0.4 * u)
            o = ell(hit[0] + V(s * 0.0095, 0, 0), (r * 0.6, r * 1.6, r * 0.9), seg=8)
            paint(o, GLOW, lambda p, n: (1.0, 0.8, 0.45))
            spots.append((o, "chest" if u < 0.3 else "mid" if u < 0.65 else "hips"))

# ---- lantern: a translucent teardrop hanging from the tail tip, cupped in fur
end = TAIL[-1]
lc = end + V(0, -0.012, -0.04)
bm = bmesh.new()
bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=16, radius=1)
for v in bm.verts:
    x, y, z = v.co
    taper = 1 - 0.55 * step(-0.2, 1.0, z)
    lump = 1 + 0.07 * mnoise.noise(v.co * 2.4)
    v.co = Vector((x * 0.024 * taper * lump, y * 0.024 * taper * lump, z * 0.041)) + lc
me = bpy.data.meshes.new("bulb")
bm.to_mesh(me)
bm.free()
bulb = link(me)
smooth_shade(bulb)


def bulb_col(p, n):
    q = p - lc
    vein = max(0, 1 - abs(mnoise.noise(Vector((q.x * 150, q.y * 55, q.z * 150)))) * 3.6)
    c_ = mix((0.55, 0.24, 0.12), (1.0, 0.66, 0.24), step(0.035, -0.02, q.z))
    return mix(c_, (0.3, 0.09, 0.04), vein * 0.8)


paint(bulb, LAMP, bulb_col)
rigid.append((bulb, "lantern"))
for k in range(5):
    a = k * 1.256 + 0.3
    side = V(math.cos(a), math.sin(a), 0)
    petal = tube([end + V(0, -0.002, 0), lc + side * 0.0145 + V(0, 0, 0.022), lc + side * 0.0245 + V(0, 0, 0.002)],
                 [0.0042, 0.003, 0.0006], seg=6, n=3)
    paint(petal, FUR, lambda p, n: tuple(x * 0.85 for x in BACK), lambda p, n: 0.004, lambda p, n: V(0, 0, -1))
    rigid.append((petal, "lantern"))

# ------------------------------------------------------------------ armature
arm = bpy.data.armatures.new("glimmer_rig")
rig = bpy.data.objects.new("glimmer_rig", arm)
sc.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
B = {}


def bone(name, h, t, parent=None):
    b = arm.edit_bones.new(name)
    b.head, b.tail = h, t
    b.roll = 0
    if parent:
        b.parent = B[parent]
    B[name] = b
    return b


bone("root", (0, 0, 0), (0, 0, 0.05))
bone("hips", (0, 0.13, 0.27), (0, 0.04, 0.275), "root")
bone("mid", (0, 0.04, 0.275), (0, -0.04, 0.275), "hips")
bone("chest", (0, -0.04, 0.275), (0, -0.11, 0.295), "mid")
bone("neck", (0, -0.11, 0.295), tuple(T(0, 0.02, -0.03)), "chest")
bone("head", tuple(T(0, 0.02, -0.03)), tuple(T(0, -0.1, -0.01)), "neck")
bone("jaw", tuple(T(0, -0.012, -0.03)), tuple(T(0, -0.09, -0.036)), "head")
for s in (-1, 1):
    _, base, mid, tip = EARS[s]
    bone(f"ear{s}", base, mid, "head")
    bone(f"eartip{s}", mid, tip, f"ear{s}")
for ec, look, s in EYES:
    c = ec - look * 0.0022
    bone(f"lid{s}", c, c + V(0, -0.02, 0), "head")
bone("tail1", TAIL[0], TAIL[1], "hips")
bone("tail2", TAIL[1], TAIL[2], "tail1")
bone("tail3", TAIL[2], TAIL[3], "tail2")
bone("tail4", TAIL[3], TAIL[5], "tail3")
bone("lantern", TAIL[5], TAIL[5] + V(0, -0.012, -0.06), "tail4")
LEG = {(kind, s): g_leg(kind, s) for kind in "fh" for s in (-1, 1)}
for s in (-1, 1):
    j = LEG[("f", s)]
    bone(f"uarm{s}", j[0], j[1], "chest")
    bone(f"farm{s}", j[1], j[2], f"uarm{s}")
    bone(f"paw{s}", j[2], j[3] + V(0, -0.03, -0.012), "root")
    j = LEG[("h", s)]
    bone(f"thigh{s}", j[0], j[1], "hips")
    bone(f"shank{s}", j[1], j[2], f"thigh{s}")
    bone(f"foot{s}", j[2], j[3] + V(0, -0.02, -0.016), "root")
bpy.ops.object.mode_set(mode="OBJECT")

# heat weights for the body and head; everything else is weighted by hand
AUTO = ["hips", "mid", "chest", "neck", "head"] + [f"{b}{s}" for b in ("uarm", "farm", "paw", "thigh", "shank", "foot") for s in (-1, 1)]
for b in arm.bones:
    b.use_deform = b.name in AUTO
join([body, head], "glimmer_body")
bpy.ops.object.select_all(action="DESELECT")
body.select_set(True)
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.parent_set(type="ARMATURE_AUTO")
heavy = sum(1 for v in body.data.vertices if v.groups)
print("RESULT heat verts", heavy, "of", len(body.data.vertices))
assert heavy == len(body.data.vertices)
body.parent = None
for m in list(body.modifiers):
    body.modifiers.remove(m)
for b in arm.bones:
    b.use_deform = b.name != "root"


def group(o, name):
    return o.vertex_groups.get(name) or o.vertex_groups.new(name=name)


for o, bn in rigid + spots:
    group(o, bn).add([v.index for v in o.data.vertices], 1.0, "REPLACE")
for s in (-1, 1):
    for o, us in EARS[s][0]:
        for v, u in zip(o.data.vertices, us):
            t = step(0.4, 0.66, u)
            base = 1 - step(0.0, 0.16, u)
            group(o, f"ear{s}").add([v.index], (1 - t) * (1 - base * 0.6), "REPLACE")
            group(o, f"eartip{s}").add([v.index], t, "REPLACE")
            group(o, "head").add([v.index], (1 - t) * base * 0.6, "REPLACE")
# tail: by the nearest point along its path (16 samples per control span)
for v in tail.data.vertices:
    i = kdp.find(v.co)[1] / 16.0
    names = ["tail1", "tail2", "tail3", "tail4", "tail4"]
    k = min(4, int(i))
    f = i - k
    w = {}
    if f > 0.7 and k < 4:
        a = (f - 0.7) / 0.6
        w[names[k]] = w.get(names[k], 0) + 1 - a
        w[names[k + 1]] = w.get(names[k + 1], 0) + a
    elif f < 0.3 and k > 0:
        a = (0.3 - f) / 0.6
        w[names[k]] = w.get(names[k], 0) + 1 - a
        w[names[k - 1]] = w.get(names[k - 1], 0) + a
    else:
        w[names[k]] = 1
    for bn, x in w.items():
        group(tail, bn).add([v.index], x, "ADD")

mesh = join([body, tail] + [o for s in (-1, 1) for o, _ in EARS[s][0]] + [o for o, _ in rigid + spots], "glimmer")
md = mesh.modifiers.new("rig", "ARMATURE")
md.object = rig
mesh.parent = rig
for s in (-1, 1):
    for bn, target in ((f"shank{s}", f"foot{s}"), (f"farm{s}", f"paw{s}")):
        c = rig.pose.bones[bn].constraints.new("IK")
        c.target = rig
        c.subtarget = target
        c.chain_count = 2
    for bn in (f"thigh{s}", f"shank{s}", f"uarm{s}", f"farm{s}"):
        rig.pose.bones[bn].lock_ik_y = True
        rig.pose.bones[bn].lock_ik_z = True
rig.animation_data_create()
for pb in rig.pose.bones:
    pb.rotation_mode = "QUATERNION"
REST = {b.name: b.matrix_local.to_3x3() for b in arm.bones}

# ------------------------------------------------------------------ clips
# A pose: {bone: {"r": (pitch, roll, yaw) in armature axes, "w": offset}}. Pitch + tips the nose (or a hanging leg's
# foot backwards) down, roll + rolls the top toward +x (its left), yaw + turns toward +x (its left).


def P():
    return {}


def add(pose, bn, r=None, w=None):
    d = pose.setdefault(bn, {})
    if r is not None:
        d["r"] = tuple(a + b for a, b in zip(d.get("r", (0, 0, 0)), r))
    if w is not None:
        d["w"] = tuple(a + b for a, b in zip(d.get("w", (0, 0, 0)), w))
    return pose


def qarm(r):
    pitch, roll, yaw = r
    return (Matrix.Rotation(D(yaw), 3, "Z") @ Matrix.Rotation(D(roll), 3, "Y") @ Matrix.Rotation(D(pitch), 3, "X"))


def apply(pose):
    for pb in rig.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
    for bn, val in pose.items():
        pb = rig.pose.bones[bn]
        if "r" in val:
            R = REST[bn]
            pb.rotation_quaternion = (R.inverted() @ qarm(val["r"]) @ R).to_quaternion()
        if "w" in val:
            pb.location = REST[bn].inverted() @ Vector(val["w"])


ANKLE = {k: j[2] for k, j in LEG.items()}  # where each IK target rests (wrist, hock)


def paw(pose, kind, s, dy=0.0, dz=0.0, dx=0.0, tilt=0.0):
    """Put a foot: offset from where it stands, and tip it (+ toes down/back)."""
    bn = f"{'paw' if kind == 'f' else 'foot'}{s}"
    root = Vector(pose.get("root", {}).get("w", (0, 0, 0)))
    j = LEG[(kind, s)]
    # tipping turns the foot about its toes' end, so the sole stays on the ground
    toe = j[3] + V(0, -0.02, -0.014)
    moved = toe + qarm((tilt, 0, 0)) @ (j[2] - toe)
    d = pose.setdefault(bn, {})
    d["w"] = tuple(moved + V(dx, dy, dz) - j[2] - root)
    d["r"] = (tilt, 0, 0)


def stand_feet(pose):
    for s in (-1, 1):
        paw(pose, "f", s)
        paw(pose, "h", s)


def smooth(u):
    u = max(0.0, min(1.0, u))
    return u * u * (3 - 2 * u)


def curve(f, pts):
    if f <= pts[0][0]:
        return pts[0][1]
    for (a, va), (b, vb) in zip(pts, pts[1:]):
        if f <= b:
            return va + (vb - va) * smooth((f - a) / max(1e-6, b - a))
    return pts[-1][1]


CLIPS = {}


def make(name, N, fn, loop=True):
    poses = [fn(f, f / N) for f in range(N)]
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    poses.append(poses[0] if loop else fn(N, 1.0))
    last = {}
    for i, pose in enumerate(poses):
        rig.animation_data.action = act
        apply(pose)
        for pb in rig.pose.bones:  # key every bone so clips never inherit a stale pose
            q = pb.rotation_quaternion.copy()
            if pb.name in last:
                q.make_compatible(last[pb.name])
                pb.rotation_quaternion = q
            last[pb.name] = q
            pb.keyframe_insert("rotation_quaternion", frame=i + 1)
            pb.keyframe_insert("location", frame=i + 1)
    CLIPS[name] = N


TAU = 2 * math.pi


def breathe(pose, t, n=2, k=1.0):
    q = math.sin(TAU * n * t)
    add(pose, "chest", r=(-1.0 * q * k, 0, 0))
    add(pose, "mid", r=(0.6 * q * k, 0, 0))
    add(pose, "neck", r=(0.5 * q * k, 0, 0))


def tail(pose, up=0.0, side=0.0, lag=0.0, curl=0.0):
    """side + swings the tail toward its left (+x)."""
    for i, bn in enumerate(("tail1", "tail2", "tail3", "tail4")):
        k = (1.0, 0.7, 0.5, 0.35)[i]
        add(pose, bn, r=(up * (1 if i == 0 else 0) + curl * (i > 0), 0, -(side + lag * i) * k))


def ears(pose, back=0.0, out=0.0, tip=0.0, left=0.0, right=0.0):
    for s, extra in ((1, left), (-1, right)):
        add(pose, f"ear{s}", r=(-(back + extra), s * out, 0))
        add(pose, f"eartip{s}", r=(-tip, 0, 0))


def lids(pose, k):
    """0 open .. 1 shut"""
    for s in (-1, 1):
        add(pose, f"lid{s}", r=(76 * k, 0, 0))


def blink(pose, f, *at):
    for b in at:
        if b <= f < b + 5:
            lids(pose, (0.7, 1, 1, 0.6, 0.25)[int(f - b)])


def mouth(pose, k):
    add(pose, "jaw", r=(20 * k, 0, 0))


# stand: alert and easy, breathing, little looks about, ears turning, tail swaying, a pant now and then
def stand(f, t):
    pose = P()
    breathe(pose, t, 3)
    yaw = curve(f, [(0, 0), (30, 0), (40, 16), (66, 16), (78, -12), (104, -12), (116, 0), (150, 0)])
    add(pose, "neck", r=(0, 0, yaw * 0.4))
    add(pose, "head", r=(curve(f, [(0, 0), (44, -5), (80, 4), (120, 0)]), yaw * 0.25, yaw * 0.6))
    ears(pose, left=curve(f, [(0, 0), (50, 0), (54, -14), (62, 0)]), right=curve(f, [(0, 0), (90, 0), (94, 16), (104, 0)]))
    tail(pose, side=10 * math.sin(TAU * t * 3), lag=5 * math.sin(TAU * t * 3 - 1.1))
    pant = curve(f, [(0, 0), (110, 0), (118, 1), (140, 1), (149, 0)])
    mouth(pose, pant * (0.65 + 0.15 * math.sin(TAU * f / 9)))
    blink(pose, f, 36, 100)
    stand_feet(pose)
    return pose


make("stand", 150, stand)


def seated(k=1.0):
    pose = P()
    add(pose, "root", w=(0, 0.012 * k, -0.098 * k))
    add(pose, "hips", r=(-30 * k, 0, 0))
    add(pose, "mid", r=(-7 * k, 0, 0))
    add(pose, "chest", r=(-6 * k, 0, 0))
    add(pose, "neck", r=(20 * k, 0, 0))
    add(pose, "head", r=(18 * k, 0, 0))
    for s in (-1, 1):
        paw(pose, "f", s, dy=0.012 * k)
        paw(pose, "h", s, dy=-0.085 * k, dx=s * 0.022 * k, dz=-0.022 * k, tilt=-48 * k)
    add(pose, "tail1", r=(-22 * k, 0, 0))
    return pose


def sit(f, t):
    pose = seated()
    breathe(pose, t, 3)
    tilt = curve(f, [(0, 0), (30, 0), (38, 16), (70, 16), (80, 0), (150, 0)])
    yaw = curve(f, [(0, 0), (90, 0), (100, 22), (128, 22), (140, 0)])
    add(pose, "head", r=(0, tilt, yaw * 0.6))
    add(pose, "neck", r=(0, 0, yaw * 0.4))
    ears(pose, left=-tilt * 0.6, right=curve(f, [(0, 0), (112, 0), (116, 18), (126, 0)]))
    tail(pose, side=16 * math.sin(TAU * t * 2), lag=8 * math.sin(TAU * t * 2 - 1))
    blink(pose, f, 55, 118)
    return pose


make("sit", 150, sit)


def lying(k=1.0):
    pose = P()
    add(pose, "root", w=(0, 0, -0.176 * k))
    add(pose, "neck", r=(-4 * k, 0, 0))
    for s in (-1, 1):
        paw(pose, "f", s, dy=-0.115 * k, dz=0.0, dx=s * 0.008 * k, tilt=-6 * k)
        paw(pose, "h", s, dy=-0.07 * k, dx=s * 0.04 * k, dz=-0.008 * k, tilt=-52 * k)
    add(pose, "tail1", r=(14 * k, 0, 0))
    return pose


def lie(f, t):
    pose = lying()
    breathe(pose, t, 3, 0.8)
    yaw = curve(f, [(0, 0), (40, 0), (52, 14), (86, 14), (98, -10), (130, -10), (142, 0)])
    add(pose, "head", r=(curve(f, [(0, 0), (60, 4), (110, -3), (150, 0)]), 0, yaw))
    tail(pose, side=10 * math.sin(TAU * t * 2), lag=6 * math.sin(TAU * t * 2 - 1))
    ears(pose, back=4)
    blink(pose, f, 30, 108)
    return pose


make("lie", 150, lie)


# sleep: curled round in the nest, chin on its paws, tail wrapped to its nose, slow breathing and a dreaming kick
def sleep(f, t):
    pose = lying()
    br = math.sin(TAU * t * 2)
    add(pose, "root", w=(0, 0, 0.0016 * br))
    add(pose, "mid", r=(-1.2 * br, 4, 22))
    add(pose, "chest", r=(5 - 1.4 * br, 6, 26))
    add(pose, "neck", r=(30, 8, 34))
    add(pose, "head", r=(8, 14, 36))
    # tail round the other way to meet its nose
    add(pose, "tail1", r=(-6, 0, -62))
    add(pose, "tail2", r=(-24, 0, -54))
    add(pose, "tail3", r=(-44, 0, -46))
    add(pose, "tail4", r=(-30, 0, -28))
    for s in (-1, 1):
        d = pose[f"paw{s}"]["w"]
        pose[f"paw{s}"]["w"] = (d[0] + 0.045, d[1] + 0.02, d[2])
    tw = curve(f, [(80, 0), (83, 1), (86, 0), (90, 0.7), (94, 0)])
    ears(pose, back=34 + 10 * tw, out=8, tip=-6)
    add(pose, "foot-1", w=(0, -0.016 * tw, 0.012 * tw))
    lids(pose, 1)
    mouth(pose, 0.1 * tw)
    return pose


make("sleep", 150, sleep)


# ---- gaits: each paw is planted while the body passes over it, then swings forward in an arc
def gait(N, phases, duty, reach, lift, bob, bobs, pitch, flex, neck, ear, wag, tongue):
    def fn(f, t):
        pose = P()
        add(pose, "root", w=(0, 0, bob * (math.cos(TAU * bobs * t) - 0.3)))
        rock = math.sin(TAU * bobs * t)
        add(pose, "hips", r=(pitch * rock + flex * math.sin(TAU * t + 0.6), 0, 2.5 * math.sin(TAU * t) * (bobs == 2)))
        add(pose, "mid", r=(-flex * 0.9 * math.sin(TAU * t + 0.6), 0, -2.5 * math.sin(TAU * t) * (bobs == 2)))
        add(pose, "chest", r=(-pitch * 0.6 * rock - flex * 0.8 * math.sin(TAU * t + 0.6), 0, 0))
        add(pose, "neck", r=(neck - pitch * 0.3 * rock + flex * 0.5 * math.sin(TAU * t + 0.6), 0, 0))
        add(pose, "head", r=(-neck * 0.6 - pitch * 0.4 * math.sin(TAU * bobs * t - 0.8), 0, 0))
        for (kind, s), ph in phases.items():
            q = (t + ph) % 1
            if q < duty:  # stance: the paw travels back under the body
                u = q / duty
                y = -reach + 2 * reach * u
                z, tilt = 0.0, 16 * step(0.7, 1.0, u)
            else:
                u = (q - duty) / (1 - duty)
                y = reach - 2 * reach * smooth(u)
                z = lift * math.sin(math.pi * u)
                tilt = curve(u, [(0, 16), (0.3, 46), (0.75, -12), (1, 0)])
            paw(pose, kind, s, dy=y, dz=z, tilt=tilt)
        ears(pose, back=ear + 7 * math.sin(TAU * bobs * t - 1.0), tip=8 * math.sin(TAU * bobs * t - 2.0))
        tail(pose, up=-6 + 4 * rock, side=wag * math.sin(TAU * t), lag=wag * 0.5 * math.sin(TAU * t - 1))
        mouth(pose, tongue)
        return pose

    return fn


# leg phases: walk (one at a time), trot (diagonal pairs), run (hind legs together, then front)
make("walk", 14, gait(14, {("h", 1): 0.0, ("f", 1): 0.75, ("h", -1): 0.5, ("f", -1): 0.25}, 0.6, 0.075, 0.035,
                      0.005, 2, 1.2, 0.0, 2, 0, 9, 0.0))
make("trot", 10, gait(10, {("h", 1): 0.0, ("f", -1): 0.0, ("h", -1): 0.5, ("f", 1): 0.5}, 0.42, 0.11, 0.055,
                      0.012, 2, 2.0, 0.0, -2, 8, 10, 0.5))
make("run", 10, gait(10, {("h", 1): 0.0, ("h", -1): 0.9, ("f", 1): 0.48, ("f", -1): 0.4}, 0.3, 0.14, 0.085,
                     0.022, 1, 6.0, 11.0, 4, 34, 6, 0.8))


# sniff: nose to the ground, casting left and right, tail up and busy
def nose_down(k=1.0):
    pose = P()
    add(pose, "root", w=(0, 0, -0.03 * k))
    add(pose, "chest", r=(14 * k, 0, 0))
    add(pose, "neck", r=(42 * k, 0, 0))
    add(pose, "head", r=(8 * k, 0, 0))
    add(pose, "hips", r=(3 * k, 0, 0))
    return pose


def sniff(f, t):
    pose = nose_down()
    sweep = math.sin(TAU * t)
    add(pose, "neck", r=(3 * math.sin(TAU * t * 4), 0, 18 * sweep))
    add(pose, "head", r=(4 * math.sin(TAU * f / 6), 0, 14 * math.sin(TAU * t - 0.5)))
    add(pose, "chest", r=(0, 0, 6 * sweep))
    stand_feet(pose)
    for s in (-1, 1):
        step_ = max(0.0, math.sin(TAU * t * 2 + (0 if s > 0 else math.pi)))
        paw(pose, "f", s, dy=-0.02 * step_, dz=0.02 * step_)
    ears(pose, back=-14, tip=-8)
    tail(pose, up=-20, side=22 * math.sin(TAU * t * 4), lag=9 * math.sin(TAU * t * 4 - 1))
    return pose


make("sniff", 60, sniff)


# dig: front end down, forepaws flicking soil back in turn, stopping once to poke its nose in
def dig(f, t):
    pose = P()
    digging = 1 - curve(f, [(0, 0), (34, 0), (40, 1), (52, 1), (60, 0)])
    add(pose, "root", w=(0, 0, -0.052))
    add(pose, "hips", r=(10, 0, 4 * digging * math.sin(TAU * f / 12)))
    add(pose, "chest", r=(12, 0, 0))
    add(pose, "neck", r=(22 + 20 * (1 - digging), 0, 0))
    add(pose, "head", r=(6 + 6 * (1 - digging), 0, 6 * math.sin(TAU * f / 30)))
    for s, off in ((-1, 0.0), (1, 0.5)):
        q = (f / 10 + off) % 1
        if q < 0.55:
            y, z, tilt = -0.07 + 0.09 * smooth(q / 0.55), 0.0, 26 * (q / 0.55)
        else:
            u = (q - 0.55) / 0.45
            y, z, tilt = 0.02 - 0.09 * smooth(u), 0.05 * math.sin(math.pi * u), 34 * (1 - u)
        paw(pose, "f", s, dy=y * digging - 0.03, dz=z * digging, tilt=tilt * digging)
        paw(pose, "h", s, dx=s * 0.014)
    ears(pose, back=18 * digging - 8 * (1 - digging))
    tail(pose, up=-26, side=14 * math.sin(TAU * f / 20), lag=6 * math.sin(TAU * f / 20 - 1))
    return pose


make("dig", 60, dig)


# drop: bows its head into the nest, lets go, and comes up pleased
def drop(f, t):
    w = curve(f, [(0, 0), (14, 1), (26, 1), (42, 0)])
    pose = nose_down(w * 0.92)
    mouth(pose, curve(f, [(0, 0), (16, 0), (20, 1), (30, 0.2), (42, 0.5)]))
    stand_feet(pose)
    tail(pose, up=-10 * w, side=18 * math.sin(TAU * f / 14), lag=8 * math.sin(TAU * f / 14 - 1))
    return pose


make("drop", 42, drop, loop=False)


# bow: the morning stretch, elbows to the ground and rump high, with a great yawn, then up again
def bow(f, t):
    pose = P()
    a = curve(f, [(0, 0), (16, 1), (44, 1), (60, 0)])
    add(pose, "root", w=(0, 0.02 * a, -0.02 * a))
    add(pose, "hips", r=(16 * a, 0, 0))
    add(pose, "mid", r=(8 * a, 0, 0))
    add(pose, "chest", r=(10 * a, 0, 0))
    add(pose, "neck", r=(-22 * a, 0, 0))
    add(pose, "head", r=(-18 * a, 0, 0))
    for s in (-1, 1):
        paw(pose, "f", s, dy=-0.12 * a, tilt=-4 * a)
        paw(pose, "h", s, dy=0.01 * a)
    y = curve(f, [(0, 0), (18, 0), (28, 1), (38, 1), (46, 0)])
    mouth(pose, 1.5 * y)
    lids(pose, min(1.0, y * 1.2))
    ears(pose, back=26 * a, tip=10 * a)
    tail(pose, up=-24 * a, side=12 * a * math.sin(TAU * f / 18), lag=6 * a * math.sin(TAU * f / 18 - 1))
    return pose


make("bow", 60, bow, loop=False)


# shake: a whole-body shake from the head back, ears flapping
def shake(f, t):
    pose = P()
    k = curve(f, [(0, 0), (4, 1), (22, 0.8), (36, 0)])

    def q(lag):
        return math.sin(TAU * f / 6 - lag) * k

    add(pose, "head", r=(6 * k, 30 * q(0), 8 * q(0.4)))
    add(pose, "neck", r=(8 * k, 14 * q(0.5), 0))
    add(pose, "chest", r=(0, 14 * q(1.2), 0))
    add(pose, "mid", r=(0, 8 * q(1.8), 0))
    add(pose, "hips", r=(0, -12 * q(2.6), 6 * q(2.6)))
    for s in (-1, 1):
        add(pose, f"ear{s}", r=(14 * k, 38 * q(1.6) + s * 20 * k, 0))
        add(pose, f"eartip{s}", r=(10 * k, 36 * q(2.4), 0))
    tail(pose, side=28 * q(3.4), lag=14 * q(4.2))
    if 3 <= f <= 28:
        lids(pose, 0.95)
    stand_feet(pose)
    return pose


make("shake", 36, shake, loop=False)


# scratch: sits and drums a hind foot behind its ear, head tipped to meet it
def scratch(f, t):
    w = curve(f, [(0, 0), (10, 1), (48, 1), (60, 0)])
    pose = seated(w) if w > 0 else P()
    if w == 0:
        stand_feet(pose)
    drum = math.sin(TAU * f / 4.5) if 12 <= f <= 46 else 0
    add(pose, "neck", r=(6 * w, -10 * w, -12 * w))
    add(pose, "head", r=(8 * w + 2 * drum, -22 * w - 3 * drum, -14 * w))
    add(pose, "hips", r=(0, 8 * w, 0))
    if w > 0:
        d = pose["foot-1"]
        d["w"] = tuple(Vector(d["w"]) + V(-0.04 * w, -0.035 * w, (0.22 + 0.022 * drum) * w))
        d["r"] = (-62 * w - 46 * w - 12 * drum, 0, 0)
    ears(pose, back=16 * w, out=4 * w, right=14 * w + 8 * drum)
    if 12 <= f <= 46:
        lids(pose, 0.85)
    mouth(pose, 0.35 * w)
    return pose


make("scratch", 60, scratch, loop=False)


# pet: leans up into your hand, eyes shut, tail thumping
def pet(f, t):
    pose = seated()
    press = math.sin(TAU * t)
    add(pose, "neck", r=(-6 - 3 * press, 4 * press, 0))
    add(pose, "head", r=(-8 - 5 * press, 12 * math.sin(TAU * t - 0.6), 6 * math.sin(TAU * t - 1)))
    add(pose, "mid", r=(0, 2 * press, 0))
    ears(pose, back=34 + 4 * press, out=10, tip=8)
    lids(pose, 0.92)
    mouth(pose, 0.55 + 0.1 * math.sin(TAU * t * 5))
    tail(pose, side=34 * math.sin(TAU * t * 4), lag=14 * math.sin(TAU * t * 4 - 1))
    return pose


make("pet", 60, pet)


# belly: flops over onto its back for a rub, paws waving, then rolls up again
def roll_to(pose, angle, height):
    """Roll the whole animal about its own middle, which ends up `height` above the ground."""
    centre = V(0, 0.02, 0.27)
    R = qarm((0, angle, 0))
    add(pose, "root", r=(0, angle, 0), w=tuple(V(0, 0.02, height) - R @ centre))


def belly(f, t):
    pose = P()
    w = curve(f, [(0, 0), (18, 1), (112, 1), (135, 0)])
    roll = curve(f, [(0, 0), (6, 8), (24, 172), (108, 172), (130, 0)])
    height = curve(f, [(0, 0.27), (10, 0.11), (24, 0.086), (108, 0.086), (122, 0.11), (135, 0.27)])
    wig = math.sin(TAU * f / 22) * w
    roll_to(pose, roll + 7 * wig, height)
    add(pose, "neck", r=(16 * w, -20 * w, 16 * w))
    add(pose, "head", r=(10 * w + 3 * wig, -36 * w, 10 * w))
    # feet in the air, curled and paddling (offsets ride with the rolled body)
    for s in (-1, 1):
        k = math.sin(TAU * f / 18 + (0 if s > 0 else 2.0)) * w
        add(pose, f"paw{s}", r=(34 * w + 14 * k, 0, 0), w=(s * 0.012 * w, -0.012 * w + 0.014 * k, 0.085 * w + 0.014 * k))
        add(pose, f"foot{s}", r=(-22 * w - 12 * k, 0, 0), w=(s * 0.03 * w, -0.03 * w - 0.012 * k, 0.065 * w))
    add(pose, "tail1", r=(34 * w, 0, 0))
    tail(pose, side=30 * math.sin(TAU * f / 12) * w, lag=10 * math.sin(TAU * f / 12 - 1) * w)
    ears(pose, back=20 * w, out=30 * w)
    mouth(pose, 0.9 * w)
    if 40 <= f <= 100:
        lids(pose, 0.8)
    return pose


make("belly", 135, belly, loop=False)


# bounce: so pleased to see you: front paws up and down, tail going round
def bounce(f, t):
    pose = P()
    up = max(0.0, math.sin(TAU * t))
    hind = max(0.0, math.sin(TAU * t - math.pi))
    add(pose, "root", w=(0, 0, 0.026 * up + 0.014 * hind))
    add(pose, "hips", r=(-20 * up + 8 * hind, 0, 0))
    add(pose, "chest", r=(-6 * up, 0, 0))
    add(pose, "neck", r=(6 * up - 8, 0, 0))
    add(pose, "head", r=(16 * up - 8, 0, 0))
    for s in (-1, 1):
        paw(pose, "f", s, dy=-0.03 * up, dz=0.13 * up, tilt=40 * up)
        paw(pose, "h", s, dz=0.03 * hind)
    ears(pose, back=10 - 20 * up, tip=18 * hind - 8)
    tail(pose, up=-12, side=40 * math.sin(TAU * t * 2), lag=20 * math.sin(TAU * t * 2 - 1))
    mouth(pose, 1.0)
    return pose


make("bounce", 24, bounce)

rig.animation_data.action = bpy.data.actions["stand"]
sc.frame_set(1)
tris = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
print("RESULT tris", tris, "verts", len(mesh.data.vertices), "bones", len(arm.bones), CLIPS)
os.makedirs(OUT, exist_ok=True)
out = os.path.join(OUT, "creature_glimmer.glb")
bpy.ops.object.select_all(action="DESELECT")
rig.select_set(True)
mesh.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.export_scene.gltf(filepath=out, use_selection=True, export_format="GLB", export_skins=True, export_animations=True,
                          export_animation_mode="ACTIONS", export_vertex_color="ACTIVE", export_def_bones=False,
                          export_force_sampling=True, export_attributes=True, export_morph=False)
print("RESULT glb", os.path.getsize(out))

# ------------------------------------------------------------------ the woven nest
for o in list(sc.collection.objects):
    bpy.data.objects.remove(o)
# the game draws machine models with their materials' plain colours (render/merged.ts), so one material a tone
NESTS = {}


def solid(col):
    if col not in NESTS:
        m = bpy.data.materials.new(f"nest{len(NESTS)}")
        m.use_nodes = True
        bs = m.node_tree.nodes["Principled BSDF"]
        bs.inputs["Base Color"].default_value = (*lin(col), 1)
        bs.inputs["Roughness"].default_value = 0.85
        NESTS[col] = m
    return NESTS[col]


BARK = [(0.34, 0.23, 0.13), (0.47, 0.34, 0.19), (0.6, 0.47, 0.28), (0.26, 0.18, 0.11)]
STRAW = [(0.76, 0.63, 0.4), (0.62, 0.5, 0.3), (0.48, 0.37, 0.21)]
pieces = []


def tinted(o, col):
    o.data.materials.clear()
    o.data.materials.append(solid(col))
    pieces.append(o)


def rim_h(a):  # lower at the front, so you can see in
    front = max(0.0, math.cos(a + math.pi / 2))
    return 1.0 - 0.55 * front ** 2


# a woven core under the loose twigs, so no gaps show
for ring, (R, z, r) in enumerate(((0.262, 0.018, 0.022), (0.278, 0.048, 0.024), (0.276, 0.082, 0.02))):
    pts = [V(math.cos(a) * R, math.sin(a) * R, max(0.012, z * rim_h(a))) for a in (TAU * i / 24 for i in range(25))]
    tinted(tube(pts, [r] * len(pts), seg=6, n=1), BARK[3 if ring == 0 else 0])
for i in range(120):
    h = rng.random()
    R = 0.268 + 0.04 * math.sin(h * 2.7) + rng.uniform(-0.022, 0.022)
    a0, span = rng.uniform(0, TAU), rng.uniform(0.5, 1.3)
    tw = rng.uniform(-0.03, 0.03)
    pts = []
    for k in range(5):
        a = a0 + span * k / 4
        r_ = R + 0.012 * math.sin(k * 2.4 + i)
        z = 0.008 + h * 0.115 * rim_h(a) + tw * (k / 4 - 0.5) + 0.005 * math.sin(k * 3.1 + i)
        pts.append(V(math.cos(a) * r_, math.sin(a) * r_, max(0.004, z)))
    r = rng.uniform(0.0028, 0.0062)
    tinted(tube(pts, [r * 0.6, r, r, r * 0.9, r * 0.35], seg=4, n=2), BARK[rng.randrange(4)])
# soft lining: a felted pad, dry grass and tufts of shed fluff
pad = ell((0, 0, 0.006), (0.25, 0.25, 0.016), seg=28)
tinted(pad, (0.56, 0.46, 0.3))
for i in range(300):
    a, q = rng.uniform(0, TAU), 0.24 * rng.random() ** 0.5
    z = 0.019 + rng.uniform(0, 0.007)
    d = a + rng.uniform(1.0, 2.1)
    p0 = V(math.cos(a) * q, math.sin(a) * q, z)
    p1 = p0 + V(math.cos(d) * 0.045, math.sin(d) * 0.045, rng.uniform(-0.004, 0.006))
    tinted(tube([p0, p1], [0.0018, 0.0007], seg=3, n=1), STRAW[rng.randrange(3)])
for i in range(20):
    a, q = rng.uniform(0, TAU), 0.21 * rng.random() ** 0.5
    c = V(math.cos(a) * q, math.sin(a) * q, 0.02)
    for k in range(9):
        d = V(rng.gauss(0, 1), rng.gauss(0, 1), abs(rng.gauss(0, 0.45))).normalized()
        tinted(tube([c, c + d * 0.024], [0.0022, 0.0002], seg=3, n=1), (0.9, 0.85, 0.76))
nest = join(pieces, "nest")
nest.data.transform(Matrix.Translation((0, 0, 0.025)))  # clear of the ground, which may rise a little under it
print("RESULT nest tris", sum(len(p.vertices) - 2 for p in nest.data.polygons))
out = os.path.join(OUT, "mach_animal_habitat_3.glb")
bpy.ops.object.select_all(action="DESELECT")
nest.select_set(True)
bpy.context.view_layer.objects.active = nest
bpy.ops.export_scene.gltf(filepath=out, use_selection=True, export_format="GLB", export_animations=False,
                          export_vertex_color="NONE")
print("RESULT nest glb", os.path.getsize(out))
