"""Build the Frost Spine machines headless:  python run_frost.py [--preview-only] name...
Needs the machine kit (kit.py, kit_machines.py from the art folder) beside this file, `pip install bpy`. Writes
art/export/mach_<name>.glb (under ~/Projects/regrowth-game, the kit's root) and a Cycles preview of each."""
import math, os, sys

import bpy

root = os.path.expanduser("~/Projects/regrowth-game/art")
for f in ("kit_machines.py", "mach_frost.py"):
    p = os.path.join(root, "tools", f)
    exec(compile(open(p).read(), p, "exec"), globals())

def _mpreview(name, h):
    sc = bpy.context.scene
    M = _mm()
    floor = bpy.data.materials.new("pv_snow")
    floor.use_nodes = True
    b = floor.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (0.55, 0.6, 0.68, 1)
    b.inputs["Roughness"].default_value = 0.85
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, -0.001))
    bpy.context.active_object.data.materials.append(floor)
    bpy.context.view_layer.update()
    from mathutils import Vector
    pts = [o.matrix_world @ Vector(c) for o in sc.collection.all_objects
           if o.type == 'MESH' and (o == h or o.name.startswith("anim_")) for c in o.bound_box]
    zs = max(p.z for p in pts)
    d = max(max(p.x for p in pts) - min(p.x for p in pts), max(p.y for p in pts) - min(p.y for p in pts), zs * 0.95, 1.1)
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens = 55
    cam.location = (-d * 1.05, -d * 1.95, zs * 0.5 + d * 0.62)
    tgt = bpy.data.objects.new("T", None)
    tgt.location = (0, 0, zs * 0.47)
    sc.collection.objects.link(tgt)
    tc = cam.constraints.new("TRACK_TO")
    tc.target = tgt
    tc.track_axis = 'TRACK_NEGATIVE_Z'
    tc.up_axis = 'UP_Y'
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy = 3.0
    sun.data.color = (1.0, 0.95, 0.88)
    sun.data.angle = 0.05
    sun.rotation_euler = (math.radians(48), 0, math.radians(-38))
    sc.collection.objects.link(sun)
    w = bpy.data.worlds.get("World") or bpy.data.worlds.new("World")
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.42, 0.55, 0.75, 1)
    bg.inputs["Strength"].default_value = 0.75
    sc.view_settings.view_transform = 'AgX'
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 24
    sc.cycles.use_denoising = True
    sc.cycles.device = 'CPU'
    sc.render.resolution_x, sc.render.resolution_y = 900, 900
    sc.render.image_settings.file_format = 'PNG'
    sc.render.filepath = os.path.join(root, "previews", f"mach_{name}_preview.png")
    bpy.ops.render.render(write_still=True)


# patch the kit's finisher: no meshopt kwarg (Blender 5), our own preview
_src = open(os.path.join(root, "tools", "kit_machines.py")).read()
_fin = _src[_src.index("def _mfinish("):_src.index("def _animate(")]
_fin = _fin.replace(", export_meshopt_compression_enable=True", "")
_fin = _fin.replace('bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "src", nm + ".blend"))', "pass")
exec(compile(_fin, "kit_finish", "exec"), globals())

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
preview_only = "--preview-only" in args
for n in [a for a in args if not a.startswith("--")]:
    r = build_machine(n, bake=not preview_only, export=not preview_only, video=False)
    print("RESULT", r, flush=True)
