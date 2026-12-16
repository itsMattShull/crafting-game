"""Automated checks for the first-person viewmodel (run for every pose and sampled animation frames; fails loudly).
blender -b --factory-startup --python-exit-code 1 --python art/tools/fp_check.py
Prints a pass/fail table and exits non-zero if anything fails. Checks (limits live in fp_viewmodel.py):
  wrist   wrist extension in WRIST_EXT and ulnar deviation in WRIST_ULN (hand relative to the forearm the IK produced);
          dig frames (moving strokes) use the dynamic range WRIST_EXT_DYN / WRIST_ULN_DYN
  twist   forearm pronation / supination in PRONATION (from the elbow-hinge neutral)
  fingers finger / thumb joint angles inside FINGER_LIM / THUMB_LIM
  length  upper arm and forearm lengths constant (no stretching), +-0.5 mm
  offscr  elbow and shoulder (as 6 cm spheres) fully off-screen at 16:9 and 3440x1440
  onscr   the hand (vertices weighted to hand / fingers) fully on-screen in HOLD poses, both aspects
  near    nothing visible closer than the 0.1 m near plane
  pen     glove penetration into the tool <= 2 mm
  gap     contact fingers within 4 mm of the tool surface
  frame   HOLD: >= HAND_VIS_MIN of the hand's pixels visible in front of the tool, tool covers TOOL_COVER of the screen (ID masks)
  aim     HOLD, pointing tools: barrel ray within AIM_TOL_DEG of the aim target (screen centre, 5 % above, 15 m), any aspect
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import fp_viewmodel as V, fp_rig as RG, fp_scene as FS, fp_anim as A

ASPECTS = {"16:9": 16 / 9, "3440x1440": 3440 / 1440}
CONTACT = {"power": ("index", "middle", "ring", "pinky"), "pistol": ("middle", "ring", "pinky")}
TOL = 0.5

def frustum_out(p, r, aspect):
    """True if a sphere (p, r) is completely outside the viewmodel frustum."""
    vf = math.radians(V.fit_fov(aspect)); hf = 2 * math.atan(math.tan(vf / 2) * aspect)
    a, b = hf / 2, vf / 2
    planes = (p.x * math.cos(a) - p.y * math.sin(a), -p.x * math.cos(a) - p.y * math.sin(a),
              p.z * math.cos(b) - p.y * math.sin(b), -p.z * math.cos(b) - p.y * math.sin(b), -p.y)
    return max(planes) > r

def in_frustum(p, aspect):
    ndc, depth = V.project(p, aspect)
    return ndc is not None and abs(ndc[0]) <= 1 and abs(ndc[1]) <= 1, depth

def vertex_groups(glove):
    names = {g.index: g.name for g in glove.vertex_groups}; out = {}
    for v in glove.data.vertices:
        if v.groups:
            g = max(v.groups, key=lambda x: x.weight); out[v.index] = (names[g.group], g.weight)
    return out

RAYS = (Vector((1, 0.013, 0.007)).normalized(), Vector((-0.011, 1, 0.017)).normalized(), Vector((0.009, -0.014, -1)).normalized(),
        Vector((-1, 0.31, 0.21)).normalized(), Vector((0.27, -1, 0.39)).normalized())
def inside(bvhs, p):
    """Ray-parity inside test against the tool (majority of 5 rays; robust to flipped / internal faces and edge grazes)."""
    votes = 0
    for d in RAYS:
        n = 0
        for b in bvhs:
            o = p.copy()
            for _ in range(32):
                hit = b.ray_cast(o, d, 1.0)
                if hit[0] is None: break
                n += 1; o = hit[0] + d * 1e-5
        votes += n % 2
    return votes >= 3

def tool_bvh(meshes):
    dg = bpy.context.evaluated_depsgraph_get(); out = []
    for o in meshes:
        if o.hide_render: continue
        ev = o.evaluated_get(dg); me = ev.to_mesh(); M = o.matrix_world
        verts = [M @ v.co for v in me.vertices]; polys = [tuple(p.vertices) for p in me.polygons]
        if polys: out.append(BVHTree.FromPolygons(verts, polys))
        ev.to_mesh_clear()
    return out

HAND_VIS_MIN = 0.35          # fraction of the hand's own pixels that must stay visible in front of the tool (HOLD)
TOOL_COVER = (0.03, 0.25)    # share of the screen the held tool may cover (HOLD, 16:9 and 3440x1440)
MASK_RES = {"16:9": (480, 270), "3440x1440": (573, 240)}

def mask_stats(sc, col, hand_objs, tool_objs, other_objs, aspect_key):
    """ID-mask renders (Workbench, flat object colours): hand white, tool red, rest black. Returns (hand visible fraction, tool cover)."""
    import numpy as np, tempfile
    res = MASK_RES[aspect_key]; aspect = res[0] / res[1]
    cam = bpy.data.objects.get("mask_cam_" + aspect_key) or FS.fp_camera(col, aspect, V.fit_fov(aspect), name="mask_cam_" + aspect_key)
    eng = sc.render.engine; sc.render.engine = 'BLENDER_WORKBENCH'; sh = sc.display.shading
    sh.light = 'FLAT'; sh.color_type = 'OBJECT'; sh.background_type = 'VIEWPORT'; sh.background_color = (0, 0, 0)
    sc.view_settings.view_transform = 'Standard'; sc.render.film_transparent = False
    saved = {o.name: (tuple(o.color), o.hide_render) for o in hand_objs + tool_objs + other_objs}
    for o in hand_objs: o.color = (1, 1, 1, 1)
    for o in tool_objs: o.color = (1, 0, 0, 1)
    for o in other_objs: o.color = (0, 0, 0, 1)
    def shot(tool_on):
        for o in tool_objs: o.hide_render = not tool_on
        path = os.path.join(tempfile.gettempdir(), f"fpmask_{aspect_key.replace(':', '')}.png")
        sc.camera = cam; sc.render.resolution_x, sc.render.resolution_y = res; sc.render.image_settings.file_format = 'PNG'
        sc.render.image_settings.color_mode = 'RGB'; sc.render.filepath = path; bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(path); px = np.empty(res[0] * res[1] * 4, dtype=np.float32); im.pixels.foreach_get(px); bpy.data.images.remove(im)
        px = px.reshape(-1, 4); return px
    alone = shot(False); both = shot(True)
    hand_alone = np.sum((alone[:, 0] > 0.5) & (alone[:, 1] > 0.5)); hand_vis = np.sum((both[:, 0] > 0.5) & (both[:, 1] > 0.5))
    tool_px = np.sum((both[:, 0] > 0.5) & (both[:, 1] < 0.3))
    for o in hand_objs + tool_objs + other_objs:
        c, h = saved[o.name]; o.color = c; o.hide_render = h
    sc.render.engine = eng; sc.view_settings.view_transform = 'AgX'
    return (hand_vis / hand_alone if hand_alone else 0.0), tool_px / float(res[0] * res[1])

def run(only=None):
    sc, col = FS.reset(); lib = V.hand_library(); arm, meshes = RG.build_arm(col, lib=lib)
    glove = meshes[0]; vg = vertex_groups(glove)
    tools = {t: FS.import_tool(t, col) for t in V.TOOLS}
    def show(name):
        for t, r in tools.items():
            for o in FS.tool_meshes(r): o.hide_render = o.hide_viewport = (t != name)
    clips = A.all_clips(lib)
    cases = [("REST", V.REST, lib["relaxed"], None, "rest"), ("REACH",) + A.reach(V.REST, lib["open"])[0] + (None, "rest")]
    for t in V.TOOLS:
        cases.append((f"HOLD {t}", V.hold_for(t), lib[V.TOOLS[t]["pose"]], t, "hold"))
    for i, (vp, hp) in enumerate(clips["arm_dig_shovel"]):
        if i % 9 == 0 or os.environ.get("FP_DIG_ALL"): cases.append((f"dig f{i:02d}", vp, hp, "shovel", "anim"))
    for nm, tool in (("arm_equip_shovel", "shovel"), ("arm_equip_pistol", "reclaimer")):
        for i, (vp, hp) in enumerate(clips[nm]):
            if i % 4 == 0:
                t = i / A.FPS; attached = t >= A.ATTACH_T + 0.12
                cases.append((f"{nm[4:]} f{i:02d}", vp, hp, tool if attached else None, "anim"))
    for i, (vp, hp) in enumerate(clips["arm_rest"]):
        if i % 30 == 0: cases.append((f"rest_idle f{i:03d}", vp, hp, None, "rest"))
    if only: cases = [c for c in cases if only in c[0]]
    rows = []; fails = 0
    for name, vp, hp, tool, kind in cases:
        mats, info = RG.pose_arm(arm, vp, hp); show(tool)
        if tool: FS.place_tool(tools[tool], tool, mats[V.PFX + "grip_R"])
        bpy.context.view_layer.update()
        res = {}
        e, u = V.decompose_wrist(info["Rt"], info["Rh"]); pr = V.pronation_of(info["S"], info["E"], info["W"], info["Rh"])
        EX, UL = (V.WRIST_EXT_DYN, V.WRIST_ULN_DYN) if name.startswith("dig") else (V.WRIST_EXT, V.WRIST_ULN)
        res["wrist"] = (EX[0] - TOL <= e <= EX[1] + TOL and UL[0] - TOL <= u <= UL[1] + TOL, f"ext {e:5.1f} uln {u:5.1f}")
        res["twist"] = (V.PRONATION[0] - TOL <= pr <= V.PRONATION[1] + TOL, f"{pr:6.1f}")
        bad = []
        for c in V.CHAINS:
            lim = V.THUMB_LIM if c == "thumb" else V.FINGER_LIM
            for val, (k, (lo, hi)) in zip(hp[c], lim.items()):
                if not (lo - TOL <= val <= hi + TOL): bad.append(f"{c}.{k}={val:.0f}")
        res["fingers"] = (not bad, ",".join(bad[:2]) or "ok")
        pb = arm.pose.bones; S = pb[V.PFX + "upperarm"].head; E = pb[V.PFX + "forearm"].head; W = pb[V.PFX + "hand"].head
        lu, lf = (E - S).length, (W - E).length
        res["length"] = (abs(lu - V.L_UP) < 5e-4 and abs(lf - V.L_FORE) < 5e-4 and (W - Vector(vp["wrist"])).length < 5e-4, f"{lu * 1000:.1f}/{lf * 1000:.1f}")
        off = all(frustum_out(E, 0.06, a) and frustum_out(S, 0.06, a) for a in ASPECTS.values())
        res["offscr"] = (off, "elbow+shoulder off" if off else "VISIBLE")
        dg = bpy.context.evaluated_depsgraph_get()
        gl = glove.evaluated_get(dg).data; gv = [glove.matrix_world @ v.co for v in gl.vertices]
        if kind == "hold":
            outside = 0; worst = None
            for i, p in enumerate(gv):
                g = vg.get(i)
                if g and g[0] not in (V.PFX + "forearm_twist", V.PFX + "forearm", V.PFX + "upperarm") and g[1] > 0.5:
                    for a in ASPECTS.values():
                        if not in_frustum(p, a)[0]:
                            outside += 1; nd = V.project(p, a)[0]
                            if nd and (worst is None or min(nd[1], -abs(nd[0])) < worst[0]): worst = (min(nd[1], -abs(nd[0])), g[0][3:], nd)
                            break
            res["onscr"] = (outside == 0, f"{outside} out" + (f" {worst[1]} {worst[2][0]:.2f},{worst[2][1]:.2f}" if worst else ""))
        else:
            res["onscr"] = (True, "n/a")
        near = 0
        allv = list(gv)
        for o in meshes[1:]:
            allv += [o.matrix_world @ v.co for v in o.evaluated_get(dg).data.vertices]
        if tool:
            for o in FS.tool_meshes(tools[tool]):
                me = o.evaluated_get(dg).data; allv += [o.matrix_world @ v.co for v in me.vertices]
        for p in allv:
            if 0 < p.y < V.VM_NEAR and any(in_frustum(p, a)[0] for a in ASPECTS.values()) or (p.y <= 0 and False): near += 1
        res["near"] = (near == 0, f"{near} verts")
        if tool:
            bvhs = tool_bvh(FS.tool_meshes(tools[tool])); pen = 0.0; gaps = {}; pen_b = ""
            for i, p in enumerate(gv):
                g = vg.get(i)
                best = None
                for b in bvhs:
                    hit = b.find_nearest(p, 0.03)
                    if hit[0] is not None and (best is None or hit[3] < best[3]): best = hit
                if best is None: continue
                loc, nrm, _, dist = best
                ins = dist < 0.025 and inside(bvhs, p)
                if ins and dist > pen: pen = dist; pen_b = g[0][3:] if g else "?"
                if g:
                    bn = g[0][len(V.PFX):]
                    if bn.endswith(("_2", "_3")):
                        c = bn.rsplit("_", 1)[0]; d = -dist if ins else dist
                        gaps[c] = min(gaps.get(c, 1.0), d)
            res["pen"] = (pen <= V.PEN_MAX, f"{pen * 1000:.1f} mm" + (f" {pen_b}" if pen > 0 else ""))
            ct = CONTACT["pistol" if hp.get("type") == "pistol" else "power"]
            worst = max((gaps.get(c, 1.0) for c in ct)); worst_c = max(ct, key=lambda c: gaps.get(c, 1.0))
            ok = worst <= V.GAP_MAX
            msg = f"max {worst * 1000:.1f} mm ({worst_c})"
            if hp.get("type") == "pistol":
                msg += f", index {gaps.get('index', 1.0) * 1000:.1f}"
            res["gap"] = (ok, msg)
        else:
            res["pen"] = (True, "n/a"); res["gap"] = (True, "n/a")
        if kind == "hold" and tool:
            hand_objs = [glove] + [o for o in meshes if o.name.startswith((V.PFX + "knuckle", V.PFX + "rivet"))]
            others = [o for o in meshes if o not in hand_objs]
            vis = [mask_stats(sc, col, hand_objs, FS.tool_meshes(tools[tool]), others, k) for k in MASK_RES]
            hv = min(v[0] for v in vis); tc = [v[1] for v in vis]
            res["frame"] = (hv >= HAND_VIS_MIN and all(TOOL_COVER[0] <= c <= TOOL_COVER[1] for c in tc), f"hand {hv:.2f} tool {max(tc):.2f}")
            if "muzzle" in V.TOOLS[tool]:
                err = V.aim_error_deg(tool, mats[V.PFX + "grip_R"]); res["aim"] = (err <= V.AIM_TOL_DEG, f"{err:.2f} deg")
            else: res["aim"] = (True, "n/a")
        else:
            res["frame"] = (True, "n/a"); res["aim"] = (True, "n/a")
        rows.append((name, res)); fails += sum(1 for k, (ok, _) in res.items() if not ok)
    cols = ["wrist", "twist", "fingers", "length", "offscr", "onscr", "near", "pen", "gap", "frame", "aim"]
    print("\nFP_CHECK  (limits: wrist ext %s uln %s, pronation %s, pen <= %.0f mm, gap <= %.0f mm, near %.2f m, vFOV %.0f)" % (
        V.WRIST_EXT, V.WRIST_ULN, V.PRONATION, V.PEN_MAX * 1000, V.GAP_MAX * 1000, V.VM_NEAR, V.VM_FOV_V))
    print("%-22s " % "case" + " ".join("%-26s" % c for c in cols))
    for name, res in rows:
        print("%-22s " % name + " ".join("%-26s" % (("PASS " if res[c][0] else "FAIL ") + res[c][1])[:26] for c in cols))
    print("FP_CHECK_RESULT", "PASS" if fails == 0 else f"FAIL ({fails} failed checks)")
    return fails, rows

if __name__ == "__main__":
    only = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv and len(sys.argv) > sys.argv.index("--") + 1 else None
    fails, _ = run(only)
    if fails: raise SystemExit(1)
