"""Glasshouse Hill: the cracked iron-and-glass dome with its old rubber trees, the potting shed, and a small grove
outside. Origin = map (336, 380) on the hill's flat top; floor level +40.

    DC_FAST=1 python dc_glasshouse.py --shots
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dc_common import *  # noqa: F403

S = City("dc_glasshouse", level=40.0, seed=31)
CX, CY, A, B, C, BASE = -10.0, 0.0, 22.0, 15.0, 11.0, 1.2


def pt(th, ph, grow=0.0):
    return Vector((CX + math.cos(th) * math.cos(ph) * (A + grow), CY + math.sin(th) * math.cos(ph) * (B + grow), BASE + math.sin(ph) * (C + grow)))


def ang_near(th, at, half):
    return abs((th - at + math.pi) % TAU - math.pi) < half


DOORS = (-math.pi * 0.5, math.pi)  # south and west
NT = 36
PHIS = [math.radians(v) for v in (0, 17, 34, 50, 65, 78)]

# ------------------------------------------------------------------ brick footing with a stone cap
for i in range(72):
    t0, t1 = TAU * i / 72, TAU * (i + 1) / 72
    tm = (t0 + t1) / 2
    if any(ang_near(tm, d, 0.11) for d in DOORS):
        continue
    a, b = pt(t0, 0), pt(t1, 0)
    mid, d = (a + b) / 2, b - a
    yaw = math.atan2(d.y, d.x)
    S.box("ext", (d.length + 0.06, 0.55, BASE), (mid.x, mid.y, BASE / 2), "brick_red", r=0.03, rot=(0, 0, yaw))
    S.box("ext", (d.length + 0.08, 0.68, 0.14), (mid.x, mid.y, BASE + 0.05), "stone_pale", r=0.03, rot=(0, 0, yaw))
    S.box("col", (d.length + 0.06, 0.4, 3.6), (mid.x, mid.y, 1.8), "col", rot=(0, 0, yaw))

# ------------------------------------------------------------------ ribs, rings and glass
for i in range(NT):
    th = TAU * i / NT
    door = any(ang_near(th, d, 0.11) for d in DOORS)
    ph0 = math.radians(20) if door else 0.0
    S.tube("ext", [tuple(pt(th, ph0 + (math.radians(84) - ph0) * j / 14)) for j in range(15)], 0.085 if i % 3 == 0 else 0.05,
           "copper" if i % 3 == 0 else "steel_light", 6)
for ph in PHIS[1:] + [math.radians(84)]:
    S.tube("ext", [tuple(pt(TAU * i / NT, ph)) for i in range(NT + 1)], 0.07, "copper", 6)
for i in range(NT):
    t0, t1 = TAU * i / NT, TAU * (i + 1) / NT
    tm = (t0 + t1) / 2
    for j, (p0, p1) in enumerate(zip(PHIS, PHIS[1:])):
        if j < 2 and any(ang_near(tm, d, 0.2) for d in DOORS):
            continue
        roll = S.rng.random()
        if roll < 0.13 + 0.05 * j:  # broken out
            if S.rng.random() < 0.5:
                S.quad("glass", [pt(t0, p0), pt(t0 * 0.4 + t1 * 0.6, p0), pt(t0, p0 * 0.6 + p1 * 0.4)], "pane")
            continue
        S.quad("glass", [pt(t0, p0, -0.02), pt(t1, p0, -0.02), pt(t1, p1, -0.02), pt(t0, p1, -0.02)], "pane")
# the lantern on top
top = BASE + math.sin(math.radians(84)) * C
S.cyl("ext", 2.35, 0.3, (CX, CY, top - 0.1), "copper", 32, bevel=0.06)
for i in range(10):
    a = TAU * i / 10
    S.tube("ext", [(CX + math.cos(a) * 2.0, CY + math.sin(a) * 2.0, top + 0.1), (CX + math.cos(a) * 2.0, CY + math.sin(a) * 2.0, top + 1.5)], 0.06, "steel_light", 6)
S.lathe("ext", [(2.4, 0.0), (1.8, 0.55), (0.7, 1.05), (0.12, 1.3), (0.08, 2.0), (0, 2.05)], "copper", (CX, CY, top + 1.45), 32)
# porches at the two doors
for d in DOORS:
    p = pt(d, 0)
    n = Vector((math.cos(d), math.sin(d), 0))
    t = Vector((-n.y, n.x, 0))
    yaw = math.atan2(t.y, t.x)
    for s in (-1.5, 1.5):
        q = p + t * s + n * 0.3
        S.column(q.x, q.y, 0.0, 3.3, r=0.2)
    q = p + n * 0.3
    S.box("ext", (3.7, 0.55, 0.45), (q.x, q.y, 3.5), "stone_pale", r=0.1, rot=(0, 0, yaw))
    S.prism("ext", [(-1.9, 0), (1.9, 0), (0, 1.1)], 0.4, "brick_cream", (q.x, q.y, 3.72), rot=(0, 0, yaw), r=0.05)
S.sign("GLASSHOUSE", (CX, CY - B - 0.6, 3.5), 0.42, "S", "brick_teal")

# ------------------------------------------------------------------ inside: paths, beds, trees, the pool
S.lathe("int", [(0, 0.0), (A - 0.4, 0.0), (A - 0.4, 0.02), (0, 0.02)], "soil", (CX, CY, 0), 64, scale=(1, (B - 0.4) / (A - 0.4), 1))
for i in range(46):  # flagged paths from each door to the pool
    x = CX - A + 1.0 + i * 0.93
    S.box("int", (0.86, 2.2, 0.03), (x, CY + S.rng.uniform(-0.06, 0.06), 0.03), "stone_pale", r=0.012)
for i in range(16):
    y = CY - B + 0.8 + i * 0.93
    S.box("int", (2.2, 0.86, 0.03), (CX + S.rng.uniform(-0.06, 0.06), y, 0.032), "stone_pale", r=0.012)
S.lathe("props", [(0, 0), (3.2, 0), (3.35, 0.1), (3.3, 0.55), (3.45, 0.62), (3.3, 0.7), (2.95, 0.68), (2.9, 0.15), (0, 0.15)], "tile_teal", (CX, CY, 0), 40)
S.lathe("glass", [(0, 0.42), (2.92, 0.42)], "pane", (CX, CY, 0), 40)
S.lathe("props", [(0, 0), (0.5, 0.0), (0.22, 0.4), (0.18, 1.2), (0.95, 1.5), (0.9, 1.62), (0.14, 1.55), (0.1, 2.3), (0.34, 2.45), (0, 2.6)], "marble", (CX, CY, 0.1), 24)
for bx, by, bw, bd in ((-22.0, 6.0, 7, 2.4), (-22.0, -6.0, 7, 2.4), (1.5, 7.0, 7.5, 2.4), (1.5, -7.0, 7.5, 2.4), (-13.0, 10.5, 6, 2.0)):
    S.box("props", (bw, bd, 0.5), (bx, by, 0.25), "brick_cream", r=0.08)
    S.box("props", (bw - 0.3, bd - 0.3, 0.08), (bx, by, 0.52), "soil")
    for i in range(int(bw * 3)):
        x, y = bx - bw / 2 + 0.3 + i * 0.33, by + S.rng.uniform(-bd / 2 + 0.4, bd / 2 - 0.4)
        if S.rng.random() < 0.55:
            S.weed(x, y, 0.55, n=4, h=0.55, r=0.14)
        else:
            S.tube("props", [(x, y, 0.55), (x + S.rng.uniform(-0.2, 0.2), y + S.rng.uniform(-0.2, 0.2), 1.0)], 0.014, "bark", 4)
for x, y, h in ((-23.0, 0.0 + 4.5, 7.0), (-18.0, -8.5, 6.2), (-4.0, 9.0, 7.4), (4.5, -2.8, 6.6), (-3.5, -9.0, 5.6), (-17.5, 7.0, 5.2)):
    S.tree(x, y, 0.02, h=h, spread=2.7)
for x, y, rot in ((-10.0 - 4.6, -2.0, -math.pi / 2), (-10.0 + 4.6, 2.0, math.pi / 2)):
    S.bench(x, y, 0.0, rot=rot, w=2.2)
S.hanging_lamp(CX - 9, CY, 6.2, drop=2.4)
S.hanging_lamp(CX + 9, CY, 6.2, drop=2.4)
for s in (-9, 9):
    S.tube("props", [(CX + s, CY - 11.4, 6.35), (CX + s, CY + 11.4, 6.35)], 0.06, "copper", 6)
    S.lamp(CX + s, CY, 3.3, 30)

# ------------------------------------------------------------------ the potting shed
SX, SY, SW, SD = 26.0, 4.0, 11.0, 8.0
body = S.shell(SX, SY, SW, SD, 3.2, "brick_cream", "plaster", floor_z=0.12, t=0.3, r=0.35, floor_mat="stone_pale")
S.doorway(body, "W", (SX - SW / 2, SY - 1.2), w=1.4, h=2.35, floor_z=0.12, frame="brick_teal", depth=0.3)
for x in (SX - 2.6, SX + 2.4):
    S.window(body, "S", (x, SY - SD / 2), 1.6, 1.2, 1.0, depth=0.3, frame="brick_teal", mullions=2)
    S.window(body, "N", (x, SY + SD / 2), 1.6, 1.2, 1.0, depth=0.3, frame="brick_teal", mullions=2)
S.window(body, "E", (SX + SW / 2, SY), 1.4, 1.2, 1.0, depth=0.3, frame="brick_teal")
S.finish_shell(body, ["plaster"])
S.gable_roof(SX, SY, SW, SD, 3.4, 2.1, "slate_red", over=0.5, axis="x", snow=0, gable_mat="brick_cream")
S.chimney_pot(SX + 3.6, SY + 1.2, 4.6, h=1.3)
S.table(SX + 2.0, SY + SD / 2 - 0.9, 0.12, 3.4, 0.95)
for i in range(7):
    x = SX + 0.6 + i * 0.46
    S.lathe("props", [(0, 0), (0.1, 0), (0.15, 0.22), (0.17, 0.23), (0.17, 0.26), (0.12, 0.25), (0, 0.2)], "slate_red", (x, SY + SD / 2 - 0.9 + S.rng.uniform(-0.2, 0.2), 0.89), 12)
    if i % 2:
        S.weed(x, SY + SD / 2 - 0.9, 1.1, n=4, h=0.28, r=0.07)
S.shelf(SX - 3.4, SY + SD / 2 - 0.5, 0.12, w=2.4, rot=0.0)
S.shelf(SX + SW / 2 - 0.5, SY - 1.5, 0.12, w=2.2, rot=-math.pi / 2)
for x, y, m in ((SX - 4.2, SY - 2.6, "canvas"), (SX - 3.4, SY - 3.0, "canvas"), (SX - 3.9, SY - 2.3, "ochre")):
    S.ico("props", 0.45, (x, y, 0.45), m, scale=(1, 0.8, 1.15), sub=2, rough=0.14)
S.barrel(SX + 3.8, SY - 2.8, 0.12, mat="blue")
for x, z in ((SX - 1.8, 0), (SX - 1.3, 0), (SX - 0.8, 0)):
    S.tube("props", [(x, SY + SD / 2 - 0.45, 0.14), (x + 0.06, SY + SD / 2 - 0.34, 1.6)], 0.022, "wood", 5)
    S.box("props", (0.22, 0.04, 0.26), (x + 0.06, SY + SD / 2 - 0.34, 1.68), "steel_dark", r=0.015)
S.hanging_lamp(SX, SY, 3.15, drop=0.4)
S.lamp(SX, SY, 2.4, 20)

# ------------------------------------------------------------------ the grove outside, a water tower, low walls
for x, y, h in ((22.0, -12.0, 6.5), (31.0, -16.0, 7.2), (38.0, -8.0, 6.0), (40.0, 8.0, 5.5), (33.0, 16.0, 6.8), (21.0, 18.0, 5.8)):
    S.tree(x, y, 0.0, h=h, spread=3.0)
for s in (-1, 1):
    for t in (-1, 1):
        S.tube("ext", [(36.0 + s * 1.7, -19.0 + t * 1.7, 0.0), (36.0 + s * 1.2, -19.0 + t * 1.2, 7.0)], 0.12, "red_steel", 8)
S.lathe("ext", [(0, 6.9), (2.0, 6.9), (2.15, 7.1), (2.15, 9.6), (2.0, 9.8), (0, 9.8)], "brick_teal", (36.0, -19.0, 0), 28)
S.lathe("ext", [(2.3, 9.75), (0.9, 10.7), (0, 11.0)], "copper", (36.0, -19.0, 0), 28)
S.box("col", (3.6, 3.6, 2.4), (36.0, -19.0, 1.2), "col")
for x0, x1, y in ((16.0, 30.0, -23.0), (-40.0, -28.0, -20.0)):
    S.box("ext", (x1 - x0, 0.5, 0.8), ((x0 + x1) / 2, y, 0.4), "stone_pale", r=0.12)

S.finish(
    "dc_glasshouse.glb",
    {"ext": (2048, "drowned"), "int": (1024, "drowned_in"), "props": (1024, "drowned_in")},
    preview=(
        ("glass_hero.png", (-46, -48, 22), (0, 0, 4), 30),
        ("glass_in.png", (-30.0, -1.0, 2.4), (-4, 0, 4.0), 18),
        ("glass_door.png", (-12, -30, 3.0), (-9, -12, 4.0), 24),
        ("glass_shed.png", (14, -6, 4.0), (28, 4, 2.0), 24),
    ),
    ground=90,
)
