"""The Skimsail (an invented glider about as big as a cat) and its roost, the level 6 Animal Habitat.

Run: /tmp/bpyenv/bin/python creature_skimsail.py [--out DIR]
Blender Z-up, it faces -Y (glTF +Z). The bind pose is the glide, the body 0.2 m above the origin; the sitting clips bring
it down so that the origin is the ground under it. Sizes in metres; shapes and colours are those of the approved concept.

Model: a skinned mesh ("skimsail") and the parcel it carries under its belly ("parcel"). Materials: skimsail_fur,
skimsail_skin (lids, lips, ear linings, toes), skimsail_eye, skimsail_wet (nose, claws), skimsail_sail (the skin sails
and tail vane, two sided), skimsail_hair (whiskers, ear plumes), skimsail_glint, skimsail_load (the parcel).
Bones the game also turns: head, neck, jaw, lid±1, ear±1, eartip±1, tail1..4.
Clips: perch, preen, sleep, greet, takeoff, glide, flap, land, pet.
"""
import bpy, bmesh, math, os, sys, random
from mathutils import Vector, Matrix, noise as mnoise
from mathutils.kdtree import KDTree
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "public", "models", "machines")
if "--out" in sys.argv:
    OUT = sys.argv[sys.argv.index("--out") + 1]
from creature_common import *

rng = random.Random(23)
os.makedirs(OUT, exist_ok=True)

FUR = mat("skimsail_fur", 0.9, spec=0.1)
SKIN = mat("skimsail_skin", 0.75, spec=0.2)
EYE = mat("skimsail_eye", 0.05, spec=0.75)
WET = mat("skimsail_wet", 0.35, spec=0.5)
SAILM = mat("skimsail_sail", 0.6, spec=0.3)
SAILM.use_backface_culling = False
HAIR = mat("skimsail_hair", 0.7, spec=0.2)
HAIR.use_backface_culling = False
GLINT = mat("skimsail_glint", 0.2, emit=(1.0, 0.98, 0.95))
LOAD = mat("skimsail_load", 0.85, spec=0.2)

RUST, DEEP, CREAM = (0.66, 0.36, 0.17), (0.30, 0.15, 0.10), (0.92, 0.84, 0.68)
MASK, SAIL, PINK = (0.13, 0.10, 0.11), (0.86, 0.45, 0.20), (0.50, 0.27, 0.26)

Z = V(0, 0, 0.2)
H = V(0.0, -0.175, 0.040) + Z
Rm = Matrix.Rotation(D(2), 3, "X")
Ri = Rm.inverted()
T = lambda x, y, z: H + Rm @ V(x, y, z)


def dim(c, k):
    return (c[0] * k, c[1] * k, c[2] * k)


def grid(fn, R, S, name="sheet"):
    bm = bmesh.new()
    g = [[bm.verts.new(fn(i / R, j / S)) for j in range(S + 1)] for i in range(R + 1)]
    for i in range(R):
        for j in range(S):
            bm.faces.new((g[i][j], g[i][j + 1], g[i + 1][j + 1], g[i + 1][j]))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = link(me, name)
    smooth_shade(o)
    return o, [(i / R, j / S) for i in range(R + 1) for j in range(S + 1)]


def poly(pts, u):
    n = len(pts) - 1
    k = min(n - 1, int(u * n))
    return pts[k].lerp(pts[k + 1], u * n - k)


# ------------------------------------------------------------------ head, jaw, body
hp = [(T(0, 0.008, 0.008), (0.060, 0.057, 0.052)),
      ("cap", T(0, -0.022, -0.012), T(0, -0.062, -0.022), 0.027, 0.0155)]
for s in (-1, 1):
    hp += [(T(s * 0.033, -0.008, -0.018), (0.031, 0.031, 0.027)),
           (T(s * 0.01, -0.054, -0.028), (0.014, 0.015, 0.012))]
head = blob(hp, voxel=0.002, sm=7, name="head")
EYES = []
for s in (-1, 1):
    look = (Rm @ V(s * 0.45, -1, 0.04)).normalized()
    ec = T(s * 0.0295, -0.040, 0.008)
    carve(head, ec + look * 0.015, 0.025, 0.0105, axis=tuple(look))
    EYES.append((ec, look, s))
decimate(head, 4200)
jaw = blob([("cap", T(0, -0.008, -0.033), T(0, -0.052, -0.038), 0.019, 0.0085)], voxel=0.0016, sm=4, name="jaw")
decimate(jaw, 500)

NECK_BASE, CHEST_PT = V(0, -0.13, 0.015) + Z, V(0, -0.06, 0.0) + Z
MID_PT, RUMP = V(0, 0.04, 0.0) + Z, V(0, 0.115, 0.0) + Z
chain = [(T(0, 0.012, -0.012), 0.04), (NECK_BASE, 0.048), (CHEST_PT, 0.062), (MID_PT, 0.060), (RUMP, 0.044)]
body = blob([("cap", a, b, ra, rb) for (a, ra), (b, rb) in zip(chain, chain[1:])], voxel=0.0032, sm=10, name="skimsail")
decimate(body, 4200)


def coat_col(p, n, belly=None):
    v = mnoise.noise(p * 48) * 0.5 + mnoise.noise(p * 160) * 0.4
    h = Ri @ (p - H)
    headness = 1 - step(0.066, 0.09, h.length)
    belly = step(0.1, 0.65, -n.z) if belly is None else belly
    c = mix(RUST, DEEP, step(0.1, 0.5, mnoise.noise(V(p.x * 14, p.y * 55, p.z * 55))) * (1 - belly))
    c = mix(c, CREAM, belly)
    if headness > 0:
        hc = mix(RUST, DEEP, step(0.022, 0.05, h.z))
        hc = mix(hc, CREAM, step(-0.008, -0.03, h.z))
        hc = mix(hc, CREAM, step(-0.04, -0.062, h.y) * step(0.0, -0.014, h.z))
        for s in (-1, 1):  # a bandit mask sweeping back from the eyes, pale brows above
            a, b = V(s * 0.026, -0.052, 0.002), V(s * 0.072, 0.012, 0.018)
            t = max(0, min(1, (h - a).dot(b - a) / (b - a).length_squared))
            d = (h - a.lerp(b, t)).length + v * 0.006
            hc = mix(hc, MASK, step(0.030, 0.018, d))
            hc = mix(hc, CREAM, step(0.016, 0.006, (h - V(s * 0.028, -0.043, 0.038)).length))
            re = (h - V(s * 0.031, -0.05, 0.008)).length
            hc = mix(hc, (0.86, 0.66, 0.46), step(0.027, 0.019, re) * 0.8)
        hc = mix(hc, MASK, step(0.008, 0.002, abs(h.x)) * step(0.015, 0.045, h.z) * 0.8)
        c = mix(c, hc, headness)
    return mix(c, (c[0] * 0.74, c[1] * 0.71, c[2] * 0.7), max(0, v))


def coat(p, n):
    return dim(coat_col(p, n), 0.9)


NOSE_C = T(0, -0.077, -0.018)


def head_len(p, n):
    if min((p - ec).length for ec, _, _ in EYES) < 0.0196:
        return 0.0
    d = (p - NOSE_C).length
    if d < 0.012:
        return 0.0
    h = Ri @ (p - H)
    base = 0.002 + 0.006 * step(0.025, 0.09, d)
    return base + 0.011 * step(0.035, 0.052, abs(h.x)) * step(0.0, -0.02, h.z)


paint(head, FUR, coat, head_len, lambda p, n: (p - NOSE_C))
paint(jaw, FUR, lambda p, n: (0.2, 0.08, 0.09) if (Ri @ (p - H)).z > -0.033 else coat(p, n),
      lambda p, n: 0.0 if (Ri @ (p - H)).z > -0.033 else 0.002, lambda p, n: V(0, 1, -0.2))
paint(body, FUR, coat, lambda p, n: 0.012, lambda p, n: V(0, 1, -0.3))
rigid = [(jaw, "jaw")]

# ---- eyes: large, orange-amber
for ec, look, s in EYES:
    gaze = look.lerp(V(0, -1, 0.0), 0.45).normalized()
    c, r = ec - look * 0.0042, 0.0154
    skin = dim((0.62, 0.42, 0.3), 0.75)
    rigid += make_eye(c, r, look, gaze, s, ((0.34, 0.15, 0.03), (0.62, 0.34, 0.07), (0.88, 0.62, 0.2)), skin, EYE,
                      GLINT, SKIN, pupil=29, rim=60, wide=52, high=39, low=31, tilt=9)

nose = blob([(T(0, -0.0755, -0.017), (0.0092, 0.007, 0.0075))], voxel=0.0008, sm=3, name="nose")
for s in (-1, 1):
    carve(nose, T(s * 0.0052, -0.083, -0.017), 0.004, 0.0035, axis=tuple(Rm @ V(s * 0.35, -1, 0)))
decimate(nose, 320)
paint(nose, WET, lambda p, n: (0.55, 0.27, 0.27))
rigid.append((nose, "head"))
hbvh = BVHTree.FromObject(head, bpy.context.evaluated_depsgraph_get())


def snap(p, out=0.0007):
    hit = hbvh.find_nearest(p)
    return hit[0] + hit[1] * out


def fine(pts, radii, col, material, bone="head", n=2, seg=4):
    o = tube(pts, radii, seg=seg, n=n)
    paint(o, material, lambda p, nn: col)
    rigid.append((o, bone))
    return o


fine([snap(T(0, -0.076, -0.025)), snap(T(0, -0.07, -0.033))], [0.0007, 0.0009], (0.14, 0.07, 0.07), SKIN, n=1)
for s in (-1, 1):
    fine([snap(T(s * x, y, z)) for x, y, z in ((0.0, -0.07, -0.033), (0.01, -0.064, -0.036), (0.021, -0.053, -0.035),
                                              (0.028, -0.042, -0.029))], [0.0008, 0.0011, 0.0008, 0.0002],
         (0.14, 0.07, 0.07), SKIN)
    for row in range(3):
        for j in range(4):
            a = snap(T(s * (0.011 + 0.003 * j), -0.064 + 0.006 * j, -0.022 - 0.004 * row), 0.0003)
            d = Rm @ V(s, -0.3 + 0.15 * j, -0.1 * row)
            ln = rng.uniform(0.028, 0.055)
            fine([a, a + d * ln * 0.4 + V(0, 0, 0.003), a + d * ln * 0.75, a + d * ln - V(0, 0, 0.009)],
                 [0.0004, 0.00032, 0.00022, 0.00008], (0.93, 0.9, 0.82), HAIR, n=2, seg=3)

# ---- tall cupped ears ending in long plumes
EARS = {}
for s in (-1, 1):
    base = T(s * 0.038, 0.008, 0.036)
    tip = T(s * 0.079, 0.028, 0.098)
    front = (Rm @ V(s * 0.3, -1, 0.05)).normalized()
    d = tip - base
    side = d.cross(front).normalized()
    front = side.cross(d).normalized()
    if front.dot(Rm @ V(0, -1, 0)) < 0:
        front = -front

    def pt(u, v, off, base=base, d=d, side=side, front=front):
        w = 0.029 * (math.sin(math.pi * min(1, 0.32 + u * 0.68)) ** 0.9) + 0.0006
        vv = v * 2 - 1
        return base + d * u + side * (vv * w) + front * ((vv * vv - 0.45) * w * 0.75 + off)

    def inner(p, n, base=base, d=d):
        u = max(0, min(1, (p - base).dot(d) / d.length_squared))
        return mix(mix((0.62, 0.36, 0.33), (0.36, 0.2, 0.2), step(0.6, 0, u)), MASK, step(0.68, 0.95, u))

    def outer(p, n, base=base, d=d):
        u = max(0, min(1, (p - base).dot(d) / d.length_squared))
        return mix(RUST, MASK, step(0.55, 0.95, u))

    parts = []
    for off, fn_, mt, ln in ((-0.0016, outer, FUR, 0.005), (0.0016, inner, SKIN, 0.0)):
        o, uv = grid(lambda u, v: pt(u, v, off), 9, 8, "ear")
        paint(o, mt, fn_, lambda p, n, ln=ln: ln, lambda p, n, d=d: d)
        parts.append(o)
    edge = [pt(i / 10, 0, 0) for i in range(11)] + [pt(1 - i / 10, 1, 0) for i in range(11)]
    rim = tube(edge, [0.0024] * len(edge), seg=5, n=1)
    paint(rim, FUR, outer, lambda p, n: 0.007, lambda p, n, d=d: d)
    parts.append(rim)
    plume = []
    for i in range(70):
        a = tip + side * rng.gauss(0, 0.0038) - d * rng.uniform(0, 0.09)
        out = (d.normalized() + Rm @ V(s * 0.45, 0.45, 0.0)
               + V(rng.gauss(0, 0.14), rng.gauss(0, 0.14), rng.gauss(0, 0.14))).normalized()
        ln = rng.uniform(0.03, 0.062)
        o = tube([a, a + out * ln * 0.4, a + out * ln * 0.75 - V(0, 0, 0.004), a + out * ln - V(0, 0, 0.014)],
                 [0.0007, 0.00055, 0.00035, 0.00006], seg=3, n=1)
        col = mix(MASK, RUST, (i % 7) / 9)
        paint(o, HAIR, lambda p, nn, col=col: col)
        plume.append(o)
    EARS[s] = (parts, plume, base, tip, tip + d * 0.6 + Rm @ V(s * 0.02, 0.02, 0))

# ---- limbs: bind pose is the glide, spread wide
ARM = {s: [V(s * 0.04, -0.085, 0.005) + Z, V(s * 0.132, -0.092, 0.012) + Z, V(s * 0.228, -0.128, 0.022) + Z] for s in (-1, 1)}
LEG_ = {s: [V(s * 0.038, 0.095, 0.0) + Z, V(s * 0.128, 0.12, -0.004) + Z, V(s * 0.205, 0.19, 0.006) + Z] for s in (-1, 1)}
PAW = {s: (V(s * 0.022, -0.036, 0.006), V(s * 0.012, 0.042, -0.006)) for s in (-1, 1)}
LIMBS = []  # (object, joints, bone names, root bone)
for s in (-1, 1):
    for pts, paw, radii, names, root in ((ARM[s], PAW[s][0], (0.029, 0.018, 0.0115), ("uarm", "farm", "paw"), "chest"),
                                         (LEG_[s], PAW[s][1], (0.037, 0.02, 0.012), ("thigh", "shank", "foot"), "hips")):
        o = blob([("cap", pts[0], pts[1], radii[0], radii[1]), ("cap", pts[1], pts[2], radii[1], radii[2]),
                  (pts[2] + paw * 0.45, (0.016, 0.02, 0.0105))], voxel=0.003, sm=6, name="limb")
        decimate(o, 750)
        paint(o, FUR, lambda p, n, w=pts[2]: mix(coat(p, n), MASK, step(0.075, 0.035, (p - w).length)),
              lambda p, n: 0.0055, lambda p, n, a=pts[0], b=pts[2]: b - a)
        LIMBS.append((o, pts + [pts[2] + paw], [f"{b}{s}" for b in names], root))
        d = paw.normalized()
        side = d.cross(V(0, 0, 1)).normalized()
        c = pts[2] + paw * 0.6
        for k in range(4):
            q = k - 1.5
            a = c + side * q * 0.0065
            b = a + d * 0.018 + side * q * 0.004
            e = b + d * 0.009 - V(0, 0, 0.004)
            fine([a, a.lerp(b, 0.5) + V(0, 0, 0.004), b], [0.0048, 0.004, 0.0036], PINK, SKIN, f"{names[2]}{s}", n=2, seg=5)
            fine([b, b + d * 0.005 + V(0, 0, 0.0005), e], [0.0021, 0.0014, 0.0002], (0.80, 0.72, 0.60), WET,
                 f"{names[2]}{s}", n=1, seg=4)

# ---- the sails: from wrist to ankle
SAILS = []
for s in (-1, 1):
    arm, leg = ARM[s], LEG_[s]

    def pt(u, v, arm=arm, leg=leg):  # u: body to paws, v: arm to leg
        a, b = poly(arm, u), poly(leg, u)
        q = a.lerp(b, v)
        mid = math.sin(math.pi * v)
        q = q.lerp(V(q.x * 0.82, (arm[2].y + leg[2].y) / 2, q.z), 0.55 * mid * u ** 3)  # scalloped outer edge
        q.z += 0.012 * mid * (0.35 + 0.65 * u * (1 - 0.6 * u)) - 0.004
        return q

    def col(p, n):
        vein = max(0, 1 - abs(mnoise.noise(V(p.x * 38, p.y * 80, p.z * 50))) * 6)
        fine_ = max(0, 1 - abs(mnoise.noise(V(p.x * 120, p.y * 140, p.z * 90))) * 5)
        x = abs(p.x)
        c = mix(RUST, SAIL, step(0.06, 0.12, x))
        c = mix(c, (0.98, 0.70, 0.34), step(0.12, 0.2, x) * 0.6)
        spar = max(0, 1 - abs(math.sin((p.y - x * 0.55) * 95)) * 4.5) * step(0.07, 0.13, x)
        return mix(c, (0.36, 0.09, 0.07), min(1, vein * 0.9 + fine_ * 0.35 + spar * 0.55))

    o, uv = grid(pt, 22, 24, f"sail{s}")
    paint(o, SAILM, col, lambda p, n: 0.0, None)
    edge = [pt(1, i / 24) for i in range(25)]
    rim = tube(edge, [0.0032] * len(edge), seg=5, n=1)
    paint(rim, FUR, lambda p, n: CREAM, lambda p, n: 0.006, lambda p, n, s=s: V(s, 0.4, 0))
    rim_uv = [(1.0, min(1.0, max(0.0, (v.co.y - edge[0].y) / (edge[-1].y - edge[0].y)))) for v in rim.data.vertices]
    SAILS.append((s, o, uv))
    SAILS.append((s, rim, rim_uv))

# ---- a long balancing tail ending in a leaf-shaped vane
TAIL = [V(0, 0.122, 0.0) + Z, V(0, 0.21, -0.002) + Z, V(0, 0.298, 0.0) + Z, V(0, 0.382, 0.002) + Z, V(0, 0.46, 0.004) + Z]
radii = [0.02, 0.0145, 0.011, 0.008, 0.005]
tl = tube(TAIL, radii, seg=10, n=6)
path = catmull(TAIL, radii, 12)[0]
kdp = KDTree(len(path))
for i, q in enumerate(path):
    kdp.insert(q, i)
kdp.balance()


def tail_col(p, n):
    d = kdp.find(p)[1]
    band = math.sin(d * 0.56)
    return dim(mix(mix(RUST, DEEP, step(-0.2, 0.5, band)), CREAM, step(0.1, -0.7, n.z) * 0.6), 0.95)


paint(tl, FUR, tail_col, lambda p, n: 0.018, lambda p, n: V(0, 1, 0))
va, vb = TAIL[-2].lerp(TAIL[-1], 0.1), TAIL[-1] + (TAIL[-1] - TAIL[-2]).normalized() * 0.075
vd = vb - va
vside = vd.cross(V(0, 0, 1)).normalized()


def vp(u, v):
    w = 0.052 * math.sin(math.pi * min(1, u * 0.97 + 0.015)) ** 0.8 * (1 - 0.25 * u)
    vv = v * 2 - 1
    return va + vd * u + vside * (vv * w) + V(0, 0, 0.008 * vv * vv)


def vcol(p, n):
    u = max(0, min(1, (p - va).dot(vd) / vd.length_squared))
    x = abs((p - va).dot(vside))
    rib = max(0, 1 - abs(math.sin((u * 1.0 - x * 5.5) * 38)) * 3.2)
    c = mix(SAIL, DEEP, step(0.62, 0.9, u))
    c = mix(c, (0.40, 0.12, 0.08), rib * 0.5)
    return mix(c, CREAM, step(0.035, 0.05, x) * 0.7)


vane, _ = grid(vp, 16, 12, "vane")
paint(vane, SAILM, vcol)
quill = tube([va, va + vd * 0.5 + V(0, 0, 0.004), va + vd * 0.93], [0.0045, 0.0028, 0.0008], seg=5, n=2)
paint(quill, SKIN, lambda p, n: DEEP)
rigid += [(vane, "tail4"), (quill, "tail4")]

# ------------------------------------------------------------------ armature
NAPE = T(0, 0.02, -0.016)
MID_J, CHEST_J = V(0, 0.02, 0.0) + Z, V(0, -0.045, 0.0) + Z
SKELETON = [("root", (0, 0, 0), (0, 0, 0.05), None), ("mid", MID_J, CHEST_J, "root"),
            ("chest", CHEST_J, NECK_BASE, "mid"), ("neck", NECK_BASE, NAPE, "chest"),
            ("head", NAPE, T(0, -0.07, -0.015), "neck"), ("jaw", T(0, -0.004, -0.031), T(0, -0.048, -0.04), "head"),
            ("hips", MID_J, RUMP, "mid")]
for s in (-1, 1):
    _, _, a, b, c = EARS[s]
    SKELETON += [(f"ear{s}", a, b, "head"), (f"eartip{s}", b, c, f"ear{s}")]
for ec, look, s in EYES:
    c = ec - look * 0.0042
    SKELETON.append((f"lid{s}", c, c + V(0, -0.02, 0), "head"))
for s in (-1, 1):
    a, l = ARM[s], LEG_[s]
    SKELETON += [(f"uarm{s}", a[0], a[1], "chest"), (f"farm{s}", a[1], a[2], f"uarm{s}"),
                 (f"paw{s}", a[2], a[2] + PAW[s][0], f"farm{s}"),
                 (f"thigh{s}", l[0], l[1], "hips"), (f"shank{s}", l[1], l[2], f"thigh{s}"),
                 (f"foot{s}", l[2], l[2] + PAW[s][1], f"shank{s}"),
                 (f"web{s}", V(s * 0.13, 0.02, 0.0) + Z, V(s * 0.17, 0.02, 0.0) + Z, "mid")]
for i in range(4):
    SKELETON.append((f"tail{i + 1}", TAIL[i], TAIL[i + 1], "hips" if i == 0 else f"tail{i}"))
rig = make_rig("skimsail_rig", SKELETON)

join([body, head], "skimsail_body")
heat_weights(body, rig, ["mid", "chest", "neck", "head", "hips"])
for o, bn in rigid:
    group(o, bn).add([v.index for v in o.data.vertices], 1.0, "REPLACE")
for s in (-1, 1):
    parts, plume = EARS[s][0], EARS[s][1]
    base, tip = EARS[s][2], EARS[s][3]
    for o in parts:
        for v in o.data.vertices:
            u = max(0.0, min(1.0, (v.co - base).dot(tip - base) / (tip - base).length_squared))
            root = 1 - step(0.0, 0.25, u)
            group(o, "head").add([v.index], root * 0.7, "REPLACE")
            group(o, f"ear{s}").add([v.index], 1 - root * 0.7, "REPLACE")
    for o in plume:
        group(o, f"eartip{s}").add([v.index for v in o.data.vertices], 1.0, "REPLACE")
for o, j, names, root in LIMBS:
    up, low, end = names
    a, b, c, e = j
    for v in o.data.vertices:
        u = (v.co - a).dot(b - a) / (b - a).length_squared
        f = (v.co - b).dot(c - b) / (c - b).length_squared
        g = (v.co - c).dot(e - c) / (e - c).length_squared
        fore = step(-0.25, 0.25, f) if u > 0.75 else 0.0
        hand = step(-0.2, 0.4, g) if f > 0.8 else 0.0
        base_ = 1 - step(0.0, 0.55, u)
        group(o, root).add([v.index], base_ * (1 - fore), "REPLACE")
        group(o, up).add([v.index], (1 - base_) * (1 - fore), "REPLACE")
        group(o, low).add([v.index], fore * (1 - hand), "REPLACE")
        group(o, end).add([v.index], fore * hand, "REPLACE")
for s, o, uv in SAILS:
    for v, (u, w) in zip(o.data.vertices, uv):
        tuck = 0.5 * math.sin(math.pi * w) * min(1.0, u * 1.6)
        inner = 1 - step(0.0, 0.3, u)
        k = step(0.35, 0.65, u)
        hold = {}
        for names, base_, share in ((("uarm", "farm"), "chest", 1 - w), (("thigh", "shank"), "hips", w)):
            for bn, x in ((base_, inner), (f"{names[0]}{s}", (1 - inner) * (1 - k)), (f"{names[1]}{s}", (1 - inner) * k)):
                hold[bn] = hold.get(bn, 0) + x * share * (1 - tuck)
        hold[f"web{s}"] = tuck
        for bn, x in hold.items():
            if x > 0.001:
                group(o, bn).add([v.index], x, "REPLACE")
chain_weights(tl, ["tail1", "tail2", "tail3", "tail4"], lambda co: min(3.99, kdp.find(co)[1] / 12.0))
mesh = finish_mesh([body, tl] + [o for o, *_ in LIMBS] + [o for _, o, _ in SAILS]
                   + [o for s in (-1, 1) for o in EARS[s][0] + EARS[s][1]] + [o for o, _ in rigid], rig, "skimsail")

# ---- the parcel slung under its belly when it carries for you
load = []
PC = V(0, 0.01, 0.095)


def canvas(o, col):
    paint(o, LOAD, lambda p, n: dim(col, 0.85 + 0.3 * max(0, mnoise.noise(p * 70))))
    load.append(o)


canvas(blob([(PC, (0.05, 0.074, 0.042)), (PC + V(0, 0.02, 0.004), (0.054, 0.044, 0.045))], voxel=0.006, sm=4), (0.50, 0.46, 0.30))
for y in (-0.034, 0.038):
    ring = [PC + V(math.cos(a) * 0.058, y, math.sin(a) * 0.048) for a in (TAU * k / 14 for k in range(15))]
    canvas(tube(ring, [0.0045] * 15, seg=4, n=1), (0.76, 0.64, 0.42))
    for s in (-1, 1):
        canvas(tube([PC + V(s * 0.04, y, 0.032), V(s * 0.045, y - 0.01, 0.175), V(s * 0.02, y - 0.012, 0.2)],
                    [0.004] * 3, seg=4, n=2), (0.70, 0.58, 0.38))
canvas(tube([PC + V(0.015, 0.03, 0.01), PC + V(0.03, 0.115, 0.022)], [0.009, 0.009], seg=8, n=1), (0.72, 0.42, 0.24))
canvas(tube([PC + V(-0.02, -0.03, 0.006), PC + V(-0.028, -0.112, 0.0)], [0.011, 0.011], seg=8, n=1), (0.62, 0.64, 0.68))
parcel = join(load, "parcel")
group(parcel, "mid").add([v.index for v in parcel.data.vertices], 1.0, "REPLACE")
parcel.modifiers.new("rig", "ARMATURE").object = rig
parcel.parent = rig

# ------------------------------------------------------------------ posing (creature_common.py)
bind(rig, mesh, {}, T(0, -0.078, -0.018), [(f"tail{i + 1}", TAIL[i], TAIL[i + 1]) for i in range(4)])

SIT_SPINE = {"mid": V(0, -0.058, 0.055), "chest": V(0, -0.038, 0.066), "hips": V(0, 0.055, -0.038),
             "neck": V(0, -0.016, 0.045)}
SIT_TAIL = [V(0.07, 0.03, -0.027), V(0.095, -0.05, -0.008), V(0.035, -0.1, 0.002), V(-0.035, -0.08, 0.014)]
REST_DIR = {b.name: b.tail_local - b.head_local for b in rig.data.bones}


def body_pose(sit, wrists=None, ankles=None, tail_dirs=None, head=(0, 0, 0), neck=None, lift=0.0, pitch=0.0, spine=None):
    """sit 0: spread as in the glide, the body level 0.2 up. sit 1: haunches on the ground, front paws down.
    wrists/ankles: {side: (x out, y, z)} world targets; lift raises the whole animal."""
    pose = P()
    add(pose, "root", r=(pitch, 0, 0), w=(0, 0, -0.09 * sit + lift))
    for bn in ("mid", "chest", "hips", "neck"):
        d = REST_DIR[bn].normalized().lerp(SIT_SPINE[bn].normalized(), sit).normalized()
        if spine and bn in spine:
            d = Matrix.Rotation(D(spine[bn]), 3, "X") @ d
        if neck and bn == "neck":
            d = qarm(neck) @ d
        point(pose, bn, REST_DIR[bn], qarm((pitch, 0, 0)) @ d)
    pose["_head"] = head
    for i in range(4):
        d = REST_DIR[f"tail{i + 1}"].normalized().lerp((tail_dirs or SIT_TAIL)[i].normalized(), sit)
        point(pose, f"tail{i + 1}", REST_DIR[f"tail{i + 1}"], d.normalized())
    for s in (-1, 1):
        if wrists and s in wrists:
            w = wrists[s]
            limb(pose, f"uarm{s}", f"farm{s}", f"paw{s}", V(s * w[0], w[1], w[2]), V(s * (1.0 - 0.2 * sit), 0.2 + 0.6 * sit, 0.2 * (1 - sit)),
                 qarm((w[3] if len(w) > 3 else 0, 0, 0)))
        if ankles and s in ankles:
            a = ankles[s]
            limb(pose, f"thigh{s}", f"shank{s}", f"foot{s}", V(s * a[0], a[1], a[2]), V(s, -0.6 * sit + 0.1, 0.2),
                 qarm((a[3] if len(a) > 3 else 0, 0, s * 140 * sit)))
    return pose


def web(pose, s, at):
    """Put the middle of a sail (rest frame point of its web bone) at this world point."""
    M = fk(pose, "mid")
    pose[f"web{s}"] = {"w": tuple(M.inverted() @ Vector(at) - HEADS[f"web{s}"])}


SIT_W, SIT_A = (0.062, -0.095, 0.014), (0.095, 0.05, 0.016)


def sitting(wr=None, an=None, **kw):
    pose = body_pose(1.0, wrists={1: (wr or {}).get(1, SIT_W), -1: (wr or {}).get(-1, SIT_W)},
                     ankles={1: (an or {}).get(1, SIT_A), -1: (an or {}).get(-1, SIT_A)}, **kw)
    for s in (-1, 1):
        web(pose, s, (s * 0.088, 0.0, 0.068))
    return pose


def ears_live(pose, f, t, k=1.0):
    ears(pose, back=3 * math.sin(TAU * t * 2), tip=6 * math.sin(TAU * t * 2 - 1),
         left=curve(f, [(0, 0), (40, 0), (44, -18 * k), (52, 0)]), right=curve(f, [(0, 0), (90, 0), (94, 16 * k), (104, 0)]))


def tail_tip(pose, t, a=10):
    for i, k in ((2, 0.6), (3, 1.0)):
        d = pose[f"tail{i + 1}"]
        d["r"] = (0, 0, a * k * math.sin(TAU * t - i))


def perch(f, t):
    yaw = curve(f, [(0, 0), (26, 0), (36, 34), (66, 34), (80, -30), (112, -30), (126, 0), (150, 0)])
    roll = curve(f, [(0, 0), (80, 0), (92, 14), (108, 14), (120, 0)])
    pose = sitting(head=(6 + 2 * math.sin(TAU * t), roll, yaw), neck=(0, 0, yaw * 0.35))
    breathe(pose, t, 5, 0.9)
    ears_live(pose, f, t)
    tail_tip(pose, t, 8)
    blink(pose, f, 30, 74, 132)
    return pose


make("perch", 150, perch)


def preen(f, t):  # licking the sail on its left side
    k = curve(f, [(0, 0), (16, 1), (72, 1), (90, 0)])
    lick = k * max(0.0, math.sin(TAU * f / 10))
    pose = sitting(wr={1: (SIT_W[0] + 0.075 * k, SIT_W[1] + 0.045 * k, SIT_W[2] + 0.075 * k)},
                   head=(6 + 34 * k + 5 * lick, 22 * k, 66 * k), neck=(24 * k, 0, 46 * k))
    breathe(pose, t, 3, 0.9)
    lids(pose, 0.85 * k)
    mouth(pose, 0.7 * lick)
    ears(pose, back=14 * k + 4 * lick)
    tail_tip(pose, t, 6)
    return pose


make("preen", 90, preen)


SLEEP_TAIL = [V(0.08, 0.02, -0.02), V(0.07, -0.085, 0.0), V(-0.03, -0.105, 0.012), V(-0.09, -0.05, 0.026)]


def sleep(f, t):
    b = math.sin(TAU * 2 * t)
    pose = sitting(wr={1: (0.05, -0.11, 0.014), -1: (0.05, -0.11, 0.014)}, tail_dirs=SLEEP_TAIL,
                   head=(44 + 1.5 * b, 14, 26), neck=(58, 0, 16), spine={"mid": 20 + 1.5 * b, "chest": 28}, lift=-0.012)
    lids(pose, 1.0)
    ears(pose, back=34, out=18, tip=16, left=curve(f, [(0, 0), (90, 0), (94, -20), (102, 0)]))
    return pose


make("sleep", 150, sleep)


def greet(f, t):  # tall on its haunches, chirping up at you, a paw lifted
    k = curve(f, [(0, 0), (12, 1), (48, 1), (60, 0)])
    chirp = max(0.0, math.sin(math.pi * (f - 16) / 8)) if 16 <= f < 24 else (
        max(0.0, math.sin(math.pi * (f - 30) / 8)) if 30 <= f < 38 else 0.0)
    pose = sitting(wr={1: (SIT_W[0] + 0.012 * k, SIT_W[1] - 0.035 * k, SIT_W[2] + 0.1 * k, -20 * k)},
                   head=(6 - 22 * k - 6 * chirp, 16 * k, 0), neck=(-8 * k, 0, 0), spine={"mid": -8 * k, "chest": -10 * k})
    mouth(pose, chirp)
    ears(pose, back=-12 * k, tip=8 * math.sin(TAU * f / 12) * k)
    tail_tip(pose, t * 3, 16 * k + 4)
    blink(pose, f, 45)
    return pose


make("greet", 60, greet)

# ---- in the air. GLIDE_W/A: where the paws sit when spread wide (the bind pose)
GLIDE_W = {s: (abs(ARM[s][2].x), ARM[s][2].y, ARM[s][2].z) for s in (-1, 1)}[1]
GLIDE_A = {s: (abs(LEG_[s][2].x), LEG_[s][2].y, LEG_[s][2].z) for s in (-1, 1)}[1]


def aloft(dz_w=0.0, dz_a=0.0, sweep=0.0, billow=0.026, pitch=-6, head=(4, 0, 0), bank=0.0, tail_up=0.0, lift=0.0):
    pose = P()
    centre = V(0, 0, 0.2)  # tip and roll about the body, not the ground point under it
    add(pose, "root", r=(pitch, bank, 0), w=tuple(centre - qarm((pitch, bank, 0)) @ centre + V(0, 0, lift)))
    pose["_head"] = head
    M = fk(pose, "chest")
    N = fk(pose, "hips")
    for s in (-1, 1):
        a = V(s * GLIDE_W[0], GLIDE_W[1] + sweep, GLIDE_W[2] + dz_w)
        b = V(s * GLIDE_A[0], GLIDE_A[1] + sweep * 0.3, GLIDE_A[2] + dz_a)
        limb(pose, f"uarm{s}", f"farm{s}", f"paw{s}", M @ a, M.to_3x3() @ V(s * 0.2, 1, 0.1), M.to_3x3() @ qarm((0, 0, 0)))
        limb(pose, f"thigh{s}", f"shank{s}", f"foot{s}", N @ b, N.to_3x3() @ V(s * 0.6, -1, 0), N.to_3x3() @ qarm((0, 0, 0)))
        pose[f"web{s}"] = {"w": (0, 0, billow + (dz_w + dz_a) * 0.45)}
    for i in range(4):
        add(pose, f"tail{i + 1}", r=(tail_up * (1.0 if i < 2 else 0.6), 0, 0))
    return pose


def glide(f, t):
    a = TAU * t
    pose = aloft(dz_w=0.006 * math.sin(a), dz_a=0.004 * math.sin(a - 1.2), billow=0.03 + 0.006 * math.sin(2 * a),
                 pitch=-6 + 1.5 * math.sin(a - 0.5), head=(3 + math.sin(a), 0, 0), tail_up=4 * math.sin(a - 1.6))
    for i in range(4):
        add(pose, f"tail{i + 1}", r=(0, 0, 4 * math.sin(a - i * 0.8)))
    ears(pose, back=34 + 4 * math.sin(3 * a), tip=18 + 8 * math.sin(3 * a - 1))
    blink(pose, f, 24)
    return pose


make("glide", 36, glide)


def flap(f, t):  # a glider can't truly fly: it pumps its sails hard to climb
    a = TAU * t
    up = math.sin(a)
    pose = aloft(dz_w=0.075 * up, dz_a=0.04 * math.sin(a - 0.6), sweep=-0.012 * math.cos(a), billow=0.015 - 0.03 * math.cos(a),
                 pitch=-18 + 4 * math.cos(a), head=(2 - 3 * up, 0, 0), tail_up=12 * math.sin(a - 1.8), lift=-0.015 * up)
    ears(pose, back=28 + 8 * up, tip=20 + 12 * math.sin(a - 1.4))
    return pose


make("flap", 12, flap)


def blend(a, b, k):
    """Between two finished poses, bone by bone."""
    out = {}
    finish(a), finish(b)
    for pb in RIG[0].pose.bones:
        da, db = a.get(pb.name, {}), b.get(pb.name, {})
        qa = (qarm(da.get("r", (0, 0, 0))) @ da.get("q", I3)).to_quaternion()
        qb = (qarm(db.get("r", (0, 0, 0))) @ db.get("q", I3)).to_quaternion()
        out[pb.name] = {"q": qa.slerp(qb, k).to_matrix(),
                        "w": tuple(Vector(da.get("w", (0, 0, 0))).lerp(Vector(db.get("w", (0, 0, 0))), k))}
    return out


def crouch(k):
    pose = sitting(head=(2 + 8 * k, 0, 0), neck=(16 * k, 0, 0), spine={"mid": 26 * k, "chest": 22 * k}, lift=-0.016 * k)
    ears(pose, back=26 * k)
    return pose


def takeoff(f, t):  # gather, spring, throw the sails open
    if f <= 8:
        return crouch(smooth(f / 8))
    k = smooth((f - 8) / 10)
    pose = blend(crouch(1.0), aloft(dz_w=0.05 * (1 - k), pitch=-30 * (1 - k) - 6, billow=0.026 * k), k)
    return pose


make("takeoff", 18, takeoff, loop=False)


def land(f, t):  # pull up, reach forward with all four, settle on its haunches
    brake = aloft(dz_w=0.06, dz_a=-0.05, sweep=-0.045, billow=0.055, pitch=-46, head=(12, 0, 0), tail_up=16)
    ears(brake, back=-4)
    if f <= 8:
        return blend(aloft(), brake, smooth(f / 8))
    end = sitting(head=(6, 0, 0))
    if f <= 16:
        return blend(brake, crouch(0.7), smooth((f - 8) / 8))
    return blend(crouch(0.7), end, smooth((f - 16) / 8))


make("land", 24, land, loop=False)


def pet(f, t):
    k = curve(f, [(0, 0), (14, 1), (52, 1), (66, 0)])
    nuz = math.sin(TAU * f / 20)
    pose = sitting(head=(6 - 14 * k + 4 * k * nuz, 26 * k * nuz, 10 * k * nuz), neck=(-6 * k, 0, 10 * k * nuz))
    breathe(pose, t, 4, 0.9)
    lids(pose, min(1.0, 1.2 * k))
    ears(pose, back=26 * k, tip=8 * k * math.sin(TAU * f / 9))
    tail_tip(pose, t * 3, 4 + 20 * k)
    mouth(pose, 0.2 * k * max(0.0, math.sin(TAU * f / 31)))
    return pose


make("pet", 66, pet, loop=False)


def export(path):
    print("RESULT tris", sum(len(p.vertices) - 2 for p in mesh.data.polygons), "verts", len(mesh.data.vertices),
          "bones", len(rig.data.bones), CLIPS)
    for n, (sunk, over) in LOW.items():
        if sunk:
            print("RESULT check", n, "sinks (mm):", sunk)
    bpy.ops.object.select_all(action="DESELECT")
    for o in (rig, mesh, parcel):
        o.select_set(True)
    bpy.context.view_layer.objects.active = rig
    rig.animation_data.action = bpy.data.actions["perch"]
    sc.frame_set(1)
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB", export_skins=True,
                              export_animations=True, export_animation_mode="ACTIONS", export_vertex_color="ACTIVE",
                              export_def_bones=False, export_force_sampling=True, export_attributes=True,
                              export_morph=False)
    print("RESULT glb", os.path.getsize(path))


export(os.path.join(OUT, "creature_skimsail.glb"))

# ------------------------------------------------------------------ the roost: a salvaged mast with a perch on top
for o in list(sc.collection.objects):
    bpy.data.objects.remove(o)
WOOD = [(0.42, 0.34, 0.25), (0.5, 0.41, 0.3), (0.35, 0.28, 0.2), (0.47, 0.37, 0.27)]
DARK, ROPE, IRON = (0.24, 0.19, 0.15), (0.72, 0.62, 0.43), (0.24, 0.25, 0.27)
CLOTH, CLOTH2, STRAW = (0.80, 0.42, 0.18), (0.88, 0.80, 0.64), (0.70, 0.57, 0.32)
pieces = []
PERCH = 1.25  # where its feet are, as in src/render/skimsail.ts


def plank(c, size, col, rot=(0, 0, 0), bevel=0.008, rough=0.85):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    bmesh.ops.bevel(bm, geom=bm.edges, offset=min(bevel, min(size) * 0.3), segments=1, affect="EDGES")
    me = bpy.data.meshes.new("plank")
    bm.to_mesh(me)
    bm.free()
    me.transform(Matrix.Translation(c) @ qarm(rot).to_4x4())
    return tinted(link(me), col, pieces, rough)


def rope(pts, r=0.011, col=ROPE, seg=5, n=3):
    tinted(tube(pts, [r] * len(pts), seg=seg, n=n), col, pieces)


def ring(c, R, r, col, n=18, lift=0.0, seg=5):
    rope([V(c[0] + R * math.cos(TAU * k / n), c[1] + R * math.sin(TAU * k / n), c[2] + lift * k / n) for k in range(n + 1)],
         r, col, seg, 1)


# mast, braced on three feet of timber
tinted(tube([V(0, 0.06, 0), V(0.006, 0.066, 0.62), V(0, 0.06, PERCH - 0.04)], [0.062, 0.052, 0.046], seg=12, n=4), WOOD[2], pieces)
for a in (90, 210, 330):
    d = V(math.cos(D(a)), math.sin(D(a)), 0)
    plank(V(0, 0.06, 0.028) + d * 0.22, (0.46, 0.09, 0.056), DARK, (0, 0, a))
    rope([V(0, 0.06, 0.035) + d * 0.4, V(0, 0.06, 0.3) + d * 0.052], 0.022, WOOD[1], 6, 1)
for z in (0.3, 0.9, PERCH - 0.14):
    for k in range(3):
        ring((0.003, 0.063, z + k * 0.022), 0.062 - z * 0.008, 0.0105, ROPE)
# the perch: a round of boards, worn smooth, with a lip of rope
for i in range(7):
    x = -0.24 + i * 0.08
    half = math.sqrt(max(0.01, 0.27 ** 2 - x * x))
    plank(V(x, 0.0, PERCH - 0.022), (0.076, 2 * half, 0.034), WOOD[rng.randrange(4)], bevel=0.006)
for y in (-0.12, 0.12):
    plank(V(0, y, PERCH - 0.052), (0.5, 0.05, 0.026), DARK)
ring((0, 0, PERCH - 0.014), 0.275, 0.014, ROPE, 26)
for a in (30, 150, 270):
    d = V(math.cos(D(a)), math.sin(D(a)), 0)
    rope([V(0, 0.06, PERCH - 0.36), V(0, 0.0, PERCH - 0.06) + d * 0.2], 0.014, DARK, 6, 1)
# a nest box below the perch, straw spilling from its mouth
NB = V(-0.02, 0.2, 0.72)
for s in (-1, 1):
    plank(NB + V(s * 0.17, 0, 0), (0.024, 0.24, 0.3), WOOD[rng.randrange(4)])
    plank(NB + V(s * 0.094, -0.0, 0.19), (0.23, 0.29, 0.02), CLOTH if s < 0 else (0.72, 0.36, 0.16), (0, s * 32, 0))
plank(NB + V(0, 0.115, 0), (0.34, 0.02, 0.3), WOOD[1])
plank(NB + V(0, -0.0, -0.152), (0.36, 0.26, 0.024), DARK)
for i in range(150):
    a, long = rng.uniform(0, TAU), rng.uniform(0.03, 0.08)
    p = NB + V(rng.gauss(0, 0.07), rng.gauss(-0.03, 0.05), -0.125 + rng.uniform(0, 0.03))
    d = V(math.cos(a) * long, math.sin(a) * long, rng.uniform(-0.012, 0.018))
    rope([p - d, p + d], 0.0036, STRAW, 3, 1)
# a pennant of old sail, so you can pick it out from across the water
P0 = V(0.2, 0.19, PERCH)
rope([V(0.02, 0.09, PERCH - 0.2), P0 + V(0, 0, 0.0), P0 + V(0.02, 0.01, 0.62)], 0.013, DARK, 6, 4)
top = P0 + V(0.02, 0.01, 0.6)
for i in range(4):
    w = 0.1 - i * 0.022
    plank(top + V(0.055 + i * 0.09, 0.004 * math.sin(i * 1.7), -0.06 - i * 0.012), (0.095, 0.008, w), CLOTH if i % 2 else CLOTH2,
          (0, i * 5, 6 * math.sin(i)), bevel=0.002)
tinted(ell(top + V(0, 0, 0.025), 0.022, seg=12), (0.62, 0.55, 0.32), pieces, 0.35)
# the drop basket at its foot, where it lays what it brought home
BK = V(0.44, -0.3, 0)
for k in range(9):
    ring((BK.x, BK.y, 0.02 + k * 0.022), 0.15 + 0.004 * k, 0.012, ROPE if k % 3 else (0.56, 0.44, 0.27), 22)
for k in range(10):
    a = TAU * k / 10
    rope([BK + V(math.cos(a) * 0.155, math.sin(a) * 0.155, 0.0), BK + V(math.cos(a) * 0.19, math.sin(a) * 0.19, 0.215)], 0.009, DARK, 4, 1)
tinted(ell(BK + V(0, 0, 0.022), (0.15, 0.15, 0.012), seg=20), DARK, pieces)
ring((BK.x, BK.y, 0.22), 0.192, 0.017, WOOD[1], 26)

roost = join(pieces, "roost")
export_plain(os.path.join(OUT, "mach_animal_habitat_6.glb"), roost)
