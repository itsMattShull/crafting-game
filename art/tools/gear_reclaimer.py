
exec(open(os.path.expanduser("~/Projects/regrowth-game/art/tools/gear.py")).read()) if "box" not in globals() else None
def build_reclaimer(views=True):
    sc, col = new_scene("gear_reclaimer"); M = mats()
    root = bpy.data.objects.new("rcl_root", None); col.objects.link(root)
    B = lambda *a, **k: box(col, *a, parent=root, **k)
    C = lambda *a, **k: cyl(col, *a, parent=root, **k)
    # chassis: lower block, main shell, upper cowl, so the silhouette steps instead of one brick
    B("rcl_chassis", (0.07, 0.19, 0.03), (0, 0.045, 0.02), M['dark'], 0.008)
    B("rcl_body", (0.092, 0.19, 0.05), (0, 0.045, 0.052), M['shell'], 0.014)
    B("rcl_cowl", (0.06, 0.13, 0.022), (0, 0.04, 0.09), M['shell2'], 0.01)
    B("rcl_spine", (0.022, 0.12, 0.006), (0, 0.045, 0.103), M['accent'], 0.002)
    for s_ in (-1, 1):
        B(f"rcl_panel{s_}", (0.004, 0.13, 0.04), (s_ * 0.047, 0.04, 0.05), M['shell2'], 0.002)
        for i in range(3):
            B(f"rcl_vent{s_}{i}", (0.005, 0.02, 0.026), (s_ * 0.0495, 0.0 + i * 0.035, 0.05), M['dark'], 0.002)
        B(f"rcl_lamp{s_}", (0.006, 0.03, 0.012), (s_ * 0.046, 0.12, 0.07), M['warm'], 0.0)
        for (y, z) in ((-0.015, 0.03), (-0.015, 0.07), (0.095, 0.03), (0.095, 0.07)):
            C(f"rcl_screw{s_}_{y}_{z}", 0.0045, 0.004, (s_ * 0.0505, y, z), M['dark'], axis='X', seg=6)
    # grip + connected trigger guard
    B("rcl_grip", (0.042, 0.05, 0.12), (0, -0.03, -0.035), M['rubber'], 0.01, rot=(14, 0, 0))
    B("rcl_grip_band", (0.046, 0.054, 0.012), (0, -0.034, -0.02), M['accent'], 0.002, rot=(14, 0, 0))
    B("rcl_guard_front", (0.012, 0.014, 0.07), (0, 0.062, -0.028), M['dark'], 0.003)
    B("rcl_guard_bottom", (0.012, 0.1, 0.012), (0, 0.016, -0.06), M['dark'], 0.003)
    piv = bpy.data.objects.new("rcl_trigger_pivot", None); col.objects.link(piv); piv.parent = root; piv.location = (0, 0.03, 0.005)
    box(col, "rcl_trigger_mount", (0.02, 0.03, 0.012), (0, 0.0, -0.002), M['dark'], 0.002, parent=root).location = (0, 0.03, 0.002)
    box(col, "rcl_trigger", (0.012, 0.014, 0.042), (0, 0.007, -0.021), M['accent'], 0.003, rot=(-12, 0, 0), parent=piv)
    # rear cell pack (cylinder) with bands and a charge window
    C("rcl_pack", 0.04, 0.09, (0, -0.115, 0.05), M['dark'], axis='Y', seg=16, bevel=0.004)
    for k, y in enumerate((-0.095, -0.14)):
        C(f"rcl_pack_band{k}", 0.0425, 0.012, (0, y, 0.05), M['accent'], axis='Y', seg=16)
    C("rcl_pack_cap", 0.03, 0.012, (0, -0.166, 0.05), M['shell2'], axis='Y', seg=12, bevel=0.002)
    B("rcl_pack_window", (0.006, 0.03, 0.012), (0, -0.117, 0.092), M['glow'], 0.0)
    B("rcl_pack_neck", (0.05, 0.02, 0.05), (0, -0.075, 0.05), M['dark'], 0.006)
    # screen on the cowl
    B("rcl_screen_bezel", (0.056, 0.05, 0.008), (0, -0.02, 0.108), M['dark'], 0.003, rot=(-14, 0, 0))
    B("rcl_screen", (0.044, 0.038, 0.004), (0, -0.02, 0.1125), M['glow'], 0.0, rot=(-14, 0, 0))
    # conduit from pack to barrel
    C("rcl_conduit", 0.006, 0.20, (-0.036, 0.0, 0.098), M['rubber'], axis='Y', seg=8)
    for y in (-0.05, 0.0, 0.05):
        B(f"rcl_clip{y}", (0.016, 0.01, 0.016), (-0.036, y, 0.098), M['accent'], 0.002)
    # barrel, focus rings, emitter dish
    C("rcl_barrel", 0.027, 0.09, (0, 0.16, 0.055), M['dark'], axis='Y', seg=16, r2=0.023, bevel=0.002)
    for k, y in enumerate((0.13, 0.155, 0.18)):
        C(f"rcl_focus{k}", 0.032, 0.008, (0, y, 0.055), M['shell2'], axis='Y', seg=16, bevel=0.001)
    ring = C("rcl_ring", 0.038, 0.022, (0, 0.205, 0.055), M['accent'], axis='Y', seg=16, bevel=0.002)
    for k in range(6):
        a = k * math.pi / 3
        box(col, f"rcl_ringnotch{k}", (0.008, 0.024, 0.01), (0.038 * math.cos(a), 0, 0.038 * math.sin(a)), M['dark'], 0.001, rot=(0, -math.degrees(a), 0), parent=ring)
    C("rcl_emitter_housing", 0.026, 0.012, (0, 0.22, 0.055), M['dark'], axis='Y', seg=16, bevel=0.002)
    C("rcl_emitter", 0.021, 0.006, (0, 0.226, 0.055), M['glow'], axis='Y', seg=16, r2=0.011)
    B("rcl_sight", (0.006, 0.01, 0.012), (0, 0.19, 0.1), M['accent'], 0.001)
    # underslung tool slot
    C("rcl_tool_slot", 0.016, 0.1, (0, 0.09, 0.0), M['shell2'], axis='Y', seg=10, bevel=0.002)
    M['glow'].node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 1.5
    return sc, col
def shots(sc, col, name, target, dists, tag):
    cam = studio(sc, col, target=target, cam_loc=list(dists.values())[0], lens=85)
    for k, l in dists.items():
        cam.location = l; cam.rotation_euler = (Vector(target) - Vector(l)).to_track_quat('-Z', 'Y').to_euler()
        render(sc, ROOT + rf"\previews\gear\{name}_{tag}{k}.png")


def sel(vl, objs, active):
    for o in vl.objects: o.select_set(False)
    for o in objs: o.select_set(True)
    vl.objects.active = active

def export_reclaimer():
    win = bpy.context.window_manager.windows[0]; prev = win.scene
    win.scene = bpy.data.scenes.get("gear_reclaimer") or bpy.data.scenes.new("gear_reclaimer"); sc = win.scene
    try:
        for a in list(bpy.data.actions):
            if a.name.startswith("reclaimer_"): bpy.data.actions.remove(a)
        sc, col = build_reclaimer()
        with bpy.context.temp_override(window=win, scene=sc, view_layer=sc.view_layers[0]):
            return _export_reclaimer(sc, col)
    finally:
        win.scene = prev

def _export_reclaimer(sc, col):
    vl = sc.view_layers[0]
    ring = col.objects["rcl_ring"]; trig = col.objects["rcl_trigger"]; piv = col.objects["rcl_trigger_pivot"]; root = col.objects["rcl_root"]
    keep = {ring, trig} | set(ring.children)
    static = [o for o in col.objects if o.type == 'MESH' and o not in keep]
    # animations (frames 24 fps)
    sc.render.fps = 24
    def act(obj, name, path_idx, keys):
        obj.rotation_mode = 'XYZ'
        obj.animation_data_create()
        a = bpy.data.actions.new(name); obj.animation_data.action = a
        for f, v in keys:
            obj.rotation_euler[path_idx] = v; obj.keyframe_insert("rotation_euler", index=path_idx, frame=f)
        obj.animation_data.action.name = name
    act(piv, "reclaimer_trigger", 0, [(1, 0.0), (5, math.radians(-22)), (14, 0.0)])
    ring.rotation_euler = (0, 0, 0)
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
    act(ring, "reclaimer_ring_spin", 1, [(1, 0.0), (24, math.radians(360))])
    piv.rotation_euler = (0, 0, 0); ring.rotation_euler = (0, 0, 0)
    if True:
        sel(vl, static, static[0])
        bpy.ops.object.join()
    h = [o for o in col.objects if o.type == 'MESH' and o.name not in ("rcl_ring", "rcl_trigger") and o.parent == root and o.data.users == 1 and o not in ring.children][0]
    h.name = "rcl_static"
    # UV unwrap all three meshes
    for o in [h, ring, trig] + list(ring.children):
        bm = bmesh.new(); bm.from_mesh(o.data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
    for o in [h, ring, trig]:
        if True:
            sel(vl, [o], o)
            bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
            bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.004); bpy.ops.object.mode_set(mode='OBJECT')
    # AO bake on static
    img = bpy.data.images.new("gear_reclaimer_ao", 1024, 1024, alpha=False); img.colorspace_settings.name = 'Non-Color'
    for m in h.data.materials:
        n = m.node_tree.nodes.new("ShaderNodeTexImage"); n.image = img; n.name = "AO_BAKE"; m.node_tree.nodes.active = n
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 64; sc.cycles.device = 'CPU'
    if True:
        sel(vl, [h], h)
        bpy.ops.object.bake(type='AO', margin=4)
    os.makedirs(ROOT + r"\src\tex", exist_ok=True)
    img.filepath_raw = ROOT + r"\src\tex\gear_reclaimer_ao.png"; img.file_format = 'PNG'; img.save()
    grp = bpy.data.node_groups.get("glTF Material Output")
    if grp is None:
        grp = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree"); grp.interface.new_socket("Occlusion", in_out='INPUT', socket_type='NodeSocketFloat')
    for m in h.data.materials:
        nt = m.node_tree; old = nt.nodes["AO_BAKE"]
        g = nt.nodes.new("ShaderNodeGroup"); g.name = "GLTF_OUT"; g.node_tree = grp
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(old.outputs["Color"], sep.inputs["Color"]); nt.links.new(sep.outputs["Red"], g.inputs["Occlusion"])
    sc.frame_start, sc.frame_end = 1, 24
    objs = list(col.objects)
    if True:
        sel(vl, objs, root)
        bpy.ops.export_scene.gltf(filepath=ROOT + r"\export\gear_reclaimer.glb", use_selection=True, export_format='GLB',
                                  export_apply=True, export_animations=True, export_animation_mode='ACTIONS',
                                  export_meshopt_compression_enable=True)
    return {"polys": sum(stats(col).values()), "glb": os.path.getsize(ROOT + r"\export\gear_reclaimer.glb"), "objs": [o.name for o in col.objects if o.type == 'MESH']}


def join_static(col, root, names_excl, name):
    """Merge meshes parented to root (not excluded) into one object via bmesh; no ops."""
    objs = [o for o in col.objects if o.type == 'MESH' and o.parent == root and o.name not in names_excl]
    mats_list = []; bm = bmesh.new()
    for o in objs:
        tmp = bmesh.new(); tmp.from_mesh(o.data)
        bmesh.ops.transform(tmp, matrix=o.matrix_basis, verts=tmp.verts)
        m = o.data.materials[0]
        if m not in mats_list: mats_list.append(m)
        idx = mats_list.index(m)
        for f in tmp.faces: f.material_index = idx
        me = bpy.data.meshes.new("tmp"); tmp.to_mesh(me); tmp.free(); bm.from_mesh(me); bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in mats_list: me.materials.append(m)
    for p in me.polygons: p.use_smooth = False
    for o in objs: bpy.data.objects.remove(o, do_unlink=True)
    h = bpy.data.objects.new(name, me); col.objects.link(h); h.parent = root
    return h

def vertex_ao(obj, rays=24, maxd=0.05):
    """Per-vertex ambient occlusion into a COLOR_0-style byte color attribute (1 = open)."""
    from mathutils.bvhtree import BVHTree
    import random
    me = obj.data; bm = bmesh.new(); bm.from_mesh(me); bm.transform(obj.matrix_basis)
    bvh = BVHTree.FromBMesh(bm); rnd = random.Random(7)
    ao = {}
    for v in bm.verts:
        n = v.normal.normalized(); hit = 0
        t = n.cross(Vector((0.31, 0.62, 0.72))).normalized(); b = n.cross(t)
        for _ in range(rays):
            u, w = rnd.random(), rnd.random() * 2 * math.pi
            r = math.sqrt(u); d = (t * math.cos(w) * r + b * math.sin(w) * r + n * math.sqrt(1 - u)).normalized()
            if bvh.ray_cast(v.co + n * 0.0015, d, maxd)[0] is not None: hit += 1
        ao[v.index] = max(0.25, 1 - hit / rays)
    bm.free()
    if "COLOR_0" in me.color_attributes: me.color_attributes.remove(me.color_attributes["COLOR_0"])
    ca = me.color_attributes.new("COLOR_0", 'FLOAT_COLOR', 'POINT')
    for i, v in enumerate(me.vertices):
        a = ao[i]; ca.data[i].color = (a, a, a, 1)
    me.color_attributes.active_color = ca

def export_reclaimer2():
    win = bpy.context.window_manager.windows[0]; prev = win.scene
    for a in list(bpy.data.actions):
        if a.name.startswith("reclaimer_"): bpy.data.actions.remove(a)
    sc, col = build_reclaimer()
    root = col.objects["rcl_root"]; ring = col.objects["rcl_ring"]; trig = col.objects["rcl_trigger"]; piv = col.objects["rcl_trigger_pivot"]
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
    def act(obj, name, idx, keys):
        obj.animation_data_create(); obj.animation_data.action = bpy.data.actions.new(name)
        for f, v in keys:
            obj.rotation_euler[idx] = v; obj.keyframe_insert("rotation_euler", index=idx, frame=f)
        obj.rotation_euler[idx] = 0
    act(piv, "reclaimer_trigger", 0, [(1, 0.0), (5, math.radians(-22)), (14, 0.0)])
    act(ring, "reclaimer_ring_spin", 1, [(1, 0.0), (24, math.radians(360))])
    h = join_static(col, root, {"rcl_ring", "rcl_trigger"} | {c.name for c in ring.children}, "rcl_static")
    vertex_ao(h)
    sc.render.fps = 24; sc.frame_start, sc.frame_end = 1, 24
    win.scene = sc
    try:
        for o_ in bpy.data.objects: o_.select_set(False) if o_.name in bpy.context.view_layer.objects else None
        for o_ in bpy.data.objects:
            if o_.users_scene and o_.users_scene[0] is not sc: o_.hide_set(True) if o_.name in bpy.context.view_layer.objects else None
        for o in col.objects: o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=ROOT + r"\export\gear_reclaimer.glb", use_selection=True, use_active_scene=True, export_format='GLB',
            export_apply=True, export_animations=True, export_animation_mode='ACTIONS', export_vertex_color='ACTIVE',
            export_meshopt_compression_enable=True)
    finally:
        win.scene = prev
    return {"polys": sum(stats(col).values()), "glb": os.path.getsize(ROOT + r"\export\gear_reclaimer.glb")}
