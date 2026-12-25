"""Saltfall: the buried fishing town. A cannery hall, four houses along one street, a snow tunnel dug to a door,
and drifts that sink as the zone thaws. Origin = the middle of the street, map (-296, 100).

    FS_FAST=1 python fs_saltfall.py --shots
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fs_common import *  # noqa: F403

S = Site("fs_saltfall", seed=33)
TAU = math.tau
FZ = 0.15


def chimney(x, y, z):
    S.box("ext", (0.6, 0.6, 1.5), (x, y, z), "stone", r=0.1)
    S.box("ext", (0.78, 0.78, 0.14), (x, y, z + 0.8), "concrete_dark", r=0.04)
    S.cyl("ext", 0.13, 0.35, (x, y, z + 0.85), "rust", 10)


def house(cx, cy, w, d, paint, door, door_off=0.0, h=2.9, rise=1.7, two_rooms=False):
    """A timber house with its ridge along x; `door` is 'N' or 'S'. Returns (door point, back wall y)."""
    body = S.shell(cx, cy, w, d, h, paint, "plaster", floor_z=FZ, t=0.24, r=0.3)
    s, n = cy - d / 2, cy + d / 2
    front = s if door == "S" else n
    back = "N" if door == "S" else "S"
    bk = n if door == "S" else s
    S.doorway(body, door, (cx + door_off, front), w=1.15, h=2.15, floor_z=FZ, frame="cream", depth=0.24)
    for dx in (-w / 2 + 1.25, w / 2 - 1.25):
        if abs(dx - door_off) > 1.2:
            S.window(body, door, (cx + dx, front), 0.95, 0.9, 1.05, depth=0.24, frame="cream", shutters="cream" if paint != "cream" else "teal")
    S.window(body, back, (cx - w / 4, bk), 1.0, 0.85, 1.1, depth=0.24, frame="cream")
    S.window(body, "W", (cx - w / 2, cy), 0.95, 0.9, 1.05, depth=0.24, frame="cream")
    S.window(body, "E", (cx + w / 2, cy), 0.95, 0.9, 1.05, depth=0.24, frame="cream")
    S.finish_shell(body, ["plaster"])
    # weatherboard lines and corner boards
    for zz in [0.45 + 0.27 * i for i in range(int((h - 0.4) / 0.27))]:
        for face, at, ln in (("S", (cx, s), w - 0.62), ("N", (cx, n), w - 0.62), ("W", (cx - w / 2, cy), d - 0.62), ("E", (cx + w / 2, cy), d - 0.62)):
            # one board per unbroken run, so it stops either side of each opening
            tg = {"S": (1, 0), "N": (-1, 0), "W": (0, -1), "E": (0, 1)}[face]
            u, start = -ln / 2, None
            while u < ln / 2 - 0.05:
                seg = min(0.25, ln / 2 - u)
                px, py = at[0] + tg[0] * (u + seg / 2), at[1] + tg[1] * (u + seg / 2)
                open_ = False
                if face == door and abs(px - (cx + door_off)) < 0.9 and zz < 2.45:
                    open_ = True
                if face in (door, back) and 0.95 < zz < 2.1:
                    xs = [cx - w / 4] if face == back else [cx + dx for dx in (-w / 2 + 1.25, w / 2 - 1.25) if abs(dx - door_off) > 1.2]
                    open_ = open_ or any(abs(px - x) < (1.0 if face == door else 0.72) for x in xs)
                if face in "WE" and 0.95 < zz < 2.05 and abs(py - cy) < 0.7:
                    open_ = True
                if not open_ and start is None:
                    start = u
                end = u if open_ else u + seg
                if start is not None and (open_ or u + seg >= ln / 2 - 0.05):
                    if end - start > 0.08:
                        S.wall_box("ext", face, (at[0], at[1]), (start + end) / 2, 0.008, zz, (end - start, 0.025, 0.035), paint, r=0.0)
                    start = None
                u += seg
    for x in (cx - w / 2 + 0.1, cx + w / 2 - 0.1):
        for y in (s + 0.1, n - 0.1):
            S.box("ext", (0.2, 0.2, h + 0.1), (x, y, (h + 0.1) / 2), "cream", r=0.05)
    S.gable_roof(cx, cy, w, d, h + 0.2, rise, "rust", over=0.45, axis="x", snow=0.34, gable_mat=paint, snow_cell=0.6)
    chimney(cx + w / 2 - 1.2, cy + (0.5 if door == "S" else -0.5), h + rise + 0.1)
    S.icicles((cx - w / 2 - 0.3, front + (-0.45 if door == "S" else 0.45), h - 0.05),
              (cx + w / 2 + 0.3, front + (-0.45 if door == "S" else 0.45), h - 0.05), int(w * 4), 0.5, seed=int(cx))
    for i in range(1, int((d - 0.5) / 0.36)):
        S.box("int", (w - 0.5, 0.012, 0.006), (cx, s + 0.25 + i * 0.36, FZ + 0.009), "black")
    for i in range(3):
        S.box("int", (0.14, d - 0.5, 0.16), (cx - w / 2 + (i + 1) * w / 4, cy, h - 0.08), "wood_dark", r=0.03)
    if two_rooms:
        part = S.box(None, (0.14, d - 0.5, h - FZ), (cx + 0.5, cy, FZ + (h - FZ) / 2), "plaster")
        S.cut(part, S.box(None, (0.5, 1.1, 2.15), (cx + 0.5, cy + (-1.2 if door == "N" else 1.2), FZ + 1.07), "wood_dark", r=0.06))
        S.add("int", part)
    S.lamp(cx - 0.6, cy, h - 0.55, 22)
    S.hanging_lamp(cx - 0.6, cy, h - 0.02, drop=0.25)
    return (cx + door_off, front)


def kitchen(cx, cy, back_y, sign, h=2.9):
    """Table, stove and dresser against the back wall; sign = +1 when the back wall is north."""
    S.table(cx + 0.9, cy + 0.2 * sign, FZ, 1.2, 0.8)
    S.chair(cx + 0.9, cy + 0.2 * sign - 0.75, FZ, rot=math.pi, seat="cloth_red")
    S.chair(cx + 1.75, cy + 0.2 * sign, FZ, rot=-math.pi / 2, seat="cloth_red")
    S.mug(cx + 0.65, cy + 0.25 * sign, FZ + 0.76, "cream")
    S.lathe("props", [(0, 0), (0.12, 0), (0.17, 0.02), (0.19, 0.06), (0.17, 0.06), (0.14, 0.025), (0, 0.02)], "blue", (cx + 1.15, cy + 0.15 * sign, FZ + 0.76), 18)
    S.stove_cold(cx + 2.4, back_y - sign * 0.75, FZ, h - 0.05)
    S.shelf(cx + 0.6, back_y - sign * 0.48, FZ, w=1.3, rot=0 if sign > 0 else math.pi)


# the insides of the buildings, so drifts stop at the walls
ROOMS = [(x - w / 2 + 0.12, y - d / 2 + 0.12, x + w / 2 - 0.12, y + d / 2 - 0.12) for x, y, w, d in
         ((-26.0, 11.0, 7.6, 6.2), (-12.0, -11.0, 8.6, 6.4), (-2.0, 12.5, 7.0, 6.0), (-31.0, -12.0, 6.6, 6.0),
          (23.0, -1.0, 20.0, 13.0))]
# ------------------------------------------------------------------ the four houses
# A: red, north side of the street
ax, ay = -26.0, 11.0
house(ax, ay, 7.6, 6.2, "red", "S", door_off=-0.4)
kitchen(ax, ay, ay + 3.1, 1)
S.bunk(ax - 2.7, ay + 1.6, FZ, blanket="cloth_blue")
S.box("props", (1.8, 1.2, 0.012), (ax - 1.2, ay - 0.9, FZ + 0.015), "cloth_green", r=0.004)
S.crate(ax - 3.0, ay - 2.3, FZ, 0.55, rot=0.2)
# B: mustard, south side, two rooms
bx_, by_ = -12.0, -11.0
house(bx_, by_, 8.6, 6.4, "ochre", "N", door_off=-1.6, two_rooms=True)
S.table(bx_ - 2.3, by_ - 1.6, FZ, 1.5, 0.85)
S.chair(bx_ - 2.3, by_ - 0.85, FZ, rot=0.0)
S.paper(bx_ - 2.55, by_ - 1.6, FZ + 0.76, rot=0.2)
S.book(bx_ - 1.95, by_ - 1.55, FZ + 0.76, rot=-0.3, mat="cloth_blue")
S.shelf(bx_ - 3.3, by_ - 2.75, FZ, w=1.4, rot=math.pi)
S.stove_cold(bx_ - 0.35, by_ - 2.45, FZ, 2.85)
for i in range(3):  # nets and floats on the wall
    S.lathe("props", [(0, -0.13), (0.11, -0.07), (0.13, 0), (0.11, 0.07), (0, 0.13)], ["orange", "teal", "cream"][i], (bx_ - 4.0, by_ - 0.4 + i * 0.35, FZ + 1.7 - i * 0.12), 14)
    S.tube("props", [(bx_ - 4.05, by_ - 0.4 + i * 0.35, FZ + 2.3), (bx_ - 4.0, by_ - 0.4 + i * 0.35, FZ + 1.8)], 0.008, "canvas", 4)
S.bunk(bx_ + 3.3, by_ - 1.6, FZ, blanket="cloth_red")
S.bunk(bx_ + 2.0, by_ - 1.6, FZ, blanket="cloth_green")
S.crate(bx_ + 3.55, by_ + 2.35, FZ, 0.6)
S.lamp(bx_ + 2.6, by_, 2.3, 18)
S.hanging_lamp(bx_ + 2.6, by_, 2.88, drop=0.25)
# C: teal, north side; reached through the snow tunnel
cx_, cy_ = -2.0, 12.5
house(cx_, cy_, 7.0, 6.0, "teal", "S", door_off=0.0)
kitchen(cx_ - 0.4, cy_, cy_ + 3.0, 1)
S.bunk(cx_ - 2.35, cy_ + 1.55, FZ, double=True, blanket="cloth_blue")
S.table(cx_ - 2.5, cy_ - 1.6, FZ, 0.9, 0.7)
S.ico("lights", 0.06, (cx_ - 2.5, cy_ - 1.6, FZ + 0.92), "amber", scale=(1, 1, 1.4), sub=2)
S.cyl("props", 0.07, 0.12, (cx_ - 2.5, cy_ - 1.6, FZ + 0.76), "brass", 12)
# D: blue, south side; its door stays drifted shut until the thaw
dx_, dy_ = -31.0, -12.0
house(dx_, dy_, 6.6, 6.0, "blue", "N", door_off=0.3)
kitchen(dx_ - 0.7, dy_, dy_ - 3.0, -1)
S.bunk(dx_ - 2.15, dy_ - 1.4, FZ, blanket="cloth_green")
S.crate(dx_ + 2.55, dy_ + 2.2, FZ, 0.6, rot=0.3)
S.crate(dx_ + 2.6, dy_ + 2.25, FZ + 0.5, 0.45, rot=-0.2, mat="sage")
S.drift(dx_ + 0.3, dy_ + 4.2, 2.6, 1.7, 2.55, seed=51, avoid=ROOMS)

# ------------------------------------------------------------------ the cannery
KX, KY, KW, KD, KH = 23.0, -1.0, 20.0, 13.0, 5.0
ks, kn, kw, ke = KY - KD / 2, KY + KD / 2, KX - KW / 2, KX + KW / 2
body = S.shell(KX, KY, KW, KD, KH, "sage", "plaster", floor_z=FZ, t=0.36, r=0.6, floor_mat=None)
S.cut(body, S.box(None, (KW - 0.72, KD - 0.72, 1.4), (KX, KY, KH + 0.4), "plaster", r=0.2))
S.box("int", (KW - 0.72, KD - 0.72, 0.05), (KX, KY, FZ - 0.015), "concrete_dark")
S.doorway(body, "W", (kw, KY + 0.8), w=2.4, h=3.0, floor_z=FZ, frame="steel_dark", depth=0.36)
S.doorway(body, "S", (KX + 5.0, ks), w=1.3, h=2.3, floor_z=FZ, frame="steel_dark", depth=0.36)
for x in (-6.4, -2.2, 2.0, 6.2):
    S.window(body, "N", (KX + x, kn), 2.0, 1.5, 2.6, depth=0.36, mullions=3)
for x in (-6.4, -2.2, 1.6):
    S.window(body, "S", (KX + x, ks), 2.0, 1.5, 2.6, depth=0.36, mullions=3)
S.window(body, "E", (ke, KY), 3.0, 1.6, 2.4, depth=0.36, mullions=4)
S.finish_shell(body, ["plaster"])
S.gable_roof(KX, KY, KW, KD, KH + 0.2, 3.0, "rust", over=0.6, axis="x", snow=0.4, gable_mat="sage", snow_cell=0.9)
for x in (-5.5, 0.0, 5.5):  # roof monitor lights
    S.box("ext", (2.0, 1.8, 0.9), (KX + x, KY, KH + 3.35), "steel_dark", r=0.18)
    S.snow_cap(S.groups["ext"][-1], 0.2, seed=x + 9)
for i in range(6):  # trusses
    x = kw + 0.8 + i * (KW - 1.6) / 5
    S.tube("props", [(x, ks + 0.3, KH), (x, KY, KH + 2.85), (x, kn - 0.3, KH)], 0.09, "wood_dark", 8)
    S.tube("props", [(x, ks + 0.3, KH), (x, kn - 0.3, KH)], 0.08, "wood_dark", 8)
    S.tube("props", [(x, KY, KH), (x, KY, KH + 2.8)], 0.05, "wood_dark", 6)
# signboard over the big door
S.wall_box("ext", "W", (kw, KY + 0.8), 0, 0.08, 3.85, (5.4, 0.14, 0.95), "cream", r=0.05)
for i, ch in enumerate((0.46, 0.3, 0.42, 0.28, 0.46, 0.36, 0.3, 0.44)):
    S.wall_box("ext", "W", (kw, KY + 0.8), -1.95 + i * 0.56, 0.16, 3.85, (ch, 0.03, 0.55), "blue", r=0.04)
S.wall_lamp("W", (kw, KY - 1.1), 2.6, group="ext")
S.wall_lamp("W", (kw, KY + 2.7), 2.6, group="ext")
# the canning line: conveyor on rollers, a retort boiler, stacks of tins, gutting tables, hanging hooks
S.box("props", (11.0, 0.9, 0.12), (KX - 1.0, KY + 1.4, FZ + 0.9), "steel", r=0.04)
for i in range(12):
    x = KX - 6.2 + i * 0.95
    S.tube("props", [(x, KY + 0.92, FZ + 0.82), (x, KY + 1.88, FZ + 0.82)], 0.07, "steel_light", 10)
    if i % 2 == 0:
        for dy in (1.0, 1.8):
            S.box("props", (0.09, 0.09, 0.8), (x, KY + dy, FZ + 0.4), "steel_dark", r=0.02)
for i in range(9):
    S.cyl("props", 0.11, 0.16, (KX - 5.6 + i * 1.15 + S.rng.uniform(-0.2, 0.2), KY + 1.4 + S.rng.uniform(-0.2, 0.2), FZ + 0.96), "steel_light", 14, bevel=0.015)
S.box("col", (11.0, 0.95, 1.0), (KX - 1.0, KY + 1.4, FZ + 0.5), "col")
S.lathe("props", [(0, -2.0), (0.8, -1.95), (1.05, -1.7), (1.1, 0), (1.05, 1.7), (0.8, 1.95), (0, 2.0)], "rust",
        (KX + 7.6, KY + 2.6, FZ + 1.35), 28, rot=(math.pi / 2, 0, 0))
for dy in (-1.2, 0, 1.2):
    S.lathe("props", [(1.09, -0.08), (1.17, 0), (1.09, 0.08)], "steel_dark", (KX + 7.6, KY + 2.6 + dy, FZ + 1.35), 28, rot=(math.pi / 2, 0, 0))
S.tube("props", [(KX + 7.6, KY + 2.6, FZ + 2.4), (KX + 7.6, KY + 2.6, KH + 1.0)], 0.2, "black", 12)
S.lathe("props", [(0.3, -0.04), (0.36, 0), (0.3, 0.04)], "red", (KX + 7.6, KY + 0.4, FZ + 1.35), 24, rot=(math.pi / 2, 0, 0))
S.box("col", (2.3, 4.0, 2.5), (KX + 7.6, KY + 2.6, FZ + 1.25), "col")
for tx in (-6.0, -2.0, 2.0):
    S.table(KX + tx, KY - 2.6, FZ, 2.4, 1.0, 0.9, top="steel_light", leg="steel_dark")
    for i in range(3):
        S.ico("props", 0.09, (KX + tx - 0.6 + i * 0.55, KY - 2.6 + S.rng.uniform(-0.2, 0.2), FZ + 0.95), "steel_light", scale=(2.4, 0.8, 0.45), sub=2, rot=(0, 0, S.rng.uniform(-0.5, 0.5)))
    S.box("props", (0.34, 0.03, 0.012), (KX + tx + 0.8, KY - 2.5, FZ + 0.91), "steel", rot=(0, 0, 0.6))
for ix in range(4):
    for iz in range(4 - ix % 2):
        S.box("props", (0.85, 0.6, 0.34), (KX + 8.6 - ix * 0.95, KY - 5.4, FZ + 0.18 + iz * 0.35), "wood_pale" if (ix + iz) % 3 else "ochre", r=0.03)
for i in range(8):
    x = KX - 6.5 + i * 0.75
    S.tube("props", [(x, KY - 4.6, KH - 0.1), (x, KY - 4.6, 3.1), (x + 0.07, KY - 4.6, 3.0), (x + 0.12, KY - 4.6, 3.1)], 0.015, "steel_dark", 5)
S.tube("props", [(KX - 7.0, KY - 4.6, KH - 0.15), (KX - 0.5, KY - 4.6, KH - 0.15)], 0.05, "steel_dark", 8)
# the foreman's corner
S.table(KX - 8.0, KY + 4.9, FZ, 1.6, 0.8)
S.chair(KX - 8.0, KY + 4.1, FZ, rot=math.pi)
S.paper(KX - 8.3, KY + 4.9, FZ + 0.76, rot=0.15)
S.book(KX - 7.55, KY + 4.95, FZ + 0.76, rot=-0.2, mat="cloth_green")
S.shelf(KX - 5.9, KY + 5.85, FZ, w=1.5)
for i in range(3):
    S.barrel(KX + 3.0 + i * 0.7, KY + 5.4, FZ, mat=["teal", "blue", "rust"][i])
for x in (-6.0, 0.0, 6.0):
    S.hanging_lamp(KX + x, KY - 0.6, KH + 0.02, drop=1.2)
S.lamp(KX - 6.0, KY - 0.6, 3.6, 45)
S.lamp(KX + 1.0, KY - 0.6, 3.6, 45)
S.lamp(KX + 7.0, KY - 2.0, 3.0, 30)


# ------------------------------------------------------------------ the snow tunnel to house C
def tunnel(x, y0, y1, seed=1.0):
    """An arched passage cut through a deep drift: walkable while the zone is frozen."""
    n = 20
    inner = [(0.95 * math.cos(math.pi * i / n), 2.3 * math.sin(math.pi * i / n) ** 0.7) for i in range(n + 1)]
    outer = [(3.5 * math.cos(math.pi * i / n), 3.0 * math.sin(math.pi * i / n) ** 1.1) for i in range(n + 1)]
    steps = 16
    bm = bmesh.new()
    rings = []
    for k in range(steps + 1):
        t = k / steps
        y = y0 + (y1 - y0) * t
        fade = 0.86 + 0.14 * math.sin(math.pi * t)
        ring = []
        for i, (u, v) in enumerate(outer):
            lump = 1 + 0.2 * snoise((u * 0.6, y * 0.7, v * 0.6), seed) + 0.07 * snoise((u * 1.9, y * 2.1, v * 1.9), seed + 9)
            ring.append(bm.verts.new((x + u * lump * fade, y, v * lump * (fade if v > 0.1 else 1) - (0.1 if i in (0, n) else 0))))
        for i, (u, v) in enumerate(reversed(inner)):
            lump = 1 + 0.05 * snoise((u * 2.0, y * 2.0, v * 2.0), seed + 2)
            ring.append(bm.verts.new((x + u * lump, y, v * lump - (0.1 if i in (0, n) else 0))))
        rings.append(ring)
    m = len(rings[0])
    for a, b in zip(rings, rings[1:]):
        for i in range(m - 1):
            if i == n:  # the gap between the outer and inner arches at floor level
                bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
                continue
            bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
        bm.faces.new((a[m - 1], a[0], b[0], b[m - 1]))
    for ring in (rings[0], rings[-1]):
        L = len(outer)
        for i in range(n):
            a_, b_ = ring[i], ring[i + 1]
            c_, d_ = ring[L + (n - (i + 1))], ring[L + (n - i)]
            bm.faces.new((a_, b_, c_, d_))
    S.mesh("drift", bm, "snow", smooth=True, sharp=60, name="tunnel")


tunnel(cx_, cy_ - 3.05 - 6.0, cy_ - 3.05, seed=61)
S.ico("lights", 0.09, (cx_ + 0.74, cy_ - 6.4, 1.5), "amber", sub=2)
S.tube("props", [(cx_ + 0.82, cy_ - 6.4, 0.0), (cx_ + 0.76, cy_ - 6.4, 1.42)], 0.025, "wood_dark", 6)
S.lamp(cx_, cy_ - 6.0, 1.8, 8)

# ------------------------------------------------------------------ drifts banked to the eaves
for i, (x, y, rx, ry, h) in enumerate((
    (ax - 0.5, ay + 4.2, 4.6, 1.8, 2.7), (ax - 4.8, ay + 0.5, 1.7, 3.6, 2.0), (bx_ + 0.5, by_ - 4.3, 5.0, 1.8, 2.8),
    (bx_ + 5.2, by_ - 0.5, 1.6, 3.4, 1.8), (cx_ + 4.6, cy_ + 0.8, 1.8, 3.6, 2.2), (cx_, cy_ + 4.2, 4.4, 1.7, 2.6),
    (dx_ - 4.3, dy_ + 0.4, 1.6, 3.6, 2.4), (dx_, dy_ - 4.0, 4.0, 1.7, 2.5), (KX + 2.0, kn + 2.0, 10.0, 2.4, 2.9),
    (ke + 1.8, KY - 1.0, 2.2, 6.0, 2.2), (-19.0, 3.4, 3.4, 1.6, 0.9), (5.0, -6.0, 3.0, 2.0, 0.8), (-38.0, 2.0, 3.6, 2.6, 1.3))):
    S.drift(x, y, rx, ry, h, seed=60 + i, avoid=ROOMS)

# ------------------------------------------------------------------ the street
for i, (x, y) in enumerate(((-34.0, 1.5), (-19.0, -3.6), (-7.0, 3.4), (8.0, -3.8))):
    S.lathe("ext", [(0, 0), (0.2, 0), (0.09, 0.2), (0.07, 3.6), (0, 3.62)], "black", (x, y, 0), 12)
    S.tube("ext", [(x, y, 3.55), (x + 0.45, y, 3.8), (x + 0.75, y, 3.6)], 0.035, "black", 8)
    S.lathe("ext", [(0.02, 0.12), (0.22, 0.0), (0.2, -0.02), (0.02, 0.06)], "steel_dark", (x + 0.75, y, 3.45), 14)
    if i % 2 == 0:
        S.ico("lights", 0.1, (x + 0.75, y, 3.38), "amber", sub=2)


def drying_rack(x, y, yaw):
    c, s = math.cos(yaw), math.sin(yaw)

    def p(u, z):
        return (x + u * c, y + u * s, z)

    for u in (-1.8, 0, 1.8):
        S.tube("ext", [p(u, 0), p(u, 2.0)], 0.055, "wood_dark", 8)
    for z in (1.95, 1.35):
        S.tube("ext", [p(-1.95, z), p(1.95, z)], 0.035, "wood", 8)
        for i in range(12):
            u = -1.65 + i * 0.3
            S.ico("ext", 0.08, p(u, z - 0.22), "steel_light", scale=(0.45, 0.9, 2.3), sub=1, rot=(0, 0, yaw))
    S.col_wall((x - 1.9 * c, y - 1.9 * s, 0), (x + 1.9 * c, y + 1.9 * s, 0), 2.0)


drying_rack(-19.0, -14.0, 0.2)
drying_rack(4.0, -13.0, -0.15)
drying_rack(-16.0, 16.0, 1.45)
for x, y, yaw, m in ((-6.0, -18.0, 0.5, "teal"), (-38.0, 12.0, 1.9, "red")):  # dinghies turned over
    S.lathe("ext", [(0, -2.0), (0.5, -1.6), (0.82, -0.6), (0.85, 0.5), (0.6, 1.5), (0, 2.0)], m, (x, y, 0.02), 18, rot=(math.pi / 2, 0, yaw), scale=(1, 0.75, 1))
    S.snow_cap(S.groups["ext"][-1], 0.16, seed=x, min_up=0.7, cell=0.4)
    S.box("col", (1.6, 3.6, 0.65), (x, y, 0.3), "col", rot=(0, 0, yaw))
# a stone well and a handcart
S.lathe("ext", [(0.75, 0), (1.0, 0), (1.0, 0.8), (1.08, 0.85), (1.08, 0.98), (0.7, 0.98), (0.7, 0)], "stone", (-19.5, 5.0, 0), 24)
S.lathe("snow", [(0.7, 0.98), (0.92, 1.12), (1.04, 0.99)], "snow", (-19.5, 5.0, 0), 24)
for u in (-0.9, 0.9):
    S.tube("ext", [(-19.5 + u, 5.0, 0.9), (-19.5 + u, 5.0, 2.2)], 0.06, "wood_dark", 8)
S.tube("ext", [(-20.5, 5.0, 2.15), (-18.5, 5.0, 2.15)], 0.05, "wood_dark", 8)
S.col_wall((-20.5, 5.0, 0), (-18.5, 5.0, 0), 1.6)
S.vbox("ext", (1.5, 0.9, 0.35), (10.5, 5.0, 0.45), "wood", r=0.04, rot=(0, 0, 0.3))
for s_ in (-0.55, 0.55):
    S.lathe("ext", [(0.36, -0.04), (0.45, 0), (0.36, 0.04)], "wood_dark", (10.5 - s_ * 0.29, 5.0 + s_ * 0.95, 0.45), 22, rot=(math.pi / 2, 0, 0.3))
for i, (x, y) in enumerate(((11.8, 7.0), (12.5, 6.6), (12.2, 7.6), (-20.5, -7.5))):
    S.barrel(x, y, -0.03, mat=["rust", "blue", "ochre", "teal"][i], group="ext")

S.finish(
    "fs_saltfall.glb",
    {"ext": (2048, "frost"), "int": (2048, "frost_in"), "props": (2048, "frost_in")},
    preview=(
        ("salt_hero.png", (-58, -40, 24), (-2, 2, 1), 30),
        ("salt_street.png", (-37, -0.5, 2.6), (0, 1.0, 2.2), 22),
        ("salt_tunnel.png", (-2.2, -0.5, 1.9), (-2.0, 10.0, 1.3), 24),
        ("salt_house.png", (-29.0, 9.4, 1.9), (-23.5, 12.5, 0.9), 15),
        ("salt_cannery.png", (14.6, -2.0, 3.0), (28, 0.5, 1.2), 16),
    ),
    ground=80,
)
