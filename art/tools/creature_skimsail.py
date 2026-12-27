"""The Skimsail (an invented glider about as big as a cat) and its roost, the level 6 Animal Habitat.

Run: /tmp/bpyenv/bin/python creature_skimsail.py [--out DIR]
Blender Z-up, it faces -Y (glTF +Z). The bind pose is the glide, the body 0.2 m above the origin; the sitting clips bring
it down so that the origin is the ground under it. Sizes in metres; shapes and colours are those of the approved concept.

Model: a skinned mesh ("skimsail") and the parcel it carries under its belly ("parcel"). Materials: skimsail_fur,
skimsail_skin (lids, lips, ear linings, toes), skimsail_eye, skimsail_wet (nose, claws), skimsail_sail (the skin sails
and tail vane, two sided), skimsail_hair (whiskers, ear plumes), skimsail_glint, skimsail_load (the parcel).
Bones the game also moves: the four limbs, scap±1, sl** (the net the sails hang on), tail1..6, neck, head, ear±1.
Clips on the ground, moving as a cat does: stand, walk, trot, run, sitdown, perch (sitting), preen, stretch, sleep, greet,
pet. In the air, as a flying squirrel does (it never flaps): launch, leap, glide, flare, land. The game plants the paws and
steers the limbs on top of these (src/render/skimsail-rig.ts).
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

# ---- limbs: bind pose is the glide, spread wide. A cat's joints: shoulder, elbow, wrist, knuckles; hip, knee, hock,
# knuckles; it stands on its toes
ARM = {s: [V(s * 0.04, -0.085, 0.005) + Z, V(s * 0.132, -0.092, 0.012) + Z, V(s * 0.228, -0.124, 0.020) + Z] for s in (-1, 1)}
LEG_ = {s: [V(s * 0.038, 0.095, 0.0) + Z, V(s * 0.126, 0.118, -0.004) + Z, V(s * 0.196, 0.172, 0.002) + Z] for s in (-1, 1)}
PAW = {s: (V(s * 0.022, -0.036, 0.002).normalized() * 0.032, V(s * 0.020, 0.046, -0.002).normalized() * 0.056) for s in (-1, 1)}
TOES = 0.026
LIMBS = []  # (object, joints, bone names, root bone)
for s in (-1, 1):
    for pts, paw, radii, names, root in (
            (ARM[s], PAW[s][0], (0.029, 0.018, 0.0115, 0.0112), ("uarm", "farm", "paw", "toef"), f"scap{s}"),
            (LEG_[s], PAW[s][1], (0.038, 0.021, 0.0115, 0.0112), ("thigh", "shank", "foot", "toeh"), "hips")):
        d = paw.normalized()
        kn = pts[2] + paw
        o = blob([("cap", pts[0], pts[1], radii[0], radii[1]), ("cap", pts[1], pts[2], radii[1], radii[2]),
                  ("cap", pts[2], kn, radii[2], radii[3]), (kn + d * 0.003, (0.0155, 0.0165, 0.0108))],
                 voxel=0.0028, sm=6, name="limb")
        decimate(o, 900)
        paint(o, FUR, lambda p, n, w=pts[2]: mix(coat(p, n), MASK, step(0.075, 0.035, (p - w).length if (p - w).dot(d) < 0 else 0)),
              lambda p, n: 0.0055, lambda p, n, a=pts[0], b=pts[2]: b - a)
        LIMBS.append((o, pts + [kn, kn + d * TOES], [f"{b}{s}" for b in names], root))
        side = d.cross(V(0, 0, 1)).normalized()
        for k in range(4):
            q = k - 1.5
            a = kn + side * q * 0.0065 + d * 0.004
            b = a + d * 0.015 + side * q * 0.003
            e = b + d * 0.008 - V(0, 0, 0.004)
            fine([a, a.lerp(b, 0.5) + V(0, 0, 0.004), b], [0.0050, 0.0044, 0.0038], PINK, SKIN, f"{names[3]}{s}", n=2, seg=5)
            fine([b, b + d * 0.005 + V(0, 0, 0.0005), e], [0.0021, 0.0014, 0.0002], (0.80, 0.72, 0.60), WET,
                 f"{names[3]}{s}", n=1, seg=4)

# ---- the sails: from wrist to hock
SAILS = []
SAIL_PT = {}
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

    SAIL_PT[s] = pt
    o, uv = grid(pt, 22, 24, f"sail{s}")
    paint(o, SAILM, col, lambda p, n: 0.0, None)
    edge = [pt(1, i / 24) for i in range(25)]
    rim = tube(edge, [0.0032] * len(edge), seg=5, n=1)
    paint(rim, FUR, lambda p, n: CREAM, lambda p, n: 0.006, lambda p, n, s=s: V(s, 0.4, 0))
    rim_uv = [(1.0, min(1.0, max(0.0, (v.co.y - edge[0].y) / (edge[-1].y - edge[0].y)))) for v in rim.data.vertices]
    SAILS.append((s, o, uv))
    SAILS.append((s, rim, rim_uv))

# ---- a long balancing tail ending in a leaf-shaped vane
NT = 6
TAIL = [V(0, 0.122 + 0.338 * i / NT, 0.004 * i / NT) + Z for i in range(NT + 1)]
radii = [0.02, 0.016, 0.0135, 0.0115, 0.0095, 0.0075, 0.005]
tl = tube(TAIL, radii, seg=10, n=6)
path = catmull(TAIL, radii, 12)[0]
kdp = KDTree(len(path))
for i, q in enumerate(path):
    kdp.insert(q, i)
kdp.balance()


def tail_col(p, n):
    d = kdp.find(p)[1]
    band = math.sin(d * 0.56 * 4 / NT)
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
rigid += [(vane, f"tail{NT}"), (quill, f"tail{NT}")]

# ------------------------------------------------------------------ armature
NAPE = T(0, 0.02, -0.016)
MID_J, CHEST_J, LOIN_J = V(0, 0.02, 0.0) + Z, V(0, -0.045, 0.0) + Z, V(0, 0.07, 0.0) + Z
SKELETON = [("root", (0, 0, 0), (0, 0, 0.05), None), ("mid", MID_J, CHEST_J, "root"),
            ("chest", CHEST_J, NECK_BASE, "mid"), ("neck", NECK_BASE, NAPE, "chest"),
            ("head", NAPE, T(0, -0.07, -0.015), "neck"), ("jaw", T(0, -0.004, -0.031), T(0, -0.048, -0.04), "head"),
            ("loin", MID_J, LOIN_J, "mid"), ("hips", LOIN_J, RUMP, "loin")]
for s in (-1, 1):
    _, _, a, b, c = EARS[s]
    SKELETON += [(f"ear{s}", a, b, "head"), (f"eartip{s}", b, c, f"ear{s}")]
for ec, look, s in EYES:
    c = ec - look * 0.0042
    SKELETON.append((f"lid{s}", c, c + V(0, -0.02, 0), "head"))
COLS = (0.0, 1 / 3, 2 / 3, 1.0)  # the sail hangs on a net of bones, two rows (half way out, and its edge) of four
for s in (-1, 1):
    a, l = ARM[s], LEG_[s]
    pf, ph = PAW[s]
    SKELETON += [(f"scap{s}", V(s * 0.022, -0.068, 0.048) + Z, a[0], "chest"),
                 (f"uarm{s}", a[0], a[1], f"scap{s}"), (f"farm{s}", a[1], a[2], f"uarm{s}"),
                 (f"paw{s}", a[2], a[2] + pf, f"farm{s}"),
                 (f"toef{s}", a[2] + pf, a[2] + pf + pf.normalized() * TOES, f"paw{s}"),
                 (f"thigh{s}", l[0], l[1], "hips"), (f"shank{s}", l[1], l[2], f"thigh{s}"),
                 (f"foot{s}", l[2], l[2] + ph, f"shank{s}"),
                 (f"toeh{s}", l[2] + ph, l[2] + ph + ph.normalized() * TOES, f"foot{s}")]
    for i in (1, 2):
        for j, w in enumerate(COLS):
            at = SAIL_PT[s](i / 2, w)
            up = ((f"uarm{s}", f"farm{s}")[i - 1], "chest", "loin", (f"thigh{s}", f"shank{s}")[i - 1])[j]
            SKELETON.append((f"sl{i}{j}{s}", at, at + V(s * 0.02, 0, 0), up))
for i in range(NT):
    SKELETON.append((f"tail{i + 1}", TAIL[i], TAIL[i + 1], "hips" if i == 0 else f"tail{i}"))
rig = make_rig("skimsail_rig", SKELETON)

join([body, head], "skimsail_body")
heat_weights(body, rig, ["mid", "chest", "neck", "head", "loin", "hips"])
for v in body.data.vertices:  # the shoulder blades slide under the coat
    for s in (-1, 1):
        a, b = V(s * 0.024, -0.062, 0.052) + Z, ARM[s][0]
        t = max(0.0, min(1.0, (v.co - a).dot(b - a) / (b - a).length_squared))
        k = 0.8 * step(0.046, 0.014, (v.co - a.lerp(b, t)).length) * step(-0.004, 0.014, s * v.co.x)
        if k > 0.01:
            for g in v.groups:
                g.weight *= 1 - k
            group(body, f"scap{s}").add([v.index], k, "REPLACE")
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
    segs = list(zip(j, j[1:]))
    # how much of each joint the bone below it has taken over; joints near the body blend over a longer stretch
    soft = [(-0.2, 0.55), (-0.25, 0.25), (-0.3, 0.3), (-0.3, 0.3)]
    for v in o.data.vertices:
        # which stretch of the limb this is on, so that neighbours never pull at it
        near = min(range(4), key=lambda i: (v.co - segs[i][0].lerp(segs[i][1], max(0.0, min(1.0, (v.co - segs[i][0]).dot(
            segs[i][1] - segs[i][0]) / (segs[i][1] - segs[i][0]).length_squared)))).length)
        left = 1.0
        for i, (bn, (a, b), (lo, hi)) in enumerate(zip([root] + names[:-1], segs, soft)):
            if i < near - 1:
                continue
            into = step(lo, hi, (v.co - a).dot(b - a) / (b - a).length_squared) if i <= near + 1 else 0.0
            if left * (1 - into) > 0.001:
                group(o, bn).add([v.index], left * (1 - into), "REPLACE")
            left *= into
        if left > 0.001:
            group(o, names[-1]).add([v.index], left, "REPLACE")
for s, o, uv in SAILS:
    for v, (u, w) in zip(o.data.vertices, uv):
        hold = {}
        i = min(1, int(u * 2))
        fu = step(0, 1, u * 2 - i)
        c = min(2, int(w * 3))
        fw = step(0, 1, w * 3 - c)
        trunk_ = ("chest", "mid", "loin", "hips")
        for row, a in ((i, 1 - fu), (i + 1, fu)):
            for col, b in ((c, 1 - fw), (c + 1, fw)):
                bn = trunk_[col] if row == 0 else f"sl{row}{col}{s}"
                hold[bn] = hold.get(bn, 0) + a * b
        for bn, x in hold.items():
            if x > 0.001:
                group(o, bn).add([v.index], x, "REPLACE")
chain_weights(tl, [f"tail{i + 1}" for i in range(NT)], lambda co: min(NT - 0.01, kdp.find(co)[1] / 12.0))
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
bind(rig, mesh, {}, T(0, -0.078, -0.018), [(f"tail{i + 1}", TAIL[i], TAIL[i + 1]) for i in range(NT)])

# A posture says where the whole animal is, and build() works every joint out from it, so any two can be blended with the
# paws staying where they stand:
#   hip     where the hip joints' middle is
#   spine   {bone: (elevation of its front end, roll, yaw)} in world terms, for chest, mid, loin, hips; head likewise
#   paws    {(kind, s): (knuckle, metapodial direction, its back's normal, toe direction, elbow or knee hint)}
#   tail    a direction for each length of tail
#   furl    0 sails spread .. 1 folded along the flanks; billow: metres they belly up
#   blades  {s: (forward swing in degrees, lift)} of the shoulder blades
HIP_REST = V(0, 0.095, 0.0) + Z
REST_DIR = {b.name: b.tail_local - b.head_local for b in rig.data.bones}
UPV = V(0, 0, 1)
PAD = 0.0125  # knuckles above the ground


def ground_paw(kind, s, x, y, pitch, yaw=0.0, z=0.0, toe=None, out=None):
    """Standing on its toes at (x out, y): pitch is how steeply the metapodial comes down (0 flat-footed, 90 upright)."""
    turn = Matrix.Rotation(D(s * yaw), 3, "Z")
    a = D(pitch)
    d = turn @ V(0, -math.cos(a), -math.sin(a))
    n = turn @ V(0, -math.sin(a), math.cos(a))
    b = D(toe if toe is not None else 0.0)
    td = turn @ V(0, -math.cos(b), -math.sin(b))
    hint = V(s * (0.2 if out is None else out), 1, 0) if kind == "f" else V(s * (0.35 if out is None else out), -1, 0.25)
    return (V(s * x, y, PAD + z), d, n, td, turn @ hint)


def ridden(M, kind, s, wrist, d=None, n=None, td=None, hint=None):
    """A limb that goes with the body: everything in the rest frame of the bone that M carries."""
    R = M.to_3x3()
    j = ARM[s] if kind == "f" else LEG_[s]
    rest = PAW[s][0 if kind == "f" else 1]
    d = (d or rest).normalized()
    return (M @ (wrist + d * rest.length), R @ d, R @ (n or UPV), R @ (td or d).normalized(),
            R @ (hint or (j[1] - j[0].lerp(j[2], 0.5))))


SPINE = ("mid", "chest", "loin", "hips")


def trunk(p):
    """Just the body of a posture, to hang limbs on."""
    pose = P()
    for bn in SPINE + ("neck",):
        e, r, y = p["spine"].get(bn, (0, 0, 0))
        face(pose, bn, qarm((-e, r, y)))
    pose["root"] = {"w": tuple(Vector(p["hip"]) - fk(pose, "hips") @ HIP_REST)}
    return pose


FLANK = {(1, 1): V(0.050, -0.030, -0.020), (2, 1): V(0.058, -0.022, -0.030),
         (1, 2): V(0.049, 0.052, -0.017), (2, 2): V(0.057, 0.050, -0.027)}


def sails(pose, furl, billow, flutter=(0, 0)):
    """The net the sails hang on: its middle goes between arm and leg, bellying up; folded, it lies along the flank."""
    Mc, Ml, Mm = fk(pose, "chest"), fk(pose, "loin"), fk(pose, "mid")
    up = Mm.to_3x3() @ UPV
    for s in (-1, 1):
        for i in (1, 2):
            ends = []
            for j, (bones, frac) in ((0, ((f"uarm{s}", f"farm{s}"), (0.45, 0.02))), (3, ((f"thigh{s}", f"shank{s}"), (0.45, 0.04)))):
                bn = f"sl{i}{j}{s}"
                par = fk(pose, PARENT[bn])
                spread = par @ HEADS[bn]
                a, b = (ARM if j == 0 else LEG_)[s][i - 1:i + 1]
                fold = par @ (a.lerp(b, frac[i - 1]) + V(0, 0, 0.004))
                ends.append(spread - Mm @ HEADS[bn])
                pose[bn] = {"w": tuple(par.inverted() @ spread.lerp(fold, furl) - HEADS[bn]), "s": 1 - 0.86 * furl}
            for j in (1, 2):
                bn = f"sl{i}{j}{s}"
                w = COLS[j]
                puff = billow * (1.0 if i == 1 else 0.72) + (flutter[j - 1] if i == 2 else 0)
                spread = Mm @ HEADS[bn] + ends[0] * (1 - w) + ends[1] * w + up * puff
                q = FLANK[(i, j)]
                M = Mc if j == 1 else Ml
                fold = M @ (V(s * q.x, q.y, q.z) + Z)
                pose[bn] = {"w": tuple(fk(pose, PARENT[bn]).inverted() @ spread.lerp(fold, furl) - HEADS[bn]), "s": 1 - 0.84 * furl}


def build(p):
    pose = trunk(p)
    for s in (-1, 1):
        swing, lift = p.get("blades", {}).get(s, (0, 0))
        pose[f"scap{s}"] = {"r": (-swing, 0, 0), "w": (0, 0, lift)}
    for (kind, s), (k, d, n, td, hint) in p["paws"].items():
        up, low, end, toe = (f"{b}{s}" for b in (("uarm", "farm", "paw", "toef") if kind == "f" else ("thigh", "shank", "foot", "toeh")))
        rest = PAW[s][0 if kind == "f" else 1]
        R = basis(d, n) @ basis(rest, UPV).inverted()
        Rt = basis(td, n if abs(td.normalized().dot(n.normalized())) < 0.95 else UPV) @ basis(rest, UPV).inverted()
        limb(pose, up, low, end, Vector(k) - d.normalized() * rest.length, hint, R)
        face(pose, toe, Rt)
    for i, d in enumerate(p["tail"]):
        point(pose, f"tail{i + 1}", REST_DIR[f"tail{i + 1}"], d)
    pose["_head"] = p["head"]
    sails(pose, p.get("furl", 1.0), p.get("billow", 0.0), p.get("flutter", (0, 0)))
    return pose


def lerp3(a, b, k):
    return tuple(x + (y - x) * k for x, y in zip(a, b))


def between(a, b, k):
    if k <= 0:
        return dict(a)
    if k >= 1:
        return dict(b)
    out = {"hip": Vector(a["hip"]).lerp(Vector(b["hip"]), k), "head": lerp3(a["head"], b["head"], k)}
    out["spine"] = {bn: lerp3(a["spine"].get(bn, (0, 0, 0)), b["spine"].get(bn, (0, 0, 0)), k) for bn in SPINE + ("neck",)}
    out["paws"] = {q: (a["paws"][q][0].lerp(b["paws"][q][0], k),
                       *(a["paws"][q][i].normalized().slerp(b["paws"][q][i].normalized(), k, a["paws"][q][i]) for i in range(1, 5)))
                   for q in a["paws"]}
    out["tail"] = [x.normalized().slerp(y.normalized(), k, x) for x, y in zip(a["tail"], b["tail"])]
    for key in ("furl", "billow"):
        out[key] = a.get(key, 1.0 if key == "furl" else 0.0) * (1 - k) + b.get(key, 1.0 if key == "furl" else 0.0) * k
    out["blades"] = {s: lerp3(a.get("blades", {}).get(s, (0, 0)), b.get("blades", {}).get(s, (0, 0)), k) for s in (-1, 1)}
    return out


def tail_line(elev, yaw=None):
    """Tail directions from elevations (degrees above straight back) and yaws (+ toward its left)."""
    yaw = yaw or [0] * NT
    return [V(math.sin(D(y)) * math.cos(D(e)), math.cos(D(y)) * math.cos(D(e)), math.sin(D(e))) for e, y in zip(elev, yaw)]


def spine_of(mid=0.0, chest=0.0, loin=0.0, hips=0.0, neck=0.0):
    return {"mid": (mid, 0, 0), "chest": (chest, 0, 0), "loin": (loin, 0, 0), "hips": (hips, 0, 0), "neck": (neck, 0, 0)}


def turned(p, **kw):
    """More elevation, roll or yaw on some spine bones: chest=(e, r, y)."""
    for bn, a in kw.items():
        p["spine"][bn] = tuple(x + y for x, y in zip(p["spine"].get(bn, (0, 0, 0)), a))
    return p


FX, HX = 0.024, 0.030  # it walks with its paws nearly in one line
FY, HY = -0.092, 0.104


def standing(hip=0.186, head=(4, 0, 0), tail=None):
    return {"hip": V(0, 0.100, hip), "spine": spine_of(mid=0, chest=5, loin=-2, hips=10, neck=30), "head": head,
            "paws": {(k, s): ground_paw(k, s, FX if k == "f" else HX, FY if k == "f" else HY, 68 if k == "f" else 58, 6)
                     for k in "fh" for s in (-1, 1)},
            "tail": tail or tail_line([-34, -30, -14, 8, 28, 40]), "furl": 1.0}


SIT_TAIL = [V(0.75, 0.62, -0.18), V(1, 0.05, -0.02), V(0.86, -0.55, 0), V(0.42, -0.92, 0.02), V(-0.35, -0.94, 0.03), V(-0.95, -0.35, 0.08)]


def sitting(head=(4, 0, 0), up=0.0, tail=None):
    """A cat's sit: haunches down, hocks flat, forelegs straight under the chest, tail round the paws."""
    return {"hip": V(0, 0.062, 0.070), "spine": spine_of(mid=52 + up, chest=50 + up, loin=48 + up, hips=42 + up, neck=62),
            "head": head,
            "paws": {**{("f", s): ground_paw("f", s, 0.021, -0.078, 74, 8) for s in (-1, 1)},
                     **{("h", s): ground_paw("h", s, 0.058, -0.012, 4, 20, out=0.9) for s in (-1, 1)}},
            "tail": tail or SIT_TAIL, "furl": 1.0}


def settle(p, bones=("hips",), z=0.003):
    """Let a posture down until this part of its skin meets the ground."""
    drop = rest_on(lambda dz: build({**p, "hip": Vector(p["hip"]) - V(0, 0, dz)}), bones, z)
    print("RESULT settle", round(drop, 4))
    return Vector(p["hip"]) - V(0, 0, drop)


def wave(t, n, lag, amp):
    return [amp * (0.35 + 0.65 * i / (NT - 1)) * math.sin(TAU * n * t - lag * i) for i in range(NT)]


def ears_live(pose, f, t, k=1.0):
    ears(pose, back=3 * math.sin(TAU * t * 2), tip=6 * math.sin(TAU * t * 2 - 1),
         left=curve(f, [(0, 0), (40, 0), (44, -18 * k), (52, 0)]), right=curve(f, [(0, 0), (90, 0), (94, 16 * k), (104, 0)]))


SIT_HIP = settle(sitting(), ("hips", "loin"))
sit0 = sitting


def sitting(**kw):
    p = sit0(**kw)
    p["hip"] = SIT_HIP.copy()
    return p


# ---- on its feet
def stand(f, t):
    yaw = curve(f, [(0, 0), (24, 0), (34, 30), (58, 30), (72, -26), (98, -26), (110, 0), (120, 0)])
    b = math.sin(TAU * 3 * t)
    shift = math.sin(TAU * t)  # its weight goes from one side to the other
    p = standing(hip=0.186 + 0.0012 * b, head=(3 + b * 0.6, yaw * 0.1, yaw),
                 tail=tail_line([-36, -30, -12, 10, 30, 42], wave(t, 2, 0.8, 16)))
    p["hip"].x += 0.004 * shift
    turned(p, chest=(0.8 * b, 1.5 * shift, yaw * 0.08), hips=(0, -2.0 * shift, 0))
    p["blades"] = {s: (0, 0.003 * max(0, s * shift)) for s in (-1, 1)}
    pose = build(p)
    ears_live(pose, f, t)
    blink(pose, f, 28, 80)
    return pose


make("stand", 120, stand)


def stride(kind, s, q, duty, y0, reach, x, lift, pitch, fold):
    """One paw through a step. Planted, it is passed over from front to back with the heel peeling up; then it folds, is
    drawn through close to the ground and set down toes first, the way a cat puts its feet down."""
    if q < duty:
        u = q / duty
        y, z = y0 - reach + 2 * reach * u, 0.0
        a = curve(u, [(0, pitch[0]), (0.25, pitch[1]), (0.65, pitch[1] + 6), (1, pitch[2])])
        toe = curve(u, [(0, -4), (0.12, 0), (0.82, 0), (1, 26)])
    else:
        u = (q - duty) / (1 - duty)
        y = y0 + reach - 2 * reach * (smooth(u) * 0.75 + u * 0.25)
        z = lift * (math.sin(math.pi * min(1.0, u ** 0.8)) ** 1.2)
        a = curve(u, [(0, pitch[2]), (0.38, fold), (0.8, pitch[0] - 6), (1, pitch[0])])
        toe = curve(u, [(0, 26), (0.3, fold - 8), (0.75, -8), (1, -4)])
        x = x + 0.006 * math.sin(math.pi * u)
    return ground_paw(kind, s, x, y, a, 4, z=z, toe=toe)


def gait(p, t, phases, duty, reach, lift, fy=FY, hy=HY, x=(FX, HX)):
    for (kind, s), ph in phases.items():
        q = (t + ph) % 1
        fore = kind == "f"
        p["paws"][(kind, s)] = stride(kind, s, q, duty, fy if fore else hy, reach, x[0 if fore else 1], lift * (1 if fore else 0.8),
                                      (62, 78, 112) if fore else (46, 56, 96), 150 if fore else 104)
        if fore:  # the blade swings with the leg, and rides up under the weight
            y = p["paws"][(kind, s)][0].y
            load = math.sin(math.pi * q / duty) if q < duty else -0.6 * math.sin(math.pi * (q - duty) / (1 - duty))
            p.setdefault("blades", {})[s] = ((fy - y) / reach * 17, 0.0095 * load)
    return p


# walk: hind paw into the print its fore paw has just left, spine snaking, head dead level
WALK, TROT, RUN = 0.38, 1.38, 2.5  # m/s the clips cover the ground at, as GAITS in src/render/companions.ts
PH = {("h", 1): 0.0, ("f", 1): 0.75, ("h", -1): 0.5, ("f", -1): 0.25}


def walk(f, t):
    a = TAU * t
    p = standing(hip=0.178 + 0.0025 * math.cos(2 * a + 0.6), head=(5, 0, 0),
                 tail=tail_line([10, 34, 52, 60, 48, 26], [12 * math.sin(a - 0.6 * i) * (0.4 + 0.2 * i) for i in range(NT)]))
    # at t = 0 the left hind takes over: hips roll and swing toward it, the shoulders the other way a quarter late
    turned(p, hips=(0, 4.5 * math.sin(a), 6.5 * math.cos(a)), loin=(0, 2 * math.sin(a), 2.5 * math.cos(a)),
           mid=(-3, -1.5 * math.sin(a + 1.2), -2.5 * math.cos(a)), chest=(-4, -3.5 * math.sin(a + 1.6), -5.5 * math.cos(a)),
           neck=(-24, 0, 0))
    p["hip"].x += 0.006 * math.sin(a)
    gait(p, t, PH, 0.65, 0.082, 0.028)
    pose = build(p)
    ears(pose, back=2 * math.sin(2 * a), tip=5 * math.sin(2 * a - 1))
    return pose


make("walk", 20, walk)


def trot(f, t):
    a = TAU * t
    p = standing(hip=0.182 + 0.006 * math.cos(2 * a - 2.2), head=(3, 0, 0),
                 tail=tail_line([14, 22, 26, 28, 24, 18], [8 * math.sin(a - 0.7 * i) * (0.4 + 0.2 * i) for i in range(NT)]))
    turned(p, hips=(0, 3 * math.sin(a), 5 * math.cos(a)), chest=(-3, -3 * math.sin(a), -4 * math.cos(a)),
           mid=(-2, 0, -2 * math.cos(a)), neck=(-18, 0, 0))
    gait(p, t, {("h", 1): 0.0, ("f", -1): 0.0, ("h", -1): 0.5, ("f", 1): 0.5}, 0.45, 0.1035, 0.036)
    pose = build(p)
    ears(pose, back=8 + 4 * math.sin(2 * a), tip=8 * math.sin(2 * a - 1))
    return pose


make("trot", 10, trot)


# run: the back rounds as the hind paws reach past the fore prints, then the whole cat opens out in the air
def run(f, t):
    g = math.cos(TAU * (t - 0.92))  # 1 gathered, -1 stretched
    rock = math.sin(TAU * (t - 0.02))
    p = standing(hip=0.180 + 0.014 * math.cos(TAU * 2 * (t - 0.36)) + 0.008 * g, head=(4 - 3 * rock, 0, 0),
                 tail=tail_line([10 - 24 * math.sin(TAU * t - 0.5 * i) for i in range(NT)]))
    turned(p, hips=(26 * g + 5 * rock, 0, 3), loin=(12 * g + 6 * rock, 0, 0), mid=(-12 * g + 8 * rock, 0, 0),
           chest=(-20 * g + 9 * rock, 0, 0), neck=(-20, 0, 0))
    gait(p, t, {("h", 1): 0.0, ("h", -1): 0.92, ("f", 1): 0.54, ("f", -1): 0.44}, 0.27, 0.135, 0.05, fy=-0.115, hy=0.085,
         x=(0.026, 0.036))
    pose = build(p)
    ears(pose, back=24 + 6 * rock, tip=12 * rock)
    return pose


make("run", 12, run)


# ---- sitting, and what it does there
def sitdown(f, t):  # walks its hind feet in, folds down onto them, brings its tail round
    a, b = standing(), sitting()
    k = smooth(f / 15)
    p = between(a, b, k)
    for i, s in enumerate((1, -1)):  # one hind foot after the other
        u = smooth((f - 1 - 5 * i) / 7)
        q = between(a, b, u)["paws"][("h", s)]
        p["paws"][("h", s)] = (q[0] + V(0, 0, 0.018 * math.sin(math.pi * u)), *q[1:])
        u = smooth((f - 3 - 4 * i) / 6)
        q = between(a, b, u)["paws"][("f", s)]
        p["paws"][("f", s)] = (q[0] + V(0, 0, 0.008 * math.sin(math.pi * u)), *q[1:])
    sweep = tail_line([-30, -12, -4, 0, 2, 6], [28 * k * i for i in range(NT)])
    p["tail"] = [x.slerp(y.normalized(), smooth((f - 6) / 14), x) for x, y in zip(sweep, b["tail"])]
    p["head"] = lerp3(a["head"], b["head"], k)
    pose = build(p)
    ears(pose, back=8 * math.sin(math.pi * t))
    return pose


make("sitdown", 20, sitdown, loop=False)


def flick(t, n, amp):
    """The end of a tail that is lying round it: only the tip stirs."""
    out = [v.normalized() for v in SIT_TAIL]
    for i, k in ((4, 0.5), (5, 1.0)):
        out[i] = Matrix.Rotation(D(amp * k * math.sin(TAU * n * t - (i - 4))), 3, "Z") @ out[i] + V(0, 0, 0.0022 * amp * k * max(0, math.sin(TAU * n * t)))
    return out


def perch(f, t):
    yaw = curve(f, [(0, 0), (26, 0), (34, 36), (66, 36), (78, -32), (112, -32), (124, 0), (150, 0)])
    roll = curve(f, [(0, 0), (80, 0), (90, 13), (108, 13), (118, 0)])
    b = math.sin(TAU * 4 * t)
    p = sitting(head=(5 + 0.8 * b, roll, yaw), tail=flick(t, 3, 14))
    turned(p, chest=(0.9 * b, 0, yaw * 0.12), neck=(0, 0, yaw * 0.3))
    pose = build(p)
    ears_live(pose, f, t)
    blink(pose, f, 30, 74, 132)
    return pose


make("perch", 150, perch)


def preen(f, t):  # licks the back of a paw, wipes its face with it, does it again
    k = curve(f, [(0, 0), (12, 1), (98, 1), (110, 0), (120, 0)])
    wash = max(curve(f, [(38, 0), (46, 1), (62, 1), (70, 0)]), curve(f, [(80, 0), (86, 1), (92, 1), (98, 0)]))
    lick = max(0.0, math.sin(TAU * f / 9)) * k * (1 - wash)
    rub = math.sin(TAU * f / 12) * wash
    p = sitting(head=(5 + 26 * k * (1 - wash) + 12 * wash + 5 * lick, 12 * k + 14 * wash, 14 * k * (1 - wash) - 8 * wash + 5 * rub),
                tail=flick(t, 3, 10))
    turned(p, chest=(-4 * k, 0, 4 * k), neck=(-20 * k, 0, 6 * k))
    M = Matrix.Translation(fk(trunk(p), "neck") @ NAPE) @ qarm(p["head"]).to_4x4() @ Matrix.Translation(-NAPE)  # its head
    down = p["paws"][("f", 1)]
    # up to its mouth, the wrist bent and the paw's back to the tongue; then over the cheek and ear
    knuckle = M @ T(0.016, -0.104, -0.052 + 0.010 * lick).lerp(T(0.052, -0.040, 0.030 + 0.024 * rub), wash)
    up = (knuckle, V(-0.55, -0.35, 0.25).lerp(V(-0.45, 0.3, 0.75), wash), V(-0.2, 0.75, 0.6).lerp(V(-0.8, 0.5, -0.2), wash),
          V(-0.7, 0.1, -0.35).lerp(V(-0.6, 0.5, 0.3), wash), V(0.8, -0.2, -1))
    p["paws"][("f", 1)] = tuple(x.lerp(y, k) for x, y in zip(down, up))
    pose = build(p)
    lids(pose, 0.8 * k)
    mouth(pose, 0.7 * lick)
    ears(pose, back=6 * k, left=26 * wash * (0.6 + 0.4 * rub))
    return pose


make("preen", 120, preen)


def stretch(f, t):  # a long cat's stretch: forelegs out, chest down, rump and tail up, a yawn; then the hind legs one by one
    k = curve(f, [(0, 0), (18, 1), (44, 1), (60, 0)])
    lean = curve(f, [(0, 0), (50, 0), (66, 1), (82, 1), (96, 0)])
    p = standing(head=(4 - 16 * k + 4 * lean, 0, 0),
                 tail=tail_line([-34 + 90 * k + 20 * lean, -30 + 100 * k + 20 * lean, -14 + 94 * k, 8 + 72 * k, 28 + 30 * k, 40 - 20 * k]))
    turned(p, mid=(-30 * k + 5 * lean, 0, 0), chest=(-24 * k + 8 * lean, 0, 0), loin=(-22 * k - 4 * lean, 0, 0), hips=(-26 * k - 8 * lean, 0, 0),
           neck=(20 * k, 0, 0))
    p["hip"] += V(0, 0.028 * k - 0.045 * lean, 0.012 * k - 0.012 * lean)
    for s in (-1, 1):
        q = ground_paw("f", s, FX + 0.006 * k, FY - 0.068 * k - 0.0 * lean, 68 - 56 * k, 6 + 6 * k)
        p["paws"][("f", s)] = q
        back = lean * (1 if s == 1 else 0)
        p["paws"][("h", s)] = ground_paw("h", s, HX, HY + 0.075 * back, 58 + 32 * back, 6, z=0.016 * math.sin(math.pi * back) + 0.012 * back, toe=58 * back)
    p["blades"] = {s: (16 * k, 0.012 * k) for s in (-1, 1)}
    pose = build(p)
    yawn = curve(f, [(14, 0), (24, 1), (38, 1), (46, 0)])
    mouth(pose, 1.5 * yawn)
    lids(pose, max(0.85 * yawn, 0.5 * lean))
    ears(pose, back=26 * yawn + 6 * k)
    return pose


make("stretch", 100, stretch, loop=False)


def greet(f, t):  # sits up and chirps at you, a paw lifted
    k = curve(f, [(0, 0), (12, 1), (48, 1), (60, 0)])
    chirp = max(0.0, math.sin(math.pi * (f - 16) / 8)) if 16 <= f < 24 else (
        max(0.0, math.sin(math.pi * (f - 30) / 8)) if 30 <= f < 38 else 0.0)
    p = sitting(head=(5 - 20 * k - 6 * chirp, 14 * k, 0), up=7 * k, tail=flick(t, 3, 14 + 14 * k))
    q = p["paws"][("f", 1)]
    pat = 0.008 * math.sin(TAU * f / 15) * k
    p["paws"][("f", 1)] = (q[0] + V(0.004 * k, -0.045 * k, 0.082 * k + pat), q[1].lerp(V(0, -0.35, -0.9), k), q[2], q[3].lerp(V(0, -0.5, -0.8), k), q[4])
    pose = build(p)
    mouth(pose, chirp)
    ears(pose, back=-10 * k, tip=8 * math.sin(TAU * f / 12) * k)
    blink(pose, f, 45)
    return pose


make("greet", 60, greet)


def pet(f, t):  # pushes its head up into your hand, turning it for more, eyes shut
    k = curve(f, [(0, 0), (12, 1), (54, 1), (66, 0)])
    nuz = math.sin(TAU * f / 22)
    p = sitting(head=(5 - 16 * k, 24 * k * nuz, 14 * k * nuz), up=6 * k, tail=flick(t, 3, 10 + 16 * k))
    p["hip"].x += 0.004 * k * nuz
    turned(p, chest=(2 * k * nuz, 4 * k * nuz, 0), neck=(0, 8 * k * nuz, 6 * k * nuz))
    pose = build(p)
    lids(pose, min(1.0, 1.2 * k))
    ears(pose, back=22 * k, tip=8 * k * math.sin(TAU * f / 9))
    mouth(pose, 0.2 * k * max(0.0, math.sin(TAU * f / 31)))
    return pose


make("pet", 66, pet, loop=False)


def lying(b=0.0):  # curled up, chin on its hind feet, the tail laid over its nose
    p = {"hip": V(0.012, 0.075, 0.062), "head": (11 + b, 12, 62),
         "spine": {"mid": (-2 + b, 4, 12), "chest": (-8 + b, 6, 42), "loin": (6, 4, -10), "hips": (10, 4, -34), "neck": (-14, 0, 58)},
         "paws": {("f", 1): ground_paw("f", 1, 0.070, -0.075, 4, 70, out=0.6), ("f", -1): ground_paw("f", -1, -0.030, -0.110, 4, -60, out=0.8),
                  ("h", 1): ground_paw("h", 1, 0.105, 0.030, 3, 10, out=1.2), ("h", -1): ground_paw("h", -1, 0.066, 0.070, 3, 24, out=1.2)},
         "tail": [V(0.75, 0.62, -0.25), V(0.98, 0.1, -0.1), V(0.72, -0.68, 0.0), V(0.12, -0.99, 0.02), V(-0.45, -0.88, 0.05), V(-0.85, -0.5, 0.05)],
         "furl": 1.0}
    return p


LIE_HIP = settle(lying(), ("hips", "loin", "mid", "chest"))


def sleep(f, t):
    b = math.sin(TAU * 2 * t)
    p = lying(1.4 * b)
    p["hip"] = LIE_HIP + V(0, 0, 0.0012 * b)
    pose = build(p)
    lids(pose, 1.0)
    ears(pose, back=30, out=16, tip=14, left=curve(f, [(0, 0), (90, 0), (94, -20), (102, 0)]))
    return pose


make("sleep", 150, sleep)


# ---- in the air: a flying squirrel. All four limbs out in a square, sails bellied up by the air, tail a flat rudder
def air(pitch=0.0, bank=0.0, at=0.2, arch=(0, 0, 0, 0), wr=(0, 0, 0), an=(0, 0, 0), wrs=None, ans=None, paw=0.0, foot=0.0, head=(2, 0, 0),
        tail=None, billow=0.03, furl=0.0, flutter=(0, 0)):
    """pitch: nose up. arch: more for chest, mid, loin, hips. wr/an: wrist and hock (out, back, up) from the glide's, in the
    body's frame; wrs/ans the same for one side. paw/foot: + curls the paws down and forward to grab."""
    p = {"hip": V(0, 0, 0), "head": head, "furl": furl, "billow": billow, "flutter": flutter,
         "spine": {bn: (pitch + e, bank, 0) for bn, e in zip(("chest", "mid", "loin", "hips"), arch)}}
    p["spine"]["neck"] = (pitch + 12, bank, 0)
    R = qarm((-pitch, bank, 0))
    c = V(0, 0.0, 0)
    p["hip"] = V(0, 0, at) + R @ (V(0, 0.095, 0) - c)
    M = trunk(p)
    Mc, Mh = fk(M, "chest"), fk(M, "hips")
    p["paws"] = {}
    for s in (-1, 1):
        w = Vector(wr) + Vector((wrs or {}).get(s, (0, 0, 0)))
        a = Vector(an) + Vector((ans or {}).get(s, (0, 0, 0)))
        d = Matrix.Rotation(D(-paw), 3, "X") @ PAW[s][0]
        e = Matrix.Rotation(D(foot), 3, "X") @ PAW[s][1]
        p["paws"][("f", s)] = ridden(Mc, "f", s, ARM[s][2] + V(s * w.x, w.y, w.z), d=d, n=Matrix.Rotation(D(-paw), 3, "X") @ UPV,
                                     hint=V(s * 0.25, 1, 0.12))
        p["paws"][("h", s)] = ridden(Mh, "h", s, LEG_[s][2] + V(s * a.x, a.y, a.z), d=e, n=Matrix.Rotation(D(foot), 3, "X") @ UPV,
                                     hint=V(s * 0.6, -1, 0.12))
    p["tail"] = [R @ v for v in (tail or tail_line([2, 2, 1, 0, 0, 2]))]
    return p


def glide(f, t):
    a = TAU * t
    trim = 0.005 * math.sin(a) + 0.003 * math.sin(3 * a + 1)  # it never stops trimming: a wrist here, a hock there
    p = air(pitch=1.2 * math.sin(a - 0.4), arch=(4, 1, -2, -5), head=(1 + 0.8 * math.sin(a), 0, 0),
            wrs={1: (0.004, 0.004 * math.sin(2 * a), trim), -1: (0.004, -0.004 * math.sin(2 * a), -trim)},
            ans={1: (0, 0, -0.5 * trim), -1: (0, 0, 0.5 * trim)}, billow=0.036 + 0.004 * math.sin(4 * a),
            flutter=(0.004 * math.sin(6 * a), 0.006 * math.sin(6 * a - 1.4)),
            tail=tail_line([3 + 2 * math.sin(2 * a - 0.5 * i) for i in range(NT)], [5 * math.sin(a - 0.6 * i) for i in range(NT)]))
    pose = build(p)
    ears(pose, back=36 + 3 * math.sin(5 * a), tip=16 + 7 * math.sin(6 * a - 1))
    blink(pose, f, 34)
    return pose


make("glide", 60, glide)


def crouched():  # hind feet drawn right under it, chest low, looking where it will go
    p = standing(hip=0.108, head=(-6, 0, 0), tail=tail_line([-18, -12, -4, 4, 8, 12]))
    turned(p, chest=(8, 0, 0), mid=(4, 0, 0), loin=(6, 0, 0), hips=(14, 0, 0), neck=(6, 0, 0))
    p["hip"].y = 0.092
    for s in (-1, 1):
        p["paws"][("h", s)] = ground_paw("h", s, 0.036, 0.052, 22, 8, out=0.7)
        p["paws"][("f", s)] = ground_paw("f", s, 0.028, -0.100, 40, 6)
    p["blades"] = {s: (4, 0.010) for s in (-1, 1)}
    return p


def pushing():  # the last instant on the ground: hind legs driven straight, forelegs thrown forward
    p = air(pitch=38, arch=(-6, -2, 2, 6), wr=(-0.165, -0.085, 0.0), an=(-0.150, 0.055, -0.030), paw=-10, foot=8, head=(-12, 0, 0),
            billow=0.0, furl=0.85, tail=tail_line([22, 26, 30, 32, 34, 36]))
    p["hip"] = V(0, -0.004, 0.220)
    base = trunk(p)
    Mc = fk(base, "chest")
    for s in (-1, 1):
        p["paws"][("f", s)] = ridden(Mc, "f", s, ARM[s][2] + V(-s * 0.165, -0.075, -0.012), d=V(0, -1, -0.15), hint=V(s * 0.3, 0.6, -1))
        p["paws"][("h", s)] = ground_paw("h", s, 0.036, 0.075, 84, 8, toe=38)
    return p


def launch(f, t):  # gathers itself, bobs its head to judge the distance, treads with its hind feet, and springs
    a, c, e = standing(), crouched(), pushing()
    k = smooth(f / 5)
    p = between(a, c, k)
    if f <= 15:
        bob = curve(f, [(4, 0), (6, 1), (8, -0.6), (10, 0.7), (12, 0)])
        p["head"] = (p["head"][0], 0, 0)
        turned(p, chest=(3 * bob, 0, 0), neck=(16 * bob, 0, 5 * bob))
        wig = math.sin(TAU * (f - 6) / 4) * curve(f, [(5, 0), (7, 1), (12, 1), (14, 0)])
        turned(p, hips=(0, 3 * wig, 7 * wig), loin=(0, 2 * wig, 4 * wig))
        p["hip"] += V(0.006 * wig, 0, 0)
    if f > 13:
        q = smooth((f - 13) / 5) ** 0.8
        p = between(p, e, q)
        for s in (-1, 1):  # its forefeet leave first
            lo = between(c, e, q)["paws"][("h", s)]
            p["paws"][("h", s)] = lo
    pose = build(p)
    ears(pose, back=6 + 24 * smooth((f - 12) / 5))
    return pose


make("launch", 18, launch, loop=False)


def leap(f, t):  # flung out long and thin; then limbs snap wide and the sails fill
    e = pushing()
    long_ = air(pitch=16, arch=(-5, -1, 2, 4), wr=(-0.172, -0.135, 0.004), an=(-0.146, 0.090, -0.004), paw=-6, foot=6, head=(-2, 0, 0),
                billow=0.0, furl=0.6, tail=tail_line([0, 0, 0, 0, 0, 0]))
    over = air(pitch=10, arch=(12, 4, -4, -10), wr=(0.004, -0.022, 0.050), an=(0.004, 0.0, 0.030), billow=0.060, head=(0, 0, 0),
               tail=tail_line([10, 14, 16, 16, 14, 12]))
    if f <= 5:
        p = between(e, long_, smooth(f / 5))
    elif f <= 11:
        p = between(long_, over, smooth((f - 5) / 6))
    else:
        p = between(over, air(arch=(4, 1, -2, -5), billow=0.036, head=(1, 0, 0), tail=tail_line([3] * NT)), smooth((f - 11) / 7))
    pose = build(p)
    ears(pose, back=30 + 6 * smooth((f - 11) / 7), tip=16 * smooth((f - 11) / 7))
    return pose


make("leap", 18, leap, loop=False)


def braking():  # reared up in the air, all four paws reaching for what it will land on, sails full like a parachute
    return air(pitch=58, arch=(-6, -2, 8, 22), wr=(-0.045, -0.030, -0.095), an=(-0.030, -0.075, -0.100), paw=30, foot=-62, head=(6, 0, 0),
               billow=0.072, tail=tail_line([-52, -44, -30, -14, 0, 10]))


def flare(f, t):
    p = between(air(arch=(4, 1, -2, -5), billow=0.036, head=(1, 0, 0), tail=tail_line([3] * NT)), braking(), smooth(f / 10))
    pose = build(p)
    ears(pose, back=36 - 34 * smooth(f / 10), tip=16 - 10 * smooth(f / 10))
    return pose


make("flare", 12, flare, loop=False)


def land(f, t):  # hind feet a moment before the fore, the legs giving to take the weight, sails folding; then up
    c = crouched()
    c["hip"] = V(0, 0.094, 0.098)
    c["head"] = (2, 0, 0)
    c["tail"] = tail_line([22, 30, 30, 24, 16, 8])
    touch_ = between(braking(), c, 0.55)
    for s in (-1, 1):
        touch_["paws"][("h", s)] = ground_paw("h", s, 0.040, 0.066, 34, 8, out=0.7)
        q = ground_paw("f", s, 0.034, -0.106, 40, 6, z=0.045)
        touch_["paws"][("f", s)] = q
    touch_["furl"] = 0.45
    touch_["tail"] = tail_line([-14, 0, 10, 12, 10, 8])
    if f <= 5:
        p = between(touch_, c, smooth(f / 5) ** 0.7)
    else:
        p = between(c, standing(), smooth((f - 7) / 13))
    p["furl"] = curve(f, [(0, 0.45), (7, 1)])
    p["billow"] = curve(f, [(0, 0.04), (6, 0)])
    pose = build(p)
    ears(pose, back=curve(f, [(0, 2), (4, 16), (16, 0)]))
    return pose


make("land", 20, land, loop=False)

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
