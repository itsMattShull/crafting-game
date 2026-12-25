"""Dune hopper: a small long-eared desert hopper for the Animal Habitat (rigged, skinned).

Run: /tmp/bpyenv/bin/python creature_hopper.py [--preview]
Blender Z-up, the hopper faces -Y (glTF +Z), origin on the ground between its feet. Sizes in metres.
Clips: sit, graze, nibble, look, sniff, groom, scratch, dig, stretch, shake, thump, hop, bound, binky, sleep
(hops are in place: the game moves it). Feet and paws are two-bone IK targets, so they stay planted.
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
whisk = []
for sx in (-1, 1):
    for j, (dz, up) in enumerate(((0.004, 14), (-0.001, 0), (-0.006, -14))):
        a = Vector((sx * 0.014, -0.135, 0.155 + dz))
        b = a + Vector((sx * 0.048, -0.008 + j * 0.008, math.tan(math.radians(up)) * 0.048))
        d = b - a
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.0006, radius2=0.00025, depth=d.length, location=(a + b) / 2)
        w = bpy.context.active_object
        w.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
        whisk.append(w)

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
WHISK = mat("hopper_whisker", 0.6, (0.82, 0.76, 0.66))
for w in whisk:
    w.data.materials.append(WHISK)

# ---------------------------------------------------------------- armature v2
D = math.radians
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
    B[name] = b
    return b


bone("root", (0, 0, 0), (0, 0, 0.05), deform=False)
bone("hips", (0, 0.08, 0.095), (0, 0.0, 0.11), "root")
bone("chest", (0, 0.0, 0.11), (0, -0.05, 0.135), "hips")
bone("neck", (0, -0.05, 0.135), (0, -0.07, 0.155), "chest")
bone("head", (0, -0.07, 0.155), (0, -0.145, 0.16), "neck")
bone("nose", (0, -0.13, 0.158), (0, -0.152, 0.161), "head")
for s, e in zip((-1, 1), ears):
    bpy.context.view_layer.update()
    base = e.location.copy()
    mid = e.matrix_world @ Vector((0, 0, 0.058))
    tip = e.matrix_world @ Vector((0, 0, 0.125))
    bone(f"ear{s}", base, mid, "head")
    bone(f"eartip{s}", mid, tip, f"ear{s}")
for s in (-1, 1):
    ec = Vector((s * 0.031, -0.112, 0.18))
    en = (ec - Vector((0, -0.085, 0.168))).normalized()
    bone(f"eye{s}", ec - en * 0.006, ec + en * 0.02, "head")
bone("tail1", (0, 0.11, 0.08), (0, 0.2, 0.09), "hips")
bone("tail2", (0, 0.2, 0.09), (0, 0.29, 0.115), "tail1")
bone("tail3", (0, 0.29, 0.115), (0, 0.39, 0.15), "tail2")
HIP = {s: Vector((s * 0.048, 0.045, 0.092)) for s in (-1, 1)}
KNEE = {s: Vector((s * 0.052, 0.082, 0.05)) for s in (-1, 1)}
HEEL = {s: Vector((s * 0.048, 0.058, 0.014)) for s in (-1, 1)}
SHO = {s: Vector((s * 0.024, -0.048, 0.095)) for s in (-1, 1)}
ELB = {s: Vector((s * 0.026, -0.045, 0.05)) for s in (-1, 1)}
WRI = {s: Vector((s * 0.025, -0.064, 0.012)) for s in (-1, 1)}
for s in (-1, 1):
    bone(f"thigh{s}", HIP[s], KNEE[s], "hips")
    bone(f"shank{s}", KNEE[s], HEEL[s], f"thigh{s}")
    bone(f"foot{s}", HEEL[s], (s * 0.046, -0.045, 0.008), "root")
    bone(f"uarm{s}", SHO[s], ELB[s], "chest")
    bone(f"farm{s}", ELB[s], WRI[s], f"uarm{s}")
    bone(f"paw{s}", WRI[s], WRI[s] + Vector((0, -0.022, -0.005)), "root")
bpy.ops.object.mode_set(mode='OBJECT')

bpy.ops.object.select_all(action='DESELECT')
body.select_set(True)
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
for b in arm.bones:
    b.use_deform = not (b.name.startswith(("ear", "eye")) or b.name in ("root", "nose"))
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
print("RESULT heat verts", sum(1 for v in body.data.vertices if v.groups), "of", len(body.data.vertices))
body.parent = None
for m in list(body.modifiers):
    body.modifiers.remove(m)
for b in arm.bones:
    b.use_deform = b.name != "root"


def rigid(o, bn):
    o.vertex_groups.clear()
    g = o.vertex_groups.new(name=bn)
    g.add([v.index for v in o.data.vertices], 1.0, 'REPLACE')


for s, e in zip((-1, 1), ears):
    a, b = e.vertex_groups.new(name=f"ear{s}"), e.vertex_groups.new(name=f"eartip{s}")
    for v in e.data.vertices:
        t = max(0.0, min(1.0, (v.co.z - 0.04) / 0.04))  # ring height along the ear (object space)
        if t < 1:
            a.add([v.index], 1 - t, 'REPLACE')
        if t > 0:
            b.add([v.index], t, 'REPLACE')
for s, o in zip((-1, 1), eyes):
    rigid(o, f"eye{s}")
rigid(nose, "nose")
for w in whisk:
    rigid(w, "nose")
bpy.ops.object.select_all(action='DESELECT')
for o in [body] + ears + eyes + [nose] + whisk:
    o.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.join()
body.name = "hopper"
md = body.modifiers.new("rig", 'ARMATURE')
md.object = rig
body.parent = rig
for s in (-1, 1):
    for bn, target in ((f"shank{s}", f"foot{s}"), (f"farm{s}", f"paw{s}")):
        c = rig.pose.bones[bn].constraints.new('IK')
        c.target = rig
        c.subtarget = target
        c.chain_count = 2
    for bn in (f"thigh{s}", f"shank{s}", f"uarm{s}", f"farm{s}"):
        rig.pose.bones[bn].lock_ik_y = True
        rig.pose.bones[bn].lock_ik_z = True
rig.animation_data_create()
for pb in rig.pose.bones:
    pb.rotation_mode = 'XYZ'
REST3 = {b.name: b.matrix_local.to_3x3() for b in arm.bones}

if PROBE:
    bpy.context.view_layer.update()
    for bn in ("hips", "chest", "neck", "head", "nose", "ear1", "eartip1", "tail1", "tail3", "foot1", "paw1"):
        pb = rig.pose.bones[bn]
        t0 = pb.tail.copy()
        out = []
        for ax in range(3):
            r = [0, 0, 0]
            r[ax] = D(20)
            pb.rotation_euler = r
            bpy.context.view_layer.update()
            out.append(tuple(round(v, 3) for v in (pb.tail - t0)))
            pb.rotation_euler = (0, 0, 0)
            bpy.context.view_layer.update()
        print("RESULT sign", bn, "X", out[0], "Y", out[1], "Z", out[2])
    sys.exit(0)

# ---------------------------------------------------------------- clips (Matt, 2026-12-24: really detailed movement)
# Raw local degrees (--probe): hips/chest/neck/head/nose X+ tips down, Y rolls, Z+ turns toward -x;
# ear/eartip X+ forward (X- back), Z+ toward -x; tail X+ up; foot/paw X+ toes down.
# "w" is an armature-space offset (x, -y forward, z up). Feet and paws are children of root: IK targets.
CLIP_LEN = {}


def P():
    return {}


def add(pose, bn, r=None, w=None, s=None):
    d = pose.setdefault(bn, {})
    if r is not None:
        d["r"] = tuple(a + b for a, b in zip(d.get("r", (0, 0, 0)), r))
    if w is not None:
        d["w"] = tuple(a + b for a, b in zip(d.get("w", (0, 0, 0)), w))
    if s is not None:
        d["s"] = s
    return pose


def shut(pose, amount=0.04):
    for s in (-1, 1):
        add(pose, f"eye{s}", s=(1, amount, 1))
    return pose


def apply(pose):
    for pb in rig.pose.bones:
        pb.rotation_euler = (0, 0, 0)
        pb.location = (0, 0, 0)
        pb.scale = (1, 1, 1)
    for bn, val in pose.items():
        pb = rig.pose.bones[bn]
        if "r" in val:
            pb.rotation_euler = tuple(D(a) for a in val["r"])
        if "w" in val:
            pb.location = REST3[bn].inverted() @ Vector(val["w"])
        if "s" in val:
            pb.scale = val["s"]


def at(pose, bn, p):
    """Where the rest-pose point p ends up when it rides on bone bn in this pose."""
    rig.animation_data.action = None
    md.show_viewport = False
    apply(pose)
    bpy.context.view_layer.update()
    pb = rig.pose.bones[bn]
    return pb.matrix @ pb.bone.matrix_local.inverted() @ Vector(p)


def put(pose, bn, target):
    """Move an IK target bone (a child of root) so its head sits at `target` (armature space)."""
    root = Vector(pose.get("root", {}).get("w", (0, 0, 0)))
    d = pose.setdefault(bn, {})
    d["w"] = tuple(Vector(target) - arm.bones[bn].head_local - root)
    return pose


def smooth(u):
    u = max(0.0, min(1.0, u))
    return u * u * (3 - 2 * u)


def curve(f, pts):
    """Eased piecewise curve through [(frame, value), ...]."""
    if f <= pts[0][0]:
        return pts[0][1]
    for (a, va), (b, vb) in zip(pts, pts[1:]):
        if f <= b:
            return va + (vb - va) * smooth((f - a) / max(1e-6, b - a))
    return pts[-1][1]


def make(name, N, fn, loop=True):
    """A clip of N frames from fn(f, t) -> pose, t = 0..1 over the clip; the last frame closes the loop."""
    poses = [fn(f, f / N) for f in range(N)]
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    rig.animation_data.action = act
    poses.append(poses[0] if loop else fn(N, 1.0))
    for i, pose in enumerate(poses):
        rig.animation_data.action = act
        apply(pose)
        for pb in rig.pose.bones:  # key every bone so clips never inherit a stale pose
            pb.keyframe_insert("rotation_euler", frame=i + 1)
            pb.keyframe_insert("location", frame=i + 1)
            pb.keyframe_insert("scale", frame=i + 1)
    CLIP_LEN[name] = N + 1
    md.show_viewport = True


def breathe(pose, f, period=40, k=1.0):
    br = math.sin(2 * math.pi * f / period)
    add(pose, "chest", r=(-1.3 * br * k, 0, 0))
    add(pose, "neck", r=(1.0 * br * k, 0, 0))


def nose(pose, f, period=5, k=1.0):
    q = math.sin(2 * math.pi * f / period)
    add(pose, "nose", w=(0, -0.0008 * k * q, 0.0014 * k * q), r=(-6 * k * q, 0, 0))


def blink(pose, f, *at_frames):
    for b in at_frames:
        if b <= f < b + 4:
            shut(pose, 0.05 if f - b in (1, 2) else 0.5)


def ears(pose, f, left, right, ltip=None, rtip=None, splay=0.0):
    for s, x, tx in ((-1, left, ltip), (1, right, rtip)):
        add(pose, f"ear{s}", r=(x, 0, -s * splay))
        add(pose, f"eartip{s}", r=(tx if tx is not None else x * 0.35, 0, 0))


def tail(pose, up=0.0, side=0.0, curl=0.0, side2=None):
    add(pose, "tail1", r=(up, 0, side))
    add(pose, "tail2", r=(curl, 0, side2 if side2 is not None else side * 0.8))
    add(pose, "tail3", r=(curl, 0, side2 if side2 is not None else side * 0.6))


# sit: resting on all fours, breathing, nose going, ears swivelling one at a time, small looks and blinks
def sit(f, t):
    pose = P()
    breathe(pose, f)
    nose(pose, f, 6, 0.7 + 0.3 * math.sin(2 * math.pi * t * 2))
    yaw = curve(f, [(0, 0), (20, 0), (26, 16), (50, 16), (56, -12), (80, -12), (88, 0), (120, 0)])
    add(pose, "head", r=(curve(f, [(0, 0), (26, -6), (56, 3), (88, 0)]), yaw * 0.5, yaw * 0.7))
    add(pose, "neck", r=(0, 0, yaw * 0.35))
    ears(pose, f, curve(f, [(0, 0), (30, 0), (33, 26), (38, -4), (44, 0), (100, 0), (103, -22), (112, 0)]),
         curve(f, [(0, 0), (60, 0), (64, -34), (74, -34), (80, 4), (84, 0)]))
    tail(pose, up=2 * math.sin(2 * math.pi * t), side=7 * math.sin(2 * math.pi * t * 2), side2=9 * math.sin(2 * math.pi * t * 2 - 1))
    blink(pose, f, 46, 108)
    return pose


make("sit", 120, sit)


# ---- reach solver: neck/head angles that put the muzzle on the ground
def solve(base, chain, point_bone, rest_point, target):
    ang = {bn: 0.0 for bn in chain}
    T = Vector(target)

    def cost():
        pose = {k: dict(v) for k, v in base.items()}
        for bn, a in ang.items():
            add(pose, bn, r=(a, 0, 0))
        return (at(pose, point_bone, rest_point) - T).length + sum((a / 180) ** 2 for a in ang.values()) * 0.02

    best = cost()
    for step in (16, 8, 4, 2, 1):
        for _ in range(12):
            moved = False
            for key in ang:
                for sg in (1, -1):
                    old = ang[key]
                    ang[key] = max(-60, min(70, old + sg * step))
                    c = cost()
                    if c < best - 1e-6:
                        best, moved = c, True
                        break
                    ang[key] = old
            if not moved:
                break
    print("RESULT solve", ang, "cost", round(best, 4))
    return ang


MUZZLE = (0, -0.147, 0.155)
GB = {"hips": {"r": (9, 0, 0)}}
GRAZE = solve(GB, ["chest", "neck", "head"], "head", MUZZLE, (0, -0.175, 0.014))


def graze_base(k=1.0):
    pose = P()
    add(pose, "hips", r=(9 * k, 0, 0))
    for bn, a in GRAZE.items():
        add(pose, bn, r=(a * k, 0, 0))
    return pose


# graze: nose to the ground nibbling in quick bites, then lifts its head to chew and look round
def graze(f, t):
    up = curve(f, [(0, 0), (40, 0), (48, 1), (66, 1), (74, 0), (96, 0)])
    pose = graze_base(1 - 0.72 * up)
    chew = math.sin(2 * math.pi * f / 5)
    add(pose, "head", r=(3.5 * chew, 0, (9 * math.sin(2 * math.pi * f / 41)) * (1 - up) + 18 * up * math.sin(2 * math.pi * (f - 48) / 36)))
    nose(pose, f, 4, 1.2)
    ears(pose, f, -42 + 40 * up, -36 + 34 * up + curve(f, [(0, 0), (20, 0), (23, 24), (30, 0)]))
    tail(pose, up=6 + 3 * math.sin(2 * math.pi * t), side=6 * math.sin(2 * math.pi * t))
    for s in (-1, 1):
        put(pose, f"paw{s}", WRI[s] + Vector((0, -0.014, 0)))
    breathe(pose, f, 32, 0.6)
    blink(pose, f, 56)
    return pose


make("graze", 96, graze)


# sitting up on its haunches (look, nibble, groom)
def upright(k=1.0):
    pose = P()
    add(pose, "root", w=(0, -0.004 * k, 0.006 * k))
    add(pose, "hips", r=(-36 * k, 0, 0))
    add(pose, "chest", r=(-12 * k, 0, 0))
    add(pose, "neck", r=(10 * k, 0, 0))
    add(pose, "head", r=(30 * k, 0, 0))
    tail(pose, up=-14 * k, curl=8 * k)
    return pose


def paws_tucked(pose, k=1.0, drop=0.0):
    for s in (-1, 1):
        rest = WRI[s]
        held = at(pose, "chest", SHO[s] + Vector((-s * 0.008, -0.034, -0.034 - drop)))
        put(pose, f"paw{s}", rest.lerp(held, k))
        add(pose, f"paw{s}", r=(40 * k, 0, 0))


# look: rears up tall on watch, ears straight up and swivelling, head turning, paws held to its chest
def look(f, t):
    pose = upright(1.0)
    yaw = curve(f, [(0, 0), (14, 0), (18, 30), (38, 30), (42, -26), (62, -26), (66, 8), (80, 8), (86, 0)])
    add(pose, "head", r=(curve(f, [(0, -6), (18, -2), (42, -8), (66, 0), (96, -6)]), yaw * 0.25, yaw * 0.6))
    add(pose, "neck", r=(0, 0, yaw * 0.4))
    breathe(pose, f, 22, 1.0)
    nose(pose, f, 4, 1.0)
    ears(pose, f, curve(f, [(0, 8), (20, 14), (30, -18), (44, 10), (96, 8)]), curve(f, [(0, 8), (42, 8), (48, 18), (60, -14), (72, 8)]), splay=4)
    paws_tucked(pose)
    blink(pose, f, 34, 78)
    return pose


make("look", 96, look)


# nibble: up on its haunches with a seed held in both paws to its mouth, chewing fast
def nibble(f, t):
    pose = upright(0.7)
    chew = math.sin(2 * math.pi * f / 4)
    pause = curve(f, [(0, 0), (34, 0), (38, 1), (48, 1), (52, 0), (72, 0)])
    add(pose, "head", r=(24 - 30 * pause + 2.5 * chew * (1 - pause), 0, 14 * pause))
    nose(pose, f, 4, 1.4 * (1 - pause * 0.5))
    for s in (-1, 1):
        mouth = at(pose, "head", (s * 0.009, -0.14, 0.138))
        put(pose, f"paw{s}", mouth + Vector((0, 0.012, -0.006 - 0.016 * pause + 0.002 * math.sin(2 * math.pi * f / 8 + s))))
        add(pose, f"paw{s}", r=(-30, 0, 0))
    ears(pose, f, -8 + 18 * pause, -14 + 26 * pause, splay=6)
    breathe(pose, f, 30, 0.8)
    blink(pose, f, 40)
    return pose


make("nibble", 72, nibble)


# groom: washes its face, both paws from behind the eyes down over the nose, then licks them
def groom(f, t):
    pose = upright(0.72)
    w = curve(f, [(0, 0), (10, 1), (86, 1), (96, 0)])
    stroke = 0.0
    if 14 <= f < 74:
        stroke = (f - 14) % 15 / 15
    down = smooth(stroke / 0.65) if stroke < 0.65 else 1 - smooth((stroke - 0.65) / 0.35)
    add(pose, "head", r=(20 * w + 14 * down * (1 if 14 <= f < 74 else 0), 0, 0))
    for s in (-1, 1):
        lick = 1 if f >= 74 else 0
        hi = at(pose, "head", (s * 0.03, -0.112, 0.19))
        lo = at(pose, "head", (s * 0.012, -0.152, 0.145))
        tgt = hi.lerp(lo, down) if 14 <= f < 74 else at(pose, "head", (s * 0.008, -0.148, 0.135 + 0.003 * math.sin(f * 1.6)))
        tgt += Vector((s * 0.008 * (1 - down), 0.008, -0.012))
        put(pose, f"paw{s}", WRI[s].lerp(tgt, w))
        add(pose, f"paw{s}", r=(-55 * w, 0, 0))
    ears(pose, f, -30 * w - 20 * down * w, -30 * w - 20 * down * w, splay=8 * w)
    shut_k = w if 14 <= f < 74 else 0
    if shut_k > 0.5:
        shut(pose, 0.05 if down > 0.15 else 0.6)
    breathe(pose, f, 30, 0.6)
    nose(pose, f, 5, 0.6)
    return pose


make("groom", 96, groom)


# sniff: stretches its nose out and up to test the air, ears pushed forward
def sniff(f, t):
    pose = P()
    w = curve(f, [(0, 0), (10, 1), (48, 1), (60, 0)])
    add(pose, "root", w=(0, -0.012 * w, 0.004 * w))
    add(pose, "chest", r=(-6 * w, 0, 0))
    add(pose, "neck", r=(16 * w, 0, 0))
    yaw = 16 * w * math.sin(2 * math.pi * t * 2)
    add(pose, "head", r=(-26 * w + 4 * w * math.sin(2 * math.pi * f / 9), 0, yaw))
    nose(pose, f, 3, 1.8 * w + 0.4)
    ears(pose, f, 16 * w, 16 * w + curve(f, [(0, 0), (30, 0), (34, -30), (44, 0)]), splay=-4 * w)
    for s in (-1, 1):
        put(pose, f"paw{s}", WRI[s])
    if True:
        put(pose, "paw1", WRI[1] + Vector((0, -0.008 * w, 0.028 * curve(f, [(0, 0), (16, 0), (22, 1), (44, 1), (50, 0)]))))
        add(pose, "paw1", r=(35 * curve(f, [(0, 0), (16, 0), (22, 1), (44, 1), (50, 0)]), 0, 0))
    tail(pose, up=10 * w, side=4 * math.sin(2 * math.pi * t * 3))
    return pose


make("sniff", 60, sniff)


# scratch: rolls onto one haunch and drums a hind foot behind its ear, eyes squeezed shut
def scratch(f, t):
    pose = P()
    w = curve(f, [(0, 0), (8, 1), (40, 1), (48, 0)])
    drum = math.sin(2 * math.pi * f / 3.5) if 8 <= f <= 40 else 0
    add(pose, "hips", r=(-6 * w, -14 * w, -16 * w))
    add(pose, "chest", r=(6 * w, -8 * w, -18 * w))
    add(pose, "neck", r=(8 * w, 14 * w, -14 * w))
    add(pose, "head", r=(16 * w + 3 * drum, 30 * w + 3 * drum, -16 * w))
    ear = at(pose, "head", (0.035, -0.07, 0.192))
    heel = HEEL[1].lerp(ear + Vector((0.03, 0.062, -0.05 + 0.012 * drum)), w)
    put(pose, "foot1", heel)
    add(pose, "foot1", r=(-58 * w - 14 * drum, 0, 0))
    ears(pose, f, -20 * w, -50 * w + 10 * drum, splay=10 * w)
    tail(pose, up=4 * w, side=-18 * w)
    if 10 <= f <= 40:
        shut(pose, 0.12)
    for s in (-1, 1):
        put(pose, f"paw{s}", WRI[s])
    return pose


make("scratch", 54, scratch)


# dig: front end down, forepaws flicking sand back in turn, rump and tail up; stops to poke its nose in
def dig(f, t):
    pose = graze_base(curve(f, [(0, 0.45), (34, 0.45), (40, 1.0), (52, 1.0), (60, 0.45)]))
    add(pose, "root", w=(0, 0, 0.008))
    digging = 1 - curve(f, [(0, 0), (32, 0), (36, 1), (54, 1), (60, 0)])
    for s, off in ((-1, 0.0), (1, 0.5)):
        q = (f / 8 + off) % 1
        if q < 0.55:  # pull back along the ground
            y, z, r = -0.035 + 0.062 * smooth(q / 0.55), 0.0, 20 * (q / 0.55)
        else:
            u = (q - 0.55) / 0.45
            y, z, r = 0.027 - 0.062 * smooth(u), 0.03 * math.sin(math.pi * u), 30 * (1 - u)
        put(pose, f"paw{s}", WRI[s] + Vector((0, y * digging - 0.01, z * digging)))
        add(pose, f"paw{s}", r=(r * digging, 0, 0))
    add(pose, "hips", r=(0, 4 * digging * math.sin(2 * math.pi * f / 8), 0))
    ears(pose, f, -30 + 34 * (1 - digging), -34 + 36 * (1 - digging))
    tail(pose, up=22, curl=4, side=8 * math.sin(2 * math.pi * f / 16))
    nose(pose, f, 4, 1.4 * (1 - digging) + 0.3)
    return pose


make("dig", 60, dig)


# stretch: forepaws walk out and the chest sinks, then the body rolls forward and each hind leg kicks out behind
def stretch(f, t):
    pose = P()
    a = curve(f, [(0, 0), (16, 1), (34, 1), (46, 0)])
    b = curve(f, [(0, 0), (38, 0), (54, 1), (68, 1), (82, 0)])
    add(pose, "root", w=(0, 0.012 * a - 0.02 * b, 0.0))
    add(pose, "hips", r=(16 * a - 12 * b, 0, 0))
    add(pose, "chest", r=(14 * a - 14 * b, 0, 0))
    add(pose, "neck", r=(-10 * a + 4 * b, 0, 0))
    add(pose, "head", r=(-24 * a - 10 * b, 0, 0))
    for s in (-1, 1):
        put(pose, f"paw{s}", WRI[s] + Vector((0, -0.05 * a, 0)))
        kick = curve(f, [(0, 0), (46, 0), (54, 1), (64, 1), (74, 0)]) if s == 1 else curve(f, [(0, 0), (54, 0), (62, 1), (70, 1), (80, 0)])
        put(pose, f"foot{s}", HEEL[s] + Vector((0, 0.05 * kick, 0.012 * kick)))
        add(pose, f"foot{s}", r=(46 * kick, 0, 0))
    ears(pose, f, -40 * a + 12 * b, -40 * a + 12 * b)
    tail(pose, up=26 * a - 8 * b, curl=8 * a)
    if 14 <= f <= 34 or 52 <= f <= 68:
        shut(pose, 0.2)
    return pose


make("stretch", 84, stretch)


# shake: a whole-body fur shake, ears clapping
def shake(f, t):
    pose = P()
    k = curve(f, [(0, 0), (3, 1), (12, 0.8), (30, 0)])
    a = math.sin(2 * math.pi * f / 5) * k
    add(pose, "root", w=(0.003 * a, 0, 0.005 * k))
    add(pose, "hips", r=(0, 16 * a, 0))
    add(pose, "chest", r=(0, -20 * a, 0))
    add(pose, "head", r=(4 * k, 30 * math.sin(2 * math.pi * f / 5 - 1.2) * k, 0))
    for s in (-1, 1):
        lag = math.sin(2 * math.pi * f / 5 - 2.2) * k
        add(pose, f"ear{s}", r=(-18 * k, 0, 30 * lag - s * 12 * k))
        add(pose, f"eartip{s}", r=(-10 * k, 0, 34 * math.sin(2 * math.pi * f / 5 - 3.1) * k))
        put(pose, f"paw{s}", WRI[s])
    tail(pose, side=22 * math.sin(2 * math.pi * f / 5 - 2) * k, up=10 * k)
    if 3 <= f <= 20:
        shut(pose, 0.1)
    return pose


make("shake", 30, shake)


# thump: up a little, alert, drumming a hind foot on the ground as a warning
def thump(f, t):
    pose = upright(0.35 * curve(f, [(0, 0), (6, 1), (30, 1), (36, 0)]))
    w = curve(f, [(0, 0), (6, 1), (30, 1), (36, 0)])
    lift = 0.0
    for start in (8, 16, 24):
        lift += curve(f, [(start - 5, 0), (start - 1, 1), (start + 1, 0)]) if start - 5 <= f <= start + 1 else 0
    put(pose, "foot1", HEEL[1] + Vector((0, 0.008 * lift, 0.034 * lift)))
    add(pose, "foot1", r=(30 * lift, 0, 0))
    add(pose, "hips", r=(0, -3 * lift, 0))
    add(pose, "head", r=(-8 * w, 0, 0))
    ears(pose, f, 14 * w, 14 * w, splay=-3 * w)
    paws_tucked(pose, 0.5 * w)
    return pose


make("thump", 36, thump)


# hop / bound: one leap in place (the game moves it). Crouch, push off with the feet planted, fly with the hind
# legs trailing then swinging through, forepaws reach and take the landing, ears and tail lagging behind.
def leap(N, height, reach):
    def fn(f, t):
        p = t
        pose = P()
        air = max(0.0, min(1.0, (p - 0.14) / 0.7))
        z = height * math.sin(math.pi * air)
        add(pose, "root", w=(0, 0, z))
        pitch = curve(p, [(0, 4), (0.14, -12 * reach), (0.34, -10 * reach), (0.62, 6 * reach), (0.8, 14 * reach), (0.92, 8), (1, 4)])
        add(pose, "hips", r=(pitch, 0, 0))
        add(pose, "chest", r=(curve(p, [(0, 6), (0.18, -10 * reach), (0.5, -4), (0.78, 10 * reach), (1, 6)]), 0, 0))
        add(pose, "neck", r=(-pitch * 0.4, 0, 0))
        add(pose, "head", r=(-pitch * 0.6, 0, 0))
        fy = curve(p, [(0, 0), (0.14, 0.012), (0.26, 0.055 * reach), (0.45, 0.05 * reach), (0.66, -0.02 * reach), (0.82, -0.012), (1, 0)])
        fz = curve(p, [(0, 0), (0.14, 0), (0.28, 0.018 * reach), (0.5, 0.03 * reach), (0.72, 0.012), (0.85, 0), (1, 0)])
        fr = curve(p, [(0, 0), (0.14, 30), (0.3, 62), (0.52, 24), (0.7, -22), (0.86, 0), (1, 0)])
        py = curve(p, [(0, 0), (0.16, 0.012), (0.35, 0.022), (0.6, -0.02 * reach), (0.74, -0.042 * reach), (0.82, -0.02), (1, 0)])
        pz = curve(p, [(0, 0), (0.12, 0.012), (0.3, 0.036), (0.55, 0.026), (0.74, 0.008), (0.8, 0), (1, 0)])
        for s in (-1, 1):
            planted = p < 0.14 or p > 0.86
            put(pose, f"foot{s}", HEEL[s] + Vector((0, fy, fz + (0 if planted else z))))
            add(pose, f"foot{s}", r=(fr, 0, 0))
            ground = curve(p, [(0.72, 1), (0.8, 0)]) if p > 0.5 else curve(p, [(0.02, 0), (0.14, 1)])
            put(pose, f"paw{s}", WRI[s] + Vector((0, py, pz + z * ground)))
            add(pose, f"paw{s}", r=(curve(p, [(0, 0), (0.3, 50), (0.66, -20), (0.82, 0)]), 0, 0))
        e = curve(p, [(0, -6), (0.16, -8), (0.34, -36 * reach), (0.62, -26 * reach), (0.82, -4), (0.9, 16), (1, -6)])
        et = curve(p, [(0, 4), (0.2, -10), (0.42, -34 * reach), (0.7, -10), (0.86, 14), (0.94, 24), (1, 4)])
        ears(pose, f, e, e * 0.92, et, et * 0.9)
        tail(pose, up=curve(p, [(0, 4), (0.14, 20), (0.4, -12), (0.66, -4), (0.84, 22), (1, 4)]),
             curl=curve(p, [(0, 2), (0.3, -10), (0.6, -6), (0.9, 14), (1, 2)]))
        return pose

    make(f"{'hop' if reach < 1.2 else 'bound'}", N, fn)


leap(16, 0.055, 1.0)
leap(16, 0.11, 1.45)


# binky: a playful straight-up leap with a twist and a kick
def binky(f, t):
    pose = P()
    air = max(0.0, min(1.0, (t - 0.18) / 0.64))
    z = 0.17 * math.sin(math.pi * air)
    crouch = curve(t, [(0, 0), (0.14, 1), (0.22, 0), (0.82, 0), (0.9, 1), (1, 0)])
    twist = math.sin(2 * math.pi * air) if 0 < air < 1 else 0
    add(pose, "root", w=(0, 0, z - 0.01 * crouch))
    add(pose, "hips", r=(-22 * math.sin(math.pi * air) + 6 * crouch, 22 * twist, 38 * twist))
    add(pose, "chest", r=(6 * crouch, -18 * twist, -22 * twist))
    add(pose, "head", r=(10 * math.sin(math.pi * air), -20 * twist, -26 * twist))
    for s in (-1, 1):
        kick = math.sin(math.pi * air) ** 2
        foot = at(pose, "hips", HEEL[s] + Vector((s * 0.012 * kick, 0.04 * kick + 0.03 * twist * s, 0.006)))
        put(pose, f"foot{s}", HEEL[s] if air in (0.0, 1.0) else foot)
        add(pose, f"foot{s}", r=(48 * kick, 0, 0))
        paw = at(pose, "chest", WRI[s] + Vector((0, -0.01 * kick, 0.035 * kick)))
        put(pose, f"paw{s}", WRI[s] if air in (0.0, 1.0) else paw)
        add(pose, f"ear{s}", r=(-30 * math.sin(math.pi * air) + 14 * crouch, 0, 24 * twist - s * 14 * kick))
        add(pose, f"eartip{s}", r=(-20 * math.sin(math.pi * air) + 22 * curve(t, [(0.8, 0), (0.9, 1), (1, 0)]), 0, 18 * twist))
    tail(pose, up=18 * math.sin(math.pi * air), side=-34 * twist)
    return pose


make("binky", 26, binky)


# sleep: curled low, head tucked, ears laid along its back, tail wrapped round, slow breathing and a dreaming twitch
def sleep(f, t):
    pose = P()
    br = math.sin(2 * math.pi * f / 45)
    add(pose, "root", w=(0, 0, -0.028 + 0.0012 * br))
    add(pose, "hips", r=(6, 0, 0))
    add(pose, "chest", r=(14 - 2.2 * br, 0, 12))
    add(pose, "neck", r=(12 + br, 0, 16))
    add(pose, "head", r=(24, 8, 20))
    tw = curve(f, [(50, 0), (52, 1), (55, 0), (57, 0.6), (60, 0)])
    ears(pose, f, -138, -134 + 26 * tw, -20, -18 + 18 * tw, splay=-6)
    for s in (-1, 1):
        put(pose, f"paw{s}", WRI[s] + Vector((0, 0.012, 0)))
    tail(pose, up=-8, side=-28, side2=-36)
    nose(pose, f, 15, 0.5)
    add(pose, "foot-1", r=(8 * tw, 0, 0))
    return shut(pose)


make("sleep", 90, sleep)

rig.animation_data.action = bpy.data.actions["sit"]
sc.frame_set(1)
md.show_viewport = True
tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
print("RESULT tris", tris, "verts", len(body.data.vertices), "bones", len(arm.bones), CLIP_LEN)

# ---------------------------------------------------------------- export
os.makedirs(os.path.join(ROOT, "export"), exist_ok=True)
out = os.path.join(ROOT, "export", "creature_hopper.glb")
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True)
body.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.export_scene.gltf(filepath=out, use_selection=True, export_format='GLB', export_skins=True, export_animations=True,
                          export_animation_mode='ACTIONS', export_vertex_color='ACTIVE', export_def_bones=False, export_force_sampling=True)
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
    sc.render.resolution_x, sc.render.resolution_y = 480, 380
    try:
        sc.eevee.taa_render_samples = 16
    except Exception:
        pass
    side, q3 = (0.85, -0.05, 0.25), (-0.55, -0.75, 0.32)
    arg = sys.argv[sys.argv.index("--shots") + 1] if "--shots" in sys.argv else "sit:1:q,graze:20:s,look:24:q,nibble:12:s,groom:20:q,groom:28:s,sniff:30:s,scratch:20:q,dig:12:s,stretch:24:s,thump:14:s,hop:8:s,bound:6:s,binky:14:q,sleep:1:q,sit:1:s"
    shots = [(c, int(f), side if v == "s" else q3) for c, f, v in (a.split(":") for a in arg.split(","))]
    os.makedirs(os.path.join(ROOT, "previews"), exist_ok=True)
    for i, (cl, f, cp) in enumerate(shots):
        rig.animation_data.action = bpy.data.actions[cl]
        sc.frame_set(f)
        cam.location = cp
        sc.render.filepath = os.path.join(ROOT, "previews", f"hop2_{i:02d}_{cl}{f}.png")
        bpy.ops.render.render(write_still=True)
    print("RESULT previews done")
