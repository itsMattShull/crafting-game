"""The Exchange: a stone trading palace with a columned front and a copper dome. Three levels inside: the deep
vault (floor 0 = world -16) with its strong room and the vault network map, the trading hall on the old street
(local 6), and the records floor above the high water (local 17) with a stair down the west face for boats.
Origin = map (-347, 369); floor level -16.

    DC_FAST=1 python dc_exchange.py --shots
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dc_common import *  # noqa: F403

S = City("dc_exchange", level=-16.0, seed=41)
W, D = 44.0, 38.0
x0, x1, y0, y1 = -W / 2, W / 2, -D / 2, D / 2
T = 0.8
HALL, REC, ROOF = 6.0, 17.0, 25.5

body = S.shell(0, 0, W, D, ROOF - 0.5, "brick_cream", "plaster", floor_z=0.15, t=T, r=1.0, roof_t=0.5, floor_mat=None, plinth=None)
# great doors on the south, onto the street
S.doorway(body, "S", (0, y0), w=4.4, h=5.2, floor_z=HALL, frame="brass_bright", depth=T, step=False)
# tall trading-hall windows; two are broken right out
for x in (-16.0, -10.0, 10.0, 16.0):
    S.arch_window(body, "S", (x, y0), 3.2, 7.2, HALL + 1.4, depth=T, broken=x == 16.0)
    S.arch_window(body, "N", (x, y1), 3.2, 7.2, HALL + 1.4, depth=T, broken=x == -10.0)
S.arch_window(body, "N", (0, y1), 4.0, 8.0, HALL + 1.4, depth=T)
for y in (-11.0, 0.0, 11.0):
    S.arch_window(body, "E", (x1, y), 3.2, 7.2, HALL + 1.4, depth=T)
    S.arch_window(body, "W", (x0, y), 3.2, 7.2, HALL + 1.4, depth=T, broken=y == 11.0)
# records floor: square windows all round, a door on the west face for the outside stair
for x in (-17, -11, -5, 1, 7, 13, 18):
    S.window(body, "S", (x, y0), 1.7, 2.6, REC + 1.3, depth=T, frame="stone_pale", glass=x % 4 != 1)
    S.window(body, "N", (x, y1), 1.7, 2.6, REC + 1.3, depth=T, frame="stone_pale", glass=x % 3 != 0)
for y in (-13, -7, -1, 5, 11):
    S.window(body, "E", (x1, y), 1.7, 2.6, REC + 1.3, depth=T, frame="stone_pale")
for y in (-13, -7, -1):
    S.window(body, "W", (x0, y), 1.7, 2.6, REC + 1.3, depth=T, frame="stone_pale")
S.doorway(body, "W", (x0, 9.0), w=1.8, h=2.8, floor_z=REC, frame="brass_bright", depth=T, step=False)
S.finish_shell(body, ["plaster"])
S.door_leaf("l", "S", (0, y0), 2.2, 5.2, HALL, "brick_teal", window=False)
S.door_leaf("r", "S", (0, y0), 2.2, 5.2, HALL, "brick_teal", window=False)

# ------------------------------------------------------------------ floors (the vault floor is the ground itself)
S.slab((x0 + T - 0.05, x1 - T + 0.05, y0 + T - 0.05, y1 - T + 0.05), 0.15, "stone_pale", thick=0.3)
S.slab((x0 + T - 0.05, x1 - T + 0.05, y0 + T - 0.05, y1 - T + 0.05), HALL, "marble",
       holes=[(-20.4, -17.6, 0.4, 8.2)], thick=0.5)
S.slab((x0 + T - 0.05, x1 - T + 0.05, y0 + T - 0.05, y1 - T + 0.05), REC, "wood",
       holes=[(18.0, 20.9, 0.0, 7.2)], thick=0.4)
S.stairs((-19.0, -4.0, 0.15), (-19.0, 8.0, HALL), 2.4, mat="stone_pale", group="int", rails=(False, True))
S.stairs((19.4, -11.0, HALL), (19.4, 7.0, REC), 2.2, mat="wood_dark", group="int", rails=(True, False))
S.rail([(-17.5, 0.4, HALL), (-17.5, 8.2, HALL)], group="int", mat="brass_bright")
S.rail([(-20.4, 0.3, HALL), (-17.6, 0.3, HALL)], group="int", mat="brass_bright")
S.rail([(17.9, 0.0, REC), (17.9, 7.2, REC)], group="int", mat="brass_bright")
S.rail([(18.0, -0.1, REC), (20.9, -0.1, REC)], group="int", mat="brass_bright")

# ------------------------------------------------------------------ outside: stone courses, pilasters, cornices
for z, o in ((HALL - 0.35, 0.35), (REC - 0.25, 0.3), (ROOF - 0.3, 0.55)):
    S.cornice((x0, x1, y0, y1), z, out=o, h=0.55)
for x in (-21.0, -13.0, 13.0, 21.0):
    for yy, n in ((y0, -1), (y1, 1)):
        S.box("ext", (1.2, 0.45, ROOF - HALL), (x, yy + n * 0.08, HALL + (ROOF - HALL) / 2), "stone_pale", r=0.14)
for y in (-16.5, -5.5, 5.5, 16.5):
    for xx, n in ((x0, -1), (x1, 1)):
        S.box("ext", (0.45, 1.2, ROOF - HALL), (xx + n * 0.08, y, HALL + (ROOF - HALL) / 2), "stone_pale", r=0.14)
S.parapet((x0, x1, y0, y1), ROOF, "brick_cream", h=1.3, t=0.55)
for x in (-21.5, -11.0, 11.0, 21.5):
    for y in (y0 + 0.3, y1 - 0.3):
        S.lathe("ext", [(0, 0), (0.34, 0), (0.18, 0.3), (0.42, 0.75), (0.3, 1.15), (0.08, 1.3), (0.14, 1.5), (0, 1.62)], "stone_pale", (x, y, ROOF + 1.3), 14)
# the portico: six columns and a pediment over the great doors
for x in (-8.4, -5.6, -3.0, 3.0, 5.6, 8.4):
    S.column(x, y0 - 2.6, HALL, HALL + 9.6, r=0.6)
S.box("ext", (19.4, 3.8, 1.3), (0, y0 - 1.75, HALL + 10.25), "stone_pale", r=0.16)
S.prism("ext", [(-9.9, 0), (9.9, 0), (0, 3.6)], 3.6, "brick_cream", (0, y0 - 1.7, HALL + 10.9), r=0.12)
S.sign("THE  EXCHANGE", (0, y0 - 3.68, HALL + 10.25), 0.92, "S", "brass_bright")
S.lathe("ext", [(0, 0), (1.2, 0), (1.2, 0.12), (1.0, 0.2), (0.98, 0.1), (0, 0.1)], "brass_bright", (0, y0 - 3.52, HALL + 12.3), 32, rot=(math.pi / 2, 0, 0))
S.lathe("lights", [(0, 0.12), (0.96, 0.12)], "cyan", (0, y0 - 3.52, HALL + 12.3), 32, rot=(math.pi / 2, 0, 0))
for a, ln in ((0.9, 0.55), (-1.8, 0.82)):
    S.tube("ext", [(0, y0 - 3.68, HALL + 12.3), (math.sin(a) * ln, y0 - 3.68, HALL + 12.3 + math.cos(a) * ln)], 0.045, "black", 6)
for s in (-1, 1):
    S.lantern_post(s * 11.5, y0 - 3.4, HALL, h=3.4)

# the street deck round the walls, on a retaining wall (the ground dips to the vault under the building)
OX, OY = 28.5, 26.5
S.slab((-OX, OX, -OY, OY), HALL, "stone_pale", holes=[(x0 + 0.2, x1 - 0.2, y0 + 0.2, y1 - 0.2), (x0 - 2.3, x0 - 0.05, -9.2, 8.9)], thick=0.45, group="ext")
for a, b in (((-OX, -OY + 0.3), (OX, -OY + 0.3)), ((-OX, OY - 0.3), (OX, OY - 0.3)), ((-OX + 0.3, -OY), (-OX + 0.3, OY)), ((OX - 0.3, -OY), (OX - 0.3, OY))):
    S.wall(a, b, -0.4, HALL - 0.45, "concrete", t=0.6)

# the roof: a drum, a copper dome and a lantern with a spire
S.cyl("ext", 9.6, 3.6, (0, 0, ROOF), "brick_cream", 48, bevel=0.1)
for i in range(16):
    a = TAU * i / 16
    S.column(math.cos(a) * 10.0, math.sin(a) * 10.0, ROOF, ROOF + 3.6, r=0.3)
    a2 = a + TAU / 32
    S.box("ext", (0.14, 1.3, 2.2), (math.cos(a2) * 9.62, math.sin(a2) * 9.62, ROOF + 1.8), "black", r=0.05, rot=(0, 0, a2))
S.cyl("ext", 10.7, 0.6, (0, 0, ROOF + 3.6), "stone_pale", 48, bevel=0.14)
S.lathe("ext", [(10.0, 0), (9.6, 1.6), (8.3, 3.4), (6.2, 5.1), (3.6, 6.3), (2.0, 6.8), (0, 6.9)], "copper", (0, 0, ROOF + 4.2), 48)
for i in range(16):
    a = TAU * i / 16
    S.tube("ext", [(math.cos(a) * r, math.sin(a) * r, ROOF + 4.2 + z + 0.05) for r, z in ((10.05, 0), (9.65, 1.6), (8.35, 3.4), (6.25, 5.1), (3.65, 6.3), (2.0, 6.82))], 0.11, "copper", 6)
S.cyl("ext", 1.9, 0.3, (0, 0, ROOF + 11.0), "stone_pale", 24, bevel=0.06)
for i in range(8):
    a = TAU * i / 8
    S.column(math.cos(a) * 1.55, math.sin(a) * 1.55, ROOF + 11.3, ROOF + 13.4, r=0.16)
S.ico("lights", 0.55, (0, 0, ROOF + 12.3), "amber", sub=3)
S.lathe("ext", [(2.0, 0), (1.3, 0.8), (0.3, 1.5), (0.1, 2.3), (0, 2.4)], "copper", (0, 0, ROOF + 13.4), 24)
S.tube("ext", [(0, 0, ROOF + 15.7), (0, 0, ROOF + 17.2)], 0.07, "brass_bright", 6)

# boat stair down the west face from the records-floor door to the street
S.box("ext", (2.3, 2.6, 0.24), (x0 - 1.15, 9.3, REC - 0.12), "stone_pale", r=0.05)
S.stairs((x0 - 1.15, -9.0, HALL), (x0 - 1.15, 8.1, REC), 1.8, mat="red_steel", rails=(False, True))
S.rail([(x0 - 2.3, 8.0, REC), (x0 - 2.3, 10.6, REC), (x0, 10.6, REC)])
for y, z in ((-2.0, 10.4), (4.0, 14.2), (9.3, REC - 0.3)):
    S.tube("ext", [(x0, y, z - 1.4), (x0 - 2.0, y, z - 0.3)], 0.09, "red_steel", 8)
S.wall_lamp("W", (x0, 11.0), REC + 2.2, group="ext")

# ------------------------------------------------------------------ trading hall
for x in (-13.0, -4.4, 4.4, 13.0):
    for y in (-10.0, 8.0):
        S.column(x, y, HALL, REC - 0.4, r=0.55, mat="marble", group="int")
# the round trading floor, stepping down to the bell
for i, r in enumerate((5.6, 4.4, 3.2)):
    S.lathe("props", [(r, 0), (r, 0.2), (r - 0.55, 0.2), (r - 0.55, 0.0)], "wood_dark", (0, -1.0, HALL + i * 0.2), 40)
    S.lathe("col", [(r, 0), (r - 0.55, 0.2)], "col", (0, -1.0, HALL + i * 0.2), 24)
S.lathe("props", [(0, 0), (0.5, 0), (0.2, 0.3), (0.12, 1.5), (0, 1.5)], "wood_dark", (0, -1.0, HALL), 16)
S.lathe("props", [(0.55, 0.0), (0.42, 0.14), (0.3, 0.6), (0.14, 0.75), (0, 0.78)], "brass_bright", (0, -1.0, HALL + 1.5), 20)
# the quote boards, frozen on the night the gates opened
for bx_ in (-10.0, 10.0):
    S.box("props", (8.6, 0.18, 3.6), (bx_, y1 - T - 0.2, HALL + 3.2 + 0.0), "black", r=0.05)
    S.sign("PRICES" if bx_ < 0 else "TIDES", (bx_, y1 - T - 0.32, HALL + 4.7), 0.5, "S", "brass_bright", group="props")
    for row in range(7):
        u = bx_ - 3.9
        while u < bx_ + 3.6:
            ln = 0.25 + S.rng.random() * 0.6
            S.box("props", (min(ln, bx_ + 4.0 - u), 0.02, 0.17), (u + ln / 2, y1 - T - 0.31, HALL + 4.1 - row * 0.36), "cream" if row % 3 else "ochre")
            u += ln + 0.2
for i in range(10):
    x = -16.0 + i * 3.6
    for y, rz in ((-15.0, 0.0), (13.0, math.pi)):
        if abs(x) < 3.0 and y < 0:
            continue
        S.table(x, y, HALL, 1.8, 0.9, rot=S.rng.uniform(-0.1, 0.1))
        S.chair(x + S.rng.uniform(-0.3, 0.3), y - 0.9 * math.cos(rz), HALL, rot=math.pi + rz + S.rng.uniform(-0.4, 0.4), seat="cloth_green")
        S.box("props", (0.4, 0.28, 0.22), (x + 0.4, y, HALL + 0.87), "black", r=0.05)
        S.cyl("props", 0.05, 0.14, (x + 0.4, y, HALL + 0.97), "brass_bright", 8)
        S.paper(x - 0.4, y, HALL + 0.76, rot=S.rng.uniform(-1, 1))
for _ in range(60):
    S.paper(S.rng.uniform(-17, 17), S.rng.uniform(-15, 15), HALL + 0.005, rot=S.rng.uniform(0, 3.1))
S.rubble(15.5, -15.5, HALL, 2.5, 1.8, 20, group="props")
for x, y in ((-13.0, -1.0), (13.0, -1.0), (0.0, 8.0)):
    S.tube("props", [(x, y, REC - 0.4), (x, y, REC - 2.6)], 0.04, "brass_bright", 6)
    for i in range(8):
        a = TAU * i / 8
        S.tube("props", [(x, y, REC - 2.6), (x + math.cos(a) * 1.0, y + math.sin(a) * 1.0, REC - 2.9)], 0.028, "brass_bright", 5)
        S.ico("lights", 0.11, (x + math.cos(a) * 1.0, y + math.sin(a) * 1.0, REC - 2.78), "amber", sub=1)
    S.lamp(x, y, REC - 3.2, 90)

# ------------------------------------------------------------------ records floor
for y in (-13.0, -7.0, 6.0, 11.0):
    for x in (-14.0, -8.0, 4.0, 10.0):
        if y > 5 and x < -12:
            continue
        S.shelf(x, y, REC, w=3.6, rot=0.0, levels=4, h=2.6)
S.table(0.0, 1.2, REC, 3.0, 1.4)
for s in (-1, 1):
    S.chair(s * 0.9, 0.0, REC, rot=math.pi, seat="cloth_red")
S.book(-0.6, 1.3, REC + 0.76, rot=0.4, mat="ochre")
S.book(0.5, 1.0, REC + 0.76, rot=-0.2, mat="cloth_blue")
S.paper(0.0, 1.5, REC + 0.76, rot=0.1)
for _ in range(34):
    S.book(S.rng.uniform(-15, 14), S.rng.uniform(-12, 10), REC, rot=S.rng.uniform(0, 3.1), mat=S.rng.choice(["cloth_red", "cloth_blue", "cloth_green", "ochre"]))
for x, y in ((-9.0, -1.0), (9.0, -1.0), (0.0, 12.0)):
    S.hanging_lamp(x, y, ROOF - 0.55, drop=3.6)
    S.lamp(x, y, ROOF - 4.6, 70)

# ------------------------------------------------------------------ the deep vault and its strong room
for x in (-14.0, -6.5, 6.5, 14.0):
    for y in (-13.0, -5.0, 13.0):
        S.box("int", (1.1, 1.1, HALL - 0.4), (x, y, (HALL - 0.4) / 2), "concrete", r=0.12)
RX0, RX1, RY0, RY1 = -9.0, 9.0, 0.0, 14.0
S.wall((RX0, RY0), (RX1, RY0), 0.15, HALL - 0.45, "concrete_dark", t=0.7, openings=[(7.2, 10.8, 0.15, 3.9)], group="int")
S.wall((RX0, RY1), (RX1, RY1), 0.15, HALL - 0.45, "concrete_dark", t=0.7, group="int")
S.wall((RX0, RY0), (RX0, RY1), 0.15, HALL - 0.45, "concrete_dark", t=0.7, group="int")
S.wall((RX1, RY0), (RX1, RY1), 0.15, HALL - 0.45, "concrete_dark", t=0.7, group="int")
# the round brass door, swung wide
for r_, d_, m in ((2.15, 0.45, "steel_dark"), (1.7, 0.58, "brass_bright"), (0.55, 0.75, "steel_light")):
    S.lathe("props", [(0, 0), (r_, 0), (r_ - 0.06, d_), (0, d_)], m, (-3.8, -0.9, 2.2), 32, rot=(math.pi / 2, 0, math.radians(64)))
S.lathe("props", [(2.0, 0), (2.25, 0.1), (2.0, 0.2)], "brass_bright", (0.0, -0.36, 2.15), 40, rot=(math.pi / 2, 0, 0))
# deposit boxes down both sides
for s, x in ((-1, RX0 + 0.55), (1, RX1 - 0.55)):
    for i in range(16):
        for j in range(6):
            y, z = 1.0 + i * 0.78, 0.6 + j * 0.6
            if S.rng.random() < 0.06:
                continue
            S.box("props", (0.4, 0.7, 0.54), (x, y, z), "steel_dark" if (i + j) % 3 else "brass")
            S.box("props", (0.03, 0.14, 0.05), (x - s * 0.22, y, z), "brass_bright")
# the vault network map: the coast, the lines between vaults, and twelve green bays at Vault Two
my = RY1 - 0.42
S.box("props", (9.4, 0.1, 3.9), (0, my, 3.0), "black", r=0.06)
S.sign("VAULT  NETWORK", (0, my - 0.08, 4.65), 0.36, "S", "brass_bright", group="props")
nodes = {"nine": (3.2, 1.7), "two": (-2.6, 3.0), "five": (-0.4, 2.0), "seven": (1.4, 3.6), "four": (-3.6, 1.6), "ten": (3.6, 3.7)}
for a, b in (("nine", "five"), ("five", "two"), ("five", "seven"), ("seven", "ten"), ("five", "four"), ("two", "four")):
    (ax, az), (bx2, bz) = nodes[a], nodes[b]
    S.tube("props", [(ax, my - 0.08, az), ((ax + bx2) / 2, my - 0.08, az), (bx2, my - 0.08, bz)], 0.022, "brass_bright", 5)
for key, (x, z) in nodes.items():
    S.lathe("lights", [(0, 0), (0.16, 0), (0, 0.06)], "green" if key == "two" else "amber", (x, my - 0.06, z), 16, rot=(math.pi / 2, 0, 0))
    S.sign("VAULT " + {"nine": "9", "two": "2", "five": "5", "seven": "7", "four": "4", "ten": "10"}[key], (x, my - 0.08, z - 0.33), 0.17, "S", "cream", group="props")
for i in range(12):
    S.box("lights", (0.16, 0.03, 0.3), (-4.0 + i % 6 * 0.24, my - 0.07, 2.55 - (i // 6) * 0.38), "green")
S.table(0.0, RY1 - 2.6, 0.15, 2.4, 1.1, top="steel_dark", leg="steel_dark")
S.paper(-0.3, RY1 - 2.6, 0.91, w=0.5, d=0.34, rot=0.2)
S.hanging_lamp(0, 7.0, HALL - 0.5, drop=0.6)
S.lamp(0, 7.0, 4.0, 40)
S.lamp(0, RY1 - 2.0, 3.6, 24)
S.lamp(-12.0, -8.0, 4.4, 30)
S.wall_lamp("E", (x0 + T, -2.0), 3.4, color="cyan")
S.weed(-12.0, -10.0, 0.15, n=7, h=1.8, r=1.5)
S.weed(12.0, 2.0, 0.15, n=7, h=1.6, r=1.5)
S.rubble(13.0, -10.0, 0.15, 3.0, 2.5, 22, group="props")

S.finish(
    "dc_exchange.glb",
    {"ext": (2048, "drowned"), "int": (2048, "drowned_in"), "props": (1024, "drowned_in")},
    preview=(
        ("exch_hero.png", (-52, -70, 40), (0, 0, 22), 34),
        ("exch_hall.png", (-15.0, -14.0, HALL + 3.0), (4, 8, HALL + 3.0), 17),
        ("exch_records.png", (-16.0, -15.0, REC + 3.0), (2, 4, REC + 1.0), 18),
        ("exch_vault.png", (2.5, 1.6, 2.4), (-0.8, 13, 2.6), 17),
    ),
    ground=110, water=15.0,
)
