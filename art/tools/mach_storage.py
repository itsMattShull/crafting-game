"""Storage level III (Matt, 2026-12-28: a much smaller footprint than level II, and more futuristic).

A slim pearl-white column that floats on a ring of light above its foot, with a glazed bay of cargo pods in front.

Run with Blender's Python (pip `bpy`), then meshopt-pack:
    python art/tools/mach_storage.py [--fast] [--preview out.png]
    node tools/pack_glb.mjs public/models/machines/mach_storage_3.glb

Then put the footprint it prints into the storage_3 entry of src/sim/machine-data.gen.ts (or re-run
tools/build-machines.mjs with the export in art/export). Geometry helpers come from mach_drones.py.
Blender is Z up and the front faces -Y (game +z).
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

# half width and half depth of the column, and the bay cut into its front
A, B = 0.36, 0.29
BAY_W, BAY_BACK = 0.245, -0.07
BAY_Z0, BAY_Z1 = 0.46, 1.46


def squircle(a, b, z, n=48, p=4.0):
    """A rounded-rectangle loop (superellipse) at height z, counterclockwise seen from above."""
    out = []
    for i in range(n):
        t = TAU * i / n
        c, s = math.cos(t), math.sin(t)
        out.append(V((a * math.copysign(abs(c) ** (2 / p), c), b * math.copysign(abs(s) ** (2 / p), s), z)))
    return out


def front_y(x, a=A, b=B, p=4.0):
    return -b * (1 - min(1.0, abs(x) / a) ** p) ** (1 / p)


def slab(name, sizes, m, n=48, p=4.0, smooth=40):
    """sizes: [(z, half width, half depth)]."""
    return k.loft(name, [squircle(a, b, z, n, p) for z, a, b in sizes], m, smooth=smooth)


def notched(z):
    """The column's cross section with the bay cut out of its front."""
    pts = []
    steps = 44
    t0 = math.atan2(-(abs(front_y(BAY_W)) / B) ** 2, (BAY_W / A) ** 2)
    for i in range(steps + 1):
        t = t0 + (math.pi - 2 * t0) * i / steps
        c, s = math.cos(t), math.sin(t)
        pts.append(V((A * math.copysign(abs(c) ** 0.5, c), B * math.copysign(abs(s) ** 0.5, s), z)))
    pts.append(V((-BAY_W, BAY_BACK, z)))
    pts.append(V((BAY_W, BAY_BACK, z)))
    return pts


def build():
    k.fresh()
    k.mat("pearl", (0.70, 0.72, 0.74), 0.28, 0.35)
    k.mat("deep", (0.012, 0.018, 0.026), 0.55, 0.3)
    k.mat("glow", (0.15, 0.95, 0.90), 0.25, 0.0, (0.08, 0.90, 0.85), 1.3)
    k.mat("pane", (0.45, 0.80, 0.90), 0.05, 0.2, alpha=0.08)

    # foot: a low dark plate with a chamfer, four anchor bolts and a lit well in the middle
    slab("foot", [(0, 0.385, 0.315), (0.012, 0.40, 0.33), (0.075, 0.40, 0.33), (0.10, 0.365, 0.295)], "gun")
    for sx in (-1, 1):
        for sy in (-1, 1):
            k.bolt((sx * 0.29, sy * 0.225, 0.103), (0, 0, 1), 0.02)
    slab("well", [(0.09, 0.27, 0.205), (0.118, 0.26, 0.195)], "steel")
    slab("halo", [(0.118, 0.278, 0.213), (0.134, 0.278, 0.213)], "glow")
    slab("halo_lid", [(0.132, 0.262, 0.197), (0.146, 0.25, 0.185)], "gun")
    slab("neck", [(0.115, 0.17, 0.13), (0.22, 0.17, 0.13)], "gun")
    for sx in (-1, 1):
        for sy in (-1, 1):
            k.cyl("strut", (sx * 0.305, sy * 0.235, 0.08), (sx * 0.275, sy * 0.21, 0.225), 0.016, "steel", n=10)

    # the column: a chamfered belly, the bay, and a shoulder
    slab("belly", [(0.19, 0.29, 0.23), (0.245, A, B), (BAY_Z0, A, B)], "pearl")
    k.loft("bay", [notched(BAY_Z0), notched(BAY_Z1)], "pearl", smooth=40)
    slab("shoulder", [(BAY_Z1, A, B), (1.66, A, B), (1.70, 0.335, 0.265)],
         "pearl")
    # shadow gap, then a floating cap with its own light ring
    slab("gap", [(1.69, 0.30, 0.235), (1.75, 0.30, 0.235)], "deep")
    slab("ring", [(1.712, 0.318, 0.252), (1.728, 0.318, 0.252)], "glow")
    slab("cap", [(1.745, 0.345, 0.275), (1.775, A, B), (1.815, A - 0.015, B - 0.015), (1.855, 0.28, 0.215),
                 (1.865, 0.18, 0.13)], "pearl")
    slab("hatch", [(1.862, 0.14, 0.10), (1.878, 0.13, 0.092)], "armor")

    # teal bands round the column where the bay begins and ends
    for z in (BAY_Z0 - 0.008, BAY_Z1 + 0.008):
        slab("band", [(z - 0.022, A + 0.001, B + 0.001), (z - 0.016, A + 0.008, B + 0.008),
                      (z + 0.016, A + 0.008, B + 0.008), (z + 0.022, A + 0.001, B + 0.001)], "armor")

    # bay: dark lining, a frame proud of the face, light strips down both jambs
    zc, zh = (BAY_Z0 + BAY_Z1) / 2, BAY_Z1 - BAY_Z0
    k.box("back", (2 * BAY_W, 0.008, zh), (0, BAY_BACK - 0.004, zc), "deep", 0.001, seg=1)
    fy = front_y(BAY_W)
    for sx in (-1, 1):
        k.box("jamb", (0.008, BAY_BACK - fy - 0.012, zh), (sx * (BAY_W - 0.004), (BAY_BACK + fy + 0.012) / 2, zc),
              "deep", 0.001, seg=1)
        k.box("strip", (0.012, 0.012, zh - 0.05), (sx * (BAY_W - 0.012), fy + 0.022, zc), "glow", 0.004)
        k.box("rail", (0.04, 0.05, zh + 0.05), (sx * (BAY_W + 0.014), fy - 0.006, zc), "armor", 0.016, seg=3)
    # four shelves of two cargo pods
    pitch = zh / 4
    tints = [("orange", "shell"), ("armor", "armor"), ("shell", "brass"), ("armor", "orange")]
    for row in range(4):
        z0 = BAY_Z0 + row * pitch
        if row:
            k.box("shelf", (2 * BAY_W - 0.016, 0.165, 0.014), (0, BAY_BACK - 0.085, z0), "steel", 0.003)
        for col, sx in enumerate((-1, 1)):
            x, z = sx * 0.113, z0 + pitch * 0.47
            h = pitch - 0.075
            k.box("pod", (0.195, 0.14, h), (x, BAY_BACK - 0.074, z), "gun", 0.028, seg=3)
            k.box("face", (0.15, 0.012, h - 0.05), (x, BAY_BACK - 0.146, z), tints[row][col], 0.012, seg=2)
            k.box("grip", (0.07, 0.014, 0.016), (x, BAY_BACK - 0.157, z + 0.022), "alu", 0.006)
            k.box("charge", (0.085, 0.006, 0.012), (x, BAY_BACK - 0.154, z - 0.038), "glow", 0.002, seg=1)

    # the pane: a shallow bow across the bay
    def bow(z):
        xs = [-BAY_W + 0.02 + (2 * BAY_W - 0.04) * i / 12 for i in range(13)]
        front = [V((x, fy + 0.004 - 0.028 * (1 - (x / BAY_W) ** 2), z)) for x in xs]
        return front + [V((p.x, p.y + 0.003, z)) for p in reversed(front)]

    k.loft("pane", [bow(BAY_Z0 + 0.012), bow(BAY_Z1 - 0.012)], "pane", cap=False, smooth=50)

    # status screen over the bay, with a fill gauge
    k.box("screen_frame", (0.30, 0.03, 0.095), (0, -B - 0.002, 1.595), "gun", 0.012)
    k.box("screen", (0.265, 0.008, 0.066), (0, -B - 0.019, 1.595), "screen", 0.002, seg=1)
    for i in range(6):
        k.box("bar", (0.028, 0.004, 0.022), (-0.095 + i * 0.038, -B - 0.024, 1.586), "glow" if i < 4 else "deep", 0.001,
              seg=1)
    # keypad and release latch under it
    k.box("latch", (0.20, 0.028, 0.05), (0, -B - 0.002, 0.30), "gun", 0.014)
    k.box("latch_bar", (0.12, 0.012, 0.012), (0, -B - 0.019, 0.30), "alu", 0.005)
    for sx in (-1, 1):
        k.led((sx * 0.135, front_y(0.135) - 0.004, 0.30), (0, -1, 0), 0.008, "amber" if sx > 0 else "led")

    # flanks: a raised teal plate with vents and a light seam; a service panel at the back
    for sx in (-1, 1):
        k.box("flank", (0.024, 0.28, 0.82), (sx * (A - 0.002), 0.0, 0.96), "armor", 0.011, seg=3)
        k.box("seam", (0.008, 0.012, 0.60), (sx * (A + 0.012), -0.065, 0.96), "glow", 0.002, seg=1)
        for i in range(5):
            k.box("vent", (0.012, 0.12, 0.016), (sx * (A + 0.008), 0.045, 0.66 + i * 0.038), "deep", 0.002, seg=1)
        for z in (0.59, 1.33):
            for y in (-0.11, 0.11):
                k.bolt((sx * (A + 0.011), y, z), (sx, 0, 0), 0.01, "steel")
    k.box("service", (0.36, 0.022, 0.90), (0, B - 0.002, 0.92), "shell", 0.01)
    for i in range(6):
        k.box("fin", (0.26, 0.026, 0.018), (0, B + 0.006, 0.62 + i * 0.05), "gun", 0.006)


def preview(path, obj):
    """A three-quarter Cycles render on a plain floor, for looking at; not shipped."""
    sc = bpy.context.scene
    bpy.ops.mesh.primitive_plane_add(size=40)
    floor = bpy.context.active_object
    floor.data.materials.append(k.mat("floor", (0.16, 0.11, 0.07), 0.9, 0.0))
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens = 60
    cam.location = (-1.75, -3.35, 1.95)
    tgt = bpy.data.objects.new("tgt", None)
    tgt.location = (0, 0, 0.93)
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
    sc.render.resolution_x, sc.render.resolution_y = 900, 1100
    sc.render.filepath = os.path.abspath(path)
    bpy.ops.render.render(write_still=True)


def main():
    build()
    o = k.take("storage_3")
    fast = "--fast" in sys.argv
    k.bake_ao([o], 256 if fast else 1024, 8 if fast else 48, "storage_3")
    k.export("mach_storage_3", [o])
    xs, ys, zs = zip(*[tuple(o.matrix_world @ v.co) for v in o.data.vertices])
    print("FOOTPRINT", {"w": round(max(xs) - min(xs), 3), "d": round(max(ys) - min(ys), 3), "h": round(max(zs), 3),
                        "cx": round((max(xs) + min(xs)) / 2, 3), "cz": round(-(max(ys) + min(ys)) / 2, 3)})
    if "--preview" in sys.argv:
        preview(sys.argv[sys.argv.index("--preview") + 1], o)


if __name__ == "__main__":
    main()
