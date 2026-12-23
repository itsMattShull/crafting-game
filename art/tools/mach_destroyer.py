"""Destroyer machine (Matt, 2026-12-23) for the machine kit (art/tools/kit_machines.py in the art folder): a heavy
shredder with twin toothed rollers in an open hopper (animated: they turn towards each other), a side motor with a
spinning cooling fan, and a front console with a big red button. Exec this after kit_machines.py, then
build_machine('destroyer'); export lands in art/export/mach_destroyer.glb. In the game, tools/build-machines.mjs
copies it into public/models/machines. Blender 5.0 builds without the exporter's meshopt option: re-encode with
EXT_meshopt_compression (float positions, no quantization) before running build-machines."""
import math, bpy
_old_mm = _mm
def _mm():
    M = _old_mm()
    def mat(name, color, rough, metal, emit=None, strength=0):
        m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
        m.use_nodes = True
        for n in list(m.node_tree.nodes):
            if n.name in ("AO_BAKE", "GLTF_OUT"): m.node_tree.nodes.remove(n)
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
        if emit:
            b.inputs["Emission Color"].default_value = (*emit, 1); b.inputs["Emission Strength"].default_value = strength
        return m
    M["red"] = mat("mach_button_red", (0.8, 0.03, 0.02), 0.25, 0.0, (1.0, 0.05, 0.02), 1.2)
    M["orange"] = mat("mach_paint_orange", (0.78, 0.32, 0.06), 0.45, 0.35)
    M["blade"] = mat("mach_blade", (0.7, 0.72, 0.74), 0.22, 1.0)
    return M

def _m_destroyer(K):
    W, D = 1.5, 1.2
    BZ = 1.06  # top of the body
    # plinth with a hazard band and anchor bolts
    K.box("base", (W, D, 0.16), (0, 0, 0.08), "dark", 0.045)
    K.box("hazard", (W + 0.02, D + 0.02, 0.05), (0, 0, 0.11), "hazard", 0.015)
    for sx in (-1, 1):
        for sy in (-1, 1):
            K.bolt(f"anchor{sx}{sy}", (sx * (W / 2 - 0.09), sy * (D / 2 - 0.09), 0.17), 'z', 0.03, "brass")
    # main body: painted housing on a darker lower skirt
    K.box("skirt", (1.22, 0.96, 0.2), (0, 0, 0.26), "dark", 0.035)
    K.box("body", (1.18, 0.92, BZ - 0.34), (0, 0, (BZ + 0.34) / 2), "orange", 0.05)
    # recessed front access hatch with a handle and four bolts
    K.box("hatch", (0.56, 0.03, 0.42), (-0.18, -0.465, 0.66), "panel2", 0.02)
    K.box("hatch_in", (0.48, 0.02, 0.34), (-0.18, -0.475, 0.66), "panel", 0.012)
    K.seg("handle", (-0.32, -0.51, 0.72), (-0.04, -0.51, 0.72), 0.018, "steel", 10)
    for x in (-0.32, -0.04): K.seg(f"handle_post{x}", (x, -0.48, 0.72), (x, -0.51, 0.72), 0.014, "steel", 8)
    for sx in (-1, 1):
        for sz in (-1, 1): K.bolt(f"hb{sx}{sz}", (-0.18 + sx * 0.24, -0.485, 0.66 + sz * 0.17), 'y', 0.016, "steel")
    # side vents
    for sx in (-1, 1):
        K.vent(f"vent{sx}", (sx * 0.595, 0.1, 0.62), 0.5, 0.3, 5, axis='x-' if sx < 0 else 'x+')
    # rim on top of the body
    K.box("rim", (1.26, 1.0, 0.06), (0, 0, BZ), "dark", 0.025)
    # hopper: four plates leaning outward around a dark throat
    HZ = BZ + 0.03; HH = 0.42; tilt = math.radians(24)
    K.box("throat", (0.94, 0.66, 0.05), (0, 0, HZ - 0.02), "rubber", 0.01)
    # open-topped frustum (square cone with its caps removed, then thickened)
    import bmesh
    lx = 0.5 + math.sin(tilt) * HH; ly = 0.36 + math.sin(tilt) * HH
    hop = K.cyl("hopper", 0.5 * math.sqrt(2), HH, (0, 0, HZ + HH / 2), "panel", rot=(0, 0, math.pi / 4), v=4, r2=lx * math.sqrt(2))
    bm = bmesh.new(); bm.from_mesh(hop.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if abs(f.normal.z) > 0.99], context='FACES')
    for v in bm.verts:  # squash the square into the hopper's rectangle (local frame is turned 45 deg)
        pass
    bm.to_mesh(hop.data); bm.free()
    hop.scale = (1, 1, 1)
    bpy.ops.object.select_all(action='DESELECT'); hop.select_set(True); bpy.context.view_layer.objects.active = hop
    bpy.ops.object.transform_apply(rotation=True)
    for v in hop.data.vertices: v.co.y *= ly / lx
    sol = hop.modifiers.new("Solid", "SOLIDIFY"); sol.thickness = 0.045; sol.offset = 1
    bpy.ops.object.shade_flat()
    # hazard-striped lip round the hopper mouth
    TZ = HZ + math.cos(tilt) * HH + 0.01
    for sy in (-1, 1): K.box(f"lip_y{sy}", (2 * lx + 0.1, 0.07, 0.05), (0, sy * ly, TZ), "dark", 0.015)
    for sx in (-1, 1): K.box(f"lip_x{sx}", (0.07, 2 * ly + 0.02, 0.05), (sx * lx, 0, TZ), "dark", 0.015)
    n = 9
    for i in range(n):
        x = -lx + (i + 0.5) * 2 * lx / n
        if i % 2 == 0: K.box(f"stripe{i}", (2 * lx / n - 0.01, 0.075, 0.052), (x, -ly, TZ + 0.002), "hazard", 0.006, seg=1)
    # twin toothed rollers inside the throat, turning towards each other
    RZ = HZ + 0.12; RL = 0.86
    for k, sy in enumerate((-1, 1)):
        y = sy * 0.15
        with K.anim(f"roller{k}", (0, y, RZ), 'x', 'spin', turns=-sy):
            K.cyl(f"rcore{k}", 0.1, RL, (0, y, RZ), "steel", rot=(0, math.pi / 2, 0), v=20)
            for j in range(5):
                x = -RL / 2 + 0.08 + j * (RL - 0.16) / 4
                K.cyl(f"disc{k}{j}", 0.13, 0.05, (x, y, RZ), "blade", rot=(0, math.pi / 2, 0), v=14)
                for t in range(5):
                    a = t * 2 * math.pi / 5 + j * 0.6 + k * 0.3
                    p = (x, y + math.cos(a) * 0.14, RZ + math.sin(a) * 0.14)
                    K.box(f"tooth{k}{j}{t}", (0.05, 0.05, 0.06), p, "blade", 0.008, rot=(a + math.pi / 2, 0, 0), seg=1)
    # bearing blocks the rollers run in
    for sx in (-1, 1):
        for k, sy in enumerate((-1, 1)):
            K.cyl(f"bearing{sx}{k}", 0.06, 0.08, (sx * (RL / 2 + 0.04), sy * 0.15, RZ), "dark", rot=(0, math.pi / 2, 0), v=16)
    # side drive: motor on the right with cooling fins, gearbox cover up to the rollers
    MX = W / 2 - 0.05
    K.box("gearbox", (0.16, 0.6, 0.5), (0.66, 0.0, BZ - 0.08), "panel2", 0.04)
    K.cyl("motor", 0.17, 0.42, (MX, 0.12, 0.5), "panel", rot=(math.pi / 2, 0, 0), v=28)
    for i in range(4): K.torus(f"fin{i}", 0.172, 0.014, (MX, 0.12 - 0.12 + i * 0.08, 0.5), "dark", rot=(math.pi / 2, 0, 0), v=18)
    K.cyl("motor_cap", 0.12, 0.05, (MX, -0.115, 0.5), "dark", rot=(math.pi / 2, 0, 0), v=24)
    with K.anim("fan", (MX, 0.355, 0.5), 'y', 'spin', turns=3):
        for i in range(4):
            a = i * math.pi / 2 + 0.4
            K.beam(f"fblade{i}", (MX, 0.355, 0.5), (MX + math.cos(a) * 0.13, 0.355, 0.5 + math.sin(a) * 0.13), 0.06, 0.01, "steel", 0.004)
    K.torus("fan_guard", 0.15, 0.012, (MX, 0.37, 0.5), "dark", rot=(math.pi / 2, 0, 0), v=24)
    K.seg("drive_shaft", (MX, 0.0, 0.66), (MX, 0.0, BZ - 0.1), 0.035, "steel", 12)
    # front control panel: sloped console, screen, big red button in a yellow guard, toggle, status lights
    PX, PY, PZ = 0.36, -0.5, 0.9
    K.box("console", (0.36, 0.16, 0.34), (PX, PY + 0.02, PZ - 0.1), "dark", 0.03)
    K.box("console_top", (0.36, 0.22, 0.04), (PX, PY - 0.01, PZ + 0.08), "panel2", 0.012, rot=(math.radians(-28), 0, 0))
    K.box("screen", (0.2, 0.012, 0.1), (PX - 0.03, PY - 0.065, PZ - 0.06), "screen", 0.005)
    K.cyl("btn_guard", 0.075, 0.03, (PX + 0.06, PY - 0.04, PZ + 0.11), "hazard", rot=(math.radians(-28), 0, 0), v=24)
    K.cyl("btn_stem", 0.04, 0.04, (PX + 0.06, PY - 0.045, PZ + 0.13), "dark", rot=(math.radians(-28), 0, 0), v=16)
    K.sph("btn", 0.055, (PX + 0.06, PY - 0.055, PZ + 0.155), "red", 16)
    K.box("toggle_plate", (0.07, 0.03, 0.04), (PX - 0.1, PY - 0.03, PZ + 0.1), "steel", 0.006, rot=(math.radians(-28), 0, 0))
    K.seg("toggle", (PX - 0.1, PY - 0.04, PZ + 0.11), (PX - 0.1, PY - 0.07, PZ + 0.16), 0.008, "steel", 8)
    K.sph("led_green", 0.014, (PX + 0.1, PY - 0.07, PZ - 0.13), "green", 8)
    K.sph("led_warm", 0.014, (PX + 0.14, PY - 0.07, PZ - 0.13), "warm", 8)
    K.gauge("g", (PX - 0.1, PY - 0.07, PZ - 0.16), 0.04)
    # power cable from the console round to the motor, exhaust stack at the back
    K.cable("cable", [(PX + 0.18, PY + 0.05, 0.75), (0.68, -0.4, 0.4), (MX, -0.14, 0.42)], 0.02)
    K.cable("cable2", [(-0.55, 0.47, 0.3), (-0.7, 0.62, 0.12), (-0.5, 0.75, 0.02)], 0.022)
    K.cyl("stack", 0.07, 0.8, (-0.4, 0.53, 0.62), "dark", v=16)
    for z in (0.4, 0.8): K.box(f"stack_clamp{z}", (0.06, 0.08, 0.04), (-0.4, 0.48, z), "steel", 0.01)
    K.torus("stack_ring", 0.075, 0.016, (-0.4, 0.53, 0.9), "copper", v=16)
    K.cyl("stack_cap", 0.1, 0.04, (-0.4, 0.53, 1.04), "steel", v=16)
    # corner guards
    for sx in (-1, 1):
        K.box(f"corner{sx}", (0.08, 0.08, BZ - 0.3), (sx * 0.59, -0.46, (BZ + 0.3) / 2), "dark", 0.025)
    return W, D
