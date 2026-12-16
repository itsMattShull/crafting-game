"""Review sheet for the viewmodel standard: FP views (1920x1080 and 3440x1440, two-pass: world at the game FOV 72, viewmodel at
fit_fov), outside 3/4 + side views with shoulder / elbow / wrist markers and the camera frustum, grip close-ups, and an mp4 of
rest -> equip shovel -> two dig loops. JPEG copies go to art/previews/fp/.
blender -b --factory-startup --python art/tools/fp_render.py [-- fast] [-- only=<substring>] [-- novideo]
"""
import sys, os, math, subprocess, shutil, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Vector, Matrix
import fp_viewmodel as V, fp_rig as RG, fp_scene as FS, fp_anim as A

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
FAST = "fast" in ARGS; ONLY = next((a[5:] for a in ARGS if a.startswith("only=")), None)
OUT = os.path.join(V.ART, "previews", "fp"); os.makedirs(OUT, exist_ok=True)
TMP = os.path.join(tempfile.gettempdir(), "fp_render"); os.makedirs(TMP, exist_ok=True)
GAME_FOV = 72.0
SIZES = {"1080p": (1920, 1080), "3440x1440": (3440, 1440)}

def jpg(src, name, q=3):
    dst = os.path.join(OUT, name + ".jpg")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-q:v", str(q), dst], check=True); return dst

def main():
    sc, col = FS.reset(); sc.render.fps = A.FPS
    lib = V.hand_library(); arm, meshes = RG.build_arm(col, lib=lib)
    sun = FS.world(sc, col); gnd = FS.ground(col)
    rocks = [o for o in col.objects if o.name.startswith("rock")]
    tools = {t: FS.import_tool(t, col) for t in V.TOOLS}
    world_objs = [gnd] + rocks
    vm_objs = lambda: list(meshes) + [o for r in tools.values() for o in FS.tool_meshes(r)]
    def show_tool(name):
        for t, r in tools.items():
            for o in FS.tool_meshes(r): o.hide_render = (t != name)
    markers = dict(S=FS.marker(col, "mk_shoulder", (0, 0, 0), 0.022, (0.9, 0.15, 0.1)), E=FS.marker(col, "mk_elbow", (0, 0, 0), 0.02, (1.0, 0.8, 0.1)),
                   W=FS.marker(col, "mk_wrist", (0, 0, 0), 0.016, (0.1, 0.8, 1.0)), eye=FS.marker(col, "mk_eye", (0, 0, 0), 0.015, (1, 1, 1)))
    fr = FS.frustum(col, 16 / 9, V.VM_FOV_V, depth=0.55)
    helpers = list(markers.values()) + [fr]
    def show_helpers(on):
        for o in helpers: o.hide_render = not on
    show_helpers(False)
    samples = 8 if FAST else 32
    world_bg = {}
    def fp_two_pass(key, res, frame_tag):
        aspect = res[0] / res[1]
        if key not in world_bg:     # world pass (game camera FOV 72), viewmodel hidden
            saved = {o.name: o.hide_render for o in vm_objs()}
            for o in vm_objs(): o.hide_render = True
            camw = FS.fp_camera(col, aspect, GAME_FOV, name="game_cam_" + key)
            for o in world_objs: o.hide_render = False
            world_bg[key] = FS.render(sc, camw, os.path.join(TMP, f"bg_{key}.png"), res, samples=samples)
            for o in vm_objs(): o.hide_render = saved[o.name]
        for o in world_objs: o.hide_render = True
        camv = bpy.data.objects.get("vm_cam_" + key) or FS.fp_camera(col, aspect, V.fit_fov(aspect), name="vm_cam_" + key)
        fg = FS.render(sc, camv, os.path.join(TMP, f"fg_{frame_tag}_{key}.png"), res, samples=samples, transparent=True)
        for o in world_objs: o.hide_render = False
        return FS.composite(world_bg[key], fg, os.path.join(TMP, f"fp_{frame_tag}_{key}.png"))
    def restore_vm(tool):
        for o in meshes: o.hide_render = False
        show_tool(tool)

    dig = A.dig(V.hold_for("shovel"), lib[V.TOOLS["shovel"]["pose"]])
    def dig_at(t): return dig[int(round(t * A.FPS))]
    cases = [("rest", V.REST, lib["relaxed"], None), ("hold_shovel", V.hold_for("shovel"), lib[V.TOOLS["shovel"]["pose"]], "shovel"),
             ("hold_reclaimer", V.HOLD, lib["pistol"], "reclaimer"), ("hold_grapple", V.HOLD, lib["pistol"], "grapple")]
    for nm, t in (("dig1_windup", 0.45), ("dig2_plunge", 0.95), ("dig3_scoop", 1.8), ("dig4_toss", 2.3)):
        vp, hp = dig_at(t); cases.append((nm, vp, hp, "shovel"))
    side = FS.look_camera(col, (1.25, 0.10, -0.12), (0.17, 0.10, -0.26), lens=30, name="side_cam")
    tq = FS.look_camera(col, (0.95, -0.75, 0.30), (0.17, 0.12, -0.26), lens=30, name="tq_cam")
    close = FS.look_camera(col, (0, 0, 0), (0, 1, 0), lens=55, name="close_cam")
    made = []
    for nm, vp, hp, tool in cases:
        if ONLY and ONLY not in nm: continue
        mats, info = RG.pose_arm(arm, vp, hp); restore_vm(tool)
        if tool: FS.place_tool(tools[tool], tool, mats[V.PFX + "grip_R"])
        bpy.context.view_layer.update()
        for key, res in SIZES.items():
            made.append(jpg(fp_two_pass(key, res, nm), f"{nm}_fp_{key}"))
        # outside views with joint markers and the viewmodel frustum
        markers["S"].location = info["S"]; markers["E"].location = info["E"]; markers["W"].location = info["W"]
        show_helpers(True); bpy.context.view_layer.update()
        for cn, cam in (("3q", tq), ("side", side)):
            made.append(jpg(FS.render(sc, cam, os.path.join(TMP, f"{nm}_{cn}.png"), (1280, 720), samples=samples), f"{nm}_{cn}"))
        show_helpers(False)
        h = (mats[V.PFX + "grip_R"].translation if tool else mats[V.PFX + "hand"].translation.lerp(mats[V.PFX + "middle_1"].translation, 0.6))
        close.location = h + Vector((0.26, -0.20, 0.15)); close.rotation_euler = (h - close.location).to_track_quat('-Z', 'Y').to_euler()
        made.append(jpg(FS.render(sc, close, os.path.join(TMP, f"{nm}_close.png"), (1280, 720), samples=samples), f"{nm}_close"))
        print("RENDERED", nm, flush=True)
    if "novideo" not in ARGS and not ONLY:
        frames = [(vp, hp, None) for vp, hp in A.idle(V.REST, lib["relaxed"], secs=1.0)]
        eq = A.equip(V.REST, lib["relaxed"], V.hold_for("shovel"), lib[V.TOOLS["shovel"]["pose"]], lib["open"])
        frames += [(vp, hp, "shovel" if i / A.FPS >= A.ATTACH_T + 0.12 else None) for i, (vp, hp) in enumerate(eq)]
        frames += [(vp, hp, "shovel") for vp, hp in A.idle(V.hold_for("shovel"), lib[V.TOOLS["shovel"]["pose"]], secs=0.4, amp=0.6)]
        frames += [(vp, hp, "shovel") for vp, hp in A.dig(V.hold_for("shovel"), lib[V.TOOLS["shovel"]["pose"]], loops=2)]
        vdir = os.path.join(TMP, "video"); shutil.rmtree(vdir, ignore_errors=True); os.makedirs(vdir)
        res = (1280, 720); world_bg.pop("video", None)
        for i, (vp, hp, tool) in enumerate(frames):
            mats, info = RG.pose_arm(arm, vp, hp); restore_vm(tool)
            if tool: FS.place_tool(tools[tool], tool, mats[V.PFX + "grip_R"])
            bpy.context.view_layer.update()
            src = fp_two_pass("video", res, "vid")
            shutil.copy(src, os.path.join(vdir, f"f{i:04d}.png"))
        mp4 = os.path.join(OUT, "fp_rest_equip_dig.mp4")
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(A.FPS), "-i", os.path.join(vdir, "f%04d.png"), "-c:v", "libx264",
                        "-pix_fmt", "yuv420p", "-crf", "22", mp4], check=True)
        made.append(mp4); print("VIDEO", mp4, len(frames), "frames")
    names = ["rest", "hold_shovel", "hold_reclaimer", "hold_grapple", "dig2_plunge", "dig3_scoop"]
    srcs = [os.path.join(OUT, f"{n}_fp_1080p.jpg") for n in names]
    if all(os.path.exists(x) for x in srcs):     # review sheet: the FP 1080p views side by side
        args = ["ffmpeg", "-y", "-loglevel", "error"]
        for x in srcs: args += ["-i", x]
        args += ["-filter_complex", "".join(f"[{i}]scale=960:540,drawtext=text='{n}':x=12:y=10:fontsize=26:fontcolor=white:box=1:boxcolor=black@0.5[v{i}];" for i, n in enumerate(names))
                 + "[v0][v1][v2]hstack=3[a];[v3][v4][v5]hstack=3[b];[a][b]vstack", "-q:v", "3", os.path.join(OUT, "review_sheet.jpg")]
        subprocess.run(args, check=True); made.append(os.path.join(OUT, "review_sheet.jpg"))
    ref = os.path.join(V.ART, "reference", "fp", "pc_multitool_ref_1.jpg")
    cmp_src = [ref, os.path.join(OUT, "hold_reclaimer_fp_1080p.jpg"), os.path.join(OUT, "hold_grapple_fp_1080p.jpg")]
    if all(os.path.exists(x) for x in cmp_src):   # reference | our Reclaimer | our Grapple, same 16:9 size
        args = ["ffmpeg", "-y", "-loglevel", "error"]
        for x in cmp_src: args += ["-i", x]
        args += ["-filter_complex", "[0]scale=960:540[a];[1]scale=960:540[b];[2]scale=960:540[c];[a][b][c]hstack=3", "-q:v", "3", os.path.join(OUT, "ref_compare.jpg")]
        subprocess.run(args, check=True); made.append(os.path.join(OUT, "ref_compare.jpg"))
    print("MADE", len(made))

if __name__ == "__main__":
    main()
