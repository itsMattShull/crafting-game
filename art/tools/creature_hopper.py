"""Dune hopper: a small long-eared desert hopper for the Animal Habitat (rigged, skinned, 5 clips).

Run: /tmp/bpyenv/bin/python creature_hopper.py [--preview]
Blender Z-up, the hopper faces -Y (glTF +Z), origin on the ground between its feet. Sizes in metres.
Clips: sit, graze, look, hop (in place: the game moves it), sleep.
"""
import bpy, bmesh, math, os, sys, random
from mathutils import Vector, Matrix, Euler

ROOT = os.path.expanduser("~/Projects/regrowth-game/art")
if not os.path.isdir(ROOT):
    ROOT = "/tmp/art"
PREVIEW = "--preview" in sys.argv
PROBE = "--probe" in sys.argv
FPS = 30

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.fps = FPS

# ---------------------------------------------------------------- body (overlapping shapes -> voxel remesh -> one smooth mesh)
PARTS = []


def ell(c, r, rot=(0, 0, 0), seg=20):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, radius=1, location=c)
    o = bpy.context.active_object
    o.scale = r
    o.rotation_euler = rot
    PARTS.append(o)
    return o


def capsule(a, b, ra, rb, n=6):
    a, b = Vector(a), Vector(b)
    for i in range(n + 1):
        u = i / n
        r = ra + (rb - ra) * u
        ell(a.lerp(b, u), (r, r, r), seg=12)


# body: an egg, fuller at the haunch
ell((0, 0.035, 0.1), (0.064, 0.098, 0.07), rot=(math.radians(8), 0, 0))
ell((0, 0.06, 0.088), (0.068, 0.06, 0.066))
ell((0, -0.04, 0.12), (0.05, 0.05, 0.052), rot=(math.radians(-25), 0, 0))
# head close on the chest, big and round; cheeks and a short muzzle
ell((0, -0.085, 0.168), (0.047, 0.05, 0.044))
for sx in (-1, 1):
    ell((sx * 0.02, -0.103, 0.157), (0.025, 0.028, 0.024))
ell((0, -0.123, 0.157), (0.022, 0.026, 0.02), rot=(math.radians(10), 0, 0))
for sx in (-1, 1):
    # hind leg: thigh on the side of the haunch, heel, long flat foot
    ell((sx * 0.05, 0.062, 0.074), (0.026, 0.05, 0.046), rot=(math.radians(-20), 0, 0))
    capsule((sx * 0.05, 0.075, 0.045), (sx * 0.048, 0.06, 0.016), 0.018, 0.014, 3)
    ell((sx * 0.047, 0.012, 0.011), (0.017, 0.055, 0.011))
    # forelegs
    capsule((sx * 0.024, -0.05, 0.095), (sx * 0.025, -0.064, 0.012), 0.013, 0.009, 6)
    ell((sx * 0.025, -0.07, 0.007), (0.01, 0.015, 0.007))
# tail: long, thin, curving up, with a tufted tip
NT = 48
pts = [(0, 0.12 + u * 0.24, 0.078 + 0.02 * u + 0.055 * u * u) for u in [i / NT for i in range(NT + 1)]]
for i, pt in enumerate(pts):
    r = 0.012 - 0.0055 * i / NT
    ell(pt, (r, r, r), seg=12)
ell((0, 0.378, 0.142), (0.017, 0.036, 0.018), rot=(math.radians(-28), 0, 0))

bpy.ops.object.select_all(action='DESELECT')
for o in PARTS:
    o.select_set(True)
body = PARTS[0]
bpy.context.view_layer.objects.active = body
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
bpy.ops.object.join()
rm = body.modifiers.new("rm", 'REMESH')
rm.mode = 'VOXEL'
rm.voxel_size = 0.0035
bpy.ops.object.modifier_apply(modifier="rm")
sm = body.modifiers.new("sm", 'SMOOTH')
sm.factor = 0.5
sm.iterations = 6
bpy.ops.object.modifier_apply(modifier="sm")
dec = body.modifiers.new("dec", 'DECIMATE')
dec.ratio = 0.09
bpy.ops.object.modifier_apply(modifier="dec")
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.shade_smooth()
body.name = "hopper_body"


# ---------------------------------------------------------------- ears, eyes, nose, whisker pads (separate parts)
def ear(s):
    bm = bmesh.new()
    # a long leaf shape with a cup: rings along its length
    L, W, T = 0.12, 0.033, 0.007
    rings, seg = 14, 16
    verts = []
    for i in range(rings + 1):
        u = i / rings
        w = W * math.sin(math.pi * min(1, 0.12 + u * 0.95)) * (1 - 0.35 * u)
        w = max(w, 0.003)
        ring = []
        for j in range(seg):
            a = 2 * math.pi * j / seg
            x = math.cos(a) * w
            yy = math.sin(a) * T * (1 + 0.6 * (1 - u))
            cup = -0.35 * (x * x) / max(w, 1e-4)  # front face is hollowed
            ring.append(bm.verts.new((x, yy + cup, u * L)))
        verts.append(ring)
    for i in range(rings):
        for j in range(seg):
            a, b = verts[i][j], verts[i][(j + 1) % seg]
            c, d = verts[i + 1][(j + 1) % seg], verts[i + 1][j]
            bm.faces.new((a, b, c, d))
    bm.faces.new(list(reversed(verts[0])))
    tip = bm.verts.new((0, 0, L + 0.006))
    for j in range(seg):
        bm.faces.new((verts[-1][j], verts[-1][(j + 1) % seg], tip))
    m = bpy.data.meshes.new(f"ear{s}")
    bm.to_mesh(m)
    bm.free()
    o = bpy.data.objects.new(f"ear{s}", m)
    sc.collection.objects.link(o)
    o.location = (s * 0.02, -0.078, 0.2)
    # back and splayed out, front (hollow) facing forward
    o.rotation_euler = (math.radians(-18), math.radians(s * 14), math.radians(s * -10))
    return o


ears = [ear(-1), ear(1)]


def uvs(name, r, loc, scale=(1, 1, 1), seg=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, radius=r, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    bpy.ops.object.shade_smooth()
    return o


eyes = [uvs(f"eye{s}", 0.0125, (s * 0.031, -0.112, 0.18), (0.75, 1, 1.05)) for s in (-1, 1)]
nose = uvs("nose", 0.0065, (0, -0.147, 0.161), (1.3, 0.8, 0.9), seg=10)

# ---------------------------------------------------------------- colours (vertex colours: fur pattern)
SAND = Vector((0.66, 0.44, 0.24))
DARK = Vector((0.42, 0.27, 0.15))
CREAM = Vector((0.9, 0.82, 0.68))
TUFT_D = Vector((0.18, 0.12, 0.08))
TUFT_W = Vector((0.96, 0.94, 0.9))
PINK = Vector((0.86, 0.58, 0.54))
rng = random.Random(7)


def noise(p):
    return (math.sin(p.x * 211 + p.y * 97) * math.sin(p.y * 173 - p.z * 151) * math.sin(p.z * 131 + p.x * 59))


def paint(o, fn):
    m = o.data
    if not m.color_attributes:
        m.color_attributes.new("Col", 'BYTE_COLOR', 'CORNER')
    ca = m.color_attributes[0]
    m.color_attributes.active_color = ca
    for poly in m.polygons:
        for li in poly.loop_indices:
            v = m.vertices[m.loops[li].vertex_index]
            c = fn(v.co, v.normal)
            ca.data[li].color = (c.x, c.y, c.z, 1)


def lin(c):  # sRGB-ish -> linear for BYTE_COLOR (stored sRGB, so keep as is)
    return c


def body_col(p, n):
    t = SAND.copy()
    # darker saddle along the spine
    spine = max(0, 1 - abs(p.x) / 0.04) * (1 if n.z > 0.3 else 0.4) * (1 if p.y > -0.06 else 0.4) * (1 if p.y < 0.13 else 0)
    t = t.lerp(DARK, 0.7 * spine)
    # pale belly, chin, inner legs, feet soles, cheeks
    belly = max(0.0, min(1.0, (-n.z - 0.2) * 2.5))
    if p.z < 0.02 and p.y < 0.1:
        belly = max(belly, 0.5)
    if p.y < -0.12 and p.z < 0.162:
        belly = max(belly, 0.75)  # muzzle
    if abs(p.x) > 0.018 and p.y < -0.095 and p.z < 0.165 and n.z < 0.3:
        belly = max(belly, 0.5)  # cheeks
    t = t.lerp(CREAM, belly)
    # pale eye ring
    for s in (-1, 1):
        d = (p - Vector((s * 0.031, -0.11, 0.18))).length
        if d < 0.022:
            t = t.lerp(CREAM, 0.7 * (1 - d / 0.022))
    # tail: sand, then dark band, then white tip
    if p.y > 0.28:
        u = min(1, (p.y - 0.28) / 0.1)
        t = t.lerp(TUFT_D, min(1, u * 2.2))
        if p.y > 0.385:
            t = t.lerp(TUFT_W, min(1, (p.y - 0.385) / 0.025))
    t *= 1 + 0.06 * noise(p * 1.0)
    return t


paint(body, body_col)


def ear_col(p, n):
    u = p.z / 0.12
    inner = 1 if n.y < -0.2 and abs(p.x) < 0.024 * (1 - 0.3 * u) else 0  # local -Y is the hollow front
    t = SAND.lerp(PINK, 0.75 * inner)
    if u > 0.78:
        t = t.lerp(TUFT_D, min(1, (u - 0.78) * 5))
    return t


for e in ears:
    paint(e, ear_col)

# materials: fur (vertex colour, matte), eyes (glossy black), nose
def mat(name, rough, col=None, spec=0.3):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bs = nt.nodes["Principled BSDF"]
    bs.inputs["Roughness"].default_value = rough
    try:
        bs.inputs["Specular IOR Level"].default_value = spec
    except KeyError:
        pass
    if col is None:
        vc = nt.nodes.new("ShaderNodeVertexColor")
        vc.layer_name = "Col"
        nt.links.new(vc.outputs["Color"], bs.inputs["Base Color"])
    else:
        bs.inputs["Base Color"].default_value = (*col, 1)
    return m


FUR = mat("hopper_fur", 0.85, spec=0.2)
EYE = mat("hopper_eye", 0.08, (0.012, 0.01, 0.01), spec=0.8)
NOSE = mat("hopper_nose", 0.45, (0.2, 0.09, 0.08))
for o in [body] + ears:
    o.data.materials.append(FUR)
for o in eyes:
    o.data.materials.append(EYE)
nose.data.materials.append(NOSE)

# ---------------------------------------------------------------- armature
arm = bpy.data.armatures.new("hopper_rig")
rig = bpy.data.objects.new("hopper_rig", arm)
sc.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
B = {}


def bone(name, h, t, parent=None, deform=True):
    b = arm.edit_bones.new(name)
    b.head, b.tail = h, t
    b.roll = 0
    b.use_deform = deform
    if parent:
        b.parent = B[parent]
        b.use_connect = False
    B[name] = b
    return b


bone("root", (0, 0, 0), (0, 0, 0.05), deform=False)
bone("hips", (0, 0.08, 0.095), (0, 0.0, 0.11), "root")
bone("chest", (0, 0.0, 0.11), (0, -0.055, 0.14), "hips")
bone("head", (0, -0.06, 0.15), (0, -0.145, 0.16), "chest")
for s, e in zip((-1, 1), ears):
    tip = e.matrix_world @ Vector((0, 0, 0.12))
    bone(f"ear{s}", e.location, tip, "head")
for s in (-1, 1):
    ec = Vector((s * 0.031, -0.112, 0.18))
    en = (ec - Vector((0, -0.085, 0.168))).normalized()
    bone(f"eye{s}", ec - en * 0.006, ec + en * 0.02, "head")
bone("tail1", (0, 0.11, 0.08), (0, 0.23, 0.095), "hips")
bone("tail2", (0, 0.23, 0.095), (0, 0.39, 0.15), "tail1")
for s in (-1, 1):
    bone(f"thigh{s}", (s * 0.05, 0.06, 0.1), (s * 0.048, 0.062, 0.02), "hips")
    bone(f"foot{s}", (s * 0.048, 0.062, 0.016), (s * 0.046, -0.045, 0.008), f"thigh{s}")
    bone(f"arm{s}", (s * 0.025, -0.05, 0.095), (s * 0.025, -0.07, 0.005), "chest")
bpy.ops.object.mode_set(mode='OBJECT')

# rest heads/tails in world space for weighting
segs = {b.name: (b.head_local.copy(), b.tail_local.copy()) for b in arm.bones if b.use_deform}


def seg_dist(p, a, b):
    ab = b - a
    t = max(0, min(1, (p - a).dot(ab) / ab.length_squared))
    return (p - (a + ab * t)).length


def region_bones(p):
    """Which bones may move this vertex (stops a belly vertex from following a foreleg, etc.)."""
    names = ["hips", "chest", "head", "tail1", "tail2"]
    for s in (-1, 1):
        if p.x * s > 0.012:
            if p.y > -0.03 and p.z < 0.12 and p.x * s > 0.03:
                names += [f"thigh{s}", f"foot{s}"]
            if p.z < 0.03 and p.y > -0.05:
                names += [f"foot{s}"]
            if p.y < -0.035 and p.z < 0.085:
                names += [f"arm{s}"]
    return names


def weigh(o, only=None):
    for b in segs:
        o.vertex_groups.new(name=b)
    vg = {g.name: g for g in o.vertex_groups}
    for v in o.data.vertices:
        p = o.matrix_world @ v.co
        if only:
            vg[only].add([v.index], 1.0, 'REPLACE')
            continue
        names = region_bones(p)
        ws = []
        for nmb in names:
            a, b = segs[nmb]
            d = seg_dist(p, a, b)
            ws.append((1.0 / (d ** 4 + 1e-9), nmb))
        ws.sort(reverse=True)
        ws = ws[:3]
        tot = sum(w for w, _ in ws)
        for w, nmb in ws:
            if w / tot > 0.02:
                vg[nmb].add([v.index], w / tot, 'REPLACE')


bpy.ops.object.select_all(action='DESELECT')
body.select_set(True)
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
heat = sum(1 for v in body.data.vertices if len(v.groups) > 0)
print("RESULT heat-weighted verts", heat, "of", len(body.data.vertices))
if heat < len(body.data.vertices) * 0.98:
    body.vertex_groups.clear()
    weigh(body)
body.parent = None
for m in list(body.modifiers):
    body.modifiers.remove(m)
for s, e in zip((-1, 1), ears):
    weigh(e, f"ear{s}")
for s, o in zip((-1, 1), eyes):
    weigh(o, f"eye{s}")
weigh(nose, "head")

# join all parts into one skinned mesh
bpy.ops.object.select_all(action='DESELECT')
for o in [body] + ears + eyes + [nose]:
    o.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.join()
body.name = "hopper"
md = body.modifiers.new("rig", 'ARMATURE')
md.object = rig
body.parent = rig

# ---------------------------------------------------------------- clips
rig.animation_data_create()
for bn in ("chest", "head", "ear1", "thigh1", "foot1", "arm1", "tail1"):
    pb = rig.pose.bones[bn]
    pb.rotation_mode = 'XYZ'
    bpy.context.view_layer.update()
    t0 = (rig.matrix_world @ pb.tail).copy()
    pb.rotation_euler = (math.radians(20), 0, 0)
    bpy.context.view_layer.update()
    t1 = rig.matrix_world @ pb.tail
    pb.rotation_euler = (0, 0, math.radians(20))
    bpy.context.view_layer.update()
    t2 = rig.matrix_world @ pb.tail
    pb.rotation_euler = (0, 0, 0)
    bpy.context.view_layer.update()
    print("RESULT sign", bn, "rest tip", tuple(round(v, 3) for v in t0), "X+20 moves tip", tuple(round(v, 3) for v in (t1 - t0)), "Z+20", tuple(round(v, 3) for v in (t2 - t0)))
bpy.context.view_layer.update()
D = math.radians


SIGN = {"hips": -1, "chest": -1, "head": -1, "thigh": -1, "arm": -1, "foot": -1, "ear": -1, "tail": 1}


def sgn(bn):
    for k, v in SIGN.items():
        if bn.startswith(k):
            return v
    return 1


def clip(name, frames, keys):
    """keys: {frame: {bone: (rx, ry, rz) degrees | ('loc', x, y, z)}}; every listed bone keyed on every key frame."""
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    rig.animation_data.action = act
    pbs = rig.pose.bones
    for pb in pbs:
        pb.rotation_mode = 'XYZ'
    allb = [pb.name for pb in pbs]  # key every bone so clips never inherit a stale pose
    for f in sorted(keys):
        for pb in pbs:
            pb.rotation_euler = (0, 0, 0)
            pb.location = (0, 0, 0)
            pb.scale = (1, 1, 1)
        for bn, val in keys[f].items():
            pb = pbs[bn]
            if isinstance(val, dict):
                if "r" in val:
                    r = val["r"]
                    pb.rotation_euler = (D(r[0] * sgn(bn)), D(r[1]), D(r[2]))
                if "l" in val:
                    pb.location = val["l"]
                if "s" in val:
                    pb.scale = val["s"]
            else:
                pb.rotation_euler = (D(val[0] * sgn(bn)), D(val[1]), D(val[2]))
        for bn in allb:
            pbs[bn].keyframe_insert("rotation_euler", frame=f)
            pbs[bn].keyframe_insert("location", frame=f)
            pbs[bn].keyframe_insert("scale", frame=f)
    act.frame_range = (min(keys), max(keys))
    return act


OPEN = {"eye-1": {"s": (1, 1, 1)}, "eye1": {"s": (1, 1, 1)}}
SHUT = {"eye-1": {"s": (1, 0.04, 1)}, "eye1": {"s": (1, 0.04, 1)}}


def blink(keys, at):
    """Eyes open on every key, plus a quick blink around frame `at`."""
    for f in keys:
        keys[f].update(OPEN)
    base = max(f for f in keys if f <= at)
    for df, st in ((0, OPEN), (2, SHUT), (4, OPEN)):
        k = dict(keys[base])
        k.update(st)
        keys[at + df] = k
    return keys


def loop(keys, last):
    """Close a loop: the last frame repeats the first."""
    keys[last] = keys[min(keys)]
    return keys


# Bone axes: these bones lie in the YZ plane with roll 0, so local X pitches them (positive lifts the tip
# for bones pointing -Y / down... we just tune by eye), local Z (Y-up along the bone) turns them.
# sit: upright-ish rest pose with ear twitches and a sniff
sit = {
    1: {"chest": (6, 0, 0), "head": (-4, 0, 0), "ear-1": (0, 0, 0), "ear1": (0, 0, 0), "tail1": (0, 0, 0), "tail2": (0, 0, 0)},
    20: {"chest": (7, 0, 0), "head": (-2, 0, 4), "ear-1": (-6, 0, 0), "ear1": (0, 0, 0), "tail1": (0, 0, 4), "tail2": (0, 0, 6)},
    30: {"chest": (7, 0, 0), "head": (2, 0, 6), "ear-1": (-6, 0, 0), "ear1": (8, 0, 0), "tail1": (0, 0, 4), "tail2": (0, 0, 6)},
    34: {"chest": (7, 0, 0), "head": (0, 0, 6), "ear-1": (-6, 0, 0), "ear1": (0, 0, 0), "tail1": (0, 0, 2), "tail2": (0, 0, 3)},
    60: {"chest": (6, 0, 0), "head": (-4, 0, -3), "ear-1": (0, 0, 0), "ear1": (0, 0, 0), "tail1": (0, 0, -3), "tail2": (0, 0, -5)},
}
clip("sit", 90, loop(blink(sit, 60), 90))

# graze: lean down to the ground and nibble, ears relaxed back
G = {"hips": (-4, 0, 0), "chest": (-22, 0, 0), "arm-1": (16, 0, 0), "arm1": (16, 0, 0), "ear-1": (48, 0, 0), "ear1": (44, 0, 0)}


def gk(head, extra=None):
    k = dict(G)
    k["head"] = head
    k["tail1"] = (0, 0, 0)
    if extra:
        k.update(extra)
    return k


graze = {
    1: gk((-26, 0, 0)),
    6: gk((-32, 0, 3)),
    11: gk((-26, 0, 0)),
    16: gk((-32, 0, -3)),
    21: gk((-26, 0, 0), {"ear1": (32, 0, 0)}),
    26: gk((-33, 0, 2)),
    31: gk((-26, 0, 0)),
    40: gk((-30, 0, 0), {"tail1": (0, 0, 6)}),
}
clip("graze", 48, loop(blink(graze, 40), 48))

# look: sit up tall on the haunches, ears straight up, head turning to watch
L = {"hips": (14, 0, 0), "chest": (22, 0, 0), "arm-1": (-30, 0, 0), "arm1": (-30, 0, 0), "thigh-1": (-10, 0, 0), "thigh1": (-10, 0, 0), "foot-1": (10, 0, 0), "foot1": (10, 0, 0), "tail1": (-10, 0, 0)}


def lk(head, ears=(-14, -14), up=0.012):
    k = dict(L)
    k["head"] = head
    k["ear-1"] = (ears[0], 0, 0)
    k["ear1"] = (ears[1], 0, 0)
    k["root"] = {"l": (0, 0, 0)}
    k["hips"] = {"r": L["hips"], "l": (0, 0, 0)}
    return k


look = {1: lk((-18, 0, 0)), 24: lk((-16, 0, 14), (-18, -10)), 40: lk((-16, 0, 14), (-10, -18)), 64: lk((-18, 0, -10), (-16, -16)), 80: lk((-18, 0, -10), (-20, -12))}
clip("look", 96, loop(blink(look, 64), 96))

# hop: one bound in place (the game moves it forward 0.32 m per cycle). 0.5 s.
#   1: crouched, 4: push off (legs extend back), 8: airborne high, 11: forelegs reach, 15: land, crouch
hop = {
    1: {"root": {"l": (0, 0, 0)}, "hips": (-6, 0, 0), "chest": (-6, 0, 0), "head": (2, 0, 0), "thigh-1": (18, 0, 0), "thigh1": (18, 0, 0), "foot-1": (10, 0, 0), "foot1": (10, 0, 0), "arm-1": (10, 0, 0), "arm1": (10, 0, 0), "ear-1": (10, 0, 0), "ear1": (10, 0, 0), "tail1": (6, 0, 0), "tail2": (4, 0, 0)},
    4: {"root": {"l": (0, 0.02, 0)}, "hips": (4, 0, 0), "chest": (8, 0, 0), "head": (-6, 0, 0), "thigh-1": (-34, 0, 0), "thigh1": (-34, 0, 0), "foot-1": (-34, 0, 0), "foot1": (-34, 0, 0), "arm-1": (-30, 0, 0), "arm1": (-30, 0, 0), "ear-1": (22, 0, 0), "ear1": (22, 0, 0), "tail1": (-8, 0, 0), "tail2": (-6, 0, 0)},
    8: {"root": {"l": (0, 0.11, 0)}, "hips": (2, 0, 0), "chest": (2, 0, 0), "head": (-2, 0, 0), "thigh-1": (-24, 0, 0), "thigh1": (-24, 0, 0), "foot-1": (-26, 0, 0), "foot1": (-26, 0, 0), "arm-1": (-36, 0, 0), "arm1": (-36, 0, 0), "ear-1": (30, 0, 0), "ear1": (30, 0, 0), "tail1": (-2, 0, 0), "tail2": (-10, 0, 0)},
    11: {"root": {"l": (0, 0.07, 0)}, "hips": (-6, 0, 0), "chest": (-12, 0, 0), "head": (6, 0, 0), "thigh-1": (10, 0, 0), "thigh1": (10, 0, 0), "foot-1": (4, 0, 0), "foot1": (4, 0, 0), "arm-1": (24, 0, 0), "arm1": (24, 0, 0), "ear-1": (24, 0, 0), "ear1": (24, 0, 0), "tail1": (8, 0, 0), "tail2": (2, 0, 0)},
    13: {"root": {"l": (0, 0.0, 0)}, "hips": (-10, 0, 0), "chest": (-12, 0, 0), "head": (6, 0, 0), "thigh-1": (24, 0, 0), "thigh1": (24, 0, 0), "foot-1": (14, 0, 0), "foot1": (14, 0, 0), "arm-1": (14, 0, 0), "arm1": (14, 0, 0), "ear-1": (6, 0, 0), "ear1": (6, 0, 0), "tail1": (10, 0, 0), "tail2": (8, 0, 0)},
}
for k in hop.values():
    k.update(OPEN)
clip("hop", 16, loop(hop, 16))

# sleep: curled low, head tucked, ears flat back along the body, slow breathing
S = {"root": {"l": (0, -0.04, 0)}, "hips": (-10, 0, 0), "head": (-30, 0, 18), "ear-1": (100, 0, -8), "ear1": (98, 0, 8), "thigh-1": (20, 0, 0), "thigh1": (20, 0, 0), "foot-1": (14, 0, 0), "foot1": (14, 0, 0), "arm-1": (40, 0, 0), "arm1": (40, 0, 0), "tail1": (0, 0, 50), "tail2": (-10, 0, 50)}


def sk(ch, hd):
    k = dict(S)
    k["chest"] = (ch, 0, 0)
    k["head"] = (hd, 0, 26)
    k.update(SHUT)
    return k


sleep = {1: sk(-20, -26), 45: sk(-16, -23)}
clip("sleep", 90, loop(sleep, 90))

# default pose = sit
rig.animation_data.action = bpy.data.actions["sit"]
sc.frame_set(1)

tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
print("RESULT tris", tris, "verts", len(body.data.vertices), "bones", len(arm.bones))

# ---------------------------------------------------------------- export
os.makedirs(os.path.join(ROOT, "export"), exist_ok=True)
out = os.path.join(ROOT, "export", "creature_hopper.glb")
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True)
body.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.export_scene.gltf(
    filepath=out,
    use_selection=True,
    export_format='GLB',
    export_skins=True,
    export_animations=True,
    export_animation_mode='ACTIONS',
    export_vertex_color='ACTIVE',
    export_def_bones=False,
    export_force_sampling=True,
)
print("RESULT glb", os.path.getsize(out))

# ---------------------------------------------------------------- preview: each clip at a telling frame
if PREVIEW:
    sc.render.engine = 'BLENDER_EEVEE'
    sc.render.image_settings.file_format = 'PNG'
    w = bpy.data.worlds.new("W")
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.6, 0.45, 0.32, 1)
    w.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.5
    sc.view_settings.view_transform = 'AgX'
    bpy.ops.mesh.primitive_plane_add(size=4, location=(0, 0, 0))
    fl = bpy.context.active_object
    fm = mat("floor", 0.9, (0.55, 0.4, 0.26))
    fl.data.materials.append(fm)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 4
    sun.data.angle = 0.2
    sun.rotation_euler = (D(50), 0, D(-35))
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens = 60
    tgt = bpy.data.objects.new("T", None)
    tgt.location = (0, 0.02, 0.12)
    sc.collection.objects.link(tgt)
    tc = cam.constraints.new("TRACK_TO")
    tc.target = tgt
    tc.track_axis = 'TRACK_NEGATIVE_Z'
    tc.up_axis = 'UP_Y'
    sc.render.resolution_x, sc.render.resolution_y = 720, 560
    try:
        sc.eevee.taa_render_samples = 16
    except Exception:
        pass
    shots = [("sit", 1, (-0.55, -0.75, 0.32)), ("sit", 1, (0.85, 0.1, 0.22)), ("graze", 6, (-0.6, -0.7, 0.3)),
             ("look", 24, (-0.55, -0.75, 0.3)), ("hop", 8, (0.85, -0.1, 0.25)), ("sleep", 1, (-0.55, -0.7, 0.4)), ("sit", 62, (-0.4, -0.6, 0.25))]
    os.makedirs(os.path.join(ROOT, "previews"), exist_ok=True)
    for i, (cl, f, cp) in enumerate(shots):
        rig.animation_data.action = bpy.data.actions[cl]
        sc.frame_set(f)
        cam.location = cp
        sc.render.filepath = os.path.join(ROOT, "previews", f"hopper_{i}_{cl}.png")
        bpy.ops.render.render(write_still=True)
    print("RESULT previews done")
