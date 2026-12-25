"""The icebreaker Resolute, frozen in off the harbour: climb the gangway to the deck, the crew mess, the bridge,
and down the hatches to the hold and the engine room. Origin = amidships on the sea ice; bow to the east (+x).

    FS_FAST=1 python fs_icebreaker.py --shots
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fs_common import *  # noqa: F403

S = Site("fs_icebreaker", seed=21)
TAU = math.tau
DECK, LOW = 3.6, 0.45  # main deck and lower floor (the ice is at 0)
XS, XB = -27.0, 29.0  # stern and bow


def half_beam(x):
    """Half width of the deck at x."""
    if x < -20:
        return 6.6 * (0.72 + 0.28 * math.sin((x - XS) / 7.0 * math.pi / 2))
    if x > 12:
        t = min(1.0, (x - 12) / (XB - 12))
        return 6.6 * max(0.02, 1 - t ** 1.9)
    return 6.6


# ------------------------------------------------------------------ hull: lofted, closed, then hollowed
def station(x, shrink=0.0):
    w = max(0.12, half_beam(x) - shrink)
    keel = -1.6 + (2.4 * ((x - 18) / 11) ** 2 if x > 18 else 0.0) + (1.0 * ((-20 - x) / 7) if x < -20 else 0.0)
    pts = [(-w, DECK), (-w * 1.03, 2.2), (-w * 1.0, 0.7), (-w * 0.86, -0.4), (-w * 0.5, keel), (w * 0.5, keel),
           (w * 0.86, -0.4), (w * 1.0, 0.7), (w * 1.03, 2.2), (w, DECK)]
    rake = max(0.0, x - 24) / 5.0
    return [(x - rake * (DECK - z) * 0.8, y, z) for y, z in pts]


bm = bmesh.new()
xs = [XS, -26, -24, -21, -17, -12, -6, 0, 6, 12, 16, 20, 23, 25.5, 27.5, XB]
rings = [[bm.verts.new(p) for p in station(x)] for x in xs]
for a, b in zip(rings, rings[1:]):
    for i in range(len(a)):
        bm.faces.new((a[i], a[(i + 1) % len(a)], b[(i + 1) % len(b)], b[i]))
bm.faces.new(rings[0][::-1])
bm.faces.new(rings[-1])
hull = S.mesh(None, bm, "red", smooth=True, sharp=38, name="hull")

# hold (forward) and engine room (aft) cut out of the hull, then hatches through the deck
HOLD = (1.0, 15.0, 4.3)  # x0, x1, half width
ENG = (-19.0, -5.0, 5.0)
for x0, x1, hw in (HOLD, ENG):
    S.cut(hull, S.box(None, (x1 - x0, hw * 2, DECK - 0.28 - LOW), ((x0 + x1) / 2, 0, (DECK - 0.28 + LOW) / 2), "plaster", r=0.25))
# hatch openings with stairs (stairs climb toward +x in the hold, toward -x in the engine room)
HH = (6.4, 11.6, 1.1, -2.2)  # x0, x1, half width, y centre
EH = (-18.4, -13.2, 0.9, -4.0)
for x0, x1, hw, yc in (HH, EH):
    S.cut(hull, S.box(None, (x1 - x0, hw * 2, 1.2), ((x0 + x1) / 2, yc, DECK - 0.1), "steel_dark", r=0.05))
S.finish_shell(hull, ["plaster"])
# black boot topping and a white rubbing strake swept round the hull
for dz, m, rr in ((0.72, "black", 0.2), (2.25, "white", 0.1)):
    for side in (0, -1):
        pts = []
        for x in xs:
            st = station(x)
            p = st[2] if dz < 1 else st[1]
            q = st[7] if dz < 1 else st[8]
            v = Vector(p if side == 0 else q)
            pts.append((v.x, v.y * 1.005, v.z))
        S.tube("ext", pts, rr, m, 8)
S.tube("ext", [Vector(station(x)[0]) + Vector((0, 0, 0.02)) for x in xs], 0.14, "steel_dark", 8)
S.tube("ext", [Vector(station(x)[-1]) + Vector((0, 0, 0.02)) for x in xs], 0.14, "steel_dark", 8)
# portholes along the hull
for x in [-16.5, -13.5, -10.5, -7.5, 3.5, 6.5, 9.5, 12.5]:
    for s in (-1, 1):
        y = s * (half_beam(x) * 1.025 + 0.005)
        S.lathe("ext", [(0.17, -0.02), (0.25, 0.03), (0.17, 0.08)], "brass", (x, y, 2.7), 16, rot=(-s * math.pi / 2, 0, 0))
        S.lathe("ext", [(0, 0.045), (0.18, 0.045)], "black", (x, y, 2.7), 16, rot=(-s * math.pi / 2, 0, 0))
# name plates on the bow
for s in (-1, 1):
    for i in range(8):
        x = 17.0 + i * 0.55
        y = s * (half_beam(x) * 1.03 + 0.03)
        S.box("ext", (0.34, 0.05, 0.5), (x, y, 2.95), "white", r=0.04, rot=(0, 0, -s * math.atan((half_beam(x) - half_beam(x + 0.5)) / 0.5)))

# deck plating, hatch coamings, hatch stairs
for x in range(-25, 27, 2):
    w = half_beam(x) - 0.3
    spans = [(-w, w)]
    for x0, x1, hw, yc in (HH, EH):  # the seams stop at the open hatches
        if x0 - 0.05 <= x <= x1 + 0.05:
            spans = [p for a, b in spans for p in ((a, min(b, yc - hw - 0.14)), (max(a, yc + hw + 0.14), b)) if p[1] - p[0] > 0.05]
    for a, b in spans:
        S.box("ext", (0.04, b - a, 0.014), (x, (a + b) / 2, DECK + 0.006), "steel_dark")
for x0, x1, hw, yc in (HH, EH):
    for y in (yc - hw - 0.08, yc + hw + 0.08):
        S.box("ext", (x1 - x0 + 0.3, 0.12, 0.26), ((x0 + x1) / 2, y, DECK + 0.1), "ochre", r=0.03)
S.stairs((HH[0] + 0.05, HH[3], LOW), (HH[1], HH[3], DECK), 1.9, group="ext", rails=(True, True))
S.stairs((EH[1] - 0.05, EH[3], LOW), (EH[0], EH[3], DECK), 1.55, group="ext", rails=(True, True))
# rails round the open hatches (the side you walk off the stair stays open)
for x0, x1, hw, yc, open_end in ((*HH, "+"), (*EH, "-")):
    S.rail([(x0 - 0.1, yc - hw - 0.1, DECK + 0.2), (x1 + 0.1, yc - hw - 0.1, DECK + 0.2)], h=0.95, post=1.8, mat="ochre")
    S.rail([(x0 - 0.1, yc + hw + 0.1, DECK + 0.2), (x1 + 0.1, yc + hw + 0.1, DECK + 0.2)], h=0.95, post=1.8, mat="ochre")
    xx = x0 - 0.1 if open_end == "+" else x1 + 0.1
    S.rail([(xx, yc - hw - 0.1, DECK + 0.2), (xx, yc + hw + 0.1, DECK + 0.2)], h=0.95, post=1.0, mat="ochre")

# bulwark rail right round, open where the gangway comes aboard (port side = north, +y)
GANG = (-3.0, -0.8)
for side in (-1, 1):
    pts = []
    for x in [XS + 0.2, -24, -20, -12, GANG[0], GANG[1], 4, 12, 16, 20, 23, 25.5, XB - 0.3]:
        pts.append((x, side * max(0.1, half_beam(x) - 0.18), DECK))
    if side == 1:
        i = pts.index((GANG[0], half_beam(GANG[0]) - 0.18, DECK))
        S.rail(pts[: i + 1], h=1.1, post=2.2)
        S.rail(pts[i + 1:], h=1.1, post=2.2)
    else:
        S.rail(pts, h=1.1, post=2.2)
S.rail([(XS + 0.2, -half_beam(XS + 0.2) + 0.18, DECK), (XS + 0.2, half_beam(XS + 0.2) - 0.18, DECK)], h=1.1, post=2.0)

# the gangway up from the ice
gy0, gy1 = 16.5, half_beam(-1.9) - 0.1
S.stairs(((GANG[0] + GANG[1]) / 2, gy0, 0.0), ((GANG[0] + GANG[1]) / 2, gy1, DECK), 1.7, mat="wood_dark", group="ext", rails=(True, True))
for y in (9.6, 13.0):
    z = DECK * (gy0 - y) / (gy0 - gy1)
    for x in (GANG[0] + 0.4, GANG[1] - 0.4):
        S.cyl("ext", 0.08, z, (x, y, 0), "steel_dark", 10)

# ------------------------------------------------------------------ superstructure: mess below, bridge above
MX0, MX1, MY, MH = -13.0, 0.6, 4.0, 2.9
mcx, mw = (MX0 + MX1) / 2, MX1 - MX0
body = S.shell(mcx, 0.5, mw, MY * 2 - 0.6, MH, "white", "plaster", floor_z=0.06, t=0.2, r=0.5, floor_mat=None, plinth=None)
body.data.transform(Matrix.Translation((0, 0, DECK)))
S.doorway(body, "E", (MX1, 1.9), w=1.2, h=2.2, floor_z=DECK + 0.06, step=False, depth=0.2)
S.doorway(body, "W", (MX0, 1.2), w=1.2, h=2.2, floor_z=DECK + 0.06, step=False, depth=0.2)
for x in (-10.8, -8.2, -5.6, -3.0):
    S.window(body, "N", (x, 0.5 + MY - 0.3), 1.0, 0.8, DECK + 1.1, depth=0.2, frame="steel_dark", mullions=0)
    S.window(body, "S", (x, 0.5 - MY + 0.3), 1.0, 0.8, DECK + 1.1, depth=0.2, frame="steel_dark", mullions=0)
S.finish_shell(body, ["plaster"])
S.box("int", (mw - 0.4, MY * 2 - 1.0, 0.04), (mcx, 0.5, DECK + 0.05), "wood_dark")
# mess: long table, benches, galley range, crew bunks behind a half wall
S.table(-8.2, 1.0, DECK + 0.06, 3.6, 1.0, top="wood", leg="steel_dark")
for dy in (-0.85, 0.85):
    S.box("props", (3.4, 0.34, 0.07), (-8.2, 1.0 + dy, DECK + 0.52), "wood", r=0.02)
    for x in (-9.6, -6.8):
        S.box("props", (0.08, 0.28, 0.45), (x, 1.0 + dy, DECK + 0.28), "steel_dark", r=0.02)
for i in range(6):
    S.mug(-9.6 + i * 0.6, 1.0 + (0.22 if i % 2 else -0.2), DECK + 0.82, S.rng.choice(["teal", "cream", "ochre", "red"]))
S.box("props", (2.4, 0.75, 0.92), (-5.0, -2.45, DECK + 0.52), "steel_light", r=0.08)
for i in range(3):
    S.lathe("props", [(0, 0), (0.22, 0), (0.24, 0.03), (0.22, 0.22), (0, 0.22)], "steel_dark", (-5.8 + i * 0.75, -2.45, DECK + 0.98), 16)
S.box("props", (2.4, 0.3, 0.5), (-5.0, -2.75, DECK + 2.0), "steel_dark", r=0.05)
S.bunk(-12.1, -1.6, DECK + 0.06, double=True, blanket="cloth_blue")
S.bunk(-11.1, -1.6, DECK + 0.06, double=True, blanket="cloth_green")
S.shelf(-2.2, -2.45, DECK + 0.06, w=1.4, rot=math.pi)
S.crate(-0.55, -2.4, DECK + 0.06, 0.55)
S.hanging_lamp(-8.2, 1.0, DECK + MH - 0.02)
S.hanging_lamp(-2.8, 0.2, DECK + MH - 0.02)
S.lamp(-8.2, 0.6, DECK + 2.3, 30)
S.lamp(-2.8, 0.2, DECK + 2.3, 22)

# bridge deck: the mess roof, reached by the outside stair on the port side aft
UP = DECK + MH + 0.28
S.box("ext", (mw + 0.5, MY * 2 - 0.1, 0.1), (mcx, 0.5, UP - 0.03), "steel", r=0.03)
S.col_quad([(MX0 - 0.2, 0.5 - MY + 0.1, UP), (MX1 + 0.2, 0.5 - MY + 0.1, UP), (MX1 + 0.2, 0.5 + MY - 0.1, UP), (MX0 - 0.2, 0.5 + MY - 0.1, UP)], thick=0.15)
S.stairs((MX0 - 5.0, 3.2, DECK), (MX0 - 0.15, 3.2, UP), 1.1, group="ext", rails=(True, True))
S.rail([(MX0 - 0.2, 0.5 + MY - 0.15, UP), (MX1 + 0.2, 0.5 + MY - 0.15, UP), (MX1 + 0.2, 0.5 - MY + 0.15, UP),
        (MX0 - 0.2, 0.5 - MY + 0.15, UP), (MX0 - 0.2, 2.5, UP)], h=1.05, post=1.8, mat="white")
BX0, BX1, BH = -7.6, -0.6, 2.75
bcx, bw = (BX0 + BX1) / 2, BX1 - BX0
br = S.shell(bcx, 0.3, bw, 5.4, BH, "white", "plaster", floor_z=0.05, t=0.18, r=0.8, floor_mat=None, plinth=None)
br.data.transform(Matrix.Translation((0, 0, UP)))
S.doorway(br, "W", (BX0, 0.3), w=1.15, h=2.15, floor_z=UP + 0.05, step=False, depth=0.18)
S.window(br, "E", (BX1, 0.3), 3.6, 0.95, UP + 1.15, depth=0.18, mullions=4)
for x in (-6.0, -4.1, -2.2):
    S.window(br, "N", (x, 3.0), 1.4, 0.95, UP + 1.15, depth=0.18, mullions=1)
    S.window(br, "S", (x, -2.4), 1.4, 0.95, UP + 1.15, depth=0.18, mullions=1)
S.finish_shell(br, ["plaster"])
S.box("int", (bw - 0.36, 5.0, 0.03), (bcx, 0.3, UP + 0.045), "wood_dark")
# helm, consoles, chart table, the captain's chair
S.box("props", (0.7, 4.0, 0.95), (BX1 - 0.65, 0.3, UP + 0.52), "teal", r=0.12)
S.box("props", (0.45, 3.9, 0.3), (BX1 - 0.72, 0.3, UP + 1.06), "teal", r=0.08, rot=(0, math.radians(-22), 0))
for i in range(9):
    y = -1.4 + i * 0.42
    S.lathe("props", [(0, 0), (0.085, 0), (0.08, 0.03), (0, 0.034)], "black", (BX1 - 0.82, y, UP + 1.19), 14, rot=(0, math.radians(-22), 0))
    S.ico("lights", 0.018, (BX1 - 0.95, y + 0.12, UP + 1.14), "green" if i % 4 else "amber", sub=1)
S.lathe("props", [(0.4, -0.035), (0.46, 0), (0.4, 0.035)], "wood", (BX1 - 1.3, 0.3, UP + 1.15), 30, rot=(0, math.pi / 2, 0))
for i in range(4):
    a = math.pi / 4 * i
    S.tube("props", [(BX1 - 1.3, 0.3 - math.cos(a) * 0.54, UP + 1.15 - math.sin(a) * 0.54), (BX1 - 1.3, 0.3 + math.cos(a) * 0.54, UP + 1.15 + math.sin(a) * 0.54)], 0.02, "wood", 6)
S.cyl("props", 0.07, 1.1, (BX1 - 1.25, 0.3, UP + 0.05), "brass", 12)
S.table(BX0 + 1.9, -1.35, UP + 0.05, 1.7, 0.95, 0.9)
S.paper(BX0 + 1.6, -1.3, UP + 0.95, 0.55, 0.45, rot=0.1)
S.paper(BX0 + 2.3, -1.4, UP + 0.95, rot=-0.4)
S.chair(-3.3, 1.6, UP + 0.05, rot=math.pi / 2, seat="cloth_red")
S.hanging_lamp(bcx, 0.3, UP + BH - 0.02, drop=0.2)
S.lamp(bcx, 0.3, UP + 2.2, 26)
S.box("ext", (bw + 0.7, 6.0, 0.18), (bcx, 0.3, UP + BH + 0.32), "white", r=0.08)
S.snow_cap(S.groups["ext"][-1], 0.22, seed=3, cell=0.7)
# radar mast, funnel with the company stripe
rz = UP + BH + 0.4
for s in (-1, 1):
    S.tube("ext", [(bcx - 1.0, s * 1.2 + 0.3, rz), (bcx - 0.2, 0.3, rz + 5.2)], 0.11, "white", 8)
S.tube("ext", [(bcx + 0.9, 0.3, rz), (bcx - 0.2, 0.3, rz + 5.2), (bcx - 0.2, 0.3, rz + 7.0)], 0.09, "white", 8)
S.box("ext", (0.25, 3.4, 0.2), (bcx - 0.2, 0.3, rz + 5.25), "white", r=0.07)
S.box("ext", (0.3, 2.2, 0.14), (bcx - 0.2, 0.3, rz + 5.6), "steel_dark", r=0.06)
S.ico("lights", 0.16, (bcx - 0.2, 0.3, rz + 7.15), "redlamp", sub=2)
S.lathe("ext", [(1.5, UP), (1.5, UP + 0.4), (1.3, UP + 3.8), (1.33, UP + 3.9)], "ochre", (-10.6, 0.5, 0), 32, scale=(1.25, 0.9, 1))
S.lathe("ext", [(1.34, UP + 3.88), (1.28, UP + 4.7), (1.05, UP + 4.75), (1.0, UP + 3.9)], "black", (-10.6, 0.5, 0), 32, scale=(1.25, 0.9, 1))
S.lathe("ext", [(1.46, UP + 2.4), (1.43, UP + 3.0)], "black", (-10.6, 0.5, 0), 32, scale=(1.25, 0.9, 1))
S.lathe("col", [(0, UP), (1.9, UP), (1.9, UP + 3.0), (0, UP + 3.0)], "col", (-10.6, 0.5, 0), 16)
S.icicles((MX0, 0.5 + MY - 0.12, UP - 0.1), (MX1, 0.5 + MY - 0.12, UP - 0.1), 34, 0.55, seed=6)

# ------------------------------------------------------------------ foredeck crane, aft lifeboat, deck gear
S.cyl("ext", 0.55, 1.4, (4.0, 2.6, DECK), "ochre", 20, bevel=0.1)
S.box("ext", (1.2, 1.0, 0.9), (4.0, 2.6, DECK + 1.8), "ochre", r=0.2)
for dy in (-0.25, 0.25):
    S.tube("ext", [(4.3, 2.6 + dy, DECK + 1.9), (15.5, 2.6 + dy * 0.4, DECK + 5.4)], 0.13, "ochre", 10)
for i in range(10):
    a = Vector((4.3, 2.35, DECK + 1.9)).lerp(Vector((15.5, 2.5, DECK + 5.4)), i / 10)
    b = Vector((4.3, 2.85, DECK + 1.9)).lerp(Vector((15.5, 2.7, DECK + 5.4)), (i + 0.6) / 10)
    S.tube("ext", [a, b], 0.04, "steel_dark", 5)
S.tube("ext", [(15.5, 2.6, DECK + 5.4), (15.5, 2.6, DECK + 1.7)], 0.025, "black", 6)
S.lathe("ext", [(0, -0.3), (0.2, -0.2), (0.24, 0.1), (0.06, 0.25), (0, 0.27)], "black", (15.5, 2.6, DECK + 1.55), 14)
# lifeboat on davits, starboard aft
for x in (-22.6, -18.4):
    S.tube("ext", [(x, -5.2, DECK), (x, -5.2, DECK + 1.7), (x, -5.7, DECK + 2.3), (x, -6.4, DECK + 2.35)], 0.09, "white", 8)
    S.tube("ext", [(x, -6.4, DECK + 2.35), (x, -6.4, DECK + 1.55)], 0.02, "black", 5)
S.lathe("ext", [(0, -2.6), (0.55, -2.3), (0.85, -1.3), (0.92, 0), (0.85, 1.3), (0.55, 2.3), (0, 2.6)], "orange",
        (-20.5, -6.45, DECK + 1.1), 20, rot=(0, math.pi / 2, 0), scale=(0.75, 1, 1))
S.snow_cap(S.groups["ext"][-1], 0.14, seed=5, min_up=0.75, cell=0.35)
S.col_wall((-23.2, -5.6, DECK), (-17.8, -5.6, DECK), 2.0)
# bollards, capstan, anchor and chain, barrels and crates
for x, y in ((21, 3.2), (21, -3.2), (-24.5, 4.2), (-24.5, -4.2), (14, 5.4), (14, -5.4)):
    S.lathe("ext", [(0, 0), (0.22, 0), (0.15, 0.1), (0.13, 0.45), (0.22, 0.52), (0.19, 0.62), (0, 0.64)], "black", (x, y, DECK), 14)
S.lathe("ext", [(0, 0), (0.6, 0), (0.42, 0.25), (0.4, 0.8), (0.55, 0.95), (0, 1.0)], "rust", (22.5, 0, DECK), 20)
for i in range(16):
    x = 23.0 + i * 0.28
    S.lathe("ext", [(0.09, -0.03), (0.13, 0), (0.09, 0.03)], "rust", (min(x, 27.2), 0.35, DECK + 0.07), 10,
            rot=((math.pi / 2) if i % 2 else 0.0, 0, 0))
S.tube("ext", [(27.0, 0.6, DECK + 0.05), (28.0, 1.0, DECK - 0.3), (27.9, 1.3, 1.2), (28.2, 1.9, -0.3)], 0.07, "rust", 8)
for i, (x, y) in enumerate(((-16.5, 3.6), (-17.2, 4.1), (-16.4, 4.5), (17.5, -2.4), (18.3, -1.9))):
    S.barrel(x, y, DECK, mat="blue" if i % 2 else "rust", group="ext")
for x, y, s in ((17.0, 1.8, 0.85), (-23.0, 1.0, 0.8), (-22.1, 1.6, 0.6), (3.0, -4.6, 0.75)):
    S.crate(x, y, DECK, s, rot=S.rng.random(), group="ext")
S.wall_lamp("E", (MX1, 0.4), DECK + 2.1, group="ext")
S.wall_lamp("W", (BX0, -1.2), UP + 2.0, group="ext")
for x0, n in ((-25.5, 26), (2.0, 34)):
    for side in (-1, 1):
        S.icicles((x0, side * (half_beam(x0) - 0.02), DECK - 0.05), (x0 + 11, side * (half_beam(x0 + 11) - 0.02), DECK - 0.05), n // 2, 0.8, seed=int(x0) + side)

# ------------------------------------------------------------------ below: the hold
x0, x1, hw = HOLD
S.box("int", (x1 - x0 - 0.1, hw * 2 - 0.1, 0.04), ((x0 + x1) / 2, 0, LOW + 0.012), "wood_dark")
for x in (x0 + 0.5, x0 + 4.0, x0 + 7.5, x1 - 0.5):  # ribs
    for s in (-1, 1):
        S.box("props", (0.22, 0.2, DECK - 0.3 - LOW), (x, s * (hw - 0.09), (DECK - 0.3 + LOW) / 2), "steel_dark", r=0.05)
    if not (HH[0] - 0.3 < x < HH[1] + 0.3):
        S.box("props", (0.22, hw * 2 - 0.3, 0.16), (x, 0, DECK - 0.38), "steel_dark", r=0.04)
for x, y, s in ((2.0, 3.3, 1.0), (3.15, 3.4, 0.9), (2.1, 2.2, 0.7), (13.6, 3.2, 1.0), (13.7, 2.0, 0.85), (13.5, -3.4, 1.0),
                (12.4, 3.4, 0.8), (2.0, -3.4, 0.95)):
    S.crate(x, y, LOW + 0.03, s, rot=S.rng.random() * 0.4)
S.crate(2.05, 3.35, LOW + 0.88, 0.75, rot=0.5, mat="sage")
for i in range(5):
    S.barrel(4.6 + i * 0.66, 3.7, LOW + 0.03, mat=["blue", "rust", "ochre"][i % 3])
for i in range(4):
    S.ico("props", 0.45, (6.0 + i * 0.6, 1.2 + 0.3 * (i % 2), LOW + 0.28), "canvas", scale=(1, 1.1, 0.62), sub=2, rough=0.12, seed=i)
S.hanging_lamp(4.5, 0.2, DECK - 0.3, drop=0.3)
S.lamp(4.5, 0.2, 2.6, 26)
S.lamp(12.5, 0.6, 2.6, 20)
S.ico("lights", 0.07, (13.0, 0.6, DECK - 0.5), "amber", sub=2)

# ------------------------------------------------------------------ below: the engine room
x0, x1, hw = ENG
S.box("int", (x1 - x0 - 0.1, hw * 2 - 0.1, 0.04), ((x0 + x1) / 2, 0, LOW + 0.012), "steel_dark")
for y in (-0.9, 2.1):  # two big diesels
    S.box("props", (6.0, 1.7, 0.7), (-10.5, y, LOW + 0.35), "steel_dark", r=0.14)
    S.box("props", (5.6, 1.25, 0.9), (-10.5, y, LOW + 1.1), "sage", r=0.24)
    for i in range(6):
        x = -12.9 + i * 0.95
        S.cyl("props", 0.3, 0.42, (x, y, LOW + 1.5), "steel", 16, bevel=0.05)
        S.cyl("props", 0.13, 0.22, (x, y, LOW + 1.9), "brass", 12, bevel=0.03)
    S.tube("props", [(-13.2, y, LOW + 2.05), (-7.6, y, LOW + 2.05), (-6.6, y, LOW + 2.3), (-6.3, y, DECK - 0.3)], 0.2, "rust", 12)
    S.lathe("props", [(0, -0.16), (0.72, -0.14), (0.78, 0), (0.72, 0.14), (0, 0.16)], "red", (-13.7, y, LOW + 0.95), 28, rot=(0, math.pi / 2, 0))
    S.box("col", (6.6, 1.75, 2.4), (-10.6, y, LOW + 1.2), "col")
S.box("props", (0.5, 2.2, 1.5), (x1 - 0.45, -2.8, LOW + 0.75), "teal", r=0.08)
for i in range(3):
    for j in range(2):
        S.lathe("props", [(0, 0), (0.13, 0), (0.12, 0.04), (0, 0.045)], "cream", (x1 - 0.72, -3.5 + i * 0.6, LOW + 0.95 + j * 0.34), 16, rot=(0, -math.pi / 2, 0))
S.ico("lights", 0.04, (x1 - 0.73, -2.1, LOW + 1.4), "redlamp", sub=1)
S.tube("props", [(x0 + 0.3, 4.6, LOW + 2.4), (x1 - 0.3, 4.6, LOW + 2.4)], 0.13, "ochre", 10)
S.tube("props", [(x0 + 0.3, 4.6, LOW + 2.0), (x1 - 0.3, 4.6, LOW + 2.0)], 0.09, "teal", 10)
S.table(-17.6, 3.6, LOW + 0.03, 1.6, 0.8, 0.9, top="steel", leg="steel_dark")
for i in range(5):
    S.box("props", (0.06, 0.3, 0.05), (-18.1 + i * 0.27, 3.6, LOW + 0.96), "rust" if i % 2 else "steel_light", r=0.015, rot=(0, 0, S.rng.uniform(-0.7, 0.7)))
S.shelf(-6.2, 4.4, LOW + 0.03, w=1.5)
S.lamp(-10.5, 0.6, 2.8, 26)
S.lamp(-16.5, -1.0, 2.6, 22)
for x, y, z in ((-7.5, -4.85, 2.4), (-13.0, 4.85, 2.4)):  # caged lamps on the frames, so the diesels read
    S.box("props", (0.24, 0.08, 0.34), (x, y, z), "steel_dark", r=0.03)
    S.ico("lights", 0.1, (x, y - math.copysign(0.08, y), z), "amber", scale=(1, 0.8, 1.3), sub=2)
S.lamp(-12.0, -3.4, 2.6, 20)
for i, x in enumerate((-18.0, -14.6, -8.0, -6.0)):  # deck beams overhead
    if not (EH[0] - 0.2 < x < EH[1] + 0.2):
        S.box("props", (0.22, 9.7, 0.18), (x, 0, DECK - 0.39), "steel_dark", r=0.04)
for x, y in ((-10.5, 0.6), (-16.5, -1.0)):
    S.hanging_lamp(x, y, DECK - 0.3, drop=0.2)

# ------------------------------------------------------------------ the ice that holds her
for i in range(70):
    x = XS - 1 + (XB - XS + 2) * i / 70 + S.rng.uniform(-0.6, 0.6)
    for s in (-1, 1):
        y = s * (half_beam(max(XS, min(XB - 0.5, x))) * 0.98 + 0.3 + S.rng.random() * 1.1)
        if s == 1 and GANG[0] - 1.5 < x < GANG[1] + 1.5:
            continue
        S.ico("snow", 0.45 + S.rng.random() * 0.75, (x, y, 0.02), "snow", scale=(1.3, 1, 0.6), sub=1, rough=0.45,
              seed=i * 3 + s, flat=True, rot=(S.rng.random() * 0.5, S.rng.random() * 0.5, S.rng.random() * 3))
S.drift(8.0, -9.0, 9.0, 3.0, 1.6, seed=41)
S.drift(-20.0, 8.8, 6.0, 2.4, 1.1, seed=42)

S.finish(
    "fs_icebreaker.glb",
    {"ext": (2048, "frost"), "int": (1024, "frost_in"), "props": (1024, "frost_in")},
    preview=(
        ("ice_hero.png", (48, 46, 22), (-2, 0, 4), 34),
        ("ice_deck.png", (19, -1.0, 6.4), (-4, 2, 5.0), 22),
        ("ice_mess.png", (-1.4, -1.6, 5.7), (-10, 2.0, 4.4), 16),
        ("ice_bridge.png", (-6.9, 2.2, 8.9), (-1, -0.6, 7.8), 16),
        ("ice_hold.png", (2.2, -1.0, 2.2), (13, 1.0, 1.4), 16),
        ("ice_engine.png", (-5.8, -3.6, 2.4), (-15, 2.0, 1.2), 16),
    ),
    ground=80,
)
