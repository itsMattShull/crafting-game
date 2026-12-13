"""Terrain thread: Dust Basin vegetation kit v2 (leaf cards + textured bark).
blender -b --python art/tools/terr_veg.py -- <repo_root>
Needs art/terrain/veg/{leaf_atlas,bark_albedo,bark_normal}.png (art/terrain/veg_textures.py).
Outputs art/export/terr_veg.glb + art/previews/terr_veg_preview.png. Prefix terr_ owned by the terrain thread.
Material slot 0 = bark (opaque), slot 1 = leaf atlas (alpha-cut: set alphaTest in the engine)."""
import bpy, bmesh, sys, math, random, os
from mathutils import Vector, noise

root = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '.'
bpy.ops.wm.read_factory_settings(use_empty=True)
TEX = os.path.join(root, 'art', 'terrain', 'veg')
def lerpc(a, b, t): return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))
def clamp(x, a=0.0, b=1.0): return max(a, min(b, x))

# atlas cells: (col,row) row 0 = top of image
BROAD, SMALL, PINE, DRY = (0, 0), (1, 0), (0, 1), (1, 1)
def cell_uv(cell):
    i, j = cell
    return i / 2, 1 - (j + 1) / 2, (i + 1) / 2, 1 - j / 2

class Mesh:
    def __init__(self, name):
        self.name = name; self.bm = bmesh.new()
        self.cl = self.bm.loops.layers.color.new('Col'); self.uv = self.bm.loops.layers.uv.new('UVMap')
        self.card_verts = {}  # vert -> centre
    def _face(self, verts, mat, colfn, uvs):
        f = self.bm.faces.new(verts); f.material_index = mat
        for l, uv in zip(f.loops, uvs):
            c = colfn(l.vert.co); l[self.cl] = (c[0], c[1], c[2], 1.0); l[self.uv].uv = uv
        return f
    def tube(self, pts, radii, sides, colfn, wob=0.0, vscale=1.0, spiral=0.0):
        bm = self.bm; rings = []; acc = [0.0]
        for i in range(1, len(pts)): acc.append(acc[-1] + (pts[i] - pts[i - 1]).length)
        t0 = (pts[1] - pts[0]).normalized()
        ref = Vector((0, 0, 1)) if abs(t0.z) < 0.9 else Vector((1, 0, 0))
        n = t0.cross(ref).normalized()
        for i, p in enumerate(pts):
            t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            n = (n - t * n.dot(t)).normalized(); b = t.cross(n)
            ring = []
            for k in range(sides):
                a = 2 * math.pi * k / sides + spiral * acc[i]
                r = radii[i] * (1 + wob * noise.noise(p * 2.7 + Vector((math.cos(a) * 1.3, math.sin(a) * 1.3, 0))))
                ring.append(bm.verts.new(p + (n * math.cos(a) + b * math.sin(a)) * r))
            rings.append(ring)
        for i in range(len(rings) - 1):
            for k in range(sides):
                k2 = (k + 1) % sides
                u0, u1 = k / sides * 2, (k + 1) / sides * 2
                v0, v1 = acc[i] * vscale / 2.0, acc[i + 1] * vscale / 2.0
                self._face((rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]), 0, colfn, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)])
        return rings
    def card(self, base, dirn, side, w, h, cell, centre, colfn, bend=0.0, segs=1):
        """Quad strip from base along dirn, width along `side`; UV from atlas cell. bend droops the tip."""
        bm = self.bm; u0, v0, u1, v1 = cell_uv(cell)
        dn = dirn.normalized(); sd = (side - dn * side.dot(dn)).normalized()
        cols = []
        for s in range(segs + 1):
            t = s / segs
            c = base + dn * (h * t) + Vector((0, 0, -bend * h * t * t))
            cols.append((bm.verts.new(c - sd * w / 2), bm.verts.new(c + sd * w / 2), t))
        for s in range(segs):
            a, b2 = cols[s], cols[s + 1]
            f = self._face((a[0], a[1], b2[1], b2[0]), 1, colfn,
                           [(u0, v0 + (v1 - v0) * a[2]), (u1, v0 + (v1 - v0) * a[2]), (u1, v0 + (v1 - v0) * b2[2]), (u0, v0 + (v1 - v0) * b2[2])])
        for c in cols:
            self.card_verts[c[0]] = centre; self.card_verts[c[1]] = centre
    def finish(self):
        bm = self.bm; bm.verts.ensure_lookup_table(); bm.verts.index_update()
        idx = {v.index: c for v, c in self.card_verts.items()}
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(self.name); bm.to_mesh(me); bm.free()
        for p in me.polygons: p.use_smooth = True
        nl = []
        for v in me.vertices:
            if v.index in idx:
                d = v.co - idx[v.index]; d.z = d.z * 0.7 + 0.35 * abs(d.length)  # soft sphere-ish normals, biased up
                nl.append(d.normalized())
            else: nl.append(v.normal.copy())
        try: me.normals_split_custom_set_from_vertices(nl)
        except Exception as e: print('custom normals failed', e)
        ob = bpy.data.objects.new(self.name, me); bpy.context.scene.collection.objects.link(ob); return ob

def curved(p0, dirn, length, bend, seg, seed):
    pts = [p0.copy()]; d = dirn.normalized(); p = p0.copy()
    for i in range(seg):
        d = (d + Vector((noise.noise(Vector((seed, i, 0))) * bend, noise.noise(Vector((seed, 0, i))) * bend, 0.0))).normalized()
        p = p + d * (length / seg); pts.append(p.copy())
    return pts

def bark_col(dark, light, h):
    return lambda p: lerpc(dark, light, clamp(p.z / h * 0.55 + 0.3 + 0.12 * noise.noise(p * 4)))

# ---------- dead trees: dense fractal branching, silvered bark ----------
def dead_tree(name, seed, h, depth, broken, lean):
    random.seed(seed); m = Mesh(name)
    cf = bark_col((0.28, 0.24, 0.2), (0.95, 0.88, 0.78), h * 1.2)
    pts = curved(Vector((0, 0, -0.15)), Vector((lean, 0.03, 1)), h * (0.6 if broken else 1.0), 0.3, 9, seed)
    n = len(pts); radii = [0.36 * (1 - i / (n - 1) * (0.5 if broken else 0.85)) for i in range(n)]
    radii[0] *= 1.9; radii[1] *= 1.45; radii[2] *= 1.15
    m.tube(pts, radii, 8, cf, wob=0.22, vscale=1.0 / 1.6, spiral=0.05)
    # root flares
    for r in range(5):
        a = r * 1.26 + random.random() * 0.4
        rp = [Vector((math.cos(a) * 0.15, math.sin(a) * 0.15, 0.25)), Vector((math.cos(a) * 0.7, math.sin(a) * 0.7, 0.04)), Vector((math.cos(a) * 1.3, math.sin(a) * 1.3, -0.12))]
        m.tube(rp, [0.2, 0.11, 0.05], 6, cf, wob=0.2)
    def grow(base, d, L, r, lvl, sd):
        bp = curved(base, d, L, 0.55, 4, sd)
        rr = [max(0.012, r * (1 - i / 4 * 0.85)) for i in range(5)]
        m.tube(bp, rr, 5 if r > 0.06 else 3, cf, wob=0.2, vscale=1.0 / 1.2)
        if lvl >= depth: return
        for k in range(random.randint(2, 4)):
            tt = random.uniform(0.3, 0.95); ii = min(3, int(tt * 4))
            sp = bp[ii] + (bp[ii + 1] - bp[ii]) * random.random()
            a = random.uniform(0, 2 * math.pi)
            nd = Vector((math.cos(a), math.sin(a), random.uniform(0.0, 0.7))) + (bp[-1] - bp[0]).normalized() * 0.7
            grow(sp, nd, L * random.uniform(0.45, 0.7), r * 0.55, lvl + 1, sd * 7 + k)
    for b in range(int(depth * 2 + 4)):
        t = random.uniform(0.3, 0.92); ii = min(n - 2, int(t * (n - 1)))
        sp = pts[ii] + (pts[ii + 1] - pts[ii]) * random.random()
        a = b * 2.4 + random.random(); up = random.uniform(0.15, 0.95)
        grow(sp, Vector((math.cos(a), math.sin(a), up)), h * random.uniform(0.22, 0.4) * (1.15 - t * 0.55), 0.13 * (1.1 - t * 0.4), 0, seed * 13 + b)
    return m.finish()

# ---------- broadleaf: limbs + leaf-card canopy ----------
def broadleaf(name, seed, h, spread, ncards, tint, sapling=False):
    random.seed(seed); m = Mesh(name)
    th = h * 1.0
    bcf = bark_col((0.3, 0.22, 0.16), (0.9, 0.74, 0.58), th)
    top_pts = curved(Vector((0, 0, -0.12)), Vector((0.06, 0, 1)), h * 0.58, 0.25, 8, seed)
    rad = [(0.3 if not sapling else 0.07) * (1 - i / 8 * 0.65) for i in range(9)]
    rad[0] *= 1.5 if not sapling else 1.0; rad[1] *= 1.2 if not sapling else 1.0
    m.tube(top_pts, rad, 10 if not sapling else 6, bcf, wob=0.2, vscale=1 / 1.8)
    centre = top_pts[-1] + Vector((0, 0, h * 0.2))
    limbs = []
    for i in range(7 if not sapling else 3):
        a = i * 2.4 + random.random() * 0.5
        s0 = top_pts[max(3, 8 - i // 2)]
        lp = curved(s0, (Vector((math.cos(a), math.sin(a), random.uniform(0.8, 1.5))) if i < 4 else Vector((math.cos(a) * 0.3, math.sin(a) * 0.3, 2.0))), h * random.uniform(0.3, 0.45) * (1 if not sapling else 0.6), 0.35, 5, seed + i)
        m.tube(lp, [(0.12 if not sapling else 0.03) * (1 - j / 5 * 0.8) for j in range(6)], 7 if not sapling else 4, bcf, wob=0.2, vscale=1 / 1.5)
        limbs.append(lp)
    lo, hi = tint
    def lcf(p): 
        t = clamp((p.z - (centre.z - h * 0.3)) / (h * 0.6) + 0.12 * noise.noise(p * 2.5))
        return lerpc(lo, hi, t)
    for i in range(ncards):
        lp = random.choice(limbs)
        t = random.uniform(0.12, 1.0); idx = min(4, int(t * 5)); base = lp[idx] + (lp[idx + 1] - lp[idx]) * random.random()
        outward = (base - centre); outward.z *= 0.6
        d = (outward.normalized() * 0.9 + Vector((random.uniform(-.5, .5), random.uniform(-.5, .5), random.uniform(-.1, .7)))).normalized()
        size = random.uniform(1.5, 2.4) * (spread / 2.2) * (1 if not sapling else 0.55)
        side = d.cross(Vector((random.uniform(-1, 1), random.uniform(-1, 1), random.uniform(0.2, 1)))).normalized()
        m.card(base, d, side, size * 0.85, size * 1.1, random.choice((BROAD, BROAD, SMALL)), centre, lcf, bend=0.25, segs=2)
    if not sapling:
        for i in range(ncards // 3):
            ang = random.uniform(0, 6.28); rr = random.uniform(0.0, spread * 0.55)
            base = centre + Vector((math.cos(ang) * rr, math.sin(ang) * rr, random.uniform(-h * 0.12, h * 0.2)))
            d = (Vector((math.cos(ang), math.sin(ang), 0.0)) * 0.6 + Vector((0, 0, random.uniform(0.3, 1.0)))).normalized()
            size = random.uniform(1.4, 2.2) * (spread / 2.2)
            side = d.cross(Vector((random.uniform(-1, 1), random.uniform(-1, 1), 0.4))).normalized()
            m.card(base, d, side, size * 0.85, size * 1.05, random.choice((BROAD, BROAD, SMALL)), centre, lcf, bend=0.2, segs=2)
    return m.finish()

# ---------- pine ----------
def pine(name, seed, h, rad, tiers, tint, sapling=False):
    random.seed(seed); m = Mesh(name)
    bcf = bark_col((0.28, 0.2, 0.14), (0.78, 0.6, 0.45), h)
    m.tube([Vector((0, 0, -0.12)), Vector((0.02, 0, h * 0.35)), Vector((-0.02, 0, h * 0.7)), Vector((0, 0, h))],
           [0.3 if not sapling else 0.06, 0.2 if not sapling else 0.04, 0.1 if not sapling else 0.025, 0.02], 10 if not sapling else 5, bcf, wob=0.15, vscale=1 / 1.8)
    lo, hi = tint
    centre = Vector((0, 0, h * 0.45))
    lcf = lambda p: lerpc(lo, hi, clamp(0.25 + p.z / h * 0.6 + 0.12 * noise.noise(p * 3)))
    for i in range(tiers):
        t = i / (tiers - 1); z = h * (0.12 + 0.82 * t); r = rad * (1.0 - t * 0.8) + 0.25
        nb = 11 if t < 0.8 else 7
        for k in range(nb):
            a = 2 * math.pi * k / nb + i * 0.7 + random.uniform(-0.2, 0.2)
            d = Vector((math.cos(a), math.sin(a), 0.22 + (1 - t) * 0.05))
            side = Vector((-math.sin(a), math.cos(a), 0.15))
            m.card(Vector((0, 0, z)) + d * 0.1, d, side, r * 1.0, r * 1.2, PINE, centre, lcf, bend=0.55, segs=3)
            # second layer slightly higher, narrower
            a2 = a + math.pi / nb
            d2 = Vector((math.cos(a2), math.sin(a2), 0.4)); side2 = Vector((-math.sin(a2), math.cos(a2), 0.0))
            m.card(Vector((0, 0, z + 0.12)) + d2 * 0.1, d2, side2, r * 0.8, r * 0.95, PINE, centre, lcf, bend=0.5, segs=3)
    # leader
    m.card(Vector((0, 0, h * 0.93)), Vector((0, 0, 1)), Vector((1, 0, 0)), 0.5, h * 0.12, PINE, centre, lcf, segs=2)
    m.card(Vector((0, 0, h * 0.93)), Vector((0, 0, 1)), Vector((0, 1, 0)), 0.5, h * 0.12, PINE, centre, lcf, segs=2)
    return m.finish()

def shrub(name, seed, size, n, cells, tint):
    random.seed(seed); m = Mesh(name)
    lo, hi = tint; centre = Vector((0, 0, size * 0.4))
    lcf = lambda p: lerpc(lo, hi, clamp(p.z / (size * 0.9) + 0.1 * noise.noise(p * 3)))
    bcf = bark_col((0.3, 0.22, 0.16), (0.8, 0.65, 0.5), size)
    for i in range(4):
        a = i * 1.6; m.tube([Vector((0, 0, 0)), Vector((math.cos(a) * 0.25 * size, math.sin(a) * 0.25 * size, size * 0.5))], [0.04 * size, 0.015 * size], 5, bcf)
    for i in range(n):
        a = random.uniform(0, 2 * math.pi)
        d = Vector((math.cos(a) * 0.8, math.sin(a) * 0.8, random.uniform(0.2, 1.0))).normalized()
        base = Vector((math.cos(a) * 0.12 * size, math.sin(a) * 0.12 * size, size * random.uniform(0.05, 0.35)))
        side = d.cross(Vector((random.uniform(-1, 1), random.uniform(-1, 1), 0.5))).normalized()
        m.card(base, d, side, size * 0.75, size * 0.95, random.choice(cells), centre, lcf, bend=0.45, segs=2)
    return m.finish()

def log(name, seed, L, r):
    random.seed(seed); m = Mesh(name)
    cf = bark_col((0.26, 0.22, 0.18), (0.9, 0.84, 0.74), r * 3)
    pts = [Vector((-L / 2 + L * i / 8, noise.noise(Vector((i * 0.4, seed, 0))) * 0.12, r * 0.65 + noise.noise(Vector((seed, i * 0.4, 1))) * 0.05)) for i in range(9)]
    m.tube(pts, [r * (1.35 - 0.35 * i / 8) for i in range(9)], 12, cf, wob=0.2, vscale=1 / 1.6)
    for k in range(3):
        a = random.uniform(0, 6.28); sp = pts[random.randint(2, 6)]
        m.tube([sp, sp + Vector((math.cos(a) * 0.4, math.sin(a) * 0.4, 0.3)), sp + Vector((math.cos(a) * 0.7, math.sin(a) * 0.7, 0.25))], [0.07, 0.045, 0.02], 5, cf)
    return m.finish()

G_BROAD = ((0.34, 0.5, 0.24), (1.0, 1.1, 0.62)); G_BROAD2 = ((0.4, 0.5, 0.22), (1.1, 1.08, 0.5))
G_PINE = ((0.55, 0.7, 0.55), (1.3, 1.45, 1.2)); G_SH = ((0.5, 0.65, 0.35), (1.25, 1.35, 0.8)); G_DRY = ((0.7, 0.6, 0.45), (1.4, 1.2, 0.9))
objs = [
 dead_tree('terr_dead_a', 11, 6.5, 2, False, 0.06), dead_tree('terr_dead_b', 12, 5.2, 2, True, -0.05), dead_tree('terr_dead_c', 13, 7.5, 2, False, 0.1),
 broadleaf('terr_broad_a', 21, 7.0, 2.6, 480, G_BROAD), broadleaf('terr_broad_b', 22, 6.0, 2.3, 400, G_BROAD2),
 pine('terr_pine_a', 31, 8.0, 2.4, 8, G_PINE), pine('terr_pine_b', 32, 6.2, 1.9, 7, G_PINE),
 shrub('terr_shrub_a', 41, 1.3, 36, (SMALL, BROAD), G_SH), shrub('terr_shrub_b', 42, 1.0, 30, (DRY, SMALL), G_DRY),
 log('terr_log_a', 51, 3.8, 0.3),
 broadleaf('terr_sapling_broad', 61, 2.0, 1.0, 26, G_BROAD, True), pine('terr_sapling_pine', 62, 2.2, 0.8, 5, G_PINE, True),
]

# materials
bark = bpy.data.materials.new('terr_bark'); bark.use_nodes = True
nt = bark.node_tree; b = nt.nodes['Principled BSDF']
tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = bpy.data.images.load(os.path.join(TEX, 'bark_albedo.png'))
vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'
mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs[0].default_value = 1.0
nt.links.new(tx.outputs['Color'], mix.inputs[6]); nt.links.new(vc.outputs['Color'], mix.inputs[7]); nt.links.new(mix.outputs[2], b.inputs['Base Color'])
nm = nt.nodes.new('ShaderNodeTexImage'); nm.image = bpy.data.images.load(os.path.join(TEX, 'bark_normal.png')); nm.image.colorspace_settings.name = 'Non-Color'
nn = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(nm.outputs['Color'], nn.inputs['Color']); nt.links.new(nn.outputs['Normal'], b.inputs['Normal'])
b.inputs['Roughness'].default_value = 0.92
leaf = bpy.data.materials.new('terr_leaf'); leaf.use_nodes = True
nt = leaf.node_tree; b = nt.nodes['Principled BSDF']
tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = bpy.data.images.load(os.path.join(TEX, 'leaf_atlas.png'))
vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'
mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs[0].default_value = 1.0
nt.links.new(tx.outputs['Color'], mix.inputs[6]); nt.links.new(vc.outputs['Color'], mix.inputs[7]); nt.links.new(mix.outputs[2], b.inputs['Base Color'])
nt.links.new(tx.outputs['Alpha'], b.inputs['Alpha']); b.inputs['Roughness'].default_value = 0.7
leaf.use_backface_culling = False
try: leaf.surface_render_method = 'DITHERED'
except Exception: pass
for o in objs:
    o.data.materials.append(bark); o.data.materials.append(leaf)
# layout
for i, o in enumerate(objs):
    o.location = ((i % 6) * 9.0 - 22.0, (i // 6) * -10.0 + 4.0, 0)

out = os.path.join(root, 'art', 'export'); os.makedirs(out, exist_ok=True)
kw = dict(filepath=os.path.join(out, 'terr_veg.glb'), export_format='GLB', export_attributes=True, export_apply=True)
try: bpy.ops.export_scene.gltf(export_vertex_color='ACTIVE', **kw)
except TypeError: bpy.ops.export_scene.gltf(**kw)
print('TRIS', {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs})

bpy.ops.mesh.primitive_plane_add(size=120, location=(0, 0, 0))
gm = bpy.data.materials.new('gm'); gm.use_nodes = True
gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.4, 0.28, 0.18, 1)
bpy.context.active_object.data.materials.append(gm)
sc = bpy.context.scene
sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 4.5; sun.color = (1.0, 0.82, 0.62)
so = bpy.data.objects.new('sun', sun); sc.collection.objects.link(so); so.rotation_euler = (math.radians(55), 0, math.radians(30))
cam = bpy.data.cameras.new('c'); cam.lens = 38
co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co)
co.location = (0, -52, 12); co.rotation_euler = (math.radians(80), 0, 0); sc.camera = co
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True
bg = sc.world.node_tree.nodes['Background']; bg.inputs[0].default_value = (0.6, 0.5, 0.45, 1); bg.inputs[1].default_value = 1.0
sc.render.engine = 'BLENDER_EEVEE'; sc.render.resolution_x = 1920; sc.render.resolution_y = 1080
sc.render.filepath = os.path.join(root, 'art', 'previews', 'terr_veg_preview_v3.png')
bpy.ops.render.render(write_still=True)
print('DONE')
