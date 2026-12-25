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
for s in (-1, 1):
    l = []
    capsule((s * 0.045, 0.03, 0.15), (s * 0.045, 0.02, 0.03), 0.017, 0.01, 18, keep=l)  # shank
    ell((s * 0.045, 0.035, 0.155), (0.03, 0.032, 0.04), seg=12, keep=l)  # feathered thigh top
    for a in (-28, 0, 28):  # three toes forward, one back
        d = Vector((math.sin(D(a)), -math.cos(D(a)), 0))
        capsule((s * 0.045, 0.02, 0.012), Vector((s * 0.045, 0.02, 0.008)) + d * 0.055, 0.008, 0.005, 12, keep=l)
    capsule((s * 0.045, 0.02, 0.012), (s * 0.045, 0.055, 0.008), 0.007, 0.005, 8, keep=l)
    legs.append(joined(l, f"leg{s}", voxel=0.0025, smooth=2, ratio=0.12))
c = []
for i, (y, z, r) in enumerate(((-0.155, 0.462, 0.016), (-0.135, 0.475, 0.021), (-0.112, 0.472, 0.019), (-0.093, 0.458, 0.014))):
    ell((0, y, z), (0.008, r, r), seg=12, keep=c)
for s in (-1, 1):
    ell((s * 0.006, -0.162, 0.392), (0.008, 0.011, 0.017), seg=10, keep=c)  # wattles
comb_o = joined(c, "comb")
bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=0.015, radius2=0.002, depth=0.04, location=(0, -0.183, 0.424), rotation=(D(90 + 8), 0, 0))
beak_o = bpy.context.active_object
beak_o.scale = (1.0, 0.8, 1.0)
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
for l in legs:
    vcol(l, lambda p, n: Vector((0.85, 0.62, 0.2)) if p.z < 0.14 else RUSSET.lerp(CREAM, 0.4))
vcol(comb_o, lambda p, n: Vector((0.78, 0.1, 0.08)))
vcol(beak_o, lambda p, n: Vector((0.88, 0.66, 0.24)))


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
for o in [body, tail, comb_o, beak_o] + wings + legs:
    o.data.materials.append(FEATHER)
for o in eyes:
    o.data.materials.append(EYE)

# ---------------------------------------------------------------- rig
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
bone("neck", (0, -0.1, 0.29), (0, -0.12, 0.39), "body")
bone("head", (0, -0.12, 0.415), (0, -0.19, 0.43), "neck")
for s in (-1, 1):
    bone(f"wing{s}", (s * 0.075, -0.06, 0.3), (s * 0.105, 0.14, 0.27), "body")
    bone(f"leg{s}", (s * 0.045, 0.03, 0.16), (s * 0.045, 0.022, 0.015), "body")
    ec = Vector((s * 0.033, -0.145, 0.437))
    en = (ec - Vector((0, -0.125, 0.425))).normalized()
    bone(f"eye{s}", ec - en * 0.005, ec + en * 0.02, "head")
bone("tail", (0, 0.12, 0.29), (0, 0.2, 0.4), "body")
bpy.ops.object.mode_set(mode='OBJECT')

# body: bone-heat weights from body/neck/head only
for b in arm.bones:
    b.use_deform = b.name in ("body", "neck", "head")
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
    g = o.vertex_groups.new(name=bn)
    g.add([v.index for v in o.data.vertices], 1.0, 'REPLACE')


for s, w, l, e in zip((-1, 1), wings, legs, eyes):
    rigid(w, f"wing{s}")
    rigid(l, f"leg{s}")
    rigid(e, f"eye{s}")
rigid(tail, "tail")
rigid(comb_o, "head")
rigid(beak_o, "head")
bpy.ops.object.select_all(action='DESELECT')
for o in [body, tail, comb_o, beak_o] + wings + legs + eyes:
    o.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.join()
body.name = "hen"
md = body.modifiers.new("rig", 'ARMATURE')
md.object = rig
body.parent = rig

# ---------------------------------------------------------------- clips (degrees; signs: +X on a bone pointing
# forward/down tips it down/back, on a bone pointing back tips it up)
rig.animation_data_create()
for pb in rig.pose.bones:
    pb.rotation_mode = 'XYZ'


def clip(name, keys):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    rig.animation_data.action = act
    pbs = rig.pose.bones
    for f in sorted(keys):
        for pb in pbs:
            pb.rotation_euler = (0, 0, 0)
            pb.location = (0, 0, 0)
            pb.scale = (1, 1, 1)
        for bn, val in keys[f].items():
            pb = pbs[bn]
            if isinstance(val, dict):
                if "r" in val:
                    pb.rotation_euler = tuple(D(a) for a in val["r"])
                if "l" in val:
                    pb.location = val["l"]
                if "s" in val:
                    pb.scale = val["s"]
            else:
                pb.rotation_euler = tuple(D(a) for a in val)
        for pb in pbs:  # key every bone so clips never inherit a stale pose
            pb.keyframe_insert("rotation_euler", frame=f)
            pb.keyframe_insert("location", frame=f)
            pb.keyframe_insert("scale", frame=f)
    return act


OPEN = {"eye-1": {"s": (1, 1, 1)}, "eye1": {"s": (1, 1, 1)}}
SHUT = {"eye-1": {"s": (1, 0.05, 1)}, "eye1": {"s": (1, 0.05, 1)}}


def k(**b):
    out = dict(OPEN)
    out.update({n.replace("_m", "-1").replace("_p", "1"): v for n, v in b.items()})
    return out


def closed(keys):
    keys[min(keys) * 0 + max(keys)] = keys[min(keys)]
    return keys


# idle: stand, look about with quick chicken head turns, a blink, a tail flick
idle = {
    1: k(neck=(0, 0, 0), head=(0, 0, 0)),
    10: k(neck=(0, 0, 0), head=(0, 0, 30)),
    22: k(neck=(0, 0, 0), head=(0, 0, 30)),
    25: k(neck=(-6, 0, 0), head=(4, 0, -26)),
    40: k(neck=(-6, 0, 0), head=(4, 0, -26), tail=(6, 0, 0)),
    44: k(neck=(-6, 0, 0), head=(4, 0, -26), tail=(0, 0, 0), eye_m={"s": (1, 0.05, 1)}, eye_p={"s": (1, 0.05, 1)}),
    47: k(neck=(-4, 0, 0), head=(2, 0, -22)),
    70: k(neck=(0, 0, 0), head=(0, 0, 0)),
}
idle[90] = idle[1]
clip("idle", idle)

# peck: lean in and peck the ground twice
P = dict(body=(-36, 0, 0), tail=(-24, 0, 0), leg_m=(-36, 0, 0), leg_p=(-36, 0, 0), root={"l": (0, 0.05, 0)})
peck = {
    1: k(**P, neck=(20, 0, 0), head=(10, 0, 0)),
    6: k(**P, neck=(48, 0, 0), head=(30, 0, 0)),
    9: k(**P, neck=(28, 0, 0), head=(14, 0, 0)),
    13: k(**P, neck=(50, 0, 0), head=(32, 0, 0)),
    18: k(**P, neck=(20, 0, 0), head=(10, 0, 4)),
    28: k(**P, neck=(16, 0, 0), head=(8, 0, -8)),
}
peck[36] = peck[1]
clip("peck", peck)

# walk: alternating legs, a bob, the head held still then thrust forward each step (0.6 s, 18 frames)
walk = {
    1: k(body=(-4, 0, 0), leg_m=(-26, 0, 0), leg_p=(22, 0, 0), neck=(-10, 0, 0), root={"l": (0, 0.0, 0)}),
    5: k(body=(-4, 0, 0), leg_m=(-8, 0, 0), leg_p=(6, 0, 0), neck=(6, 0, 0), root={"l": (0, 0.012, 0)}),
    10: k(body=(-4, 0, 0), leg_m=(22, 0, 0), leg_p=(-26, 0, 0), neck=(-10, 0, 0), root={"l": (0, 0.0, 0)}),
    14: k(body=(-4, 0, 0), leg_m=(6, 0, 0), leg_p=(-8, 0, 0), neck=(6, 0, 0), root={"l": (0, 0.012, 0)}),
}
walk[19] = walk[1]
clip("walk", walk)

# flap: running with wings out and beating (0.4 s)
F = dict(body=(-12, 0, 0), neck=(-14, 0, 0), tail=(10, 0, 0))
flap = {
    1: k(**F, wing_m=(10, 0, 55), wing_p=(10, 0, -55), leg_m=(-34, 0, 0), leg_p=(30, 0, 0), root={"l": (0, 0.0, 0)}),
    4: k(**F, wing_m=(-10, 0, 20), wing_p=(-10, 0, -20), leg_m=(0, 0, 0), leg_p=(0, 0, 0), root={"l": (0, 0.03, 0)}),
    7: k(**F, wing_m=(10, 0, 55), wing_p=(10, 0, -55), leg_m=(30, 0, 0), leg_p=(-34, 0, 0), root={"l": (0, 0.0, 0)}),
    10: k(**F, wing_m=(-10, 0, 20), wing_p=(-10, 0, -20), leg_m=(0, 0, 0), leg_p=(0, 0, 0), root={"l": (0, 0.03, 0)}),
}
flap[13] = flap[1]
clip("flap", flap)

# roost: settled down on its legs, head drawn in, eyes shut, slow breathing
R = dict(root={"l": (0, -0.115, 0)}, leg_m={"s": (1, 0.25, 1)}, leg_p={"s": (1, 0.25, 1)}, tail=(-4, 0, 0), eye_m={"s": (1, 0.05, 1)}, eye_p={"s": (1, 0.05, 1)})
roost = {1: k(**R, body=(4, 0, 0), neck=(-20, 0, 0), head=(16, 0, 0)), 45: k(**R, body=(6, 0, 0), neck=(-22, 0, 0), head=(18, 0, 0))}
roost[90] = roost[1]
clip("roost", roost)

rig.animation_data.action = bpy.data.actions["idle"]
sc.frame_set(1)
print("RESULT tris", sum(len(p.vertices) - 2 for p in body.data.polygons), "bones", len(arm.bones))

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
    tgt.location = (0, 0.0, 0.22)
    sc.collection.objects.link(tgt)
    tc = cam.constraints.new("TRACK_TO")
    tc.target = tgt
    tc.track_axis = 'TRACK_NEGATIVE_Z'
    tc.up_axis = 'UP_Y'
    sc.render.resolution_x, sc.render.resolution_y = 720, 560
    shots = [("idle", 1, (-0.8, -1.0, 0.45)), ("idle", 1, (1.2, 0.0, 0.35)), ("peck", 6, (-0.8, -1.0, 0.45)),
             ("walk", 1, (1.2, -0.3, 0.35)), ("flap", 1, (-0.8, -1.0, 0.5)), ("roost", 1, (-0.8, -1.0, 0.5))]
    for i, (cl, f, cp) in enumerate(shots):
        rig.animation_data.action = bpy.data.actions[cl]
        sc.frame_set(f)
        cam.location = cp
        sc.render.filepath = os.path.join(ROOT, "previews", f"hen_{i}_{cl}.png")
        bpy.ops.render.render(write_still=True)
    print("RESULT previews done")
