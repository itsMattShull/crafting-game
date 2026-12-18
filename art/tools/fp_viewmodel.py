"""Regrowth first-person viewmodel standard: ONE camera-anchored right arm that every tool uses.
Read art/docs/fp_viewmodel_standard.md first. Summary:

  * Camera space (Blender): eye at the origin, +X right, +Y forward, +Z up, metres.
    glTF / three.js camera space is X right, Y up, -Z forward: (x, y, z)_gltf = (x_b, z_b, -y_b).
  * A fixed right SHOULDER point off-screen, upper arm L_UP, forearm L_FORE, analytic 2-bone IK from shoulder to wrist with the
    elbow pole down and out to the right (elbow and upper arm are always off-screen).
  * The hand is placed in camera space by a viewmodel POSE (wrist point, forearm pronation, wrist extension / ulnar deviation).
    The hand orientation always follows the forearm the IK produced, plus a small natural wrist offset (ext 10-20, ulnar 5-15 deg).
  * Hand socket bone `ar_grip_R` sits at the centre of the closed-fist channel. Every tool glb has a node `grip` with the same
    axis convention; the game attaches tool.grip to hand.grip_R. Tools never position the arm.
  * A small fixed library of finger poses (power_cyl_28/32/36/40, pistol, relaxed, open) is solved once against cylinders /
    the standard pistol grip and cached in fp_hand_poses.json.

Hand-local frame (all hand / finger maths): origin = wrist joint centre, +Y distal (toward the fingers), +Z palmar,
+X radial (thumb side). Right hand. Bone frames follow Blender's convention (bone Y along the bone); for hand and finger
bones bone X = radial / flexion axis, bone Z = palmar.

Run nothing here directly: fp_build.py (export), fp_check.py (checks), fp_render.py (review sheet) import this module.
"""
import math, os, json
from mathutils import Vector, Matrix, Quaternion, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.dirname(HERE)
D = math.radians
DEG = math.degrees

# ------------------------------------------------------------------ body anchor (camera space, Blender axes)
SHOULDER = Vector((0.19, -0.06, -0.24))     # right shoulder joint: 0.19 right, 0.06 behind, 0.24 below the eye
L_UP = 0.29                                  # shoulder -> elbow
L_FORE = 0.26                                # elbow -> wrist joint
ELBOW_POLE = Vector((0.80, -0.10, -1.0)).normalized()   # elbow bends toward down + out to the right
VM_FOV_V = 60.0                              # viewmodel pass vertical FOV (deg), fixed; see fit_fov()
VM_NEAR = 0.1
SAFE_ASPECT = 16.0 / 9.0

# ------------------------------------------------------------------ limits used by the generator and by fp_check.py
WRIST_EXT = (5.0, 35.0)        # wrist extension (dorsiflexion), deg; widened 2026-12-16 for the reference-matched pointing HOLD
WRIST_ULN = (-12.0, 15.0)      # ulnar deviation, deg (negative = radial); widened 2026-12-16 for the pointing HOLD
WRIST_EXT_DYN = (-15.0, 25.0)  # moving strokes only (dig / swing): comfortable dynamic wrist range
WRIST_ULN_DYN = (0.0, 30.0)
PRONATION = (-40.0, 70.0)      # forearm twist from the neutral (thumb-up / handshake) position; + = pronation (palm turns down)
FINGER_LIM = dict(mcp=(-20.0, 90.0), abd=(-20.0, 20.0), pip=(0.0, 110.0), dip=(-5.0, 80.0))
THUMB_LIM = dict(radial_abd=(5.0, 70.0), palmar_abd=(0.0, 75.0), opposition=(-10.0, 70.0), mcp=(-10.0, 60.0), ip=(-15.0, 80.0))
PEN_MAX = 0.002                # finger / tool penetration
GAP_MAX = 0.004                # contact fingers: gap to the tool surface

# ------------------------------------------------------------------ hand skeleton (hand-local, metres). Adult hand ~0.19 m long.
# mcp = metacarpal head (knuckle joint centre); lens = proximal, middle, distal phalanx (distal ends at the pad centre line);
# r = glove capsule radius per phalanx; splay = resting spread (deg, + = toward the thumb).
FINGERS = {
    "index":  dict(mcp=(0.030, 0.094, 0.000), lens=(0.0387, 0.0225, 0.0180), r=(0.0099, 0.0092, 0.0086), splay=4.0),
    "middle": dict(mcp=(0.010, 0.098, 0.000), lens=(0.0423, 0.0252, 0.0189), r=(0.0101, 0.0094, 0.0088), splay=0.0),
    "ring":   dict(mcp=(-0.010, 0.094, -0.001), lens=(0.0396, 0.0243, 0.0180), r=(0.0096, 0.0090, 0.0084), splay=-4.0),
    "pinky":  dict(mcp=(-0.029, 0.085, -0.002), lens=(0.0315, 0.0189, 0.0162), r=(0.0086, 0.0080, 0.0076), splay=-9.0),
}
THUMB = dict(cmc=(0.022, 0.026, 0.010), lens=(0.042, 0.029, 0.023),
             r=(0.0128, 0.0110, 0.0102))
PALM_Z = 0.0155        # palmar skin (glove) surface under the metacarpal heads
DORSAL_Z = -0.0125     # dorsal surface of the hand
CHAINS = ("thumb", "index", "middle", "ring", "pinky")
PFX = "ar_"

def bone_names():
    out = [PFX + "upperarm", PFX + "forearm", PFX + "forearm_twist", PFX + "hand"]
    for c in CHAINS:
        out += [f"{PFX}{c}_{i}" for i in (1, 2, 3)]
    return out + [PFX + "grip_R"]
PARENT = {PFX + "upperarm": None, PFX + "forearm": PFX + "upperarm", PFX + "forearm_twist": PFX + "forearm",
          PFX + "hand": PFX + "forearm_twist", PFX + "grip_R": PFX + "hand"}
for _c in CHAINS:
    PARENT[f"{PFX}{_c}_1"] = PFX + "hand"; PARENT[f"{PFX}{_c}_2"] = f"{PFX}{_c}_1"; PARENT[f"{PFX}{_c}_3"] = f"{PFX}{_c}_2"
DEFORM = [n for n in bone_names() if n != PFX + "grip_R"]

def Rx(a): return Matrix.Rotation(D(a), 3, 'X')
def Ry(a): return Matrix.Rotation(D(a), 3, 'Y')
def Rz(a): return Matrix.Rotation(D(a), 3, 'Z')
def frame(x, y, z): return Matrix(((x[0], y[0], z[0]), (x[1], y[1], z[1]), (x[2], y[2], z[2])))
def M4(R, t):
    m = R.to_4x4(); m.translation = Vector(t); return m

def thumb_meta_frame(rad, pal, opp):
    """Thumb metacarpal frame from CMC angles: radial abduction (in the palm plane, away from the index metacarpal), palmar
    abduction (out of the palm plane) and opposition (axial roll that turns the pad from facing ulnar toward the fingers)."""
    a, b = D(rad), D(pal)
    y = Vector((math.sin(a) * math.cos(b), math.cos(a) * math.cos(b), math.sin(b)))
    o = D(opp); zt = Vector((-1, 0, 0)) * math.cos(o) + Vector((0, 0.6, 0.8)) * math.sin(o)   # pad: ulnar -> toward the fingertips
    z = (zt - y * zt.dot(y)).normalized()
    return frame(y.cross(z), y, z)

# ------------------------------------------------------------------ hand forward kinematics (hand-local)
# A hand pose = {"index": [mcp, abd, pip, dip], ..., "thumb": [cmc_flex, cmc_abd, cmc_roll, mcp, ip],
#                "grip": [x, y, z, qw, qx, qy, qz] (socket in hand-local) , "type": ..., "diameter_mm": ...}
def hand_fk(hp):
    """-> {bone: (head Vector, R Matrix3, length)} hand-local, plus tips {chain: Vector}."""
    out = {PFX + "hand": (Vector((0, 0, 0)), Matrix.Identity(3), FINGERS["middle"]["mcp"][1])}
    tips = {}
    for nm, f in FINGERS.items():
        mcp, abd, pip, dip = hp[nm]
        R = Rz(-(f["splay"] + abd)) @ Rx(mcp); p = Vector(f["mcp"])
        for i, (ln, fl) in enumerate(zip(f["lens"], (None, pip, dip))):
            if fl is not None: R = R @ Rx(fl)
            out[f"{PFX}{nm}_{i + 1}"] = (p.copy(), R.copy(), ln); p = p + R @ Vector((0, ln, 0))
        tips[nm] = p
    ra, pa, op, tm, ti = hp["thumb"]
    R = thumb_meta_frame(ra, pa, op); p = Vector(THUMB["cmc"])
    for i, (ln, fl) in enumerate(zip(THUMB["lens"], (None, tm, ti))):
        if fl is not None: R = R @ Rx(fl)
        out[f"{PFX}thumb_{i + 1}"] = (p.copy(), R.copy(), ln); p = p + R @ Vector((0, ln, 0))
    tips["thumb"] = p
    g = hp.get("grip")
    if g:   # the socket bone points up the handle: bone (X, Y, Z) = grip frame (X, Z, -Y); see grip_frame_of()
        out[PFX + "grip_R"] = (Vector(g[:3]), Quaternion(g[3:7]).to_matrix() @ GRIP_BONE, 0.05)
    return out, tips

MESH_R = 1.08     # the voxel-merged glove surface sits ~8 % outside the capsule radii (knuckle swell + smoothing)
GRIP_BONE = Matrix.Rotation(math.pi / 2, 3, 'X')   # grip frame -> socket bone frame (bone Y = up the handle, bone Z = backward)
def grip_frame_of(M):
    """Grip frame (Blender: X back of hand, Y forward, Z up the handle) from the ar_grip_R bone matrix (4x4)."""
    return M @ GRIP_BONE.transposed().to_4x4()

def chain_radius(bone, mesh=False):
    c, i = bone[len(PFX):].rsplit("_", 1); i = int(i) - 1
    return (THUMB if c == "thumb" else FINGERS[c])["r"][i] * (MESH_R if mesh else 1.0)

# ------------------------------------------------------------------ arm IK and the viewmodel pose
def ik_arm(W, S=None, pole=None):
    """Analytic 2-bone IK. Returns (E, W_reached). The wrist is clamped into reach (never stretched)."""
    S = SHOULDER if S is None else S; pole = ELBOW_POLE if pole is None else pole
    a = W - S; d = a.length; a.normalize()
    dc = min(max(d, abs(L_UP - L_FORE) + 1e-4), L_UP + L_FORE - 1e-4); W2 = S + a * dc
    x = (L_UP ** 2 - L_FORE ** 2 + dc ** 2) / (2 * dc); h = math.sqrt(max(L_UP ** 2 - x * x, 0.0))
    n = pole - a * pole.dot(a); n.normalize()
    return S + a * x + n * h, W2

def arm_frames(S, E, W, pron):
    """Upper arm, forearm, twist frames. Forearm frame uses the hand convention in the neutral (thumb-up) position:
    Y = forearm axis, Z = palmar = medial side of the elbow hinge, X = Y x Z (thumb side). Twist = forearm rotated by -pron about Y."""
    u = (E - S).normalized(); f = (W - E).normalized()
    H = u.cross(f); H = H.normalized() if H.length > 1e-6 else Vector((1, 0, 0))   # lateral hinge axis
    Ru = frame(H, u, H.cross(u))
    Zf = -H; Rf = frame(f.cross(Zf), f, Zf)
    Rt = Rf @ Ry(-pron)
    return Ru, Rf, Rt

def wrist_rot(ext, uln):
    """Hand relative to the forearm twist frame: ulnar deviation about palmar Z, extension about the radial X axis."""
    return Rz(uln) @ Rx(-ext)

def arm_pose(vp, hp):
    """Full camera-space pose. vp = viewmodel pose dict(wrist=(x,y,z), pron, ext, uln). hp = hand pose.
    Returns {bone: Matrix4 armature (= camera) space}, info."""
    W = Vector(vp["wrist"]); E, W = ik_arm(W, pole=Vector(vp["pole"]).normalized() if "pole" in vp else None)
    Ru, Rf, Rt = arm_frames(SHOULDER, E, W, vp["pron"])
    Rh = Rt @ wrist_rot(vp["ext"], vp["uln"])
    mid = E.lerp(W, 0.5)
    mats = {PFX + "upperarm": M4(Ru, SHOULDER), PFX + "forearm": M4(Rf, E), PFX + "forearm_twist": M4(Rt, mid)}
    loc, _tips = hand_fk(hp)
    for n, (h, R, ln) in loc.items():
        mats[n] = M4(Rh @ R, W + Rh @ h)
    return mats, dict(S=SHOULDER.copy(), E=E, W=W, Rh=Rh, Rt=Rt, Rf=Rf, tips={k: W + Rh @ v for k, v in _tips.items()})

def bone_lengths():
    """Bone lengths for the armature (tail = head + Y * length)."""
    L = {PFX + "upperarm": L_UP, PFX + "forearm": L_FORE * 0.5, PFX + "forearm_twist": L_FORE * 0.5,
         PFX + "hand": FINGERS["middle"]["mcp"][1], PFX + "grip_R": 0.05}
    for nm, f in FINGERS.items():
        for i, ln in enumerate(f["lens"]): L[f"{PFX}{nm}_{i + 1}"] = ln
    for i, ln in enumerate(THUMB["lens"]): L[f"{PFX}thumb_{i + 1}"] = ln
    return L

# ------------------------------------------------------------------ measurements used by the solver and the checker
def decompose_wrist(Rt, Rh):
    """(extension, ulnar deviation) of hand frame Rh relative to twist frame Rt, degrees."""
    y = Rt.transposed() @ (Rh @ Vector((0, 1, 0)))
    return DEG(math.atan2(-y.z, math.hypot(y.x, y.y))), DEG(math.atan2(-y.x, y.y))

def pronation_of(S, E, W, Rh):
    """Forearm twist of the hand (deg): angle of the palm normal about the forearm axis from the hinge-neutral palm direction."""
    u = (E - S).normalized(); f = (W - E).normalized(); H = u.cross(f).normalized()
    z0 = -H; x0 = f.cross(z0)
    zh = Rh @ Vector((0, 0, 1)); zh = zh - f * zh.dot(f)
    # pronation rotates the palm from z0 toward -x0 (palm down when the thumb is up)
    return DEG(math.atan2(-zh.dot(x0), zh.dot(z0)))

# ------------------------------------------------------------------ projection (viewmodel camera)
def fit_fov(aspect, vfov=None):
    """Viewmodel vertical FOV for a viewport aspect: fixed vfov for aspect >= 16:9 (ultrawide adds only side space, the hand keeps
    its place relative to screen height); narrower screens keep the 16:9 horizontal FOV so the hand never leaves the right edge."""
    vfov = VM_FOV_V if vfov is None else vfov
    if aspect >= SAFE_ASPECT: return vfov
    th = math.tan(D(vfov) / 2) * SAFE_ASPECT
    return DEG(2 * math.atan(th / aspect))

def project(p, aspect, vfov=None):
    """Camera-space point -> NDC (x, y) and depth. depth <= 0 means behind the eye."""
    vf = fit_fov(aspect) if vfov is None else vfov
    t = math.tan(D(vf) / 2); depth = p.y
    if depth <= 1e-6: return None, depth
    return (p.x / depth / (t * aspect), p.z / depth / t), depth

# ------------------------------------------------------------------ hand pose solver (finger angles against a grip shape)
class Shape:
    """Signed distance to a grip: an infinite prism along axis a through c (hand-local) with a rounded-rectangle section.
    Section axes: e1 (dorsal, = grip X), e2 (forward, = grip Y). Cylinder = hx == hy == rc."""
    def __init__(self, c, a, e1, hx, hy, rc):
        self.c = Vector(c); self.a = Vector(a).normalized(); self.e1 = (Vector(e1) - self.a * Vector(e1).dot(self.a)).normalized()
        self.e2 = self.a.cross(self.e1); self.hx, self.hy, self.rc = hx, hy, rc
    def sd(self, p):
        q = p - self.c; x = abs(q.dot(self.e1)) - (self.hx - self.rc); y = abs(q.dot(self.e2)) - (self.hy - self.rc)
        return math.hypot(max(x, 0), max(y, 0)) + min(max(x, y), 0) - self.rc

def _seg_samples(loc, bone, ts=(0.0, 0.25, 0.5, 0.75, 1.0)):
    h, R, ln = loc[bone]; d = R @ Vector((0, 1, 0))
    return [(h + d * (ln * t), t) for t in ts]

def _coord_descent(x0, bounds, cost, step=12.0, tol=0.1):
    x = list(x0); best = cost(x)
    while step > tol:
        improved = False
        for i in range(len(x)):
            for s in (-1, 1):
                y = list(x); y[i] = min(max(y[i] + s * step, bounds[i][0]), bounds[i][1]); c = cost(y)
                if c < best - 1e-12: x, best, improved = y, c, True
        if not improved: step *= 0.5
    return x, best

def _caps_pen(p, r, loc, bones):
    """Penetration of a sphere (p, r) into the capsules of other bones (finger-finger contact; glove leather may squash a little)."""
    c = 0.0
    for b in bones:
        h, R, ln = loc[b]; d = R @ Vector((0, 1, 0)); t = max(0.0, min(ln, (p - h).dot(d)))
        dist = (p - (h + d * t)).length - (r + chain_radius(b)) * 0.85
        if dist < 0: c += dist * dist
    return c

MCP_PRIOR = dict(index=55.0, middle=62.0, ring=68.0, pinky=72.0)   # natural cascade in a power grip (pinky curls most)
def solve_finger(nm, hp, shape, contact=(1, 2, 3), tip_target=None, init=(55, 0, 70, 40), others=(), use_shape=True):
    lim = FINGER_LIM; bounds = [lim["mcp"], lim["abd"], lim["pip"], lim["dip"]]
    def cost(x):
        hp2 = dict(hp); hp2[nm] = x; loc, tips = hand_fk(hp2); c = 0.0
        c += ((x[0] - (MCP_PRIOR[nm] if tip_target is None else 40.0)) * 0.15) ** 2
        for i in (1, 2, 3):
            b = f"{PFX}{nm}_{i}"; r = chain_radius(b, mesh=True)
            for p, t in _seg_samples(loc, b):
                s = shape.sd(p) - r if use_shape else 1.0
                if s < 0: c += (s * 1e3) ** 2 * 60
                elif i in contact and t >= 0.25 and tip_target is None: c += ((s - 0.0006) * 1e3) ** 2 * (1.0 if i > 1 else 0.35)
                if others and (i > 1 or t >= 0.5): c += _caps_pen(p, r, loc, others) * 1e6 * 20
        if tip_target is not None: c += ((tips[nm] - Vector(tip_target)).length * 1e3) ** 2 * 4
        c += ((x[3] - 0.62 * x[2]) * 0.08) ** 2 + (x[1] * 0.3) ** 2      # natural DIP/PIP coupling, little sideways spread
        return c
    best = None
    for st in (init, (init[0] - 20, 0, init[2] + 10, init[3]), (init[0] + 15, 0, init[2] - 15, init[3])):
        x, c = _coord_descent([min(max(v, b[0]), b[1]) for v, b in zip(st, bounds)], bounds, cost)
        if best is None or c < best[1]: best = (x, c)
    return [round(v, 2) for v in best[0]], best[1]

def solve_thumb(hp, shape, target, contact_sd=True, init=(35, 45, 40, 25, 25), avoid=(), w_target=1.5):
    L = THUMB_LIM; bounds = [L["radial_abd"], L["palmar_abd"], L["opposition"], L["mcp"], L["ip"]]
    tgt = Vector(target)
    def cost(x):
        hp2 = dict(hp); hp2["thumb"] = x; loc, tips = hand_fk(hp2); c = 0.0
        for i in (1, 2, 3):
            b = f"{PFX}thumb_{i}"; r = chain_radius(b, mesh=True)
            for p, t in _seg_samples(loc, b):
                s = shape.sd(p) - r
                if s < 0: c += (s * 1e3) ** 2 * 60
                elif contact_sd and i >= 2 and t >= 0.5: c += ((s - 0.0008) * 1e3) ** 2 * 0.3
                c += _caps_pen(p, r, loc, avoid) * 1e6 * 30
        c += ((tips["thumb"] - tgt).length * 1e3) ** 2 * w_target
        return c
    best = None
    for st in (init, (25, 55, 50, 30, 30), (45, 35, 30, 15, 20), (30, 60, 60, 40, 40), (40, 30, 20, 10, 10)):
        x, c = _coord_descent([min(max(v, b[0]), b[1]) for v, b in zip(st, bounds)], bounds, cost)
        if best is None or c < best[1]: best = (x, c)
    return [round(v, 2) for v in best[0]], best[1]

RELAXED = {"index": [24, 2, 36, 20], "middle": [32, 0, 44, 25], "ring": [40, -1, 52, 28], "pinky": [48, -3, 58, 30],
           "thumb": [22, 14, 12, 14, 16]}   # natural cascade, thumb resting alongside the index
OPEN = {"index": [4, 2, 6, 4], "middle": [5, 0, 7, 4], "ring": [6, -1, 8, 5], "pinky": [8, -3, 10, 6], "thumb": [45, 25, 15, 4, 6]}
BIND = {"index": [12, 0, 16, 8], "middle": [14, 0, 18, 9], "ring": [16, 0, 20, 10], "pinky": [18, 0, 22, 11], "thumb": [36, 26, 20, 8, 10]}

GRIP_TILT = 16.0     # power grip: handle axis leans this much toward the fingertips on the thumb side (oblique palm crease)

def grip_frame_hand(c, a_tilt):
    """Socket frame in hand-local: Z up the handle (pinky end -> thumb end, tilted toward the fingers), X = dorsal (-Z hand),
    Y = forward (out of the front of the fist) = Z x X."""
    z = Vector((math.cos(D(a_tilt)), math.sin(D(a_tilt)), 0.0)); x = Vector((0, 0, -1)); y = z.cross(x)
    return frame(x, y, z), Vector(c)

def solve_power(diam_mm, tilt=GRIP_TILT):
    R = diam_mm / 2000.0; zc = PALM_Z + R + 0.0006
    best = None
    for yc in [0.061 + 0.003 * i for i in range(7)]:
        Rg, c = grip_frame_hand((0.0, yc, zc), tilt)
        shape = Shape(c, Rg.col[2], Rg.col[0], R, R, R)
        hp = {k: list(v) for k, v in RELAXED.items()}; tot = 0.0
        done = []
        for nm in ("middle", "ring", "index", "pinky"):
            x, c_ = solve_finger(nm, hp, shape, init=(60, 0, 85, 50), others=done); hp[nm] = x; tot += c_
            done += [f"{PFX}{nm}_{i}" for i in (1, 2, 3)]
        tot += sum(max(0, hp[n][0] - 82) ** 2 for n in FINGERS)
        if best is None or tot < best[0]: best = (tot, yc, hp, Rg, c, shape)
    tot, yc, hp, Rg, c, shape = best
    # thumb: wraps over the handle, pad resting across the back of the index / middle middle phalanx
    loc, _ = hand_fk(hp); h2, R2, l2 = loc[PFX + "index_2"]
    tgt = h2 + R2 @ Vector((0, l2 * 0.55, 0)) + (R2 @ Vector((0, 0, -1))) * (chain_radius(PFX + "index_2") + THUMB["r"][2] * 0.9)
    tgt += R2 @ Vector((0.006, 0, 0))
    avoid = [f"{PFX}index_{i}" for i in (1, 2, 3)] + [f"{PFX}middle_{i}" for i in (2, 3)]
    hp["thumb"], tc = solve_thumb(hp, shape, tgt, avoid=avoid)
    q = Rg.to_quaternion()
    hp["grip"] = [round(v, 5) for v in (*c, q.w, q.x, q.y, q.z)]
    hp["type"] = "power"; hp["diameter_mm"] = diam_mm; hp["cost"] = round(tot + tc, 3)
    return hp

# Standard pistol grip (Warden tools): rounded-rectangle section 42 mm across the palm x 34 mm front-back, corner radius 12 mm.
PISTOL_SECTION = (0.023, 0.027, 0.016)   # Warden pistol grip pill: 46 mm across the palm x 54 mm front-back
PISTOL_AIM_YAW = 9.6   # Warden pistol tools' aim yaw about the handle (TOOLS[...]['aim'][1]); the index target follows it
PISTOL_TRIGGER = (-0.008, 0.064, 0.050)    # index pad target in the grip frame (X dorsal, Y forward, Z up the handle)
def solve_pistol(tilt=GRIP_TILT):
    hx, hy, rc = PISTOL_SECTION; best = None
    for yc in [0.046 + 0.003 * i for i in range(12)]:
        zc = PALM_Z + hx + 0.0006
        Rg, c = grip_frame_hand((0.0, yc, zc), tilt)
        shape = Shape(c, Rg.col[2], Rg.col[0], hx, hy, rc)
        hp = {k: list(v) for k, v in RELAXED.items()}; tot = 0.0; done = []
        for nm in ("middle", "ring", "pinky"):
            x, c_ = solve_finger(nm, hp, shape, init=(60, 0, 85, 50), others=done); hp[nm] = x; tot += c_
            done += [f"{PFX}{nm}_{i}" for i in (1, 2, 3)]
        T = c + Rg @ (Rz(PISTOL_AIM_YAW) @ Vector(PISTOL_TRIGGER))   # pistol tools sit in the fist with their AIM yaw about the handle
        x, c_ = solve_finger("index", hp, shape, tip_target=T, init=(35, 0, 55, 25), others=done, use_shape=False); hp["index"] = x; tot += c_
        if best is None or tot < best[0]: best = (tot, yc, hp, Rg, c, shape)
    tot, yc, hp, Rg, c, shape = best
    # thumb along the left side of the grip, pointing forward and a little up
    tgt = c + Rg @ Vector((-(hx + THUMB["r"][2] + 0.002), 0.016, 0.030))
    hp["thumb"], tc = solve_thumb(hp, shape, tgt, avoid=[f"{PFX}index_{i}" for i in (1, 2, 3)])
    q = Rg.to_quaternion()
    hp["grip"] = [round(v, 5) for v in (*c, q.w, q.x, q.y, q.z)]
    hp["type"] = "pistol"; hp["diameter_mm"] = round(2000 * (hx + hy) / 2); hp["section_mm"] = [2000 * hx, 2000 * hy, 1000 * rc]
    hp["trigger"] = list(PISTOL_TRIGGER); hp["cost"] = round(tot + tc, 3)
    return hp

POSE_FILE = os.path.join(HERE, "fp_hand_poses.json")
def solve_library():
    lib = {}
    for d in (28, 32, 36, 40, 44): lib[f"power_cyl_{d}"] = solve_power(d)
    lib["pistol"] = solve_pistol()
    # empty-hand poses keep the power_cyl_36 socket (unused without a tool, but keeps grip_R continuous in blends)
    g = lib["power_cyl_36"]["grip"]
    for nm, src in (("relaxed", RELAXED), ("open", OPEN), ("bind", BIND)):
        lib[nm] = {k: list(v) for k, v in src.items()}; lib[nm]["grip"] = list(g); lib[nm]["type"] = nm
    with open(POSE_FILE, "w") as fh: json.dump(lib, fh, indent=1)
    return lib

def hand_library(resolve=False):
    if resolve or not os.path.exists(POSE_FILE): return solve_library()
    with open(POSE_FILE) as fh: return json.load(fh)

def blend_hand(a, b, t):
    out = {}
    for k in CHAINS: out[k] = [x + (y - x) * t for x, y in zip(a[k], b[k])]
    ga, gb = a["grip"], b["grip"]
    qa, qb = Quaternion(ga[3:7]), Quaternion(gb[3:7])
    out["grip"] = [*(Vector(ga[:3]).lerp(Vector(gb[:3]), t)), *qa.slerp(qb, t)]
    return out

# ------------------------------------------------------------------ canonical viewmodel poses (camera space)
# Chosen once with solve_viewmodel_pose() and frozen here. All one-handed tools use HOLD; the empty hand uses REST.
# HOLD came from solve_viewmodel_pose("hold", lib["pistol"], HOLD, dict(grip_ndc=(0.62, -0.62), depth=0.40, tool="reclaimer", cant=20, pron_fixed=-12))
# (meets the AIM rule for the Reclaimer and Grapple to 0.4 deg with their +10 deg yaw tweak about the handle)
# REST came from solve_viewmodel_pose("rest", lib["relaxed"], REST, dict(knuckle_ndc=(0.62, -0.58), depth=0.42, point=(-0.4, 1, 0.3), pron_fixed=35, wrist_max=-0.9))
HOLD = dict(wrist=(0.343, 0.4015, -0.1915), pron=-38.0, ext=9.0, uln=-10.0, pole=(0.819, -0.15, -0.574))
REST = dict(wrist=(0.3085, 0.3595, -0.2135), pron=35.0, ext=5.0, uln=-7.0)
# HOLD_CARRY: the second canonical hold, for swing tools held hatchet-style (Shovel; future axes, picks). One HOLD cannot serve both:
# with a natural wrist the HOLD fist that aims a barrel at the crosshair stands a long handle upright in the middle of the view.
# Picked once by search so the blade sits in the upper-right quarter, below the top edge, not over the centre.
HOLD_CARRY = dict(wrist=(0.3375, 0.3715, -0.1885), pron=-20.0, ext=10.0, uln=10.0)
def hold_for(tool):
    return HOLD_CARRY if TOOLS[tool].get("hold") == "carry" else HOLD

def _ndc_cost(p, target, aspect=SAFE_ASPECT):
    ndc, depth = project(p, aspect)
    if ndc is None: return 1e6
    return (ndc[0] - target[0]) ** 2 + (ndc[1] - target[1]) ** 2

def solve_viewmodel_pose(kind, hp, init, targets):
    """Pick a viewmodel pose (wrist point, pronation, wrist ext / ulnar) that meets screen-space targets.
    kind 'hold': grip_R at targets['grip_ndc'] (16:9), depth targets['depth'], tool forward (grip +Y) toward targets['aim_ndc'],
    handle (grip +Z) leaning targets['cant'] deg left of screen-up. kind 'rest': middle knuckle at targets['knuckle_ndc'], wrist below the
    bottom edge, fingers pointing forward. Wrist offsets stay inside WRIST_EXT / WRIST_ULN."""
    names = ("wx", "wy", "wz", "pron", "ext", "uln")
    bounds = [(-0.1, 0.4), (0.05, 0.5), (-0.5, -0.05), PRONATION, WRIST_EXT, WRIST_ULN]
    if "pron_fixed" in targets: bounds[3] = (targets["pron_fixed"], targets["pron_fixed"]); init = dict(init, pron=targets["pron_fixed"])
    def vp_of(x): return dict(wrist=(x[0], x[1], x[2]), pron=x[3], ext=x[4], uln=x[5])
    def cost(x):
        mats, info = arm_pose(vp_of(x), hp); c = 0.0
        if (info["W"] - Vector(x[:3])).length > 1e-4: c += 1e3
        G = grip_frame_of(mats[PFX + "grip_R"])
        if kind == "hold":
            g = G.translation; c += _ndc_cost(g, targets["grip_ndc"]) * 400 + ((g.y - targets["depth"]) * 100) ** 2
            c += best_aim_yaw(targets["tool"], mats[PFX + "grip_R"])[1] ** 2 * targets.get("aim_w", 2.0)
            up = G.to_3x3().col[2]; lean = DEG(math.atan2(-up.x, up.z)); c += (lean - targets.get("cant", 20)) ** 2 * 0.01
        else:
            k = mats[PFX + "middle_1"].translation; c += _ndc_cost(k, targets["knuckle_ndc"]) * 400
            ndcw, _ = project(info["W"], SAFE_ASPECT); c += max(0.0, (ndcw[1] if ndcw else -2) - targets.get("wrist_max", -1.08)) ** 2 * 200
            c += ((k.y - targets["depth"]) * 100) ** 2
            hand_y = info["Rh"].col[1]; c += DEG(hand_y.angle(Vector(targets["point"]).normalized())) ** 2 * 0.03
        c += ((x[3] - targets.get("pron", 25.0)) * 0.05) ** 2 + ((x[4] - 15) * 0.05) ** 2 + ((x[5] - 10) * 0.05) ** 2
        return c
    x0 = [*init["wrist"], init["pron"], init["ext"], init["uln"]]
    x, best = list(x0), cost(x0)
    for step in (0.02, 0.01, 0.005, 0.0025, 0.001):
        sc = [step, step, step, step * 500, step * 250, step * 250]
        improved = True
        while improved:
            improved = False
            for i in range(6):
                for sg in (-1, 1):
                    y = list(x); y[i] = min(max(y[i] + sg * sc[i], bounds[i][0]), bounds[i][1]); cy = cost(y)
                    if cy < best - 1e-12: x, best, improved = y, cy, True
    vp = vp_of([round(v, 4) for v in x])
    return vp, best

def grip_world(vp, hp):
    """Camera-space 4x4 of grip_R for a viewmodel pose + hand pose."""
    mats, info = arm_pose(vp, hp); return mats[PFX + "grip_R"], info

# ------------------------------------------------------------------ tools: grip node of each tool glb, in the tool root's space
# grip frame (Blender axes): origin = handle centre where the fist channel sits, +Z up the handle toward the thumb / index end,
# +Y forward (out of the front of the fist), +X out of the back of the hand. (glTF: +Y up the handle, -Z forward, +X back of hand.)
def _tool_grip(origin, z_axis, y_hint):
    z = Vector(z_axis).normalized(); y = Vector(y_hint); y = (y - z * y.dot(z)).normalized(); x = y.cross(z)
    return M4(frame(x, y, z), origin)

# shovel: canonical frame F maps (X right, Y concave side, Z toward the D-handle) into tool space (char_rig.shovel_frame).
_SHOVEL_U = Vector((0.0, 0.82, 0.57)).normalized(); _SHOVEL_G0 = Vector((0.0, -0.03, -0.035))
def shovel_canonical():
    r = Vector((1, 0, 0)); nc = Vector((0, -_SHOVEL_U.z, _SHOVEL_U.y)).normalized(); z = -_SHOVEL_U
    F = frame(r, nc, z).to_4x4(); F.translation = _SHOVEL_G0; return F

def _recl_axis(gy, gz):
    return Vector((0, 0.044, 0.128)), Vector((0, gy, gz))

_RAKE = (0.0, -math.sin(D(20)), math.cos(D(20)))     # Warden pistol grips: raked 20 deg, bottom forward (so the barrel meets the AIM rule)
TOOLS = {
    # hatchet-style (Matt's choice, 2026-12-16): fist on the canvas wrap, blade beyond the thumb, concave face toward the player.
    # grip Z = canonical -Z (toward the blade), grip Y = canonical -Y. Origin = wrap centre.
    "shovel": dict(file="gear_shovel.glb", pose="power_cyl_36", grip_type="power_cyl", grip_diameter_mm=38, hold="carry",
                   grip=lambda: shovel_canonical() @ _tool_grip((0, 0, -0.01), (0, 0, -1), (0, -1, 0)), aim=(-10.0, 0.0, 0.0)),
    # pointing tools: `muzzle` = (point, forward) in tool space; written into the glb as node `aim`
    "reclaimer": dict(file="gear_fp_reclaimer.glb", pose="pistol", grip_type="pistol", grip_diameter_mm=38,
                      grip=lambda: _tool_grip((0, 0.0033, -0.0531), _RAKE, (0, 1, 0)), trigger=(0.0, 0.037, -0.0305),
                      muzzle=((0.0, 0.148, 0.05), (0.0, 1.0, 0.0)), aim=(0.0, 9.6, 0.0)),   # compact Reclaimer (2026-12-17)
    "grapple": dict(file="gear_fp_grapple.glb", pose="pistol", grip_type="pistol", grip_diameter_mm=38,
                    grip=lambda: _tool_grip((0, -0.0049, -0.0531), _RAKE, (0, 1, 0)), trigger=(0.0, 0.027, -0.024),
                    muzzle=((0.0, 0.225, 0.056), (0.0, 1.0, 0.0)), aim=(0.0, 9.6, 0.0)),
}

# AIM rule (pointing tools): in HOLD the barrel ray passes through the screen's horizontal centre, AIM_UP of the screen height above
# the vertical centre, at AIM_DIST metres. With the fixed viewmodel vertical FOV this is the same point at every aspect >= 16:9.
AIM_DIST = 15.0
AIM_UP = 0.05
AIM_TOL_DEG = 8.0      # Matt's reference framing (2026-12-16) outranks exact convergence; HOLD meets it to ~7 deg
def aim_target():
    return Vector((0.0, AIM_DIST, AIM_DIST * (2 * AIM_UP) * math.tan(D(VM_FOV_V) / 2)))

def muzzle_world(tool, grip_R_world):
    T = TOOLS[tool]; R = tool_root_world(tool, grip_R_world); p, f = T["muzzle"]
    return R @ Vector(p), (R.to_3x3() @ Vector(f)).normalized()

def aim_error_deg(tool, grip_R_world):
    p, f = muzzle_world(tool, grip_R_world); return DEG(f.angle(aim_target() - p))

def best_aim_yaw(tool, grip_R_world):
    """Aim tweak about the handle axis (does not tilt the handle in the fist) that best meets the AIM rule: (yaw, error)."""
    T = TOOLS[tool]; keep = T.get("aim", (0, 0, 0)); best = None
    lo, hi = -10.0, 10.0
    for _ in range(40):
        m1, m2 = lo + (hi - lo) / 3, hi - (hi - lo) / 3
        T["aim"] = (keep[0], m1, keep[2]); e1 = aim_error_deg(tool, grip_R_world)
        T["aim"] = (keep[0], m2, keep[2]); e2 = aim_error_deg(tool, grip_R_world)
        if e1 < e2: hi = m2
        else: lo = m1
    y = round((lo + hi) / 2, 2); T["aim"] = (keep[0], y, keep[2]); e = aim_error_deg(tool, grip_R_world); T["aim"] = keep
    return y, e

def aim_matrix(aim):
    """Small aim tweak around the grip (deg: pitch about grip X, yaw about grip Z, roll about grip Y), each within +-10."""
    p, y, r = aim
    assert max(abs(p), abs(y), abs(r)) <= 10.0 + 1e-6, "aim tweak must stay within +-10 deg"
    return (Rx(p) @ Rz(y) @ Ry(r)).to_4x4()

def tool_root_world(tool, grip_R_world):
    """Where the tool root goes: tool.grip == hand.grip_R (with the tool's aim tweak around the grip)."""
    T = TOOLS[tool]; G = T["grip"]()
    return grip_frame_of(grip_R_world) @ aim_matrix(T.get("aim", (0, 0, 0))) @ G.inverted()

def _slide_to_trigger(t, g0):
    """Pistol tools: slide the grip origin along the handle so the tool's trigger sits at the standard trigger height."""
    G = g0(); tl = G.inverted() @ Vector(TOOLS[t]["trigger"]); return G @ Matrix.Translation((0, 0, tl.z - PISTOL_TRIGGER[2]))
for _t in ("reclaimer", "grapple"):
    TOOLS[_t]["grip"] = (lambda t=_t, g0=TOOLS[_t]["grip"]: (lambda: _slide_to_trigger(t, g0)))()

def grip_shape(hp):
    """Shape (hand-local) of the handle a hand pose was solved for."""
    g = hp["grip"]; c = Vector(g[:3]); Rg = Quaternion(g[3:7]).to_matrix()
    if hp.get("type") == "pistol":
        hx, hy, rc = PISTOL_SECTION; return Shape(c, Rg.col[2], Rg.col[0], hx, hy, rc)
    R = hp.get("diameter_mm", 36) / 2000.0; return Shape(c, Rg.col[2], Rg.col[0], R, R, R)

def pose_report(hp):
    """Per chain: max penetration into the handle (mm, from capsules) and mean contact gap (mm), tip position."""
    loc, tips = hand_fk(hp); sh = grip_shape(hp); rep = {}
    for c in CHAINS:
        pen = 0.0; gaps = []
        for i in (1, 2, 3):
            b = f"{PFX}{c}_{i}"; r = chain_radius(b)
            for p, t in _seg_samples(loc, b):
                s = sh.sd(p) - r; pen = max(pen, -s)
                if i >= 2 and t >= 0.5: gaps.append(s)
        rep[c] = (round(pen * 1000, 1), round(1000 * sum(gaps) / len(gaps), 1), round(1000 * min(gaps), 1))
    return rep
