"""Lowmarket: five brick houses you can go through from street to roof, the covered market, and the plank walks
that join their roofs to each other and to the viaduct. Origin = the market square, map (-262, 22); floor level -4
(the old street), so the water stands at local 4 (high) or 1.5 (low) when you arrive.

    DC_FAST=1 python dc_lowmarket.py --shots
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dc_common import *  # noqa: F403

S = City("dc_lowmarket", level=-4.0, seed=21)
FZ, F1, ROOF, T = 0.15, 3.3, 6.45, 0.35
W, D = 8.4, 9.4


def furnish_ground(cx, cy, sign, shop):
    """A shop or workshop, long since under water: counter, shelves, a few drowned things."""
    S.box("props", (2.8, 0.7, 0.95), (cx + 1.0, cy + 1.2 * sign, FZ + 0.48), "wood_dark", r=0.06)
    S.box("props", (3.0, 0.84, 0.08), (cx + 1.0, cy + 1.2 * sign, FZ + 0.99), "marble", r=0.02)
    S.shelf(cx + 1.0, cy + 3.7 * sign, FZ, w=2.6, rot=0.0 if sign > 0 else math.pi, levels=4, h=2.2)
    S.barrel(cx + 2.8, cy - 1.0 * sign, FZ, mat=shop)
    S.crate(cx - 1.2, cy + 3.4 * sign, FZ, 0.6, rot=0.4)
    S.table(cx - 0.6, cy - 1.5 * sign, FZ, 1.1, 0.8)
    S.chair(cx - 0.6, cy - 2.2 * sign, FZ, rot=0.7)
    S.weed(cx + 2.6, cy + 2.6 * sign, FZ, n=6, h=1.1)
    S.weed(cx - 2.2, cy - 3.0 * sign, FZ, n=4, h=0.7)


def furnish_upper(cx, cy, blanket, k):
    """A home: bed, stove, table with the last meal still on it."""
    S.bunk(cx + 0.9, cy + 3.0, F1, rot=math.pi / 2 if k % 2 else 0.0, blanket=blanket)
    S.table(cx - 0.3, cy - 1.0, F1, 1.3, 0.85)
    S.chair(cx - 0.3, cy - 1.75, F1, rot=math.pi, seat="cloth_blue")
    S.chair(cx + 0.65, cy - 1.0, F1, rot=-math.pi / 2, seat="cloth_blue")
    S.mug(cx - 0.55, cy - 0.95, F1 + 0.76, "cream")
    S.paper(cx - 0.05, cy - 1.1, F1 + 0.76, rot=0.5)
    S.stove_cold(cx + 1.4, cy + 0.9, F1, ROOF - 0.5)
    S.box("props", (2.2, 1.5, 0.012), (cx - 0.2, cy + 0.9, F1 + 0.012), blanket, r=0.005)
    S.shelf(cx + 1.7, cy - 4.0, F1, w=1.8, rot=math.pi, levels=3, h=1.4)  # clear of the balcony door
    S.hanging_lamp(cx - 0.2, cy, ROOF - 0.26, drop=0.3)
    S.lamp(cx - 0.2, cy, ROOF - 0.9, 20)


def house(cx, cy, brick, door, trim, k, shop="teal", gaps=(), rusted=None):
    """door: 'N' or 'S', the face on the square. gaps: parapet openings where plank walks land."""
    x0, x1, y0, y1 = cx - W / 2, cx + W / 2, cy - D / 2, cy + D / 2
    sign = -1 if door == "N" else 1  # +1: the back of the house is north
    front = y0 if door == "S" else y1
    n = -1 if door == "S" else 1
    back = "N" if door == "S" else "S"
    bk = y1 if door == "S" else y0
    body = S.shell(cx, cy, W, D, ROOF - 0.25, brick, "plaster", floor_z=FZ, t=T, r=0.45, floor_mat="wood_dark")
    # the stair well up through the roof, against the east wall
    # (both wells open early: the step-up needs headroom above the player's 1.8 m)
    S.cut(body, S.box(None, (1.3, 4.67, 1.0), (x1 - T - 0.62, cy + 0.135, ROOF - 0.2), "plaster", r=0.08))
    # ground floor: a door and a shop window on the square, a window behind
    S.doorway(body, door, (cx - 1.7, front), w=1.35, h=2.35, floor_z=FZ, frame=trim, depth=T)
    S.window(body, door, (cx + 1.5, front), 2.2, 1.5, 0.85, depth=T, frame=trim, mullions=2)
    S.window(body, back, (cx - 1.4, bk), 1.2, 1.2, 1.1, depth=T, frame=trim, glass=k % 2 == 0)
    # first floor: the balcony door and windows all round
    S.doorway(body, door, (cx - 1.7, front), w=1.25, h=2.2, floor_z=F1, frame=trim, depth=T, step=False)
    for dx in (0.6, 2.8):
        S.window(body, door, (cx + dx, front), 1.1, 1.35, F1 + 0.9, depth=T, frame=trim, glass=(k + int(dx)) % 3 != 0,
                 shutters="brick_teal" if brick != "brick_teal" else "brick_cream")
    for dx in (-2.0, 1.6):
        S.window(body, back, (cx + dx, bk), 1.1, 1.3, F1 + 0.9, depth=T, frame=trim, glass=dx < 0)
    for face, fx in (("W", x0), ("E", x1)):
        S.window(body, face, (fx, cy - 2.6 if face == "E" else cy + 1.6), 1.1, 1.3, F1 + 0.9, depth=T, frame=trim)
        S.window(body, face, (fx, cy - 2.9 if face == "E" else cy - 1.8), 1.0, 1.0, 1.3, depth=T, frame=trim, glass=False)
    S.finish_shell(body, ["plaster"])
    # floors and stairs: up the west wall from the shop, up the east wall to the roof
    S.slab((x0 + T - 0.02, x1 - T + 0.02, y0 + T - 0.02, y1 - T + 0.02), F1, "wood",
           holes=[(x0 + T - 0.1, x0 + T + 1.25, cy - 2.05, cy + 2.45)] + ([rusted] if rusted else []))
    S.stairs((x0 + T + 0.6, cy - 2.6, FZ), (x0 + T + 0.6, cy + 2.45, F1), 1.1, mat="wood_dark", group="int", rails=(False, True))
    S.stairs((x1 - T - 0.62, cy - 2.6, F1), (x1 - T - 0.62, cy + 2.45, ROOF), 1.1, mat="wood_dark", group="int", rails=(True, False))
    for i in range(1, int((W - 0.8) / 0.55)):
        S.box("int", (0.014, D - 0.75, 0.008), (x0 + 0.4 + i * 0.55, cy, FZ + 0.012), "black")
    for y in (cy - 2.4, cy + 2.4):
        S.box("int", (W - 1.9, 0.18, 0.2), (cx + 0.6, y, F1 - 0.35), "wood_dark", r=0.03)  # stops short of the stair
    # painted bands, a cornice and the roof wall
    S.cornice((x0, x1, y0, y1), F1 - 0.1, out=0.14, h=0.24)
    S.cornice((x0, x1, y0, y1), ROOF - 0.12, out=0.22, h=0.3)
    S.parapet((x0, x1, y0, y1), ROOF, brick, h=0.85, t=0.3, gaps=gaps)
    for x in (x0 + 0.12, x1 - 0.12):
        for y in (y0 + 0.12, y1 - 0.12):
            S.box("ext", (0.3, 0.3, ROOF), (x, y, ROOF / 2), trim, r=0.1)
    # balcony on the square with a stair down into the street, for boats at any water
    by = front + n * 0.75
    S.box("ext", (2.6, 1.5, 0.18), (cx - 1.7, by, F1 - 0.09), "stone_pale", r=0.04)
    for dx in (-1.15, 0.9):
        S.tube("ext", [(cx - 1.7 + dx, front, F1 - 1.0), (cx - 1.7 + dx, front + n * 1.2, F1 - 0.18)], 0.07, "red_steel", 8)
    S.rail([(cx - 3.0, front, F1), (cx - 3.0, front + n * 1.45, F1), (cx - 0.45, front + n * 1.45, F1)])
    S.stairs((cx + 4.3, by, 0.0), (cx - 0.45, by, F1), 1.2, mat="red_steel", group="ext", rails=(n < 0, n > 0))
    # roof clutter: chimneys, a water butt, somebody's garden gone wild
    S.chimney_pot(x0 + 0.9, bk - (0.75 if door == "S" else -0.75), ROOF, h=1.3 + 0.25 * (k % 3))
    S.barrel(x0 + 1.0, front + (1.3 if door == "S" else -1.3), ROOF, r=0.42, h=0.95, mat=shop, group="ext")
    S.box("ext", (1.6, 0.7, 0.35), (x0 + 3.2, bk + (-0.7 if door == "S" else 0.7), ROOF + 0.18), "wood_dark", r=0.05)
    S.box("ext", (1.45, 0.55, 0.08), (x0 + 3.2, bk + (-0.7 if door == "S" else 0.7), ROOF + 0.37), "soil")
    S.weed(x0 + 3.2, bk + (-0.7 if door == "S" else 0.7), ROOF + 0.38, n=6, h=0.45, r=0.6)
    furnish_ground(cx, cy, sign, shop)
    furnish_upper(cx, cy, ["cloth_red", "cloth_blue", "cloth_green"][k % 3], k)


# (x, y): three on the north side of the square, two on the south
H1, H2, H3, H4, H5 = (-23.0, 14.0), (-5.0, 16.0), (16.0, 14.0), (-21.0, -16.0), (22.0, -14.0)
house(*H1, "brick_red", "S", "cream", 0, shop="teal", gaps=[("E", 0.35, 2.6)])
house(*H2, "brick_ochre", "S", "brick_teal", 1, shop="red",
      gaps=[("W", 3.0, 5.4), ("E", 0.35, 2.6), ("N", 4.6, 7.0), ("S", 4.6, 7.0)])
house(*H3, "brick_rose", "S", "cream", 2, shop="blue", gaps=[("W", 3.6, 6.0)],
      rusted=(H3[0] - 0.6, H3[0] + 1.6, H3[1] - 2.9, H3[1] - 0.9))
house(*H4, "brick_blue", "N", "cream", 3, shop="ochre", gaps=[("E", 0.35, 2.6)])
house(*H5, "brick_cream", "N", "brick_teal", 4, shop="teal", gaps=[("W", 4.0, 6.4)])

# ------------------------------------------------------------------ the covered market
MX, MY, MW, MD, MH = 1.0, -12.0, 15.0, 11.0, 4.6
mx0, mx1, my0, my1 = MX - MW / 2, MX + MW / 2, MY - MD / 2, MY + MD / 2
for i in range(5):
    x = mx0 + 0.45 + i * (MW - 0.9) / 4
    for y in (my0 + 0.45, my1 - 0.45):
        S.column(x, y, 0.0, MH - 0.35, r=0.24, mat="red_steel")
        for s in (-1, 1):
            if (i == 0 and s < 0) or (i == 4 and s > 0):
                continue
            S.tube("ext", [(x, y, MH - 1.45), (x + s * 0.55, y, MH - 0.75), (x + s * 1.6, y, MH - 0.45)], 0.07, "red_steel", 8)
S.column(mx0 + 0.45, MY, 0.0, MH - 0.35, r=0.24, mat="red_steel")
S.column(mx1 - 0.45, MY, 0.0, MH - 0.35, r=0.24, mat="red_steel")
# flat roof with a raised glazed lantern in the middle
S.slab((mx0, mx1, my0, my1), MH, "tile_green", holes=[(MX - 3.0, MX + 3.0, MY - 1.6, MY + 1.6)], thick=0.3, group="ext")
S.cornice((mx0, mx1, my0, my1), MH - 0.16, out=0.25, h=0.42, mat="brick_cream")
# standing seams, sheets patched in over the years and two vents, so the roof does not read as one flat slab
x = mx0 + 0.9
while x < mx1 - 0.5:
    spans = [(my0 + 0.2, MY - 1.85), (MY + 1.85, my1 - 0.2)] if abs(x - MX) < 3.2 else [(my0 + 0.2, my1 - 0.2)]
    for a, b in spans:
        S.box("ext", (0.06, b - a, 0.045), (x, (a + b) / 2, MH + 0.022), "tile_green", r=0.012)
    x += 1.15
for px, py, sx, sy, mat in ((-4.6, -3.6, 1.1, 2.3, "tile_blue"), (3.4, 3.7, 2.2, 1.0, "red_steel"), (5.2, -2.9, 1.1, 1.7, "steel_dark")):
    S.box("ext", (sx, sy, 0.016), (MX + px, MY + py, MH + 0.012), mat)
for px, py in ((-5.6, 3.5), (5.9, 3.2)):
    S.cyl("ext", 0.28, 0.55, (MX + px, MY + py, MH), "steel_light", 16, bevel=0.02)
    S.cyl("ext", 0.44, 0.12, (MX + px, MY + py, MH + 0.62), "steel_dark", 16, bevel=0.03)
for x in (MX - 3.0, MX, MX + 3.0):
    S.tube("ext", [(x, MY - 1.7, MH), (x, MY - 1.7, MH + 0.7), (x, MY, MH + 1.25), (x, MY + 1.7, MH + 0.7), (x, MY + 1.7, MH)], 0.06, "steel_dark", 8)
for a, b in (((MY - 1.7, MH + 0.7), (MY, MH + 1.25)), ((MY, MH + 1.25), (MY + 1.7, MH + 0.7))):
    import bmesh as _bm
    for x0_, x1_ in ((MX - 2.95, MX - 0.05), (MX + 0.05, MX + 2.95)):
        bm = _bm.new()
        vs = [bm.verts.new((x0_, a[0], a[1])), bm.verts.new((x1_, a[0], a[1])), bm.verts.new((x1_, b[0], b[1])), bm.verts.new((x0_, b[0], b[1]))]
        bm.faces.new(vs)
        S.mesh("glass", bm, "pane", name="lantern")
S.col_quad([(MX - 3.0, MY - 1.7, MH + 0.75), (MX + 3.0, MY - 1.7, MH + 0.75), (MX + 3.0, MY + 1.7, MH + 0.75), (MX - 3.0, MY + 1.7, MH + 0.75)], thick=0.8)
for face, at in (("N", (MX, my1)), ("S", (MX, my0))):
    S.wall_box("ext", face, at, 0, 0.34, MH - 0.16, (7.0, 0.1, 0.72), "tile_blue", r=0.05)
    S.sign("LOWMARKET", (MX, at[1] + (0.41 if face == "N" else -0.41), MH - 0.16), 0.55, face, "cream")
# stair from the street up onto the market roof
S.stairs((mx0 - 0.75, my0 - 0.2, 0.0), (mx0 - 0.75, my1 - 1.2, MH), 1.3, mat="red_steel", rails=(True, False))
S.box("ext", (1.6, 1.6, 0.2), (mx0 - 0.6, my1 - 0.5, MH - 0.1), "stone_pale", r=0.04)
# stalls with striped awnings
for i, x in enumerate((-3.8, 0.4, 4.6)):
    for j, y in enumerate((-3.0, 2.6)):
        cx_, cy_ = MX + x, MY + y
        S.box("props", (2.6, 1.1, 0.9), (cx_, cy_, 0.45), "wood", r=0.05)
        S.box("props", (2.8, 1.3, 0.08), (cx_, cy_, 0.94), "wood_pale", r=0.02)
        for sx in (-1.3, 1.3):
            S.tube("props", [(cx_ + sx, cy_ + 0.55, 0), (cx_ + sx, cy_ + 0.55, 2.5)], 0.04, "steel_dark", 6)
        for k in range(8):
            S.box("props", (0.34, 1.5, 0.05), (cx_ - 1.2 + k * 0.345, cy_ + 0.02, 2.45 - 0.0), ["brick_red", "cream"][k % 2] if (i + j) % 2 else ["brick_teal", "cream"][k % 2], r=0.012, rot=(math.radians(14 if j else -14), 0, 0))
        for k in range(14):
            S.ico("props", 0.09 + S.rng.random() * 0.06, (cx_ - 1.1 + S.rng.random() * 2.2, cy_ - 0.4 + S.rng.random() * 0.8, 1.03), S.rng.choice(["car_red", "car_yellow", "leaf", "brass", "stone"]), sub=1)
    S.crate(MX + x + 0.9, MY - 0.4 + (i % 2), 0.0, 0.55, rot=0.3 * i)
    S.weed(MX + x - 1.0, MY + 0.3, 0.0, n=5, h=1.0)
S.hanging_lamp(MX - 3.6, MY, MH - 0.3, drop=0.7)
S.hanging_lamp(MX + 3.8, MY, MH - 0.3, drop=0.7)
S.lamp(MX - 3.6, MY, MH - 1.3, 26)
S.lamp(MX + 3.8, MY, MH - 1.3, 26)

# ------------------------------------------------------------------ plank walks between the roofs
S.plank_bridge((H1[0] + W / 2 - 0.3, H1[1] - D / 2 + 1.45, ROOF), (H2[0] - W / 2 + 0.3, H2[1] - D / 2 + 4.2, ROOF), w=1.9)
S.plank_bridge((H2[0] + W / 2 - 0.3, H2[1] - D / 2 + 1.45, ROOF), (H3[0] - W / 2 + 0.3, H3[1] - D / 2 + 4.8, ROOF), w=1.9)
S.plank_bridge((H2[0] + 1.6, H2[1] - D / 2 + 0.3, ROOF), (MX - 4.0, my1 - 0.3, MH + 0.02), w=1.9)
S.plank_bridge((H4[0] + W / 2 - 0.3, H4[1] - D / 2 + 1.45, ROOF), (mx0 + 0.3, MY - 2.6, MH + 0.02), w=1.8)
S.plank_bridge((mx1 - 0.3, MY - 2.6, MH + 0.02), (H5[0] - W / 2 + 0.3, H5[1] - D / 2 + 5.2, ROOF), w=1.8)
# up to the viaduct (its deck is world +5.4 = local 9.4, south edge about y = 50)
S.plank_bridge((H2[0] + 1.6, H2[1] + D / 2 - 0.3, ROOF), (-3.4, 50.4, 9.44), w=2.0, posts_to=0.0)

# washing lines, lamp posts, a drowned car and the wrack of the street
for a, b in (((H1[0] + 4.2, H1[1] - 4.0, 5.4), (H4[0] + 4.0, H4[1] + 4.7, 5.6)), ((H3[0] - 2.0, H3[1] - 4.7, 5.6), (H5[0] - 4.2, H5[1] + 3.0, 5.3))):
    a, b = Vector(a), Vector(b)
    pts = [a.lerp(b, i / 8) - Vector((0, 0, math.sin(math.pi * i / 8) * 0.55)) for i in range(9)]
    S.tube("props", [tuple(p) for p in pts], 0.014, "canvas", 4)
    yaw = math.atan2((b - a).y, (b - a).x)
    for i in (1, 2, 4, 5, 6):
        p = pts[i].lerp(pts[i + 1], 0.5)
        h = S.rng.uniform(0.5, 1.1)
        S.box("props", (S.rng.uniform(0.6, 1.4), 0.025, h), (p.x, p.y, p.z - h / 2), S.rng.choice(["cloth_red", "cloth_blue", "canvas", "cream", "ochre"]), r=0.01, rot=(0, 0, yaw))
for x, y in ((-13.0, 2.0), (10.0, 0.5), (-32.0, -3.0), (31.0, 2.0)):
    S.lantern_post(x, y, 0.0, h=4.2)
S.car(-14.0, -3.5, 0.0, 0.5, "car_yellow")
S.car(12.0, 6.0, 0.0, -0.15, "car_blue")
S.rubble(30.0, -1.0, 0.0, 3.0, 2.0, 22, group="props")
S.rubble(-31.0, 4.0, 0.0, 2.5, 2.5, 18, group="props")
for x, y in ((-9.0, -3.0), (3.0, 1.0), (19.0, 4.0), (-27.0, 4.0), (26.0, -6.0), (-12.0, -20.0)):
    S.weed(x, y, 0.0, n=8, h=1.5, r=1.2)

S.finish(
    "dc_lowmarket.glb",
    {"ext": (2048, "drowned"), "int": (2048, "drowned_in"), "props": (1024, "drowned_in")},
    preview=(
        ("low_hero.png", (-46, -46, 30), (0, 2, 2), 32),
        ("low_square.png", (-30, 0, 7.5), (6, 2, 3.5), 22),
        ("low_upper.png", (-22.0, 11.0, F1 + 1.7), (-23.5, 16, F1 + 0.8), 15),
        ("low_market.png", (-10, -3.0, 2.2), (6, -13, 2.0), 20),
    ),
    ground=110, water=1.5,
)
