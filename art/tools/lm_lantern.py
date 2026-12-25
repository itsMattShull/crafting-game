"""The Lantern (lighthouse): the approved v2 exterior, plus an inside to explore. blender -b --python lm_lantern.py
(or the bpy module). Ground floor hall, a spiral stair with two landings, the lamp room and the gallery round it.
Z-up metres; the door faces -Y. LM_FAST=1 bakes tiny textures for layout work (do not ship those)."""
import sys, os, math, bpy, random
import bmesh as _b
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lm_common import *
from mathutils import Vector
random.seed(11)
FAST = bool(os.environ.get('LM_FAST'))
k = Kit("lantern")
M = k.M
M.update(
    wall=make_mat("i_plaster", (0.46, 0.42, 0.35), 0.93, 0.0), iron=make_mat("i_iron", (0.17, 0.19, 0.18), 0.6, 0.35),
    wood=make_mat("i_wood", (0.30, 0.19, 0.10), 0.85, 0.0), brass=make_mat("i_brass", (0.50, 0.34, 0.11), 0.42, 0.75),
    paper=make_mat("i_paper", (0.72, 0.66, 0.50), 0.9, 0.0), cloth=make_mat("i_cloth", (0.20, 0.22, 0.17), 0.95, 0.0),
    rusted=make_mat("i_rust", (0.27, 0.11, 0.045), 0.85, 0.3), black=make_mat("i_black", (0.035, 0.037, 0.04), 0.55, 0.4),
    amber=make_mat("e_amber", (1, 0.68, 0.32), 0.3, 0, (1, 0.55, 0.2), 5.0),
    green=make_mat("e_green", (0.2, 1, 0.45), 0.3, 0, (0.15, 1, 0.35), 2.5),
    pane=make_mat("g_lamp_pane", (0.55, 0.72, 0.75), 0.05, 0.0, alpha=0.16),
    col=make_mat("col_invisible", (1, 0, 1), 1.0, 0.0),
)
SEG = 48

# ------------------------------------------------------------------ shape of the tower
HALL_Z = 3.1          # ground floor inside, level with the door landing
LZ = 31.62            # gallery and lamp room floor
WALL = 0.35
LAMP_R = 2.35         # glazed wall of the lamp room
NEWEL = 0.45          # central column the stair winds round

def ridge(z, w, h, r):
    return [(r, z - w), (r + h * 0.7, z - w * 0.55), (r + h, z), (r + h * 0.7, z + w * 0.55), (r, z + w)]

def shaft_r(z):
    t = (z - 8.2) / 22.8
    return 3.9 - 1.15 * t + 0.14 * math.sin(math.pi * t)

def inner_r(z):
    """Radius of the inside face of the wall at height z."""
    if z <= 5.0: return 4.15
    if z <= 8.0: return 4.15 - 0.1 * (z - 5.0) / 3.0
    if z <= 9.0: return 4.05 + (shaft_r(9.0) - WALL - 4.05) * (z - 8.0)
    return max(2.5, shaft_r(min(z, 29.6)) - WALL)

# ------------------------------------------------------------------ the stair's path
TH0 = math.radians(90)                      # the foot of the stair is at the back of the hall, opposite the door
SEGMENTS = [(630, True), (180, False), (630, True), (180, False), (540, True)]   # (degrees, climbs?)
TOTAL = sum(d for d, _ in SEGMENTS)
RISE = (LZ - HALL_Z) / sum(d for d, c in SEGMENTS if c)    # metres per degree of climbing

def stair_z(phi):
    z, at = HALL_Z, 0.0
    for d, climbs in SEGMENTS:
        if climbs: z += RISE * max(0.0, min(d, phi - at))
        at += d
    return z

def landing_span(n):
    at, found = 0.0, []
    for d, climbs in SEGMENTS:
        if not climbs: found.append((at, at + d))
        at += d
    return found[n]

def stair_outer(z):
    return min(3.3, inner_r(z) + 0.04)

# the stair comes up through the lamp room floor over this much of its last turn
HOLE_FROM = TH0 + math.radians(TOTAL - 150)
HOLE_TO = TH0 + math.radians(TOTAL)

# ------------------------------------------------------------------ mesh helpers
def mesh_obj(name, bm, mat, smooth=False):
    _b.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces: f.smooth = smooth
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); me.materials.append(M[mat]); k.col.objects.link(o); return o

def sector(name, r0, r1, a0, a1, z0, z1, mat, step=8.0, r1b=None, z0b=None, z1b=None):
    """Solid annular wedge from angle a0 to a1 (radians); the far end may differ in radius and height (ramps)."""
    bm = _b.new()
    n = max(1, int(math.ceil(math.degrees(a1 - a0) / step)))
    rings = []
    for i in range(n + 1):
        t = i / n; a = a0 + (a1 - a0) * t
        ro = r1 if r1b is None else r1 + (r1b - r1) * t
        lo = z0 if z0b is None else z0 + (z0b - z0) * t
        hi = z1 if z1b is None else z1 + (z1b - z1) * t
        c, s = math.cos(a), math.sin(a)
        rings.append([bm.verts.new((r0 * c, r0 * s, lo)), bm.verts.new((ro * c, ro * s, lo)),
                      bm.verts.new((ro * c, ro * s, hi)), bm.verts.new((r0 * c, r0 * s, hi))])
    for A, B in zip(rings, rings[1:]):
        for e in range(4): bm.faces.new((A[e], A[(e + 1) % 4], B[(e + 1) % 4], B[e]))
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    return mesh_obj(name, bm, mat)

def solid_lathe(name, prof, mat, seg=SEG):
    o = lathe(k, name, prof, mat, seg)
    return o

def apply_mods(o):
    bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = o; o.select_set(True)
    for md in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=md.name)

def cut(target, cutter, keep=False):
    """One boolean difference at a time: joined, overlapping cutters leave walls behind (the Pumphouse did)."""
    apply_mods(target); apply_mods(cutter)
    bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = target; target.select_set(True)
    m = target.modifiers.new("Cut", "BOOLEAN"); m.object = cutter; m.operation = 'DIFFERENCE'; m.solver = 'EXACT'
    bpy.ops.object.modifier_apply(modifier="Cut")
    if not keep: bpy.data.objects.remove(cutter, do_unlink=True)

def arch(w, h, n=8):
    pts = [(-w / 2, 0), (w / 2, 0)]
    for i in range(n + 1):
        a = i / n * math.pi
        pts.append((w / 2 * math.cos(a), h + w / 2 * math.sin(a)))
    return pts

def prism(name, pts, depth, mat, loc, rot=(0, 0, 0)):
    """Sharp-edged extrusion (for boolean cutters and flat panels)."""
    o = extrude_profile(k, name, pts, depth, mat, loc, rot, r=0.001)
    for md in list(o.modifiers): o.modifiers.remove(md)
    for p in o.data.polygons: p.use_smooth = False
    return o

def radial(a, r, z):
    return (math.cos(a) * r, math.sin(a) * r, z)

def facing(a):
    """Rotation that turns an object built facing -Y to face the tower's axis from angle a."""
    return (0, 0, a - math.pi / 2)

# ------------------------------------------------------------------ outer shell (the approved profile)
prof = [(0, 0), (7.8, 0), (7.8, 0.4), (7.3, 0.8)]
for i in range(1, 9):
    t = i / 8
    prof.append((4.7 + 2.6 * (1 - t) ** 2.3, 0.8 + 2.4 * t))      # flare to z=3.2
prof += [(4.55, 5.0), (4.45, 8.0)]
prof += ridge(8.3, 0.35, 0.28, 4.4)
bands = [12.5, 17.0, 21.5, 26.0]
z = 8.7
while z < 29.6:
    nxt = min([b - 0.35 for b in bands if b - 0.35 > z] + [29.6])
    while z < nxt - 0.01:
        z = min(z + 1.2, nxt); prof.append((shaft_r(z), z))
    for b in bands:
        if abs(b - 0.35 - z) < 0.02:
            prof += ridge(b, 0.35, 0.2, shaft_r(b)); z = b + 0.36
    if z >= 29.6: break
prof = [p for i, p in enumerate(prof) if i == 0 or p[1] >= prof[i - 1][1] - 1e-6]
prof += [(3.3, 30.1), (3.9, 30.5), (4.45, 30.85), (4.7, 31.15), (4.7, 31.5), (4.45, 31.62), (2.3, 31.62), (0, 31.62)]
body = lathe(k, "body", prof, "concrete", 32)

# windows: arched recesses with soft surrounds, spiralling up (positions as approved)
WINDOWS = []
for i in range(9):
    zz = 10.2 + i * 2.1
    if any(abs(zz - b) < 1.0 for b in bands): zz += 1.0
    WINDOWS.append((math.radians(40 * i + 15), zz))
win_objs, surrounds = [], []
for i, (a, zz) in enumerate(WINDOWS):
    r = shaft_r(zz + 0.6)
    rot = (0, 0, a - math.pi / 2)
    x, y = math.cos(a) * r, math.sin(a) * r
    nx, ny = math.cos(a), math.sin(a)
    sur = extrude_profile(k, f"wsur{i}", arch(0.95, 0.9), 0.35, "concrete_dark",
                          (x + nx * 0.04, y + ny * 0.04, zz), rot, r=0.07)
    gl = extrude_profile(k, f"wgl{i}", arch(0.6, 0.75), 0.3, "glass_dark",
                         (x + nx * 0.16, y + ny * 0.16, zz + 0.08), rot, r=0.03)
    surrounds.append(sur); win_objs.append(gl)

fin_pts = [(8.6, 0), (8.6, 0.5), (7.0, 1.2), (5.7, 2.8), (5.0, 4.8), (4.5, 7.0), (4.3, 7.0), (4.3, 0)]
fins = [extrude_profile(k, f"fin{i}", fin_pts, 1.5, "concrete_dark", (0, 0, 0), (0, 0, math.radians(45 + 90 * i)), r=0.3)
        for i in range(4)]

# gallery rail
for n, (minor, zz) in enumerate(((0.045, 32.75), (0.03, 32.2))):
    bpy.ops.mesh.primitive_torus_add(major_radius=4.55, minor_radius=minor, major_segments=48, minor_segments=6, location=(0, 0, zz))
    rail = bpy.context.active_object; rail.name = f"rail{n}"; rail.data.materials.append(M["steel"]); k._link(rail)
for i in range(24):
    if 11 <= i <= 13: continue  # broken rail section at the back
    a = math.tau * i / 24
    k.cyl(f"post{i}", 0.04, 0.04, 1.2, 31.6, "steel", 6, loc=(math.cos(a) * 4.55, math.sin(a) * 4.55))

# lamp room: was a solid drum that hid the lens; now a glazed room with its doorway facing the outer door
DOOR_A = math.radians(270)
MULL = [math.radians(45 * i + 22.5) for i in range(8)]
curb_from = DOOR_A + math.radians(22.5)
curb = sector("lr_curb", LAMP_R - 0.08, LAMP_R + 0.12, curb_from, curb_from + math.radians(315), LZ - 0.02, LZ + 0.3, "concrete_dark", step=7.5)
cornice = solid_lathe("lr_cornice", [(2.2, LZ + 3.4), (2.5, LZ + 3.45), (2.65, LZ + 3.8), (2.5, LZ + 3.95), (2.2, LZ + 3.95), (2.2, LZ + 3.4)], "concrete_dark", 32)
for i, a in enumerate(MULL):
    k.cyl(f"mull{i}", 0.07, 0.07, 3.5, LZ - 0.02, "steel", 8, loc=(math.cos(a) * LAMP_R, math.sin(a) * LAMP_R), smooth=True)
for i, zz in enumerate((LZ + 0.3, LZ + 2.45)):
    sector(f"lr_transom{i}", LAMP_R - 0.04, LAMP_R + 0.04, curb_from, curb_from + math.radians(315), zz, zz + 0.07, "steel", step=15)
sector("lr_lintel", LAMP_R - 0.06, LAMP_R + 0.06, DOOR_A - math.radians(22.5), DOOR_A + math.radians(22.5), LZ + 2.45, LZ + 2.6, "steel", step=7.5)
panes = []
for i in range(8):
    a0 = DOOR_A + math.radians(22.5 + 45 * i)
    if i == 7: continue  # the doorway
    panes.append(sector(f"pane{i}", LAMP_R - 0.012, LAMP_R + 0.004, a0, a0 + math.radians(45), LZ + 0.3, LZ + 3.45, "pane", step=15))
dome = [(2.75, LZ + 3.8)]
for i in range(1, 11):
    t = i / 10 * math.pi / 2 * 0.97
    dome.append((2.75 * math.cos(t), LZ + 3.8 + 1.9 * math.sin(t)))
dome += [(0.0, LZ + 5.75)]
roof = lathe(k, "roof", dome, "rust", 32)
ico(k, "finial", 0.28, (0, 0, LZ + 5.9), "steel", subdiv=2)
k.cyl("mast", 0.07, 0.04, 6.5, LZ + 6.0, "steel", 8, rot=(0.12, 0.05, 0), smooth=True)
# the lens hangs above head height on a column over the stair's central post
lens = k.cyl("lantern_lens", 1.25, 1.25, 1.4, LZ + 2.05, "lens", 32, smooth=True)

# arched door in the hall, slab separate and animated by the game
frame = extrude_profile(k, "door_frame", [(x * 1.18, z) for x, z in arch(3.9, 2.9)], 1.0, "concrete_dark", (0, -4.25, 3.05), (0, 0, 0), r=0.22)
slab = extrude_profile(k, "lantern_door_slab", arch(3.1, 2.5), 0.3, "door", (0, -4.68, 3.3), (0, 0, 0), r=0.1)
boss = ico(k, "door_boss", 0.42, (0, -4.88, 4.6), "steel", scale=(1, 0.4, 1))
lamp = ico(k, "door_lamp", 0.16, (0, -4.9, 7.4), "light", scale=(1, 0.5, 1))
rivets = [ico(k, f"rivet{i}", 0.07, (-1.35 + 0.54 * i, -4.84, 3.5), "steel", subdiv=1) for i in range(6)]
bar = extrude_profile(k, "door_bar", [(-1.5, 0), (1.5, 0), (1.5, 0.28), (-1.5, 0.28)], 0.12, "hazard", (0, -4.86, 3.9), (0, 0, 0), r=0.04)

# steps up to the door landing: ten even treads of 0.31 m (the old 0.5 m ones could not be walked up)
STEPS, RUN = 10, 0.55
for i in range(STEPS - 1):
    top = HALL_Z * (i + 1) / STEPS
    pill(k, f"step{i}", (4.2, RUN + 0.3, top), (0, -5.9 - RUN * (STEPS - 1 - i) + RUN / 2 + 0.1, top / 2), "concrete_dark", r=0.06)
pill(k, "landing", (4.6, 1.8, HALL_Z), (0, -5.0, HALL_Z / 2), "concrete_dark", r=0.12)

# side generator pod, tank, pipes
ico(k, "pod", 1.0, (9.2, -1.6, 0.9), "concrete", scale=(2.3, 1.9, 1.15), subdiv=3)
ico(k, "pod_vent", 0.35, (9.7, -1.6, 2.1), "steel", scale=(1, 1, 0.5), subdiv=2)
lathe(k, "tank", [(0, 0), (1.3, 0), (1.35, 0.15), (1.35, 2.3), (1.15, 2.7), (0.7, 2.95), (0, 3.0)], "steel", 24, loc=(9.0, 3.2, 0))
k.cyl("pipe_a", 0.2, 0.2, 5.0, 0.8, "rust", 12, loc=(5.9, 1.2), smooth=True)
k.cyl("pipe_b", 0.14, 0.14, 4.2, 0.8, "steel", 10, loc=(6.2, 1.7), smooth=True)
for i in range(16):
    a = random.uniform(0, 6.28); rr = random.uniform(8.8, 13.0); sz = random.uniform(0.4, 1.3)
    sy = random.uniform(0.7, 1.1)
    if abs(math.cos(a) * rr) < 2.6 + sz and math.sin(a) < 0: continue    # keep the steps clear
    ico(k, f"rock{i}", sz, (math.cos(a) * rr, math.sin(a) * rr, sz * 0.15), "concrete_dark",
        scale=(1, sy, 0.55), subdiv=2, rough=0.12, seed=i)
for i in range(3):
    a = math.radians(160 + 25 * i)
    k.cyl(f"cable{i}", 0.04, 0.04, 14, 18, "steel", 6, loc=(math.cos(a) * 4.5, math.sin(a) * 4.5), smooth=True)

# ------------------------------------------------------------------ hollow the tower
void_prof = [(0, HALL_Z), (inner_r(HALL_Z), HALL_Z), (inner_r(5.0), 5.0), (inner_r(8.0), 8.0), (inner_r(9.0), 9.0)]
zz = 10.0
while zz < 29.6:
    void_prof.append((inner_r(zz), zz)); zz += 1.2
void_prof += [(2.5, 29.6), (2.5, 31.40), (0, 31.40)]
void = lathe(k, "void", void_prof, "concrete", SEG)
cut(body, void, keep=True)
cut(frame, void, keep=True)
for s in surrounds: apply_mods(s)
bpy.data.objects.remove(void, do_unlink=True)
def doorway():
    return prism("cut_door", arch(3.0, 2.7, 16), 3.2, "concrete", (0, -4.6, HALL_Z - 0.001))
cut(body, doorway()); cut(frame, doorway())
for i, (a, zz) in enumerate(WINDOWS):
    r = shaft_r(zz + 0.6)
    def hole():
        return prism(f"cut_w{i}", arch(0.62, 0.75, 10), 1.7, "concrete", radial(a, r - 0.45, zz + 0.075), (0, 0, a - math.pi / 2))
    cut(body, hole()); cut(surrounds[i], hole())
    # keep only the pane's outer face: opaque from outside as approved, see-through from inside
    g = win_objs[i]; apply_mods(g)
    out_dir = Vector((0, 1, 0))
    bm = _b.new(); bm.from_mesh(g.data)
    dead = [f for f in bm.faces if not (f.normal.dot(out_dir) > 0.9)]
    _b.ops.delete(bm, geom=dead, context='FACES'); bm.to_mesh(g.data); bm.free()
M["glass_dark"].use_backface_culling = True
cut(body, sector("cut_hatch", NEWEL, 2.45, HOLE_FROM, HOLE_TO, 31.0, 32.2, "concrete", step=6))

# split the shell: everything facing the inside becomes the interior (its own baked textures)
def split_inside(obj, name):
    bm = _b.new(); bm.from_mesh(obj.data)
    def inside(f):
        c = f.calc_center_median()
        r = math.hypot(c.x, c.y)
        if not (HALL_Z - 0.01 <= c.z <= 31.41): return False
        if r < inner_r(c.z) + 0.02: return True
        return r < inner_r(c.z) + WALL * 0.6 and c.z < 31.0
    ins = [f for f in bm.faces if inside(f)]
    other = bm.copy(); other.faces.ensure_lookup_table(); bm.faces.ensure_lookup_table()
    idx = {f.index for f in ins}
    _b.ops.delete(other, geom=[f for f in other.faces if f.index not in idx], context='FACES')
    _b.ops.delete(bm, geom=ins, context='FACES')
    bm.to_mesh(obj.data); bm.free()
    me = bpy.data.meshes.new(name); other.to_mesh(me); other.free()
    o = bpy.data.objects.new(name, me); k.col.objects.link(o)
    me.materials.clear(); me.materials.append(M["wall"])
    for p in me.polygons: p.material_index = 0
    return o
walls = split_inside(body, "i_shell")

# ------------------------------------------------------------------ inside: structure
interior, stair, props, lights, solid_col = [walls], [], [], [], []
floor = solid_lathe("i_floor", [(0, HALL_Z - 0.05), (4.1, HALL_Z - 0.05), (4.1, HALL_Z + 0.004), (0, HALL_Z + 0.004)], "iron")
interior.append(floor)
for i in range(3):   # seams in the iron deck plates
    interior.append(sector(f"i_seam{i}", 1.2 + 1.05 * i, 1.24 + 1.05 * i, 0, math.tau - 1e-3, HALL_Z, HALL_Z + 0.012, "black", step=10))
newel = k.cyl("i_newel", NEWEL, NEWEL, LZ + 0.9 - HALL_Z, HALL_Z, "iron", 20, smooth=False)
interior.append(newel)
for n, zz in enumerate([HALL_Z + 0.05] + [HALL_Z + 3.2 * i for i in range(1, 9)] + [LZ + 0.85]):
    interior.append(solid_lathe(f"i_collar{n}", [(NEWEL - 0.02, zz - 0.09), (NEWEL + 0.08, zz - 0.05), (NEWEL + 0.08, zz + 0.05), (NEWEL - 0.02, zz + 0.09)], "brass", 20))

# treads: 0.2 m rise each; the game walks on a smooth ramp underneath (col node) so the climb never snags
STEP_DEG = 0.2 / RISE
phi = 0.0
n = 0
while phi < TOTAL - 0.01:
    flat = None
    for li in range(2):
        a_, b_ = landing_span(li)
        if a_ - 0.01 <= phi < b_ - 0.01: flat = (a_, b_)
    step = min(20.0, flat[1] - phi) if flat else min(STEP_DEG, TOTAL - phi)
    if not flat:   # stop a climbing tread where the next landing begins
        for li in range(2):
            a_ = landing_span(li)[0]
            if phi < a_ < phi + step: step = a_ - phi
    z_top = stair_z(phi + step)
    a0, a1 = TH0 + math.radians(phi), TH0 + math.radians(phi + step)
    ro = stair_outer(z_top)
    stair.append(sector(f"t{n}", NEWEL - 0.03, ro, a0, a1 + math.radians(0.6), z_top - (0.12 if flat else 0.1), z_top, "iron", step=10))
    if not flat:   # riser plate under the front edge
        stair.append(sector(f"r{n}", NEWEL - 0.03, ro, a0, a0 + math.radians(1.6), z_top - 0.24, z_top - 0.05, "black", step=10))
    else:
        stair.append(sector(f"r{n}", NEWEL - 0.03, ro, a0, a0 + math.radians(1.2), z_top - 0.2, z_top - 0.1, "black", step=10))
    phi += step; n += 1
# outer stringer and handrail following the wall
pts_rail, pts_str = [], []
phi = 0.0
while phi <= TOTAL + 0.01:
    zz = stair_z(phi); a = TH0 + math.radians(phi); ro = stair_outer(zz)
    pts_rail.append(radial(a, ro - 0.11, zz + 0.98)); pts_str.append(radial(a, ro - 0.02, zz - 0.11))
    if phi % 30 < 0.01 and phi > 0:
        stair.append(tube(k, f"baluster{int(phi)}", [radial(a, ro - 0.07, zz - 0.05), radial(a, ro - 0.11, zz + 0.98)], 0.018, "iron", 5))
    phi += 7.5
stair.append(tube(k, "handrail", pts_rail[:-4], 0.028, "brass", 6))
stair.append(tube(k, "stringer", pts_str, 0.06, "black", 5))

# rail round the hatch in the lamp room floor (the open side, where the stair climbs through)
for i, r in enumerate((0.62, 1.2, 1.75, 2.22)):
    p = radial(HOLE_FROM, r, LZ)
    interior.append(k.cyl(f"i_hpost{i}", 0.025, 0.025, 1.0, LZ - 0.02, "iron", 6, loc=(p[0], p[1]), smooth=True))
for i, zz in enumerate((LZ + 0.55, LZ + 0.98)):
    interior.append(tube(k, f"i_hrail{i}", [radial(HOLE_FROM, NEWEL, zz), radial(HOLE_FROM, 2.26, zz)], 0.025, "brass", 6))

# ------------------------------------------------------------------ inside: furniture
def place(objs, a, r, z):
    """Stand furniture built at the origin (front facing -Y, back +Y) against the wall at angle a."""
    bpy.context.view_layer.update()
    from mathutils import Matrix
    mat = Matrix.Translation(radial(a, r, z)) @ Matrix.Rotation(a - math.pi / 2, 4, 'Z')
    for o in objs: o.matrix_world = mat @ o.matrix_world
    return objs

def box(name, size, loc, mat, r=0.02, rot=(0, 0, 0)):
    return pill(k, name, size, loc, mat, r=r, rot=rot)

def desk(tag, w=1.5, d=0.65):
    o = [box(f"{tag}_top", (w, d, 0.06), (0, 0, 0.78), "wood"), box(f"{tag}_back", (w - 0.1, 0.04, 0.45), (0, d / 2 - 0.06, 0.5), "wood")]
    for sx in (-1, 1):
        for sy in (-1, 1):
            o.append(box(f"{tag}_leg{sx}{sy}", (0.07, 0.07, 0.76), (sx * (w / 2 - 0.08), sy * (d / 2 - 0.08), 0.38), "wood"))
    return o

def chair(tag, x=0.0, y=-0.6, turn=0.25):
    from mathutils import Matrix
    o = [box(f"{tag}_seat", (0.46, 0.44, 0.06), (0, 0, 0.46), "wood"), box(f"{tag}_rest", (0.46, 0.05, 0.5), (0, -0.21, 0.8), "wood")]
    for sx in (-1, 1):
        for sy in (-1, 1):
            o.append(box(f"{tag}_cl{sx}{sy}", (0.05, 0.05, 0.45), (sx * 0.19, sy * 0.18, 0.225), "wood", r=0.01))
    bpy.context.view_layer.update()
    for p in o: p.matrix_world = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(turn, 4, 'Z') @ p.matrix_world
    return o

def logbook(tag, x, y, z, turn=0.2):
    return [box(f"{tag}_cover", (0.46, 0.3, 0.025), (x, y, z + 0.012), "rusted", r=0.008, rot=(0, 0, turn)),
            box(f"{tag}_pgl", (0.2, 0.26, 0.022), (x - 0.103 * math.cos(turn), y - 0.103 * math.sin(turn), z + 0.035), "paper", r=0.006, rot=(0, 0, turn)),
            box(f"{tag}_pgr", (0.2, 0.26, 0.022), (x + 0.103 * math.cos(turn), y + 0.103 * math.sin(turn), z + 0.035), "paper", r=0.006, rot=(0, 0, turn))]

def shelf(tag, w, zz, things=True):
    o = [box(f"{tag}_plank", (w, 0.3, 0.05), (0, 0.04, zz), "wood")]
    for sx in (-1, 1):
        o.append(tube(k, f"{tag}_br{sx}", [(sx * (w / 2 - 0.15), -0.06, zz - 0.02), (sx * (w / 2 - 0.15), 0.2, zz - 0.26), (sx * (w / 2 - 0.15), 0.22, zz - 0.02)], 0.015, "iron", 5))
    if things:
        x = -w / 2 + 0.14
        rng = random.Random(len(tag) * 31 + int(zz * 10))
        while x < w / 2 - 0.12:
            if rng.random() < 0.5:   # a jar
                h = rng.uniform(0.14, 0.24)
                o.append(solid_lathe(f"{tag}_jar{len(o)}", [(0, 0), (0.07, 0), (0.075, h * 0.8), (0.05, h * 0.9), (0.055, h), (0, h)], "brass" if rng.random() < 0.3 else "cloth", 10))
                o[-1].location = (x, 0.02, zz + 0.025); x += 0.19
            else:                    # a few books
                for _ in range(rng.randint(2, 4)):
                    h = rng.uniform(0.2, 0.3); t = rng.uniform(0.035, 0.065)
                    o.append(box(f"{tag}_bk{len(o)}", (t, 0.2, h), (x, 0.04, zz + 0.025 + h / 2), rng.choice(("rusted", "cloth", "paper", "black")), r=0.006))
                    x += t + 0.006
                x += 0.12
    return o

def sconce(tag, a, z):
    """Wall lamp: plate on the wall, short arm, cage and a warm bulb."""
    r = inner_r(z)
    o = [box(f"{tag}_plate", (0.2, 0.08, 0.3), (0, 0, 0), "iron"),
         tube(k, f"{tag}_arm", [(0, -0.02, -0.06), (0, -0.2, -0.1), (0, -0.22, 0.0)], 0.02, "iron", 5),
         solid_lathe(f"{tag}_cap", [(0, 0.17), (0.11, 0.12), (0.12, 0.09), (0, 0.09)], "black", 10)]
    o[-1].location = (0, -0.22, 0)
    base = solid_lathe(f"{tag}_cup", [(0, -0.03), (0.07, -0.01), (0.08, 0.02), (0, 0.02)], "black", 10)
    base.location = (0, -0.22, 0); o.append(base)
    bulb = ico(k, f"{tag}_bulb", 0.055, (0, -0.22, 0.055), "amber", scale=(1, 1, 1.3), subdiv=2)
    place(o + [bulb], a, r - 0.03, z)
    interior.extend(o); lights.append(bulb)

def deg(d): return math.radians(d)

# ground floor: the keeper's desk, bunk, stove and stores
d = desk("kd") + chair("kc", 0.15, -0.62, 0.3) + logbook("kl", -0.2, -0.02, 0.81)
d.append(solid_lathe("kd_mug", [(0, 0), (0.045, 0), (0.05, 0.1), (0, 0.1)], "brass", 10)); d[-1].location = (0.45, -0.05, 0.81)
props += place(d, deg(0), inner_r(HALL_Z) - 0.42, HALL_Z)
s = shelf("ks", 1.3, 1.55) + shelf("ks2", 0.9, 2.05)
interior += place(s, deg(0), inner_r(HALL_Z + 1.6) - 0.19, HALL_Z)
bunk = [box("b_frame", (2.0, 0.85, 0.1), (0, 0, 0.42), "iron"), box("b_mat", (1.9, 0.78, 0.14), (0, 0, 0.53), "cloth", r=0.06),
        box("b_pillow", (0.4, 0.55, 0.12), (-0.68, 0, 0.64), "paper", r=0.05), box("b_blanket", (0.9, 0.82, 0.08), (0.42, 0, 0.62), "rusted", r=0.035)]
for sx in (-1, 1):
    for sy in (-1, 1):
        bunk.append(k.cyl(f"b_post{sx}{sy}", 0.035, 0.035, 0.9, 0.0, "iron", 8, loc=(sx * 0.98, sy * 0.4), smooth=True))
    bunk.append(tube(k, f"b_end{sx}", [(sx * 0.98, -0.4, 0.86), (sx * 0.98, 0.4, 0.86)], 0.03, "iron", 6))
props += place(bunk, deg(47), inner_r(HALL_Z) - 0.62, HALL_Z)
stove = [solid_lathe("st_body", [(0, 0.16), (0.34, 0.18), (0.4, 0.3), (0.4, 0.86), (0.34, 0.98), (0, 1.0)], "black", 16),
         box("st_door", (0.3, 0.06, 0.26), (0, -0.39, 0.55), "rusted", r=0.03),
         tube(k, "st_pipe", [(0, 0, 0.96), (0, 0, 1.5), (0, 0.22, 1.75), (0, 0.62, 1.75)], 0.09, "black", 10)]
for i in range(3):
    a = deg(120 * i + 30)
    stove.append(tube(k, f"st_leg{i}", [(0.26 * math.cos(a), 0.26 * math.sin(a), 0.2), (0.33 * math.cos(a), 0.33 * math.sin(a), 0.0)], 0.035, "black", 6))
glow = box("st_glow", (0.2, 0.02, 0.05), (0, -0.43, 0.5), "amber", r=0.005)
place(stove + [glow], deg(322), inner_r(HALL_Z) - 0.6, HALL_Z); props += stove; lights.append(glow)
drums = []
for i, (x, y) in enumerate(((-0.45, 0.05), (0.3, 0.1), (-0.05, -0.5))):
    o = solid_lathe(f"drum{i}", [(0, 0), (0.3, 0), (0.33, 0.04), (0.31, 0.08), (0.31, 0.42), (0.33, 0.45), (0.31, 0.48), (0.31, 0.84), (0.33, 0.88), (0.3, 0.92), (0, 0.92)], "rusted" if i != 1 else "iron", 16)
    o.location = (x, y, 0); drums.append(o)
props += place(drums, deg(228), inner_r(HALL_Z) - 0.55, HALL_Z)
crates = [box("cr0", (0.75, 0.6, 0.55), (0, 0, 0.275), "wood", r=0.03), box("cr1", (0.55, 0.5, 0.42), (0.02, 0.03, 0.76), "wood", r=0.03, rot=(0, 0, 0.3)),
          box("cr2", (0.5, 0.45, 0.4), (0.72, 0.02, 0.2), "wood", r=0.03, rot=(0, 0, -0.2))]
props += place(crates, deg(137), inner_r(HALL_Z) - 0.48, HALL_Z)
for i, (a, zz) in enumerate(((25, 5.6), (155, 5.6), (318, 5.6))):
    sconce(f"hl{i}", deg(a), zz)

# first landing: a bench to rest on, a footlocker and the tide tables
L1 = TH0 + math.radians(sum(landing_span(0)) / 2)
z1 = stair_z(landing_span(0)[0])
bench = [box("l1_seat", (1.3, 0.4, 0.07), (0, 0, 0.45), "wood"), box("l1_cush", (1.2, 0.36, 0.08), (0, 0, 0.52), "cloth", r=0.03)]
for sx in (-1, 1): bench.append(box(f"l1_leg{sx}", (0.08, 0.36, 0.44), (sx * 0.55, 0, 0.22), "iron"))
props += place(bench, L1 - deg(30), inner_r(z1) - 0.34, z1)
locker = [box("l1_locker", (0.8, 0.42, 0.45), (0, 0, 0.225), "rusted", r=0.04), box("l1_lid", (0.84, 0.46, 0.06), (0, 0, 0.48), "iron")]
props += place(locker + logbook("l1_log", 0.05, -0.02, 0.51, -0.3), L1 + deg(28), inner_r(z1) - 0.34, z1)
chart = [box("l1_frame", (0.95, 0.06, 0.7), (0, 0, 1.55), "wood"), box("l1_paper", (0.85, 0.02, 0.6), (0, -0.04, 1.55), "paper", r=0.004)]
for i, (x, zz, w) in enumerate(((-0.1, 1.72, 0.5), (0.05, 1.6, 0.62), (-0.15, 1.48, 0.4), (0.0, 1.36, 0.55))):
    chart.append(box(f"l1_ink{i}", (w, 0.012, 0.022), (x, -0.055, zz), "black", r=0.002))
interior += place(chart, L1 - deg(30), inner_r(z1 + 1.55) - 0.1, z1)
sconce("l1", L1 + deg(2), z1 + 2.0)

# second landing: the radio desk (the cache the game puts here sits past it)
L2 = TH0 + math.radians(landing_span(1)[0] + 55)
z2 = stair_z(landing_span(1)[0])
radio = desk("rd", 1.2, 0.55) + chair("rc", -0.1, -0.52, -0.4)
radio += [box("rd_set", (0.66, 0.3, 0.36), (0.05, 0.08, 0.99), "iron", r=0.04), box("rd_face", (0.56, 0.02, 0.26), (0.05, -0.08, 0.99), "black", r=0.01),
          tube(k, "rd_aerial", [(0.34, 0.12, 1.15), (0.42, 0.16, 1.75)], 0.008, "brass", 5),
          tube(k, "rd_wire", [(-0.26, 0.1, 0.9), (-0.45, 0.02, 0.83), (-0.42, -0.18, 0.86)], 0.012, "black", 5),
          solid_lathe("rd_mic", [(0, 0), (0.07, 0), (0.02, 0.03), (0.018, 0.14), (0.05, 0.16), (0.05, 0.22), (0, 0.23)], "brass", 10)]
radio[-1].location = (-0.42, -0.18, 0.81)
for i in range(3):
    knob = k.cyl(f"rd_knob{i}", 0.035, 0.035, 0.04, 0.0, "brass", 10, loc=(0, 0), rot=(math.pi / 2, 0, 0))
    knob.location = (-0.12 + 0.17 * i, -0.105, 0.92); radio.append(knob)
dial = box("rd_dial", (0.3, 0.012, 0.06), (0.02, -0.095, 1.05), "green", r=0.003)
led = box("rd_led", (0.035, 0.012, 0.035), (0.28, -0.095, 1.05), "amber", r=0.003)
place(radio + [dial, led], L2, inner_r(z2) - 0.36, z2); props += radio; lights += [dial, led]
interior += place(shelf("rs", 1.0, 1.7), L2, inner_r(z2 + 1.7) - 0.19, z2)
sconce("l2", L2 + deg(65), z2 + 2.0)

# light on the way up between the landings
for i, phi in enumerate((440, 1260, 1900)):
    sconce(f"ml{i}", TH0 + math.radians(phi), stair_z(phi) + 2.1)

# lamp room: lens drive column, crank console and the last log book
drive = [solid_lathe("lp_ped", [(0, LZ + 0.8), (0.55, LZ + 0.85), (0.6, LZ + 1.0), (0.3, LZ + 1.1), (0, LZ + 1.12)], "brass", 20),
         k.cyl("lp_shaft", 0.14, 0.14, 1.0, LZ + 1.08, "brass", 12, smooth=True),
         solid_lathe("lp_cradle", [(1.12, LZ + 1.98), (1.32, LZ + 2.02), (1.32, LZ + 2.12), (1.12, LZ + 2.08), (1.12, LZ + 1.98)], "brass", 32),
         solid_lathe("lp_crown", [(0, LZ + 3.42), (1.2, LZ + 3.42), (1.32, LZ + 3.46), (1.3, LZ + 3.56), (0.4, LZ + 3.7), (0.3, LZ + 4.0), (0, LZ + 4.0)], "brass", 32)]
for i in range(4):   # spokes under the cradle: the lamp shows between them from below
    a = deg(45 + 90 * i)
    drive.append(tube(k, f"lp_spoke{i}", [(0, 0, LZ + 1.8), radial(a, 1.14, LZ + 2.02)], 0.03, "brass", 6))
for i in range(8):
    a = deg(45 * i)
    drive.append(tube(k, f"lp_rib{i}", [radial(a, 1.27, LZ + 2.1), radial(a, 1.27, LZ + 3.46)], 0.035, "brass", 6))
for i, zz in enumerate((LZ + 2.5, LZ + 3.05)):
    drive.append(solid_lathe(f"lp_band{i}", [(1.24, zz - 0.03), (1.31, zz), (1.24, zz + 0.03)], "brass", 32))
for i, r in enumerate((0.34, 0.6, 0.86)):   # prism rings under the lens
    drive.append(solid_lathe(f"lp_ring{i}", [(r - 0.035, LZ + 2.04), (r, LZ + 1.995), (r + 0.035, LZ + 2.04), (r, LZ + 2.06), (r - 0.035, LZ + 2.04)], "brass", 32))
interior += drive
ceil = solid_lathe("i_ceil", [(0, LZ + 3.86), (2.25, LZ + 3.86), (2.25, LZ + 3.94), (0, LZ + 3.94)], "iron", 32)
interior.append(ceil)
cons = [box("co_body", (0.7, 0.4, 0.85), (0, 0, 0.425), "iron", r=0.05), box("co_top", (0.78, 0.48, 0.05), (0, 0, 0.87), "brass")]
wheel = []
bpy.ops.mesh.primitive_torus_add(major_radius=0.17, minor_radius=0.02, major_segments=20, minor_segments=6, location=(0, -0.24, 0.55), rotation=(math.pi / 2, 0, 0))
w = bpy.context.active_object; w.name = "co_wheel"; w.data.materials.append(M["brass"]); k._link(w); wheel.append(w)
for i in range(3):
    a = deg(60 * i)
    wheel.append(tube(k, f"co_spoke{i}", [(-0.17 * math.cos(a), -0.24, 0.55 - 0.17 * math.sin(a)), (0.17 * math.cos(a), -0.24, 0.55 + 0.17 * math.sin(a))], 0.012, "brass", 5))
props += place(cons + wheel + logbook("co_log", 0.04, 0.0, 0.9, 0.15), deg(180), LAMP_R - 0.34, LZ)

# gallery: a brass telescope on its tripod, trained back on the Vault
scope = [tube(k, "tg_tube", [(0, 0.35, 1.38), (0, -0.45, 1.5)], 0.075, "brass", 12, taper=1.35),
         tube(k, "tg_eye", [(0, 0.5, 1.357), (0, 0.35, 1.38)], 0.035, "black", 10),
         box("tg_mount", (0.14, 0.16, 0.14), (0, -0.03, 1.33), "iron", r=0.03)]
for i in range(3):
    a = deg(120 * i + 90)
    scope.append(tube(k, f"tg_leg{i}", [(0, -0.03, 1.28), (0.42 * math.cos(a), -0.03 + 0.42 * math.sin(a), 0.0)], 0.024, "wood", 6))
for o in scope:
    bpy.context.view_layer.update()
    from mathutils import Matrix
    o.matrix_world = Matrix.Translation(radial(deg(250), 3.95, LZ)) @ o.matrix_world
props += scope

# ------------------------------------------------------------------ invisible collision (col_ nodes)
cols = []
phi = 0.0
while phi < TOTAL - 0.01:
    nxt = min(phi + 7.5, TOTAL)
    for li in range(2):
        for edge in landing_span(li):
            if phi + 0.01 < edge < nxt: nxt = edge
    za = stair_z(min(TOTAL, phi + STEP_DEG / 2)); zb = stair_z(min(TOTAL, nxt + STEP_DEG / 2))
    a0, a1 = TH0 + math.radians(phi), TH0 + math.radians(nxt)
    cols.append(sector(f"c{len(cols)}", NEWEL - 0.05, stair_outer(za), a0, a1, za - 0.18, za, "col", step=8,
                       r1b=stair_outer(zb), z0b=zb - 0.18, z1b=zb))
    phi = nxt
# hall: the handrail stops the walker stepping off the outer edge where the stair stands clear of the wall
phi = 120.0
while phi < 700:
    za, zb = stair_z(phi), stair_z(phi + 15)
    if inner_r(za) - stair_outer(za) > 0.3:
        a0, a1 = TH0 + math.radians(phi), TH0 + math.radians(phi + 15)
        ra, rb = stair_outer(za), stair_outer(zb)
        bm = _b.new()
        bm.faces.new([bm.verts.new(radial(a0, ra - 0.04, za)), bm.verts.new(radial(a1, rb - 0.04, zb)),
                      bm.verts.new(radial(a1, rb - 0.04, zb + 1.05)), bm.verts.new(radial(a0, ra - 0.04, za + 1.05))])
        cols.append(mesh_obj(f"c{len(cols)}", bm, "col"))
    phi += 15.0
# gallery rail (a jump does not clear it), lamp room glass, hatch rail and the lens cradle
cols.append(sector("c_gallery", 4.46, 4.6, 0, math.tau - 1e-3, LZ, LZ + 1.35, "col", step=10))
cols.append(sector("c_glass", LAMP_R - 0.05, LAMP_R + 0.05, curb_from, curb_from + math.radians(315), LZ, LZ + 3.5, "col", step=7.5))
cols.append(sector("c_hatch", NEWEL, LAMP_R, HOLE_FROM - 0.02, HOLE_FROM + 0.02, LZ, LZ + 1.05, "col"))

# ------------------------------------------------------------------ collect, texture, export
SUR_PREFIX = ("rock", "pod", "tank", "pipe_")
door_parts = [bpy.data.objects[n] for n in ("lantern_door_slab", "door_boss", "door_lamp", "door_bar")] + rivets
door = k.join(door_parts, "lantern_door")

def group(objs, name):
    bpy.context.view_layer.update()
    for o in objs:
        apply_mods(o)
        o.data.transform(o.matrix_world); o.matrix_world.identity()
    return k.join(objs, name)

col_obj = group(cols, "col_lantern")
lights_obj = group(lights, "lantern_lights")
I = group(interior, "lantern_interior")
T = group(stair, "lantern_treads")
P = group(props, "lantern_props")
panes_obj = group(panes, "lantern_glass")
inside = {col_obj, lights_obj, I, T, P, panes_obj, door, lens}
sur_objs = [o for o in k.col.objects if o.type == 'MESH' and o not in inside and o.name.startswith(SUR_PREFIX)]
copies = {}
for o in sur_objs:
    for i, m in enumerate(o.data.materials):
        if m.name not in copies:
            c = m.copy(); c.name = m.name + "_sur"; copies[m.name] = c
        o.data.materials[i] = copies[m.name]
for key, m in list(k.M.items()):
    if m.name in copies: k.M[key + "_sur"] = copies[m.name]
sur = k.join(sur_objs, "lantern_surroundings")
tower_parts = [o for o in k.col.objects if o.type == 'MESH' and o not in inside and o != sur]
tower = group(tower_parts, "lantern_tower")
grime_vcol(tower); grime_vcol(sur, ground=1.5, seed=8)
use_vcol(k, ["concrete", "concrete_dark", "rust", "steel", "concrete_dark_sur", "concrete_sur", "rust_sur", "steel_sur"])
k.unwrap_bake_ao(tower, size=512 if FAST else 2048, samples=8 if FAST else 48)
k.unwrap_bake_ao(sur, size=256 if FAST else 1024, samples=8 if FAST else 32, tag="lantern_surroundings")
# the lamp room's steel and concrete are shared with the door, so bake the inside after the outside
for o, tag, size in ((I, "lantern_interior", 2048), (T, "lantern_treads", 1024), (P, "lantern_props", 1024)):
    aged_bake(k, o, tag, size=256 if FAST else size, samples=4 if FAST else 16)
tris = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
stats = {o.name: tris(o) for o in (tower, lens, door, I, T, P, panes_obj, lights_obj, col_obj, sur)}
stats["glb"] = k.export([tower, lens, door, I, T, P, panes_obj, lights_obj, col_obj], "lm_lantern.glb")
stats["glb_sur"] = k.export([sur], "lm_lantern_surroundings.glb")
k.save()
print("LM_STATS", stats)
