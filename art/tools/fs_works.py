"""The Lock and Engine Works: the gatehouse, the engine hall with the cold engines that never switched off, and
the Cold Stack that can be seen from the landing. Origin = map (405, 35); the Stack is 13 m north of it.
The sea barrier is a separate model (fs_barrier.py).

    FS_FAST=1 python fs_works.py --shots
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fs_common import *  # noqa: F403

S = Site("fs_works", seed=7)
TAU = math.tau
FZ = 0.15

# ------------------------------------------------------------------ engine hall: 26 x 16 m, barrel roof
W, D, CEIL, T = 26.0, 16.0, 7.0, 0.5
HX, HY = 0.0, -8.0
SOUTH, NORTH, WEST, EAST = HY - D / 2, HY + D / 2, HX - W / 2, HX + W / 2
body = S.shell(HX, HY, W, D, CEIL, "concrete", "plaster", floor_z=FZ, t=T, r=0.9, floor_mat=None)
S.box("int", (W - 2 * T, D - 2 * T, 0.05), (HX, HY, FZ - 0.015), "concrete_dark")
S.doorway(body, "W", (WEST, HY - 1.0), w=2.6, h=3.2, floor_z=FZ, depth=0.5)
S.doorway(body, "S", (HX - 8.0, SOUTH), w=1.6, h=2.5, floor_z=FZ, depth=0.5)
for i, x in enumerate((-2.4, 3.2, 8.8)):
    S.window(body, "S", (HX + x, SOUTH), 2.0, 2.8, 2.4, depth=0.5, mullions=2)
for x in (-8.0, -2.4, 3.2, 8.8):
    S.window(body, "N", (HX + x, NORTH), 1.6, 1.4, 4.6, depth=0.5, mullions=1)
S.window(body, "E", (EAST, HY + 2.5), 2.0, 2.8, 2.4, depth=0.5, mullions=2)
S.window(body, "E", (EAST, HY - 2.5), 2.0, 2.8, 2.4, depth=0.5, mullions=2)
# open the flat ceiling: the hall looks up into the barrel vault
S.cut(body, S.box(None, (W - 2 * T, D - 2 * T, 2.0), (HX, HY, CEIL + 0.45), "plaster", r=0.4))
S.finish_shell(body, ["plaster"])
# rounded buttresses between the windows
for x in (WEST + 0.3, -5.2, 0.4, 6.0, EAST - 0.3):
    for face_y, s in ((SOUTH, -1), (NORTH, 1)):
        S.box("ext", (0.9, 0.75, CEIL - 0.4), (x, face_y + s * 0.2, (CEIL - 0.4) / 2), "concrete_dark", r=0.22)
        S.lathe("ext", [(0, 0), (0.45, 0), (0.0, 0.6)], "concrete_dark", (x, face_y + s * 0.18, CEIL - 0.45), 16, scale=(1, 0.8, 1))
# cornice and a painted band
for face, at, ln in (("S", (HX, SOUTH), W - 1.0), ("N", (HX, NORTH), W - 1.0), ("E", (EAST, HY), D - 1.0), ("W", (WEST, HY), D - 1.0)):
    S.wall_box("ext", face, at, 0, 0.1, CEIL + 0.05, (ln, 0.3, 0.35), "concrete_dark", r=0.1)
    S.wall_box("ext", face, at, 0, 0.015, 5.85, (ln, 0.05, 0.45), "teal", r=0.015)

# barrel roof
RISE, OVER = 3.6, 0.45


def arch_pts(half, rise, n=28):
    return [(half * math.cos(math.pi * i / n), rise * math.sin(math.pi * i / n) ** 0.85) for i in range(n + 1)]


def vault(length, half, rise, thick, mat, z, snow=True):
    bm = bmesh.new()
    outer = arch_pts(half + thick, rise + thick)
    inner = arch_pts(half, rise)
    ring = outer + inner[::-1]
    v0 = [bm.verts.new((-length / 2, HY + y, z + h)) for y, h in ring]
    v1 = [bm.verts.new((length / 2, HY + y, z + h)) for y, h in ring]
    n = len(ring)
    for i in range(n):
        bm.faces.new((v0[i], v0[(i + 1) % n], v1[(i + 1) % n], v1[i]))
    m = len(outer)
    for i in range(m - 1):  # end rims
        a, b, c, d = i, i + 1, n - 2 - i, n - 1 - i
        bm.faces.new((v0[a], v0[b], v0[c], v0[d]))
        bm.faces.new((v1[d], v1[c], v1[b], v1[a]))
    o = S.mesh("ext", bm, mat, smooth=True, sharp=50, name="vault")
    if snow:
        S.snow_cap(o, 0.3, seed=2, cell=0.9, min_up=0.62)
    return o


zr = CEIL + 0.2
vault(W + OVER * 2, D / 2 - 0.1, RISE, 0.22, "steel_dark", zr)
for i in range(12):  # standing seams
    x = -W / 2 - OVER + 0.3 + i * (W + 2 * OVER - 0.6) / 11
    S.tube("ext", [(x, HY + y, zr + h + 0.04) for y, h in arch_pts(D / 2 + 0.13, RISE + 0.24, 20)], 0.07, "rust" if i % 3 == 1 else "steel", 6)
for s in (-1, 1):  # end walls of the vault, each with a round window
    x = s * (W / 2 - 0.3)
    pts = [(y, h) for y, h in arch_pts(D / 2 - 0.12, RISE - 0.02, 28)]
    S.prism("ext", [(y, h) for y, h in pts], 0.5, "concrete", (x, HY, zr - 0.05), rot=(0, 0, math.pi / 2), r=0.03)
    S.lathe("ext", [(1.15, -0.05), (1.4, 0.05), (1.15, 0.2)], "steel_dark", (x + s * 0.2, HY, zr + 1.5), 32, rot=(0, s * math.pi / 2, 0))
    S.lathe("lights", [(0, 0.06), (1.16, 0.06)], "cyan", (x + s * 0.22, HY, zr + 1.5), 32, rot=(0, s * math.pi / 2, 0))
    for a in range(4):
        S.box("ext", (0.06, 2.3, 0.08), (x + s * 0.32, HY, zr + 1.5), "steel_dark", rot=(a * math.pi / 4, 0, 0))
# ridge vents
for x in (-7, 0, 7):
    S.lathe("ext", [(0, 0), (0.75, 0), (0.7, 0.8), (0.95, 0.95), (0.6, 1.25), (0, 1.35)], "steel_dark", (x, HY, zr + RISE - 0.05), 20)
    S.snow_cap(S.groups["ext"][-1], 0.14, seed=x, min_up=0.55)
S.icicles((WEST, SOUTH - 0.55, CEIL - 0.1), (EAST, SOUTH - 0.55, CEIL - 0.1), 60, 0.9, seed=5)

# trusses inside the vault, sitting on the wall tops
for i in range(5):
    x = -W / 2 + T + 1.2 + i * (W - 2 * T - 2.4) / 4
    S.tube("props", [(x, HY + y * 0.975, zr - 0.02 + h * 0.96) for y, h in arch_pts(D / 2 - 0.1, RISE, 20)], 0.13, "steel_dark", 8)
    S.tube("props", [(x, HY - D / 2 + T - 0.1, zr + 0.55), (x, HY + D / 2 - T + 0.1, zr + 0.55)], 0.09, "steel_dark", 8)
    S.tube("props", [(x, HY, zr + 0.55), (x, HY, zr + RISE - 0.15)], 0.06, "steel_dark", 6)

# ------------------------------------------------------------------ the three cold engines
def ring(cx, cy, cz, r, t, mat, group="props", seg=40):
    """A torus-like band around the y axis."""
    return S.lathe(group, [(r - t, -t), (r + t, -t * 0.4), (r + t, t * 0.4), (r - t, t)], mat, (cx, cy, cz), seg,
                   rot=(math.pi / 2, 0, 0))


ENG_X, ENG_Y, ENG_Z, ER, EL = (-6.0, 0.4, 6.8), HY + 0.6, 2.15, 1.55, 7.6
for n, ex in enumerate(ENG_X):
    # drum, along y: end caps domed
    S.lathe("props", [(0, -EL / 2), (ER * 0.55, -EL / 2 + 0.05), (ER * 0.9, -EL / 2 + 0.28), (ER, -EL / 2 + 0.7),
                      (ER, EL / 2 - 0.7), (ER * 0.9, EL / 2 - 0.28), (ER * 0.55, EL / 2 - 0.05), (0, EL / 2)],
            "steel_light", (ex, ENG_Y, ENG_Z), 40, rot=(math.pi / 2, 0, 0))
    for y in (-2.9, -2.3, -1.7, 1.7, 2.3, 2.9):  # cooling fins
        ring(ex, ENG_Y + y, ENG_Z, ER + 0.2, 0.06, "steel_dark")
    for y in (-0.85, 0.85):
        ring(ex, ENG_Y + y, ENG_Z, ER + 0.07, 0.1, "brass")
    ring(ex, ENG_Y, ENG_Z, ER + 0.012, 0.3, "cyan", group="lights")
    for y in (-0.32, 0.32):
        ring(ex, ENG_Y + y, ENG_Z, ER + 0.05, 0.05, "steel_dark")
    for y in (-2.6, 2.6):  # cradles
        S.box("props", (2.6, 0.55, 0.9), (ex, ENG_Y + y, FZ + 0.45), "concrete_dark", r=0.14)
        for s in (-1, 1):
            S.box("props", (0.4, 0.42, 1.0), (ex + s * 1.05, ENG_Y + y, FZ + 1.2), "steel_dark", r=0.08, rot=(0, -s * 0.5, 0))
    S.box("col", (ER * 1.9, EL, 3.6), (ex, ENG_Y, 1.8), "col")
    # flywheel on the south end, hub and spokes
    wy = ENG_Y - EL / 2 - 0.35
    ring(ex, wy, ENG_Z, 1.3, 0.13, "red")
    S.lathe("props", [(0, -0.2), (0.26, -0.16), (0.3, 0.16), (0, 0.22)], "brass", (ex, wy, ENG_Z), 20, rot=(math.pi / 2, 0, 0))
    for i in range(6):
        a = TAU * i / 6 + n * 0.4
        S.tube("props", [(ex, wy, ENG_Z), (ex + math.cos(a) * 1.22, wy, ENG_Z + math.sin(a) * 1.22)], 0.07, "red", 8)
    # suction pipe up and out through the north wall to the Stack
    ny = ENG_Y + EL / 2
    S.tube("props", [(ex, ny - 1.4, ENG_Z + ER - 0.1), (ex, ny - 1.4, 5.7), (ex, ny - 1.2, 6.2), (ex, ny - 0.8, 6.45), (ex, NORTH - 0.3, 6.45)], 0.45, "steel", 16)  # clear of the gallery
    for z in (4.0, 4.55):
        S.lathe("props", [(0.44, -0.08), (0.57, -0.06), (0.57, 0.06), (0.44, 0.08)], "steel_dark", (ex, ny - 1.4, z), 20)
    S.icicles((ex, ny - 0.8, 6.0), (ex, NORTH - 0.7, 6.0), 12, 0.4, group="props", seed=n + 20)
    # gauge board on the engine's flank
    S.box("props", (0.08, 0.9, 0.6), (ex - ER - 0.16, ENG_Y - 1.2, 1.7), "black", r=0.03)
    for i in range(3):
        S.lathe("props", [(0, 0), (0.105, 0), (0.1, 0.035), (0, 0.04)], "cream", (ex - ER - 0.2, ENG_Y - 1.45 + i * 0.26, 1.78), 16, rot=(0, -math.pi / 2, 0))
        S.box("props", (0.008, 0.008, 0.085), (ex - ER - 0.248, ENG_Y - 1.45 + i * 0.26, 1.8), "red", rot=(0.7 - i * 0.6, 0, 0))
    S.ico("lights", 0.045, (ex - ER - 0.21, ENG_Y - 1.2, 1.54), "green" if n else "redlamp", sub=2)
    # hoar ice that has grown round the drum's foot
    for i in range(10):
        a = TAU * i / 10
        S.ico("props", 0.22 + 0.14 * S.rng.random(), (ex + math.cos(a) * 1.25, ENG_Y + math.sin(a) * 3.1, FZ + 0.05), "snow",
              scale=(1, 1, 0.45), sub=2, rough=0.35, seed=i + n * 17, flat=True)
# hazard lines on the floor round each engine
for ex in ENG_X:
    for dx in (-2.25, 2.25):
        S.box("int", (0.12, EL + 1.6, 0.008), (ex + dx, ENG_Y - 0.2, FZ + 0.012), "ochre")
    for dy in (-EL / 2 - 1.0, EL / 2 + 0.6):
        S.box("int", (4.6, 0.12, 0.008), (ex, ENG_Y + dy, FZ + 0.012), "ochre")

# ------------------------------------------------------------------ gallery along the north wall, stair from the west
GZ, GW = 3.6, 1.4
gy = NORTH - T - GW / 2
S.box("props", (W - 2 * T - 4.6, GW, 0.1), (HX + 2.3, gy, GZ - 0.05), "steel_dark", r=0.02)
S.col_quad([(WEST + T + 4.6, gy - GW / 2, GZ), (EAST - T, gy - GW / 2, GZ), (EAST - T, gy + GW / 2, GZ), (WEST + T + 4.6, gy + GW / 2, GZ)], thick=0.12)
for i in range(28):
    S.box("props", (0.05, GW - 0.1, 0.012), (WEST + T + 4.8 + i * 0.72, gy, GZ + 0.006), "steel")
S.stairs((WEST + T + 0.2, gy, FZ), (WEST + T + 4.62, gy, GZ), GW, group="props", rails=(False, True), tread=0.3)
S.rail([(WEST + T + 4.7, gy - GW / 2 + 0.05, GZ), (EAST - T - 0.1, gy - GW / 2 + 0.05, GZ)], h=1.05, post=2.0, mat="ochre", group="props")
for x in (WEST + 5.4, -3.0, 3.6, 10.0):
    S.cyl("props", 0.09, GZ - 0.1, (x, gy - GW / 2 + 0.12, FZ), "steel_dark", 12)

# ------------------------------------------------------------------ Warden 4's station: control desk, south-east
cx, cy = EAST - T - 2.6, SOUTH + T + 0.55
S.box("props", (3.4, 0.8, 0.9), (cx, cy, FZ + 0.45), "teal", r=0.12)
S.box("props", (3.4, 0.5, 0.45), (cx, cy - 0.12, FZ + 1.06), "teal", r=0.1, rot=(math.radians(28), 0, 0))
for i in range(5):
    S.lathe("props", [(0, 0), (0.09, 0), (0.085, 0.03), (0, 0.035)], "cream", (cx - 1.35 + i * 0.3, cy + 0.11, FZ + 1.17), 16, rot=(math.radians(-62), 0, 0))
for i in range(8):
    S.cyl("props", 0.025, 0.06, (cx + 0.2 + i * 0.16, cy + 0.2, FZ + 0.9), "brass", 10)
    S.ico("lights", 0.022, (cx + 0.2 + i * 0.16, cy + 0.11, FZ + 1.19), "green" if i % 3 else "amber", sub=1)
S.book(cx - 0.3, cy + 0.2, FZ + 0.9, rot=0.3, mat="cloth_blue")
S.paper(cx - 0.75, cy + 0.18, FZ + 0.9, rot=-0.2)
S.mug(cx - 1.2, cy + 0.22, FZ + 0.9, "ochre")
S.chair(cx - 0.2, cy + 1.05, FZ, rot=0.25, seat="cloth_blue")
# lockers, tool bench and the big lock wheel by the west door
for i in range(4):
    x = EAST - T - 0.45
    y = HY - 2.6 + i * 0.66
    S.box("props", (0.6, 0.62, 2.0), (x, y, FZ + 1.0), "sage", r=0.06)
    S.box("props", (0.02, 0.06, 0.2), (x - 0.31, y + 0.18, FZ + 1.1), "steel_light")
    for j in range(3):
        S.box("props", (0.015, 0.34, 0.025), (x - 0.305, y, FZ + 1.65 + j * 0.07), "black")
S.table(HX - 3.0, SOUTH + T + 0.55, FZ, 2.4, 0.85, 0.9, top="steel_dark", leg="steel_dark")
for i in range(7):
    S.box("props", (0.05, 0.26 + 0.1 * S.rng.random(), 0.04), (HX - 4.0 + i * 0.3, SOUTH + T + 0.5, FZ + 0.93), S.rng.choice(["steel_light", "rust", "red"]), r=0.012, rot=(0, 0, S.rng.uniform(-0.6, 0.6)))
wx, wy = WEST + T + 0.55, HY - 4.6
S.cyl("props", 0.16, 1.1, (wx, wy, FZ), "steel_dark", 16, bevel=0.04)
S.lathe("props", [(0.52, -0.05), (0.62, 0), (0.52, 0.05)], "red", (wx + 0.2, wy, FZ + 1.3), 32, rot=(0, math.pi / 2, 0))
for i in range(4):
    a = math.pi / 4 * i
    S.tube("props", [(wx + 0.2, wy - math.cos(a) * 0.55, FZ + 1.3 - math.sin(a) * 0.55), (wx + 0.2, wy + math.cos(a) * 0.55, FZ + 1.3 + math.sin(a) * 0.55)], 0.035, "red", 8)
for x, y in ((EAST - 1.6, SOUTH + 4.0), (EAST - 1.5, SOUTH + 4.7)):
    S.barrel(x, y, FZ, mat="blue")
S.crate(WEST + 1.5, SOUTH + 1.4, FZ, 0.7, rot=0.2)
S.crate(WEST + 2.35, SOUTH + 1.25, FZ, 0.55, rot=-0.1, mat="sage")
for x in (-8.5, -2.4, 3.2, 9.0):
    S.hanging_lamp(x, HY - 4.6, zr + 0.55, drop=2.2)
S.lamp(-3.0, HY - 4.4, 4.6, 70)
S.lamp(7.0, HY - 4.4, 4.6, 70)
S.lamp(-9.5, HY + 0.5, 3.6, 40)

# ------------------------------------------------------------------ gatehouse, west of the hall
GX, GY, GW2, GD, GH = -20.5, -9.0, 9.0, 8.0, 3.6
g = S.shell(GX, GY, GW2, GD, GH, "concrete", "plaster", floor_z=FZ, t=0.34, r=0.7)
S.doorway(g, "W", (GX - GW2 / 2, GY), w=1.4, h=2.4, floor_z=FZ, depth=0.34)
S.doorway(g, "E", (GX + GW2 / 2, GY), w=1.4, h=2.4, floor_z=FZ, depth=0.34)
S.window(g, "S", (GX - 2.1, GY - GD / 2), 1.3, 1.2, 1.1, depth=0.34)
S.window(g, "S", (GX + 2.1, GY - GD / 2), 1.3, 1.2, 1.1, depth=0.34)
S.window(g, "N", (GX, GY + GD / 2), 2.4, 1.0, 1.3, depth=0.34, mullions=3)
S.window(g, "W", (GX - GW2 / 2, GY + 2.4), 1.1, 1.2, 1.1, depth=0.34)
S.finish_shell(g, ["plaster"])
S.box("ext", (GW2 + 0.9, GD + 0.9, 0.3), (GX, GY, GH + 0.4), "concrete_dark", r=0.14)
S.snow_cap(S.groups["ext"][-1], 0.3, seed=14, cell=0.7)
S.icicles((GX - GW2 / 2 - 0.4, GY - GD / 2 - 0.45, GH + 0.25), (GX + GW2 / 2 + 0.4, GY - GD / 2 - 0.45, GH + 0.25), 30, 0.6, seed=9)
for face, at, ln in (("S", (GX, GY - GD / 2), GW2 - 1.2), ("N", (GX, GY + GD / 2), GW2 - 1.2), ("W", (GX - GW2 / 2, GY + 1.9), 3.0)):
    S.wall_box("ext", face, at, 0, 0.015, 2.95, (ln, 0.05, 0.3), "teal", r=0.012)
S.wall_lamp("W", (GX - GW2 / 2, GY - 1.2), 2.3, group="ext")
S.door_leaf("r", "W", (GX - GW2 / 2, GY), 1.4, 2.4, FZ, "teal")
S.lathe("ext", [(0, 0), (0.09, 0), (0.07, 2.6), (0, 2.62)], "steel_dark", (GX + 2.5, GY + 2.0, GH + 0.5), 10)
# inside: desk, key board, gate levers, bench
S.table(GX - 1.6, GY + GD / 2 - 0.9, FZ, 1.8, 0.85)
S.chair(GX - 1.6, GY + GD / 2 - 1.75, FZ, rot=math.pi)
S.paper(GX - 1.9, GY + GD / 2 - 0.9, FZ + 0.76, rot=0.2)
S.mug(GX - 0.95, GY + GD / 2 - 0.8, FZ + 0.76, "red")
S.box("props", (1.4, 0.06, 0.8), (GX + 2.3, GY + GD / 2 - 0.4, FZ + 1.6), "wood_dark", r=0.02)
for i in range(4):
    for j in range(3):
        S.tube("props", [(GX + 1.8 + i * 0.33, GY + GD / 2 - 0.45, FZ + 1.85 - j * 0.25), (GX + 1.8 + i * 0.33, GY + GD / 2 - 0.47, FZ + 1.72 - j * 0.25)], 0.012, "brass", 5)
S.box("props", (2.4, 0.5, 0.5), (GX + 1.6, GY - GD / 2 + 0.65, FZ + 0.25), "steel_dark", r=0.06)
for i in range(4):
    x = GX + 0.75 + i * 0.55
    S.tube("props", [(x, GY - GD / 2 + 0.65, FZ + 0.45), (x, GY - GD / 2 + 0.75 + 0.1 * (i % 2), FZ + 1.35)], 0.035, "steel_light", 8)
    S.ico("props", 0.06, (x, GY - GD / 2 + 0.75 + 0.1 * (i % 2), FZ + 1.37), "red" if i % 2 else "black", sub=2)
S.shelf(GX - 3.6, GY - GD / 2 + 0.6, FZ, w=1.2, rot=math.pi)
S.stove_cold(GX - GW2 / 2 + 1.0, GY - 2.0, FZ, GH - 0.05)
S.hanging_lamp(GX, GY, GH - 0.05)
S.lamp(GX, GY, 2.8, 30)
# covered way between gatehouse and hall
px0, px1 = GX + GW2 / 2, WEST
S.box("ext", (px1 - px0 + 0.6, 2.8, 0.18), ((px0 + px1) / 2, GY + 0.5, 3.75), "steel_dark", r=0.06)
S.snow_cap(S.groups["ext"][-1], 0.2, seed=15, cell=0.6)
for y in (GY - 0.75, GY + 1.75):
    for x in (px0 + 0.5, px1 - 0.5):
        S.cyl("ext", 0.09, 3.7, (x, y, 0), "steel_dark", 12)
    S.col_wall((px0, y, 0), (px1, y, 0), 2.0)

# ------------------------------------------------------------------ the Cold Stack
SX, SY, SH = 0.0, 13.0, 78.0


def stack_r(z):
    t = z / SH
    return 4.6 - 1.9 * t + 1.5 * (1 - t) ** 6 + 0.5 * max(0.0, t - 0.9) * 10 * 0.4


prof = [(0, -0.5), (7.4, -0.5), (7.4, 0.3), (6.7, 0.7)]
z = 0.9
while z < SH - 0.2:
    prof.append((stack_r(z), z))
    z += 2.0 if z < 16 else 4.5
prof += [(stack_r(SH), SH), (stack_r(SH) - 0.45, SH + 0.4), (stack_r(SH) - 0.9, SH - 0.8), (0, SH - 0.8)]
S.lathe("ext", prof, "concrete", (SX, SY, 0), 40, sharp=50)
S.lathe("col", [(0, 0), (6.4, 0), (5.6, 4.0), (0, 4.0)], "col", (SX, SY, 0), 24)
for z in (12.0, 24.0, 36.0, 48.0, 60.0, 70.0):
    r = stack_r(z)
    S.lathe("ext", [(r - 0.05, -0.55), (r + 0.35, -0.35), (r + 0.38, 0.35), (r - 0.05, 0.55)], "concrete_dark", (SX, SY, z), 40)
for z in (24.0, 48.0, 70.0):  # the cold glow in the bands, and frost hanging under them
    r = stack_r(z)
    S.lathe("lights", [(r + 0.37, -0.12), (r + 0.4, 0.0), (r + 0.37, 0.12)], "cyan", (SX, SY, z), 40)
    for i in range(26):
        a = TAU * i / 26
        S.lathe("snow", [(0, -0.6 - 1.4 * S.rng.random()), (0.1, -0.3), (0.16, 0.02), (0, 0.05)], "ice", (SX + math.cos(a) * (r + 0.2), SY + math.sin(a) * (r + 0.2), z - 0.5), 6)
# buttress fins round the foot
for i in range(8):
    a = TAU * (i + 0.5) / 8
    fin = [(stack_r(1) - 0.3, -0.3), (stack_r(1) + 2.4, -0.3), (stack_r(1) + 2.1, 1.4), (stack_r(6) + 0.55, 6.0), (stack_r(11) - 0.2, 11.0), (stack_r(11) - 0.5, -0.3)]
    S.prism("ext", fin, 0.9, "concrete_dark", (SX, SY, 0), rot=(0, 0, a), r=0.22)
# crown: ring of vent hoods
for i in range(10):
    a = TAU * i / 10
    r = stack_r(SH) + 0.15
    S.box("ext", (0.8, 1.3, 2.4), (SX + math.cos(a) * r, SY + math.sin(a) * r, SH - 0.6), "steel_dark", r=0.25, rot=(0, 0, a))
    S.box("lights", (0.08, 0.7, 0.14), (SX + math.cos(a) * (r + 0.43), SY + math.sin(a) * (r + 0.43), SH - 0.4), "cyan", rot=(0, 0, a))
S.ico("lights", 0.45, (SX + stack_r(SH) - 0.3, SY, SH + 1.0), "redlamp", sub=2)
# external ladder pipe and feed pipes from the hall
for dx in (-0.45, 0.45):
    S.tube("ext", [(SX + dx, SY - stack_r(z) - 0.12, z) for z in range(2, int(SH), 4)], 0.06, "steel_dark", 6)
for z in range(2, int(SH) - 1, 1):
    if z % 2 == 0 and z < 34:
        S.tube("ext", [(SX - 0.45, SY - stack_r(z) - 0.12, z), (SX + 0.45, SY - stack_r(z) - 0.12, z)], 0.03, "steel_dark", 5)
for i, ex in enumerate(ENG_X):
    x = ex * 0.45
    S.tube("ext", [(ex, NORTH + 0.1, 6.45), (ex, NORTH + 1.4, 6.45), (x, SY - 5.6, 7.4 + i), (x * 0.6, SY - stack_r(8 + i) + 0.4, 8.0 + i)], 0.48, "steel", 14)
    for y in (NORTH + 0.4, NORTH + 1.3):
        S.lathe("ext", [(0.47, -0.08), (0.62, -0.06), (0.62, 0.06), (0.47, 0.08)], "steel_dark", (ex, y, 6.45), 18, rot=(math.pi / 2, 0, 0))
# frost heaped round the Stack's foot and against the north wall
for i, (x, y, rx, ry, h) in enumerate(((SX - 7.5, SY + 1, 3.0, 4.0, 1.4), (SX + 7.0, SY - 1, 2.6, 3.4, 1.1), (SX, SY + 7.8, 6.0, 2.6, 1.6),
                                       (HX + 11, NORTH + 1.0, 4.0, 1.4, 1.2), (GX - 1, GY + GD / 2 + 1.0, 4.4, 1.5, 1.1),
                                       (HX + 3, SOUTH - 0.9, 4.0, 1.0, 0.7), (EAST + 1.2, HY, 1.5, 5.0, 1.0))):
    S.drift(x, y, rx, ry, h, seed=30 + i)
# yard: pipe stack, cable drums, snow poles along the way in
for i in range(5):
    S.tube("ext", [(-27.0, 1.0 + i * 0.55, 0.3), (-20.5, 1.0 + i * 0.55, 0.3)], 0.25, "rust", 12)
for i in range(4):
    S.tube("ext", [(-26.8, 1.27 + i * 0.55, 0.74), (-20.7, 1.27 + i * 0.55, 0.74)], 0.25, "rust", 12)
S.col_wall((-27.0, 2.1, 0), (-20.5, 2.1, 0), 1.2)
for i in range(6):
    x = -28.0 - i * 0.2
    y = -13.0 + i * 3.4
    S.cyl("ext", 0.055, 2.2, (x, y, -0.05), "orange", 8)
    S.cyl("ext", 0.06, 0.25, (x, y, 1.6), "black", 8)

S.finish(
    "fs_works.glb",
    {"ext": (2048, "frost"), "int": (1024, "frost_in"), "props": (2048, "frost_in")},
    preview=(
        ("works_hero.png", (-85, -75, 30), (-4, 4, 24), 28),
        ("works_near.png", (-38, -34, 9), (-6, -4, 6), 28),
        ("works_hall.png", (-11.8, -13.2, 3.2), (4, -5.5, 2.0), 17),
        ("works_gallery.png", (-3, -1.1, 5.3), (6, -10, 1.6), 17),
        ("works_gate.png", (-23.6, -11.9, 2.4), (-18, -6, 1.2), 16),
    ),
    ground=110,
)
