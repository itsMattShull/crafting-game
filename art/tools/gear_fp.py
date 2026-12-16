
def blob(col, name, size, loc, m, rot=(0, 0, 0), parent=None, seg=10):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(6, seg // 2 + 1), radius=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    return _finish(col, name, bm, m, loc, rot, parent, 0)

def build_hand(col, hold, gy, gz, trig=(0, 0.012, -0.045), fp="fp"):
    """Right gloved hand + sleeve gripping a pistol grip at (0, gy, gz) (tool coords, +Y fwd). Parent = hold."""
    G = mat("gear_glove", (0.16, 0.13, 0.10), 0.85, 0.0)
    G2 = mat("gear_glove_pad", (0.07, 0.065, 0.06), 0.9, 0.0)
    S = mat("gear_sleeve", (0.10, 0.12, 0.105), 0.85, 0.1)
    A = mat("gear_accent", (0.70, 0.42, 0.06), 0.55, 0.25)
    P = lambda *a, **k: blob(col, *a, parent=hold, **k)
    P(f"{fp}_palm", (0.026, 0.02, 0.05), (0.0, gy - 0.03, gz + 0.0), G)
    P(f"{fp}_heel", (0.03, 0.024, 0.022), (0.004, gy - 0.034, gz + 0.045), G)
    for k, z in enumerate((gz + 0.03, gz + 0.004, gz - 0.022)):
        P(f"{fp}_finger{k}_side", (0.012, 0.025, 0.011), (0.028, gy + 0.0, z), G)
        P(f"{fp}_finger{k}_front", (0.026, 0.011, 0.011), (0.006, gy + 0.03, z), G)
    P(f"{fp}_pinky_side", (0.011, 0.022, 0.009), (0.026, gy - 0.002, gz - 0.046), G)
    P(f"{fp}_pinky_front", (0.022, 0.01, 0.009), (0.006, gy + 0.028, gz - 0.046), G)
    P(f"{fp}_index", (0.009, 0.034, 0.009), (0.0, trig[1] + 0.022, trig[2] + 0.014), G, rot=(0, 0, 0))
    P(f"{fp}_thumb", (0.011, 0.032, 0.011), (-0.03, gy + 0.004, gz + 0.03), G, rot=(0, 0, 8))
    P(f"{fp}_thumb_base", (0.016, 0.02, 0.018), (-0.026, gy - 0.025, gz + 0.032), G)
    P(f"{fp}_knuckle_pad", (0.02, 0.008, 0.015), (0.0, gy - 0.047, gz + 0.02), G2)
    # forearm: from the wrist toward the lower right back (towards the camera)
    wrist = Vector((0.012, gy - 0.05, gz + 0.045))
    d = Vector((0.55, -1.0, -0.55)).normalized()
    q = d.to_track_quat('Z', 'Y').to_euler()
    for nm, r0, r1, ln, off, m_ in (("cuff", 0.034, 0.036, 0.03, 0.03, A), ("sleeve", 0.032, 0.044, 0.34, 0.2, S), ("glove_wrist", 0.030, 0.034, 0.07, 0.018, G)):
        o = cyl(col, f"{fp}_{nm}", r0, ln, tuple(wrist + d * off), m_, axis='Z', seg=14, r2=r1, bevel=0.002, parent=hold)
        o.rotation_euler = q
    return wrist

def anim_hold(hold, name):
    hold.animation_data_create(); hold.animation_data.action = bpy.data.actions.new(name)
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'BEZIER'
    def key(f, z, rx):
        hold.location = (0, 0, z); hold.rotation_euler = (math.radians(rx), 0, 0)
        hold.keyframe_insert("location", index=2, frame=f); hold.keyframe_insert("rotation_euler", index=0, frame=f)
    key(1, -0.28, 40); key(10, 0.0, 0); key(11, 0.0, 0); key(20, 0.0, 0); key(28, -0.28, 40)   # draw 1-10, holster 20-28
    hold.location = (0, 0, 0); hold.rotation_euler = (0, 0, 0)

def fp_reclaimer():
    sc, col = build_reclaimer(); root = col.objects["rcl_root"]
    hold = bpy.data.objects.new("fp_hold", None); col.objects.link(hold); root.parent = hold
    build_hand(col, hold, -0.03, -0.035)
    return sc, col, hold

def fp_grapple():
    sc, col = new_scene("gear_grapple"); root = bpy.data.objects.new("grp_root", None); col.objects.link(root)
    build_grapple(sc, col, root); animate_grapple(sc, col)
    hold = bpy.data.objects.new("fp_hold", None); col.objects.link(hold); root.parent = hold
    build_hand(col, hold, -0.05, -0.04, trig=(0, 0.004, -0.028))
    return sc, col, hold

def fp_shots(sc, col, name, views):
    cam = studio(sc, col, target=(0, 0.05, 0.0), cam_loc=list(views.values())[0][0], lens=45)
    for k, (l, tg) in views.items():
        cam.location = l; cam.rotation_euler = (Vector(tg) - Vector(l)).to_track_quat('-Z', 'Y').to_euler()
        render(sc, ROOT + rf"\previews\gear\{name}_{k}.png")


def fp_export(sc, col, hold, root, tool_excl, out):
    win = bpy.context.window_manager.windows[0]; prev = win.scene
    hand = join_static(col, hold, set(), "fp_hand"); vertex_ao(hand)
    tool = join_static(col, root, tool_excl, "fp_tool_static"); vertex_ao(tool)
    sc.render.fps = 24; sc.frame_start, sc.frame_end = 1, 40
    win.scene = sc
    try:
        for o_ in bpy.data.objects:
            if o_.name in bpy.context.view_layer.objects: o_.select_set(False)
        for o_ in col.objects: o_.select_set(True)
        bpy.ops.export_scene.gltf(filepath=ROOT + r"\export" + "\\" + out, use_selection=True, use_active_scene=True, export_format='GLB',
            export_apply=True, export_animations=True, export_animation_mode='ACTIONS', export_vertex_color='ACTIVE', export_meshopt_compression_enable=True)
    finally:
        win.scene = prev
    import struct, json
    b = open(ROOT + r"\export" + "\\" + out, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n])
    return {"out": out, "bytes": len(b), "anims": [a['name'] for a in j.get('animations', [])]}

def reclaimer_anims(col):
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
    piv, ring = col.objects["rcl_trigger_pivot"], col.objects["rcl_ring"]
    def act(obj, name, idx, keys):
        obj.animation_data_create(); obj.animation_data.action = bpy.data.actions.new(name)
        for f, v in keys:
            obj.rotation_euler[idx] = v; obj.keyframe_insert("rotation_euler", index=idx, frame=f)
        obj.rotation_euler[idx] = 0
    act(piv, "reclaimer_trigger", 0, [(1, 0.0), (5, math.radians(-22)), (14, 0.0)])
    act(ring, "reclaimer_ring_spin", 1, [(1, 0.0), (24, math.radians(360))])


def beam_mat():
    m = bpy.data.materials.get("gear_beam") or bpy.data.materials.new("gear_beam")
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (0.2, 0.9, 0.8, 1)
    b.inputs["Emission Color"].default_value = (0.25, 0.95, 0.85, 1); b.inputs["Emission Strength"].default_value = 3.0
    b.inputs["Alpha"].default_value = 0.045; b.inputs["Roughness"].default_value = 0.3
    try: m.surface_render_method = 'BLENDED'
    except Exception: pass
    try: m.blend_method = 'BLEND'
    except Exception: pass
    return m

def add_beam(col, root, y0=0.232, z0=0.055, length=1.2):
    """Extraction beam: translucent cone widening to the target plus 3 ring pulses flowing into the emitter."""
    bm_ = beam_mat()
    beam = bpy.data.objects.new("rcl_beam", None); col.objects.link(beam); beam.parent = root; beam.location = (0, y0, z0)
    cyl(col, "rcl_beam_cone", 0.012, length, (0, length / 2, 0), bm_, axis='Y', seg=16, r2=0.14, parent=beam)
    pulses = []
    for k in range(3):
        p = bpy.data.objects.new(f"rcl_pulse{k}", None); col.objects.link(p); p.parent = root; p.location = (0, y0, z0)
        for j in range(8):
            a = j * math.pi / 4 + k * 0.2
            box(col, f"rcl_pulse{k}_ray{j}", (0.006, 0.12, 0.006), (0.1 * math.cos(a), 0, 0.1 * math.sin(a)), bm_, 0.0, parent=p)
        pulses.append(p)
    return beam, pulses, y0, length

def beam_anims(beam, pulses, y0, length):
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
    def act(obj, name, path, idx, keys):
        obj.animation_data_create(); obj.animation_data.action = bpy.data.actions.new(name)
        for f, v in keys:
            getattr(obj, path)[idx] = v; obj.keyframe_insert(path, index=idx, frame=f)
    # beam: widen out on start (1-6), steady (6-24), collapse on stop (24-30)
    for i in (0, 2):
        pass
    beam.animation_data_create(); beam.animation_data.action = bpy.data.actions.new("reclaimer_beam")
    for f, s in ((1, 0.001), (6, 1.0), (24, 1.0), (30, 0.001)):
        beam.scale = (s, s, s); beam.keyframe_insert("scale", frame=f)
    beam.scale = (1, 1, 1)
    for k, p in enumerate(pulses):
        p.animation_data_create(); p.animation_data.action = bpy.data.actions.new(f"reclaimer_pulse{k}")
        for f in range(1, 25):
            t = ((f - 1) / 24 + k / 3) % 1.0           # 0 = at target, 1 = at emitter
            y = (length - 0.05) * (1 - t); s = max(0.001, 0.14 + (0.0 if True else 0) - 0.12 * t) / 0.1
            wrap = (t < 1 / 24)
            p.location[1] = y0 + y; p.keyframe_insert("location", index=1, frame=f)
            sc_ = 0.001 if wrap else s
            p.scale = (sc_, 1.0 if sc_ > 0.002 else 0.001, sc_); p.keyframe_insert("scale", frame=f)
        p.location[1] = y0; p.scale = (1, 1, 1)

def fp_cam_view(sc, col, loc, tgt, lens=38, res=(960, 540)):
    cam = studio(sc, col, target=tgt, cam_loc=loc, lens=lens, res=res)
    cam.location = loc; cam.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return cam
