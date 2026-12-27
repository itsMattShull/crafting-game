"""The twin towers: two Downtown apartment blocks standing out of the water. The west tower has a fire stair up
its face that a boat can tie up to; the east tower has no way in except the Grapple, from the west roof or from
the water to its balcony. Origin = map (-440, 455); floor level -10.

    DC_FAST=1 python dc_towers.py --shots
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dc_common import *  # noqa: F403

S = City("dc_towers", level=-10.0, seed=29)
rng = S.rng
T = 0.4


def tower(cx, cy, w, floors, roof, brick, trim, doors=(), hatch=None, skip=()):
    """A block from floor 0 to a flat roof, with windows on every floor. doors = [(face, along, floor z)]."""
    x0, x1, y0, y1 = cx - w / 2, cx + w / 2, cy - w / 2, cy + w / 2
    body = S.shell(cx, cy, w, w, roof - 0.25, brick, "plaster", floor_z=0.15, t=T, r=0.6, roof_t=0.25,
                   floor_mat="wood_dark", plinth="concrete_dark")
    levels = list(floors) + [roof]
    for i, z in enumerate(floors):
        top = levels[i + 1]
        for face in "SNEW":
            for j, u in enumerate((-w / 3.4, 0.0, w / 3.4)):
                at = {"S": (cx + u, y0), "N": (cx + u, y1), "W": (x0, cy + u), "E": (x1, cy + u)}[face]
                if (face, j, i) in skip or any(f == face and fz == z and abs((at[0] if f in "SN" else at[1]) - a) < 1.8 for f, a, fz in doors):
                    continue
                S.window(body, face, at, 1.5, 2.1, z + 1.15, depth=T, frame=trim, glass=rng.random() > 0.3)
    for face, along, z in doors:
        at = (along, y0 if face == "S" else y1) if face in "SN" else (x0 if face == "W" else x1, along)
        S.doorway(body, face, at, w=1.5, h=2.5, floor_z=z + (0.0 if z else 0.15), frame=trim, depth=T, step=False)
    if hatch:
        hx0, hx1, hy0, hy1 = hatch
        cutter = S.box(None, (hx1 - hx0, hy1 - hy0, 1.2), ((hx0 + hx1) / 2, (hy0 + hy1) / 2, roof), "plaster")
        S.cut(body, cutter)
    S.finish_shell(body, ["plaster"])
    for z in floors[1:]:
        S.cornice((x0, x1, y0, y1), z - 0.2, out=0.22, h=0.34)
    S.cornice((x0, x1, y0, y1), roof - 0.3, out=0.4, h=0.45)
    for x in (x0 + 0.1, x1 - 0.1):
        for y in (y0 + 0.1, y1 - 0.1):
            S.box("ext", (0.62, 0.62, roof - 0.4), (x, y, (roof - 0.4) / 2), "stone_pale", r=0.14)


def floor(cx, cy, w, z, hole):
    a = w / 2 - T + 0.05
    S.slab((cx - a, cx + a, cy - a, cy + a), z, "wood", holes=[hole], thick=0.3)
    hx0, hx1, hy0, hy1 = hole
    return hx0, hx1, hy0, hy1


def flat(x, y, z, seed):
    """Furniture for one room: a bed, a table and chairs, shelves and what was left lying."""
    S.bunk(x - 3.0, y - 0.6, z, rot=math.pi / 2, blanket=("cloth_blue", "cloth_red", "cloth_green")[seed % 3])
    S.table(x + 1.2, y + 0.3, z, 1.5, 0.9, rot=rng.uniform(-0.2, 0.2))
    S.chair(x + 0.4, y - 0.6, z, rot=math.pi + rng.uniform(-0.3, 0.3))
    S.chair(x + 2.0, y + 1.2, z, rot=rng.uniform(-0.3, 0.3))
    S.shelf(x + 3.2, y - 1.4, z, w=1.6, rot=math.pi / 2, levels=4, h=1.8)
    S.crate(x + 3.0, y + 1.4, z, 0.7, rot=rng.random())
    S.mug(x + 1.0, y + 0.2, z + 0.76)
    for _ in range(5):
        S.paper(x + rng.uniform(-3, 3), y + rng.uniform(-2, 2), z + 0.005, rot=rng.uniform(0, 3))


# ------------------------------------------------------------------ the west tower (A)
AX, AY, AW = -14.0, 0.0, 12.0
AR = 19.5
tower(AX, AY, AW, (0.0, 6.5, 13.0), AR, "brick_teal", "stone_pale", doors=(("W", 4.2, 13.0), ("S", -14.0, 0.0)),
      hatch=(-15.0, -10.4, 3.7, 5.6))
floor(AX, AY, AW, 6.5, (-15.0, -10.4, 3.7, 5.65))
floor(AX, AY, AW, 13.0, (-17.6, -13.0, -5.65, -3.7))
S.stairs((-19.0, 4.65, 0.15), (-10.4, 4.65, 6.5), 1.7, mat="wood_dark", group="int", rails=(True, False))
S.stairs((-9.0, -4.65, 6.5), (-17.6, -4.65, 13.0), 1.7, mat="wood_dark", group="int", rails=(True, False))
S.stairs((-19.0, 4.65, 13.0), (-10.4, 4.65, AR), 1.7, mat="wood_dark", group="int", rails=(True, False))
S.rail([(-15.0, 5.5, 6.5), (-15.0, 3.65, 6.5), (-11.4, 3.65, 6.5)], group="int", mat="wood_dark")
S.rail([(-13.0, -5.5, 13.0), (-13.0, -3.65, 13.0), (-16.6, -3.65, 13.0)], group="int", mat="wood_dark")
S.rail([(-15.0, 5.5, AR), (-15.0, 3.65, AR), (-11.4, 3.65, AR)], group="ext")
for i, z in enumerate((0.15, 6.5, 13.0)):
    flat(AX, AY - 0.3, z, i)
    top = (6.5, 13.0, AR)[i] - 0.3
    S.hanging_lamp(AX - 0.5, AY, top, drop=0.7)
for z in (10.0, 16.6):
    S.lamp(AX, AY, z, 45)

# the fire stair on the west face: three flights, boats tie up to it at any height of the water
XA, XB = -21.05, -22.85
S.stairs((XA, -5.0, 0.0), (XA, 3.0, 4.33), 1.6, mat="red_steel", rails=(False, False))
S.stairs((XB, 3.0, 4.33), (XB, -5.0, 8.67), 1.6, mat="red_steel", rails=(False, False))
S.stairs((XA, -5.0, 8.67), (XA, 3.0, 13.0), 1.6, mat="red_steel", rails=(False, False))
S.slab((-23.7, -20.0, 3.0, 5.4), 4.33, "red_steel", thick=0.2)
S.slab((-23.7, -20.0, -7.2, -5.0), 8.67, "red_steel", thick=0.2)
S.slab((-21.9, -20.0, 3.0, 5.6), 13.0, "red_steel", thick=0.2)
S.rail([(-23.65, 3.0, 4.33), (-23.65, 5.35, 4.33), (-20.1, 5.35, 4.33)])
S.rail([(-20.1, -7.15, 8.67), (-23.65, -7.15, 8.67), (-23.65, -5.0, 8.67)])
S.rail([(-21.9, 3.0, 13.0), (-21.9, 5.55, 13.0), (-20.1, 5.55, 13.0)])
S.rail([(XA - 0.85, -5.0, 0.0), (XA - 0.85, 3.0, 4.33)], col=False)
S.rail([(XB - 0.85, 3.0, 4.33), (XB - 0.85, -5.0, 8.67)])
S.rail([(XA - 0.85, -5.0, 8.67), (XA - 0.85, 3.0, 13.0)])
for x, y, z in ((-23.6, 5.3, 13.0), (-23.6, -7.1, 13.0), (-21.9, 5.5, 13.0)):
    S.tube("ext", [(x, y, -0.2), (x, y, z)], 0.11, "red_steel", 8)
S.wall_lamp("W", (-20.0, 2.4), 15.4, group="ext")

S.parapet((AX - AW / 2, AX + AW / 2, AY - AW / 2, AY + AW / 2), AR, "brick_teal", h=1.0, gaps=(("E", 5.0, 7.4),))
# the roof: a wooden water tank on legs, a mast
for dx in (-1.1, 1.1):
    for dy in (-1.1, 1.1):
        S.tube("ext", [(-17.0 + dx, -2.6 + dy, AR), (-17.0 + dx, -2.6 + dy, AR + 1.6)], 0.11, "steel_dark", 8)
S.lathe("ext", [(0, 0), (1.55, 0), (1.55, 2.2), (1.7, 2.25), (0, 3.1)], "wood", (-17.0, -2.6, AR + 1.6), 24)
for h in (0.3, 1.1, 1.9):
    S.lathe("ext", [(1.57, 0), (1.62, 0.04), (1.57, 0.08)], "steel_dark", (-17.0, -2.6, AR + 1.6 + h), 24)
S.box("col", (3.2, 3.2, 3.0), (-17.0, -2.6, AR + 1.5), "col")
S.lantern_post(-9.0, -4.6, AR, h=2.4)
S.crate(-10.0, 1.6, AR, 0.8, rot=0.4)

# ------------------------------------------------------------------ the east tower (B)
BX, BY, BW = 16.0, -6.0, 11.0
BR = 24.0
tower(BX, BY, BW, (0.0, 9.5, 17.0), BR, "brick_rose", "stone_pale", doors=(("W", -6.0, 17.0),),
      hatch=(15.0, 20.4, -2.9, -0.9))
floor(BX, BY, BW, 9.5, (15.0, 20.4, -11.15, -9.1))
floor(BX, BY, BW, 17.0, (15.0, 20.4, -2.9, -0.85))
S.stairs((11.6, -10.1, 9.5), (20.4, -10.1, 17.0), 1.7, mat="wood_dark", group="int", rails=(False, True))
S.stairs((11.6, -1.9, 17.0), (20.4, -1.9, BR), 1.7, mat="wood_dark", group="int", rails=(True, False))
S.rail([(15.0, -9.1, 17.0), (19.4, -9.1, 17.0)], group="int", mat="wood_dark")
S.rail([(15.0, -10.9, 17.0), (15.0, -9.1, 17.0)], group="int", mat="wood_dark")
S.rail([(15.0, -0.95, BR), (15.0, -2.95, BR), (19.4, -2.95, BR)], group="ext")
flat(BX, BY - 0.2, 9.5, 1)
flat(BX, BY + 0.2, 17.0, 2)
S.hanging_lamp(BX, BY, 16.7, drop=0.7)
S.hanging_lamp(BX, BY, BR - 0.3, drop=0.7)
S.lamp(BX, BY, 15.0, 45)
S.lamp(BX, BY, 22.0, 45)
S.parapet((BX - BW / 2, BX + BW / 2, BY - BW / 2, BY + BW / 2), BR, "brick_rose", h=1.0, gaps=(("W", 4.3, 6.7),))
# the balcony the Grapple reaches from the water
S.slab((8.2, 10.6, -8.4, -3.6), 17.0, "stone_pale", thick=0.28)
for y in (-8.0, -4.0):
    S.tube("ext", [(10.5, y, 14.9), (8.6, y, 16.75)], 0.12, "red_steel", 8)
S.rail([(10.5, -8.35, 17.0), (8.25, -8.35, 17.0), (8.25, -7.1, 17.0)])
S.rail([(8.25, -4.9, 17.0), (8.25, -3.65, 17.0), (10.5, -3.65, 17.0)])
# roof clutter
S.box("ext", (2.2, 2.2, 1.2), (18.5, -8.6, BR + 0.6), "steel_light", r=0.16)
S.cyl("ext", 0.7, 0.14, (18.5, -8.6, BR + 1.2), "steel_dark", 20, bevel=0.03)
S.tube("ext", [(19.6, -2.0, BR), (19.6, -2.0, BR + 5.0)], 0.07, "steel_dark", 6)
for h in (3.4, 4.2, 4.9):
    S.tube("ext", [(19.0, -2.0, BR + h), (20.2, -2.0, BR + h)], 0.025, "steel_dark", 4)
S.ico("lights", 0.09, (19.6, -2.0, BR + 5.08), "redlamp", sub=2)

# ------------------------------------------------------------------ the street between them
S.car(0.0, 9.0, 0.0, 0.3, "car_blue")
S.car(2.0, -12.0, 0.0, 1.7, "car_yellow")
S.car(-4.0, 1.0, 0.0, -1.2, "car_red")
for x, y in ((-5.0, -8.0), (6.0, 6.0), (26.0, 8.0)):
    S.lantern_post(x, y, 0.0, h=4.4)
for x, y, r_ in ((-4.0, 8.0, 2.0), (6.0, -2.0, 1.6), (-24.0, 12.0, 1.8), (24.0, -15.0, 1.8)):
    S.weed(x, y, 0.0, n=9, h=2.0, r=r_)
    S.rubble(x + 2.0, y - 1.0, 0.0, 2.0, 1.6, 12)
S.wall_lamp("W", (BX - BW / 2, -3.0), 19.4, color="cyan", group="ext")

S.finish(
    "dc_towers.glb",
    {"ext": (2048, "drowned"), "int": (1024, "drowned_in"), "props": (1024, "drowned_in")},
    preview=(
        ("tow_hero.png", (-52, -52, 34), (0, -2, 13), 32),
        ("tow_stair.png", (-40, 14, 16), (-18, -2, 9), 28),
        ("tow_room.png", (-18.8, -3.0, 9.0), (-10, 2, 7.4), 16),
        ("tow_roof.png", (-11.5, 0.5, AR + 1.7), (13, -6, 23.0), 24),
    ),
    ground=80, water=8.0,
)
