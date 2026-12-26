"""Puffram (an invented woolly animal a little bigger than a cat) and its shearing shed, the level 4 Animal Habitat, and
the wool it gives.

Run: /tmp/bpyenv/bin/python creature_puffram.py [--out DIR]
Blender Z-up, it faces -Y (glTF +Z), origin on the ground between its feet. Sizes in metres; the shapes and colours
are those of the approved concept renders.

Model: one skinned mesh, sculpted as it is just after shearing. Custom attributes drive the game's coat
(render/puffram.ts): _FURLEN and _FLOW as Glimmer's, and _WOOL = (how thick a full fleece is here, 1 where the hair is
always curly wool, 1 where the clippers leave stripes). Materials: puffram_fur, puffram_skin (lids and lips, no hair),
puffram_eye, puffram_wet (nose, hooves), puffram_horn, puffram_feeler, puffram_glint. Bones the game also turns: head,
neck, jaw, lid±1, ear±1, feel±1, feeltip±1, tail1..3. Legs are solved from where the feet stand, so they stay planted.
Clips: stand, graze, chew, sniff, drink, walk, trot, strut, lie, sleep, down, rise, shake, sneeze, rub, roll, bump, puff,
lean, drum, shear, shiver.
"""
import bpy, bmesh, math, os, sys, random
from mathutils import Vector, Matrix, noise as mnoise
from mathutils.kdtree import KDTree

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "public", "models", "machines")
if "--out" in sys.argv:
    OUT = sys.argv[sys.argv.index("--out") + 1]
from creature_common import *

rng = random.Random(7)
os.makedirs(OUT, exist_ok=True)

FUR = mat("puffram_fur", 0.95, spec=0.1)
SKIN = mat("puffram_skin", 0.85, spec=0.15)
EYE = mat("puffram_eye", 0.06, spec=0.7)
WET = mat("puffram_wet", 0.38, spec=0.45)
HORN = mat("puffram_horn", 0.36, spec=0.55)
FEEL = mat("puffram_feeler", 0.7, spec=0.2)
FEEL.use_backface_culling = False
GLINT = mat("puffram_glint", 0.2, emit=(1.0, 0.98, 0.95))

# ------------------------------------------------------------------ anatomy (the concept's rest pose, head straight)
WOOL, ROSE, ASH = (0.83, 0.77, 0.70), (0.70, 0.43, 0.46), (0.36, 0.40, 0.56)
FACE, MUZ, HOOF = (0.22, 0.24, 0.31), (0.56, 0.52, 0.52), (0.13, 0.11, 0.11)
H = V(0.0, -0.285, 0.475)
YAW = Matrix.Rotation(D(6), 3, "X")
T = lambda x, y, z: H + YAW @ V(x, y, z)
Ti = YAW.inverted()
dim = lambda c, k=0.85: tuple(x * k for x in c)


def g_leg(kind, s):
    if kind == "f":
        return [V(s * 0.085, -0.095, 0.3), V(s * 0.09, -0.078, 0.175), V(s * 0.09, -0.102, 0.062), V(s * 0.09, -0.115, 0.035)]
    return [V(s * 0.088, 0.165, 0.28), V(s * 0.095, 0.118, 0.19), V(s * 0.092, 0.213, 0.11), V(s * 0.092, 0.185, 0.035)]


# ---- head: broad brow, long soft muzzle; the lower jaw is its own piece
parts = [(T(0, 0.02, 0.012), (0.068, 0.078, 0.066)),
         ("cap", T(0, -0.025, 0.0), T(0, -0.11, -0.04), 0.05, 0.033)]
for s in (-1, 1):
    parts += [(T(s * 0.04, -0.004, -0.012), (0.036, 0.046, 0.038)),
              (T(s * 0.033, -0.036, 0.028), (0.022, 0.022, 0.015)),
              (T(s * 0.017, -0.115, -0.042), (0.022, 0.024, 0.021))]
head = blob(parts, voxel=0.003, sm=6, name="head")
EYES = []
for s in (-1, 1):
    look = (YAW @ V(s * 0.62, -1, 0.02)).normalized()
    ec = T(s * 0.042, -0.048, 0.008)
    carve(head, ec + look * 0.017, 0.028, 0.0095, axis=tuple(look))
    EYES.append((ec, look, s))
    carve(head, T(s * 0.017, -0.138, -0.035), 0.011, 0.007, axis=tuple(YAW @ V(s * 0.4, -1, 0.1)))
for s in (-1, 1):
    carve(head, T(s * 0.026, -0.058, 0.04), 0.028, -0.0045)
decimate(head, 4600)

# ---- body and legs, as they are under the fleece
BARREL = [((0, -0.07, 0.34), (0.126, 0.121, 0.13)), ((0, 0.05, 0.35), (0.135, 0.158, 0.1255)), ((0, 0.17, 0.345), (0.121, 0.112, 0.119))]
parts = [(Vector(c), r) for c, r in BARREL]
parts.append(("cap", (0, -0.13, 0.39), tuple(T(0, 0.045, -0.025)), 0.079, 0.054))
for s in (-1, 1):
    for kind in ("f", "h"):
        j = g_leg(kind, s)
        if kind == "f":
            radii = ((0.05, 0.036), (0.035, 0.029), (0.029, 0.031))
            parts.append(((s * 0.09, -0.124, 0.022), (0.035, 0.041, 0.022)))
            tx, ty, dx, r = s * 0.09, -0.153, 0.0165, (0.0155, 0.021, 0.016)
        else:
            radii = ((0.05, 0.036), (0.037, 0.026), (0.026, 0.03))
            parts.append(((s * 0.084, 0.168, 0.295), (0.042, 0.064, 0.075)))
            parts.append(((s * 0.092, 0.172, 0.022), (0.033, 0.04, 0.021)))
            tx, ty, dx, r = s * 0.092, 0.143, 0.0155, (0.015, 0.02, 0.016)
        for i, (ra, rb) in enumerate(radii):
            parts.append(("cap", tuple(j[i]), tuple(j[i + 1]), ra, rb))
        for k in (-1, 1):
            parts.append(((tx + k * dx, ty, 0.017), r))
body = blob(parts, voxel=0.0045, sm=5)
decimate(body, 7200)


def outside(p):
    """1 on the barrel of the body, more the further off it (down the legs, up the neck)."""
    return min(math.sqrt(sum(((p[i] - c[i]) / r[i]) ** 2 for i in range(3))) for c, r in BARREL)


def dark(c, k):
    return (c[0] * k, c[1] * k, c[2] * k)


def face_col(p, n):
    h = Ti @ (p - H)
    v = mnoise.noise(p * 45) * 0.5 + mnoise.noise(p * 130) * 0.5
    c = mix(FACE, MUZ, step(-0.085, -0.125, h.y))
    for s in (-1, 1):
        c = mix(c, (0.6, 0.6, 0.65), 0.5 * step(0.03, 0.014, (h - V(s * 0.043, -0.05, 0.014)).length))
    c = mix(c, (0.68, 0.64, 0.62), step(0.013, 0.005, abs(h.x)) * step(-0.02, -0.07, h.y) * step(-0.03, 0.0, h.z) * 0.65)
    c = mix(c, (0.15, 0.1, 0.11), step(0.018, 0.008, (h - V(0, -0.14, -0.033)).length))
    # the bare rim round each eye has no hair over it to catch the light
    bare = step(0.0245, 0.0215, min((p - ec).length for ec, _, _ in EYES))
    return dark(mix(c, dark(c, 0.7), max(0, v)), 0.95 + 0.2 * bare)


def fleece_col(p, n):
    v = mnoise.noise(p * 16) * 0.6 + mnoise.noise(p * 55) * 0.4
    c = mix(WOOL, ROSE, step(0.36, 0.47, p.z + v * 0.03) * 0.95)
    c = mix(c, ASH, step(0.34, 0.215, p.z + v * 0.03) * 0.9)
    return mix(c, (c[0] * 0.78, c[1] * 0.75, c[2] * 0.72), max(0, -v) * 1.2)


def leg_col(p, n):
    v = mnoise.noise(p * 60) * 0.5 + mnoise.noise(p * 170) * 0.4
    c = mix(FACE, (0.5, 0.47, 0.48), step(0.09, 0.05, p.z))
    c = mix(c, HOOF, step(0.018, 0.008, p.z))
    return mix(c, dark(c, 0.7), max(0, v))


def is_head(p):
    h = Ti @ (p - H)
    return h.length < 0.125 and h.y < 0.055 and h.z > -0.075


def fleeced(p):
    """How much of this bit of skin grows fleece: all of the barrel and neck, none of the lower legs or the head."""
    legs = step(1.42, 1.1, outside(p)) if p.z < 0.33 else 1.0
    h = Ti @ (p - H)
    throat = step(0.02, 0.09, h.y - max(0.0, h.z) * 0.2) if p.y < -0.17 else 1.0
    return legs * throat


def body_col(p, n):
    return dark(mix(leg_col(p, n), fleece_col(p, n), step(0.05, 0.55, fleeced(p) + mnoise.noise(p * 40) * 0.12)), 0.92)


def body_wool(p, n):
    k = fleeced(p)
    thick = 0.05 * k * (1 - 0.35 * step(0.27, 0.2, p.z)) * (1 - 0.65 * step(-0.04, -0.24, p.y) * step(0.28, 0.44, p.z))
    ribs = step(-0.13, -0.09, p.y) * step(0.24, 0.2, p.y) * step(0.26, 0.3, p.z)
    return (thick, 0.0, k * (0.35 + 0.65 * ribs))


def body_len(p, n):
    if p.z < 0.016:
        return 0.0
    return 0.0065 + 0.009 * step(0.14, 0.24, p.z) * (1 - fleeced(p))


def paint_wool(o, fn):
    me = o.data
    ns = [v.normal.copy() for v in me.vertices]
    vals = []
    for v, n in zip(me.vertices, ns):
        vals += fn(v.co, n)
    if "_wool" in me.attributes:
        me.attributes.remove(me.attributes["_wool"])
    me.attributes.new("_wool", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", vals)


tip = T(0, -0.14, -0.035)


def head_len(p, n):
    d = (p - tip).length
    near = min((p - ec).length for ec, _, _ in EYES)
    if near < 0.0218 or d < 0.02:
        return 0.0
    base = 0.0035 + 0.0085 * step(0.04, 0.14, d)
    return min(base, 0.002 + 0.25 * max(0.0, near - 0.0218))


paint(head, FUR, face_col, head_len, lambda p, n: (p - T(0, -0.16, -0.035)))
paint_wool(head, lambda p, n: (0.0, 0.0, 0.0))
paint(body, FUR, body_col, body_len, lambda p, n: V(0, 1, -0.5) if p.z > 0.24 else V(0, 0.1, -1))
paint_wool(body, body_wool)

# ---- forelock of long wool over the brow
lock = blob([(T(0, 0.012, 0.06), (0.045, 0.05, 0.022)), (T(0, -0.02, 0.055), (0.028, 0.024, 0.016)),
             (T(0.022, 0.03, 0.066), (0.024, 0.026, 0.018)), (T(-0.02, 0.026, 0.068), (0.024, 0.026, 0.018))],
            voxel=0.004, sm=4, name="lock")
decimate(lock, 700)
paint(lock, FUR, lambda p, n: dark(fleece_col(V(p.x, -0.27, 0.5), n), 0.95), lambda p, n: 0.02, lambda p, n: V(0, 0.2, -0.3))
paint_wool(lock, lambda p, n: (0.0, 1.0, 0.0))

# ---- plume of a tail
TAIL = [V(0, 0.262, 0.385), V(0, 0.33, 0.425), V(0.0, 0.37, 0.485), V(0.0, 0.355, 0.56)]
brush = tube(TAIL, [0.036, 0.031, 0.026, 0.011], seg=14, n=5)
tail_path = catmull(TAIL, [0] * 4, 16)[0]
kdp = KDTree(len(tail_path))
for i, q in enumerate(tail_path):
    kdp.insert(q, i)
kdp.balance()


def tail_flow(p, n):
    i = kdp.find(p)[1]
    return (tail_path[min(i + 1, len(tail_path) - 1)] - tail_path[max(i - 1, 0)]).normalized()


def tail_col(p, n):
    c = fleece_col(V(p.x, p.y, 0.40 + 0.7 * max(0, p.z - 0.41)), n)
    return dark(mix(c, WOOL, 0.55 * step(0.2, 0.9, -n.y + 0.5 * abs(n.x))), 0.97)


paint(brush, FUR, tail_col, lambda p, n: 0.03 + 0.024 * step(0.0, 0.06, (p - TAIL[0]).length) * step(0.0, 0.05, (p - TAIL[-1]).length), tail_flow)
paint_wool(brush, lambda p, n: (0.0, 0.7, 0.0))

rigid = []  # (object, bone)


# ---- ears: long, soft and hanging, pink inside
def make_ear(s):
    base, end = T(s * 0.062, 0.022, 0.004), T(s * 0.158, 0.085, -0.085)
    front = (YAW @ V(-s * 0.15, -1, 0.12)).normalized()
    d = end - base
    side = d.cross(front).normalized()
    front = side.cross(d).normalized()
    if front.dot(YAW @ V(0, -1, 0)) < 0:
        front = -front

    def width(u):
        return 0.031 * (math.sin(math.pi * min(1, 0.2 + u * 0.8)) ** 0.85) + 0.0006

    def pt(u, v, off=0.0):
        w = width(u)
        if off < 0:
            off -= 0.008 * max(0.0, 1 - v * v) * math.sin(math.pi * min(1.0, 0.1 + u * 0.9))
        return base + d * u + side * (v * w) + front * ((v * v - 0.45) * w * 0.9 + off + 0.028 * u * u) + V(0, 0, -0.016 * u * u)

    out = []
    dhat = d.normalized()
    for offset, inner in ((-0.002, False), (0.0018, True)):
        bm = bmesh.new()
        R, S = 14, 8
        g = [[bm.verts.new(pt(i / R, j / S * 2 - 1, offset)) for j in range(S + 1)] for i in range(R + 1)]
        for i in range(R):
            for j in range(S):
                bm.faces.new((g[i][j], g[i][j + 1], g[i + 1][j + 1], g[i + 1][j]))
        me = bpy.data.meshes.new("ear")
        bm.to_mesh(me)
        bm.free()
        me.update()
        if sum((p.normal for p in me.polygons), Vector()).dot(front if inner else -front) < 0:
            me.flip_normals()
        o = link(me)
        smooth_shade(o)
        uv = [(i / R, j / S * 2 - 1) for i in range(R + 1) for j in range(S + 1)]
        lookup = {tuple(round(x, 6) for x in o.data.vertices[k].co): uv[k] for k in range(len(uv))}
        key = lambda p, lookup=lookup: lookup[tuple(round(x, 6) for x in p)]

        def col(p, n, key=key, inner=inner):
            u, v = key(p)
            back = mix(face_col(T(s * 0.05, 0.02, 0.03), n), (0.31, 0.33, 0.42), 0.4 * u)
            if not inner:
                return back
            vein = max(0, 1 - abs(mnoise.noise(Vector((v * 3, u * 2.4, s * 2)))) * 7) * 0.3
            c = mix((0.56, 0.38, 0.38), (0.32, 0.2, 0.24), vein + step(0.55, 0.0, u) * 0.6)
            return mix(c, back, step(0.62, 0.92, abs(v)))

        def ln(p, n, key=key, inner=inner):
            u, v = key(p)
            return 0.013 if not inner else 0.012 * step(0.5, 0.85, abs(v))

        paint(o, FUR, col, ln, lambda p, n: dhat)
        out.append((o, [u for u, v in uv]))
    edge = [pt(i / 14, -1) for i in range(15)] + [pt(1 - i / 14, 1) for i in range(15)]
    rim = tube(edge, [0.0028] * len(edge), seg=6, n=1)
    paint(rim, FUR, lambda p, n: face_col(T(s * 0.05, 0.02, 0.03), n), lambda p, n: 0.012, lambda p, n: dhat)
    out.append((rim, [min(1.0, (v.co - base).length / d.length) for v in rim.data.vertices]))
    for o, _ in out:
        paint_wool(o, lambda p, n: (0.0, 0.0, 0.0))
    return out, base, base + d * 0.5, end


EARS = {s: make_ear(s) for s in (-1, 1)}


# ---- horns: a full spiral with growth ridges, dark amber at the root and teal at the tip
def make_horn(s):
    C = T(s * 0.108, 0.052, 0.03)
    ctl = []
    for k in range(25):
        u = k / 24
        a = math.radians(105 + 430 * u)
        R = 0.078 * (1 - 0.55 * u)
        q = C + V(s * 0.085 * u ** 1.3, math.cos(a) * R, math.sin(a) * R)
        ctl.append(q.lerp(T(s * 0.038, 0.015, 0.055), 1 - step(0.0, 0.14, u)))
    path = catmull(ctl, [0] * 25, 8)[0]
    ridges, per, seg = 24, 4, 18
    pts, rad, shade = [], [], []
    for i in range(ridges * per + 1):
        u = i / (ridges * per)
        f = u * (len(path) - 1)
        k = min(len(path) - 2, int(f))
        pts.append(path[k].lerp(path[k + 1], f - k))
        q = i % per
        swell = (0.86, 0.985, 1.03, 0.98)[q]
        rad.append(0.031 * (1 - 0.86 * u) * (1 - (1 - swell) * (1 - 0.3 * u)))
        shade.append((0.35, 0.85, 1.0, 0.85)[q])
    o = tube(pts, rad, seg=seg, n=1)
    n = len(pts)

    def col(i):
        u, r = i / (n - 1), shade[i]
        c = mix((0.34, 0.25, 0.19), (0.68, 0.54, 0.38), step(0.0, 0.62, u))
        c = mix(c, (0.52, 0.45, 0.52), step(0.5, 0.66, u) * 0.7)
        c = mix(c, (0.14, 0.52, 0.50), step(0.68, 0.84, u))
        return mix(dark(c, 0.5), c, r)

    ring = {}
    for i, v in enumerate(o.data.vertices):
        ring[tuple(round(x, 6) for x in v.co)] = min(n - 1, i // seg)
    paint(o, HORN, lambda p, nn: dark(col(ring[tuple(round(x, 6) for x in p)]), 0.9 + 0.25 * mnoise.noise(p * 90)))
    rigid.append((o, "head"))


for s in (-1, 1):
    make_horn(s)

# ---- feelers: a dark stalk with a feathered vane, like a moth's
FEELS = {}
for s in (-1, 1):
    base, mid, end = T(s * 0.022, -0.02, 0.066), T(s * 0.055, -0.06, 0.165), T(s * 0.13, -0.035, 0.2)
    at = lambda u: base * (1 - u) ** 2 + mid * 2 * u * (1 - u) + end * u * u
    way = lambda u: ((mid - base) * (1 - u) + (end - mid) * u).normalized()
    stalk = tube([at(i / 10) for i in range(11)], [0.0036 - 0.0028 * i / 10 for i in range(11)], seg=6, n=1)
    paint(stalk, FEEL, lambda p, n: (0.2, 0.16, 0.19))
    bm = bmesh.new()
    N = 34
    for i in range(N):
        u = 0.16 + 0.82 * i / (N - 1)
        q, t = at(u), way(u)
        across = t.cross(V(0, -1, 0.3)).normalized()
        ln = 0.046 * math.sin(math.pi * min(1, u * 0.9 + 0.05)) + 0.005
        for k in (-1, 1):
            a, b = q - t * 0.0016, q + t * 0.0016
            m = q + (across * k * 0.7 + t * 0.5) * ln * 0.5
            e = q + (across * k * 0.62 + t * 0.82) * ln
            v = [bm.verts.new(x) for x in (a, b, m + t * 0.0013, m - t * 0.0013, e)]
            bm.faces.new((v[0], v[1], v[2], v[3]))
            bm.faces.new((v[3], v[2], v[4]))
    me = bpy.data.meshes.new("vane")
    bm.to_mesh(me)
    bm.free()
    vane = link(me)
    paint(vane, FEEL, lambda p, n: mix((0.62, 0.42, 0.44), (0.86, 0.76, 0.74), step(0.0, 0.03, min((p - at(k / 12)).length for k in range(13)))))
    feeler = join([stalk, vane], "feeler")
    FEELS[s] = (feeler, base, at(0.5), end, at)

# ---- eyes: big, dark honey and round-pupilled, with long lashes
for ec, look, s in EYES:
    gaze = look.lerp(V(0, -1, 0.0), 0.55).normalized()
    c, r = ec - look * 0.0022, 0.0192
    skin = dark(face_col(ec + V(0, -0.02, 0.012), V(0, -1, 0)), 0.9)
    rigid += make_eye(c, r, look, gaze, s, ((0.44, 0.21, 0.05), (0.72, 0.42, 0.10), (0.95, 0.66, 0.22)), skin, EYE, GLINT, SKIN,
                      pupil=25, rim=53, wide=50, high=40, low=31)
    l, right, up = frame(look)
    for i in range(13):
        az = math.radians(-42 + i * 84 / 12)
        el = math.radians(35 * max(0.15, 1 - (math.degrees(az) / 52) ** 2) ** 0.5)
        d0 = right * math.sin(az) * math.cos(el) + up * math.sin(el) + l * math.cos(az) * math.cos(el)
        e = c + d0 * r * 1.09
        lash = tube([e, e + d0 * 0.0045 + up * 0.0012, e + d0 * 0.0085 + up * 0.0008], [0.0006, 0.0004, 0.0001], seg=3, n=1)
        paint(lash, WET, lambda p, n: (0.07, 0.05, 0.06))
        rigid.append((lash, f"lid{s}"))

# ---- nose, mouth, hooves
for s in (-1, 1):
    slit = tube([T(s * 0.01, -0.14, -0.027), T(s * 0.019, -0.1345, -0.031), T(s * 0.022, -0.131, -0.04)], [0.0014, 0.0032, 0.001], seg=6, n=3)
    lip = tube([T(0, -0.141, -0.056), T(s * 0.014, -0.129, -0.06), T(s * 0.029, -0.101, -0.057), T(s * 0.036, -0.082, -0.043)],
               [0.001, 0.0013, 0.001, 0.0004], seg=6, n=3)
    for o in (slit, lip):
        paint(o, WET, lambda p, n: (0.14, 0.1, 0.11))
        rigid.append((o, "head"))
split = tube([T(0, -0.1435, -0.037), T(0, -0.142, -0.056)], [0.0006, 0.001], seg=5, n=1)
paint(split, WET, lambda p, n: (0.08, 0.055, 0.06))
rigid.append((split, "head"))
jaw = blob([("cap", T(0, -0.015, -0.04), T(0, -0.1, -0.064), 0.034, 0.0195)], voxel=0.0028, sm=4, name="jaw")
decimate(jaw, 700)
paint(jaw, FUR, face_col, lambda p, n: 0.004 + 0.006 * step(-0.08, -0.02, (Ti @ (p - H)).y), lambda p, n: V(0, 1, -0.2))
paint_wool(jaw, lambda p, n: (0.0, 0.0, 0.0))
rigid.append((jaw, "jaw"))
for s in (-1, 1):
    for bn, x, y in ((f"paw{s}", s * 0.09, -0.16), (f"foot{s}", s * 0.092, 0.137)):
        for k in (-1, 1):
            hoof = tube([V(x + k * 0.0155, y + 0.006, 0.021), V(x + k * 0.0165, y - 0.011, 0.014), V(x + k * 0.0175, y - 0.019, 0.004)],
                        [0.0105, 0.0078, 0.0022], seg=8, n=3)
            paint(hoof, WET, lambda p, n: (0.14, 0.115, 0.11))
            rigid.append((hoof, bn))

# ------------------------------------------------------------------ armature
LEGS = {(kind, s): g_leg(kind, s) for kind in "fh" for s in (-1, 1)}
NECK = V(0, -0.135, 0.395)
NAPE = T(0, 0.045, -0.02)
SKELETON = [("root", (0, 0, 0), (0, 0, 0.05), None), ("hips", (0, 0.2, 0.35), (0, 0.075, 0.36), "root"),
            ("mid", (0, 0.075, 0.36), (0, -0.035, 0.365), "hips"), ("chest", (0, -0.035, 0.365), NECK, "mid"),
            ("neck", NECK, NAPE, "chest"), ("head", NAPE, T(0, -0.1, -0.02), "neck"),
            ("jaw", T(0, 0.0, -0.035), T(0, -0.1, -0.06), "head")]
for s in (-1, 1):
    _, a, b, c = EARS[s]
    SKELETON += [(f"ear{s}", a, b, "head"), (f"eartip{s}", b, c, f"ear{s}")]
    _, a, b, c, _ = FEELS[s]
    SKELETON += [(f"feel{s}", a, b, "head"), (f"feeltip{s}", b, c, f"feel{s}")]
for ec, look, s in EYES:
    c = ec - look * 0.0022
    SKELETON.append((f"lid{s}", c, c + V(0, -0.02, 0), "head"))
SKELETON += [("tail1", TAIL[0], TAIL[1], "hips"), ("tail2", TAIL[1], TAIL[2], "tail1"), ("tail3", TAIL[2], TAIL[3], "tail2")]
for s in (-1, 1):
    j = LEGS[("f", s)]
    SKELETON += [(f"uarm{s}", j[0], j[1], "chest"), (f"farm{s}", j[1], j[2], f"uarm{s}"), (f"paw{s}", j[2], j[3] + V(0, -0.03, -0.02), "root")]
    j = LEGS[("h", s)]
    SKELETON += [(f"thigh{s}", j[0], j[1], "hips"), (f"shank{s}", j[1], j[2], f"thigh{s}"), (f"foot{s}", j[2], j[3] + V(0, -0.03, -0.02), "root")]
rig = make_rig("puffram_rig", SKELETON)

join([body, head], "puffram_body")
heat_weights(body, rig, ["hips", "mid", "chest", "neck", "head"] + [f"{b}{s}" for b in ("uarm", "farm", "paw", "thigh", "shank", "foot") for s in (-1, 1)])
rigid.append((lock, "head"))
for o, bn in rigid:
    group(o, bn).add([v.index for v in o.data.vertices], 1.0, "REPLACE")
for s in (-1, 1):
    for o, us in EARS[s][0]:
        for v, u in zip(o.data.vertices, us):
            t = step(0.35, 0.65, u)
            root = 1 - step(0.0, 0.16, u)
            group(o, f"ear{s}").add([v.index], (1 - t) * (1 - root * 0.6), "REPLACE")
            group(o, f"eartip{s}").add([v.index], t, "REPLACE")
            group(o, "head").add([v.index], (1 - t) * root * 0.6, "REPLACE")
    o, _, _, _, at = FEELS[s]
    spots = [at(k / 24) for k in range(25)]
    chain_weights(o, [f"feel{s}", f"feeltip{s}"], lambda co: 2 * min(range(25), key=lambda k: (spots[k] - co).length_squared) / 24)
chain_weights(brush, ["tail1", "tail2", "tail3"], lambda co: kdp.find(co)[1] / 16.0)
mesh = finish_mesh([body, brush] + [o for s in (-1, 1) for o, _ in EARS[s][0]] + [FEELS[s][0] for s in (-1, 1)] + [o for o, _ in rigid], rig, "puffram")

# ------------------------------------------------------------------ posing (creature_common.py)
bind(rig, mesh, LEGS, T(0, -0.14, -0.05), [("tail1", TAIL[0], TAIL[1]), ("tail2", TAIL[1], TAIL[2]), ("tail3", TAIL[2], TAIL[3])],
     toe=(0, -0.025, -0.027))
WALK, TROT = 0.6, 1.9  # m/s, as in src/render/puffram.ts


def stand_feet(pose, wide=0.0):
    for s in (-1, 1):
        paw(pose, "f", s, dx=wide)
        paw(pose, "h", s, dx=wide)


def feelers(pose, up=0.0, out=0.0, bob=0.0, lag=0.0):
    """up + lifts and spreads them back, out + lets them fall to the sides."""
    for s in (-1, 1):
        add(pose, f"feel{s}", r=(-up + bob, s * out, 0))
        add(pose, f"feeltip{s}", r=(-up * 0.6 + lag, s * out * 0.9, 0))


def nod_feelers(pose, f, n=30, k=1.0):
    feelers(pose, bob=5 * k * math.sin(TAU * f / n), lag=8 * k * math.sin(TAU * f / n - 1.1))


def chewing(pose, f, k=1.0, period=17):
    """The jaw drops, slides to one side and closes: the way grazers grind."""
    a = TAU * f / period
    add(pose, "jaw", r=(k * (4.5 + 4.5 * math.cos(a)), 0, k * 9 * math.sin(a)))


# ------------------------------------------------------------------ clips
def stand(f, t):
    pose = P()
    breathe(pose, t, 3)
    yaw = curve(f, [(0, 0), (34, 0), (46, 18), (74, 18), (88, -14), (112, -14), (126, 0), (150, 0)])
    add(pose, "neck", r=(0, 0, yaw * 0.5))
    pose["_head"] = (curve(f, [(0, 0), (44, 3), (80, -3), (120, 0)]), yaw * 0.15, yaw)
    add(pose, "root", w=(0.006 * math.sin(TAU * t), 0, 0))
    ears(pose, left=curve(f, [(0, 0), (52, 0), (56, -16), (66, 0)]), right=curve(f, [(0, 0), (92, 0), (96, 18), (108, 0)]))
    tail(pose, side=7 * math.sin(TAU * t * 2), lag=5 * math.sin(TAU * t * 2 - 1.1))
    nod_feelers(pose, f, 50)
    blink(pose, f, 38, 104)
    stand_feet(pose)
    return pose


make("stand", 150, stand)


# chew: head up, grinding away from side to side, half asleep over it
def chew(f, t):
    pose = P()
    breathe(pose, t, 2)
    add(pose, "neck", r=(2, 0, 4 * math.sin(TAU * t)))
    pose["_head"] = (3 + 1.5 * math.sin(TAU * f / 17), 2 * math.sin(TAU * f / 17), 8 * math.sin(TAU * t))
    chewing(pose, f)
    ears(pose, back=3 * math.sin(TAU * f / 17))
    tail(pose, side=5 * math.sin(TAU * t))
    nod_feelers(pose, f, 17, 0.8)
    lids(pose, 0.18)
    blink(pose, f, 40, 88)
    stand_feet(pose)
    return pose


make("chew", 102, chew)


# graze: neck let right down, forelegs a little bent and apart, tearing at the grass and stepping on
def headdown(neck, k=1.0, lower=0.035, face_down=48):
    pose = P()
    add(pose, "root", r=(7 * k, 0, 0), w=(0, 0.012 * k, -lower * k))
    add(pose, "chest", r=(13 * k, 0, 0))
    add(pose, "neck", r=(neck * k, 0, 0))
    pose["_head"] = (face_down * k, 0, 0)
    for s in (-1, 1):
        paw(pose, "f", s, dx=0.012 * k, dy=(-0.03 if s > 0 else 0.03) * k)
        paw(pose, "h", s)
    return pose


GRAZE = reach_nose(headdown, 0.034)
print("RESULT graze neck", round(GRAZE, 1))


def graze(f, t):
    pose = headdown(GRAZE)
    breathe(pose, t, 2, 0.6)
    sweep = math.sin(TAU * t)
    tug = max(0.0, math.sin(TAU * f / 20)) ** 3  # tear, then chew
    add(pose, "chest", r=(0, 0, 7 * sweep))
    add(pose, "neck", r=(-4 * tug, 0, 8 * sweep))
    pose["_head"] = (48 - 12 * tug, 4 * math.sin(TAU * f / 40), 18 * sweep)
    chewing(pose, f, 0.9, 10)
    ears(pose, back=-10 + 4 * tug, left=curve(f, [(0, 0), (30, 0), (34, 16), (42, 0)]))
    tail(pose, side=curve(f, [(0, 0), (70, 0), (76, 22), (82, -18), (88, 14), (96, 0)]))
    nod_feelers(pose, f, 20, 0.9)
    lids(pose, 0.25)
    return pose


make("graze", 120, graze)

DRINK = reach_nose(lambda n: headdown(n, 1.0, 0.012, 40), 0.145)


def drink(f, t):
    pose = headdown(DRINK, 1.0, 0.012, 40)
    lap = math.sin(TAU * f / 15)
    add(pose, "neck", r=(1.5 * lap, 0, 0))
    pose["_head"] = (40 + 2 * lap, 0, 0)
    add(pose, "jaw", r=(5 + 4 * lap, 0, 0))
    ears(pose, back=6 * math.sin(TAU * f / 30))
    tail(pose, side=5 * math.sin(TAU * t))
    nod_feelers(pose, f, 30)
    lids(pose, 0.4)
    return pose


make("drink", 60, drink)


# sniff: leaning forward on its toes to smell you, nose working
def sniff(f, t):
    pose = P()
    q = math.sin(TAU * f / 6)
    add(pose, "root", w=(0, -0.03, -0.004), r=(2, 0, 0))
    add(pose, "neck", r=(12 + 2 * math.sin(TAU * t), 0, 6 * math.sin(TAU * t)))
    pose["_head"] = (-9 + 2.4 * q, 0, 10 * math.sin(TAU * t))
    ears(pose, back=-8)
    feelers(pose, up=-14, bob=4 * math.sin(TAU * f / 15), lag=8 * math.sin(TAU * f / 15 - 1))
    tail(pose, up=4, side=9 * math.sin(TAU * t * 2))
    blink(pose, f, 41)
    stand_feet(pose)
    return pose


make("sniff", 60, sniff)


def step_foot(pose, kind, s, q, duty, front, back, lift, fold):
    if q < duty:
        u = q / duty
        y, z, tilt = front + (back - front) * u, 0.0, curve(u, [(0, -8), (0.2, 0), (0.6, 4), (1, 24)])
    else:
        u = (q - duty) / (1 - duty)
        y = back + (front - back) * smooth(u)
        z = lift * (1 if kind == "f" else 0.7) * math.sin(math.pi * min(1, u * 1.05)) if u < 0.95 else 0.0
        tilt = curve(u, [(0, 24), (0.35, fold if kind == "f" else fold * 0.6), (0.8, 4), (1, -8)])
    paw(pose, kind, s, dy=y, dz=z, tilt=tilt, dx=-0.012)


def gait(phases, duty, reach, lift, drop, bob, pitch, waddle, neck, face_, feel, fold=50, hop=0.0, up=0.0):
    def fn(f, t):
        pose = P()
        a, b = math.sin(TAU * t), math.sin(TAU * 2 * t)
        # a woolly barrel rolling over whichever side carries it
        add(pose, "root", w=(0.004 * waddle * a, 0, -drop + bob * math.cos(TAU * 2 * t + hop)))
        add(pose, "hips", r=(pitch * b, 1.5 * waddle * math.cos(TAU * t), 1.2 * waddle * a))
        add(pose, "mid", r=(0, -0.6 * waddle * math.cos(TAU * t), -1.4 * waddle * a))
        add(pose, "chest", r=(-pitch * b, 0.9 * waddle * math.cos(TAU * t), -0.8 * waddle * a))
        add(pose, "neck", r=(neck, 0, 0.6 * waddle * a))
        pose["_head"] = (face_ + 2.2 * pitch * math.sin(TAU * 2 * t - 0.9), -0.5 * waddle * math.cos(TAU * t), 0)
        for (kind, s), ph in phases.items():
            step_foot(pose, kind, s, (t + ph) % 1, duty, -reach, reach, lift, fold)
        ears(pose, back=6 * math.sin(TAU * 2 * t - 1.0), out=6 * math.sin(TAU * 2 * t - 1.6), tip=9 * math.sin(TAU * 2 * t - 2.0))
        tail(pose, up=up + 4 * b, side=2.2 * waddle * a, lag=4 * math.sin(TAU * t - 1))
        feelers(pose, bob=feel * math.sin(TAU * 2 * t - 0.8), lag=feel * 1.5 * math.sin(TAU * 2 * t - 1.8))
        return pose

    return fn


# planted feet keep pace with the ground: reach = speed x planted time / 2
FOUR = {("h", 1): 0.0, ("f", 1): 0.75, ("h", -1): 0.5, ("f", -1): 0.25}
PAIRS = {("h", 1): 0.0, ("f", -1): 0.0, ("h", -1): 0.5, ("f", 1): 0.5}
make("walk", 18, gait(FOUR, 0.62, WALK * 0.6 * 0.62 / 2, 0.035, 0.01, 0.004, 1.2, 4.0, 4, 3, 5))
# a bouncing trot: for a moment in each stride all four feet are off the ground
make("trot", 11, gait(PAIRS, 0.36, TROT * 11 / 30 * 0.36 / 2, 0.05, -0.004, 0.022, 2.6, 2.2, -2, 2, 11, fold=62, hop=2.6))
make("strut", 21, gait(FOUR, 0.6, WALK * 0.7 * 0.6 / 2, 0.062, 0.0, 0.006, 1.6, 3.2, -14, -5, 9, fold=66, up=12))


# ---- lying: chest down between its forelegs, hind legs folded under, as it goes down and gets up: rear first
def couched(front, rear, drop=(0.0, 0.0)):
    pose = P()
    df, dh = drop[0] * front, drop[1] * rear
    tip_ = math.asin((df - dh) / 0.27)
    add(pose, "root", r=(math.degrees(tip_), 0, 0), w=(0, 0.02 * front, -(df - 0.1 * math.sin(tip_)) + 0))
    add(pose, "hips", r=(0, 7 * rear, 0))
    add(pose, "mid", r=(0, -4 * rear, 0))
    paw(pose, "f", 1, dy=-0.145 * front, dz=0.014 * front, tilt=-22 * front)
    paw(pose, "f", -1, dy=-0.12 * front, dz=0.014 * front, tilt=-22 * front, yaw=12 * front, dx=0.004 * front)
    for s in (-1, 1):
        paw(pose, "h", s, dy=(-0.105 if s > 0 else -0.08) * rear, dx=0.035 * rear, dz=0.014 * rear, tilt=-55 * rear, yaw=14 * rear)
    pose["_haunch"] = smooth(rear * 1.6)
    return pose


DOWN = rest_on(lambda d: couched(1, 1, (d, d)), TORSO, 0.022)
print("RESULT lie drop", round(DOWN, 3))
# at the halfway points one end is down on bent legs and the other still stands
BOTH = (DOWN, DOWN)


def lie(f, t):
    pose = couched(1, 1, BOTH)
    breathe(pose, t, 3, 0.8)
    yaw = curve(f, [(0, 0), (50, 0), (64, 20), (100, 20), (116, 0)])
    add(pose, "neck", r=(-4, 0, yaw * 0.5))
    pose["_head"] = (2 + math.sin(TAU * f / 18), 2 * math.sin(TAU * f / 18), yaw)
    chewing(pose, f, 0.9, 18)
    ears(pose, back=3, right=curve(f, [(0, 0), (74, 0), (78, 16), (88, 0)]))
    tail(pose, up=-16, side=5 * math.sin(TAU * t))
    nod_feelers(pose, f, 36, 0.8)
    lids(pose, 0.2)
    blink(pose, f, 30, 110)
    return pose


make("lie", 144, lie)


# sleep: chin on the straw between its forelegs, feelers fallen to the sides, now and then an ear or a nose twitching
def dozing(neck, k=1.0):
    pose = couched(1, 1, BOTH)
    add(pose, "chest", r=(5 * k, 0, 0))
    add(pose, "neck", r=(neck * k, 0, 6 * k))
    pose["_head"] = (7 * k, 5 * k, 12 * k)
    return pose


CHIN = reach_nose(dozing, 0.036)


def asleep(pose, k=1.0):
    feelers(pose, up=16 * k, out=38 * k)
    ears(pose, back=6 * k)
    tail(pose, up=-62 * k, curl=-14 * k, side=16 * k)
    lids(pose, k)


def sleep(f, t):
    pose = dozing(CHIN)
    breathe(pose, t, 2, 1.7)
    asleep(pose)
    pose["_head"] = (7 + 0.8 * math.sin(TAU * t * 2), 5, 12)
    ears(pose, left=curve(f, [(0, 0), (80, 0), (84, 14), (90, 0), (94, 10), (102, 0)]))
    return pose


make("sleep", 150, sleep)


def settle(f, front, rear, pitch, look_):
    pose = couched(front, rear, BOTH)
    add(pose, "neck", r=(pitch, 0, 0))
    pose["_head"] = (look_, 0, 0)
    tail(pose, up=-16 * rear)
    feelers(pose, bob=9 * math.sin(TAU * f / 16), lag=12 * math.sin(TAU * f / 16 - 1))
    ears(pose, back=5 * math.sin(TAU * f / 14))
    return pose


# at most a third of the way out of step, so it never stands on its nose
make("down", 54, lambda f, t: settle(f, curve(f, [(0, 0), (6, 0), (34, 1)]), curve(f, [(0, 0), (12, 0), (42, 1.05), (50, 1)]),
                                     curve(f, [(0, 0), (16, -4), (54, -4)]), curve(f, [(0, 0), (16, 16), (40, 8), (54, 2)])), loop=False)
make("rise", 48, lambda f, t: settle(f, curve(f, [(0, 1), (10, 1), (40, 0)]), curve(f, [(0, 1), (2, 1), (30, 0)]),
                                     curve(f, [(0, -4), (18, -8), (44, 0)]), curve(f, [(0, 2), (16, 12), (46, 0)])), loop=False)


# shake: from the head back to the tail, every curl flying
def shake(f, t):
    pose = P()
    k = curve(f, [(0, 0), (4, 1), (28, 0.85), (45, 0)])
    q = lambda lag: math.sin(TAU * f / 7 - lag) * k
    add(pose, "root", w=(0, 0, -0.012 * k))
    add(pose, "hips", r=(0, -9 * q(2.6), 5 * q(2.6)))
    add(pose, "mid", r=(0, 7 * q(1.8), 0))
    add(pose, "chest", r=(0, 11 * q(1.2), 0))
    add(pose, "neck", r=(9 * k, 8 * q(0.5), 0))
    pose["_head"] = (12 * k, 24 * q(0), 8 * q(0.4))
    for s in (-1, 1):
        add(pose, f"ear{s}", r=(0, 34 * q(1.6), 0))
        add(pose, f"eartip{s}", r=(0, 30 * q(2.4), 0))
        add(pose, f"feel{s}", r=(0, 16 * q(1.2), 0))
        add(pose, f"feeltip{s}", r=(0, 26 * q(2.2), 0))
    tail(pose, side=24 * q(3.4), lag=12 * q(4.2))
    if 3 <= f <= 34:
        lids(pose, 0.95)
    stand_feet(pose, 0.014 * min(1, k * 2))
    return pose


make("shake", 45, shake, loop=False)


# sneeze: a slow breath in, eyes closing, then a sneeze that rocks it back on its feet
def sneeze(f, t):
    pose = P()
    up = curve(f, [(0, 0), (8, 0.35), (12, 0.3), (24, 1), (27, 1), (30, 0)])
    out = curve(f, [(0, 0), (27, 0), (30, 1), (34, 0.9), (52, 0)])
    add(pose, "root", w=(0, 0.02 * up - 0.03 * out, -0.012 * out), r=(-2 * up + 3 * out, 0, 0))
    add(pose, "neck", r=(-12 * up + 26 * out, 0, 0))
    pose["_head"] = (-14 * up + 24 * out, 0, 0)
    mouth(pose, 0.35 * up + 0.5 * out)
    lids(pose, min(1, 0.8 * up + 1.2 * out))
    ears(pose, back=14 * up - 22 * out, out=16 * out)
    feelers(pose, up=16 * up - 34 * out, out=10 * out)
    tail(pose, up=10 * out)
    stand_feet(pose)
    return pose


make("sneeze", 60, sneeze, loop=False)


# rub: one horn worked up and down against the post in front of its left shoulder
def rub(f, t):
    pose = P()
    w = curve(f, [(0, 0), (14, 1), (106, 1), (120, 0)])
    q = math.sin(TAU * f / 23)
    add(pose, "root", w=(0.014 * w, -0.012 * w + 0.008 * q * w, -0.008 * w))
    add(pose, "chest", r=(0, 4 * w, 5 * w))
    add(pose, "neck", r=((9 + 7 * q) * w, 6 * w, 14 * w))
    pose["_head"] = ((12 + 13 * q) * w, (24 + 4 * q) * w, 16 * w)
    ears(pose, back=8 * w * q)
    tail(pose, side=10 * math.sin(TAU * f / 23 - 0.6) * w)
    feelers(pose, bob=8 * q * w, lag=12 * w * math.sin(TAU * f / 23 - 1))
    lids(pose, 0.75 * w)
    stand_feet(pose, 0.01 * w)
    return pose


make("rub", 120, rub, loop=False)

# roll: down on its side in the dust and over onto its back, feet paddling, then back the same way
MIDDLE = V(0, 0.05, 0.35)


def rolling(f, drop=0.0):
    fold = curve(f, [(0, 0), (4, 0), (30, 1), (128, 1), (156, 0)])
    roll = curve(f, [(0, 0), (22, 0), (50, 88), (62, 150), (100, 158), (112, 88), (140, 0)])
    back = step(60, 140, roll)
    wig = math.sin(TAU * f / 19) * back
    pose = P()
    turn = roll + 14 * wig
    R = qarm((0, turn, 0))
    add(pose, "root", r=(0, turn, 0), w=tuple(MIDDLE - V(0, 0, drop) - R @ MIDDLE))
    pose["_rolled"] = True
    add(pose, "hips", r=(0, -8 * wig, 6 * wig))
    add(pose, "chest", r=(0, 8 * wig, -6 * wig))
    on = step(20, 70, roll)
    for s in (-1, 1):
        kick = math.sin(TAU * f / 15 + (0 if s > 0 else 2.2)) * on
        pose.setdefault("_feet", {})[("f", s)] = (TOE[("f", s)] + V(s * 0.0, (-0.03 + 0.035 * kick) * fold, (0.085 + 0.018 * kick) * fold), (40 + 16 * kick) * fold, 0)
        pose["_feet"][("h", s)] = (TOE[("h", s)] + V(s * 0.012, (-0.045 - 0.035 * kick) * fold, (0.075 + 0.016 * kick) * fold), (8 + 12 * kick) * fold, 0)
    # the horns keep its head off the ground, and it turns to look where it is going
    add(pose, "neck", r=(-6 * on, -0.22 * roll, 0))
    pose["_head"] = (-4 * on + 6 * wig, 0.42 * roll + 5 * wig, 14 * on)
    return pose, on


HARD = {"hips", "mid", "chest", "paw1", "paw-1", "foot1", "foot-1"}
FALL = [(f, rest_on(lambda d: rolling(f, d)[0], HARD, 0.0 if f in (0, 156) else 0.004, 1)) for f in range(0, 157, 4)]


def fall(f):
    for (a, va), (b, vb) in zip(FALL, FALL[1:]):
        if f <= b:
            return va + (vb - va) * (f - a) / (b - a)
    return 0.0


def roll(f, t):
    pose, on = rolling(f, fall(f))
    ears(pose, back=8 * on, out=20 * math.sin(TAU * f / 19) * on)
    feelers(pose, up=20 * on, bob=9 * math.sin(TAU * f / 19) * on)
    tail(pose, up=-20 * on, side=20 * math.sin(TAU * f / 15) * on)
    if 40 <= f <= 118:
        lids(pose, 0.7)
    mouth(pose, 0.3 * on)
    return pose


make("roll", 156, roll, loop=False)


# bump: two of them rock back and knock heads, softly
def bump(f, t):
    pose = P()
    back = curve(f, [(0, 0), (14, 1), (17, 1), (22, 0)])
    hit = curve(f, [(0, 0), (17, 0), (22, 1), (26, 0.7), (42, 0.8), (56, 0)])
    add(pose, "root", w=(0, 0.035 * back - 0.05 * hit, -0.012 * back - 0.006 * hit), r=(-2 * back + 2 * hit, 0, 0))
    add(pose, "neck", r=(-8 * back + 16 * hit, 0, 0))
    pose["_head"] = (-4 * back + 34 * hit, 5 * hit * math.sin(TAU * f / 18), 0)
    ears(pose, back=10 * back - 14 * hit)
    feelers(pose, up=20 * hit)
    tail(pose, up=14 * back, side=12 * hit * math.sin(TAU * f / 12))
    lids(pose, 0.8 * hit)
    for s in (-1, 1):
        paw(pose, "f", s, dz=0.0)
        paw(pose, "h", s, tilt=14 * hit)
    return pose


make("bump", 56, bump, loop=False)


# puff: a fright: all four feet jump apart, head pulled in, and it stands there twice the size; then lets it out in a huff
def puff(f, t):
    pose = P()
    jump = math.sin(math.pi * f / 9) if f < 9 else 0.0
    k = curve(f, [(0, 0), (6, 1), (56, 1), (74, 0)])
    huff = curve(f, [(0, 0), (56, 0), (62, 1), (68, 0.8), (90, 0)])
    shiver = math.sin(TAU * f / 3.0) * (0.6 if 9 <= f < 50 else 0)
    add(pose, "root", w=(0.0012 * shiver, 0, 0.05 * jump - 0.022 * k * (1 - jump)))
    add(pose, "neck", r=(-15 * k + 16 * huff, 0, shiver * 0.6))
    pose["_head"] = (4 * k + 16 * huff, 0, shiver)
    ears(pose, out=-26 * k + 10 * huff)
    feelers(pose, up=22 * k - 20 * huff, bob=3 * shiver)
    tail(pose, up=16 * k)
    mouth(pose, 0.55 * huff)
    lids(pose, 0.7 * huff)
    if 24 <= f < 29:
        lids(pose, (0.7, 1, 1, 0.6, 0.25)[f - 24])
    for s in (-1, 1):
        for kind in "fh":
            paw(pose, kind, s, dx=0.03 * k, dy=(-0.02 if kind == "f" else 0.02) * k, dz=0.05 * jump)
    return pose


make("puff", 90, puff, loop=False)


# lean: into your hand, all its weight on that side, eyes closing
def leaning(pose, f, k=1.0, n=60):
    a = math.sin(TAU * f / n)
    add(pose, "root", w=((0.02 + 0.006 * a) * k, 0, -0.008 * k), r=(0, (5 + 1.5 * a) * k, 0))
    add(pose, "neck", r=(-3 * k, 4 * k, 8 * k))


def lean(f, t):
    pose = P()
    breathe(pose, t, 1)
    leaning(pose, f)
    a = math.sin(TAU * t)
    pose["_head"] = (-10 + 4 * a, 14 + 4 * a, 16)
    ears(pose, back=6, out=5 * a)
    feelers(pose, up=6, out=8, bob=4 * a)
    tail(pose, side=9 * math.sin(TAU * t * 2))
    lids(pose, 0.92)
    stand_feet(pose)
    return pose


make("lean", 60, lean)


# drum: that is the spot. Back hollowed, lip stretched, and one hind foot going by itself
def drum(f, t):
    pose = P()
    beat = max(0.0, math.sin(TAU * f / 5))
    a = math.sin(TAU * t)
    add(pose, "root", w=(-0.014, 0, -0.01))
    add(pose, "hips", r=(-3, -4, 0))
    add(pose, "mid", r=(4, 0, 0))
    add(pose, "neck", r=(-12, 0, 8 * a))
    pose["_head"] = (-20 + 3 * math.sin(TAU * f / 10), 8 * a, 10 * a)
    add(pose, "jaw", r=(4 + 3 * math.sin(TAU * f / 10), 0, 6 * math.sin(TAU * f / 10)))
    ears(pose, back=8, out=8 * math.sin(TAU * f / 5))
    feelers(pose, up=10, out=6, bob=5 * math.sin(TAU * f / 10))
    tail(pose, up=8, side=16 * math.sin(TAU * f / 10))
    lids(pose, 0.85)
    stand_feet(pose, 0.006)
    paw(pose, "h", 1, dy=-0.012 - 0.02 * beat, dz=0.045 * beat, tilt=12 + 16 * beat)
    return pose


make("drum", 60, drum)


# shear: stands as good as gold, turning its head to see what you are up to
def shear(f, t):
    pose = P()
    breathe(pose, t, 2)
    yaw = curve(f, [(0, 0), (20, 0), (36, 38), (62, 38), (78, 0), (90, 0)])
    add(pose, "root", w=(-0.008 * math.sin(TAU * t), 0, -0.006))
    add(pose, "chest", r=(0, 0, yaw * 0.12))
    add(pose, "neck", r=(6, 0, yaw * 0.55))
    pose["_head"] = (8, yaw * 0.12, yaw)
    chewing(pose, f, 0.6, 18)
    ears(pose, back=4, left=curve(f, [(0, 0), (30, 0), (36, -14), (50, 0)]))
    feelers(pose, up=4, out=5, bob=4 * math.sin(TAU * f / 30))
    tail(pose, side=6 * math.sin(TAU * t * 2))
    lids(pose, 0.35)
    stand_feet(pose, 0.008)
    return pose


make("shear", 90, shear)


# shiver: suddenly bare, it trembles all over, then looks round at itself
def shiver(f, t):
    pose = P()
    k = curve(f, [(0, 0), (4, 1), (22, 0.9), (32, 0)])
    q = lambda lag: math.sin(TAU * f / 4 - lag) * k
    yaw = curve(f, [(0, 0), (30, 0), (46, -46), (68, -46), (84, 0)])
    look_ = -yaw / 46
    add(pose, "root", w=(0.004 * q(0), 0, -0.012 * k))
    add(pose, "hips", r=(0, 2.4 * q(1), 0))
    add(pose, "chest", r=(0, -2.4 * q(0.4), yaw * 0.14))
    add(pose, "neck", r=(-5 * k + 6 * look_, 0, yaw * 0.6))
    pose["_head"] = (6 * k + 10 * look_, 5 * q(0) - 6 * look_, yaw * 1.25)
    ears(pose, out=12 * k + 6 * q(0.8))
    feelers(pose, up=8 * k, bob=8 * q(0.6))
    tail(pose, up=6 * k, side=14 * q(1.6))
    if f < 26:
        lids(pose, 0.55 * min(1, k * 2))
    blink(pose, f, 50, 60)
    stand_feet(pose, -0.008 * k)
    return pose


make("shiver", 90, shiver, loop=False)

export_creature(os.path.join(OUT, "creature_puffram.glb"), rig, mesh)

# ------------------------------------------------------------------ the shearing shed: a plank lean-to open at the front
for o in list(sc.collection.objects):
    bpy.data.objects.remove(o)
WOOD = [(0.46, 0.33, 0.21), (0.55, 0.41, 0.27), (0.39, 0.28, 0.18), (0.5, 0.38, 0.26)]
POST, STRAW = (0.34, 0.24, 0.16), [(0.78, 0.65, 0.38), (0.66, 0.53, 0.3), (0.56, 0.44, 0.24)]
IRON = (0.24, 0.25, 0.27)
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


any_wood = lambda: WOOD[rng.randrange(4)]
W2, FRONT, BACK = 1.3, -0.1, 1.12  # half width, and where the front posts and the back wall stand
roof_z = lambda y: 1.46 - 0.235 * (y + 0.35)
for i in range(15):  # back wall
    h = roof_z(BACK) - 0.05 + rng.uniform(-0.012, 0.012)
    plank(V(-W2 + 0.08 + i * 0.1743, BACK + rng.uniform(-0.004, 0.004), 0.02 + h / 2), (0.168, 0.028, h), any_wood(), (0, rng.uniform(-0.4, 0.4), 0))
for s in (-1, 1):  # side walls, their tops following the roof
    for i in range(7):
        y = FRONT + 0.1 + i * 0.172
        h = roof_z(y) - 0.05
        plank(V(s * (W2 + 0.01), y, 0.02 + h / 2), (0.028, 0.166, h), any_wood())
    for z in (0.3, 0.86):
        plank(V(s * (W2 - 0.03), 0.5, z), (0.04, 1.16, 0.07), POST)
    plank(V(s * W2, FRONT, 0.68), (0.1, 0.1, 1.38), POST, bevel=0.014)
    plank(V(s * (W2 - 0.19), FRONT, 1.2), (0.06, 0.05, 0.46), POST, (0, s * 45, 0))
plank(V(0, FRONT, 1.335), (2 * W2 + 0.18, 0.08, 0.11), POST, bevel=0.014)
for z in (0.32, 0.88):
    plank(V(0, BACK - 0.035, z), (2 * W2 - 0.06, 0.04, 0.07), POST)
tilt = math.degrees(math.atan(0.235))
for i in range(17):  # roof boards, lapped
    x = -W2 - 0.12 + i * 0.1775
    plank(V(x, 0.45, roof_z(0.45) + 0.012 + (0.016 if i % 2 else 0)), (0.19, 1.74 + rng.uniform(-0.05, 0.05), 0.022), any_wood(), (-tilt, 0, 0))
for y in (-0.02, 0.98):
    plank(V(0, y, roof_z(y) + 0.052), (2 * W2 + 0.3, 0.06, 0.03), POST, (-tilt, 0, 0))
# a raised floor of boards, so the bed stays above ground that is not quite level, with a cleat to step up on
DECK = 0.15
for i in range(8):
    plank(V(0, FRONT + 0.075 + i * 0.155, DECK - 0.016), (2 * W2 - 0.03, 0.148, 0.032), any_wood())
plank(V(0, FRONT - 0.012, DECK - 0.09), (2 * W2 - 0.1, 0.035, 0.18), POST)
plank(V(0, FRONT - 0.1, 0.06), (1.5, 0.16, 0.035), any_wood())
for x in (-0.6, 0.6):
    plank(V(x, FRONT - 0.1, 0.02), (0.06, 0.13, 0.05), POST)
# straw, deep and tossed about, spilling over the front edge
bed = ell((0, 0.52, DECK), (1.2, 0.55, 0.045), seg=24)
tinted(bed, (0.62, 0.49, 0.28), pieces)
for i in range(620):
    x, y = rng.uniform(-1.2, 1.2), 0.5 + rng.gauss(0, 0.3)
    if y > 1.08 or y < FRONT - 0.03 or (y < FRONT + 0.1 and rng.random() < 0.4):
        continue
    d, long = rng.uniform(0, TAU), rng.uniform(0.05, 0.1)
    z = DECK + 0.006 + 0.04 * max(0.0, 1 - ((x / 1.2) ** 2 + ((y - 0.52) / 0.55) ** 2)) + rng.uniform(0, 0.02)
    a, b = V(x, y, z), V(math.cos(d) * long, math.sin(d) * long, rng.uniform(-0.01, 0.022))
    tinted(tube([a - b, a + b], [0.0042, 0.0026], seg=3, n=1), STRAW[rng.randrange(3)], pieces)
# the post they rub their horns on, worn pale and wound with rope, and a short run of fence behind it
RUB = V(-1.42, -0.98, 0)
tinted(tube([RUB, RUB + V(0.004, 0, 0.35), RUB + V(-0.004, 0.004, 0.86)], [0.062, 0.054, 0.056], seg=10, n=3), (0.6, 0.47, 0.32), pieces)
rope = [RUB + V(math.cos(a) * 0.064, math.sin(a) * 0.064, 0.36 + 0.022 * a / TAU) for a in (TAU * k / 10 for k in range(91))]
tinted(tube(rope, [0.0105] * len(rope), seg=5, n=1), (0.74, 0.62, 0.42), pieces)
for z in (0.3, 0.62):
    plank(V(-1.42, -0.52, z), (0.035, 0.84, 0.075), any_wood(), (rng.uniform(-1.5, 1.5), 0, 0))
# a water trough hollowed from a log, on two chocks
TR = V(1.02, -0.86, 0)
for x in (-0.2, 0.2):
    plank(TR + V(x, 0, 0.03), (0.07, 0.26, 0.06), POST)
hull = tube([TR + V(-0.36, 0, 0.115), TR + V(0.36, 0, 0.115)], [0.115, 0.115], seg=16, n=2)
bm = bmesh.new()
bm.from_mesh(hull.data)
bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0.165), plane_no=(0, 0, 1), clear_outer=True)
bm.to_mesh(hull.data)
bm.free()
tinted(hull, (0.42, 0.3, 0.2), pieces)
for s in (-1, 1):
    plank(TR + V(0, s * 0.098, 0.163), (0.7, 0.026, 0.02), (0.58, 0.44, 0.29))
    plank(TR + V(s * 0.345, 0, 0.163), (0.03, 0.2, 0.02), (0.58, 0.44, 0.29))
plank(TR + V(0, 0, 0.15), (0.67, 0.176, 0.006), (0.28, 0.46, 0.52), bevel=0.001, rough=0.08)
# a basket for the wool, by the post
BK = V(1.0, 0.12, DECK + 0.01)
for ring in range(7):
    R = 0.13 + 0.035 * ring / 6
    pts = [BK + V(math.cos(a) * R, math.sin(a) * R, 0.015 + ring * 0.028 + 0.004 * math.sin(a * 6 + ring * 3.1)) for a in (TAU * k / 24 for k in range(25))]
    tinted(tube(pts, [0.0165] * 25, seg=6, n=1), ((0.55, 0.41, 0.24), (0.64, 0.5, 0.31))[ring % 2], pieces)


def curls(o, n, tones, r, thick, fine=1):
    """Wool: little loops of yarn-fine locks lying every way over a lump. Returns [(object, colour)]."""
    me = o.data
    me.update()
    out = []
    for _ in range(n):
        f = me.polygons[rng.randrange(len(me.polygons))]
        c, up = f.center, f.normal
        a = up.cross(V(rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized()
        b, q, turn = up.cross(a), rng.uniform(0.7, 1.3) * r, rng.uniform(3.6, 6.4)
        pts = [c + (a * math.cos(w) + b * math.sin(w)) * q * (1 - 0.45 * k / 5) + up * (0.35 * q * math.sin(math.pi * k / 5) + 0.1 * r)
               for k, w in ((k, turn * k / 5) for k in range(6))]
        out.append((tube(pts, [thick * 0.5, thick, thick, thick, thick * 0.8, thick * 0.3], seg=4 if fine == 1 else 3, n=fine), tones[rng.randrange(len(tones))]))
    return out


heap = blob([(BK + V(0, 0, 0.17), (0.125, 0.125, 0.06)), (BK + V(0.03, 0.02, 0.22), (0.07, 0.065, 0.05)), (BK + V(-0.05, -0.03, 0.2), (0.06, 0.06, 0.045))], voxel=0.012, sm=2)
FLEECE = [(0.93, 0.88, 0.82), (0.88, 0.8, 0.75), (0.84, 0.66, 0.67), (0.95, 0.91, 0.86)]
for o, col in curls(heap, 210, FLEECE, 0.02, 0.0075):
    tinted(o, col, pieces, 0.98)
tinted(heap, (0.8, 0.72, 0.68), pieces, 0.98)
# hand shears hung on the left post, and a lamp on the right one
SH = V(-W2 + 0.0, FRONT - 0.062, 0.86)
for s in (-1, 1):
    tinted(tube([SH + V(0, 0, 0.09), SH + V(s * 0.034, 0, 0.05), SH + V(s * 0.012, 0, -0.01), SH + V(s * 0.006, 0, -0.03)], [0.006] * 4, seg=6, n=5), IRON, pieces, 0.4)
    plank(SH + V(s * 0.008, 0, -0.085), (0.02, 0.005, 0.13), (0.62, 0.64, 0.66), (0, s * 3, 0), 0.001, 0.25)
LP = V(W2, FRONT - 0.13, 1.02)
plank(LP + V(0, 0.05, 0.15), (0.018, 0.14, 0.018), IRON, rough=0.5)
tinted(tube([LP + V(0, 0, 0.145), LP + V(0, 0, 0.105)], [0.005, 0.005], seg=6, n=1), IRON, pieces, 0.5)
tinted(tube([LP + V(0, 0, 0.105), LP + V(0, 0, 0.08), LP + V(0, 0, 0.07)], [0.012, 0.052, 0.054], seg=12, n=1), IRON, pieces, 0.5)
tinted(tube([LP + V(0, 0, 0.07), LP + V(0, 0, 0.02), LP + V(0, 0, -0.035)], [0.03, 0.042, 0.03], seg=12, n=3), (1.0, 0.76, 0.42), pieces, 0.3, 1.6)
tinted(tube([LP + V(0, 0, -0.035), LP + V(0, 0, -0.05)], [0.046, 0.046], seg=12, n=1), IRON, pieces, 0.5)
for k in range(4):
    a = TAU * k / 4 + 0.785
    e = V(math.cos(a) * 0.046, math.sin(a) * 0.046, 0)
    tinted(tube([LP + e + V(0, 0, 0.075), LP + e + V(0, 0, -0.045)], [0.0035, 0.0035], seg=5, n=1), IRON, pieces, 0.5)
shed = join(pieces, "shed")
export_plain(os.path.join(OUT, "mach_animal_habitat_4.glb"), shed)
b = [[f(v.co[i] for v in shed.data.vertices) for f in (min, max)] for i in range(3)]
print("RESULT shed bounds", [[round(x, 3) for x in r] for r in b])

# ------------------------------------------------------------------ a fleece's worth of Wool: a soft bundle tied with twine
bpy.data.objects.remove(shed)
pieces = []
YARN = [(0.93, 0.87, 0.81), (0.9, 0.83, 0.77), (0.88, 0.75, 0.73), (0.92, 0.86, 0.8), (0.9, 0.81, 0.77)]
lump = blob([((-0.045, 0, 0.066), (0.058, 0.066, 0.058)), ((0.045, 0.004, 0.066), (0.06, 0.068, 0.06)), ((0, 0, 0.066), (0.05, 0.056, 0.05))], voxel=0.008, sm=2)
for o, col in curls(lump, 430, YARN, 0.0135, 0.0046, 2):
    tinted(o, col, pieces, 0.98)
tinted(lump, (0.86, 0.79, 0.74), pieces, 0.98)
for dx in (-0.004, 0.004):  # twine round the middle, pulled tight, with a knot on top
    ring = [V(dx, math.cos(a) * 0.066, 0.066 + math.sin(a) * 0.062) for a in (TAU * k / 28 for k in range(29))]
    tinted(tube(ring, [0.0032] * 29, seg=5, n=1), (0.62, 0.46, 0.27), pieces)
for s in (-1, 1):
    bow = [V(0, 0, 0.128), V(s * 0.012, -0.016, 0.14), V(s * 0.03, -0.012, 0.142), V(s * 0.016, 0.004, 0.133), V(0, 0, 0.129)]
    tinted(tube(bow, [0.0028] * 5, seg=5, n=4), (0.62, 0.46, 0.27), pieces)
export_plain(os.path.join(OUT, "item_wool.glb"), join(pieces, "wool"))
