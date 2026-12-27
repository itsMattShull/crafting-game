"""The Gatehouse at the Locks: a brick pump house and control room on a stone plinth beside the sea wall. A
stair climbs the east face out of the water to the pump hall, the control room above holds the hand wheel and the
duty book, and a footbridge crosses from it to the top of the wall. Origin = map (-734, -165); floor level -8, so
local z = world y + 8. The sea wall's walkway (world +6) runs past at local x about -32.6.

    DC_FAST=1 python dc_gatehouse.py --shots
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dc_common import *  # noqa: F403

S = City("dc_gatehouse", level=-8.0, seed=33)
rng = S.rng
HALL, CTRL, TOP = 9.5, 14.5, 18.9
T = 0.55

# ------------------------------------------------------------------ the stone plinth and its buttresses
S.box("ext", (26.0, 22.0, HALL + 0.1), (-3.0, 0.0, (HALL - 0.5) / 2), "concrete", r=0.4)
for z in (1.2, 3.6, 6.0, 8.4):
    S.box("ext", (26.3, 22.3, 0.3), (-3.0, 0.0, z), "concrete_dark", r=0.1)
for x in (-14.5, -7.0, 1.0, 8.5):
    for y, n in ((-11.0, -1), (11.0, 1)):
        S.prism("ext", [(0.0, -0.4), (2.6, -0.4), (0.0, 8.2)], 1.6, "concrete", (x, y + n * 0.0, 0.0), rot=(0, 0, n * math.pi / 2), r=0.14)
for y in (-8.0, 0.0, 8.0):
    S.prism("ext", [(0.0, -0.4), (2.8, -0.4), (0.0, 8.4)], 1.8, "concrete", (-16.0, y, 0.0), rot=(0, 0, math.pi), r=0.14)

# ------------------------------------------------------------------ the pump hall and the control room
hatch = S.box(None, (6.2, 1.9, 1.3), (-5.1, 6.4, CTRL - 0.2), "plaster")
hall = S.room(-3.0, 0.0, 26.0, 22.0, HALL, CTRL - 0.25, "brick_red", "plaster", t=T, r=0.7, floor_t=0.25, roof_t=0.25)
S.cut(hall, hatch)
for x in (-12.5, -6.5, -0.5, 5.5):
    S.arch_window(hall, "S", (x, -11.0), 2.4, 3.6, HALL + 0.7, depth=T, broken=x == -0.5)
    S.arch_window(hall, "N", (x, 11.0), 2.4, 3.6, HALL + 0.7, depth=T)
for y in (-6.0, 0.0, 6.0):
    S.arch_window(hall, "W", (-16.0, y), 2.4, 3.6, HALL + 0.7, depth=T, broken=y == 6.0)
for y in (-6.0, 0.0):
    S.arch_window(hall, "E", (10.0, y), 2.4, 3.6, HALL + 0.7, depth=T)
S.doorway(hall, "E", (10.0, 6.5), w=1.8, h=2.9, floor_z=HALL, frame="brass_bright", depth=T, step=False)
S.finish_shell(hall, ["plaster"])

hatch2 = S.box(None, (6.2, 1.9, 1.3), (-5.1, 6.4, CTRL - 0.2), "plaster")
ctrl = S.room(-7.0, 0.0, 18.0, 16.0, CTRL, TOP, "brick_cream", "plaster", t=T, r=0.6, floor_t=0.24, roof_t=0.3)
S.cut(ctrl, hatch2)
for y in (-4.6, 4.6):
    S.window(ctrl, "W", (-16.0, y), 3.4, 2.6, CTRL + 0.9, depth=T, frame="brass_bright", mullions=2)
for x in (-12.0, -6.5, -1.0):
    S.window(ctrl, "S", (x, -8.0), 3.0, 2.5, CTRL + 1.0, depth=T, frame="stone_pale", mullions=2, glass=x != -6.5)
    S.window(ctrl, "N", (x, 8.0), 2.0, 2.3, CTRL + 1.1, depth=T, frame="stone_pale", mullions=1)
S.doorway(ctrl, "W", (-16.0, 0.0), w=1.6, h=2.7, floor_z=CTRL, frame="brass_bright", depth=T, step=False)
S.doorway(ctrl, "E", (2.0, -3.0), w=1.6, h=2.7, floor_z=CTRL, frame="steel_dark", depth=T, step=False)
S.finish_shell(ctrl, ["plaster"])
S.stairs((-10.6, 6.4, HALL), (-2.1, 6.4, CTRL), 1.6, mat="steel_dark", group="int", rails=(True, False))
S.rail([(-8.3, 5.35, CTRL), (-2.1, 5.35, CTRL)], group="int", mat="brass_bright")
S.rail([(-8.3, 7.44, CTRL), (-8.3, 5.35, CTRL)], group="int", mat="brass_bright")

S.cornice((-16.0, 10.0, -11.0, 11.0), CTRL - 0.35, out=0.35, h=0.4)
S.cornice((-16.0, 2.0, -8.0, 8.0), TOP + 0.1, out=0.45, h=0.5)
for x in (-15.5, -9.5, -3.5, 2.5, 9.5):
    for y, n in ((-11.0, -1), (11.0, 1)):
        S.box("ext", (0.8, 0.3, CTRL - HALL - 0.6), (x, y + n * 0.05, (HALL + CTRL) / 2 - 0.3), "stone_pale", r=0.1)
# the terrace round the control room, and the roof above it
S.parapet((-16.0, 10.0, -11.0, 11.0), CTRL, "brick_red", h=0.95, t=0.35, gaps=(("W", 9.9, 12.1),))
S.parapet((-16.0, 2.0, -8.0, 8.0), TOP + 0.3, "brick_cream", h=0.9, t=0.3)
# a lamp turret on the north-east corner of the roof
S.cyl("ext", 2.0, 4.2, (-0.6, 5.4, TOP + 0.3), "brick_cream", 24, bevel=0.12)
for a in range(6):
    ang = TAU * a / 6
    S.column(-0.6 + math.cos(ang) * 1.65, 5.4 + math.sin(ang) * 1.65, TOP + 4.5, TOP + 6.2, r=0.13)
S.lathe("ext", [(2.3, 0), (1.6, 0.9), (0.7, 1.7), (0.12, 2.6), (0, 2.7)], "copper", (-0.6, 5.4, TOP + 6.2), 24)
S.cyl("ext", 2.15, 0.25, (-0.6, 5.4, TOP + 4.3), "stone_pale", 24, bevel=0.06)
S.ico("lights", 0.5, (-0.6, 5.4, TOP + 5.3), "amber", sub=3)
S.sign("THE  LOCKS", (-3.0, -11.06, CTRL + 0.52), 0.78, "S", "brass_bright")
S.sign("THE  LOCKS", (10.06, -3.0, CTRL + 0.52), 0.6, "E", "brass_bright")

# ------------------------------------------------------------------ the stair out of the water and the wall bridge
S.stairs((11.35, -10.2, 0.0), (11.35, 5.4, HALL), 2.0, mat="stone_pale", rails=(True, False))
S.slab((9.9, 12.5, 5.4, 8.4), HALL, "stone_pale", thick=0.4)
S.rail([(12.45, 5.4, HALL), (12.45, 8.35, HALL), (10.0, 8.35, HALL)])
for y, z in ((5.6, HALL - 0.4), (8.0, HALL - 0.4), (-2.4, 4.3)):
    S.tube("ext", [(12.2, y, -0.4), (12.2, y, z)], 0.16, "steel_dark", 10)
S.lantern_post(12.2, 8.1, HALL, h=2.8)
for y in (-10.6, 10.6):
    S.lantern_post(9.4, y, CTRL, h=2.8)
# mooring rings along the stair foot
for y in (-9.0, -5.0, -1.0, 3.0):
    S.lathe("ext", [(0.22, 0), (0.28, 0.04), (0.22, 0.08)], "brass_bright", (10.05, y, 3.0 + (y + 9.0) * 0.55), 16, rot=(0, math.pi / 2, 0))
# the footbridge to the wall
S.slab((-33.4, -15.9, -1.25, 1.25), CTRL + 0.02, "steel_dark", thick=0.3)
for y in (-1.18, 1.18):
    S.box("ext", (17.4, 0.22, 0.6), (-24.6, y, CTRL - 0.45), "red_steel", r=0.05)
    S.rail([(-33.0, y, CTRL), (-16.1, y, CTRL)], mat="red_steel")
    for a in (-31.0, -26.0, -21.0):
        S.tube("ext", [(a, y, CTRL - 0.7), (a + 2.5, y, CTRL - 2.3), (a + 5.0, y, CTRL - 0.7)], 0.09, "red_steel", 8)
for x in (-23.5,):
    for y in (-0.9, 0.9):
        S.tube("ext", [(x, y, -0.4), (x, y, CTRL - 0.6)], 0.28, "concrete_dark", 12)

# ------------------------------------------------------------------ the pump hall
for i, y in enumerate((-6.6, -1.4)):
    for j, x in enumerate((-10.0, -1.0)):
        S.box("props", (4.2, 2.6, 0.45), (x, y, HALL + 0.22), "concrete_dark", r=0.1)
        S.cyl("props", 1.05, 2.3, (x - 1.5, y, HALL + 1.5), "red_steel", 24, rot=(0, math.pi / 2, 0), bevel=0.14)
        S.cyl("props", 0.75, 1.4, (x + 0.8, y, HALL + 1.5), "steel_dark", 20, rot=(0, math.pi / 2, 0), bevel=0.1)
        for r_ in (0.25, 0.5, 0.75, 1.0):
            S.lathe("props", [(0.8, 0), (0.85, 0.04), (0.8, 0.08)], "steel_light", (x + 0.8 + r_, y, HALL + 1.5), 20, rot=(0, math.pi / 2, 0))
        S.lathe("props", [(0.7, -0.08), (0.95, -0.05), (0.95, 0.05), (0.7, 0.08), (0.7, -0.08)], "brass_bright", (x - 1.7, y, HALL + 1.5), 28, rot=(0, math.pi / 2, 0))
        S.tube("props", [(x - 0.4, y, HALL + 2.4), (x - 0.4, y, HALL + 3.4), (x - 0.4, y - 2.0 if y < -4 else y + 1.8, HALL + 3.8), (x - 0.4, y - 2.0 if y < -4 else y + 1.8, CTRL - 0.3)], 0.26, "red_steel" if (i + j) % 2 else "copper", 12)
        S.ico("lights", 0.08, (x + 1.7, y - 0.55, HALL + 2.1), "redlamp", sub=2)
        S.box("col", (4.4, 2.6, 2.4), (x, y, HALL + 1.2), "col")
# the valve wheels on the wall pipes
S.tube("props", [(-15.2, -10.2, HALL + 1.3), (9.2, -10.2, HALL + 1.3)], 0.2, "copper", 12)
for x in (-12.5, -6.5, -0.5, 5.5):
    S.lathe("props", [(0.36, -0.03), (0.44, 0), (0.36, 0.03), (0.36, -0.03)], "cloth_red", (x + 1.6, -9.85, HALL + 1.3), 20, rot=(math.pi / 2, 0, 0))
    for a in range(3):
        ang = a * math.pi / 3
        S.tube("props", [(x + 1.6 - math.cos(ang) * 0.36, -9.85, HALL + 1.3 - math.sin(ang) * 0.36), (x + 1.6 + math.cos(ang) * 0.36, -9.85, HALL + 1.3 + math.sin(ang) * 0.36)], 0.025, "cloth_red", 5)
S.table(5.0, -7.5, HALL, 2.2, 0.9, top="steel_dark", leg="steel_dark")
S.crate(7.0, 3.0, HALL, 0.9, rot=0.3)
S.crate(7.9, 2.0, HALL, 0.7, rot=1.0)
for x, y in ((8.2, -8.8), (8.4, -7.6), (-14.4, 9.6)):
    S.barrel(x, y, HALL)
S.shelf(-13.0, 10.2, HALL, w=2.6, rot=0.0, levels=4, h=2.2)
S.weed(-14.6, -9.6, HALL, n=6, h=1.1, r=0.8)
for x, y in ((-7.0, 2.6), (3.0, -4.0), (-7.0, -9.0)):
    S.hanging_lamp(x, y, CTRL - 0.3, drop=1.0)
S.lamp(-7.0, -4.0, 13.0, 45)
S.lamp(3.0, 1.0, 13.0, 35)

# ------------------------------------------------------------------ the control room
# the hand wheel on its stand, its shaft going down to the sluices
S.lathe("props", [(0, 0), (0.62, 0), (0.6, 0.12), (0.2, 0.25), (0.16, 1.0), (0.3, 1.1), (0, 1.14)], "steel_dark", (-8.6, -0.6, CTRL), 20)
S.lathe("props", [(1.0, -0.06), (1.12, 0), (1.0, 0.06), (0.96, 0), (1.0, -0.06)], "cloth_red", (-8.6, -0.6, CTRL + 1.22), 36)
for a in range(4):
    ang = a * math.pi / 4
    S.tube("props", [(-8.6 - math.cos(ang) * 1.0, -0.6 - math.sin(ang) * 1.0, CTRL + 1.22), (-8.6 + math.cos(ang) * 1.0, -0.6 + math.sin(ang) * 1.0, CTRL + 1.22)], 0.04, "cloth_red", 6)
S.box("col", (2.0, 2.0, 1.3), (-8.6, -0.6, CTRL + 0.65), "col")
# the console along the east wall: six gates, every one open
for i in range(6):
    y = -0.4 + i * 1.05
    S.box("props", (0.9, 0.98, 1.0), (0.85, y, CTRL + 0.5), "train", r=0.08)
    S.box("props", (0.5, 0.98, 0.5), (1.1, y, CTRL + 1.2), "steel_dark", r=0.07)
    S.ico("lights", 0.07, (0.82, y - 0.18, CTRL + 1.34), "redlamp", sub=2)
    S.ico("lights", 0.05, (0.82, y + 0.18, CTRL + 1.34), "green" if i == 0 else "amber", sub=2)
    S.sign(str(i + 1), (0.82, y, CTRL + 1.14), 0.24, "W", "cream", group="props")
    S.tube("props", [(0.62, y, CTRL + 1.02), (0.36, y, CTRL + 1.3)], 0.035, "brass_bright", 6)
S.box("col", (1.2, 6.4, 1.5), (0.95, 2.2, CTRL + 0.75), "col")
S.sign("GATE  CONTROL", (1.38, 2.2, CTRL + 2.6), 0.4, "W", "brass_bright", group="props")
# the desk under the south-west window, with the duty book open on it
S.table(-12.6, -5.6, CTRL, 2.2, 1.1)
S.chair(-12.4, -4.6, CTRL, rot=math.pi * 0.06, seat="cloth_green")
S.book(-12.8, -5.6, CTRL + 0.76, rot=0.15, mat="cloth_blue")
S.paper(-12.3, -5.7, CTRL + 0.78, w=0.32, d=0.44, rot=0.12)
S.paper(-11.9, -5.4, CTRL + 0.76, rot=-0.5)
S.mug(-11.8, -5.9, CTRL + 0.76)
S.cyl("props", 0.09, 0.05, (-13.5, -5.9, CTRL + 0.76), "brass_bright", 12)
S.tube("props", [(-13.5, -5.9, CTRL + 0.8), (-13.4, -5.85, CTRL + 1.25), (-13.15, -5.7, CTRL + 1.3)], 0.016, "brass_bright", 6)
S.ico("lights", 0.07, (-13.12, -5.68, CTRL + 1.26), "amber", sub=2)
# the night keeper's cot and stove, a cabinet of rolled plans, the harbour telephone
S.bunk(-13.6, 4.2, CTRL, rot=math.pi / 2, blanket="cloth_green")
S.stove_cold(-1.4, -6.4, CTRL, TOP)
S.shelf(-10.8, 7.1, CTRL, w=2.8, rot=0.0, levels=4, h=1.9)
S.wall_box("props", "S", (-4.0, 7.2), 0, 0.0, CTRL + 1.5, (0.4, 0.2, 0.6), "wood_dark", r=0.05)
S.tube("props", [(-4.25, 7.08, CTRL + 1.75), (-3.75, 7.08, CTRL + 1.75)], 0.05, "black", 8)
# the chart of the locks
S.box("props", (3.6, 0.08, 1.9), (-3.6, -7.38, CTRL + 2.0), "wood_dark", r=0.02)
S.box("props", (3.4, 0.04, 1.7), (-3.6, -7.33, CTRL + 2.0), "paper")
S.tube("props", [(-5.1, -7.29, CTRL + 1.6), (-3.8, -7.29, CTRL + 1.9), (-3.0, -7.29, CTRL + 2.3), (-2.1, -7.29, CTRL + 2.5)], 0.035, "car_blue", 6)
for i in range(6):
    S.box("props", (0.06, 0.03, 0.28), (-4.7 + i * 0.42, -7.29, CTRL + 1.75 + i * 0.13), "cloth_red")
for _ in range(14):
    S.paper(rng.uniform(-14, -2), rng.uniform(-6.5, 4.0), CTRL + 0.006, rot=rng.uniform(0, 3))
for x, y in ((-12.0, 0.0), (-4.0, 0.0)):
    S.hanging_lamp(x, y, TOP, drop=0.9)
    S.lamp(x, y, TOP - 1.4, 30)

S.finish(
    "dc_gatehouse.glb",
    {"ext": (2048, "drowned"), "int": (1024, "drowned_in"), "props": (1024, "drowned_in")},
    preview=(
        ("gate_hero.png", (34, -46, 30), (-8, 0, 10), 32),
        ("gate_hall.png", (8.4, 8.4, HALL + 2.6), (-8, -5, HALL + 1.2), 17),
        ("gate_ctrl.png", (0.6, -5.6, CTRL + 2.4), (-13, 1.0, CTRL + 0.9), 17),
        ("gate_bridge.png", (-32.0, -0.5, CTRL + 1.8), (-10, 0, CTRL + 2.2), 20),
    ),
    ground=80, water=8.0,
)
