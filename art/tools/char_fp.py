"""Regrowth player character: final first-person hand/arm (The Warden). Replaces gear_fp.build_hand.
Drop-in: build_hand_final(col, hold, gy, gz, trig, fp) -> wrist. Run: exec(open(path).read())"""
import os
for _f in ("gear.py", "gear_reclaimer.py", "gear_fp.py"):
    if "build_hand" not in globals() or _f != "gear_fp.py":
        if _f == "gear.py" and "box" in globals(): continue
        if _f == "gear_reclaimer.py" and "build_reclaimer" in globals(): continue
        exec(open(os.path.expanduser("~/Projects/regrowth-game/art/tools/" + _f)).read())
PREV = ROOT + r"\previews\char"
os.makedirs(PREV, exist_ok=True)

def _smooth(o):
    for p in o.data.polygons: p.use_smooth = True
    return o

def tube(col, name, pts, radii, m, seg=14, parent=None, rot=(0, 0, 0)):
    """Smooth swept tube with rounded closed ends. pts: list of (x,y,z) in parent space."""
    P = [Vector(p) for p in pts]; n = len(P)
    T = [((P[min(i + 1, n - 1)] - P[max(i - 1, 0)])).normalized() for i in range(n)]
    ref = Vector((0, 0, 1)) if abs(T[0].z) < 0.9 else Vector((1, 0, 0))
    nrm = T[0].cross(ref).normalized(); rings = []
    bm = bmesh.new()
    for i in range(n):
        nrm = (nrm - T[i] * nrm.dot(T[i])).normalized(); b = T[i].cross(nrm)
        rings.append([bm.verts.new(P[i] + (nrm * math.cos(a) + b * math.sin(a)) * radii[i]) for a in [2 * math.pi * k / seg for k in range(seg)]])
    for i in range(n - 1):
        for k in range(seg):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % seg], rings[i + 1][(k + 1) % seg], rings[i + 1][k]))
    for ring, e, sgn in ((rings[0], P[0], -1), (rings[-1], P[-1], 1)):
        t = T[0] if sgn < 0 else T[-1]; r = radii[0 if sgn < 0 else -1]
        mid = [bm.verts.new(c.co.lerp(e + t * sgn * r * 0.55, 0.0) * 0 + e + (c.co - e) * 0.72 + t * sgn * r * 0.45) for c in ring]
        tip = bm.verts.new(e + t * sgn * r * 0.78)
        for k in range(seg):
            q = (ring[k], ring[(k + 1) % seg], mid[(k + 1) % seg], mid[k]); bm.faces.new(q if sgn > 0 else q[::-1])
            tri = (mid[k], mid[(k + 1) % seg], tip); bm.faces.new(tri if sgn > 0 else tri[::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); o.data.materials.append(m); col.objects.link(o)
    if parent: o.parent = parent
    o.rotation_euler = [math.radians(a) for a in rot]
    return _smooth(o)

def sblob(col, name, size, loc, m, rot=(0, 0, 0), parent=None, seg=16):
    o = blob(col, name, size, loc, m, rot=rot, parent=parent, seg=seg); return _smooth(o)

def char_mats():
    return dict(
        canvas=mat("char_canvas", (0.47, 0.41, 0.29), 0.92, 0.0),       # bone/dust canvas
        leather=mat("char_leather", (0.055, 0.05, 0.045), 0.8, 0.0),    # charcoal leather
        ochre=mat("char_ochre", (0.70, 0.42, 0.06), 0.55, 0.25),
        stitch=mat("char_stitch", (0.26, 0.22, 0.15), 0.95, 0.0),
        led_a=mat("char_led_air", (0.3, 0.8, 0.6), 0.3, 0, (0.3, 0.9, 0.65), 4),
        led_w=mat("char_led_water", (0.3, 0.55, 0.9), 0.3, 0, (0.3, 0.55, 0.95), 4),
        led_s=mat("char_led_soil", (0.7, 0.5, 0.25), 0.3, 0, (0.8, 0.55, 0.25), 4),
        led_l=mat("char_led_life", (0.5, 0.7, 0.25), 0.3, 0, (0.55, 0.85, 0.25), 4),
        screen=mat("char_screen", (0.02, 0.02, 0.02), 0.3, 0.2),
    )

def _chaikin(pts, rad, it=2):
    P = [Vector(p) for p in pts]; R = list(rad)
    for _ in range(it):
        nP = [P[0]]; nR = [R[0]]
        for i in range(len(P) - 1):
            nP += [P[i] * 0.75 + P[i + 1] * 0.25, P[i] * 0.25 + P[i + 1] * 0.75]
            nR += [R[i] * 0.75 + R[i + 1] * 0.25, R[i] * 0.25 + R[i + 1] * 0.75]
        nP.append(P[-1]); nR.append(R[-1]); P, R = nP, nR
    return P, R

def _lerp_path(P, R, t):
    """point + radius at fraction t along polyline P"""
    n = len(P) - 1; f = min(max(t, 0), 0.9999) * n; i = int(f); u = f - i
    return P[i] * (1 - u) + P[i + 1] * u, R[i] * (1 - u) + R[i + 1] * u, (P[i + 1] - P[i]).normalized()

def finger(col, fp, name, pts, r, mats, parent, caps=True, seams=(0.34, 0.66), plain=True):
    """Glove finger: 3 phalanges with knuckle swell, taper, canvas cap on the first, stitched seams at the joints, pad tip."""
    L, C, S = mats
    rad = [r * 1.06, r * 1.10, r * 1.0, r * 1.02, r * 0.94, r * 0.86, r * 0.76][:len(pts)]
    while len(rad) < len(pts): rad.append(rad[-1] * 0.95)
    P, R = _chaikin(pts, rad, 2)
    if plain: R = [x * 1.14 for x in R]
    tube(col, f"{fp}_{name}", P, R, L, seg=16, parent=parent)
    if caps and not plain:   # canvas back-of-hand cover over the first phalanx
        n = max(3, int(len(P) * 0.3)); tube(col, f"{fp}_{name}_cap", P[:n], [x * 1.09 for x in R[:n]], C, seg=16, parent=parent)
    for k, t in enumerate(() if plain else seams):
        p, rr, tg = _lerp_path(P, R, t)
        tube(col, f"{fp}_{name}_seam{k}", [p - tg * 0.0011, p + tg * 0.0011], [rr * 1.055] * 2, S, seg=16, parent=parent)
    return P, R


def merge_glove(col, hold, names, out_name, mat, voxel=0.0016, smooth_iters=3, decimate=None):
    """Join parts, voxel-remesh into one soft glove surface, smooth it. Removes the source parts."""
    objs = [o for o in col.objects if o.type == 'MESH' and o.name in names]
    bm = bmesh.new()
    for o in objs:
        tmp = bmesh.new(); tmp.from_mesh(o.data); bmesh.ops.transform(tmp, matrix=o.matrix_basis, verts=tmp.verts)
        me = bpy.data.meshes.new("tmp"); tmp.to_mesh(me); tmp.free(); bm.from_mesh(me); bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(out_name + "_raw"); bm.to_mesh(me); bm.free()
    t = bpy.data.objects.new(out_name + "_raw", me); col.objects.link(t)
    md = t.modifiers.new("rm", 'REMESH'); md.mode = 'VOXEL'; md.voxel_size = voxel; md.adaptivity = 0.0
    sm = t.modifiers.new("sm", 'SMOOTH'); sm.factor = 0.5; sm.iterations = smooth_iters
    if decimate:
        dm = t.modifiers.new("dec", 'DECIMATE'); dm.ratio = decimate
    sc_ = bpy.context.window_manager.windows[0].scene if bpy.context.window_manager.windows else bpy.context.scene
    for scn in bpy.data.scenes:
        if col.name in scn.collection.children: sc_ = scn
    with bpy.context.temp_override(scene=sc_):
        dg = bpy.context.evaluated_depsgraph_get()
        me2 = bpy.data.meshes.new_from_object(t.evaluated_get(dg))
    me2.name = out_name; me2.materials.append(mat)
    for p in me2.polygons: p.use_smooth = True
    bpy.data.objects.remove(t, do_unlink=True)
    for o in objs: bpy.data.objects.remove(o, do_unlink=True)
    o2 = bpy.data.objects.new(out_name, me2); col.objects.link(o2); o2.parent = hold
    return o2

def build_hand_final(col, hold, gy, gz, trig=(0, 0.012, -0.045), fp="fp"):
    """Final gloved right hand + sleeve gripping a raked pistol grip at (0, gy, gz) (tool coords, +Y fwd). Parent = hold."""
    M = char_mats(); L = M["leather"]; C = M["canvas"]; O = M["ochre"]; S = M["stitch"]; mats3 = (L, C, S)
    zt, zb, yt, yb, hw, ht = gz + 0.064, gz - 0.064, gy + 0.022, gy - 0.022, 0.021, 0.017
    yc = lambda z: yt + (yb - yt) * (zt - z) / (zt - zb)          # grip centre-line y at height z (grip is raked back toward the butt)
    # --- fingers: hug the grip (back-right corner -> right side -> front, tips end front-left)
    def wrap(z, r, end=0.004, tuck=False):
        y = yc(z); o = r + 0.0012
        return [(hw + o + 0.003, y - ht + 0.001, z), (hw + o, y - ht * 0.2, z), (hw * 0.78 + 0.002, y + ht + r * 0.55, z),
                (hw * 0.25, y + ht + o, z + (-0.003 if tuck else 0.0)), (end, y + ht + o * 0.95, z + (-0.004 if tuck else 0.0))]
    zs = {"middle": (gz - 0.0375, 0.0079, 0.0), "ring": (gz - 0.0525, 0.0075, 0.0), "pinky": (gz - 0.0675, 0.0067, 0.014)}
    for nm, (z, r, e) in zs.items():
        finger(col, fp, nm, wrap(z, r, end=0.004 + e, tuck=nm == "pinky"), r, mats3, hold, seams=(0.40, 0.70))
    # index: along the right side, then the pad rests on the REAR face of the trigger
    zi = trig[2] + 0.028; y0 = yc(zi); ri = 0.0082
    ty = trig[1] + 0.0
    idx = [(hw + ri + 0.003, y0 - ht + 0.001, zi), (hw + ri + 0.0015, y0 - ht * 0.15, zi + 0.001), (hw + ri - 0.002, y0 + ht * 1.5, zi + 0.002),
           (hw * 0.6, trig[1] + 0.0035, zi + 0.002), (0.006, trig[1] + 0.0045, zi + 0.002)]
    finger(col, fp, "index", idx, ri, mats3, hold, seams=(0.40, 0.70))
    # thumb: laid along the left side of the grip/frame, pointing forward
    zth = gz + 0.025
    th = [(-0.022, yc(zth) - ht - 0.006, zth + 0.002), (-0.034, yc(zth) - ht * 0.4, zth), (-0.0355, yc(zth) + ht * 1.3, zth - 0.001), (-0.031, yc(zth) + ht * 3.0, zth - 0.001), (-0.026, yc(zth) + ht * 4.0, zth - 0.001)]
    finger(col, fp, "thumb", th, 0.0125, mats3, hold, caps=False, seams=(0.5,))
    # --- palm: pad on the back strap, metacarpal mass at the back-right corner, heel at the top, thenar web by the thumb
    zp = gz - 0.022
    sblob(col, f"{fp}_palm", (0.026, 0.016, 0.050), (0.002, yc(zp) - ht - 0.003, zp), L, parent=hold, seg=24)
    sblob(col, f"{fp}_metacarpals", (0.016, 0.014, 0.049), (hw + 0.002, yc(zp) - ht + 0.0, zp), C, parent=hold, seg=24)
    sblob(col, f"{fp}_backhand", (0.030, 0.014, 0.052), (0.014, yc(zp) - ht - 0.012, zp), C, rot=(0, 0, -12), parent=hold, seg=24)
    sblob(col, f"{fp}_heel", (0.028, 0.020, 0.024), (0.0, yc(gz + 0.016) - ht - 0.006, gz + 0.012), L, parent=hold, seg=24)
    sblob(col, f"{fp}_thenar", (0.020, 0.020, 0.022), (-0.020, yc(gz + 0.012) - ht - 0.002, gz + 0.016), L, parent=hold, seg=20)
    # ochre knuckle strap across the metacarpals + rivets
    sp = [(hw + 0.016, yc(zp) - ht - 0.018, gz + 0.0), (hw + 0.0195, yc(zp) - ht - 0.012, gz - 0.025), (hw + 0.0195, yc(zp) - ht - 0.008, gz - 0.05), (hw + 0.0145, yc(zp) - ht - 0.006, gz - 0.07)]
    P, R = _chaikin(sp, [0.0042] * 4, 2); tube(col, f"{fp}_strap", P, R, O, seg=10, parent=hold)
    for z in (gz - 0.012, gz - 0.052):
        sblob(col, f"{fp}_rivet", (0.0036, 0.0036, 0.0036), (hw + 0.0225, yc(zp) - ht - 0.011, z), S, parent=hold, seg=10)
    merge_glove(col, hold, {o.name for o in col.objects if o.name.startswith(fp + '_') and any(k in o.name for k in ('middle','ring','pinky','index','thumb','palm','metacarpals','backhand','heel','thenar'))}, f"{fp}_glove", L)
    # --- forearm: glove wrist -> ochre cuff -> canvas sleeve with folds, pocket, strap/buckle, readout
    wrist = Vector((0.014, yc(gz + 0.012) - ht - 0.02, gz + 0.026))
    d = Vector((0.55, -1.0, -0.55)).normalized(); q = d.to_track_quat('Z', 'Y').to_euler()
    up = Vector((0, 0, 1)); up = (up - d * up.dot(d)).normalized(); side = up.cross(d).normalized()
    def seg_(nm, r0, r1, ln, off, m_, bev=0.0, s=32):
        o = cyl(col, f"{fp}_{nm}", r0, ln, tuple(wrist + d * off), m_, axis='Z', seg=s, r2=r1, bevel=bev, parent=hold)
        o.rotation_euler = q; return _smooth(o)
    # glove wrist/gauntlet: leather, slightly flared
    seg_("glove_wrist", 0.027, 0.031, 0.06, 0.020, L)
    seg_("cuff", 0.0335, 0.0345, 0.026, 0.050, O, 0.0)
    for nm, off in (("seal1", 0.0395), ("seal2", 0.0605)):
        seg_(nm, 0.0355, 0.0355, 0.0055, off, L)
    # sleeve: swept tube with bunched fabric folds (radius modulated), smooth
    n = 44; s0, s1 = 0.06, 0.42
    pts = [tuple(wrist + d * (s0 + (s1 - s0) * i / (n - 1))) for i in range(n)]
    rad = []
    for i in range(n):
        t = i / (n - 1); base = 0.032 + 0.013 * t
        fold = 0.0017 * math.sin(t * 60) * (1.0 - t) ** 1.4 + 0.0008 * math.sin(t * 150)
        rad.append(base + fold)
    tube(col, f"{fp}_sleeve", pts, rad, C, seg=36, parent=hold)
    # stitched seam bands + a belted strap with buckle
    for i, tt in enumerate((0.14, 0.52)):
        off = s0 + (s1 - s0) * tt; r = 0.032 + 0.013 * tt
        seg_(f"seam{i}", r + 0.0018, r + 0.0018, 0.004, off, S)
    off = s0 + (s1 - s0) * 0.34; r = 0.032 + 0.013 * 0.34
    seg_("strap", r + 0.0025, r + 0.0025, 0.014, off, O, 0.0)
    bk = box(col, f"{fp}_buckle", (0.016, 0.004, 0.012), tuple(wrist + d * off + side * (r + 0.004)), M["stitch"], 0.001, parent=hold)
    bk.rotation_euler = __import__("mathutils").Matrix(((up.x, side.x, d.x), (up.y, side.y, d.y), (up.z, side.z, d.z))).to_euler()
    # wrist readout set into the outer forearm: 4 lights = Air, Water, Soil, Life
    off = s0 + (s1 - s0) * 0.06; r = 0.032 + 0.013 * 0.06
    base = wrist + d * (off + 0.015) + up * (r + 0.0005)
    _R = Matrix(((side.x, up.x, d.x), (side.y, up.y, d.y), (side.z, up.z, d.z)))
    rd = box(col, f"{fp}_readout", (0.026, 0.006, 0.040), tuple(base), M["screen"], 0.002, parent=hold); rd.rotation_euler = _R.to_euler()
    bz = box(col, f"{fp}_readout_bezel", (0.030, 0.003, 0.044), tuple(base - up * 0.0012), O, 0.0015, parent=hold); bz.rotation_euler = _R.to_euler()
    for j, key in enumerate(("led_a", "led_w", "led_s", "led_l")):
        p = base + up * 0.0040 + d * (-0.0135 + j * 0.009)
        sblob(col, f"{fp}_led{j}", (0.0021, 0.0021, 0.0021), tuple(p), M[key], parent=hold, seg=10)
    # canvas pocket flap on the inner forearm
    pk = box(col, f"{fp}_pocket", (0.022, 0.004, 0.028), tuple(wrist + d * 0.30 - up * 0.040), C, 0.003, parent=hold)
    pk.rotation_euler = __import__("mathutils").Matrix(((side.x, -up.x, d.x), (side.y, -up.y, d.y), (side.z, -up.z, d.z))).to_euler()
    return wrist

def final_reclaimer():
    sc, col = build_reclaimer(); root = col.objects["rcl_root"]
    hold = bpy.data.objects.new("fp_hold", None); col.objects.link(hold); root.parent = hold
    build_hand_final(col, hold, -0.03, -0.035)
    return sc, col, hold

def char_preview(tag="v1"):
    sc, col, hold = final_reclaimer()
    views = {"a": ((0.30, -0.26, 0.08), (0, -0.03, -0.06)),       # 3/4 side
             "b": ((-0.05, -0.42, 0.16), (0.0, 0.0, -0.04)),          # from behind (player view-ish)
             "c": ((0.30, 0.16, -0.06), (0.0, -0.02, -0.06))}   # close glove
    cam = studio(sc, col, target=(0, 0.05, 0.0), cam_loc=views["a"][0], lens=45)
    for k, (l, tg) in views.items():
        cam.location = l; cam.rotation_euler = (Vector(tg) - Vector(l)).to_track_quat('-Z', 'Y').to_euler()
        render(sc, PREV + rf"\hand_{tag}_{k}.png")
    return stats(col)

def final_grapple():
    sc, col = new_scene("gear_grapple"); root = bpy.data.objects.new("grp_root", None); col.objects.link(root)
    build_grapple(sc, col, root); animate_grapple(sc, col)
    hold = bpy.data.objects.new("fp_hold", None); col.objects.link(hold); root.parent = hold
    build_hand_final(col, hold, -0.05, -0.04, trig=(0, 0.004, -0.042))
    return sc, col, hold

def grapple_preview(tag="v1"):
    sc, col, hold = final_grapple()
    cam = studio(sc, col, target=(0, 0.0, -0.08), cam_loc=(0.4, -0.35, 0.1), lens=45)
    for k, (l, tg) in {"g1": ((0.4, -0.35, 0.1), (0, 0, -0.09)), "g2": ((0.35, 0.25, -0.05), (0, -0.04, -0.09))}.items():
        cam.location = l; cam.rotation_euler = (Vector(tg) - Vector(l)).to_track_quat('-Z', 'Y').to_euler()
        render(sc, PREV + rf"\grapple_{tag}_{k}.png")

# ---------------- relaxed (empty) hand: proportion reference. +Y = fingers, +Z = palm side, thumb toward +X (right hand) ----------------
def _curl_pts(base, lens, curls_deg, dir_xy=(0, 1)):
    """Polyline of a finger: segments lens[i] (m), each joint adds curls_deg[i] of curl toward the palm (+Z)."""
    p = Vector(base); pts = [tuple(p)]; ang = 0.0
    fx, fy = dir_xy; n = math.hypot(fx, fy); fx, fy = fx / n, fy / n
    for ln, c in zip(lens, curls_deg):
        ang += math.radians(c)
        step = Vector((fx * math.cos(ang), fy * math.cos(ang), math.sin(ang))) * ln
        p = p + step; pts.append(tuple(p))
    return pts

def path_len(pts):
    P = [Vector(p) for p in pts]; return sum((P[i + 1] - P[i]).length for i in range(len(P) - 1))

REL = dict(  # name: (base x, base y, seg lengths, curls, radius)   metres, adult glove-scale hand
    index=(0.030, 0.0, (0.044, 0.025, 0.021), (10, 22, 16), 0.0090),
    middle=(0.010, 0.002, (0.048, 0.028, 0.022), (10, 22, 16), 0.0093),
    ring=(-0.010, 0.0, (0.044, 0.026, 0.021), (12, 24, 16), 0.0088),
    pinky=(-0.028, -0.004, (0.034, 0.020, 0.018), (14, 26, 18), 0.0078))

def build_open_hand(col, hold, fp="oh", relaxed_curl=1.0):
    M = char_mats(); L = M["leather"]; C = M["canvas"]; O = M["ochre"]; S = M["stitch"]; mats3 = (L, C, S)
    info = {}
    for nm, (bx, by, lens, cur, r) in REL.items():
        pts = _curl_pts((bx, by, 0.0), lens, [c * relaxed_curl for c in cur])
        finger(col, fp, nm, pts, r, mats3, hold); info[nm] = round(path_len(pts), 4)
    th = _curl_pts((0.034, -0.040, -0.002), (0.034, 0.028, 0.022), (6, 14, 12), dir_xy=(0.62, 0.78))
    finger(col, fp, "thumb", th, 0.0112, mats3, hold, caps=False); info["thumb"] = round(path_len(th), 4)
    sblob(col, f"{fp}_palm", (0.044, 0.052, 0.016), (0.0, -0.046, -0.004), L, parent=hold, seg=24)
    sblob(col, f"{fp}_heel", (0.036, 0.030, 0.015), (0.0, -0.078, -0.006), L, parent=hold, seg=20)
    sblob(col, f"{fp}_thenar", (0.024, 0.032, 0.016), (0.030, -0.052, 0.0), L, parent=hold, seg=20)
    sblob(col, f"{fp}_backhand", (0.045, 0.052, 0.014), (0.0, -0.046, -0.018), C, parent=hold, seg=24)
    merge_glove(col, hold, {o.name for o in col.objects if o.name.startswith(fp + "_")}, f"{fp}_glove", L)
    # sleeve toward -Y
    for nm, r0, r1, ln, y, m_ in (("wrist", 0.031, 0.034, 0.05, -0.11, L), ("cuff", 0.0385, 0.0395, 0.026, -0.14, O), ("sleeve", 0.040, 0.050, 0.22, -0.265, C)):
        o = cyl(col, f"{fp}_{nm}", r0, ln, (0, y, -0.012), m_, axis='Y', seg=32, r2=r1, bevel=0.0, parent=hold); _smooth(o)
    return info

def open_hand_preview(tag="v1"):
    sc, col = new_scene("char_open"); hold = bpy.data.objects.new("oh_hold", None); col.objects.link(hold)
    info = build_open_hand(col, hold)
    cam = studio(sc, col, target=(0, -0.02, 0), cam_loc=(0, -0.05, 0.42), lens=50)
    for k, (l, tg) in {"palm": ((0.0, -0.05, 0.62), (0, 0.0, 0)), "side": ((0.35, -0.10, 0.12), (0, 0.0, 0.0)), "back": ((0.0, -0.05, -0.62), (0, 0.0, 0))}.items():
        cam.location = l; cam.rotation_euler = (Vector(tg) - Vector(l)).to_track_quat('-Z', 'Y').to_euler()
        render(sc, PREV + rf"\open_{tag}_{k}.png")
    return info
