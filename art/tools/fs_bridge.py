"""The old road bridge over the frozen river at the glacier foot. Origin = on the river ice mid-span, map (-22, 335);
the deck runs along Blender y, 2.4 m above the ice at its ends, level with both banks.

    FS_FAST=1 python fs_bridge.py --shots
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fs_common import *  # noqa: F403

S = Site("fs_bridge", seed=66)
TAU = math.tau
HALF, W = 18.0, 5.6


def deck_z(y):
    return 2.42 + 0.32 * (1 - (y / HALF) ** 2)


def slab(x0, x1, dz0, dz1, mat, group="ext", n=36, name="slab"):
    """A strip following the deck's camber, from x0 to x1 and dz0..dz1 relative to the roadway."""
    bm = bmesh.new()
    rings = []
    for k in range(n + 1):
        y = -HALF + 2 * HALF * k / n
        z = deck_z(y)
        rings.append([bm.verts.new((x, y, z + dz)) for x, dz in ((x0, dz0), (x1, dz0), (x1, dz1), (x0, dz1))])
    for a, b in zip(rings, rings[1:]):
        for i in range(4):
            bm.faces.new((a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1][::-1])
    return S.mesh(group, bm, mat, smooth=True, sharp=40, name=name)


slab(-W / 2, W / 2, -0.34, 0.0, "concrete_dark")
for side in (-1, 1):
    slab(*sorted((side * (W / 2 - 0.42), side * (W / 2 + 0.16))), -0.5, 0.16, "concrete")  # kerb and fascia
    slab(*sorted((side * (W / 2 - 0.08), side * (W / 2 + 0.04))), 1.04, 1.12, "red", name="rail")
    slab(*sorted((side * (W / 2 - 0.05), side * (W / 2 + 0.01))), 0.6, 0.65, "red", name="rail2")
    n = 24
    for k in range(n + 1):
        y = -HALF + 0.12 + (2 * HALF - 0.24) * k / n
        S.box("ext", (0.11, 0.11, 0.98), (side * (W / 2 - 0.02), y, deck_z(y) + 0.6), "red_dark", r=0.02)
    for k in range(6):
        a, b = -HALF + 6 * k, -HALF + 6 * (k + 1)
        S.col_wall((side * (W / 2 - 0.05), a, deck_z(a)), (side * (W / 2 - 0.05), b, deck_z(b)), 1.15)
for k in range(12):  # dashes down the middle, worn
    y = -HALF + 1.5 + k * 3.0
    S.box("ext", (0.16, 1.3, 0.008), (0, y, deck_z(y) + 0.004), "cream", rot=(math.atan(-2 * 0.32 * y / HALF ** 2), 0, 0))

# two arched ribs on stone abutments, with slim columns up to the deck
SPAN = 13.0


def rib_z(y):
    return -0.25 + (deck_z(0) - 0.75 + 0.25) * (1 - (y / SPAN) ** 2)


for x in (-1.9, 1.9):
    bm = bmesh.new()
    rings = []
    for k in range(37):
        y = -SPAN + 2 * SPAN * k / 36
        t = 0.42 + 0.3 * (y / SPAN) ** 2
        z = rib_z(y)
        rings.append([bm.verts.new((x + dx, y, z + dz)) for dx, dz in ((-0.3, -t), (0.3, -t), (0.3, 0.0), (-0.3, 0.0))])
    for a, b in zip(rings, rings[1:]):
        for i in range(4):
            bm.faces.new((a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1][::-1])
    S.mesh("ext", bm, "concrete", smooth=True, sharp=40, name="rib")
    for y in (-10.4, -7.8, -5.2, 5.2, 7.8, 10.4):
        h = deck_z(y) - 0.3 - rib_z(y) + 0.1
        S.box("ext", (0.34, 0.34, h), (x, y, rib_z(y) - 0.05 + h / 2), "concrete", r=0.08)
for side in (-1, 1):
    y = side * 14.6
    S.box("ext", (W + 0.9, 3.4, 2.9), (0, y, 0.75), "stone", r=0.35)
    S.box("ext", (W + 1.2, 1.0, 0.35), (0, side * 13.2, 0.0), "stone", r=0.14)
    for x in (-W / 2 - 0.3, W / 2 + 0.3):  # end piers with their lamps
        yy = side * (HALF - 0.5)
        S.box("ext", (0.7, 0.9, deck_z(yy) + 1.9), (x, yy, (deck_z(yy) + 1.9) / 2 - 0.4), "stone", r=0.14)
        S.box("ext", (0.9, 1.1, 0.18), (x, yy, deck_z(yy) + 1.55), "concrete", r=0.06)
        S.ico("lights" if (side > 0 and x < 0) else "ext", 0.2, (x, yy, deck_z(yy) + 1.86), "amber" if (side > 0 and x < 0) else "steel_dark", sub=2)
S.icicles((-W / 2 - 0.12, -11.0, 1.9), (-W / 2 - 0.12, -5.0, 2.12), 16, 0.6, seed=4)
S.icicles((W / 2 + 0.12, 2.0, 2.22), (W / 2 + 0.12, 9.0, 2.05), 18, 0.7, seed=5)

# snow lying on the deck, thick along the kerbs, a trodden lane down the middle
for side in (-1, 1):
    bm = bmesh.new()
    rings = []
    for k in range(73):
        y = -HALF + 2 * HALF * k / 72
        z = deck_z(y)
        h = 0.13 * (1 + 0.8 * snoise((y * 0.35, side, 0), 3) + 0.3 * snoise((y * 1.3, side, 0), 9))
        inner = 0.75 + 0.45 * snoise((y * 0.3, side * 2.0, 0), 13)
        rings.append([bm.verts.new((side * u, y, z + dz)) for u, dz in (
            (W / 2 - 0.42, 0.17 + h * 0.5), (W / 2 - 0.7, 0.01 + h * 1.2), (inner + 0.6, 0.01 + h * 0.8), (inner, 0.004))])
    for a, b in zip(rings, rings[1:]):
        for i in range(3):
            f = (a[i], a[i + 1], b[i + 1], b[i]) if side > 0 else (b[i], b[i + 1], a[i + 1], a[i])
            bm.faces.new(f)
    S.mesh("snow", bm, "snow", smooth=True, sharp=70, name="decksnow", recalc=False)
for side in (-1, 1):
    S.drift(side * 4.8, side * 14.2, 2.8, 4.0, 2.2, seed=95 + side, avoid=((-W / 2 - 0.1, -HALF, W / 2 + 0.1, HALF),))
    S.drift(-side * 4.4, side * 16.6, 2.4, 3.0, 2.0, seed=97 + side, avoid=((-W / 2 - 0.1, -HALF, W / 2 + 0.1, HALF),))

# the road sign, still pointing north
sy = -HALF + 3.0
S.tube("ext", [(W / 2 - 0.55, sy, deck_z(sy)), (W / 2 - 0.55, sy, deck_z(sy) + 2.2)], 0.05, "steel_light", 8)
S.box("ext", (0.9, 0.08, 0.55), (W / 2 - 0.55, sy, deck_z(sy) + 2.3), "blue", r=0.03)
S.prism("ext", [(-0.3, -0.05), (0.08, -0.05), (0.08, -0.16), (0.32, 0), (0.08, 0.16), (0.08, 0.05), (-0.3, 0.05)], 0.02, "cream",
        (W / 2 - 0.55, sy - 0.05, deck_z(sy) + 2.3), rot=(0, -math.pi / 2, 0))

S.finish("fs_bridge.glb", {"ext": (2048, "frost")},
         preview=(("bridge_hero.png", (-24, -20, 10), (0, 0, 1.5), 30), ("bridge_deck.png", (0.3, -16.5, 4.3), (0, 8, 3.0), 22)), ground=60)
