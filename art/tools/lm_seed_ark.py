"""Seed Ark: the crawler-airship that flies between zones, with a warm walk-in cabin, a folding boarding ramp,
folding crawler legs and tilting ducted fans.
blender -b --python lm_seed_ark.py -- <out.glb> <ao.png> [preview_dir]
(or `python lm_seed_ark.py -- ...` with the bpy module)

Blender axes: x along the hull (nose +x), z up, the gantry tower stands at +y (glTF -z). Origin = deck top centre.
Look (Matt, 2026-12-15): sleek, shiny, curved, futuristic-utilitarian, livelier colours, not rusty.
A pearl lift envelope with teal and ochre bands, a glossy graphite gondola with a lit window band, four ducted
fans on swept pylons, cruciform tail fins, glowing seed-pod racks along the belly and four crawler-track legs.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else "/tmp/seed_ark.glb"
AO_PNG = argv[1] if len(argv) > 1 else "/tmp/seed_ark_ao.png"
PREV = argv[2] if len(argv) > 2 else ""

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def mat(name, color, rough=0.4, metal=0.0, emit=None, strength=0.0, alpha=1.0, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if coat:
        b.inputs["Coat Weight"].default_value = coat
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
        m.blend_method = "BLEND"
    return m


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


M = {
    "hull": mat("ark_hull", srgb("#e9e6dc"), 0.22, 0.25, coat=0.6),
    "teal": mat("ark_teal", srgb("#1f9e8f"), 0.25, 0.35, coat=0.5),
    "ochre": mat("ark_ochre", srgb("#d39a3a"), 0.3, 0.3, coat=0.4),
    "graphite": mat("ark_graphite", srgb("#2c3640"), 0.25, 0.6, coat=0.5),
    "steel": mat("ark_steel", srgb("#8e979e"), 0.3, 0.9),
    "rubber": mat("ark_rubber", srgb("#1b1c1e"), 0.85, 0.0),
    "glass": mat("ark_glass", srgb("#7fd6e6"), 0.05, 0.0, emit=srgb("#6fd2e8"), strength=0.6, alpha=0.75),
    "seed": mat("ark_seedlight", srgb("#7cf08a"), 0.2, 0.0, emit=srgb("#6cf07c"), strength=4.0),
    "nav_r": mat("ark_light_red", srgb("#ff3b2e"), 0.3, 0.0, emit=srgb("#ff3b2e"), strength=5.0),
    "nav_g": mat("ark_light_green", srgb("#3bff6a"), 0.3, 0.0, emit=srgb("#3bff6a"), strength=5.0),
    "strobe": mat("ark_light_white", srgb("#ffffff"), 0.3, 0.0, emit=srgb("#fff6e0"), strength=6.0),
}

M.update({
    "int_wall": mat("ark_int_wall", srgb("#cdbfa6"), 0.7, 0.05),
    "int_trim": mat("ark_int_trim", srgb("#3b4852"), 0.45, 0.5),
    "int_floor": mat("ark_int_floor", srgb("#857b6c"), 0.7, 0.12),
    "wood": mat("ark_wood", srgb("#8a5a34"), 0.55, 0.0),
    "cloth": mat("ark_cloth", srgb("#b9853a"), 0.95, 0.0),
    "cloth2": mat("ark_cloth_teal", srgb("#2f6f68"), 0.95, 0.0),
    "linen": mat("ark_linen", srgb("#e8ddc6"), 0.95, 0.0),
    "ceil_glow": mat("ark_cabin_glow", srgb("#ffd9a8"), 0.5, 0.0, emit=srgb("#ffc27a"), strength=2.4),
    "heat_glow": mat("ark_heater_glow", srgb("#ff8a3a"), 0.5, 0.0, emit=srgb("#ff6a1f"), strength=3.0),
    "screen": mat("ark_screen", srgb("#0d2b30"), 0.2, 0.1, emit=srgb("#1c7a78"), strength=0.8),
    "screen_hi": mat("ark_screen_line", srgb("#9ff6e8"), 0.3, 0.0, emit=srgb("#7df0dc"), strength=2.0),
    "ice": mat("ark_ice", srgb("#d8efff"), 0.12, 0.1, alpha=0.82),
    "col": mat("ark_col", srgb("#ff00ff"), 1.0, 0.0),
})

objs = []
GROUP = ["body"]


def group(name):
    GROUP[0] = name


def link(o, m, smooth=True, sub=0):
    if o.data.materials:
        o.data.materials.clear()
    o.data.materials.append(M[m])
    if sub:
        md = o.modifiers.new("sub", "SUBSURF")
        md.levels = sub
        md.render_levels = sub
    if smooth:
        for p in o.data.polygons:
            p.use_smooth = True
    o["grp"] = GROUP[0]
    objs.append(o)
    return o


def lathe_x(name, prof, m, seg=40, loc=(0, 0, 0), scale_yz=(1, 1)):
    """Revolve [(x, r)] about the x axis."""
    me = bpy.data.meshes.new(name)
    verts, faces = [], []
    n = len(prof)
    for i in range(seg):
        a = i / seg * math.tau
        for x, r in prof:
            verts.append((x, r * math.cos(a) * scale_yz[0], r * math.sin(a) * scale_yz[1]))
    for i in range(seg):
        j = (i + 1) % seg
        for k in range(n - 1):
            faces.append((i * n + k, i * n + k + 1, j * n + k + 1, j * n + k))
    me.from_pydata(verts, [], faces)
    me.update()
    o = bpy.data.objects.new(name, me)
    o.location = loc
    scene.collection.objects.link(o)
    return link(o, m)


def lathe_z(name, prof, m, seg=32, loc=(0, 0, 0)):
    """Revolve [(r, z)] about the z axis."""
    me = bpy.data.meshes.new(name)
    verts, faces = [], []
    n = len(prof)
    for i in range(seg):
        a = i / seg * math.tau
        for r, z in prof:
            verts.append((r * math.cos(a), r * math.sin(a), z))
    for i in range(seg):
        j = (i + 1) % seg
        for k in range(n - 1):
            faces.append((i * n + k, i * n + k + 1, j * n + k + 1, j * n + k))
    me.from_pydata(verts, [], faces)
    me.update()
    o = bpy.data.objects.new(name, me)
    o.location = loc
    scene.collection.objects.link(o)
    return link(o, m)


def rbox(name, size, loc, m, bevel=0.1, rot=(0, 0, 0), seg=3):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        b = o.modifiers.new("bev", "BEVEL")
        b.width = bevel
        b.segments = seg
        b.limit_method = "NONE"
    return link(o, m)


def cyl(name, r, depth, loc, m, rot=(0, 0, 0), verts=24):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, location=loc, rotation=rot, vertices=verts)
    o = bpy.context.active_object
    o.name = name
    b = o.modifiers.new("bev", "BEVEL")
    b.width = min(r, depth) * 0.15
    b.segments = 2
    return link(o, m)


def sphere(name, r, loc, m, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=24, ring_count=12)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return link(o, m)


def tube(name, pts, r, m, seg=10):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = r
    cu.bevel_resolution = 1
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for p, c in zip(sp.points, pts):
        p.co = (*c, 1)
    o = bpy.data.objects.new(name, cu)
    scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.convert(target="MESH")
    o = bpy.context.active_object
    return link(o, m)


# ------------------------------------------------------------------ lift envelope
import bmesh
EZ = 6.4          # envelope axis height above the deck
L = 15.0
def env_r(t):     # t 0 (tail) .. 1 (nose)
    nose = math.sqrt(max(0.0, 1 - ((t - 0.62) / 0.38) ** 2)) if t > 0.62 else 1.0
    tail = (t / 0.62) ** 0.55 if t < 0.62 else 1.0
    return 2.55 * min(nose, 0.18 + 0.82 * tail)
prof = []
for i in range(49):
    t = i / 48
    prof.append((-L * 0.55 + t * L, max(0.0, env_r(t))))
prof[0] = (prof[0][0], 0.0)
prof[-1] = (prof[-1][0], 0.0)
lathe_x("ark_envelope", prof, "hull", seg=64, loc=(0, 0, EZ), scale_yz=(1.0, 0.92))

# teal bands, fine panel seams and an ochre dorsal stripe
for bx in (3.3, -1.2):
    t = (bx + L * 0.55) / L
    r = env_r(t) + 0.025
    lathe_x(f"ark_band{bx}", [(bx - 0.22, r - 0.01), (bx - 0.2, r), (bx + 0.2, r), (bx + 0.22, r - 0.01)], "teal", seg=64,
            loc=(0, 0, EZ), scale_yz=(1.0, 0.92))
for bx in (-5.4, -3.4, 0.9, 5.0):
    r = env_r((bx + L * 0.55) / L) + 0.006
    lathe_x(f"ark_seam{bx}", [(bx - 0.03, r - 0.006), (bx - 0.02, r), (bx + 0.02, r), (bx + 0.03, r - 0.006)], "steel",
            seg=64, loc=(0, 0, EZ), scale_yz=(1.0, 0.92))
for ang in (math.radians(14), math.radians(166), math.radians(-38), math.radians(218)):
    pts = []
    for i in range(36):
        t = 0.1 + i / 35 * 0.82
        r = env_r(t) + 0.004
        pts.append((-L * 0.55 + t * L, math.cos(ang) * r, EZ + math.sin(ang) * r * 0.92))
    tube(f"ark_long{ang}", pts, 0.022, "steel", seg=6)
strip = []
for i in range(30):
    t = 0.12 + i / 29 * 0.8
    x = -L * 0.55 + t * L
    strip.append((x, 0, EZ + env_r(t) * 0.92 + 0.02))
tube("ark_dorsal", strip, 0.09, "ochre")

# ------------------------------------------------------------------ gondola: a lofted hull with a walk-in cabin
GZ = 2.8           # cross-section centre height
GA, GB, GN = 1.55, 1.25, 3.0      # half width, half height, superellipse exponent
FLOOR, CEIL = 1.75, 3.82
CAB_X0, CAB_X1 = -2.2, 2.35
THICK = 0.09
HATCH = (-0.2, 1.0, FLOOR, 3.62)  # x0, x1, z0, z1 (on the -y flank)
WIN_Z = (2.62, 3.2)
WINS = {1: [(-1.62, -1.02), (-0.82, -0.22), (-0.02, 0.58), (0.78, 1.38), (1.58, 2.12)],
        -1: [(-1.62, -1.02), (-0.82, -0.36), (1.22, 1.62), (1.76, 2.12)]}


def taper(x):
    if x > 2.4:
        s = min(1.0, (x - 2.4) / 1.6)
        return max(0.02, math.sqrt(max(0.0, 1 - s * s)))
    if x < -2.4:
        s = min(1.0, (-2.4 - x) / 1.5)
        return max(0.02, math.sqrt(max(0.0, 1 - s * s)))
    return 1.0


def spt(a, b, t):
    c, s = math.cos(t), math.sin(t)
    return (a * math.copysign(abs(c) ** (2 / GN), c), b * math.copysign(abs(s) ** (2 / GN), s))


def theta_for_z(z, b):
    r = max(-1.0, min(1.0, (z - GZ) / b))
    return math.asin(math.copysign(abs(r) ** (GN / 2), r))


def stations(x0, x1, extra):
    xs = {round(x0 + (x1 - x0) * i / 34, 4) for i in range(35)}
    for e in extra:
        if x0 - 1e-6 <= e <= x1 + 1e-6:
            xs = {v for v in xs if abs(v - e) > 0.05}
            xs.add(round(e, 4))
    return sorted(xs)


EDGE_X = [v for w in WINS.values() for p in w for v in p] + [HATCH[0], HATCH[1], CAB_X0, CAB_X1]


def thetas():
    base = [i / 72 * math.tau for i in range(72)]
    special = []
    for z in (WIN_Z[0], WIN_Z[1], HATCH[2], HATCH[3]):
        t = theta_for_z(z, GB)
        special += [t % math.tau, (math.pi - t) % math.tau]
    for s in special:
        base = [v for v in base if abs(v - s) > 0.03]
        base.append(s)
    return sorted(base)


TH = thetas()
XS = stations(-3.9, 4.0, EDGE_X)


def opening(xm, y, z):
    """Is the face centred here part of a window (returns 'win') or the hatch ('hatch')?"""
    side = 1 if y > 0 else -1
    if side < 0 and HATCH[0] < xm < HATCH[1] and HATCH[2] < z < HATCH[3] and abs(y) > 0.6:
        return "hatch"
    if WIN_Z[0] < z < WIN_Z[1]:
        for x0, x1 in WINS[side]:
            if x0 < xm < x1:
                return "win"
    return None


def mesh_obj(name, verts, faces, m, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    me.update()
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    return link(o, m, smooth=smooth)


def outer_pt(i, k):
    x = XS[i]
    f = taper(x)
    y, z = spt(GA * f, GB * f, TH[k])
    return (x, y, GZ + z)


def inner_pt(x, k):
    y, z = spt(GA - THICK, GB - THICK, TH[k])
    return (x, y, min(CEIL, max(FLOOR, GZ + z)))


def loft(name, xs, ptf, m, holes, flip=False):
    """Quads between consecutive stations; `holes` picks the faces to leave open. Returns (object, hole faces)."""
    n = len(TH)
    verts = [ptf(i, k) for i in range(len(xs)) for k in range(n)]
    faces, open_faces = [], {"win": [], "hatch": []}
    for i in range(len(xs) - 1):
        for k in range(n):
            j = (k + 1) % n
            f = (i * n + k, i * n + j, (i + 1) * n + j, (i + 1) * n + k)
            if flip:
                f = f[::-1]
            c = [sum(verts[v][d] for v in f) / 4 for d in range(3)]
            h = holes((xs[i] + xs[i + 1]) / 2, c[1], c[2])
            if h:
                open_faces[h].append([verts[v] for v in f])
            else:
                faces.append(f)
    return mesh_obj(name, verts, faces, m), open_faces


_, holes_out = loft("ark_gondola", XS, outer_pt, "graphite", opening)
# glass in the window openings
gv, gf = [], []
for quad in holes_out["win"]:
    base = len(gv)
    gv += [(p[0], p[1] * 0.985, p[2]) for p in quad]
    gf.append((base, base + 1, base + 2, base + 3))
mesh_obj("ark_windows", gv, gf, "glass")

group("cabin")
IXS = stations(CAB_X0, CAB_X1, EDGE_X)
loft("ark_inner", IXS, lambda i, k: inner_pt(IXS[i], k), "int_wall", opening, flip=True)


def end_cap(x, name, m, nose):
    n = len(TH)
    ring = [inner_pt(x, k) for k in range(n)]
    pts = []
    for p in ring:
        if not pts or (abs(p[1] - pts[-1][1]) + abs(p[2] - pts[-1][2])) > 1e-4:
            pts.append(p)
    f = tuple(range(len(pts)))
    mesh_obj(name, pts, [f if not nose else f[::-1]], m, smooth=False)


end_cap(CAB_X0, "ark_bulk_aft", "int_wall", False)
end_cap(CAB_X1, "ark_bulk_fwd", "int_trim", True)

# window reveals join the two skins, so no gap shows through the wall
for side, wins in WINS.items():
    for x0, x1 in wins:
        for (za, zb, xa, xb) in ((WIN_Z[0], WIN_Z[0], x0, x1), (WIN_Z[1], WIN_Z[1], x0, x1)):
            t = theta_for_z(za, GB)
            yo = spt(GA, GB, t)[0] * side
            yi = spt(GA - THICK, GB - THICK, theta_for_z(za, GB - THICK))[0] * side
            mesh_obj("ark_reveal", [(xa, yo, za), (xb, yo, za), (xb, yi, za), (xa, yi, za)], [(0, 1, 2, 3)], "int_trim",
                     smooth=False)
        for x in (x0, x1):
            zs = [WIN_Z[0] + (WIN_Z[1] - WIN_Z[0]) * i / 4 for i in range(5)]
            vs = []
            for z in zs:
                vs.append((x, spt(GA, GB, theta_for_z(z, GB))[0] * side, z))
                vs.append((x, spt(GA - THICK, GB - THICK, theta_for_z(z, GB - THICK))[0] * side, z))
            mesh_obj("ark_reveal", vs, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(4)], "int_trim", smooth=False)
        # outer frame and inner frame around each window
        for a, b, nm, r, mm in ((GA + 0.012, GB, "ark_winframe", 0.035, "teal"), (GA - THICK - 0.008, GB - THICK, "ark_winframe_in", 0.028, "int_trim")):
            pts = []
            zs = [WIN_Z[0] + (WIN_Z[1] - WIN_Z[0]) * i / 4 for i in range(5)]
            def py(z):
                return spt(a, b, theta_for_z(z, b))[0] * side
            pts += [(x0, py(z), z) for z in zs]
            pts += [(x1, py(z), z) for z in reversed(zs)]
            pts.append(pts[0])
            if nm == "ark_winframe":
                group("body")
            tube(nm, pts, r, mm, seg=8)
            group("cabin")

group("body")
# cockpit canopy over the nose, with a teal rim
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.95, location=(3.3, 0, 3.08), segments=36, ring_count=18)
cp = bpy.context.active_object
cp.name = "ark_cockpit"
cp.scale = (0.98, 0.92, 0.68)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
link(cp, "glass")
lathe_x("ark_cockpit_rim", [(2.74, 0.9), (2.8, 0.98), (2.9, 0.9)], "teal", seg=40,
        loc=(0, 0, 3.08), scale_yz=(1.06, 0.8))
# ochre seam and dark belly plate along the gondola
for sy in (1, -1):
    pts = []
    for x in stations(-3.6, 3.7, []):
        f = taper(x)
        y, z = spt(GA * f + 0.01, GB * f, theta_for_z(GZ - 0.55, GB))
        if not (sy < 0 and HATCH[0] - 0.2 < x < HATCH[1] + 0.2):
            pts.append((x, sy * y, GZ + z * f))
        elif len(pts) > 1:
            tube(f"ark_keelline{sy}a", pts, 0.05, "ochre", seg=8)
            pts = []
    if len(pts) > 1:
        tube(f"ark_keelline{sy}b", pts, 0.05, "ochre", seg=8)
rbox("ark_belly", (4.6, 1.7, 0.14), (0, 0, 1.55), "steel", bevel=0.06)
# fairing joining the gondola to the envelope
rbox("ark_pylon", (5.2, 1.0, 0.9), (0.0, 0, 4.42), "graphite", bevel=0.34, seg=4)

# hatch porch: jambs, header and sill carrying the floor out to the ramp hinge
HX0, HX1 = HATCH[0], HATCH[1]
HINGE_Y = -1.72
for x in (HX0 - 0.08, HX1 + 0.08):
    rbox("ark_jamb", (0.16, 0.62, 2.0), (x, -1.42, FLOOR + 0.94), "teal", bevel=0.05)
rbox("ark_header", (HX1 - HX0 + 0.34, 0.66, 0.2), ((HX0 + HX1) / 2, -1.42, HATCH[3] + 0.1), "teal", bevel=0.07)
rbox("ark_porch_lamp", (0.5, 0.05, 0.07), ((HX0 + HX1) / 2, HINGE_Y - 0.03, HATCH[3] + 0.1), "ceil_glow", bevel=0.02)
rbox("ark_sill", (HX1 - HX0 + 0.3, 0.72, 0.12), ((HX0 + HX1) / 2, -1.36, FLOOR - 0.06), "steel", bevel=0.03)

# ------------------------------------------------------------------ boarding ramp: two folding halves
RAMP_L = 1.85
def ramp_half(name, y0, z0, below):
    """Flat, pointing -y from (y0, z0): deck plate, grip bars, side rails and a ram."""
    zc = z0 - 0.035 if not below else z0 + 0.035
    xm, w = (HX0 + HX1) / 2, HX1 - HX0 - 0.02
    rbox(f"{name}_plate", (w, RAMP_L - 0.02, 0.07), (xm, y0 - RAMP_L / 2, zc), "steel", bevel=0.02)
    for i in range(7):
        rbox(f"{name}_grip{i}", (w - 0.16, 0.06, 0.028), (xm, y0 - 0.16 - i * 0.26, z0 + 0.012), "graphite", bevel=0.01)
    for sx in (-w / 2 + 0.03, w / 2 - 0.03):
        rbox(f"{name}_edge{sx}", (0.07, RAMP_L - 0.04, 0.09), (xm + sx, y0 - RAMP_L / 2, z0 + 0.01), "ochre", bevel=0.025)
    rbox(f"{name}_lit", (w - 0.3, 0.035, 0.02), (xm, y0 - RAMP_L + 0.1, z0 + 0.028), "ceil_glow", bevel=0.008)

group("ramp_a")
ramp_half("rampa", HINGE_Y, FLOOR, False)
for x in (HX0 + 0.02, HX1 - 0.02):
    cyl("ark_hinge", 0.07, 0.14, (x, HINGE_Y, FLOOR - 0.05), "graphite", rot=(0, math.pi / 2, 0), verts=14)
group("ramp_b")
ramp_half("rampb", HINGE_Y - RAMP_L, FLOOR, False)

# ------------------------------------------------------------------ cabin interior
group("cabin")
rbox("ark_floor", (CAB_X1 - CAB_X0, 2.3, 0.06), ((CAB_X0 + CAB_X1) / 2, -0.02, FLOOR - 0.018), "int_floor", bevel=0.0)
for i in range(12):
    rbox(f"ark_floorseam{i}", (0.02, 2.2, 0.008), (CAB_X0 + 0.25 + i * 0.37, 0.0, FLOOR + 0.011), "int_trim", bevel=0.0)
for sy in (1, -1):
    rbox(f"ark_floorstripe{sy}", (CAB_X1 - CAB_X0 - 0.2, 0.05, 0.01), ((CAB_X0 + CAB_X1) / 2, sy * 0.62, FLOOR + 0.014), "ochre", bevel=0.0)
# ribs follow the wall section
def rib(x):
    pts = [inner_pt(x, k) for k in range(len(TH))]
    pts = sorted([p for p in pts if p[2] > FLOOR + 0.02], key=lambda p: (math.atan2(p[2] - GZ, p[1]) + math.pi / 2) % (2 * math.pi))  # start at the keel
    seg = [(p[0], p[1] * 0.975, p[2] - (0.03 if p[2] > CEIL - 0.05 else 0)) for p in pts]
    run = []
    for p in seg:
        if x > HX0 - 0.1 and x < HX1 + 0.1 and p[1] < -0.6 and p[2] < HATCH[3]:
            if len(run) > 1:
                tube("ark_rib", run, 0.035, "int_trim", seg=8)
            run = []
        else:
            run.append(p)
    if len(run) > 1:
        tube("ark_rib", run, 0.035, "int_trim", seg=8)
for x in (-1.72, -0.92, 0.68, 1.48):
    rib(x)
# ceiling light strips
for y in (-0.38, 0.38):
    rbox("ark_ceil_frame", (3.2, 0.2, 0.05), (0.05, y, CEIL - 0.025), "int_trim", bevel=0.015)
    rbox("ark_ceil_lamp", (3.05, 0.11, 0.03), (0.05, y, CEIL - 0.058), "ceil_glow", bevel=0.01)
# bunk along the aft bulkhead
rbox("ark_bunk_base", (0.8, 1.96, 0.3), (CAB_X0 + 0.42, 0.0, FLOOR + 0.16), "wood", bevel=0.03)
for i in range(3):
    rbox(f"ark_drawer{i}", (0.02, 0.56, 0.18), (CAB_X0 + 0.83, -0.64 + i * 0.64, FLOOR + 0.16), "int_trim", bevel=0.008)
    rbox(f"ark_drawerpull{i}", (0.02, 0.16, 0.025), (CAB_X0 + 0.845, -0.64 + i * 0.64, FLOOR + 0.2), "steel", bevel=0.006)
rbox("ark_mattress", (0.76, 1.9, 0.14), (CAB_X0 + 0.42, 0.0, FLOOR + 0.38), "linen", bevel=0.06, seg=4)
rbox("ark_blanket", (0.8, 1.2, 0.09), (CAB_X0 + 0.42, -0.34, FLOOR + 0.45), "cloth", bevel=0.04, seg=4)
rbox("ark_blanket_stripe", (0.81, 0.14, 0.095), (CAB_X0 + 0.42, -0.1, FLOOR + 0.452), "cloth2", bevel=0.04, seg=4)
rbox("ark_pillow", (0.5, 0.36, 0.13), (CAB_X0 + 0.42, 0.7, FLOOR + 0.5), "linen", bevel=0.07, seg=4)
# shelf above the bunk with jars of seed
rbox("ark_shelf", (0.26, 1.7, 0.035), (CAB_X0 + 0.14, 0.0, 3.05), "wood", bevel=0.01)
for i, (y, h, m_) in enumerate(((-0.66, 0.2, "seed"), (-0.44, 0.16, "cloth2"), (-0.2, 0.22, "seed"), (0.42, 0.14, "cloth"), (0.66, 0.2, "seed"))):
    cyl(f"ark_jar{i}", 0.075, h, (CAB_X0 + 0.14, y, 3.07 + h / 2), "glass" if m_ == "seed" else m_, verts=18)
    if m_ == "seed":
        cyl(f"ark_jarfill{i}", 0.05, h * 0.6, (CAB_X0 + 0.14, y, 3.07 + h * 0.32), "cloth", verts=14)
    cyl(f"ark_jarlid{i}", 0.08, 0.025, (CAB_X0 + 0.14, y, 3.075 + h), "wood", verts=18)
rbox("ark_book_a", (0.18, 0.05, 0.24), (CAB_X0 + 0.14, 0.1, 3.19), "cloth2", bevel=0.008)
rbox("ark_book_b", (0.18, 0.045, 0.21), (CAB_X0 + 0.14, 0.17, 3.17), "ochre", bevel=0.008)

# the hold: three lockers along the +y wall
for i in range(3):
    x = -1.05 + i * 0.5
    rbox(f"ark_locker{i}", (0.47, 0.34, 1.02), (x, 0.99, FLOOR + 0.52), "int_trim", bevel=0.035)
    rbox(f"ark_lockerdoor{i}", (0.4, 0.04, 0.9), (x, 0.815, FLOOR + 0.52), "hull", bevel=0.03)
    rbox(f"ark_lockerband{i}", (0.4, 0.012, 0.14), (x, 0.79, FLOOR + 0.84), "teal", bevel=0.004)
    rbox(f"ark_lockerpull{i}", (0.035, 0.035, 0.22), (x + 0.13, 0.775, FLOOR + 0.52), "steel", bevel=0.01)
    sphere(f"ark_lockerled{i}", 0.016, (x - 0.13, 0.785, FLOOR + 0.84), "seed")
    for j in range(3):
        rbox(f"ark_vent{i}{j}", (0.22, 0.01, 0.016), (x, 0.792, FLOOR + 0.17 + j * 0.05), "graphite", bevel=0.0)
rbox("ark_lockertop", (1.56, 0.36, 0.05), (-0.55, 0.98, FLOOR + 1.06), "wood", bevel=0.012)
rbox("ark_crate_a", (0.36, 0.28, 0.24), (-0.9, 1.0, FLOOR + 1.21), "cloth2", bevel=0.05)
cyl("ark_bedroll", 0.11, 0.5, (-0.34, 1.02, FLOOR + 1.2), "cloth", rot=(0, math.pi / 2, 0), verts=20)
for x in (-0.48, -0.2):
    cyl("ark_bedstrap", 0.118, 0.035, (x, 1.02, FLOOR + 1.2), "wood", rot=(0, math.pi / 2, 0), verts=20)
# the warm heart of the cabin: a small radiant heater
rbox("ark_heater", (0.56, 0.24, 0.7), (0.9, 1.04, FLOOR + 0.37), "graphite", bevel=0.09, seg=4)
for j in range(5):
    cyl(f"ark_coil{j}", 0.022, 0.4, (0.9, 0.905, FLOOR + 0.2 + j * 0.095), "heat_glow", rot=(0, math.pi / 2, 0), verts=10)
for j in range(4):
    rbox(f"ark_guard{j}", (0.012, 0.012, 0.5), (0.74 + j * 0.107, 0.87, FLOOR + 0.39), "steel", bevel=0.0)
tube("ark_flue", [(0.9, 1.08, FLOOR + 0.72), (0.9, 1.12, FLOOR + 1.0), (0.9, 1.0, CEIL - 0.3), (0.9, 0.85, CEIL - 0.02)], 0.05, "steel")
cyl("ark_kettle", 0.09, 0.14, (0.78, 1.02, FLOOR + 0.8), "ochre", verts=20)
tube("ark_kettle_h", [(0.71, 1.02, FLOOR + 0.87), (0.73, 1.02, FLOOR + 0.95), (0.83, 1.02, FLOOR + 0.95), (0.85, 1.02, FLOOR + 0.87)], 0.012, "graphite", seg=8)
# chart console against the forward bulkhead
cx = CAB_X1
rbox("ark_console_base", (0.34, 1.3, 0.82), (cx - 0.19, 0.12, FLOOR + 0.41), "int_trim", bevel=0.05)
rbox("ark_console_top", (0.52, 1.42, 0.07), (cx - 0.28, 0.12, FLOOR + 0.86), "wood", bevel=0.018)
rbox("ark_screen_frame", (0.09, 1.12, 0.66), (cx - 0.09, 0.12, FLOOR + 1.36), "graphite", bevel=0.035)
rbox("ark_screen_face", (0.02, 1.0, 0.54), (cx - 0.14, 0.12, FLOOR + 1.36), "screen", bevel=0.0)
def chart_line(pts, r=0.006):
    tube("ark_chartline", [(cx - 0.153, 0.12 - u, FLOOR + 1.36 + v) for u, v in pts], r, "screen_hi", seg=6)
chart_line([(-0.44, -0.18), (-0.3, -0.12), (-0.22, -0.2), (-0.08, -0.16), (0.02, -0.22), (0.2, -0.14), (0.3, -0.2), (0.44, -0.16)])
chart_line([(-0.4, 0.14), (-0.28, 0.2), (-0.16, 0.1), (-0.04, 0.18), (0.1, 0.12), (0.24, 0.22), (0.4, 0.18)], 0.004)
for k in range(10):
    u = -0.3 + k * 0.062
    chart_line([(u, -0.1 + 0.02 * k), (u + 0.03, -0.09 + 0.022 * k)], 0.008)
for u, v in ((-0.34, -0.11), (0.32, 0.11)):
    sphere("ark_chartdot", 0.028, (cx - 0.155, 0.12 - u, FLOOR + 1.36 + v), "screen_hi", scale=(0.4, 1, 1))
for i in range(6):
    sphere(f"ark_key{i}", 0.022, (cx - 0.36, -0.28 + i * 0.075, FLOOR + 0.9), "seed" if i % 3 == 0 else ("nav_r" if i == 5 else "ochre"))
cyl("ark_mug", 0.045, 0.09, (cx - 0.3, 0.55, FLOOR + 0.94), "cloth2", verts=16)
# a stool at the console
cyl("ark_stool", 0.19, 0.07, (cx - 0.82, 0.3, FLOOR + 0.5), "cloth2", verts=24)
cyl("ark_stool_leg", 0.035, 0.46, (cx - 0.82, 0.3, FLOOR + 0.25), "steel", verts=12)
cyl("ark_stool_foot", 0.16, 0.035, (cx - 0.82, 0.3, FLOOR + 0.02), "graphite", verts=24)
# a framed photo of the Vault and a coat on a hook by the hatch
rbox("ark_frame", (0.34, 0.03, 0.26), (1.6, -1.35, 2.3), "wood", bevel=0.008)
rbox("ark_photo", (0.29, 0.008, 0.21), (1.6, -1.332, 2.3), "cloth", bevel=0.0)
tube("ark_coat", [(-0.62, -1.33, 3.2), (-0.62, -1.29, 3.0), (-0.64, -1.27, 2.5)], 0.11, "cloth", seg=12)
sphere("ark_coat_hood", 0.11, (-0.62, -1.3, 3.18), "cloth", scale=(1, 0.7, 1.1))
sphere("ark_coat_hook", 0.025, (-0.62, -1.38, 3.34), "steel")

# ------------------------------------------------------------------ ducted fans on swept pylons (tilt and spin)
FANS = {"fp": (3.6, 1), "fn": (3.6, -1), "bp": (-3.0, 1), "bn": (-3.0, -1)}
FAN_PIVOT = {}
for key, (sx, sy) in FANS.items():
    y = sy * 4.1
    z = EZ - 1.0
    FAN_PIVOT[key] = (sx, y, z)
    group("body")
    tube(f"ark_fanarm{key}", [(sx - 0.2, sy * 1.6, EZ - 0.6), (sx, sy * 3.0, z + 0.05), (sx, y - sy * 0.92, z)], 0.16, "graphite")
    group("fan_" + key)
    lathe_x(f"ark_duct{key}", [(-0.55, 0.78), (-0.5, 0.92), (0.4, 0.95), (0.55, 0.85), (0.5, 0.74),
                              (-0.5, 0.72), (-0.55, 0.78)], "hull", seg=40, loc=(sx, y, z))
    lathe_x(f"ark_ductlip{key}", [(0.42, 0.955), (0.46, 0.975), (0.56, 0.9), (0.52, 0.86)], "teal", seg=40, loc=(sx, y, z))
    lathe_x(f"ark_ductglow{key}", [(-0.5, 0.735), (-0.46, 0.73), (-0.42, 0.737)], "screen_hi", seg=40, loc=(sx, y, z))
    for a in (0.0, math.pi / 2, math.pi, 3 * math.pi / 2):
        tube(f"ark_stator{key}{a}", [(sx - 0.3, y, z), (sx - 0.3, y + math.cos(a) * 0.75, z + math.sin(a) * 0.75)], 0.03, "graphite", seg=6)
    group("rotor_" + key)
    cyl(f"ark_hub{key}", 0.2, 0.62, (sx + 0.05, y, z), "steel", rot=(0, math.pi / 2, 0), verts=18)
    sphere(f"ark_spinner{key}", 0.19, (sx + 0.38, y, z), "ochre", scale=(1.2, 1, 1))
    for b in range(6):
        a = b / 6 * math.tau
        rbox(f"ark_blade{key}{b}", (0.045, 0.55, 0.19), (sx + 0.05, y + math.cos(a) * 0.43, z + math.sin(a) * 0.43),
             "steel", bevel=0.018, rot=(a, 0.0, 0.42))
    group("blink")
    sphere(f"ark_nav{key}", 0.075, (sx + 0.0, y + sy * 0.97, z), "nav_g" if sy > 0 else "nav_r")

# ------------------------------------------------------------------ tail fins (cruciform, swept)
group("body")
TX = -L * 0.55 + 2.1
def hull_r(x):
    return env_r((x + L * 0.55) / L)
def fin(name, ang, span, m, thick=0.16):
    bm = bmesh.new()
    outline = [(-1.6, 0.0), (1.4, 0.0), (-1.2, span), (-2.3, span)]
    rows = []
    for side in (-1, 1):
        rows.append([bm.verts.new((x, side * thick * (1 - 0.55 * h / span) / 2, h)) for (x, h) in outline])
    bm.faces.new(rows[0][::-1])
    bm.faces.new(rows[1])
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((rows[0][i], rows[0][j], rows[1][j], rows[1][i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    bv = o.modifiers.new("bev", "BEVEL")
    bv.width = 0.06
    bv.segments = 3
    link(o, m)
    r0 = hull_r(TX) - 0.35
    o.rotation_euler = (ang - math.pi / 2, 0, 0)
    o.location = (TX, math.cos(ang) * r0, EZ + math.sin(ang) * r0 * 0.92)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=False)
    o.select_set(False)
    return o
fin("ark_fin_top", math.pi / 2, 2.3, "teal")
fin("ark_fin_l", math.radians(-30), 1.9, "teal")
fin("ark_fin_r", math.radians(210), 1.9, "teal")
group("blink")
sphere("ark_strobe", 0.11, (TX - 1.8, 0, EZ + 0.92 * (hull_r(TX) - 0.35) + 2.35), "strobe")
sphere("ark_nose_strobe", 0.09, (L * 0.45 + 0.02, 0, EZ), "strobe")

# ------------------------------------------------------------------ seed-pod racks under the windows
group("body")
for sy in (1, -1):
    rbox(f"ark_rack{sy}", (2.3, 0.2, 0.42), (-1.62, sy * 1.55, 2.1), "steel", bevel=0.06)
    for i in range(5):
        x = -2.55 + i * 0.45
        cyl(f"ark_pod{sy}{i}", 0.15, 0.36, (x, sy * 1.68, 2.1), "seed", verts=18)
        cyl(f"ark_podcap{sy}{i}", 0.17, 0.055, (x, sy * 1.68, 2.31), "graphite", verts=18)
        cyl(f"ark_podfoot{sy}{i}", 0.17, 0.055, (x, sy * 1.68, 1.9), "graphite", verts=18)

# ------------------------------------------------------------------ crawler-track legs (each folds at the hip)
LEGS = {"fp": (1, 1), "fn": (1, -1), "bp": (-1, 1), "bn": (-1, -1)}
LEG_PIVOT = {}
for key, (fx, fy) in LEGS.items():
    top = (fx * 2.02, fy * 1.55, 1.98)
    knee = (fx * 2.5, fy * 2.14, 1.3)
    foot = (fx * 2.62, fy * 2.24, 0.56)
    LEG_PIVOT[key] = top
    group("body")
    rbox(f"ark_hipmount{key}", (0.6, 0.2, 0.46), (fx * 2.02, fy * 1.42, 2.0), "graphite", bevel=0.14)
    group("leg_" + key)
    cyl(f"ark_hip{key}", 0.2, 0.42, top, "ochre", rot=(math.pi / 2, 0, 0), verts=20)
    tube(f"ark_leg{key}", [top, knee, foot], 0.14, "steel")
    mid = (Vector(top) + Vector(knee)) / 2
    d = Vector(knee) - Vector(top)
    cover = rbox(f"ark_legcover{key}", (0.32, 0.32, d.length * 0.7), tuple(mid), "graphite", bevel=0.1,
                 rot=tuple(Vector((0, 0, 1)).rotation_difference(d.normalized()).to_euler()))
    tube(f"ark_piston{key}", [(top[0] - fx * 0.14, top[1], top[2] - 0.2), (foot[0] - fx * 0.14, foot[1] - fy * 0.14, foot[2] + 0.12)], 0.05, "hull", seg=10)
    sphere(f"ark_knee{key}", 0.17, knee, "graphite")
    rbox(f"ark_track{key}", (1.56, 0.44, 0.46), (foot[0], foot[1], 0.24), "rubber", bevel=0.2, seg=4)
    for i in range(11):
        rbox(f"ark_tread{key}{i}", (0.07, 0.47, 0.035), (foot[0] - 0.6 + i * 0.12, foot[1], 0.012), "rubber", bevel=0.01)
    for wx in (-0.52, 0.0, 0.52):
        cyl(f"ark_wheel{key}{wx}", 0.17, 0.48, (foot[0] + wx, foot[1], 0.25), "steel", rot=(math.pi / 2, 0, 0), verts=18)
        cyl(f"ark_cap{key}{wx}", 0.06, 0.52, (foot[0] + wx, foot[1], 0.25), "ochre", rot=(math.pi / 2, 0, 0), verts=12)
    rbox(f"ark_trackplate{key}", (1.22, 0.05, 0.22), (foot[0], foot[1] + fy * 0.25, 0.3), "teal", bevel=0.02)

# ------------------------------------------------------------------ rime and icicles (shown in the cold)
group("icicles")
import random
rnd = random.Random(7)
def icicle(x, y, z, length, r):
    bpy.ops.mesh.primitive_cone_add(radius1=0.0, radius2=r, depth=length, location=(x, y, z - length / 2), vertices=7)
    o = bpy.context.active_object
    o.name = "ark_icicle"
    link(o, "ice", smooth=False)
for sy in (1, -1):
    for i in range(46):
        x = rnd.uniform(-6.2, 5.4)
        ang = math.radians(rnd.uniform(-48, -30))
        r = env_r((x + L * 0.55) / L)
        y = sy * math.cos(ang) * r * 0.99
        z = EZ + math.sin(ang) * r * 0.92 + 0.03
        icicle(x, y, z, rnd.uniform(0.12, 0.55), rnd.uniform(0.025, 0.055))
for key, (sx, sy) in FANS.items():
    for i in range(9):
        a = rnd.uniform(-0.6, 0.6)
        icicle(sx + rnd.uniform(-0.45, 0.45), sy * 4.1 + math.sin(a) * 0.93, EZ - 1.0 - math.cos(a) * 0.93, rnd.uniform(0.08, 0.34), 0.03)
for i in range(16):
    x = rnd.uniform(-2.2, 2.3)
    sy = rnd.choice((1, -1))
    if sy < 0 and HX0 - 0.4 < x < HX1 + 0.4:
        continue
    icicle(x, sy * 1.45, 1.86, rnd.uniform(0.06, 0.2), 0.022)
for i in range(7):
    icicle(rnd.uniform(HX0 - 0.2, HX1 + 0.2), HINGE_Y - 0.02, HATCH[3] + 0.02, rnd.uniform(0.04, 0.12), 0.015)

# ------------------------------------------------------------------ finish: apply modifiers, join by group+material
bpy.ops.object.select_all(action="DESELECT")
for o in objs:
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    for md in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=md.name)
    o.select_set(False)
    o.data.validate()
by = {}
for o in objs:
    by.setdefault((o["grp"], o.data.materials[0].name), []).append(o)
parts = {}
for (grp, mname), lst in by.items():
    bpy.ops.object.select_all(action="DESELECT")
    for o in lst:
        o.select_set(True)
    bpy.context.view_layer.objects.active = lst[0]
    if len(lst) > 1:
        bpy.ops.object.join()
    j = bpy.context.active_object
    j.name = f"{grp}__{mname}"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    parts.setdefault(grp, []).append(j)

# ambient occlusion into one atlas (the cabin needs it most)
allp = [p for l in parts.values() for p in l]
bpy.ops.object.select_all(action="DESELECT")
for o in allp:
    for uv in list(o.data.uv_layers):
        o.data.uv_layers.remove(uv)
    o.data.uv_layers.new(name="UVMap")
    o.select_set(True)
bpy.context.view_layer.objects.active = allp[0]
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0015, area_weight=0.6)
bpy.ops.object.mode_set(mode="OBJECT")
AO_SIZE = 2048
img = bpy.data.images.new("ark_ao", AO_SIZE, AO_SIZE, alpha=False)
img.generated_color = (1, 1, 1, 1)
for m_ in M.values():
    nt = m_.node_tree
    node = nt.nodes.new("ShaderNodeTexImage")
    node.image = img
    nt.nodes.active = node
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 48
world = bpy.data.worlds.new("w")
scene.world = world
world.light_settings.distance = 0.55
scene.render.bake.margin = 3
bpy.ops.object.select_all(action="DESELECT")
# glass and ice do not occlude
hidden = [p for p in allp if any(k in p.name for k in ("ark_glass", "ark_ice"))]
for p in hidden:
    p.hide_render = True
bake = [p for p in allp if p not in hidden]
for o in bake:
    o.select_set(True)
bpy.context.view_layer.objects.active = bake[0]
bpy.ops.object.bake(type="AO", use_clear=False, margin=3)
img.filepath_raw = AO_PNG
img.file_format = "PNG"
img.save()
for p in hidden:
    p.hide_render = False
for m_ in M.values():
    for n in list(m_.node_tree.nodes):
        if n.type == "TEX_IMAGE":
            m_.node_tree.nodes.remove(n)

# ------------------------------------------------------------------ nodes: one empty per group, at its pivot
PIVOT = {"ramp_a": (0.4, HINGE_Y, FLOOR), "ramp_b": (0.4, HINGE_Y - RAMP_L, FLOOR - 0.07)}
for k, v in FAN_PIVOT.items():
    PIVOT["fan_" + k] = v
    PIVOT["rotor_" + k] = v
for k, v in LEG_PIVOT.items():
    PIVOT["leg_" + k] = v
root = bpy.data.objects.new("seed_ark", None)
scene.collection.objects.link(root)
nodes = {}
for grp in parts:
    e = bpy.data.objects.new(grp, None)
    scene.collection.objects.link(e)
    e.location = PIVOT.get(grp, (0, 0, 0))
    nodes[grp] = e
bpy.context.view_layer.update()
for grp, lst in parts.items():
    e = nodes[grp]
    parent = root
    if grp == "ramp_b":
        parent = nodes["ramp_a"]
    elif grp.startswith("rotor_"):
        parent = nodes["fan_" + grp[6:]]
    bpy.context.view_layer.update()
    mw = e.matrix_world.copy()
    e.parent = parent
    e.matrix_parent_inverse.identity()
    e.location = mw.translation - (Vector(PIVOT.get(parent.name, (0, 0, 0))) if parent is not root else Vector((0, 0, 0)))
    for p in lst:
        p.data.transform(__import__("mathutils").Matrix.Translation(-mw.translation))
        p.parent = e
tris = sum(sum(len(f.vertices) - 2 for f in p.data.polygons) for p in allp)
print("ARK_TRIS", tris)

bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_yup=True, export_apply=True)
print("ARK_EXPORTED", OUT)

if PREV:
    os.makedirs(PREV, exist_ok=True)
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (*srgb("#c9a27a"), 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.8
    bpy.ops.mesh.primitive_cylinder_add(radius=9.4, depth=0.6, location=(0, 0, -0.3), vertices=48)
    deck = bpy.context.active_object
    deck.data.materials.append(mat("deck", srgb("#4a4642"), 0.8))
    bpy.ops.object.light_add(type="SUN", location=(0, 0, 20), rotation=(math.radians(50), 0, math.radians(35)))
    bpy.context.active_object.data.energy = 4.0
    for x in (-0.9, 1.1):
        bpy.ops.object.light_add(type="POINT", location=(x, 0, 3.55))
        bpy.context.active_object.data.energy = 45
        bpy.context.active_object.data.color = (1.0, 0.8, 0.6)
    scene.cycles.samples = 24
    scene.render.resolution_x, scene.render.resolution_y = 1100, 640
    cam_d = bpy.data.cameras.new("cam")
    cam = bpy.data.objects.new("cam", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam
    ONLY = os.environ.get("PREV_ONLY", "").split(",")
    for name, loc, look, lens in (("hero", (14, -15, 6), (0, 0, 4), 34), ("rear", (-16, 9, 9), (0, 0, 4.5), 32),
                                  ("hatch", (3.5, -9, 2.6), (0.2, -1, 2.2), 32), ("cabin", (1.75, -0.45, 3.35), (-1.6, 0.35, 2.45), 16),
                                  ("cabin2", (-1.15, -0.35, 3.35), (2.3, 0.25, 2.6), 16)):
        if ONLY != [""] and name not in ONLY:
            continue
        cam.location = loc
        d = Vector(look) - Vector(loc)
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        cam_d.lens = lens
        scene.render.filepath = os.path.join(PREV, f"seed_ark_{name}.png")
        bpy.ops.render.render(write_still=True)
        print("ARK_PREVIEW", scene.render.filepath)
