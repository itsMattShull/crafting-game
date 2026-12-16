"""cache_seed_box: sealed cold box, frost label, emissive status light (node `seedbox_light`), clamps + lid, frosty vents.
blender -b --factory-startup --python cache_seedbox.py"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cache_common import *

random.seed(55)
c = Cache("seed_box", "seed_box"); k = c.k
S = lambda *a, **kw: slab(k, *a, **kw)
D = math.radians
A = lambda p, *o: c.add(p, *o)
W, Dp, H0, HL = 0.74, 0.46, 0.36, 0.13
zb = 0.04; zt = zb + H0; hy = Dp / 2
c.piece("body"); c.piece("lid", pivot=(0, hy + 0.012, zt)); c.piece("latch_l", pivot=(-0.2, -Dp / 2 - 0.03, zt - 0.04)); c.piece("latch_r", pivot=(0.2, -Dp / 2 - 0.03, zt - 0.04))
c.piece("seedbox_light", pivot=(0.29, -Dp / 2 - 0.03, zb + 0.28), bake=False)
# ---- body: thick insulated shell with foam liner and an empty frosty interior
A("body", tray(k, "shell", (W, Dp, H0), (0, 0, zb), "cold", wall=0.05, floor=0.06, r=0.024, seg=3))
A("body", tray(k, "liner", (W - 0.115, Dp - 0.115, H0 - 0.06), (0, 0, zb + 0.062), "foam", wall=0.012, floor=0.0, r=0.004, seg=1))
for sx in (-1, 1): A("body", S("divider", (0.014, Dp - 0.13, 0.17), (sx * 0.09, 0, zb + 0.15), "foam", r=0.003))
# skids + end grips (rubberised recesses)
for sx in (-1, 1):
    A("body", S("skid", (0.07, Dp + 0.03, 0.04), (sx * (W / 2 - 0.14), 0, 0.02), "charcoal", r=0.01))
    A("body", S("grip_recess", (0.02, 0.2, 0.07), (sx * (W / 2 + 0.002), 0, zb + 0.24), "charcoal", r=0.008))
    A("body", S("grip_bar", (0.026, 0.17, 0.018), (sx * (W / 2 + 0.012), 0, zb + 0.235), "rubber", r=0.007))
# front: label plate (ochre band, glyph bars), frost crust over its lower half
A("body", S("label", (0.24, 0.008, 0.17), (-0.12, -Dp / 2 - 0.004, zb + 0.2), "bone", r=0.003))
A("body", S("label_band", (0.24, 0.0045, 0.035), (-0.12, -Dp / 2 - 0.0095, zb + 0.255), "ochre", r=0.001))
for i, (xx, ww) in enumerate(((-0.2, 0.05), (-0.14, 0.02), (-0.105, 0.065), (-0.03, 0.025))):
    A("body", S("glyph", (ww, 0.003, 0.022), (xx, -Dp / 2 - 0.0095, zb + 0.2), "charcoal", r=0.0007))
for i, (xx, ww) in enumerate(((-0.2, 0.07), (-0.115, 0.04), (-0.04, 0.05))):
    A("body", S("glyph2", (ww, 0.003, 0.014), (xx, -Dp / 2 - 0.0095, zb + 0.165), "charcoal", r=0.0007))
for i in range(5):
    A("body", ico(k, "frost_l", 0.03, (-0.22 + i * 0.1 + random.uniform(-0.015, 0.015), -Dp / 2 - 0.005, zb + 0.125 + random.uniform(-0.01, 0.01)), "frost", scale=(random.uniform(0.9, 1.4), 0.2, random.uniform(0.5, 0.9)), subdiv=1, rough=0.02, seed=i))
# vent bank (frosty slots) lower right, frame + slots + frost
A("body", S("vent_frame", (0.2, 0.012, 0.1), (0.19, -Dp / 2 - 0.006, zb + 0.1), "charcoal", r=0.004))
for i in range(5):
    A("body", S("vent_slot", (0.17, 0.014, 0.01), (0.19, -Dp / 2 - 0.008, zb + 0.07 + i * 0.018), "ink", r=0.002))
for i in range(4):
    A("body", ico(k, "frost_v", 0.03, (0.13 + i * 0.045, -Dp / 2 - 0.009, zb + 0.15 + random.uniform(-0.004, 0.004)), "frost", scale=(0.9, 0.3, 0.45), subdiv=1, rough=0.03, seed=20 + i))
for sy in (-1, 1):
    A("body", S("side_vent", (0.012, 0.16, 0.08), (W / 2 + 0.005, sy * 0.0, zb + 0.1 + 0.0), "charcoal", r=0.003)) if False else None
# status light housing (the lens itself is piece `seedbox_light`)
A("body", S("light_bezel", (0.08, 0.02, 0.08), (0.29, -Dp / 2 - 0.01, zb + 0.28), "charcoal", r=0.01))
A("seedbox_light", cylx(k, "lens", 0.024, 0.016, (0.29, -Dp / 2 - 0.026, zb + 0.28), "lamp_amber", 'Y', 14))
# latch keepers
for sx in (-1, 1):
    A("body", S("keeper", (0.07, 0.02, 0.04), (sx * 0.2, -Dp / 2 - 0.012, zt - 0.05), "charcoal", r=0.006))
    A("body", S("clamp_post", (0.03, 0.02, 0.05), (sx * 0.2, -Dp / 2 - 0.022, zt - 0.075), "steel_worn", r=0.005))
# gasket ring on the rim
for sy in (-1, 1): A("body", S("gasket_f", (W - 0.1, 0.014, 0.012), (0, sy * (Dp / 2 - 0.036), zt + 0.004), "rubber", r=0.003))
for sx in (-1, 1): A("body", S("gasket_s", (0.014, Dp - 0.1, 0.012), (sx * (W / 2 - 0.036), 0, zt + 0.004), "rubber", r=0.003))
# frost on the inner rim + floor
for i in range(7):
    A("body", ico(k, "frost_in", 0.06, (random.uniform(-0.25, 0.25), random.choice((-1, 1)) * (Dp / 2 - 0.07), zt - 0.03), "frost", scale=(1.2, 0.35, 0.4), subdiv=1, rough=0.03, seed=40 + i))
# ---- lid: thick rounded slab, gasket underside, top recess, grab handle, hinge barrels
A("lid", slab(k, "lid_shell", (W, Dp, HL), (0, 0, zt + HL / 2), "cold", r=0.026, seg=3))
A("lid", S("lid_inset", (W - 0.2, Dp - 0.2, 0.012), (0, 0, zt + HL + 0.0), "foam", r=0.004))
for sy in (-1, 1): A("lid", S("lid_gasket_f", (W - 0.1, 0.014, 0.012), (0, sy * (Dp / 2 - 0.036), zt - 0.002), "rubber", r=0.003))
for sx in (-1, 1): A("lid", S("lid_gasket_s", (0.014, Dp - 0.1, 0.012), (sx * (W / 2 - 0.036), 0, zt - 0.002), "rubber", r=0.003))
A("lid", S("lid_liner", (W - 0.14, Dp - 0.14, 0.03), (0, 0, zt + 0.008), "foam", r=0.004))
for sx in (-1, 1): A("lid", S("h_post", (0.03, 0.04, 0.03), (sx * 0.12, 0, zt + HL + 0.01), "charcoal", r=0.007))
A("lid", tube(k, "handle", [(-0.12, 0, zt + HL + 0.02), (-0.12, 0, zt + HL + 0.052), (0.12, 0, zt + HL + 0.052), (0.12, 0, zt + HL + 0.02)], 0.013, "rubber", 6))
for sx in (-1, 1):
    A("lid", cylx(k, "hbarrel", 0.016, 0.1, (sx * 0.26, hy + 0.012, zt + 0.008), "charcoal", 'X', 10))
    A("lid", S("hleaf", (0.1, 0.05, 0.012), (sx * 0.26, hy - 0.016, zt + HL - 0.006), "charcoal", r=0.003))
A("lid", S("lid_band", (0.026, Dp + 0.004, 0.006), (-0.25, 0, zt + HL + 0.0), "ochre", r=0.001))
A("lid", S("lid_band2", (0.026, Dp + 0.004, 0.006), (0.25, 0, zt + HL + 0.0), "ochre", r=0.001))
for i in range(5):
    A("lid", ico(k, "frost_t", 0.06, (random.uniform(-0.28, 0.28), random.uniform(-0.15, 0.15), zt + HL + 0.0), "frost", scale=(random.uniform(1.0, 1.8), random.uniform(0.7, 1.2), 0.1), subdiv=1, rough=0.03, seed=60 + i))
# ---- clamp latches
for sx, nm in ((-1, "latch_l"), (1, "latch_r")):
    A(nm, S("clamp", (0.04, 0.014, 0.09), (sx * 0.2, -Dp / 2 - 0.032, zt - 0.075), "charcoal", r=0.005))
    A(nm, S("clamp_hook", (0.05, 0.028, 0.02), (sx * 0.2, -Dp / 2 - 0.022, zt + 0.0), "steel_worn", r=0.004))
# ---- clips
c.key("open", "latch_l", "rot_x", [(0.0, 0.0), (0.12, D(1)), (0.42, D(96)), (1.35, D(96))])
c.key("open", "latch_r", "rot_x", [(0.0, 0.0), (0.2, D(1)), (0.5, D(96)), (1.35, D(96))])
c.key("open", "lid", "rot_x", [(0.0, 0.0), (0.3, 0.0), (0.45, D(-4)), (0.85, D(-92)), (1.1, D(-111)), (1.25, D(-106)), (1.35, D(-108))])
c.interact = (0.0, -Dp / 2 - 0.08, zt - 0.1)
c.extras = {"light_node": "seedbox_light", "light_states": "off = emissiveIntensity 0, powered = amber (exported lit, strength 1.8)"}
c.cam.update(az=-34, el=20)
c.poses = {"closed": {}, "open": {"open": 1.35}}
stats = c.finish(atlas=(512 if FAST else 1024), samples=(8 if FAST else 24))
c.add_static_pose("pose_closed", {"open": 0.0}); c.add_static_pose("pose_open", {"open": 1.35})
path, size = c.export()
outs = [] if os.environ.get('CACHE_EXPORT_ONLY') else standard_outputs(c, mp4=True)
print("CACHE_DONE", c.cid, {"tris": stats["_total"], "bytes": size, "pieces": {k_: v for k_, v in stats.items() if k_ != "_total"}}, outs)
