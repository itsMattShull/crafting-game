"""Frost Spine arrival: the old landing deck, the Mast Station hut (two rooms), the mast that still answers, the
heater crate's lamp and a boat hauled up for the winter that never ended. Origin = deck centre (the Ark sits on it).

    FS_FAST=1 python fs_mast.py --shots      # layout check
    python fs_mast.py                        # full bake (public/models/landmarks via fs_pack.sh)
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fs_common import *  # noqa: F403

S = Site("fs_mast", seed=4)
TAU = math.tau

# ------------------------------------------------------------------ landing deck: radius 10, top 0.6
R, H = 10.0, 0.6
S.lathe("ext", [(0, -0.4), (R + 0.35, -0.4), (R + 0.35, 0.12), (R + 0.02, 0.2), (R, H - 0.08), (R - 0.08, H), (0, H)],
        "concrete_dark", seg=64)
S.lathe("col", [(0, -0.3), (R - 0.05, -0.3), (R - 0.05, H - 0.005), (0, H - 0.005)], "col", seg=48)
# painted rings and the landing mark, worn steel plates between them
for r0, r1, m in ((8.6, 8.95, "ochre"), (4.6, 4.8, "cream"), (0.0, 0.7, "ochre")):
    S.lathe("ext", [(r0, H + 0.002), (r0, H + 0.012), (r1, H + 0.012), (r1, H + 0.002)], m, seg=64)
for i in range(16):
    a = TAU * i / 16
    S.box("ext", (3.7, 0.05, 0.012), (math.cos(a) * 6.7, math.sin(a) * 6.7, H + 0.004), "black", rot=(0, 0, a))
for i in range(4):
    a = TAU * i / 4 + TAU / 8
    S.box("ext", (2.2, 0.34, 0.014), (math.cos(a) * 2.4, math.sin(a) * 2.4, H + 0.006), "cream", rot=(0, 0, a))
# low edge lamps (the Ark must clear them) and tie-down cleats
for i in range(16):
    a = TAU * (i + 0.5) / 16
    x, y = math.cos(a) * (R - 0.35), math.sin(a) * (R - 0.35)
    S.lathe("ext", [(0, H), (0.14, H), (0.13, H + 0.05), (0.08, H + 0.08), (0, H + 0.08)], "steel_dark", (x, y, 0), 14)
    S.ico("lights", 0.07, (x, y, H + 0.085), "amber", scale=(1, 1, 0.6), sub=2)
    if i % 4 == 0:
        a2 = a + 0.14
        S.tube("ext", [(math.cos(a2) * 8.1, math.sin(a2) * 8.1, H), (math.cos(a2) * 8.1, math.sin(a2) * 8.1, H + 0.12),
                       (math.cos(a2 + 0.03) * 8.1, math.sin(a2 + 0.03) * 8.1, H + 0.12),
                       (math.cos(a2 + 0.03) * 8.1, math.sin(a2 + 0.03) * 8.1, H)], 0.035, "steel", 8)


def deck_ramp(deg, w=4.0, run=2.4):
    a = math.radians(deg)
    d = Vector((math.cos(a), math.sin(a), 0))
    t = Vector((-d.y, d.x, 0)) * (w / 2)
    top, foot = d * (R - 0.05), d * (R + run)
    bm = bmesh.new()
    pts = [top - t + Vector((0, 0, H)), foot - t, foot - t + Vector((0, 0, -0.3)), top - t + Vector((0, 0, -0.3))]
    pts2 = [p + t * 2 for p in pts]
    v0 = [bm.verts.new(p) for p in pts]
    v1 = [bm.verts.new(p) for p in pts2]
    bm.faces.new(v0)
    bm.faces.new(v1[::-1])
    for i in range(4):
        bm.faces.new((v0[i], v1[i], v1[(i + 1) % 4], v0[(i + 1) % 4]))
    S.mesh("ext", bm, "steel_dark", name="ramp")
    for i in range(1, 8):
        p = top.lerp(foot, i / 8)
        S.box("ext", (0.06, w - 0.3, 0.02), (p.x, p.y, H * (1 - i / 8) + 0.004), "steel_light", rot=(0, 0, a))


for deg in (38, 180, 270):
    deck_ramp(deg)
# drifts banked against the deck's north side
S.drift(-4.5, 11.4, 3.4, 1.5, 0.55, rot=0.35, seed=2)
S.drift(7.6, -9.2, 2.6, 1.3, 0.45, rot=0.8, seed=3)

# ------------------------------------------------------------------ Mast Station hut: two rooms, door to the deck
HX, HY = 19.0, 15.0
W, D, CEIL, FZ = 12.0, 8.0, 3.2, 0.15
body = S.shell(HX, HY, W, D, CEIL, "sage", "plaster", floor_z=FZ, t=0.3, r=0.5)
SOUTH, NORTH = HY - D / 2, HY + D / 2
WEST, EAST = HX - W / 2, HX + W / 2
S.doorway(body, "S", (HX - 2.6, SOUTH), w=1.3, h=2.3, floor_z=FZ, frame="steel_dark")
S.window(body, "S", (HX - 4.7, SOUTH), 1.0, 1.0, 1.05, frame="cream", shutters="red")
S.window(body, "S", (HX + 1.6, SOUTH), 1.5, 1.0, 1.05, frame="cream", mullions=2)
S.window(body, "S", (HX + 4.2, SOUTH), 1.0, 1.0, 1.05, frame="cream", shutters="red")
S.window(body, "W", (WEST, HY + 0.4), 1.8, 1.1, 1.0, frame="cream", mullions=2)
S.window(body, "E", (EAST, HY - 1.2), 1.0, 1.0, 1.05, frame="cream", shutters="red")
S.window(body, "N", (HX - 2.8, NORTH), 1.0, 0.8, 1.3, frame="cream")
S.window(body, "N", (HX + 3.0, NORTH), 1.0, 0.8, 1.3, frame="cream")
S.finish_shell(body, ["plaster"])
# corner posts and a board line so the walls read as painted timber over masonry
for x in (WEST + 0.14, EAST - 0.14):
    for y in (SOUTH + 0.14, NORTH - 0.14):
        S.cyl("ext", 0.2, CEIL + 0.25, (x, y, 0.1), "cream", 14, bevel=0.05)
for zz in (0.5, CEIL + 0.1):
    for face, at, ln in (("N", (HX, NORTH), W - 0.6), ("W", (WEST, HY), D - 0.6), ("E", (EAST, HY), D - 0.6),
                         ("S", (HX + 2.0, SOUTH), W - 4.6)):
        S.wall_box("ext", face, at, 0, 0.02, zz, (ln, 0.07, 0.16), "cream", r=0.02)
S.gable_roof(HX, HY, W, D, CEIL + 0.22, 1.75, "rust", over=0.55, axis="x", snow=0.2, gable_mat="sage")
for s in (-1, 1):  # round attic window in each gable
    x = HX + s * (W / 2 - 0.01)
    S.lathe("ext", [(0.3, 0), (0.4, 0.03), (0.3, 0.09)], "cream", (x, HY, CEIL + 0.8), 24, rot=(0, s * math.pi / 2, 0))
    S.lathe("ext", [(0, 0.02), (0.31, 0.02)], "black", (x, HY, CEIL + 0.8), 24, rot=(0, s * math.pi / 2, 0))
    S.box("ext", (0.04, 0.6, 0.05), (x + s * 0.05, HY, CEIL + 0.8), "cream")
    S.box("ext", (0.04, 0.05, 0.6), (x + s * 0.05, HY, CEIL + 0.8), "cream")
S.icicles((WEST - 0.4, SOUTH - 0.52, CEIL + 0.02), (EAST + 0.4, SOUTH - 0.52, CEIL + 0.02), 46, 0.45, seed=11)
# porch canopy over the door
S.box("ext", (2.3, 1.1, 0.1), (HX - 2.6, SOUTH - 0.55, 2.78), "rust", r=0.035, rot=(math.radians(7), 0, 0))
S.snow_cap(S.groups["ext"][-1], 0.14, seed=4)
for s in (-1, 1):
    S.tube("ext", [(HX - 2.6 + s * 1.0, SOUTH - 1.0, 2.68), (HX - 2.6 + s * 1.0, SOUTH, 2.2)], 0.035, "steel_dark", 6)
S.wall_lamp("S", (HX - 1.55, SOUTH), 2.05, group="ext")
# station sign by the door
S.wall_box("ext", "S", (HX - 0.55, SOUTH), 0, 0.05, 1.85, (0.9, 0.08, 0.6), "ochre", r=0.03)
for i in range(3):
    S.wall_box("ext", "S", (HX - 0.55, SOUTH), -0.06 * i, 0.095, 2.0 - i * 0.16, (0.62 - 0.1 * i, 0.012, 0.055), "black")
# stovepipe through the roof
S.cyl("ext", 0.16, 2.0, (HX + 4.1, HY + 1.4, CEIL + 0.9), "black", 14)
S.lathe("ext", [(0.0, 0.14), (0.3, 0.0), (0.26, -0.03), (0.0, 0.08)], "steel_dark", (HX + 4.1, HY + 1.4, CEIL + 3.0), 18)

# partition between the radio room (west) and the bunk room (east)
PX = HX + 0.6
part = S.box(None, (0.16, D - 0.62, CEIL - FZ), (PX, HY, FZ + (CEIL - FZ) / 2), "plaster")
S.cut(part, S.box(None, (0.6, 1.25, 2.25), (PX, HY - 1.4, FZ + 1.12), "wood_dark", r=0.08))
S.add("int", part)
for s in (-1, 1):
    S.box("int", (0.2, 0.09, 2.3), (PX, HY - 1.4 + s * 0.67, FZ + 1.15), "wood_dark", r=0.02)
S.box("int", (0.2, 1.43, 0.11), (PX, HY - 1.4, FZ + 2.31), "wood_dark", r=0.02)
# ceiling beams and floorboards
for i in range(5):
    S.box("int", (0.16, D - 0.6, 0.2), (WEST + 1.4 + i * 2.3, HY, CEIL - 0.1), "wood_dark", r=0.03)
for i in range(1, 19):
    S.box("int", (W - 0.62, 0.012, 0.006), (HX, SOUTH + 0.3 + i * 0.39, FZ + 0.009), "black")

# ---- radio room: the console that answers, a chart wall, Warden 1's desk
rx, ry = WEST + 0.75, HY + 1.0
S.box("props", (0.8, 2.6, 0.82), (rx, ry, FZ + 0.41), "steel_dark", r=0.06)
S.box("props", (0.86, 2.68, 0.06), (rx, ry, FZ + 0.85), "wood", r=0.02)
for i, (dy, ww, hh) in enumerate(((-0.85, 0.7, 0.55), (0.0, 0.8, 0.68), (0.88, 0.66, 0.5))):
    cz = FZ + 0.9 + hh / 2
    S.box("props", (0.45, ww, hh), (rx - 0.12, ry + dy, cz), "sage", r=0.05)
    for j in range(3):
        S.lathe("props", [(0, 0), (0.075, 0), (0.068, 0.03), (0, 0.034)], "black",
                (rx + 0.11, ry + dy - ww * 0.27 + j * ww * 0.27, cz + hh * 0.2), 14, rot=(0, math.pi / 2, 0))
        S.box("props", (0.012, 0.012, 0.075), (rx + 0.15, ry + dy - ww * 0.27 + j * ww * 0.27, cz + hh * 0.22), "cream",
              rot=(0.5 * (j - 1), 0, 0))
    for j in range(5):
        S.cyl("props", 0.022, 0.035, (rx + 0.11, ry + dy - ww * 0.32 + j * ww * 0.16, cz - hh * 0.22), "brass", 10,
              rot=(0, math.pi / 2, 0))
    S.ico("lights", 0.022, (rx + 0.115, ry + dy + ww * 0.38, cz + hh * 0.36), "green" if i != 1 else "amber", sub=1)
S.tube("props", [(rx - 0.2, ry, FZ + 1.6), (rx - 0.28, ry + 0.3, FZ + 2.3), (rx - 0.3, ry + 0.4, CEIL - 0.05)], 0.02, "black")
# microphone and headset on the desk edge
S.cyl("props", 0.07, 0.025, (rx + 0.25, ry - 0.2, FZ + 0.88), "black", 14)
S.tube("props", [(rx + 0.25, ry - 0.2, FZ + 0.9), (rx + 0.25, ry - 0.2, FZ + 1.08), (rx + 0.3, ry - 0.2, FZ + 1.14)], 0.012, "steel_light")
S.ico("props", 0.038, (rx + 0.31, ry - 0.2, FZ + 1.15), "black", sub=2)
S.tube("props", [(rx + 0.22, ry + 0.45, FZ + 0.9), (rx + 0.17, ry + 0.5, FZ + 1.0), (rx + 0.22, ry + 0.6, FZ + 1.02), (rx + 0.3, ry + 0.64, FZ + 0.9)], 0.014, "black")
for dy in (0.45, 0.64):
    S.ico("props", 0.055, (rx + 0.24, ry + dy, FZ + 0.92), "black", scale=(1, 0.6, 1), sub=2)
S.chair(rx + 0.85, ry - 0.1, FZ, rot=-math.pi / 2)
# chart of the coast pinned to the north wall
S.box("props", (1.6, 0.03, 1.0), (WEST + 1.9, NORTH - 0.33, FZ + 2.05), "paper")
for i, (dx, dz, ln, a) in enumerate(((-0.4, 0.2, 0.7, 0.3), (0.0, 0.0, 0.6, -0.7), (0.35, -0.2, 0.5, 0.15), (-0.2, -0.3, 0.9, 0.05), (0.4, 0.25, 0.4, -1.1))):
    S.box("props", (ln, 0.006, 0.014), (WEST + 1.9 + dx, NORTH - 0.35, FZ + 2.05 + dz), "blue" if i % 2 else "black", rot=(0, a, 0))
for dx, dz in ((-0.7, 0.42), (0.7, 0.42), (-0.7, -0.42), (0.7, -0.42), (0.2, 0.1)):
    S.ico("props", 0.022, (WEST + 1.9 + dx, NORTH - 0.355, FZ + 2.05 + dz), "red", sub=1)
# Warden 1's desk under the chart: the log lies open here
S.table(WEST + 2.6, NORTH - 0.82, FZ, 1.6, 0.8)
S.chair(WEST + 2.6, NORTH - 1.55, FZ, rot=math.pi, seat="cloth_red")
S.book(WEST + 2.5, NORTH - 0.82, FZ + 0.76, rot=0.15, mat="ochre")
S.paper(WEST + 2.95, NORTH - 0.88, FZ + 0.76, rot=-0.3)
S.mug(WEST + 2.05, NORTH - 0.75, FZ + 0.76)
S.lathe("props", [(0, 0), (0.09, 0), (0.08, 0.02), (0.02, 0.04), (0, 0.04)], "brass", (WEST + 3.15, NORTH - 0.6, FZ + 0.76), 14)
S.ico("lights", 0.05, (WEST + 3.15, NORTH - 0.6, FZ + 0.88), "amber", scale=(1, 1, 1.4), sub=2)
S.lathe("props", [(0.055, 0), (0.065, 0.02), (0.05, 0.11), (0.035, 0.13), (0, 0.14)], "steel_dark", (WEST + 3.15, NORTH - 0.6, FZ + 0.93), 14)
S.shelf(PX - 0.32, HY + 2.3, FZ, w=1.6, rot=-math.pi / 2)
S.barrel(PX - 0.5, SOUTH + 0.75, FZ, r=0.26, h=0.72, mat="teal")
S.crate(PX - 0.55, SOUTH + 1.45, FZ, 0.48, rot=0.2)
# coats on pegs beside the door
S.box("props", (1.0, 0.06, 0.08), (HX - 0.5, SOUTH + 0.34, FZ + 1.85), "wood", r=0.02)
for i, m in enumerate(("orange", "cloth_blue", "cloth_green")):
    x = HX - 0.85 + i * 0.36
    S.lathe("props", [(0.05, 0.0), (0.16, -0.14), (0.2, -0.72), (0.0, -0.75)], m, (x, SOUTH + 0.46, FZ + 1.84), 12, scale=(1, 0.55, 1))
    S.ico("props", 0.11, (x, SOUTH + 0.43, FZ + 1.82), m, scale=(1, 0.7, 1.1), sub=2)
S.hanging_lamp(HX - 2.6, HY + 0.3, CEIL - 0.02)
# woven rug
S.box("props", (2.6, 1.7, 0.012), (HX - 2.7, HY - 0.6, FZ + 0.014), "cloth_red", r=0.005)
S.box("props", (2.2, 1.3, 0.006), (HX - 2.7, HY - 0.6, FZ + 0.022), "canvas", r=0.002)
S.box("props", (1.8, 0.9, 0.006), (HX - 2.7, HY - 0.6, FZ + 0.027), "cloth_red", r=0.002)

# ---- bunk room: two beds, the dead stove, stores
S.bunk(EAST - 0.82, NORTH - 1.4, FZ, double=True, blanket="cloth_blue")
S.bunk(EAST - 2.0, NORTH - 1.4, FZ, blanket="cloth_red")
S.stove_cold(PX + 0.75, NORTH - 0.85, FZ, CEIL - 0.05)
S.shelf(HX + 3.0, SOUTH + 0.55, FZ, w=1.6, rot=math.pi, levels=3, h=1.0)
S.table(HX + 3.4, HY - 0.9, FZ, 1.3, 0.9)
S.chair(HX + 2.55, HY - 0.9, FZ, rot=math.pi / 2)
S.chair(HX + 4.3, HY - 0.95, FZ, rot=-math.pi / 2 - 0.25)
S.mug(HX + 3.1, HY - 0.75, FZ + 0.76, "ochre")
S.mug(HX + 3.75, HY - 1.1, FZ + 0.76, "cream")
S.lathe("props", [(0, 0), (0.1, 0), (0.12, 0.05), (0.11, 0.17), (0.04, 0.19), (0.035, 0.21), (0, 0.21)], "steel_light", (HX + 3.4, HY - 0.8, FZ + 0.76), 16)
S.tube("props", [(HX + 3.49, HY - 0.8, FZ + 0.84), (HX + 3.62, HY - 0.8, FZ + 0.93)], 0.018, "steel_light")
S.crate(EAST - 0.75, SOUTH + 0.8, FZ, 0.62, rot=0.1)
S.crate(EAST - 0.68, SOUTH + 0.82, FZ + 0.53, 0.45, rot=-0.3, mat="sage")
S.barrel(EAST - 1.55, SOUTH + 0.65, FZ, r=0.24, h=0.68, mat="red")
S.hanging_lamp(HX + 3.3, HY, CEIL - 0.02)

S.lamp(HX - 2.6, HY + 0.3, 2.5, 34)
S.lamp(HX + 3.3, HY, 2.5, 30)

# ------------------------------------------------------------------ the answering mast
MX, MY, MH = 1.0, 26.0, 24.0
S.vbox("ext", (3.6, 3.6, 0.35), (MX, MY, -0.1), "concrete", r=0.08)
S.snow_cap(S.groups["ext"][-1], 0.1, seed=8)


def leg(i, z):
    a = TAU * i / 3 + 0.5
    r = 1.15 * (1 - z / MH) + 0.22 * (z / MH)
    return Vector((MX + math.cos(a) * r, MY + math.sin(a) * r, z + 0.2))


levels = [i * 2.4 for i in range(11)]
for i in range(3):
    S.tube("ext", [leg(i, z) for z in levels], 0.075, "red", 8, taper=0.7)
    for n, (z0, z1) in enumerate(zip(levels, levels[1:])):
        m = "cream" if n % 2 else "red"
        S.tube("ext", [leg(i, z1), leg((i + 1) % 3, z1)], 0.032, m, 5)
        S.tube("ext", [leg(i, z0), leg((i + 1) % 3, z1)], 0.022, m, 5)
S.col_quad([(MX - 1.1, MY - 1.1, 2.6), (MX + 1.1, MY - 1.1, 2.6), (MX + 1.1, MY + 1.1, 2.6), (MX - 1.1, MY + 1.1, 2.6)], thick=2.6)
top = levels[-1] + 0.2
S.lathe("ext", [(0, 0), (0.55, 0.0), (0.6, 0.1), (0, 0.12)], "steel_dark", (MX, MY, top), 18)
S.lathe("ext", [(0.0, 0.1), (0.16, 0.12), (0.13, 0.42), (0.0, 0.45)], "steel_dark", (MX, MY, top), 14)
S.ico("lights", 0.3, (MX, MY, top + 0.68), "amber", sub=3)
for a in (0, TAU / 3, 2 * TAU / 3):
    S.tube("ext", [(MX + math.cos(a) * 0.36, MY + math.sin(a) * 0.36, top + 0.1), (MX + math.cos(a) * 0.34, MY + math.sin(a) * 0.34, top + 1.02), (MX, MY, top + 1.14)], 0.02, "steel_dark", 5)
S.tube("ext", [(MX, MY, top + 1.12), (MX, MY, top + 3.2)], 0.03, "steel_light", 6, taper=0.4)
# dishes and whip aerials, one dish turned to the sky the Ark came from
for z, a, r in ((17.0, -2.2, 0.85), (20.5, -0.7, 0.55), (13.5, 2.4, 0.4)):
    at = Vector((MX + math.cos(a) * 0.85, MY + math.sin(a) * 0.85, z))
    S.lathe("ext", [(0, 0), (r * 0.5, r * 0.07), (r * 0.85, r * 0.19), (r, r * 0.3), (r * 0.96, r * 0.31), (r * 0.5, r * 0.11), (0, r * 0.05)],
            "cream", tuple(at), 22, rot=(math.radians(78), 0, a + math.pi / 2))
    S.tube("ext", [tuple(at), (at.x + math.cos(a) * r * 0.55, at.y + math.sin(a) * r * 0.55, z + r * 0.15)], 0.02, "steel_dark", 5)
    S.tube("ext", [(MX, MY, z), tuple(at)], 0.05, "steel_dark", 6)
for z, a in ((22.5, 0.4), (21.6, 3.3), (10.5, 1.0)):
    at = (MX + math.cos(a) * 0.95, MY + math.sin(a) * 0.95, z)
    S.tube("ext", [(MX, MY, z), at, (at[0], at[1], z + 1.9)], 0.018, "steel_light", 5)
# guy wires to three buried anchors
for i in range(3):
    a = TAU * i / 3 + 0.5
    end = (MX + math.cos(a) * 8.5, MY + math.sin(a) * 8.5, 0.15)
    S.tube("ext", [tuple(leg(i, 16.8)), end], 0.014, "steel", 4)
    S.vbox("ext", (0.55, 0.55, 0.3), (end[0], end[1], -0.05), "concrete_dark", r=0.06)
# the responder cabinet at the foot, still powered
S.vbox("ext", (1.1, 0.7, 1.5), (MX + 2.6, MY - 0.6, 0), "teal", r=0.12)
S.snow_cap(S.groups["ext"][-1], 0.12, seed=9)
for i in range(4):
    S.box("ext", (0.5, 0.03, 0.04), (MX + 2.6, MY - 0.965, 0.35 + i * 0.1), "black")
S.box("ext", (0.6, 0.04, 0.4), (MX + 2.6, MY - 0.955, 1.02), "black", r=0.015)
S.box("lights", (0.48, 0.015, 0.05), (MX + 2.6, MY - 0.985, 1.12), "cyan")
for i in range(3):
    S.ico("lights", 0.028, (MX + 2.42 + i * 0.18, MY - 0.985, 0.93), "green", sub=1)
S.tube("ext", [(MX + 2.05, MY - 0.6, 0.4), (MX + 1.4, MY - 0.4, 0.05), (MX + 0.9, MY - 0.2, 0.4)], 0.035, "black", 8)

# ------------------------------------------------------------------ the heater crate's lamp
# The game stands the crate on the deck at map (8.2, -0.9 south), so the lamp bends over that spot
CLX, CLY = 9.0, -2.7
S.lathe("ext", [(0, 0), (0.2, 0), (0.18, 0.1), (0.07, 0.16), (0.05, 2.3), (0, 2.32)], "steel_dark", (CLX, CLY, H), 14)
S.tube("ext", [(CLX, CLY, H + 2.22), (CLX - 0.25, CLY + 0.45, H + 2.42), (CLX - 0.55, CLY + 1.1, H + 2.24)], 0.032, "steel_dark", 8)
S.lathe("ext", [(0.02, 0.12), (0.22, 0.0), (0.2, -0.02), (0.02, 0.07)], "steel_dark", (CLX - 0.55, CLY + 1.1, H + 2.12), 18)
S.ico("lights", 0.11, (CLX - 0.55, CLY + 1.1, H + 2.04), "amber", scale=(1, 1, 1.2), sub=2)
S.box("col", (0.16, 0.16, 1.6), (CLX, CLY, H + 0.8), "col")
for i in range(5):  # the boards the crate stands on
    S.box("ext", (0.25, 1.3, 0.02), (8.2 - 0.56 + i * 0.28, -0.9, H + 0.008), "wood", r=0.006)

# ------------------------------------------------------------------ a boat hauled up, keel to the sky
bx_, by_ = 31.5, 3.0


def hull():
    bm = bmesh.new()
    L, Wd, Ht = 12.0, 3.6, 1.7
    n, m = 28, 16
    rows = []
    for i in range(n + 1):
        t = i / n
        y = (t - 0.5) * L
        wid = Wd / 2 * (math.sin(math.pi * min(0.97, max(0.03, t * 0.92 + 0.04))) ** 0.55) * (1.0 if t < 0.86 else 1 - ((t - 0.86) / 0.14) ** 2 * 0.85)
        ht = Ht * (0.8 + 0.2 * math.sin(math.pi * t))
        row = []
        for j in range(m + 1):
            a = math.pi * j / m
            cx = math.cos(a)
            cz = math.sin(a)
            x = wid * math.copysign(abs(cx) ** 0.7, cx)
            z = ht * cz ** 0.85
            row.append(bm.verts.new((bx_ + x, by_ + y, z - 0.12)))
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for j in range(m):
            bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
    bm.faces.new(rows[0])
    bm.faces.new(rows[-1][::-1])
    return S.mesh("ext", bm, "red", smooth=True, sharp=55, name="hull")


h = hull()
S.snow_cap(h, 0.2, seed=12, min_up=0.8)
S.tube("ext", [(bx_, by_ + t * 12.0 - 6.0, (1.7 * (0.8 + 0.2 * math.sin(math.pi * t))) - 0.08) for t in [0.06 + i * 0.055 for i in range(17)]], 0.09, "wood_dark", 8)
for s in (-1, 1):
    for zz, ins in ((0.45, 0.02), (0.95, 0.12)):
        pts = []
        for i in range(13):
            t = 0.08 + i * 0.066
            wid = 1.8 * (math.sin(math.pi * min(0.97, t * 0.92 + 0.04)) ** 0.55)
            ht = 1.7 * (0.8 + 0.2 * math.sin(math.pi * t))
            a = math.asin(min(1.0, ((zz + 0.12) / ht) ** (1 / 0.85)))
            pts.append((bx_ + s * (wid * abs(math.cos(a)) ** 0.7 + 0.015), by_ + (t - 0.5) * 12.0, zz))
        S.tube("ext", pts, 0.035, "cream", 6)
S.col_quad([(bx_ - 1.5, by_ - 4.8, 1.5), (bx_ + 1.5, by_ - 4.8, 1.5), (bx_ + 1.5, by_ + 4.8, 1.5), (bx_ - 1.5, by_ + 4.8, 1.5)], thick=1.8)
S.drift(bx_ + 2.0, by_ + 0.5, 1.4, 5.0, 0.7, seed=6)

# ------------------------------------------------------------------ yard: rope line, sled, fuel drums, drifts
path = [(8.6, 6.8), (11.2, 9.0), (13.8, 10.0), (15.6, 10.4)]
posts = [(9.8, 9.2), (12.4, 10.2), (14.9, 10.6)]
for p in posts:
    S.cyl("ext", 0.06, 1.0, (p[0], p[1], -0.05), "wood_dark", 10, bevel=0.015)
    S.ico("ext", 0.085, (p[0], p[1], 0.98), "orange", sub=2)
for a, b in zip(posts, posts[1:]):
    mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0.68)
    S.tube("ext", [(a[0], a[1], 0.88), ((a[0] + mid[0]) / 2, (a[1] + mid[1]) / 2, 0.75), mid, ((mid[0] + b[0]) / 2, (mid[1] + b[1]) / 2, 0.75), (b[0], b[1], 0.88)], 0.016, "canvas", 5)
for i, (x, y, m) in enumerate(((26.0, 19.0, "rust"), (26.7, 18.4, "teal"), (26.3, 17.7, "rust"))):
    S.barrel(x, y, -0.04, r=0.32, h=0.95, mat=m, group="ext")
S.barrel(27.4, 17.2, -0.06, r=0.32, h=0.95, mat="ochre", group="ext", lying=True, rot=0.7)
# sled with a lashed load
sx_, sy_ = 12.0, 17.5
for s in (-0.38, 0.38):
    S.tube("ext", [(sx_ - 1.1, sy_ + s, 0.06), (sx_ + 0.8, sy_ + s, 0.06), (sx_ + 1.15, sy_ + s, 0.2), (sx_ + 1.25, sy_ + s, 0.45)], 0.035, "wood", 8)
for i in range(5):
    S.box("ext", (0.12, 0.86, 0.04), (sx_ - 0.9 + i * 0.4, sy_, 0.22), "wood_pale", r=0.012)
S.crate(sx_ - 0.5, sy_, 0.24, 0.55, group="ext")
S.ico("ext", 0.34, (sx_ + 0.3, sy_, 0.45), "canvas", scale=(1.3, 1, 0.75), sub=2, rough=0.1)
for dx in (-0.7, 0.1, 0.55):
    S.tube("ext", [(sx_ + dx, sy_ - 0.42, 0.24), (sx_ + dx, sy_ - 0.2, 0.72), (sx_ + dx, sy_ + 0.2, 0.72), (sx_ + dx, sy_ + 0.42, 0.24)], 0.012, "black", 5)
S.drift(HX - 1.0, NORTH + 1.1, 5.6, 1.6, 1.15, seed=7)
S.drift(HX + 5.5, NORTH + 0.4, 2.0, 2.2, 0.9, rot=0.5, seed=8)
S.drift(EAST + 0.8, HY + 0.6, 1.1, 2.6, 0.8, seed=9)
S.drift(HX + 3.4, SOUTH - 0.55, 2.4, 0.8, 0.45, seed=10)
S.drift(MX - 1.4, MY + 1.8, 2.6, 1.6, 0.6, rot=-0.5, seed=13)
S.drift(sx_ - 1.6, sy_ + 0.5, 1.2, 0.9, 0.35, seed=14)

# ------------------------------------------------------------------ bake, export, look
S.finish(
    "fs_mast.glb",
    {"ext": (2048, "frost"), "int": (1024, "frost_in"), "props": (1024, "frost_in")},
    preview=(
        ("mast_hero.png", (-30, -34, 17), (8, 8, 4), 30),
        ("mast_hut.png", (6, -3, 4.5), (19, 14, 1.8), 30),
        ("mast_radio.png", (18.4, 12.0, 2.3), (13.5, 17.5, 1.0), 16),
        ("mast_bunk.png", (20.4, 12.0, 2.4), (24.5, 17.5, 0.8), 16),
    ),
    ground=70,
)
