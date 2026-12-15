"""cache_field_locker: tall dented steel locker, rust latch, door swings open.  blender -b --factory-startup --python cache_locker.py"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cache_common import *

random.seed(44)
c = Cache("field_locker", "field_locker"); k = c.k
S = lambda *a, **kw: slab(k, *a, **kw)
D = math.radians
A = lambda p, *o: c.add(p, *o)
W, Dp, H = 0.54, 0.46, 1.74
zb = 0.05; zt = zb + H
hx = -W / 2 + 0.005; fy = -Dp / 2          # door hinge axis (x, y at the front plane)
c.piece("body"); c.piece("door", pivot=(hx, fy - 0.004, 0)); c.piece("latch", pivot=(0.17, fy - 0.045, zb + 0.92), parent="door")

# ---- carcass: back, sides, top, bottom, front frame (open to the front)
A("body", S("back", (W, 0.018, H), (0, Dp / 2 - 0.009, zb + H / 2), "slate", r=0.006))
for sx in (-1, 1):
    A("body", S("side", (0.018, Dp, H), (sx * (W / 2 - 0.009), 0, zb + H / 2), "slate", r=0.007))
A("body", S("top", (W, Dp, 0.02), (0, 0, zt - 0.01), "slate", r=0.007))
A("body", S("bottom", (W - 0.02, Dp - 0.02, 0.025), (0, 0, zb + 0.0125), "slate", r=0.006))
for sx in (-1, 1):
    A("body", S("frame_v", (0.05, 0.022, H), (sx * (W / 2 - 0.025), fy + 0.011, zb + H / 2), "slate", r=0.006))
A("body", S("frame_t", (W, 0.022, 0.05), (0, fy + 0.011, zt - 0.025), "slate", r=0.006))
A("body", S("frame_b", (W, 0.022, 0.06), (0, fy + 0.011, zb + 0.03), "slate", r=0.006))
# feet + pedestal
for sx in (-1, 1):
    for sy in (-1, 1):
        A("body", S("foot", (0.05, 0.05, zb), (sx * (W / 2 - 0.045), sy * (Dp / 2 - 0.045), zb / 2), "charcoal", r=0.008))
# interior: shelf, hanging rail with two hooks, dust drift on the floor, door-keeper strip
A("body", S("shelf", (W - 0.04, Dp - 0.06, 0.016), (0, 0.02, zt - 0.36), "steel_worn", r=0.004))
for sx in (-1, 1):
    A("body", S("shelf_brk", (0.016, 0.2, 0.05), (sx * (W / 2 - 0.026), 0.03, zt - 0.395), "steel_worn", r=0.003))
A("body", S("hook_rail", (W - 0.1, 0.012, 0.03), (0, Dp / 2 - 0.024, zt - 0.62), "steel_worn", r=0.003))
for x_ in (-0.12, 0.1):
    A("body", tube(k, "hook", [(x_, Dp / 2 - 0.03, zt - 0.62), (x_, Dp / 2 - 0.085, zt - 0.62), (x_, Dp / 2 - 0.1, zt - 0.58)], 0.007, "steel_worn", 5))
A("body", ico(k, "drift", 0.2, (0.05, 0.05, zb + 0.026), "sand", scale=(1.1, 0.8, 0.07), subdiv=1, rough=0.02, seed=3))
# ---- door: dented slab, hinge knuckles, louvres, latch plate, stencil
dents = [(0.1, 1.1, 0.075, 0.026), (-0.12, 0.62, 0.055, 0.02), (0.05, 0.28, 0.13, 0.014), (0.15, 1.5, 0.05, 0.022), (-0.05, 0.9, 0.04, 0.016)]
def door_dent(x, y, z):
    if y > 0: return None
    dz = z - (H - 0.0) / 2 * 0
    d = 0.0
    for cx, cz, rad, dp in dents:
        r2 = ((x - cx) ** 2 + (z + 0.0 - (cz - (zb + H / 2))) ** 2) / rad ** 2
        d += dp * math.exp(-r2)
    edge = min(1.0, (W / 2 - abs(x)) / 0.05) * min(1.0, (H / 2 - abs(z)) / 0.05)
    n = mnoise.noise(Vector((x * 8, z * 8, 2.0))) * 0.0025
    return (0, (d + n) * max(0.0, edge), 0)
door = S("door_panel", (W - 0.02, 0.04, H - 0.07), (0.0, (fy - 0.019) - 0.001 + 0.0, zb + H / 2 + 0.0), "slate", r=0.007, cuts=(6, 0, 18), dent=door_dent, limit=50, seg=1)
A("door", door)
# stiffener ribs on the inner face
for sx in (-0.17, 0.0, 0.17):
    A("door", S("rib", (0.026, 0.014, H - 0.2), (sx, (fy - 0.019) + 0.032, zb + H / 2), "steel_worn", r=0.003))
# louvre slots (two banks)
for bank_z in (zb + H - 0.2, zb + 0.22):
    for i in range(6):
        A("door", S("louvre", (0.26, 0.006, 0.014), (0.0, (fy - 0.019) - 0.0155, bank_z + (i - 2.5) * 0.028), "charcoal", r=0.002))
# painted ochre ID band and stencil
A("door", S("band", (W - 0.06, 0.003, 0.09), (0, (fy - 0.019) - 0.0152, zb + H - 0.48), "ochre", r=0.0008))
for i, (xx, ww) in enumerate(((-0.14, 0.04), (-0.08, 0.025), (-0.02, 0.05), (0.06, 0.03), (0.12, 0.05))):
    A("door", S("stencil", (ww, 0.003, 0.05), (xx, (fy - 0.019) - 0.0165, zb + H - 0.62), "charcoal", r=0.0008))
# hinge knuckles
for z_ in (zb + 0.28, zb + H / 2, zb + H - 0.28):
    A("door", cylx(k, "knuckle", 0.016, 0.1, (hx, fy - 0.004, z_), "charcoal", 'Z', 10))
    A("door", S("leaf", (0.05, 0.008, 0.1), (hx + 0.03, fy - 0.016, z_), "charcoal", r=0.002))
# latch housing + rusty lever (rotates in the plane of the door) + hasp loop
A("door", S("latch_plate", (0.09, 0.012, 0.2), (0.17, (fy - 0.019) - 0.017, zb + 0.92), "steel_rust", r=0.004))
A("door", S("keeper", (0.03, 0.02, 0.05), (W / 2 - 0.045, (fy - 0.019) - 0.01, zb + 0.92), "steel_rust", r=0.004))
A("latch", S("lever", (0.1, 0.022, 0.026), (0.17 + 0.03, (fy - 0.019) - 0.034, zb + 0.92), "steel_rust", r=0.008))
A("latch", cylx(k, "lever_hub", 0.022, 0.024, (0.17, (fy - 0.019) - 0.032, zb + 0.92), "steel_worn", 'Y', 10))
# ---- clips: latch flick, then the door lurches open (stiff hinge, bounce at the end)
c.key("open", "latch", "rot_y", [(0.0, 0.0), (0.12, D(-4)), (0.35, D(-70)), (1.4, D(-70))])
c.key("open", "door", "rot_z", [(0.0, 0.0), (0.3, 0.0), (0.42, D(-3)), (0.55, D(-2)), (0.9, D(-92)), (1.2, D(-120)), (1.35, D(-114)), (1.5, D(-116))])
c.key("open", "door", "rot_y", [(0.0, 0.0), (1.2, 0.0), (1.35, D(0.8)), (1.5, D(0.6))])
c.interact = (0.0, fy - 0.08, zb + 0.95)
c.extras = {"style": "dented field locker"}
c.cam.update(az=-28, el=12)
c.view_poses_override = None
c.poses = {"closed": {}, "open": {"open": 1.5}}
stats = c.finish(atlas=(512 if FAST else 1024), samples=(8 if FAST else 24))
c.add_static_pose("pose_closed", {"open": 0.0}); c.add_static_pose("pose_open", {"open": 1.5})
path, size = c.export()
outs = [] if os.environ.get('CACHE_EXPORT_ONLY') else standard_outputs(c, mp4=True)
print("CACHE_DONE", c.cid, {"tris": stats["_total"], "bytes": size, "pieces": {k_: v for k_, v in stats.items() if k_ != "_total"}}, outs)
