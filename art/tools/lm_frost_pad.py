"""The Frost Spine landing platform the player builds for the Seed Ark, the marker stakes on its site before that,
and the console post beside it.
blender -b --python lm_frost_pad.py -- <out.glb> <ao.png> [preview.png]
(or `python lm_frost_pad.py -- ...` with the bpy module)

Blender axes: z up; glTF +z (where the Ark's ramp comes down) is Blender -y. Origin = centre of the site on the
ground; the console node is modelled at its own origin and placed by the game.
Look: the same family as the Seed Ark (graphite, pearl, teal and ochre), sleek and clean under frost.
"""
import math
import os
import random
import sys

import bpy
from mathutils import Matrix

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else "/tmp/frost_pad.glb"
AO_PNG = argv[1] if len(argv) > 1 else "/tmp/frost_pad_ao.png"
PREV = argv[2] if len(argv) > 2 else ""

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
rnd = random.Random(7)


def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def mat(name, color, rough=0.4, metal=0.0, emit=None, strength=0.0, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*srgb(color), 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if coat:
        b.inputs["Coat Weight"].default_value = coat
    if emit:
        b.inputs["Emission Color"].default_value = (*srgb(emit), 1)
        b.inputs["Emission Strength"].default_value = strength
    return m


M = {
    "deck": mat("pad_deck", "#56636d", 0.55, 0.45),
    "plate": mat("pad_plate", "#6b7882", 0.5, 0.5),
    "seam": mat("pad_seam", "#242b31", 0.6, 0.5),
    "rim": mat("pad_rim", "#2c3640", 0.3, 0.65, coat=0.4),
    "pearl": mat("pad_pearl", "#e6e3d8", 0.3, 0.2, coat=0.5),
    "teal": mat("pad_teal", "#1f9e8f", 0.3, 0.35, coat=0.4),
    "ochre": mat("pad_ochre", "#d39a3a", 0.35, 0.3, coat=0.3),
    "steel": mat("pad_steel", "#8e979e", 0.3, 0.9),
    "snow": mat("pad_snow", "#eef4fb", 0.85, 0.0),
    "flag": mat("pad_flag", "#ee7a2f", 0.8, 0.0),
    "lamp_t": mat("pad_light_teal", "#7df0dc", 0.2, 0.0, emit="#5ff0d8", strength=4.0),
    "lamp_a": mat("pad_light_amber", "#ffc466", 0.2, 0.0, emit="#ffb040", strength=4.0),
    "screen": mat("pad_screen", "#12383d", 0.2, 0.1, emit="#2a9a94", strength=1.2),
}

objs = []
GROUP = ["platform"]


def link(o, m, smooth=False):
    o.data.materials.clear()
    o.data.materials.append(M[m])
    if smooth:
        for p in o.data.polygons:
            p.use_smooth = True
    o["grp"] = GROUP[0]
    objs.append(o)
    return o


def mesh(name, verts, faces, m, smooth=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    return link(o, m, smooth)


def lathe(name, prof, m, seg=72, a0=0.0, a1=math.tau, smooth=False):
    """Revolve [(r, z)] about z, outer faces up and out."""
    n = len(prof)
    full = abs(a1 - a0 - math.tau) < 1e-6
    steps = seg if full else seg + 1
    verts = []
    for i in range(steps):
        a = a0 + (a1 - a0) * i / seg
        verts += [(r * math.cos(a), r * math.sin(a), z) for r, z in prof]
    faces = []
    for i in range(seg):
        j = (i + 1) % steps
        for k in range(n - 1):
            faces.append((i * n + k, i * n + k + 1, j * n + k + 1, j * n + k))
    o = mesh(name, verts, faces, m, smooth)
    o.data.flip_normals()
    return o


def rbox(name, size, loc, m, bevel=0.03, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        b = o.modifiers.new("bev", "BEVEL")
        b.width = bevel
        b.segments = 2
    return link(o, m, smooth=bool(bevel))


def cyl(name, r, depth, loc, m, rot=(0, 0, 0), verts=16, bevel=True):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, location=loc, rotation=rot, vertices=verts)
    o = bpy.context.active_object
    o.name = name
    if bevel:
        b = o.modifiers.new("bev", "BEVEL")
        b.width = min(r, depth) * 0.18
        b.segments = 2
    return link(o, m, smooth=True)


def blob(name, loc, scale, m, rough=0.12):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=1, location=loc)
    o = bpy.context.active_object
    o.name = name
    for v in o.data.vertices:
        k = 1 + rnd.uniform(-rough, rough)
        v.co *= k
    o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return link(o, m, smooth=True)


def tube(name, pts, r, m):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = r
    cu.bevel_resolution = 1
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for p, c in zip(sp.points, pts):
        p.co = (*c, 1)
    o = bpy.data.objects.new(name, cu)
    scene.collection.objects.link(o)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.convert(target="MESH")
    return link(bpy.context.active_object, m, smooth=True)


def polar(r, a, z):
    return (r * math.cos(a), r * math.sin(a), z)


# ------------------------------------------------------------------ the platform (deck top 0.6, walkable slope)
TOP = 0.6
lathe("pad_top", [(0.0, TOP), (8.55, TOP)], "deck")
lathe("pad_lip", [(8.55, TOP), (8.6, TOP + 0.025), (8.95, TOP + 0.025), (9.02, TOP - 0.02)], "rim")
lathe("pad_slope", [(9.02, TOP - 0.02), (10.16, 0.05)], "plate")
lathe("pad_toe", [(10.16, 0.05), (10.24, 0.02), (10.24, -0.35)], "rim")
# painted rings and the touchdown mark
lathe("pad_ring_outer", [(6.6, TOP + 0.006), (6.95, TOP + 0.006)], "teal")
lathe("pad_ring_mid", [(4.3, TOP + 0.006), (4.4, TOP + 0.006)], "pearl")
lathe("pad_ring_inner", [(1.7, TOP + 0.006), (2.1, TOP + 0.006)], "ochre")
for k in range(3):
    y = -(5.0 + k * 0.55)
    for sx in (-1, 1):
        rbox(f"pad_chev{k}{sx}", (0.85, 0.16, 0.012), (sx * 0.32, y - 0.2, TOP + 0.008), "pearl", bevel=0,
             rot=(0, 0, sx * math.radians(-32)))
# plate seams
for i in range(16):
    a = i / 16 * math.tau + math.radians(11.25)
    rbox(f"pad_seam{i}", (6.3, 0.035, 0.008), polar(5.4, a, TOP + 0.003), "seam", bevel=0, rot=(0, 0, a))
lathe("pad_seam_ring", [(8.0, TOP + 0.004), (8.05, TOP + 0.004)], "seam")
# slope ribs and hazard chevrons
for i in range(48):
    a = i / 48 * math.tau
    tube(f"pad_rib{i}", [polar(9.08, a, TOP - 0.035), polar(10.1, a, 0.09)], 0.022, "seam")
for i in range(8):
    a0 = i / 8 * math.tau - 0.09
    lathe(f"pad_haz{i}", [(9.2, TOP - 0.094), (9.62, 0.318)], "ochre", seg=6, a0=a0, a1=a0 + 0.18)
# edge lights
for i in range(20):
    a = i / 20 * math.tau
    cyl(f"pad_lampbase{i}", 0.14, 0.05, polar(8.77, a, TOP + 0.045), "steel")
    blob(f"pad_lamp{i}", polar(8.77, a, TOP + 0.07), (0.09, 0.09, 0.055), "lamp_a" if i % 5 == 0 else "lamp_t", rough=0)
# snow banked against the windward (north) slope
for i in range(26):
    a = math.radians(30) + rnd.random() * math.radians(120)
    r = 10.05 + rnd.random() * 0.45
    s = 0.35 + rnd.random() * 0.75
    blob(f"pad_drift{i}", polar(r, a, -0.02), (s, s * (0.6 + rnd.random() * 0.4), 0.1 + rnd.random() * 0.14), "snow")

# ------------------------------------------------------------------ the unbuilt site: survey stakes and cord
GROUP[0] = "stakes"
ring = []
for i in range(14):
    a = i / 14 * math.tau
    x, y, _ = polar(9.3, a, 0)
    cyl(f"stake{i}", 0.035, 1.15, (x, y, 0.45), "steel", verts=8, bevel=False)
    cyl(f"stake_cap{i}", 0.06, 0.09, (x, y, 1.07), "ochre", verts=10)
    ta = a + math.pi / 2
    tip = (x + math.cos(ta) * 0.42, y + math.sin(ta) * 0.42, 0.9)
    mesh(f"stake_flag{i}", [(x, y, 1.0), (x, y, 0.76), tip], [(0, 1, 2), (2, 1, 0)], "flag")
    ring.append((x, y, a))
for i, (x, y, a) in enumerate(ring):
    nx, ny, _ = ring[(i + 1) % len(ring)]
    pts = [(x + (nx - x) * t / 6, y + (ny - y) * t / 6, 0.72 - math.sin(math.pi * t / 6) * 0.16) for t in range(7)]
    tube(f"cord{i}", pts, 0.012, "ochre")
    cyl(f"stake_foot{i}", 0.12, 0.1, (x, y, 0.03), "rim", verts=10)
# a centre peg with a lamp, so the site reads from a distance
cyl("peg", 0.09, 0.7, (0, 0, 0.3), "steel")
blob("peg_lamp", (0, 0, 0.72), (0.12, 0.12, 0.1), "lamp_a", rough=0)

# ------------------------------------------------------------------ the console post
GROUP[0] = "console"
cyl("con_foot", 0.34, 0.12, (0, 0, 0.06), "rim", verts=24)
cyl("con_post", 0.11, 1.0, (0, 0, 0.6), "pearl")
cyl("con_collar", 0.14, 0.1, (0, 0, 1.0), "teal")
tilt = math.radians(32)
# the slate faces +x (toward the landing deck)
rbox("con_head", (0.36, 0.62, 0.11), (0.04, 0, 1.19), "rim", bevel=0.035, rot=(0, tilt, 0))
up = (math.sin(tilt), 0, math.cos(tilt))
face = (0.04 + up[0] * 0.062, 0, 1.19 + up[2] * 0.062)
rbox("con_screen", (0.25, 0.46, 0.008), face, "screen", bevel=0, rot=(0, tilt, 0))
for i in range(3):
    rbox(f"con_line{i}", (0.014, 0.3 - i * 0.07, 0.004),
         (face[0] - (0.06 - i * 0.06) * math.cos(tilt), 0, face[2] + (0.06 - i * 0.06) * math.sin(tilt) + 0.007),
         "lamp_t", bevel=0, rot=(0, tilt, 0))
tube("con_mast", [(-0.14, 0.24, 1.0), (-0.2, 0.26, 2.2)], 0.022, "steel")
cyl("con_mast_cap", 0.07, 0.1, (-0.2, 0.26, 2.24), "ochre")
blob("con_beacon", (-0.2, 0.26, 2.35), (0.08, 0.08, 0.09), "lamp_a", rough=0)
blob("con_drift", (-0.35, -0.1, 0.0), (0.5, 0.42, 0.13), "snow")

# ------------------------------------------------------------------ join per group and material, bake AO, export
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
for o in objs:
    if o.modifiers:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        o.modifiers.clear()
        o.data = me
by = {}
for o in objs:
    by.setdefault((o["grp"], o.data.materials[0].name), []).append(o)
parts = {}
for (grp, mname), lst in by.items():
    bpy.ops.object.select_all(action="DESELECT")
    for o in lst:
        o.select_set(True)
    bpy.context.view_layer.objects.active = lst[0]
    if len(lst) > 1:
        bpy.ops.object.join()
    j = bpy.context.active_object
    j.name = f"{grp}__{mname}"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    parts.setdefault(grp, []).append(j)

allp = [p for lst in parts.values() for p in lst]
bpy.ops.object.select_all(action="DESELECT")
for o in allp:
    for uv in list(o.data.uv_layers):
        o.data.uv_layers.remove(uv)
    o.data.uv_layers.new(name="UVMap")
    o.select_set(True)
bpy.context.view_layer.objects.active = allp[0]
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.002, area_weight=0.6)
bpy.ops.object.mode_set(mode="OBJECT")
img = bpy.data.images.new("pad_ao", 1024, 1024, alpha=False)
img.generated_color = (1, 1, 1, 1)
for m_ in M.values():
    node = m_.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = img
    m_.node_tree.nodes.active = node
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 32
world = bpy.data.worlds.new("w")
scene.world = world
world.light_settings.distance = 0.6
# each group is baked on its own: the stakes stand where the platform will be
for grp, lst in parts.items():
    for other, o_lst in parts.items():
        for o in o_lst:
            o.hide_render = other != grp
    bpy.ops.object.select_all(action="DESELECT")
    for o in lst:
        o.select_set(True)
    bpy.context.view_layer.objects.active = lst[0]
    bpy.ops.object.bake(type="AO", use_clear=False, margin=3)
for o in allp:
    o.hide_render = False
img.filepath_raw = AO_PNG
img.file_format = "PNG"
img.save()
for m_ in M.values():
    for n in list(m_.node_tree.nodes):
        if n.type == "TEX_IMAGE":
            m_.node_tree.nodes.remove(n)

root = bpy.data.objects.new("frost_pad", None)
scene.collection.objects.link(root)
for grp, lst in parts.items():
    e = bpy.data.objects.new(grp, None)
    scene.collection.objects.link(e)
    e.parent = root
    for p in lst:
        p.parent = e
print("PAD_TRIS", sum(sum(len(f.vertices) - 2 for f in p.data.polygons) for p in allp))
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_yup=True, export_apply=True)
print("PAD_EXPORTED", OUT)

if PREV:
    for p in parts.get("stakes", []):
        p.hide_render = True
    for p in parts.get("console", []):
        p.data.transform(Matrix.Translation((11.0, -1.0, 0)))
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (*srgb("#a9c4e0"), 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.9
    bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 0, -0.01))
    bpy.context.active_object.data.materials.append(mat("ground", "#dfe8f0", 0.9))
    bpy.ops.object.light_add(type="SUN", location=(0, 0, 20), rotation=(math.radians(55), 0, math.radians(30)))
    bpy.context.active_object.data.energy = 2.6
    scene.cycles.samples = 24
    scene.render.resolution_x, scene.render.resolution_y = 1100, 640
    cam_d = bpy.data.cameras.new("cam")
    cam_d.lens = 34
    cam = bpy.data.objects.new("cam", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam
    from mathutils import Vector
    cam.location = (19, -18, 11)
    cam.rotation_euler = (Vector((1, 0, 0)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = PREV
    bpy.ops.render.render(write_still=True)
    print("PAD_PREVIEW", PREV)
