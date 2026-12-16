"""Re-import exported cache glbs into a clean Blender and render a pose from the *glb* (proves nodes, textures and clips survive export).
blender -b --factory-startup --python cache_verify.py -- <id> <clip> <seconds> [<id> <clip> <seconds> ...]    e.g.  salvage_crate_a open 1.3"""
import bpy, os, sys, math
from mathutils import Vector
args = sys.argv[sys.argv.index("--") + 1:]
ROOT = os.path.expanduser("~/Projects/regrowth-game/art"); OUT = os.path.join(ROOT, "previews", "caches", "verify"); os.makedirs(OUT, exist_ok=True)
def run(cid, clip_list):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "export", f"cache_{cid}.glb"))
    sc = bpy.context.scene; sc.render.fps = 24
    root = [o for o in bpy.data.objects if o.name.startswith("cache_")][0]
    info = {"nodes": sorted(o.name for o in bpy.data.objects if o.type != 'LIGHT'), "extras": {k: (v if not hasattr(v, "to_list") else v.to_list()) for k, v in root.items() if not k.startswith("_")},
            "actions": sorted(a.name for a in bpy.data.actions), "images": [(i.name, i.size[0], i.size[1]) for i in bpy.data.images]}
    tracks = {}
    for o in bpy.data.objects:
        if o.animation_data:
            for t in o.animation_data.nla_tracks: tracks.setdefault(t.name, []).append(o.name)
    info["nla_tracks"] = {k: sorted(v) for k, v in tracks.items()}
    # ground + light + camera
    bpy.ops.mesh.primitive_plane_add(size=20, location=(0, 0, -0.002)); g = bpy.context.active_object
    gm = bpy.data.materials.new("g"); gm.use_nodes = True; gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.3, 0.22, 0.15, 1); g.data.materials.append(gm)
    w = bpy.data.worlds.new("W"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.5, 0.42, 0.36, 1)
    l = bpy.data.objects.new("s", bpy.data.lights.new("s", "SUN")); sc.collection.objects.link(l); l.rotation_euler = (math.radians(55), 0, math.radians(40)); l.data.energy = 3; l.data.color = (1, 0.75, 0.55)
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 40
    sc.render.engine = 'BLENDER_EEVEE'; sc.render.resolution_x, sc.render.resolution_y = 960, 540; sc.eevee.taa_render_samples = 16; sc.view_settings.view_transform = 'AgX'
    pts = [o.matrix_world @ Vector(v) for o in bpy.data.objects if o.type == 'MESH' for v in o.bound_box]
    for clip, secs in clip_list:
        for o in bpy.data.objects:
            if o.animation_data:
                o.animation_data.action = None          # importer leaves one action active on top of the NLA tracks
                for t in o.animation_data.nla_tracks: t.mute = (t.name != clip)
        sc.frame_set(int(round(secs * 24)) + 1); bpy.context.view_layer.update()
        pts = [o.matrix_world @ Vector(v) for o in bpy.data.objects if o.type == 'MESH' and o != g for v in o.bound_box]
        mn = Vector([min(p[i] for p in pts) for i in range(3)]); mx = Vector([max(p[i] for p in pts) for i in range(3)])
        ctr = (mn + mx) / 2; d = max((mx - mn).length * 1.5, 1.2)
        cam.location = ctr + Vector((-0.45, -0.85, 0.5)).normalized() * d; cam.rotation_euler = (ctr - cam.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(OUT, f"{cid}_{clip}_{secs}.png".replace(".0.png", ".png")); bpy.ops.render.render(write_still=True)
    return info
i = 0; res = {}
while i < len(args):                       # fresh import per pose: Blender writes evaluated NLA values back into the objects
    cid, clip, secs = args[i], args[i + 1], float(args[i + 2]); i += 3
    res[cid] = run(cid, [(clip, secs)]); print("VERIFY", cid, clip, secs, res[cid]["nla_tracks"].keys())
