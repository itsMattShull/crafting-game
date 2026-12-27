"""Drowned City arrival: the Ferry Terminal hall (ticket hall, waiting room, harbour office), its clock tower,
the cars stranded in the queue lanes and the lamp over the arrival crate. Origin = where the Ark sets down, so
game (x, z) = model (x, -y); floor level +5.

    DC_FAST=1 python dc_ferry.py --shots
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dc_common import *  # noqa: F403

S = City("dc_ferry", level=5.0, seed=11)
FZ = 0.15
CX, CY, W, D, H = 48.0, 33.0, 40.0, 22.0, 5.6
SO, NO, WE, EA = CY - D / 2, CY + D / 2, CX - W / 2, CX + W / 2

# ------------------------------------------------------------------ the hall
body = S.shell(CX, CY, W, D, H, "brick_ochre", "plaster", floor_z=FZ, t=0.45, r=0.8, floor_mat="stone_pale")
# the roof slab opens along the middle for the barrel vault
S.cut(body, S.box(None, (W - 6, D - 4, 1.4), (CX, CY, H + 0.2), "plaster", r=0.2))
DOOR_X = 46.0
S.doorway(body, "S", (DOOR_X, SO), w=3.2, h=3.0, floor_z=FZ, frame="stone_pale", depth=0.45, step=False)
S.doorway(body, "W", (WE, CY - 3), w=1.6, h=2.5, floor_z=FZ, frame="stone_pale", depth=0.45, step=False)
for x in (31.6, 36.4, 41.2, 52.0, 56.8, 61.6):
    S.arch_window(body, "S", (x, SO), 2.5, 3.7, 1.0, depth=0.45, broken=x == 61.6)
for x in (33.0, 39.0, 45.0, 51.0, 57.0, 63.6):
    S.arch_window(body, "N", (x, NO), 2.2, 3.2, 1.4, depth=0.45, broken=x == 39.0)
for y in (CY + 2.0, CY + 7.5):
    S.arch_window(body, "W", (WE, y), 2.3, 3.4, 1.2, depth=0.45)
for y in (CY - 6, CY + 0.5, CY + 7):
    S.arch_window(body, "E", (EA, y), 2.3, 3.4, 1.2, depth=0.45)
S.finish_shell(body, ["plaster"])
S.door_leaf("l", "S", (DOOR_X, SO), 1.6, 3.0, FZ, "brick_teal", offset=0.0)
S.door_leaf("r", "S", (DOOR_X, SO), 1.6, 3.0, FZ, "brick_teal", offset=0.0)

# pilasters between the windows, a tiled skirting and a stone cornice
for x in (29.2, 34.0, 38.8, 43.4, 48.8, 54.4, 59.2, 64.0, 66.8):
    S.box("ext", (0.55, 0.22, H + 0.1), (x, SO - 0.04, (H + 0.1) / 2), "brick_red", r=0.07)
    S.box("ext", (0.75, 0.32, 0.24), (x, SO - 0.05, H - 0.15), "stone_pale", r=0.05)
for face, at, ln, along in (("S", (37.0, SO), 14.6, 0), ("S", (58.0, SO), 20.6, 0), ("N", (CX, NO), W - 1.4, 0),
                            ("E", (EA, CY), D - 1.4, 0), ("W", (WE, CY + 4.6), D - 11.6, 0), ("W", (WE, CY - 7.5), 5.6, 0)):
    S.wall_box("ext", face, at, along, 0.03, 0.45, (ln, 0.08, 0.66), "tile_teal", r=0.02)
    S.wall_box("ext", face, at, along, 0.05, 0.82, (ln, 0.1, 0.09), "stone_pale", r=0.02)
S.cornice((WE, EA, SO, NO), H + 0.05, out=0.3, h=0.34)
S.parapet((WE, EA, SO, NO), H + 0.22, "brick_ochre", h=0.75, t=0.4)
# the name over the doors
S.box("ext", (11.6, 0.2, 1.15), (DOOR_X, SO - 0.16, 5.95), "tile_blue", r=0.08)
S.sign("FERRY  TERMINAL", (DOOR_X, SO - 0.28, 5.95), 0.8, "S", "cream")
# entrance canopy on two brass-capped posts
S.box("ext", (6.4, 2.2, 0.18), (DOOR_X, SO - 1.05, 3.62), "copper", r=0.07)
for s in (-1, 1):
    S.column(DOOR_X + s * 2.9, SO - 1.9, 0.0, 3.55, r=0.13, mat="red_steel")
S.wall_lamp("S", (DOOR_X - 2.3, SO), 2.6, group="ext")
S.wall_lamp("S", (DOOR_X + 2.3, SO), 2.6, group="ext")

# ------------------------------------------------------------------ the barrel vault, with a glazed ridge
VY0, VY1, RISE, VZ = CY - (D - 4) / 2 - 0.35, CY + (D - 4) / 2 + 0.35, 3.7, H + 0.2
half = (VY1 - VY0) / 2
L = W - 5.4


def arc(t, grow=0.0):
    return (math.cos(t) * (half + grow), VZ + math.sin(t) * (RISE + grow))


def shell_arc(t0, t1, inner, outer, mat, group, length, x=CX, n=14):
    pts = [arc(t0 + (t1 - t0) * i / n, outer) for i in range(n + 1)]
    pts += [arc(t1 - (t1 - t0) * i / n, inner) for i in range(n + 1)]
    S.prism(group, pts, length, mat, (x, CY, 0), rot=(0, 0, math.pi / 2), r=0.0)


GAP0, GAP1 = math.radians(72), math.radians(108)
for t0, t1 in ((0.0, GAP0), (GAP1, math.pi)):
    shell_arc(t0, t1, 0.0, 0.14, "copper", "ext", L)
    shell_arc(t0, t1, -0.06, 0.0, "wood_pale", "int", L - 0.1)
# standing seams outside, iron ribs inside
for i in range(19):
    x = CX - L / 2 + 0.3 + i * (L - 0.6) / 18
    for t0, t1 in ((0.04, GAP0), (GAP1, math.pi - 0.04)):
        S.tube("ext", [(x, CY + arc(t0 + (t1 - t0) * j / 8, 0.16)[0], arc(t0 + (t1 - t0) * j / 8, 0.16)[1]) for j in range(9)], 0.035, "copper", 5)
    if i % 2 == 0:
        S.tube("int", [(x, CY + arc(math.pi * j / 16, -0.14)[0], arc(math.pi * j / 16, -0.14)[1]) for j in range(17)], 0.09, "red_steel", 8)
        S.tube("int", [(x, VY0 + 0.3, VZ + 0.25), (x, VY1 - 0.3, VZ + 0.25)], 0.05, "red_steel", 6)
        for k in range(1, 6):
            t = math.pi * k / 6
            S.tube("int", [(x, CY + arc(t, -0.14)[0] * 0.0 + math.cos(t) * half * 0.55, VZ + 0.25), (x, CY + arc(t, -0.14)[0], arc(t, -0.14)[1])], 0.028, "red_steel", 5)
# skylight
for i in range(12):
    x0 = CX - L / 2 + i * L / 12
    a, b = arc(GAP0, 0.1), arc(GAP1, 0.1)
    top = arc(math.pi / 2, 0.55)
    S.tube("ext", [(x0, CY + a[0], a[1]), (x0, CY, top[1]), (x0, CY + b[0], b[1])], 0.05, "steel_dark", 6)
    if i not in (3, 8):  # two panes are gone
        for p0, p1 in ((a, (0.0, top[1])), ((0.0, top[1]), b)):
            import bmesh as _bm
            bm = _bm.new()
            vs = [bm.verts.new((x0 + 0.05, CY + p0[0], p0[1])), bm.verts.new((x0 + L / 12 - 0.05, CY + p0[0], p0[1])),
                  bm.verts.new((x0 + L / 12 - 0.05, CY + p1[0], p1[1])), bm.verts.new((x0 + 0.05, CY + p1[0], p1[1]))]
            bm.faces.new(vs)
            S.mesh("glass", bm, "pane", name="sky")
S.tube("ext", [(CX - L / 2, CY, arc(math.pi / 2, 0.55)[1]), (CX + L / 2, CY, arc(math.pi / 2, 0.55)[1])], 0.09, "steel_dark", 8)
# the vault's end walls, each with a round window
for s in (-1, 1):
    x = CX + s * (L / 2 - 0.14)
    pts = [arc(math.pi * i / 24, 0.05) for i in range(25)]
    gable = S.prism(None, pts, 0.32, "brick_ochre", (x, CY, 0), rot=(0, 0, math.pi / 2), r=0.0)
    S.cut(gable, S.cyl(None, 1.35, 1.4, (x - 0.7, CY, VZ + 1.75), "stone_pale", seg=32, rot=(0, math.pi / 2, 0)))
    S.add("ext", gable)
    for r_, m in ((1.38, "stone_pale"), (0.55, "steel_dark")):
        S.tube("ext", [(x + s * 0.18, CY + math.cos(TAU * i / 32) * r_, VZ + 1.75 + math.sin(TAU * i / 32) * r_) for i in range(33)], 0.07, m, 8)
    for i in range(8):
        a = TAU * i / 8
        S.tube("ext", [(x + s * 0.12, CY + math.cos(a) * 0.55, VZ + 1.75 + math.sin(a) * 0.55),
                       (x + s * 0.12, CY + math.cos(a) * 1.35, VZ + 1.75 + math.sin(a) * 1.35)], 0.035, "steel_dark", 5)

# ------------------------------------------------------------------ clock tower at the south-west corner
TX, TY, TH = WE - 1.6, SO + 2.4, 12.5
S.box("ext", (3.6, 3.6, TH), (TX, TY, TH / 2), "brick_ochre", r=0.3)
S.box("ext", (4.0, 4.0, 0.5), (TX, TY, 0.25), "stone_pale", r=0.1)
for z in (H + 0.05, 9.0, TH):
    S.box("ext", (4.05, 4.05, 0.3), (TX, TY, z), "stone_pale", r=0.08)
for face, at in (("S", (TX, TY - 1.8)), ("W", (TX - 1.8, TY))):
    for z in (2.4, 6.9):
        S.wall_box("ext", face, at, 0, -0.02, z, (0.6, 0.12, 1.4), "black", r=0.05)
        S.wall_box("ext", face, at, 0, 0.05, z - 0.78, (0.86, 0.2, 0.12), "stone_pale", r=0.03)
for face, n_, rz in (("S", (0, -1), 0.0), ("W", (-1, 0), -math.pi / 2), ("N", (0, 1), math.pi), ("E", (1, 0), math.pi / 2)):
    p = Vector((TX + n_[0] * 1.82, TY + n_[1] * 1.82, 10.7))
    S.lathe("ext", [(0, 0), (1.12, 0), (1.12, 0.08), (0.98, 0.14), (0.96, 0.07), (0, 0.07)], "brass_bright", tuple(p), 32,
            rot=(math.pi / 2, 0, rz))
    S.lathe("lights", [(0, 0.085), (0.95, 0.085)], "amber" if face == "S" else "cyan", tuple(p), 32, rot=(math.pi / 2, 0, rz))
    tg = Vector((-n_[1], n_[0], 0))
    o = Vector((n_[0], n_[1], 0)) * 0.13
    for ang, ln, wdt in ((2.2, 0.55, 0.08), (-0.35, 0.8, 0.055)):  # stopped at the hour of the flood
        q = p + o + tg * (math.sin(ang) * ln / 2) + Vector((0, 0, math.cos(ang) * ln / 2))
        S.tube("ext", [tuple(p + o), tuple(q + tg * math.sin(ang) * ln / 2 + Vector((0, 0, math.cos(ang) * ln / 2)))], wdt / 2, "black", 6)
    for i in range(12):
        a = TAU * i / 12
        q = p + o * 0.8 + tg * (math.sin(a) * 0.8) + Vector((0, 0, math.cos(a) * 0.8))
        S.ico("ext", 0.05, tuple(q), "black", sub=1)
S.lathe("ext", [(2.75, 0.0), (2.2, 0.35), (1.0, 1.7), (0.22, 3.1), (0.1, 3.5), (0, 3.6)], "copper", (TX, TY, TH + 0.1), 4,
        rot=(0, 0, math.pi / 4), sharp=30)
S.tube("ext", [(TX, TY, TH + 3.6), (TX, TY, TH + 5.2)], 0.06, "brass_bright", 6)
S.ico("lights", 0.22, (TX, TY, TH + 5.25), "amber", sub=2)

# ------------------------------------------------------------------ ticket hall (west)
for i in range(3):
    x = 32.4 + i * 3.4
    S.box("props", (3.2, 1.0, 1.05), (x, NO - 3.6, FZ + 0.52), "wood_dark", r=0.06)
    S.box("props", (3.3, 1.14, 0.09), (x, NO - 3.6, FZ + 1.08), "marble", r=0.02)
    S.box("props", (3.2, 0.12, 0.6), (x, NO - 3.42, FZ + 2.45), "brick_teal", r=0.03)
    for s in (-1.55, 1.55):
        S.box("props", (0.12, 0.16, 1.65), (x + s, NO - 3.42, FZ + 1.9), "brass_bright", r=0.03)
    for k in range(9):
        S.tube("props", [(x - 1.2 + k * 0.3, NO - 3.42, FZ + 1.55), (x - 1.2 + k * 0.3, NO - 3.42, FZ + 2.15)], 0.012, "brass_bright", 5)
    S.sign(f"TICKETS {i + 1}", (x, NO - 3.5, FZ + 2.46), 0.3, "S", "cream", group="props")
    S.chair(x, NO - 2.4, FZ, rot=0.0, seat="cloth_red")
    S.paper(x - 0.5, NO - 3.7, FZ + 1.13, rot=0.3)
# departure board on the west wall
bx = WE + 0.55
S.box("props", (0.16, 5.0, 2.5), (bx, CY + 4.6, 3.45), "black", r=0.05)
S.sign("DEPARTURES", (bx + 0.1, CY + 4.6, 4.42), 0.36, "E", "brass_bright", group="props")
for row in range(5):
    z = 3.95 - row * 0.34
    u = CY + 2.4
    while u < CY + 6.8:
        ln = 0.18 + S.rng.random() * 0.5
        S.box("lights" if row == 0 else "props", (0.02, ln, 0.13), (bx + 0.095, u + ln / 2, z), "amber" if row == 0 else "cream")
        u += ln + 0.12
# queue rails and a luggage cart
for x in (33.0, 36.4, 39.8):
    for y in (NO - 6.8, NO - 5.0):
        S.cyl("props", 0.045, 1.0, (x, y, FZ), "brass_bright", 10)
        S.ico("props", 0.07, (x, y, FZ + 1.04), "brass_bright", sub=2)
    S.tube("props", [(x, NO - 6.8, FZ + 0.92), (x, NO - 5.9, FZ + 0.74), (x, NO - 5.0, FZ + 0.92)], 0.025, "cloth_red", 6)
S.box("props", (1.6, 0.9, 0.1), (34.0, SO + 3.0, FZ + 0.34), "red_steel", r=0.04)
for sx in (-0.65, 0.65):
    for sy in (-0.36, 0.36):
        S.lathe("props", [(0, -0.05), (0.14, -0.05), (0.14, 0.05), (0, 0.05)], "rubber", (34.0 + sx, SO + 3.0 + sy, FZ + 0.14), 14, rot=(math.pi / 2, 0, 0))
for i, (dx, m) in enumerate(((-0.4, "cloth_blue"), (0.2, "wood"), (0.35, "cloth_green"))):
    S.box("props", (0.75, 0.55, 0.3), (34.0 + dx, SO + 3.0, FZ + 0.55 + i * 0.3), m, r=0.09, rot=(0, 0, 0.2 * (i - 1)))

# ------------------------------------------------------------------ waiting room (middle)
for row, y in enumerate((SO + 6.0, SO + 9.0, SO + 12.0)):
    for x in (48.0, 52.0, 56.2):
        if not (row == 2 and x == 52.0):
            S.bench(x, y, FZ, rot=math.pi if row % 2 else 0.0, w=2.8)
S.bench(52.6, SO + 13.3, FZ, rot=0.45, w=2.8)  # one shoved aside
S.barrel(58.8, SO + 2.0, FZ, r=0.28, h=0.8, mat="red")
S.crate(59.6, SO + 2.6, FZ, 0.55, rot=0.2)
# a model of the river ferry in a glass case, the pride of the hall
S.box("props", (3.0, 1.2, 0.85), (50.0, NO - 2.0, FZ + 0.42), "wood_dark", r=0.08)
S.box("props", (2.3, 0.55, 0.34), (50.0, NO - 2.0, FZ + 1.06), "red_steel", r=0.14)
S.box("props", (1.5, 0.45, 0.28), (49.9, NO - 2.0, FZ + 1.35), "cream", r=0.08)
S.cyl("props", 0.1, 0.34, (50.3, NO - 2.0, FZ + 1.48), "black", 10)
for x, y, sx, sy in ((50.0, NO - 2.58, 2.9, 0.03), (50.0, NO - 1.42, 2.9, 0.03)):
    S.box("glass", (sx, sy, 0.85), (x, y, FZ + 1.3), "pane")

# ------------------------------------------------------------------ harbour office (north-east)
OX, OY = 59.6, CY - 0.5
S.wall((OX, OY), (OX, NO - 0.45), FZ, 3.3, "brick_cream", t=0.18, group="int",
       openings=[(2.0, 3.5, FZ, FZ + 2.3), (5.0, 7.4, FZ + 1.1, FZ + 2.2)])
S.wall((OX, OY), (EA - 0.45, OY), FZ, 3.3, "brick_cream", t=0.18, group="int", openings=[(2.5, 5.6, FZ + 1.1, FZ + 2.2)])
S.sign("HARBOUR OFFICE", (OX - 0.11, OY + 2.75, 2.75), 0.26, "W", "brass_bright", group="int")
S.table(64.4, NO - 2.0, FZ, 1.8, 0.9)
S.chair(64.4, NO - 1.15, FZ, rot=0.0, seat="cloth_blue")
S.book(64.0, NO - 2.0, FZ + 0.76, rot=0.2, mat="ochre")
S.paper(64.8, NO - 2.1, FZ + 0.76, rot=-0.25)
S.mug(65.1, NO - 1.8, FZ + 0.76, "blue")
S.lathe("props", [(0, 0), (0.1, 0), (0.02, 0.05), (0.02, 0.3), (0, 0.3)], "brass_bright", (63.6, NO - 1.85, FZ + 0.76), 14)
S.lathe("props", [(0.14, 0.0), (0.06, 0.12), (0, 0.13)], "brick_teal", (63.6, NO - 1.85, FZ + 1.0), 14)
S.ico("lights", 0.045, (63.6, NO - 1.85, FZ + 1.02), "amber", sub=2)
S.shelf(EA - 0.75, NO - 5.0, FZ, w=2.0, rot=-math.pi / 2)
S.shelf(62.4, OY + 0.4, FZ, w=2.0, rot=math.pi)
# a chequered floor of glazed tiles, and a tiled dado round the inside walls
for i in range(32):
    for j in range(17):
        if (i + j) % 2 == 0:
            S.box("int", (1.22, 1.22, 0.012), (WE + 0.45 + 0.62 + i * 1.22, SO + 0.45 + 0.62 + j * 1.22, FZ + 0.006), "tile_teal")
for u0, u1 in ((WE + 0.5, DOOR_X - 1.75), (DOOR_X + 1.75, EA - 0.5)):
    S.box("int", (u1 - u0, 0.05, 0.85), ((u0 + u1) / 2, SO + 0.47, FZ + 0.42), "tile_cream")
    S.box("int", (u1 - u0, 0.08, 0.1), ((u0 + u1) / 2, SO + 0.48, FZ + 0.9), "tile_blue")
S.box("int", (W - 1.0, 0.05, 1.05), (CX, NO - 0.47, FZ + 0.52), "tile_cream")
S.box("int", (W - 1.0, 0.08, 0.1), (CX, NO - 0.48, FZ + 1.09), "tile_blue")
S.box("int", (0.05, D - 1.0, 1.05), (EA - 0.47, CY, FZ + 0.52), "tile_cream")
S.box("int", (0.08, D - 1.0, 0.1), (EA - 0.48, CY, FZ + 1.09), "tile_blue")
# tide chart of the city on the office wall
CHX = OX + 0.14
S.box("props", (0.04, 2.0, 1.3), (CHX, NO - 2.6, 2.6), "paper")
for i, (dx, dz, ln, a) in enumerate(((-0.5, 0.25, 0.9, 0.5), (0.1, 0.0, 1.1, -0.4), (0.4, -0.3, 0.7, 0.1), (-0.3, -0.25, 0.8, 1.2), (0.55, 0.3, 0.5, -1.0))):
    S.box("props", (0.01, ln, 0.022), (CHX + 0.03, NO - 2.6 + dx, 2.6 + dz), "blue" if i % 2 else "red", rot=(a, 0, 0))

# lamps hanging from the ribs
for x, y in ((36.0, CY - 1), (48.0, CY - 1), (56.0, CY - 1)):
    S.hanging_lamp(x, y, VZ + RISE - 0.45, drop=3.6)
    S.lamp(x, y, VZ + RISE - 4.3, 60)
S.hanging_lamp(63.6, CY + 6, H - 0.3, drop=1.6)
S.lamp(63.6, CY + 6, 3.4, 22)
# water stains and wrack the old floods left in the hall
S.rubble(62.5, SO + 1.8, FZ, 2.2, 0.9, 12, mats=("stone_pale", "brick_ochre", "wood"), group="props")

# ------------------------------------------------------------------ the yard: stranded cars, the crate lamp
for x, y, rot, m in ((24.0, -2.0, 0.05, "car_blue"), (30.5, -6.4, -0.04, "car_red"), (40.0, -12.0, 0.12, "car_blue"),
                     (52.0, -4.4, 0.0, "car_green"), (60.0, -20.0, -0.5, "car_yellow"), (34.0, -26.0, 0.02, "car_red")):
    S.car(x, y, 0.0, rot, m)
# the lamp over the arrival crate (sim/drowned-caches.ts stands the crate at game (5, 7))
S.lathe("ext", [(0, 0), (0.24, 0), (0.2, 0.12), (0.08, 0.2), (0.06, 2.6), (0, 2.62)], "steel_dark", (6.9, -7.9, 0.0), 14)
S.tube("ext", [(6.9, -7.9, 2.5), (6.5, -7.7, 2.85), (5.6, -7.25, 2.75)], 0.038, "steel_dark", 8)
S.lathe("ext", [(0.02, 0.14), (0.27, 0.0), (0.25, -0.03), (0.02, 0.09)], "brass_bright", (5.55, -7.2, 2.6), 18)
S.ico("lights", 0.13, (5.55, -7.2, 2.5), "amber", scale=(1, 1, 1.2), sub=2)
S.box("col", (0.2, 0.2, 2.0), (6.9, -7.9, 1.0), "col")
S.lamp(5.55, -7.2, 2.35, 18)

# ------------------------------------------------------------------ bake, export, look
S.finish(
    "dc_ferry.glb",
    {"ext": (2048, "drowned"), "int": (1024, "drowned_in"), "props": (1024, "drowned_in")},
    preview=(
        ("ferry_hero.png", (6, -22, 14), (47, 30, 3), 30),
        ("ferry_front.png", (47, 2, 3.0), (46, 30, 3.5), 24),
        ("ferry_hall.png", (30.5, 25, 2.6), (52, 36, 2.4), 16),
        ("ferry_office.png", (60.6, 34.4, 2.2), (66, 43, 1.0), 18),
    ),
    ground=110,
)
