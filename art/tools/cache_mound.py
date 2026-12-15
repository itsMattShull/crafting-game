"""cache_dust_mound: sand-buried hatch. Pieces: `sand` (mound, own node: `dig` clip sinks it over 3 s), `sand_spill` (drifts that show once dug),
`collar` + shaft, `lid` (hatch, `open` clip).  Poses: pose_closed (mound), pose_dug (sand cleared), pose_open (cleared + lid open).
blender -b --factory-startup --python cache_mound.py"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cache_common import *

random.seed(66)
c = Cache("dust_mound", "dust_mound"); k = c.k
S = lambda *a, **kw: slab(k, *a, **kw)
D = math.radians
A = lambda p, *o: c.add(p, *o)
HS = 0.74                      # hatch opening (inner side)
LS = 0.88                      # hatch lid plate side (overlaps the collar rim)
CZ = 0.32                      # collar top height above ground: a raised bunker hatch so the open pit is visible on any terrain
hy = LS / 2
c.piece("collar"); c.piece("lid", pivot=(0, hy, CZ + 0.002)); c.piece("sand", pivot=(0.05, -0.02, 0.0)); c.piece("sand_spill", pivot=(0.05, -0.02, 0.0))
# ---- collar: cast-concrete/steel curb sunk into the ground, hollow pit with a dark liner, ledge and conduit (empty)
OUT = HS + 0.24
A("collar", tray(k, "curb", (OUT, OUT, CZ + 0.05), (0, 0, -0.05), "slate", wall=0.12, floor=0.09, r=0.016, seg=2))
A("collar", tray(k, "liner", (HS - 0.012, HS - 0.012, CZ - 0.13), (0, 0, 0.04), "charcoal", wall=0.006, floor=0.0, r=0.004, seg=1))
A("collar", S("ledge", (HS - 0.1, 0.06, 0.03), (0, hy - 0.46 + 0.04, 0.15), "steel_rust", r=0.006))
A("collar", tube(k, "conduit", [(-0.25, HS / 2 - 0.03, 0.04), (-0.25, HS / 2 - 0.03, 0.2), (-0.14, HS / 2 - 0.03, 0.3), (0.2, HS / 2 - 0.03, 0.3)], 0.018, "steel_worn", 6))
A("collar", S("curb_plate", (OUT + 0.04, 0.02, 0.1), (0, -OUT / 2 - 0.005, 0.22), "steel_rust", r=0.004))
# ---- hatch lid: rusted plate with braces, handle ring, hinge knuckles at the back edge
A("lid", S("plate", (LS, LS, 0.045), (0, 0, CZ + 0.0225), "steel_rust", r=0.018))
for i in (-1, 1):
    A("lid", S("brace", (0.06, LS - 0.1, 0.02), (i * 0.24, 0, CZ + 0.055), "steel_worn", r=0.007))
A("lid", S("brace_x", (LS - 0.1, 0.06, 0.02), (0, -0.24, CZ + 0.055), "steel_worn", r=0.007))
A("lid", S("brace_x2", (LS - 0.1, 0.06, 0.02), (0, 0.24, CZ + 0.055), "steel_worn", r=0.007))
A("lid", S("handle_plate", (0.14, 0.14, 0.02), (0, -0.05, CZ + 0.055), "charcoal", r=0.008))
A("lid", torus_arc(k, "handle_ring", 0.07, 0.012, (0, -0.05, CZ + 0.075), "steel_worn", a0=0, a1=2 * math.pi, seg=14, sides=6, rot=(0, 0, 0), plane='XY'))
for sx in (-1, 1): A("lid", cylx(k, "knuckle", 0.02, 0.12, (sx * 0.28, hy + 0.012, CZ + 0.02), "charcoal", 'X', 10))
A("lid", S("latch_hasp", (0.1, 0.05, 0.02), (0, -hy + 0.07, CZ + 0.055), "ochre", r=0.006))
# bare corner of the collar left sticking out of the dune is the visual hint
# ---- sand: big dune heaped over the hatch, leaving one front corner of the frame and the ring partly showing
def dune(x, y):
    cx, cy = x - 0.05, y + 0.02
    d = 0.0
    corner = max(0.0, 1.0 - math.hypot(x - 0.5, y + 0.5) / 0.55)       # front-right corner dug out by wind
    d -= corner ** 0.7 * 0.75
    d += 0.1 * math.exp(-((x + 0.3) ** 2 + (y - 0.2) ** 2) / 0.12)      # second crest behind
    return d
c.add("sand", mound(k, "dune", (0.05, -0.02, 0.0), 1.6, 1.4, 0.68, "sand", segs=40, rings=10, amp=0.06, seed=4, fn=dune, sink=0.08, rip=0.014))
# drifts that are left around the opening after digging: heaped at the rim
for i, (px, py, r_, hh) in enumerate(((-0.55, 0.5, 0.3, 0.09), (0.62, 0.35, 0.28, 0.08), (-0.62, -0.38, 0.26, 0.075), (0.1, 0.75, 0.3, 0.07), (0.78, -0.15, 0.24, 0.06))):
    A("sand_spill", mound(k, "spill", (px, py, 0.0), r_, r_ * 0.8, hh, "sand", segs=14, rings=4, amp=0.01, seed=10 + i, sink=0.03, rip=0.006))
# ---- clips: dig (sand sinks in scoops over 3 s), open (hatch lid)
sz = [(0.0, 1.0), (0.45, 0.93), (0.7, 0.86), (1.15, 0.66), (1.4, 0.6), (1.85, 0.4), (2.1, 0.35), (2.7, 0.27), (3.0, 0.25)]
c.key("dig", "sand", "scl_z", sz)
c.key("dig", "sand", "loc_z", [(t, -0.34 * (1 - v) / 0.75) for t, v in sz])      # the heap also sinks below the surface (end state is fully buried)
lid = [(0.0, 0.0), (0.18, D(-3)), (0.5, D(-5)), (0.8, D(-72)), (1.1, D(-112)), (1.28, D(-105)), (1.4, D(-108))]
c.key("open", "lid", "rot_x", lid)
c.interact = (0.0, -0.55, 0.3)
c.extras = {"dig_clip": "dig", "dig_seconds": 3.0, "sand_node": "sand", "states": "pose_closed = mound, pose_dug = sand cleared, pose_open = cleared + hatch open"}
c.cam.update(az=-34, el=24)
c.poses = {"closed": {}, "dug": {"dig": 3.0}, "open": {"dig": 3.0, "open": 1.4}}
c.static_before = {"open": {"dig": 3.0}}
stats = c.finish(atlas=(512 if FAST else 1024), samples=(8 if FAST else 24))
c.add_static_pose("pose_closed", {"dig": 0.0, "open": 0.0})
c.add_static_pose("pose_dug", {"dig": 3.0, "open": 0.0})
c.add_static_pose("pose_open", {"dig": 3.0, "open": 1.4})
c.root["open_clip"] = "open"
path, size = c.export()
outs = [] if os.environ.get('CACHE_EXPORT_ONLY') else standard_outputs(c, mp4_clips=("dig", "open"), mp4=True)
print("CACHE_DONE", c.cid, {"tris": stats["_total"], "bytes": size, "pieces": {k_: v for k_, v in stats.items() if k_ != "_total"}}, outs)
