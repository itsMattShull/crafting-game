"""Glimmer (a dog-sized invented pet) and its woven nest, the level 3 Animal Habitat.

Run: /tmp/bpyenv/bin/python creature_glimmer.py [--out DIR]
Blender Z-up, it faces -Y (glTF +Z), origin on the ground between its feet. Sizes in metres; the shapes and colours
are those of the approved concept renders.

Model: one skinned mesh with materials glimmer_fur (vertex colour; custom attributes _FURLEN and _FLOW drive the
game's shell fur, render/glimmer.ts), glimmer_eye, glimmer_wet (nose, mouth, claws), glimmer_glow (flank spots),
glimmer_lantern (the tail light) and glimmer_glint. Bones the game also turns: head, neck, jaw, lid±1, ear±1,
eartip±1, tail1..4, lantern. Legs are solved from where the feet stand, so they stay planted.
Clips: stand, sit, lie, sleep, walk, trot, run, sniff, dig, drop, bow, shake, scratch, pet, belly, bounce.
"""
import bpy, bmesh, math, os, sys, random
from mathutils import Vector, Matrix, noise as mnoise
from mathutils.kdtree import KDTree

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "public", "models", "machines")
if "--out" in sys.argv:
    OUT = sys.argv[sys.argv.index("--out") + 1]
from creature_common import *

rng = random.Random(4)

FUR = mat("glimmer_fur", 0.9, spec=0.15)
EYE = mat("glimmer_eye", 0.06, spec=0.7)
WET = mat("glimmer_wet", 0.35, spec=0.45)
GLOW = mat("glimmer_glow", 0.4, emit=(1.0, 0.72, 0.34))
LAMP = mat("glimmer_lantern", 0.2, emit=(1.0, 0.58, 0.18), spec=0.6)
GLINT = mat("glimmer_glint", 0.2, emit=(1.0, 0.98, 0.95))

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
brush = tube(TAIL, [0.031, 0.023, 0.018, 0.014, 0.01, 0.007], seg=12, n=5)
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


paint(brush, FUR, tail_col,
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


for ec, look, s in EYES:
    gaze = look.lerp(V(0, -1, 0.0), 0.6).normalized()
    skin = tuple(x * 0.9 for x in coat(ec + V(0, -0.02, 0.012), V(0, -1, 0)))
    rigid += make_eye(ec - look * 0.0022, 0.0158, look, gaze, s, ((0.34, 0.19, 0.06), (0.48, 0.31, 0.10), (0.72, 0.52, 0.16)),
                      skin, EYE, GLINT, FUR)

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
SKELETON = []


def bone(name, h, t, parent=None):
    SKELETON.append((name, h, t, parent))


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
LEGS = {(kind, s): g_leg(kind, s) for kind in "fh" for s in (-1, 1)}
for s in (-1, 1):
    j = LEGS[("f", s)]
    bone(f"uarm{s}", j[0], j[1], "chest")
    bone(f"farm{s}", j[1], j[2], f"uarm{s}")
    bone(f"paw{s}", j[2], j[3] + V(0, -0.03, -0.012), "root")
    j = LEGS[("h", s)]
    bone(f"thigh{s}", j[0], j[1], "hips")
    bone(f"shank{s}", j[1], j[2], f"thigh{s}")
    bone(f"foot{s}", j[2], j[3] + V(0, -0.02, -0.016), "root")
rig = make_rig("glimmer_rig", SKELETON)

# heat weights for the body and head; everything else is weighted by hand
AUTO = ["hips", "mid", "chest", "neck", "head"] + [f"{b}{s}" for b in ("uarm", "farm", "paw", "thigh", "shank", "foot") for s in (-1, 1)]
join([body, head], "glimmer_body")
heat_weights(body, rig, AUTO)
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
chain_weights(brush, ["tail1", "tail2", "tail3", "tail4", "tail4"], lambda co: kdp.find(co)[1] / 16.0)

mesh = finish_mesh([body, brush] + [o for s in (-1, 1) for o, _ in EARS[s][0]] + [o for o, _ in rigid + spots], rig, "glimmer")

# ------------------------------------------------------------------ posing (creature_common.py)
FORE = V(0, -1, 0)
bind(rig, mesh, LEGS, T(0, -0.128, -0.012),
     [("tail1", TAIL[0], TAIL[1]), ("tail2", TAIL[1], TAIL[2]), ("tail3", TAIL[2], TAIL[3]), ("tail4", TAIL[3], TAIL[5])])


def hang_lamp(pose):
    """The light hangs straight down, or the way "_lamp" says."""
    sway = pose.get("lantern", {}).get("r", (0, 0, 0))
    point(pose, "lantern", V(0, -0.012, -0.06), qarm(sway) @ Vector(pose.get("_lamp", (0, 0, -1))))
    pose["lantern"]["r"] = (0, 0, 0)


HOOKS.append(hang_lamp)
# Standing it is up on its legs: rump level with the shoulders, hind feet a little back
HIND_DY, HIND_TILT = 0.018, 7


def tall(pose, k=1.0, drop=0.0):
    add(pose, "root", w=(0, 0, 0.012 * k - drop))
    add(pose, "hips", r=(4 * k, 0, 0))
    add(pose, "chest", r=(-3 * k, 0, 0))
    return pose


def stand_feet(pose):
    for s in (-1, 1):
        paw(pose, "f", s)
        paw(pose, "h", s, dy=HIND_DY, tilt=HIND_TILT)


# ------------------------------------------------------------------ clips
# stand: alert and easy, breathing, little looks about, ears turning, tail swaying, a pant now and then
def stand(f, t):
    pose = tall(P())
    breathe(pose, t, 3)
    yaw = curve(f, [(0, 0), (30, 0), (40, 16), (66, 16), (78, -12), (104, -12), (116, 0), (150, 0)])
    add(pose, "neck", r=(0, 0, yaw * 0.4))
    add(pose, "head", r=(curve(f, [(0, 0), (44, -5), (80, 4), (120, 0)]), yaw * 0.25, yaw * 0.6))
    # weight shifting from one side to the other
    add(pose, "root", w=(0.006 * math.sin(TAU * t), 0, 0))
    ears(pose, left=curve(f, [(0, 0), (50, 0), (54, -14), (62, 0)]), right=curve(f, [(0, 0), (90, 0), (94, 16), (104, 0)]))
    tail(pose, side=10 * math.sin(TAU * t * 3), lag=5 * math.sin(TAU * t * 3 - 1.1))
    pant = curve(f, [(0, 0), (110, 0), (118, 1), (140, 1), (149, 0)])
    mouth(pose, pant * (0.65 + 0.15 * math.sin(TAU * f / 9)))
    blink(pose, f, 36, 100)
    stand_feet(pose)
    return pose


make("stand", 150, stand)


# sitting: rump on the ground, back sloping up, haunches folded either side with the hind feet flat beside them,
# forelegs straight under the shoulders, tail lying round behind
def sat(k=1.0, drop=0.0):
    pose = tall(P(), 1 - k)
    add(pose, "root", w=(0, -0.045 * k, -drop * k))
    add(pose, "hips", r=(-54 * k, 0, 0))
    add(pose, "mid", r=(4 * k, 0, 0))
    add(pose, "chest", r=(6 * k, 0, 0))
    add(pose, "neck", r=(16 * k, 0, 0))
    for s in (-1, 1):
        paw(pose, "f", s, dy=0.066 * k, dx=-0.006 * k)
        paw(pose, "h", s, dy=-0.088 * k + HIND_DY * (1 - k), dx=0.03 * k, dz=0.016 * k, tilt=-56 * k + HIND_TILT * (1 - k), yaw=14 * k)
    tail_down(pose, k=k)
    pose["_haunch"] = smooth(k * 1.6)
    return pose


SIT = rest_on(lambda d: sat(1, d), {"hips"})
print("RESULT sit drop", round(SIT, 3))
seated = lambda k=1.0: sat(k, SIT)


def sit(f, t):
    pose = seated()
    breathe(pose, t, 3)
    tilt = curve(f, [(0, 0), (30, 0), (38, 14), (70, 14), (80, 0), (150, 0)])
    yaw = curve(f, [(0, 0), (90, 0), (100, 24), (128, 24), (140, 0)])
    add(pose, "neck", r=(0, 0, yaw * 0.4))
    pose["_head"] = (2 + 1.5 * math.sin(TAU * t * 3), tilt, yaw)
    ears(pose, left=-tilt * 0.6, right=curve(f, [(0, 0), (112, 0), (116, 18), (126, 0)]))
    tail_down(pose, sweep=9 * math.sin(TAU * t * 2), lag=4 * math.sin(TAU * t * 2 - 1))
    blink(pose, f, 55, 118)
    return pose


make("sit", 150, sit)


# lying: down on its chest with the forelegs stretched out, hips rolled over onto one haunch, hind feet to the side
def lain(drop=0.0):
    pose = P()
    add(pose, "root", w=(0, 0.02, -drop))
    face(pose, "hips", qarm((-12, 30, 10)))
    face(pose, "mid", qarm((-9, 16, 4)))
    face(pose, "chest", qarm((-4, 3, 0)))
    add(pose, "neck", r=(6, 0, 0))
    paw(pose, "f", 1, dy=-0.10, dx=-0.004, dz=0.008, tilt=-26)
    paw(pose, "f", -1, dy=-0.078, dx=0.004, dz=0.008, tilt=-26, yaw=8)
    paw(pose, "h", 1, dy=-0.10, dx=0.0, dz=0.016, tilt=-62, yaw=16)
    paw(pose, "h", -1, dy=-0.05, dx=0.075, dz=0.018, tilt=-66, yaw=42)
    tail_down(pose)
    return pose


LIE = rest_on(lain, TORSO, 0.009)
print("RESULT lie drop", round(LIE, 3))


def lie(f, t):
    pose = lain(LIE)
    breathe(pose, t, 3, 0.8)
    yaw = curve(f, [(0, 0), (40, 0), (52, 16), (86, 16), (98, -12), (130, -12), (142, 0)])
    add(pose, "neck", r=(0, 0, yaw * 0.4))
    pose["_head"] = (curve(f, [(0, 3), (60, 7), (110, 0), (150, 3)]), yaw * 0.2, yaw)
    tail_down(pose, sweep=7 * math.sin(TAU * t * 2), lag=4 * math.sin(TAU * t * 2 - 1))
    ears(pose, back=5)
    blink(pose, f, 30, 108)
    return pose


make("lie", 150, lie)


# sleep: curled right round on one side, nose to tail, feet tucked into the middle, slow breathing and a dreaming kick
def curled(drop=0.0, neck=70.0, br=0.0, tw=0.0):
    pose = P()
    add(pose, "root", w=(-0.085, -0.06, -drop))
    face(pose, "hips", qarm((0, -38, -12)))
    face(pose, "mid", qarm((0, -36 + 1.5 * br, 32)))
    face(pose, "chest", qarm((4, -26 + 1.5 * br, 76)))
    face(pose, "neck", qarm((neck, -8, 122)))
    pose["_head"] = (12, 6, 168)
    o = V(-0.085, -0.06, 0)
    feet = pose["_feet"] = {}
    feet[("f", 1)] = (o + V(0.150, -0.030, 0.014), -20, 104)
    feet[("f", -1)] = (o + V(0.125, -0.085, 0.012), -20, 92)
    feet[("h", -1)] = (o + V(0.150, 0.012 - 0.012 * tw, 0.028), -60, 52)
    feet[("h", 1)] = (o + V(0.140, 0.048 - 0.02 * tw, 0.05 + 0.006 * tw), -58, 56)
    pose["_tail"] = [V(0.72, 0.66, -0.3), V(0.98, 0.22, -0.02), V(0.86, -0.5, 0.0), V(0.42, -0.9, 0.0)]
    pose["_lamp"] = (0.1, -0.98, -0.12)
    return pose


CURL = rest_on(curled, TORSO)
CHIN = reach_nose(lambda n: curled(CURL, n), 0.062)
print("RESULT curl drop", round(CURL, 3), "neck", round(CHIN, 1))


def sleep(f, t):
    tw = curve(f, [(80, 0), (83, 1), (86, 0), (90, 0.7), (94, 0)])
    pose = curled(CURL, CHIN, math.sin(TAU * t * 2), tw)
    ears(pose, back=62 + 10 * tw, out=10, tip=10)
    lids(pose, 1)
    mouth(pose, 0.1 * tw)
    return pose


make("sleep", 150, sleep)


# ---- gaits: each paw is planted while the body passes over it, then folds and swings forward
def step_foot(pose, kind, s, q, duty, front, back, lift, fold=52):
    base, lean = (0.0, 0.0) if kind == "f" else (HIND_DY, HIND_TILT)
    if q < duty:  # planted: from in front to behind, the heel rolling up over the toes at the end
        u = q / duty
        y, z, tilt = front + (back - front) * u, 0.0, curve(u, [(0, -8), (0.2, 0), (0.6, 4), (1, 26)])
    else:
        u = (q - duty) / (1 - duty)
        y = back + (front - back) * smooth(u)
        if kind == "h":  # the hock folds, the foot itself skims
            lift, fold = lift * 0.35, fold * 0.5
        z = lift * math.sin(math.pi * min(1, u * 1.05)) if u < 0.95 else 0.0
        tilt = curve(u, [(0, 26), (0.35, fold), (0.8, 4), (1, -8)])
    paw(pose, kind, s, dy=base + y, dz=z, tilt=lean + tilt)


def gait(phases, duty, reach, lift, drop, bob, pitch, sway, neck, ear, wag, tongue):
    def fn(f, t):
        pose = tall(P(), 1, drop)
        beat = math.sin(TAU * 2 * t)
        add(pose, "root", w=(0, 0, bob * math.cos(TAU * 2 * t)))
        # hips and shoulders swing against each other, and roll toward the leg that carries
        turn = math.sin(TAU * t)
        add(pose, "hips", r=(pitch * beat, 1.6 * sway * math.cos(TAU * t), 1.3 * sway * turn))
        add(pose, "mid", r=(0, -1.2 * sway * math.cos(TAU * t), -1.6 * sway * turn))
        add(pose, "chest", r=(-pitch * beat, -1.2 * sway * math.cos(TAU * t), -1.0 * sway * turn))
        add(pose, "neck", r=(neck, 0, sway * turn * 0.8))
        pose["_head"] = (2 + pitch * 1.4 * math.sin(TAU * 2 * t - 0.9), 0, 0)
        for (kind, s), ph in phases.items():
            step_foot(pose, kind, s, (t + ph) % 1, duty, -reach, reach, lift)
        ears(pose, back=ear + 5 * math.sin(TAU * 2 * t - 1.0), tip=7 * math.sin(TAU * 2 * t - 2.0))
        tail(pose, up=-4 + 3 * beat, side=wag * turn, lag=wag * 0.5 * math.sin(TAU * t - 1))
        mouth(pose, tongue)
        return pose

    return fn


# walk (one foot at a time) and trot (diagonal pairs) cover the ground at the sim's 0.9 and 2.4 m/s, so planted feet
# do not slide: reach = speed x planted time / 2
make("walk", 12, gait({("h", 1): 0.0, ("f", 1): 0.75, ("h", -1): 0.5, ("f", -1): 0.25}, 0.58, 0.104, 0.036,
                      0.016, 0.003, 0.8, 1.8, 6, 0, 8, 0.0))
make("trot", 8, gait({("h", 1): 0.0, ("f", -1): 0.0, ("h", -1): 0.5, ("f", 1): 0.5}, 0.36, 0.115, 0.055,
                     0.024, 0.008, 1.2, 1.0, 4, 8, 9, 0.5))


# run: a gallop. The back rounds as the hind feet reach under, then the whole body opens out as the forefeet reach
def run(f, t):
    pose = tall(P(), 1, 0.02)
    g = math.cos(TAU * (t - 0.93))
    add(pose, "root", w=(0, 0, 0.012 * math.cos(TAU * 2 * (t - 0.93)) - 0.012 * g))
    rock = 5 * math.sin(TAU * (t - 0.05))  # up in front as the hind feet drive, down onto the forefeet
    add(pose, "hips", r=(-15 * g - rock, 0, 0))
    add(pose, "mid", r=(13 * g, 0, 0))
    add(pose, "chest", r=(9 * g, 0, 0))
    add(pose, "neck", r=(20 - 8 * g + rock * 0.6, 0, 0))
    pose["_head"] = (4 - 3 * g, 0, 0)
    for (kind, s), ph in {("h", 1): 0.0, ("h", -1): 0.92, ("f", 1): 0.5, ("f", -1): 0.4}.items():
        front, back = (-0.16, 0.12) if kind == "f" else (-0.18, 0.14)
        step_foot(pose, kind, s, (t + ph) % 1, 0.26, front, back, 0.085, 70)
    ears(pose, back=34 + 8 * math.sin(TAU * t - 1.0), tip=10 * math.sin(TAU * t - 2.0))
    tail(pose, up=-20 + 8 * g, side=5 * math.sin(TAU * t), curl=-10)
    mouth(pose, 0.8)
    return pose


make("run", 9, run)


# sniff: legs nearly straight, neck reaching down, nose just off the ground and casting left and right
def nosing(neck, k=1.0, pitch=62, drop=0.014):
    pose = tall(P(), 1, drop * k)
    add(pose, "hips", r=(5 * k, 0, 0))
    add(pose, "chest", r=(9 * k, 0, 0))
    add(pose, "neck", r=(neck * k, 0, 0))
    pose["_head"] = (pitch * k, 0, 0)
    for s in (-1, 1):
        paw(pose, "f", s, dy=0.012 * k)
        paw(pose, "h", s, dy=HIND_DY, tilt=HIND_TILT)
    return pose


SNIFF = reach_nose(nosing, 0.026)


def sniff(f, t):
    pose = nosing(SNIFF)
    sweep = math.sin(TAU * t)
    add(pose, "neck", r=(-3 + 3 * math.sin(TAU * t * 4), 0, 0))
    add(pose, "chest", r=(0, 0, 12 * sweep))
    pose["_head"] = (62 + 3 * math.sin(TAU * f / 6), 0, 30 * math.sin(TAU * t - 0.3))
    for s in (-1, 1):
        up = max(0.0, math.sin(TAU * t * 2 + (0 if s > 0 else math.pi)))
        paw(pose, "f", s, dy=0.012 - 0.02 * up, dz=0.02 * up, tilt=20 * up)
    ears(pose, back=52, out=8, tip=14)
    tail(pose, up=4, side=20 * math.sin(TAU * t * 4), lag=8 * math.sin(TAU * t * 4 - 1))
    return pose


make("sniff", 60, sniff)


# dig: chest low and rump high, forepaws raking soil back under it in turn, stopping once to push its nose in
def digging(neck, pitch=48):
    pose = P()
    add(pose, "root", w=(0, 0.03, 0.006))
    add(pose, "hips", r=(17, 0, 0))
    add(pose, "mid", r=(4, 0, 0))
    add(pose, "chest", r=(2, 0, 0))
    add(pose, "neck", r=(neck, 0, 0))
    pose["_head"] = (pitch, 0, 0)
    stand_feet(pose)
    return pose


DIG, POKE = reach_nose(digging, 0.075), reach_nose(lambda n: digging(n, 60), 0.022)


def dig(f, t):
    go = 1 - curve(f, [(0, 0), (34, 0), (40, 1), (52, 1), (60, 0)])
    pose = digging(DIG * go + POKE * (1 - go), 60 - 12 * go)
    rake = math.sin(TAU * f / 10)
    add(pose, "chest", r=(0, 4 * go * rake, 0))
    add(pose, "hips", r=(0, -2 * go * rake, 3 * go * rake))
    pose["_head"] = (60 - 12 * go + 2 * rake * go, 0, 7 * math.sin(TAU * f / 30))
    for s, off in ((-1, 0.0), (1, 0.5)):
        q = (f / 10 + off) % 1
        if q < 0.5:
            u = q / 0.5
            y, z, tilt = -0.055 + 0.115 * smooth(u), 0.0, 6 + 34 * u
        else:
            u = (q - 0.5) / 0.5
            y, z, tilt = 0.06 - 0.115 * smooth(u), 0.045 * math.sin(math.pi * u), 40 - 34 * u
        paw(pose, "f", s, dy=y * go - 0.02 * (1 - go), dz=z * go, tilt=tilt * go, dx=-0.012 * go)
        paw(pose, "h", s, dy=HIND_DY + 0.03, dx=0.016, tilt=HIND_TILT)
    ears(pose, back=48, tip=12)
    tail(pose, up=6, side=14 * math.sin(TAU * f / 20), lag=6 * math.sin(TAU * f / 20 - 1))
    return pose


make("dig", 60, dig)


# drop: bows its head over the nest's rim, lets go, and comes up pleased
DROP = reach_nose(lambda n: nosing(n, 1, 52, 0.012), 0.1)


def drop(f, t):
    w = curve(f, [(0, 0), (14, 1), (26, 1), (42, 0)])
    pose = nosing(DROP, w, 52, 0.012)
    mouth(pose, curve(f, [(0, 0), (16, 0), (20, 0.8), (30, 0.2), (42, 0.5)]))
    ears(pose, back=44 * w, tip=12 * w)
    tail(pose, up=4 * w, side=18 * math.sin(TAU * f / 14), lag=8 * math.sin(TAU * f / 14 - 1))
    return pose


make("drop", 42, drop, loop=False)


# bow: the morning stretch, elbows to the ground and rump high, with a great yawn, then up again
def bow(f, t):
    a = curve(f, [(0, 0), (16, 1), (44, 1), (60, 0)])
    pose = tall(P(), 1 - a)
    add(pose, "root", w=(0, 0.035 * a, 0.006 * a))
    add(pose, "hips", r=(25 * a, 0, 0))
    add(pose, "mid", r=(8 * a, 0, 0))
    add(pose, "chest", r=(-4 * a, 0, 0))
    add(pose, "neck", r=(-14 * a, 0, 0))
    y = curve(f, [(0, 0), (18, 0), (28, 1), (38, 1), (46, 0)])
    pose["_head"] = (-10 * a - 8 * y, 0, 0)
    for s in (-1, 1):
        paw(pose, "f", s, dy=-0.10 * a, tilt=-22 * a, dx=0.004 * a)
        paw(pose, "h", s, dy=HIND_DY + 0.03 * a, tilt=HIND_TILT + 6 * a)
    mouth(pose, 1.5 * y)
    lids(pose, min(1.0, y * 1.2))
    ears(pose, back=26 * a, tip=10 * a)
    tail(pose, up=-14 * a, side=12 * a * math.sin(TAU * f / 18), lag=6 * a * math.sin(TAU * f / 18 - 1))
    return pose


make("bow", 60, bow, loop=False)


# shake: a whole-body shake that runs from the head back to the tail, feet braced, ears flapping
def shake(f, t):
    pose = tall(P(), 1, 0.008)
    k = curve(f, [(0, 0), (4, 1), (22, 0.8), (36, 0)])

    def q(lag):
        return math.sin(TAU * f / 6 - lag) * k

    add(pose, "hips", r=(0, -12 * q(2.6), 6 * q(2.6)))
    add(pose, "mid", r=(0, 8 * q(1.8), 0))
    add(pose, "chest", r=(0, 14 * q(1.2), 0))
    add(pose, "neck", r=(12 * k, 14 * q(0.5), 0))
    add(pose, "head", r=(4 * k, 30 * q(0), 8 * q(0.4)))
    for s in (-1, 1):
        add(pose, f"ear{s}", r=(14 * k, 38 * q(1.6) + s * 20 * k, 0))
        add(pose, f"eartip{s}", r=(10 * k, 36 * q(2.4), 0))
    tail(pose, side=28 * q(3.4), lag=14 * q(4.2))
    if 3 <= f <= 28:
        lids(pose, 0.95)
    stand_feet(pose)
    for s in (-1, 1):
        paw(pose, "f", s, dx=0.012 * min(1, k * 2))
        paw(pose, "h", s, dy=HIND_DY, tilt=HIND_TILT, dx=0.014 * min(1, k * 2))
    return pose


make("shake", 36, shake, loop=False)


# scratch: sits leaning onto one haunch, neck bent down to meet the hind foot drumming at it
def scratch(f, t):
    w = curve(f, [(0, 0), (10, 1), (48, 1), (60, 0)])
    pose = seated(w)
    drum = math.sin(TAU * f / 4.5) if 12 <= f <= 46 else 0
    add(pose, "hips", r=(0, 14 * w, 0))
    add(pose, "mid", r=(8 * w, 0, -14 * w))
    add(pose, "chest", r=(10 * w, -6 * w, -16 * w))
    add(pose, "neck", r=(26 * w, -10 * w, -30 * w))
    pose["_head"] = (14 * w + 2 * drum, -38 * w - 3 * drum, -62 * w)
    if w > 0:
        itch = fk(pose, "neck") @ V(-0.075, -0.13, 0.33)
        toe, tilt, yaw = pose["_feet"][("h", -1)]
        lifted = itch + V(-0.004, 0.014 * drum, -0.014 * drum)
        pose["_feet"][("h", -1)] = (toe.lerp(lifted, smooth(w)), tilt + (-30 - 10 * drum) * w, yaw)
    ears(pose, back=16 * w, out=4 * w, right=10 * w + 8 * drum)
    if 12 <= f <= 46:
        lids(pose, 1)
    mouth(pose, 0.35 * w)
    return pose


make("scratch", 60, scratch, loop=False)


# pet: sitting, leans its head up into your hand, eyes shut, tail sweeping the ground
def pet(f, t):
    pose = seated()
    press = math.sin(TAU * t)
    add(pose, "mid", r=(0, 3 * press, 0))
    add(pose, "neck", r=(-4 - 2 * press, 5 * press, 0))
    pose["_head"] = (-12 - 4 * press, 12 * math.sin(TAU * t - 0.6), 6 * math.sin(TAU * t - 1))
    ears(pose, back=30 + 4 * press, out=8, tip=8)
    lids(pose, 0.92)
    mouth(pose, 0.12 + 0.05 * math.sin(TAU * t * 5))
    tail_down(pose, sweep=26 * math.sin(TAU * t * 3), lag=8 * math.sin(TAU * t * 3 - 1))
    return pose


make("pet", 60, pet)


# belly: flops over onto its back for a rub, paws folded and waving, head lolling, then rolls up again
def rolled(roll, w, wig=0.0, wave=0.0, drop=0.0):
    pose = P()
    centre = V(0, 0.02, 0.27)
    R = qarm((0, roll, 0))
    add(pose, "root", r=(0, roll, 0), w=tuple(V(0, 0.02, 0.27 - drop) - R @ centre))
    pose["_rolled"] = True
    # a loose curve through the back, hips falling to one side
    add(pose, "hips", r=(0, 10 * w, 0))
    add(pose, "mid", r=(5 * w, 0, 7 * w + 3 * wig))
    add(pose, "chest", r=(2 * w, -8 * w, 7 * w))
    for s in (-1, 1):
        k = math.sin(wave + (0 if s > 0 else 2.0)) * w
        pose.setdefault("_feet", {})[("f", s)] = (TOE[("f", s)] + V(s * 0.012, -0.03 + 0.01 * k, 0.115 + 0.012 * k) * w, (58 + 12 * k) * w, 0)
        pose["_feet"][("h", s)] = (TOE[("h", s)] + V(s * 0.05, -0.03 - 0.012 * k, 0.085) * w, (30 + 10 * k) * w + HIND_TILT * (1 - w), 0)
    return pose


def flop(f, drop=0.0):
    w = curve(f, [(0, 0), (12, 1), (118, 1), (135, 0)])  # folds its legs before it rolls
    roll = curve(f, [(0, 0), (7, 0), (26, 172), (104, 172), (124, 0)])
    back = smooth((roll - 50) / 110)
    wig = math.sin(TAU * f / 22) * back
    pose = rolled(roll + 5 * wig, w, wig, TAU * f / 18, drop)
    # head thrown back onto the ground and turned to look at you
    add(pose, "neck", r=(42 * back, 0, 12 * back))
    add(pose, "head", r=(-4 * back + 3 * wig, -46 * back, 8 * back))
    return pose, back, w


# it comes down onto whatever part of it is lowest: feet, then chest and side, then back
SKIN = set(VG) - {"ear1", "ear-1", "eartip1", "eartip-1", "tail1", "tail2", "tail3", "tail4", "lantern"}
FALL = [(f, rest_on(lambda d: flop(f, d)[0], SKIN, 0.0 if f in (0, 135) else -0.004, 1)) for f in (*range(0, 30, 3), 102, 105, 108, 111, 114, 117, 120, 123, 126, 129, 132, 135)]


def fall(f):
    for (a, va), (b, vb) in zip(FALL, FALL[1:]):
        if f <= b:
            return va + (vb - va) * (f - a) / (b - a)
    return 0.0


def belly(f, t):
    pose, back, w = flop(f, fall(f))
    low = 1 - abs(2 * back - 1)  # on its side, the ear beneath folds flat
    tail_down(pose, 16 * math.sin(TAU * f / 12) * back, 5 * math.sin(TAU * f / 12 - 1) * back, w)
    ears(pose, back=8 * back, out=42 * back, left=70 * low)
    mouth(pose, 0.8 * back)
    if 40 <= f <= 100:
        lids(pose, 0.8)
    return pose


make("belly", 135, belly, loop=False)


# bounce: so pleased to see you: gathers, springs up off its forefeet, lands and hops behind, tail going round
def bounce(f, t):
    up = max(0.0, math.sin(TAU * t)) ** 0.8
    dip = max(0.0, math.sin(TAU * t - math.pi))
    pose = tall(P(), 1, 0.024 * dip)
    add(pose, "root", w=(0, 0.012 * up, -0.012 * up))
    add(pose, "hips", r=(-25 * up + 6 * dip, 0, 5 * math.sin(TAU * t)))
    add(pose, "mid", r=(-3 * up, 0, 0))
    add(pose, "chest", r=(6 * up, 0, -4 * math.sin(TAU * t)))
    add(pose, "neck", r=(8 * up, 0, 0))
    pose["_head"] = (-6 - 5 * up + 4 * dip, 6 * math.sin(TAU * t), 0)
    for s in (-1, 1):
        lead = 0.018 if s > 0 else 0.0
        paw(pose, "f", s, dy=(-0.03 - lead) * up, dz=(0.12 + lead) * up, tilt=62 * up)
        paw(pose, "h", s, dy=HIND_DY, tilt=HIND_TILT)
    ears(pose, back=10 - 18 * up, tip=18 * dip - 8)
    tail(pose, up=26 * up, side=36 * math.sin(TAU * t * 2), lag=16 * math.sin(TAU * t * 2 - 1))
    mouth(pose, 0.9)
    return pose


make("bounce", 24, bounce)

os.makedirs(OUT, exist_ok=True)
export_creature(os.path.join(OUT, "creature_glimmer.glb"), rig, mesh)

# ------------------------------------------------------------------ the woven nest
for o in list(sc.collection.objects):
    bpy.data.objects.remove(o)
BARK = [(0.34, 0.23, 0.13), (0.47, 0.34, 0.19), (0.6, 0.47, 0.28), (0.26, 0.18, 0.11)]
STRAW = [(0.76, 0.63, 0.4), (0.62, 0.5, 0.3), (0.48, 0.37, 0.21)]
pieces = []


def rim_h(a):  # lower at the front, so you can see in
    front = max(0.0, math.cos(a + math.pi / 2))
    return 1.0 - 0.55 * front ** 2


# a woven core under the loose twigs, so no gaps show
for ring, (R, z, r) in enumerate(((0.262, 0.018, 0.022), (0.278, 0.048, 0.024), (0.276, 0.082, 0.02))):
    pts = [V(math.cos(a) * R, math.sin(a) * R, max(0.012, z * rim_h(a))) for a in (TAU * i / 24 for i in range(25))]
    tinted(tube(pts, [r] * len(pts), seg=6, n=1), BARK[3 if ring == 0 else 0], pieces)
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
    tinted(tube(pts, [r * 0.6, r, r, r * 0.9, r * 0.35], seg=4, n=2), BARK[rng.randrange(4)], pieces)
# soft lining: a felted pad, dry grass and tufts of shed fluff
pad = ell((0, 0, 0.006), (0.25, 0.25, 0.016), seg=28)
tinted(pad, (0.56, 0.46, 0.3), pieces)
for i in range(300):
    a, q = rng.uniform(0, TAU), 0.24 * rng.random() ** 0.5
    z = 0.019 + rng.uniform(0, 0.007)
    d = a + rng.uniform(1.0, 2.1)
    p0 = V(math.cos(a) * q, math.sin(a) * q, z)
    p1 = p0 + V(math.cos(d) * 0.045, math.sin(d) * 0.045, rng.uniform(-0.004, 0.006))
    tinted(tube([p0, p1], [0.0018, 0.0007], seg=3, n=1), STRAW[rng.randrange(3)], pieces)
for i in range(20):
    a, q = rng.uniform(0, TAU), 0.21 * rng.random() ** 0.5
    c = V(math.cos(a) * q, math.sin(a) * q, 0.02)
    for k in range(9):
        d = V(rng.gauss(0, 1), rng.gauss(0, 1), abs(rng.gauss(0, 0.45))).normalized()
        tinted(tube([c, c + d * 0.024], [0.0022, 0.0002], seg=3, n=1), (0.9, 0.85, 0.76), pieces)
nest = join(pieces, "nest")
nest.data.transform(Matrix.Translation((0, 0, 0.025)))  # clear of the ground, which may rise a little under it
export_plain(os.path.join(OUT, "mach_animal_habitat_3.glb"), nest)
