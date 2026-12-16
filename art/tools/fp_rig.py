"""Builds the Warden first-person arm (mesh + armature + skin weights) for the viewmodel standard in fp_viewmodel.py.
Geometry is authored in the BIND layout (hand-local frame, straight arm along -Y behind the wrist, BIND finger pose), skinned
there, then the REST viewmodel pose is applied as the armature rest pose so the glb's default state is the relaxed arm in
camera space. Look kept from the approved Warden glove: charcoal leather glove, bone-canvas back-of-hand patch, ochre knuckle
strap with rivets, ribbed ochre cuff with leather seals, wrist readout with 4 lights (Air, Water, Soil, Life), bone-canvas sleeve.
"""
import math, os
import bpy, bmesh
from mathutils import Vector, Matrix, Quaternion
from mathutils.bvhtree import BVHTree
import fp_viewmodel as V

PFX = V.PFX

# ------------------------------------------------------------------ materials
def _mat(name, color, rough, metal=0.0, emit=None, strength=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1); b.inputs["Emission Strength"].default_value = strength
    return m

LEATHER = (0.055, 0.050, 0.045); CANVAS = (0.47, 0.41, 0.29)
def materials():
    M = dict(canvas=_mat("char_canvas", CANVAS, 0.92), ochre=_mat("char_ochre", (0.70, 0.42, 0.06), 0.55, 0.25),
             leather=_mat("char_leather", LEATHER, 0.8), stitch=_mat("char_stitch", (0.26, 0.22, 0.15), 0.95),
             steel=_mat("char_rivet", (0.55, 0.52, 0.46), 0.4, 0.9), screen=_mat("char_screen", (0.02, 0.02, 0.02), 0.3, 0.2),
             led_a=_mat("char_led_air", (0.3, 0.8, 0.6), 0.3, 0, (0.3, 0.9, 0.65), 4), led_w=_mat("char_led_water", (0.3, 0.55, 0.9), 0.3, 0, (0.3, 0.55, 0.95), 4),
             led_s=_mat("char_led_soil", (0.7, 0.5, 0.25), 0.3, 0, (0.8, 0.55, 0.25), 4), led_l=_mat("char_led_life", (0.5, 0.7, 0.25), 0.3, 0, (0.55, 0.85, 0.25), 4))
    g = bpy.data.materials.get("char_glove") or bpy.data.materials.new("char_glove"); g.use_nodes = True
    nt = g.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial"); bs = nt.nodes.new("ShaderNodeBsdfPrincipled"); vc = nt.nodes.new("ShaderNodeVertexColor"); vc.layer_name = "Col"
    bs.inputs["Roughness"].default_value = 0.78
    nt.links.new(vc.outputs["Color"], bs.inputs["Base Color"]); nt.links.new(bs.outputs["BSDF"], out.inputs["Surface"])
    M["glove"] = g
    return M

# ------------------------------------------------------------------ geometry helpers (bmesh, world = bind hand-local space)
def _obj(col, name, bm, m, smooth=True):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    if smooth:
        for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    if m: me.materials.append(m)
    return o

def tube_bm(bm, pts, radii, seg=16, caps=True, ell=None):
    """Swept tube through pts with radii (optionally elliptic: ell = list of (sx, sz) scale per ring relative to a fixed up)."""
    P = [Vector(p) for p in pts]; n = len(P)
    T = [(P[min(i + 1, n - 1)] - P[max(i - 1, 0)]).normalized() for i in range(n)]
    ref = Vector((0, 0, 1)) if abs(T[0].z) < 0.9 else Vector((1, 0, 0))
    nrm = (ref - T[0] * ref.dot(T[0])).normalized(); rings = []
    for i in range(n):
        nrm = (nrm - T[i] * nrm.dot(T[i])).normalized(); b = T[i].cross(nrm)
        sx, sz = ell[i] if ell else (1.0, 1.0)
        rings.append([bm.verts.new(P[i] + (b * math.cos(a) * sx + nrm * math.sin(a) * sz) * radii[i]) for a in [2 * math.pi * k / seg for k in range(seg)]])
    for i in range(n - 1):
        for k in range(seg):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % seg], rings[i + 1][(k + 1) % seg], rings[i + 1][k]))
    if caps:
        for ring, e, t, r, sgn in ((rings[0], P[0], T[0], radii[0], -1), (rings[-1], P[-1], T[-1], radii[-1], 1)):
            r = min((v.co - e).length for v in ring); prev = ring
            for f in (0.75, 0.38):
                h = math.sqrt(max(0.0, 1 - f * f))
                cur = [bm.verts.new(e + (v.co - e) * f + t * sgn * r * h) for v in ring]
                for k in range(seg):
                    q = (prev[k], prev[(k + 1) % seg], cur[(k + 1) % seg], cur[k]); bm.faces.new(q if sgn > 0 else q[::-1])
                prev = cur
            tip = bm.verts.new(e + t * sgn * r)
            for k in range(seg):
                tri = (prev[k], prev[(k + 1) % seg], tip); bm.faces.new(tri if sgn > 0 else tri[::-1])
    return rings

def ellipsoid_bm(bm, c, half, R=None, seg=24, rings=14):
    g = bmesh.new(); bmesh.ops.create_uvsphere(g, u_segments=seg, v_segments=rings, radius=1.0)
    M = Matrix.Translation(Vector(c)) @ ((R.to_4x4() if R is not None else Matrix.Identity(4))) @ Matrix.Diagonal((*half, 1.0))
    bmesh.ops.transform(g, matrix=M, verts=g.verts)
    me = bpy.data.meshes.new("_tmp"); g.to_mesh(me); g.free(); bm.from_mesh(me); bpy.data.meshes.remove(me)

def chaikin(P, R, it=2):
    P = [Vector(p) for p in P]; R = list(R)
    for _ in range(it):
        nP, nR = [P[0]], [R[0]]
        for i in range(len(P) - 1):
            nP += [P[i] * 0.75 + P[i + 1] * 0.25, P[i] * 0.25 + P[i + 1] * 0.75]; nR += [R[i] * 0.75 + R[i + 1] * 0.25, R[i] * 0.25 + R[i + 1] * 0.75]
        nP.append(P[-1]); nR.append(R[-1]); P, R = nP, nR
    return P, R

# ------------------------------------------------------------------ bind layout
BIND_ARM = dict(E=Vector((0, -V.L_FORE, 0)), S=Vector((0, -V.L_FORE - V.L_UP, 0)))
def bind_mats(hp):
    """Bone matrices in the bind layout: hand frame = identity at the origin, arm straight along -Y, forearm palm (+Z) up."""
    loc, _ = V.hand_fk(hp); I = Matrix.Identity(3)
    mats = {PFX + "upperarm": V.M4(I, BIND_ARM["S"]), PFX + "forearm": V.M4(I, BIND_ARM["E"]),
            PFX + "forearm_twist": V.M4(I, BIND_ARM["E"] * 0.5)}
    for n, (h, R, ln) in loc.items(): mats[n] = V.M4(R, h)
    return mats

# ------------------------------------------------------------------ the glove (one voxel-merged surface)
def chain_points(hp, c):
    loc, tips = V.hand_fk(hp); pts = [loc[f"{PFX}{c}_{i}"][0] for i in (1, 2, 3)] + [tips[c]]
    return pts

def build_glove(col, hp, M, voxel=0.0013, decimate=None, quads=4800):
    bm = bmesh.new(); loc, tips = V.hand_fk(hp)
    # fingers: tapered tubes, slight swell at the knuckles, flatter pad side handled by the voxel smooth
    for c in ("index", "middle", "ring", "pinky"):
        f = V.FINGERS[c]; J = chain_points(hp, c); r = f["r"]
        pts = [J[0] - (J[1] - J[0]).normalized() * 0.004, J[0], J[1], J[2], J[3]]
        rad = [r[0] * 1.12, r[0] * 1.10, r[1] * 1.06, r[2] * 1.03, r[2] * 0.93]
        P, R = chaikin(pts, rad, 2); tube_bm(bm, P, R, seg=18)
    J = chain_points(hp, "thumb"); r = V.THUMB["r"]
    P, R = chaikin([J[0], J[1], J[2], J[3]], [r[0] * 1.15, r[0] * 1.02, r[1] * 1.03, r[2] * 0.95], 2); tube_bm(bm, P, R, seg=18)
    # metacarpals (give the back of the hand its knuckle ridges)
    for c in ("index", "middle", "ring", "pinky"):
        m = Vector(V.FINGERS[c]["mcp"]); b = Vector((m.x * 0.55, 0.024, -0.003))
        tube_bm(bm, [b, b.lerp(m, 0.5), m], [0.0095, 0.0098, 0.0118], seg=16)
    # palm body, distal pad, hypothenar, heel; thenar along the thumb metacarpal
    ellipsoid_bm(bm, (0.001, 0.058, 0.0015), (0.035, 0.041, 0.0132))
    ellipsoid_bm(bm, (0.001, 0.083, 0.0035), (0.038, 0.013, 0.0118))
    ellipsoid_bm(bm, (-0.025, 0.050, 0.0035), (0.0125, 0.034, 0.0118))
    ellipsoid_bm(bm, (0.0, 0.016, 0.0010), (0.029, 0.024, 0.0165))
    t1h, t1R, t1l = loc[PFX + "thumb_1"]; ty = t1R @ Vector((0, 1, 0))
    ellipsoid_bm(bm, t1h + ty * t1l * 0.42 + Vector((-0.006, 0.0, 0.004)), (0.0135, 0.026, 0.0125), R=t1R)
    # gauntlet: leather wrist of the glove that runs into the cuff (elliptic, a little flared)
    n = 9; ys = [0.010 - 0.065 * i / (n - 1) for i in range(n)]
    tube_bm(bm, [(0, y, 0.001) for y in ys], [1.0] * n, seg=28, caps=True,
            ell=[(0.0285 + 0.003 * (i / (n - 1)) ** 1.5, 0.0205 + 0.003 * (i / (n - 1)) ** 1.5) for i in range(n)])
    raw = _obj(col, "ar_glove_raw", bm, None)
    md = raw.modifiers.new("rm", 'REMESH'); md.mode = 'VOXEL'; md.voxel_size = voxel; md.adaptivity = 0.0
    sm = raw.modifiers.new("sm", 'SMOOTH'); sm.factor = 0.6; sm.iterations = 4
    if decimate:
        dm = raw.modifiers.new("dec", "DECIMATE"); dm.ratio = decimate
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(raw.evaluated_get(dg)); bpy.data.objects.remove(raw)
    o = bpy.data.objects.new(PFX + "glove", me); col.objects.link(o)
    if quads:   # even quad layout (no decimation slivers, so the canvas patch colour stays clean)
        vl = bpy.context.view_layer; vl.update()
        for x in vl.objects:
            if x: x.select_set(False)
        vl.objects.active = o; o.select_set(True)
        bpy.ops.object.quadriflow_remesh(target_faces=quads, use_preserve_sharp=False, use_preserve_boundary=False, use_mesh_symmetry=False, smooth_normals=False, seed=3)
        sm = o.modifiers.new("sm", 'SMOOTH'); sm.factor = 0.4; sm.iterations = 2
        dg = bpy.context.evaluated_depsgraph_get(); me2 = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); old = o.data; o.data = me2; bpy.data.meshes.remove(old); me = me2
    me.name = PFX + "glove"; me.materials.append(M["glove"])
    for p in me.polygons: p.use_smooth = True
    # colour: charcoal leather; bone-canvas patch over the back of the hand (smooth falloff, no polygon jaggies)
    ca = me.color_attributes.new("Col", 'FLOAT_COLOR', 'POINT')
    STITCH = (0.20, 0.17, 0.12)
    for v in me.vertices:
        co = v.co; f = math.sqrt(((co.x - 0.001) / 0.029) ** 2 + ((co.y - 0.052) / 0.031) ** 2)
        dz = _smooth01(-0.35, -0.6, v.normal.z) * min(1.0, max(0.0, (-0.002 - co.z) / 0.003))   # dorsal-facing skin only
        t = (1.0 - _smooth01(0.93, 0.99, f)) * dz                       # canvas patch, crisp edge
        s_ = (_smooth01(0.99, 1.02, f) - _smooth01(1.05, 1.09, f)) * dz  # thin stitched border just outside it
        col_ = [LEATHER[k] * (1 - t) + CANVAS[k] * t for k in range(3)]
        col_ = [col_[k] * (1 - s_) + STITCH[k] * s_ for k in range(3)]
        ca.data[v.index].color = (*col_, 1.0)
    return o

# ------------------------------------------------------------------ gear on the hand / wrist / forearm
def _surface_strip(glove, xs, y, width, off, thick):
    """Ribbon following the dorsal glove surface across the hand at y (bind space)."""
    bvh = BVHTree.FromObject(glove, bpy.context.evaluated_depsgraph_get())
    rows = []
    for x in xs:
        row = []
        for dy in (-width / 2, width / 2):
            hit = bvh.ray_cast(Vector((x, y + dy, -0.08)), Vector((0, 0, 1)))
            p, nrm = hit[0], hit[1]
            nrm = (nrm + Vector((0, 0, -1)) * 0.6).normalized()     # bias the offset outward from the back of the hand
            row.append((p + nrm * off, nrm))
        rows.append(row)
    bm = bmesh.new(); top = []; bot = []
    for row in rows:
        top.append([bm.verts.new(p + n * thick) for p, n in row]); bot.append([bm.verts.new(p) for p, n in row])
    for i in range(len(rows) - 1):
        bm.faces.new((top[i][0], top[i + 1][0], top[i + 1][1], top[i][1])); bm.faces.new((bot[i][1], bot[i + 1][1], bot[i + 1][0], bot[i][0]))
        bm.faces.new((top[i][0], bot[i][0], bot[i + 1][0], top[i + 1][0])); bm.faces.new((top[i + 1][1], bot[i + 1][1], bot[i][1], top[i][1]))
    for i, j in ((0, 0), (len(rows) - 1, 1)):
        q = (top[i][0], top[i][1], bot[i][1], bot[i][0]); bm.faces.new(q if j else q[::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm, rows

def build_gear(col, glove, M):
    parts = []   # (object, weight mode)
    # ochre knuckle strap across the back of the hand + two rivets
    xs = [-0.031 + 0.063 * i / 15 for i in range(16)]
    bm, rows = _surface_strip(glove, xs, 0.071, 0.013, 0.0004, 0.0024)
    st = _obj(col, PFX + "knuckle_strap", bm, M["ochre"], smooth=False); parts.append((st, "hand"))
    for i in (1, len(rows) - 2):
        p, n = rows[i][0][0].lerp(rows[i][1][0], 0.5), rows[i][0][1]
        b = bmesh.new(); ellipsoid_bm(b, p + n * 0.0026, (0.0028, 0.0028, 0.0016), R=Vector((0, 0, 1)).rotation_difference(n).to_matrix(), seg=12, rings=6)
        parts.append((_obj(col, PFX + f"rivet{i}", b, M["steel"]), "hand"))
    # ribbed ochre cuff with leather seal rings
    def ring(name, y0, y1, rx, rz, m, seg=32):
        b = bmesh.new(); tube_bm(b, [(0, y0, 0.001), (0, (y0 + y1) / 2, 0.001), (0, y1, 0.001)], [1, 1, 1], seg=seg, caps=False, ell=[(rx, rz)] * 3)
        # close the tube ends with a thin lip (inner ring) so the cuff reads as solid from any angle
        return _obj(col, name, b, m)
    cy0, cy1 = -0.020, -0.050
    parts.append((ring(PFX + "cuff", cy0, cy1, 0.0345, 0.0275, M["ochre"]), "twist"))
    for k in range(3):
        y = cy0 - 0.006 - k * 0.009
        parts.append((ring(PFX + f"cuff_rib{k}", y - 0.0016, y + 0.0016, 0.0357, 0.0287, M["ochre"]), "twist"))
    parts.append((ring(PFX + "seal1", cy0 + 0.0035, cy0 - 0.0015, 0.0362, 0.0292, M["leather"]), "twist"))
    parts.append((ring(PFX + "seal2", cy1 + 0.0015, cy1 - 0.0045, 0.0368, 0.0298, M["leather"]), "twist"))
    # sleeve: bone canvas from the cuff to the shoulder, with bunched folds near the wrist, seams, a strap + buckle, a pocket
    n = 60; y0, y1 = -0.046, -(V.L_FORE + V.L_UP * 0.85)
    ys = [y0 + (y1 - y0) * i / (n - 1) for i in range(n)]; rad = []; ell = []
    for i, y in enumerate(ys):
        t = (y0 - y) / (y0 - y1); base = 0.0335 + 0.0125 * min(1.0, t / 0.45) ** 0.8 + 0.005 * max(0.0, (t - 0.45) / 0.55)
        fold = 0.0022 * math.sin(t * 95) * max(0.0, 1 - t / 0.35) ** 1.3 + 0.0009 * math.sin(t * 210)
        rad.append(base + fold); ell.append((1.0, 0.86 if t < 0.5 else 0.92))
    b = bmesh.new(); tube_bm(b, [(0, y, 0.0) for y in ys], rad, seg=36, caps=True, ell=ell)
    parts.append((_obj(col, PFX + "sleeve", b, M["canvas"]), "sleeve"))
    def sleeve_r(y):
        t = (y0 - y) / (y0 - y1); return 0.0335 + 0.0125 * min(1.0, t / 0.45) ** 0.8 + 0.005 * max(0.0, (t - 0.45) / 0.55)
    for k, y in enumerate((-0.075, -0.175)):
        r = sleeve_r(y) + 0.0022; parts.append((ring(PFX + f"seam{k}", y + 0.002, y - 0.002, r, r * 0.88, M["stitch"]), "sleeve"))
    y = -0.135; r = sleeve_r(y) + 0.0028
    parts.append((ring(PFX + "strap", y + 0.008, y - 0.008, r, r * 0.88, M["ochre"]), "sleeve"))
    b = bmesh.new(); bmesh.ops.create_cube(b, size=1.0); bmesh.ops.transform(b, matrix=Matrix.Translation((0.0, y, r * 0.88 + 0.002)) @ Matrix.Diagonal((0.017, 0.013, 0.005, 1)), verts=b.verts)
    parts.append((_obj(col, PFX + "buckle", b, M["steel"], smooth=False), "sleeve"))
    b = bmesh.new(); bmesh.ops.create_cube(b, size=1.0); y = -0.21; r = sleeve_r(y)
    bmesh.ops.transform(b, matrix=Matrix.Translation((0.0, y, r * 0.9 + 0.002)) @ Matrix.Diagonal((0.030, 0.036, 0.006, 1)), verts=b.verts)
    bmesh.ops.bevel(b, geom=b.edges[:], offset=0.0025, segments=2, affect='EDGES')
    parts.append((_obj(col, PFX + "pocket", b, M["canvas"]), "sleeve"))
    # wrist readout on the back of the forearm (dorsal = -Z in the bind layout), 4 lights: Air, Water, Soil, Life
    ry = -0.068; rr = sleeve_r(ry) * 0.86
    for nm, size, dz, m in (("readout_bezel", (0.030, 0.046, 0.004), 0.0012, M["ochre"]), ("readout", (0.025, 0.040, 0.005), 0.0026, M["screen"])):
        b = bmesh.new(); bmesh.ops.create_cube(b, size=1.0)
        bmesh.ops.transform(b, matrix=Matrix.Translation((0, ry, -(rr + dz))) @ Matrix.Diagonal((*size, 1)), verts=b.verts)
        bmesh.ops.bevel(b, geom=b.edges[:], offset=0.0012, segments=2, affect='EDGES')
        parts.append((_obj(col, PFX + nm, b, m, smooth=False), "twist"))
    for j, key in enumerate(("led_a", "led_w", "led_s", "led_l")):
        b = bmesh.new(); ellipsoid_bm(b, (0, ry - 0.0135 + j * 0.009, -(rr + 0.0052)), (0.0021, 0.0021, 0.0016), seg=10, rings=6)
        parts.append((_obj(col, PFX + f"led{j}", b, M[key]), "twist"))
    return parts

# ------------------------------------------------------------------ armature + skin
def make_armature(col, mats):
    arm_d = bpy.data.armatures.new(PFX + "rig"); arm_o = bpy.data.objects.new("fp_arm", arm_d); col.objects.link(arm_o)
    vl = bpy.context.view_layer; vl.update()
    for o in vl.objects:
        if o: o.select_set(False)
    vl.objects.active = arm_o; arm_o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    L = V.bone_lengths()
    for n in V.bone_names():
        eb = arm_d.edit_bones.new(n); eb.head = (0, 0, 0); eb.tail = (0, L[n], 0); eb.matrix = mats[n]; eb.length = L[n]
    for n in V.bone_names():
        if V.PARENT[n]: arm_d.edit_bones[n].parent = arm_d.edit_bones[V.PARENT[n]]
    arm_d.edit_bones[PFX + "grip_R"].use_deform = False
    bpy.ops.object.mode_set(mode='OBJECT')
    for pb in arm_o.pose.bones: pb.rotation_mode = 'QUATERNION'
    return arm_o

def _smooth01(e0, e1, x):
    t = min(1.0, max(0.0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t)

def _chain_weights(c, q, hp, loc):
    """Weights along one finger / thumb chain for point q (bind space). Returns (dict, distance, u along chain)."""
    names = [f"{PFX}{c}_{i}" for i in (1, 2, 3)]
    J = [loc[n][0] for n in names]; _, tips = V.hand_fk(hp); J.append(tips[c])
    best = None; acc = 0.0
    for i in range(3):
        a, b = J[i], J[i + 1]; ab = b - a; L = ab.length; t = (q - a).dot(ab) / (L * L)
        tc = min(max(t, 0.0), 1.0); d = (q - (a + ab * tc)).length
        u = acc + t * L if (i == 0 and t < 0) else acc + tc * L
        if best is None or d < best[0] - 1e-9: best = (d, u, i)
        acc += L
    d, u, _ = best
    lens = [(J[i + 1] - J[i]).length for i in range(3)]; rr = [V.chain_radius(n) for n in names]
    # joints at u = 0 (MCP / CMC), l1 (PIP / MCP of thumb), l1 + l2 (DIP / IP); blend half-widths
    k0, k1, k2 = 0.0, lens[0], lens[0] + lens[1]
    w0 = rr[0] * (0.55 if c != "thumb" else 0.9); w1 = rr[1] * 0.45; w2 = rr[2] * 0.42
    s0 = _smooth01(k0 - w0 * 0.6, k0 + w0, u)      # hand -> _1
    s1 = _smooth01(k1 - w1, k1 + w1, u)            # _1 -> _2
    s2 = _smooth01(k2 - w2, k2 + w2, u)            # _2 -> _3
    w = {PFX + "hand": 1 - s0, names[0]: s0 * (1 - s1), names[1]: s1 * (1 - s2), names[2]: s2}
    return w, d, u

def glove_weights(glove, hp):
    loc, _ = V.hand_fk(hp); me = glove.data
    vg = {n: glove.vertex_groups.new(name=n) for n in V.DEFORM if n not in (PFX + "upperarm", PFX + "forearm")}
    for v in me.vertices:
        q = v.co.copy(); res = []
        for c in V.CHAINS:
            w, d, u = _chain_weights(c, q, hp, loc); r0 = V.chain_radius(f"{PFX}{c}_1")
            res.append((d / r0, d, u, c, w))
        res.sort(key=lambda r: r[0])
        W = {}
        def add(wd, f):
            for k, x in wd.items(): W[k] = W.get(k, 0.0) + x * f
        r1 = res[0]
        if r1[2] <= 0.0 and r1[3] != "thumb": add({PFX + "hand": 1.0}, 1.0)
        else:
            mem = 1.0
            if r1[3] == "thumb":   # thenar: muscle mass follows the thumb only near its axis
                mem = _smooth01(2.3, 1.35, r1[0])
            r2 = res[1]; f2 = 0.5 * (1 - _smooth01(1.0, 1.35, r2[0] / max(r1[0], 1e-6))) if r2[2] > 0 else 0.0
            add(r1[4], mem * (1 - f2)); add(r2[4], mem * f2) if f2 > 0 else None
            add({PFX + "hand": 1.0}, 1 - mem)
        # wrist: hand -> forearm twist below the heel of the hand
        tw = 1 - _smooth01(-0.016, 0.014, q.y)
        if tw > 0:
            for k in W: W[k] *= (1 - tw)
            W[PFX + "forearm_twist"] = W.get(PFX + "forearm_twist", 0.0) + tw
        tot = sum(W.values())
        for k, x in W.items():
            if x / tot > 0.004: vg[k].add([v.index], x / tot, 'REPLACE')

def sleeve_weights(obj):
    """Along the arm: twist (wrist) -> forearm (elbow) -> upper arm. Spreads forearm twist over the sleeve (no candy wrapper)."""
    names = (PFX + "forearm_twist", PFX + "forearm", PFX + "upperarm")
    vg = {n: obj.vertex_groups.new(name=n) for n in names}
    yE = BIND_ARM["E"].y
    for v in obj.data.vertices:
        y = v.co.y
        a = _smooth01(-0.03, yE + 0.04, y)            # 1 near the wrist, 0 at the elbow
        e = _smooth01(yE - 0.035, yE + 0.025, y)      # 1 below the elbow, 0 above
        w = {names[0]: a * e, names[1]: (1 - a) * e, names[2]: 1 - e}
        for k, x in w.items():
            if x > 0.004: vg[k].add([v.index], x, 'REPLACE')

def rigid_weights(obj, bone):
    obj.vertex_groups.new(name=bone).add(list(range(len(obj.data.vertices))), 1.0, 'REPLACE')

# ------------------------------------------------------------------ posing
def apply_pose(arm_o, mats):
    """mats: {bone: armature-space 4x4} for every bone. Writes pose-bone basis matrices."""
    bones = arm_o.data.bones
    for b in bones:
        P = mats[b.name]; Rm = b.matrix_local
        if b.parent:
            basis = (b.parent.matrix_local.inverted() @ Rm).inverted() @ mats[b.parent.name].inverted() @ P
        else:
            basis = Rm.inverted() @ P
        arm_o.pose.bones[b.name].matrix_basis = basis

def set_rest_from_pose(arm_o, meshes, mats):
    """Bake the posed meshes into their data and make mats the armature rest pose (weights unchanged)."""
    apply_pose(arm_o, mats); bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    for o in meshes:
        ev = o.evaluated_get(dg); co = [v.co.copy() for v in ev.data.vertices]
        for md in list(o.modifiers): o.modifiers.remove(md)
        for v, c in zip(o.data.vertices, co): v.co = c
    vl = bpy.context.view_layer; vl.update()
    for o in vl.objects:
        if o: o.select_set(False)
    vl.objects.active = arm_o; arm_o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    L = V.bone_lengths()
    for n in V.bone_names():
        eb = arm_o.data.edit_bones[n]; eb.matrix = mats[n]; eb.length = L[n]
    bpy.ops.object.mode_set(mode='OBJECT')
    for pb in arm_o.pose.bones: pb.matrix_basis = Matrix.Identity(4)
    for o in meshes:
        md = o.modifiers.new("Armature", 'ARMATURE'); md.object = arm_o

def build_arm(col, rest_vp=None, rest_hand="relaxed", lib=None):
    """Whole arm. Returns (armature, meshes). Rest pose = REST viewmodel pose with the relaxed hand."""
    lib = lib or V.hand_library(); M = materials(); hp = lib["bind"]
    bm_ = bind_mats(hp); arm = make_armature(col, bm_)
    glove = build_glove(col, hp, M); glove_weights(glove, hp)
    parts = build_gear(col, glove, M); meshes = [glove]
    for o, mode in parts:
        if mode == "hand": rigid_weights(o, PFX + "hand")
        elif mode == "twist": rigid_weights(o, PFX + "forearm_twist")
        else: sleeve_weights(o)
        meshes.append(o)
    for o in meshes:
        o.parent = arm; md = o.modifiers.new("Armature", 'ARMATURE'); md.object = arm
    mats, _ = V.arm_pose(rest_vp or V.REST, lib[rest_hand])
    set_rest_from_pose(arm, meshes, mats)
    return arm, meshes

def pose_arm(arm, vp, hp):
    mats, info = V.arm_pose(vp, hp); apply_pose(arm, mats); return mats, info

def tris(meshes):
    return sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes)
