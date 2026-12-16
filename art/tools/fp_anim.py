"""Viewmodel animations, all driven the same way: camera-space wrist targets + forearm twist + wrist offsets (inside the limits),
solved with the arm IK every frame; fingers blend between library poses. Nothing here positions the arm from a tool.
Each clip is a list of frames; a frame = (viewmodel pose dict, hand pose dict)."""
import math
from mathutils import Vector
import fp_viewmodel as V

FPS = 30

def _ease(u): return u * u * (3 - 2 * u)

def _vp_add(vp, dW=(0, 0, 0), dpron=0.0, dext=0.0, duln=0.0, dynamic=False):
    W = Vector(vp["wrist"]) + Vector(dW); E_, U_ = (V.WRIST_EXT_DYN, V.WRIST_ULN_DYN) if dynamic else (V.WRIST_EXT, V.WRIST_ULN)
    ext = min(max(vp["ext"] + dext, E_[0]), E_[1]); uln = min(max(vp["uln"] + duln, U_[0]), U_[1])
    out = dict(wrist=tuple(W), pron=vp["pron"] + dpron, ext=ext, uln=uln)
    if "pole" in vp: out["pole"] = tuple(vp["pole"])
    return out

def _vp_lerp(a, b, t):
    W = Vector(a["wrist"]).lerp(Vector(b["wrist"]), t)
    out = dict(wrist=tuple(W), pron=a["pron"] + (b["pron"] - a["pron"]) * t, ext=a["ext"] + (b["ext"] - a["ext"]) * t, uln=a["uln"] + (b["uln"] - a["uln"]) * t)
    if "pole" in a or "pole" in b:   # elbow pole blends too (the pointing HOLD opens the elbow out to the right)
        pa = Vector(a.get("pole", V.ELBOW_POLE)).normalized(); pb = Vector(b.get("pole", V.ELBOW_POLE)).normalized()
        out["pole"] = tuple(pa.lerp(pb, t).normalized())
    return out

def idle(vp, hp, secs=4.0, amp=1.0):
    """Breathing sway, 0.25 Hz: the hand rises / settles a few millimetres, tiny forearm roll. Loops."""
    out = []
    for i in range(int(secs * FPS) + 1):
        t = i / FPS; s = math.sin(2 * math.pi * 0.25 * t); c = math.sin(2 * math.pi * 0.25 * t + 1.1)
        out.append((_vp_add(vp, (0.0012 * c * amp, 0.0015 * s * amp, 0.0035 * s * amp), dpron=1.2 * c * amp, dext=0.8 * s * amp), hp))
    return out

def static(vp, hp):
    return [(vp, hp)]

# Equip: rest -> the hand drops out of frame to the holster, closes on the grip (tool attaches at ATTACH_T), rises into HOLD.
ATTACH_T = 0.36
def equip(rest_vp, rest_hp, hold_vp, grip_hp, open_hp, secs=0.95):
    low = _vp_add(hold_vp, (0.04, -0.06, -0.20), dpron=10.0)         # below the bottom edge, hand by the hip / holster
    out = []
    for i in range(int(secs * FPS) + 1):
        t = i / FPS
        if t <= ATTACH_T:                       # drop out of view, fingers open to reach
            u = _ease(t / ATTACH_T); vp = _vp_lerp(rest_vp, low, u); hp = V.blend_hand(rest_hp, open_hp, min(1.0, u * 1.3))
        elif t <= ATTACH_T + 0.12:              # fingers close after the grip is in the palm (still off-screen)
            u = _ease((t - ATTACH_T) / 0.12); vp = low; hp = V.blend_hand(open_hp, grip_hp, u)
        else:                                   # rise into HOLD with a small settle
            u = min(1.0, (t - ATTACH_T - 0.12) / (secs - ATTACH_T - 0.12)); e = _ease(u)
            over = math.sin(u * math.pi) * 0.012
            vp = _vp_lerp(low, hold_vp, e); vp = _vp_add(vp, (0, over * 0.5, over)); hp = grip_hp
        out.append((vp, hp))
    return out

# Shovel dig loop (3.0 s): camera-space wrist offsets from HOLD (m), forearm twist (deg), wrist ext / ulnar deltas (clamped into limits).
DIG_KEYS = [  # t, dW, dpron, dext, duln   (a chop-and-scoop stroke; the wrist uses the dynamic range only while moving)
    (0.00, (0.000, 0.000, 0.000), 0.0, 0.0, 0.0),
    (0.45, (0.015, -0.040, 0.050), 8.0, 10.0, -15.0),    # wind-up: hand rises and draws back, wrist cocks (radial), blade tips back
    (0.85, (-0.010, 0.060, -0.170), 0.0, -25.0, 15.0),  # plunge: drive forward and down, wrist snaps ulnar, blade bites into the ground
    (1.15, (-0.012, 0.065, -0.190), -2.0, -25.0, 15.0),  # bite
    (1.75, (0.000, 0.020, -0.110), -16.0, -10.0, 8.0),   # lever + scoop: pull back, roll the blade face up
    (2.25, (0.055, 0.030, -0.030), 14.0, 0.0, 0.0),      # toss: flick out to the right
    (2.65, (0.010, 0.000, 0.004), -2.0, 0.0, 0.0),       # settle
    (3.00, (0.000, 0.000, 0.000), 0.0, 0.0, 0.0)]
DIG_SECS = 3.0

def _cr(p0, p1, p2, p3, u):
    return 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3)

def dig_params(t):
    K = DIG_KEYS; n = len(K); t = t % DIG_SECS
    i = max(j for j in range(n - 1) if K[j][0] <= t); u = (t - K[i][0]) / (K[i + 1][0] - K[i][0])
    vec = lambda k: [*k[1], k[2], k[3], k[4]]
    # cyclic neighbours (the loop is seamless)
    p0 = vec(K[i - 1] if i > 0 else K[n - 2]); p1 = vec(K[i]); p2 = vec(K[i + 1]); p3 = vec(K[i + 2] if i + 2 < n else K[1])
    return [_cr(a, b, c, d, u) for a, b, c, d in zip(p0, p1, p2, p3)]

def dig(hold_vp, grip_hp, loops=1):
    out = []
    for i in range(int(DIG_SECS * loops * FPS) + 1):
        p = dig_params(i / FPS); out.append((_vp_add(hold_vp, p[:3], p[3], p[4], p[5], dynamic=True), grip_hp))
    return out

def reach(rest_vp, open_hp):
    return [(_vp_add(rest_vp, (-0.03, 0.06, 0.07), dpron=-10.0), open_hp)]

# Old clip names -> new clips (gear_fp_arm.glb). Old names are not exported again.
CLIP_MAP = {"arm_rest": "arm_rest", "arm_relaxed": "arm_rest", "arm_rest_pov": "arm_rest", "arm_reach": "arm_reach",
            "arm_grip_reclaimer": "arm_hold_reclaimer", "arm_grip_grapple": "arm_hold_grapple", "arm_grip_shovel": "arm_hold_shovel",
            "arm_dig_shovel": "arm_dig_shovel", "arm_take_shovel": "arm_equip_shovel"}

def all_clips(lib):
    R, H = V.REST, V.HOLD
    clips = {
        "arm_rest": idle(R, lib["relaxed"]),
        "arm_reach": reach(R, lib["open"]),
        "arm_hold_shovel": idle(V.hold_for("shovel"), lib[V.TOOLS["shovel"]["pose"]], amp=0.6),
        "arm_hold_reclaimer": idle(H, lib[V.TOOLS["reclaimer"]["pose"]], amp=0.6),
        "arm_hold_grapple": idle(H, lib[V.TOOLS["grapple"]["pose"]], amp=0.6),
        "arm_equip_shovel": equip(R, lib["relaxed"], V.hold_for("shovel"), lib[V.TOOLS["shovel"]["pose"]], lib["open"]),
        "arm_equip_pistol": equip(R, lib["relaxed"], H, lib["pistol"], lib["open"]),
        "arm_dig_shovel": dig(V.hold_for("shovel"), lib[V.TOOLS["shovel"]["pose"]]),
    }
    return clips
