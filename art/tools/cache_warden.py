"""cache_warden_cache: the rare one. Ochre-marked steel drop box with the Warden's mark (ring + sprout), paper note slot, brass keyed lock, hanging tag.
Open clip: bolt slides back, hasp swings clear and hangs, lid lifts. blender -b --factory-startup --python cache_warden.py"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cache_common import *

random.seed(77)
c = Cache("warden_cache", "warden_cache"); k = c.k
S = lambda *a, **kw: slab(k, *a, **kw)
D = math.radians
A = lambda p, *o: c.add(p, *o)
W, Dp, H0 = 0.70, 0.44, 0.44
zb = 0.055; zt = zb + H0; hy = Dp / 2; fy = -Dp / 2
c.piece("body"); c.piece("lid", pivot=(0, hy + 0.012, zt)); c.piece("hasp", pivot=(0, fy - 0.008, zt + 0.012), parent="lid")
c.piece("bolt", pivot=(0.0, fy - 0.03, zt - 0.03)); c.piece("note", pivot=(-0.19, fy - 0.034, zt + 0.092), parent="lid")
# ---- plinth + hollow body
A("body", S("plinth", (W + 0.05, Dp + 0.05, 0.05), (0, 0, 0.025), "charcoal", r=0.012))
for sx in (-1, 1):
    for sy in (-1, 1):
        A("body", S("anchor", (0.05, 0.05, 0.012), (sx * (W / 2 + 0.01), sy * (Dp / 2 + 0.01), 0.056), "steel_worn", r=0.004))
A("body", tray(k, "box", (W, Dp, H0), (0, 0, zb), "slate", wall=0.028, floor=0.03, r=0.018, seg=2))
A("body", S("lining", (W - 0.09, Dp - 0.09, 0.012), (0, 0, zb + 0.036), "canvas", r=0.003))
for sx in (-1, 1): A("body", S("rail", (0.014, Dp - 0.1, 0.03), (sx * 0.12, 0, zb + 0.06), "steel_worn", r=0.003))
A("body", ico(k, "dust", 0.16, (0.18, 0.06, zb + 0.045), "sand", scale=(1.0, 0.7, 0.06), subdiv=1, rough=0.02, seed=6))
A("body", S("ledge_f", (W - 0.07, 0.02, 0.016), (0, fy + 0.032, zt - 0.04), "steel_worn", r=0.003))
# corner guards (heavy angle strips) with rivets
for sx in (-1, 1):
    for sy in (-1, 1):
        A("body", S("guard", (0.056, 0.056, H0 + 0.004), (sx * (W / 2 - 0.0255), sy * (Dp / 2 - 0.0255), zb + H0 / 2), "steel_worn", r=0.009))
        if sy < 0:
            for zz in (0.07, 0.2, 0.33):
                A("body", cylx(k, "rivet", 0.0085, 0.012, (sx * (W / 2 - 0.0255), fy - 0.004, zb + zz), "charcoal", 'Y', 6))
# ochre marking band (front + both ends), painted over the slate
A("body", S("band_f", (W - 0.115, 0.005, 0.07), (0, fy - 0.0015, zb + 0.105), "ochre", r=0.0012))
for sx in (-1, 1):
    A("body", S("band_s", (0.005, Dp - 0.115, 0.07), (sx * (W / 2 + 0.0015), 0, zb + 0.105), "ochre", r=0.0012))
    A("body", S("hb", (0.016, 0.07, 0.03), (sx * (W / 2 + 0.006), 0, zb + 0.3), "steel_worn", r=0.004))
    A("body", tube(k, "hbar", [(sx * (W / 2 + 0.012), -0.06, zb + 0.3), (sx * (W / 2 + 0.054), -0.05, zb + 0.3), (sx * (W / 2 + 0.054), 0.05, zb + 0.3), (sx * (W / 2 + 0.012), 0.06, zb + 0.3)], 0.0095, "charcoal", 6))
# ---- the Warden's mark: ring + sprout on a dark plate (front, centre)
ez = zb + 0.235
A("body", S("mark_plate", (0.2, 0.012, 0.2), (0, fy - 0.004, ez), "charcoal", r=0.012))
A("body", torus_arc(k, "mark_ring", 0.074, 0.0075, (0, fy - 0.015, ez), "ochre", a0=0, a1=2 * math.pi, seg=20, sides=5, plane='XZ'))
A("body", tube(k, "sprout_stem", [(0, fy - 0.016, ez - 0.055), (0.004, fy - 0.016, ez - 0.02), (-0.003, fy - 0.016, ez + 0.012), (0.0, fy - 0.016, ez + 0.03)], 0.0055, "bone", 5))
leaf = [(0, 0), (0.012, 0.014), (0.032, 0.022), (0.05, 0.018), (0.042, 0.0), (0.022, -0.012)]
A("body", arc_profile(k, "leaf_r", [(x, z) for x, z in leaf], 0.006, "bone", (0.002, fy - 0.0155, ez + 0.0), r=0.0015, smooth=1, seg=1))
A("body", arc_profile(k, "leaf_l", [(-x, z + 0.025) for x, z in leaf][::-1], 0.006, "bone", (-0.002, fy - 0.0155, ez + 0.0), r=0.0015, smooth=1, seg=1))
for a_ in range(4):
    ang = D(35 + a_ * 90)
    A("body", cylx(k, "tick", 0.006, 0.006, (math.cos(ang) * 0.092, fy - 0.0125, ez + math.sin(ang) * 0.092), "ochre", 'Y', 5))
# ---- keyed lock: brass escutcheon + key hole, with the bolt that locks the hasp
lz = zt - 0.075
A("body", cylx(k, "lock_plate", 0.034, 0.012, (0.0, fy - 0.005, lz), "brass", 'Y', 16))
A("body", cylx(k, "lock_cyl", 0.019, 0.01, (0.0, fy - 0.012, lz), "steel_worn", 'Y', 12))
A("body", S("keyhole", (0.006, 0.004, 0.02), (0.0, fy - 0.018, lz - 0.004), "ink", r=0.0008))
A("body", cylx(k, "keyhole_o", 0.006, 0.004, (0.0, fy - 0.018, lz + 0.008), "ink", 'Y', 8))
A("body", S("bolt_guide", (0.13, 0.012, 0.034), (0.07, fy - 0.01, zt - 0.027), "steel_worn", r=0.004))
A("bolt", S("bolt_bar", (0.12, 0.014, 0.02), (0.07, fy - 0.026, zt - 0.027), "steel_worn", r=0.005))
A("bolt", S("bolt_tip", (0.03, 0.016, 0.022), (0.14, fy - 0.026, zt - 0.027), "ochre", r=0.005))
# hanging tag on a chain from the front-right eyelet (hangs straight down)
tx = W / 2 - 0.09; tz = zb + 0.375
A("body", torus_arc(k, "eyelet", 0.014, 0.0045, (tx, fy - 0.012, tz), "steel_worn", a0=0, a1=2 * math.pi, seg=8, sides=4, plane='XZ'))
for i in range(5):
    pl = 'XZ' if i % 2 == 0 else 'YZ'
    A("body", torus_arc(k, "chain", 0.0105, 0.0032, (tx, fy - 0.012, tz - 0.021 - i * 0.021), "steel_worn", a0=0, a1=2 * math.pi, seg=8, sides=4, plane=pl))
tg = tz - 0.021 - 4 * 0.021 - 0.03
A("body", S("tag", (0.05, 0.004, 0.07), (tx, fy - 0.012, tg - 0.03), "ochre", r=0.004))
A("body", S("tag_hole", (0.007, 0.005, 0.007), (tx, fy - 0.0145, tg - 0.002), "ink", r=0.001))
for i, ww in enumerate((0.03, 0.022, 0.03)):
    A("body", S("tag_line", (ww, 0.0015, 0.005), (tx, fy - 0.0155, tg - 0.026 - i * 0.014), "ink", r=0.0006))
# ---- lid: domed shell, straps, lip, hinge, canvas carry strap, note-slot housing
prof = [(-Dp / 2, 0.0), (-Dp / 2, 0.04), (-0.155, 0.093), (-0.08, 0.121), (0, 0.13), (0.08, 0.121), (0.155, 0.093), (Dp / 2, 0.04), (Dp / 2, 0.0)]
A("lid", arc_profile(k, "lid_dome", prof, W + 0.012, "slate", (0, 0, zt), rot=(0, 0, math.pi / 2), r=0.014))
pr2 = [(-Dp / 2 - 0.006, 0.0)] + [(x * 1.02, z + 0.007) for x, z in prof[1:-1]] + [(Dp / 2 + 0.006, 0.0)]
for sx in (-1, 1):
    A("lid", arc_profile(k, "lid_strap", pr2, 0.05, "steel_worn", (sx * 0.26, 0, zt), rot=(0, 0, math.pi / 2), r=0.004, smooth=0, seg=1))
A("lid", arc_profile(k, "lid_ochre", [(x * 1.015, z + 0.003) for x, z in prof[:]], 0.11, "ochre", (0.0, 0, zt), rot=(0, 0, math.pi / 2), r=0.002, smooth=0, seg=1)) if False else None
A("lid", arc_profile(k, "lid_stripe", pr2, 0.095, "ochre", (0.0, 0, zt), rot=(0, 0, math.pi / 2), r=0.002, smooth=0, seg=1))
for sx in (-1, 1): A("lid", cylx(k, "hbarrel", 0.016, 0.11, (sx * 0.27, hy + 0.012, zt + 0.008), "charcoal", 'X', 10))
for sy in (-1, 1): A("lid", S("lip", (W - 0.07, 0.016, 0.022), (0, sy * (Dp / 2 - 0.034), zt + 0.0), "steel_worn", r=0.004))
for sx in (-1, 1): A("lid", S("lip_s", (0.016, Dp - 0.07, 0.022), (sx * (W / 2 - 0.034), 0, zt + 0.0), "steel_worn", r=0.004))
A("lid", S("lid_pad", (W - 0.12, Dp - 0.12, 0.012), (0, 0, zt + 0.014), "canvas", r=0.003))
# webbing carry handle: two posts and a sagging canvas strap
for sx in (-1, 1): A("lid", S("h_post", (0.03, 0.04, 0.028), (sx * 0.09, 0.02, zt + 0.141), "charcoal", r=0.007))
A("lid", tube(k, "strap_h", [(-0.09, 0.02, zt + 0.16), (-0.05, 0.02, zt + 0.145), (0.0, 0.02, zt + 0.14), (0.05, 0.02, zt + 0.145), (0.09, 0.02, zt + 0.16)], 0.013, "canvas", 6))
# note-slot housing, dark slot
A("lid", S("slot_housing", (0.17, 0.03, 0.1), (-0.19, fy - 0.014, zt + 0.062), "charcoal", r=0.01))
A("lid", S("slot", (0.13, 0.006, 0.013), (-0.19, fy - 0.03, zt + 0.092), "ink", r=0.002))
# paper note tucked in the slot (hangs under gravity), with ink lines
A("note", S("paper", (0.068, 0.004, 0.085), (-0.19, fy - 0.035, zt + 0.092 - 0.0425), "paper", r=0.0012, rot=(D(-3), 0, D(2))))
for i, ww in enumerate((0.05, 0.04, 0.05, 0.03)):
    A("note", S("ink_line", (ww, 0.0012, 0.0035), (-0.19 + (0.0 if i % 2 else 0.004), fy - 0.0375, zt + 0.092 - 0.02 - i * 0.012), "ink", r=0.0005))
# hasp tongue hanging from the lid front over the lock
A("hasp", S("hasp_strap", (0.055, 0.007, 0.1), (0.0, fy - 0.012, zt - 0.03), "steel_worn", r=0.003))
A("hasp", S("hasp_tab", (0.07, 0.012, 0.024), (0.0, fy - 0.008, zt + 0.014), "charcoal", r=0.005))
A("hasp", cylx(k, "hasp_eye", 0.012, 0.012, (0.0, fy - 0.019, zt - 0.06), "ochre", 'Y', 10))
# ---- clips (seconds): bolt slides back, hasp flips out then hangs, lid lifts with a soft hinge
lid_k = [(0.0, 0.0), (0.55, 0.0), (0.7, D(-3)), (1.0, D(-62)), (1.3, D(-111)), (1.5, D(-103)), (1.65, D(-107)), (1.8, D(-106))]
c.key("open", "lid", "rot_x", lid_k)
c.key("open", "bolt", "loc_x", [(0.0, 0.0), (0.12, 0.0), (0.4, -0.065), (1.8, -0.065)])
c.key("open", "hasp", "rot_x", [(0.0, 0.0), (0.3, 0.0), (0.45, D(-38)), (0.7, D(-4))] + [(t, -v + D(6) * math.sin((t - 1.0) * 7) * math.exp(-(t - 1.0) * 3.0)) for t, v in lid_k[3:]])
c.key("open", "note", "rot_x", [(t, -v + D(4) * math.sin(t * 9) * (math.exp(-max(0, t - 1.0) * 2.5) if t > 1.0 else 0.0)) for t, v in lid_k])
c.interact = (0.0, fy - 0.1, zt - 0.08)
c.extras = {"mark": "warden_ring_sprout", "lock": "keyed", "note_slot": True, "rarity": "rare"}
c.cam.update(az=-32, el=19)
c.poses = {"closed": {}, "open": {"open": 1.8}}
stats = c.finish(atlas=(512 if FAST else 1024), samples=(8 if FAST else 24))
c.add_static_pose("pose_closed", {"open": 0.0}); c.add_static_pose("pose_open", {"open": 1.8})
path, size = c.export()
outs = [] if os.environ.get('CACHE_EXPORT_ONLY') else standard_outputs(c, mp4=True)
print("CACHE_DONE", c.cid, {"tris": stats["_total"], "bytes": size, "pieces": {k_: v for k_, v in stats.items() if k_ != "_total"}}, outs)
