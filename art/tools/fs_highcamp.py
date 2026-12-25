"""High Camp: Warden 3's last station. Tunnel tents, a red lamp mast, a lookout with a telescope trained on
the Drowned City to the north-west, the chart box, and green moss growing under the ice.
Origin = the middle of the shelf, map (-325, 905).

    FS_FAST=1 python fs_highcamp.py --shots
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fs_common import *  # noqa: F403

S = Site("fs_highcamp", seed=55)
TAU = math.tau


def tent(cx, cy, yaw, length, half, high, paint, furnish=None):
    """A tunnel tent over hoops: open at the front (local -u), closed at the back, taut canvas with a sag
    between the hoops. `yaw` is the bearing from the front to the back."""
    c, s = math.cos(yaw), math.sin(yaw)

    def P(u, v, z):
        return (cx + u * c - v * s, cy + u * s + v * c, z)

    n, hoops, sub = 20, 4, 5
    steps = hoops * sub
    bm = bmesh.new()
    rings = []
    for k in range(steps + 1):
        u = -length / 2 + length * k / steps
        sag = 1 - 0.06 * math.sin(math.pi * (k % sub) / sub)
        outer = [bm.verts.new(P(u, half * sag * math.cos(math.pi * i / n), high * sag * math.sin(math.pi * i / n) ** 0.75 - (0.08 if i in (0, n) else 0)))
                 for i in range(n + 1)]
        inner = [bm.verts.new(P(u, (half - 0.05) * sag * math.cos(math.pi * i / n), (high - 0.05) * sag * math.sin(math.pi * i / n) ** 0.75 - (0.08 if i in (0, n) else 0)))
                 for i in range(n + 1)]
        rings.append(outer + inner[::-1])
    m = len(rings[0])
    for a, b in zip(rings, rings[1:]):
        for i in range(m):
            j = (i + 1) % m
            if i == n or j == 0:
                continue
            bm.faces.new((a[i], a[j], b[j], b[i]))
    for ring in (rings[0], rings[-1]):
        for i in range(n):
            bm.faces.new((ring[i], ring[i + 1], ring[m - 2 - i], ring[m - 1 - i]))
    back = rings[-1]
    cv = bm.verts.new(P(length / 2 + 0.05, 0, high * 0.4))
    for i in range(n):
        bm.faces.new((cv, back[i], back[i + 1]))
    bm.faces.new((cv, back[n], back[0]))
    S.mesh("ext", bm, paint, smooth=True, sharp=50, name="tent", recalc=False)
    for k in range(hoops + 1):  # hoops over the seams
        u = -length / 2 + length * k / hoops
        S.tube("ext", [P(u, half * 1.012 * math.cos(math.pi * i / n), high * 1.012 * math.sin(math.pi * i / n) ** 0.75) for i in range(n + 1)], 0.035, "steel_light", 8)
    for u in (-length / 2 + 0.2, length / 2 - 0.2):  # guy lines
        for side in (-1, 1):
            S.tube("ext", [P(u, side * half * 0.62, high * 0.82), P(u, side * (half + 1.0), 0.0)], 0.01, "black", 4)
            S.cyl("ext", 0.035, 0.18, P(u, side * (half + 1.0), 0.0), "steel_dark", 8)
    for side in (-1, 1):  # the canvas walls stop you
        S.col_wall(P(-length / 2, side * (half - 0.12), 0), P(length / 2, side * (half - 0.12), 0), high * 0.8)
    S.col_wall(P(length / 2, -half + 0.1, 0), P(length / 2, half - 0.1, 0), high * 0.8)
    for i in range(int(length / 0.34)):  # a groundsheet of slats
        S.box("props", (0.3, half * 1.7, 0.03), P(-length / 2 + 0.2 + i * 0.34, 0, 0.012), "wood", r=0.006, rot=(0, 0, yaw))
    if furnish:
        furnish(P, yaw, length)
    S.tube("props", [P(0, 0, high - 0.03), P(0, 0, high - 0.28)], 0.008, "black", 5)
    S.ico("lights", 0.075, P(0, 0, high - 0.34), "amber", sub=2)
    S.lamp(*P(0, 0, high - 0.5), 14)


def living(P, yaw, length):
    p = P(length / 2 - 1.1, -0.95, 0.03)
    S.bunk(p[0], p[1], 0.03, rot=yaw - math.pi / 2, blanket="cloth_red")
    p = P(length / 2 - 0.6, 0.9, 0.03)
    S.crate(p[0], p[1], 0.03, 0.55, rot=yaw + 0.2, mat="sage")
    S.mug(p[0], p[1], 0.03 + 0.55 * 0.85, "red")
    p = P(-0.3, 1.1, 0.03)
    S.barrel(p[0], p[1], 0.03, r=0.24, h=0.6, mat="teal")


def stores(P, yaw, length):
    for i, (u, v, sz, m) in enumerate(((1.1, -0.7, 0.6, "ochre"), (1.2, 0.05, 0.5, "wood_pale"), (1.05, 0.75, 0.6, "teal"), (0.45, -0.85, 0.45, "wood_pale"))):
        p = P(u, v, 0.03)
        S.crate(p[0], p[1], 0.03, sz, rot=yaw + 0.15 * i, mat=m)
    p = P(1.1, -0.7, 0.54)
    S.crate(p[0], p[1], 0.54, 0.4, rot=yaw - 0.3, mat="sage")


tent(-6.0, -4.0, math.radians(200), 4.6, 1.85, 2.25, "orange", living)
tent(5.5, -5.5, math.radians(-35), 4.0, 1.7, 2.1, "ochre", stores)
tent(8.0, 3.5, math.radians(10), 3.6, 1.6, 1.95, "teal")

# ------------------------------------------------------------------ the lamp mast
MX, MY, MH = 1.0, 1.5, 11.0
legs = [(MX + 0.75 * math.cos(a), MY + 0.75 * math.sin(a)) for a in (0.5, 0.5 + TAU / 3, 0.5 + 2 * TAU / 3)]
tops = [(MX + 0.16 * math.cos(a), MY + 0.16 * math.sin(a)) for a in (0.5, 0.5 + TAU / 3, 0.5 + 2 * TAU / 3)]


def leg_at(i, t):
    return (legs[i][0] + (tops[i][0] - legs[i][0]) * t, legs[i][1] + (tops[i][1] - legs[i][1]) * t, MH * t - 0.1 * (1 - t))


for i in range(3):
    S.tube("ext", [leg_at(i, 0), leg_at(i, 1)], 0.055, "steel_light", 8)
    for k in range(9):
        S.tube("ext", [leg_at(i, k / 9), leg_at((i + 1) % 3, (k + 1) / 9)], 0.022, "steel_light", 5)
        S.tube("ext", [leg_at(i, (k + 1) / 9), leg_at((i + 1) % 3, (k + 1) / 9)], 0.022, "steel_light", 5)
S.lathe("ext", [(0, -0.05), (0.42, 0), (0.42, 0.06), (0, 0.08)], "steel_dark", (MX, MY, MH), 20)
for a in [TAU * i / 8 for i in range(8)]:
    S.tube("ext", [(MX + 0.34 * math.cos(a), MY + 0.34 * math.sin(a), MH + 0.06), (MX + 0.34 * math.cos(a), MY + 0.34 * math.sin(a), MH + 0.66)], 0.016, "steel_dark", 5)
S.lathe("ext", [(0, 0.66), (0.42, 0.66), (0.3, 0.8), (0, 0.9)], "red", (MX, MY, MH), 20)
S.ico("lights", 0.24, (MX, MY, MH + 0.36), "redlamp", scale=(1, 1, 1.15), sub=3)
S.box("col", (1.2, 1.2, 2.2), (MX, MY, 1.1), "col")
for a in (1.4, 3.6, 5.6):
    S.tube("ext", [(MX + 5.0 * math.cos(a), MY + 5.0 * math.sin(a), 0.0), (MX + 0.2 * math.cos(a), MY + 0.2 * math.sin(a), MH * 0.78)], 0.012, "black", 4)

# ------------------------------------------------------------------ the lookout, facing north-west
DX, DY = -8.0, 7.0
for i in range(17):
    S.box("ext", (0.34, 4.2, 0.07), (DX - 2.8 + i * 0.35, DY, 0.62), "wood", r=0.012)
for x in (-2.8, 0.0, 2.8):
    for y in (-1.9, 1.9):
        S.box("ext", (0.18, 0.18, 0.8), (DX + x, DY + y, 0.22), "wood_dark", r=0.03)
S.col_quad([(DX - 3.0, DY - 2.1, 0.66), (DX + 2.95, DY - 2.1, 0.66), (DX + 2.95, DY + 2.1, 0.66), (DX - 3.0, DY + 2.1, 0.66)])
S.stairs((DX + 1.0, DY - 3.4, 0.0), (DX + 1.0, DY - 2.1, 0.66), 1.4, "wood", "ext", rails=(False, False))
S.rail([(DX + 0.2, DY - 2.02, 0.66), (DX - 2.95, DY - 2.02, 0.66), (DX - 2.95, DY + 2.02, 0.66), (DX + 2.9, DY + 2.02, 0.66), (DX + 2.9, DY - 2.02, 0.66), (DX + 1.8, DY - 2.02, 0.66)])
# the telescope on its tripod, pointed north-west and a little down
TX, TY = DX - 1.4, DY + 0.9
for a in (0.3, 2.4, 4.5):
    S.tube("props", [(TX + 0.45 * math.cos(a), TY + 0.45 * math.sin(a), 0.655), (TX, TY, 1.72)], 0.028, "wood_dark", 8)
aim = Vector((-1, 1, -0.16)).normalized()
base = Vector((TX, TY, 1.82))
S.tube("props", [base - aim * 0.42, base + aim * 0.22], 0.085, "brass", 16)
S.tube("props", [base + aim * 0.2, base + aim * 0.66], 0.11, "brass", 16)
S.tube("props", [base + aim * 0.64, base + aim * 0.72], 0.125, "black", 16)
S.tube("props", [base - aim * 0.56, base - aim * 0.4], 0.04, "black", 10)
S.tube("props", [(TX, TY, 1.68), (TX, TY, 1.8)], 0.06, "steel_dark", 10)
S.box("col", (0.7, 0.7, 1.3), (TX, TY, 1.3), "col")
S.chair(DX + 0.3, DY + 0.7, 0.655, rot=-math.pi * 0.75 + math.pi, seat="canvas")

# ------------------------------------------------------------------ the chart box (the log cache stands by it)
BX, BY = -3.2, 5.4
S.box("props", (1.5, 0.75, 0.08), (BX, BY, 0.86), "wood_dark", r=0.02)
for dx in (-0.65, 0.65):
    for dy in (-0.28, 0.28):
        S.box("props", (0.08, 0.08, 0.86), (BX + dx, BY + dy, 0.41), "wood", r=0.02)
S.box("props", (1.0, 0.66, 0.012), (BX - 0.15, BY, 0.907), "paper", rot=(0, 0, 0.08))
for pts in ([(-0.55, -0.2), (-0.3, -0.05), (-0.05, -0.12), (0.12, 0.08), (0.3, 0.02)], [(-0.4, 0.22), (-0.15, 0.14), (0.05, 0.22)]):
    S.tube("props", [(BX - 0.15 + u, BY + v, 0.918) for u, v in pts], 0.007, "blue", 4)
for u, v in ((-0.45, -0.18), (0.2, 0.05), (0.28, 0.2)):
    S.ico("props", 0.03, (BX - 0.15 + u, BY + v, 0.925), "red", scale=(1, 1, 0.6), sub=1)
S.lathe("props", [(0, 0), (0.09, 0), (0.1, 0.16), (0.04, 0.2), (0.03, 0.26), (0, 0.27)], "brass", (BX + 0.55, BY + 0.1, 0.9), 16)
S.ico("lights", 0.05, (BX + 0.55, BY + 0.1, 1.0), "amber", sub=2)
S.box("col", (1.55, 0.8, 0.95), (BX, BY, 0.47), "col")
S.lamp(BX + 0.55, BY + 0.1, 1.4, 8)

# ------------------------------------------------------------------ green moss under clear ice
rng = S.rng
for n_, (mx, my, r) in enumerate(((3.2, 7.2, 2.0), (-12.0, -0.5, 1.3), (0.0, -9.0, 1.1))):
    for i in range(int(40 * r)):  # blades of the first grass among the moss
        a, d = rng.random() * TAU, r * 0.85 * math.sqrt(rng.random())
        bx_, by_ = mx + math.cos(a) * d, my + math.sin(a) * d
        S.tube("props", [(bx_, by_, 0.02), (bx_ + rng.uniform(-0.04, 0.04), by_ + rng.uniform(-0.04, 0.04), 0.09 + rng.random() * 0.06)], 0.009, "moss", 3, 0.3)
    for i in range(int(150 * r)):
        a, d = rng.random() * TAU, r * math.sqrt(rng.random()) * (0.85 + 0.3 * rng.random())
        S.ico("props", 0.06 + rng.random() * 0.07, (mx + math.cos(a) * d, my + math.sin(a) * d, 0.0), "moss", scale=(1.3, 1.3, 0.75), sub=1, rough=0.12, seed=i)
    for i in range(int(14 * r)):
        a, d = rng.random() * TAU, r * math.sqrt(rng.random())
        S.ico("lights", 0.028, (mx + math.cos(a) * d, my + math.sin(a) * d, 0.09), "green", sub=1)
    ring = [(r * 1.18 * (1 + 0.14 * snoise((math.cos(a) * 2, math.sin(a) * 2, n_), 4)), a) for a in [TAU * i / 28 for i in range(28)]]
    bm = bmesh.new()
    centre = bm.verts.new((mx, my, 0.17))
    vs = [bm.verts.new((mx + rr * math.cos(a), my + rr * math.sin(a), 0.015)) for rr, a in ring]
    mid = [bm.verts.new((mx + rr * 0.8 * math.cos(a), my + rr * 0.8 * math.sin(a), 0.15)) for rr, a in ring]
    for i in range(28):
        j = (i + 1) % 28
        bm.faces.new((centre, mid[i], mid[j]))
        bm.faces.new((mid[i], vs[i], vs[j], mid[j]))
    S.mesh("glass", bm, "pane", smooth=True, sharp=60, name="icepane")

# ------------------------------------------------------------------ cairns, flags, drifts
for cxr, cyr in ((-11.5, 9.8), (11.5, -1.0)):
    z = 0.0
    for i, r in enumerate((0.55, 0.45, 0.34, 0.24, 0.15)):
        S.ico("ext", r, (cxr + rng.uniform(-0.06, 0.06), cyr + rng.uniform(-0.06, 0.06), z + r * 0.45), "stone", scale=(1.1, 1.0, 0.6), sub=2, rough=0.2, seed=i + 3)
        z += r * 0.9
    S.tube("ext", [(cxr, cyr, z - 0.1), (cxr, cyr, z + 1.1)], 0.02, "wood_dark", 6)
    for k, m in enumerate(("red", "cream", "blue")):
        S.prism("ext", [(0, 0), (0.42, -0.07), (0.38, -0.2), (0, -0.2)], 0.008, m, (cxr, cyr, z + 1.08 - k * 0.24), rot=(0, 0, 0.6))
    S.box("col", (1.0, 1.0, 1.3), (cxr, cyr, 0.6), "col")
for i, (x, y, rx, ry, h) in enumerate(((-6.6, -7.0, 3.0, 1.4, 1.1), (9.6, -7.6, 2.2, 1.6, 0.9), (11.2, 5.4, 1.6, 2.6, 1.0), (-13.0, -5.0, 1.8, 3.0, 0.9))):
    S.drift(x, y, rx, ry, h, seed=90 + i, avoid=((-6.0, -4.0, 2.5), (5.5, -5.5, 2.3), (8.0, 3.5, 2.1)))

S.finish(
    "fs_highcamp.glb",
    {"ext": (2048, "frost"), "props": (1024, "frost_in")},
    preview=(
        ("high_hero.png", (13, -21, 12), (-1, 1, 1.8), 30),
        ("high_lookout.png", (-4.6, 5.2, 2.4), (-12, 9.5, 1.4), 18),
        ("high_tent.png", (-0.8, -2.2, 1.6), (-7.5, -4.6, 0.8), 20),
        ("high_moss.png", (6.5, 4.0, 2.2), (2.6, 8.0, 0.0), 24),
    ),
    ground=50,
)
