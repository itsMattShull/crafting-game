"""Kitchen (Matt, 2026-12-24) for the machine kit (art/tools/kit_machines.py in the art folder): a salvaged cooking
counter where honey foods are made. Two-burner cooktop with a simmering pot (its lid rattles while it works) and a
pan, an oven with a glowing window, a cutting board with fresh crops, a tiled backsplash, a shelf of honey jars, a
hood with a spinning fan, and hanging utensils. Exec this after kit_machines.py, then build_machine('kitchen'); the
export lands in art/export/mach_kitchen.glb."""
import math, bpy
from mathutils import Vector
_old_mm_k = _mm
def _mm():
    M = _old_mm_k()
    def mat(name, color, rough, metal, emit=None, strength=0, alpha=None):
        m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
        m.use_nodes = True
        for n in list(m.node_tree.nodes):
            if n.name in ("AO_BAKE", "GLTF_OUT"): m.node_tree.nodes.remove(n)
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
        if emit:
            b.inputs["Emission Color"].default_value = (*emit, 1); b.inputs["Emission Strength"].default_value = strength
        if alpha is not None:
            b.inputs["Alpha"].default_value = alpha
            try: m.surface_render_method = "BLENDED"
            except Exception: pass
        return m
    M["wood"] = mat("mach_wood", (0.42, 0.25, 0.12), 0.7, 0.0)
    M["wood_dark"] = mat("mach_wood_dark", (0.22, 0.12, 0.06), 0.75, 0.0)
    M["tile"] = mat("mach_tile", (0.7, 0.68, 0.6), 0.35, 0.0)
    M["tile2"] = mat("mach_tile_teal", (0.2, 0.42, 0.42), 0.35, 0.0)
    M["honey"] = mat("mach_honey", (0.85, 0.48, 0.05), 0.12, 0.0, (0.9, 0.45, 0.05), 0.6)
    M["glass"] = mat("mach_glass", (0.75, 0.85, 0.85), 0.05, 0.0, alpha=0.35)
    M["burner"] = mat("mach_burner", (1.0, 0.35, 0.08), 0.4, 0.0, (1.0, 0.35, 0.05), 8)
    M["oven"] = mat("mach_oven_glow", (0.9, 0.45, 0.15), 0.3, 0.0, (1.0, 0.5, 0.15), 2.5)
    M["enamel"] = mat("mach_enamel_red", (0.55, 0.08, 0.05), 0.3, 0.1)
    M["stew"] = mat("mach_stew", (0.5, 0.22, 0.06), 0.4, 0.0)
    return M

def _m_kitchen(K):
    W, D, Hh = 1.8, 0.78, 0.92
    # plinth and feet
    K.box("plinth", (W - 0.06, D - 0.08, 0.1), (0, 0.01, 0.05), "dark", 0.02)
    for sx in (-1, 1):
        for sy in (-1, 1): K.box(f"foot{sx}{sy}", (0.12, 0.12, 0.04), (sx * (W / 2 - 0.1), sy * (D / 2 - 0.1), 0.02), "rubber", 0.015)
    # cabinet body
    K.box("cabinet", (W, D - 0.06, Hh - 0.16), (0, 0.03, 0.1 + (Hh - 0.16) / 2), "panel", 0.03)
    # oven (left): door with a glowing window and a bar handle, knobs above it
    OX = -0.46
    K.box("oven_door", (0.78, 0.04, 0.5), (OX, -D / 2 + 0.03, 0.42), "panel2", 0.025)
    K.box("oven_win_frame", (0.56, 0.02, 0.26), (OX, -D / 2 + 0.005, 0.44), "dark", 0.012)
    K.box("oven_win", (0.5, 0.012, 0.2), (OX, -D / 2 - 0.004, 0.44), "oven", 0.006)
    K.seg("oven_handle", (OX - 0.3, -D / 2 - 0.05, 0.62), (OX + 0.3, -D / 2 - 0.05, 0.62), 0.016, "steel", 12)
    for x in (OX - 0.3, OX + 0.3): K.seg(f"oven_hp{x}", (x, -D / 2, 0.62), (x, -D / 2 - 0.05, 0.62), 0.012, "steel", 8)
    K.box("knob_strip", (0.78, 0.04, 0.1), (OX, -D / 2 + 0.03, 0.76), "dark", 0.015)
    for i in range(4):
        x = OX - 0.27 + i * 0.18
        K.cyl(f"knob{i}", 0.032, 0.04, (x, -D / 2 - 0.01, 0.76), "steel", rot=(math.pi / 2, 0, 0), v=16)
        K.box(f"knob_mark{i}", (0.006, 0.01, 0.022), (x, -D / 2 - 0.032, 0.775), "warm", 0.002)
    # cupboard doors (right) with recessed panels, handles and hinges
    for i, x in enumerate((0.21, 0.63)):
        K.box(f"door{i}", (0.4, 0.035, Hh - 0.3), (x, -D / 2 + 0.03, 0.1 + (Hh - 0.24) / 2), "panel2", 0.02)
        K.box(f"door_in{i}", (0.3, 0.02, Hh - 0.44), (x, -D / 2 + 0.008, 0.1 + (Hh - 0.24) / 2), "panel", 0.012)
        hx = x + (0.15 if i == 0 else -0.15)
        K.seg(f"door_h{i}", (hx, -D / 2 - 0.03, 0.5), (hx, -D / 2 - 0.03, 0.7), 0.012, "brass", 8)
    K.box("hazard_kick", (W - 0.1, 0.012, 0.04), (0, -D / 2 + 0.035, 0.12), "hazard", 0.004)
    # worktop: thick steel slab with a dark edge band and a wooden block on the right
    K.box("worktop", (W + 0.04, D + 0.02, 0.06), (0, 0, Hh - 0.03), "steel", 0.02)
    K.box("worktop_edge", (W + 0.05, 0.03, 0.04), (0, -D / 2 - 0.005, Hh - 0.035), "dark", 0.012)
    # cooktop: dark glass plate with two glowing burner rings
    CX = -0.46
    K.box("cooktop", (0.78, 0.52, 0.02), (CX, -0.04, Hh + 0.01), "rubber", 0.008)
    for j, (bx, by, r) in enumerate(((CX - 0.18, 0.05, 0.13), (CX + 0.19, -0.13, 0.11))):
        K.torus(f"burner{j}", r, 0.012, (bx, by, Hh + 0.024), "burner", v=28)
        K.torus(f"burner_in{j}", r * 0.55, 0.009, (bx, by, Hh + 0.024), "burner", v=20)
        for t in range(4):
            a = t * math.pi / 2 + 0.4
            K.box(f"grate{j}{t}", (r * 2.1, 0.018, 0.018), (bx, by, Hh + 0.04), "dark", 0.004, rot=(0, 0, a), seg=1)
    # the pot (back burner): enamel body, steel rim, handles; its lid rattles while it works
    PX, PY = CX - 0.18, 0.05
    K.cyl("pot", 0.13, 0.2, (PX, PY, Hh + 0.15), "enamel", v=28, bevel=0.01)
    K.torus("pot_rim", 0.13, 0.01, (PX, PY, Hh + 0.25), "steel", v=28)
    for sx in (-1, 1): K.torus(f"pot_handle{sx}", 0.03, 0.009, (PX + sx * 0.145, PY, Hh + 0.22), "dark", rot=(math.pi / 2, 0, 0), v=12)
    K.cyl("stew", 0.12, 0.01, (PX, PY, Hh + 0.235), "stew", v=24)
    with K.anim("lid", (PX, PY, Hh + 0.26), 'z', 'bob', amp=0.012):
        K.cyl("lid", 0.135, 0.02, (PX, PY, Hh + 0.262), "steel", v=28, r2=0.11)
        K.sph("lid_knob", 0.022, (PX, PY, Hh + 0.29), "dark", 10)
    # the pan (front burner) with something sizzling in it
    QX, QY = CX + 0.19, -0.13
    K.cyl("pan", 0.12, 0.04, (QX, QY, Hh + 0.07), "dark", v=28, r2=0.13)
    K.cyl("pan_base", 0.105, 0.012, (QX, QY, Hh + 0.055), "steel", v=24)
    K.seg("pan_handle", (QX + 0.12, QY - 0.02, Hh + 0.08), (QX + 0.34, QY - 0.1, Hh + 0.1), 0.014, "wood_dark", 10)
    for i in range(5):
        a = i * 1.26
        K.sph(f"pan_food{i}", 0.03, (QX + math.cos(a) * 0.055, QY + math.sin(a) * 0.055, Hh + 0.085), "tuber" if i % 2 else "gourd", 10)
    # prep area (right): cutting board, knife, berries, a potato and a gourd
    K.box("board", (0.46, 0.3, 0.03), (0.42, -0.08, Hh + 0.015), "wood", 0.01)
    for i in range(3): K.box(f"board_line{i}", (0.42, 0.004, 0.002), (0.42, -0.18 + i * 0.1, Hh + 0.031), "wood_dark", 0.001)
    K.box("knife_blade", (0.18, 0.035, 0.006), (0.36, -0.15, Hh + 0.035), "blade" if False else "steel", 0.003)
    K.box("knife_grip", (0.1, 0.025, 0.018), (0.5, -0.15, Hh + 0.04), "wood_dark", 0.008)
    for i, (x, y) in enumerate(((0.55, 0.0), (0.58, 0.03), (0.52, 0.03), (0.56, 0.06))): K.sph(f"berry{i}", 0.022, (x, y, Hh + 0.05), "berry", 10)
    K.sph("potato", 0.05, (0.3, 0.0, Hh + 0.07), "tuber", 14)
    K.sph("gourd", 0.075, (0.72, 0.2, Hh + 0.08), "gourd", 18)
    K.seg("gourd_stem", (0.72, 0.2, Hh + 0.15), (0.73, 0.21, Hh + 0.19), 0.01, "leaf", 6)
    # honey jars on the worktop
    for i, x in enumerate((0.12, 0.22)):
        K.cyl(f"jar{i}", 0.04, 0.1, (x, 0.24, Hh + 0.05), "honey", v=18, bevel=0.008)
        K.cyl(f"jar_lid{i}", 0.043, 0.02, (x, 0.24, Hh + 0.11), "brass", v=18)
    # backsplash: framed tile wall
    BY = D / 2 - 0.02
    K.box("splash_frame", (W, 0.05, 0.9), (0, BY, Hh + 0.45), "dark", 0.025)
    for r in range(5):
        for c in range(12):
            x = -W / 2 + 0.12 + c * ((W - 0.24) / 11)
            K.box(f"tile{r}_{c}", (0.125, 0.01, 0.13), (x, BY - 0.03, Hh + 0.1 + r * 0.15), "tile2" if (r + c) % 5 == 0 else "tile", 0.006, seg=1)
    # shelf with more honey and spice tins
    SZ = Hh + 0.88
    K.box("shelf", (1.0, 0.2, 0.03), (0.35, BY - 0.12, SZ), "wood", 0.01)
    for sx in (-1, 1): K.box(f"shelf_br{sx}", (0.03, 0.18, 0.12), (0.35 + sx * 0.45, BY - 0.11, SZ - 0.07), "dark", 0.008)
    for i in range(3):
        x = 0.05 + i * 0.12
        K.cyl(f"sjar{i}", 0.045, 0.12, (x, BY - 0.12, SZ + 0.075), "honey", v=18, bevel=0.008)
        K.cyl(f"sjar_lid{i}", 0.048, 0.02, (x, BY - 0.12, SZ + 0.145), "brass", v=18)
        K.box(f"sjar_lbl{i}", (0.06, 0.004, 0.04), (x, BY - 0.166, SZ + 0.07), "cream", 0.002)
    for i in range(3):
        K.cyl(f"tin{i}", 0.032, 0.08, (0.48 + i * 0.09, BY - 0.12, SZ + 0.055), "copper" if i != 1 else "steel", v=14)
    # utensil rail with a ladle, a whisk and a spatula
    RZ = Hh + 0.62
    K.seg("rail", (0.0, BY - 0.06, RZ), (0.8, BY - 0.06, RZ), 0.01, "steel", 8)
    for x in (0.0, 0.8): K.seg(f"rail_post{x}", (x, BY - 0.03, RZ), (x, BY - 0.06, RZ), 0.008, "steel", 6)
    K.seg("ladle", (0.15, BY - 0.07, RZ - 0.02), (0.15, BY - 0.07, RZ - 0.3), 0.007, "steel", 8)
    K.sph("ladle_cup", 0.04, (0.15, BY - 0.08, RZ - 0.33), "steel", 12)
    K.seg("whisk_h", (0.32, BY - 0.07, RZ - 0.02), (0.32, BY - 0.07, RZ - 0.16), 0.01, "wood_dark", 8)
    for t in range(4): K.torus(f"whisk{t}", 0.04, 0.003, (0.32, BY - 0.07, RZ - 0.23), "steel", rot=(0, math.pi / 2, t * math.pi / 4), v=14)
    K.seg("spat_h", (0.5, BY - 0.07, RZ - 0.02), (0.5, BY - 0.07, RZ - 0.2), 0.009, "wood_dark", 8)
    K.box("spat", (0.08, 0.006, 0.1), (0.5, BY - 0.07, RZ - 0.26), "steel", 0.004)
    # hood over the cooktop with a warm lamp and a spinning extractor fan in its face
    HX = CX
    K.cyl("hood", 0.34, 0.3, (HX, BY - 0.25, Hh + 1.1), "panel2", rot=(0, 0, math.pi / 4), v=4, r2=0.13)
    K.box("hood_duct", (0.2, 0.2, 0.3), (HX, BY - 0.2, Hh + 1.38), "panel", 0.02)
    K.box("hood_rim", (0.5, 0.36, 0.03), (HX, BY - 0.25, Hh + 0.95), "dark", 0.012)
    K.cyl("hood_lamp", 0.05, 0.015, (HX + 0.14, BY - 0.25, Hh + 0.935), "warm", v=14)
    K.cyl("hood_lamp2", 0.05, 0.015, (HX - 0.14, BY - 0.25, Hh + 0.935), "warm", v=14)
    K.torus("fan_ring", 0.075, 0.01, (HX, BY - 0.36, Hh + 1.16), "dark", rot=(math.pi / 2, 0, 0), v=20)
    with K.anim("fan", (HX, BY - 0.37, Hh + 1.16), 'y', 'spin', turns=2):
        for i in range(5):
            a = i * 2 * math.pi / 5
            K.beam(f"fan_b{i}", (HX, BY - 0.37, Hh + 1.16), (HX + math.cos(a) * 0.065, BY - 0.37, Hh + 1.16 + math.sin(a) * 0.065), 0.03, 0.006, "steel", 0.002)
    # status light and power cable
    K.sph("led", 0.016, (W / 2 - 0.08, -D / 2 - 0.0, Hh - 0.08), "green", 8)
    K.cable("cable", [(W / 2 - 0.1, D / 2 - 0.05, 0.3), (W / 2 + 0.05, D / 2 + 0.05, 0.12), (W / 2 - 0.2, D / 2 + 0.15, 0.02)], 0.018)
    return W, D
