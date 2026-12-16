"""Builds art/export/gear_fp_arm.glb (viewmodel standard) and adds the `grip` node to every tool glb.
blender -b --factory-startup --python art/tools/fp_build.py [-- resolve]   (resolve = re-solve the hand pose library first)

gear_fp_arm.glb: armature `fp_arm` at the eye (camera space), bones ar_* incl. socket `ar_grip_R`; rest pose = REST.
Clips (30 fps): arm_rest (4 s idle loop), arm_reach, arm_hold_shovel / arm_hold_reclaimer / arm_hold_grapple (4 s idle loops),
arm_equip_shovel, arm_equip_pistol (0.95 s, tool attaches at extras.attach_seconds), arm_dig_shovel (3 s loop).
"""
import sys, os, json, struct, math, shutil
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Matrix, Quaternion, Vector
import fp_viewmodel as V, fp_rig as RG, fp_scene as FS, fp_anim as A

EXPORT = os.path.join(V.ART, "export")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []

def key_clip(arm, name, frames):
    ad = arm.animation_data or arm.animation_data_create()
    act = bpy.data.actions.new(name); ad.action = act
    for i, (vp, hp) in enumerate(frames):
        RG.pose_arm(arm, vp, hp)
        for pb in arm.pose.bones:
            pb.keyframe_insert("location", frame=1 + i); pb.keyframe_insert("rotation_quaternion", frame=1 + i)
    tr = ad.nla_tracks.new(); tr.name = name; tr.strips.new(name, 1, act); ad.action = None
    return act

def build_arm_glb(lib, out="gear_fp_arm.glb"):
    sc, col = FS.reset(); sc.render.fps = A.FPS
    arm, meshes = RG.build_arm(col, lib=lib)
    clips = A.all_clips(lib)
    for name, frames in clips.items(): key_clip(arm, name, frames)
    for pb in arm.pose.bones: pb.matrix_basis = Matrix.Identity(4)
    g = lambda vp: dict(wrist=[round(x, 4) for x in vp["wrist"]], pron=vp["pron"], ext=vp["ext"], uln=vp["uln"])
    arm["viewmodel_standard"] = "art/docs/fp_viewmodel_standard.md v1"
    arm["camera_space"] = "origin = eye; +X right, +Y up, -Z forward (glTF). Render in a viewmodel pass, vertical FOV %.0f" % V.VM_FOV_V
    arm["vm_fov_deg"] = V.VM_FOV_V; arm["vm_near"] = V.VM_NEAR
    arm["shoulder_gltf"] = [round(V.SHOULDER.x, 3), round(V.SHOULDER.z, 3), round(-V.SHOULDER.y, 3)]
    arm["segments_m"] = dict(upper_arm=V.L_UP, forearm=V.L_FORE)
    arm["hold_pose"] = json.dumps(g(V.HOLD)); arm["hold_carry_pose"] = json.dumps(g(V.HOLD_CARRY)); arm["rest_pose"] = json.dumps(g(V.REST))
    arm["grip_socket"] = "ar_grip_R: +Y up the handle (thumb end), -Z forward out of the fist, +X back of the hand. Attach tool so its node `grip` matches ar_grip_R."
    arm["clips"] = json.dumps({k: round((len(v) - 1) / A.FPS, 3) for k, v in clips.items()})
    arm["attach_seconds"] = A.ATTACH_T + 0.12
    arm["aim_rule"] = f"pointing tools in HOLD: barrel through screen centre x, {V.AIM_UP:.0%} of screen height above centre, at {V.AIM_DIST:.0f} m"
    arm["old_clip_names"] = json.dumps(A.CLIP_MAP)
    vl = bpy.context.view_layer; vl.update()
    for o in vl.objects:
        if o: o.select_set(o == arm or o in meshes)
    vl.objects.active = arm
    path = os.path.join(EXPORT, out)
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format='GLB', export_apply=False, export_extras=True,
                              export_animations=True, export_animation_mode='NLA_TRACKS', export_skins=True, export_def_bones=False,
                              export_meshopt_compression_enable=True, export_optimize_animation_size=True, export_force_sampling=True)
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n])
    info = dict(bytes=len(b), tris=RG.tris(meshes), anims=[a['name'] for a in j.get('animations', [])], joints=len(j['skins'][0]['joints']) if j.get('skins') else 0)
    print("ARM_EXPORT", path, info)
    return info

# ------------------------------------------------------------------ tool glbs: add / replace the `grip` node (JSON patch, binary untouched)
C = Matrix(((1, 0, 0), (0, 0, 1), (0, -1, 0)))     # Blender -> glTF axes
def to_gltf(M):
    R = C @ M.to_3x3() @ C.transposed(); t = C @ M.translation; q = R.to_quaternion()
    return [round(t.x, 5), round(t.y, 5), round(t.z, 5)], [round(q.x, 6), round(q.y, 6), round(q.z, 6), round(q.w, 6)]

def patch_tool(tool, backup_dir):
    T = V.TOOLS[tool]; path = os.path.join(EXPORT, T["file"])
    os.makedirs(backup_dir, exist_ok=True); bk = os.path.join(backup_dir, T["file"])
    if not os.path.exists(bk): shutil.copy2(path, bk)
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); rest = b[20 + n:]
    nodes = j["nodes"]; root = next(i for i, nd in enumerate(nodes) if nd.get("name") == "fp_hold")
    G = T["grip"]() @ V.aim_matrix(T.get("aim", (0, 0, 0))).inverted()      # aim tweak baked in: tool_root = grip_R * grip^-1
    t, q = to_gltf(G)
    ex = dict(grip_type=T["grip_type"], grip_diameter_mm=T["grip_diameter_mm"], hand_pose=T["pose"], aim_deg=list(T.get("aim", (0, 0, 0))),
              standard="fp_viewmodel v1", axes="+Y up the handle (thumb end), -Z forward out of the fist, +X back of the hand")
    gi = next((i for i, nd in enumerate(nodes) if nd.get("name") == "grip"), None)
    node = dict(name="grip", translation=t, rotation=q, extras=ex)
    if gi is None:
        nodes.append(node); gi = len(nodes) - 1; nodes[root].setdefault("children", []).append(gi)
    else:
        nodes[gi] = node
    if "muzzle" in T:    # pointing tools: `aim` node at the muzzle, -Z (glTF) = barrel direction
        mp, mf = T["muzzle"]; A_ = V._tool_grip(mp, (0, 0, 1), mf); A_ = V.M4(V.frame(*(A_.to_3x3().col[i] for i in range(3))), mp)
        at, aq = to_gltf(A_); ai = next((i for i, nd in enumerate(nodes) if nd.get("name") == "aim"), None)
        an = dict(name="aim", translation=at, rotation=aq, extras=dict(rule=f"HOLD: barrel ray through screen centre, {V.AIM_UP:.0%} of the screen height above it, at {V.AIM_DIST:.0f} m"))
        if ai is None: nodes.append(an); nodes[root].setdefault("children", []).append(len(nodes) - 1)
        else: nodes[ai] = an
    ext = nodes[root].setdefault("extras", {}); ext["grip_node"] = "grip"; ext["arm_hold"] = f"arm_hold_{tool}"
    ext["arm_equip"] = "arm_equip_shovel" if tool == "shovel" else "arm_equip_pistol"
    if tool == "shovel": ext["arm_dig"] = "arm_dig_shovel"; ext["note"] = "shovel_dig / fp_draw_holster are retired: the arm clips move the tool through the grip"
    js = json.dumps(j, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    out = b[:12] + struct.pack('<I', len(js)) + b"JSON" + js + rest
    out = out[:8] + struct.pack('<I', len(out)) + out[12:]
    open(path, 'wb').write(out)
    print("TOOL_PATCH", tool, T["file"], "grip", t, q, ex["hand_pose"])
    return t, q

if __name__ == "__main__":
    lib = V.hand_library(resolve="resolve" in ARGS)
    info = build_arm_glb(lib)
    for t in V.TOOLS: patch_tool(t, os.path.join(EXPORT, "_pre_viewmodel_backup"))
