"""Seed Ark: the crawler-airship that leaves the Dust Basin, moored on the Launch Platform deck.
blender -b --python lm_seed_ark.py -- <out.glb> [preview_dir]

Blender axes: x along the hull (nose +x), z up, the gantry tower stands at +y (glTF -z). Origin = deck top centre.
Look (Matt, 2026-12-15): sleek, shiny, curved, futuristic-utilitarian, livelier colours, not rusty.
A pearl lift envelope with teal and ochre bands, a glossy graphite gondola with a lit window band, four ducted
fans on swept pylons, cruciform tail fins, glowing seed-pod racks along the belly and four crawler-track legs.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else "/tmp/seed_ark.glb"
PREV = argv[1] if len(argv) > 1 else ""

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def mat(name, color, rough=0.4, metal=0.0, emit=None, strength=0.0, alpha=1.0, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if coat:
        b.inputs["Coat Weight"].default_value = coat
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
        m.blend_method = "BLEND"
    return m


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


M = {
    "hull": mat("ark_hull", srgb("#e9e6dc"), 0.22, 0.25, coat=0.6),
    "teal": mat("ark_teal", srgb("#1f9e8f"), 0.25, 0.35, coat=0.5),
    "ochre": mat("ark_ochre", srgb("#d39a3a"), 0.3, 0.3, coat=0.4),
    "graphite": mat("ark_graphite", srgb("#2c3640"), 0.25, 0.6, coat=0.5),
    "steel": mat("ark_steel", srgb("#8e979e"), 0.3, 0.9),
    "rubber": mat("ark_rubber", srgb("#1b1c1e"), 0.85, 0.0),
    "glass": mat("ark_glass", srgb("#7fd6e6"), 0.05, 0.0, emit=srgb("#6fd2e8"), strength=0.6, alpha=0.75),
    "seed": mat("ark_seedlight", srgb("#7cf08a"), 0.2, 0.0, emit=srgb("#6cf07c"), strength=4.0),
    "nav_r": mat("ark_light_red", srgb("#ff3b2e"), 0.3, 0.0, emit=srgb("#ff3b2e"), strength=5.0),
    "nav_g": mat("ark_light_green", srgb("#3bff6a"), 0.3, 0.0, emit=srgb("#3bff6a"), strength=5.0),
    "strobe": mat("ark_light_white", srgb("#ffffff"), 0.3, 0.0, emit=srgb("#fff6e0"), strength=6.0),
}

objs = []


def link(o, m, smooth=True, sub=0):
    if o.data.materials:
        o.data.materials.clear()
    o.data.materials.append(M[m])
    if sub:
        md = o.modifiers.new("sub", "SUBSURF")
        md.levels = sub
        md.render_levels = sub
    if smooth:
        for p in o.data.polygons:
            p.use_smooth = True
    objs.append(o)
    return o


def lathe_x(name, prof, m, seg=40, loc=(0, 0, 0), scale_yz=(1, 1)):
    """Revolve [(x, r)] about the x axis."""
    me = bpy.data.meshes.new(name)
    verts, faces = [], []
    n = len(prof)
    for i in range(seg):
        a = i / seg * math.tau
        for x, r in prof:
            verts.append((x, r * math.cos(a) * scale_yz[0], r * math.sin(a) * scale_yz[1]))
    for i in range(seg):
        j = (i + 1) % seg
        for k in range(n - 1):
            faces.append((i * n + k, i * n + k + 1, j * n + k + 1, j * n + k))
    me.from_pydata(verts, [], faces)
    me.update()
    o = bpy.data.objects.new(name, me)
    o.location = loc
    scene.collection.objects.link(o)
    return link(o, m)


def lathe_z(name, prof, m, seg=32, loc=(0, 0, 0)):
    """Revolve [(r, z)] about the z axis."""
    me = bpy.data.meshes.new(name)
    verts, faces = [], []
    n = len(prof)
    for i in range(seg):
        a = i / seg * math.tau
        for r, z in prof:
            verts.append((r * math.cos(a), r * math.sin(a), z))
    for i in range(seg):
        j = (i + 1) % seg
        for k in range(n - 1):
            faces.append((i * n + k, i * n + k + 1, j * n + k + 1, j * n + k))
    me.from_pydata(verts, [], faces)
    me.update()
    o = bpy.data.objects.new(name, me)
    o.location = loc
    scene.collection.objects.link(o)
    return link(o, m)


def rbox(name, size, loc, m, bevel=0.1, rot=(0, 0, 0), seg=3):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        b = o.modifiers.new("bev", "BEVEL")
        b.width = bevel
        b.segments = seg
        b.limit_method = "NONE"
    return link(o, m)


def cyl(name, r, depth, loc, m, rot=(0, 0, 0), verts=24):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, location=loc, rotation=rot, vertices=verts)
    o = bpy.context.active_object
    o.name = name
    b = o.modifiers.new("bev", "BEVEL")
    b.width = min(r, depth) * 0.15
    b.segments = 2
    return link(o, m)


def sphere(name, r, loc, m, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=24, ring_count=12)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return link(o, m)


def tube(name, pts, r, m, seg=10):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = r
    cu.bevel_resolution = 2
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for p, c in zip(sp.points, pts):
        p.co = (*c, 1)
    o = bpy.data.objects.new(name, cu)
    scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.convert(target="MESH")
    o = bpy.context.active_object
    return link(o, m)


# ------------------------------------------------------------------ lift envelope
EZ = 6.4          # envelope axis height above the deck
L = 15.0
def env_r(t):     # t 0 (tail) .. 1 (nose)
    nose = math.sqrt(max(0.0, 1 - ((t - 0.62) / 0.38) ** 2)) if t > 0.62 else 1.0
    tail = (t / 0.62) ** 0.55 if t < 0.62 else 1.0
    return 2.55 * min(nose, 0.18 + 0.82 * tail)
prof = []
for i in range(41):
    t = i / 40
    prof.append((-L * 0.55 + t * L, max(0.0, env_r(t))))
prof[0] = (prof[0][0], 0.0)
prof[-1] = (prof[-1][0], 0.0)
lathe_x("ark_envelope", prof, "hull", seg=48, loc=(0, 0, EZ), scale_yz=(1.0, 0.92))

# teal bands round the envelope and an ochre dorsal stripe
for bx in (3.3, -1.2):
    t = (bx + L * 0.55) / L
    r = env_r(t) + 0.025
    lathe_x(f"ark_band{bx}", [(bx - 0.22, r - 0.01), (bx - 0.2, r), (bx + 0.2, r), (bx + 0.22, r - 0.01)], "teal", seg=48,
            loc=(0, 0, EZ), scale_yz=(1.0, 0.92))
strip = []
for i in range(30):
    t = 0.12 + i / 29 * 0.8
    x = -L * 0.55 + t * L
    strip.append((x, 0, EZ + env_r(t) * 0.92 + 0.02))
tube("ark_dorsal", strip, 0.09, "ochre")

# ------------------------------------------------------------------ gondola
GZ = 2.75
g = lathe_x("ark_gondola", [(-3.9, 0.0), (-3.85, 0.55), (-3.4, 0.95), (-2.0, 1.12), (1.5, 1.15), (2.9, 1.0),
                            (3.6, 0.7), (3.95, 0.3), (4.02, 0.0)], "graphite", seg=36, loc=(0, 0, GZ), scale_yz=(1.15, 0.92))
# a row of lit windows down each flank, each in a graphite-on-teal frame, and a cockpit canopy over the nose
WZ = GZ + 0.22
tilt = math.asin(0.22 / 1.03)
for sy in (1, -1):
    yw = sy * 1.27
    for i in range(6):
        x = -1.7 + i * 0.72
        rbox(f"ark_winframe{sy}{i}", (0.6, 0.06, 0.46), (x, yw, WZ), "teal", bevel=0.08, rot=(sy * tilt, 0, 0))
        rbox(f"ark_win{sy}{i}", (0.48, 0.06, 0.34), (x, yw + sy * 0.025, WZ), "glass", bevel=0.07, rot=(sy * tilt, 0, 0))
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.9, location=(2.75, 0, GZ + 0.5), segments=40, ring_count=20)
cp = bpy.context.active_object
cp.name = "ark_cockpit"
cp.scale = (1.15, 0.92, 0.62)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
link(cp, "glass")
lathe_x("ark_cockpit_rim", [(1.7, 0.0), (1.72, 0.72), (1.78, 0.8), (1.86, 0.74), (1.86, 0.0)], "teal", seg=36,
        loc=(0, 0, GZ + 0.5), scale_yz=(1.18, 0.75))
lathe_x("ark_keel", [(-3.0, 1.13), (-2.95, 1.2), (3.0, 1.2), (3.05, 1.13)], "ochre", seg=36, loc=(0, 0, GZ - 0.25),
        scale_yz=(1.15, 0.7))
# fairing joining the gondola to the envelope
rbox("ark_pylon", (5.2, 0.9, 1.6), (0.0, 0, (GZ + EZ) / 2 - 0.2), "graphite", bevel=0.4, seg=4)

# ------------------------------------------------------------------ ducted fans on swept pylons
for sx, sy in ((3.6, 1), (3.6, -1), (-3.0, 1), (-3.0, -1)):
    y = sy * 4.1
    z = EZ - 1.0
    tube(f"ark_fanarm{sx}{sy}", [(sx - 0.2, sy * 1.6, EZ - 0.6), (sx, sy * 3.0, z + 0.05), (sx, y - sy * 0.9, z)], 0.16, "graphite")
    duct = lathe_x(f"ark_duct{sx}{sy}", [(-0.55, 0.78), (-0.5, 0.92), (0.4, 0.95), (0.55, 0.85), (0.5, 0.74),
                                       (-0.5, 0.72), (-0.55, 0.78)], "hull", seg=32, loc=(sx, y, z))
    lathe_x(f"ark_ductlip{sx}{sy}", [(0.42, 0.955), (0.46, 0.975), (0.56, 0.9), (0.52, 0.86)], "teal", seg=32, loc=(sx, y, z))
    cyl(f"ark_hub{sx}{sy}", 0.2, 0.7, (sx, y, z), "steel", rot=(0, math.pi / 2, 0), verts=16)
    for b in range(5):
        a = b / 5 * math.tau
        rbox(f"ark_blade{sx}{sy}{b}", (0.05, 0.6, 0.16), (sx + 0.05, y + math.cos(a) * 0.42, z + math.sin(a) * 0.42),
             "steel", bevel=0.02, rot=(a, 0.35, 0))
    sphere(f"ark_nav{sx}{sy}", 0.07, (sx + 0.56, y + sy * 0.95, z), "nav_g" if sy > 0 else "nav_r")

# ------------------------------------------------------------------ tail fins (cruciform, swept)
TX = -L * 0.55 + 2.1
def hull_r(x):
    return env_r((x + L * 0.55) / L)
import bmesh
def fin(name, ang, span, m, thick=0.16):
    """A swept, tapered fin: root chord sunk into the tail cone, rounded leading edge, thinner tip."""
    bm = bmesh.new()
    root = [(-1.6, 0.0), (1.4, 0.0)]          # (x offset from TX, height above the root)
    tip = [(-2.3, span), (-1.2, span)]
    outline = [root[0], root[1], tip[1], tip[0]]
    rows = []
    for side in (-1, 1):
        row = []
        for (x, h) in outline:
            t = thick * (1 - 0.55 * h / span) / 2
            row.append(bm.verts.new((x, side * t, h)))
        rows.append(row)
    bm.faces.new(rows[0][::-1])
    bm.faces.new(rows[1])
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((rows[0][i], rows[0][j], rows[1][j], rows[1][i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    bv = o.modifiers.new("bev", "BEVEL")
    bv.width = 0.06
    bv.segments = 3
    link(o, m)
    # stand the fin out from the hull axis at angle `ang` (0 = +y, pi/2 = up), root 0.35 m inside the skin
    r0 = hull_r(TX) - 0.35
    o.rotation_euler = (ang - math.pi / 2, 0, 0)
    o.location = (TX, math.cos(ang) * r0, EZ + math.sin(ang) * r0 * 0.92)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=False)
    o.select_set(False)
    return o
fin("ark_fin_top", math.pi / 2, 2.3, "teal")
fin("ark_fin_l", math.radians(-30), 1.9, "teal")
fin("ark_fin_r", math.radians(210), 1.9, "teal")
sphere("ark_strobe", 0.1, (TX - 2.0, 0, EZ + 0.92 * (hull_r(TX) - 0.35) + 2.3 + 0.05), "strobe")
sphere("ark_nose_strobe", 0.08, (L * 0.45 + 0.02, 0, EZ), "strobe")

# ------------------------------------------------------------------ seed-pod racks along the belly
for sy in (1, -1):
    rbox(f"ark_rack{sy}", (3.0, 0.2, 0.5), (-1.5, sy * 1.28, GZ - 0.35), "steel", bevel=0.06)
    for i in range(6):
        x = -2.7 + i * 0.48
        cyl(f"ark_pod{sy}{i}", 0.17, 0.42, (x, sy * 1.42, GZ - 0.35), "seed", rot=(0, 0, 0), verts=16)
        cyl(f"ark_podcap{sy}{i}", 0.19, 0.06, (x, sy * 1.42, GZ - 0.1), "graphite", verts=16)

# ------------------------------------------------------------------ crawler-track legs
for lx, ly in ((2.4, 1.6), (2.4, -1.6), (-2.4, 1.6), (-2.4, -1.6)):
    top = (lx * 0.85, ly * 0.55, GZ - 0.6)
    knee = (lx * 1.02, ly * 1.12, 1.25)
    foot = (lx * 1.05, ly * 1.2, 0.55)
    tube(f"ark_leg{lx}{ly}", [top, knee, foot], 0.13, "steel")
    rbox(f"ark_legcover{lx}{ly}", (0.34, 0.34, 0.9), ((top[0] + knee[0]) / 2, (top[1] + knee[1]) / 2, (top[2] + knee[2]) / 2 + 0.1),
         "graphite", bevel=0.1)
    # track pod: rounded rubber loop with a graphite side plate and wheels
    rbox(f"ark_track{lx}{ly}", (1.5, 0.42, 0.46), (foot[0], foot[1], 0.24), "rubber", bevel=0.2, seg=4)
    for wx in (-0.5, 0.0, 0.5):
        cyl(f"ark_wheel{lx}{ly}{wx}", 0.17, 0.46, (foot[0] + wx, foot[1], 0.25), "steel", rot=(math.pi / 2, 0, 0), verts=16)
    rbox(f"ark_trackplate{lx}{ly}", (1.2, 0.05, 0.26), (foot[0], foot[1] + (0.24 if ly > 0 else -0.24), 0.28), "ochre", bevel=0.03)

# ------------------------------------------------------------------ boarding stair on the -y side (away from the tower)
# a hatch in the flank, then a short stair with stringers and handrails down to the deck
rbox("ark_hatch", (1.0, 0.08, 1.1), (0.6, -1.24, GZ - 0.2), "ochre", bevel=0.08, rot=(-0.3, 0, 0))
top = Vector((0.6, -1.35, GZ - 0.95))
bot = Vector((0.6, -3.25, 0.12))
N = 7
for i in range(N):
    p = top.lerp(bot, i / (N - 1))
    rbox(f"ark_step{i}", (0.9, 0.3, 0.05), (p.x, p.y, p.z), "steel", bevel=0.015)
for sx in (-0.48, 0.48):
    tube(f"ark_stringer{sx}", [(top.x + sx, top.y + 0.05, top.z + 0.05), (bot.x + sx, bot.y - 0.1, bot.z - 0.1)], 0.045, "graphite")
    tube(f"ark_rail{sx}", [(top.x + sx, top.y + 0.1, top.z + 0.05), (top.x + sx, top.y, top.z + 0.9),
                           (bot.x + sx, bot.y, bot.z + 0.9), (bot.x + sx, bot.y - 0.05, bot.z + 0.05)], 0.028, "steel")
# ------------------------------------------------------------------ finish: apply modifiers, join by material
bpy.ops.object.select_all(action="DESELECT")
for o in objs:
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    for md in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=md.name)
    o.select_set(False)
    o.data.validate()
by_mat = {}
for o in objs:
    by_mat.setdefault(o.data.materials[0].name, []).append(o)
parts = []
for name, group in by_mat.items():
    bpy.ops.object.select_all(action="DESELECT")
    for o in group:
        o.select_set(True)
    bpy.context.view_layer.objects.active = group[0]
    bpy.ops.object.join()
    j = bpy.context.active_object
    j.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    parts.append(j)
root = bpy.data.objects.new("seed_ark", None)
scene.collection.objects.link(root)
for p in parts:
    p.parent = root
tris = sum(sum(len(f.vertices) - 2 for f in p.data.polygons) for p in parts)
print("ARK_TRIS", tris)

bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_yup=True, export_apply=True)
print("ARK_EXPORTED", OUT)

if PREV:
    os.makedirs(PREV, exist_ok=True)
    world = bpy.data.worlds.new("w")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (*srgb("#c9a27a"), 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.8
    bpy.ops.mesh.primitive_cylinder_add(radius=9.4, depth=0.6, location=(0, 0, -0.3), vertices=48)
    deck = bpy.context.active_object
    deck.data.materials.append(mat("deck", srgb("#4a4642"), 0.8))
    bpy.ops.object.light_add(type="SUN", location=(0, 0, 20), rotation=(math.radians(50), 0, math.radians(35)))
    bpy.context.active_object.data.energy = 4.0
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 24
    scene.cycles.device = "CPU"
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    cam_d = bpy.data.cameras.new("cam")
    cam = bpy.data.objects.new("cam", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam
    for name, loc, look in (("hero", (15, -14, 6), (0, 0, 4)), ("side", (0, -22, 4.5), (0, 0, 4.2)),
                            ("rear", (-16, 9, 9), (0, 0, 4.5)), ("legs", (5.5, -6.5, 1.4), (1.5, -1, 1.2))):
        cam.location = loc
        d = Vector(look) - Vector(loc)
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        cam_d.lens = 32
        scene.render.filepath = os.path.join(PREV, f"seed_ark_{name}.png")
        bpy.ops.render.render(write_still=True)
        print("ARK_PREVIEW", scene.render.filepath)
