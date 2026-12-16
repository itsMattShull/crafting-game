"""Shovel (right hand): short-handled digging spade for the Warden. Headless: blender -b --factory-startup --python gear_shovel.py [-- fast|nobake]
Builds in a canonical frame (Z up the shaft, Y = concave side of the blade, X right), maps it into tool space with char_rig.shovel_frame(),
bakes one aged atlas, exports art/export/gear_shovel.glb (fp_hold > shovel_swing > shovel_tool; clips fp_draw_holster, shovel_dig) and renders
first-person stills / the dig clip with the rigged arm (arm_grip_shovel pose, arm_dig_shovel clip are exported by char_rig.export_arm)."""
import sys, os, math, subprocess
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
FASTM = "fast" in ARGS or bool(os.environ.get("GEAR_FAST"))
import bpy, bmesh
from mathutils import Vector, Matrix, Euler
import cache_common as CC
from cache_common import slab, cylx, torus_arc, arc_profile, tris, add_materials, ptube
import lm_common as LC
ns = {"__name__": "char_rig_ns"}
exec(open(os.path.join(HERE, "char_rig.py")).read(), ns)
ROOT = CC.ROOT; EXPORT = os.path.join(ROOT, "export"); PREVD = os.path.join(ROOT, "previews", "shovel"); os.makedirs(PREVD, exist_ok=True)
FPS = 24; D = math.radians

k = LC.Kit("shovel"); CC.add_materials(k); sc, col = k.sc, k.col; sc.render.fps = FPS
k.M["blade"] = LC.make_mat("cm_blade", (0.13, 0.135, 0.14), 0.5, 0.9); k.M["blade"]["cache_style"] = "rust"
F = ns["shovel_frame"]()
parts = []
def P(o): o.matrix_world = F @ o.matrix_basis; parts.append(o); return o   # matrix_basis: matrix_world is stale until the depsgraph updates
S = lambda *a, **kw: slab(k, *a, **kw)

# ---------------- canonical shovel (metres): grip centre at the origin, +Z toward the handle, blade below -------------
SHAFT_TOP, SHAFT_BOT = 0.185, -0.25   # short entrenching spade: ~0.69 m overall
P(cylx(k, "shaft", 0.0158, SHAFT_TOP - SHAFT_BOT, (0, 0, (SHAFT_TOP + SHAFT_BOT) / 2), "ochre", 'Z', 12))
# canvas-wrapped grip with lashing rings (bone canvas)
P(cylx(k, "wrap", 0.0192, 0.17, (0, 0, -0.01), "canvas", 'Z', 14))   # long enough for the whole fist (viewmodel standard)
for i in range(6):
    P(cylx(k, "wrap_band", 0.0205, 0.0075, (0, 0, -0.066 + i * 0.0265), "canvas", 'Z', 14))
for zz in (0.078, -0.098):
    P(torus_arc(k, "lash", 0.0198, 0.0027, (0, 0, zz), "rope", a0=0, a1=2 * math.pi, seg=12, sides=4, plane='XY'))
P(cylx(k, "wrap_end", 0.0172, 0.01, (0, 0, 0.088), "rope", 'Z', 10))
# D-handle (flat bar + half-ellipse loop in the blade plane), ochre steel tube, with a bone wrap on the bar
dz0 = SHAFT_TOP + 0.004
pts = [(-0.056, dz0)] + [(0.056 * math.cos(math.pi * i / 14) * 1.0, dz0 + 0.07 * math.sin(math.pi * i / 14)) for i in range(0, 15)][::-1] + [(0.056, dz0)]
loop = [(0.056 * math.cos(math.pi * i / 16), dz0 + 0.074 * math.sin(math.pi * i / 16)) for i in range(17)]
path = [(x, 0, z) for x, z in [(-0.056, dz0)] + loop[::-1] + [(0.056, dz0)]][::1]
path = [(-0.056, 0, dz0 + 0.0)] + [(x, 0, z) for x, z in loop[::-1][1:-1]] + [(0.056, 0, dz0 + 0.0)]
path = [(0.056, 0, dz0)] + [(x, 0, z) for x, z in loop[1:-1]] + [(-0.056, 0, dz0)]
P(ptube(k, "dgrip", path, 0.0118, "ochre", 8))
P(ptube(k, "dbar", [(-0.056, 0, dz0), (0.056, 0, dz0)], 0.0118, "ochre", 8, up=(0, 1, 0)))
P(cylx(k, "dwrap", 0.0158, 0.07, (0, 0, dz0 + 0.0), "canvas", 'X', 10))
P(S("dcollar", (0.052, 0.036, 0.03), (0, 0, SHAFT_TOP - 0.006), "charcoal", r=0.008))
# socket / ferrule (charcoal steel) from shaft into the blade
P(cylx(k, "ferrule", 0.0205, 0.092, (0, 0, -0.214), "charcoal", 'Z', 14, r2=0.0125, rot=(0, 0, 0))) if False else None
bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=14, radius1=0.0125, radius2=0.0225, depth=0.1)
me = bpy.data.meshes.new("ferrule"); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new("ferrule", me); o.location = (0, 0, -0.155)
me.materials.append(k.M["charcoal"]); col.objects.link(o)
for p_ in me.polygons: p_.use_smooth = True
P(o)
for sy in (-1, 1):
    P(cylx(k, "rivet", 0.0055, 0.008, (0, sy * 0.0225, -0.14), "steel_worn", 'Y', 6))
# blade: dished plate (concave toward +Y), width widens then rounds to a worn tip. v: 0 at the socket, 1 at the tip
BL0, BL1 = -0.205, -0.420   # entrenching-spade blade: ~16.5 cm wide, ~21.5 cm long
def hw(v):
    if v < 0.62: return 0.030 + 0.0525 * min(1.0, v / 0.3) ** 0.8
    return 0.0825 * math.sqrt(max(0.0, 1 - ((v - 0.62) / 0.4) ** 2.0))
NX, NV = 9, 11
bm = bmesh.new(); grid = []
for iv in range(NV):
    v = iv / (NV - 1); z = BL0 + (BL1 - BL0) * v; w = max(hw(v), 0.006)
    row = []
    for ix in range(NX):
        u = -1 + 2 * ix / (NX - 1); x = u * w
        dish = 0.018 * (u * w / 0.0825) ** 2
        ridge = 0.0
        row.append(bm.verts.new((x, dish + 0.004 * math.sin(v * 3), z)))
    grid.append(row)
for iv in range(NV - 1):
    for ix in range(NX - 1):
        bm.faces.new((grid[iv][ix], grid[iv][ix + 1], grid[iv + 1][ix + 1], grid[iv + 1][ix]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
me = bpy.data.meshes.new("blade"); bm.to_mesh(me); bm.free()
o = bpy.data.objects.new("blade", me); me.materials.append(k.M["blade"]); col.objects.link(o)
sd = o.modifiers.new("Solid", "SOLIDIFY"); sd.thickness = 0.0055; sd.offset = -1.0
bv = o.modifiers.new("Bevel", "BEVEL"); bv.width = 0.0022; bv.segments = 1; bv.limit_method = 'ANGLE'; bv.angle_limit = math.radians(40)
for p_ in me.polygons: p_.use_smooth = True
P(o)
# worn bright cutting edge: tube along the lower outline
edge_pts = []
for iv in range(5, NV):
    v = iv / (NV - 1); z = BL0 + (BL1 - BL0) * v; w = hw(v)
    edge_pts.append((w, 0.016 * 1 + 0.002, z))
left = [(-x, y, z) for x, y, z in edge_pts]
P(LC.tube(k, "edge", left[::-1][:-1] + edge_pts, 0.0036, "steel_worn", 5)) if False else None
rim = [(-hw(iv / (NV - 1)), 0.018 * (max(hw(iv / (NV - 1)), 0.006) / 0.0825) ** 2 + 0.0004, BL0 + (BL1 - BL0) * iv / (NV - 1)) for iv in range(5, NV)]
rim_r = [(hw(iv / (NV - 1)), 0.018 * (max(hw(iv / (NV - 1)), 0.006) / 0.0825) ** 2 + 0.0004, BL0 + (BL1 - BL0) * iv / (NV - 1)) for iv in range(5, NV)]
P(LC.tube(k, "edge", rim + [(0.0, 0.0004, BL1 - 0.001)] + rim_r[::-1], 0.0033, "steel_worn", 5))
# stamped centre rib on the convex back + treads on the shoulders
P(LC.tube(k, "rib", [(0, -0.009, BL0 + 0.015), (0, -0.0075, BL0 - 0.08), (0, -0.0045, BL0 - 0.16)], 0.0065, "charcoal", 6))
for sx in (-1, 1):
    P(S("tread", (0.034, 0.012, 0.012), (sx * 0.058, 0.017, BL0 - 0.04), "steel_worn", r=0.003, rot=(0, 0, 0)))
for sx in (-1, 1):
    P(S("collar_flare", (0.028, 0.02, 0.02), (sx * 0.026, 0.0, BL0 + 0.012), "charcoal", r=0.006))
# scooped hanging loop on the shaft top? no: keep clean. Warden mark: small ochre stripe at the ferrule
P(cylx(k, "stripe", 0.0238, 0.012, (0, 0, -0.108), "ochre", "Z", 14))

# ---------------- join, bake, hierarchy -------------
bpy.ops.object.select_all(action='DESELECT')
for o in parts: o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
tool = k.join(parts, "shovel_tool")
n_tris = tris(tool)
LC.aged_bake(k, tool, "shovel", size=(512 if FASTM else 1024), samples=(8 if FASTM else 28))
hold = bpy.data.objects.new("fp_hold", None); col.objects.link(hold)
swing = bpy.data.objects.new("shovel_swing", None); col.objects.link(swing); swing.parent = hold
tool.parent = swing; tool.matrix_parent_inverse = Matrix.Identity(4)
G = ns["shovel_G"](); g0 = ns["SHOVEL_G0"]; u_ = ns["SHOVEL_U"]
tip_world = F @ Vector((0, 0, BL1))
hold["tool"] = "shovel"; hold["hand"] = "right"
hold["grip_point"] = [round(g0.x, 4), round(g0.z, 4), round(-g0.y, 4)]       # glTF Y-up
hold["blade_tip"] = [round(tip_world.x, 4), round(tip_world.z, 4), round(-tip_world.y, 4)]
hold["dig_clip"] = "shovel_dig"; hold["dig_seconds"] = 3.0; hold["draw_clip"] = "fp_draw_holster"
hold["arm_pose"] = "arm_grip_shovel"; hold["arm_dig"] = "arm_dig_shovel"

# ---------------- animation: draw/holster (same as the other tools) + 3 s dig loop -------------
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'BEZIER'
hold.animation_data_create(); hold.animation_data.action = bpy.data.actions.new("fp_draw_holster")
for f, z, rx in ((1, -0.28, 40), (10, 0.0, 0), (20, 0.0, 0), (28, -0.28, 40)):
    hold.location = (0, 0, z); hold.rotation_euler = (D(rx), 0, 0)
    hold.keyframe_insert("location", index=2, frame=f); hold.keyframe_insert("rotation_euler", index=0, frame=f)
hold.location = (0, 0, 0); hold.rotation_euler = (0, 0, 0)
swing.animation_data_create(); swing.animation_data.action = bpy.data.actions.new("shovel_dig")
dig_matrix = ns["dig_matrix"]
NF = int(3.0 * FPS)
for f in range(NF + 1):
    M_ = dig_matrix(f / FPS); swing.location = M_.to_translation(); swing.rotation_mode = 'QUATERNION'; swing.rotation_quaternion = M_.to_quaternion()
    swing.keyframe_insert("location", frame=1 + f); swing.keyframe_insert("rotation_quaternion", frame=1 + f)
for fc in (swing.animation_data.action.fcurves if hasattr(swing.animation_data.action, "fcurves") else []):
    for kp in fc.keyframe_points: kp.interpolation = 'LINEAR'
swing.location = (0, 0, 0); swing.rotation_quaternion = (1, 0, 0, 0)
sc.frame_start, sc.frame_end = 1, 1 + NF
if "nobake" not in ARGS:
    bpy.ops.object.select_all(action='DESELECT')
    for o in (hold, swing, tool): o.select_set(True)
    bpy.context.view_layer.objects.active = hold
    out = os.path.join(EXPORT, "gear_shovel.glb")
    bpy.ops.export_scene.gltf(filepath=out, use_selection=True, export_format='GLB', export_apply=True, export_extras=True, export_animations=True,
        export_animation_mode='ACTIONS', export_image_format='JPEG', export_jpeg_quality=86, export_meshopt_compression_enable=True,
        export_optimize_animation_size=True)
    print("SHOVEL_EXPORT", out, os.path.getsize(out), "tris", n_tris)
if os.environ.get("EXPORT_ONLY"): sys.exit(0)   # viewmodel previews now come from fp_render.py

# ---------------- rig + first-person previews -------------
hold.animation_data.action = None; swing.animation_data.action = None; hold.location = (0, 0, 0); hold.rotation_euler = (0, 0, 0)
sc.frame_set(1)
R = ns
arm = R["build_rig"](sc, col)
R["_REST_ROT"].clear()
for b in arm.data.bones: R["_REST_ROT"][b.name] = b.matrix_local.to_3x3()
for pb in arm.pose.bones: pb.rotation_mode = 'QUATERNION'
mats_grip, info = R["shovel_pose"]()
if os.environ.get("SHOVEL_TEST") == "recl":
    mats_grip, info = R["make_grip_pose"](R["grip_for"](-0.03, -0.035), (0.006, 0.0165, -0.017))
R["apply_pose"](arm, mats_grip)
if os.environ.get("SHOVEL_TEST") == "rest":
    R["apply_pose"](arm, {n: Matrix.Translation(Vector(d[1])) @ R["_REST_ROT"][n].to_4x4() for n, d in R["bone_defs"]().items()})
bpy.context.view_layer.update()
for nm in ("ar_upperarm", "ar_forearm", "ar_hand", "ar_middle_1"):
    pb = arm.pose.bones[nm]; print("DBG", nm, "head", [round(x, 3) for x in pb.head], "tail", [round(x, 3) for x in pb.tail], "expected_head", [round(x, 3) for x in mats_grip[nm].translation], "conn", arm.data.bones[nm].use_connect)

def fp_setup(off=(0.25, 0.46, -0.13), tool_rot=(-6.0, -14.0, 8.0), res=(1600, 900), fov=72.0, ground_z=-1.65):
    Mt = Matrix.Translation(off) @ Euler([D(a_) for a_ in tool_rot], 'XYZ').to_matrix().to_4x4(); Minv = Mt.inverted()
    cam = R["studio"](sc, col, target=(0, 1, 0), cam_loc=(0, 0, 0), lens=24, res=res)
    cam.data.sensor_fit = 'VERTICAL'; cam.data.sensor_height = 24.0; cam.data.lens = 12.0 / math.tan(D(fov / 2))
    cam.rotation_mode = 'XYZ'; cam.matrix_world = Minv @ Matrix.Rotation(D(90), 4, 'X')
    for o in list(col.objects):
        if o.name.startswith("gear_") and o.type == 'LIGHT': o.hide_render = True
    pl = bpy.data.meshes.new("fpgnd"); bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=60); bm.to_mesh(pl); bm.free()
    go = bpy.data.objects.new("fpgnd", pl); col.objects.link(go); go.matrix_world = Minv @ Matrix.Translation((0, 0, ground_z))
    go.data.materials.append(R["mat"]("fp_ground", (0.26, 0.18, 0.115), 0.95, 0.0))
    sun = bpy.data.objects.new("fpsun", bpy.data.lights.new("fpsun", "SUN")); col.objects.link(sun)
    sun.data.energy = 4.0; sun.data.color = (1.0, 0.86, 0.66); sun.rotation_euler = (D(55), 0, D(-35))
    w = sc.world; w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.62, 0.50, 0.38, 1); w.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.8
    sc.eevee.taa_render_samples = 16 if FASTM else 40
    return cam, Minv, go
cam, Minv, gnd = fp_setup(off=tuple(float(x) for x in os.environ.get("SHOVEL_OFF", "0.25,0.46,-0.13").split(",")), res=((800, 450) if FASTM else (1600, 900)))
def render(name):
    sc.render.filepath = os.path.join(PREVD, name + ".png"); bpy.ops.render.render(write_still=True); return sc.render.filepath
outs = [render(os.environ.get("HOLD_NAME", "shovel_fp_hold"))]
if os.environ.get("ONLY_HOLD"): sys.exit(0)
# alternative views of the grip (tool space cameras)
def tool_view(name, loc, tgt, lens=40):
    sc.camera = None
    c2 = bpy.data.objects.new("c2", bpy.data.cameras.new("c2")); col.objects.link(c2); c2.data.lens = lens
    c2.location = loc; c2.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); sc.camera = c2
    r = render(name); sc.camera = cam; bpy.data.objects.remove(c2); return r
gnd.hide_render = True
for o in col.objects:
    if o.name == "fpgnd": o.hide_render = True
outs.append(tool_view("shovel_grip_side", (0.55, -0.1, 0.05), (0, 0.05, -0.08), 45))
outs.append(tool_view("shovel_grip_front", (-0.12, 0.7, 0.1), (0, 0, -0.1), 45))
outs.append(tool_view("shovel_full_3q", (0.8, -0.35, 0.25), (0, 0.18, -0.2), 40))
gnd.hide_render = False
# shovel alone (no arm) on the ground for the model sheet
for o in col.objects:
    if o.type == 'ARMATURE' or o.name.startswith("ar_"): o.hide_render = True
    if o.name == "fpgnd": o.hide_render = True
sc.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.35, 0.27, 0.2, 1)
for o in col.objects:
    if o.type == 'LIGHT' and not o.name.startswith("gear_"): o.hide_render = False
bpy.context.view_layer.update()
ctr = Vector((0, 0.09, -0.17)); dist = 1.15
for nm, az, el, ln, tg, dd in (("shovel_alone_a", 40, 18, 40, ctr, 1.8), ("shovel_alone_b", -125, 22, 40, ctr, 1.8), ("shovel_blade", 25, 24, 55, Vector((0, 0.27, -0.38)), 0.75), ("shovel_handle", 150, 20, 55, Vector((0, -0.12, 0.08)), 0.7)):
    a_, e_ = D(az), D(el); loc = tg + Vector((math.sin(a_) * math.cos(e_), -math.cos(a_) * math.cos(e_), math.sin(e_))) * dd
    outs.append(tool_view(nm, loc, tg, ln))
# ---- dig clip: FP stills at the key poses + mp4 (arm re-solved per frame, shovel node keyed the same way)
for o in col.objects:
    if o.type == 'ARMATURE' or o.name.startswith("ar_"): o.hide_render = False
sc.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.62, 0.50, 0.38, 1)
sc.camera = cam
Mt_ = Minv.inverted(); TH = D(32)                                                          # camera looks ~32 deg down at the dig spot: tilt the preview ground accordingly
tip_t = Vector((F @ Vector((0, 0, BL1))))
M_press = R["dig_matrix"](1.6); tip_cam = Mt_ @ (M_press @ tip_t)
nrm = Vector((0, -math.sin(TH), math.cos(TH)))
gnd.matrix_world = Minv @ Matrix.Translation(nrm * (nrm.dot(tip_cam) - 0.012)) @ Matrix.Rotation(TH, 4, 'X'); gnd.hide_render = False
def pose_at(t):
    M_ = R["dig_matrix"](t); swing.location = M_.to_translation(); swing.rotation_quaternion = M_.to_quaternion()
    R["apply_pose"](arm, R["arm_follow"](mats_grip, M_)); bpy.context.view_layer.update()
sc.render.resolution_x, sc.render.resolution_y = ((800, 450) if FASTM else (1600, 900))
for nm, t in (("hold", 0.0), ("tilt", 0.95), ("plunge", 1.5), ("scoop", 2.05), ("lift", 2.45)):
    pose_at(t); outs.append(render("shovel_dig_" + nm))
fdir = os.path.join(PREVD, "frames"); os.makedirs(fdir, exist_ok=True)
for f_ in os.listdir(fdir): os.remove(os.path.join(fdir, f_))
sc.render.resolution_x, sc.render.resolution_y = ((640, 360) if FASTM else (1280, 720)); sc.eevee.taa_render_samples = 12 if FASTM else 24
step = 4 if FASTM else 1
for f in range(0, NF + 1, step):
    pose_at(f / FPS); sc.render.filepath = os.path.join(fdir, f"dig_{f // step:04d}.png"); bpy.ops.render.render(write_still=True)
mp4 = os.path.join(PREVD, "shovel_dig.mp4")
subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", str(FPS // step), "-stream_loop", "1", "-i", os.path.join(fdir, "dig_%04d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", mp4], check=False)
outs.append(mp4)
# ---- POV: natural arm first, then it takes the shovel
for o in col.objects:
    if o.type == 'ARMATURE' or o.name.startswith("ar_"): o.hide_render = False
sc.camera = cam; gnd.matrix_world = Minv @ Matrix.Translation((0, 0, -1.65)); gnd.hide_render = False
tf = R["take_frames"](mats_grip)
swing.location = (0, 0, 0); swing.rotation_quaternion = (1, 0, 0, 0)
def take_at(i):
    t = i / FPS; d = min(1.0, max(0.0, (t - 0.7) / 0.42)); d = d * d * (3 - 2 * d)
    hold.location = (0, 0, -0.28 * (1 - d)); hold.rotation_euler = (D(40 * (1 - d)), 0, 0)
    R["apply_pose"](arm, tf[i]); hold.hide_render = (t < 0.65); tool.hide_render = hold.hide_render; bpy.context.view_layer.update()
sc.render.resolution_x, sc.render.resolution_y = ((800, 450) if FASTM else (1600, 900)); sc.eevee.taa_render_samples = 16 if FASTM else 40
for nm, i in (("pov_rest", 0), ("pov_reach", 28), ("pov_grip", len(tf) - 1)):
    take_at(i); outs.append(render("shovel_" + nm))
tdir = os.path.join(PREVD, "frames_take"); os.makedirs(tdir, exist_ok=True)
for f_ in os.listdir(tdir): os.remove(os.path.join(tdir, f_))
sc.render.resolution_x, sc.render.resolution_y = ((640, 360) if FASTM else (1280, 720)); sc.eevee.taa_render_samples = 12 if FASTM else 24
st = 3 if FASTM else 1
for i in range(0, len(tf), st):
    take_at(i); sc.render.filepath = os.path.join(tdir, f"t_{i // st:04d}.png"); bpy.ops.render.render(write_still=True)
mp = os.path.join(PREVD, "shovel_take.mp4")
subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", str(FPS // st), "-i", os.path.join(tdir, "t_%04d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", mp], check=False)
outs.append(mp)
print("SHOVEL_PREVIEWS", outs)
