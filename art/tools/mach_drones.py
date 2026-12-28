"""The Drone Dock and its drones (Matt, 2026-12-27: a dragonfly, mechanical rather than cartoony).

Run with Blender's Python (pip `bpy`), then meshopt-pack:
    python art/tools/mach_drones.py [drone|dock|dock2 ...] [--fast]
    node tools/pack_glb.mjs public/models/machines/{drone,mach_drone_dock,mach_drone_dock_2}.glb

Writes into public/models/machines:
- drone.glb: nodes `body`, `wing_r`, `wing_l` (hinged at their origins, reaching out along x), `load` (the cargo
  case) and `tag` (its indicator strip, white: the game tints it the colour of what is carried). render/drones.ts
  instances them; `body_lo`, `wing_r_lo` and `wing_l_lo` are the lighter copies it uses from a way off.
- mach_drone_dock.glb / mach_drone_dock_2.glb: `dock` and the turning `anim_scan` sensor head.
Each model has its own baked ambient occlusion atlas. Colours are plain material colours (render/merged.ts).
Blender is Z up and the drone faces -Y (game +z). Pad positions must match DOCK_PADS in src/sim/drones.ts.
"""
import math
import os
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.environ.get("DRONE_OUT", os.path.join(HERE, "..", "..", "public", "models", "machines"))
FAST = "--fast" in sys.argv
V = Vector
TAU = math.tau

# (angle in degrees from +x, radius, height of the pad's top) in Blender space
PADS = [(a, 1.02, 1.22 if i % 2 == 0 else 0.80) for i, a in enumerate((30, 90, 150, 210, 270, 330))]

MATS = {}


def mat(name, col, rough, metal, emit=None, strength=0.0, alpha=1.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new("drone_" + name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*col, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
        m.surface_render_method = "BLENDED"
    MATS[name] = m
    return m


def palette():
    MATS.clear()
    mat("gun", (0.125, 0.140, 0.160), 0.38, 0.65)
    mat("steel", (0.42, 0.44, 0.47), 0.30, 0.95)
    mat("alu", (0.62, 0.63, 0.64), 0.42, 0.90)
    mat("armor", (0.050, 0.265, 0.295), 0.36, 0.35)
    mat("armor2", (0.035, 0.170, 0.195), 0.42, 0.35)
    mat("shell", (0.45, 0.43, 0.36), 0.44, 0.30)
    mat("rubber", (0.030, 0.032, 0.036), 0.82, 0.05)
    mat("brass", (0.52, 0.34, 0.11), 0.30, 1.0)
    mat("orange", (0.70, 0.22, 0.025), 0.44, 0.35)
    mat("glass", (0.008, 0.022, 0.040), 0.05, 0.55)
    mat("led", (0.10, 0.85, 0.80), 0.25, 0.0, (0.08, 0.90, 0.85), 2.6)
    mat("red", (0.9, 0.05, 0.03), 0.3, 0.0, (1.0, 0.05, 0.02), 2.4)
    mat("amber", (1.0, 0.55, 0.12), 0.3, 0.0, (1.0, 0.48, 0.08), 2.4)
    mat("screen", (0.03, 0.22, 0.24), 0.15, 0.1, (0.05, 0.45, 0.48), 1.4)
    mat("film", (0.30, 0.55, 0.62), 0.08, 0.3, alpha=0.28)
    mat("white", (0.8, 0.8, 0.8), 0.35, 0.0, (0.35, 0.35, 0.35), 1.0)


# ------------------------------------------------------------------ geometry
PARTS = []


def obj(name, bm, m, smooth=30):
    bm.normal_update()
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(MATS[m])
    for p in me.polygons:
        p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(smooth))
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    PARTS.append(o)
    return o


def frame_from(d):
    """Two unit vectors square to direction d."""
    d = d.normalized()
    a = d.cross(V((0, 0, 1)))
    if a.length < 1e-4:
        a = d.cross(V((1, 0, 0)))
    a.normalize()
    return a, d.cross(a).normalized()


def loft(name, rings, m, cap=True, smooth=30):
    """Skin a list of equal-length point loops."""
    bm = bmesh.new()
    vr = [[bm.verts.new(p) for p in ring] for ring in rings]
    n = len(rings[0])
    for a, b in zip(vr, vr[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    if cap:
        bm.faces.new(vr[0][::-1])
        bm.faces.new(vr[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj(name, bm, m, smooth)


def ring(c, a, b, rx, ry, n, turn=0.0):
    return [c + a * (math.cos(turn + TAU * i / n) * rx) + b * (math.sin(turn + TAU * i / n) * ry) for i in range(n)]


def cyl(name, p0, p1, r0, m, r1=None, n=10, chamfer=0.0, smooth=35):
    p0, p1 = V(p0), V(p1)
    r1 = r0 if r1 is None else r1
    d = p1 - p0
    a, b = frame_from(d)
    u = d.normalized()
    if chamfer:
        rings = [ring(p0, a, b, r0 - chamfer, r0 - chamfer, n), ring(p0 + u * chamfer, a, b, r0, r0, n),
                 ring(p1 - u * chamfer, a, b, r1, r1, n), ring(p1, a, b, r1 - chamfer, r1 - chamfer, n)]
    else:
        rings = [ring(p0, a, b, r0, r0, n), ring(p1, a, b, r1, r1, n)]
    return loft(name, rings, m, smooth=smooth)


def rod(name, pts, r, m, n=6, taper=1.0):
    pts = [V(p) for p in pts]
    rings = []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)])
        a, b = frame_from(t)
        k = 1 + (taper - 1) * i / max(1, len(pts) - 1)
        rings.append(ring(p, a, b, r * k, r * k, n))
    return loft(name, rings, m, smooth=50)


def box(name, size, loc, m, bevel=0.006, rot=(0, 0, 0), seg=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=seg, profile=0.5, affect="EDGES")
    mx = Matrix.Translation(V(loc)) @ (Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y")
                                      @ Matrix.Rotation(rot[0], 4, "X"))
    bm.transform(mx)
    return obj(name, bm, m, 35)


def torus(name, centre, axis, R, r, m, n=20, k=6):
    c, u = V(centre), V(axis).normalized()
    a, b = frame_from(u)
    rings = []
    for i in range(n):
        t = TAU * i / n
        d = a * math.cos(t) + b * math.sin(t)
        rings.append([c + d * (R + r * math.cos(TAU * j / k)) + u * (r * math.sin(TAU * j / k)) for j in range(k)])
    return loft(name, rings + [rings[0]], m, cap=False, smooth=60)


def bolt(p, axis, r=0.008, m="steel"):
    p, u = V(p), V(axis).normalized()
    cyl("bolt", p - u * r * 0.5, p + u * r * 0.7, r, m, n=6)


def disc(name, centre, axis, profile, m, n=24, smooth=35):
    """profile: [(radius, height along axis)] revolved round the axis."""
    c, u = V(centre), V(axis).normalized()
    a, b = frame_from(u)
    return loft(name, [ring(c + u * h, a, b, r, r, n) for r, h in profile], m, smooth=smooth)


def led(p, axis, r=0.008, m="led"):
    disc("led", p, axis, [(r * 1.5, -r), (r * 1.4, r * 0.3)], "gun", n=8)
    disc("lens", p, axis, [(r, 0.0), (r * 0.55, r * 0.8)], m, n=8)


def piston(a, b, r, split=0.55):
    """A hydraulic strut from a to b: a gunmetal cylinder, a bright rod and an eye at each end."""
    a, b = V(a), V(b)
    mid = a.lerp(b, split)
    cyl("barrel", a, mid, r, "gun", n=8, chamfer=r * 0.25)
    cyl("gland", mid - (b - a).normalized() * r, mid, r * 1.25, "brass", n=8)
    cyl("rod", mid, b, r * 0.55, "steel", n=8)
    for p in (a, b):
        cyl("eye", p - V((r * 1.2, 0, 0)), p + V((r * 1.2, 0, 0)), r * 0.85, "steel", n=8)


# ------------------------------------------------------------------ the drone
def oct_ring(y, w, h, cz=0.0, c=0.36):
    """An eight-sided section across the body: width w, height h, corners cut by c."""
    x, z = w / 2, h / 2
    return [V((px, y, cz + pz)) for px, pz in
            ((x, -z * c), (x, z * c), (x * c, z), (-x * c, z), (-x, z * c), (-x, -z * c), (-x * c, -z), (x * c, -z))]


def hull_point(sections, y, t):
    """Point on the hull at station y, t along the section's loop (0..8)."""
    for a, b in zip(sections, sections[1:]):
        if a[0] <= y <= b[0]:
            u = (y - a[0]) / (b[0] - a[0])
            w, h, cz = (a[1 + i] + (b[1 + i] - a[1 + i]) * u for i in range(3))
            r = oct_ring(y, w, h, cz)
            i = int(t) % 8
            return r[i].lerp(r[(i + 1) % 8], t - int(t))
    raise ValueError(y)


def plate(sections, y0, y1, t0, t1, m, lift=0.009, thick=0.008):
    """An armour plate standing just off the hull between stations y0..y1 and loop positions t0..t1."""
    ys = [y0] + [s[0] for s in sections if y0 < s[0] < y1] + [y1]
    ts = [t0] + [i for i in range(int(t0) + 1, int(math.ceil(t1)))] + [t1]
    bm = bmesh.new()
    outer, inner = [], []
    for y in ys:
        o_row, i_row = [], []
        cz = None
        for t in ts:
            p = hull_point(sections, y, t % 8)
            for a, b in zip(sections, sections[1:]):
                if a[0] <= y <= b[0]:
                    cz = a[3] + (b[3] - a[3]) * (y - a[0]) / (b[0] - a[0])
                    break
            n = V((p.x, 0, p.z - cz)).normalized()
            o_row.append(bm.verts.new(p + n * (lift + thick)))
            i_row.append(bm.verts.new(p + n * lift))
        outer.append(o_row)
        inner.append(i_row)
    ny, nt = len(ys), len(ts)
    for i in range(ny - 1):
        for j in range(nt - 1):
            bm.faces.new((outer[i][j], outer[i + 1][j], outer[i + 1][j + 1], outer[i][j + 1]))
            bm.faces.new((inner[i][j], inner[i][j + 1], inner[i + 1][j + 1], inner[i + 1][j]))
    edge = [(0, j) for j in range(nt)] + [(i, nt - 1) for i in range(1, ny)] \
        + [(ny - 1, j) for j in range(nt - 2, -1, -1)] + [(i, 0) for i in range(ny - 2, 0, -1)]
    for k, (i, j) in enumerate(edge):
        i2, j2 = edge[(k + 1) % len(edge)]
        bm.faces.new((outer[i][j], outer[i2][j2], inner[i2][j2], inner[i][j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = obj("plate", bm, m, 25)
    mod = o.modifiers.new("b", "BEVEL")
    mod.width = 0.0022
    mod.segments = 1
    mod.limit_method = "ANGLE"
    return o


def drone_body():
    # (station y, width, height, centre z)
    S = [(-0.17, 0.11, 0.11, 0.0), (-0.12, 0.17, 0.155, 0.004), (-0.02, 0.19, 0.17, 0.006),
         (0.07, 0.165, 0.15, 0.006), (0.13, 0.11, 0.105, 0.004), (0.165, 0.075, 0.075, 0.002)]
    loft("chassis", [oct_ring(y, w, h, cz) for y, w, h, cz in S], "gun", smooth=25)
    # armour: split plates with dark gaps between them, ivory along the spine
    for y0, y1 in ((-0.155, -0.075), (-0.065, 0.028), (0.038, 0.118)):
        plate(S, y0, y1, 0.08, 1.22, "armor")
        plate(S, y0, y1, 2.78, 3.92, "armor")
        plate(S, y0, y1, 1.36, 2.64, "shell" if y0 > -0.1 else "armor")
        for t in (0.2, 1.1, 2.9, 3.8):
            for y in (y0 + 0.012, y1 - 0.012):
                p = hull_point(S, y, t)
                n = V((p.x, 0, p.z)).normalized()
                bolt(p + n * 0.018, n, 0.0052)
    plate(S, -0.14, 0.09, 4.25, 4.9, "armor2", thick=0.006)
    plate(S, -0.14, 0.09, 7.1, 7.75, "armor2", thick=0.006)
    # cooling fins down the spine and a battery hatch
    for i in range(7):
        y = -0.052 + i * 0.012
        box("fin", (0.058 - abs(i - 3) * 0.004, 0.0045, 0.022), (0, y, 0.104), "alu", 0.0012, seg=1)
    box("finbase", (0.07, 0.095, 0.01), (0, -0.016, 0.092), "gun", 0.003)
    box("hatch", (0.052, 0.05, 0.008), (0, 0.072, 0.092), "gun", 0.003, rot=(math.radians(-9), 0, 0))
    led((0.014, 0.058, 0.098), (0, -0.15, 1), 0.0055)
    led((-0.014, 0.058, 0.098), (0, -0.15, 1), 0.0055, "amber")
    # side intakes
    for s in (-1, 1):
        for i in range(4):
            box("louvre", (0.008, 0.008, 0.042), (s * 0.104, -0.044 + i * 0.016, -0.004), "rubber", 0.0015,
                rot=(math.radians(14), 0, 0), seg=1)
    # cable runs under the belly
    for s, m in ((-1, "rubber"), (1, "rubber"), (0, "orange")):
        rod("cable", [(s * 0.03, -0.17, -0.05), (s * 0.052, -0.09, -0.094), (s * 0.04, 0.03, -0.096),
                      (s * 0.022, 0.12, -0.06), (s * 0.014, 0.19, -0.03)], 0.0065, m)
    box("belly", (0.09, 0.19, 0.022), (0, -0.015, -0.086), "gun", 0.006)
    # neck gimbal
    disc("neck", (0, -0.17, 0.002), (0, -1, 0), [(0.05, 0), (0.046, 0.022), (0.036, 0.03)], "steel", n=16)
    torus("gimbal", (0, -0.198, 0.002), (0, 1, 0), 0.052, 0.007, "brass", n=18)
    for s in (-1, 1):
        piston((s * 0.058, -0.13, -0.052), (s * 0.052, -0.215, -0.03), 0.009)
    # sensor head: a chamfered housing, one big camera, two range finders
    head = [(-0.305, 0.10, 0.082, 0.004), (-0.285, 0.132, 0.11, 0.006), (-0.228, 0.138, 0.116, 0.008),
            (-0.2, 0.09, 0.085, 0.004)]
    loft("head", [oct_ring(y, w, h, cz) for y, w, h, cz in head], "gun", smooth=25)
    plate(head, -0.294, -0.212, 1.15, 2.85, "armor", lift=0.004, thick=0.008)
    for s in (-1, 1):
        plate(head, -0.284, -0.222, *((7.5, 8.6) if s > 0 else (3.4, 4.5)), "shell", lift=0.003, thick=0.006)
        disc("pod", (s * 0.074, -0.262, 0.004), (s * 0.45, -1, 0),
             [(0.02, -0.01), (0.022, 0.03), (0.017, 0.038)], "steel", n=12)
        disc("podlens", (s * 0.0915, -0.297, 0.004), (s * 0.45, -1, 0), [(0.014, 0), (0.008, 0.006)], "glass", n=12)
        led((s * 0.096, -0.306, 0.004), (s * 0.45, -1, 0), 0.0035)
    disc("barrel", (0, -0.3, 0.0), (0, -1, 0), [(0.043, 0), (0.043, 0.016), (0.037, 0.02)], "steel", n=24)
    torus("iris_ring", (0, -0.321, 0.0), (0, 1, 0), 0.031, 0.0055, "gun", n=24)
    torus("focus", (0, -0.313, 0.0), (0, 1, 0), 0.043, 0.0032, "brass", n=28)
    disc("lens", (0, -0.314, 0.0), (0, -1, 0), [(0.029, 0), (0.022, 0.012), (0.009, 0.017)], "glass", n=24)
    torus("iris", (0, -0.3325, 0.0), (0, 1, 0), 0.0085, 0.0018, "led", n=16)
    for i in range(8):
        a = TAU * i / 8
        bolt((math.cos(a) * 0.0385, -0.321, math.sin(a) * 0.0385), (0, -1, 0), 0.0035)
    # whip antennae on coil mounts
    for s in (-1, 1):
        base = V((s * 0.04, -0.232, 0.068))
        for i in range(3):
            torus("coil", base + V((0, 0, i * 0.008)), (0, 0, 1), 0.0095 - i * 0.0015, 0.0026, "brass", n=10, k=5)
        rod("whip", [base + V((0, 0, 0.02)), base + V((s * 0.02, -0.035, 0.085)), base + V((s * 0.055, -0.052, 0.135))],
            0.0036, "gun", n=5, taper=0.5)
        led(base + V((s * 0.055, -0.052, 0.136)), (s * 0.2, -0.2, 1), 0.0035, "red")
    # wing drives: a motor drum, a bolted flange and a push rod to each hinge
    for s in (-1, 1):
        for y, z in ((-0.085, 0.082), (0.045, 0.082)):
            x = s * 0.076
            cyl("drum", (x, y - 0.034, z), (x, y + 0.034, z), 0.033, "steel", n=16, chamfer=0.006)
            for k in (-0.018, 0.0, 0.018):
                torus("band", (x, y + k, z), (0, 1, 0), 0.0335, 0.0028, "gun", n=16, k=5)
            disc("cap", (x, y - 0.034, z), (0, -1, 0), [(0.02, 0), (0.018, 0.008), (0.006, 0.012)], "brass", n=12)
            for i in range(5):
                a = TAU * i / 5
                bolt((x + math.cos(a) * 0.026, y - 0.035, z + math.sin(a) * 0.026), (0, -1, 0), 0.0036)
            box("yoke", (0.03, 0.026, 0.022), (s * 0.108, y, z + 0.018), "gun", 0.004)
            cyl("pin", (s * 0.118, y - 0.02, z + 0.026), (s * 0.118, y + 0.02, z + 0.026), 0.007, "steel", n=8)
            rod("push", [(s * 0.082, y + 0.042, 0.03), (s * 0.114, y + 0.016, z + 0.018)], 0.005, "steel")
            bolt((s * 0.084, y + 0.042, 0.03), (s, 0, 0), 0.008, "brass")
    # tail boom: six knuckled segments with armour saddles, cable and rod running along it
    ys = [0.17, 0.245, 0.318, 0.388, 0.455, 0.518, 0.575]
    zs = [0.002, 0.0, 0.004, 0.012, 0.024, 0.040, 0.058]
    for i in range(6):
        a, b = V((0, ys[i], zs[i])), V((0, ys[i + 1], zs[i + 1]))
        d = (b - a).normalized()
        r = 0.039 - i * 0.0038
        cyl("boom", a + d * 0.01, b - d * 0.012, r, "gun", r1=r * 0.82, n=8, chamfer=0.004, smooth=25)
        cyl("knuckle", b - d * 0.014, b + d * 0.006, r * 0.62, "steel", n=12, chamfer=0.002)
        torus("seal", b - d * 0.004, d, r * 0.68, 0.0028, "rubber", n=12, k=5)
        cyl("axle", b - d * 0.004 - V((r * 0.85, 0, 0)), b - d * 0.004 + V((r * 0.85, 0, 0)), r * 0.2, "brass", n=8)
        mid = a.lerp(b, 0.48)
        pitch = math.atan2(d.z, d.y)
        length = (b - a).length * 0.62
        box("saddle", (r * 1.35, length, 0.008), mid + V((0, 0, r * 0.92)), "armor" if i % 2 == 0 else "shell", 0.0025,
            rot=(pitch, 0, 0), seg=1)
        for s in (-1, 1):
            box("cheek", (0.006, length * 0.78, r * 0.85), mid + V((s * r * 0.94, 0, 0)), "armor2", 0.0018,
                rot=(pitch, 0, 0), seg=1)
    rod("tailcable", [(0, y, z - 0.043 + i * 0.0045) for i, (y, z) in enumerate(zip(ys, zs))], 0.0055, "rubber")
    rod("tailrod", [(0.033 - i * 0.003, y, z + 0.022 - i * 0.002) for i, (y, z) in enumerate(zip(ys, zs))], 0.0032,
        "steel")
    end = V((0, ys[-1], zs[-1]))
    box("fairing", (0.028, 0.05, 0.026), end + V((0, 0.022, 0.006)), "gun", 0.006, rot=(0.32, 0, 0))
    for s in (-1, 1):
        box("vane", (0.07, 0.04, 0.004), end + V((s * 0.042, 0.032, 0.022)), "armor", 0.0015,
            rot=(0.32, -s * 0.55, -s * 0.5), seg=1)
    led(end + V((0, 0.05, 0.016)), (0, 1, 0.3), 0.007, "red")
    # landing and carrying legs: two-link struts with a piston and a two-finger grip on the case
    for s in (-1, 1):
        for y, fy in ((-0.085, -0.108), (0.05, 0.108)):
            hip = V((s * 0.06, y, -0.085))
            knee = V((s * 0.168, (y + fy) / 2, -0.118))
            foot = V((s * 0.128, fy, -0.232))
            cyl("hipj", hip - V((0, 0.016, 0)), hip + V((0, 0.016, 0)), 0.018, "steel", n=10, chamfer=0.003)
            rod("thigh", [hip, knee], 0.011, "gun", n=8)
            cyl("kneej", knee - V((0, 0.015, 0)), knee + V((0, 0.015, 0)), 0.016, "brass", n=10, chamfer=0.003)
            rod("shin", [knee, foot], 0.0085, "gun", n=8, taper=0.8)
            piston(hip + V((s * 0.01, 0, 0.035)), knee.lerp(foot, 0.42), 0.006)
            box("wrist", (0.022, 0.026, 0.02), foot, "steel", 0.004)
            box("grip", (0.012, 0.022, 0.05), foot + V((-s * 0.012, 0, -0.028)), "gun", 0.003)
            box("tip", (0.026, 0.022, 0.01), foot + V((-s * 0.022, 0, -0.052)), "rubber", 0.003)


def drone_wing(s):
    """One wing hinged at the origin and reaching out along s*x: spar, ribs and truss, with a thin film."""
    L, C = 0.56, 0.135

    def edge(u, side):
        w = C * (0.34 + 0.66 * math.sin(math.pi * min(1.0, u * 0.80 + 0.12)) ** 0.8)
        if u > 0.93:
            w *= 1 - (u - 0.93) / 0.07 * 0.62
        lead = -0.028 - 0.012 * math.sin(math.pi * u)
        y = lead if side > 0 else lead + w
        return V((s * (0.045 + u * L), y, 0.012 * math.sin(math.pi * u * 0.9)))

    n = 14
    # film
    bm = bmesh.new()
    a = [bm.verts.new(edge(i / n, 1)) for i in range(n + 1)]
    b = [bm.verts.new(edge(i / n, -1)) for i in range(n + 1)]
    for i in range(n):
        f = (a[i], a[i + 1], b[i + 1], b[i])
        bm.faces.new(f if s > 0 else f[::-1])
    obj("film", bm, "film", 60)
    rod("spar", [edge(i / n, 1) for i in range(n + 1)], 0.0072, "alu", n=6, taper=0.4)
    rod("trail", [edge(i / n, -1) for i in range(n + 1)], 0.0026, "gun", n=4)
    rod("tip", [edge(1, 1), edge(1, -1)], 0.0028, "gun", n=4)
    mid = [edge(i / n, 1).lerp(edge(i / n, -1), 0.46) for i in range(n)]
    rod("main", mid, 0.0042, "steel", n=5, taper=0.35)
    cells = (0.02, 0.16, 0.30, 0.44, 0.58, 0.72, 0.86, 1.0)
    for u0, u1 in zip(cells, cells[1:]):
        m0 = edge(u0, 1).lerp(edge(u0, -1), 0.46)
        m1 = edge(u1, 1).lerp(edge(u1, -1), 0.46)
        rod("rib", [edge(u1, 1), m1, edge(u1, -1)], 0.0022, "gun", n=4)
        rod("diag", [m0, edge(u1, 1)], 0.0018, "gun", n=4)
        rod("diag", [m0, edge(u1, -1)], 0.0018, "gun", n=4)
    # root fitting
    cyl("hinge", (0, -0.024, 0), (0, 0.024, 0), 0.014, "steel", n=10, chamfer=0.003)
    box("clevis", (0.055, 0.03, 0.014), (s * 0.028, -0.008, 0), "gun", 0.004)
    box("cuff", (0.03, 0.07, 0.012), (s * 0.062, 0.008, 0.001), "armor", 0.003)
    for y in (-0.014, 0.026):
        bolt((s * 0.062, y, 0.009), (0, 0, 1), 0.0045)
    # a pterostigma: the dark patch near a dragonfly's wingtip, here a small counterweight
    box("weight", (0.05, 0.016, 0.009), edge(0.86, 1) + V((0, 0.012, 0)), "orange", 0.003)


CASE_Z = -0.262


def drone_load():
    """A sealed hard case with bumpers and latches."""
    z = CASE_Z
    box("case", (0.205, 0.235, 0.072), (0, 0, z), "gun", 0.012)
    box("lid", (0.19, 0.22, 0.02), (0, 0, z + 0.042), "shell", 0.006)
    box("seam", (0.21, 0.24, 0.006), (0, 0, z + 0.028), "rubber", 0.002, seg=1)
    for sx in (-1, 1):
        for sy in (-1, 1):
            box("corner", (0.03, 0.03, 0.084), (sx * 0.097, sy * 0.112, z), "rubber", 0.008)
        for y in (-0.05, 0.05):
            box("rib", (0.012, 0.022, 0.066), (sx * 0.106, y, z - 0.002), "armor", 0.003)
            box("latch", (0.012, 0.018, 0.028), (sx * 0.108, y * 1.9, z + 0.028), "steel", 0.003)
    for y in (-0.119, 0.119):
        box("plate", (0.1, 0.006, 0.04), (0, y, z - 0.004), "alu", 0.0015, seg=1)
    for sx in (-1, 1):
        for sy in (-1, 1):
            bolt((sx * 0.078, sy * 0.092, z + 0.054), (0, 0, 1), 0.006)


def drone_tag():
    """Indicator strips on the case, tinted in game to what it carries."""
    z = CASE_Z
    box("tag_top", (0.11, 0.13, 0.008), (0, 0, z + 0.054), "white", 0.003, seg=1)
    for y in (-0.1235, 0.1235):
        box("tag_end", (0.072, 0.006, 0.022), (0, y, z - 0.004), "white", 0.0015, seg=1)


# ------------------------------------------------------------------ the dock
def dock_static(level):
    body = "armor" if level == 1 else "armor2"
    trim = "shell" if level == 1 else "brass"
    # plinth: two chamfered octagonal slabs, hazard blocks and anchor bolts
    disc("plinth", (0, 0, 0), (0, 0, 1), [(0.60, -0.30), (0.62, -0.02), (0.62, 0.17), (0.58, 0.20)], "gun", n=8, smooth=25)
    disc("deck", (0, 0, 0.20), (0, 0, 1), [(0.50, 0), (0.50, 0.04), (0.47, 0.06)], body, n=8, smooth=25)
    for i in range(24):
        a = TAU * (i + 0.5) / 24
        r = 0.60 * math.cos(math.pi / 8) / math.cos(((a % (math.pi / 4)) - math.pi / 8))
        box("hazard", (0.028, 0.072, 0.045), (math.cos(a) * r, math.sin(a) * r, 0.12), "orange" if i % 2 else "rubber",
            0.003, rot=(0, 0, a), seg=1)
    for i in range(8):
        a = TAU * i / 8
        bolt((math.cos(a) * 0.54, math.sin(a) * 0.54, 0.205), (0, 0, 1), 0.022)
    # battery packs round the foot
    for i, a in enumerate((60, 180, 300) if level == 1 else (0, 60, 120, 180, 240, 300)):
        r = math.radians(a)
        c = V((math.cos(r) * 0.34, math.sin(r) * 0.34, 0.325))
        box("cell", (0.12, 0.19, 0.12), c, "gun", 0.014, rot=(0, 0, r))
        box("celltop", (0.09, 0.16, 0.014), c + V((0, 0, 0.067)), trim, 0.004, rot=(0, 0, r))
        led(c + V((math.cos(r) * 0.062, math.sin(r) * 0.062, 0.022)), (math.cos(r), math.sin(r), 0), 0.008)
        for k in (-0.05, 0.0, 0.05):
            side = V((-math.sin(r), math.cos(r), 0))
            box("fin", (0.008, 0.02, 0.075), c + V((math.cos(r) * 0.062, math.sin(r) * 0.062, -0.022)) + side * k, "alu",
                0.001, rot=(0, 0, r), seg=1)
    # the column: a six-sided core, collar rings, access panels and conduit
    disc("core", (0, 0, 0.25), (0, 0, 1), [(0.20, 0), (0.15, 0.08), (0.125, 0.14), (0.125, 0.84), (0.19, 0.94),
                                            (0.19, 1.06), (0.12, 1.14)], "gun", n=6, smooth=22)
    for z, r in ((0.40, 0.15), (0.66, 0.138), (0.98, 0.168), (1.20, 0.198)):
        torus("collar", (0, 0, z), (0, 0, 1), r, 0.017, "steel", n=30)
        for i in range(12):
            a = TAU * i / 12
            bolt((math.cos(a) * (r + 0.014), math.sin(a) * (r + 0.014), z), (math.cos(a), math.sin(a), 0), 0.009, "brass")
    for i in range(6):
        a = TAU * (i + 0.5) / 6
        u = V((math.cos(a), math.sin(a), 0))
        box("panel", (0.012, 0.10, 0.22), u * 0.112 + V((0, 0, 0.53)), body if i % 2 else trim, 0.004, rot=(0, 0, a))
        for k in range(4):
            box("slot", (0.008, 0.07, 0.01), u * 0.116 + V((0, 0, 0.75 + k * 0.026)), "rubber", 0.001, rot=(0, 0, a), seg=1)
        side = V((-u.y, u.x, 0))
        rod("conduit", [u * 0.42 + side * 0.03 + V((0, 0, 0.255)), u * 0.21 + side * 0.075 + V((0, 0, 0.32)),
                        u * 0.14 + side * 0.075 + V((0, 0, 0.45)), u * 0.14 + side * 0.07 + V((0, 0, 1.0))],
            0.013 if i % 2 else 0.009, "rubber" if i % 3 else "orange")
    # control console on the front (-Y)
    box("console", (0.21, 0.05, 0.19), (0, -0.16, 0.56), "gun", 0.012)
    box("screen", (0.15, 0.008, 0.10), (0, -0.188, 0.585), "screen", 0.002, seg=1)
    for i, m in enumerate(("led", "amber", "red")):
        led((-0.05 + i * 0.05, -0.186, 0.497), (0, -1, 0), 0.009, m)
    box("hood", (0.22, 0.07, 0.016), (0, -0.175, 0.665), trim, 0.004)
    # six landing pads on braced arms
    for i, (deg, R, top) in enumerate(PADS):
        a = math.radians(deg)
        u = V((math.cos(a), math.sin(a), 0))
        side = V((-u.y, u.x, 0))
        root_z = 1.08 if i % 2 == 0 else 0.62
        elbow = u * (R * 0.56) + V((0, 0, root_z + 0.09))
        under = u * R + V((0, 0, top - 0.085))
        root = u * 0.14 + V((0, 0, root_z))
        for p0, p1, w in ((root, elbow, 0.062), (elbow, under, 0.05)):
            d = p1 - p0
            yaw = math.atan2(d.y, d.x)
            tilt = math.atan2(d.z, math.hypot(d.x, d.y))
            box("beam", (d.length + 0.02, w, 0.05), p0.lerp(p1, 0.5), body, 0.010, rot=(0, -tilt, yaw))
            box("web", (d.length * 0.6, w + 0.012, 0.016), p0.lerp(p1, 0.5), "gun", 0.003, rot=(0, -tilt, yaw), seg=1)
        for p in (root, elbow):
            cyl("pivot", p - side * 0.046, p + side * 0.046, 0.033, "steel", n=12, chamfer=0.006)
            for s in (-1, 1):
                bolt(p + side * s * 0.047, side * s, 0.012, "brass")
        piston(u * 0.16 + V((0, 0, root_z - 0.20)), elbow.lerp(under, 0.12) - V((0, 0, 0.03)), 0.022)
        rod("feed", [root + side * 0.04 + V((0, 0, 0.04)), elbow + side * 0.052 + V((0, 0, 0.05)),
                     under + side * 0.05], 0.008, "rubber")
        c = u * R + V((0, 0, top))
        disc("bowl", c, (0, 0, 1), [(0.075, -0.095), (0.10, -0.06), (0.235, -0.028), (0.25, -0.006), (0.232, 0.004)],
             "gun", n=20, smooth=25)
        torus("rim", c + V((0, 0, -0.004)), (0, 0, 1), 0.238, 0.012, "steel", n=28)
        disc("floor", c, (0, 0, 1), [(0.215, -0.006), (0.215, 0.0)], "rubber", n=20)
        torus("target", c + V((0, 0, 0.001)), (0, 0, 1), 0.105, 0.006, trim, n=24, k=4)
        for k in range(-3, 4):
            x = k * 0.052
            box("slat", (0.012, 2 * math.sqrt(0.205 ** 2 - x * x), 0.006), c + u * x + V((0, 0, 0.003)), "alu", 0.0012,
                rot=(0, 0, a), seg=1)
        for k in range(4):
            b = a + math.pi / 4 + k * math.pi / 2
            q = c + V((math.cos(b) * 0.228, math.sin(b) * 0.228, 0.01))
            box("guide", (0.05, 0.028, 0.022), q, trim, 0.006, rot=(0, 0, b))
            led(q + V((0, 0, 0.014)), (0, 0, 1), 0.0075)
    # head of the column
    disc("cap", (0, 0, 1.39), (0, 0, 1), [(0.13, 0), (0.17, 0.04), (0.17, 0.085), (0.09, 0.14), (0.06, 0.15)], body,
         n=12, smooth=25)
    for i in range(6):
        a = TAU * i / 6
        led((math.cos(a) * 0.168, math.sin(a) * 0.168, 1.452), (math.cos(a), math.sin(a), 0), 0.011)
    rod("whip", [(0.10, 0.04, 1.50), (0.105, 0.042, 1.86)], 0.007, "gun", n=6, taper=0.5)
    led((0.105, 0.042, 1.87), (0, 0, 1), 0.011, "red")
    if level == 2:
        for s in (-1, 1):
            rod("mast", [(s * 0.13, -0.03, 1.44), (s * 0.19, -0.04, 1.90)], 0.011, "steel", n=6, taper=0.6)
            disc("dish", (s * 0.19, -0.042, 1.93), (s * 0.3, -1, 0.25),
                 [(0.012, -0.03), (0.075, 0.0), (0.078, 0.006), (0.06, 0.004)], "alu", n=18)
        torus("halo", (0, 0, 1.30), (0, 0, 1), 0.30, 0.016, "brass", n=40)
        for i in range(6):
            a = TAU * i / 6
            rod("stay", [(math.cos(a) * 0.12, math.sin(a) * 0.12, 1.24), (math.cos(a) * 0.30, math.sin(a) * 0.30, 1.30)],
                0.008, "steel")
            led((math.cos(a) * 0.30, math.sin(a) * 0.30, 1.32), (0, 0, 1), 0.01, "amber")


def dock_scan(level):
    """The sensor head that turns, about the z axis at the top of the column (built round the origin)."""
    cyl("spindle", (0, 0, 0), (0, 0, 0.07), 0.028, "steel", n=10, chamfer=0.004)
    disc("drum", (0, 0, 0.06), (0, 0, 1), [(0.06, 0), (0.075, 0.012), (0.075, 0.075), (0.05, 0.095)], "gun", n=16,
         smooth=25)
    for i in range(10):
        a = TAU * i / 10
        box("slit", (0.006, 0.022, 0.045), (math.cos(a) * 0.074, math.sin(a) * 0.074, 0.105), "screen", 0.001,
            rot=(0, 0, a), seg=1)
    torus("drumring", (0, 0, 0.145), (0, 0, 1), 0.066, 0.006, "brass", n=24)
    box("bar", (0.42, 0.05, 0.03), (0, 0, 0.18), "armor" if level == 1 else "armor2", 0.008)
    for s in (-1, 1):
        box("array", (0.05, 0.085, 0.05), (s * 0.205, 0, 0.18), "gun", 0.008)
        box("face", (0.006, 0.066, 0.032), (s * 0.233, 0, 0.18), "alu", 0.001, seg=1)
    led((0, -0.028, 0.18), (0, -1, 0), 0.01)


# ------------------------------------------------------------------ assembly, ambient occlusion, export
def take(name, origin=(0, 0, 0)):
    """Join everything built since the last take into one object named `name` whose origin is `origin`."""
    global PARTS
    dg = bpy.context.evaluated_depsgraph_get()
    for o in PARTS:
        if o.modifiers:
            me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
            o.modifiers.clear()
            o.data = me
    bpy.ops.object.select_all(action="DESELECT")
    for o in PARTS:
        o.select_set(True)
    bpy.context.view_layer.objects.active = PARTS[0]
    bpy.ops.object.join()
    j = bpy.context.view_layer.objects.active
    j.name = j.data.name = name
    j.data.transform(Matrix.Translation(-V(origin)))
    j.location = origin
    PARTS = []
    return j


def bake_ao(objs, size, samples, tag):
    """One occlusion atlas shared by all of `objs`, wired into glTF's occlusion slot."""
    sc = bpy.context.scene
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.002, scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(margin=0.002)
    bpy.ops.object.mode_set(mode="OBJECT")
    img = bpy.data.images.new(tag + "_ao", size, size)
    img.colorspace_settings.name = "Non-Color"
    mats = {m for o in objs for m in o.data.materials}
    for m in mats:
        n = m.node_tree.nodes.new("ShaderNodeTexImage")
        n.image = img
        n.name = "AO_BAKE"
        m.node_tree.nodes.active = n
    sc.render.engine = "CYCLES"
    sc.cycles.samples = samples
    sc.world = bpy.data.worlds.new("w")
    sc.world.light_settings.distance = 0.18
    bpy.ops.object.bake(type="AO", margin=3)
    img.pack()
    grp = bpy.data.node_groups.get("glTF Material Output")
    if not grp:
        grp = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        grp.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    for m in mats:
        nt = m.node_tree
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        g = nt.nodes.new("ShaderNodeGroup")
        g.node_tree = grp
        nt.links.new(nt.nodes["AO_BAKE"].outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Red"], g.inputs["Occlusion"])


def export(name, objs, animations=False):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    path = os.path.join(OUT, name + ".glb")
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB", export_animations=animations,
                              export_animation_mode="NLA_TRACKS" if animations else "ACTIONS",
                              export_merge_animation="NLA_TRACK" if animations else "ACTION",
                              export_vertex_color="NONE", export_image_format="AUTO")
    tris = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs}
    print("RESULT", name, tris, "bytes", os.path.getsize(path), flush=True)


def fresh():
    global PARTS
    bpy.ops.wm.read_factory_settings(use_empty=True)
    PARTS = []
    palette()


def lighter(o, ratio):
    """A decimated copy of `o`, named `<name>_lo`."""
    c = o.copy()
    c.data = o.data.copy()
    c.name = c.data.name = o.name + "_lo"
    bpy.context.collection.objects.link(c)
    mod = c.modifiers.new("d", "DECIMATE")
    mod.ratio = ratio
    bpy.context.view_layer.objects.active = c
    bpy.ops.object.select_all(action="DESELECT")
    c.select_set(True)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    return c


def make_drone():
    fresh()
    drone_body()
    body = take("body")
    drone_wing(1)
    wr = take("wing_r")
    drone_wing(-1)
    wl = take("wing_l")
    drone_load()
    load = take("load")
    drone_tag()
    tag = take("tag")
    # the wings bake away from the body, where they do not shade it
    objs = [body, wr, wl, load, tag]
    # a tenth of the detail for drones seen from a way off
    objs += [lighter(body, 0.12), lighter(wr, 0.3), lighter(wl, 0.3)]
    # spread apart so nothing shades anything else in the bake
    for i, o in enumerate(objs):
        o.location = (i * 1.6, 0, 0)
    bake_ao(objs, 256 if FAST else 1024, 8 if FAST else 48, "drone")
    for i, o in enumerate(objs):
        o.location = (0, 0, 0)
    export("drone", objs)


def make_dock(level):
    fresh()
    dock_static(level)
    dock = take("dock")
    dock_scan(level)
    scan = take("anim_scan")
    scan.location = (0, 0, 1.54)
    bake_ao([dock, scan], 256 if FAST else 1024, 8 if FAST else 48, "dock")
    # one turn in eight seconds
    sc = bpy.context.scene
    sc.render.fps = 24
    scan.rotation_mode = "XYZ"
    for f in range(0, 193, 24):
        scan.rotation_euler = (0, 0, TAU * f / 192)
        scan.keyframe_insert("rotation_euler", frame=f)
    scan.animation_data.action.name = "anim_scan"
    track = scan.animation_data.nla_tracks.new()
    track.name = "work"
    track.strips.new("anim_scan", 0, scan.animation_data.action)
    scan.animation_data.action = None
    sc.frame_set(0)
    export("mach_drone_dock" if level == 1 else "mach_drone_dock_2", [dock, scan], animations=True)


if __name__ == "__main__":
    what = [a for a in sys.argv[1:] if not a.startswith("-")] or ["drone", "dock", "dock2"]
    os.makedirs(OUT, exist_ok=True)
    for w in what:
        if w == "drone":
            make_drone()
        else:
            make_dock(1 if w == "dock" else 2)
