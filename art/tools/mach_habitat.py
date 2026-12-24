"""Animal Habitat (Matt, 2026-12-24): a warren for the dune hoppers, for the machine kit (art/tools/kit_machines.py).
An earth burrow mound with a timber-framed entrance and grass on top, a straw sleeping bed in front where the
hoppers curl up at night, a water dish fed from a small tank, a feed trough of greens, a status panel, and a mast
with a solar panel and a wind vane that turns while the Habitat works.
Exec after kit_machines.py and mach_science.py (for its materials), then build_machine('animal_habitat')."""
import math, bpy
from mathutils import Vector

_old_mm_h = _mm


def _mm():
    M = _old_mm_h()

    def mat(name, color, rough, metal=0.0):
        m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
        m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*color, 1)
        b.inputs["Roughness"].default_value = rough
        b.inputs["Metallic"].default_value = metal
        return m

    M["wood_dark"] = mat("mach_wood_dark", (0.22, 0.12, 0.06), 0.75)
    M["earth"] = mat("mach_earth", (0.36, 0.22, 0.12), 0.95)
    M["earth2"] = mat("mach_earth_dark", (0.24, 0.14, 0.08), 0.95)
    M["straw"] = mat("mach_straw", (0.78, 0.6, 0.27), 0.85)
    M["straw2"] = mat("mach_straw_pale", (0.88, 0.75, 0.42), 0.85)
    M["stone"] = mat("mach_stone", (0.45, 0.4, 0.34), 0.9)
    M["burrow"] = mat("mach_burrow", (0.03, 0.02, 0.015), 1.0)
    return M


def _m_animal_habitat(K):
    # packed-earth pad with a ring of stones
    K.cyl("pad", 1.25, 0.06, (0, 0, 0.03), "earth2", v=40)
    for i in range(22):
        a = i / 22 * math.tau + 0.13
        r = 1.2 + 0.03 * math.sin(i * 2.3)
        s = 0.07 + 0.025 * ((i * 7) % 3)
        o = K.sph(f"stone{i}", s, (math.cos(a) * r, math.sin(a) * r, 0.04), "stone", 8)
        o.scale = (1.3, 1.0, 0.6)
    # burrow mound at the back left, front entrance facing -Y
    mx, my = -0.32, 0.32
    o = K.sph("mound", 1.0, (mx, my, 0.0), "earth", 32)
    o.scale = (0.92, 0.78, 0.62)
    o = K.sph("mound_lump", 1.0, (mx + 0.45, my + 0.25, 0.0), "earth", 20)
    o.scale = (0.5, 0.45, 0.42)
    # entrance: a dark tunnel mouth with a timber arch round it
    ex, ey, ez = mx, my - 0.7, 0.2
    o = K.cyl("tunnel", 0.21, 0.3, (ex, ey + 0.05, ez), "burrow", rot=(math.pi / 2, 0, 0), v=28)
    o.scale = (1.0, 1.0, 1.0)
    K.torus("arch", 0.24, 0.035, (ex, ey - 0.08, ez), "wood_dark", rot=(math.pi / 2, 0, 0), v=28)
    for sx in (-1, 1):
        K.box(f"jamb{sx}", (0.07, 0.07, 0.24), (ex + sx * 0.24, ey - 0.08, 0.12), "wood_dark", 0.015)
    K.box("lintel", (0.62, 0.08, 0.07), (ex, ey - 0.08, ez + 0.27), "wood", 0.02)
    K.box("sill", (0.56, 0.2, 0.04), (ex, ey - 0.12, 0.07), "wood", 0.012)
    # grass tufts and a few clods on the mound
    for i in range(16):
        a = i * 2.4
        rr = 0.2 + 0.45 * ((i * 37) % 10) / 10
        x, y = mx + math.cos(a) * rr * 0.92, my + math.sin(a) * rr * 0.78
        if y < my - 0.45:
            continue
        z = 0.62 * math.sqrt(max(0.0, 1 - (rr) ** 2)) + 0.0
        for k in range(3):
            K.seg(f"grass{i}_{k}", (x, y, z - 0.02), (x + 0.03 * math.cos(k * 2.1), y + 0.03 * math.sin(k * 2.1), z + 0.14 + 0.04 * k), 0.012, "leaf", 5, r2=0.002)
    # status panel set into the mound side
    K.box("panel", (0.3, 0.06, 0.22), (mx + 0.55, my - 0.48, 0.3), "panel", 0.02, rot=(0, 0, math.radians(-30)))
    K.box("panel_scr", (0.2, 0.012, 0.1), (mx + 0.53, my - 0.515, 0.32), "screen", 0.004, rot=(0, 0, math.radians(-30)))
    K.sph("panel_led", 0.018, (mx + 0.63, my - 0.56, 0.24), "green", 8)
    # straw sleeping bed in front of the entrance
    bx, by = 0.42, -0.5
    o = K.cyl("bed", 0.5, 0.06, (bx, by, 0.07), "straw", v=36)
    o.scale = (1.0, 0.7, 1.0)
    K.torus("bed_rim", 0.48, 0.05, (bx, by, 0.09), "straw2", v=36).scale = (1.0, 0.7, 1.0)
    for i in range(26):
        a = i * 2.39
        r = 0.42 * math.sqrt(((i * 17) % 26) / 26)
        x, y = bx + math.cos(a) * r, by + math.sin(a) * r * 0.7
        d = Vector((math.cos(a * 3.1), math.sin(a * 3.1), 0.0)) * 0.09
        K.seg(f"straw{i}", (x - d.x, y - d.y, 0.11), (x + d.x, y + d.y, 0.115), 0.006, "straw2" if i % 2 else "straw", 5)
    # water dish fed from a tank by a pipe
    K.cyl("dish", 0.2, 0.08, (0.88, 0.32, 0.1), "steel", v=28)
    K.cyl("dish_water", 0.17, 0.02, (0.88, 0.32, 0.13), "water", v=28)
    K.cyl("tank", 0.16, 0.62, (0.98, 0.78, 0.37), "panel2", v=24)
    K.torus("tank_band", 0.165, 0.015, (0.98, 0.78, 0.5), "brass", v=24)
    K.cyl("tank_cap", 0.1, 0.05, (0.98, 0.78, 0.7), "dark", v=16)
    K.seg("pipe1", (0.98, 0.62, 0.15), (0.98, 0.5, 0.15), 0.022, "copper", 10)
    K.seg("pipe2", (0.98, 0.5, 0.15), (0.92, 0.46, 0.16), 0.022, "copper", 10)
    K.seg("spout", (0.92, 0.46, 0.16), (0.9, 0.42, 0.13), 0.018, "copper", 10)
    K.gauge("tank_g", (0.98, 0.615, 0.48), 0.05)
    # feed trough of greens behind
    K.box("trough", (0.56, 0.24, 0.16), (0.32, 0.86, 0.14), "wood", 0.02)
    K.box("trough_in", (0.48, 0.17, 0.03), (0.32, 0.86, 0.21), "leaf", 0.01)
    for i in range(7):
        x = 0.1 + i * 0.07
        K.seg(f"greens{i}", (x, 0.86, 0.2), (x + 0.02, 0.83 + 0.03 * (i % 2), 0.3), 0.014, "leaf", 6, r2=0.003)
    for sx in (-1, 1):
        K.box(f"trough_leg{sx}", (0.05, 0.2, 0.07), (0.32 + sx * 0.22, 0.86, 0.04), "wood_dark", 0.01)
    # mast with a small solar panel and a wind vane that turns while it works
    px, py = -1.0, -0.55
    K.cyl("mast", 0.035, 1.45, (px, py, 0.76), "dark", v=12)
    K.cyl("mast_foot", 0.1, 0.06, (px, py, 0.06), "dark", v=16)
    K.box("pv", (0.42, 0.3, 0.025), (px, py + 0.05, 1.05), "pv", 0.01, rot=(math.radians(-30), 0, 0))
    K.box("pv_frame", (0.45, 0.33, 0.02), (px, py + 0.055, 1.04), "steel", 0.008, rot=(math.radians(-30), 0, 0))
    K.cable("mast_cable", [(px + 0.03, py, 0.9), (px + 0.2, py + 0.3, 0.1), (mx + 0.35, my - 0.45, 0.2)], 0.014)
    with K.anim("vane", (px, py, 1.52), 'z', 'spin', turns=1):
        K.cyl("vane_hub", 0.035, 0.06, (px, py, 1.52), "brass", v=12)
        for i in range(4):
            a = i * math.pi / 2
            c = Vector((px + math.cos(a) * 0.13, py + math.sin(a) * 0.13, 1.54))
            K.seg(f"vane_arm{i}", (px, py, 1.54), tuple(c), 0.008, "steel", 6)
            K.sph(f"vane_cup{i}", 0.04, tuple(c), "hazard" if i % 2 else "cream", 10)
    return 2.5, 2.5
