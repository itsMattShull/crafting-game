"""Scene helpers for viewmodel previews and checks: tool import (glb), Dust Basin-like world, cameras, two-pass compositing."""
import math, os
import bpy, bmesh
from mathutils import Vector, Matrix
import fp_viewmodel as V

EXPORT = os.path.join(V.ART, "export")
D = math.radians

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; col = bpy.data.collections.new("fp"); sc.collection.children.link(col)
    return sc, col

def import_tool(tool, col):
    """Import a tool glb; returns its root (fp_hold) with animation cleared and the legacy embedded arm removed."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(EXPORT, V.TOOLS[tool]["file"]))
    new = [o for o in bpy.data.objects if o not in before]
    for o in new:
        if o.animation_data: o.animation_data.action = None
        for c in o.users_collection: c.objects.unlink(o)
        col.objects.link(o)
    root = next(o for o in new if o.name.startswith("fp_hold"))
    # legacy: Reclaimer / Grapple glbs still carry the old arm; it is not used with the viewmodel standard
    for o in list(new):
        if o.name.startswith(("ar_", "fp_arm", "Icosphere")) or (o.type == 'MESH' and o.parent and o.parent.type == 'ARMATURE'):
            bpy.data.objects.remove(o, do_unlink=True)
    for o in col.objects:
        if o.name.startswith("shovel_swing"): o.matrix_basis = Matrix.Identity(4)
    root.matrix_parent_inverse = Matrix.Identity(4)
    return root

def tool_meshes(root):
    out = []
    def walk(o):
        if o.type == 'MESH': out.append(o)
        for c in o.children: walk(c)
    walk(root); return out

def place_tool(root, tool, grip_world):
    root.matrix_world = V.tool_root_world(tool, grip_world)

def world(sc, col, sun_rot=(52, 0, -38)):
    """Hazy Dust Basin: warm sky gradient, dusty ground with a few rocks, low warm sun."""
    sc.render.engine = 'BLENDER_EEVEE'; sc.view_settings.view_transform = 'AgX'
    w = bpy.data.worlds.new("dust"); w.use_nodes = True; sc.world = w; nt = w.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld"); bg = nt.nodes.new("ShaderNodeBackground"); tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ"); ramp = nt.nodes.new("ShaderNodeValToRGB")
    nt.links.new(tc.outputs["Generated"], sep.inputs[0]); nt.links.new(sep.outputs["Z"], ramp.inputs[0])
    r = ramp.color_ramp; r.elements[0].position = 0.5; r.elements[0].color = (0.70, 0.55, 0.40, 1); r.elements[1].position = 0.78; r.elements[1].color = (0.42, 0.50, 0.60, 1)
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"]); bg.inputs["Strength"].default_value = 1.0; nt.links.new(bg.outputs[0], out.inputs[0])
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); col.objects.link(sun)
    sun.data.energy = 4.5; sun.data.color = (1.0, 0.88, 0.70); sun.data.angle = D(1.5); sun.rotation_euler = tuple(D(a) for a in sun_rot)
    return sun

def ground(col, eye_h=1.65):
    m = bpy.data.materials.new("dust_ground"); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = 0.95
    noise = nt.nodes.new("ShaderNodeTexNoise"); noise.inputs["Scale"].default_value = 0.6; noise.inputs["Detail"].default_value = 6
    ramp = nt.nodes.new("ShaderNodeValToRGB"); ramp.color_ramp.elements[0].color = (0.30, 0.21, 0.14, 1); ramp.color_ramp.elements[1].color = (0.46, 0.34, 0.22, 1)
    nt.links.new(noise.outputs["Fac"], ramp.inputs[0]); nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=200); me = bpy.data.meshes.new("ground"); bm.to_mesh(me); bm.free()
    g = bpy.data.objects.new("ground", me); col.objects.link(g); g.location = (0, 0, -eye_h); me.materials.append(m)
    rm = bpy.data.materials.new("rock"); rm.use_nodes = True; rm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.33, 0.25, 0.19, 1)
    import random; rnd = random.Random(7)
    for i in range(14):
        b2 = bmesh.new(); bmesh.ops.create_icosphere(b2, subdivisions=2, radius=1.0)
        for v in b2.verts: v.co *= 0.8 + 0.4 * rnd.random()
        me2 = bpy.data.meshes.new("rock"); b2.to_mesh(me2); b2.free(); o = bpy.data.objects.new("rock", me2); col.objects.link(o)
        d = 4 + rnd.random() * 40; a = rnd.uniform(-1.0, 1.0); s = 0.15 + rnd.random() * (0.25 + d * 0.03)
        o.location = (math.sin(a) * d, math.cos(a) * d, -eye_h); o.scale = (s * 1.4, s, s * 0.6); me2.materials.append(rm)
        for p in me2.polygons: p.use_smooth = False
    return g

def fp_camera(col, aspect, vfov, name="fp_cam"):
    cam = bpy.data.objects.new(name, bpy.data.cameras.new(name)); col.objects.link(cam)
    cam.data.sensor_fit = 'VERTICAL'; cam.data.sensor_height = 24.0; cam.data.lens = 12.0 / math.tan(D(vfov) / 2)
    cam.data.clip_start = 0.02; cam.data.clip_end = 400
    cam.matrix_world = Matrix.Rotation(D(90), 4, 'X')        # looks along +Y, up +Z
    return cam

def look_camera(col, loc, target, lens=35, name="look_cam"):
    cam = bpy.data.objects.new(name, bpy.data.cameras.new(name)); col.objects.link(cam)
    cam.data.lens = lens; cam.data.clip_start = 0.01; cam.location = loc
    cam.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return cam

def render(sc, cam, path, res, samples=32, transparent=False):
    sc.camera = cam; sc.render.resolution_x, sc.render.resolution_y = res; sc.render.resolution_percentage = 100
    sc.eevee.taa_render_samples = samples; sc.render.film_transparent = transparent
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA' if transparent else 'RGB'
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)
    return path

def composite(bg_path, fg_path, out_path):
    """Alpha-over the viewmodel pass on the world pass (both same size)."""
    import numpy as np
    a = bpy.data.images.load(bg_path); b = bpy.data.images.load(fg_path)
    w, h = a.size; pa = np.empty(w * h * 4, dtype=np.float32); pb = np.empty(w * h * 4, dtype=np.float32)
    a.pixels.foreach_get(pa); b.pixels.foreach_get(pb); pa = pa.reshape(-1, 4); pb = pb.reshape(-1, 4)
    al = pb[:, 3:4]; pa[:, :3] = pb[:, :3] * al + pa[:, :3] * (1 - al); pa[:, 3] = 1   # straight (un-premultiplied) alpha
    o = bpy.data.images.new("comp", w, h); o.pixels.foreach_set(pa.ravel()); o.filepath_raw = out_path; o.file_format = 'PNG'; o.save()
    for im in (a, b, o): bpy.data.images.remove(im)
    return out_path

def marker(col, name, p, r, color):
    m = bpy.data.materials.new(name + "_m"); m.use_nodes = True; bs = m.node_tree.nodes["Principled BSDF"]
    bs.inputs["Base Color"].default_value = (*color, 1); bs.inputs["Emission Color"].default_value = (*color, 1); bs.inputs["Emission Strength"].default_value = 2.0
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=8, radius=r); me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); col.objects.link(o); o.location = p; me.materials.append(m)
    for pp in me.polygons: pp.use_smooth = True
    return o

def frustum(col, aspect, vfov, depth=0.6, name="frustum"):
    """Wire pyramid showing the viewmodel camera."""
    t = math.tan(D(vfov) / 2); pts = [Vector((0, 0, 0))] + [Vector((sx * t * aspect * depth, depth, sz * t * depth)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in pts], [(0, 1), (0, 2), (0, 3), (0, 4), (1, 2), (2, 3), (3, 4), (4, 1)], [])
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    sk = o.modifiers.new("w", 'SKIN') if False else None
    wm = o.modifiers.new("wire", 'WIREFRAME') if False else None
    # thin tubes so it renders in EEVEE
    bm = bmesh.new()
    for a, b in [(0, 1), (0, 2), (0, 3), (0, 4), (1, 2), (2, 3), (3, 4), (4, 1)]:
        g = bmesh.new(); bmesh.ops.create_cone(g, cap_ends=True, segments=6, radius1=0.0015, radius2=0.0015, depth=(pts[b] - pts[a]).length)
        q = Vector((0, 0, 1)).rotation_difference(pts[b] - pts[a]); bmesh.ops.transform(g, matrix=Matrix.Translation((pts[a] + pts[b]) / 2) @ q.to_matrix().to_4x4(), verts=g.verts)
        tm = bpy.data.meshes.new("_t"); g.to_mesh(tm); g.free(); bm.from_mesh(tm); bpy.data.meshes.remove(tm)
    bpy.data.objects.remove(o); me2 = bpy.data.meshes.new(name); bm.to_mesh(me2); bm.free()
    o = bpy.data.objects.new(name, me2); col.objects.link(o)
    m = bpy.data.materials.new(name + "_m"); m.use_nodes = True; bs = m.node_tree.nodes["Principled BSDF"]; bs.inputs["Base Color"].default_value = (0.2, 0.6, 1.0, 1)
    bs.inputs["Emission Color"].default_value = (0.2, 0.6, 1.0, 1); bs.inputs["Emission Strength"].default_value = 3.0; me2.materials.append(m)
    return o
