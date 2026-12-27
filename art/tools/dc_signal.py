"""The Signal Tower: a striped stone tower standing alone in its dock basin, the tallest thing in the city. The
only door is at the bottom, under water. A spiral stair climbs to the first landing above the tide; from there the
Grapple goes up through the floors to the lamp room. Origin = map (-648, 692); floor level -14, so local z =
world y + 14.

    DC_FAST=1 python dc_signal.py --shots
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dc_common import *  # noqa: F403

S = City("dc_signal", level=-14.0, seed=64)
rng = S.rng
BASE, F1, F2, F3, TOP = 1.0, 17.0, 35.0, 53.0, 70.0
WALL = 1.0
SEG = 40


def rout(z):
    """Outer radius of the shaft at height z."""
    return 8.0 - 2.5 * min(z, TOP) / TOP


def rin(z):
    return rout(z) - WALL


def pol(r, a, z):
    return (math.cos(a) * r, math.sin(a) * r, z)


def ring(z0, z1, mat):
    """One band of the shaft: a tapered tube, plaster inside."""
    bm = bmesh.new()
    vs = []
    for z, r in ((z0, rout(z0)), (z1, rout(z1)), (z1, rin(z1)), (z0, rin(z0))):
        vs.append([bm.verts.new(pol(r, TAU * i / SEG, z)) for i in range(SEG)])
    for k in range(4):
        a, b = vs[k], vs[(k + 1) % 4]
        for i in range(SEG):
            j = (i + 1) % SEG
            f = bm.faces.new((a[i], a[j], b[j], b[i]))
            f.material_index = 1 if k == 2 else 0
    o = S.mesh(None, bm, mat, smooth=True, sharp=40, name="band")
    o.data.materials.append(S.M["plaster"])
    return o


def slit(body, ang, z, w, h):
    """A window cut radially through the shaft, with a stone sill and lintel."""
    r = (rout(z) + rin(z)) / 2
    cutter = S.box(None, (WALL + 1.0, w, h), pol(r, ang, z + h / 2), "stone_pale", r=0.1, rot=(0, 0, ang))
    S.cut(body, cutter)
    for dz in (-0.09, h + 0.09):
        S.box("ext", (0.3, w + 0.4, 0.18), pol(rout(z) + 0.02, ang, z + dz), "stone_pale", r=0.05, rot=(0, 0, ang))


# ------------------------------------------------------------------ the shaft: red and cream bands
BANDS = [0.0, 9.0, 19.0, 29.0, 39.0, 49.0, 59.0, TOP]
DOOR = -math.pi / 2
for i, (z0, z1) in enumerate(zip(BANDS, BANDS[1:])):
    body = ring(z0, z1, "brick_red" if i % 2 == 0 else "brick_cream")
    if i == 0:
        cutter = S.box(None, (2.4, 3.0, 3.3), (0, -(rin(2.0) + 0.5), BASE + 1.6), "stone_pale", r=0.2)
        S.cut(body, cutter)
    for z, ang in ((11.5, 0.4), (21.5, math.pi), (23.5, -math.pi / 2), (31.0, 0.0), (41.5, math.pi), (43.0, -math.pi / 2), (51.0, 0.3), (61.5, math.pi), (62.5, -math.pi / 2), (63.0, 0.0)):
        if z0 + 0.6 < z < z1 - 2.2:
            slit(body, ang, z, 1.1, 1.7)
    S.add("ext", body)
    S.split(body, ["plaster"], "int")
    S.lathe("ext", [(rout(z1) - 0.05, -0.25), (rout(z1) + 0.3, -0.18), (rout(z1) + 0.3, 0.12), (rout(z1) - 0.05, 0.2)], "stone_pale", (0, 0, z1), SEG)

# the door arch and the footing of rock and dressed stone
# three steps up onto the footing, for when the water has gone
S.stairs((0, -11.2, 0.0), (0, -8.55, BASE), 2.6, mat="stone_pale", rails=(False, False), solid_under="stone_pale")
S.arch("S", (0, -rout(2.0) - 0.05), BASE, 2.6, 3.6, group="ext", r=0.2)
S.cyl("ext", 8.6, 1.7, (0, 0, -0.7), "concrete_dark", SEG, bevel=0.2)
for i in range(46):
    a = TAU * i / 46 + rng.uniform(-0.05, 0.05)
    if abs((a - DOOR + math.pi) % TAU - math.pi) < 0.3:
        continue
    s = rng.uniform(0.9, 2.3)
    S.ico("ext", s, pol(rng.uniform(8.8, 12.6), a, rng.uniform(-0.5, 0.0)), "concrete", scale=(1.0, 1.0, 0.55), sub=2, rough=0.35, seed=i)
for s in (-1, 1):
    S.lantern_post(s * 2.4, -10.2, 0.6, h=3.6)
    S.weed(s * 5.0, -11.0, 0.0, n=10, h=2.6, r=1.6)

# ------------------------------------------------------------------ floors, each with its way through


def disc(z, r, group="int", mat="wood"):
    return S.cyl(group, r, 0.32, (0, 0, z - 0.32), mat, SEG)


def punch(floor, x, y, r, z, mat="wood"):
    cutter = S.cyl(None, r, 1.4, (x, y, z - 0.9), mat, 28)
    S.cut(floor, cutter)
    S.lathe("int", [(r - 0.02, -0.02), (r + 0.14, 0.0), (r + 0.14, 0.07), (r - 0.02, 0.05)], "brass_bright", (x, y, z), 28)


A0, SWEEP = math.radians(-60), math.radians(300)
R_STAIR, W_STAIR = 5.35, 1.7


def sector(a0, a1, r0, r1, z0, z1, mat):
    bm = bmesh.new()
    n = 12
    pts = [pol(r0, a0 + (a1 - a0) * i / n, z0) for i in range(n + 1)] + [pol(r1, a1 - (a1 - a0) * i / n, z0) for i in range(n + 1)]
    f = bm.faces.new([bm.verts.new(p) for p in pts])
    ex = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, verts=[e for e in ex["geom"] if isinstance(e, bmesh.types.BMVert)], vec=(0, 0, z1 - z0))
    return S.mesh(None, bm, mat, name="sector")


# the ground floor inside the door
S.cyl("int", rin(BASE) + 0.1, 0.3, (0, 0, BASE - 0.28), "concrete", SEG)
first = disc(F1, rin(F1) + 0.06)
# open where the spiral stair comes up (it needs headroom for its last three metres)
a_from = A0 + SWEEP * ((F1 - 3.4 - BASE) / (F1 - BASE))
S.cut(first, sector(a_from, A0 + SWEEP, R_STAIR - W_STAIR / 2 - 0.15, rin(F1) + 0.3, F1 - 1.0, F1 + 0.6, "wood"))
S.rail([pol(R_STAIR - W_STAIR / 2 - 0.2, a_from + (A0 + SWEEP - a_from) * i / 6, F1) for i in range(7)], group="int", mat="brass_bright")

# the spiral stair: stone treads against the wall, a rail on the open side, a smooth ramp underneath
STEPS = 80
for i in range(STEPS):
    a = A0 + SWEEP * (i + 0.5) / STEPS
    z = BASE + (F1 - BASE) * (i + 1) / STEPS
    S.box("int", (W_STAIR, R_STAIR * SWEEP / STEPS + 0.08, 0.12), pol(R_STAIR, a, z - 0.06), "stone_pale", r=0.02, rot=(0, 0, a))
    S.tube("int", [pol(R_STAIR + W_STAIR / 2 - 0.05, a, z - 0.12), pol(rin(z) + 0.1, a, z - 0.5)], 0.05, "steel_dark", 5)
for i in range(40):
    a, b = A0 + SWEEP * i / 40, A0 + SWEEP * (i + 1) / 40
    za, zb = BASE + (F1 - BASE) * i / 40, BASE + (F1 - BASE) * (i + 1) / 40
    r0, r1 = R_STAIR - W_STAIR / 2, R_STAIR + W_STAIR / 2
    S.col_quad([Vector(pol(r0, a, za)), Vector(pol(r0, b, zb)), Vector(pol(r1, b, zb)), Vector(pol(r1, a, za))], thick=0.2)
S.rail([pol(R_STAIR - W_STAIR / 2, A0 + SWEEP * i / 20, BASE + (F1 - BASE) * i / 20) for i in range(2, 21)], group="int")

# the landings the Grapple reaches: the hole alternates north and south
HOLES = {F2: 2.2, F3: -2.0}
for z, hy in HOLES.items():
    f = disc(z, rin(z) + 0.06)
    punch(f, 0.0, hy, 1.7, z)
top = S.cyl("int", 8.2, 0.34, (0, 0, TOP - 0.34), "wood", SEG)
punch(top, 0.0, 2.0, 1.7, TOP)

# what is kept on each landing, and a lamp on the wall
for z, a in ((BASE, 2.4), (F1, 0.9), (F2, math.pi), (F3, 0.0)):
    p = pol(rin(z + 2.4) - 0.12, a, z + 2.4)
    S.box("props", (0.16, 0.2, 0.28), p, "steel_dark", r=0.04, rot=(0, 0, a))
    S.ico("lights", 0.13, pol(rin(z + 2.4) - 0.26, a, z + 2.4), "amber", sub=2)
    S.lamp(*pol(rin(z + 2.4) - 1.4, a, z + 2.6), 40)
S.crate(-3.4, -1.6, F1, 0.9, rot=0.4)
S.barrel(-2.4, -3.0, F1)
S.table(-3.4, -0.6, F2, 1.6, 0.8, rot=1.5)
S.chair(-2.4, -0.6, F2, rot=-math.pi / 2 + 0.2)
S.shelf(0.0, -4.6, F2, w=2.0, rot=math.pi, levels=4, h=1.9)
S.crate(3.3, 1.2, F2, 0.8, rot=0.9)
S.bunk(3.0, 0.8, F3, rot=0.0, blanket="cloth_blue")
S.crate(-3.0, 1.6, F3, 0.8, rot=0.2)
S.barrel(-3.3, 0.4, F3)
S.stove_cold(-3.3, -1.4, F3, TOP - 0.4)
for _ in range(10):
    S.paper(rng.uniform(-3, 3), rng.uniform(-3.5, -0.8), F1 + 0.006, rot=rng.uniform(0, 3))

# ------------------------------------------------------------------ the gallery and the lamp room
for i in range(24):
    a = TAU * i / 24
    S.tube("ext", [pol(rout(TOP) - 0.1, a, TOP - 2.2), pol(8.0, a, TOP - 0.36)], 0.14, "red_steel", 8)
S.lathe("ext", [(8.05, -0.45), (8.4, -0.3), (8.4, 0.02), (8.05, 0.06)], "stone_pale", (0, 0, TOP), SEG)
S.rail([pol(8.1, TAU * i / 24, TOP) for i in range(25)], mat="red_steel")
RL, H = 4.6, 4.6
N = 12
for i in range(N):
    a, b = TAU * (i + 0.5) / N - math.pi / 2 - TAU / N, TAU * (i + 0.5) / N - math.pi / 2
    mid = (a + b) / 2
    S.tube("ext", [pol(RL, a, TOP), pol(RL, a, TOP + H)], 0.09, "red_steel", 8)
    if i == 0:
        continue  # the door to the gallery, facing south
    pa, pb = Vector(pol(RL, a, 0)), Vector(pol(RL, b, 0))
    wide, c = (pb - pa).length, (pa + pb) / 2
    yaw = math.atan2(pb.y - pa.y, pb.x - pa.x)
    S.box("ext", (wide, 0.22, 0.85), (c.x, c.y, TOP + 0.43), "brick_cream", r=0.06, rot=(0, 0, yaw))
    if i not in (4, 9):
        S.quad("glass", [(pa.x, pa.y, TOP + 0.85), (pb.x, pb.y, TOP + 0.85), (pb.x, pb.y, TOP + H - 0.2), (pa.x, pa.y, TOP + H - 0.2)], "pane")
    S.tube("ext", [pol(RL, a, TOP + 2.7), pol(RL, b, TOP + 2.7)], 0.05, "red_steel", 6)
    S.box("col", (wide + 0.1, 0.24, H), (c.x, c.y, TOP + H / 2), "col", rot=(0, 0, yaw))
S.lathe("ext", [(RL - 0.3, 0), (RL + 0.35, 0.0), (RL + 0.35, 0.35), (RL - 0.3, 0.35)], "stone_pale", (0, 0, TOP + H - 0.2), SEG)
S.lathe("ext", [(RL + 0.55, 0), (RL * 0.8, 1.3), (RL * 0.46, 2.6), (0.6, 3.5), (0.3, 3.6), (0, 3.6)], "copper", (0, 0, TOP + H + 0.15), SEG)
S.lathe("ext", [(RL + 0.55, 0), (0, 0.04)], "copper", (0, 0, TOP + H + 0.14), SEG)
for i in range(N):
    a = TAU * i / N
    S.tube("ext", [pol(RL + 0.55, a, TOP + H + 0.18), pol(RL * 0.8 + 0.04, a, TOP + H + 1.47), pol(RL * 0.46 + 0.04, a, TOP + H + 2.77), pol(0.6, a, TOP + H + 3.68)], 0.07, "copper", 6)
S.ico("ext", 0.55, (0, 0, TOP + H + 4.1), "copper", sub=2)
S.tube("ext", [(0, 0, TOP + H + 4.4), (0, 0, TOP + H + 8.0)], 0.08, "brass_bright", 8)
# the lamp: a great lens on its pedestal, hung above head height
S.tube("props", [(0, 0, TOP + H), (0, 0, TOP + 3.9)], 0.16, "brass_bright", 10)
S.ico("beacon", 0.62, (0, 0, TOP + 3.25), "cyan", scale=(1, 1, 1.15), sub=3)
for dz, r in ((-0.5, 0.66), (-0.25, 0.78), (0.0, 0.83), (0.25, 0.78), (0.5, 0.66)):
    S.lathe("props", [(r - 0.04, -0.025), (r + 0.03, 0), (r - 0.04, 0.025), (r - 0.04, -0.025)], "brass_bright", (0, 0, TOP + 3.25 + dz), 36)
for i in range(6):
    a = TAU * i / 6
    S.tube("props", [pol(0.3, a, TOP + 4.1), pol(0.9, a, TOP + 3.3), pol(0.3, a, TOP + 2.45)], 0.022, "brass_bright", 6)
# the journal on the north sill with the moss tin beside it, and the chart laid out on the table
S.box("props", (2.0, 0.55, 0.08), (0.0, 4.2, TOP + 0.9), "wood_dark", r=0.02)
S.book(-0.25, 4.15, TOP + 0.94, rot=0.25, mat="cloth_red")
S.cyl("props", 0.14, 0.17, (0.45, 4.2, TOP + 0.94), "steel_light", 16, bevel=0.015)
for i in range(16):
    S.ico("props", rng.uniform(0.035, 0.06), (0.45 + rng.uniform(-0.08, 0.08), 4.2 + rng.uniform(-0.08, 0.08), TOP + 1.11), "moss", sub=2, rough=0.4, seed=i)
S.table(-2.6, -0.4, TOP, 1.9, 1.2, rot=1.2)
S.box("props", (1.1, 1.6, 0.008), (-2.6, -0.4, TOP + 0.766), "paper", rot=(0, 0, 1.2))
def chart(u, v, lift=0.006):
    """a point on the chart: u across the sheet (-0.55..0.55), v up it (-0.8..0.8), north towards +v"""
    c, s = math.cos(1.2), math.sin(1.2)
    return (-2.6 + u * c - v * s, -0.4 + u * s + v * c, TOP + 0.766 + lift)


def ink(pts, mat, r=0.006):
    S.tube("props", [chart(u, v) for u, v in pts], r, mat, 5)


# the chart: the grid, the old coast, the city's blocks, the river, and the way Three went, north-west to the flats
for u in (-0.36, -0.12, 0.12, 0.36):
    ink([(u, -0.74), (u, 0.74)], "steel_light", 0.0025)
for v in (-0.5, -0.25, 0.0, 0.25, 0.5):
    ink([(-0.5, v), (0.5, v)], "steel_light", 0.0025)
ink([(-0.3, -0.74), (-0.26, -0.45), (-0.36, -0.2), (-0.28, 0.08), (-0.4, 0.3), (-0.3, 0.5), (-0.44, 0.72)], "wood_dark", 0.008)
ink([(0.5, -0.66), (0.3, -0.5), (0.22, -0.24), (0.02, -0.14), (-0.1, 0.06), (-0.3, 0.09)], "car_blue", 0.012)
for u, v, w, h in ((0.08, -0.42, 0.1, 0.08), (-0.12, -0.3, 0.08, 0.1), (0.02, 0.16, 0.12, 0.09), (0.18, 0.3, 0.09, 0.12), (-0.08, 0.36, 0.1, 0.08)):
    ink([(u, v), (u + w, v), (u + w, v + h), (u, v + h), (u, v)], "wood_dark", 0.004)
for i in range(5):
    t, t2 = i / 5, i / 5 + 0.12
    ink([(0.04 - 0.4 * t, 0.2 + 0.5 * t), (0.04 - 0.4 * t2, 0.2 + 0.5 * t2)], "cloth_red", 0.007)
ink([(0.36, 0.5), (0.36, 0.68), (0.31, 0.6)], "wood_dark", 0.007)
ink([(0.36, 0.68), (0.41, 0.6)], "wood_dark", 0.007)
for u, v, r in ((-0.36, 0.7, 0.06), (0.04, 0.2, 0.035)):
    ink([(u + r * math.cos(k / 14 * math.tau), v + r * math.sin(k / 14 * math.tau)) for k in range(15)], "cloth_red", 0.007)
S.lathe("props", [(0, 0), (0.07, 0), (0.06, 0.012), (0, 0.016)], "cloth_red", (-3.1, 0.12, TOP + 0.774), 12)
S.cyl("props", 0.035, 0.03, (-2.2, -0.2, TOP + 0.77), "brass_bright", 10)
S.chair(-1.55, -0.5, TOP, rot=-math.pi / 2 - 0.2, seat="cloth_red")
S.wall_box("props", "N", (2.4, 3.6), 0, 0.0, TOP + 0.45, (0.9, 0.6, 0.9), "wood", r=0.08)
S.lamp(0, 0, TOP + 2.4, 45)

S.finish(
    "dc_signal.glb",
    {"ext": (2048, "drowned"), "int": (2048, "drowned_in"), "props": (1024, "drowned_in")},
    preview=(
        ("sig_hero.png", (-70, -90, 46), (0, 0, 37), 40),
        ("sig_door.png", (-13, -28, 8), (0, -6, 7), 32),
        ("sig_stair.png", (1.5, -3.0, 4.0), (-4.0, 3.5, 8.0), 15),
        ("sig_lamp.png", (2.9, -2.6, TOP + 2.0), (-1.6, 2.0, TOP + 1.5), 15),
    ),
    ground=90, water=14.0,
)
