"""Exploration-cache kit (Dust Basin). Shared builder for cache_*.py. Run HEADLESS: blender -b --factory-startup --python cache_xxx.py
Blender Z-up metres, FRONT of every cache faces Blender -Y (= glTF +Z). glTF exporter maps to Y-up. Origin = ground contact, centred.

Pieces: every animated/switchable part is its own glTF node (children of the root empty `cache_<id>`), origin at its hinge/pivot.
All baked pieces share ONE small atlas (colour / ORM / normal, JPEG in the glb). Emissive pieces keep their own flat material.
Clips are NLA tracks, one glTF animation each: `open` (+ `dig`), plus 1-frame `pose_closed` / `pose_open` (/ `pose_dug`).
"""
import sys, os, math, random, json, subprocess
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
from mathutils import Vector, Matrix, noise as _noise
import lm_common as LC
from lm_common import Kit, pill, lathe, tube, ico, extrude_profile, make_mat, ROOT

EXPORT = os.path.join(ROOT, "export")
PREV = os.path.join(ROOT, "previews", "caches")
os.makedirs(PREV, exist_ok=True)
FAST = bool(os.environ.get("CACHE_FAST"))
FPS = 24

# ------------------------------------------------------------------------------------------------
# materials: base colour / rough / metal + a bake style (see _cgraph and lm_common._aged_graph)
# ------------------------------------------------------------------------------------------------
CUSTOM = ("paint", "coldpaint", "canvas", "canvas_dark", "sand", "foam", "brass", "timber")
BUILTIN = ("clean", "ice", "wood", "gloss")
PALETTE = {
    # key: (colour, rough, metal, style)   None = full rust/dirt/streak ageing
    "steel_rust": ((0.15, 0.135, 0.12), 0.62, 0.85, None),
    "steel_worn": ((0.17, 0.18, 0.18), 0.5, 0.85, "clean"),
    "charcoal": ((0.045, 0.05, 0.055), 0.5, 0.75, "clean"),
    "ochre": ((0.30, 0.175, 0.045), 0.62, 0.3, "paint"),
    "bone": ((0.40, 0.36, 0.28), 0.7, 0.15, "paint"),
    "cold": ((0.50, 0.54, 0.54), 0.6, 0.1, "coldpaint"),
    "slate": ((0.12, 0.165, 0.155), 0.55, 0.35, "paint"),
    "wood": ((0.45, 0.40, 0.33), 0.9, 0.0, "timber"),
    "canvas": ((0.60, 0.55, 0.44), 0.95, 0.0, "canvas"),
    "rope": ((0.34, 0.26, 0.17), 0.95, 0.0, "canvas"),
    "rubber": ((0.02, 0.02, 0.022), 0.85, 0.0, "gloss"),
    "sand": ((0.50, 0.37, 0.22), 0.98, 0.0, "sand"),
    "foam": ((0.74, 0.72, 0.64), 0.92, 0.0, "foam"),
    "frost": ((0.8, 0.9, 0.95), 0.4, 0.0, "ice"),
    "brass": ((0.50, 0.34, 0.10), 0.42, 0.9, "brass"),
    "paper": ((0.74, 0.70, 0.58), 0.95, 0.0, "canvas"),
    "ink": ((0.03, 0.03, 0.03), 0.9, 0.0, "gloss"),
    # annex palette (matches lm_annex.py)
    "vpanel": ((0.20, 0.22, 0.23), 0.55, 0.45, "paint"),
    "vpanel2": ((0.34, 0.35, 0.33), 0.6, 0.3, "paint"),
    "vdark": ((0.04, 0.045, 0.05), 0.45, 0.8, "clean"),
    "vsteel": ((0.12, 0.13, 0.14), 0.5, 0.85, "clean"),
    "vhazard": ((0.65, 0.45, 0.04), 0.6, 0.2, "paint"),
}
# emissive: (colour, strength)
EMIT = {
    "lamp_amber": ((1, 0.4, 0.08), (1, 0.33, 0.05), 1.8),
    "lamp_green": ((0.2, 1, 0.4), (0.15, 1, 0.3), 3.0),
    "lamp_red": ((1, 0.1, 0.05), (1, 0.06, 0.03), 4.0),
}

def add_materials(k, extra=()):
    for key, (c, r, m, st) in PALETTE.items():
        mt = make_mat("cm_" + key, c, r, m)
        mt["cache_style"] = st or "rust"
        k.M[key] = mt
    for key, (c, e, s) in EMIT.items():
        k.M[key] = make_mat("cm_" + key, c, 0.3, 0.0, e, s)

# ------------------------------------------------------------------------------------------------
# custom bake graphs (paint chipping, canvas weave, sand, foam, brass). Others delegate to lm_common.
# ------------------------------------------------------------------------------------------------
def _cgraph(m, color, rough, metal, mode, seed, style):
    nt = m.node_tree; n = nt.nodes; L = nt.links
    for x in list(n): n.remove(x)
    out = n.new("ShaderNodeOutputMaterial"); bsdf = n.new("ShaderNodeBsdfPrincipled"); tc = n.new("ShaderNodeTexCoord")
    def noise(scale, detail, scl=(1, 1, 1), off=0.0, rr=0.55):
        mp = n.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = scl; mp.inputs["Location"].default_value = (seed * 3.7 + off, seed * 1.3 + off * 0.4, 0)
        L.new(tc.outputs["Object"], mp.inputs["Vector"])
        nz = n.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = scale; nz.inputs["Detail"].default_value = detail
        nz.inputs["Roughness"].default_value = rr; L.new(mp.outputs["Vector"], nz.inputs["Vector"]); return nz.outputs["Fac"]
    def ramp(src, a, b):
        r = n.new("ShaderNodeMapRange"); r.inputs["From Min"].default_value = a; r.inputs["From Max"].default_value = b
        r.clamp = True; L.new(src, r.inputs["Value"]); return r.outputs["Result"]
    def mth(op, a, b=None):
        mm = n.new("ShaderNodeMath"); mm.operation = op
        for i, v in enumerate((a, b)):
            if v is None: continue
            if isinstance(v, (int, float)): mm.inputs[i].default_value = v
            else: L.new(v, mm.inputs[i])
        return mm.outputs["Value"]
    def mix(fac, a, b):
        mx = n.new("ShaderNodeMix"); mx.data_type = 'RGBA'
        if isinstance(fac, (int, float)): mx.inputs["Factor"].default_value = fac
        else: L.new(fac, mx.inputs["Factor"])
        for sk, v in (("A", a), ("B", b)):
            if isinstance(v, tuple): mx.inputs[sk].default_value = (*v, 1)
            else: L.new(v, mx.inputs[sk])
        return mx.outputs["Result"]
    ao = n.new("ShaderNodeAmbientOcclusion"); ao.inputs["Distance"].default_value = 0.35; ao.samples = 8
    cav = mth('MULTIPLY', mth('SUBTRACT', 1.0, ao.outputs["AO"]), 1.3)
    bev = n.new("ShaderNodeBevel"); bev.inputs["Radius"].default_value = 0.012; bev.samples = 4
    gn = n.new("ShaderNodeNewGeometry"); vd = n.new("ShaderNodeVectorMath"); vd.operation = 'DOT_PRODUCT'
    L.new(bev.outputs["Normal"], vd.inputs[0]); L.new(gn.outputs["Normal"], vd.inputs[1])
    edge = mth('MINIMUM', mth('MULTIPLY', mth('SUBTRACT', 1.0, vd.outputs["Value"]), 9.0), 1.0)
    sepn = n.new("ShaderNodeSeparateXYZ"); L.new(gn.outputs["Normal"], sepn.inputs["Vector"])
    sepp = n.new("ShaderNodeSeparateXYZ"); L.new(tc.outputs["Object"], sepp.inputs["Vector"])
    dirt = mth('MINIMUM', mth('MAXIMUM', ramp(noise(2.0, 8), 0.42, 0.8), cav), 1.0)
    bump_h = None; bump_s = 0.3; metal_v = None
    if style in ('paint', 'coldpaint'):
        cold = style == 'coldpaint'
        chip_n = ramp(noise(5.0, 9, (1, 1, 1), 21.0), 0.60 if cold else 0.53, 0.71 if cold else 0.64)
        chip = mth('MINIMUM', mth('ADD', chip_n, mth('MULTIPLY', edge, ramp(noise(9.0, 5, (1, 1, 1), 5.0), 0.35, 0.6))), 1.0)
        chip = mth('MAXIMUM', chip, ramp(sepp.outputs["Z"], 0.0, -0.001)) if False else chip
        rustn = ramp(noise(3.5, 7, (1, 1, 1), 33.0), 0.45, 0.62)
        under = mix(rustn, (0.20, 0.19, 0.18), (0.30, 0.12, 0.045))
        paint = mix(mth('MULTIPLY', dirt, 0.4 if cold else 0.95), tuple(color), (0.09, 0.09, 0.085) if cold else (0.05, 0.04, 0.032))
        paint = mix(mth('MULTIPLY', ramp(noise(1.0, 5, (8, 8, 0.3), 7.0), 0.55, 0.8), 0.4), paint, (0.03, 0.025, 0.02))
        c = mix(chip, paint, under)
        if cold:
            frost = mth('MULTIPLY', ramp(noise(16.0, 8, (1, 1, 1), 4.0), 0.5, 0.68), ramp(sepp.outputs["Z"], 0.34, 0.06))
            frost = mth('MAXIMUM', frost, mth('MULTIPLY', cav, 0.7))
            c = mix(frost, c, (0.86, 0.93, 0.97))
        rf = mth('ADD', mth('MULTIPLY', chip, 0.28), mth('ADD', rough, mth('MULTIPLY', dirt, 0.25)))
        rf = mth('MINIMUM', rf, 1.0)
        metal_v = mth('MULTIPLY', chip, 0.8)
        bump_h = mth('SUBTRACT', 1.0, chip); bump_s = 0.5
    elif style in ('canvas', 'canvas_dark'):  # canvas_dark: dyed webbing/panels, keeps its colour under the dust
        wv = n.new("ShaderNodeTexWave"); wv.wave_type = 'BANDS'; wv.inputs["Scale"].default_value = 260.0; wv.inputs["Distortion"].default_value = 1.2
        L.new(tc.outputs["Object"], wv.inputs["Vector"])
        wv2 = n.new("ShaderNodeTexWave"); wv2.wave_type = 'BANDS'; wv2.bands_direction = 'Y' if hasattr(wv2, "bands_direction") else 'X'
        wv2.inputs["Scale"].default_value = 240.0; wv2.inputs["Distortion"].default_value = 1.2; L.new(tc.outputs["Object"], wv2.inputs["Vector"])
        weave = mth('MULTIPLY', mth('ADD', wv.outputs["Fac"], wv2.outputs["Fac"]), 0.5)
        stain = ramp(noise(2.2, 8, (1, 1, 1), 4.0), 0.4, 0.8)
        dk = style == 'canvas_dark'
        # dyed canvas keeps its own hue: weave, stains and worn edges are shades of its colour, not of bone canvas
        tint = lambda f: tuple(min(1.0, v * f) for v in color)
        c = mix(mth('MULTIPLY', weave, 0.25), tuple(color), tint(0.6) if dk else (0.3, 0.27, 0.2))
        c = mix(mth('MULTIPLY', stain, 0.7), c, tint(0.75) if dk else (0.18, 0.15, 0.11))
        c = mix(mth('MULTIPLY', mth('MAXIMUM', cav, ramp(sepp.outputs["Z"], 0.25, 0.0)), 0.6), c, (0.05, 0.04, 0.03))
        c = mix(mth('MULTIPLY', edge, 0.3), c, tint(1.7) if dk else (0.7, 0.66, 0.55))
        rf = mth('MINIMUM', mth('ADD', rough, mth('MULTIPLY', stain, 0.05)), 1.0); bump_h = weave; bump_s = 0.6
    elif style == 'timber':
        nax = n.new("ShaderNodeMath"); nax.operation = 'ABSOLUTE'; L.new(sepn.outputs["Y"], nax.inputs[0])
        naz = n.new("ShaderNodeMath"); naz.operation = 'ABSOLUTE'; L.new(sepn.outputs["Z"], naz.inputs[0])
        wx = mth('MINIMUM', mth('ADD', nax.outputs["Value"], mth('MULTIPLY', naz.outputs["Value"], 0.6)), 1.0)
        gx = noise(1.0, 7, (1.4, 34, 34), 3.0, 0.62); gy = noise(1.0, 7, (34, 1.4, 34), 8.0, 0.62)
        grain = mth('ADD', mth('MULTIPLY', gy, mth('SUBTRACT', 1.0, wx)), mth('MULTIPLY', gx, wx))
        crk = ramp(grain, 0.36, 0.24)
        c = mix(ramp(grain, 0.3, 0.72), (0.23, 0.195, 0.15), (0.40, 0.35, 0.285))
        c = mix(mth('MULTIPLY', ramp(noise(2.0, 6, (1, 1, 1), 12.0), 0.4, 0.78), 0.55), c, (0.14, 0.12, 0.095))
        c = mix(mth('MULTIPLY', crk, 0.85), c, (0.05, 0.04, 0.03))
        c = mix(mth('MULTIPLY', mth('MAXIMUM', cav, ramp(noise(1.2, 5, (5, 5, 0.4), 2.0), 0.58, 0.78)), 0.55), c, (0.06, 0.05, 0.04))
        c = mix(mth('MULTIPLY', edge, 0.3), c, (0.64, 0.58, 0.48))
        rf = mth('ADD', 0.78, mth('MULTIPLY', crk, 0.15)); bump_h = mth('ADD', grain, mth('MULTIPLY', crk, -0.6)); bump_s = 0.7
    elif style == 'sand':
        pat = ramp(noise(26.0, 6, (1, 1, 1), 2.0, 0.6), 0.3, 0.7)
        c = mix(pat, (0.54, 0.40, 0.24), (0.40, 0.29, 0.17))
        # wind ripples across the mound (bands along x with noise warp)
        wv = n.new("ShaderNodeTexWave"); wv.wave_type = 'BANDS'; wv.inputs["Scale"].default_value = 9.0; wv.inputs["Distortion"].default_value = 5.0
        wv.inputs["Detail"].default_value = 2.0; L.new(tc.outputs["Object"], wv.inputs["Vector"])
        rip = ramp(wv.outputs["Fac"], 0.3, 0.8)
        c = mix(mth('MULTIPLY', rip, 0.28), c, (0.30, 0.215, 0.12))
        c = mix(mth('MULTIPLY', ramp(noise(0.9, 5, (1, 1, 1), 12.0), 0.55, 0.8), 0.35), c, (0.62, 0.50, 0.33))
        c = mix(mth('MULTIPLY', cav, 0.45), c, (0.2, 0.15, 0.09))
        rf = 0.97; bump_h = mth('ADD', rip, ramp(noise(55.0, 4, (1, 1, 1), 3.0), 0.3, 0.7)); bump_s = 0.9
    elif style == 'foam':
        pores = n.new("ShaderNodeTexVoronoi"); pores.inputs["Scale"].default_value = 90.0; L.new(tc.outputs["Object"], pores.inputs["Vector"])
        pr = ramp(pores.outputs["Distance"], 0.0, 0.5)
        c = mix(mth('MULTIPLY', dirt, 0.6), tuple(color), (0.16, 0.14, 0.11))
        c = mix(mth('MULTIPLY', mth('SUBTRACT', 1.0, pr), 0.25), c, (0.35, 0.32, 0.26))
        rf = 0.92; bump_h = pr; bump_s = 0.5
    else:  # brass
        wear = ramp(noise(4.0, 6, (1, 1, 1), 9.0), 0.45, 0.72)
        c = mix(mth('MULTIPLY', wear, 0.8), tuple(color), (0.17, 0.10, 0.04))
        c = mix(mth('MULTIPLY', edge, 0.7), c, (0.78, 0.60, 0.26))
        c = mix(mth('MULTIPLY', cav, 0.6), c, (0.05, 0.04, 0.02))
        rf = mth('ADD', 0.32, mth('MULTIPLY', wear, 0.4)); bump_h = wear; bump_s = 0.2
    dustk = {'paint': 0.6, 'coldpaint': 0.18, 'timber': 0.5, 'canvas': 0.45, 'canvas_dark': 0.12, 'foam': 0.2}.get(style, 0.0)
    if dustk:
        up = ramp(sepn.outputs["Z"], 0.5, 0.97)
        dm = mth('MULTIPLY', up, ramp(noise(3.5, 7, (1, 1, 1), 15.0), 0.3, 0.68))
        dm = mth('MAXIMUM', dm, mth('MULTIPLY', mth('MULTIPLY', cav, ramp(noise(7.0, 5, (1, 1, 1), 2.0), 0.4, 0.7)), 0.6))
        c = mix(mth('MULTIPLY', dm, dustk), c, (0.40, 0.31, 0.22))
    if mode == 'color':
        L.new(c, bsdf.inputs["Base Color"]); bsdf.inputs["Metallic"].default_value = 0.0; bsdf.inputs["Roughness"].default_value = 1.0
        L.new(bsdf.outputs[0], out.inputs["Surface"])
    elif mode == 'rough':
        bsdf.inputs["Base Color"].default_value = (0.5, 0.5, 0.5, 1)
        if isinstance(rf, float): bsdf.inputs["Roughness"].default_value = rf
        else: L.new(rf, bsdf.inputs["Roughness"])
        L.new(bsdf.outputs[0], out.inputs["Surface"])
    elif mode == 'metal':
        em = n.new("ShaderNodeEmission")
        if metal_v is not None: L.new(metal_v, em.inputs["Color"]) if False else None
        if metal_v is None: em.inputs["Color"].default_value = (metal, metal, metal, 1)
        else:
            mm = mth('ADD', metal * (1.0 if style != 'paint' else 0.0), metal_v)
            mm = mth('MINIMUM', mm, 1.0); cm = n.new("ShaderNodeCombineColor")
            for sk in ("Red", "Green", "Blue"): L.new(mm, cm.inputs[sk])
            L.new(cm.outputs["Color"], em.inputs["Color"])
        L.new(em.outputs[0], out.inputs["Surface"])
    elif mode == 'normal':
        bump = n.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = bump_s; bump.inputs["Distance"].default_value = 0.01
        fine = noise(50.0, 6, (1, 1, 1), 20.0, 0.6)
        h = fine if bump_h is None else mth('ADD', mth('MULTIPLY', bump_h, 0.7), mth('MULTIPLY', fine, 0.3))
        L.new(h, bump.inputs["Height"]); L.new(bump.outputs["Normal"], bsdf.inputs["Normal"]); L.new(bsdf.outputs[0], out.inputs["Surface"])
    return n

_orig_graph = LC._aged_graph
def _patched(m, color, rough, metal, mode, seed=0, style=None):
    s = m.get("cache_style")
    if s in CUSTOM: return _cgraph(m, color, rough, metal, mode, seed, s)
    return _orig_graph(m, color, rough, metal, mode, seed=seed, style=(s if s in BUILTIN else None))
LC._aged_graph = _patched

# ------------------------------------------------------------------------------------------------
# geometry helpers
# ------------------------------------------------------------------------------------------------
def _fin(k, me, name, mat, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.0, seg=2, wn=True, limit=None):
    o = bpy.data.objects.new(name, me); o.location = loc; o.rotation_euler = rot
    me.materials.append(k.M[mat]); k.col.objects.link(o)
    for p in me.polygons: p.use_smooth = True
    if bevel:
        bv = o.modifiers.new("Bevel", "BEVEL"); bv.width = bevel; bv.segments = seg
        if limit: bv.limit_method = 'ANGLE'; bv.angle_limit = math.radians(limit)
        else: bv.limit_method = 'NONE'
    if wn:
        w = o.modifiers.new("WN", "WEIGHTED_NORMAL"); w.keep_sharp = True
    return o

def slab(k, name, size, loc, mat, r=0.01, rot=(0, 0, 0), cuts=(0, 0, 0), dent=None, seg=2, limit=None):
    """Rounded block. cuts=(nx,ny,nz) extra subdivisions so `dent(x,y,z)->(dx,dy,dz)` can deform it."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if any(cuts):
        for ax, c in enumerate(cuts):
            if c:
                es = [e for e in bm.edges if abs((e.verts[0].co - e.verts[1].co)[ax]) > size[ax] * 0.5]
                bmesh.ops.subdivide_edges(bm, edges=es, cuts=c, use_grid_fill=True)
    if dent:
        for v in bm.verts:
            d = dent(v.co.x, v.co.y, v.co.z)
            if d: v.co += Vector(d)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    if min(size) < 0.0065: r = 0.0     # tiny decals / lines stay flat (keeps the tri count down)
    return _fin(k, me, name, mat, loc, rot, bevel=min(r, min(size) * 0.45) if r else 0.0, seg=seg, limit=limit, wn=bool(r))

def tray(k, name, size, loc, mat, wall=0.02, floor=0.02, r=0.012, inner_mat=None, rot=(0, 0, 0), seg=2, open_top=True):
    """Hollow open-topped box (centre of the bottom face at loc, +Z up). Cavity visible from above."""
    sx, sy, sz = size
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, sz / 2))
    top = max(bm.faces, key=lambda f: f.calc_center_median().z)
    r_ = bmesh.ops.inset_region(bm, faces=[top], thickness=wall, depth=0.0, use_even_offset=True)
    inner = r_["faces"] if r_.get("faces") else [f for f in bm.faces if f != top and f.calc_center_median().z > sz - 1e-5][:1]
    inner = [f for f in bm.faces if f.calc_center_median().z > sz - 1e-5 and f != top] if not inner else inner
    f_in = top
    bmesh.ops.translate(bm, verts=list(f_in.verts), vec=(0, 0, -(sz - floor)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = _fin(k, me, name, mat, loc, rot, bevel=r, seg=seg, limit=35)
    return o

def mound(k, name, c, rx, ry, h, mat, segs=28, rings=7, amp=0.04, seed=1, fn=None, sink=0.03, rip=0.012):
    """Heightfield disc (polar). Outer ring tucks under the ground (z=-sink). fn(x,y)->extra height."""
    bm = bmesh.new(); grid = []
    for ri in range(rings + 1):
        t = ri / rings; row = []
        for si in range(segs):
            a = 2 * math.pi * si / segs
            x = c[0] + math.cos(a) * rx * t; y = c[1] + math.sin(a) * ry * t
            prof = (1 - t ** 2.2) ** 1.1 if ri < rings else 0.0
            nz = _noise.fractal(Vector((x * 2.2 + seed * 7, y * 2.2, 0)), 0.55, 2.0, 3) * 0.5
            z = h * prof * (1 + nz * 0.5) + amp * prof * _noise.noise(Vector((x * 6 + seed, y * 6, 1.3))) * 0.6
            z += rip * math.sin((x + 0.5 * y) * 22 + seed) * prof * (1 - t) * 0.0 + rip * math.sin((x * 0.8 + y) * 26 + seed * 2) * prof
            if fn: z += fn(x, y) * prof
            z = z if ri < rings else -sink
            row.append(bm.verts.new((x, y, c[2] + z)))
        grid.append(row)
    ctr = grid[0][0]
    for si in range(segs):
        bm.faces.new((ctr, grid[1][(si + 1) % segs], grid[1][si]))
    for ri in range(1, rings):
        for si in range(segs):
            bm.faces.new((grid[ri][si], grid[ri][(si + 1) % segs], grid[ri + 1][(si + 1) % segs], grid[ri + 1][si]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); me.materials.append(k.M[mat]); k.col.objects.link(o)
    for p in me.polygons: p.use_smooth = True
    return o

def arc_profile(k, name, pts, thick, mat, loc, rot=(0, 0, 0), r=0.01, smooth=1, seg=2):
    """(x,z) profile, Chaikin-smoothed, extruded along local Y (centred). Bevelled (no subsurf) => low poly, soft silhouette."""
    P = [Vector(p) for p in pts]
    for _ in range(smooth):
        Q = []
        for i in range(len(P)):
            a, b = P[i], P[(i + 1) % len(P)]
            Q += [a * 0.75 + b * 0.25, a * 0.25 + b * 0.75]
        P = Q
    bm = bmesh.new(); vs = [bm.verts.new((p.x, -thick / 2, p.y)) for p in P]
    f = bm.faces.new(vs); ex = bmesh.ops.extrude_face_region(bm, geom=[f])
    nv = [e for e in ex["geom"] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=nv, vec=(0, thick, 0)); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    return _fin(k, me, name, mat, loc, rot, bevel=r, seg=seg, limit=60)

def cylx(k, name, r, length, loc, mat, axis='X', seg=10, r2=None, rot=(0, 0, 0), smooth=True):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=(r if r2 is None else r2), depth=length)
    R = {'Z': Matrix.Identity(4), 'Y': Matrix.Rotation(math.radians(90), 4, 'X'), 'X': Matrix.Rotation(math.radians(90), 4, 'Y')}[axis]
    bmesh.ops.transform(bm, matrix=R, verts=bm.verts)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); o.location = loc; o.rotation_euler = rot; me.materials.append(k.M[mat]); k.col.objects.link(o)
    for p in me.polygons: p.use_smooth = smooth
    return o

def torus_arc(k, name, R, r, loc, mat, a0=0, a1=math.pi, seg=14, sides=6, rot=(0, 0, 0), plane='XZ'):
    """Arc handle/ring (tube along a circular arc in the given plane through `loc`)."""
    pts = []
    for i in range(seg + 1):
        a = a0 + (a1 - a0) * i / seg
        if plane == 'XZ': pts.append((R * math.cos(a), 0, R * math.sin(a)))
        elif plane == 'YZ': pts.append((0, R * math.cos(a), R * math.sin(a)))
        else: pts.append((R * math.cos(a), R * math.sin(a), 0))
    o = tube(k, name, pts, r, mat, sides); o.location = loc; o.rotation_euler = rot; return o

def ptube(k, name, pts, r, mat, sides=8, up=(0, 1, 0)):
    """Tube along a path with a FIXED reference up-vector (no ring flip when the tangent passes through vertical: use for planar loops)."""
    pts = [Vector(p) for p in pts]; upv = Vector(up)
    bm = bmesh.new(); rings = []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        a = t.cross(upv).normalized(); b = t.cross(a).normalized()
        rings.append([bm.verts.new(p + (a * math.cos(2 * math.pi * j / sides) + b * math.sin(2 * math.pi * j / sides)) * r) for j in range(sides)])
    for i in range(len(rings) - 1):
        for j in range(sides):
            bm.faces.new((rings[i][j], rings[i][(j + 1) % sides], rings[i + 1][(j + 1) % sides], rings[i + 1][j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces: f.smooth = True
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); me.materials.append(k.M[mat]); k.col.objects.link(o); return o

def smooth_all(o):
    for p in o.data.polygons: p.use_smooth = True

def tris(o):
    me = o.data
    return sum(len(p.vertices) - 2 for p in me.polygons)

# ------------------------------------------------------------------------------------------------
# the Cache builder
# ------------------------------------------------------------------------------------------------
class Cache:
    def __init__(self, cid, ctype, label=None):
        self.cid, self.ctype = cid, ctype
        self.k = Kit(cid); add_materials(self.k)
        self.sc = self.k.sc; self.sc.render.fps = FPS
        self.pieces = {}   # name -> dict(objs, pivot, parent, bake)
        self.clips = {}    # clip -> {piece: [(t, {chan: val})]}
        self.interact = (0, 0, 0.5)
        self.extras = {}
        self.cam = dict(az=-38, el=17, dist=None, target=None, lens=34)
        self.light_boost = 1.0
    # --- pieces
    def piece(self, name, pivot=(0, 0, 0), parent=None, bake=True):
        self.pieces[name] = dict(objs=[], pivot=Vector(pivot), parent=parent, bake=bake); return name
    def add(self, piece, *objs):
        for o in objs:
            if isinstance(o, (list, tuple)): self.add(piece, *o)
            else: self.pieces[piece]["objs"].append(o)
        return objs[0] if len(objs) == 1 else objs
    # --- clips: add(clip, piece, {chan: [(t, v), ...]}) chan in loc_x/y/z, rot_x/y/z, scl_x/y/z, scl (uniform)
    def key(self, clip, piece, chan, keys):
        self.clips.setdefault(clip, {}).setdefault(piece, {})[chan] = keys

    # --- finish: join, bake atlas, re-origin, parent, animate, export
    def finish(self, tag=None, atlas=1024, samples=24, out=None):
        k = self.k; tag = tag or self.cid; stats = {}
        root = bpy.data.objects.new("cache_" + self.cid, None); k.col.objects.link(root)
        root["cache_type"] = self.ctype
        # join each piece's parts
        node = {}
        for name, pc in self.pieces.items():
            if not pc["objs"]: raise RuntimeError("empty piece " + name)
            for o in pc["objs"]:
                for c in list(o.users_collection):
                    if c != k.col: c.objects.unlink(o)
                if o.name not in k.col.objects: k.col.objects.link(o)
            j = k.join(pc["objs"], name) if len(pc["objs"]) > 1 else pc["objs"][0]
            if len(pc["objs"]) == 1:
                bpy.context.view_layer.objects.active = j
                for md in list(j.modifiers): bpy.ops.object.modifier_apply(modifier=md.name)
            j.name = name; j.data.name = name; node[name] = j
            bpy.ops.object.select_all(action='DESELECT'); j.select_set(True); bpy.context.view_layer.objects.active = j
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        bakeobjs = [node[n] for n, pc in self.pieces.items() if pc["bake"]]
        self._bake(bakeobjs, tag, atlas, samples)
        # re-origin at pivots; parent chain
        for name, pc in self.pieces.items():
            o = node[name]; o.data.transform(Matrix.Translation(-pc["pivot"])); o.location = pc["pivot"]
            o.rotation_euler = (0, 0, 0)
        for name, pc in self.pieces.items():
            o = node[name]; par = node[pc["parent"]] if pc["parent"] else root
            o.parent = par
            if pc["parent"]: o.location = pc["pivot"] - self.pieces[pc["parent"]]["pivot"]
            o.matrix_parent_inverse = Matrix.Identity(4)
        # smooth + stats
        for name in node: stats[name] = tris(node[name])
        stats["_total"] = sum(stats.values())
        self.node, self.root = node, root
        bpy.context.view_layer.update()
        # clips as actions (kept assigned for previews), then NLA tracks for export
        self._build_clips()
        ex = dict(self.extras)
        root["interact_point"] = [round(self.interact[0], 3), round(self.interact[2], 3), round(-self.interact[1], 3)]  # glTF Y-up, root-local
        root["open_clip"] = "open"
        for kk, v in ex.items(): root[kk] = v
        self.stats = stats
        return stats

    def _bake(self, objs, tag, size, samples):
        k = self.k; sc = self.sc
        for o in objs: smooth_all(o)
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs: o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.003); bpy.ops.object.mode_set(mode='OBJECT')
        mats = []
        for o in objs:
            for m in o.data.materials:
                if m not in mats: mats.append(m)
        info = []
        for m in mats:
            b = m.node_tree.nodes["Principled BSDF"]
            info.append((tuple(b.inputs["Base Color"].default_value[:3]), b.inputs["Roughness"].default_value, b.inputs["Metallic"].default_value))
        def mkimg(nm, cs):
            im = bpy.data.images.new(f"cc_{tag}_{nm}", size, size, alpha=False); im.colorspace_settings.name = cs; return im
        sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.device = 'CPU'
        imgs = {}
        for mode, bt, cs in (('color', 'DIFFUSE', 'sRGB'), ('rough', 'ROUGHNESS', 'Non-Color'), ('metal', 'EMIT', 'Non-Color'), ('normal', 'NORMAL', 'Non-Color')):
            im = mkimg(mode, cs); imgs[mode] = im
            for idx, m in enumerate(mats):
                col, ro, me_ = info[idx]
                nodes = _patched(m, col, ro, me_, mode, seed=idx, style=None)
                ti = nodes.new("ShaderNodeTexImage"); ti.image = im; nodes.active = ti
            kw = dict(type=bt, margin=4)
            if bt == 'DIFFUSE': kw["pass_filter"] = {'COLOR'}
            if bt == 'NORMAL': kw["normal_space"] = 'TANGENT'
            bpy.ops.object.bake(**kw)
        im = mkimg("ao", 'Non-Color'); imgs['ao'] = im
        for m in mats:
            ti = m.node_tree.nodes.new("ShaderNodeTexImage"); ti.image = im; m.node_tree.nodes.active = ti
        bpy.ops.object.bake(type='AO', margin=4)
        import numpy as np
        arr = lambda i: np.array(i.pixels[:], dtype=np.float32).reshape(size, size, 4)
        ao, ro_, me_ = arr(imgs['ao']), arr(imgs['rough']), arr(imgs['metal'])
        orm = np.dstack([ao[..., 0], ro_[..., 0], me_[..., 0], np.ones((size, size), np.float32)])
        oi = mkimg("orm", 'Non-Color'); oi.pixels.foreach_set(orm.ravel())
        d = os.path.join(ROOT, "src", "tex"); os.makedirs(d, exist_ok=True)
        for nm, im_ in (("color", imgs['color']), ("orm", oi), ("normal", imgs['normal'])):
            im_.filepath_raw = os.path.join(d, f"cc_{tag}_{nm}.png"); im_.file_format = 'PNG'; im_.save()
        fm = bpy.data.materials.new(f"cache_{tag}_aged"); fm.use_nodes = True; nt = fm.node_tree; b = nt.nodes["Principled BSDF"]
        tcol = nt.nodes.new("ShaderNodeTexImage"); tcol.image = imgs['color']
        torm = nt.nodes.new("ShaderNodeTexImage"); torm.image = oi
        tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = imgs['normal']
        nm_ = nt.nodes.new("ShaderNodeNormalMap"); sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(tcol.outputs["Color"], b.inputs["Base Color"]); nt.links.new(torm.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], b.inputs["Roughness"]); nt.links.new(sep.outputs["Blue"], b.inputs["Metallic"])
        nt.links.new(tn.outputs["Color"], nm_.inputs["Color"]); nt.links.new(nm_.outputs["Normal"], b.inputs["Normal"])
        grp = bpy.data.node_groups.get("glTF Material Output")
        if grp is None:
            grp = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree"); grp.interface.new_socket("Occlusion", in_out='INPUT', socket_type='NodeSocketFloat')
        g = nt.nodes.new("ShaderNodeGroup"); g.node_tree = grp; g.name = "GLTF_OUT"; nt.links.new(sep.outputs["Red"], g.inputs["Occlusion"])
        for o in objs:
            o.data.materials.clear(); o.data.materials.append(fm)
            for p in o.data.polygons: p.material_index = 0
        sc.render.engine = 'BLENDER_EEVEE'; self.atlas_mat = fm

    # --- clips
    def _apply(self, o, chan, v):
        a, i = chan.split("_") if "_" in chan else (chan, None)
        if chan == "scl": o.scale = (v, v, v); return "scale", None
        if a == "rot": o.rotation_euler[("x", "y", "z").index(i)] = v; return "rotation_euler", ("x", "y", "z").index(i)
        if a == "loc": o.location[("x", "y", "z").index(i)] = v; return "location", ("x", "y", "z").index(i)
        if a == "scl": o.scale[("x", "y", "z").index(i)] = v; return "scale", ("x", "y", "z").index(i)
        raise ValueError(chan)

    def _build_clips(self):
        self.rest = {n: (o.location.copy(), o.rotation_euler.copy(), o.scale.copy()) for n, o in self.node.items()}
        self.actions = {}
        for clip, pcs in self.clips.items():
            self.actions[clip] = {}
            for pname, chans in pcs.items():
                o = self.node[pname]; o.animation_data_create()
                act = bpy.data.actions.new(f"{clip}.{pname}"); o.animation_data.action = act
                for chan, keys in chans.items():
                    for t, v in keys:
                        path, idx = self._apply(o, chan, v)
                        if idx is None: o.keyframe_insert(path, frame=1 + t * FPS)
                        else: o.keyframe_insert(path, index=idx, frame=1 + t * FPS)
                o.location, o.rotation_euler, o.scale = (c.copy() for c in self.rest[pname]); o.animation_data.action = None
                self.actions[clip][pname] = act

    def clip_len(self, clip):
        return max(t for ch in self.clips[clip].values() for ks in ch.values() for t, _ in ks)

    def set_pose(self, clips_at):
        """clips_at = {clip: t_seconds}; evaluated in order (later overrides). Assigns actions and evaluates."""
        for n, o in self.node.items():
            o.location, o.rotation_euler, o.scale = (c.copy() for c in self.rest[n])
            if o.animation_data: o.animation_data.action = None
        for clip, t in clips_at.items():
            for pname, act in self.actions[clip].items():
                o = self.node[pname]; o.animation_data.action = act
            self.sc.frame_set(int(round(1 + t * FPS)))
            bpy.context.view_layer.update()
            # freeze channel values (so a later clip can be layered), then unassign
            for pname in self.actions[clip]:
                o = self.node[pname]; fro = (o.location.copy(), o.rotation_euler.copy(), o.scale.copy())
                o.animation_data.action = None; o.location, o.rotation_euler, o.scale = fro
        bpy.context.view_layer.update()

    def sample_pose(self, clips_at):
        self.set_pose(clips_at)
        return {n: (o.location.copy(), o.rotation_euler.copy(), o.scale.copy()) for n, o in self.node.items()}

    def add_static_pose(self, name, clips_at):
        """1-frame clip holding the pose = clips evaluated at the given times."""
        pose = self.sample_pose(clips_at)
        self.actions[name] = {}
        for pname, (l, r, s) in pose.items():
            if (l - self.rest[pname][0]).length < 1e-6 and (r.to_matrix() @ self.rest[pname][1].to_matrix().inverted() - Matrix.Identity(3)).median_absolute if False else False: pass
        animated = []
        for cl, pcs in self.clips.items():
            if cl not in getattr(self, "static", {}):
                for pn in pcs:
                    if pn not in animated: animated.append(pn)
        for pname in animated:
            o = self.node[pname]; o.animation_data_create(); act = bpy.data.actions.new(f"{name}.{pname}"); o.animation_data.action = act
            l, r, s_ = pose[pname]
            # two keys, the second nudged by an imperceptible amount (0.2 mm / 0.11 deg / 0.02 % scale; every pose clip then carries full loc+rot+scale channels so playing it fully resets the node): the glTF exporter silently drops clips whose values never change
            for fr_, nudge in ((1, 0.0), (6, 1.0)):
                o.location, o.rotation_euler, o.scale = l.copy(), r.copy(), s_.copy()
                o.location.z += 0.0002 * nudge; o.rotation_euler.z += 0.002 * nudge; o.scale = tuple(v * (1 + 0.0002 * nudge) for v in o.scale)
                o.keyframe_insert("location", frame=fr_); o.keyframe_insert("rotation_euler", frame=fr_); o.keyframe_insert("scale", frame=fr_)
            o.location, o.rotation_euler, o.scale = (c.copy() for c in self.rest[pname]); o.animation_data.action = None
            self.actions[name][pname] = act
        self.clips.setdefault(name, {})
        self.static = getattr(self, "static", {}); self.static[name] = clips_at

    # --- export (NLA tracks == glTF animations)
    def export(self, out=None, jpeg=84, meshopt=True):
        self.set_pose({})
        for n, o in self.node.items():
            if o.animation_data:
                for tr in list(o.animation_data.nla_tracks): o.animation_data.nla_tracks.remove(tr)
        for clip, acts in self.actions.items():
            for pname, act in acts.items():
                o = self.node[pname]; o.animation_data_create(); tr = o.animation_data.nla_tracks.new(); tr.name = clip
                st = tr.strips.new(act.name, 1, act); st.name = act.name; o.animation_data.action = None
        self.sc.frame_start, self.sc.frame_end = 1, 1 + int(self.clip_len("open") * FPS if "open" in self.clips and self.clips["open"] else 24)
        bpy.ops.object.select_all(action='DESELECT')
        for o in [self.root] + list(self.node.values()) + self.extra_objs():
            o.select_set(True)
        bpy.context.view_layer.objects.active = self.root
        path = out or os.path.join(EXPORT, f"cache_{self.cid}.glb")
        kw = dict(filepath=path, use_selection=True, export_format='GLB', export_apply=True, export_extras=True, export_animations=True,
                  export_animation_mode='NLA_TRACKS', export_image_format='JPEG', export_jpeg_quality=jpeg, export_yup=True,
                  export_force_sampling=True, export_optimize_animation_size=False)
        if meshopt: kw["export_meshopt_compression_enable"] = True
        try:
            bpy.ops.export_scene.gltf(**kw)
        except TypeError:
            for bad in ("export_jpeg_quality", "export_optimize_animation_size", "export_force_sampling"): kw.pop(bad, None)
            bpy.ops.export_scene.gltf(**kw)
        # restore animations for previews
        for n, o in self.node.items():
            if o.animation_data:
                for tr in list(o.animation_data.nla_tracks): o.animation_data.nla_tracks.remove(tr)
        return path, os.path.getsize(path)

    def extra_objs(self):
        return getattr(self, "_extra", [])

    # ------------------------------------------------------------------------------------------
    # previews
    # ------------------------------------------------------------------------------------------
    def stage(self, res=(1600, 900)):
        sc = self.sc; k = self.k
        # ground: dusty clay disc with noise colour
        bpy.ops.mesh.primitive_circle_add(vertices=64, radius=40, fill_type='NGON', location=(0, 0, -0.003))
        g = bpy.context.active_object; g.name = "preview_ground"
        gm = bpy.data.materials.new("preview_ground_m"); gm.use_nodes = True; nt = gm.node_tree; b = nt.nodes["Principled BSDF"]
        tcn = nt.nodes.new("ShaderNodeTexCoord"); nz = nt.nodes.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 2.2; nz.inputs["Detail"].default_value = 9
        nz2 = nt.nodes.new("ShaderNodeTexNoise"); nz2.inputs["Scale"].default_value = 40; nz2.inputs["Detail"].default_value = 4
        mx = nt.nodes.new("ShaderNodeMix"); mx.data_type = 'RGBA'; mx.inputs["A"].default_value = (0.20, 0.145, 0.10, 1); mx.inputs["B"].default_value = (0.36, 0.27, 0.19, 1)
        nt.links.new(tcn.outputs["Object"], nz.inputs["Vector"]); nt.links.new(tcn.outputs["Object"], nz2.inputs["Vector"])
        mm = nt.nodes.new("ShaderNodeMath"); mm.operation = 'MULTIPLY'; nt.links.new(nz.outputs["Fac"], mm.inputs[0]); nt.links.new(nz2.outputs["Fac"], mm.inputs[1])
        mp = nt.nodes.new("ShaderNodeMapRange"); mp.inputs["From Min"].default_value = 0.15; mp.inputs["From Max"].default_value = 0.4
        nt.links.new(mm.outputs["Value"], mp.inputs["Value"]); nt.links.new(mp.outputs["Result"], mx.inputs["Factor"])
        nt.links.new(mx.outputs["Result"], b.inputs["Base Color"]); b.inputs["Roughness"].default_value = 0.97
        bump = nt.nodes.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.4; bump.inputs["Distance"].default_value = 0.02
        nt.links.new(nz2.outputs["Fac"], bump.inputs["Height"]); nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
        g.data.materials.append(gm)
        for c in list(g.users_collection): c.objects.unlink(g)
        sc.collection.objects.link(g); self.ground = g
        # sky / sun (Dust Basin dusk afterglow)
        w = bpy.data.worlds.new("W"); sc.world = w; w.use_nodes = True; wn = w.node_tree
        bg = wn.nodes["Background"]; ge = wn.nodes.new("ShaderNodeNewGeometry"); sp = wn.nodes.new("ShaderNodeSeparateXYZ")
        ramp = wn.nodes.new("ShaderNodeValToRGB"); mpz = wn.nodes.new("ShaderNodeMapRange"); mpz.inputs["From Min"].default_value = 0.0; mpz.inputs["From Max"].default_value = -0.6
        wn.links.new(ge.outputs["Incoming"], sp.inputs["Vector"]); wn.links.new(sp.outputs["Z"], mpz.inputs["Value"]); wn.links.new(mpz.outputs["Result"], ramp.inputs["Fac"])
        el = ramp.color_ramp.elements; el[0].position = 0.0; el[0].color = (0.70, 0.40, 0.20, 1); el[1].position = 1.0; el[1].color = (0.10, 0.12, 0.20, 1)
        mid = el.new(0.4); mid.color = (0.35, 0.24, 0.20, 1)
        wn.links.new(ramp.outputs["Color"], bg.inputs["Color"]); bg.inputs["Strength"].default_value = 1.0
        s = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN")); s.rotation_euler = (math.radians(62), math.radians(5), math.radians(52))
        s.data.color = (1.0, 0.62, 0.34); s.data.energy = 3.0 * self.light_boost; s.data.angle = math.radians(3); sc.collection.objects.link(s)
        fill = bpy.data.objects.new("Fill", bpy.data.lights.new("Fill", "AREA")); fill.data.energy = 55 * self.light_boost; fill.data.size = 3.0
        fill.data.color = (0.62, 0.74, 1.0); fill.location = (-2.5, -3.0, 2.8); fill.rotation_euler = (math.radians(60), 0, math.radians(-40)); sc.collection.objects.link(fill)
        top = bpy.data.objects.new("Top", bpy.data.lights.new("Top", "AREA")); top.data.energy = 45 * self.light_boost; top.data.size = 2.0
        top.data.color = (1.0, 0.82, 0.62); top.location = (0.3, -0.6, 2.4); top.rotation_euler = (0, 0, 0); sc.collection.objects.link(top)
        sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast' if False else 'None'
        sc.render.resolution_x, sc.render.resolution_y = res
        sc.eevee.taa_render_samples = 16 if FAST else 48
        self.cam_obj = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam")); sc.collection.objects.link(self.cam_obj); sc.camera = self.cam_obj

    def view_poses(self):
        return getattr(self, "poses", None) or {"closed": {}, "open": {"open": self.clip_len("open")}}

    def bbox(self):
        pts = []
        dg = bpy.context.evaluated_depsgraph_get()
        for o in self.node.values():
            for v in o.bound_box: pts.append(o.matrix_world @ Vector(v))
        mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        return mn, mx

    def aim(self, az=None, el=None, dist=None, target=None, lens=None, bb="all"):
        c = self.cam; az = c["az"] if az is None else az; el = c["el"] if el is None else el; lens = lens or c["lens"]
        mn, mx = self._bbs[bb]
        tgt = Vector(target or c["target"] or ((mn + mx) / 2))
        ext = mx - mn; w_ = max(ext.x, ext.y); asp = self.sc.render.resolution_x / self.sc.render.resolution_y
        hf = 2 * math.atan(18.0 / lens); vf = 2 * math.atan(math.tan(hf / 2) / asp)
        fit_v = (ext.z + 0.45 * w_) / (2 * math.tan(vf / 2)); fit_h = (w_ * 1.25) / (2 * math.tan(hf / 2))
        d = dist or c["dist"] or (max(fit_v, fit_h) * 0.95 + w_ * 0.15)
        a, e = math.radians(az), math.radians(el)
        # front faces -Y; az=0 -> camera straight in front; positive = to the +X side
        loc = tgt + Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * d
        cam = self.cam_obj; cam.location = loc; cam.data.lens = lens; cam.data.clip_end = 200
        cam.rotation_euler = (tgt - loc).to_track_quat('-Z', 'Y').to_euler()

    def freeze_bbox(self):
        mn = Vector((1e9, 1e9, 1e9)); mx = Vector((-1e9, -1e9, -1e9)); self._bbs = {}
        for nm, pose in self.view_poses().items():
            self.set_pose(pose)
            a, b = self.bbox(); self._bbs[nm] = (a, b)
            mn = Vector([min(x, y) for x, y in zip(mn, a)]); mx = Vector([max(x, y) for x, y in zip(mx, b)])
        self._bbs["all"] = (mn, mx); self._bb = (mn, mx); self.set_pose({})

    def render(self, name, path_dir=None, views=None, **aim):
        sc = self.sc; self.aim(**aim)
        sc.render.filepath = os.path.join(path_dir or PREV, name + ".png")
        bpy.ops.render.render(write_still=True)
        return sc.render.filepath

    def render_frames(self, clips_seq, outdir, prefix, **aim):
        """clips_seq: list of dicts {clip: t}; rendered as PNG sequence."""
        os.makedirs(outdir, exist_ok=True); self.aim(**aim); sc = self.sc; paths = []
        for i, poses in enumerate(clips_seq):
            self.set_pose(poses)
            sc.render.filepath = os.path.join(outdir, f"{prefix}_{i:04d}.png"); bpy.ops.render.render(write_still=True); paths.append(sc.render.filepath)
        self.set_pose({})
        return paths

mnoise = _noise

def ease(t):
    return t * t * (3 - 2 * t)

def rnd(a, b, rng=random):
    return rng.uniform(a, b)


def standard_outputs(c, mp4_clips=("open",), views=None, hold=0.6, mp4=True, frame_step=1, size_mp4=(1280, 720)):
    """Closed/open stills (1600x900) + detail views + optional mp4 of the clips. Returns list of written paths."""
    out = []
    c.stage(res=(800, 450) if FAST else (1600, 900)); c.freeze_bbox()
    views = views or [(nm, pose, {"bb": nm}) for nm, pose in c.view_poses().items()]
    for nm, pose, aim in views:
        c.set_pose(pose); out.append(c.render(f"{c.cid}_{nm}", **aim))
    if mp4:
        sc = c.sc; sc.render.resolution_x, sc.render.resolution_y = (640, 360) if FAST else size_mp4
        sc.eevee.taa_render_samples = 12 if FAST else 24
        seq = []
        for cl in mp4_clips:
            n = int(c.clip_len(cl) * FPS)
            base = dict(c.static_before.get(cl, {})) if hasattr(c, "static_before") else {}
            seq += [dict(base, **{cl: i / FPS}) for i in range(0, n + 1, frame_step)]
            seq += [dict(base, **{cl: c.clip_len(cl)})] * int(hold * FPS / frame_step)
        fdir = os.path.join(ROOT, "previews", "caches", "frames_" + c.cid)
        for f in (os.listdir(fdir) if os.path.isdir(fdir) else []): os.remove(os.path.join(fdir, f))
        c.render_frames(seq, fdir, c.cid)
        mp = os.path.join(PREV, f"{c.cid}_open.mp4")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", str(FPS // frame_step), "-i", os.path.join(fdir, c.cid + "_%04d.png"),
                        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", mp], check=False)
        out.append(mp)
    return out
