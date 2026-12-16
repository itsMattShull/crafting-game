
"""Regrowth gear/vehicle kit helpers (gear_ prefix; own scene, no ops that need UI context).
Blender +Y = forward (exports to glTF -Z), Z up. Run: exec(open(path).read())"""
import bpy, bmesh, math, os
from mathutils import Vector, Matrix
ROOT = os.path.expanduser("~/Projects/regrowth-game/art")

def mat(name, color, rough, metal, emit=None, strength=0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    return m

def mats():
    return dict(
        shell=mat("gear_shell", (0.30, 0.33, 0.31), 0.55, 0.35),      # warm grey painted metal
        shell2=mat("gear_shell_light", (0.46, 0.45, 0.40), 0.6, 0.2),
        dark=mat("gear_dark", (0.05, 0.055, 0.06), 0.45, 0.8),
        rubber=mat("gear_rubber", (0.025, 0.027, 0.03), 0.9, 0.0),
        accent=mat("gear_accent", (0.70, 0.42, 0.06), 0.55, 0.25),    # worn amber
        rust=mat("gear_rust", (0.26, 0.10, 0.04), 0.9, 0.3),
        glow=mat("gear_glow", (0.2, 0.8, 0.7), 0.3, 0, (0.25, 0.95, 0.8), 6),
        warm=mat("gear_warm_light", (1, 0.8, 0.5), 0.3, 0, (1, 0.7, 0.38), 8),
        glass=mat("gear_glass", (0.15, 0.25, 0.25), 0.05, 0.0),
    )

def new_scene(name):
    sc = bpy.data.scenes.get(name) or bpy.data.scenes.new(name)
    for o in list(sc.objects): bpy.data.objects.remove(o, do_unlink=True)
    col = bpy.data.collections.get(name) or bpy.data.collections.new(name)
    if col.name not in sc.collection.children: sc.collection.children.link(col)
    return sc, col

def _finish(col, name, bm, m, loc, rot, parent, bevel):
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=3, affect='EDGES')
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = False
    o = bpy.data.objects.new(name, me); o.data.materials.append(m)
    o.location = loc; o.rotation_euler = [math.radians(a) for a in rot]
    col.objects.link(o)
    if parent: o.parent = parent
    return o

def box(col, name, size, loc, m, bevel=0.004, rot=(0, 0, 0), parent=None):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    return _finish(col, name, bm, m, loc, rot, parent, bevel)

def cyl(col, name, r, depth, loc, m, axis='Y', seg=16, bevel=0.0, r2=None, parent=None, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=(r if r2 is None else r2), depth=depth)
    R = {'Z': Matrix.Identity(4), 'Y': Matrix.Rotation(math.radians(-90), 4, 'X'), 'X': Matrix.Rotation(math.radians(90), 4, 'Y')}[axis]
    bmesh.ops.transform(bm, matrix=R, verts=bm.verts)
    return _finish(col, name, bm, m, loc, rot, parent, bevel)

def studio(sc, col, target=(0, 0, 0), cam_loc=(0.6, -0.8, 0.35), lens=60, res=(1280, 720), world=(0.035, 0.03, 0.028), key=400):
    sc.render.engine = 'BLENDER_EEVEE'
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.view_settings.view_transform = 'AgX'
    w = bpy.data.worlds.get("gear_world") or bpy.data.worlds.new("gear_world")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs["Color"].default_value = (*world, 1)
    w.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0
    sc.world = w
    cam = bpy.data.objects.new("gear_cam", bpy.data.cameras.new("gear_cam")); col.objects.link(cam)
    cam.location = cam_loc; cam.data.lens = lens
    d = Vector(target) - Vector(cam_loc)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler(); sc.camera = cam
    for n, loc, e, c in (("key", (1.2, -1.2, 1.5), key, (1, 0.75, 0.5)), ("rim", (-1.5, 1.0, 1.0), key * 0.6, (0.5, 0.75, 1.0)), ("fill", (-1, -1.5, 0.5), key * 0.25, (1, 0.9, 0.8))):
        l = bpy.data.objects.new("gear_" + n, bpy.data.lights.new("gear_" + n, "POINT")); l.location = loc
        l.data.energy = e; l.data.color = c; l.data.shadow_soft_size = 0.3; col.objects.link(l)
    return cam

def render(sc, path):
    sc.render.filepath = path
    with bpy.context.temp_override(scene=sc):
        bpy.ops.render.render(write_still=True, scene=sc.name)

def save_lib(path, sc, col):
    ids = {sc, col, sc.world} | set(col.objects) | {o.data for o in col.objects if o.data}
    for o in col.objects:
        if o.type == 'MESH': ids |= set(o.data.materials)
    bpy.data.libraries.write(path, ids, fake_user=True)

def stats(col):
    return {o.name: len(o.data.polygons) for o in col.objects if o.type == 'MESH'}
