"""Landmark asset helpers (prefix lm_). Run in a HEADLESS Blender (blender -b --python script) so the shared
live Blender session is never touched. Z-up metres. glTF exporter maps to Y-up. Game +z = S = Blender -Y."""
import bpy, math, os, bmesh
from mathutils import Vector

ROOT = os.path.expanduser("~/Projects/regrowth-game/art")
for sub in ("src", "src/tex", "export", "previews"):
    os.makedirs(os.path.join(ROOT, sub), exist_ok=True)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE'
    return sc

def mats():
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
    return dict(
        concrete=mat("lm_concrete", (0.24, 0.215, 0.19), 0.95, 0.0),
        concrete_dark=mat("lm_concrete_dark", (0.12, 0.11, 0.10), 0.96, 0.0),
        steel=mat("lm_steel", (0.10, 0.11, 0.12), 0.5, 0.85),
        rust=mat("lm_rust", (0.30, 0.12, 0.05), 0.9, 0.35),
        hazard=mat("lm_hazard", (0.65, 0.45, 0.04), 0.6, 0.2),
        glass_dark=mat("lm_glass_dark", (0.02, 0.025, 0.03), 0.15, 0.0),
        lens=mat("lm_lens_amber", (1, 0.55, 0.12), 0.25, 0, (1, 0.5, 0.1), 14),
        door=mat("lm_door_steel", (0.17, 0.18, 0.17), 0.55, 0.7),
        light=mat("lm_light", (1, 0.7, 0.4), 0.3, 0, (1, 0.5, 0.2), 2.5),
        ground=mat("lm_preview_ground", (0.30, 0.24, 0.18), 0.97, 0.0),
    )

class Kit:
    def __init__(self, name):
        self.name = name
        self.sc = reset()
        self.M = mats()
        self.col = bpy.data.collections.new("lm_" + name)
        self.sc.collection.children.link(self.col)

    def _link(self, o):
        for c in list(o.users_collection): c.objects.unlink(o)
        self.col.objects.link(o)

    def box(self, n, size, loc, m, bevel=0.0, rot=(0, 0, 0)):
        bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
        o = bpy.context.active_object; o.name = n; o.scale = size
        bpy.ops.object.transform_apply(scale=True)
        if bevel:
            bv = o.modifiers.new("Bevel", "BEVEL"); bv.width = bevel; bv.segments = 1; bv.limit_method = 'ANGLE'
        o.data.materials.append(self.M[m]); self._link(o); return o

    def cyl(self, n, r1, r2, h, z0, m, verts=12, loc=(0, 0), rot=(0, 0, 0), smooth=False, cap=True):
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=h,
                                        location=(loc[0], loc[1], z0 + h / 2), rotation=rot, end_fill_type='NGON' if cap else 'NOTHING')
        o = bpy.context.active_object; o.name = n
        if smooth: bpy.ops.object.shade_smooth()
        o.data.materials.append(self.M[m]); self._link(o); return o

    def join(self, objs, name):
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs:
            for md in list(o.modifiers):
                bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=md.name)
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join(); j = bpy.context.active_object; j.name = name; return j

    def unwrap_bake_ao(self, obj, size=2048, samples=64, tag=None):
        bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = obj; obj.select_set(True)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.003); bpy.ops.object.mode_set(mode='OBJECT')
        img = bpy.data.images.new(f"lm_{tag or self.name}_ao", size, size, alpha=False); img.colorspace_settings.name = 'Non-Color'
        for m in obj.data.materials:
            n = m.node_tree.nodes.new("ShaderNodeTexImage"); n.image = img; n.name = "AO_BAKE"; m.node_tree.nodes.active = n
        sc = self.sc; sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.device = 'CPU'
        bpy.ops.object.bake(type='AO', margin=4)
        img.filepath_raw = os.path.join(ROOT, "src", "tex", f"lm_{tag or self.name}_ao.png"); img.file_format = 'PNG'; img.save()
        grp = bpy.data.node_groups.get("glTF Material Output")
        if grp is None:
            grp = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
            grp.interface.new_socket("Occlusion", in_out='INPUT', socket_type='NodeSocketFloat')
        for m in obj.data.materials:
            nt = m.node_tree; old = nt.nodes["AO_BAKE"]
            g = nt.nodes.new("ShaderNodeGroup"); g.name = "GLTF_OUT"; g.node_tree = grp
            sep = nt.nodes.new("ShaderNodeSeparateColor")
            nt.links.new(old.outputs["Color"], sep.inputs["Color"]); nt.links.new(sep.outputs["Red"], g.inputs["Occlusion"])
        sc.render.engine = 'BLENDER_EEVEE'

    def export(self, objs, fname):
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs: o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        p = os.path.join(ROOT, "export", fname)
        kw = dict(filepath=p, use_selection=True, export_format='GLB', export_apply=True)
        try:
            bpy.ops.export_scene.gltf(export_meshopt_compression_enable=True, **kw)
        except TypeError:   # the bpy module's exporter has no meshopt: run tools/pack_glb.mjs on the result
            bpy.ops.export_scene.gltf(**kw)
        return os.path.getsize(p)

    def stage(self, ground_r=60, sky=None, sky_str=0.9, sun=(1.0, 0.55, 0.28), sun_e=2.2,
              sun_dir=(math.radians(68), 0, math.radians(35)), figure=True, haze=0.0):
        sc = self.sc
        bpy.ops.mesh.primitive_circle_add(vertices=48, radius=ground_r, fill_type='NGON', location=(0, 0, -0.01))
        g = bpy.context.active_object; g.name = "preview_ground"; g.data.materials.append(self.M["ground"])
        for c in list(g.users_collection): c.objects.unlink(g)
        sc.collection.objects.link(g)
        if figure:
            bpy.ops.mesh.primitive_cylinder_add(radius=0.25, depth=1.75, location=(2.2, -9.0, 0.875))
            f = bpy.context.active_object; f.name = "preview_scale_1p75m"
            f.data.materials.append(self.M["steel"])
            for c in list(f.users_collection): c.objects.unlink(f)
            sc.collection.objects.link(f)
        w = bpy.data.worlds.new("W"); sc.world = w; w.use_nodes = True
        nt = w.node_tree; bg = nt.nodes["Background"]
        tc = nt.nodes.new("ShaderNodeTexCoord"); sp = nt.nodes.new("ShaderNodeSeparateXYZ")
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        nt.links.new(tc.outputs["Generated"], sp.inputs["Vector"]) if False else None
        nt.links.new(tc.outputs["Window"], sp.inputs["Vector"]) if False else None
        # elevation = world-space direction z via Geometry-free trick: use Generated is unusable, use ray direction
        ge = nt.nodes.new("ShaderNodeNewGeometry")
        nt.links.new(ge.outputs["Incoming"], sp.inputs["Vector"])
        mp = nt.nodes.new("ShaderNodeMapRange"); mp.inputs["From Min"].default_value = 0.0; mp.inputs["From Max"].default_value = -0.6
        nt.links.new(sp.outputs["Z"], mp.inputs["Value"]); nt.links.new(mp.outputs["Result"], ramp.inputs["Fac"])
        el = ramp.color_ramp.elements; el[0].position = 0.0; el[0].color = (0.62, 0.30, 0.12, 1)
        el[1].position = 1.0; el[1].color = (0.05, 0.05, 0.09, 1)
        mid = el.new(0.35); mid.color = (0.22, 0.12, 0.10, 1)
        nt.links.new(ramp.outputs["Color"], bg.inputs["Color"]); bg.inputs["Strength"].default_value = sky_str
        # world haze
        if haze > 0:
          vol = nt.nodes.new("ShaderNodeVolumePrincipled"); vol.inputs["Density"].default_value = haze
          vol.inputs["Color"].default_value = (0.7, 0.45, 0.28, 1)
          out = nt.nodes["World Output"]; nt.links.new(vol.outputs["Volume"], out.inputs["Volume"])
        s = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN")); s.rotation_euler = sun_dir
        s.data.color = sun; s.data.energy = sun_e; s.data.angle = math.radians(2); sc.collection.objects.link(s)
        sc.view_settings.view_transform = 'AgX'
        sc.render.resolution_x, sc.render.resolution_y = (640, 360) if os.environ.get('LM_FAST') else (1280, 720)
        sc.eevee.taa_render_samples = 24

    def shot(self, fname, cam_loc, target, lens=35):
        sc = self.sc
        cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam")); sc.collection.objects.link(cam); sc.camera = cam
        cam.location = cam_loc; cam.data.lens = lens; cam.data.clip_end = 500
        d = Vector(target) - Vector(cam_loc)
        cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(ROOT, "previews", fname)
        bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(cam)

    def save(self):
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "src", f"lm_{self.name}.blend"))


# ---------- v2 helpers: smooth lathe / rounded forms / vertex-colour grime ----------
import bmesh as _bm, random as _rnd
from mathutils import noise as _noise

def lathe(k, name, prof, mat, seg=32, loc=(0, 0, 0), sharp_deg=38, scale=(1, 1, 1), angle=math.tau):
    """Revolve [(r, z), ...] about Z. Smooth-shaded, hard edges only above sharp_deg."""
    bm = _bm.new()
    vs = [bm.verts.new((r, 0, z)) for r, z in prof]
    es = [bm.edges.new((vs[i], vs[i + 1])) for i in range(len(vs) - 1)]
    _bm.ops.spin(bm, geom=vs + es, cent=(0, 0, 0), axis=(0, 0, 1), angle=angle, steps=max(2, int(seg * angle / math.tau)), use_merge=True)
    _bm.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    _bm.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces: f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(sharp_deg): e.smooth = False
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); o.location = loc; o.scale = scale
    me.materials.append(k.M[mat]); k.col.objects.link(o); return o

def pill(k, name, size, loc, mat, r=0.12, rot=(0, 0, 0), subs=1):
    """Rounded block: bevel + weighted normals (smooth silhouette, flat faces stay flat, low poly)."""
    o = k.box(name, size, loc, mat, 0.0, rot)
    tiny = min(size) < 0.14
    bv = o.modifiers.new("Bevel", "BEVEL"); bv.width = min(r, min(size) * 0.45); bv.segments = 1 if tiny else 2; bv.limit_method = 'NONE'
    for p in o.data.polygons: p.use_smooth = True
    wn = o.modifiers.new("WN", "WEIGHTED_NORMAL"); wn.keep_sharp = True
    return o

def ico(k, name, rad, loc, mat, scale=(1, 1, 1), subdiv=2, rough=0.0, seed=1, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=rad, location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name; o.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    if rough:
        for v in o.data.vertices:
            n = _noise.noise(v.co * 1.7 + Vector((seed * 5.1, 0, 0)))
            v.co += v.co.normalized() * n * rough
    for p in o.data.polygons: p.use_smooth = True
    o.data.materials.append(k.M[mat]); k._link(o); return o

def extrude_profile(k, name, pts2d, thick, mat, loc, rot=(0, 0, 0), r=0.18):
    """pts2d are (x, z); extruded along local Y (centered). Bevelled + subsurf'd => soft."""
    bm = _bm.new()
    vs = [bm.verts.new((x, -thick / 2, z)) for x, z in pts2d]
    f = bm.faces.new(vs)
    ex = _bm.ops.extrude_face_region(bm, geom=[f])
    nv = [e for e in ex["geom"] if isinstance(e, _bm.types.BMVert)]
    _bm.ops.translate(bm, verts=nv, vec=(0, thick, 0))
    _bm.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); o.location = loc; o.rotation_euler = rot
    me.materials.append(k.M[mat]); k.col.objects.link(o)
    bv = o.modifiers.new("Bevel", "BEVEL"); bv.width = r; bv.segments = 3; bv.limit_method = 'ANGLE'; bv.angle_limit = math.radians(30)
    sd = o.modifiers.new("Sub", "SUBSURF"); sd.levels = 1; sd.render_levels = 1
    for p in me.polygons: p.use_smooth = True
    return o

def grime_vcol(obj, ground=4.5, seed=3):
    """Bake height grime + noise tint into a vertex colour (multiplied with base colour in the material)."""
    me = obj.data
    ca = me.color_attributes.new("Col", 'BYTE_COLOR', 'CORNER')
    for li, loop in enumerate(me.loops):
        co = me.vertices[loop.vertex_index].co
        g = math.exp(-max(co.z, 0) / ground)
        n = _noise.fractal(co * 0.45 + Vector((seed, seed, 0)), 0.6, 2.0, 3)
        n2 = _noise.noise(co * Vector((3.0, 3.0, 0.4)) + Vector((9, seed, 0)))
        v = 0.9 + 0.3 * n + 0.08 * n2
        tint = (1 - 0.55 * g, 1 - 0.6 * g, 1 - 0.65 * g)
        c = [max(0, min(1, v * t)) for t in tint]
        ca.data[li].color = (c[0], c[1], c[2], 1)

def use_vcol(k, names):
    for key in names:
        m = k.M[key]; nt = m.node_tree; b = nt.nodes["Principled BSDF"]
        vc = nt.nodes.new("ShaderNodeVertexColor"); vc.layer_name = "Col"
        mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
        mix.inputs["Factor"].default_value = 1.0
        mix.inputs["A"].default_value = b.inputs["Base Color"].default_value
        nt.links.new(vc.outputs["Color"], mix.inputs["B"]); nt.links.new(mix.outputs["Result"], b.inputs["Base Color"])


def make_mat(name, color, rough, metal, emit=None, strength=0, alpha=1.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
        try: m.surface_render_method = 'BLENDED'
        except Exception: pass
    return m


# ---------- v3: procedural aging baked to texture atlas (colour / ORM / normal) ----------
import numpy as _np

def tube(k, name, pts, r, mat, sides=6, taper=1.0):
    pts = [Vector(p) for p in pts]
    bm = _bm.new(); rings = []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        up = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
        a = t.cross(up).normalized(); b = t.cross(a).normalized()
        rr = r * (1 + (taper - 1) * i / max(1, len(pts) - 1))
        rings.append([bm.verts.new(p + (a * math.cos(2 * math.pi * j / sides) + b * math.sin(2 * math.pi * j / sides)) * rr) for j in range(sides)])
    for i in range(len(rings) - 1):
        for j in range(sides):
            bm.faces.new((rings[i][j], rings[i][(j + 1) % sides], rings[i + 1][(j + 1) % sides], rings[i + 1][j]))
    for f in bm.faces: f.smooth = True
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); me.materials.append(k.M[mat]); k.col.objects.link(o); return o

def _aged_graph(m, color, rough, metal, mode, seed=0, style=None):
    nt = m.node_tree; n = nt.nodes; L = nt.links
    for x in list(n): n.remove(x)
    out = n.new("ShaderNodeOutputMaterial"); bsdf = n.new("ShaderNodeBsdfPrincipled")
    tc = n.new("ShaderNodeTexCoord")
    def noise(scale, detail, scl=(1, 1, 1), off=0.0, rough_=0.55):
        mp = n.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = scl; mp.inputs["Location"].default_value = (seed * 3.7 + off, seed * 1.3, 0)
        L.new(tc.outputs["Object"], mp.inputs["Vector"])
        nz = n.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = scale; nz.inputs["Detail"].default_value = detail
        nz.inputs["Roughness"].default_value = rough_; L.new(mp.outputs["Vector"], nz.inputs["Vector"]); return nz.outputs["Fac"]
    def ramp(src, a, b):
        r = n.new("ShaderNodeMapRange"); r.inputs["From Min"].default_value = a; r.inputs["From Max"].default_value = b
        r.clamp = True; L.new(src, r.inputs["Value"]); return r.outputs["Result"]
    def math_(op, a, b=None, bv=0.0):
        mm = n.new("ShaderNodeMath"); mm.operation = op; mm.use_clamp = False
        if isinstance(a, (int, float)): mm.inputs[0].default_value = a
        else: L.new(a, mm.inputs[0])
        if b is None: mm.inputs[1].default_value = bv
        elif isinstance(b, (int, float)): mm.inputs[1].default_value = b
        else: L.new(b, mm.inputs[1])
        return mm.outputs["Value"]
    def mix(fac, a, b):
        mx = n.new("ShaderNodeMix"); mx.data_type = 'RGBA'
        if isinstance(fac, (int, float)): mx.inputs["Factor"].default_value = fac
        else: L.new(fac, mx.inputs["Factor"])
        if isinstance(a, tuple): mx.inputs["A"].default_value = (*a, 1)
        else: L.new(a, mx.inputs["A"])
        if isinstance(b, tuple): mx.inputs["B"].default_value = (*b, 1)
        else: L.new(b, mx.inputs["B"])
        return mx.outputs["Result"]
    dirt_n = ramp(noise(1.8, 10), 0.38, 0.78)
    ao = n.new("ShaderNodeAmbientOcclusion"); ao.inputs["Distance"].default_value = 0.45; ao.samples = 8
    cav = math_('SUBTRACT', 1.0, ao.outputs["AO"])
    cav = math_('MULTIPLY', cav, 1.3)
    dirt = math_('MAXIMUM', dirt_n, cav)
    dirt = math_('MINIMUM', dirt, 1.0)
    streak = ramp(noise(1.0, 5, (9, 9, 0.35), 5.0), 0.52, 0.78)
    rust = ramp(noise(4.0, 7, (1, 1, 1), 11.0), 0.58, 0.72)
    bev = n.new("ShaderNodeBevel"); bev.inputs["Radius"].default_value = 0.03; bev.samples = 4
    gn = n.new("ShaderNodeNewGeometry")
    vd = n.new("ShaderNodeVectorMath"); vd.operation = 'DOT_PRODUCT'
    L.new(bev.outputs["Normal"], vd.inputs[0]); L.new(gn.outputs["Normal"], vd.inputs[1])
    edge = math_('SUBTRACT', 1.0, vd.outputs["Value"]); edge = math_('MULTIPLY', edge, 9.0)
    edge = math_('MINIMUM', edge, 1.0)
    kd, kr, ks = (0.38, 0.12, 0.16) if style == 'clean' else (0.85, 0.8, 0.45)
    if style in ('drowned', 'drowned_in'):
        kd, kr, ks = (0.48, 0.34, 0.42)
    if style in ('frost', 'frost_in'):
        kd, kr, ks = (0.55, 0.38, 0.30)
    c1 = mix(math_('MULTIPLY', dirt, kd), tuple(color), (0.05, 0.04, 0.032))
    c2 = mix(math_('MULTIPLY', rust, kr), c1, (0.30, 0.12, 0.045))
    c3 = mix(math_('MULTIPLY', streak, ks), c2, (0.025, 0.02, 0.016))
    c4 = mix(math_('MULTIPLY', edge, 0.55), c3, (0.40, 0.38, 0.35))
    r = math_('ADD', rough, None, 0.0) if False else None
    rf = math_('ADD', math_('MULTIPLY', dirt, 0.3), rough)
    rf = math_('ADD', rf, math_('MULTIPLY', rust, 0.4))
    rf = math_('SUBTRACT', rf, math_('MULTIPLY', edge, 0.3))
    rf = math_('MAXIMUM', math_('MINIMUM', rf, 1.0), 0.2)
    if style == 'ice':
        vor = n.new("ShaderNodeTexVoronoi"); vor.feature = 'DISTANCE_TO_EDGE'; vor.inputs["Scale"].default_value = 1.7
        L.new(tc.outputs["Object"], vor.inputs["Vector"])
        crack = math_('SUBTRACT', 1.0, ramp(vor.outputs["Distance"], 0.0, 0.07))
        vor2 = n.new("ShaderNodeTexVoronoi"); vor2.feature = 'DISTANCE_TO_EDGE'; vor2.inputs["Scale"].default_value = 5.5
        L.new(tc.outputs["Object"], vor2.inputs["Vector"])
        crack2 = math_('MULTIPLY', math_('SUBTRACT', 1.0, ramp(vor2.outputs["Distance"], 0.0, 0.05)), 0.5)
        cr = math_('MAXIMUM', crack, crack2)
        depth = ramp(noise(0.9, 6, (1, 1, 0.6), 3.0), 0.3, 0.75)
        base_i = mix(depth, (0.18, 0.42, 0.70), (0.72, 0.88, 0.97))
        sep_n = n.new("ShaderNodeSeparateXYZ"); L.new(gn.outputs["Normal"], sep_n.inputs["Vector"])
        top = ramp(sep_n.outputs["Z"], 0.45, 0.92)
        top = math_('MULTIPLY', top, ramp(noise(2.5, 5, (1, 1, 1), 8.0), 0.35, 0.65))
        ci = mix(math_('MULTIPLY', cr, 0.8), base_i, (0.93, 0.97, 1.0))
        ci = mix(top, ci, (0.90, 0.94, 0.97))
        ci = mix(math_('MULTIPLY', cav, 0.35), ci, (0.20, 0.18, 0.16))
        c4 = ci
        rf = math_('ADD', math_('MULTIPLY', cr, 0.35), 0.18)
        rf = math_('ADD', rf, math_('MULTIPLY', top, 0.5))
    if style in ('wood', 'char'):
        vv = n.new("ShaderNodeTexVoronoi"); vv.feature = 'DISTANCE_TO_EDGE'
        vv.inputs["Scale"].default_value = 14.0 if style == 'char' else 5.0
        mpv = n.new("ShaderNodeMapping"); mpv.inputs["Scale"].default_value = (1, 1, 0.25) if style == 'wood' else (1, 1, 1)
        L.new(tc.outputs["Object"], mpv.inputs["Vector"]); L.new(mpv.outputs["Vector"], vv.inputs["Vector"])
        crk = math_('SUBTRACT', 1.0, ramp(vv.outputs["Distance"], 0.0, 0.06 if style == 'char' else 0.045))
        grain = ramp(noise(7.0, 8, (1, 1, 0.12), 2.0, 0.6), 0.25, 0.75)
        if style == 'wood':
            cw = mix(grain, (0.30, 0.26, 0.21), (0.66, 0.62, 0.55))
            cw = mix(math_('MULTIPLY', ramp(noise(2.2, 5, (1, 1, 0.4), 9.0), 0.45, 0.8), 0.45), cw, (0.20, 0.19, 0.17))
            cw = mix(math_('MULTIPLY', crk, 0.9), cw, (0.09, 0.07, 0.055))
            cw = mix(math_('MULTIPLY', edge, 0.35), cw, (0.82, 0.78, 0.70))
            cw = mix(math_('MULTIPLY', cav, 0.4), cw, (0.12, 0.10, 0.09))
            c4 = cw; rf = math_('ADD', math_('MULTIPLY', crk, 0.1), 0.80)
        else:
            cw = mix(grain, (0.025, 0.024, 0.022), (0.11, 0.10, 0.095))
            cw = mix(math_('MULTIPLY', crk, 0.9), cw, (0.004, 0.004, 0.004))
            cw = mix(math_('MULTIPLY', edge, 0.30), cw, (0.34, 0.33, 0.31))
            cw = mix(ramp(noise(3.0, 4, (1, 1, 0.5), 14.0), 0.62, 0.8), cw, (0.28, 0.27, 0.26))
            c4 = cw; rf = math_('ADD', math_('MULTIPLY', crk, 0.2), 0.55)
    if style in ('frost', 'frost_in'):
        # Frost Spine: rime creeping up from the ground, caught in crevices and in patches on the walls
        sp = n.new("ShaderNodeSeparateXYZ"); L.new(tc.outputs["Object"], sp.inputs["Vector"])
        grain = ramp(noise(9.0, 9, (1, 1, 1), 31.0, 0.7), 0.42, 0.66)
        patch = ramp(noise(0.75, 6, (1, 1, 0.8), 17.0), 0.55, 0.72)
        low = math_('MULTIPLY', ramp(sp.outputs["Z"], 1.5, 0.1), ramp(noise(2.4, 6, (1, 1, 1), 23.0), 0.3, 0.68))
        if style == 'frost_in':
            rime = math_('MAXIMUM', math_('MULTIPLY', patch, 0.5), math_('MULTIPLY', low, 0.35))
        else:
            rime = math_('MAXIMUM', math_('MULTIPLY', patch, 0.55), low)
        rime = math_('MINIMUM', math_('ADD', rime, math_('MULTIPLY', cav, 0.25)), 1.0)
        rime = math_('MULTIPLY', rime, math_('ADD', math_('MULTIPLY', grain, 0.75), 0.25))
        c4 = mix(rime, c4, (0.62, 0.70, 0.80))
        rf = math_('ADD', math_('MULTIPLY', rf, math_('SUBTRACT', 1.0, rime)), math_('MULTIPLY', rime, 0.45))
    if style in ('drowned', 'drowned_in'):
        c4, rf = _drowned_graph(m, n, L, tc, gn, c4, rf, noise, ramp, math_, mix)
    if style == 'gloss':
        c4 = mix(math_('MULTIPLY', cav, 0.3), tuple(color), (0.015, 0.015, 0.018))
        c4 = mix(math_('MULTIPLY', edge, 0.12), c4, (0.9, 0.9, 0.9))
        rf = math_('ADD', math_('MULTIPLY', cav, 0.12), rough)
    if mode == 'color':
        L.new(c4, bsdf.inputs["Base Color"]); bsdf.inputs["Metallic"].default_value = 0.0; bsdf.inputs["Roughness"].default_value = 1.0
        L.new(bsdf.outputs[0], out.inputs["Surface"])
    elif mode == 'rough':
        bsdf.inputs["Base Color"].default_value = (0.5, 0.5, 0.5, 1); L.new(rf, bsdf.inputs["Roughness"])
        L.new(bsdf.outputs[0], out.inputs["Surface"])
    elif mode == 'metal':
        em = n.new("ShaderNodeEmission"); em.inputs["Color"].default_value = (metal, metal, metal, 1); L.new(em.outputs[0], out.inputs["Surface"])
    elif mode == 'normal':
        bump = n.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = (0.02 if style == "gloss" else 0.35); bump.inputs["Distance"].default_value = 0.02
        fine = noise(45.0, 6, (1, 1, 1), 20.0, 0.6); L.new(fine, bump.inputs["Height"])
        L.new(bump.outputs["Normal"], bsdf.inputs["Normal"]); L.new(bsdf.outputs[0], out.inputs["Surface"])
    return n

# The Drowned City's old high water, in the model's own metres (dc_common.py sets it per building). Everything
# below it carries algae, silt and barnacles; a pale crust marks the line itself.
ALGAE_Z = -1e9


def _drowned_graph(m, n, L, tc, gn, c4, rf, noise, ramp, math_, mix):
    sp = n.new("ShaderNodeSeparateXYZ"); L.new(tc.outputs["Object"], sp.inputs["Vector"])
    nz = n.new("ShaderNodeSeparateXYZ"); L.new(gn.outputs["Normal"], nz.inputs["Vector"])
    x, y, z = sp.outputs["X"], sp.outputs["Y"], sp.outputs["Z"]
    if m.name.startswith(("dc_brick", "dc_tile", "dc_slate")):
        # coursed brick, glazed tile or slate, laid along whichever way the wall runs
        cb = n.new("ShaderNodeCombineXYZ")
        L.new(math_('ADD', x, y), cb.inputs["X"])
        if m.name.startswith("dc_slate"):
            L.new(math_('ADD', z, math_('MULTIPLY', y, 0.6)), cb.inputs["Y"])
        else:
            L.new(z, cb.inputs["Y"])
        bt = n.new("ShaderNodeTexBrick")
        tile = m.name.startswith("dc_tile")
        bt.inputs["Scale"].default_value = 1.0
        bt.inputs["Brick Width"].default_value = 0.3 if tile else 0.46
        bt.inputs["Row Height"].default_value = 0.3 if tile else 0.17
        bt.offset = 0.0 if tile else 0.5
        bt.inputs["Mortar Size"].default_value = 0.012 if tile else 0.016
        bt.inputs["Color1"].default_value = (1, 1, 1, 1)
        bt.inputs["Color2"].default_value = (0.62, 0.62, 0.62, 1)
        bt.inputs["Mortar"].default_value = (0, 0, 0, 1)
        L.new(cb.outputs["Vector"], bt.inputs["Vector"])
        vary = n.new("ShaderNodeSeparateColor"); L.new(bt.outputs["Color"], vary.inputs["Color"])
        wall = ramp(nz.outputs["Z"], 0.9, 0.5) if not m.name.startswith("dc_slate") else 1.0
        dark = math_('MULTIPLY', math_('SUBTRACT', 1.0, vary.outputs["Red"]), 0.45)
        c4 = mix(math_('MULTIPLY', dark, wall), c4, (0.04, 0.03, 0.025))
        c4 = mix(math_('MULTIPLY', math_('MULTIPLY', bt.outputs["Fac"], 0.75), wall), c4,
                 (0.55, 0.53, 0.48) if tile else (0.30, 0.27, 0.22))
    wob = math_('MULTIPLY', math_('SUBTRACT', noise(1.3, 4, (1, 1, 0.2), 41.0), 0.5), 0.55)
    zz = math_('ADD', z, wob)
    under = ramp(zz, ALGAE_Z + 0.12, ALGAE_Z - 0.18)
    patch = ramp(noise(0.9, 8, (1, 1, 0.55), 47.0, 0.65), 0.36, 0.62)
    weed = mix(ramp(noise(3.1, 6, (1, 1, 1), 53.0), 0.4, 0.62), (0.030, 0.060, 0.018), (0.075, 0.060, 0.028))
    c4 = mix(math_('MULTIPLY', under, math_('ADD', math_('MULTIPLY', patch, 0.62), 0.16)), c4, weed)
    # silt settled on the flats below the line
    flat = math_('MULTIPLY', under, ramp(nz.outputs["Z"], 0.6, 0.95))
    c4 = mix(math_('MULTIPLY', flat, ramp(noise(0.6, 7, (1, 1, 1), 59.0), 0.3, 0.7)), c4, (0.14, 0.115, 0.08))
    # barnacles just under it, and the salt crust on the line
    near = math_('MULTIPLY', under, ramp(zz, ALGAE_Z - 2.2, ALGAE_Z - 0.3))
    barn = ramp(noise(17.0, 3, (1, 1, 1), 61.0, 0.5), 0.62, 0.70)
    c4 = mix(math_('MULTIPLY', math_('MULTIPLY', barn, near), 0.8), c4, (0.42, 0.40, 0.33))
    band = math_('MULTIPLY', ramp(zz, ALGAE_Z - 0.04, ALGAE_Z + 0.03), ramp(zz, ALGAE_Z + 0.34, ALGAE_Z + 0.12))
    c4 = mix(math_('MULTIPLY', band, ramp(noise(5.0, 6, (1, 1, 2), 67.0), 0.3, 0.6)), c4, (0.46, 0.43, 0.34))
    rf = math_('ADD', math_('MULTIPLY', rf, math_('SUBTRACT', 1.0, math_('MULTIPLY', under, 0.6))),
               math_('MULTIPLY', under, 0.33))
    return c4, rf


def aged_bake(k, obj, tag, size=2048, samples=40, style=None):
    sc = k.sc
    bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = obj; obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.002); bpy.ops.object.mode_set(mode='OBJECT')
    mats = list(obj.data.materials)
    info = []
    for m in mats:
        if "lm_info" in m:
            li = list(m["lm_info"]); info.append(((li[0], li[1], li[2]), li[3], li[4])); continue    # shared materials keep their original look across bakes
        b = m.node_tree.nodes["Principled BSDF"]
        tup = (tuple(b.inputs["Base Color"].default_value[:3]), b.inputs["Roughness"].default_value, b.inputs["Metallic"].default_value)
        m["lm_info"] = [tup[0][0], tup[0][1], tup[0][2], tup[1], tup[2]]
        info.append(tup)
    def mkimg(nm, cs):
        im = bpy.data.images.new(f"lm_{tag}_{nm}", size, size, alpha=False); im.colorspace_settings.name = cs; return im
    sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.device = 'CPU'
    imgs = {}
    for mode, bt, cs in (('color', 'DIFFUSE', 'sRGB'), ('rough', 'ROUGHNESS', 'Non-Color'), ('metal', 'EMIT', 'Non-Color'), ('normal', 'NORMAL', 'Non-Color')):
        im = mkimg(mode, cs); imgs[mode] = im
        for idx, m in enumerate(mats):
            col, ro, me_ = info[idx]; col = tuple(col)
            nodes = _aged_graph(m, col, ro, me_, mode, seed=idx, style=style)
            ti = nodes.new("ShaderNodeTexImage"); ti.image = im; nodes.active = ti
        kw = dict(type=bt, margin=4)
        if bt == 'DIFFUSE': kw["pass_filter"] = {'COLOR'}
        if bt == 'NORMAL': kw["normal_space"] = 'TANGENT'
        bpy.ops.object.bake(**kw)
        im.pack() if False else None
    im = mkimg("ao", 'Non-Color'); imgs['ao'] = im
    for m in mats:
        ti = m.node_tree.nodes.new("ShaderNodeTexImage"); ti.image = im; m.node_tree.nodes.active = ti
    bpy.ops.object.bake(type='AO', margin=4)
    def arr(i): return _np.array(i.pixels[:], dtype=_np.float32).reshape(size, size, 4)
    ao, ro_, me_ = arr(imgs['ao']), arr(imgs['rough']), arr(imgs['metal'])
    orm = _np.dstack([ao[..., 0], ro_[..., 0], me_[..., 0], _np.ones((size, size), _np.float32)])
    oi = mkimg("orm", 'Non-Color'); oi.pixels.foreach_set(orm.ravel())
    d = os.path.join(ROOT, "src", "tex")
    for nm, im in (("color", imgs['color']), ("orm", oi), ("normal", imgs['normal'])):
        im.filepath_raw = os.path.join(d, f"lm_{tag}_{nm}.png"); im.file_format = 'PNG'; im.save()
    # final single material for export
    fm = bpy.data.materials.new(f"lm_{tag}_aged"); fm.use_nodes = True; nt = fm.node_tree
    b = nt.nodes["Principled BSDF"]
    tcol = nt.nodes.new("ShaderNodeTexImage"); tcol.image = imgs['color']
    torm = nt.nodes.new("ShaderNodeTexImage"); torm.image = oi
    tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = imgs['normal']
    nm_ = nt.nodes.new("ShaderNodeNormalMap")
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(tcol.outputs["Color"], b.inputs["Base Color"])
    nt.links.new(torm.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], b.inputs["Roughness"]); nt.links.new(sep.outputs["Blue"], b.inputs["Metallic"])
    nt.links.new(tn.outputs["Color"], nm_.inputs["Color"]); nt.links.new(nm_.outputs["Normal"], b.inputs["Normal"])
    grp = bpy.data.node_groups.get("glTF Material Output")
    if grp is None:
        grp = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        grp.interface.new_socket("Occlusion", in_out='INPUT', socket_type='NodeSocketFloat')
    g = nt.nodes.new("ShaderNodeGroup"); g.node_tree = grp; g.name = "GLTF_OUT"
    nt.links.new(sep.outputs["Red"], g.inputs["Occlusion"])
    obj.data.materials.clear(); obj.data.materials.append(fm)
    for p in obj.data.polygons: p.material_index = 0
    sc.render.engine = 'BLENDER_EEVEE'
    return fm
