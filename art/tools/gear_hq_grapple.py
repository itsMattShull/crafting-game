"""Gear HQ (headless): Reclaimer + first-person gloved hand, rounded forms, aged texture atlas, thin extraction beam.
Run: blender -b --factory-startup --python gear_hq.py   (never in the shared live session; takes a few minutes)"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lm_common import *
import bpy, bmesh, math
from mathutils import Vector, Matrix
FAST = bool(os.environ.get("GEAR_FAST"))
P = os.path.join
k = Kit("gear_hq_grapple")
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
    rope=make_mat('g_rope', (0.035, 0.03, 0.028), 0.9, 0.0),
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
add(pill(k, "chassis", (0.07, 0.19, 0.034), (0, 0.0, 0.02), "dark", r=0.012))
add(pill(k, "body", (0.094, 0.19, 0.064), (0, 0.0, 0.058), "shell", r=0.022))
add(pill(k, "cowl", (0.056, 0.11, 0.026), (0, -0.025, 0.103), "shell2", r=0.012))
add(pill(k, "spine", (0.02, 0.09, 0.008), (0, -0.025, 0.118), "accent", r=0.003))
add(pill(k, "pack", (0.066, 0.07, 0.056), (0, -0.115, 0.052), "dark", r=0.014))
add(pill(k, "pack_cap", (0.05, 0.012, 0.04), (0, -0.155, 0.052), "shell2", r=0.005))
for s_ in (-1, 1):
    add(pill(k, f"panel{s_}", (0.006, 0.12, 0.04), (s_ * 0.049, 0.0, 0.056), "shell2", r=0.002))
# grip: 160 mm, 160 mm, raked 20 deg (bottom forward, like the original) so an adult gloved hand fits and the barrel meets the AIM rule from the HOLD fist
add(pill(k, "grip", (0.046, 0.054, 0.16), (0, -0.0049, -0.0531), "rubber", r=0.016, rot=rotX(20)))
add(pill(k, "grip_band", (0.05, 0.058, 0.012), (0, -0.0189, -0.0146), "accent", r=0.004, rot=rotX(20)))
add(pill(k, "guard_front", (0.012, 0.016, 0.12), (0, 0.075, -0.05), "dark", r=0.005))
add(pill(k, "guard_bottom", (0.013, 0.046, 0.013), (0, 0.052, -0.11), "dark", r=0.005))
add(pill(k, "trigger_mount", (0.022, 0.03, 0.014), (0, 0.016, 0.004), "dark", r=0.004))
# launch tube, bands, muzzle
add(ylathe("tube", [(0.0, 0.06), (0.036, 0.06), (0.034, 0.08), (0.034, 0.215), (0.038, 0.225), (0.0, 0.225)], "dark", (0, 0, 0.056)))
for n_, y in (("a", 0.1), ("b", 0.16)):
    add(ylathe(f"tube_band{n_}", [(0.034, y - 0.006), (0.041, y - 0.005), (0.041, y + 0.005), (0.034, y + 0.006)], "shell2", (0, 0, 0.056)))
add(ylathe("muzzle", [(0.036, 0.2), (0.046, 0.203), (0.046, 0.226), (0.03, 0.232), (0.026, 0.226)], "accent", (0, 0, 0.056)))
add(pill(k, "gauge", (0.008, 0.05, 0.032), (0.049, 0.0, 0.076), "dark", r=0.003))
add(pill(k, "tool_rail", (0.03, 0.12, 0.014), (0, 0.05, 0.0), "shell2", r=0.005))
# reel on the left side (animated, own object)
reel_parts = []
reel_parts.append(lathe(k, "r_drum", [(0.012, -0.022), (0.036, -0.022), (0.036, 0.022), (0.012, 0.022)], "shell2", seg=20, loc=(0, 0, 0)))
for sgn in (-1, 1):
    z0 = sgn * 0.026 - 0.0035
    reel_parts.append(lathe(k, f"r_flange{sgn}", [(0.0, z0), (0.042, z0), (0.042, z0 + 0.007), (0.0, z0 + 0.007)], "dark", seg=20, loc=(0, 0, 0)))
for j in range(4):
    reel_parts.append(pill(k, f"r_spoke{j}", (0.062, 0.006, 0.01), (0, 0, 0.0), "dark", r=0.002, rot=(0, 0, math.radians(j * 45))))
reel_parts.append(lathe(k, "r_hub", [(0.0, -0.034), (0.012, -0.034), (0.012, 0.034), (0.0, 0.034)], "accent", seg=12, loc=(0, 0, 0)))
for o in reel_parts: o.data.transform(Matrix.Rotation(math.pi / 2, 4, 'Y')); o.location = (0, 0, 0)
xf(reel_parts)
reel = k.join(reel_parts, "reel")
reel.location = (-0.072, -0.02, 0.058)
# hook (animated) + line
hook_parts = [ylathe("h_shaft", [(0.0, -0.03), (0.011, -0.03), (0.011, 0.02), (0.014, 0.024), (0.0, 0.06)], "dark", (0, 0, 0)),
              ylathe("h_collar", [(0.011, -0.02), (0.017, -0.018), (0.017, -0.006), (0.011, -0.004)], "accent", (0, 0, 0))]
for j in range(3):
    a = j * 120
    pr = pill(k, f"h_prong{j}", (0.007, 0.048, 0.013), (0.019 * math.sin(math.radians(a)), -0.016, 0.019 * math.cos(math.radians(a))), "accent", r=0.003, rot=(math.radians(18) * 0, 0, 0))
    pr.rotation_euler = (0, math.radians(a), 0); hook_parts.append(pr)
xf(hook_parts); hookm = k.join(hook_parts, "hook")
hookm.location = (0, 0.215, 0.056)
line = ylathe("line", [(0.0035, 0.0), (0.0035, 1.0)], "rope", (0, 0.215, 0.056), seg=6)
line.scale = (1, 0.001, 1)
piv = bpy.data.objects.new("trigger_pivot", None); col.objects.link(piv); piv.location = (0, 0.02, 0.01)
trig = pill(k, "trigger", (0.013, 0.016, 0.044), (0, 0.007, -0.022), "accent", r=0.005, rot=rotX(-12)); trig.parent = piv
glow_parts = [pill(k, "gauge_glow", (0.005, 0.038, 0.012), (0.0525, 0.0, 0.076), "glow", r=0.002)]
lamps = [pill(k, f"lamp{s_}", (0.008, 0.032, 0.014), (s_ * 0.049, 0.07, 0.084), "warm", r=0.004) for s_ in (-1, 1)]
# hand + sleeve (stand-in until character design)
hand = []
def H(o): hand.append(o); return o
gy, gz = -0.05, -0.04
H(pill(k, "palm", (0.056, 0.036, 0.08), (0.002, gy - 0.034, gz + 0.012), "hglove", r=0.017))
H(pill(k, "heel", (0.05, 0.03, 0.03), (0.004, gy - 0.038, gz + 0.052), "hglove", r=0.012))
for i, z in enumerate((gz + 0.04, gz + 0.012, gz - 0.016, gz - 0.043)):
    w = 0.012 if i < 3 else 0.010
    H(pill(k, f"f{i}_p", (0.016, 0.034, w * 1.7), (0.03, gy + 0.0, z), "hglove", r=w * 0.7))
    H(pill(k, f"f{i}_d", (0.032, 0.016, w * 1.7), (0.012, gy + 0.034, z), "hglove", r=w * 0.7))
H(pill(k, "index", (0.011, 0.04, 0.013), (0.0, 0.034, -0.03), "hglove", r=0.005))
H(pill(k, "thumb_a", (0.02, 0.026, 0.02), (-0.03, gy - 0.026, gz + 0.04), "hglove", r=0.008))
H(pill(k, "thumb_b", (0.014, 0.036, 0.014), (-0.032, gy + 0.004, gz + 0.04), "hglove", r=0.006, rot=(0, 0, math.radians(8))))
H(pill(k, "knuckles", (0.046, 0.012, 0.02), (0.002, gy - 0.054, gz + 0.03), "hrubber", r=0.005))
wrist = Vector((0.012, gy - 0.056, gz + 0.052)); d = Vector((0.55, -1.0, -0.55)).normalized()
q = d.to_track_quat('Z', 'Y').to_euler()
for nm, prof, off, m_ in (("cuff", [(0.034, -0.014), (0.038, -0.014), (0.038, 0.014), (0.034, 0.014)], 0.03, "haccent"),
                          ("hsleeve", [(0.0, 0.0), (0.033, 0.0), (0.04, 0.12), (0.052, 0.34), (0.0, 0.34)], 0.025, "hsleeve"),
                          ("wristglove", [(0.0, 0.0), (0.03, 0.0), (0.034, 0.07), (0.0, 0.07)], -0.02, "hglove")):
    o = lathe(k, nm, prof, m_, seg=18, loc=tuple(wrist + d * off)); o.rotation_euler = q; H(o)

hold = bpy.data.objects.new("fp_hold", None); col.objects.link(hold)
xf(parts); tool = k.join(parts, "tool_static")
for o_ in hand: bpy.data.objects.remove(o_)
# the arm is not embedded any more: tools attach to gear_fp_arm.glb through their `grip` node (art/docs/fp_viewmodel_standard.md)

sz = 512 if FAST else 1024
aged_bake(k, tool, "grp_tool", size=sz, samples=(6 if FAST else 32))
aged_bake(k, reel, "grp_reel", size=256, samples=8)
aged_bake(k, hookm, "grp_hook", size=256, samples=8)
aged_bake(k, trig, "grp_trigger", size=128, samples=8)
for o in (tool, reel, hookm, line, piv) + tuple(glow_parts) + tuple(lamps): o.parent = hold
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'BEZIER'
def act(obj, name, path, idx, keys):
    obj.animation_data_create(); obj.animation_data.action = bpy.data.actions.new(name)
    for f, v in keys:
        getattr(obj, path)[idx] = v; obj.keyframe_insert(path, index=idx, frame=f)
y0 = 0.215
act(hookm, "grapple_hook", "location", 1, [(1, y0), (8, y0 + 0.7), (24, y0 + 0.7), (40, y0)]); hookm.location[1] = y0
act(line, "grapple_line", "scale", 1, [(1, 0.001), (8, 0.7), (24, 0.7), (40, 0.001)]); line.scale[1] = 0.001
act(reel, "grapple_reel", "rotation_euler", 0, [(1, 0), (8, math.radians(-540)), (24, math.radians(-540)), (40, 0)]); reel.rotation_euler[0] = 0
act(piv, "grapple_trigger", "rotation_euler", 0, [(1, 0.0), (3, math.radians(-22)), (10, 0.0)]); piv.rotation_euler[0] = 0
hold.animation_data_create(); hold.animation_data.action = bpy.data.actions.new("fp_draw_holster")
for f, z, rx in ((1, -0.28, 40), (10, 0.0, 0), (20, 0.0, 0), (28, -0.28, 40)):
    hold.location = (0, 0, z); hold.rotation_euler = (math.radians(rx), 0, 0)
    hold.keyframe_insert("location", index=2, frame=f); hold.keyframe_insert("rotation_euler", index=0, frame=f)
hold.location = (0, 0, 0); hold.rotation_euler = (0, 0, 0)
sc.frame_start, sc.frame_end = 1, 40; sc.render.fps = 24
bpy.ops.object.select_all(action='DESELECT')
for o in col.all_objects: o.select_set(True)
out = P(ROOT, "export", "gear_fp_grapple.glb")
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

parts_a = [(o, o.animation_data.action) for o in (hookm, line, reel, piv)]
def acts(on):
    for o, a in parts_a: o.animation_data.action = a if on else None
    if not on:
        hookm.location[1] = y0; line.scale[1] = 0.001; reel.rotation_euler[0] = 0; piv.rotation_euler[0] = 0
hold.animation_data.action = None; hold.location = (0, 0, 0); hold.rotation_euler = (0, 0, 0)
still("hq_grapple_fp.png", (-0.22, -0.8, 0.25), (0.05, 0.4, 0.0), frame=1)
still("hq_grapple_fire.png", (-0.3, -0.9, 0.35), (0.0, 0.5, 0.05), frame=8, lens=34)
still("hq_grapple_34.png", (0.55, -0.5, 0.3), (0, 0.0, 0.03), frame=1, lens=60)
if not FAST:
    look((-0.3, -0.9, 0.35), (0.0, 0.5, 0.05)); cam.data.lens = 34
    n = 0
    ha = bpy.data.actions.get("fp_draw_holster")
    acts(False); hold.animation_data.action = ha
    for f in range(1, 11):
        sc.frame_set(f); sc.render.filepath = P(ROOT, "previews", "gear", "frames", f"q_{n:03d}.png"); bpy.ops.render.render(write_still=True); n += 1
    hold.animation_data.action = None; hold.location = (0, 0, 0); hold.rotation_euler = (0, 0, 0); acts(True)
    for f in range(1, 41, 2):
        sc.frame_set(f); sc.render.filepath = P(ROOT, "previews", "gear", "frames", f"q_{n:03d}.png"); bpy.ops.render.render(write_still=True); n += 1
print("DONE")
