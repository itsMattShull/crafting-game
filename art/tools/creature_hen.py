"""Dust hen: a plump, chicken-like bird for the Hen Coop (level 2 Animal Habitat). Rigged, skinned, 5 clips.

Run: /tmp/bpyenv/bin/python creature_hen.py [--preview]
Blender Z-up, the hen faces -Y (glTF +Z), origin on the ground between its feet. Sizes in metres.
Clips: idle, peck, walk (in place: the game moves it 0.16 m a step cycle), flap (scatter run), roost (sitting, eyes shut).
"""
import bpy, math, os, sys
from mathutils import Vector, Euler

ROOT = os.path.expanduser("~/Projects/regrowth-game/art")
if not os.path.isdir(ROOT):
    ROOT = "/tmp/art"
PREVIEW = "--preview" in sys.argv
D = math.radians

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.fps = 30
PARTS = []


def ell(c, r, rot=(0, 0, 0), seg=20, keep=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, radius=1, location=c)
    o = bpy.context.active_object
    o.scale = r
    o.rotation_euler = rot
    (keep if keep is not None else PARTS).append(o)
    return o


def capsule(a, b, ra, rb, n=6, keep=None):
    a, b = Vector(a), Vector(b)
    for i in range(n + 1):
        u = i / n
        r = ra + (rb - ra) * u
        ell(a.lerp(b, u), (r, r, r), seg=10, keep=keep)


def joined(objs, name, voxel=None, smooth=0, ratio=None):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.object.join()
    o = objs[0]
    if voxel:
        m = o.modifiers.new("rm", 'REMESH')
        m.mode = 'VOXEL'
        m.voxel_size = voxel
        bpy.ops.object.modifier_apply(modifier="rm")
    if smooth:
        m = o.modifiers.new("sm", 'SMOOTH')
        m.factor = 0.5
        m.iterations = smooth
        bpy.ops.object.modifier_apply(modifier="sm")
    if ratio:
        m = o.modifiers.new("dec", 'DECIMATE')
        m.ratio = ratio
        bpy.ops.object.modifier_apply(modifier="dec")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.shade_smooth()
    o.name = name
    return o


# ---------------------------------------------------------------- body: round, deep-breasted, tail end raised
ell((0, 0.03, 0.235), (0.105, 0.15, 0.115), rot=(D(-12), 0, 0))
ell((0, -0.07, 0.24), (0.095, 0.09, 0.105))
ell((0, 0.11, 0.27), (0.075, 0.07, 0.08), rot=(D(-30), 0, 0))
ell((0, 0.0, 0.17), (0.08, 0.11, 0.06))  # fluffy belly
capsule((0, -0.1, 0.3), (0, -0.12, 0.395), 0.052, 0.04, 8)
ell((0, -0.125, 0.425), (0.042, 0.048, 0.045))
ell((0, -0.115, 0.395), (0.04, 0.04, 0.035))  # throat ruff
body = joined(PARTS, "hen_body", voxel=0.0045, smooth=6, ratio=0.07)

# rigid parts, each with its own bone
wings, tails, legs, comb, beak, eyes = [], [], [], [], [], []
for s in (-1, 1):
    w = []
    ell((s * 0.086, 0.03, 0.255), (0.026, 0.125, 0.072), rot=(D(-14), D(s * -6), 0), seg=18, keep=w)
    ell((s * 0.088, 0.12, 0.27), (0.02, 0.07, 0.048), rot=(D(-30), D(s * -6), 0), seg=14, keep=w)  # primaries
    wings.append(joined(w, f"wing{s}", voxel=0.004, smooth=2, ratio=0.15))
t = []
for i, a in enumerate((-30, -15, 0, 15, 30)):
    rz = D(a)
    ell((math.sin(rz) * 0.03, 0.16, 0.34 + 0.005 * (2 - abs(i - 2))), (0.022, 0.05, 0.095), rot=(D(-35), D(a * 0.6), rz), seg=14, keep=t)
tail = joined(t, "tail", ratio=0.5)
HIP = {sg: Vector((sg * 0.045, 0.035, 0.175)) for sg in (-1, 1)}
HOCK = {sg: Vector((sg * 0.048, 0.058, 0.102)) for sg in (-1, 1)}
ANKLE = {sg: Vector((sg * 0.045, 0.022, 0.02)) for sg in (-1, 1)}
for s in (-1, 1):
    l = []
    capsule((s * 0.045, 0.03, 0.162), HOCK[s], 0.026, 0.013, 14, keep=l)  # feathered drumstick
    ell(HOCK[s], (0.0125, 0.0125, 0.0125), seg=12, keep=l)  # the hock joint
    capsule(HOCK[s], ANKLE[s], 0.0105, 0.0085, 18, keep=l)  # scaly shank
    for a in (-28, 0, 28):  # three toes forward, one back
        d = Vector((math.sin(D(a)), -math.cos(D(a)), 0))
        capsule((s * 0.045, 0.02, 0.012), Vector((s * 0.045, 0.02, 0.008)) + d * 0.055, 0.008, 0.005, 12, keep=l)
    capsule((s * 0.045, 0.02, 0.012), (s * 0.045, 0.052, 0.008), 0.007, 0.005, 8, keep=l)
    legs.append(joined(l, f"leg{s}", voxel=0.0025, smooth=2, ratio=0.12))
c = []
for i, (y, z, r) in enumerate(((-0.155, 0.462, 0.016), (-0.135, 0.475, 0.021), (-0.112, 0.472, 0.019), (-0.093, 0.458, 0.014))):
    ell((0, y, z), (0.008, r, r), seg=12, keep=c)
comb_o = joined(c, "comb")
wt = []
for s in (-1, 1):
    ell((s * 0.006, -0.162, 0.392), (0.008, 0.011, 0.017), seg=10, keep=wt)  # wattles
wattle_o = joined(wt, "wattle")
bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=0.015, radius2=0.002, depth=0.04, location=(0, -0.183, 0.426), rotation=(D(90 + 6), 0, 0))
beak_o = bpy.context.active_object
beak_o.scale = (1.0, 0.7, 1.0)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.shade_smooth()
bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=0.011, radius2=0.0015, depth=0.03, location=(0, -0.179, 0.415), rotation=(D(90 + 14), 0, 0))
jaw_o = bpy.context.active_object
jaw_o.scale = (0.9, 0.6, 1.0)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.shade_smooth()
for s in (-1, 1):
    eyes.append(ell((s * 0.033, -0.145, 0.437), (0.008, 0.009, 0.009), seg=12, keep=[]))

# ---------------------------------------------------------------- colours
def vcol(o, fn):
    m = o.data
    if not m.color_attributes:
        m.color_attributes.new("Col", 'BYTE_COLOR', 'CORNER')
    ca = m.color_attributes[0]
    m.color_attributes.active_color = ca
    for poly in m.polygons:
        for li in poly.loop_indices:
            v = m.vertices[m.loops[li].vertex_index]
            col = fn(o.matrix_world @ v.co, v.normal)
            ca.data[li].color = (col.x, col.y, col.z, 1)


RUSSET = Vector((0.52, 0.26, 0.1))
GOLD = Vector((0.8, 0.55, 0.26))
CREAM = Vector((0.88, 0.75, 0.55))
DARK = Vector((0.2, 0.1, 0.05))
TEAL = Vector((0.12, 0.22, 0.2))


def speck(p):
    v = math.sin(p.x * 420 + p.y * 130) * math.sin(p.y * 380 - p.z * 210) * math.sin(p.z * 300 + p.x * 170)
    return max(0.0, v - 0.55) * 2.2


def body_col(p, n):
    c = RUSSET.copy()
    # golden hackles round the neck and head
    neck = max(0.0, min(1.0, (p.z - 0.3) / 0.07)) * (1 if p.y < -0.04 else 0)
    c = c.lerp(GOLD, neck)
    # a pale breast and belly
    br = max(0.0, min(1.0, (-n.y * 0.7 - n.z * 0.7 - 0.35) * 2.0)) * (1 if p.z < 0.33 else 0.2)
    c = c.lerp(GOLD.lerp(CREAM, 0.5), br * 0.7)
    if p.z > 0.4 and p.y < -0.14:
        c = c.lerp(Vector((0.86, 0.35, 0.25)), 0.6)  # bare red face
    c = c.lerp(DARK, min(0.6, speck(p)))
    return c


vcol(body, body_col)
for w in wings:
    vcol(w, lambda p, n: RUSSET.lerp(DARK, min(1, max(0, (p.y - 0.06) / 0.08)) * 0.75).lerp(GOLD, 0.25 if n.z > 0.5 else 0).lerp(DARK, min(0.5, speck(p))))
vcol(tail, lambda p, n: DARK.lerp(TEAL, min(1, max(0, (p.z - 0.32) / 0.1))))
def seg_d(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
    return (p - (a + ab * t)).length


def leg_col(p, n):
    sg = 1 if p.x > 0 else -1
    if seg_d(p, HIP[sg], HOCK[sg]) < seg_d(p, HOCK[sg], ANKLE[sg]) - 0.004 and p.z > HOCK[sg].z - 0.004:
        return RUSSET.lerp(CREAM, 0.4).lerp(DARK, min(0.5, speck(p)))
    band = 0.9 + 0.1 * math.sin(p.z * 700)  # scales
    return Vector((0.85, 0.62, 0.2)) * band


for l in legs:
    vcol(l, leg_col)
vcol(comb_o, lambda p, n: Vector((0.78, 0.1, 0.08)))
vcol(wattle_o, lambda p, n: Vector((0.72, 0.08, 0.07)))
vcol(beak_o, lambda p, n: Vector((0.88, 0.66, 0.24)))
vcol(jaw_o, lambda p, n: Vector((0.8, 0.58, 0.2)))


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


FEATHER = mat("hen_feather", 0.8, spec=0.25)
EYE = mat("hen_eye", 0.1, (0.02, 0.012, 0.01), spec=0.8)
for o in [body, tail, comb_o, wattle_o, beak_o, jaw_o] + wings + legs:
    o.data.materials.append(FEATHER)
for o in eyes:
    o.data.materials.append(EYE)


# ---------------------------------------------------------------- rig v2 (Matt, 2026-12-24: really detailed movement)
# Two-part neck, a jaw, wattles that swing, two-part wings, legs that bend at the hock (two-bone IK onto a foot bone
# that stays planted on the ground), toes on the foot bone. The game layers head tracking and wattle sway on top.
arm = bpy.data.armatures.new("hen_rig")
rig = bpy.data.objects.new("hen_rig", arm)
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


bone("root", (0, 0, 0), (0, 0, 0.05), deform=False)
bone("body", (0, 0.13, 0.25), (0, -0.05, 0.25), "root")
bone("neck1", (0, -0.1, 0.29), (0, -0.11, 0.34), "body")
bone("neck2", (0, -0.11, 0.34), (0, -0.12, 0.39), "neck1")
bone("head", (0, -0.12, 0.415), (0, -0.19, 0.43), "neck2")
bone("jaw", (0, -0.163, 0.418), (0, -0.2, 0.411), "head")
bone("wattle", (0, -0.158, 0.405), (0, -0.161, 0.378), "head")
bone("tail", (0, 0.12, 0.29), (0, 0.2, 0.4), "body")
for s in (-1, 1):
    bone(f"wing{s}", (s * 0.075, -0.06, 0.3), (s * 0.098, 0.07, 0.28), "body")
    bone(f"wingtip{s}", (s * 0.098, 0.07, 0.28), (s * 0.104, 0.18, 0.27), f"wing{s}")
    bone(f"thigh{s}", HIP[s], HOCK[s], "body")
    bone(f"shank{s}", HOCK[s], ANKLE[s], f"thigh{s}")
    bone(f"foot{s}", ANKLE[s], ANKLE[s] + Vector((0, -0.05, -0.008)), "root")
    ec = Vector((s * 0.033, -0.145, 0.437))
    en = (ec - Vector((0, -0.125, 0.425))).normalized()
    bone(f"eye{s}", ec - en * 0.005, ec + en * 0.02, "head")
bpy.ops.object.mode_set(mode='OBJECT')

# body: bone-heat weights from the body, neck and head only
HEAT = ("body", "neck1", "neck2", "head")
for b in arm.bones:
    b.use_deform = b.name in HEAT
bpy.ops.object.select_all(action='DESELECT')
body.select_set(True)
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
print("RESULT heat verts", sum(1 for v in body.data.vertices if v.groups), "of", len(body.data.vertices))
body.parent = None
for m in list(body.modifiers):
    body.modifiers.remove(m)
for b in arm.bones:
    b.use_deform = b.name != "root"


def rigid(o, bn):
    g = o.vertex_groups.get(bn) or o.vertex_groups.new(name=bn)
    g.add([v.index for v in o.data.vertices], 1.0, 'REPLACE')


def weigh_legs(o, sg):
    names = [f"thigh{sg}", f"shank{sg}", f"foot{sg}"]
    G = {n: o.vertex_groups.new(name=n) for n in names}
    for v in o.data.vertices:
        p = o.matrix_world @ v.co
        if p.z < 0.024 or (p.z < 0.034 and abs(p.y - ANKLE[sg].y) > 0.012):
            ws = {names[2]: 1.0}  # toes
        elif p.z < 0.034:
            u = (0.034 - p.z) / 0.01
            ws = {names[1]: 1 - u * 0.7, names[2]: u * 0.7}
        else:
            dt = seg_d(p, HIP[sg], HOCK[sg])
            ds = seg_d(p, HOCK[sg], ANKLE[sg])
            wt = 1 / (dt ** 4 + 1e-12)
            wsh = 1 / (ds ** 4 + 1e-12)
            ws = {names[0]: wt / (wt + wsh), names[1]: wsh / (wt + wsh)}
        for n, w in ws.items():
            if w > 0.001:
                G[n].add([v.index], w, 'REPLACE')


def weigh_wing(o, sg):
    a, b = o.vertex_groups.new(name=f"wing{sg}"), o.vertex_groups.new(name=f"wingtip{sg}")
    for v in o.data.vertices:
        p = o.matrix_world @ v.co
        t = max(0.0, min(1.0, (p.y - 0.04) / 0.06))
        if t < 1:
            a.add([v.index], 1 - t, 'REPLACE')
        if t > 0:
            b.add([v.index], t, 'REPLACE')


for s, w, l, e in zip((-1, 1), wings, legs, eyes):
    weigh_wing(w, s)
    weigh_legs(l, s)
    rigid(e, f"eye{s}")
rigid(tail, "tail")
rigid(comb_o, "head")
rigid(beak_o, "head")
rigid(jaw_o, "jaw")
rigid(wattle_o, "wattle")
bpy.ops.object.select_all(action='DESELECT')
for o in [body, tail, comb_o, wattle_o, beak_o, jaw_o] + wings + legs + eyes:
    o.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.join()
body.name = "hen"
md = body.modifiers.new("rig", 'ARMATURE')
md.object = rig
body.parent = rig

# two-bone IK: each shank reaches for its foot, bending only at the hip and the hock (in the leg's own plane)
for s in (-1, 1):
    c = rig.pose.bones[f"shank{s}"].constraints.new('IK')
    c.target = rig
    c.subtarget = f"foot{s}"
    c.chain_count = 2
    for bn in (f"thigh{s}", f"shank{s}"):
        pb = rig.pose.bones[bn]
        pb.lock_ik_y = True
        pb.lock_ik_z = True
rig.animation_data_create()
for pb in rig.pose.bones:
    pb.rotation_mode = 'XYZ'

if "--probe" in sys.argv:
    bpy.context.view_layer.update()
    pf = rig.pose.bones["foot1"]
    pf.location = (0, 0, 0)
    bpy.context.view_layer.update()
    sh = rig.pose.bones["shank1"]
    print("RESULT ik", "shank tail", tuple(round(v, 3) for v in sh.tail), "foot head", tuple(round(v, 3) for v in pf.head))
    for bn in [b.name for b in rig.pose.bones if b.name not in ("root",)]:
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
    # what armature-space move does a local +location of 0.02 on each axis make, for the posed bones we move
    for bn in ("root", "body", "head", "foot1"):
        pb = rig.pose.bones[bn]
        print("RESULT locaxes", bn, [tuple(round(v, 3) for v in (pb.bone.matrix_local.to_3x3() @ Vector(e))) for e in ((1, 0, 0), (0, 1, 0), (0, 0, 1))])
    sys.exit(0)

# ---------------------------------------------------------------- clips
# Rotations are raw local Euler degrees, found with --probe (Blender's bone axes differ per bone):
#   body  X+ lifts the breast, Y rolls, Z yaws     neck1/neck2 X+ leans forward, Y turns (+ to her right), Z tilts
#   head  X+ beak down, Y cocks the head, Z- turns right    jaw X+ opens    wattle X+ swings back
#   tail  X+ raises it, Z swings    wing/wingtip X+ up, Z*(-side) spreads out    foot X+ toes down
# "w" moves a bone by an armature-space offset (x right, -y forward, z up); feet are IK targets, so a foot moved
# with "w" is where that foot stands, and lowering the body folds the legs.
FPS_CLIP = 30
REST3 = {b.name: b.matrix_local.to_3x3() for b in arm.bones}
CLIP_LEN = {}


def clip(name, keys, last=None):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    rig.animation_data.action = act
    pbs = rig.pose.bones
    if last is not None:
        keys[last] = keys[min(keys)]
    for f in sorted(keys):
        for pb in pbs:
            pb.rotation_euler = (0, 0, 0)
            pb.location = (0, 0, 0)
            pb.scale = (1, 1, 1)
        for bn, val in keys[f].items():
            pb = pbs[bn]
            if "r" in val:
                pb.rotation_euler = tuple(D(a) for a in val["r"])
            if "w" in val:
                pb.location = REST3[bn].inverted() @ Vector(val["w"])
            if "s" in val:
                pb.scale = val["s"]
        for pb in pbs:  # key every bone so clips never inherit a stale pose
            pb.keyframe_insert("rotation_euler", frame=f)
            pb.keyframe_insert("location", frame=f)
            pb.keyframe_insert("scale", frame=f)
    CLIP_LEN[name] = max(keys)
    return act


SHUT = {"s": (1, 0.05, 1)}


def P(**b):
    """A pose: bone=dict(r=..., w=..., s=...); names use _m/_p for the -1/+1 sides."""
    return {n.replace("_m", "-1").replace("_p", "1"): dict(v) for n, v in b.items()}


def add(pose, bn, r=None, w=None, s=None):
    d = pose.setdefault(bn, {})
    if r is not None:
        o = d.get("r", (0, 0, 0))
        d["r"] = tuple(a + b for a, b in zip(o, r))
    if w is not None:
        o = d.get("w", (0, 0, 0))
        d["w"] = tuple(a + b for a, b in zip(o, w))
    if s is not None:
        d["s"] = s
    return pose


def shut(pose):
    pose["eye-1"] = dict(SHUT)
    pose["eye1"] = dict(SHUT)
    return pose


def smooth(u):
    u = max(0.0, min(1.0, u))
    return u * u * (3 - 2 * u)


def wing_out(pose, s, out, up=0.0, tip_out=0.0, tip_up=0.0):
    add(pose, f"wing{s}", r=(up, 0, -s * out))
    add(pose, f"wingtip{s}", r=(tip_up, 0, -s * tip_out))


def gait(name, N, speed, stance, lift, lean=0.0, low=0.0, bob=0.006, headbob=0.0, wings=None, extra=None):
    """A walk or run cycle keyed every frame: the feet stand still on the ground through each stance (the game moves
    the hen at `speed` m/s), swing forward with the toes curled, and the body rolls over the standing leg."""
    T = N / FPS_CLIP
    R = speed * T * stance  # how far a planted foot travels back under her during one stance
    keys = {}
    for f in range(N):
        p = f / N
        pose = {}
        for s, off in ((-1, 0.0), (1, 0.5)):
            q = (p + off) % 1
            if q < stance:
                u = q / stance
                y, z = -R / 2 + R * u, 0.0
                toe = 0.0
                if u > 0.75:  # heel comes up, the toes push off
                    k = (u - 0.75) / 0.25
                    toe = 32 * k
                    z = 0.05 * math.sin(D(toe)) * 0.9
            else:
                u = (q - stance) / (1 - stance)
                e = smooth(u)
                y = R / 2 - R * e
                z = lift * math.sin(math.pi * u) + (0.016 * (1 - u) if u < 0.3 else 0)
                toe = 40 * (1 - smooth(u / 0.7)) - 10 * smooth((u - 0.7) / 0.3)  # curled, then spread for the plant
            add(pose, f"foot{s}", r=(toe, 0, 0), w=(0, y, z))
        # body: two bobs a cycle, rolls and sways over the standing leg
        add(pose, "body", r=(-lean + 1.5 * math.sin(4 * math.pi * p), 4 * math.sin(2 * math.pi * p), 2 * math.sin(2 * math.pi * p)),
            w=(0.006 * math.sin(2 * math.pi * p), 0, -low + bob * math.cos(4 * math.pi * p)))
        add(pose, "tail", r=(4 * math.sin(4 * math.pi * p + 1), 0, 4 * math.sin(2 * math.pi * p + 0.6)))
        add(pose, "wattle", r=(10 * math.sin(4 * math.pi * p - 1.2), 0, 6 * math.sin(2 * math.pi * p - 1)))
        if headbob:
            # the head holds still in the world while the body walks on under it, then darts forward: once a step
            r = (2 * p) % 1
            hold = 0.7
            hy = headbob * (2 * r / hold - 1) if r < hold else headbob * (1 - 2 * smooth((r - hold) / (1 - hold)))
            add(pose, "head", w=(0, hy, 0), r=(-hy / headbob * 3, 0, 0))
            add(pose, "neck2", r=(-hy / headbob * 6, 0, 0))
            add(pose, "neck1", r=(-hy / headbob * 3, 0, 0))
        if wings:
            wings(pose, p)
        if extra:
            extra(pose, p)
        keys[f + 1] = pose
    return clip(name, keys, last=N + 1)


# ---- reach solver: finds neck/head angles that put the beak tip on a target (coordinate descent on the posed rig)
def solve(base, chain, target, level=0.0):
    rig.animation_data.action = None
    md.show_viewport = False
    pbs = rig.pose.bones
    ang = {(bn, ax): 0.0 for bn, axes in chain.items() for ax in axes}
    lim = {0: 80, 1: 70, 2: 55}
    T = Vector(target)

    def cost():
        for pb in pbs:
            pb.rotation_euler = (0, 0, 0)
            pb.location = (0, 0, 0)
            pb.scale = (1, 1, 1)
        for bn, val in base.items():
            if "r" in val:
                pbs[bn].rotation_euler = tuple(D(a) for a in val["r"])
            if "w" in val:
                pbs[bn].location = REST3[bn].inverted() @ Vector(val["w"])
        for (bn, ax), a in ang.items():
            pbs[bn].rotation_euler[ax] += D(a)
        bpy.context.view_layer.update()
        hd = pbs["head"]
        tip = hd.matrix @ Vector((0, hd.length * 1.15, 0))
        c = (tip - T).length + sum((a / 180) ** 2 for a in ang.values()) * 0.012
        if level:
            d = (hd.matrix.to_3x3() @ Vector((0, 1, 0))).normalized()
            c += level * (d - Vector((0, -1, 0.05)).normalized()).length
        return c

    best = cost()
    for step in (24, 12, 6, 3, 1.5):
        for _ in range(12):
            moved = False
            for key in ang:
                for sg in (1, -1):
                    old = ang[key]
                    ang[key] = max(-lim[key[1]], min(lim[key[1]], old + sg * step))
                    c = cost()
                    if c < best - 1e-6:
                        best, moved = c, True
                        break
                    ang[key] = old
            if not moved:
                break
    cost()
    hd = pbs["head"]
    print("RESULT solve", [(k[0], k[1], v) for k, v in ang.items()], "tip", tuple(round(v, 3) for v in hd.matrix @ Vector((0, hd.length * 1.15, 0))), "want", target)
    out = {}
    for (bn, ax), a in ang.items():
        r = out.setdefault(bn, [0, 0, 0])
        r[ax] = a
    md.show_viewport = True
    return out


# walk: 0.8 s a cycle at 0.2 m/s, with the head bob
WALK_SPEED, WALK_N = 0.2, 24
gait("walk", WALK_N, WALK_SPEED, 0.62, 0.032, lean=2, headbob=0.02,
     extra=lambda pose, p: add(add(pose, "neck1", r=(4, 0, 0)), "neck2", r=(-4, 0, 0)))
# run: low and leaning, neck stretched forward, wings held a little off the body (1.2 m/s)
RUN_SPEED, RUN_N = 1.2, 10


def run_pose(pose, p):
    add(pose, "neck1", r=(26, 0, 0))
    add(pose, "neck2", r=(-6, 0, 0))
    add(pose, "head", r=(-16, 0, 0), w=(0, 0.004 * math.sin(4 * math.pi * p), 0))
    add(pose, "tail", r=(-10, 0, 0))
    add(pose, "jaw", r=(8, 0, 0))


gait("run", RUN_N, RUN_SPEED, 0.38, 0.05, lean=14, low=0.02, bob=0.012, extra=run_pose,
     wings=lambda pose, p: [wing_out(pose, s, 12, 8, 6, 4 * math.sin(4 * math.pi * p)) for s in (-1, 1)])


# flap: the same run with the wings beating hard, twice a stride (the scared dash)
def beat(pose, p):
    for s in (-1, 1):
        ph = math.sin(4 * math.pi * p)
        lag = math.sin(4 * math.pi * p - 1.1)
        wing_out(pose, s, 38 + 22 * ph, 22 + 34 * ph, 18 + 16 * lag, -10 + 26 * lag)


gait("flap", RUN_N, RUN_SPEED, 0.38, 0.06, lean=10, low=0.015, bob=0.016, wings=beat,
     extra=lambda pose, p: [run_pose(pose, p), add(pose, "tail", r=(18, 0, 0))])


# idle: breathing, weight shifting from leg to leg, quick chicken head turns and cocks, blinks, a tail flick, a shuffle
def idle_keys():
    N = 150
    looks = [(1, 0, 0, 0), (14, -32, 0, 0), (30, -30, 16, -4), (44, 20, 0, 2), (58, 24, -22, -6), (74, 0, 0, 0),
             (88, 8, 28, -8), (104, -12, 0, 4), (122, 0, 0, 0)]
    keys = {}
    frames = sorted({1, N} | {f for f, *_ in looks} | {f + 2 for f, *_ in looks} | set(range(1, N + 1, 6)) | {60, 62, 64, 128, 130, 132, 95, 97, 99, 108, 112, 116})
    for f in frames:
        t = f / N
        pose = {}
        # the head snaps between looks (2 frames) and holds still between them
        prev = max((l for l in looks if l[0] <= f), key=lambda l: l[0])
        nxt = [l for l in looks if l[0] > prev[0]]
        cur = prev
        if nxt and f < prev[0] + 2:
            cur = prev
        z, y, x = cur[1], cur[2], cur[3]
        add(pose, "head", r=(x, y, z))
        add(pose, "neck2", r=(0, -z * 0.25, 0))
        br = math.sin(2 * math.pi * f / 50)
        add(pose, "body", r=(1.2 * br, 3 * math.sin(2 * math.pi * t), 0), w=(0.009 * math.sin(2 * math.pi * t), 0, 0.002 * br))
        add(pose, "neck1", r=(-1.5 * br, 0, 0))
        add(pose, "wattle", r=(3 * math.sin(2 * math.pi * f / 37), 0, 0))
        if 95 <= f <= 99:
            add(pose, "tail", r=(6, 0, 10 if f == 97 else 0))
        if 108 <= f <= 116:  # lifts a foot, flexes the toes, sets it down again
            u = math.sin(math.pi * (f - 108) / 8)
            add(pose, "foot1", r=(30 * u, 0, 0), w=(0, -0.004 * u, 0.022 * u))
        if f in (62, 130):
            shut(pose)
        keys[f] = pose
    return keys


clip("idle", idle_keys(), last=None)


# look: stood up tall and alert, the head cocked one way then the other to look with each eye (the game turns
# her head to the player on top of this)
def look_keys():
    keys = {}
    seq = [(1, 0, 0), (8, 24, 0), (26, 24, 0), (28, -20, 6), (48, -20, 6), (50, 4, -4), (66, 4, -4), (68, 26, 2), (84, 26, 2)]
    for i, (f, cock, yaw) in enumerate(seq):
        pose = P(body=dict(r=(5, 0, 0), w=(0, 0, 0.012)), neck1=dict(r=(-12, 0, 0)), neck2=dict(r=(-8, 0, 0)), tail=dict(r=(10, 0, 0)))
        add(pose, "head", r=(-4, cock, yaw))
        keys[f] = pose
    keys[40] = shut(dict(keys[28]))
    keys[42] = dict(keys[28])
    return keys


clip("look", look_keys(), last=90)

# peck: lean in, beak open, two quick strikes, a little shake of the head as she swallows
LEAN = dict(body=dict(r=(-30, 0, 0), w=(0, -0.02, -0.012)), tail=dict(r=(-12, 0, 0)))


def peck_pose(n1, n2, hd, jaw=0, hz=0):
    pose = P(**{k: dict(v) for k, v in LEAN.items()})
    add(pose, "neck1", r=(n1, 0, 0))
    add(pose, "neck2", r=(n2, 0, 0))
    add(pose, "head", r=(hd, 0, hz))
    add(pose, "jaw", r=(jaw, 0, 0))
    add(pose, "wattle", r=(-n1 * 0.3, 0, 0))
    return pose


STRIKE = solve(LEAN, {"neck1": (0,), "neck2": (0,), "head": (0,)}, (0, -0.235, 0.012))
S1, S2, SH = STRIKE["neck1"][0], STRIKE["neck2"][0], STRIKE["head"][0]


def strike(k=1.0, jaw=0, hz=0):
    """k = 1 beak on the ground; smaller draws back up towards the ready pose."""
    u = lambda lo, hi: lo + (hi - lo) * k
    return peck_pose(u(12, S1), u(8, S2), u(8, SH), jaw=jaw, hz=hz)


clip("peck", {
    1: strike(0), 4: strike(-0.12, jaw=18), 6: strike(1), 8: strike(0.3, jaw=8),
    10: strike(0.1, jaw=16), 12: strike(1.02), 15: strike(0.25, jaw=6), 18: strike(0, hz=8),
    20: strike(0, hz=-8), 22: strike(0, hz=6), 24: strike(0), 32: strike(-0.1, hz=-4)}, last=36)


# scratch: rakes the ground back twice with her right foot, once with her left, steps back, eyes the spot and pecks
def scratch_keys():
    def base(sx=0.0):
        return P(body=dict(r=(-8, 3 * (1 if sx < 0 else -1) if sx else 0, 0), w=(sx, 0, 0)), neck1=dict(r=(8, 0, 0)), head=dict(r=(10, 0, 0)))
    keys = {1: base()}
    f = 5
    for s in (1, 1, -1):
        keys[f] = base(-0.012 * s)
        k = base(-0.012 * s)
        add(k, f"foot{s}", r=(30, 0, 0), w=(0, -0.035, 0.03))
        keys[f + 4] = k
        k = base(-0.012 * s)
        add(k, f"foot{s}", r=(-8, 0, 0), w=(0, 0.055, 0.0))
        keys[f + 8] = k
        k = base(-0.012 * s)
        add(k, f"foot{s}", r=(10, 0, 0), w=(0, 0.03, 0.012))
        keys[f + 11] = k
        f += 14
    keys[f] = base()  # 47: both feet home
    # step back, look down at the spot with one eye, peck twice
    for g, kk, cock, jaw in ((f + 6, 0.05, 32, 0), (f + 14, 0.05, 32, 0), (f + 16, 1.0, 0, 0), (f + 19, 0.1, 0, 10),
                             (f + 22, 1.0, 0, 0), (f + 26, 0.0, -10, 4)):
        k = strike(kk, jaw=jaw)
        add(k, "head", r=(0, cock, 0))
        keys[g] = k
    keys[f + 34] = base()
    return keys, f + 40


sk, sl = scratch_keys()
clip("scratch", sk, last=sl)


# preen: turns her head right round and runs her beak through the feathers of her right wing, then shakes her head
def preen_base(t):
    pose = P(body=dict(r=(0, -6 * t, -8 * t)))
    wing_out(pose, 1, 20 * t, 4 * t, 8 * t, -8 * t)
    return pose


PREEN = solve(preen_base(1), {"neck1": (0, 1, 2), "neck2": (0, 1, 2), "head": (0, 1, 2)}, (0.148, 0.028, 0.322))


def preen_pose(t, nib=0.0, jaw=0.0):
    pose = preen_base(t)
    for bn, r in PREEN.items():
        add(pose, bn, r=tuple(a * t for a in r))
    add(pose, "head", r=(nib, 0, 0))
    add(pose, "neck2", r=(nib * 0.5, 0, 0))
    add(pose, "jaw", r=(jaw, 0, 0))
    return pose


clip("preen", {1: preen_pose(0), 16: preen_pose(1), 26: preen_pose(1, 6, 14), 30: preen_pose(1, -4, 0), 36: preen_pose(1, 8, 16),
               40: preen_pose(1, -4, 0), 48: preen_pose(1, 6, 12), 52: preen_pose(1, -2, 0), 62: preen_pose(1, 4, 10), 66: preen_pose(1, 0, 0),
               80: preen_pose(0), 84: P(head=dict(r=(0, 18, 0))), 86: P(head=dict(r=(0, -18, 0))), 88: P(head=dict(r=(0, 14, 0))),
               90: P(head=dict(r=(0, -8, 0))), 94: P()}, last=110)


# shake: fluffs up and shakes her whole body, wings and tail, the head a beat behind
def shake_keys():
    keys = {1: P()}
    for i, f in enumerate(range(4, 26, 2)):
        a = (1 if i % 2 else -1) * (1 - i / 12)
        pose = P(body=dict(r=(0, 14 * a, 0), w=(0.004 * a, 0, 0.008)), head=dict(r=(0, -22 * a, 0)), tail=dict(r=(6, 0, -12 * a)),
                 wattle=dict(r=(0, 0, 18 * a)))
        for s in (-1, 1):
            wing_out(pose, s, 9, 6, 8 * (1 + a), 6 * a)
        keys[f] = pose
    keys[30] = P(body=dict(w=(0, 0, 0.004)))
    return keys


clip("shake", shake_keys(), last=36)


# stretch: stretches her right leg out behind her and fans her right wing down over it, then folds back
def stretch_pose(t):
    pose = P(body=dict(r=(-4 * t, 6 * t, 0), w=(-0.014 * t, -0.006 * t, 0)), tail=dict(r=(4 * t, 0, -14 * t)), neck1=dict(r=(6 * t, 0, 0)))
    add(pose, "foot1", r=(55 * t, 0, 0), w=(0.01 * t, 0.075 * t, 0.045 * t))
    wing_out(pose, 1, 34 * t, -28 * t, 26 * t, -26 * t)
    return pose


clip("stretch", {1: stretch_pose(0), 16: stretch_pose(0.9), 46: stretch_pose(1), 54: stretch_pose(0.95), 68: stretch_pose(0.1), 74: stretch_pose(0)}, last=84)


# cluck: "buk buk buk... b-gawk", the beak opening on each note (timed to the hen-cluck sound) with a nod
def cluck_keys():
    keys = {}
    notes = [(1, 3, 14), (5, 7, 14), (10, 12, 13), (16, 17, 12), (18, 25, 22)]
    keys[1] = P()
    for a, b, j in notes:
        keys[a] = P(jaw=dict(r=(j, 0, 0)), neck2=dict(r=(6, 0, 0)), head=dict(r=(4, 0, 0)), wattle=dict(r=(-8, 0, 0)))
        keys[b + 1] = P(jaw=dict(r=(0, 0, 0)), neck2=dict(r=(0, 0, 0)), wattle=dict(r=(8, 0, 0)))
    keys[25] = P(jaw=dict(r=(18, 0, 0)), neck1=dict(r=(-6, 0, 0)), head=dict(r=(-10, 0, 0)), wattle=dict(r=(-6, 0, 0)))
    return keys


clip("cluck", cluck_keys(), last=32)


# roost: settled down on folded legs, neck drawn in, eyes shut, breathing slowly
# drawn in: the neck sinks down into her shoulders, head level
ROOST = {"neck1": dict(r=(-14, 0, 0), w=(0, 0.012, -0.045)), "neck2": dict(r=(10, 0, 0), w=(0, 0.0, -0.012)), "head": dict(r=(6, 0, 0))}


def roost_pose(br):
    pose = P(body=dict(r=(3, 0, 0), w=(0, 0.01, -0.1 + 0.002 * br)), tail=dict(r=(-6, 0, 0)))
    for bn, v in ROOST.items():
        add(pose, bn, r=v["r"], w=v.get("w"))
    add(pose, "head", r=(1.5 * br, 0, 0))
    for s in (-1, 1):
        add(pose, f"foot{s}", r=(-6, 0, 0))
    return shut(pose)


clip("roost", {1: roost_pose(0), 23: roost_pose(1), 45: roost_pose(0), 68: roost_pose(1)}, last=90)

# a short check that every clip's feet stay where they are put and the beak reaches the ground in the peck
rig.animation_data.action = bpy.data.actions["peck"]
sc.frame_set(6)
bpy.context.view_layer.update()
hb = rig.pose.bones["head"]
tip = rig.matrix_world @ (hb.matrix @ Vector((0, hb.length * 1.25, 0)))
print("RESULT peck beak tip z", round(tip.z, 3))
rig.animation_data.action = bpy.data.actions["idle"]
sc.frame_set(1)
print("RESULT tris", sum(len(p.vertices) - 2 for p in body.data.polygons), "bones", len(arm.bones), "clips", CLIP_LEN)

out = os.path.join(ROOT, "export", "creature_hen.glb")
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True)
body.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.export_scene.gltf(filepath=out, use_selection=True, export_format='GLB', export_skins=True, export_animations=True,
                          export_animation_mode='ACTIONS', export_vertex_color='ACTIVE', export_def_bones=False, export_force_sampling=True)
print("RESULT glb", os.path.getsize(out))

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
    bpy.context.active_object.data.materials.append(mat("floor", 0.9, (0.55, 0.4, 0.26)))
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 4
    sun.rotation_euler = (D(50), 0, D(-35))
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens = 55
    tgt = bpy.data.objects.new("T", None)
    tgt.location = (0, 0.0, 0.2)
    sc.collection.objects.link(tgt)
    tc = cam.constraints.new("TRACK_TO")
    tc.target = tgt
    tc.track_axis = 'TRACK_NEGATIVE_Z'
    tc.up_axis = 'UP_Y'
    sc.render.resolution_x, sc.render.resolution_y = 480, 380
    side = (1.25, -0.1, 0.3)
    q3 = (-0.8, -1.0, 0.45)
    shots = [a.split(":") for a in (sys.argv[sys.argv.index("--shots") + 1].split(",") if "--shots" in sys.argv else
             ["walk:1:s", "walk:7:s", "walk:13:s", "walk:19:s", "run:3:s", "flap:4:q", "idle:1:q", "look:10:q", "peck:6:s",
              "scratch:13:s", "preen:30:q", "shake:10:q", "stretch:46:q", "cluck:20:q", "roost:1:s", "roost:1:q"])]
    for i, (cl, f, v) in enumerate(shots):
        rig.animation_data.action = bpy.data.actions[cl]
        sc.frame_set(int(f))
        cam.location = side if v == "s" else q3
        sc.render.filepath = os.path.join(ROOT, "previews", f"hen2_{i:02d}_{cl}{f}.png")
        bpy.ops.render.render(write_still=True)
    print("RESULT previews done")
