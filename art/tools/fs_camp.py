"""The Glacier Camp: three research domes sunk at a tilt into the ice, and the ice-cave lab behind them.
Origin = the middle of the camp, map (-80, 620).

    FS_FAST=1 python fs_camp.py --shots
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fs_common import *  # noqa: F403

S = Site("fs_camp", seed=44)
TAU = math.tau
FZ = 0.12


def quarter(R, n=14):
    return [(R * math.cos(math.pi / 2 * i / n), R * math.sin(math.pi / 2 * i / n)) for i in range(n + 1)]


def dome(cx, cy, R, paint, band, face, tilt=(0.0, 0.0), windows=(), furnish=None):
    """A dome with an arched door facing `face` (radians, 0 = +x). `windows` are bearings for portholes."""
    mark = {g: len(v) for g, v in S.groups.items()}
    Ri = R - 0.2
    body = S.lathe(None, [(0, 0)] + quarter(R), paint, (0, 0, 0), 40)
    S.cut(body, S.lathe(None, [(0, -0.6), (Ri, -0.6)] + quarter(Ri), "plaster", (0, 0, 0), 40))
    c, s = math.cos(face), math.sin(face)

    def at(u, v, z):  # u = out along the door bearing, v = sideways
        return (u * c - v * s, u * s + v * c, z)

    # the door: an arch cut square to the bearing
    arch = [(-0.65, -0.3), (0.65, -0.3)] + [(0.65 * math.cos(a), 1.65 + 0.65 * math.sin(a)) for a in [math.pi * i / 12 for i in range(13)]]
    S.cut(body, S.prism(None, arch, 2.4, "steel_dark", at(R - 0.6, 0, 0), rot=(0, 0, face - math.pi / 2)))
    for b in windows:
        p = (math.cos(b) * R * 0.92, math.sin(b) * R * 0.92, 1.35)
        S.cut(body, S.lathe(None, [(0, -0.9), (0.42, -0.9), (0.42, 0.9), (0, 0.9)], "steel_dark", p, 20, rot=(0, math.pi / 2, b)))
        zr = math.sqrt(max(0.01, R * R - p[2] ** 2))
        q = (math.cos(b) * (zr - 0.05), math.sin(b) * (zr - 0.05), p[2])
        S.lathe("ext", [(0.42, -0.14), (0.52, -0.1), (0.52, 0.06), (0.42, 0.08)], "steel_dark", q, 24, rot=(0, math.pi / 2, b))
        S.lathe("glass", [(0, -0.01), (0.43, -0.01), (0.43, 0.01), (0, 0.01)], "glass", (q[0] * 0.985, q[1] * 0.985, q[2]), 24, rot=(0, math.pi / 2, b))
    S.add("ext", body)
    S.split(body, ["plaster"], "int")
    # porch frame round the door
    front = math.sqrt(R * R - 0.65 ** 2)
    pts = [at(front - 0.05, -0.76, 0.0)] + [at(math.sqrt(max(0.04, R * R - (1.65 + 0.76 * math.sin(a)) ** 2 - (0.76 * math.cos(a)) ** 2)) + 0.02, -0.76 * math.cos(a), 1.65 + 0.76 * math.sin(a))
                                              for a in [math.pi * i / 12 for i in range(13)]] + [at(front - 0.05, 0.76, 0.0)]
    S.tube("ext", pts, 0.11, "steel_dark", 10)
    # ribs and a painted band, both stopping at the doorway
    for k in range(10):
        b = face + TAU * (k + 0.5) / 10
        S.tube("ext", [(math.cos(b) * (R + 0.01) * math.cos(t), math.sin(b) * (R + 0.01) * math.cos(t), (R + 0.01) * math.sin(t))
                       for t in [math.pi / 2 * i / 12 for i in range(13)] if not any(abs(math.remainder(b - w, TAU)) < 0.2 and 0.25 < t < 0.75 for w in windows)][:13], 0.045, "steel_light", 6)
    for zz, m in ((0.3, band), (2.1, band)):
        if zz < R - 0.4:
            rr = math.sqrt(R * R - zz * zz) + 0.015
            gap = math.asin(min(0.99, 0.85 / rr))
            arc = [face + gap + (TAU - 2 * gap) * i / 56 for i in range(57)]
            S.tube("ext", [(math.cos(a) * rr, math.sin(a) * rr, zz) for a in arc], 0.08, m, 8)
    S.lathe("ext", [(0, -0.05), (0.55, 0), (0.5, 0.22), (0, 0.3)], "steel_dark", (0, 0, R - 0.06), 24)
    S.snow_cap(body, 0.16, seed=cx, cell=0.6, min_up=0.82)
    S.lathe("int", [(0, FZ - 0.06), (Ri + 0.02, FZ - 0.06), (Ri + 0.02, FZ), (0, FZ)], "wood_dark", (0, 0, 0), 32)
    if furnish:
        furnish(at, Ri, face)
    S.hanging_lamp(0, 0, Ri - 0.04, drop=max(0.2, Ri - 2.5))
    T = Matrix.Translation((cx, cy, 0)) @ Matrix.Rotation(tilt[1], 4, "Y") @ Matrix.Rotation(tilt[0], 4, "X")
    for g, objs in S.groups.items():
        for o in objs[mark.get(g, 0):]:
            bpy.context.view_layer.update()
            S._apply(o)
            o.data.transform(o.matrix_world)
            o.matrix_world = Matrix.Identity(4)
            o.data.transform(T)
    S.lamp(cx, cy, min(2.4, Ri - 0.3), 24)


def quarters(at, Ri, face):
    """The sleeping dome: bunks round the back, a small table."""
    for v, col in ((-1.45, "cloth_red"), (1.45, "cloth_blue")):
        p = at(-0.55, v, FZ)
        S.bunk(p[0], p[1], FZ, rot=face + math.pi / 2, blanket=col)
    p = at(-1.9, 0.0, FZ)
    S.table(p[0], p[1], FZ, 0.8, 1.1)
    S.mug(p[0], p[1], FZ + 0.76, "ochre")
    p = at(0.9, 2.0, FZ)
    S.crate(p[0], p[1], FZ, 0.55, rot=face + 0.3)


def mess(at, Ri, face):
    p = at(-0.7, 0.0, FZ)
    S.table(p[0], p[1], FZ, 1.0, 1.8, rot=face)
    for v in (-0.6, 0.6):
        q = at(0.1, v, FZ)
        S.chair(q[0], q[1], FZ, rot=face + math.pi / 2 + math.pi, seat="cloth_green")
        S.mug(p[0] + v * 0.3, p[1] + v * 0.2, FZ + 0.76, "teal")
    q = at(-1.9, -0.9, FZ)
    S.stove_cold(q[0], q[1], FZ, Ri - 0.5)
    q = at(-0.4, 2.0, FZ)
    S.shelf(q[0], q[1], FZ, w=1.3, rot=face - math.pi / 2 + math.pi, h=1.6, levels=3)
    q = at(-0.4, -2.0, FZ)
    S.barrel(q[0], q[1], FZ, mat="ochre")


def survey(at, Ri, face):
    """The instruments dome: a chart table and a rack of core tubes."""
    p = at(-0.8, -0.4, FZ)
    S.table(p[0], p[1], FZ, 1.1, 0.8, rot=face)
    S.paper(p[0] - 0.1, p[1], FZ + 0.76, 0.5, 0.36, rot=face + 0.2)
    S.book(p[0] + 0.25, p[1] + 0.2, FZ + 0.76, rot=face, mat="cloth_blue")
    for i in range(3):
        for j in range(3):
            q = at(-1.55, 0.5 + i * 0.3, FZ + 0.25 + j * 0.32)
            S.tube("props", [q, (q[0] + math.cos(face) * 0.7, q[1] + math.sin(face) * 0.7, q[2])], 0.09, "ice" if (i + j) % 2 else "steel_light", 10)
    for v in (0.35, 1.45):
        for u in (-1.5, -0.95):
            q = at(u, v, 0)
            S.tube("props", [(q[0], q[1], FZ), (q[0], q[1], FZ + 1.15)], 0.03, "steel_dark", 6)
    q = at(0.3, -1.6, FZ)
    S.crate(q[0], q[1], FZ, 0.6, rot=face, mat="teal")


dome(-9.0, -3.0, 3.6, "orange", "cream", face=0.0, tilt=(math.radians(3), 0), windows=(math.pi / 2, math.pi, -math.pi / 2), furnish=mess)
dome(1.5, -7.0, 3.1, "cream", "teal", face=math.pi / 2, tilt=(0, math.radians(5)), windows=(math.pi + 0.3, -0.3), furnish=quarters)
dome(9.5, 0.5, 2.9, "teal", "ochre", face=math.pi, tilt=(math.radians(-6), 0), windows=(math.pi / 2, -math.pi / 2, 0.0), furnish=survey)
for i, (x, y, rx, ry, h) in enumerate(((-13.4, -3.6, 2.0, 3.4, 1.5), (1.5, -11.0, 3.6, 1.8, 1.4), (13.2, 1.2, 1.9, 3.2, 1.3),
                                       (-9.5, 1.6, 2.8, 1.3, 0.8))):
    S.drift(x, y, rx, ry, h, seed=70 + i, avoid=((-9.0, -3.0, 3.45), (1.5, -7.0, 2.95), (9.5, 0.5, 2.75)))

# ------------------------------------------------------------------ the ice-cave lab
LX, LY = -1.0, 8.5  # its mouth faces south, the back runs into the ice


def cave():
    """A barrel of old ice over the lab: lumpy outside, smooth and blue inside, closed at the back."""
    n, steps = 22, 16
    bm = bmesh.new()
    rings = []
    for k in range(steps + 1):
        t = k / steps
        y = LY + 7.5 * t
        fade = 1.0 if t < 0.75 else 1.0 - 0.35 * ((t - 0.75) / 0.25) ** 2
        ring = []
        for i in range(n + 1):
            a = math.pi * i / n
            u, v = 6.6 * math.cos(a), 5.0 * math.sin(a) ** 0.8
            lump = 1 + 0.16 * snoise((u * 0.45, y * 0.5, v * 0.45), 5) + 0.07 * snoise((u * 1.4, y * 1.5, v * 1.4), 8)
            ring.append(bm.verts.new((LX + u * lump * fade, y, v * lump * fade - (0.12 if i in (0, n) else 0))))
        for i in range(n, -1, -1):
            a = math.pi * i / n
            u, v = 3.7 * math.cos(a), 3.3 * math.sin(a) ** 0.7
            lump = 1 + 0.07 * snoise((u * 1.1, y * 1.2, v * 1.1), 11)
            ring.append(bm.verts.new((LX + u * lump * fade, y, v * lump * fade - (0.12 if i in (0, n) else 0))))
        rings.append(ring)
    m = len(rings[0])
    for a, b in zip(rings, rings[1:]):
        for i in range(m):
            j = (i + 1) % m
            if i == n or j == 0:  # open along the floor
                continue
            f = bm.faces.new((a[i], a[j], b[j], b[i]))
    for ring, close in ((rings[0], False), (rings[-1], True)):
        for i in range(n):
            bm.faces.new((ring[i], ring[i + 1], ring[m - 2 - i], ring[m - 1 - i]))
        if close:  # the back wall
            inner = ring[n + 1:]
            c = bm.verts.new((LX, ring[0].co.y - 0.3, 1.2))
            for i in range(n):
                bm.faces.new((c, inner[i], inner[i + 1]))
            bm.faces.new((c, inner[n], inner[0]))
            o0 = bm.verts.new((LX, ring[0].co.y + 0.6, 1.4))
            for i in range(n):
                bm.faces.new((o0, ring[i + 1], ring[i]))
    S.mesh("ext", bm, "glacier", smooth=True, sharp=50, name="cave")


cave()
S.snow_cap(S.groups["ext"][-1], 0.42, seed=12, cell=0.9, min_up=0.72)
for i in range(26):  # hanging from the arch of the mouth, each at its own height on the curve
    u = -3.3 + 6.6 * (i + S.rng.random() * 0.7) / 26
    roof = 3.3 * math.sin(math.acos(u / 3.7)) ** 0.7 * (1 + 0.07 * snoise((u * 1.1, LY * 1.2, 0), 11))
    S.icicles((u + LX - 0.01, LY + 0.05, roof + 0.04), (u + LX + 0.01, LY + 0.05, roof + 0.04), 1, 0.25 + 0.5 * S.rng.random(), seed=i)
for x, h in ((-7.5, 2.4), (5.6, 2.0)):
    S.drift(x, LY + 1.5, 2.2, 2.6, h, seed=80 + h, avoid=((LX - 3.9, LY - 1.0, LX + 3.9, LY + 8.0),))
# bench, instruments, sample shelves
for i in range(14):  # a plank walk over the ice
    S.box("props", (1.5, 0.24, 0.035), (LX - 0.2 + S.rng.uniform(-0.04, 0.04), LY + 0.3 + i * 0.31, 0.012), "wood", r=0.008, rot=(0, 0, S.rng.uniform(-0.03, 0.03)))
S.box("props", (3.0, 0.8, 0.07), (LX - 1.7, LY + 5.3, 0.9), "steel_light", r=0.02)
for dx in (-3.05, -0.35):
    for dy in (4.98, 5.62):
        S.box("props", (0.08, 0.08, 0.87), (LX + dx, LY + dy, 0.435), "steel_dark", r=0.02)
S.box("col", (3.0, 0.8, 0.95), (LX - 1.7, LY + 5.3, 0.47), "col")
S.lathe("props", [(0, 0), (0.16, 0), (0.16, 0.05), (0.05, 0.08), (0.04, 0.3), (0.09, 0.34), (0.07, 0.48), (0, 0.5)], "black", (LX - 2.6, LY + 5.35, 0.94), 16)
S.tube("props", [(LX - 2.6, LY + 5.35, 1.4), (LX - 2.45, LY + 5.2, 1.58)], 0.035, "brass", 10)
for i in range(6):
    S.cyl("props", 0.055, 0.22 + 0.05 * (i % 3), (LX - 2.0 + i * 0.22, LY + 5.45, 0.935), "ice", 10)
    S.cyl("props", 0.058, 0.035, (LX - 2.0 + i * 0.22, LY + 5.45, 1.16 + 0.05 * (i % 3)), "steel_dark", 10)
S.paper(LX - 0.7, LY + 5.2, 0.935, rot=-0.25)
for j in range(3):
    for i in range(5):
        S.tube("props", [(LX + 1.6, LY + 3.2 + i * 0.34, 0.45 + j * 0.42), (LX + 2.9, LY + 3.2 + i * 0.34, 0.45 + j * 0.42)], 0.11, "ice" if (i + j) % 3 else "steel_light", 12)
for x in (LX + 1.75, LX + 2.75):
    for y in (LY + 3.0, LY + 4.75):
        S.box("props", (0.07, 0.07, 1.55), (x, y, 0.775), "steel_dark", r=0.015)
S.box("col", (1.3, 1.9, 1.4), (LX + 2.25, LY + 3.9, 0.7), "col")
S.crate(LX - 2.9, LY + 2.0, 0, 0.6, rot=0.25, mat="ochre")
S.ico("lights", 0.1, (LX - 2.9, LY + 2.0, 0.66), "cyan", sub=2)
for i, (dx, dy, hh) in enumerate(((-2.9, 6.4, 0.8), (2.8, 6.0, 0.6), (3.0, 1.2, 0.45), (-3.2, 3.6, 0.5))):
    for k in range(3):
        S.lathe("lights", [(0, 0), (0.09 - k * 0.015, 0.05), (0.05, hh * (1 - 0.25 * k)), (0, hh * (1.15 - 0.25 * k))], "cyan",
                (LX + dx + k * 0.13 - 0.13, LY + dy + (k % 2) * 0.11, -0.02), 6, rot=(0.2 * (k - 1), 0.15 * (1 - k), 0))
S.hanging_lamp(LX - 0.6, LY + 4.4, 3.25, drop=0.35)
S.lamp(LX - 0.6, LY + 4.4, 2.6, 30)
S.lamp(LX + 0.5, LY + 1.5, 2.4, 14)


# ------------------------------------------------------------------ the yard
def anemometer(x, y, h=7.0):
    S.tube("ext", [(x, y, -0.1), (x, y, h)], 0.08, "steel_light", 10)
    for a in (0.4, 2.5, 4.6):
        S.tube("ext", [(x + 2.2 * math.cos(a), y + 2.2 * math.sin(a), 0.0), (x, y, h * 0.7)], 0.012, "black", 4)
    for a in (0.0, TAU / 3, 2 * TAU / 3):
        e = (x + 0.55 * math.cos(a), y + 0.55 * math.sin(a), h)
        S.tube("ext", [(x, y, h), e], 0.02, "steel_dark", 6)
        S.ico("ext", 0.13, e, "red", scale=(1, 1, 0.8), sub=1)
    S.ico("lights", 0.09, (x, y, h + 0.18), "redlamp", sub=2)
    S.box("col", (0.3, 0.3, 2.0), (x, y, 1.0), "col")


anemometer(-3.5, -1.0)


def sled(x, y, yaw):
    c, s = math.cos(yaw), math.sin(yaw)

    def p(u, v, z):
        return (x + u * c - v * s, y + u * s + v * c, z)

    for v in (-0.45, 0.45):
        S.tube("ext", [p(-1.3, v, 0.06), p(1.0, v, 0.06), p(1.35, v, 0.2), p(1.45, v, 0.45)], 0.045, "steel_light", 8)
        for u in (-1.0, 0.0, 0.8):
            S.tube("ext", [p(u, v, 0.08), p(u, v, 0.3)], 0.03, "steel_dark", 6)
    S.box("ext", (2.3, 1.05, 0.07), p(-0.1, 0, 0.33), "wood", r=0.02, rot=(0, 0, yaw))
    S.box("ext", (0.8, 0.8, 0.45), p(-0.7, 0, 0.6), "sage", r=0.1, rot=(0, 0, yaw))
    for i in range(3):
        S.tube("ext", [p(0.0 + i * 0.32, -0.45, 0.5), p(0.0 + i * 0.32, 0.45, 0.5)], 0.13, ["ochre", "teal", "rust"][i], 12)
    S.box("col", (2.6, 1.15, 0.85), p(0, 0, 0.42), "col", rot=(0, 0, yaw))


sled(3.6, 2.4, 0.7)
for i, (x, y) in enumerate(((-5.2, -8.0), (-4.5, -8.3), (-4.9, -7.3))):
    S.barrel(x, y, -0.02, mat=["red", "blue", "ochre"][i], group="ext")
for x, y in ((-13.0, 4.0), (-7.0, 4.6), (4.5, 6.0), (13.0, 6.5), (6.0, -12.0), (-6.0, -12.5)):  # marker flags
    S.tube("ext", [(x, y, -0.1), (x, y, 1.9)], 0.022, "steel_light", 6)
    S.prism("ext", [(0, 0), (0.5, -0.14), (0, -0.28)], 0.012, "orange", (x + 0.02, y, 1.88))

S.finish(
    "fs_camp.glb",
    {"ext": (2048, "frost"), "int": (1024, "frost_in"), "props": (1024, "frost_in")},
    preview=(
        ("camp_hero.png", (-22, -24, 13), (0, 1, 1.5), 30),
        ("camp_yard.png", (0, -1.5, 2.2), (-1.0, 10, 1.6), 20),
        ("camp_lab.png", (-0.5, 7.6, 1.9), (-1.5, 14, 1.0), 16),
        ("camp_mess.png", (-6.9, -3.0, 1.8), (-12, -3.0, 1.0), 15),
    ),
    ground=60,
)
