"""The sea barrier running out from the Engine Works: a walkway on a battered concrete wall, three pump towers
standing on its ice side, sluice hoists and a beacon house at the far end. Origin = its shore end, map (397, 14);
z = 0 is that shore ground, so the sea ice lies about 2 m below.

    FS_FAST=1 python fs_barrier.py --shots
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fs_common import *  # noqa: F403

S = Site("fs_barrier", seed=12)
TAU = math.tau
H, HW, BASE = 1.5, 3.0, -4.0  # deck height, half width, foot (under the ice)
LINE = [Vector((0, 0, 0)), Vector((58, -134, 0)), Vector((93, -304, 0))]
SEG = [(b - a) for a, b in zip(LINE, LINE[1:])]
LEN = [s.length for s in SEG]
TOTAL = sum(LEN)


def at(s):
    """Point, direction and left-hand normal at distance s along the barrier."""
    for i, ln in enumerate(LEN):
        if s <= ln or i == len(LEN) - 1:
            d = SEG[i].normalized()
            return LINE[i] + d * s, d, Vector((-d.y, d.x, 0))
        s -= ln


# ------------------------------------------------------------------ the wall: a swept, battered section
section = [(-HW - 1.3, BASE), (-HW - 0.35, H - 0.55), (-HW - 0.45, H - 0.4), (-HW - 0.45, H - 0.02), (-HW, H),
           (HW, H), (HW + 0.45, H - 0.02), (HW + 0.45, H - 0.4), (HW + 0.35, H - 0.55), (HW + 1.3, BASE)]
stations = [0.0, LEN[0] - 0.02, LEN[0] + 0.02, TOTAL]
fill = []
for a, b in zip(stations, stations[1:]):
    n = max(1, int((b - a) / 12))
    fill += [a + (b - a) * i / n for i in range(n)]
fill.append(TOTAL)
bm = bmesh.new()
rings = []
for s in fill:
    p, d, n = at(s)
    if abs(s - LEN[0]) < 0.05:  # mitre the bend
        n = (at(LEN[0] - 1)[2] + at(LEN[0] + 1)[2]).normalized()
        p = LINE[1]
    rings.append([bm.verts.new(p + n * u + Vector((0, 0, z))) for u, z in section])
for a, b in zip(rings, rings[1:]):
    for i in range(len(section) - 1):
        bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
bm.faces.new(rings[0][::-1])
bm.faces.new(rings[-1])
S.mesh("ext", bm, "concrete", smooth=True, sharp=30, name="wall")

# expansion joints, buttress piers and a rust streaked band
s = 9.0
while s < TOTAL - 4:
    p, d, n = at(s)
    yaw = math.atan2(d.y, d.x)
    for side in (-1, 1):
        q = p + n * side * (HW + 0.75)
        S.box("ext", (1.3, 1.1, 5.0), (q.x, q.y, H - 3.1), "concrete_dark", r=0.3, rot=(side * -0.16, 0, yaw))
    S.box("ext", (0.1, HW * 2 - 0.2, 0.012), (p.x, p.y, H + 0.006), "black", rot=(0, 0, yaw))
    s += 16.0

# ramp up from the shore
p0, d0, n0 = at(0)
foot = p0 - d0 * 5.0
S.stairs((foot.x, foot.y, -0.15), (p0.x, p0.y, H), 4.0, mat="steel_dark", group="ext", solid_under="concrete_dark")

# rails both sides (gap at the beacon house), parapet snow
for side in (-1, 1):
    for i in range(len(LINE) - 1):
        a, b = LINE[i], LINE[i + 1]
        d = (b - a).normalized()
        n = Vector((-d.y, d.x, 0))
        a2 = a + n * side * (HW + 0.15) + d * (0.3 if i == 0 else 0.8)
        b2 = b + n * side * (HW + 0.15) - d * (6.5 if i == 1 else 0.8)
        S.rail([(a2.x, a2.y, H), (b2.x, b2.y, H)], h=1.05, post=3.0, mat="steel_dark", group="ext")
s = 2.0
while s < TOTAL - 8:
    p, d, n = at(s)
    side = -1 if int(s / 13) % 2 else 1
    ln = 2.5 + S.rng.random() * 4
    S.drift(*(p + n * side * (HW - 0.45))[:2], ln, 0.55, 0.14 + S.rng.random() * 0.18, rot=math.atan2(d.y, d.x), seed=s,
            group="snow", z=H, segs=16, rings=4)
    s += 7.0 + S.rng.random() * 5

# the brine main running along the land side of the walk, on saddles, with flanges and valve wheels
def off(s, u, z):
    p, d, n = at(s)
    if abs(s - LEN[0]) < 2.5:
        n = (at(LEN[0] - 3)[2] + at(LEN[0] + 3)[2]).normalized()
    q = p + n * u
    return (q.x, q.y, z)


path = [off(1.5 + i * 6.0, HW - 0.55, H + 0.42) for i in range(int((TOTAL - 10) / 6.0))]
S.tube("ext", path, 0.24, "teal", 12)
for i, q in enumerate(path):
    p, d, n = at(1.5 + i * 6.0)
    yaw = math.atan2(d.y, d.x)
    S.box("ext", (0.22, 0.56, 0.24), (q[0], q[1], H + 0.12), "steel_dark", r=0.04, rot=(0, 0, yaw))
    if i % 3 == 0:
        S.lathe("ext", [(0.23, -0.07), (0.32, -0.05), (0.32, 0.05), (0.23, 0.07)], "steel_dark", q, 18, rot=(0, math.pi / 2, yaw))
    if i % 11 == 5:
        S.cyl("ext", 0.06, 0.45, (q[0], q[1], q[2] + 0.18), "steel_dark", 10)
        S.lathe("ext", [(0.27, -0.03), (0.32, 0.0), (0.27, 0.03)], "red", (q[0], q[1], q[2] + 0.66), 24)
        for a in (0.0, math.pi / 2):
            S.tube("ext", [(q[0] - math.cos(a) * 0.29, q[1] - math.sin(a) * 0.29, q[2] + 0.66), (q[0] + math.cos(a) * 0.29, q[1] + math.sin(a) * 0.29, q[2] + 0.66)], 0.02, "red", 6)
for i in range(len(path) - 1):
    a, b = Vector(path[i]), Vector(path[i + 1])
    S.col_wall((a.x, a.y, H), (b.x, b.y, H), 0.72)
# bollards, and stores left beside each tower
s = 8.0
while s < TOTAL - 12:
    q = off(s, -(HW - 0.3), H)
    S.lathe("ext", [(0, 0), (0.2, 0), (0.14, 0.12), (0.12, 0.42), (0.19, 0.5), (0.17, 0.58), (0, 0.6)], "steel_dark", q, 14)
    s += 12.0
for i, s in enumerate((LEN[0] - 4, LEN[0] + 46, LEN[0] + 96)):
    q = off(s, -(HW - 0.75), H)
    S.crate(q[0], q[1], H, 0.7, rot=0.3 * i, group="ext")
    q = off(s + 1.1, -(HW - 0.65), H)
    S.barrel(q[0], q[1], H, mat="ochre" if i % 2 else "rust", group="ext")

# lamp posts
s = 14.0
k = 0
while s < TOTAL - 12:
    p, d, n = at(s)
    q = p + n * (HW - 0.15) * (1 if k % 2 else -1)
    S.lathe("ext", [(0, 0), (0.18, 0), (0.09, 0.2), (0.06, 3.4), (0, 3.42)], "steel_dark", (q.x, q.y, H), 12)
    top = q + n * (-0.5 if k % 2 else 0.5)
    S.tube("ext", [(q.x, q.y, H + 3.35), (top.x, top.y, H + 3.55)], 0.04, "steel_dark", 6)
    S.lathe("ext", [(0.02, 0.1), (0.2, 0.0), (0.18, -0.02), (0.02, 0.06)], "steel_dark", (top.x, top.y, H + 3.45), 14)
    S.ico("lights", 0.1, (top.x, top.y, H + 3.38), "cyan", sub=2)
    s += 30.0
    k += 1

# ------------------------------------------------------------------ pump towers on the ice side, sluice hoists
for i, s in enumerate((LEN[0] + 4, LEN[0] + 54, LEN[0] + 104)):
    p, d, n = at(s)
    q = p - n * (HW + 4.4)
    prof = [(0, BASE), (4.6, BASE), (4.2, 0.0), (3.9, H + 2.6), (4.25, H + 2.8), (4.25, H + 3.2), (3.7, H + 3.35),
            (3.0, H + 4.5), (1.7, H + 5.2), (0, H + 5.45)]
    S.lathe("ext", prof, "concrete", (q.x, q.y, 0), 36)
    S.snow_cap(S.groups["ext"][-1], 0.25, seed=i + 3, min_up=0.6, cell=0.8)
    S.lathe("lights", [(3.93, -0.13), (3.98, 0.0), (3.93, 0.13)], "cyan", (q.x, q.y, H + 1.9), 36)
    S.lathe("ext", [(3.9, -0.35), (4.15, -0.22), (4.15, 0.22), (3.9, 0.35)], "teal", (q.x, q.y, H + 0.9), 36)
    for j in range(3):  # big feed pipes into the wall
        u = -1.8 + j * 1.8
        a = q + d * u + n * 3.2
        b = p - n * (HW + 0.2) + d * u
        S.tube("ext", [(a.x, a.y, H - 1.5), (b.x, b.y, H - 1.5)], 0.5, "steel", 14)
    for j in range(14):
        a = TAU * j / 14
        S.lathe("snow", [(0, -0.5 - S.rng.random()), (0.09, -0.25), (0.14, 0.02), (0, 0.05)], "ice",
                (q.x + math.cos(a) * 4.15, q.y + math.sin(a) * 4.15, H + 2.75), 6)
    # sluice hoist straddling the walk
    hs = s + 25
    if hs < TOTAL - 10:
        p, d, n = at(hs)
        yaw = math.atan2(d.y, d.x)
        for side in (-1, 1):
            q = p + n * side * (HW + 0.05)
            S.box("ext", (0.45, 0.45, 3.9), (q.x, q.y, H + 1.95), "steel_dark", r=0.08, rot=(0, 0, yaw))
        S.box("ext", (0.6, HW * 2 + 1.0, 0.55), (p.x, p.y, H + 4.0), "rust", r=0.1, rot=(0, 0, yaw))
        S.snow_cap(S.groups["ext"][-1], 0.16, seed=i + 8)
        for side in (-0.5, 0.5):
            q = p + n * side * 3.4
            S.lathe("ext", [(0.55, -0.12), (0.7, 0.0), (0.55, 0.12)], "ochre", (q.x, q.y, H + 4.5), 24, rot=(math.pi / 2, 0, yaw))
            S.lathe("ext", [(0, -0.14), (0.12, -0.14), (0.12, 0.14), (0, 0.14)], "steel", (q.x, q.y, H + 4.5), 12, rot=(math.pi / 2, 0, yaw))
        S.icicles((p + n * -3).to_tuple()[:2] + (H + 3.72,), (p + n * 3).to_tuple()[:2] + (H + 3.72,), 16, 0.6, seed=i)

# ------------------------------------------------------------------ the beacon house at the seaward end
p, d, n = at(TOTAL - 3.2)
BX, BY = p.x, p.y
S.lathe("ext", [(0, BASE), (6.2, BASE), (5.0, H - 0.5), (4.9, H), (0, H)], "concrete_dark", (BX, BY, 0), 36)
body = S.shell(BX, BY, 5.4, 5.4, H + 3.0, "red", "plaster", floor_z=H + 0.04, t=0.26, r=1.0, floor_mat="wood_dark", plinth=None)
S.doorway(body, "N", (BX, BY + 2.7), w=1.3, h=2.3, floor_z=H + 0.04, step=False, depth=0.26)
S.window(body, "W", (BX - 2.7, BY), 1.2, 1.0, H + 1.1, depth=0.26, frame="cream")
S.window(body, "E", (BX + 2.7, BY), 1.2, 1.0, H + 1.1, depth=0.26, frame="cream")
S.window(body, "S", (BX, BY - 2.7), 2.0, 1.0, H + 1.1, depth=0.26, frame="cream", mullions=2)
S.finish_shell(body, ["plaster"])
S.lathe("ext", [(0, H + 3.2), (3.5, H + 3.2), (3.3, H + 3.45), (1.4, H + 4.5), (1.2, H + 4.6), (0, H + 4.6)], "steel_dark", (BX, BY, 0), 32)
S.snow_cap(S.groups["ext"][-1], 0.22, seed=30, min_up=0.55)
S.lathe("ext", [(0, 0), (0.9, 0), (0.85, 0.3), (0.3, 0.4), (0.3, 3.2), (0.75, 3.35), (0.75, 3.55), (0, 3.6)], "cream", (BX, BY, H + 4.5), 20)
S.ico("lights", 0.55, (BX, BY, H + 8.45), "redlamp", sub=3)
S.lathe("ext", [(0, 0.25), (0.8, 0.0), (0, 0.06)], "steel_dark", (BX, BY, H + 9.0), 20)
S.table(BX - 1.5, BY - 0.6, H + 0.04, 1.1, 0.75)
S.chair(BX - 0.65, BY - 0.6, H + 0.04, rot=-math.pi / 2)
S.paper(BX - 1.5, BY - 0.6, H + 0.8, rot=0.3)
S.shelf(BX + 1.7, BY - 1.6, H + 0.04, w=1.3, rot=math.pi, h=1.8)
S.barrel(BX + 1.9, BY + 1.3, H + 0.04, r=0.26, h=0.75, mat="teal")
S.wall_lamp("E", (BX - 2.44, BY + 1.3), H + 2.0)
S.lamp(BX, BY, H + 2.4, 22)

# ice piled up against the sea side of the wall
s = 40.0
while s < TOTAL - 16:
    p, d, n = at(s)
    for j in range(5):
        q = p - n * (HW + 1.6 + S.rng.random() * 2.2) + d * (S.rng.random() * 7 - 3.5)
        S.ico("snow", 0.6 + S.rng.random() * 1.1, (q.x, q.y, -2.0 + S.rng.random() * 0.5), "snow",
              scale=(1.2, 0.9, 0.55), sub=1, rough=0.45, seed=s + j, flat=True,
              rot=(S.rng.random() * 0.6, S.rng.random() * 0.6, S.rng.random() * 3))
    s += 23.0

S.finish(
    "fs_barrier.glb",
    {"ext": (2048, "frost"), "int": (512, "frost_in"), "props": (512, "frost_in")},
    preview=(
        ("barrier_hero.png", (-70, -80, 34), (55, -170, 0), 26),
        ("barrier_walk.png", (7, -16, 4.0), (52, -125, 2.5), 26),
        ("barrier_house.png", (85, -282, 6), (93, -303, 3.5), 24),
    ),
    ground=0.1,
)
