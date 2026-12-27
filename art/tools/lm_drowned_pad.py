"""The Drowned City landing platform the player builds for the Seed Ark on the ferry yard, the buoys that mark its
site before that, the console post beside it, and the old painted touchdown mark where the Ark first sets down.
blender -b --python lm_drowned_pad.py -- <out.glb> <ao.png> [preview.png]
(or `python lm_drowned_pad.py -- ...` with the bpy module)

Blender axes: z up; glTF +z (where the Ark's ramp comes down) is Blender -y. Origin = centre of the site on the
ground; the console node is modelled at its own origin and placed by the game.
Look: a harbour-built pad. Concrete deck, red steel with rivets and brass fittings, tyre fenders and bollards,
with the Seed Ark's pearl, teal and ochre in the markings. The same footprint as the Frost Spine's pad.
"""
import math
import os
import random
import sys

import bpy
from mathutils import Matrix

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else "/tmp/drowned_pad.glb"
AO_PNG = argv[1] if len(argv) > 1 else "/tmp/drowned_pad_ao.png"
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
    "deck": mat("pad_concrete", "#8d897f", 0.85, 0.0),
    "patch": mat("pad_concrete_patch", "#777268", 0.9, 0.0),
    "seam": mat("pad_seam", "#3a3833", 0.8, 0.1),
    "steel_red": mat("pad_red_steel", "#a8402f", 0.45, 0.5, coat=0.25),
    "steel_dark": mat("pad_dark_steel", "#3b4346", 0.4, 0.75),
    "brass": mat("pad_brass", "#c59b4a", 0.28, 0.9),
    "pearl": mat("pad_pearl", "#e6e3d8", 0.35, 0.15, coat=0.4),
    "teal": mat("pad_teal", "#1f9e8f", 0.35, 0.3, coat=0.35),
    "ochre": mat("pad_ochre", "#d9a23c", 0.45, 0.2, coat=0.2),
    "rubber": mat("pad_rubber", "#1c1d1f", 0.9, 0.0),
    "rope": mat("pad_rope", "#b89a6a", 0.95, 0.0),
    "algae": mat("pad_algae", "#4d6238", 0.9, 0.0),
    "buoy": mat("pad_buoy", "#e2552a", 0.45, 0.0, coat=0.3),
    "paint": mat("pad_old_paint", "#d9d2bd", 0.8, 0.0),
    "paint_y": mat("pad_old_paint_yellow", "#c99a35", 0.8, 0.0),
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


def blob(name, loc, scale, m, rough=0.12, sub=3):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=1, location=loc)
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


def torus(name, major, minor, loc, m, rot=(0, 0, 0), seg=28, ring=10):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=seg,
                                     minor_segments=ring, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    return link(o, m, smooth=True)


# ------------------------------------------------------------------ the platform (deck top 0.6, walkable slope)
TOP = 0.6
lathe("pad_top", [(0.0, TOP), (8.45, TOP)], "deck")
# worn repairs in the concrete
for i in range(9):
    a = rnd.random() * math.tau
    r = 2.6 + rnd.random() * 4.6
    lathe(f"pad_patch{i}", [(r, TOP + 0.003 + i * 0.0002), (r + 0.5 + rnd.random() * 0.8, TOP + 0.003 + i * 0.0002)],
          "patch", seg=5, a0=a, a1=a + 0.12 + rnd.random() * 0.14)
# red steel coaming with a brass nosing, then plated slope down to the yard
lathe("pad_lip", [(8.45, TOP), (8.5, TOP + 0.05), (8.95, TOP + 0.05), (9.05, TOP - 0.02)], "steel_red")
lathe("pad_nose", [(9.02, TOP + 0.005), (9.09, TOP - 0.02), (9.09, TOP - 0.07), (9.02, TOP - 0.08)], "brass", seg=96)
lathe("pad_slope", [(9.05, TOP - 0.05), (10.16, 0.05)], "steel_red")
lathe("pad_toe", [(10.16, 0.05), (10.26, 0.03), (10.26, -0.35)], "steel_dark")
for i in range(32):
    a = i / 32 * math.tau
    tube(f"pad_rib{i}", [polar(9.1, a, TOP - 0.07), polar(10.12, a, 0.085)], 0.03, "steel_dark")
    for k in (0.25, 0.55, 0.85):
        r = 9.05 + 1.11 * k
        z = (TOP - 0.05) + (0.05 - (TOP - 0.05)) * k
        for da in (-0.035, 0.035):
            blob(f"pad_rivet{i}_{k}{da}", polar(r, a + da, z + 0.004), (0.028, 0.028, 0.018), "steel_dark", rough=0, sub=1)
# painted rings, a compass star and the touchdown mark
lathe("pad_ring_outer", [(6.6, TOP + 0.008), (6.95, TOP + 0.008)], "teal", seg=96)
lathe("pad_ring_outer_b", [(7.05, TOP + 0.008), (7.12, TOP + 0.008)], "pearl", seg=96)
lathe("pad_ring_mid", [(4.3, TOP + 0.008), (4.42, TOP + 0.008)], "pearl", seg=80)
lathe("pad_ring_inner", [(1.7, TOP + 0.008), (2.1, TOP + 0.008)], "ochre")
for i in range(8):
    a = i / 8 * math.tau
    long = i % 2 == 0
    tip = polar(4.1 if long else 3.0, a, TOP + 0.01)
    l = polar(0.55, a + 0.62, TOP + 0.01)
    r_ = polar(0.55, a - 0.62, TOP + 0.01)
    c = (0, 0, TOP + 0.01)
    mesh(f"pad_star_a{i}", [c, l, tip], [(0, 2, 1)], "pearl" if long else "teal")
    mesh(f"pad_star_b{i}", [c, tip, r_], [(0, 2, 1)], "steel_dark")
lathe("pad_hub", [(0.0, TOP + 0.014), (0.42, TOP + 0.014)], "brass")
for k in range(3):
    y = -(4.9 + k * 0.55)
    for sx in (-1, 1):
        rbox(f"pad_chev{k}{sx}", (0.85, 0.16, 0.012), (sx * 0.32, y - 0.2, TOP + 0.01), "ochre", bevel=0,
             rot=(0, 0, sx * math.radians(-32)))
# expansion joints
for i in range(12):
    a = i / 12 * math.tau + math.radians(15)
    rbox(f"pad_seam{i}", (6.0, 0.04, 0.008), polar(5.4, a, TOP + 0.002), "seam", bevel=0, rot=(0, 0, a))
lathe("pad_seam_ring", [(7.9, TOP + 0.004), (7.95, TOP + 0.004)], "seam", seg=96)
# mooring bollards with lamps round the rim (the ramp side, -y, is left open)
for i in range(20):
    a = (i + 0.5) / 20 * math.tau
    if abs(math.atan2(math.sin(a + math.pi / 2), math.cos(a + math.pi / 2))) < 0.3:
        continue
    if i % 2:
        cyl(f"pad_lampbase{i}", 0.13, 0.05, polar(8.72, a, TOP + 0.07), "brass")
        blob(f"pad_lamp{i}", polar(8.72, a, TOP + 0.09), (0.085, 0.085, 0.05), "lamp_t", rough=0)
    else:
        cyl(f"bol_foot{i}", 0.2, 0.08, polar(8.72, a, TOP + 0.08), "steel_dark")
        cyl(f"bol_post{i}", 0.11, 0.44, polar(8.72, a, TOP + 0.31), "steel_red")
        cyl(f"bol_cap{i}", 0.17, 0.09, polar(8.72, a, TOP + 0.56), "brass")
        blob(f"bol_lamp{i}", polar(8.72, a, TOP + 0.66), (0.085, 0.085, 0.075), "lamp_a", rough=0)
# tyre fenders hung on the slope
for i in range(16):
    a = (i + 0.3) / 16 * math.tau
    if abs(math.atan2(math.sin(a + math.pi / 2), math.cos(a + math.pi / 2))) < 0.45:
        continue
    slope = math.atan2(TOP - 0.1, 1.11)
    torus(f"pad_tyre{i}", 0.3, 0.11, polar(9.7, a, 0.38), "rubber", rot=(0, slope, a))
    tube(f"pad_tyrope{i}", [polar(9.06, a, TOP + 0.02), polar(9.45, a, 0.5)], 0.016, "rope")
# two coils of line, and old algae along the foot
for n, a in enumerate((math.radians(38), math.radians(152))):
    c = polar(7.75, a, 0)
    for k in range(4):
        torus(f"pad_coil{n}_{k}", 0.42 - k * 0.07, 0.04, (c[0], c[1], TOP + 0.05 + k * 0.012), "rope", ring=6)
for i in range(30):
    a = rnd.random() * math.tau
    s = 0.12 + rnd.random() * 0.34
    blob(f"pad_moss{i}", polar(10.22 + rnd.random() * 0.15, a, -0.01), (s, s * 0.6, 0.035 + rnd.random() * 0.03),
         "algae", rough=0.3, sub=2)

# ------------------------------------------------------------------ the unbuilt site: buoys and line
GROUP[0] = "stakes"
ring = []
for i in range(12):
    a = i / 12 * math.tau
    x, y, _ = polar(9.3, a, 0)
    cyl(f"buoy_foot{i}", 0.2, 0.1, (x, y, 0.05), "steel_dark", verts=14)
    blob(f"buoy{i}", (x, y, 0.4), (0.27, 0.27, 0.3), "buoy", rough=0)
    torus(f"buoy_band{i}", 0.262, 0.035, (x, y, 0.4), "pearl", ring=6)
    cyl(f"buoy_stem{i}", 0.035, 0.34, (x, y, 0.82), "steel_dark", verts=8, bevel=False)
    cyl(f"buoy_cap{i}", 0.07, 0.07, (x, y, 1.01), "brass", verts=10)
    ring.append((x, y))
for i, (x, y) in enumerate(ring):
    nx, ny = ring[(i + 1) % len(ring)]
    pts = [(x + (nx - x) * t / 8, y + (ny - y) * t / 8, 0.86 - math.sin(math.pi * t / 8) * 0.3) for t in range(9)]
    tube(f"cord{i}", pts, 0.018, "rope")
# a centre post with a lamp, so the site reads from a distance
cyl("peg_foot", 0.22, 0.12, (0, 0, 0.06), "steel_dark")
cyl("peg", 0.06, 0.85, (0, 0, 0.5), "steel_red")
blob("peg_lamp", (0, 0, 0.98), (0.12, 0.12, 0.11), "lamp_a", rough=0)

# ------------------------------------------------------------------ the console post
GROUP[0] = "console"
cyl("con_foot", 0.36, 0.12, (0, 0, 0.06), "steel_dark", verts=24)
cyl("con_post", 0.11, 1.0, (0, 0, 0.6), "steel_red")
cyl("con_collar", 0.145, 0.1, (0, 0, 1.0), "brass")
torus("con_base_ring", 0.3, 0.035, (0, 0, 0.13), "brass", ring=8)
tilt = math.radians(32)
# the slate faces +x (toward the platform's east side, where you stand)
rbox("con_head", (0.36, 0.62, 0.11), (0.04, 0, 1.19), "steel_dark", bevel=0.035, rot=(0, tilt, 0))
up = (math.sin(tilt), 0, math.cos(tilt))
face = (0.04 + up[0] * 0.062, 0, 1.19 + up[2] * 0.062)
rbox("con_screen", (0.25, 0.46, 0.008), face, "screen", bevel=0, rot=(0, tilt, 0))
for i in range(3):
    rbox(f"con_line{i}", (0.014, 0.3 - i * 0.07, 0.004),
         (face[0] - (0.06 - i * 0.06) * math.cos(tilt), 0, face[2] + (0.06 - i * 0.06) * math.sin(tilt) + 0.007),
         "lamp_t", bevel=0, rot=(0, tilt, 0))
tube("con_mast", [(-0.14, 0.24, 1.0), (-0.2, 0.26, 2.2)], 0.022, "brass")
# a small ship's bell under the masthead lamp
cyl("con_bell", 0.09, 0.14, (-0.19, 0.26, 1.92), "brass", verts=18)
cyl("con_mast_cap", 0.07, 0.1, (-0.2, 0.26, 2.24), "steel_red")
blob("con_beacon", (-0.2, 0.26, 2.35), (0.08, 0.08, 0.09), "lamp_a", rough=0)
for k in range(3):
    torus(f"con_coil{k}", 0.3 - k * 0.055, 0.032, (-0.55, -0.25, 0.035 + k * 0.012), "rope", ring=6)

# ------------------------------------------------------------------ the old touchdown mark on the yard at (0, 0)
GROUP[0] = "mark"
H = 0.012


def worn_ring(name, r0, r1, m, pieces, keep):
    for i in range(pieces):
        if rnd.random() > keep:
            continue
        a = i / pieces * math.tau
        lathe(f"{name}{i}", [(r0, H), (r1, H)], m, seg=40, a0=a, a1=a + math.tau / pieces * (0.8 + rnd.random() * 0.2))


worn_ring("mark_outer", 6.1, 6.4, "paint_y", 46, 0.86)
worn_ring("mark_inner", 3.9, 4.05, "paint", 34, 0.8)
for k, (dx, w, h) in enumerate(((-0.9, 0.34, 3.0), (0.9, 0.34, 3.0), (0.0, 1.5, 0.34))):
    rbox(f"mark_h{k}", (w, h, 0.004), (dx, 0, H), "paint", bevel=0)
for k in range(8):
    a = k / 8 * math.tau + math.radians(22.5)
    rbox(f"mark_tick{k}", (0.9, 0.14, 0.004), polar(7.05, a, H), "paint_y", bevel=0, rot=(0, 0, a))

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
# each group is baked on its own: the buoys stand where the platform will be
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

root = bpy.data.objects.new("drowned_pad", None)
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
    for p in parts.get("stakes", []) + parts.get("mark", []):
        p.hide_render = True
    for p in parts.get("console", []):
        p.data.transform(Matrix.Translation((11.0, -1.0, 0)))
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (*srgb("#9dbcae"), 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.9
    bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 0, -0.01))
    bpy.context.active_object.data.materials.append(mat("ground", "#8d897f", 0.9))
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
