"""Science Bench, Grow Cell Mk2 and Farm Plot (Matt, 2026-12-24) for the machine kit (art/tools/kit_machines.py).
- Science Bench: a lab bench that cultures Bacteria from Algae and Water and mixes Fertilizer. Black epoxy top, a
  glass culture tank of green algae with rising bubbles, a centrifuge whose rotor spins while it works, a rack of
  culture vials, a microscope, flasks, a fume hood with a lit screen, and a fertilizer sack by its leg.
- Grow Cell Mk2: two soil beds under one glass canopy, brighter violet grow lamps, a fertilizer hopper feeding both.
- Farm Plot: four raised outdoor beds round a pump, with an irrigation boom whose sprinkler head turns.
Exec after kit_machines.py, then build_machine('science_bench' | 'grow_cell_mk2' | 'farm_plot')."""
import math, bpy
from mathutils import Vector
_old_mm_s = _mm
def _mm():
    M = _old_mm_s()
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
    M["epoxy"] = mat("mach_epoxy", (0.03, 0.035, 0.04), 0.25, 0.0)
    M["white"] = mat("mach_lab_white", (0.72, 0.74, 0.72), 0.45, 0.1)
    M["glass"] = mat("mach_glass", (0.75, 0.85, 0.85), 0.05, 0.0, alpha=0.3)
    M["culture"] = mat("mach_culture", (0.12, 0.55, 0.3), 0.2, 0.0, (0.15, 0.7, 0.35), 0.8)
    M["bact"] = mat("mach_bacteria", (0.75, 0.62, 0.2), 0.25, 0.0, (0.8, 0.6, 0.15), 0.7)
    M["blue"] = mat("mach_liquid_blue", (0.15, 0.4, 0.75), 0.15, 0.0, (0.2, 0.45, 0.9), 0.6)
    M["sack"] = mat("mach_sack", (0.5, 0.42, 0.28), 0.95, 0.0)
    M["soil"] = mat("mach_soil", (0.12, 0.075, 0.045), 0.95, 0.0)
    M["wood"] = mat("mach_wood", (0.42, 0.25, 0.12), 0.7, 0.0)
    M["violet"] = mat("mach_grow_violet", (0.6, 0.3, 1.0), 0.3, 0.0, (0.7, 0.35, 1.0), 7)
    return M


def _m_science_bench(K):
    W, D, H = 2.0, 0.8, 0.92
    # frame: steel legs and rails with a lower shelf
    for sx in (-1, 1):
        for sy in (-1, 1): K.box(f"leg{sx}{sy}", (0.06, 0.06, H - 0.05), (sx * (W / 2 - 0.06), sy * (D / 2 - 0.06), (H - 0.05) / 2), "steel", 0.01)
    K.box("shelf", (W - 0.1, D - 0.1, 0.03), (0, 0, 0.2), "panel", 0.01)
    K.box("rail_f", (W - 0.1, 0.04, 0.06), (0, -D / 2 + 0.06, H - 0.12), "panel", 0.01)
    # cabinet on the right with drawers
    K.box("cabinet", (0.6, D - 0.08, H - 0.28), (W / 2 - 0.36, 0, 0.2 + (H - 0.28) / 2), "white", 0.02)
    for i in range(3):
        z = 0.32 + i * 0.18
        K.box(f"drawer{i}", (0.54, 0.02, 0.15), (W / 2 - 0.36, -D / 2 + 0.03, z), "panel2", 0.012)
        K.seg(f"pull{i}", (W / 2 - 0.46, -D / 2 + 0.005, z + 0.03), (W / 2 - 0.26, -D / 2 + 0.005, z + 0.03), 0.009, "steel", 8)
    # black epoxy worktop
    K.box("top", (W + 0.04, D + 0.04, 0.05), (0, 0, H - 0.025), "epoxy", 0.012)
    # on the shelf: sacks of fertilizer and a jug
    for i, x in enumerate((-0.6, -0.25)):
        K.box(f"sack{i}", (0.3, 0.36, 0.2 + 0.03 * i), (x, 0.04, 0.32 + 0.015 * i), "sack", 0.07)
        K.box(f"sack_band{i}", (0.31, 0.37, 0.04), (x, 0.04, 0.33 + 0.015 * i), "leaf", 0.02)
    K.cyl("jug", 0.08, 0.22, (0.1, 0.1, 0.32), "blue", v=16, bevel=0.02)
    # culture tank (left): glass cylinder of green algae culture with rising bubbles
    TX, TY = -0.68, 0.1
    K.cyl("tank_base", 0.2, 0.08, (TX, TY, H + 0.04), "dark", v=28, bevel=0.01)
    K.cyl("tank_liquid", 0.165, 0.5, (TX, TY, H + 0.33), "culture", v=28)
    K.cyl("tank_glass", 0.18, 0.56, (TX, TY, H + 0.36), "glass", v=28)
    K.cyl("tank_cap", 0.2, 0.06, (TX, TY, H + 0.67), "steel", v=28, bevel=0.01)
    for z in (H + 0.2, H + 0.5): K.torus(f"tank_band{z}", 0.185, 0.01, (TX, TY, z), "brass", v=28)
    with K.anim("bubbles", (TX, TY, H + 0.3), 'z', 'bob', amp=0.12):
        for i in range(9):
            a = i * 2.4; r = 0.05 + 0.07 * ((i * 7) % 3) / 2
            K.sph(f"bub{i}", 0.012 + 0.006 * (i % 3), (TX + math.cos(a) * r, TY + math.sin(a) * r, H + 0.14 + i * 0.05), "white", 8)
    K.seg("air_line", (TX + 0.16, TY + 0.1, H + 0.66), (TX + 0.4, TY + 0.25, H + 0.9), 0.012, "rubber", 8)
    # centrifuge (middle back): squat drum with a clear lid and a rotor that spins while it works
    CX, CY = -0.18, 0.18
    K.cyl("cent_body", 0.2, 0.2, (CX, CY, H + 0.1), "white", v=28, bevel=0.02)
    K.cyl("cent_rim", 0.205, 0.02, (CX, CY, H + 0.2), "dark", v=28)
    with K.anim("rotor", (CX, CY, H + 0.2), 'z', 'spin', turns=4):
        K.cyl("rotor_hub", 0.04, 0.05, (CX, CY, H + 0.22), "steel", v=16)
        for i in range(6):
            a = i * math.pi / 3
            K.seg(f"arm{i}", (CX, CY, H + 0.22), (CX + math.cos(a) * 0.14, CY + math.sin(a) * 0.14, H + 0.24), 0.012, "steel", 8)
            K.cyl(f"tube{i}", 0.018, 0.07, (CX + math.cos(a) * 0.15, CY + math.sin(a) * 0.15, H + 0.25), "bact" if i % 2 else "culture", v=10)
    K.cyl("cent_lid", 0.19, 0.012, (CX, CY, H + 0.3), "glass", v=28)
    K.box("cent_panel", (0.16, 0.02, 0.07), (CX, CY - 0.2, H + 0.1), "screen", 0.006)
    # vial rack (front middle): culture vials, some amber bacteria, some green
    RX, RY = -0.2, -0.18
    K.box("rack", (0.4, 0.12, 0.04), (RX, RY, H + 0.02), "panel2", 0.008)
    K.box("rack_top", (0.4, 0.12, 0.02), (RX, RY, H + 0.1), "panel2", 0.006)
    for i in range(6):
        x = RX - 0.16 + i * 0.065
        K.cyl(f"vial{i}", 0.017, 0.16, (x, RY, H + 0.1), "glass", v=12)
        K.cyl(f"vial_in{i}", 0.014, 0.08 + 0.02 * (i % 3), (x, RY, H + 0.07 + 0.01 * (i % 3)), "bact" if i % 3 else "culture", v=12)
        K.cyl(f"vial_cap{i}", 0.019, 0.02, (x, RY, H + 0.185), "rust" if i % 2 else "blue", v=12)
    # flasks and a beaker
    K.cyl("flask_b", 0.075, 0.12, (0.15, -0.16, H + 0.06), "glass", v=18, r2=0.02)
    K.cyl("flask_bl", 0.066, 0.07, (0.15, -0.16, H + 0.035), "blue", v=18, r2=0.035)
    K.cyl("flask_neck", 0.02, 0.08, (0.15, -0.16, H + 0.16), "glass", v=12)
    K.cyl("beaker", 0.05, 0.12, (0.3, -0.05, H + 0.06), "glass", v=18)
    K.cyl("beaker_in", 0.046, 0.06, (0.3, -0.05, H + 0.03), "culture", v=18)
    # microscope (right)
    MX, MY = 0.62, -0.05
    K.box("mic_base", (0.16, 0.22, 0.03), (MX, MY, H + 0.015), "dark", 0.01)
    K.beam("mic_arm", (MX, MY + 0.07, H + 0.03), (MX, MY + 0.02, H + 0.3), 0.04, 0.05, "white", 0.012)
    K.box("mic_stage", (0.12, 0.12, 0.012), (MX, MY - 0.02, H + 0.13), "dark", 0.004)
    K.seg("mic_tube", (MX, MY - 0.02, H + 0.2), (MX, MY - 0.06, H + 0.36), 0.022, "white", 14)
    K.seg("mic_eye", (MX, MY - 0.06, H + 0.36), (MX, MY - 0.1, H + 0.42), 0.014, "dark", 10)
    K.cyl("mic_obj", 0.012, 0.05, (MX, MY - 0.02, H + 0.175), "steel", v=10)
    K.cyl("mic_knob", 0.03, 0.02, (MX + 0.03, MY + 0.05, H + 0.15), "dark", rot=(0, math.pi / 2, 0), v=14)
    # back panel: pegboard, lit monitor showing a culture graph, shelf of reagent bottles
    BY = D / 2 - 0.02
    K.box("back", (W, 0.04, 0.9), (0, BY, H + 0.45), "panel", 0.02)
    K.box("monitor", (0.5, 0.05, 0.32), (0.42, BY - 0.05, H + 0.58), "dark", 0.02)
    K.box("monitor_scr", (0.44, 0.012, 0.26), (0.42, BY - 0.08, H + 0.58), "screen", 0.006)
    for i in range(6): K.box(f"graph{i}", (0.05, 0.004, 0.03 + 0.025 * ((i * 5) % 4)), (0.25 + i * 0.07, BY - 0.088, H + 0.5 + (0.015 + 0.012 * ((i * 5) % 4))), "green", 0.002)
    K.box("rshelf", (0.9, 0.16, 0.025), (-0.45, BY - 0.09, H + 0.68), "wood", 0.008)
    for i in range(6):
        x = -0.82 + i * 0.13
        K.cyl(f"bottle{i}", 0.035, 0.12, (x, BY - 0.09, H + 0.755), ("blue", "bact", "culture", "rust", "blue", "bact")[i], v=12, bevel=0.006)
        K.cyl(f"bottle_cap{i}", 0.02, 0.03, (x, BY - 0.09, H + 0.83), "dark", v=10)
    K.box("lamp_bar", (1.6, 0.1, 0.04), (0, BY - 0.12, H + 0.88), "steel", 0.01)
    K.box("lamp", (1.5, 0.06, 0.012), (0, BY - 0.12, H + 0.855), "light", 0.004)
    K.box("hazard", (W - 0.3, 0.012, 0.04), (0, -D / 2 - 0.02, H - 0.08), "hazard", 0.004)
    K.box("led", (0.03, 0.01, 0.03), (W / 2 - 0.1, -D / 2 - 0.022, H - 0.08), "green", 0.004)
    return W, D


def _bed(K, n, cx, cy, w, d, h, frame="panel", soilz=None):
    """A raised bed: walls, rim and soil; returns the soil top height."""
    K.box(f"{n}_wall", (w, d, h), (cx, cy, h / 2), frame, 0.03)
    K.box(f"{n}_rim", (w + 0.03, d + 0.03, 0.04), (cx, cy, h), "brass" if frame == "panel" else "dark", 0.015)
    K.box(f"{n}_soil", (w - 0.12, d - 0.12, 0.05), (cx, cy, h + 0.005), "soil", 0.015)  # 1 cm proud of the rim: level with it, the two flicker
    for k in range(5):
        a = k * 1.7
        K.sph(f"{n}_clod{k}", 0.025, (cx + math.cos(a) * w * 0.3, cy + math.sin(a) * d * 0.28, h + 0.025), "soil", 6)
    return h + 0.03


def _m_grow_cell_mk2(K):
    W, D = 2.7, 1.25
    K.box("base", (W, D, 0.12), (0, 0, 0.06), "dark", 0.03)
    for i, x in enumerate((-0.66, 0.66)):
        K.box(f"trough{i}", (1.24, D - 0.1, 0.5), (x, 0, 0.37), "panel", 0.06)
        K.box(f"trough_rim{i}", (1.27, D + 0.02, 0.06), (x, 0, 0.64), "brass", 0.025)
        K.box(f"soil{i}", (1.08, D - 0.25, 0.06), (x, 0, 0.65), "soil", 0.02)
        K.vent(f"vent{i}", (x - 0.3, -D / 2, 0.42), 0.36, 0.2, 5)
        K.box(f"scr_p{i}", (0.28, 0.02, 0.2), (x + 0.3, -D / 2, 0.42), "dark", 0.015)
        K.box(f"scr{i}", (0.23, 0.012, 0.15), (x + 0.3, -D / 2 - 0.012, 0.42), "screen", 0.006)
        K.box(f"tray{i}", (1.0, 0.16, 0.03), (x, -D / 2 - 0.08, 0.62), "steel", 0.01)
    K.box("hazard", (W - 0.3, 0.02, 0.05), (0, -D / 2, 0.2), "hazard", 0.004)
    # stock plants in the beds (hidden by the game while a crop grows)
    with K.anim("plants", (0, 0, 0.67), 'y', 'swing', amp=0.06):
        for i, (x, y, h) in enumerate(((-1.0, -0.1, 0.4), (-0.6, 0.2, 0.5), (-0.3, -0.05, 0.35), (0.35, 0.15, 0.45), (0.7, -0.1, 0.4), (1.0, 0.2, 0.32))):
            K.seg(f"stem{i}", (x, y, 0.67), (x + 0.03, y, 0.67 + h), 0.012, "leaf", 6)
            for j in range(3):
                a = j * 2.1 + i
                K.box(f"leaf{i}_{j}", (0.16, 0.08, 0.012), (x + math.cos(a) * 0.09, y + math.sin(a) * 0.09, 0.67 + h * (0.5 + j * 0.2)), "leaf", 0.005, rot=(0, math.radians(-25), a))
    # canopy: posts, glass back and sides, a ridge with violet and warm lamps
    for x in (-W / 2 + 0.08, 0, W / 2 - 0.08):
        for sy in (-1, 1): K.box(f"post{x}{sy}", (0.06, 0.06, 1.15), (x, sy * (D / 2 - 0.08), 1.22), "dark", 0.02)
    K.box("canopy", (W - 0.1, D - 0.1, 0.08), (0, 0, 1.82), "dark", 0.04)
    K.box("glass_back", (W - 0.25, 0.03, 1.05), (0, D / 2 - 0.1, 1.22), "chamber", 0.008)
    for sx in (-1, 1): K.box(f"glass_s{sx}", (0.03, D - 0.25, 1.05), (sx * (W / 2 - 0.1), 0, 1.22), "chamber", 0.008)
    for i in range(5):
        x = -1.06 + i * 0.53
        K.box(f"lamp{i}", (0.09, D - 0.4, 0.05), (x, 0, 1.74), "violet" if i % 2 == 0 else "warm", 0.012)
        K.box(f"lamp_h{i}", (0.14, D - 0.3, 0.04), (x, 0, 1.78), "steel", 0.012)
    # fertilizer hopper on top, feeding both beds through drip lines
    K.cyl("hopper", 0.22, 0.3, (0, 0.15, 2.0), "panel2", v=4, r2=0.1, rot=(0, 0, math.pi / 4))
    K.box("hopper_lid", (0.34, 0.34, 0.03), (0, 0.15, 2.16), "dark", 0.01)
    K.box("hopper_lbl", (0.16, 0.01, 0.08), (0, -0.02, 2.04), "hazard", 0.004)
    for sx in (-1, 1):
        K.seg(f"drip{sx}", (0, 0.15, 1.86), (sx * 0.66, 0.15, 1.7), 0.015, "copper", 8)
        K.seg(f"dripd{sx}", (sx * 0.66, 0.15, 1.7), (sx * 0.66, 0.15, 1.05), 0.012, "copper", 8)
    with K.anim("mixer", (0, 0.15, 2.17), 'z', 'spin', turns=1):
        K.cyl("mixer_hub", 0.04, 0.05, (0, 0.15, 2.2), "steel", v=12)
        for i in range(3):
            a = i * 2.094
            K.box(f"mixer_b{i}", (0.12, 0.025, 0.01), (math.cos(a) * 0.06, 0.15 + math.sin(a) * 0.06, 2.2), "brass", 0.004, rot=(0, 0, a))
    # water tank and pump on the right end
    TX = W / 2 + 0.2
    K.cyl("tank", 0.16, 0.7, (TX, D / 2 - 0.25, 0.47), "chamber", v=20)
    K.cyl("tank_cap", 0.17, 0.04, (TX, D / 2 - 0.25, 0.84), "dark", v=20)
    K.cyl("tank_base", 0.18, 0.06, (TX, D / 2 - 0.25, 0.14), "dark", v=20)
    K.seg("feed", (TX, D / 2 - 0.25, 0.2), (TX, -0.2, 0.35), 0.03, "copper", 10)
    K.box("pump", (0.18, 0.18, 0.2), (TX, -0.2, 0.22), "dark", 0.03)
    K.gauge("g", (TX, D / 2 - 0.42, 0.6), 0.05)
    K.box("mk2", (0.16, 0.012, 0.08), (-W / 2 + 0.2, -D / 2 - 0.012, 0.42), "warm", 0.004)
    return W, D


def _m_farm_plot(K):
    W, D = 3.3, 2.7
    # gravel pad
    K.box("pad", (W, D, 0.06), (0, 0, 0.03), "rust", 0.03)
    beds = [(-0.82, -0.68), (0.82, -0.68), (-0.82, 0.68), (0.82, 0.68)]
    for i, (x, y) in enumerate(beds):
        _bed(K, f"bed{i}", x, y, 1.42, 1.08, 0.42, frame="wood")
        for sx in (-1, 1):
            for sy in (-1, 1): K.box(f"bed{i}_post{sx}{sy}", (0.08, 0.08, 0.46), (x + sx * 0.69, y + sy * 0.52, 0.23), "dark", 0.015)
        for k in range(3): K.box(f"bed{i}_plank{k}", (1.43, 0.012, 0.012), (x, y - 0.545, 0.12 + k * 0.13), "dark", 0.003)
    # stock plants (hidden while crops grow)
    with K.anim("plants", (0, 0, 0.45), 'y', 'swing', amp=0.05):
        for i, (x, y) in enumerate(beds):
            for j in range(3):
                px, py, h = x - 0.4 + j * 0.4, y + (0.1 if j % 2 else -0.1), 0.3 + 0.08 * ((i + j) % 3)
                K.seg(f"stem{i}{j}", (px, py, 0.45), (px + 0.02, py, 0.45 + h), 0.012, "leaf", 6)
                for k in range(3):
                    a = k * 2.1 + i + j
                    K.box(f"leaf{i}{j}{k}", (0.15, 0.07, 0.012), (px + math.cos(a) * 0.08, py + math.sin(a) * 0.08, 0.45 + h * (0.5 + k * 0.2)), "leaf", 0.005, rot=(0, math.radians(-25), a))
    # centre: pump housing with a fertilizer hopper on it
    K.box("pump", (0.34, 0.34, 0.5), (0, 0, 0.31), "panel", 0.04)
    K.box("pump_scr", (0.2, 0.012, 0.12), (0, -0.176, 0.4), "screen", 0.006)
    K.cyl("hopper", 0.2, 0.26, (0, 0, 0.69), "panel2", v=4, r2=0.08, rot=(0, 0, math.pi / 4))
    K.box("hopper_lid", (0.3, 0.3, 0.03), (0, 0, 0.83), "dark", 0.01)
    # irrigation: a mast with a boom across the beds and a turning sprinkler head
    K.seg("mast", (0, 0, 0.84), (0, 0, 2.0), 0.04, "steel", 12)
    for sx in (-1, 1):
        K.seg(f"boom{sx}", (0, 0, 1.95), (sx * 1.45, 0, 1.85), 0.025, "steel", 10)
        K.seg(f"stay{sx}", (0, 0, 1.5), (sx * 0.9, 0, 1.88), 0.012, "steel", 8)
        for k in range(3):
            x = sx * (0.5 + k * 0.45)
            K.seg(f"noz{sx}{k}", (x, 0, 1.9 - 0.03 * k), (x, 0, 1.78 - 0.03 * k), 0.012, "copper", 8)
            K.sph(f"noz_t{sx}{k}", 0.02, (x, 0, 1.77 - 0.03 * k), "brass", 8)
    with K.anim("head", (0, 0, 2.06), 'z', 'spin', turns=1):
        K.cyl("head", 0.07, 0.08, (0, 0, 2.06), "brass", v=16)
        for i in range(3):
            a = i * 2.094
            K.seg(f"head_arm{i}", (0, 0, 2.08), (math.cos(a) * 0.24, math.sin(a) * 0.24, 2.12), 0.012, "copper", 8)
            K.sph(f"head_t{i}", 0.025, (math.cos(a) * 0.24, math.sin(a) * 0.24, 2.12), "steel", 8)
    for sx in (-1, 1): K.seg(f"pipe{sx}", (0, -0.17, 0.12), (sx * 0.82, -0.17, 0.12), 0.025, "copper", 8)
    K.cable("hose", [(0.17, 0.0, 0.2), (0.6, 0.12, 0.08), (W / 2 + 0.05, 0.3, 0.06)], 0.02)
    K.box("led", (0.03, 0.01, 0.03), (0.1, -0.177, 0.48), "green", 0.004)
    return W, D
