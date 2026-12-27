"""Drowned City boats and water machines (Matt, 2026-12-26) for the machine kit (art/tools/kit_machines.py in the
art folder):
- raft: lashed scrap frame on orange float blocks, plank deck, rope rails, hand-cranked stern paddles, bow lamp.
- skiff: a rounded motor boat, ivory over teal, with a helm console, wind screen and an outboard with a spinning
  propeller.
- float_deck: a 4 x 4 m platform on four float blocks, to build on. Its walking surface is at z = 0.
- drain_pump: skid-mounted pump with a turning flywheel and a ribbed intake hose over the front into the water.
- air_bell: a brass diving bell on three weighted legs with lit portholes and an air valve.
Boats and the deck float: the boats' origin is the water line, amidships; bows face -Y (game +z).
Livelier, shinier colours than the Basin's rusty ones (Matt, 2026-12-15).
Exec after kit_machines.py, then build_machine('raft' | ...). art/tools/run_drowned.py does both."""
import math, os, bpy, bmesh, random
from mathutils import Vector

_old_mm_d = _mm


def _mm():
    M = _old_mm_d()

    def mat(name, color, rough, metal, emit=None, strength=0, alpha=None):
        m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
        m.use_nodes = True
        for n in list(m.node_tree.nodes):
            if n.name in ("AO_BAKE", "GLTF_OUT"):
                m.node_tree.nodes.remove(n)
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*color, 1)
        b.inputs["Roughness"].default_value = rough
        b.inputs["Metallic"].default_value = metal
        if emit:
            b.inputs["Emission Color"].default_value = (*emit, 1)
            b.inputs["Emission Strength"].default_value = strength
        if alpha is not None:
            b.inputs["Alpha"].default_value = alpha
            try:
                m.surface_render_method = "BLENDED"
            except Exception:
                pass
        return m

    M["foam"] = mat("mach_foam_orange", (0.78, 0.19, 0.028), 0.55, 0.0)
    M["foamw"] = mat("mach_foam_white", (0.74, 0.72, 0.66), 0.6, 0.0)
    M["wood"] = mat("mach_wood", (0.23, 0.115, 0.045), 0.72, 0.0)
    M["wood2"] = mat("mach_wood_pale", (0.36, 0.21, 0.09), 0.68, 0.0)
    M["wood3"] = mat("mach_wood_dark", (0.14, 0.07, 0.032), 0.75, 0.0)
    M["rope"] = mat("mach_rope", (0.5, 0.36, 0.17), 0.9, 0.0)
    M["ivory"] = mat("mach_enamel_ivory", (0.72, 0.66, 0.5), 0.24, 0.15)
    M["teal"] = mat("mach_enamel_teal", (0.022, 0.19, 0.23), 0.22, 0.4)
    M["coral"] = mat("mach_enamel_coral", (0.62, 0.09, 0.04), 0.25, 0.3)
    M["gunmetal"] = mat("mach_gunmetal", (0.07, 0.075, 0.085), 0.3, 0.85)
    M["hose"] = mat("mach_hose", (0.02, 0.055, 0.05), 0.55, 0.1)
    M["pane"] = mat("mach_pane", (0.55, 0.85, 0.9), 0.04, 0.0, alpha=0.24)
    M["porthole"] = mat("mach_porthole", (0.25, 0.85, 0.95), 0.08, 0.0, (0.15, 0.75, 0.95), 2.6)
    M["lamp"] = mat("mach_lamp", (1.0, 0.72, 0.35), 0.2, 0.0, (1.0, 0.62, 0.22), 5.0)
    M["port_red"] = mat("mach_lamp_red", (1.0, 0.1, 0.06), 0.2, 0.0, (1.0, 0.08, 0.04), 4.0)
    return M


def _smooth(o, angle=42):
    for p in o.data.polygons:
        p.use_smooth = True
    o.data.set_sharp_from_angle(angle=math.radians(angle))
    return o


def lathe(K, name, profile, centre, mat, steps=36, closed_top=True, closed_bot=True):
    """[(radius, z), ...] turned about the vertical axis through `centre`."""
    o = K.cyl(name, 0.1, 0.1, centre, mat, v=8)
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        rings.append([bm.verts.new((r * math.cos(i * 2 * math.pi / steps), r * math.sin(i * 2 * math.pi / steps), z))
                      for i in range(steps)])
    for a, b in zip(rings, rings[1:]):
        for i in range(steps):
            j = (i + 1) % steps
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if closed_bot:
        bm.faces.new(list(reversed(rings[0])))
    if closed_top:
        bm.faces.new(rings[-1])
    bm.normal_update()
    bm.to_mesh(o.data)
    bm.free()
    o.location = centre
    o.rotation_euler = (0, 0, 0)
    o.scale = (1, 1, 1)
    return _smooth(o)


def mesh(K, name, verts, faces, mat, smooth=True, angle=40):
    """A mesh from points and faces, in world space."""
    o = K.cyl(name, 0.1, 0.1, (0, 0, 0), mat, v=8)
    bm = bmesh.new()
    vs = [bm.verts.new(v) for v in verts]
    for f in faces:
        try:
            bm.faces.new([vs[i] for i in f])
        except ValueError:
            pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    o.location = (0, 0, 0)
    o.rotation_euler = (0, 0, 0)
    o.scale = (1, 1, 1)
    if smooth:
        _smooth(o, angle)
    return o


def float_block(K, name, x, y, z, sx, sy, sz, yaw=0.0):
    """An orange float block with a white band and two strap ties."""
    K.box(name, (sx, sy, sz), (x, y, z), "foam", min(sz, sx) * 0.3, rot=(0, 0, yaw), seg=4)
    K.box(name + "_band", (sx + 0.012, sy * 0.16, sz + 0.012), (x, y, z), "foamw", sz * 0.3, rot=(0, 0, yaw))
    for s in (-1, 1):
        K.box(f"{name}_strap{s}", (sx + 0.02, 0.035, sz + 0.02), (x, y + s * sy * 0.3, z), "rubber", sz * 0.3, rot=(0, 0, yaw))


def lashing(K, name, at, axis="x", r=0.055):
    rot = (0, math.pi / 2, 0) if axis == "x" else (math.pi / 2, 0, 0)
    for i in range(3):
        off = (i - 1) * 0.022
        p = (at[0] + off, at[1], at[2]) if axis == "x" else (at[0], at[1] + off, at[2])
        K.torus(f"{name}_{i}", r, 0.011, p, "rope", rot=rot, v=14)


def planks(K, name, w, length, z, t, n, seed=3, y0=0.0, inset=0.0):
    """Planks running along Y, each a slightly different length and tone."""
    rnd = random.Random(seed)
    pw = w / n
    for i in range(n):
        x = -w / 2 + pw * (i + 0.5)
        ln = length - rnd.uniform(0.0, 0.09) - inset
        dy = rnd.uniform(-0.025, 0.025)
        tone = ("wood", "wood2", "wood", "wood3")[rnd.randrange(4)]
        K.box(f"{name}{i}", (pw - 0.022, ln, t), (x, y0 + dy, z + rnd.uniform(-0.004, 0.004)), tone, 0.012, rot=(0, 0, rnd.uniform(-0.006, 0.006)), seg=2)
        for s in (-1, 1):
            K.cyl(f"{name}{i}_nail{s}", 0.012, 0.008, (x, y0 + dy + s * (ln / 2 - 0.09), z + t / 2 + 0.002), "gunmetal", v=8)


def _m_raft(K):
    W, L = 2.6, 3.6
    # float blocks under the frame, three a side, half in the water
    for i, y in enumerate((-1.18, 0.0, 1.18)):
        for s in (-1, 1):
            float_block(K, f"float{i}_{s}", s * 0.86, y, -0.06, 0.66, 0.98, 0.34, yaw=s * 0.02 * (i - 1))
    # scrap tube frame: two long rails and four cross poles
    for s in (-1, 1):
        K.seg(f"rail{s}", (s * 1.2, -L / 2 + 0.06, 0.14), (s * 1.2, L / 2 - 0.06, 0.14), 0.055, "gunmetal", 16)
        K.sph(f"rail_capf{s}", 0.062, (s * 1.2, -L / 2 + 0.06, 0.14), "brass", 12)
        K.sph(f"rail_capb{s}", 0.062, (s * 1.2, L / 2 - 0.06, 0.14), "brass", 12)
    for i, y in enumerate((-1.62, -0.58, 0.58, 1.62)):
        K.seg(f"cross{i}", (-1.27, y, 0.175), (1.27, y, 0.175), 0.042, "gunmetal", 14)
        for s in (-1, 1):
            lashing(K, f"lash{i}_{s}", (s * 1.2, y, 0.155), "y", 0.072)
    planks(K, "plank", W - 0.28, L - 0.06, 0.245, 0.055, 9)
    # rubber bumper along the sides
    for s in (-1, 1):
        K.seg(f"bump{s}", (s * 1.29, -1.55, 0.2), (s * 1.29, 1.55, 0.2), 0.045, "rubber", 10)
    # short posts and a sagging rope rail down each side (front half stays open to step on)
    for s in (-1, 1):
        ys = (-0.55, 0.55, 1.62)
        for i, y in enumerate(ys):
            K.cyl(f"post{s}{i}", 0.032, 0.5, (s * 1.2, y, 0.5), "gunmetal", v=12)
            K.sph(f"postcap{s}{i}", 0.042, (s * 1.2, y, 0.755), "brass", 12)
        for i in range(len(ys) - 1):
            a, b = ys[i], ys[i + 1]
            K.cable(f"rope{s}{i}", [(s * 1.2, a, 0.72), (s * 1.215, (a + b) / 2, 0.6), (s * 1.2, b, 0.72)], 0.016, "rope")
    # stern: the helm post with a two-handled tiller bar
    K.cyl("helm_base", 0.13, 0.05, (0, 0.92, 0.3), "gunmetal", v=20)
    K.cyl("helm_post", 0.038, 0.72, (0, 0.92, 0.66), "steel", v=14)
    K.torus("helm_collar", 0.052, 0.012, (0, 0.92, 0.55), "brass", v=16)
    K.seg("helm_bar", (-0.27, 0.92, 1.02), (0.27, 0.92, 1.02), 0.024, "gunmetal", 12)
    for s in (-1, 1):
        K.seg(f"grip{s}", (s * 0.19, 0.92, 1.02), (s * 0.31, 0.92, 1.02), 0.036, "rubber", 14)
    K.sph("helm_knob", 0.038, (0, 0.92, 1.035), "brass", 14)
    # hand-cranked paddle wheels behind the stern
    for s in (-1, 1):
        K.beam(f"arm{s}", (s * 0.98, 1.5, 0.28), (s * 0.98, 2.02, 0.2), 0.06, 0.05, "gunmetal")
    with K.anim("paddle", (0, 2.02, 0.17), 'x', 'spin'):
        K.cyl("axle", 0.035, 2.02, (0, 2.02, 0.17), "steel", rot=(0, math.pi / 2, 0), v=12)
        for s in (-1, 1):
            cx = s * 0.6
            for k in range(2):
                K.torus(f"wheel{s}{k}", 0.27, 0.018, (cx + (k - 0.5) * 0.3, 2.02, 0.17), "gunmetal", rot=(0, math.pi / 2, 0), v=28)
            for i in range(8):
                a = i * math.pi / 4
                K.box(f"blade{s}{i}", (0.36, 0.17, 0.022), (cx, 2.02 + math.cos(a) * 0.23, 0.17 + math.sin(a) * 0.23), "coral", 0.008, rot=(a, 0, 0))
                K.seg(f"spoke{s}{i}", (cx, 2.02, 0.17), (cx, 2.02 + math.cos(a) * 0.26, 0.17 + math.sin(a) * 0.26), 0.009, "steel", 6)
    # bow lamp on a bent pole
    K.cable("lamp_pole", [(-1.08, -1.6, 0.27), (-1.08, -1.6, 0.86), (-1.04, -1.68, 1.12), (-0.98, -1.76, 1.16)], 0.026, "gunmetal")
    K.cyl("lamp_cap", 0.085, 0.045, (-0.98, -1.76, 1.135), "brass", r2=0.035, v=16)
    K.cyl("lamp_glass", 0.055, 0.12, (-0.98, -1.76, 1.05), "lamp", v=16)
    K.cyl("lamp_foot", 0.066, 0.028, (-0.98, -1.76, 0.98), "brass", v=16)
    for i in range(4):
        a = i * math.pi / 2 + math.pi / 4
        K.seg(f"lamp_bar{i}", (-0.98 + math.cos(a) * 0.064, -1.76 + math.sin(a) * 0.064, 0.99), (-0.98 + math.cos(a) * 0.064, -1.76 + math.sin(a) * 0.064, 1.12), 0.006, "gunmetal", 6)
    # a supply crate lashed down and a coil of rope
    K.box("crate", (0.48, 0.4, 0.3), (0.82, -1.18, 0.43), "teal", 0.04)
    K.box("crate_lid", (0.5, 0.42, 0.05), (0.82, -1.18, 0.6), "ivory", 0.02)
    for s in (-1, 1):
        K.box(f"crate_strap{s}", (0.035, 0.44, 0.34), (0.82 + s * 0.14, -1.18, 0.46), "rubber", 0.01)
    for i in range(4):
        K.torus(f"coil{i}", 0.19 - i * 0.018, 0.022, (-0.78, -0.9, 0.295 + i * 0.022), "rope", v=28)
    return W, 4.3


def _hull_section(y, L, beam):
    """Half-width, keel depth and sheer height of the skiff at station y (bow at -L/2)."""
    t = (y + L / 2) / L  # 0 bow, 1 stern
    w = beam / 2 * min(1.0, math.sin(min(1.0, t / 0.62) * math.pi / 2) ** 0.72) * (1 - 0.1 * max(0.0, t - 0.75) / 0.25)
    w = max(w, 0.02)
    keel = -0.27 + 0.34 * max(0.0, 1 - t / 0.26) ** 2
    sheer = 0.42 + 0.2 * max(0.0, 1 - t / 0.45) ** 2
    return w, keel, sheer


def _m_skiff(K):
    L, B = 4.6, 2.0
    N, M = 34, 15
    ys = [-L / 2 + L * i / N for i in range(N + 1)]

    def ring(y, shrink, lift):
        w, keel, sheer = _hull_section(y, L, B)
        pts = []
        for j in range(M):
            u = -1 + 2 * j / (M - 1)  # -1 port gunwale, 0 keel, 1 starboard gunwale
            a = abs(u)
            x = math.copysign(math.sin(a * math.pi / 2) ** 0.62, u) * max(0.0, w - shrink)
            z = keel + lift + (sheer - keel - lift) * a ** 2.6
            pts.append((x, y, z))
        return pts

    def skin(name, rings, mat, flip=False):
        verts = [p for r in rings for p in r]
        faces = []
        for i in range(len(rings) - 1):
            for j in range(M - 1):
                a, b = i * M + j, (i + 1) * M + j
                f = (a, b, b + 1, a + 1)
                faces.append(tuple(reversed(f)) if flip else f)
        return mesh(K, name, verts, faces, mat, angle=50)

    outer = [ring(y, 0.0, 0.0) for y in ys]
    inner = [ring(min(L / 2 - 0.09, max(-L / 2 + 0.16, y)), 0.09, 0.1) for y in ys]
    skin("hull", outer, "ivory")
    skin("hull_in", inner, "teal", flip=True)
    # transom (stern face) and bow stem
    last_o, last_i = outer[-1], inner[-1]
    mesh(K, "transom", last_o, [tuple(range(M))], "teal", smooth=False)
    mesh(K, "transom_in", last_i, [tuple(reversed(range(M)))], "teal", smooth=False)
    mesh(K, "bulkhead", inner[0], [tuple(range(M))], "teal", smooth=False)
    # teal boot stripe and rubber gunwale following the sheer
    for s, j in ((-1, 0), (1, M - 1)):
        rim = [outer[i][j] for i in range(0, N + 1, 2)]
        K.cable(f"gunwale{s}", rim, 0.052, "rubber")
        K.cable(f"rubline{s}", [(p[0] * 1.012, p[1], p[2] - 0.085) for p in rim], 0.02, "coral")
        K.cable(f"caprail{s}", [(p[0] * 0.95, p[1], p[2] + 0.035) for p in rim], 0.018, "brass")
    K.cable("stern_bar", [outer[-1][0], (0, L / 2 + 0.01, 0.43), outer[-1][M - 1]], 0.045, "rubber")
    # a sole just above the water line, out to the hull's skin (no water ever shows inside), with planks on it
    SOLE = 0.05
    sole = []
    for y in ys:
        if y < -1.0:
            continue
        w, keel, sheer = _hull_section(min(L / 2 - 0.09, y), L, B)
        a = max(0.0, (SOLE - keel - 0.1) / (sheer - keel - 0.1)) ** (1 / 2.6)
        x = math.sin(a * math.pi / 2) ** 0.62 * max(0.0, w - 0.09) + 0.015
        sole.append([(-x, min(y, L / 2 - 0.02), SOLE), (x, min(y, L / 2 - 0.02), SOLE)])
    mesh(K, "sole", [p for r in sole for p in r], [(i * 2, (i + 1) * 2, (i + 1) * 2 + 1, i * 2 + 1) for i in range(len(sole) - 1)], "teal", smooth=False)
    planks(K, "floor", 1.3, 2.6, SOLE + 0.012, 0.025, 6, seed=11, y0=0.6)
    # fore deck: a rounded ivory lid over the bow with a hatch and a lamp
    deck = []
    stations = [y for y in ys if y <= -0.95]
    for y in stations:
        w, keel, sheer = _hull_section(y, L, B)
        deck.append([((-1 + 2 * j / 8) * (w - 0.03), y, sheer - 0.01 + 0.07 * (1 - (-1 + 2 * j / 8) ** 2)) for j in range(9)])
    faces = [(i * 9 + j, (i + 1) * 9 + j, (i + 1) * 9 + j + 1, i * 9 + j + 1) for i in range(len(deck) - 1) for j in range(8)]
    mesh(K, "foredeck", [p for r in deck for p in r], faces, "ivory")
    K.box("hatch", (0.5, 0.44, 0.05), (0, -1.45, 0.555), "teal", 0.05)
    K.box("hatch_grip", (0.16, 0.035, 0.035), (0, -1.33, 0.595), "steel", 0.012)
    K.cyl("bow_lamp_base", 0.075, 0.06, (0, -2.05, 0.66), "brass", v=18)
    K.sph("bow_lamp", 0.062, (0, -2.05, 0.72), "lamp", 16)
    for s, m in ((-1, "port_red"), (1, "green")):
        K.sph(f"nav{s}", 0.034, (s * 0.64, -1.25, 0.6), m, 12)
        K.cyl(f"nav_base{s}", 0.044, 0.03, (s * 0.64, -1.25, 0.575), "gunmetal", v=14)
    # console: rounded pedestal, screen, gauge, wheel and a wrap-round wind screen
    K.box("console", (0.66, 0.34, 0.72), (0, -0.62, 0.3), "teal", 0.1)
    K.box("console_top", (0.72, 0.4, 0.09), (0, -0.62, 0.69), "ivory", 0.04, rot=(math.radians(-12), 0, 0))
    K.box("screen", (0.3, 0.15, 0.015), (-0.12, -0.57, 0.745), "screen", 0.006, rot=(math.radians(-12), 0, 0))
    K.cyl("dial", 0.06, 0.02, (0.19, -0.57, 0.748), "brass", rot=(math.radians(-12), 0, 0), v=20)
    K.cyl("dial_face", 0.045, 0.01, (0.19, -0.568, 0.759), "cream", rot=(math.radians(-12), 0, 0), v=20)
    wheel_at = Vector((0, -0.4, 0.56))
    tilt = math.radians(68)
    K.torus("wheel", 0.16, 0.022, wheel_at, "rubber", rot=(tilt, 0, 0), v=32)
    for i in range(3):
        a = i * 2 * math.pi / 3 + math.pi / 2
        end = wheel_at + Vector((math.cos(a) * 0.15, math.sin(a) * 0.15 * math.cos(tilt), math.sin(a) * 0.15 * math.sin(tilt)))
        K.seg(f"spoke{i}", wheel_at, end, 0.012, "brass", 8)
    K.sph("wheel_hub", 0.035, wheel_at, "brass", 12)
    pane, rim = [], []
    for k in range(13):
        a = -1 + 2 * k / 12
        x = a * 0.62
        y = -0.93 + 0.2 * a * a
        pane.append([(x, y, 0.7), (x * 0.95, y + 0.14, 1.03)])
        rim.append((x * 0.95, y + 0.14, 1.035))
    faces = [(i * 2, (i + 1) * 2, (i + 1) * 2 + 1, i * 2 + 1) for i in range(12)]
    mesh(K, "windscreen", [p for r in pane for p in r], faces, "pane")
    K.cable("screen_rim", rim[::2], 0.017, "brass")
    for i in (0, 12):
        K.seg(f"screen_post{i}", pane[i][0], pane[i][1], 0.016, "brass", 8)
    # helm seat and a stern bench with a cell box
    K.box("seat", (0.62, 0.34, 0.09), (0, 0.42, 0.24), "coral", 0.04)
    K.box("seat_back", (0.62, 0.08, 0.3), (0, 0.6, 0.43), "coral", 0.035, rot=(math.radians(-8), 0, 0))
    K.box("seat_post", (0.14, 0.14, 0.26), (0, 0.44, 0.08), "gunmetal", 0.03)
    K.box("bench", (1.5, 0.36, 0.08), (0, 1.66, 0.22), "wood2", 0.02)
    K.box("cellbox", (0.46, 0.3, 0.24), (-0.5, 1.66, 0.38), "teal", 0.05)
    for i in range(3):
        K.cyl(f"cell{i}", 0.045, 0.2, (-0.62 + i * 0.12, 1.66, 0.54), "cellv", v=14)
        K.torus(f"cell_ring{i}", 0.047, 0.009, (-0.62 + i * 0.12, 1.66, 0.58), "brass", v=14)
    K.cable("feed", [(-0.4, 1.8, 0.4), (-0.2, 2.05, 0.55), (-0.08, 2.22, 0.66)], 0.018, "copper")
    float_block(K, "stern_float", 0.52, 1.7, 0.36, 0.34, 0.3, 0.2)
    # outboard motor on the transom
    K.box("mount", (0.34, 0.14, 0.2), (0, L / 2 + 0.05, 0.42), "gunmetal", 0.03)
    K.box("cowl", (0.4, 0.46, 0.36), (0, L / 2 + 0.24, 0.68), "coral", 0.14, seg=5)
    K.box("cowl_band", (0.415, 0.475, 0.05), (0, L / 2 + 0.24, 0.58), "ivory", 0.02)
    K.vent("cowl_vent", (0, L / 2 + 0.475, 0.72), 0.22, 0.12, 4)
    K.box("leg", (0.11, 0.18, 0.82), (0, L / 2 + 0.22, 0.12), "gunmetal", 0.04)
    K.box("plate", (0.3, 0.34, 0.03), (0, L / 2 + 0.24, -0.12), "gunmetal", 0.012)
    K.cyl("gear_case", 0.075, 0.34, (0, L / 2 + 0.26, -0.3), "gunmetal", rot=(math.pi / 2, 0, 0), v=18)
    with K.anim("prop", (0, L / 2 + 0.47, -0.3), 'y', 'spin', turns=3):
        K.sph("prop_hub", 0.05, (0, L / 2 + 0.47, -0.3), "brass", 14)
        for i in range(3):
            a = i * 2 * math.pi / 3
            K.box(f"pblade{i}", (0.09, 0.018, 0.17), (math.sin(a) * 0.1, L / 2 + 0.47, -0.3 + math.cos(a) * 0.1), "brass", 0.008, rot=(0, a, math.radians(18)))
    return B + 0.1, L + 0.6


def _m_float_deck(K):
    S = 4.0
    # four big float blocks; the water line sits about 0.45 m under the boards
    for sx in (-1, 1):
        for sy in (-1, 1):
            float_block(K, f"float{sx}{sy}", sx * 1.02, sy * 1.02, -0.44, 1.5, 1.6, 0.5)
    for s in (-1, 1):
        K.box(f"beam_y{s}", (0.14, S - 0.08, 0.14), (s * 1.02, 0, -0.14), "gunmetal", 0.02)
        K.box(f"beam_x{s}", (S - 0.08, 0.14, 0.14), (0, s * 1.02, -0.14), "gunmetal", 0.02)
    planks(K, "plank", S - 0.14, S - 0.03, -0.04, 0.07, 13, seed=7)
    # metal edge frame with corner plates and mooring cleats
    for s in (-1, 1):
        K.box(f"edge_x{s}", (S, 0.09, 0.13), (0, s * (S / 2 - 0.045), -0.065), "teal", 0.022)
        K.box(f"edge_y{s}", (0.09, S, 0.13), (s * (S / 2 - 0.045), 0, -0.065), "teal", 0.022)
        K.seg(f"bump_x{s}", (-S / 2 + 0.2, s * S / 2, -0.09), (S / 2 - 0.2, s * S / 2, -0.09), 0.055, "rubber", 10)
        K.seg(f"bump_y{s}", (s * S / 2, -S / 2 + 0.2, -0.09), (s * S / 2, S / 2 - 0.2, -0.09), 0.055, "rubber", 10)
    for sx in (-1, 1):
        for sy in (-1, 1):
            x, y = sx * (S / 2 - 0.17), sy * (S / 2 - 0.17)
            K.box(f"plate{sx}{sy}", (0.34, 0.34, 0.016), (x, y, 0.002), "gunmetal", 0.006)
            for i in range(4):
                K.bolt(f"pb{sx}{sy}{i}", (x + (i % 2 - 0.5) * 0.24, y + (i // 2 - 0.5) * 0.24, 0.014), 'z', 0.018, "brass")
            K.cyl(f"cleat_post{sx}{sy}", 0.035, 0.075, (x, y, 0.045), "brass", v=12)
            K.seg(f"cleat_bar{sx}{sy}", (x - 0.1, y, 0.085), (x + 0.1, y, 0.085), 0.022, "brass", 10)
    return S, S


def ribbed_hose(K, name, pts, r, mat="hose", rib="rubber", n=26):
    """A thick corrugated hose along a smooth path through `pts`."""
    K.cable(name, pts, r, mat)
    P = [Vector(p) for p in pts]

    def at(t):
        i = min(len(P) - 2, int(t * (len(P) - 1)))
        u = t * (len(P) - 1) - i
        p0, p1, p2, p3 = P[max(0, i - 1)], P[i], P[i + 1], P[min(len(P) - 1, i + 2)]
        return 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3)

    for k in range(1, n):
        t = k / n
        p = at(t)
        d = at(min(1, t + 0.01)) - at(max(0, t - 0.01))
        K.torus(f"{name}_rib{k}", r * 1.02, r * 0.22, p, rib, rot=d.to_track_quat('Z', 'Y').to_euler(), v=16)


def _m_drain_pump(K):
    # skids and base plate
    for s in (-1, 1):
        K.seg(f"skid{s}", (s * 0.55, -0.62, 0.07), (s * 0.55, 0.66, 0.07), 0.065, "gunmetal", 14)
        K.sph(f"skid_f{s}", 0.075, (s * 0.55, -0.62, 0.07), "brass", 12)
        K.sph(f"skid_b{s}", 0.075, (s * 0.55, 0.66, 0.07), "brass", 12)
    K.box("base", (1.24, 1.14, 0.1), (0, 0.03, 0.17), "gunmetal", 0.03)
    K.box("deck", (1.12, 1.02, 0.03), (0, 0.03, 0.23), "panel2", 0.01)
    # pump volute: a fat teal drum facing the front, with a brass face ring and bolts
    K.cyl("volute", 0.34, 0.34, (-0.12, -0.13, 0.62), "teal", rot=(math.pi / 2, 0, 0), v=44, bevel=0.07)
    K.torus("volute_ring", 0.27, 0.022, (-0.12, -0.31, 0.62), "brass", rot=(math.pi / 2, 0, 0), v=40)
    for i in range(10):
        a = i * math.pi / 5
        K.bolt(f"vb{i}", (-0.12 + math.cos(a) * 0.27, -0.33, 0.62 + math.sin(a) * 0.27), 'y', 0.02, "steel")
    K.cyl("eye", 0.14, 0.12, (-0.12, -0.34, 0.62), "gunmetal", rot=(math.pi / 2, 0, 0), v=28, bevel=0.02)
    K.box("saddle", (0.5, 0.36, 0.16), (-0.12, -0.12, 0.31), "gunmetal", 0.04)
    # intake hose: out of the eye, over the front and down into the water
    ribbed_hose(K, "intake", [(-0.12, -0.4, 0.62), (-0.14, -0.66, 0.66), (-0.2, -0.88, 0.45), (-0.24, -0.98, 0.08), (-0.26, -1.02, -0.45)], 0.1)
    K.cyl("strainer", 0.14, 0.2, (-0.26, -1.02, -0.5), "brass", v=20, bevel=0.02)
    for i in range(8):
        a = i * math.pi / 4
        K.box(f"slot{i}", (0.02, 0.02, 0.13), (-0.26 + math.cos(a) * 0.14, -1.02 + math.sin(a) * 0.14, -0.5), "rubber", 0.004)
    # motor behind with cooling fins
    K.cyl("motor", 0.2, 0.44, (-0.12, 0.3, 0.62), "coral", rot=(math.pi / 2, 0, 0), v=32, bevel=0.04)
    for i in range(6):
        K.torus(f"fin{i}", 0.205, 0.012, (-0.12, 0.16 + i * 0.055, 0.62), "gunmetal", rot=(math.pi / 2, 0, 0), v=32)
    K.box("motor_foot", (0.34, 0.36, 0.16), (-0.12, 0.3, 0.33), "gunmetal", 0.03)
    # flywheel on the side
    K.cyl("shaft", 0.035, 0.34, (0.2, 0.06, 0.62), "steel", rot=(0, math.pi / 2, 0), v=14)
    with K.anim("flywheel", (0.38, 0.06, 0.62), 'x', 'spin'):
        K.torus("fw_rim", 0.31, 0.038, (0.38, 0.06, 0.62), "brass", rot=(0, math.pi / 2, 0), v=44)
        K.cyl("fw_hub", 0.07, 0.09, (0.38, 0.06, 0.62), "gunmetal", rot=(0, math.pi / 2, 0), v=20, bevel=0.015)
        for i in range(5):
            a = i * 2 * math.pi / 5
            K.seg(f"fw_spoke{i}", (0.38, 0.06, 0.62), (0.38, 0.06 + math.cos(a) * 0.3, 0.62 + math.sin(a) * 0.3), 0.022, "brass", 10)
    K.box("bearing", (0.08, 0.14, 0.42), (0.47, 0.06, 0.43), "gunmetal", 0.025)
    # discharge riser with an elbow and a flanged spout out the back
    K.seg("riser", (-0.12, -0.13, 0.92), (-0.12, -0.13, 1.34), 0.095, "copper", 20)
    K.torus("flange_lo", 0.11, 0.022, (-0.12, -0.13, 0.98), "brass", v=24)
    K.sph("elbow", 0.105, (-0.12, -0.13, 1.34), "copper", 18)
    K.seg("spout", (-0.12, -0.13, 1.34), (-0.12, 0.5, 1.34), 0.095, "copper", 20)
    K.torus("flange_hi", 0.11, 0.022, (-0.12, 0.46, 1.34), "brass", rot=(math.pi / 2, 0, 0), v=24)
    K.cyl("spout_mouth", 0.072, 0.02, (-0.12, 0.505, 1.34), "rubber", rot=(math.pi / 2, 0, 0), v=20)
    K.seg("brace", (-0.12, 0.36, 0.8), (-0.12, 0.36, 1.25), 0.025, "steel", 8)
    K.torus("valve", 0.09, 0.016, (-0.12, -0.13, 1.49), "coral", v=24)
    K.seg("valve_stem", (-0.12, -0.13, 1.36), (-0.12, -0.13, 1.49), 0.018, "steel", 8)
    for i in range(4):
        a = i * math.pi / 2
        K.seg(f"valve_spoke{i}", (-0.12, -0.13, 1.49), (-0.12 + math.cos(a) * 0.09, -0.13 + math.sin(a) * 0.09, 1.49), 0.008, "coral", 6)
    # control box with a screen, gauge and status lamp
    K.box("ctl", (0.26, 0.2, 0.42), (0.36, -0.36, 0.54), "ivory", 0.05)
    K.box("ctl_post", (0.08, 0.08, 0.14), (0.36, -0.36, 0.29), "gunmetal", 0.02)
    K.box("ctl_screen", (0.18, 0.012, 0.11), (0.36, -0.465, 0.64), "screen", 0.006)
    K.gauge("ctl_g", (0.36, -0.47, 0.47), 0.055)
    K.sph("ctl_led", 0.025, (0.36, -0.36, 0.775), "green", 10)
    K.cable("pwr", [(0.36, -0.28, 0.4), (0.26, 0.1, 0.3), (0.06, 0.34, 0.42)], 0.018, "rubber")
    return 1.4, 1.5


def _m_air_bell(K):
    R = 0.72
    # weight ring and three splayed legs with broad pads
    K.torus("weight", 0.74, 0.07, (0, 0, 0.2), "gunmetal", v=48)
    for i in range(3):
        a = i * 2 * math.pi / 3 + math.pi / 2
        c, s = math.cos(a), math.sin(a)
        K.cable(f"leg{i}", [(c * 0.6, s * 0.6, 1.02), (c * 0.8, s * 0.8, 0.62), (c * 0.86, s * 0.86, 0.08)], 0.052, "gunmetal")
        K.cyl(f"pad{i}", 0.17, 0.08, (c * 0.86, s * 0.86, 0.04), "brass", v=20, bevel=0.02)
        K.box(f"ingot{i}", (0.3, 0.16, 0.16), (c * 0.74, s * 0.74, 0.22), "gunmetal", 0.035, rot=(0, 0, a + math.pi / 2))
    # the bell: open underneath, a lighter inner skin, rolled brass rim
    prof = [(R, 0.86), (R * 0.99, 1.2), (R * 0.93, 1.55), (R * 0.78, 1.86), (R * 0.54, 2.06), (R * 0.24, 2.17), (0.08, 2.2)]
    lathe(K, "bell", prof, (0, 0, 0), "brass", 48, closed_top=True, closed_bot=False)
    lathe(K, "bell_in", [(r * 0.93, z - 0.02) for r, z in prof], (0, 0, 0), "teal", 48, closed_top=True, closed_bot=False)
    K.torus("rim", R, 0.052, (0, 0, 0.86), "brass", v=56)
    K.torus("band", R * 0.975, 0.03, (0, 0, 1.3), "gunmetal", v=56)
    K.torus("band2", R * 0.8, 0.024, (0, 0, 1.83), "gunmetal", v=48)
    for i in range(24):
        a = i * math.pi / 12
        K.sph(f"rivet{i}", 0.018, (math.cos(a) * (R * 0.975 + 0.028), math.sin(a) * (R * 0.975 + 0.028), 1.3), "brass", 8)
    # four lit portholes
    for i in range(4):
        a = i * math.pi / 2 - math.pi / 2
        c, s = math.cos(a), math.sin(a)
        rr = R * 0.95
        rot = (math.pi / 2 - 0.16, 0, a + math.pi / 2)
        K.cyl(f"port_frame{i}", 0.19, 0.08, (c * rr, s * rr, 1.53), "gunmetal", rot=rot, v=32, bevel=0.015)
        K.cyl(f"port_glass{i}", 0.145, 0.03, (c * (rr + 0.04), s * (rr + 0.04), 1.536), "porthole", rot=rot, v=32)
        for k in range(6):
            b = k * math.pi / 3
            t = Vector((-s, c, 0))
            u = Vector((0, 0, 1))
            p = Vector((c * (rr + 0.045), s * (rr + 0.045), 1.536)) + t * math.cos(b) * 0.168 + u * math.sin(b) * 0.168
            K.sph(f"port_bolt{i}_{k}", 0.014, p, "brass", 8)
    # a lamp under the crown so the inside glows, and the air nozzle ring
    K.cyl("inner_lamp", 0.16, 0.05, (0, 0, 2.02), "porthole", v=24)
    K.cyl("inner_pipe", 0.035, 0.9, (0, 0, 1.55), "copper", v=12)
    K.torus("nozzle_ring", 0.22, 0.026, (0, 0, 1.1), "copper", v=32)
    for s in (-1, 1):
        K.seg(f"nozzle_arm{s}", (0, 0, 1.1), (s * 0.22, 0, 1.1), 0.018, "copper", 8)
    # top: lifting eye, valve wheel and coiled air hose down to a tank
    K.cyl("crown", 0.14, 0.12, (0, 0, 2.23), "gunmetal", v=24, bevel=0.02)
    K.torus("eye", 0.11, 0.028, (0, 0, 2.37), "gunmetal", rot=(math.pi / 2, 0, 0), v=24)
    with K.anim("valve", (0.27, 0, 2.16), 'z', 'spin'):
        K.torus("vw", 0.11, 0.018, (0.27, 0, 2.16), "coral", v=24)
        for i in range(4):
            a = i * math.pi / 2
            K.seg(f"vw_s{i}", (0.27, 0, 2.16), (0.27 + math.cos(a) * 0.11, math.sin(a) * 0.11, 2.16), 0.009, "coral", 6)
    K.seg("vw_stem", (0.27, 0, 1.98), (0.27, 0, 2.17), 0.022, "steel", 8)
    ribbed_hose(K, "air_hose", [(-0.1, 0.05, 2.24), (-0.4, 0.34, 2.3), (-0.62, 0.62, 1.9), (-0.64, 0.66, 1.2), (-0.56, 0.62, 0.66)], 0.04, n=34)
    for i, x in enumerate((-0.56, -0.34)):
        K.cyl(f"tank{i}", 0.1, 0.5, (x, 0.64 - i * 0.02, 0.4), "teal" if i == 0 else "coral", v=24, bevel=0.04)
        K.cyl(f"tank_valve{i}", 0.03, 0.09, (x, 0.64 - i * 0.02, 0.69), "brass", v=12)
    return 1.9, 1.9


# ---- the higher levels (Matt, 2026-12-27): they need far more restoration and Memory Cores ----------------------
# Built on the level below's builder, with the extra hardware a Memory Core drives. `glowc` is the core's cold light.

def _memory_core(K, name, centre, size=0.09):
    """A small blue-violet glowing block held in a brass cradle: what the top machines run on."""
    x, y, z = centre
    K.box(f"{name}_core", (size, size, size * 1.35), (x, y, z), "glowv", size * 0.18)
    for s in (-1, 1):
        K.torus(f"{name}_cage{s}", size * 0.95, 0.012, (x, y, z + s * size * 0.55), "brass", v=24)
    for i in range(4):
        a = i * math.pi / 2 + math.pi / 4
        K.seg(f"{name}_bar{i}", (x + math.cos(a) * size * 0.95, y + math.sin(a) * size * 0.95, z - size * 0.55),
              (x + math.cos(a) * size * 0.95, y + math.sin(a) * size * 0.95, z + size * 0.55), 0.008, "brass", 6)


def _level5(fn_name, old, new):
    """The kit's four-level builder with a fifth entry in its per-level tables."""
    src = open(os.path.join(os.path.expanduser("~/Projects/regrowth-game/art/tools"), "kit_machines.py")).read()
    start = src.index(f"def {fn_name}(")
    end = src.index("\ndef _m_", start)
    body = src[start:end]
    assert old in body, (fn_name, old)
    ns = globals()
    exec(compile(body.replace(old, new).replace(f"def {fn_name}(", f"def {fn_name}5("), fn_name, "exec"), ns)
    return ns[f"{fn_name}5"]


def _m_grass_5(K):
    size = _level5("_grass_machine", '("steel", "brass", "glowv", "glowg")[lvl - 1]',
                   '("steel", "brass", "glowv", "glowg", "porthole")[lvl - 1]')(K, 5)
    top = 0.14 + 0.9 + 0.5 * 5
    # a memory core riding above the head, and a second, wider broadcast ring below it
    _memory_core(K, "g5", (0, 0, top + 1.06), 0.13)
    K.seg("g5_stem", (0, 0, top + 0.7), (0, 0, top + 0.94), 0.022, "teal", 10)
    K.torus("g5_ring", 0.82, 0.032, (0, 0, top - 0.95), "teal", v=56)
    K.torus("g5_glow", 0.82, 0.012, (0, 0, top - 0.9), "porthole", v=56)
    for i in range(4):
        a = i * math.pi / 2 + math.pi / 4
        c, s = math.cos(a), math.sin(a)
        K.seg(f"g5_strut{i}", (0, 0, top - 0.55), (c * 0.82, s * 0.82, top - 0.95), 0.018, "gunmetal", 8)
        K.cyl(f"g5_cup{i}", 0.06, 0.12, (c * 0.82, s * 0.82, top - 0.99), "brass", v=14, r2=0.03)
    return size[0] + 0.2, size[1] + 0.2


def _m_flower_5(K):
    size = _level5("_mister_machine", '("petal2", "petal", "glowv", "glowg")[lvl - 1]',
                   '("petal2", "petal", "glowv", "glowg", "porthole")[lvl - 1]')(K, 5)
    top = 0.14 + 1.0 + 0.35 * 5
    _memory_core(K, "f5", (0, 0, top + 0.42), 0.11)
    K.seg("f5_stem", (0, 0, top + 0.12), (0, 0, top + 0.3), 0.02, "teal", 10)
    # a crown of petal dishes catching the light above the arms
    for i in range(6):
        a = i * math.pi / 3
        c, s = math.cos(a), math.sin(a)
        K.seg(f"f5_rib{i}", (0, 0, top + 0.12), (c * 0.46, s * 0.46, top + 0.34), 0.016, "teal", 8)
        K.sph(f"f5_dish{i}", 0.085, (c * 0.5, s * 0.5, top + 0.37), "ivory", 14)
        K.sph(f"f5_eye{i}", 0.038, (c * 0.5, s * 0.5, top + 0.44), "porthole", 10)
    return size


def _m_drain_pump_2(K):
    _m_drain_pump(K)
    # a second intake, a twin flywheel and a ball governor over the motor
    ribbed_hose(K, "intake2", [(-0.12, -0.3, 0.45), (0.1, -0.62, 0.42), (0.18, -0.86, 0.2), (0.2, -0.98, -0.45)], 0.085)
    K.cyl("strainer2", 0.12, 0.18, (0.2, -0.98, -0.5), "brass", v=20, bevel=0.02)
    K.cyl("shaft2", 0.035, 0.3, (-0.44, 0.06, 0.62), "steel", rot=(0, math.pi / 2, 0), v=14)
    with K.anim("flywheel2", (-0.6, 0.06, 0.62), 'x', 'spin', turns=2):
        K.torus("fw2_rim", 0.27, 0.034, (-0.6, 0.06, 0.62), "teal", rot=(0, math.pi / 2, 0), v=44)
        K.cyl("fw2_hub", 0.06, 0.08, (-0.6, 0.06, 0.62), "gunmetal", rot=(0, math.pi / 2, 0), v=20, bevel=0.015)
        for i in range(5):
            a = i * 2 * math.pi / 5 + 0.3
            K.seg(f"fw2_spoke{i}", (-0.6, 0.06, 0.62), (-0.6, 0.06 + math.cos(a) * 0.26, 0.62 + math.sin(a) * 0.26), 0.02, "brass", 10)
    K.seg("gov_post", (-0.12, 0.3, 0.8), (-0.12, 0.3, 1.52), 0.026, "gunmetal", 10)
    with K.anim("governor", (-0.12, 0.3, 1.72), 'z', 'spin', turns=3):
        K.seg("gov_spindle", (-0.12, 0.3, 1.5), (-0.12, 0.3, 1.88), 0.014, "steel", 8)
        K.sph("gov_cap", 0.04, (-0.12, 0.3, 1.9), "brass", 10)
        for s in (-1, 1):
            K.seg(f"gov_arm{s}", (-0.12, 0.3, 1.86), (-0.12 + s * 0.2, 0.3, 1.66), 0.012, "steel", 8)
            K.seg(f"gov_link{s}", (-0.12, 0.3, 1.58), (-0.12 + s * 0.2, 0.3, 1.66), 0.01, "steel", 8)
            K.sph(f"gov_ball{s}", 0.062, (-0.12 + s * 0.2, 0.3, 1.66), "brass", 14)
    K.sph("gov_lamp", 0.045, (-0.12, 0.08, 1.02), "porthole", 10)
    return 1.7, 1.6


def _m_algae_tower_2(K):
    _m_algae_tower(K)
    # two satellite columns plumbed into the tall one, and a memory core timing the light
    for k, x in enumerate((-0.78, 0.78)):
        K.cyl(f"s_base{k}", 0.27, 0.14, (x, 0, 0.07), "dark", v=24, bevel=0.02)
        K.cyl(f"s_tube{k}", 0.15, 1.25, (x, 0, 0.77), "algae", v=28)
        K.cyl(f"s_glass{k}", 0.18, 1.28, (x, 0, 0.77), "chamber", v=28)
        for z in (0.2, 0.77, 1.38):
            K.torus(f"s_band{k}_{z}", 0.185, 0.02, (x, 0, z), "brass" if z == 0.77 else "teal", v=28)
        K.cyl(f"s_cap{k}", 0.22, 0.1, (x, 0, 1.46), "panel2", v=24)
        K.sph(f"s_lamp{k}", 0.05, (x, 0, 1.55), "porthole", 10)
        K.seg(f"s_pipe{k}", (x, 0, 1.3), (x * 0.45, 0, 1.55), 0.035, "copper", 10)
        K.seg(f"s_pipe_lo{k}", (x, 0, 0.3), (x * 0.45, 0, 0.35), 0.035, "copper", 10)
    K.seg("core_stem", (0, 0, 2.6), (0, 0, 2.82), 0.02, "teal", 10)
    _memory_core(K, "a2", (0, 0, 2.96), 0.12)
    return 2.1, 1.3
