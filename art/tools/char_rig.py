"""Regrowth player: rigged first-person arm (The Warden). Skinned glove+sleeve on an armature, posed from one rest hand.
Rest = flat open hand in hand-local space: +Y fingers, +Z palm side, +X toward thumb side (right hand), wrist at y=-0.105, elbow far -Y.
Run: exec(open(path).read()); then rig_reclaimer_preview() / rig_grapple_preview()."""
import os
exec(open(os.path.expanduser("~/Projects/regrowth-game/art/tools/char_fp.py")).read())
exec(open(os.path.expanduser("~/Projects/regrowth-game/art/tools/gear_grapple.py")).read()) if "build_grapple" not in globals() else None
from mathutils import Matrix, Vector

FING = {  # name: (base x, base y, seg lengths, radius)
    "index": (0.030, 0.0, (0.044, 0.025, 0.021), 0.0090),
    "middle": (0.010, 0.002, (0.048, 0.028, 0.022), 0.0093),
    "ring": (-0.010, 0.0, (0.044, 0.026, 0.021), 0.0088),
    "pinky": (-0.028, -0.004, (0.034, 0.020, 0.018), 0.0078)}
THUMB = dict(base=(0.034, -0.040, -0.002), dir=(0.62, 0.78, 0.0), lens=(0.034, 0.028, 0.022), r=0.0112)
WRIST_Y, ELBOW_Y, UPPER_Y = -0.105, -0.425, -0.80
PFX = "ar_"
WRIST_STRAIGHT = 0.7   # 0 = old bent wrist, 1 = forearm collinear with hand axis
GLOVE_DECIMATE = None   # e.g. 0.3 for the game-resolution export
FING = {k: (v[0], v[1], tuple(l * 0.92 for l in v[2]), v[3]) for k, v in FING.items()}
THUMB = dict(base=THUMB['base'], dir=THUMB['dir'], lens=tuple(l * 0.92 for l in THUMB['lens']), r=THUMB['r'])
FING0, THUMB0 = dict(FING), dict(THUMB)
S_HAND = 0.78; S_ARM = 0.82
WRIST_PIVOT = -0.125   # wrist joint sits inside the cuff, not at its edge   # overall hand/arm scale vs. an adult glove-scale hand (tool grips are small)
FING = {k: (v[0] * S_HAND, v[1] * S_HAND, tuple(l * S_HAND for l in v[2]), v[3] * S_HAND) for k, v in FING.items()}
THUMB = dict(base=tuple(x * S_HAND for x in THUMB["base"]), dir=THUMB["dir"], lens=tuple(l * S_HAND for l in THUMB["lens"]), r=THUMB["r"] * S_HAND)
WRIST_Y, ELBOW_Y, UPPER_Y = WRIST_PIVOT, ELBOW_Y * S_HAND, UPPER_Y * S_HAND

def bone_defs():
    """name -> (parent, head, tail) in rest hand-local space."""
    B = {PFX + "upperarm": (None, (0, UPPER_Y, 0), (0, ELBOW_Y, 0)),
         PFX + "forearm": (PFX + "upperarm", (0, ELBOW_Y, 0), (0, WRIST_Y, 0)),
         PFX + "hand": (PFX + "forearm", (0, WRIST_Y, 0), (0, 0.0, 0))}
    for nm, (bx, by, lens, r) in FING.items():
        par = PFX + "hand"; y = by
        for i, ln in enumerate(lens):
            n = f"{PFX}{nm}_{i + 1}"; B[n] = (par, (bx, y, 0), (bx, y + ln, 0)); par = n; y += ln
    tb = Vector(THUMB["base"]); d = Vector(THUMB["dir"]).normalized(); par = PFX + "hand"; p = tb
    for i, ln in enumerate(THUMB["lens"]):
        n = f"{PFX}thumb_{i + 1}"; B[n] = (par, tuple(p), tuple(p + d * ln)); par = n; p = p + d * ln
    return B

def make_armature(sc, col):
    arm_d = bpy.data.armatures.new("ar_rig"); arm_o = bpy.data.objects.new("ar_rig", arm_d); col.objects.link(arm_o)
    wins = bpy.context.window_manager.windows; win = wins[0] if wins else None; prev = win.scene if win else None
    if win: win.scene = sc
    try:
        vl = sc.view_layers[0]; vl.update()
        for o_ in vl.objects: o_.select_set(False)
        vl.objects.active = arm_o; arm_o.select_set(True)
        ov = dict(scene=sc, view_layer=vl, active_object=arm_o, object=arm_o)
        if win: ov["window"] = win
        with bpy.context.temp_override(**ov):
            bpy.ops.object.mode_set(mode='EDIT')
            for n, (par, h, t) in bone_defs().items():
                eb = arm_d.edit_bones.new(n); eb.head = h; eb.tail = t; eb.align_roll(Vector((0, 0, 1)))
                if par: eb.parent = arm_d.edit_bones[par]; eb.use_connect = (Vector(h) - arm_d.edit_bones[par].tail).length < 1e-6
            bpy.ops.object.mode_set(mode='OBJECT')
    finally:
        if win: win.scene = prev
    return arm_o

def seg_dist(p, a, b):
    ab = b - a; t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.dot(ab), 1e-12))); return (p - (a + ab * t)).length

def skin_blend(obj, arm_o, power=6, keep=3, only=None):
    """Distance-based skin weights to the nearest bone segments (rest space == object space)."""
    defs = bone_defs(); names = [n for n in defs if (only is None or n in only)]
    segs = {n: (Vector(defs[n][1]), Vector(defs[n][2])) for n in names}
    me = obj.data
    for n in names:
        if n not in obj.vertex_groups: obj.vertex_groups.new(name=n)
    for v in me.vertices:
        ds = sorted(((seg_dist(v.co, *segs[n]), n) for n in names))[:keep]
        ws = [(1.0 / max(d, 1e-4) ** power, n) for d, n in ds]; tot = sum(w for w, _ in ws)
        for w, n in ws:
            if w / tot > 0.01: obj.vertex_groups[n].add([v.index], w / tot, 'REPLACE')
    md = obj.modifiers.new("Armature", 'ARMATURE'); md.object = arm_o

def wrist_blend(obj, y_fore=-0.175, y_hand=-0.07):
    """Gauntlet region: smooth hand<->forearm blend over a long span so the wrist bends like a joint, not a hinge."""
    H, F = PFX + "hand", PFX + "forearm"
    for v in obj.data.vertices:
        if v.co.y < y_hand:
            for g in list(v.groups): obj.vertex_groups[g.group].remove([v.index])
            t = min(max((v.co.y - y_fore) / (y_hand - y_fore), 0.0), 1.0); t = t * t * (3 - 2 * t)
            obj.vertex_groups[H].add([v.index], t, 'REPLACE'); obj.vertex_groups[F].add([v.index], 1.0 - t, 'REPLACE')

def skin_rigid(obj, arm_o, bone):
    if bone not in obj.vertex_groups: obj.vertex_groups.new(name=bone)
    obj.vertex_groups[bone].add(list(range(len(obj.data.vertices))), 1.0, 'REPLACE')
    md = obj.modifiers.new("Armature", 'ARMATURE'); md.object = arm_o

def build_rig_meshes(col, sc):
    M = char_mats(); L = M["leather"]; C = M["canvas"]; O = M["ochre"]; S = M["stitch"]; mats3 = (L, C, S)
    parts = []; tmp = bpy.data.objects.new("ar_tmp", None); col.objects.link(tmp)
    names = set()
    for nm, (bx, by, lens, r) in FING0.items():
        pts = [(bx, by, 0.0)]
        for ln in lens: pts.append((bx, pts[-1][1] + ln, 0.0))
        finger(col, PFX, nm, pts, r, mats3, tmp)
    d = Vector(THUMB0["dir"]).normalized(); p = Vector(THUMB0["base"]); tp = [tuple(p)]
    for ln in THUMB0["lens"]: p = p + d * ln; tp.append(tuple(p))
    finger(col, PFX, "thumb", tp, THUMB0["r"], mats3, tmp, caps=False)
    sblob(col, PFX + "palm", (0.044, 0.052, 0.016), (0.0, -0.046, -0.004), L, parent=tmp, seg=24)
    sblob(col, PFX + "heel", (0.036, 0.030, 0.015), (0.0, -0.078, -0.006), L, parent=tmp, seg=20)
    sblob(col, PFX + "thenar", (0.024, 0.032, 0.016), (0.030, -0.052, 0.0), L, parent=tmp, seg=20)
    sblob(col, PFX + "backhand", (0.045, 0.052, 0.014), (0.0, -0.046, -0.014), C, parent=tmp, seg=24)
    # glove gauntlet joins the same surface
    o = cyl(col, PFX + "gauntlet", 0.029, 0.07, (0, -0.085, -0.002), L, axis='Y', seg=32, r2=0.0315, bevel=0.0, parent=tmp); o.scale = (1.0, 1.0, 0.6); _smooth(o)
    glove = merge_glove(col, tmp, {o_.name for o_ in col.objects if o_.name.startswith(PFX) and o_.name != "ar_tmp" and o_.type == 'MESH'}, PFX + "glove", L, decimate=GLOVE_DECIMATE)
    glove.parent = None
    # one material, canvas/leather split as smooth per-vertex colour (no per-polygon jaggies)
    gm = bpy.data.materials.get("char_glove") or bpy.data.materials.new("char_glove"); gm.use_nodes = True
    nt = gm.node_tree; nt.nodes.clear()
    out_ = nt.nodes.new("ShaderNodeOutputMaterial"); bs_ = nt.nodes.new("ShaderNodeBsdfPrincipled"); vc_ = nt.nodes.new("ShaderNodeVertexColor"); vc_.layer_name = "Col"
    bs_.inputs["Roughness"].default_value = 0.86; bs_.inputs["Metallic"].default_value = 0.0
    nt.links.new(vc_.outputs["Color"], bs_.inputs["Base Color"]); nt.links.new(bs_.outputs["BSDF"], out_.inputs["Surface"])
    glove.data.materials.clear(); glove.data.materials.append(gm)
    for p_ in glove.data.polygons: p_.material_index = 0
    ca_ = glove.data.color_attributes.new("Col", 'FLOAT_COLOR', 'POINT')
    cc_ = tuple(C.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value)[:3]; cl_ = tuple(L.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value)[:3]
    for v_ in glove.data.vertices:
        f_ = (v_.co.x / 0.030) ** 2 + ((v_.co.y + 0.055) / 0.042) ** 2
        t_ = 1.0 - min(1.0, max(0.0, (f_ - 0.55) / 0.5)); t_ = t_ * t_ * (3 - 2 * t_)
        if v_.co.z > -0.004: t_ = 0.0
        else: t_ *= min(1.0, (-0.004 - v_.co.z) / 0.006)
        ca_.data[v_.index].color = tuple(cl_[k] * (1 - t_) + cc_[k] * t_ for k in range(3)) + (1.0,)
    parts.append((glove, "blend"))
    # ochre cuff, seal rings, sleeve with folds, seams, strap/buckle, readout, pocket, knuckle strap + rivets
    def ring(nm, r0, r1, ln, y, m_, s=32):
        ob = cyl(col, PFX + nm, r0, ln, (0, y, 0), m_, axis='Y', seg=s, r2=r1, bevel=0.0); _smooth(ob); ob.parent = None; return ob
    parts.append((ring("cuff", 0.0345, 0.0355, 0.026, -0.133, O), "forearm"))
    parts.append((ring("seal1", 0.0365, 0.0365, 0.0055, -0.1195, L), "forearm")); parts.append((ring("seal2", 0.0365, 0.0365, 0.0055, -0.1465, L), "forearm"))
    n = 44; y0, y1 = -0.155, -0.50
    pts = [(0, y0 + (y1 - y0) * i / (n - 1), 0) for i in range(n)]; rad = []
    for i in range(n):
        t = i / (n - 1); base = 0.0295 + 0.0185 * t ** 0.85
        rad.append(base + 0.0017 * math.sin(t * 60) * (1 - t) ** 1.4 + 0.0008 * math.sin(t * 150))
    sl = tube(col, PFX + "sleeve", pts, rad, C, seg=36); parts.append((sl, "forearm"))
    for i, tt in enumerate((0.16, 0.52)):
        y = y0 + (y1 - y0) * tt; r = 0.0295 + 0.0185 * tt ** 0.85
        parts.append((ring(f"seam{i}", r + 0.0018, r + 0.0018, 0.004, y, S), "forearm"))
    y = y0 + (y1 - y0) * 0.36; r = 0.0295 + 0.0185 * 0.36 ** 0.85
    parts.append((ring("strap", r + 0.0025, r + 0.0025, 0.014, y, O), "forearm"))
    bk = box(col, PFX + "buckle", (0.016, 0.012, 0.004), (0, y, -(r + 0.004)), S, 0.001); bk.parent = None; parts.append((bk, "forearm"))
    ry = -0.185; rr = 0.0295 + 0.0185 * ((ry - y0) / (y1 - y0)) ** 0.85
    bz = box(col, PFX + "readout_bezel", (0.030, 0.044, 0.003), (0, ry, -(rr + 0.0003)), O, 0.0015); bz.parent = None; parts.append((bz, "forearm"))
    rd = box(col, PFX + "readout", (0.026, 0.040, 0.006), (0, ry, -(rr + 0.0016)), M["screen"], 0.002); rd.parent = None; parts.append((rd, "forearm"))
    for j, key in enumerate(("led_a", "led_w", "led_s", "led_l")):
        lb = sblob(col, f"{PFX}led{j}", (0.002, 0.002, 0.002), (0, ry - 0.0135 + j * 0.009, -(rr + 0.0048)), M[key], seg=10); lb.parent = None; parts.append((lb, "forearm"))
    pk = box(col, PFX + "pocket", (0.022, 0.028, 0.004), (0, -0.33, rr + 0.012), C, 0.003); pk.parent = None; parts.append((pk, "forearm"))
    bpy.data.objects.remove(tmp, do_unlink=True)
    return parts

def build_rig(sc, col):
    arm_o = make_armature(sc, col); parts = build_rig_meshes(col, sc)
    for ob, mode in parts:
        if ob.parent: ob.parent = None
        ob.data.transform(Matrix.Scale(S_HAND, 4))
        if mode == 'forearm': ob.data.transform(Matrix(((S_ARM / S_HAND, 0, 0, 0), (0, 1, 0, 0), (0, 0, S_ARM / S_HAND, 0), (0, 0, 0, 1))))
        if mode == "blend": skin_blend(ob, arm_o); wrist_blend(ob)
        else: skin_rigid(ob, arm_o, PFX + mode if not mode.startswith(PFX) else mode)
        ob.parent = arm_o
    return arm_o


# ------------------------------- posing -------------------------------
import math as _m
def _sd_box(R, F, a, b):
    qx, qy = abs(R) - a, abs(F) - b
    return _m.hypot(max(qx, 0), max(qy, 0)) + min(max(qx, qy), 0)

def solve_chain(base, beta, lens, r, G, init, tip_target=None, bounds=((0, 100), (0, 115), (0, 75))):
    """2-D flexion solve in the plane perpendicular to the grip axis. base=(R,F). Heading psi = beta - cumulative flex."""
    a, b = G["hw"] + r, G["ht"] + r
    def pts_of(th):
        P = [Vector((base[0], base[1], 0))]; psi = beta
        for ln, t in zip(lens, th):
            psi -= _m.radians(t); P.append(P[-1] + Vector((_m.sin(psi), _m.cos(psi), 0)) * ln)
        return P
    def cost(th):
        P = pts_of(th); c = 0.0
        for i in range(1, len(P)):
            for t in (0.34, 0.67, 1.0):
                p = P[i - 1].lerp(P[i], t); sd = _sd_box(p.x, p.y, a - 0.0008, b - 0.0008)
                if sd < 0: c += (sd * 1e3) ** 2 * 4
                elif not (tip_target is not None and i == len(P) - 1 and t == 1.0): c += (max(0.0, sd - 0.0012) * 1e3) ** 2 * 0.5
        if tip_target is not None: c += ((P[-1].x - tip_target[0]) ** 2 + (P[-1].y - tip_target[1]) ** 2) * 1e6 * 2
        return c
    th = list(init); best = cost(th); step = 16.0
    while step > 0.2:
        improved = False
        for i in range(len(th)):
            for sgn in (-1, 1):
                t2 = list(th); t2[i] = min(max(t2[i] + sgn * step, bounds[i][0]), bounds[i][1]); c2 = cost(t2)
                if c2 < best - 1e-9: th, best, improved = t2, c2, True
        if not improved: step *= 0.5
    return th, pts_of(th), best

def grip_frame(G, beta_deg=30.0):
    ax = Vector((0, G["yt"] - G["yb"], G["zt"] - G["zb"])).normalized()          # up the (raked) grip
    f = Vector((0, ax.z, -ax.y)).normalized(); right = Vector((1, 0, 0))
    b = _m.radians(beta_deg); Yl = right * _m.sin(b) + f * _m.cos(b); Zl = ax.cross(Yl).normalized()
    return ax, f, right, Yl, Zl

def make_grip_pose(G, trig_tip, elbow_dir=(0.45, -0.75, -0.55), beta_deg=30.0, thumb_dirs=None, wrist_straight=WRIST_STRAIGHT, index_z=None):
    """Return {bone: 4x4 world matrix} (tool space) for a pistol grip described by G."""
    yc = lambda z: G["yt"] + (G["yb"] - G["yt"]) * (G["zt"] - z) / (G["zt"] - G["zb"])
    ax, f, right, Yl, Zl = grip_frame(G, beta_deg); beta = _m.radians(beta_deg)
    hw, ht = G["hw"], G["ht"]; defs = bone_defs()
    # hand origin: index level at the trigger z, middle finger's PIP at the front-right corner
    z_index = trig_tip[2] if trig_tip is not None else index_z; Oz = z_index - FING["index"][0] * ax.z
    rm = FING["middle"][3] * 1.14
    Rk, Fk = hw + rm + 0.002, ht + rm - FING["middle"][2][0]
    O_plane = (Rk - 0.002 * _m.sin(beta), Fk - 0.002 * _m.cos(beta))
    A = Vector((0, yc(Oz), Oz)); O = A + right * O_plane[0] + f * O_plane[1]
    Rh = Matrix(((ax.x, Yl.x, Zl.x), (ax.y, Yl.y, Zl.y), (ax.z, Yl.z, Zl.z)))   # columns Xl,Yl,Zl
    world = {}; joints = {}
    def M4(R3, head): m = R3.to_4x4(); m.translation = head; return m
    # fingers
    for nm, (bx, by, lens, r) in FING.items():
        rr = r * 1.14
        k3 = O + ax * bx + Yl * by
        base = ((k3 - A).dot(right) if False else O_plane[0] + by * _m.sin(beta), O_plane[1] + by * _m.cos(beta))
        tgt = None
        if nm == "index" and trig_tip is not None:
            Fy = (Vector((trig_tip[0], trig_tip[1], z_index)) - Vector((0, yc(z_index), z_index))).dot(f)
            tgt = (trig_tip[0], Fy); init = (30, 60, 30)
        else: init = (35, 90, 25)
        th, P2, _c = solve_chain(base, beta, lens, rr, G, init, tip_target=tgt)
        P3 = [k3 + right * (p.x - base[0]) + f * (p.y - base[1]) for p in P2]
        joints[nm] = (th, P3)
        for i in range(3):
            n = f"{PFX}{nm}_{i + 1}"; d = (P3[i + 1] - P3[i]).normalized(); joints[n] = d; world[n] = (P3[i], d)
    # thumb along the left side of the frame
    tb = O + ax * THUMB["base"][0] + Yl * THUMB["base"][1] + Zl * THUMB["base"][2]
    td = thumb_dirs or [(-0.85, 0.52), (-0.50, 0.87), (0.05, 1.0)]
    p = tb
    for i, (rr_, ff_) in enumerate(td):
        d = (right * rr_ + f * ff_ + ax * (0.08 if i == 0 else 0.0)).normalized(); n = f"{PFX}thumb_{i + 1}"
        world[n] = (p, d); p = p + d * THUMB["lens"][i]
    # hand/forearm/upperarm
    W = O + Yl * WRIST_Y
    de = (Vector(elbow_dir).normalized() * (1 - wrist_straight) + (-Yl) * wrist_straight).normalized(); E = W + de * (WRIST_Y * 0 + (-ELBOW_Y + WRIST_Y)) if False else W + de * (WRIST_Y - ELBOW_Y) * -1
    E = W + de * (-(ELBOW_Y - WRIST_Y)) * -1 if False else W + de * (WRIST_Y - ELBOW_Y) * 0 + de * (ELBOW_Y * -1 + WRIST_Y)
    E = W + de * (abs(ELBOW_Y - WRIST_Y))
    de2 = Vector((0.10, -1.0, -0.60)).normalized(); E2 = E + de2 * abs(UPPER_Y - ELBOW_Y)
    world[PFX + "hand"] = (O + Yl * WRIST_Y, Yl)
    world[PFX + "forearm"] = (E, (W - E).normalized()); world[PFX + "upperarm"] = (E2, (E - E2).normalized())
    mats = {}
    for n, (head, d) in world.items():
        Rr = defs_rest_rot(n); Yr = Rh @ (Rr @ Vector((0, 1, 0)))
        Q = Yr.rotation_difference(d).to_matrix(); mats[n] = M4(Q @ Rh @ Rr, head)
    return mats, dict(O=O, W=W, E=E, joints=joints, Rh=Rh)

_REST_ROT = {}
def defs_rest_rot(n):
    return _REST_ROT[n]

def apply_pose(arm_o, mats):
    for b in arm_o.data.bones: _REST_ROT[b.name] = b.matrix_local.to_3x3()
    def basis(b):
        pm = mats[b.name]; rm = b.matrix_local
        if b.parent:
            return (b.parent.matrix_local.inverted() @ rm).inverted() @ mats[b.parent.name].inverted() @ pm
        return rm.inverted() @ pm
    for b in arm_o.data.bones:
        arm_o.pose.bones[b.name].rotation_mode = 'QUATERNION'
        arm_o.pose.bones[b.name].matrix_basis = basis(b)

RECL = dict(zt=0.029, zb=-0.099, yt=-0.008, yb=-0.052, hw=0.021, ht=0.017)
def grip_for(gy, gz): return dict(zt=gz + 0.064, zb=gz - 0.064, yt=gy + 0.022, yb=gy - 0.022, hw=0.021, ht=0.017)

def rig_tool_preview(tool="reclaimer", tag="v1", views=None):
    if tool == "reclaimer":
        sc, col = build_reclaimer(); root = col.objects["rcl_root"]; G = grip_for(-0.03, -0.035); trig = (0.006, 0.0165, -0.017)
    else:
        sc, col = new_scene("gear_grapple"); root = bpy.data.objects.new("grp_root", None); col.objects.link(root)
        build_grapple(sc, col, root); animate_grapple(sc, col); G = grip_for(-0.05, -0.04); trig = (0.006, 0.0085, -0.012)
    arm = build_rig(sc, col)
    _REST_ROT.clear()
    for b in arm.data.bones: _REST_ROT[b.name] = b.matrix_local.to_3x3()
    mats, info = make_grip_pose(G, trig)
    apply_pose(arm, mats)
    V = views or {"a": ((0.30, -0.26, 0.08), (0, -0.03, -0.06)), "b": ((-0.05, -0.42, 0.16), (0, 0, -0.04)), "c": ((0.30, 0.16, -0.06), (0, -0.02, -0.06)), "d": ((-0.30, 0.10, -0.03), (0, -0.02, -0.06))}
    cam = studio(sc, col, target=(0, 0.05, 0.0), cam_loc=list(V.values())[0][0], lens=45)
    for k, (l, tg) in V.items():
        cam.location = l; cam.rotation_euler = (Vector(tg) - Vector(l)).to_track_quat('-Z', 'Y').to_euler()
        render(sc, PREV + rf"\rig_{tool}_{tag}_{k}.png")
    return {k: [round(x, 1) for x in v[0]] for k, v in info["joints"].items() if isinstance(v, tuple)}

def rig_fp_view(tool="reclaimer", tag="v1", off=(0.25, 0.46, -0.13), yaw=0.0, pitch=0.0, roll=0.0, tool_rot=(-6.0, -14.0, 8.0), res=(1600, 900), fov=72.0, name=None):
    """Render from the player's eye (vertical FOV like the game camera, 72 deg). off = tool-origin position in camera space (right, forward, up)."""
    if tool == "reclaimer":
        sc, col = build_reclaimer(); G = grip_for(-0.03, -0.035); trig = (0.006, 0.0165, -0.017)
    else:
        sc, col = new_scene("gear_grapple"); root = bpy.data.objects.new("grp_root", None); col.objects.link(root)
        build_grapple(sc, col, root); animate_grapple(sc, col); G = grip_for(-0.05, -0.04); trig = (0.006, 0.0085, -0.012)
    arm = build_rig(sc, col)
    _REST_ROT.clear()
    for b in arm.data.bones: _REST_ROT[b.name] = b.matrix_local.to_3x3()
    mats, info = make_grip_pose(G, trig); apply_pose(arm, mats)
    # tool in camera space: translate by off, then rotate by (pitch, roll, yaw) = tool_rot degrees (x=pitch, y=roll about forward, z=yaw)
    from mathutils import Euler
    Mt = Matrix.Translation(off) @ Euler([_m.radians(a_) for a_ in tool_rot], 'XYZ').to_matrix().to_4x4()
    Minv = Mt.inverted()
    cam = studio(sc, col, target=(0, 1, 0), cam_loc=(0, 0, 0), lens=24, res=res)
    cam.data.sensor_fit = 'VERTICAL'; cam.data.sensor_height = 24.0; cam.data.lens = 12.0 / _m.tan(_m.radians(fov / 2))
    cam.rotation_mode = 'XYZ'; cam.matrix_world = Minv @ Matrix.Rotation(_m.radians(90), 4, 'X')
    for o in list(col.objects):
        if o.name.startswith("gear_") and o.type == 'LIGHT': o.hide_render = True
    # dusty ground + warm sun + hazy sky so it reads like the Dust Basin
    pl = bpy.data.meshes.new("fpgnd"); bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=60); bm.to_mesh(pl); bm.free()
    go = bpy.data.objects.new("fpgnd", pl); col.objects.link(go); go.matrix_world = Minv @ Matrix.Translation((0, 0, -1.65))
    go.data.materials.append(mat("fp_ground", (0.36, 0.26, 0.17), 0.95, 0.0))
    sun = bpy.data.objects.new("fpsun", bpy.data.lights.new("fpsun", "SUN")); col.objects.link(sun)
    sun.data.energy = 4.0; sun.data.color = (1.0, 0.86, 0.66); sun.rotation_euler = (_m.radians(55), 0, _m.radians(-35))
    w = sc.world; w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.62, 0.50, 0.38, 1); w.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.1
    render(sc, PREV + rf"\\{name or ('fp_' + tool)}_{tag}.png")
    return {"ok": True}


# ------------------------------- shovel (right hand) -------------------------------
# Short-handled digging spade. Tool space = the other tools' (Blender +Y forward, Z up, origin near the palm). The shaft is raked 31 deg
# (blade forward/down); the hand wraps a round canvas-bound grip at SHOVEL_G0. Canonical shovel frame: Z up the shaft, Y = concave side of the blade, X right.
SHOVEL_U = Vector((0.0, 0.82, 0.57)).normalized()          # shaft axis, top -> blade (tool space)
SHOVEL_G0 = Vector((0.0, -0.03, -0.035))                    # grip centre (same spot the Reclaimer grip uses)
SHOVEL_PIVOT = Vector((0.0, -0.03, -0.02))                   # swing pivot behind the hand (roughly the player's elbow/hip arc)
SHOVEL_SPAN = 0.065
def shovel_frame():
    r = Vector((1, 0, 0)); nc = Vector((0, SHOVEL_U.z * -1.0, SHOVEL_U.y)).normalized() if False else Vector((0, -SHOVEL_U.z, SHOVEL_U.y)).normalized()
    z = -SHOVEL_U
    Rm = Matrix(((r.x, nc.x, z.x), (r.y, nc.y, z.y), (r.z, nc.z, z.z)))
    F = Rm.to_4x4(); F.translation = SHOVEL_G0; return F
def shovel_G():
    ax = -SHOVEL_U; a = ax * SHOVEL_SPAN; g = SHOVEL_G0
    return dict(zt=g.z + a.z, zb=g.z - a.z, yt=g.y + a.y, yb=g.y - a.y, hw=0.0195, ht=0.0195)
# dig swing keys: t, (tx, ty, tz) metres, pitch, yaw, roll degrees about SHOVEL_PIVOT. Loop of 3.0 s: tilt back, plunge, scoop, lift/toss, return.
DIG_KEYS = [(0.0, (0, 0, 0), 0, 0, 0), (0.5, (0, -0.015, 0.02), 6, 2, 0), (0.9, (0, -0.02, 0.025), 10, 3, 0), (1.3, (0, 0.04, -0.05), -48, 0, 0),
            (1.6, (0, 0.05, -0.07), -58, 0, 1), (2.05, (0, 0.0, -0.04), -28, -3, 3), (2.45, (0.02, -0.015, 0.0), -4, -14, 8), (2.8, (0.01, 0.0, 0.01), 4, -4, 2), (3.0, (0, 0, 0), 0, 0, 0)]
def _cr(p0, p1, p2, p3, u):
    return 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3)
def dig_params(t):
    """Smooth (Catmull-Rom) interpolation of DIG_KEYS; t in seconds, wraps over 3.0 s."""
    t = t % DIG_KEYS[-1][0] if t >= DIG_KEYS[-1][0] else t
    K = DIG_KEYS; n = len(K)
    i = max(i_ for i_ in range(n - 1) if K[i_][0] <= t)
    u = (t - K[i][0]) / (K[i + 1][0] - K[i][0]); u = u * u * (3 - 2 * u) * 0.35 + u * 0.65   # soft ease inside each segment
    vec = lambda k_: Vector((*k_[1], k_[2], k_[3], k_[4]))
    p0, p1, p2, p3 = vec(K[max(i - 1, 0)]), vec(K[i]), vec(K[i + 1]), vec(K[min(i + 2, n - 1)])
    return _cr(p0, p1, p2, p3, u)
def dig_matrix(t):
    v = dig_params(t); p = SHOVEL_PIVOT
    R = (Matrix.Rotation(_m.radians(v[4]), 4, 'Z') @ Matrix.Rotation(_m.radians(v[3]), 4, 'X') @ Matrix.Rotation(_m.radians(v[5]), 4, 'Y')) if False else \
        (Matrix.Rotation(_m.radians(v[4]), 4, 'Z') @ Matrix.Rotation(_m.radians(v[3]), 4, 'X') @ Matrix.Rotation(_m.radians(v[5] if len(v) > 5 else 0.0), 4, 'Y'))
    return Matrix.Translation((v[0], v[1], v[2])) @ Matrix.Translation(p) @ R @ Matrix.Translation(-p)
def arm_follow(mats, M, S=None, pole=None):
    """Pose = tool-rigid hand/fingers moved by M, forearm+upperarm re-solved (2-bone IK) with the shoulder anchored at its grip-pose position."""
    out = {n: (M @ m) for n, m in mats.items()}
    Hn, Fn, Un = PFX + "hand", PFX + "forearm", PFX + "upperarm"
    S = Vector(S if S is not None else mats[Un].translation); E0 = Vector(mats[Fn].translation); W0 = Vector(mats[Hn].translation)
    l1 = (E0 - S).length; l2 = (W0 - E0).length
    W = out[Hn].translation.copy(); a = W - S; d = a.length; a.normalize()
    d_c = min(max(d, abs(l1 - l2) + 1e-4), l1 + l2 - 1e-4)
    x = (l1 * l1 - l2 * l2 + d_c * d_c) / (2 * d_c); h = _m.sqrt(max(l1 * l1 - x * x, 1e-8))
    pv = (E0 - S); pv = pv - a * pv.dot(a); pv = pv.normalized() if pv.length > 1e-6 else Vector((0, 0, -1))
    E = S + a * x + pv * h
    for nm, head, tail in ((Un, S, E), (Fn, E, W)):
        Yr = mats[nm].to_3x3() @ Vector((0, 1, 0)); Q = Yr.rotation_difference((tail - head).normalized()).to_matrix()
        m4 = (Q @ mats[nm].to_3x3()).to_4x4(); m4.translation = head; out[nm] = m4
    return out

SHOVEL_GRIP = dict(beta_deg=-50.0, elbow_dir=(0.6, -0.6, -0.5), wrist_straight=0.9)
def shovel_pose():
    """Grip pose for the shovel's canvas-wrapped round shaft (index finger wraps like the other three, no trigger)."""
    return make_grip_pose(shovel_G(), None, index_z=SHOVEL_G0.z + 0.012, **SHOVEL_GRIP)

def pov_rest_pose(mS):
    """Natural resting right arm in the player's POV (no tool): hand low and near, palm facing left, thumb up, fingers relaxed; shoulder anchored where the grip pose has it."""
    rel = make_relaxed_pose(curl=(14, 26, 18), thumb_curl=(8, 12, 10))
    M0 = Matrix.Translation((-0.02, 0.04, -0.07)) @ (Matrix.Rotation(_m.radians(15), 4, 'X') @ Matrix.Rotation(_m.radians(-90), 4, 'Y') @ Matrix.Rotation(_m.radians(8), 4, 'Z'))
    placed = {n: M0 @ m for n, m in rel.items()}
    return arm_follow(placed, Matrix.Identity(4), S=mS[PFX + "upperarm"].translation)

def _blend(a, b, t):
    out = {}
    for n in a:
        la, qa, _ = a[n].decompose(); lb, qb, _ = b[n].decompose()
        m = qa.slerp(qb, t).to_matrix().to_4x4(); m.translation = la.lerp(lb, t); out[n] = m
    return out

def take_frames(mS, secs=2.4, fps=24):
    """Arm idle at rest, reaches up and closes the hand on the shovel (t 0.7-1.5 s), then holds. Play with fp_draw_holster on the shovel starting at 0.7 s."""
    rest = pov_rest_pose(mS); fr = []
    for i in range(int(secs * fps) + 1):
        t = i / fps; u = min(1.0, max(0.0, (t - 0.7) / 0.8)); e = u * u * (3 - 2 * u)
        a = _blend(rest, mS, e)
        # fingers close late in the reach: ease them separately so the hand arrives open and then wraps
        c = min(1.0, max(0.0, (u - 0.45) / 0.55)); c = c * c * (3 - 2 * c)
        fin = _blend(rest, mS, c)
        for n in a:
            if "_" in n[len(PFX):] and not n.endswith(("upperarm", "forearm", "hand")): a[n] = fin[n]
        fr.append(a)
    return fr

def key_clip(arm_o, name, frames_mats, start=1):
    """One glTF animation: location + rotation keys per frame (scale is never animated, so the file stays small)."""
    ad = arm_o.animation_data or arm_o.animation_data_create()
    act = bpy.data.actions.new(name); ad.action = act
    for i, mats in enumerate(frames_mats):
        apply_pose(arm_o, mats)
        for pb in arm_o.pose.bones:
            pb.keyframe_insert("location", frame=start + i); pb.keyframe_insert("rotation_quaternion", frame=start + i)
    tr = ad.nla_tracks.new(); tr.name = name; tr.strips.new(name, start, act); ad.action = None
    return act

# ------------------------------- relaxed pose, actions, export -------------------------------
def make_relaxed_pose(curl=(12, 24, 16), thumb_curl=(8, 12, 10)):
    """Hand-local relaxed pose (fingers gently curled toward the palm, +Z), wrist straight."""
    defs = bone_defs(); mats = {}
    for n, (par, h, t) in defs.items():
        mats[n] = Matrix.Translation(Vector(h)) @ _REST_ROT[n].to_4x4()
    for nm, (bx, by, lens, r) in FING.items():
        p = Vector((bx, by, 0)); ang = 0.0
        for i, ln in enumerate(lens):
            ang += _m.radians(curl[i] * (0.8 if nm == "index" else (1.1 if nm == "pinky" else 1.0)))
            n = f"{PFX}{nm}_{i + 1}"; Q = Matrix.Rotation(ang, 3, 'X')
            mats[n] = Matrix.Translation(p) @ (Q @ _REST_ROT[n]).to_4x4()
            p = p + Vector((0, _m.cos(ang), _m.sin(ang))) * ln
    tb = Vector(THUMB["base"]); d = Vector(THUMB["dir"]).normalized(); p = tb; ang = 0.0
    for i, ln in enumerate(THUMB["lens"]):
        ang += _m.radians(thumb_curl[i]); n = f"{PFX}thumb_{i + 1}"
        Qz = Matrix.Rotation(ang, 3, Vector((-d.y, d.x, 0)).normalized() if False else Vector((d.y, -d.x, 0)).normalized())
        mats[n] = Matrix.Translation(p) @ (Qz @ _REST_ROT[n]).to_4x4(); p = p + (Qz @ d) * ln
    return mats

def key_pose(arm_o, action_name, frame=1):
    ad = arm_o.animation_data or arm_o.animation_data_create()
    act = bpy.data.actions.new(action_name); ad.action = act
    for pb in arm_o.pose.bones:
        pb.keyframe_insert("location", frame=frame); pb.keyframe_insert("rotation_quaternion", frame=frame); pb.keyframe_insert("scale", frame=frame)
    tr = ad.nla_tracks.new(); tr.name = action_name; st = tr.strips.new(action_name, 1, act); ad.action = None
    return act

def export_arm(out="gear_fp_arm.glb", tag="v1"):
    global GLOVE_DECIMATE
    GLOVE_DECIMATE = 0.2
    sc, col = new_scene("char_arm_export")
    arm = build_rig(sc, col)
    _REST_ROT.clear()
    for b in arm.data.bones: _REST_ROT[b.name] = b.matrix_local.to_3x3()
    for pb in arm.pose.bones: pb.rotation_mode = 'QUATERNION'
    apply_pose(arm, {n: Matrix.Translation(Vector(d[1])) @ _REST_ROT[n].to_4x4() for n, d in bone_defs().items()})
    key_pose(arm, "arm_rest")
    apply_pose(arm, make_relaxed_pose()); key_pose(arm, "arm_relaxed")
    apply_pose(arm, make_relaxed_pose(curl=(4, 8, 6), thumb_curl=(2, 4, 4))); key_pose(arm, "arm_reach")  # open hand for gather/scan/build; left hand = this arm mirrored (scale.x=-1)
    m1, _ = make_grip_pose(grip_for(-0.03, -0.035), (0.006, 0.0165, -0.017)); apply_pose(arm, m1); key_pose(arm, "arm_grip_reclaimer")
    m2, _ = make_grip_pose(grip_for(-0.05, -0.04), (0.006, 0.0085, -0.012)); apply_pose(arm, m2); key_pose(arm, "arm_grip_grapple")
    mS, _ = shovel_pose(); apply_pose(arm, mS); key_pose(arm, "arm_grip_shovel")
    # dig swing: hand + fingers ride the shovel (rigid), forearm/upperarm re-solved with the shoulder anchored. 3 s loop @24 fps.
    frames = [arm_follow(mS, dig_matrix(i / 24.0)) for i in range(0, 73)]
    key_clip(arm, "arm_dig_shovel", frames)
    apply_pose(arm, pov_rest_pose(mS)); key_pose(arm, "arm_rest_pov")
    key_clip(arm, "arm_take_shovel", take_frames(mS))
    apply_pose(arm, mS)
    for pb in arm.pose.bones: pb.matrix_basis = Matrix.Identity(4)
    GLOVE_DECIMATE = None
    wins = bpy.context.window_manager.windows; win = wins[0] if wins else None; prev = win.scene if win else None
    path = ROOT + r"\export" + "\\" + out
    if win: win.scene = sc
    try:
        sc.view_layers[0].update()
        for o_ in sc.view_layers[0].objects: o_.select_set(False)
        for o_ in col.objects:
            if o_.name in sc.view_layers[0].objects and (o_.type in ('MESH', 'ARMATURE')): o_.select_set(True)
        ov = dict(scene=sc, view_layer=sc.view_layers[0])
        with bpy.context.temp_override(**ov):
            bpy.ops.export_scene.gltf(filepath=path, use_selection=True, use_active_scene=True, export_format='GLB', export_apply=False,
                export_animations=True, export_animation_mode='NLA_TRACKS', export_skins=True, export_def_bones=False, export_meshopt_compression_enable=True,
                export_optimize_animation_size=True)
    finally:
        if win: win.scene = prev
    import struct, json
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n])
    return {"bytes": len(b), "anims": [a['name'] for a in j.get('animations', [])], "tris": sum(len(o.data.polygons) for o in col.objects if o.type == 'MESH')}
