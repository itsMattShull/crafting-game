"""Compact Reclaimer (Matt, 2026-12-17: the old one took too much space). Headless:
    blender -b --factory-startup --python art/tools/gear_reclaimer_compact.py      (GEAR_FAST=1 for quick bakes)

About 24 cm long and 7 cm wide (the old one was 40 x 11 cm): one rounded shell sitting straight over the grip, the
charge cell built into the shell (glowing side windows) instead of a cylinder hanging off the back, a short nose with
a spinning focus ring and three prongs around the emitter. No conduit, no tool slot, no screen bezel on a cowl.

The pistol grip, trigger and trigger pivot are exactly the old ones, so the hand pose, the HOLD and the AIM rule of
art/docs/fp_viewmodel_standard.md stay valid; only the muzzle moved back (fp_viewmodel.TOOLS['reclaimer'].muzzle).
The beam is no longer baked into the glb: the game draws it from the muzzle (`aim` node) to the target.
After export this script patches the `grip` and `aim` nodes (fp_build.patch_tool) and renders review stills.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lm_common import *
import bpy, bmesh, math
from mathutils import Vector, Matrix
FAST = bool(os.environ.get("GEAR_FAST"))
P = os.path.join
k = Kit("gear_reclaimer_compact")
sc, col = k.sc, k.col
M = k.M
M.update(
    shell=make_mat("g_shell", (0.36, 0.40, 0.38), 0.42, 0.35), shell2=make_mat("g_shell2", (0.62, 0.60, 0.54), 0.45, 0.2),
    dark=make_mat("g_dark", (0.05, 0.055, 0.06), 0.4, 0.8), rubber=make_mat("g_rubber", (0.03, 0.03, 0.032), 0.9, 0.0),
    accent=make_mat("g_accent", (0.78, 0.47, 0.07), 0.4, 0.3),
    glow=make_mat("g_glow", (0.2, 0.8, 0.7), 0.3, 0, (0.25, 0.95, 0.8), 3.0),
    warm=make_mat("g_warm", (1, 0.8, 0.5), 0.3, 0, (1, 0.7, 0.38), 5.0),
)
def rotX(deg): return (math.radians(deg), 0, 0)
def xf(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
def ylathe(name, prof, mat, loc, seg=24, sharp=40):
    """Lathe along +Y (profile is (radius, y))."""
    o = lathe(k, name, [(r, y) for r, y in prof], mat, seg=seg, loc=loc, sharp_deg=sharp)
    o.data.transform(Matrix.Rotation(-math.pi / 2, 4, 'X')); return o

AX_Z = 0.05          # barrel axis height
MUZZLE_Y = 0.148     # emitter face
parts = []
def add(o): parts.append(o); return o
# ---- shell: one smooth rounded hull straight over the grip (oval section), an ochre band, a slim top rail
def soft(name, size, loc, mat, r, rot=(0, 0, 0), seg=3):
    o = pill(k, name, size, loc, mat, r=r, rot=rot); o.modifiers["Bevel"].segments = seg; return o
hull = ylathe("body", [(0.0, -0.1), (0.011, -0.099), (0.02, -0.095), (0.027, -0.088), (0.032, -0.077), (0.035, -0.062), (0.036, -0.045), (0.036, 0.07),
                       (0.034, 0.088), (0.031, 0.097), (0.0, 0.097)], "shell", (0, 0, AX_Z), seg=32, sharp=60)
hull.scale = (0.95, 1, 1.0); add(hull)
add(ylathe("band", [(0.0352, 0.062), (0.0375, 0.064), (0.0375, 0.076), (0.0352, 0.078)], "accent", (0, 0, AX_Z), seg=32))
add(ylathe("rear_cap", [(0.0, -0.1015), (0.008, -0.1012), (0.0105, -0.0985), (0.0, -0.098)], "shell2", (0, 0, AX_Z), seg=20))   # small light boss: the back must not read as a muzzle
add(soft("keel", (0.036, 0.13, 0.02), (0, 0.012, 0.02), "dark", r=0.008))
add(soft("rail", (0.024, 0.075, 0.011), (0, 0.025, 0.088), "shell2", r=0.005))
for s_ in (-1, 1):
    add(soft(f"panel{s_}", (0.004, 0.09, 0.03), (s_ * 0.0338, -0.008, AX_Z), "shell2", r=0.0018))
    for i in range(2):
        add(soft(f"vent{s_}{i}", (0.005, 0.011, 0.02), (s_ * 0.034, 0.045 + i * 0.015, AX_Z), "dark", r=0.002))
add(soft("screen_bezel", (0.03, 0.028, 0.006), (0, -0.07, 0.0822), "dark", r=0.003, rot=rotX(30)))   # on the back slope, facing the player
# ---- grip, guard, trigger mount: the grip is the old Warden pistol grip (do not change: the hand pose is solved for it)
add(pill(k, "grip", (0.046, 0.054, 0.16), (0, 0.0033, -0.0531), "rubber", r=0.016, rot=rotX(20)))
add(pill(k, "grip_band", (0.05, 0.058, 0.012), (0, -0.0107, -0.0146), "accent", r=0.004, rot=rotX(20)))
add(pill(k, "guard_front", (0.012, 0.014, 0.075), (0, 0.072, -0.024), "dark", r=0.005))
add(pill(k, "guard_bottom", (0.012, 0.045, 0.012), (0, 0.052, -0.06), "dark", r=0.005))
add(pill(k, "trigger_mount", (0.022, 0.03, 0.014), (0, 0.03, 0.003), "dark", r=0.004))
# ---- nose: short tapered barrel, emitter housing, three prongs around the emitter
add(ylathe("nose", [(0.0, 0.095), (0.03, 0.095), (0.03, 0.108), (0.025, 0.13), (0.0, 0.13)], "dark", (0, 0, AX_Z)))
add(ylathe("emit_housing", [(0.0, 0.13), (0.023, 0.13), (0.024, 0.14), (0.02, 0.146), (0.0, 0.146)], "dark", (0, 0, AX_Z)))
for j in range(3):
    a = math.radians(90 + 120 * j)
    add(pill(k, f"prong{j}", (0.007, 0.028, 0.007), (0.026 * math.cos(a), 0.142, AX_Z + 0.026 * math.sin(a)), "shell2", r=0.003))
add(soft("sight", (0.005, 0.012, 0.008), (0, 0.055, 0.095), "accent", r=0.002))

notches = []
ring = ylathe("ring", [(0.028, -0.006), (0.034, -0.005), (0.034, 0.005), (0.028, 0.006)], "accent", (0, 0.118, AX_Z))
for j in range(6):
    a = j * math.pi / 3
    notches.append(pill(k, f"notch{j}", (0.007, 0.014, 0.008), (0.034 * math.cos(a), 0.118, AX_Z + 0.034 * math.sin(a)), "dark", r=0.002, rot=(0, -a, 0)))
ring = k.join([ring] + notches, "ring")
piv = bpy.data.objects.new("trigger_pivot", None); col.objects.link(piv); piv.location = (0, 0.03, 0.005)
trig = pill(k, "trigger", (0.013, 0.016, 0.044), (0, 0.007, -0.022), "accent", r=0.005, rot=rotX(-12)); trig.parent = piv
glow_parts = [pill(k, "screen", (0.023, 0.02, 0.003), (0, -0.0715, 0.0846), "glow", r=0.001, rot=rotX(30)),
              ylathe("emitter", [(0.0, MUZZLE_Y - 0.004), (0.017, MUZZLE_Y - 0.005), (0.01, MUZZLE_Y), (0.0, MUZZLE_Y)], "glow", (0, 0, AX_Z), seg=20)]
cw = [pill(k, f"cell_window{s}", (0.004, 0.05, 0.008), (s * 0.0358, -0.01, AX_Z + 0.004), "glow", r=0.002) for s in (-1, 1)]
glow_parts.append(k.join(cw, "cell_window"))
lamps = [pill(k, f"lamp{s}", (0.005, 0.012, 0.007), (s * 0.03, 0.088, AX_Z + 0.016), "warm", r=0.002) for s in (-1, 1)]

hold = bpy.data.objects.new("fp_hold", None); col.objects.link(hold)
xf(parts); tool = k.join(parts, "tool_static")
sz = 512 if FAST else 1024
aged_bake(k, tool, "gear_tool_c", size=sz, samples=(6 if FAST else 32), style='gloss')
tool.parent = hold
for o in (ring, piv) + tuple(glow_parts) + tuple(lamps): o.parent = hold
aged_bake(k, ring, "gear_ring_c", size=256, samples=8, style="gloss")
aged_bake(k, trig, "gear_trigger_c", size=128, samples=8, style="gloss")

bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
def act(obj, name, path, idx, keys):
    obj.animation_data_create(); obj.animation_data.action = bpy.data.actions.new(name)
    for f, v in keys:
        getattr(obj, path)[idx] = v; obj.keyframe_insert(path, index=idx, frame=f)
act(piv, "reclaimer_trigger", "rotation_euler", 0, [(1, 0.0), (5, math.radians(-22)), (14, 0.0)]); piv.rotation_euler[0] = 0
act(ring, "reclaimer_ring_spin", "rotation_euler", 1, [(1, 0.0), (24, math.radians(360))]); ring.rotation_euler[1] = 0
sc.frame_start, sc.frame_end = 1, 24; sc.render.fps = 24

bpy.ops.object.select_all(action='DESELECT')
for o in col.all_objects: o.select_set(True)
out = P(ROOT, "export", "gear_fp_reclaimer.glb")
kw = dict(filepath=out, use_selection=True, export_format='GLB', export_apply=True, export_animations=True, export_animation_mode='ACTIONS')
try: bpy.ops.export_scene.gltf(**kw, export_meshopt_compression_enable=True)
except TypeError: bpy.ops.export_scene.gltf(**kw)   # stock exporter: compress afterwards (npx @gltf-transform/cli meshopt + webp)
print("EXPORTED", out, os.path.getsize(out))
for o in col.all_objects:
    if o.type == 'MESH': o.data.calc_loop_triangles()
print("TRIS", sum(len(o.data.loop_triangles) for o in col.all_objects if o.type == 'MESH'))

# ---- grip + aim nodes (same as every Warden tool)
import fp_build
fp_build.patch_tool("reclaimer", P(ROOT, "export", "_pre_viewmodel_backup"))

# ---- review stills (Cycles, quick)
w = bpy.data.worlds.new("GW"); sc.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.05, 0.045, 0.04, 1)
for n_, loc, e, c in (("key", (1.2, -1.2, 1.5), 500, (1, 0.85, 0.7)), ("rim", (-1.5, 1.0, 1.0), 300, (0.6, 0.8, 1.0)), ("fill", (-1, -1.5, 0.5), 160, (1, 0.95, 0.9))):
    l = bpy.data.objects.new(n_, bpy.data.lights.new(n_, "POINT")); l.location = loc; l.data.energy = e; l.data.color = c; l.data.shadow_soft_size = 0.3; sc.collection.objects.link(l)
sc.render.engine = 'CYCLES'; sc.cycles.samples = 24 if FAST else 64; sc.cycles.device = 'CPU'
sc.view_settings.view_transform = 'AgX'; sc.render.resolution_x, sc.render.resolution_y = 1280, 720
cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam")); sc.collection.objects.link(cam); sc.camera = cam
def look(loc, tgt):
    cam.location = loc; cam.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
os.makedirs(P(ROOT, "previews", "gear"), exist_ok=True)
for name, loc, tgt, lens in (("c_reclaimer_34", (0.5, -0.45, 0.28), (0, 0.03, 0.01), 60), ("c_reclaimer_side", (-0.65, 0.03, 0.05), (0, 0.03, 0.0), 60),
                             ("c_reclaimer_back", (-0.12, -0.55, 0.22), (0, 0.0, 0.03), 60)):
    cam.data.lens = lens; look(loc, tgt); sc.frame_set(1)
    sc.render.filepath = P(ROOT, "previews", "gear", name + ".png"); bpy.ops.render.render(write_still=True)
print("DONE")
