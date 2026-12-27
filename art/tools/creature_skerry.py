"""The Skerry (an invented seal about as big as a dog) and its haul-out, the level 5 Animal Habitat.

Run: /tmp/bpyenv/bin/python creature_skerry.py [--out DIR]
Blender Z-up, it faces -Y (glTF +Z), origin on the ground under its middle. Sizes in metres; the shapes and colours are
those of the approved concept renders.

Model: one skinned mesh. Custom attributes _FURLEN and _FLOW drive the game's short wet coat (render/skerry.ts).
Materials: skerry_fur, skerry_skin (lids, lips, mouth), skerry_eye, skerry_wet (nose, finger bones, claws), skerry_web
(the thin membranes of ears, flippers and fluke), skerry_hair (whiskers), skerry_glow (cold-light freckles),
skerry_glint. Bones the game also turns: head, neck, jaw, lid±1, ear±1, tail1..3.
Clips: stand, look, call, sleep, slide, swim, bob, dive, slap, shake, pet.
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

rng = random.Random(11)
os.makedirs(OUT, exist_ok=True)

FUR = mat("skerry_fur", 0.42, spec=0.45)
SKIN = mat("skerry_skin", 0.6, spec=0.3)
EYE = mat("skerry_eye", 0.05, spec=0.75)
WET = mat("skerry_wet", 0.28, spec=0.55)
WEB = mat("skerry_web", 0.35, spec=0.45)
WEB.use_backface_culling = False
HAIR = mat("skerry_hair", 0.55, spec=0.2)
AQUA = (0.45, 0.95, 0.86)
GLOW = mat("skerry_glow", 0.4, emit=AQUA)
GLINT = mat("skerry_glint", 0.2, emit=(1.0, 0.98, 0.95))

BACK, SIDE, BELLY = (0.16, 0.20, 0.25), (0.37, 0.42, 0.45), (0.80, 0.77, 0.69)

H = V(0.0, -0.30, 0.375)
Rm = Matrix.Rotation(D(3), 3, "X")
Ri = Rm.inverted()
T = lambda x, y, z: H + Rm @ V(x, y, z)


def grid(fn, R, S, name="sheet"):
    """A sheet from fn(u, v) -> point, u and v in 0..1. Returns (object, [(u, v)] per vertex)."""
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
    return o


# ------------------------------------------------------------------ head, jaw and body
hp = [(T(0, 0.012, 0.012), (0.084, 0.088, 0.075)),
      ("cap", T(0, -0.03, -0.008), T(0, -0.095, -0.022), 0.052, 0.04)]
for s in (-1, 1):
    hp += [(T(s * 0.042, -0.012, -0.02), (0.042, 0.046, 0.04)),
           (T(s * 0.025, -0.112, -0.028), (0.031, 0.027, 0.026)),
           (T(s * 0.036, -0.047, 0.044), (0.023, 0.022, 0.016))]
head = blob(hp, voxel=0.0026, sm=8, name="head")
for v in head.data.vertices:  # flat underneath the muzzle, where the lower jaw shuts against it
    h = Ri @ (v.co - H)
    w = step(-0.015, -0.045, h.y)
    if h.z < -0.037:
        v.co = T(h.x, h.y, h.z + (-0.037 - h.z) * 0.9 * w)
head.data.update()
EYES = []
for s in (-1, 1):
    look = (Rm @ V(s * 0.46, -1, 0.06)).normalized()
    ec = T(s * 0.045, -0.064, 0.014)
    carve(head, ec + look * 0.020, 0.033, 0.0105, axis=tuple(look))
    EYES.append((ec, look, s))
for s in (-1, 1):
    carve(head, T(s * 0.03, -0.07, 0.052), 0.03, -0.004)
decimate(head, 4600)

jaw = blob([("cap", T(0, -0.012, -0.040), T(0, -0.098, -0.047), 0.032, 0.018),
            (T(0, -0.04, -0.046), (0.034, 0.035, 0.019))], voxel=0.0026, sm=5, name="jaw")
for v in jaw.data.vertices:  # and flat on top
    h = Ri @ (v.co - H)
    if h.z > -0.037 and h.y < -0.02:
        v.co = T(h.x, h.y, -0.037 + (h.z + 0.037) * 0.12)
jaw.data.update()
decimate(jaw, 800)

NECK_PATH = [(T(0, 0.015, -0.01), 0.07), (V(0, -0.255, 0.31), 0.088), (V(0, -0.165, 0.19), 0.135)]
SPINE = [(V(0, -0.12, 0.165), 0.148), (V(0, 0.07, 0.145), 0.135), (V(0, 0.25, 0.10), 0.095),
         (V(0, 0.40, 0.062), 0.052), (V(0, 0.50, 0.048), 0.030)]
chain = NECK_PATH + SPINE
body = blob([("cap", a, b, ra, rb) for (a, ra), (b, rb) in zip(chain, chain[1:])], voxel=0.0045, sm=14, name="skerry")
for v in body.data.vertices:  # the weight settles onto the ground
    if v.co.z < 0.016:
        k = 1 - step(-0.03, 0.016, v.co.z)
        v.co.x *= 1 + 0.10 * k
        v.co.z = 0.016 - (0.016 - v.co.z) * 0.12
body.data.update()
decimate(body, 6800)


def dim(c, k):
    return (c[0] * k, c[1] * k, c[2] * k)


def coat_col(p, n):
    v = mnoise.noise(p * 34) * 0.5 + mnoise.noise(p * 130) * 0.4
    h = Ri @ (p - H)
    headness = 1 - step(0.10, 0.16, h.length)
    up = n.z + mnoise.noise(p * 9) * 0.35
    c = mix(SIDE, BACK, step(0.15, 0.75, up))
    c = mix(c, BELLY, step(0.05, -0.55, up))
    c = mix(c, BELLY, (1 - headness) * step(-0.14, -0.22, p.y) * step(0.1, -0.5, n.y + n.z) * 0.9)
    cell = mnoise.noise(p * 17 + V(5, 2, 1))  # leopard rosettes along the back
    ring = step(0.12, 0.04, abs(cell - 0.34))
    c = mix(c, (0.07, 0.10, 0.15), ring * step(0.0, 0.45, up) * (1 - headness) * 0.85)
    if headness > 0:
        hc = mix(SIDE, BACK, step(0.015, 0.06, h.z))
        hc = mix(hc, BELLY, step(-0.008, -0.038, h.z))
        hc = mix(hc, BELLY, step(-0.072, -0.115, h.y) * step(0.012, -0.014, h.z))
        for s in (-1, 1):  # pale brow spots
            hc = mix(hc, (0.74, 0.76, 0.74), 0.75 * step(0.024, 0.008, (h - V(s * 0.036, -0.062, 0.052)).length))
        c = mix(c, hc, headness)
    speck = step(0.32, 0.5, mnoise.noise(p * 52 + V(1, 7, 3))) * (1 - headness)
    c = mix(c, (0.24, 0.27, 0.31), speck * 0.55)
    return mix(c, dim(c, 0.73), max(0, v))


def coat(p, n):
    return dim(coat_col(p, n), 0.9)


NOSE_C = T(0, -0.138, -0.014)


def head_len(p, n):
    if min((p - ec).length for ec, _, _ in EYES) < 0.0285:
        return 0.0
    d = (p - NOSE_C).length
    if d < 0.02:
        return 0.0
    return 0.0014 + 0.0030 * step(0.04, 0.15, d)




def inside(p, n, up):
    """Where the two halves of the mouth face each other: bare and dark, so an open mouth reads as one."""
    h = Ri @ (p - H)
    return h.y < -0.05 and n.z * up > 0.55 and (h.z < -0.033 if up < 0 else h.z > -0.043)


MOUTH = (0.24, 0.07, 0.10)
paint(head, FUR, lambda p, n: MOUTH if inside(p, n, -1) else coat(p, n),
      lambda p, n: 0.0 if inside(p, n, -1) else head_len(p, n), lambda p, n: (p - NOSE_C))
paint(jaw, FUR, lambda p, n: MOUTH if inside(p, n, 1) else coat(p, n),
      lambda p, n: 0.0 if inside(p, n, 1) else 0.0016, lambda p, n: V(0, 1, -0.2))
paint(body, FUR, coat, lambda p, n: 0.0 if p.z < 0.016 else 0.0048, lambda p, n: V(n.x * 0.1, 1, -0.55))

rigid = [(jaw, "jaw")]

# ---- eyes: large, dark amber-brown, round pupils
for ec, look, s in EYES:
    gaze = look.lerp(V(0, -1, 0.0), 0.4).normalized()
    c, r = ec - look * 0.0032, 0.0222
    skin = dim(coat_col(ec + V(0, -0.02, 0.0), V(0, -0.8, 0.3)), 0.7)
    rigid += make_eye(c, r, look, gaze, s, ((0.16, 0.08, 0.03), (0.36, 0.19, 0.075), (0.58, 0.34, 0.14)), skin, EYE,
                      GLINT, SKIN, pupil=28, rim=60, wide=52, high=40, low=32, tilt=6)

# ---- nose, lips, the inside of the mouth
nose = blob([(T(0, -0.134, -0.010), (0.0185, 0.0115, 0.0135)), (T(0, -0.130, -0.019), (0.009, 0.009, 0.01))],
            voxel=0.001, sm=4, name="nose")
for s in (-1, 1):
    carve(nose, T(s * 0.0095, -0.146, -0.011), 0.0075, 0.0068, axis=tuple(Rm @ V(s * 0.35, -1, 0.1)))
decimate(nose, 500)
paint(nose, WET, lambda p, n: (0.09, 0.09, 0.115))
rigid.append((nose, "head"))
hbvh = BVHTree.FromObject(head, bpy.context.evaluated_depsgraph_get())


def snap(p, out=0.0011):
    hit = hbvh.find_nearest(p)
    return hit[0] + hit[1] * out


def dark_tube(o, col=(0.13, 0.09, 0.11), bone="head", material=SKIN):
    paint(o, material, lambda p, n: col)
    rigid.append((o, bone))


dark_tube(tube([snap(T(0, -0.141, -0.024)), snap(T(0, -0.139, -0.033)), snap(T(0, -0.133, -0.040))],
               [0.0009, 0.0013, 0.001], seg=5, n=2))
for s in (-1, 1):  # a soft, turned-up mouth
    dark_tube(tube([snap(T(s * x, y, z)) for x, y, z in ((0.0, -0.133, -0.040), (0.016, -0.122, -0.041),
                                                         (0.031, -0.100, -0.041), (0.044, -0.078, -0.035),
                                                         (0.051, -0.064, -0.028))],
                   [0.0012, 0.0016, 0.0014, 0.001, 0.0003], seg=5, n=2))
tongue = ell(T(0, -0.055, -0.0375), (0.019, 0.036, 0.0022), rot=(3, 0, 0), seg=12)
paint(tongue, SKIN, lambda p, n: (0.55, 0.28, 0.30))
rigid.append((tongue, "jaw"))
for s in (-1, 1):
    for x, y in ((0.012, -0.09), (0.018, -0.076)):  # little teeth
        tooth = tube([T(s * x, y, -0.0355), T(s * x, y - 0.001, -0.044)], [0.0022, 0.0002], seg=4, n=1)
        paint(tooth, WET, lambda p, n: (0.93, 0.9, 0.82))
        rigid.append((tooth, "head"))

# ---- whiskers and their pits
whisk = []
for s in (-1, 1):
    for row in range(3):
        for j in range(5):
            a = snap(T(s * (0.02 + 0.006 * j), -0.14 + 0.009 * j, -0.014 - 0.0075 * row), 0.0004)
            dot = ell(a, 0.0016, seg=6)
            paint(dot, SKIN, lambda p, n: (0.10, 0.10, 0.12))
            rigid.append((dot, "head"))
            d = Rm @ V(s * (0.75 + 0.1 * j), -0.7 + 0.14 * j, -0.14 * row)
            ln = rng.uniform(0.055, 0.115)
            whisk.append(tube([a, a + d * ln * 0.34 + V(0, 0, 0.006), a + d * ln * 0.68 - V(0, 0, 0.004),
                               a + d * ln * 0.92 - V(0, 0, 0.028)], [0.00065, 0.00055, 0.0004, 0.00012], seg=3, n=2))
    for j in range(4):
        a = snap(T(s * (0.026 + 0.006 * j), -0.072, 0.058), 0.0004)
        d = Rm @ V(s * (0.3 + 0.14 * j), -0.6, 0.6)
        whisk.append(tube([a, a + d * 0.015, a + d * 0.03, a + d * 0.042 - V(0, 0, 0.004)],
                          [0.00055, 0.00045, 0.0003, 0.0001], seg=3, n=1))
for w in whisk:
    paint(w, HAIR, lambda p, n: (0.90, 0.88, 0.82))
    rigid.append((w, "head"))


# ---- ear-fins: four soft ribs with a thin teal membrane
def make_ear(s):
    base = T(s * 0.072, 0.012, 0.012)
    tips = [T(s * x, y, z) for x, y, z in ((0.132, 0.045, 0.092), (0.16, 0.072, 0.05), (0.155, 0.082, 0.0),
                                           (0.122, 0.072, -0.038))]
    n = len(tips) - 1

    def pt(u, v):  # u: root to edge, v: across the fan
        k = min(n - 1, int(v * n))
        f = v * n - k
        tip = tips[k].lerp(tips[k + 1], f)
        return base.lerp(tip, u * (1 - 0.16 * math.sin(math.pi * f))) + Rm @ V(0, 0.012 * math.sin(math.pi * f) * u, 0)

    o = grid(pt, 8, 18, "ear")

    def col(p, nn):
        d = (p - base).length / 0.11
        vein = max(0, 1 - abs(mnoise.noise(p * 130)) * 6) * 0.4
        c = mix((0.20, 0.25, 0.30), (0.22, 0.58, 0.56), step(0.15, 0.65, d))
        c = mix(c, (0.72, 0.60, 0.62), step(0.55, 0.0, d) * 0.6)
        c = mix(c, (0.10, 0.22, 0.28), vein)
        return mix(c, (0.62, 0.90, 0.82), step(0.72, 0.95, d))

    paint(o, WEB, col)
    out = [o]
    for t in tips:
        rib = tube([base, base.lerp(t, 0.55) + Rm @ V(0, -0.006, 0.003), base.lerp(t, 1.015)], [0.0052, 0.0028, 0.0008],
                   seg=6, n=3)
        paint(rib, WET, lambda p, nn: (0.19, 0.24, 0.29))
        out.append(rib)
    mean = sum(tips, V(0, 0, 0)) / len(tips)
    return out, base, base.lerp(mean, 0.9)


EARS = {s: make_ear(s) for s in (-1, 1)}
for s in (-1, 1):
    for o in EARS[s][0]:
        rigid.append((o, f"ear{s}"))

# ---- front flippers: a short strong arm and a broad webbed paddle
SH = {s: V(s * 0.095, -0.13, 0.135) for s in (-1, 1)}
EL = {s: V(s * 0.165, -0.14, 0.06) for s in (-1, 1)}
WR = {s: V(s * 0.17, -0.185, 0.028) for s in (-1, 1)}
ARMS = {}
for s in (-1, 1):
    sh, el, wr = SH[s], EL[s], WR[s]
    arm = blob([("cap", sh, el, 0.066, 0.043), ("cap", el, wr, 0.043, 0.027)], voxel=0.0042, sm=8, name=f"arm{s}")
    decimate(arm, 900)
    paint(arm, FUR, coat, lambda p, n: 0.0035, lambda p, n: V(s * 0.3, -0.4, -1))
    ARMS[s] = arm
    fingers = [V(s * x, y, 0.009) for x, y in ((0.138, -0.285), (0.185, -0.295), (0.23, -0.278), (0.262, -0.238),
                                              (0.265, -0.185))]
    n = len(fingers) - 1

    def pt(u, v, s=s, wr=wr, fingers=fingers):
        k = min(n - 1, int(v * n))
        f = v * n - k
        tip = fingers[k].lerp(fingers[k + 1], f)
        root = V(s * 0.145, -0.185, 0.04).lerp(V(s * 0.198, -0.162, 0.034), v)
        q = root.lerp(tip, u * (1 - 0.09 * math.sin(math.pi * f)))
        q.z += 0.008 * math.sin(math.pi * u) - 0.004 * math.sin(math.pi * f) * u
        return q

    def col(p, nn, wr=wr):
        v = mnoise.noise(p * 90)
        c = mix((0.21, 0.25, 0.30), (0.10, 0.13, 0.17), step(0.03, 0.11, (p - wr).length))
        return mix(c, (0.42, 0.46, 0.48), max(0, v) * 0.5)

    web = grid(pt, 8, 20, f"web{s}")
    paint(web, WEB, col)
    rigid.append((web, f"paw{s}"))
    for t in fingers:
        root = wr + V(0, 0, 0.008)
        d = (t - root).normalized()
        finger = tube([root, root.lerp(t, 0.5) + V(0, 0, 0.012), t], [0.016, 0.0105, 0.007], seg=6, n=3)
        paint(finger, WET, lambda p, nn: (0.17, 0.21, 0.27))
        claw = tube([t - d * 0.004, t + d * 0.008 + V(0, 0, 0.001), t + d * 0.018 - V(0, 0, 0.005)],
                    [0.0048, 0.003, 0.0004], seg=5, n=2)
        paint(claw, WET, lambda p, nn: (0.62, 0.58, 0.50))
        rigid += [(finger, f"paw{s}"), (claw, f"paw{s}")]

# ---- tail fluke: two broad see-through lobes on soft ribs
FLUKE = []
FROOT = V(0, 0.49, 0.048)
for s in (-1, 1):
    tips = [FROOT + V(s * x, y, z) for x, y, z in ((0.19, 0.04, 0.03), (0.20, 0.12, 0.055), (0.135, 0.185, 0.045),
                                                   (0.045, 0.165, 0.022))]
    n = len(tips) - 1

    def pt(u, v, tips=tips):
        k = min(n - 1, int(v * n))
        f = v * n - k
        tip = tips[k].lerp(tips[k + 1], f)
        return FROOT.lerp(tip, u * (1 - 0.14 * math.sin(math.pi * f))) + V(0, 0, 0.014 * math.sin(math.pi * u))

    def col(p, nn):
        d = (p - FROOT).length / 0.2
        vein = max(0, 1 - abs(mnoise.noise(p * 80)) * 6) * 0.4
        c = mix((0.17, 0.22, 0.28), (0.20, 0.54, 0.54), step(0.2, 0.7, d))
        c = mix(c, (0.08, 0.20, 0.27), vein)
        return mix(c, (0.62, 0.90, 0.82), step(0.78, 1.0, d))

    lobe = grid(pt, 10, 16, f"lobe{s}")
    paint(lobe, WEB, col)
    FLUKE.append(lobe)
    for t in tips:
        rib = tube([FROOT, FROOT.lerp(t, 0.5) + V(0, 0, 0.018), FROOT.lerp(t, 1.01)], [0.013, 0.006, 0.0012], seg=6, n=3)
        paint(rib, WET, lambda p, nn: (0.16, 0.21, 0.27))
        FLUKE.append(rib)

# ---- cold-light freckles: how you spot it in murky water
dg = bpy.context.evaluated_depsgraph_get()
bbvh = BVHTree.FromObject(body, dg)
FRECK = []
for s in (-1, 1):
    for row, (z, num) in enumerate(((0.185, 13), (0.135, 9))):
        for i in range(num):
            u = i / (num - 1)
            q = V(s * 0.5, -0.09 + 0.40 * u + rng.uniform(-0.01, 0.01),
                  z - 0.075 * u + 0.014 * math.sin(u * 5 + row) + rng.uniform(-0.008, 0.008))
            hit = bbvh.ray_cast(q, V(-s, 0, 0))
            if hit[0]:
                r = rng.uniform(0.0026, 0.005) * (1 - 0.45 * u)
                o = ell(hit[0] + hit[1] * 0.0056, (r, r, r), seg=6)
                paint(o, GLOW, lambda p, n: AQUA)
                FRECK.append(o)
hb = BVHTree.FromObject(head, dg)
for s in (-1, 1):
    for i in range(4):
        hit = hb.find_nearest(T(s * (0.022 + 0.009 * i), -0.03 + 0.012 * i, 0.085 - 0.006 * i))
        r = 0.0028 - 0.0003 * i
        o = ell(hit[0] + hit[1] * 0.0016, (r, r, r), seg=6)
        paint(o, GLOW, lambda p, n: AQUA)
        rigid.append((o, "head"))

# ------------------------------------------------------------------ armature
NAPE = T(0, 0.025, -0.022)
CHEST, MID, HIPS = V(0, -0.155, 0.20), V(0, 0.07, 0.145), V(0, -0.03, 0.16)
TAIL = [V(0, 0.24, 0.102), V(0, 0.38, 0.066), V(0, 0.49, 0.048), V(0, 0.66, 0.058)]
SKELETON = [("root", (0, 0, 0), (0, 0, 0.05), None), ("mid", MID, HIPS, "root"), ("chest", HIPS, CHEST, "mid"),
            ("neck", CHEST, NAPE, "chest"), ("head", NAPE, T(0, -0.1, -0.02), "neck"),
            ("jaw", T(0, -0.005, -0.037), T(0, -0.085, -0.05), "head"), ("hips", MID, TAIL[0], "mid"),
            ("tail1", TAIL[0], TAIL[1], "hips"), ("tail2", TAIL[1], TAIL[2], "tail1"), ("tail3", TAIL[2], TAIL[3], "tail2")]
for s in (-1, 1):
    _, a, b = EARS[s]
    SKELETON.append((f"ear{s}", a, b, "head"))
for ec, look, s in EYES:
    c = ec - look * 0.0032
    SKELETON.append((f"lid{s}", c, c + V(0, -0.02, 0), "head"))
for s in (-1, 1):
    SKELETON += [(f"uarm{s}", SH[s], EL[s], "chest"), (f"farm{s}", EL[s], WR[s], f"uarm{s}"),
                 (f"paw{s}", WR[s], WR[s] + V(s * 0.04, -0.075, -0.012), f"farm{s}")]
rig = make_rig("skerry_rig", SKELETON)

join([body, head], "skerry_body")
heat_weights(body, rig, ["mid", "chest", "neck", "head", "hips", "tail1", "tail2"])
NAMES = {g.index: g.name for g in body.vertex_groups}
kd = KDTree(len(body.data.vertices))
for i, v in enumerate(body.data.vertices):
    kd.insert(v.co, i)
kd.balance()
for o in FRECK:  # each freckle moves with the skin it sits on
    mid_ = sum((v.co for v in o.data.vertices), V(0, 0, 0)) / len(o.data.vertices)
    for g in body.data.vertices[kd.find(mid_)[1]].groups:
        group(o, NAMES[g.group]).add([v.index for v in o.data.vertices], g.weight, "REPLACE")
for o, bn in rigid:
    group(o, bn).add([v.index for v in o.data.vertices], 1.0, "REPLACE")
for o in FLUKE:
    chain_weights(o, ["tail2", "tail3"], lambda co: max(0.0, min(1.99, (co.y - 0.40) / 0.11)))
for s in (-1, 1):  # the arm: shoulder shared with the chest, then upper arm, then forearm
    o, sh, el, wr = ARMS[s], SH[s], EL[s], WR[s]
    for v in o.data.vertices:
        u = (v.co - sh).dot(el - sh) / (el - sh).length_squared
        f = (v.co - el).dot(wr - el) / (wr - el).length_squared
        fore = step(-0.35, 0.35, f) if u > 0.7 else 0.0
        root = 1 - step(0.0, 0.75, u)
        group(o, "chest").add([v.index], root * (1 - fore), "REPLACE")
        group(o, f"uarm{s}").add([v.index], (1 - root) * (1 - fore), "REPLACE")
        group(o, f"farm{s}").add([v.index], fore, "REPLACE")
mesh = finish_mesh([body] + [ARMS[s] for s in (-1, 1)] + FLUKE + FRECK + [o for o, _ in rigid], rig, "skerry")

# ------------------------------------------------------------------ posing (creature_common.py)
bind(rig, mesh, {}, T(0, -0.14, -0.03), [("tail1", TAIL[0], TAIL[1]), ("tail2", TAIL[1], TAIL[2]), ("tail3", TAIL[2], TAIL[3])])
SLIDE, SWIM = 0.5, 1.5  # m/s, as in src/render/skerry.ts
HINT = {s: V(s * 0.6, 0.8, 0.0) for s in (-1, 1)}


def flip(pose, s, dx=0.0, dy=0.0, dz=0.0, yaw=0.0, tilt=0.0, roll=0.0, hint=None):
    """A flipper on the ground: its wrist this far from where it rests, the paddle turned (yaw + outward)."""
    limb(pose, f"uarm{s}", f"farm{s}", f"paw{s}", WR[s] + V(s * dx, dy, dz), hint or HINT[s],
         qarm((tilt, s * roll, s * yaw)))


def ride(pose, s, at, yaw=0.0, tilt=0.0, roll=0.0):
    """A flipper that goes with the body (swimming): wrist at `at` in the chest's rest frame."""
    M = fk(pose, "chest")
    R = M.to_3x3()
    limb(pose, f"uarm{s}", f"farm{s}", f"paw{s}", M @ V(s * at[0], at[1], at[2]), R @ HINT[s],
         R @ qarm((tilt, s * roll, s * yaw)))


def planted(pose, **kw):
    for s in (-1, 1):
        flip(pose, s, **kw)


def fan(pose, k, left=0.0, right=0.0):
    """Ear-fins spread and turned forward to listen; negative k folds them back."""
    for s, extra in ((1, left), (-1, right)):
        add(pose, f"ear{s}", r=(0, -s * 16 * (k + extra), -s * 24 * (k + extra)))


def bend(pose, **kw):
    """Pitch spine bones: + tips the far end of front bones down, and lifts the rear ones."""
    for bn, a in kw.items():
        add(pose, bn, r=(a, 0, 0))


def sway(pose, side, lag=0.0):
    for i, bn in enumerate(("tail1", "tail2", "tail3")):
        add(pose, bn, r=(0, 0, side * (1.0, 0.8, 0.6)[i] + lag * i))


def stand(f, t):
    pose = P()
    breathe(pose, t, 3)
    yaw = curve(f, [(0, 0), (30, 0), (44, 24), (72, 24), (90, -20), (118, -20), (136, 0), (150, 0)])
    add(pose, "neck", r=(0, 0, yaw * 0.45))
    pose["_head"] = (curve(f, [(0, 0), (44, -5), (80, 4), (130, 0)]), yaw * 0.12, yaw)
    fan(pose, 0.12 * math.sin(TAU * t), left=curve(f, [(0, 0), (52, 0), (56, 0.8), (66, 0)]),
        right=curve(f, [(0, 0), (100, 0), (104, 0.7), (114, 0)]))
    sway(pose, 8 * math.sin(TAU * t), 3 * math.sin(TAU * t - 1.0))
    add(pose, "tail3", r=(curve(f, [(0, 0), (60, 0), (72, 16), (84, 0)]), 0, 0))
    blink(pose, f, 38, 108)
    planted(pose)
    return pose


make("stand", 150, stand)


def look(f, t):  # neck stretched up, looking about
    pose = P()
    k = curve(f, [(0, 0), (16, 1), (72, 1), (90, 0)])
    bend(pose, neck=-20 * k, chest=-7 * k)
    yaw = k * curve(f, [(0, 0), (18, 0), (30, 36), (44, 36), (58, -34), (72, -34), (86, 0)])
    add(pose, "neck", r=(0, 0, yaw * 0.4))
    pose["_head"] = (-4 * k, yaw * 0.1, yaw)
    breathe(pose, t, 2, 0.6)
    fan(pose, 0.9 * k)
    blink(pose, f, 46)
    sway(pose, 6 * math.sin(TAU * t))
    planted(pose)
    return pose


make("look", 90, look)


def call(f, t):  # head thrown up, barking
    pose = P()
    k = curve(f, [(0, 0), (14, 1), (60, 1), (75, 0)])
    bark = sum(max(0.0, math.sin(math.pi * (f - a) / 9)) for a in (16, 31, 46) if a <= f < a + 9)
    bend(pose, neck=-22 * k - 5 * bark, chest=-6 * k - 2 * bark)
    pose["_head"] = (-30 * k - 8 * bark, 0, 0)
    mouth(pose, min(1.2, bark * 1.25))
    add(pose, "root", w=(0, -0.008 * bark, 0))
    lids(pose, 0.45 * bark)
    fan(pose, 0.5 * k + 0.4 * bark)
    bend(pose, tail2=6 * bark, tail3=12 * bark)
    planted(pose)
    return pose


make("call", 75, call)


# ---- sleep: stretched out, chin down on the deck, flippers folded out beside it
def lying(neck, k=1.0):
    pose = P()
    bend(pose, chest=12 * k, neck=neck * k)
    pose["_head"] = (12 * k, 8 * k, 16 * k)
    add(pose, "neck", r=(0, 0, 8 * k))
    add(pose, "hips", r=(0, 0, -6 * k))
    sway(pose, -18 * k, -4 * k)
    fan(pose, -0.55 * k)
    for s in (-1, 1):
        flip(pose, s, dy=0.075 * k, dz=0.0, yaw=55 * k, hint=V(s * 0.9, 0.5, 0.3))
    return pose


CHIN = reach_nose(lying, 0.078)
print("RESULT sleep neck", round(CHIN, 1))


def sleep(f, t):
    pose = lying(CHIN)
    breathe(pose, t, 2, 1.8)
    lids(pose, 1.0)
    fan(pose, 0.0, left=curve(f, [(0, 0), (80, 0), (84, 0.7), (92, 0)]))
    add(pose, "tail3", r=(curve(f, [(0, 0), (110, 0), (118, 14), (130, 0)]), 0, 0))
    return pose


make("sleep", 150, sleep)


# ---- slide: the galumph. Flippers swing forward while the front heaves up, then the body hauls itself over them
def slide(f, t):
    pose = P()
    q = t
    reach, back = -0.085, 0.075
    if q < 0.45:
        u = q / 0.45
        dy, dz, lift = back + (reach - back) * smooth(u), 0.04 * math.sin(math.pi * u), math.sin(math.pi * u)
    else:
        u = (q - 0.45) / 0.55
        dy, dz, lift = reach + (back - reach) * u, 0.0, 0.0
    a = TAU * t
    add(pose, "root", w=(0, -0.02 * math.cos(a), 0.038 * lift + 0.004))
    bend(pose, chest=-12 * lift + 4 * math.sin(a), neck=10 * lift, mid=3 * math.sin(a - 0.8), hips=11 * max(0.0, math.sin(a - 1.9)),
         tail1=3 * math.sin(a - 2.6), tail2=5 * math.sin(a - 3.2), tail3=12 * max(0.0, math.sin(a - 3.6)))
    pose["_head"] = (4 * math.sin(a - 0.6), 0, 0)
    fan(pose, -0.25 + 0.2 * math.sin(a - 1.0))
    planted(pose, dy=dy, dz=dz, tilt=18 * math.sin(math.pi * min(1, q / 0.45)) if q < 0.45 else 0.0)
    return pose


make("slide", 20, slide)


# ---- swim: stretched level, the whole back half beating
def level(pose, a, amp=1.0):
    bend(pose, chest=8 + 2 * amp * math.sin(a), neck=38 - 2 * amp * math.sin(a), mid=3 * amp * math.sin(a - 0.5),
         hips=6 * amp * math.sin(a - 1.1), tail1=8 * amp * math.sin(a - 1.8), tail2=10 * amp * math.sin(a - 2.5),
         tail3=19 * amp * math.sin(a - 3.3))


def swim(f, t):
    pose = P()
    a = TAU * t
    add(pose, "root", w=(0, 0, 0.01 * math.sin(a - 0.3)))
    level(pose, a)
    pose["_head"] = (-3 + 2 * math.sin(a - 0.4), 0, 0)
    fan(pose, -0.7)
    for s in (-1, 1):
        ride(pose, s, (0.165, -0.065, 0.07 + 0.012 * math.sin(a)), yaw=62, tilt=8 * math.sin(a), roll=-20)
    return pose


make("swim", 34, swim)


# ---- bob: upright in the water, only its head and shoulders out, sculling. The water line is at z = 0
def bob(f, t):
    pose = P()
    a = TAU * t
    add(pose, "root", r=(-60, 0, 0), w=(0, -0.19, -0.315 + 0.012 * math.sin(2 * a)))
    bend(pose, neck=38, chest=8, hips=14 + 4 * math.sin(a), tail1=10 + 5 * math.sin(a - 0.8), tail2=8 * math.sin(a - 1.6),
         tail3=14 * math.sin(a - 2.4))
    yaw = curve(f, [(0, 0), (16, 0), (30, 30), (50, 30), (66, -28), (84, -28), (96, 0)])
    add(pose, "neck", r=(0, 0, yaw * 0.4))
    pose["_head"] = (2 * math.sin(2 * a), 0, yaw)
    fan(pose, 0.55 + 0.2 * math.sin(2 * a))
    blink(pose, f, 40, 74)
    for s in (-1, 1):
        ride(pose, s, (0.21 + 0.02 * math.sin(2 * a + s), -0.17, 0.08 + 0.025 * math.sin(2 * a)), yaw=35, tilt=30 + 14 * math.cos(2 * a + s))
    return pose


make("bob", 96, bob)


# ---- dive: nose over and down, the fluke the last thing to go under
def dive(f, t):
    pose = P()
    k = curve(f, [(0, 0), (12, 0.6), (30, 1)])
    add(pose, "root", r=(68 * k, 0, 0))
    level(pose, TAU * t, 0.3)
    bend(pose, neck=-12 * k, chest=8 * k, hips=curve(f, [(0, 0), (12, 16), (22, 6), (30, -4)]),
         tail1=curve(f, [(0, 0), (14, 20), (24, -4), (30, -8)]), tail2=curve(f, [(0, 0), (16, 22), (26, -6), (30, -8)]),
         tail3=curve(f, [(0, 0), (18, 30), (27, -14), (30, -6)]))
    pose["_head"] = (-3 + 68 * k, 0, 0)
    fan(pose, -0.8)
    lids(pose, 0.3 * k)
    for s in (-1, 1):
        ride(pose, s, (0.17, -0.06, 0.07), yaw=62 + 25 * k, roll=-20)
    return pose


make("dive", 30, dive, loop=False)


# ---- slap: at the surface, fluke raised high and smacked down, looking round to see that you noticed
def slap(f, t):
    pose = P()
    lift = curve(f, [(0, 0), (6, 0.1), (20, 1), (23, -0.35), (30, -0.2), (42, 0)])
    add(pose, "root", w=(0, 0, 0.008 * math.sin(TAU * t)))
    level(pose, TAU * t, 0.15)
    bend(pose, hips=18 * lift, tail1=24 * lift, tail2=22 * lift, tail3=20 * lift, neck=-14)
    pose["_head"] = (-6, 8, curve(f, [(0, 34), (18, 34), (24, 44), (42, 34)]))
    add(pose, "neck", r=(0, 0, 16))
    mouth(pose, curve(f, [(0, 0), (23, 0), (27, 0.8), (36, 0)]))
    fan(pose, 0.7)
    for s in (-1, 1):
        ride(pose, s, (0.2, -0.13, 0.07 + 0.02 * math.sin(TAU * t)), yaw=45, tilt=12)
    return pose


make("slap", 42, slap)


def shake(f, t):
    pose = P()
    k = curve(f, [(0, 0), (5, 1), (24, 0.8), (36, 0)])
    w = lambda lag: k * math.sin(TAU * f / 7 - lag)
    add(pose, "mid", r=(0, 7 * w(0.8), 0))
    add(pose, "chest", r=(0, 12 * w(0.4), 3 * w(0.4)))
    add(pose, "neck", r=(-8 * k, 10 * w(0), 0))
    pose["_head"] = (4 * k, 24 * w(0), 10 * w(0.2))
    add(pose, "hips", r=(0, 8 * w(1.6), 6 * w(1.6)))
    sway(pose, 12 * w(2.2), 4 * w(2.6))
    fan(pose, 0.0, left=1.0 * w(1.2), right=-1.0 * w(1.2))
    lids(pose, min(1.0, 1.4 * k))
    planted(pose, dy=0.0, yaw=12 * k)
    return pose


make("shake", 36, shake, loop=False)


def pet(f, t):
    pose = P()
    k = curve(f, [(0, 0), (16, 1), (58, 1), (74, 0)])
    add(pose, "root", w=(0, -0.012 * k, 0))
    bend(pose, neck=-14 * k, chest=-4 * k)
    nuzzle = math.sin(TAU * f / 22)
    add(pose, "neck", r=(0, 6 * k * nuzzle, 8 * k * nuzzle))
    pose["_head"] = (-8 * k + 4 * k * nuzzle, 18 * k * nuzzle, 8 * k * nuzzle)
    breathe(pose, t, 3, 1.0)
    lids(pose, min(1.0, 1.1 * k))
    fan(pose, -0.45 * k + 0.15 * k * math.sin(TAU * f / 11))
    sway(pose, 16 * k * math.sin(TAU * f / 26), 6 * k * math.sin(TAU * f / 26 - 1))
    add(pose, "tail3", r=(12 * k * max(0.0, math.sin(TAU * f / 18)), 0, 0))
    mouth(pose, 0.25 * k * max(0.0, math.sin(TAU * f / 37)))
    planted(pose)
    return pose


make("pet", 74, pet, loop=False)

export_creature(os.path.join(OUT, "creature_skerry.glb"), rig, mesh)

# ------------------------------------------------------------------ the haul-out: a low deck of salvaged timber
for o in list(sc.collection.objects):
    bpy.data.objects.remove(o)
WOOD = [(0.42, 0.36, 0.29), (0.5, 0.43, 0.34), (0.34, 0.29, 0.24), (0.46, 0.38, 0.3)]
DARK, ROPE, IRON = (0.24, 0.2, 0.17), (0.72, 0.62, 0.43), (0.24, 0.25, 0.27)
FLOAT, FADED, MATC, WEED = (0.80, 0.36, 0.14), (0.83, 0.79, 0.70), (0.20, 0.34, 0.36), (0.22, 0.36, 0.20)
pieces = []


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


def rope(pts, r=0.012, col=ROPE, seg=5):
    tinted(tube(pts, [r] * len(pts), seg=seg, n=3), col, pieces)


def ring(c, R, r, col, n=18, lift=0.0, seg=5):
    rope([V(c[0] + R * math.cos(TAU * k / n), c[1] + R * math.sin(TAU * k / n), c[2] + lift * k / n) for k in range(n + 1)], r, col, seg)


DECK = 0.1
for y in (-0.62, 0.0, 0.62):  # sleepers
    plank(V(0, y, 0.03), (2.1, 0.12, 0.06), DARK)
for i in range(10):  # the deck boards, weathered, ends ragged
    y = -0.765 + i * 0.17
    w = 2.14 + rng.uniform(-0.12, 0.08)
    plank(V(rng.uniform(-0.04, 0.04), y, DECK - 0.02), (w, 0.158, 0.04), WOOD[rng.randrange(4)], (0, 0, rng.uniform(-0.6, 0.6)))
    for x in (-0.9, 0.9):
        tinted(ell((x + rng.uniform(-0.02, 0.02), y + rng.uniform(-0.03, 0.03), DECK + 0.001), 0.009, seg=8), IRON, pieces, 0.5)
# a mat of old net cloth where it lies
for i in range(9):
    plank(V(-0.45 + i * 0.105, 0.06, DECK + 0.006 + 0.002 * (i % 2)), (0.1, 0.86, 0.012), MATC if i % 3 else (0.26, 0.42, 0.43), bevel=0.004)
for y in (-0.38, 0.5):
    rope([V(-0.5, y, DECK + 0.02), V(0.0, y + 0.012, DECK + 0.018), V(0.45, y, DECK + 0.02)], 0.009)
# floats lashed at the back corners, paint flaking
for x in (-0.98, 0.98):
    c = V(x, 0.72, 0.19)
    tinted(ell(c, (0.15, 0.15, 0.17), seg=20), FLOAT, pieces, 0.45)
    for k in range(7):
        a = rng.uniform(0, TAU)
        el = rng.uniform(-0.3, 1.0)
        d = V(math.cos(a) * math.cos(el), math.sin(a) * math.cos(el), math.sin(el))
        tinted(ell(c + V(d.x * 0.146, d.y * 0.146, d.z * 0.166), (0.022, 0.022, 0.018), seg=8), FADED, pieces)
    ring((x, 0.72, 0.19), 0.153, 0.011, ROPE)
    rope([c + V(0, 0, 0.165), c + V(-math.copysign(0.14, x), -0.06, 0.02), V(x * 0.78, 0.6, DECK + 0.015)], 0.01)
# mooring post with a coil round it, and a tin bell that hangs from a crook
P0 = V(-0.96, -0.66, DECK)
tinted(tube([P0, P0 + V(0.005, 0.0, 0.24), P0 + V(0, 0, 0.5)], [0.055, 0.048, 0.044], seg=10, n=3), DARK, pieces)
for k in range(5):
    ring((P0.x, P0.y, DECK + 0.09 + k * 0.022), 0.062, 0.011, ROPE)
rope([P0 + V(0, 0, 0.48), P0 + V(0.09, 0.02, 0.56), P0 + V(0.17, 0.03, 0.5)], 0.008, IRON)
tinted(tube([P0 + V(0.17, 0.03, 0.49), P0 + V(0.17, 0.03, 0.41)], [0.018, 0.05], seg=12, n=2), (0.62, 0.55, 0.32), pieces, 0.35)
for k in range(3):  # coiled line lying loose
    ring((-0.78, 0.36, DECK + 0.012 + 0.018 * k), 0.14 - 0.018 * k, 0.013, ROPE, 22)
rope([V(-0.66, 0.29, DECK + 0.014), V(-0.62, 0.0, DECK + 0.014), V(-0.82, -0.3, DECK + 0.016), P0 + V(0.03, 0.05, 0.06)], 0.013)
# the salvage crate, where it leaves what it brings up
BK = V(0.78, -0.46, DECK)
for s in (-1, 1):
    for z in (0.045, 0.125):
        plank(BK + V(0, s * 0.2, z), (0.46, 0.025, 0.062), WOOD[rng.randrange(4)])
        plank(BK + V(s * 0.22, 0, z), (0.025, 0.4, 0.062), WOOD[rng.randrange(4)])
for x in (-0.22, 0.22):
    for y in (-0.2, 0.2):
        plank(BK + V(x, y, 0.09), (0.04, 0.04, 0.19), DARK)
plank(BK + V(0, 0, 0.008), (0.44, 0.39, 0.016), DARK)
# weed it has dragged up with it
for i in range(14):
    x, y = rng.choice([(-1.05, -0.1), (0.5, 0.76), (1.04, 0.1), (-0.4, -0.8)])
    a = V(x + rng.uniform(-0.06, 0.06), y + rng.uniform(-0.06, 0.06), DECK + 0.01)
    d = V(math.copysign(1, x) * rng.uniform(0.0, 0.08), rng.uniform(-0.1, 0.1), 0)
    rope([a, a + d * 0.5 + V(0, 0, 0.01), a + d + V(0, 0, -0.02), a + d * 1.15 + V(0, 0, -0.09)], 0.006, WEED, 3)

haul = join(pieces, "haulout")
export_plain(os.path.join(OUT, "mach_animal_habitat_5.glb"), haul)
