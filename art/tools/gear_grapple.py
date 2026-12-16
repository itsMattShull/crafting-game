
def build_grapple(sc, col, root):
    M = mats()
    B = lambda *a, **k: box(col, *a, parent=root, **k)
    C = lambda *a, **k: cyl(col, *a, parent=root, **k)
    B("grp_body", (0.085, 0.17, 0.07), (0, 0.0, 0.045), M['shell'], 0.012)
    B("grp_chassis", (0.065, 0.16, 0.03), (0, 0.0, 0.012), M['dark'], 0.006)
    B("grp_cowl", (0.05, 0.1, 0.022), (0, -0.02, 0.088), M['shell2'], 0.008)
    B("grp_spine", (0.02, 0.09, 0.006), (0, -0.02, 0.101), M['accent'], 0.002)
    B("grp_grip", (0.042, 0.05, 0.12), (0, -0.05, -0.04), M['rubber'], 0.01, rot=(16, 0, 0))
    B("grp_grip_band", (0.046, 0.054, 0.012), (0, -0.054, -0.025), M['accent'], 0.002, rot=(16, 0, 0))
    B("grp_guard_front", (0.012, 0.014, 0.065), (0, 0.04, -0.028), M['dark'], 0.003)
    B("grp_guard_bottom", (0.012, 0.1, 0.012), (0, -0.0, -0.06), M['dark'], 0.003)
    B("grp_trigger", (0.012, 0.014, 0.04), (0, 0.004, -0.028), M['accent'], 0.003, rot=(-10, 0, 0))
    # launch tube and muzzle
    C("grp_tube", 0.034, 0.14, (0, 0.145, 0.05), M['dark'], axis='Y', seg=16, bevel=0.002)
    for k, y in enumerate((0.1, 0.16)):
        C(f"grp_tube_band{k}", 0.038, 0.01, (0, y, 0.05), M['shell2'], axis='Y', seg=16, bevel=0.001)
    C("grp_muzzle", 0.042, 0.02, (0, 0.225, 0.05), M['accent'], axis='Y', seg=16, bevel=0.002)
    C("grp_muzzle_in", 0.03, 0.004, (0, 0.236, 0.05), M['rubber'], axis='Y', seg=16)
    # reel drum on the left side with spokes
    reel = bpy.data.objects.new("grp_reel", None); col.objects.link(reel); reel.parent = root; reel.location = (-0.072, -0.01, 0.05)
    cyl(col, "grp_reel_drum", 0.034, 0.05, (0, 0, 0), M['shell2'], axis='X', seg=16, bevel=0.002, parent=reel)
    cyl(col, "grp_reel_hub", 0.012, 0.062, (0, 0, 0), M['accent'], axis='X', seg=8, parent=reel)
    for k in range(4):
        box(col, f"grp_reel_spoke{k}", (0.058, 0.006, 0.058), (0, 0, 0), M['dark'], 0.0, rot=(k * 45, 0, 0), parent=reel)
    cyl(col, "grp_reel_flange_o", 0.038, 0.008, (-0.028, 0, 0), M['dark'], axis='X', seg=16, bevel=0.001, parent=reel)
    cyl(col, "grp_reel_flange_i", 0.038, 0.008, (0.028, 0, 0), M['dark'], axis='X', seg=16, bevel=0.001, parent=reel)
    # right side: tension gauge and battery
    B("grp_gauge", (0.006, 0.05, 0.03), (0.046, 0.0, 0.07), M['dark'], 0.002)
    B("grp_gauge_glow", (0.004, 0.036, 0.008), (0.0495, 0.0, 0.07), M['glow'], 0.0)
    B("grp_pack", (0.06, 0.06, 0.05), (0, -0.095, 0.045), M['dark'], 0.008)
    for s in (-1, 1):
        B(f"grp_lamp{s}", (0.006, 0.03, 0.012), (s * 0.045, 0.07, 0.075), M['warm'], 0.0)
    # hook head seated in the muzzle (animated) and the line (scaled along +Y)
    hook = bpy.data.objects.new("grp_hook", None); col.objects.link(hook); hook.parent = root; hook.location = (0, 0.215, 0.05)
    cyl(col, "grp_hook_shaft", 0.012, 0.05, (0, 0.0, 0), M['dark'], axis='Y', seg=8, parent=hook)
    cyl(col, "grp_hook_tip", 0.012, 0.03, (0, 0.04, 0), M['shell2'], axis='Y', seg=8, r2=0.002, parent=hook)
    for k in range(3):
        a = k * 120
        box(col, f"grp_hook_prong{k}", (0.006, 0.04, 0.012), (0.018 * math.sin(math.radians(a)), -0.012, 0.018 * math.cos(math.radians(a))),
            M['accent'], 0.001, rot=(0, a, 0), parent=hook).rotation_euler = (math.radians(25) * math.cos(math.radians(a)), math.radians(a), 0) if False else (0, math.radians(a), 0)
    line = bpy.data.objects.new("grp_line", None); col.objects.link(line); line.parent = root; line.location = (0, 0.215, 0.05)
    cyl(col, "grp_line_mesh", 0.0035, 1.0, (0, 0.5, 0), M['rubber'], axis='Y', seg=5, parent=line)
    line.scale = (1, 0.001, 1)

def animate_grapple(sc, col):
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'BEZIER'
    hook, line, reel = col.objects["grp_hook"], col.objects["grp_line"], col.objects["grp_reel"]
    def act(obj, name, path, idx, keys):
        obj.animation_data_create(); obj.animation_data.action = bpy.data.actions.new(name)
        for f, v in keys:
            getattr(obj, path)[idx] = v; obj.keyframe_insert(path, index=idx, frame=f)
    y0 = 0.215
    act(hook, "grapple_hook", "location", 1, [(1, y0), (8, y0 + 0.7), (24, y0 + 0.7), (40, y0)])
    act(line, "grapple_line", "scale", 1, [(1, 0.001), (8, 0.7), (24, 0.7), (40, 0.001)])
    act(reel, "grapple_reel", "rotation_euler", 0, [(1, 0), (8, math.radians(-540)), (24, math.radians(-540)), (40, 0)])
    hook.location[1] = y0; line.scale[1] = 0.001; reel.rotation_euler[0] = 0
