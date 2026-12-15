"""cache_annex_strongbox: heavy floor safe for the Vault Annex (lm_annex materials): hand wheel, bolt carriage, keyed lock, power light (`strongbox_light`).
Open clip: key-turn click, wheel spins, bolts retract, thick door swings. blender -b --factory-startup --python cache_strongbox.py"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cache_common import *

random.seed(88)
c = Cache("annex_strongbox", "annex_strongbox"); k = c.k
S = lambda *a, **kw: slab(k, *a, **kw)
D = math.radians
A = lambda p, *o: c.add(p, *o)
W, Dp, H = 0.74, 0.64, 0.92
zb = 0.035; fy = -Dp / 2; dfy = fy + 0.07      # door front plane recessed into the opening
DT = 0.12                                  # door thickness
dw = W - 0.12; dh = H - 0.14                # door size
hxd = -(W / 2 - 0.055) + 0.004                       # hinge x (door hinged on the left, swings out toward the viewer)
dz = zb + H / 2
c.piece("body"); c.piece("door", pivot=(hxd - 0.02, dfy - 0.01, 0)); c.piece("wheel", pivot=(0.0, dfy - DT - 0.012, dz + 0.1), parent="door")
c.piece("bolts", pivot=(hxd + dw + 0.02, dfy - DT / 2 - 0.01, dz), parent="door"); c.piece("strongbox_light", pivot=(0.26, fy - 0.026, zb + H - 0.07), bake=False)
# ---- carcass: hollow steel body open at the front (tray rotated so its open top faces -Y)
A("body", tray(k, "carcass", (W, H, Dp), (0, Dp / 2, zb + H / 2), "vpanel", wall=0.055, floor=0.06, r=0.036, rot=(math.pi / 2, 0, 0), seg=3))
A("body", S("plinth", (W + 0.04, Dp + 0.04, zb), (0, 0, zb / 2), "vdark", r=0.008))
for sx in (-1, 1):
    for sy in (-1, 1):
        A("body", S("anchor", (0.1, 0.08, 0.016), (sx * (W / 2 + 0.07), sy * (Dp / 2 - 0.1), 0.008), "vsteel", r=0.004))
        A("body", cylx(k, "anchor_bolt", 0.014, 0.018, (sx * (W / 2 + 0.07), sy * (Dp / 2 - 0.1), 0.025), "vdark", 'Z', 6))
# interior: two shelves, dust, empty bracket slots, back panel inset
for zz in (zb + H * 0.36, zb + H * 0.68):
    A("body", S("shelf", (W - 0.14, Dp - 0.16, 0.022), (0, 0.03, zz), "vsteel", r=0.005))
    for sx in (-1, 1): A("body", S("shelf_brk", (0.016, Dp - 0.2, 0.05), (sx * (W / 2 - 0.0725), 0.03, zz - 0.035), "vsteel", r=0.003))
A("body", S("back_inset", (W - 0.2, 0.012, H - 0.2), (0, Dp / 2 - 0.062, zb + H / 2), "vdark", r=0.004))
A("body", ico(k, "dust", 0.16, (0.1, -0.02, zb + 0.07), "sand", scale=(1.2, 0.9, 0.05), subdiv=1, rough=0.02, seed=7))
A("body", S("empty_tag_slot", (0.09, 0.012, 0.045), (-0.18, 0.03, zb + H * 0.36 + 0.034), "vhazard", r=0.003))
# door-frame detail: seat ring, frame bolt sockets on the right
A("body", S("seat_r", (0.03, 0.018, dh - 0.02), (W / 2 - 0.04, fy + 0.006, dz), "vdark", r=0.004))
for i in range(4):
    A("body", S("socket", (0.032, 0.02, 0.05), (W / 2 - 0.036, fy - 0.004, dz + (i - 1.5) * 0.19), "vsteel", r=0.006))
# power light housing on the frame (lens is piece `strongbox_light`) + lock panel
lx = 0.26
A("body", S("light_bezel", (0.075, 0.02, 0.075), (lx, fy - 0.01, zb + H - 0.07), "vdark", r=0.012))
A("strongbox_light", cylx(k, "lens", 0.022, 0.016, (lx, fy - 0.026, zb + H - 0.07), "lamp_green", 'Y', 14))
A("body", S("rating_plate", (0.13, 0.008, 0.05), (-0.22, fy - 0.003, zb + H - 0.07), "vhazard", r=0.002))
# ---- door: thick slab, raised inner panel, hazard base stripe, hinges, keyed lock, inner bolt gear
A("door", slab(k, "door_slab", (dw, DT, dh), (hxd + dw / 2, dfy - DT / 2 - 0.01, dz), "vpanel", r=0.032, seg=3))
A("door", S("door_face", (dw - 0.16, 0.014, dh - 0.2), (hxd + dw / 2, dfy - DT - 0.012, dz), "vpanel2", r=0.012))
A("door", S("door_hazard", (dw - 0.1, 0.004, 0.06), (hxd + dw / 2, dfy - DT - 0.0015, zb + 0.16), "vhazard", r=0.0))
for i, sx in enumerate((-1, 1)):
    for zz in (0.18, 0.66):
        A("door", cylx(k, "hinge_knuckle", 0.034, 0.17, (hxd - 0.012, dfy - 0.03, zb + zz + 0.04), "vsteel", 'Z', 12))
        A("door", S("hinge_leaf", (0.11, 0.03, 0.14), (hxd + 0.04, dfy - 0.034, zb + zz + 0.04), "vsteel", r=0.008))
    break
# lock + dial plate on the door face below the wheel
lkz = dz - 0.2
A("door", cylx(k, "lock_plate", 0.05, 0.016, (hxd + dw / 2, dfy - DT - 0.026, lkz), "vdark", 'Y', 16))
A("door", cylx(k, "lock_cyl", 0.028, 0.014, (hxd + dw / 2, dfy - DT - 0.036, lkz), "brass", 'Y', 14))
A("door", S("keyhole", (0.008, 0.005, 0.028), (hxd + dw / 2, dfy - DT - 0.044, lkz - 0.004), "ink", r=0.0))
A("door", cylx(k, "keyhole_o", 0.008, 0.005, (hxd + dw / 2, dfy - DT - 0.044, lkz + 0.012), "ink", 'Y', 8))
for sx in (-1, 1): A("door", cylx(k, "lock_screw", 0.007, 0.01, (hxd + dw / 2 + sx * 0.038, dfy - DT - 0.036, lkz), "vsteel", 'Y', 6))
# inner face (visible when open): bolt carriage plate + rod
A("door", S("inner_plate", (dw - 0.14, 0.01, dh - 0.16), (hxd + dw / 2, dfy - 0.014, dz), "vdark", r=0.006))
A("door", S("carriage", (0.05, 0.016, dh - 0.3), (hxd + dw - 0.08, dfy - 0.022, dz), "vsteel", r=0.005))
A("door", S("gear_box", (0.2, 0.02, 0.2), (hxd + dw / 2, dfy - 0.025, dz + 0.1), "vsteel", r=0.01))
# hand wheel: hub + 3 spokes + rim
wz = dz + 0.1; wy = dfy - DT - 0.012
A("wheel", cylx(k, "hub", 0.04, 0.05, (0, wy - 0.012, wz), "vsteel", 'Y', 14))
for i in range(3):
    a_ = D(90 + i * 120)
    A("wheel", tube(k, "spoke", [(math.cos(a_) * 0.03, wy - 0.012, wz + math.sin(a_) * 0.03), (math.cos(a_) * 0.115, wy - 0.012, wz + math.sin(a_) * 0.115)], 0.011, "vsteel", 6))
A("wheel", torus_arc(k, "rim", 0.12, 0.014, (0, wy - 0.012, wz), "vsteel", a0=0, a1=2 * math.pi, seg=22, sides=6, plane='XZ'))
A("wheel", S("grip_pad", (0.03, 0.03, 0.03), (0.0, wy - 0.012, wz + 0.12), "ochre", r=0.01))
# bolts: 3 round shoot-bolts on the free edge; they sit in the frame sockets until the wheel is turned
for i in range(3):
    A("bolts", cylx(k, "bolt", 0.02, 0.07, (hxd + dw + 0.022, dfy - DT / 2 - 0.01, dz + (i - 1) * 0.28), "vsteel", 'X', 10))
# ---- clips
whl = [(0.0, 0.0), (0.25, 0.0), (0.7, D(-170)), (0.85, D(-165)), (1.8, D(-165))]
c.key("open", "wheel", "rot_y", whl)
c.key("open", "bolts", "loc_x", [(0.0, 0.0), (0.5, 0.0), (0.85, -0.05), (1.8, -0.05)])
c.key("open", "door", "rot_z", [(0.0, 0.0), (0.85, 0.0), (0.95, D(-2)), (1.3, D(-60)), (1.65, D(-108)), (1.85, D(-100)), (2.0, D(-103))])
c.interact = (0.0, fy - 0.1, dz - 0.2)
c.extras = {"light_node": "strongbox_light", "light_states": "off = emissiveIntensity 0, powered = green", "lock": "keyed", "annex_palette": True}
c.cam.update(az=-30, el=15)
c.poses = {"closed": {}, "open": {"open": 2.0}}
stats = c.finish(atlas=(512 if FAST else 1024), samples=(8 if FAST else 24))
c.add_static_pose("pose_closed", {"open": 0.0}); c.add_static_pose("pose_open", {"open": 2.0})
path, size = c.export()
outs = [] if os.environ.get('CACHE_EXPORT_ONLY') else standard_outputs(c, mp4=True)
print("CACHE_DONE", c.cid, {"tris": stats["_total"], "bytes": size, "pieces": {k_: v for k_, v in stats.items() if k_ != "_total"}}, outs)
