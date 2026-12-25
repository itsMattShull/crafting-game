"""Launch Platform control booth (lp_booth), rebuilt so players can walk into it. Same cabin, windows, desk and
antennas as the booth in lm_launchpad.py (which lives on Matt's PC), at the same place, with:
- every boolean cut made one at a time (joined, overlapping cutters left the inner wall standing across the door),
- a doorway 1.0 m wide and 2.05 m tall from the booth floor, with steps that end level with that floor,
- furniture standing on the floor, monitors standing on the desk, and a ceiling lamp.

Only this one object is built. Splice it into the shipped model (textures are baked here):

    LM_FAST=1 python lm_booth.py            # quick look; drop LM_FAST for the real bake
    MAX_SIZE=1024 python tools/shrink_glb_textures.py ~/Projects/regrowth-game/art/export/lm_booth.glb
    node tools/splice_node.mjs public/models/landmarks/lm_launch_platform.glb .../lm_booth.glb lp_booth
"""
import sys, os, bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lm_common import *
from mathutils import Vector

FAST = bool(os.environ.get('LM_FAST'))
k = Kit("booth"); M = k.M
M.update(
    steel=make_mat("l_steel", (0.30, 0.31, 0.32), 0.5, 0.85), plate=make_mat("l_plate", (0.22, 0.23, 0.24), 0.55, 0.8),
    dark=make_mat("l_dark", (0.04, 0.045, 0.05), 0.5, 0.4), paint=make_mat("l_paint", (0.78, 0.76, 0.68), 0.85, 0.0),
    wood=make_mat("l_wood", (0.30, 0.21, 0.13), 0.9, 0.0), olive=make_mat("l_olive", (0.20, 0.22, 0.14), 0.9, 0.1),
)
BXC, BYC = -11.8, -2.0
FLOOR = 0.4                       # top of the booth floor (the cabin's inner bottom face)
DOOR_Y, DOOR_W, DOOR_TOP = BYC + 0.1, 1.0, FLOOR + 2.05


def bx(n, size, loc, m, rot=(0, 0, 0)):
    return k.box(n, size, loc, m, 0.0, rot)


def cut(target, cutter):
    for md in list(target.modifiers):
        bpy.context.view_layer.objects.active = target; bpy.ops.object.modifier_apply(modifier=md.name)
    for md in list(cutter.modifiers):
        bpy.context.view_layer.objects.active = cutter; bpy.ops.object.modifier_apply(modifier=md.name)
    m = target.modifiers.new("Cut", "BOOLEAN"); m.object = cutter; m.operation = 'DIFFERENCE'; m.solver = 'EXACT'
    m.material_mode = 'TRANSFER'      # inner faces keep the cutter's paint
    bpy.context.view_layer.objects.active = target; bpy.ops.object.modifier_apply(modifier="Cut")
    bpy.data.objects.remove(cutter, do_unlink=True)


def rail(prefix, a, b, h, post, mat="steel"):
    parts = []; a, b = Vector(a), Vector(b); n = max(1, int((b - a).length / post))
    for j in range(n + 1):
        p = a.lerp(b, j / n); parts.append(bx(f"{prefix}_p{j}", (0.05, 0.05, h), (p.x, p.y, p.z + h / 2), mat))
    for hh in (h, h * 0.5):
        parts.append(tube(k, f"{prefix}_r{hh}", [(a.x, a.y, a.z + hh), (b.x, b.y, b.z + hh)], 0.022, mat, 5))
    return parts


# ---------------------------------------------------------------- cabin
booth = []
cab = pill(k, "bt_cabin", (3.4, 2.8, 2.7), (BXC, BYC, 1.55), "steel", r=0.22)
cut(cab, pill(k, "bt_inner", (3.0, 2.4, 2.3), (BXC, BYC, 1.55), "paint", r=0.03))
for wy in (-0.7, 0.7):
    cut(cab, pill(k, "bt_win", (0.8, 0.9, 0.8), (BXC + 1.5, BYC + wy, 1.7), "plate", r=0.01))
cut(cab, bx("bt_door", (0.7, DOOR_W, DOOR_TOP - FLOOR), (BXC - 1.65, DOOR_Y, (DOOR_TOP + FLOOR) / 2), "plate"))
for p in cab.data.polygons: p.use_smooth = True
booth.append(cab)
# window frames (the glass is the shipped lp_glass object)
for i, wy in enumerate((-0.7, 0.7)):
    for dz in (-0.42, 0.42): booth.append(bx(f"bt_wf_h{i}{dz}", (0.1, 1.0, 0.07), (BXC + 1.62, BYC + wy, 1.7 + dz), "plate"))
    for dy in (-0.47, 0.47): booth.append(bx(f"bt_wf_v{i}{dy}", (0.1, 0.07, 0.9), (BXC + 1.62, BYC + wy + dy, 1.7), "plate"))
# door frame
for s in (-1, 1):
    booth.append(pill(k, f"bt_jamb{s}", (0.08, 0.09, DOOR_TOP - FLOOR + 0.09), (BXC - 1.71, DOOR_Y + s * (DOOR_W / 2 + 0.035), (DOOR_TOP + FLOOR + 0.09) / 2), "plate", r=0.02))
booth.append(pill(k, "bt_lintel", (0.08, DOOR_W + 0.16, 0.09), (BXC - 1.71, DOOR_Y, DOOR_TOP + 0.045), "plate", r=0.02))
booth.append(pill(k, "bt_roof", (3.7, 3.1, 0.14), (BXC, BYC, 2.97), "plate", r=0.05))
for sx_ in (-1.5, 1.5):
    for sy_ in (-1.0, 1.0): booth.append(bx(f"bt_stilt{sx_}{sy_}", (0.16, 0.16, 0.2), (BXC + sx_, BYC + sy_, 0.1), "plate"))
# bracket holding the door lamp (the lamp itself is in lp_lights, a few cm off the wall)
booth.append(bx("bt_lamp_bracket", (0.12, 0.08, 0.08), (BXC - 1.75, BYC + 0.8, 2.15), "plate"))
# three steps, the top one level with the floor
for i in range(3):
    h = FLOOR * (i + 1) / 3
    booth.append(pill(k, f"bt_step{i}", (0.5, 1.4, h), (BXC - 1.97 - 0.45 * (2 - i), DOOR_Y, h / 2), "plate", r=0.02))
booth += rail("bt_srail", (BXC - 3.1, BYC + 0.88, 0.0), (BXC - 1.8, BYC + 0.88, 0.4), 0.9, 0.7)

# ---------------------------------------------------------------- inside
booth.append(bx("bt_floor", (2.98, 2.38, 0.012), (BXC, BYC, FLOOR + 0.004), "plate"))
DESK_TOP = 1.075                  # where the monitors (and their screens in lp_lights) already sit
booth.append(pill(k, "bt_desk", (0.7, 2.0, 0.07), (BXC + 1.0, BYC, DESK_TOP - 0.035), "wood", r=0.015))
for s in (-0.95, 0.95):
    booth.append(bx(f"bt_desk_leg{s}", (0.6, 0.06, DESK_TOP - 0.07 - FLOOR), (BXC + 1.0, BYC + s, (DESK_TOP - 0.07 + FLOOR) / 2), "plate"))
booth.append(pill(k, "bt_monitor", (0.08, 0.7, 0.45), (BXC + 1.25, BYC - 0.4, 1.3), "dark", r=0.03))
booth.append(pill(k, "bt_monitor2", (0.08, 0.5, 0.35), (BXC + 1.25, BYC + 0.4, 1.28), "dark", r=0.03))
booth.append(bx("bt_stand2", (0.06, 0.12, 0.04), (BXC + 1.26, BYC + 0.4, DESK_TOP + 0.02), "dark"))
booth.append(pill(k, "bt_keyboard", (0.18, 0.46, 0.03), (BXC + 0.82, BYC - 0.4, DESK_TOP + 0.012), "dark", r=0.01))
booth.append(pill(k, "bt_chair_s", (0.5, 0.5, 0.08), (BXC + 0.2, BYC, FLOOR + 0.46), "olive", r=0.03))
booth.append(pill(k, "bt_chair_b", (0.08, 0.5, 0.6), (BXC - 0.05, BYC, FLOOR + 0.8), "olive", r=0.03))
booth.append(tube(k, "bt_chair_p", [(BXC + 0.2, BYC, FLOOR + 0.44), (BXC + 0.2, BYC, FLOOR + 0.03)], 0.03, "steel", 8))
booth.append(lathe(k, "bt_chair_f", [(0, 0), (0.22, 0), (0.2, 0.035), (0, 0.045)], "steel", 16, loc=(BXC + 0.2, BYC, FLOOR)))
booth.append(pill(k, "bt_ceil_lamp", (0.5, 0.3, 0.07), (BXC - 0.2, BYC, 2.675), "paint", r=0.03))
for s, col in ((-0.85, "olive"), (-0.45, "plate")):      # a shelf of binders on the south wall
    booth.append(pill(k, f"bt_binder{s}", (0.07, 0.2, 0.3), (BXC + s, BYC - 1.08, 1.855), col, r=0.01))
booth.append(pill(k, "bt_shelf", (1.0, 0.26, 0.04), (BXC - 0.6, BYC - 1.07, 1.68), "wood", r=0.01))

# ---------------------------------------------------------------- outside: antennas and cable
booth.append(lathe(k, "bt_antenna", [(0, 0), (0.025, 0), (0.025, 2.2), (0, 2.2)], "steel", 6, loc=(BXC + 1.2, BYC + 1.0, 3.04)))
booth.append(lathe(k, "bt_antenna2", [(0, 0), (0.015, 0), (0.015, 1.4), (0, 1.4)], "steel", 6, loc=(BXC - 1.0, BYC - 0.9, 3.04)))
booth.append(pill(k, "bt_cable_in", (0.07, 0.07, 1.6), (BXC + 1.65, BYC + 1.2, 1.0), "dark", r=0.01))
booth.append(tube(k, "bt_cable", [(BXC + 1.65, BYC + 1.38, 0.5), (BXC + 1.9, BYC + 1.7, 0.03), (BXC + 4.0, BYC + 1.0, 0.03),
                                  (BXC + 8.0, BYC - 1.0, 0.04), (-8.9, -0.5, 0.05)], 0.02, "dark", 5))

for o in list(k.col.objects):
    if o.type != 'MESH': continue
    for md in list(o.modifiers):
        bpy.context.view_layer.objects.active = o
        try: bpy.ops.object.modifier_apply(modifier=md.name)
        except RuntimeError: o.modifiers.remove(md)
BOOTH = k.join(booth, "lp_booth")
aged_bake(k, BOOTH, "lp_booth", size=256 if FAST else 1024, samples=8 if FAST else 24, style="clean")
print("tris", sum(len(p.vertices) - 2 for p in BOOTH.data.polygons))
print("glb", k.export([BOOTH], "lm_booth.glb"))
