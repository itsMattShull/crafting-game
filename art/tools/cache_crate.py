"""cache_salvage_crate variants a/b/c.  blender -b --factory-startup --python cache_crate.py -- a|b|c
a = ochre-painted steel tool chest (padlock hasp, pried), b = bleached-wood farm crate (rope handles, swivel bar), c = bone ration box (over-centre latches)."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cache_common import *

V = (sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else os.environ.get("CACHE_VARIANT", "a")).lower()
random.seed({"a": 11, "b": 22, "c": 33}[V])
c = Cache(f"salvage_crate_{V}", "salvage_crate"); k = c.k
S = lambda *a, **kw: slab(k, *a, **kw)
D = math.radians

def hinge_open(lid_deg=105, hold=1.0, jerk=True, pry_t=(0.0, 0.18, 0.36, 0.52, 1.1)):
    """Pry-open lid: bite, shudder, snap, swing, settle (seconds, radians about X, negative = up)."""
    a = -D(lid_deg)
    return [(0.0, 0.0), (0.16, -D(5)), (0.3, -D(4)), (0.42, -D(13)), (0.5, -D(11)), (0.9, a * 1.06), (1.15, a * 0.97), (1.3, a)]

if V == "a":
    # ------------------------------------------------------------------ tool chest
    W, Dp, H0, HL = 0.78, 0.38, 0.30, 0.115
    zb = 0.02; zt = zb + H0; hy = Dp / 2 + 0.005
    c.piece("body"); c.piece("lid", pivot=(0, hy, zt)); c.piece("hasp", pivot=(0, -Dp / 2 - 0.004, zt + 0.012), parent="lid")
    A = lambda p, *o: c.add(p, *o)
    A("body", tray(k, "chest_body", (W, Dp, H0), (0, 0, zb), "ochre", wall=0.026, floor=0.03, r=0.014))
    # lift-out tray resting on side ledges (empty)
    for sx in (-1, 1):
        A("body", S("ledge", (0.025, Dp - 0.06, 0.02), (sx * (W / 2 - 0.0375), 0, zt - 0.1), "steel_worn", r=0.004))
    A("body", tray(k, "chest_tray", (W - 0.1, Dp - 0.07, 0.05), (0, 0, zt - 0.09), "steel_worn", wall=0.014, floor=0.012, r=0.006))
    A("body", S("tray_div", (0.012, Dp - 0.1, 0.04), (0.05, 0, zt - 0.075), "steel_worn", r=0.003))
    # feet, corner caps, front straps
    for sx in (-1, 1):
        for sy in (-1, 1):
            A("body", S("foot", (0.06, 0.05, 0.022), (sx * (W / 2 - 0.05), sy * (Dp / 2 - 0.04), 0.011), "charcoal", r=0.006))
            A("body", S("ccap", (0.05, 0.05, 0.07), (sx * (W / 2 - 0.0225), sy * (Dp / 2 - 0.0225), zb + 0.04), "steel_worn", r=0.008))
    for sx in (-1, 1):
        A("body", S("strap", (0.045, 0.012, H0 - 0.02), (sx * 0.26, -Dp / 2 - 0.002, zb + H0 / 2), "steel_worn", r=0.004))
        # end handle bracket + bar
        A("body", S("hb", (0.016, 0.07, 0.03), (sx * (W / 2 + 0.006), 0, zb + 0.2), "steel_worn", r=0.004))
        A("body", tube(k, "hbar", [(sx * (W / 2 + 0.012), -0.06, zb + 0.2), (sx * (W / 2 + 0.05), -0.05, zb + 0.2), (sx * (W / 2 + 0.05), 0.05, zb + 0.2), (sx * (W / 2 + 0.012), 0.06, zb + 0.2)], 0.009, "charcoal", 6))
    # staple + hanging padlock (rusty)
    A("body", S("staple_plate", (0.07, 0.01, 0.07), (0, -Dp / 2 - 0.003, zt - 0.03), "steel_worn", r=0.003))
    A("body", torus_arc(k, "staple", 0.016, 0.0065, (0, -Dp / 2 - 0.012, zt - 0.03), "steel_rust", a0=0, a1=2 * math.pi, seg=10, sides=5, rot=(math.pi / 2, 0, 0)))
    # padlock hanging from the staple: shackle through ring, body below
    A("body", torus_arc(k, "shackle", 0.017, 0.006, (0, -Dp / 2 - 0.012, zt - 0.052), "steel_worn", a0=0, a1=math.pi, seg=8, sides=5, rot=(math.pi / 2, 0, 0)))
    A("body", S("padlock", (0.05, 0.026, 0.056), (0, -Dp / 2 - 0.012, zt - 0.086), "brass", r=0.007))
    A("body", S("padlock_slot", (0.012, 0.004, 0.018), (0, -Dp / 2 - 0.026, zt - 0.094), "charcoal", r=0.001))
    # interior dust drift + a few spilled grains
    A("body", ico(k, "dust", 0.14, (-0.18, 0.07, zb + 0.031), "sand", scale=(1.0, 0.7, 0.05), subdiv=1, rough=0.02, seed=2))
    # ---- lid: domed shell, ribs, rim lip, hinge barrels, carry handle
    prof = [(-Dp / 2, 0.0), (-Dp / 2, 0.035), (-0.155, 0.083), (-0.085, 0.108), (0, 0.115), (0.085, 0.108), (0.155, 0.083), (Dp / 2, 0.035), (Dp / 2, 0.0)]
    A("lid", arc_profile(k, "lid_dome", prof, W, "ochre", (0, 0, zt), rot=(0, 0, math.pi / 2), r=0.012))
    for sx in (-1, 1):
        rib = [(x, z + (0.006 if 0.0 < z else 0.0)) for x, z in prof[1:-1]]
        pr2 = [(-Dp / 2 - 0.004, 0.0)] + [(x * 1.02, z * 1.0 + 0.006) for x, z in prof[1:-1]] + [(Dp / 2 + 0.004, 0.0)]
        A("lid", arc_profile(k, "lid_rib", pr2, 0.045, "steel_worn", (sx * 0.26, 0, zt), rot=(0, 0, math.pi / 2), r=0.004, smooth=0, seg=1))
    A("lid", S("lip_f", (W - 0.06, 0.016, 0.026), (0, -Dp / 2 + 0.03, zt + 0.012), "steel_worn", r=0.004))
    A("lid", S("lip_b", (W - 0.06, 0.016, 0.026), (0, Dp / 2 - 0.03, zt + 0.012), "steel_worn", r=0.004))
    for sx in (-1, 1): A("lid", S("lip_s", (0.016, Dp - 0.06, 0.026), (sx * (W / 2 - 0.03), 0, zt + 0.012), "steel_worn", r=0.004))
    for sx in (-1, 0, 1):
        A("lid", cylx(k, "hbarrel", 0.014, 0.1, (sx * 0.28, hy, zt + 0.006), "charcoal", 'X', 10))
    # carry handle on top (bar + posts)
    for sx in (-1, 1): A("lid", S("hpost", (0.022, 0.03, 0.03), (sx * 0.1, 0, zt + 0.118 + 0.01), "steel_worn", r=0.006))
    A("lid", tube(k, "handle", [(-0.1, 0.0, zt + 0.145), (-0.1, 0.0, zt + 0.165), (0.1, 0.0, zt + 0.165), (0.1, 0.0, zt + 0.145)], 0.0105, "charcoal", 6))
    # ---- hasp strap hanging from the lid front, with slot over the staple
    A("hasp", S("hasp_strap", (0.05, 0.007, 0.115), (0, -Dp / 2 - 0.012, zt - 0.045), "steel_rust", r=0.003))
    A("hasp", S("hasp_tab", (0.07, 0.01, 0.025), (0, -Dp / 2 - 0.006, zt + 0.0), "steel_worn", r=0.004))
    # ---- clips
    lid_keys = hinge_open(108)
    c.key("open", "lid", "rot_x", lid_keys)
    c.key("open", "hasp", "rot_x", [(t, -v + (D(8) * math.sin(t * 9) * max(0, t - 0.5) * math.exp(-(t - 0.5) * 2.5) if t > 0.5 else 0.0)) for t, v in lid_keys[:-2]] + [(1.15, -lid_keys[-2][1] + D(2)), (1.3, -lid_keys[-1][1])])
    c.key("open", "lid", "rot_z", [(0.0, 0.0), (0.16, D(0.7)), (0.3, D(-0.4)), (0.42, D(1.2)), (0.9, 0.0), (1.3, 0.0)])
    c.interact = (0, -Dp / 2 - 0.05, zt - 0.04)
    c.extras = {"variant": "a", "style": "ochre-painted tool chest"}
    c.cam.update(az=-36, el=20)

elif V == "b":
    # ------------------------------------------------------------------ bleached-wood farm crate
    W, Dp, H0 = 0.86, 0.52, 0.40
    zb = 0.04; zt = zb + H0; hy = Dp / 2
    c.piece("body"); c.piece("lid", pivot=(0, hy + 0.004, zt)); c.piece("latch", pivot=(0, -Dp / 2 - 0.022, zt - 0.045))
    A = lambda p, *o: c.add(p, *o)
    # skids + floor + corner posts + slat walls (slats warp slightly and leave gaps)
    A("body", S("floor", (W - 0.04, Dp - 0.04, 0.025), (0, 0, zb + 0.0125), "wood", r=0.004))
    for sx in (-1, 1):
        A("body", S("skid", (0.06, Dp + 0.02, 0.04), (sx * (W / 2 - 0.12), 0, 0.02), "wood", r=0.006, rot=(0, 0, D(rnd(-0.6, 0.6)))))
    for sx in (-1, 1):
        for sy in (-1, 1):
            A("body", S("post", (0.055, 0.055, H0 + 0.01), (sx * (W / 2 - 0.0275), sy * (Dp / 2 - 0.0275), zb + H0 / 2), "wood", r=0.007))
    nsl = 4; sh = (H0 - 0.02) / nsl
    for i in range(nsl):
        z = zb + 0.02 + sh * (i + 0.5)
        for sy in (-1, 1):
            A("body", S("slat_f", (W - 0.11, 0.02, sh - 0.012), (rnd(-0.004, 0.004), sy * (Dp / 2 - 0.008), z + rnd(-0.003, 0.003)), "wood", r=0.004, rot=(0, D(rnd(-0.5, 0.5)), 0)))
        for sx in (-1, 1):
            A("body", S("slat_s", (0.02, Dp - 0.11, sh - 0.012), (sx * (W / 2 - 0.008), rnd(-0.004, 0.004), z + rnd(-0.003, 0.003)), "wood", r=0.004, rot=(0, 0, D(rnd(-0.5, 0.5)))))
    # rope handles: eyelet holes at the end slats, rope loop hanging (droops under its own weight)
    for sx in (-1, 1):
        A("body", S("hand_slot", (0.026, 0.12, 0.034), (sx * (W / 2 + 0.002), 0, zt - 0.075), "charcoal", r=0.004))
        A("body", tube(k, "rope", [(sx * (W / 2 + 0.012), -0.06, zt - 0.075), (sx * (W / 2 + 0.05), -0.04, zt - 0.1), (sx * (W / 2 + 0.06), 0.0, zt - 0.125), (sx * (W / 2 + 0.05), 0.04, zt - 0.1), (sx * (W / 2 + 0.012), 0.06, zt - 0.075)], 0.011, "rope", 6))
    # iron strap + nails on the front, burlap lining and spilled chaff inside
    for sx in (-1, 1):
        A("body", S("strap", (0.03, 0.006, H0 - 0.04), (sx * 0.3, -Dp / 2 - 0.006, zb + H0 / 2), "steel_rust", r=0.002))
    A("body", S("lining", (W - 0.1, Dp - 0.1, 0.012), (0, 0.0, zb + 0.031), "canvas", r=0.004))
    A("body", ico(k, "lining_fold", 0.12, (0.12, 0.08, zb + 0.04), "canvas", scale=(1.5, 0.8, 0.12), subdiv=1, rough=0.03, seed=3))
    A("body", S("hasp_plate", (0.05, 0.008, 0.07), (0, -Dp / 2 - 0.005, zt - 0.05), "steel_rust", r=0.003))
    # lid: planks on two cleats, hinge straps
    nl = 5; lw = (Dp + 0.02) / nl
    for i in range(nl):
        y = -Dp / 2 - 0.01 + lw * (i + 0.5)
        A("lid", S("lid_plank", (W + 0.02, lw - 0.012, 0.024), (rnd(-0.005, 0.005), y, zt + 0.012), "wood", r=0.004, rot=(0, D(rnd(-0.4, 0.4)), 0)))
    for sx in (-1, 1):
        A("lid", S("cleat", (0.06, Dp - 0.06, 0.022), (sx * (W / 2 - 0.1), 0, zt - 0.011), "wood", r=0.004))
        A("lid", S("hinge_strap", (0.05, 0.16, 0.007), (sx * 0.28, hy - 0.06, zt + 0.027), "steel_rust", r=0.002))
        A("lid", cylx(k, "hinge_pin", 0.011, 0.06, (sx * 0.28, hy + 0.004, zt + 0.02), "steel_rust", 'X', 8))
    A("lid", S("lid_block", (0.07, 0.03, 0.03), (0, -Dp / 2 - 0.0, zt - 0.03), "wood", r=0.005))
    # swivel latch bar: pinned on a block on the body front, hooks the lid block
    A("body", S("latch_block", (0.05, 0.028, 0.05), (0, -Dp / 2 - 0.012, zt - 0.045), "wood", r=0.005))
    A("latch", S("latch_bar", (0.2, 0.012, 0.034), (0, -Dp / 2 - 0.033, zt - 0.045), "wood", r=0.005))
    A("latch", cylx(k, "latch_nail", 0.008, 0.02, (0, -Dp / 2 - 0.04, zt - 0.045), "steel_rust", 'Y', 8))
    lk = hinge_open(100)
    c.key("open", "lid", "rot_x", lk)
    c.key("open", "lid", "rot_z", [(0.0, 0.0), (0.16, D(0.9)), (0.3, D(-0.5)), (0.42, D(1.4)), (0.9, 0.0), (1.3, 0.0)])
    c.key("open", "latch", "rot_y", [(0.0, 0.0), (0.18, D(-14)), (0.36, D(-62)), (0.55, D(-84)), (1.3, D(-84))])
    c.interact = (0, -Dp / 2 - 0.06, zt - 0.06)
    c.extras = {"variant": "b", "style": "bleached wood farm crate"}
    c.cam.update(az=-36, el=20)

else:
    # ------------------------------------------------------------------ bone ration box
    W, Dp, H0 = 0.62, 0.34, 0.27
    zb = 0.016; zt = zb + H0; hy = Dp / 2
    c.piece("body"); c.piece("lid", pivot=(0, hy + 0.01, zt)); c.piece("latch_l", pivot=(-0.16, -Dp / 2 - 0.015, zt - 0.03)); c.piece("latch_r", pivot=(0.16, -Dp / 2 - 0.015, zt - 0.03))
    A = lambda p, *o: c.add(p, *o)
    A("body", tray(k, "box_body", (W, Dp, H0), (0, 0, zb), "bone", wall=0.02, floor=0.025, r=0.016))
    for sx in (-1, 1):
        A("body", S("skid", (0.05, Dp + 0.02, 0.016), (sx * (W / 2 - 0.1), 0, 0.008), "charcoal", r=0.004))
        # stamped ribs on the end walls
        for z in (0.07, 0.16):
            A("body", S("rib", (0.008, Dp - 0.12, 0.016), (sx * (W / 2 + 0.002), 0, zb + z), "bone", r=0.003))
        A("body", tube(k, "ehandle", [(sx * (W / 2 + 0.006), -0.05, zb + 0.2), (sx * (W / 2 + 0.036), -0.04, zb + 0.2), (sx * (W / 2 + 0.036), 0.04, zb + 0.2), (sx * (W / 2 + 0.006), 0.05, zb + 0.2)], 0.008, "charcoal", 6))
        A("body", S("ehb", (0.012, 0.05, 0.026), (sx * (W / 2 + 0.002), 0, zb + 0.2), "charcoal", r=0.003))
    # ochre stripe + stencil blocks on the front (painted, chipped)
    A("body", S("stripe", (W - 0.04, 0.004, 0.034), (0, -Dp / 2 - 0.0005, zb + 0.07), "ochre", r=0.001))
    for i, (xx, ww) in enumerate(((-0.2, 0.05), (-0.12, 0.03), (-0.06, 0.06), (0.04, 0.03), (0.09, 0.07), (0.18, 0.035))):
        A("body", S("stencil", (ww, 0.003, 0.03), (xx, -Dp / 2 - 0.0005, zb + 0.15), "charcoal", r=0.0008))
    for sx in (-1, 1):
        A("body", S("keeper", (0.04, 0.012, 0.03), (sx * 0.16, -Dp / 2 - 0.006, zt - 0.03), "steel_worn", r=0.003))
    # foam insert with two empty pockets
    A("body", tray(k, "foam_a", (0.25, 0.26, 0.11), (-0.14, 0, zb + 0.025), "foam", wall=0.02, floor=0.0, r=0.004, seg=1))
    A("body", tray(k, "foam_b", (0.25, 0.26, 0.11), (0.14, 0, zb + 0.025), "foam", wall=0.02, floor=0.0, r=0.004, seg=1))
    # lid
    A("lid", slab(k, "lid_top", (W + 0.012, Dp + 0.012, 0.03), (0, 0, zt + 0.015), "bone", r=0.014))
    for sy in (-1, 1): A("lid", S("lid_rim_f", (W - 0.05, 0.014, 0.016), (0, sy * (Dp / 2 - 0.03), zt - 0.003), "rubber", r=0.004))
    for sx in (-1, 1): A("lid", S("lid_rim_s", (0.014, Dp - 0.05, 0.016), (sx * (W / 2 - 0.03), 0, zt - 0.003), "rubber", r=0.004))
    for sx in (-1, 0, 1): A("lid", S("lid_rib", (0.02, Dp - 0.08, 0.012), (sx * 0.2, 0, zt + 0.034), "bone", r=0.004))
    A("lid", S("lid_stripe", (W - 0.04, 0.034, 0.003), (0, 0, zt + 0.0305), "ochre", r=0.001)) if False else None
    for sx in (-1, 1):
        A("lid", S("lhandle_post", (0.02, 0.026, 0.026), (sx * 0.09, 0, zt + 0.042), "charcoal", r=0.005))
    A("lid", tube(k, "lhandle", [(-0.09, 0, zt + 0.06), (-0.09, 0, zt + 0.078), (0.09, 0, zt + 0.078), (0.09, 0, zt + 0.06)], 0.009, "charcoal", 6))
    for sx in (-1, 1): A("lid", cylx(k, "hbarrel", 0.012, 0.07, (sx * 0.2, hy + 0.01, zt + 0.006), "charcoal", 'X', 10))
    for sx in (-1, 1): A("lid", S("lhinge_leaf", (0.07, 0.04, 0.008), (sx * 0.2, hy - 0.01, zt + 0.032), "charcoal", r=0.002))
    for sx in (-1, 1):
        # over-centre latch lever + loop; the lever flips outward (rot about X) before the lid goes
        nm = "latch_l" if sx < 0 else "latch_r"
        A(nm, S("lever", (0.045, 0.012, 0.075), (sx * 0.16, -Dp / 2 - 0.017, zt - 0.06), "charcoal", r=0.004))
        A(nm, S("lever_pin", (0.03, 0.008, 0.016), (sx * 0.16, -Dp / 2 - 0.012, zt - 0.03), "steel_worn", r=0.003))
    lk = [(0.0, 0.0), (0.12, D(-3)), (0.45, D(-4)), (0.62, D(-14)), (0.95, D(-118)), (1.12, D(-111)), (1.3, D(-114))]
    c.key("open", "lid", "rot_x", lk)
    for nm, dl in (("latch_l", 0.0), ("latch_r", 0.08)):
        c.key("open", nm, "rot_x", [(0.0, 0.0), (0.1 + dl, 0.0), (0.4 + dl, D(115)), (1.3, D(115))])
    c.interact = (0, -Dp / 2 - 0.06, zt - 0.05)
    c.extras = {"variant": "c", "style": "bone-painted ration box"}
    c.cam.update(az=-36, el=20)

# ---- finish
stats = c.finish(atlas=(512 if FAST else 1024), samples=(8 if FAST else 24))
c.add_static_pose("pose_closed", {"open": 0.0}); c.add_static_pose("pose_open", {"open": c.clip_len("open")})
path, size = c.export()
outs = [] if os.environ.get('CACHE_EXPORT_ONLY') else standard_outputs(c, mp4=(V == "a" or not FAST))
print("CACHE_DONE", c.cid, {"tris": stats["_total"], "bytes": size, "pieces": {k_: v for k_, v in stats.items() if k_ != "_total"}}, outs)
