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
    M["eggbrown"] = mat("mach_egg_brown", (0.62, 0.42, 0.26), 0.6)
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


def _prism(K, name, x0, x1, tri, m):
    """A flat prism between x0 and x1 whose cross-section is the triangle tri [(y, z), ...] (world coords)."""
    o = K.box(name, (0.1, 0.1, 0.1), (0, 0, 0), m, 0.006)
    verts = [(x, y, z) for x in (x0, x1) for (y, z) in tri]
    faces = [(0, 2, 1), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(o.data.materials[0])
    old = o.data
    o.data = me
    bpy.data.meshes.remove(old)
    me.normals_split_custom_set(None) if False else None
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    return o


def _m_animal_habitat_2(K):
    """Hen Coop: a raised wooden henhouse with a ramp up to its pop door, nest boxes with eggs on straw, a feeder, a
    waterer and a rooster weather vane on the ridge that turns while it works. Front is -Y."""
    HX, HY, HW, HD, FZ, WH = -0.15, 0.1, 1.5, 1.1, 0.5, 0.82
    # packed earth with scattered straw
    o = K.cyl("yard", 1.3, 0.04, (0, 0, 0.02), "earth2", v=40)
    o.scale = (1.0, 0.85, 1.0)
    for i in range(30):
        a = i * 2.39
        r = 1.15 * math.sqrt(((i * 13) % 30) / 30)
        x, y = math.cos(a) * r, math.sin(a) * r * 0.85
        d = Vector((math.cos(a * 2.7), math.sin(a * 2.7), 0)) * 0.08
        K.seg(f"ystraw{i}", (x - d.x, y - d.y, 0.045), (x + d.x, y + d.y, 0.05), 0.005, "straw2" if i % 2 else "straw", 4)
    # legs and floor
    for sx in (-1, 1):
        for sy in (-1, 1):
            K.box(f"leg{sx}{sy}", (0.09, 0.09, FZ), (HX + sx * (HW / 2 - 0.06), HY + sy * (HD / 2 - 0.06), FZ / 2), "wood_dark", 0.012)
    K.box("floor", (HW + 0.06, HD + 0.06, 0.06), (HX, HY, FZ), "wood_dark", 0.01)
    # walls: vertical boards with trim
    K.box("walls", (HW, HD, WH), (HX, HY, FZ + WH / 2), "wood", 0.015)
    n = 12
    for i in range(n):
        x = HX - HW / 2 + (i + 0.5) * HW / n
        K.box(f"board_f{i}", (HW / n - 0.012, 0.02, WH - 0.04), (x, HY - HD / 2 - 0.008, FZ + WH / 2), "wood" if i % 3 else "wood_dark", 0.004)
        K.box(f"board_b{i}", (HW / n - 0.012, 0.02, WH - 0.04), (x, HY + HD / 2 + 0.008, FZ + WH / 2), "wood" if i % 3 else "wood_dark", 0.004)
    for sx in (-1, 1):
        for sy in (-1, 1):
            K.box(f"trim{sx}{sy}", (0.06, 0.06, WH + 0.02), (HX + sx * HW / 2, HY + sy * HD / 2, FZ + WH / 2), "cream", 0.01)
    K.box("trim_top_f", (HW + 0.06, 0.05, 0.05), (HX, HY - HD / 2 - 0.02, FZ + WH), "cream", 0.01)
    K.box("trim_top_b", (HW + 0.06, 0.05, 0.05), (HX, HY + HD / 2 + 0.02, FZ + WH), "cream", 0.01)
    # gable roof: two sloped panels (rust-red tin with ribs), ridge cap, gable ends
    RZ, pitch = FZ + WH, math.radians(32)
    half = HD / 2 + 0.16
    slope = half / math.cos(pitch)
    rise = half * math.tan(pitch)
    for sy in (-1, 1):
        cy = HY + sy * half / 2
        cz = RZ + rise / 2 + 0.03
        K.box(f"roof{sy}", (HW + 0.3, slope, 0.04), (HX, cy, cz), "rust", 0.01, rot=(-sy * pitch, 0, 0))
        for i in range(9):
            x = HX - (HW + 0.3) / 2 + (i + 0.5) * (HW + 0.3) / 9
            K.box(f"rib{sy}{i}", (0.025, slope, 0.02), (x, cy, cz + 0.025 / math.cos(pitch)), "rust", 0.006, rot=(-sy * pitch, 0, 0))
    K.box("ridge", (HW + 0.34, 0.1, 0.06), (HX, HY, RZ + rise + 0.06), "dark", 0.015)
    for sx in (-1, 1):  # gable triangles closing the roof ends
        x = HX + sx * (HW / 2 - 0.01)
        _prism(K, f"gable{sx}", x - 0.02, x + 0.02, [(HY - HD / 2, RZ), (HY + HD / 2, RZ), (HY, RZ + rise * (HD / 2) / half)], "wood")
    # pop door and ramp at the front
    K.box("popdoor", (0.3, 0.04, 0.36), (HX - 0.3, HY - HD / 2 - 0.02, FZ + 0.22), "burrow", 0.01)
    K.box("popframe_t", (0.38, 0.05, 0.05), (HX - 0.3, HY - HD / 2 - 0.03, FZ + 0.42), "cream", 0.01)
    for sx in (-1, 1):
        K.box(f"popframe{sx}", (0.05, 0.05, 0.4), (HX - 0.3 + sx * 0.17, HY - HD / 2 - 0.03, FZ + 0.22), "cream", 0.01)
    K.box("popslide", (0.34, 0.03, 0.3), (HX - 0.3, HY - HD / 2 - 0.05, FZ + 0.6), "wood_dark", 0.008)
    ry0, ry1 = HY - HD / 2 - 0.04, HY - HD / 2 - 1.0
    ang = math.atan2(FZ, ry0 - ry1)
    L = math.hypot(FZ, ry0 - ry1)
    K.box("ramp", (0.3, L, 0.035), (HX - 0.3, (ry0 + ry1) / 2, FZ / 2 + 0.02), "wood", 0.008, rot=(ang, 0, 0))
    for i in range(6):
        u = (i + 0.5) / 6
        K.box(f"cleat{i}", (0.28, 0.025, 0.02), (HX - 0.3, ry0 + (ry1 - ry0) * u, FZ * (1 - u) + 0.045), "wood_dark", 0.004, rot=(ang, 0, 0))
    # nest boxes on the right end: open cubbies with straw and eggs, a sloped lid over them
    NX = HX + HW / 2 + 0.2
    K.box("nest", (0.4, 0.85, 0.36), (NX, HY, FZ + 0.25), "wood", 0.015)
    K.box("nest_lid", (0.48, 0.95, 0.04), (NX + 0.02, HY, FZ + 0.46), "rust", 0.01, rot=(0, math.radians(-14), 0))
    for j, y in enumerate((HY - 0.2, HY + 0.2)):
        K.box(f"cubby{j}", (0.06, 0.34, 0.26), (NX + 0.19, y, FZ + 0.23), "burrow", 0.01)
        o = K.cyl(f"nstraw{j}", 0.13, 0.05, (NX + 0.17, y, FZ + 0.13), "straw", v=16)
        o.scale = (0.6, 1.0, 1.0)
        for e in range(2):
            o = K.sph(f"egg{j}{e}", 0.04, (NX + 0.2, y - 0.05 + e * 0.09, FZ + 0.18), "cream" if e else "eggbrown", 12)
            o.scale = (0.78, 0.78, 1.0)
    K.box("nest_div", (0.06, 0.03, 0.26), (NX + 0.19, HY, FZ + 0.23), "wood_dark", 0.006)
    # a lit window on the left end
    K.box("window", (0.03, 0.34, 0.26), (HX - HW / 2 - 0.02, HY, FZ + 0.5), "warm", 0.008)
    for k in range(2):
        K.box(f"mullion{k}", (0.04, 0.025 if k else 0.36, 0.28 if k else 0.025), (HX - HW / 2 - 0.035, HY, FZ + 0.5), "cream", 0.004)
    # feeder and waterer on the ground in front
    K.cyl("feeder_tube", 0.09, 0.42, (0.7, -0.6, 0.27), "steel", v=18)
    K.cyl("feeder_pan", 0.17, 0.05, (0.7, -0.6, 0.06), "steel", v=24)
    K.cyl("feeder_grain", 0.14, 0.02, (0.7, -0.6, 0.09), "straw2", v=20)
    K.cyl("feeder_cap", 0.11, 0.04, (0.7, -0.6, 0.5), "rust", v=18, r2=0.05)
    K.cyl("water_jar", 0.11, 0.3, (0.95, -0.15, 0.2), "panel2", v=18)
    K.cyl("water_base", 0.17, 0.05, (0.95, -0.15, 0.06), "steel", v=24)
    K.cyl("water_in", 0.15, 0.02, (0.95, -0.15, 0.09), "water", v=20)
    K.cyl("water_cap", 0.08, 0.05, (0.95, -0.15, 0.38), "dark", v=16)
    # status lamp by the door
    K.box("status", (0.18, 0.04, 0.12), (HX + 0.3, HY - HD / 2 - 0.03, FZ + 0.55), "panel", 0.01)
    K.sph("status_led", 0.016, (HX + 0.36, HY - HD / 2 - 0.055, FZ + 0.55), "green", 8)
    # rooster weather vane on the ridge
    VX, VZ = HX + 0.45, RZ + rise + 0.1
    K.cyl("vane_post", 0.012, 0.36, (VX, HY, VZ + 0.18), "dark", v=8)
    K.seg("vane_ns", (VX, HY - 0.12, VZ + 0.2), (VX, HY + 0.12, VZ + 0.2), 0.006, "brass", 6)
    K.seg("vane_ew", (VX - 0.12, HY, VZ + 0.2), (VX + 0.12, HY, VZ + 0.2), 0.006, "brass", 6)
    with K.anim("vane", (VX, HY, VZ + 0.4), 'z', 'swing', amp=0.6):
        K.box("rooster_body", (0.2, 0.012, 0.1), (VX, HY, VZ + 0.42), "dark", 0.004)
        K.box("rooster_tail", (0.07, 0.012, 0.12), (VX + 0.11, HY, VZ + 0.48), "dark", 0.004, rot=(0, math.radians(-25), 0))
        K.box("rooster_neck", (0.05, 0.012, 0.09), (VX - 0.08, HY, VZ + 0.49), "dark", 0.004, rot=(0, math.radians(15), 0))
        K.box("rooster_comb", (0.04, 0.013, 0.03), (VX - 0.09, HY, VZ + 0.55), "dark", 0.004)
        K.seg("arrow", (VX - 0.2, HY, VZ + 0.36), (VX + 0.2, HY, VZ + 0.36), 0.006, "dark", 6)
        K.box("arrow_tail", (0.06, 0.012, 0.06), (VX + 0.2, HY, VZ + 0.36), "dark", 0.003, rot=(0, math.radians(45), 0))
    return 2.6, 2.2
