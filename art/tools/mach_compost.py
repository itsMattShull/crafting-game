"""Compost Bin Mk2 (Matt, 2026-12-29: it pulls in spreader grass by itself, from further off than the Compost Bin).

A tumbling drum in a pearl-white cradle, a cyclone intake on a mast behind it that draws the grass in, and a
drawer of finished compost at the front.

Run with Blender's Python (pip `bpy`), then meshopt-pack:
    python art/tools/mach_compost.py [--fast] [--preview out.png]
    node tools/pack_glb.mjs public/models/machines/mach_compost_bin_2.glb

Then put the footprint it prints into the compost_bin_2 entry of src/sim/machine-defs.ts. Geometry helpers come
from mach_drones.py. Blender is Z up and the front faces -Y (game +z).
"""
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import mach_drones as k  # noqa: E402

V = Vector
TAU = math.tau

# the drum: its axle runs left to right at this height, a little towards the front
DY, DZ, DR, DL = -0.06, 0.66, 0.34, 0.34
# the intake mast at the back
MY, MZ = 0.44, 1.46


def palette():
    k.fresh()
    k.palette()
    k.mat("pearl", (0.70, 0.72, 0.74), 0.28, 0.35)
    k.mat("leaf", (0.055, 0.30, 0.085), 0.40, 0.30)
    k.mat("lime", (0.30, 0.62, 0.07), 0.45, 0.15)
    k.mat("soil", (0.055, 0.028, 0.012), 0.95, 0.0)
    k.mat("glow", (0.35, 0.95, 0.25), 0.25, 0.0, (0.30, 0.90, 0.20), 1.4)
    k.mat("pane", (0.55, 0.85, 0.75), 0.05, 0.2, alpha=0.16)


def rounded(x0, x1, y, z, h, d, r=0.05):
    """A rounded slab running from x0 to x1."""
    k.box("slab", (x1 - x0, d, h), ((x0 + x1) / 2, y, z), "pearl", r, seg=3)


def cradle():
    """The static parts: foot, the two cheeks that carry the axle, the drawer and the mast."""
    k.box("foot", (1.02, 0.82, 0.09), (0, 0.04, 0.045), "gun", 0.03, seg=3)
    k.box("deck", (0.94, 0.74, 0.03), (0, 0.04, 0.105), "pearl", 0.012)
    for sx in (-1, 1):
        for sy in (-1, 1):
            k.bolt((sx * 0.44, 0.04 + sy * 0.34, 0.095), (0, 0, 1), 0.022)
        # a cheek: a tapering pearl fin from the foot up to a round bearing
        x = sx * 0.435
        rings = []
        for z, half, th, yc in ((0.10, 0.31, 0.055, 0.02), (0.34, 0.23, 0.05, -0.02), (DZ, 0.14, 0.045, DY),
                                (DZ + 0.11, 0.09, 0.04, DY)):
            rings.append([V((x + th * math.cos(TAU * i / 24), yc + half * math.sin(TAU * i / 24), z))
                          for i in range(24)])
        k.loft("cheek", rings, "pearl", smooth=50)
        k.disc("bearing", (x + sx * 0.035, DY, DZ), (sx, 0, 0),
               [(0.11, 0.0), (0.11, 0.035), (0.085, 0.055), (0.04, 0.06)], "leaf", n=28)
        k.torus("bearingring", (x + sx * 0.07, DY, DZ), (1, 0, 0), 0.075, 0.008, "brass", n=28)
        k.led((x + sx * 0.092, DY, DZ), (sx, 0, 0), 0.017, "glow")
        k.box("foot_strip", (0.012, 0.34, 0.016), (sx * 0.503, 0.02, 0.07), "glow", 0.004)

    # the drawer of finished compost under the drum, its front lowered to show what is in it
    k.box("tray", (0.60, 0.44, 0.02), (0, DY - 0.05, 0.13), "gun", 0.006)
    for sx in (-1, 1):
        k.box("tray_side", (0.025, 0.44, 0.13), (sx * 0.30, DY - 0.05, 0.185), "leaf", 0.008)
    k.box("tray_back", (0.60, 0.025, 0.13), (0, DY + 0.17, 0.185), "leaf", 0.008)
    k.box("tray_front", (0.625, 0.03, 0.085), (0, DY - 0.275, 0.162), "leaf", 0.012)
    k.box("handle", (0.20, 0.022, 0.022), (0, DY - 0.305, 0.17), "brass", 0.009, seg=3)
    bumps = [(-0.19, -0.13, 0.075), (-0.06, -0.10, 0.11), (0.09, -0.12, 0.095), (0.20, -0.08, 0.07),
             (-0.13, 0.03, 0.10), (0.03, 0.02, 0.13), (0.16, 0.04, 0.09), (-0.02, -0.19, 0.065)]
    for bx, by, r in bumps:
        k.disc("heap", (bx, DY + by, 0.13), (0, 0, 1),
               [(r, 0.0), (r * 0.86, r * 0.45), (r * 0.55, r * 0.78), (r * 0.12, r * 0.92)], "soil", n=9, smooth=20)

    # the mast: two legs up the back into the cyclone
    k.box("plinth", (0.34, 0.22, 0.20), (0, MY - 0.02, 0.21), "pearl", 0.05, seg=3)
    k.box("vent", (0.22, 0.012, 0.09), (0, MY + 0.092, 0.21), "gun", 0.004)
    for i in range(4):
        k.box("slat", (0.20, 0.014, 0.008), (0, MY + 0.098, 0.182 + i * 0.019), "steel", 0.002)
    k.cyl("mast", (0, MY, 0.28), (0, MY, MZ - 0.21), 0.055, "pearl", r1=0.048, n=16, chamfer=0.008)
    for z in (0.52, 0.94):
        k.torus("mastband", (0, MY, z), (0, 0, 1), 0.056, 0.011, "leaf", n=20)
    k.box("mastlight", (0.018, 0.012, 0.36), (0, MY - 0.055, 0.74), "glow", 0.004)

    # the cyclone: a clear-windowed cone under a wide bell mouth
    k.disc("cone", (0, MY, MZ - 0.24), (0, 0, 1),
           [(0.055, 0.0), (0.085, 0.04), (0.145, 0.17), (0.15, 0.19)], "pearl", n=32)
    k.disc("window", (0, MY, MZ - 0.05), (0, 0, 1), [(0.146, 0.0), (0.146, 0.09)], "pane", n=32)
    for i in range(4):
        a = TAU * (i + 0.5) / 4
        k.cyl("post", (0.146 * math.cos(a), MY + 0.146 * math.sin(a), MZ - 0.06),
              (0.146 * math.cos(a), MY + 0.146 * math.sin(a), MZ + 0.05), 0.012, "steel", n=8)
    k.disc("crown", (0, MY, MZ + 0.04), (0, 0, 1),
           [(0.155, 0.0), (0.16, 0.03), (0.215, 0.09), (0.235, 0.115), (0.215, 0.125), (0.175, 0.10)],
           "leaf", n=40)
    k.torus("mouthring", (0, MY, MZ + 0.158), (0, 0, 1), 0.228, 0.012, "glow", n=40)

    # the feed pipe: from the cyclone over into the drum's hopper
    k.rod("pipe", [(0, MY - 0.12, MZ - 0.11), (0, MY - 0.27, MZ - 0.12), (0, MY - 0.37, MZ - 0.19),
                   (0, DY + 0.05, DZ + DR + 0.10)], 0.052, "steel", n=14)
    for t in ((0, MY - 0.20, MZ - 0.115), (0, MY - 0.33, MZ - 0.155)):
        k.torus("rib", t, (0, 1, -0.3), 0.053, 0.012, "gun", n=14)
    k.disc("hopper", (0, DY + 0.05, DZ + DR + 0.035), (0, 0, 1),
           [(0.07, 0.0), (0.115, 0.075), (0.125, 0.09), (0.105, 0.095)], "leaf", n=28)


def drum():
    """The tumbling drum, built round its axle so it can turn."""
    c = (0, DY, DZ)
    k.disc("barrel", c, (1, 0, 0),
           [(0.20, -DL), (0.29, -DL + 0.015), (DR - 0.012, -DL + 0.08), (DR, -0.10), (DR, 0.10),
            (DR - 0.012, DL - 0.08), (0.29, DL - 0.015), (0.20, DL)], "leaf", n=40)
    for x in (-DL + 0.075, DL - 0.075):
        k.torus("hoop", (x, DY, DZ), (1, 0, 0), DR - 0.008, 0.018, "pearl", n=40)
    k.torus("seam", (0, DY, DZ), (1, 0, 0), DR + 0.002, 0.010, "glow", n=40)
    for i in range(8):
        a = TAU * i / 8
        y, z = math.cos(a), math.sin(a)
        k.rod("stave", [(-DL + 0.10, DY + y * DR, DZ + z * DR), (-0.03, DY + y * (DR + 0.008), DZ + z * (DR + 0.008))],
              0.013, "lime", n=8)
        k.rod("stave", [(0.03, DY + y * (DR + 0.008), DZ + z * (DR + 0.008)), (DL - 0.10, DY + y * DR, DZ + z * DR)],
              0.013, "lime", n=8)
    # a hatch with two latches, so the turning shows
    k.box("hatch", (0.26, 0.20, 0.035), (0, DY - DR - 0.004, DZ), "pearl", 0.014, seg=3)
    for sx in (-1, 1):
        k.box("latch", (0.035, 0.045, 0.025), (sx * 0.08, DY - DR - 0.028, DZ - 0.06), "brass", 0.008)
    k.cyl("axle", (-0.45, DY, DZ), (0.45, DY, DZ), 0.04, "steel", n=14)


def rotor():
    """The intake's fan, spinning in the mouth of the cyclone."""
    z = MZ + 0.175
    k.disc("hub", (0, MY, z - 0.02), (0, 0, 1), [(0.045, -0.035), (0.042, 0.03), (0.02, 0.06), (0.004, 0.07)],
           "pearl", n=20)
    for i in range(5):
        a = TAU * i / 5
        k.box("blade", (0.13, 0.055, 0.008), (0.095 * math.cos(a), MY + 0.095 * math.sin(a), z), "brass", 0.003,
              rot=(math.radians(28), 0, a))


def spin(o, axis, turns, frames=96):
    """Key `turns` whole turns about `axis` over the loop, on the shared "work" track (one clip)."""
    for f in range(0, frames + 1, 8):
        o.rotation_euler[axis] = TAU * turns * f / frames
        o.keyframe_insert("rotation_euler", index=axis, frame=f)
    o.animation_data.action.name = o.name
    track = o.animation_data.nla_tracks.new()
    track.name = "work"
    track.strips.new(o.name, 0, o.animation_data.action)
    o.animation_data.action = None


def preview(path, objs):
    """A three-quarter Cycles render on a plain floor, for looking at; not shipped."""
    sc = bpy.context.scene
    bpy.ops.mesh.primitive_plane_add(size=40)
    floor = bpy.context.active_object
    floor.data.materials.append(k.mat("floor", (0.30, 0.17, 0.09), 0.9, 0.0))
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens = 60
    cam.location = (-1.75, -3.35, 2.15)
    tgt = bpy.data.objects.new("tgt", None)
    tgt.location = (0, 0, 0.78)
    sc.collection.objects.link(tgt)
    c = cam.constraints.new("TRACK_TO")
    c.target, c.track_axis, c.up_axis = tgt, "TRACK_NEGATIVE_Z", "UP_Y"
    for rot, e, col in (((52, 0, -35), 3.2, (1, 0.94, 0.86)), ((60, 0, 130), 1.6, (0.65, 0.78, 1))):
        sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
        sun.data.energy, sun.data.color, sun.data.angle = e, col, 0.1
        sun.rotation_euler = [math.radians(r) for r in rot]
        sc.collection.objects.link(sun)
    w = bpy.data.worlds.new("pv")
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.42, 0.47, 0.55, 1)
    bg.inputs["Strength"].default_value = 0.8
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 64
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 1100, 1100
    sc.render.filepath = os.path.abspath(path)
    bpy.ops.render.render(write_still=True)


def main():
    palette()
    cradle()
    body = k.take("body")
    drum()
    tumbler = k.take("anim_drum", (0, DY, DZ))
    rotor()
    fan = k.take("anim_fan", (0, MY, MZ + 0.175))
    objs = [body, tumbler, fan]
    fast = "--fast" in sys.argv
    k.bake_ao(objs, 256 if fast else 1024, 8 if fast else 48, "compost_bin_2")
    bpy.context.scene.render.fps = 24
    spin(tumbler, 0, 1)
    spin(fan, 2, 8)
    bpy.context.scene.frame_set(0)
    k.export("mach_compost_bin_2", objs, animations=True)
    pts = [o.matrix_world @ v.co for o in objs for v in o.data.vertices]
    xs, ys, zs = zip(*[tuple(p) for p in pts])
    print("FOOTPRINT", {"w": round(max(xs) - min(xs), 3), "d": round(max(ys) - min(ys), 3), "h": round(max(zs), 3),
                        "cx": round((max(xs) + min(xs)) / 2, 3), "cz": round(-(max(ys) + min(ys)) / 2, 3)})
    if "--preview" in sys.argv:
        preview(sys.argv[sys.argv.index("--preview") + 1], objs)


if __name__ == "__main__":
    main()
