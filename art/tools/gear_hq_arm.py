"""Gear HQ (headless): Reclaimer + first-person gloved hand, rounded forms, aged texture atlas, thin extraction beam.
Run: blender -b --factory-startup --python gear_hq.py   (never in the shared live session; takes a few minutes)"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lm_common import *
import bpy, bmesh, math
from mathutils import Vector, Matrix
FAST = bool(os.environ.get("GEAR_FAST"))
P = os.path.join
k = Kit("gear_hq")
sc, col = k.sc, k.col
M = k.M
M.update(
    shell=make_mat("g_shell", (0.30, 0.33, 0.31), 0.55, 0.3), shell2=make_mat("g_shell2", (0.46, 0.45, 0.40), 0.6, 0.2),
    dark=make_mat("g_dark", (0.05, 0.055, 0.06), 0.45, 0.8), rubber=make_mat("g_rubber", (0.03, 0.03, 0.032), 0.9, 0.0),
    accent=make_mat("g_accent", (0.70, 0.42, 0.06), 0.5, 0.25), glove=make_mat("g_glove", (0.20, 0.15, 0.10), 0.85, 0.0),
    sleeve=make_mat("g_sleeve", (0.10, 0.12, 0.105), 0.9, 0.0),
    glow=make_mat("g_glow", (0.2, 0.8, 0.7), 0.3, 0, (0.25, 0.95, 0.8), 3.0),
    warm=make_mat("g_warm", (1, 0.8, 0.5), 0.3, 0, (1, 0.7, 0.38), 5.0),
    beam=make_mat("g_beam", (0.2, 0.9, 0.8), 0.3, 0, (0.3, 1.0, 0.9), 6.0, alpha=0.55),
    hglove=make_mat('g_hglove', (0.15, 0.105, 0.07), 0.85, 0.0), hrubber=make_mat('g_hrubber', (0.04, 0.04, 0.045), 0.9, 0.0),
    haccent=make_mat('g_haccent', (0.5, 0.31, 0.06), 0.6, 0.1), hsleeve=make_mat('g_hsleeve', (0.085, 0.10, 0.09), 0.9, 0.0),
    beamsheath=make_mat("g_beam_sheath", (0.2, 0.9, 0.8), 0.3, 0, (0.3, 1.0, 0.9), 3.0, alpha=0.14),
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

parts = []
def add(o): parts.append(o); return o
# ---- tool body: soft rounded forms
add(pill(k, "chassis", (0.074, 0.20, 0.034), (0, 0.045, 0.018), "dark", r=0.012))
add(pill(k, "body", (0.098, 0.20, 0.06), (0, 0.045, 0.056), "shell", r=0.022))
add(pill(k, "cowl", (0.066, 0.14, 0.028), (0, 0.04, 0.1), "shell2", r=0.012))
add(pill(k, "spine", (0.02, 0.12, 0.008), (0, 0.045, 0.117), "accent", r=0.003))
for s in (-1, 1):
    add(pill(k, f"panel{s}", (0.006, 0.13, 0.044), (s * 0.05, 0.04, 0.056), "shell2", r=0.002))
    for i in range(3):
        add(pill(k, f"vent{s}{i}", (0.008, 0.02, 0.028), (s * 0.052, i * 0.036 - 0.01, 0.056), "dark", r=0.003))
    for (y, z) in ((-0.025, 0.04), (-0.025, 0.074), (0.105, 0.04), (0.105, 0.074)):
        o = ylathe(f"screw{s}_{y}_{z}", [(0.0, 0.0), (0.005, 0.0), (0.005, 0.003), (0.0, 0.003)], "dark", (s * 0.0535, y, z), seg=8)
        o.data.transform(Matrix.Rotation(math.pi / 2 * s, 4, 'Z')); add(o)
# grip: 160 mm, 160 mm, raked 20 deg (bottom forward, like the original) so an adult gloved hand fits and the barrel meets the AIM rule from the HOLD fist
add(pill(k, "grip", (0.046, 0.054, 0.16), (0, 0.0033, -0.0531), "rubber", r=0.016, rot=rotX(20)))
add(pill(k, "grip_band", (0.05, 0.058, 0.012), (0, -0.0107, -0.0146), "accent", r=0.004, rot=rotX(20)))
add(pill(k, "guard_front", (0.012, 0.016, 0.12), (0, 0.085, -0.05), "dark", r=0.005))
add(pill(k, "guard_bottom", (0.013, 0.045, 0.013), (0, 0.0625, -0.11), "dark", r=0.005))
add(pill(k, "trigger_mount", (0.022, 0.03, 0.014), (0, 0.03, 0.003), "dark", r=0.004))
# cylinder cell on the back with bands
add(ylathe("cell", [(0.0, -0.165), (0.03, -0.165), (0.037, -0.158), (0.042, -0.14), (0.042, -0.08), (0.036, -0.072), (0.0, -0.07)], "dark", (0, 0, 0.056)))
for n_, y in (("a", -0.14), ("b", -0.1)):
    add(ylathe(f"cell_band{n_}", [(0.0425, y - 0.008), (0.045, y - 0.006), (0.045, y + 0.006), (0.0425, y + 0.008)], "accent", (0, 0, 0.056), seg=24))
add(pill(k, "cell_neck", (0.052, 0.024, 0.052), (0, -0.07, 0.056), "dark", r=0.01))
# barrel with focus rings, emitter housing
add(ylathe("barrel", [(0.0, 0.12), (0.031, 0.12), (0.028, 0.14), (0.026, 0.19), (0.03, 0.2), (0.0, 0.2)], "dark", (0, 0, 0.056)))
for n_, y in (("a", 0.135), ("b", 0.16), ("c", 0.18)):
    add(ylathe(f"focus{n_}", [(0.026, y - 0.005), (0.034, y - 0.004), (0.034, y + 0.004), (0.026, y + 0.005)], "shell2", (0, 0, 0.056)))
add(ylathe("emit_housing", [(0.0, 0.218), (0.03, 0.218), (0.03, 0.226), (0.022, 0.234), (0.0, 0.234)], "dark", (0, 0, 0.056)))
# conduit hose (curved) with clips
add(tube(k, "conduit", [(-0.03, -0.07, 0.098), (-0.047, -0.03, 0.108), (-0.049, 0.03, 0.108), (-0.047, 0.09, 0.1), (-0.035, 0.125, 0.085)], 0.0065, "rubber", sides=8))
for y in (-0.03, 0.03, 0.09):
    add(pill(k, f"clip{y}", (0.018, 0.012, 0.012), (-0.049, y, 0.108 if y < 0.07 else 0.1), "accent", r=0.003))
add(pill(k, "tool_slot", (0.03, 0.1, 0.028), (0, 0.09, 0.0), "shell2", r=0.011))
add(pill(k, "screen_bezel", (0.06, 0.054, 0.01), (0, -0.015, 0.127), "dark", r=0.004, rot=rotX(-14)))
# hand + sleeve (stand-in until character design)
hand = []
def H(o): hand.append(o); return o
gy, gz = -0.03, -0.04
GRIP_DZ = -0.005
H(pill(k, "palm", (0.056, 0.036, 0.08), (0.002, gy - 0.034, gz + 0.012), "hglove", r=0.017))
H(pill(k, "heel", (0.05, 0.03, 0.03), (0.004, gy - 0.038, gz + 0.052), "hglove", r=0.012))
for i, z in enumerate((gz + 0.04, gz + 0.012, gz - 0.016, gz - 0.043)):
    w = 0.012 if i < 3 else 0.010
    H(pill(k, f"f{i}_p", (0.016, 0.034, w * 1.7), (0.03, gy + 0.0, z), "hglove", r=w * 0.7))
    H(pill(k, f"f{i}_d", (0.032, 0.016, w * 1.7), (0.012, gy + 0.034, z), "hglove", r=w * 0.7))
H(pill(k, "index", (0.011, 0.04, 0.013), (0.0, 0.043, -0.026), "hglove", r=0.005))
H(pill(k, "thumb_a", (0.02, 0.026, 0.02), (-0.03, gy - 0.026, gz + 0.04), "hglove", r=0.008))
H(pill(k, "thumb_b", (0.014, 0.036, 0.014), (-0.032, gy + 0.004, gz + 0.04), "hglove", r=0.006, rot=(0, 0, math.radians(8))))
H(pill(k, "knuckles", (0.046, 0.012, 0.02), (0.002, gy - 0.054, gz + 0.03), "hrubber", r=0.005))
wrist = Vector((0.012, gy - 0.056, gz + 0.052)); d = Vector((0.55, -1.0, -0.55)).normalized()
q = d.to_track_quat('Z', 'Y').to_euler()
for nm, prof, off, m_ in (("cuff", [(0.034, -0.014), (0.038, -0.014), (0.038, 0.014), (0.034, 0.014)], 0.03, "haccent"),
                          ("hsleeve", [(0.0, 0.0), (0.033, 0.0), (0.04, 0.12), (0.052, 0.34), (0.0, 0.34)], 0.025, "hsleeve"),
                          ("wristglove", [(0.0, 0.0), (0.03, 0.0), (0.034, 0.07), (0.0, 0.07)], -0.02, "hglove")):
    o = lathe(k, nm, prof, m_, seg=18, loc=tuple(wrist + d * off)); o.rotation_euler = q; H(o)
# ---- separate animated / emissive parts
notches = []
ring = ylathe("ring", [(0.034, -0.011), (0.041, -0.009), (0.041, 0.009), (0.034, 0.011)], "accent", (0, 0.205, 0.056))
for j in range(6):
    a = j * math.pi / 3
    notches.append(pill(k, f"notch{j}", (0.009, 0.026, 0.011), (0.041 * math.cos(a), 0.205, 0.056 + 0.041 * math.sin(a)), "dark", r=0.003, rot=(0, -a, 0)))
ring = k.join([ring] + notches, "ring")
piv = bpy.data.objects.new("trigger_pivot", None); col.objects.link(piv); piv.location = (0, 0.03, 0.005)
trig = pill(k, "trigger", (0.013, 0.016, 0.044), (0, 0.007, -0.022), "accent", r=0.005, rot=rotX(-12)); trig.parent = piv
glow_parts = [pill(k, "screen", (0.046, 0.04, 0.005), (0, -0.015, 0.1325), "glow", r=0.001, rot=rotX(-14)),
              ylathe("emitter", [(0.0, 0.234), (0.02, 0.232), (0.012, 0.238), (0.0, 0.238)], "glow", (0, 0, 0.056), seg=20),
              pill(k, "cell_window", (0.008, 0.034, 0.012), (0, -0.115, 0.1), "glow", r=0.003)]
lamps = [pill(k, f"lamp{s}", (0.008, 0.032, 0.014), (s * 0.052, 0.12, 0.08), "warm", r=0.004) for s in (-1, 1)]
# ---- thin constant-width beam + pulses
L = 1.2
beam = bpy.data.objects.new("beam", None); col.objects.link(beam); beam.location = (0, 0.238, 0.056)
core = ylathe("beam_core", [(0.0035, 0.0), (0.0035, L)], "beam", (0, 0, 0), seg=8); core.parent = beam
sheath = ylathe("beam_sheath", [(0.011, 0.0), (0.011, L)], "beamsheath", (0, 0, 0), seg=10); sheath.parent = beam
pulses = []
for j in range(3):
    pe = bpy.data.objects.new(f"pulse{j}", None); col.objects.link(pe); pe.location = (0, 0.238, 0.056)
    pm = ylathe(f"pulse{j}_mesh", [(0.0, -0.035), (0.009, -0.02), (0.009, 0.02), (0.0, 0.035)], "beam", (0, 0, 0), seg=8); pm.parent = pe
    pulses.append(pe)

# ---- merge, bake aged atlas, hand + sleeve atlas
hold = bpy.data.objects.new("fp_hold", None); col.objects.link(hold)
xf(parts); tool = k.join(parts, "tool_static")
for o_ in hand: bpy.data.objects.remove(o_)
# the arm is not embedded any more: tools attach to gear_fp_arm.glb through their `grip` node (art/docs/fp_viewmodel_standard.md)

sz = 512 if FAST else 1024
aged_bake(k, tool, "gear_tool", size=sz, samples=(6 if FAST else 32))
tool.parent = hold
for o in (ring, piv, beam) + tuple(pulses) + tuple(glow_parts) + tuple(lamps): o.parent = hold
# aged look on animated bits (small atlases)
aged_bake(k, ring, "gear_ring", size=256, samples=8)
aged_bake(k, trig, "gear_trigger", size=128, samples=8)

# ---- animation
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
def act(obj, name, path, idx, keys):
    obj.animation_data_create(); obj.animation_data.action = bpy.data.actions.new(name)
    for f, v in keys:
        getattr(obj, path)[idx] = v; obj.keyframe_insert(path, index=idx, frame=f)
act(piv, "reclaimer_trigger", "rotation_euler", 0, [(1, 0.0), (5, math.radians(-22)), (14, 0.0)]); piv.rotation_euler[0] = 0
act(ring, "reclaimer_ring_spin", "rotation_euler", 1, [(1, 0.0), (24, math.radians(360))]); ring.rotation_euler[1] = 0
beam.animation_data_create(); beam.animation_data.action = bpy.data.actions.new("reclaimer_beam")
for f, s in ((1, 0.001), (5, 1.0), (24, 1.0), (28, 0.001)):
    beam.scale = (1, s, 1); beam.keyframe_insert("scale", frame=f)
beam.scale = (1, 1, 1)
for j, pe in enumerate(pulses):
    pe.animation_data_create(); pe.animation_data.action = bpy.data.actions.new(f"reclaimer_pulse{j}")
    for f in range(1, 25):
        t = ((f - 1) / 24 + j / 3) % 1.0
        pe.location[1] = 0.238 + (L - 0.05) * (1 - t); pe.keyframe_insert("location", index=1, frame=f)
        s_ = 0.001 if t < 1 / 24 else 1.0
        pe.scale = (s_, s_, s_); pe.keyframe_insert("scale", frame=f)
    pe.location[1] = 0.238; pe.scale = (1, 1, 1)
hold.animation_data_create(); hold.animation_data.action = bpy.data.actions.new("fp_draw_holster")
for f, z, rx in ((1, -0.28, 40), (10, 0.0, 0), (20, 0.0, 0), (28, -0.28, 40)):
    hold.location = (0, 0, z); hold.rotation_euler = (math.radians(rx), 0, 0)
    hold.keyframe_insert("location", index=2, frame=f); hold.keyframe_insert("rotation_euler", index=0, frame=f)
hold.location = (0, 0, 0); hold.rotation_euler = (0, 0, 0)
sc.frame_start, sc.frame_end = 1, 40; sc.render.fps = 24

# ---- export
allobj = [o for o in bpy.data.objects if o.name not in ("preview_ground",)]
bpy.ops.object.select_all(action='DESELECT')
for o in col.all_objects: o.select_set(True)
out = P(ROOT, "export", "gear_fp_reclaimer.glb")
bpy.ops.export_scene.gltf(filepath=out, use_selection=True, export_format='GLB', export_apply=True, export_animations=True,
    export_animation_mode='ACTIONS', export_meshopt_compression_enable=True)
print("EXPORTED", out, os.path.getsize(out))

# ---- previews
w = bpy.data.worlds.new("GW"); sc.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.04, 0.035, 0.03, 1); w.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0
for n_, loc, e, c in (("key", (1.2, -1.2, 1.5), 500, (1, 0.75, 0.5)), ("rim", (-1.5, 1.0, 1.0), 300, (0.5, 0.75, 1.0)), ("fill", (-1, -1.5, 0.5), 140, (1, 0.9, 0.8))):
    l = bpy.data.objects.new(n_, bpy.data.lights.new(n_, "POINT")); l.location = loc; l.data.energy = e; l.data.color = c; l.data.shadow_soft_size = 0.3; sc.collection.objects.link(l)
sc.view_settings.view_transform = 'AgX'; sc.render.resolution_x, sc.render.resolution_y = (640, 360) if FAST else (1280, 720)
sc.eevee.taa_render_samples = 24
cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam")); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 38
def look(loc, tgt):
    cam.location = loc; cam.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
os.makedirs(P(ROOT, "previews", "gear", "frames"), exist_ok=True)
def still(name, loc, tgt, frame=1, lens=38):
    cam.data.lens = lens; look(loc, tgt); sc.frame_set(frame)
    sc.render.filepath = P(ROOT, "previews", "gear", name); bpy.ops.render.render(write_still=True)
# stills with all animations evaluated at given frames: beam on at 14
hold.animation_data.action = None; hold.location = (0, 0, 0); hold.rotation_euler = (0, 0, 0)
still("hq_reclaimer_fp.png", (-0.22, -0.8, 0.25), (0.05, 0.4, 0.0), frame=14)
still("hq_reclaimer_34.png", (0.55, -0.5, 0.3), (0, 0.05, 0.03), frame=1, lens=60)
still("hq_reclaimer_side.png", (0.7, 0.05, 0.1), (0, 0.04, 0.03), frame=1, lens=60)
if not FAST:
    look((-0.22, -0.8, 0.25), (0.05, 0.4, 0.0)); cam.data.lens = 38
    for f in range(1, 29):
        sc.frame_set(f); sc.render.filepath = P(ROOT, "previews", "gear", "frames", f"h_{f-1:03d}.png"); bpy.ops.render.render(write_still=True)
print("DONE")
