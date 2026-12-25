"""Frost Spine machines (Matt, 2026-12-25) for the machine kit (art/tools/kit_machines.py in the art folder):
- ember_stove: heater level 1. A round-bellied stove, deep red enamel and brass, Emberstone glowing in a lantern
  chamber behind a guard cage. No power.
- radiant_heater: heater level 2. A curved parabolic dish of glowing coils on a slim pedestal that sweeps slowly.
- thermal_tower: heater level 3. A tapered cream and vermilion column with stacked fins, a glowing core and a
  turning crown.
- thaw_engine: heater level 4. A reactor drum with a glowing window, two flywheels, a radiant dome and stacks.
- core_drill: tripod derrick whose hollow barrel spins and bobs, with a rack of blue ice cores.
- melt_tower: a snow scoop turns round the base and feeds a heated tank with a water window.
The warm machines keep livelier, shinier colours than the Basin's rusty ones (Matt, 2026-12-15).
Exec after kit_machines.py, then build_machine('ember_stove' | ...). art/tools/run_frost.py does both."""
import math, bpy, bmesh
from mathutils import Vector

_old_mm_f = _mm


def _mm():
    M = _old_mm_f()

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

    M["enamel"] = mat("mach_enamel_red", (0.42, 0.045, 0.028), 0.22, 0.35)
    M["ivory"] = mat("mach_enamel_ivory", (0.72, 0.66, 0.5), 0.28, 0.15)
    M["teal"] = mat("mach_enamel_teal", (0.03, 0.2, 0.24), 0.25, 0.4)
    M["gunmetal"] = mat("mach_gunmetal", (0.07, 0.075, 0.085), 0.3, 0.85)
    M["ember"] = mat("mach_ember", (1.0, 0.32, 0.04), 0.2, 0.0, (1.0, 0.26, 0.02), 5.0)
    M["emberhot"] = mat("mach_ember_core", (1.0, 0.6, 0.2), 0.2, 0.0, (1.0, 0.55, 0.12), 8.0)
    M["coil"] = mat("mach_coil", (0.9, 0.22, 0.03), 0.35, 0.3, (1.0, 0.2, 0.02), 4.0)
    M["mirror"] = mat("mach_mirror", (0.82, 0.7, 0.55), 0.14, 1.0)
    M["icecore"] = mat("mach_ice_core", (0.35, 0.72, 0.95), 0.06, 0.0, (0.2, 0.55, 0.9), 0.7, alpha=0.75)
    M["snow"] = mat("mach_snow", (0.82, 0.86, 0.9), 0.75, 0.0)
    M["pane"] = mat("mach_pane", (0.9, 0.75, 0.6), 0.04, 0.0, alpha=0.2)
    return M


def _lathe(o, profile, centre, steps=36, closed_top=True, closed_bot=True):
    """Replace o's mesh with `profile` [(radius, z), ...] turned about the vertical axis through `centre`."""
    cx, cy, cz = centre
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
    me = o.data
    bm.to_mesh(me)
    bm.free()
    o.location = (cx, cy, cz)
    o.rotation_euler = (0, 0, 0)
    o.scale = (1, 1, 1)
    for p in me.polygons:
        p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(42))
    return o


def lathe(K, name, profile, centre, mat, steps=36, **kw):
    o = K.cyl(name, 0.1, 0.1, centre, mat, v=8)
    return _lathe(o, profile, centre, steps, **kw)


def shard(K, name, base, h, r, mat, tilt=0.0, yaw=0.0):
    """A six-sided Emberstone / ice crystal with a pointed tip."""
    o = lathe(K, name, [(r * 0.7, 0), (r, h * 0.2), (r * 0.85, h * 0.7), (0.004, h)], base, mat, steps=6)
    o.data.set_sharp_from_angle(angle=math.radians(10))
    o.rotation_euler = (tilt * math.cos(yaw), tilt * math.sin(yaw), yaw)
    return o


def _m_ember_stove(K):
    # hearth plate
    lathe(K, "hearth", [(0.5, 0.0), (0.5, 0.035), (0.46, 0.06)], (0, 0, 0), "gunmetal", 32)
    K.torus("hearth_ring", 0.47, 0.012, (0, 0, 0.055), "brass", v=40)
    # three curved legs with round feet
    for i in range(3):
        a = -math.pi / 2 + i * 2 * math.pi / 3 + math.pi / 3
        c, s = math.cos(a), math.sin(a)
        K.cable(f"leg{i}", [(c * 0.22, s * 0.22, 0.34), (c * 0.34, s * 0.34, 0.24), (c * 0.33, s * 0.33, 0.12), (c * 0.38, s * 0.38, 0.075)], 0.036, "gunmetal")
        K.sph(f"foot{i}", 0.05, (c * 0.385, s * 0.385, 0.08), "brass", 14)
    # round belly in deep red enamel
    lathe(K, "belly", [(0.14, 0.24), (0.27, 0.29), (0.34, 0.39), (0.355, 0.5), (0.33, 0.6), (0.285, 0.66), (0.29, 0.69)], (0, 0, 0), "enamel", 40)
    K.torus("belly_band", 0.357, 0.016, (0, 0, 0.5), "brass", v=48)
    K.torus("belly_lip", 0.29, 0.022, (0, 0, 0.69), "brass", v=40)
    # stoke door on the front with a glowing grille
    K.cyl("door_frame", 0.14, 0.06, (0, -0.335, 0.47), "brass", rot=(math.pi / 2, 0, 0), v=32, bevel=0.01)
    K.cyl("door_glow", 0.112, 0.02, (0, -0.362, 0.47), "ember", rot=(math.pi / 2, 0, 0), v=32)
    for i, x in enumerate((-0.072, -0.024, 0.024, 0.072)):
        h = 2 * math.sqrt(max(0.0, 0.112 ** 2 - x * x))
        K.box(f"bar{i}", (0.016, 0.016, h), (x, -0.378, 0.47), "gunmetal", 0.005)
    K.sph("knob", 0.022, (0.14, -0.375, 0.47), "brass", 10)
    K.box("hinge", (0.03, 0.03, 0.14), (-0.135, -0.35, 0.47), "gunmetal", 0.008)
    # lantern chamber: a tray of Emberstone inside a guard cage with glass
    lathe(K, "tray", [(0.24, 0.69), (0.25, 0.72), (0.22, 0.745)], (0, 0, 0), "gunmetal", 32)
    with K.anim("embers", (0, 0, 0.82), 'z', 'pulse', amp=0.06):
        shard(K, "stone0", (0.0, 0.0, 0.735), 0.26, 0.075, "emberhot", 0.06, 0.4)
        shard(K, "stone1", (0.09, 0.04, 0.73), 0.17, 0.055, "ember", 0.34, 0.5)
        shard(K, "stone2", (-0.08, 0.06, 0.73), 0.19, 0.055, "ember", -0.3, -0.6)
        shard(K, "stone3", (-0.04, -0.09, 0.73), 0.13, 0.05, "ember", 0.35, 1.9)
        shard(K, "stone4", (0.08, -0.07, 0.73), 0.11, 0.04, "emberhot", -0.4, 2.3)
    K.cyl("glass", 0.205, 0.3, (0, 0, 0.89), "pane", v=32)
    for i in range(8):
        a = (i + 0.5) * math.pi / 4
        c, s = math.cos(a), math.sin(a)
        K.cable(f"cage{i}", [(c * 0.225, s * 0.225, 0.73), (c * 0.235, s * 0.235, 0.9), (c * 0.19, s * 0.19, 1.04), (c * 0.11, s * 0.11, 1.09)], 0.01, "brass")
    # domed cap with a finial
    lathe(K, "cap", [(0.25, 1.04), (0.245, 1.07), (0.17, 1.13), (0.07, 1.165), (0.02, 1.17)], (0, 0, 0), "enamel", 36)
    K.torus("cap_rim", 0.248, 0.016, (0, 0, 1.052), "brass", v=40)
    K.sph("finial", 0.04, (0, 0, 1.2), "brass", 12)
    # flue pipe bending up at the back, with a little cowl
    K.cable("flue", [(0, 0.3, 0.5), (0, 0.43, 0.54), (0, 0.45, 0.7), (0, 0.45, 1.2), (0, 0.45, 1.36)], 0.06, "gunmetal")
    for z in (0.78, 1.14):
        K.torus(f"flue_band{z}", 0.066, 0.012, (0, 0.45, z), "brass", v=20)
    lathe(K, "cowl", [(0.11, 0.0), (0.085, 0.045), (0.02, 0.085)], (0, 0.45, 1.39), "enamel", 20)
    # carry handle on the side (the stove is light enough to move as an outpost)
    K.cable("handle", [(0.33, -0.08, 0.62), (0.46, -0.06, 0.66), (0.46, 0.06, 0.66), (0.33, 0.08, 0.62)], 0.018, "brass")
    K.seg("grip", (0.462, -0.05, 0.66), (0.462, 0.05, 0.66), 0.028, "gunmetal", 14)
    return 1.0, 1.0


def _m_radiant_heater(K):
    # low oval base
    K.box("base", (1.3, 0.8, 0.1), (0, 0, 0.05), "gunmetal", 0.045)
    K.box("base2", (1.05, 0.62, 0.1), (0, 0, 0.14), "ivory", 0.05)
    K.box("trim", (1.07, 0.64, 0.025), (0, 0, 0.19), "brass", 0.01)
    for sx in (-1, 1):
        for sy in (-1, 1):
            K.bolt(f"a{sx}{sy}", (sx * 0.56, sy * 0.31, 0.105), 'z', 0.028, "brass")
    # pedestal with a power gauge
    lathe(K, "ped", [(0.2, 0.18), (0.14, 0.34), (0.11, 0.7), (0.14, 0.82)], (0, 0.06, 0), "ivory", 32)
    K.torus("ped_ring", 0.125, 0.018, (0, 0.06, 0.55), "brass", v=32)
    K.gauge("g", (0, -0.075, 0.42), 0.06)
    K.box("psu", (0.34, 0.22, 0.24), (-0.42, 0.1, 0.31), "teal", 0.07)
    K.box("psu_led", (0.14, 0.012, 0.03), (-0.42, -0.015, 0.34), "screen", 0.005)
    K.box("psu_led2", (0.03, 0.012, 0.03), (-0.36, -0.015, 0.28), "green", 0.005)
    K.cable("cable", [(-0.42, 0.21, 0.3), (-0.42, 0.36, 0.14), (-0.15, 0.3, 0.2), (-0.05, 0.15, 0.35)], 0.022)
    # the dish on its yoke, sweeping slowly from side to side
    CZ = 1.38
    with K.anim("dish", (0, 0.06, 0.86), 'z', 'swing', amp=0.28):
        K.cyl("swivel", 0.15, 0.08, (0, 0.06, 0.86), "gunmetal", v=28, bevel=0.015)
        for sx in (-1, 1):
            K.cable(f"yoke{sx}", [(0, 0.06, 0.9), (sx * 0.42, 0.08, 0.95), (sx * 0.62, 0.09, 1.15), (sx * 0.615, 0.09, CZ)], 0.038, "gunmetal")
            K.cyl(f"pivot{sx}", 0.06, 0.1, (sx * 0.6, 0.09, CZ), "brass", rot=(0, math.pi / 2, 0), v=20, bevel=0.01)
        # parabolic reflector: built lying flat then stood up to face the front
        prof = [(0.02, 0.0), (0.2, 0.022), (0.38, 0.08), (0.5, 0.15), (0.56, 0.21)]
        back = [(r, z - 0.05) for r, z in prof]
        d = lathe(K, "dish_in", prof, (0, 0.14, CZ), "mirror", 44, closed_top=False, closed_bot=False)
        d.rotation_euler = (math.pi / 2, 0, 0)
        d2 = lathe(K, "dish_out", back, (0, 0.14, CZ), "enamel", 44, closed_top=False, closed_bot=True)
        d2.rotation_euler = (math.pi / 2, 0, 0)
        K.torus("rim", 0.562, 0.033, (0, -0.045, CZ), "brass", rot=(math.pi / 2, 0, 0), v=56)
        for i, (R, y) in enumerate(((0.12, 0.08), (0.23, 0.055), (0.34, 0.02))):
            K.torus(f"coil{i}", R, 0.022, (0, y, CZ), "coil", rot=(math.pi / 2, 0, 0), v=48)
        K.cyl("core", 0.06, 0.1, (0, 0.06, CZ), "emberhot", rot=(math.pi / 2, 0, 0), v=20, bevel=0.015)
        for i in range(3):
            a = i * 2 * math.pi / 3 + math.pi / 2
            K.seg(f"strut{i}", (math.cos(a) * 0.53, -0.04, CZ + math.sin(a) * 0.53), (0, -0.15, CZ), 0.011, "gunmetal", 10)
        K.cyl("cap", 0.05, 0.045, (0, -0.16, CZ), "brass", rot=(math.pi / 2, 0, 0), v=20, bevel=0.01)
    return 1.3, 0.8


def _m_thermal_tower(K):
    lathe(K, "plinth", [(0.95, 0.0), (0.95, 0.12), (0.82, 0.2), (0.72, 0.34)], (0, 0, 0), "gunmetal", 12)
    K.torus("plinth_band", 0.93, 0.02, (0, 0, 0.12), "hazard", v=12)
    # tapered column: ivory with a vermilion waist
    lathe(K, "col_lo", [(0.6, 0.34), (0.5, 0.7), (0.43, 1.25)], (0, 0, 0), "ivory", 36)
    lathe(K, "col_mid", [(0.36, 1.25), (0.33, 2.6)], (0, 0, 0), "gunmetal", 36)
    lathe(K, "col_hi", [(0.4, 2.6), (0.34, 3.2), (0.28, 3.55), (0.3, 3.62)], (0, 0, 0), "enamel", 36)
    for z, r in ((0.34, 0.61), (1.25, 0.44), (2.6, 0.405), (3.2, 0.345)):
        K.torus(f"ring{z}", r, 0.028, (0, 0, z), "brass", v=48)
    # glowing core: tall slots behind the fins
    for i in range(8):
        a = i * math.pi / 4 + math.pi / 8
        K.box(f"slot{i}", (0.09, 0.05, 1.15), (math.cos(a) * 0.335, math.sin(a) * 0.335, 1.92), "coil", 0.02, rot=(0, 0, a - math.pi / 2))
    # stacked radial fins
    for i in range(9):
        z = 1.42 + i * 0.128
        lathe(K, f"fin{i}", [(0.33, z), (0.6 - i * 0.012, z + 0.012), (0.6 - i * 0.012, z + 0.03), (0.33, z + 0.05)], (0, 0, 0), "mirror", 40,
              closed_top=False, closed_bot=False)
    for i in range(4):
        a = i * math.pi / 2
        c, s = math.cos(a), math.sin(a)
        K.cable(f"rib{i}", [(c * 0.56, s * 0.56, 0.4), (c * 0.66, s * 0.66, 0.9), (c * 0.64, s * 0.64, 1.6), (c * 0.6, s * 0.6, 2.55), (c * 0.4, s * 0.4, 2.85)], 0.045, "enamel")
        K.sph(f"rib_foot{i}", 0.085, (c * 0.57, s * 0.57, 0.38), "gunmetal", 16)
    # access hatch, gauge and status screen on the front
    K.box("hatch", (0.34, 0.08, 0.46), (0, -0.52, 0.72), "teal", 0.05, rot=(math.radians(-10), 0, 0))
    K.box("screen", (0.22, 0.012, 0.1), (0, -0.585, 0.83), "screen", 0.006, rot=(math.radians(-10), 0, 0))
    K.gauge("g", (0, -0.575, 0.62), 0.065)
    # turning crown: a heat-spreader ring with vanes and a glowing lamp under a cap
    lathe(K, "neck", [(0.18, 3.62), (0.16, 3.86)], (0, 0, 0), "gunmetal", 24)
    K.cyl("lamp", 0.2, 0.26, (0, 0, 4.0), "emberhot", v=28, bevel=0.03)
    for i in range(6):
        a = i * math.pi / 3
        K.seg(f"guard{i}", (math.cos(a) * 0.23, math.sin(a) * 0.23, 3.84), (math.cos(a) * 0.23, math.sin(a) * 0.23, 4.16), 0.016, "brass", 10)
    lathe(K, "cap", [(0.36, 4.14), (0.33, 4.19), (0.18, 4.3), (0.03, 4.36)], (0, 0, 0), "enamel", 36)
    K.sph("finial", 0.045, (0, 0, 4.4), "brass", 12)
    with K.anim("crown", (0, 0, 3.72), 'z', 'spin', turns=1):
        K.torus("crown_ring", 0.52, 0.035, (0, 0, 3.72), "brass", v=56)
        for i in range(12):
            a = i * math.pi / 6
            K.box(f"vane{i}", (0.2, 0.025, 0.15), (math.cos(a) * 0.4, math.sin(a) * 0.4, 3.72), "ivory", 0.008, rot=(math.radians(25), 0, a))
    return 1.9, 1.9


def _m_thaw_engine(K):
    W, D = 3.6, 2.8
    K.box("skid", (W, D, 0.14), (0, 0, 0.07), "gunmetal", 0.05)
    K.box("deck", (W - 0.2, D - 0.2, 0.1), (0, 0, 0.19), "teal", 0.04)
    K.box("hazard_f", (W - 0.4, 0.03, 0.06), (0, -D / 2 + 0.02, 0.12), "hazard", 0.006)
    for sx in (-1, 1):
        for sy in (-1, 1):
            K.bolt(f"an{sx}{sy}", (sx * (W / 2 - 0.12), sy * (D / 2 - 0.12), 0.25), 'z', 0.05, "brass")
    # reactor drum lying across, with a glowing front window
    DZ = 1.25
    K.cyl("drum", 0.82, 1.7, (0, 0.15, DZ), "enamel", rot=(0, math.pi / 2, 0), v=48, bevel=0.09)
    for x in (-0.62, 0.0, 0.62):
        K.torus(f"band{x}", 0.828, 0.035, (x, 0.15, DZ), "brass", rot=(0, math.pi / 2, 0), v=56)
    for x in (-0.55, 0.55):
        K.box(f"cradle{x}", (0.22, 1.3, 0.5), (x, 0.15, 0.48), "gunmetal", 0.08)
    K.cyl("win_frame", 0.42, 0.16, (0, -0.66, DZ), "brass", rot=(math.pi / 2, 0, 0), v=40, bevel=0.03)
    K.cyl("win_glow", 0.33, 0.04, (0, -0.74, DZ), "emberhot", rot=(math.pi / 2, 0, 0), v=40)
    for i in range(3):
        K.box(f"wbar{i}", (0.66, 0.025, 0.035), (0, -0.765, DZ - 0.15 + i * 0.15), "gunmetal", 0.008)
    for i in range(10):
        a = i * math.pi / 5
        K.bolt(f"wb{i}", (math.cos(a) * 0.375, -0.745, DZ + math.sin(a) * 0.375), 'y', 0.028, "gunmetal")
    # two flywheels, one each side
    for k, sx in enumerate((-1, 1)):
        x = sx * 1.3
        with K.anim(f"wheel{k}", (x, 0.15, DZ), 'x', 'spin', turns=sx):
            K.torus(f"tyre{k}", 0.66, 0.085, (x, 0.15, DZ), "gunmetal", rot=(0, math.pi / 2, 0), v=56)
            K.torus(f"tyre_in{k}", 0.56, 0.028, (x, 0.15, DZ), "coil", rot=(0, math.pi / 2, 0), v=56)
            K.cyl(f"hub{k}", 0.16, 0.24, (x, 0.15, DZ), "brass", rot=(0, math.pi / 2, 0), v=28, bevel=0.03)
            for i in range(5):
                a = i * 2 * math.pi / 5
                K.beam(f"spoke{k}{i}", (x, 0.15, DZ), (x, 0.15 + math.cos(a) * 0.62, DZ + math.sin(a) * 0.62), 0.07, 0.1, "ivory", 0.025)
        K.seg(f"axle{k}", (sx * 0.85, 0.15, DZ), (sx * 1.5, 0.15, DZ), 0.075, "mirror", 20)
        K.beam(f"pillow{k}", (sx * 1.55, 0.15, 0.24), (sx * 1.5, 0.15, DZ), 0.2, 0.3, "teal", 0.07)
        K.sph(f"cap{k}", 0.13, (sx * 1.52, 0.15, DZ), "brass", 20)
    # radiant dome on top with coil rings
    lathe(K, "dome_base", [(0.62, 0.0), (0.62, 0.14), (0.54, 0.18)], (0, 0.15, 2.0), "gunmetal", 40)
    lathe(K, "dome", [(0.5, 0.0), (0.47, 0.18), (0.36, 0.34), (0.2, 0.44), (0.04, 0.48)], (0, 0.15, 2.16), "pane", 40)
    lathe(K, "heart", [(0.16, 0.0), (0.2, 0.14), (0.12, 0.3), (0.02, 0.36)], (0, 0.15, 2.18), "emberhot", 24)
    for i in range(8):
        a = i * math.pi / 4
        c, s = math.cos(a), math.sin(a)
        K.cable(f"rib{i}", [(c * 0.53, 0.15 + s * 0.53, 2.14), (c * 0.45, 0.15 + s * 0.45, 2.44), (c * 0.24, 0.15 + s * 0.24, 2.62), (c * 0.03, 0.15 + s * 0.03, 2.68)], 0.022, "brass")
    K.sph("top", 0.075, (0, 0.15, 2.7), "brass", 16)
    with K.anim("halo", (0, 0.15, 2.38), 'z', 'spin', turns=1):
        K.torus("halo_ring", 0.68, 0.03, (0, 0.15, 2.38), "coil", v=64)
        for i in range(3):
            a = i * 2 * math.pi / 3
            K.sph(f"bead{i}", 0.065, (math.cos(a) * 0.68, 0.15 + math.sin(a) * 0.68, 2.38), "brass", 14)
    # exhaust stacks at the back with hoods
    for sx in (-1, 1):
        x = sx * 0.72
        K.cable(f"stack{sx}", [(x, 0.7, 1.4), (x, 1.02, 1.55), (x, 1.1, 2.0), (x, 1.1, 3.05)], 0.13, "ivory")
        for z in (2.2, 2.8):
            K.torus(f"sband{sx}{z}", 0.138, 0.022, (x, 1.1, z), "brass", v=28)
        lathe(K, f"hood{sx}", [(0.21, 0.0), (0.17, 0.09), (0.04, 0.17)], (x, 1.1, 3.1), "enamel", 24)
    # control desk in front
    K.box("desk", (0.62, 0.3, 0.55), (-1.15, -0.95, 0.5), "teal", 0.09)
    K.box("desk_top", (0.66, 0.36, 0.05), (-1.15, -0.97, 0.79), "gunmetal", 0.02, rot=(math.radians(-18), 0, 0))
    K.box("desk_scr", (0.4, 0.2, 0.012), (-1.15, -0.99, 0.825), "screen", 0.005, rot=(math.radians(-18), 0, 0))
    K.gauge("g1", (1.0, -0.82, 0.6), 0.1)
    K.gauge("g2", (1.28, -0.82, 0.6), 0.1)
    K.box("gbox", (0.62, 0.22, 0.32), (1.14, -0.7, 0.58), "ivory", 0.08)
    K.box("gleg", (0.12, 0.12, 0.2), (1.14, -0.7, 0.34), "gunmetal", 0.02)
    for sx in (-1, 1):
        K.cable(f"feed{sx}", [(sx * 0.9, -0.5, 0.3), (sx * 0.95, -0.2, 0.7), (sx * 0.84, 0.0, 1.0)], 0.055, "copper")
    return W, D


def _m_core_drill(K):
    # sled with runners, so it reads as built for the glacier
    for sx in (-1, 1):
        K.cable(f"runner{sx}", [(sx * 0.78, -1.02, 0.2), (sx * 0.8, -0.82, 0.06), (sx * 0.8, 0.8, 0.06), (sx * 0.78, 0.95, 0.12)], 0.05, "gunmetal")
    K.box("deck", (1.7, 1.55, 0.1), (0, 0, 0.14), "gunmetal", 0.04)
    K.box("deck2", (1.5, 1.35, 0.05), (0, 0, 0.21), "teal", 0.02)
    K.box("hazard", (1.5, 0.03, 0.06), (0, -0.78, 0.15), "hazard", 0.006)
    # collar over the hole and ice cuttings
    lathe(K, "collar", [(0.34, 0.22), (0.34, 0.34), (0.22, 0.38)], (0, 0, 0), "brass", 32)
    for i in range(9):
        a = i * 0.72
        K.sph(f"chip{i}", 0.035 + (i % 3) * 0.012, (math.cos(a) * (0.4 + (i % 2) * 0.06), math.sin(a) * 0.4, 0.25), "snow", 8)
    # tripod derrick
    TOP = 3.15
    feet = [(-0.72, -0.62), (0.72, -0.62), (0.0, 0.7)]
    for i, (x, y) in enumerate(feet):
        K.seg(f"leg{i}", (x, y, 0.2), (x * 0.14, y * 0.14, TOP), 0.055, "ivory", 16)
        K.cyl(f"shoe{i}", 0.11, 0.08, (x, y, 0.26), "gunmetal", v=16, bevel=0.012)
        K.sph(f"joint{i}", 0.075, (x * 0.62, y * 0.62, 1.34), "brass", 12)
    for i in range(3):
        a, b = feet[i], feet[(i + 1) % 3]
        K.seg(f"brace{i}", (a[0] * 0.62, a[1] * 0.62, 1.34), (b[0] * 0.62, b[1] * 0.62, 1.34), 0.022, "gunmetal", 8)
    K.cyl("crown", 0.19, 0.16, (0, 0, TOP + 0.04), "enamel", v=28, bevel=0.035)
    K.cyl("pulley", 0.13, 0.07, (0, -0.02, TOP + 0.22), "brass", rot=(math.pi / 2, 0, 0), v=24, bevel=0.012)
    K.sph("beacon", 0.065, (0.11, 0.08, TOP + 0.17), "emberhot", 12)
    # guide rails and the drill motor riding on them
    for sx in (-1, 1):
        K.seg(f"rail{sx}", (sx * 0.19, 0.02, 0.34), (sx * 0.19, 0.02, TOP), 0.028, "mirror", 14)
    K.box("motor", (0.5, 0.34, 0.36), (0, 0.04, 2.3), "enamel", 0.1)
    for i in range(3):
        K.torus(f"cool{i}", 0.13, 0.016, (0, 0.04, 2.52 + i * 0.05), "gunmetal", v=24)
    # the hollow core barrel: spins, with flights and a toothed bit
    with K.anim("barrel", (0, 0, 1.2), 'z', 'spin', turns=3):
        K.cyl("tube", 0.135, 1.55, (0, 0, 1.28), "gunmetal", v=28)
        for z in (0.6, 1.3, 1.98):
            K.torus(f"collar{z}", 0.14, 0.018, (0, 0, z), "mirror", v=32)
        for i in range(34):
            a = i * 0.56
            z = 0.56 + i * 0.043
            K.box(f"flight{i}", (0.1, 0.022, 0.03), (math.cos(a) * 0.145, math.sin(a) * 0.145, z), "brass", 0.006, rot=(0, 0, a), seg=1)
        lathe(K, "bit", [(0.14, 0.4), (0.15, 0.52), (0.12, 0.55)], (0, 0, 0), "gunmetal", 24)
        for i in range(8):
            a = i * math.pi / 4
            K.cyl(f"tooth{i}", 0.028, 0.09, (math.cos(a) * 0.13, math.sin(a) * 0.13, 0.36), "mirror", rot=(math.pi, 0, 0), r2=0.004, v=8)
    K.cable("hose", [(0.2, 0.2, 2.4), (0.55, 0.45, 1.9), (0.66, 0.55, 0.9), (0.6, 0.5, 0.35)], 0.032)
    # rack of pulled cores, and the control box
    K.box("rack", (0.5, 0.36, 0.07), (-0.52, 0.42, 0.28), "gunmetal", 0.015)
    for i in range(3):
        y = 0.3 + i * 0.12
        K.cyl(f"core{i}", 0.052, 0.52, (-0.52, y, 0.38), "icecore", rot=(0, math.pi / 2, 0), v=20, bevel=0.008)
        for sx in (-1, 1):
            K.cyl(f"cap{i}{sx}", 0.058, 0.035, (-0.52 + sx * 0.27, y, 0.38), "brass", rot=(0, math.pi / 2, 0), v=16)
    K.box("ctl", (0.3, 0.22, 0.46), (0.56, -0.5, 0.48), "ivory", 0.07)
    K.box("ctl_scr", (0.2, 0.012, 0.12), (0.56, -0.615, 0.58), "screen", 0.006)
    K.box("ctl_led", (0.035, 0.012, 0.035), (0.62, -0.615, 0.42), "green", 0.005)
    return 1.75, 2.0


def _m_melt_tower(K):
    lathe(K, "pad", [(1.0, 0.0), (1.0, 0.08), (0.9, 0.13)], (0, 0, 0), "gunmetal", 40)
    K.torus("pad_ring", 0.97, 0.014, (0, 0, 0.09), "brass", v=56)
    # heated tank with a water window
    lathe(K, "tank_lo", [(0.52, 0.13), (0.56, 0.3), (0.56, 0.55)], (0, 0, 0), "teal", 40)
    K.cyl("water", 0.45, 0.62, (0, 0, 0.88), "water", v=40)
    K.cyl("window", 0.49, 0.64, (0, 0, 0.88), "pane", v=40)
    for i in range(6):
        a = i * math.pi / 3 + math.pi / 6
        K.seg(f"post{i}", (math.cos(a) * 0.52, math.sin(a) * 0.52, 0.52), (math.cos(a) * 0.52, math.sin(a) * 0.52, 1.24), 0.035, "brass", 12)
    lathe(K, "tank_hi", [(0.57, 1.2), (0.55, 1.36), (0.34, 1.52)], (0, 0, 0), "teal", 40)
    for z, r in ((0.55, 0.57), (1.2, 0.58)):
        K.torus(f"band{z}", r, 0.03, (0, 0, z), "brass", v=56)
    for z in (0.66, 0.82, 0.98, 1.1):
        K.torus(f"coil{z}", 0.505, 0.017, (0, 0, z), "coil", v=56)
    # mast and the melt funnel that catches snow
    lathe(K, "mast", [(0.17, 1.5), (0.13, 2.45)], (0, 0, 0), "ivory", 28)
    K.torus("mast_ring", 0.16, 0.02, (0, 0, 1.95), "brass", v=32)
    lathe(K, "funnel", [(0.14, 2.45), (0.34, 2.6), (0.72, 2.92), (0.76, 2.96), (0.7, 2.96), (0.3, 2.66), (0.1, 2.55)], (0, 0, 0), "enamel", 44,
          closed_top=False, closed_bot=False)
    K.torus("funnel_rim", 0.74, 0.032, (0, 0, 2.965), "brass", v=64)
    for i in range(3):
        K.torus(f"fheat{i}", 0.3 + i * 0.13, 0.016, (0, 0, 2.665 + i * 0.1), "coil", v=48)
    for i in range(16):
        a = i * 2.4
        r = 0.12 + (i % 4) * 0.11
        K.sph(f"snow{i}", 0.1 - r * 0.07, (math.cos(a) * r, math.sin(a) * r, 2.7 + r * 0.34), "snow", 10)
    for i in range(3):
        a = i * 2 * math.pi / 3 + math.pi / 2
        c, s = math.cos(a), math.sin(a)
        K.cable(f"stay{i}", [(c * 0.54, s * 0.54, 1.3), (c * 0.62, s * 0.62, 2.1), (c * 0.55, s * 0.55, 2.76)], 0.028, "gunmetal")
    K.cable("down", [(0.0, 0.13, 2.4), (0.0, 0.4, 2.0), (0.0, 0.45, 1.4)], 0.045, "copper")
    # outlet tap and gauge at the front
    K.cable("outlet", [(0, -0.5, 0.42), (0, -0.7, 0.42), (0, -0.74, 0.28)], 0.045, "copper")
    K.torus("valve", 0.07, 0.014, (0, -0.63, 0.53), "enamel", v=24)
    K.seg("valve_stem", (0, -0.63, 0.45), (0, -0.63, 0.53), 0.014, "brass", 8)
    K.gauge("g", (0.3, -0.52, 0.36), 0.065)
    # the scoop arm circling the base, pushing snow towards the intake
    with K.anim("scoop", (0, 0, 0.22), 'z', 'spin', turns=1):
        K.torus("track", 0.66, 0.022, (0, 0, 0.2), "mirror", v=64)
        K.seg("arm", (0.56, 0, 0.24), (0.9, 0, 0.24), 0.035, "gunmetal", 12)
        K.box("blade", (0.05, 0.36, 0.2), (0.9, 0, 0.26), "hazard", 0.015, rot=(0, 0, math.radians(20)))
        for i in range(5):
            K.sph(f"heap{i}", 0.06 - i * 0.006, (0.86 - (i % 2) * 0.05, 0.2 + i * 0.05, 0.17), "snow", 8)
    return 2.0, 2.0
