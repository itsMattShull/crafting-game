"""Central Station: a long brick train hall under an arched iron and glass roof. The platforms and tracks are
at the bottom (floor 0 = world -16), with two trains still standing at them; a concourse hangs along the south
side at street level (local 6) with its stairs and footbridge down to the platforms.
Origin = map (-206, 441); floor level -16.

    DC_FAST=1 python dc_station.py --shots
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dc_common import *  # noqa: F403

S = City("dc_station", level=-16.0, seed=57)
HX, HY = 52.0, 20.0           # the hall walls
OX, OY = 58.0, 24.0           # the street deck round them
STREET, EAVES, RISE = 6.0, 14.0, 8.0
P = 0.9                       # platform height
BAYS = [-52.0 + 8.0 * i for i in range(14)]
rng = S.rng


def arc(t, off=0.0):
    """A point (y, z) on the roof curve; t = 0 at the south eaves, pi at the north."""
    return -math.cos(t) * (HY + off), EAVES + math.sin(t) * (RISE + off)


# ------------------------------------------------------------------ walls
for face, y in (("S", -HY), ("N", HY)):
    body = S.box(None, (HX * 2, 0.8, EAVES + 0.5), (0, y, (EAVES - 0.5) / 2), "brick_ochre", r=0.12)
    at_y = y - 0.4 if face == "S" else y + 0.4
    if face == "S":
        S.doorway(body, "S", (0, at_y), w=4.4, h=4.4, floor_z=STREET, frame="brass_bright", depth=0.8, step=False)
    for i, x in enumerate(range(-48, 49, 8)):
        if face == "S" and x == 0:
            continue
        S.arch_window(body, face, (x, at_y), 3.8, 5.6, STREET + 1.2, depth=0.8, broken=(i + (face == "N")) % 5 == 2)
    S.add("ext", body)
    out = -1 if face == "S" else 1
    for x in BAYS:
        S.box("ext", (1.1, 0.4, EAVES - STREET), (min(HX - 0.55, max(-HX + 0.55, x)), y + out * 0.5, (EAVES + STREET) / 2), "stone_pale", r=0.1)
        S.box("int", (0.7, 0.3, EAVES), (min(HX - 0.6, max(-HX + 0.6, x)), y - out * 0.5, EAVES / 2), "brick_red", r=0.06)
S.door_leaf("l", "S", (0, -HY - 0.4), 2.2, 4.4, STREET, "brick_teal", window=False)
S.door_leaf("r", "S", (0, -HY - 0.4), 2.2, 4.4, STREET, "brick_teal", window=False)

for face, x, n in (("W", -HX, -1), ("E", HX, 1)):
    body = S.box(None, (0.8, HY * 2 + 0.8, EAVES + 0.5), (x, 0, (EAVES - 0.5) / 2), "brick_ochre", r=0.12)
    for y in (-13.0, 0.0, 13.0):
        S.arch_window(body, face, (x + n * 0.4, y), 6.0, 7.0, STREET + 0.9, depth=0.8, broken=y == 13.0 and n > 0)
    S.add("ext", body)
    # tunnel mouths at the end of each track: a black recess in a stone ring
    for y in (-2.2, 2.2, 15.5):
        xi = x - n * 0.43
        S.prism("int", [(-1.75, 0.0), (1.75, 0.0), (1.75, 2.9)] + [(1.75 * math.cos(a), 2.9 + 1.75 * math.sin(a)) for a in (math.pi * k / 10 for k in range(1, 10))] + [(-1.75, 2.9)],
                0.06, "black", (xi, y, 0), rot=(0, 0, math.pi / 2))
        ring = [(xi - n * 0.05, y - 1.9, 0.0)] + [(xi - n * 0.05, y - 1.9 * math.cos(a), 2.9 + 1.9 * math.sin(a)) for a in (math.pi * k / 12 for k in range(13))] + [(xi - n * 0.05, y + 1.9, 0.0)]
        S.tube("int", ring, 0.2, "stone_pale", 8)
    # the glazed fan above the end wall, under the roof curve
    pts = [arc(math.pi * k / 16) for k in range(17)]
    for k in range(16):
        (ya, za), (yb, zb) = pts[k], pts[k + 1]
        if not (n < 0 and k in (4, 5, 11)):
            S.quad("glass", [(x, ya, EAVES + 0.05), (x, yb, EAVES + 0.05), (x, yb, zb - 0.1), (x, ya, za - 0.1)], "glass")
        if 0 < k:
            S.tube("ext", [(x, ya, EAVES), (x, ya, za)], 0.07, "red_steel", 6)
    S.tube("ext", [(x, y_, z_) for y_, z_ in pts], 0.26, "stone_pale", 8)
    S.tube("ext", [(x, y_, EAVES + (z_ - EAVES) * 0.55) for y_, z_ in pts], 0.08, "red_steel", 6)

S.cornice((-HX - 0.4, HX + 0.4, -HY - 0.4, HY + 0.4), EAVES + 0.1, out=0.4, h=0.55)
S.cornice((-HX - 0.4, HX + 0.4, -HY - 0.4, HY + 0.4), STREET - 0.2, out=0.3, h=0.45)

# ------------------------------------------------------------------ the roof: ribs, purlins, slate and glass
for x in BAYS:
    S.tube("ext", [(x, *arc(math.pi * k / 24)) for k in range(25)], 0.2, "red_steel", 8)
    S.tube("ext", [(x, *arc(math.pi * k / 24, -1.1)) for k in range(1, 24)], 0.08, "red_steel", 6)
    for k in range(2, 23, 2):
        S.tube("ext", [(x, *arc(math.pi * k / 24, -1.1)), (x, *arc(math.pi * (k + 1) / 24)), (x, *arc(math.pi * (k + 2) / 24, -1.1))], 0.045, "red_steel", 5)
STEPS = 16
for k in range(STEPS + 1):
    t = math.pi * k / STEPS
    S.tube("ext", [(-HX, *arc(t, 0.12)), (HX, *arc(t, 0.12))], 0.09, "steel_dark", 6)
for k in range(STEPS):
    (ya, za), (yb, zb) = arc(math.pi * k / STEPS, 0.2), arc(math.pi * (k + 1) / STEPS, 0.2)
    ln = math.hypot(yb - ya, zb - za)
    pitch = math.atan2(zb - za, yb - ya)
    low = k < 4 or k >= STEPS - 4
    for x in BAYS[:-1]:
        roll = rng.random()
        if low:
            if roll < 0.07:
                continue
            S.box("ext", (7.9, ln + 0.06, 0.09), (x + 4, (ya + yb) / 2, (za + zb) / 2), "slate" if roll < 0.9 else "slate_red",
                  r=0.02, rot=(pitch, 0, 0))
        else:
            for j in range(3):
                if rng.random() < 0.16:
                    continue
                a, b = x + j * 2.67 + 0.05, x + (j + 1) * 2.67 - 0.05
                S.quad("glass", [(a, ya, za), (b, ya, za), (b, yb, zb), (a, yb, zb)], "glass")
            for j in (1, 2):
                S.tube("ext", [(x + j * 2.67, ya, za), (x + j * 2.67, yb, zb)], 0.035, "steel_dark", 4)

# ------------------------------------------------------------------ the floor, platforms and tracks
S.slab((-HX + 0.3, HX - 0.3, -HY + 0.3, HY - 0.3), 0.06, "asphalt", thick=0.3, group="int")
for y0_, y1_, edge in ((-HY + 0.4, -3.75, -3.95), (3.75, 11.0, None)):
    S.box("int", (92.0, y1_ - y0_, P), (0, (y0_ + y1_) / 2, P / 2), "concrete", r=0.06)
    for e in ((y1_ - 0.2,) if edge else (y0_ + 0.2, y1_ - 0.2)):
        S.box("int", (92.0, 0.4, 0.08), (0, e, P + 0.01), "stone_pale", r=0.02)
        S.box("int", (92.0, 0.12, 0.02), (0, e + (-0.45 if e > (y0_ + y1_) / 2 else 0.45), P + 0.005), "ochre")
    for s in (-1, 1):
        y = max(y0_, -11.0) if y0_ < 0 else y0_
        S.stairs((s * 49.6, (y + y1_) / 2, 0.06), (s * 46.0, (y + y1_) / 2, P), min(6.0, y1_ - y - 0.6), mat="stone_pale", group="int", rails=(False, False))
for y in (-2.2, 2.2, 15.5):
    for s in (-0.75, 0.75):
        S.box("int", (HX * 2 - 1.0, 0.08, 0.14), (0, y + s, 0.21), "steel", r=0.02)
    for i in range(127):
        S.box("int", (0.24, 2.3, 0.1), (-50.4 + i * 0.8, y + rng.uniform(-0.04, 0.04), 0.1), "wood_dark")
    for s in (-1, 1):
        S.box("int", (0.5, 2.2, 0.5), (s * 50.2, y, 0.62), "red_steel", r=0.08)
        for d in (-0.75, 0.75):
            S.cyl("int", 0.2, 0.2, (s * 49.9, y + d, 0.62), "steel_dark", 10, rot=(0, -s * math.pi / 2, 0))

# ------------------------------------------------------------------ the concourse, its stairs and the footbridge
S.slab((-HX + 0.4, HX - 0.4, -HY + 0.4, -11.0), STREET, "marble", thick=0.45, group="int")
for x in range(-48, 49, 8):
    S.column(x, -11.5, P, STREET - 0.45, r=0.22, mat="red_steel", group="int")
    S.box("int", (0.3, 8.8, 0.4), (x, -15.4, STREET - 0.62), "red_steel", r=0.05)
for s in (-1, 1):
    S.slab((s * 13 - 2.0, s * 13 + 2.0, -11.05, -8.3), STREET, "marble", thick=0.45, group="int")
    S.column(s * 11.6, -8.6, P, STREET - 0.45, r=0.2, mat="red_steel", group="int")
    S.stairs((s * 25.0, -9.6, P), (s * 15.0, -9.6, STREET), 2.3, mat="stone_pale", group="int", rails=(True, True))
    S.rail([(s * 15.0, -8.35, STREET), (s * 11.05, -8.35, STREET), (s * 11.05, -11.0, STREET)], group="int", mat="brass_bright")
for a, b in ((-HX + 0.5, -15.0), (-11.05, -1.7), (1.7, 11.05), (15.0, HX - 0.5)):
    S.rail([(a, -11.05, STREET), (b, -11.05, STREET)], group="int", mat="brass_bright")
S.slab((-1.7, 1.7, -11.05, 9.3), STREET, "wood", thick=0.28, group="int")
for x in (-1.75, 1.75):
    S.box("int", (0.2, 20.3, 0.55), (x, -0.9, STREET - 0.45), "red_steel", r=0.05)
for y in (-7.0, -4.3, 4.3, 8.9):
    for x in (-1.5, 1.5):
        S.tube("int", [(x, y, P), (x, y, STREET - 0.3)], 0.13, "red_steel", 10)
        S.box("col", (0.3, 0.3, STREET - P), (x, y, (STREET + P) / 2), "col")
S.rail([(-1.7, -11.0, STREET), (-1.7, 9.3, STREET), (1.7, 9.3, STREET)], group="int", mat="red_steel")
S.rail([(1.7, -11.0, STREET), (1.7, 6.4, STREET)], group="int", mat="red_steel")
S.stairs((12.2, 7.9, P), (1.7, 7.9, STREET), 2.4, mat="stone_pale", group="int", rails=(True, True))

# ------------------------------------------------------------------ the trains


def carriage(cx, cy, side, stripe="cream", length=18.0):
    """A carriage you can walk into: two doorways on the `side` ('S' or 'N') that faces its platform."""
    x0, x1 = cx - length / 2, cx + length / 2
    S.box("props", (length, 2.9, 0.16), (cx, cy, P - 0.02), "wood_dark", r=0.03)
    for face, dy in (("S", -1.42), ("N", 1.42)):
        openings = [(u - 0.65, u + 0.65, P, P + 2.2) for u in (3.2, length - 3.2)] if face == side else []
        wins = [u for u in (1.3, 3.2, 5.3, 7.2, 9.0, 10.8, 12.7, 14.8, 16.7) if not (face == side and u in (3.2, 14.8))]
        openings += [(u - 0.65, u + 0.65, P + 1.05, P + 2.0) for u in wins]
        S.wall((x0, cy + dy), (x1, cy + dy), P, P + 2.5, "train", t=0.12, openings=openings, group="props", r=0.03)
        out = -0.07 if face == "S" else 0.07
        S.wall((x0, cy + dy + out), (x1, cy + dy + out), P + 0.72, P + 0.92, stripe, t=0.03,
               openings=[(o[0], o[1], 0, 9) for o in openings if o[2] == P], group="props", r=0.01)
        for u in wins:
            if rng.random() > 0.35:
                S.quad("glass", [(x0 + u - 0.65, cy + dy, P + 1.05), (x0 + u + 0.65, cy + dy, P + 1.05), (x0 + u + 0.65, cy + dy, P + 2.0), (x0 + u - 0.65, cy + dy, P + 2.0)], "pane")
    for x in (x0 + 0.06, x1 - 0.06):
        S.wall((x, cy - 1.36), (x, cy + 1.36), P, P + 2.5, "train", t=0.12, openings=[(0.8, 1.92, P, P + 2.1)], group="props", r=0.03)
    S.box("props", (length + 0.3, 3.2, 0.5), (cx, cy, P + 2.68), "train", r=0.24)
    S.box("props", (length - 1.0, 1.8, 0.2), (cx, cy, P + 3.0), "steel_dark", r=0.09)
    S.box("props", (length - 0.4, 2.7, 0.3), (cx, cy, P - 0.24), "steel_dark", r=0.08)
    for bx_ in (x0 + 3.2, x1 - 3.2):
        S.box("props", (3.4, 2.0, 0.22), (bx_, cy, 0.5), "black", r=0.06)
        for dx in (-1.1, 1.1):
            for dy in (-0.75, 0.75):
                S.lathe("props", [(0, -0.07), (0.34, -0.07), (0.34, 0.03), (0.4, 0.05), (0.4, 0.09), (0, 0.09)], "steel", (bx_ + dx, cy + dy, 0.62), 16, rot=(math.pi / 2, 0, 0))
    far = 0.9 if side == "S" else -0.9  # the aisle between stays wider than a person
    for u in (5.3, 7.2, 9.0, 10.8, 12.7):
        for dy in (far, -far):
            S.box("props", (0.6, 0.8, 0.14), (x0 + u, cy + dy, P + 0.5), "cloth_red", r=0.05)
            S.box("props", (0.14, 0.8, 0.75), (x0 + u + 0.33, cy + dy, P + 0.9), "cloth_red", r=0.05)
            S.box("props", (0.4, 0.7, 0.4), (x0 + u, cy + dy, P + 0.24), "steel_dark")
    S.tube("props", [(x0 + 0.4, cy, P + 2.35), (x1 - 0.4, cy, P + 2.35)], 0.02, "brass_bright", 6)
    for u in (4.5, 9.0, 13.5):
        S.ico("lights", 0.09, (x0 + u, cy, P + 2.4), "amber", scale=(1.6, 1, 0.6), sub=2)


carriage(-27.0, -2.2, "S")
carriage(-8.3, -2.2, "S")
carriage(24.0, 2.2, "N", stripe="ochre")
# a third one left on the far road, its windows gone
for cx, ln in ((-14.0, 17.0),):
    S.box("props", (ln, 2.9, 2.5), (cx, 15.5, 2.2), "train", r=0.45)
    S.box("props", (ln - 1.0, 2.98, 0.8), (cx, 15.5, 2.55), "black", r=0.12)
    for i in range(9):
        S.box("props", (0.16, 3.04, 0.82), (cx - ln / 2 + 1.4 + i * 1.78, 15.5, 2.55), "train", r=0.04)
    S.box("props", (ln - 0.6, 2.6, 0.5), (cx, 15.5, 0.78), "steel_dark", r=0.1)

# ------------------------------------------------------------------ furniture, clock, boards, lamps
for x in (-38.0, -18.0, 18.0, 38.0):
    S.bench(x, 7.4, P, rot=math.pi if x < 0 else 0.0, w=3.0)
    S.bench(x + 3.0, -15.0, P, rot=0.0, w=3.0)
    S.bench(x, -17.4, STREET, rot=math.pi, w=3.0)
for x in (-40.0, -20.0, 20.0, 40.0):
    S.lantern_post(x, -7.0, P, h=3.6, group="props")
    S.lantern_post(x, 9.6, P, h=3.6, group="props")
for x in (-30.0, 30.0):
    # ticket booths on the concourse
    S.box("props", (5.0, 2.4, 1.1), (x, -17.6, STREET + 0.55), "wood_dark", r=0.08)
    S.box("props", (5.2, 2.6, 0.22), (x, -17.6, STREET + 2.75), "brick_teal", r=0.08)
    for u in (-2.4, -0.8, 0.8, 2.4):
        S.tube("props", [(x + u, -16.45, STREET + 1.1), (x + u, -16.45, STREET + 2.7)], 0.05, "brass_bright", 8)
    S.sign("TICKETS", (x, -16.28, STREET + 2.75), 0.34, "N", "cream", group="props")
S.tube("props", [(0, -11.6, EAVES + 4.0), (0, -11.6, STREET + 4.4)], 0.05, "brass_bright", 8)
S.box("props", (1.5, 1.5, 1.5), (0, -11.6, STREET + 3.7), "brick_teal", r=0.22)
for face, dx, dy in (("S", 0, -0.77), ("N", 0, 0.77), ("W", -0.77, 0), ("E", 0.77, 0)):
    rx, ry = math.pi / 2, {"S": 0.0, "N": math.pi, "W": -math.pi / 2, "E": math.pi / 2}[face]
    S.lathe("lights", [(0, 0.0), (0.56, 0.0), (0, 0.02)], "cream", (dx, -11.6 + dy, STREET + 3.7), 24, rot=(rx, 0, ry))
    for a, ln in ((0.55, 0.3), (-1.9, 0.46)):
        ux, uy = math.cos(ry), math.sin(ry)
        S.tube("props", [(dx * 1.05, -11.6 + dy * 1.05, STREET + 3.7), (dx * 1.05 + ux * math.sin(a) * ln, -11.6 + dy * 1.05 + uy * math.sin(a) * ln, STREET + 3.7 + math.cos(a) * ln)], 0.028, "black", 5)
S.box("props", (9.0, 0.16, 2.6), (-12.0, -HY + 0.56, STREET + 3.4 - 0.9), "black", r=0.05)
S.sign("DEPARTURES", (-12.0, -HY + 0.66, STREET + 3.45), 0.34, "N", "brass_bright", group="props")
for row in range(5):
    u = -4.1
    while u < 3.8:
        ln = 0.3 + rng.random() * 0.7
        S.box("props", (min(ln, 4.2 - u), 0.02, 0.16), (-12.0 + u + ln / 2, -HY + 0.66, STREET + 2.95 - row * 0.33), "cream" if row % 2 else "ochre")
        u += ln + 0.22
for _ in range(30):
    x = rng.uniform(-42, 42)
    y = rng.choice([rng.uniform(-18, -12), rng.uniform(-9, -5), rng.uniform(5, 10)])
    z = STREET if y < -11 and rng.random() < 0.5 else P
    if rng.random() < 0.5:
        S.box("props", (rng.uniform(0.4, 0.8), rng.uniform(0.25, 0.45), rng.uniform(0.3, 0.55)), (x, y, z + 0.2), rng.choice(["cloth_blue", "cloth_red", "wood", "ochre", "cloth_green"]), r=0.08, rot=(0, 0, rng.uniform(0, 3)))
    else:
        S.paper(x, y, z + 0.01, rot=rng.uniform(0, 3))
for x, y in ((-34.0, -8.0), (6.0, -16.0), (34.0, 8.0), (-44.0, 13.0)):
    S.weed(x, y, P if y < 11 else 0.06, n=8, h=1.6, r=1.4)
S.rubble(36.0, -2.2, 0.1, 4.0, 1.6, 22, group="props")
S.rubble(20.0, 15.5, 0.1, 6.0, 2.0, 28, group="props")

# ------------------------------------------------------------------ the street front and the deck round it
S.box("ext", (13.0, 1.0, 3.4), (0, -HY - 0.25, EAVES + 1.5), "brick_cream", r=0.12)
S.prism("ext", [(-7.2, 0), (7.2, 0), (0, 3.2)], 1.0, "brick_cream", (0, -HY - 0.25, EAVES + 3.2), r=0.1)
S.sign("CENTRAL  STATION", (0, -HY - 0.8, EAVES + 1.3), 1.05, "S", "brass_bright")
S.lathe("ext", [(0, 0), (1.25, 0), (1.25, 0.1), (1.05, 0.18), (1.03, 0.09), (0, 0.09)], "brass_bright", (0, -HY - 0.74, EAVES + 3.9), 32, rot=(math.pi / 2, 0, 0))
S.lathe("lights", [(0, 0.11), (1.0, 0.11)], "cyan", (0, -HY - 0.74, EAVES + 3.9), 32, rot=(math.pi / 2, 0, 0))
for a, ln in ((-1.1, 0.55), (0.4, 0.85)):
    S.tube("ext", [(0, -HY - 0.9, EAVES + 3.9), (math.sin(a) * ln, -HY - 0.9, EAVES + 3.9 + math.cos(a) * ln)], 0.045, "black", 6)
S.box("ext", (8.0, 3.0, 0.24), (0, -HY - 1.8, STREET + 4.9), "copper", r=0.08)
for x in (-3.6, 3.6):
    S.column(x, -HY - 3.0, STREET, STREET + 4.8, r=0.2, mat="red_steel")
S.slab((-OX, OX, -OY, OY), STREET, "stone_pale", holes=[(-HX - 0.2, HX + 0.2, -HY - 0.2, HY + 0.2)], thick=0.45, group="ext")
for a, b in (((-OX, -OY + 0.3), (OX, -OY + 0.3)), ((-OX, OY - 0.3), (OX, OY - 0.3)), ((-OX + 0.3, -OY), (-OX + 0.3, OY)), ((OX - 0.3, -OY), (OX - 0.3, OY))):
    S.wall(a, b, -0.4, STREET - 0.45, "concrete", t=0.6)
for x in (-40.0, -20.0, -8.0, 8.0, 20.0, 40.0):
    S.lantern_post(x, -OY + 0.8, STREET, h=3.4)

for x, y, z, w in ((-28.0, -7.0, 4.6, 70), (28.0, 7.0, 4.6, 70), (-8.0, -15.0, 4.6, 40), (-30.0, -16.0, STREET + 3.6, 50), (30.0, -16.0, STREET + 3.6, 50), (0.0, -12.0, STREET + 2.4, 60)):
    S.lamp(x, y, z, w)

S.finish(
    "dc_station.glb",
    {"ext": (2048, "drowned"), "int": (2048, "drowned_in"), "props": (1024, "drowned_in")},
    preview=(
        ("stat_hero.png", (-70, -84, 52), (0, 0, 8), 34),
        ("stat_hall.png", (-48.0, -15.0, STREET + 2.2), (-4, 2, STREET - 0.5), 18),
        ("stat_platform.png", (-41.0, -7.2, P + 1.7), (-10, -4.5, P + 1.5), 20),
        ("stat_car.png", (-35.0, -2.4, P + 1.75), (-22, -1.9, P + 1.3), 16),
    ),
    ground=130, water=11.0,
)
