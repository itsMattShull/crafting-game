"""The Grapple's anchor post on the lip of an ice wall: origin at its foot, ring 0.6 m above, +z (Blender -y)
faces out over the drop. The game places one at each anchor.

    python fs_grapple.py [--shots]
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fs_common import *  # noqa: F403

S = Site("fs_grapple_post", seed=6)
TAU = math.tau

S.lathe("ext", [(0, -0.12), (0.36, -0.1), (0.34, 0.06), (0.26, 0.1), (0, 0.1)], "concrete_dark", (0, 0, 0), 20)
S.lathe("ext", [(0, 0.08), (0.24, 0.08), (0.24, 0.13), (0, 0.13)], "steel_dark", (0, 0, 0), 20)
for i in range(6):
    a = TAU * i / 6
    S.cyl("ext", 0.025, 0.045, (0.19 * math.cos(a), 0.19 * math.sin(a), 0.13), "steel_light", 8)
S.lathe("ext", [(0.085, 0.1), (0.07, 0.2), (0.068, 0.42), (0.095, 0.45), (0.09, 0.52), (0, 0.54)], "ochre", (0, 0, 0), 16)
for zz in (0.24, 0.34):
    S.lathe("ext", [(0.07, -0.025), (0.079, 0), (0.07, 0.025)], "black", (0, 0, zz), 16)
# the ring, upright and facing out over the drop
S.lathe("ext", [(0.11 + 0.026 * math.cos(TAU * i / 10), 0.026 * math.sin(TAU * i / 10)) for i in range(11)], "steel_light", (0, -0.01, 0.6), 28, rot=(math.pi / 2, 0, 0), sharp=70)
# braces back into the ice, and a coil of spare line
for side in (-1, 1):
    S.tube("ext", [(0, 0.04, 0.45), (side * 0.3, 0.42, 0.0)], 0.02, "steel", 8)
    S.cyl("ext", 0.035, 0.1, (side * 0.3, 0.42, -0.03), "steel_dark", 8)
for k in range(3):
    S.tube("ext", [(0.34 + (0.14 - k * 0.012) * math.cos(TAU * i / 20), 0.06 + (0.14 - k * 0.012) * math.sin(TAU * i / 20), 0.03 + k * 0.026) for i in range(21)], 0.014, "canvas", 6)
# a marker pennant so it can be seen from below
S.tube("ext", [(-0.19, 0.08, 0.1), (-0.21, 0.08, 1.35)], 0.012, "steel_light", 6)
S.prism("ext", [(0, 0), (0.34, -0.08), (0, -0.18)], 0.008, "orange", (-0.205, 0.08, 1.34))

S.finish("fs_grapple_post.glb", {"ext": (512, "frost")}, preview=(("grapple.png", (-1.3, -1.6, 1.2), (0, 0, 0.45), 40),), ground=6)
