# Cuts the exit doorway out of the Vault airlock chamber (the exporter sealed it). Run with Blender 5.2: blender -b --factory-startup --python tools/patch_vault_exit.py (edit the two paths), then tools/shrink_glb_textures.py
import bpy, bmesh, math
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\matts\Projects\regrowth-game\art\export\lm_vault_bay7.glb")
hall = bpy.data.objects["vault_hall"]
bm = bmesh.new()
W = 2.7; H = 1.55; n = 12
pts = [(-W/2, 0.0)]
for i in range(n + 1):
    a = math.pi - math.pi * i / n
    pts.append((W/2 * math.cos(a), H + W/2 * math.sin(a)))
pts.append((W/2, 0.0))
front = [bm.verts.new((x, -7.0, z)) for x, z in pts]
back = [bm.verts.new((x, -8.0, z)) for x, z in pts]
bm.faces.new(front[::-1]); bm.faces.new(back)
for i in range(len(pts)):
    j = (i + 1) % len(pts)
    bm.faces.new((front[i], front[j], back[j], back[i]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
me = bpy.data.meshes.new("cut"); bm.to_mesh(me); bm.free()
cut = bpy.data.objects.new("cut", me); bpy.context.scene.collection.objects.link(cut)
mod = hall.modifiers.new("Cut", "BOOLEAN"); mod.object = cut; mod.operation = "DIFFERENCE"; mod.solver = "EXACT"
bpy.context.view_layer.objects.active = hall
bpy.ops.object.select_all(action='DESELECT'); hall.select_set(True)
bpy.ops.object.modifier_apply(modifier="Cut")
bpy.data.objects.remove(cut, do_unlink=True)
import bmesh as _bm
b2=_bm.new(); b2.from_mesh(hall.data)
def inside(c):
    if not (-7.95<c.y<-6.95 and c.z>0.03): return False
    hw=1.25
    if abs(c.x)>=hw: return False
    return c.z < 1.55+math.sqrt(max(0,hw*hw-c.x*c.x))-0.05
dead=[f for f in b2.faces if inside(f.calc_center_median())]
print("DELETING",len(dead))
_bm.ops.delete(b2,geom=dead,context='FACES')
b2.to_mesh(hall.data); b2.free()
print("HALL POLYS", len(hall.data.polygons))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=r"S:\crafting-game\public\models\landmarks\lm_vault_bay7.glb", use_selection=True, export_format='GLB', export_apply=True, export_extras=True, export_meshopt_compression_enable=True)
print("DONE")
