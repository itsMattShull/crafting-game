"""Regrowth cooked food and honey models (Matt, 2026-12-24: food must look high quality and easy to tell apart).
Uses kit_plants.py's builder (vertex AO, atlas UVs) with its own atlas and three materials: matte, glossy (honey,
glazes, berries) and glass. Origin = ground centre, +Z up. Exports art/export/<name>.glb.
Run: run_food.py -- food_honey food_honey_tart food_roast_potatoes food_stuffed_gourd"""
import bpy, math, os, random
import numpy as np
from mathutils import Vector, Matrix

_kp = os.path.join(os.path.expanduser("~/Projects/regrowth-game/art"), "tools", "kit_plants.py")
exec(compile(open(_kp).read(), _kp, "exec"), globals())

DREG = {
    "plate": (0, 0, .25, .25), "crust": (.25, 0, .5, .25), "honey": (.5, 0, .75, .25), "berry": (.75, 0, 1, .25),
    "roast": (0, .25, .25, .5), "gourd": (.25, .25, .5, .5), "mash": (.5, .25, .75, .5), "herb": (.75, .25, 1, .5),
    "label": (0, .5, .25, .75), "cloth": (.25, .5, .5, .75), "wood": (.5, .5, .75, .75), "glass": (.75, .5, .875, .75),
    "slab": (.875, .5, 1, .75),
    "flesh": (0, .75, .125, 1), "agar": (.125, .75, .25, .875), "colony": (.125, .875, .25, 1),
    "twine": (.25, .75, .375, 1), "stopper": (.375, .75, .5, .875), "granule": (.375, .875, .5, 1),
    "iron": (.5, .75, .625, 1), "fzlabel": (.625, .75, .75, 1), "stem": (.75, .75, .875, 1), "sack": (.875, .75, 1, 1),
}
MATS = ("matte", "glossy", "glass")


def food_atlas(path, N=1024):
    A = np.zeros((N, N, 3), np.float32)

    def sub(name):
        u0, v0, u1, v1 = DREG[name]
        y0, y1, x0, x1 = int(v0 * N), int(v1 * N), int(u0 * N), int(u1 * N)
        h, w = y1 - y0, x1 - x0
        V, U = np.mgrid[0:h, 0:w]
        return (y0, y1, x0, x1), V / h, U / w, (h, w)

    def C(*c): return np.array(c, np.float32)
    # plate: cream glaze, v = centre -> rim, a cobalt band near the rim
    s, V, U, sh = sub("plate"); nz = smooth_noise(sh, 6, 21)
    c = mix(C(0.86, 0.83, 0.76), C(0.93, 0.91, 0.86), nz)
    band = np.exp(-((V - 0.78) / 0.035) ** 2) + 0.6 * np.exp(-((V - 0.86) / 0.015) ** 2)
    c = mix(c, C(0.16, 0.30, 0.55), np.clip(band, 0, 1) * 0.9)
    A[s[0]:s[1], s[2]:s[3]] = c
    # pastry: golden with darker baked patches and pale flour specks
    s, V, U, sh = sub("crust"); nz = smooth_noise(sh, 5, 22); nz2 = smooth_noise(sh, 14, 23)
    c = mix(C(0.80, 0.56, 0.26), C(0.93, 0.74, 0.42), nz2)
    c = mix(c, C(0.52, 0.30, 0.11), np.clip((nz - 0.55) * 3, 0, 1) * 0.8)
    c += ((np.random.default_rng(3).random(sh) > 0.992) * 0.18)[..., None]
    A[s[0]:s[1], s[2]:s[3]] = c
    # honey: deep amber to bright gold, with slow swirls
    s, V, U, sh = sub("honey"); nz = smooth_noise(sh, 9, 24)
    A[s[0]:s[1], s[2]:s[3]] = mix(C(0.50, 0.19, 0.01), C(0.90, 0.52, 0.07), np.clip(0.25 + 0.6 * nz + 0.2 * V, 0, 1))
    # berry: deep red-purple with a dusty bloom
    s, V, U, sh = sub("berry"); nz = smooth_noise(sh, 4, 25); nz2 = smooth_noise(sh, 12, 26)
    c = mix(C(0.30, 0.02, 0.10), C(0.62, 0.07, 0.22), np.clip(0.3 + 0.6 * nz, 0, 1))
    c = mix(c, C(0.55, 0.40, 0.55), np.clip((nz2 - 0.7) * 2, 0, 1) * 0.35)
    c = mix(c, C(0.12, 0.02, 0.04), np.clip((0.12 - V) * 8, 0, 1))
    A[s[0]:s[1], s[2]:s[3]] = c
    # roast potato: golden flesh with browned, crisp edges and dark char spots
    s, V, U, sh = sub("roast"); nz = smooth_noise(sh, 5, 27); nz2 = smooth_noise(sh, 16, 28)
    c = mix(C(0.76, 0.45, 0.13), C(0.92, 0.64, 0.24), nz2)
    c = mix(c, C(0.46, 0.21, 0.06), np.clip((nz - 0.34) * 2.4, 0, 1))
    c = mix(c, C(0.16, 0.08, 0.03), np.clip((nz - 0.74) * 5, 0, 1))
    c = mix(c, C(0.98, 0.86, 0.52), np.clip((0.25 - nz) * 4, 0, 1) * 0.6)
    A[s[0]:s[1], s[2]:s[3]] = c
    # gourd skin: orange with darker grooves round it (u around)
    s, V, U, sh = sub("gourd"); nz = smooth_noise(sh, 6, 29)
    c = mix(C(0.78, 0.30, 0.04), C(0.98, 0.56, 0.12), np.clip(0.3 + 0.5 * nz + 0.3 * V, 0, 1))
    gr = np.exp(-((((U * 10) % 1) - .5) / .09) ** 2) * .4
    c = c * (1 - gr)[..., None]
    c = mix(c, C(0.42, 0.45, 0.12), np.clip((V - 0.92) * 10, 0, 1))
    A[s[0]:s[1], s[2]:s[3]] = c
    # mash: buttery cream with herb flecks
    s, V, U, sh = sub("mash"); nz = smooth_noise(sh, 8, 30)
    c = mix(C(0.86, 0.76, 0.48), C(0.96, 0.90, 0.66), nz)
    fl = np.random.default_rng(31).random(sh) > 0.985
    c = mix(c, C(0.22, 0.42, 0.12), fl * 0.9)
    A[s[0]:s[1], s[2]:s[3]] = c
    # herb leaf: u across, v along, with a pale midrib
    s, V, U, sh = sub("herb"); nz = smooth_noise(sh, 10, 32)
    c = mix(C(0.10, 0.30, 0.10), C(0.30, 0.55, 0.20), np.clip(V * 0.7 + nz * 0.4, 0, 1))
    c = mix(c, C(0.60, 0.76, 0.42), np.exp(-(np.abs(U - .5) / 0.03) ** 2) * 0.7)
    A[s[0]:s[1], s[2]:s[3]] = c
    # label: kraft paper band with a honeycomb of amber hexagons and two dark rules
    s, V, U, sh = sub("label"); nz = smooth_noise(sh, 6, 33)
    c = mix(C(0.74, 0.60, 0.40), C(0.84, 0.72, 0.52), nz)
    x = U * 14.0; y = V * 7.0 * 1.1547
    row = np.floor(y); x2 = x + 0.5 * (row % 2)
    fx = np.abs((x2 % 1) - 0.5); fy = np.abs((y % 1) - 0.5)
    hexd = np.maximum(fx * 1.0, fx * 0.5 + fy * 0.866)
    cell = (hexd < 0.38) & (V > 0.22) & (V < 0.78)
    c = mix(c, C(0.88, 0.55, 0.08), cell * 0.85)
    rules = (np.abs(V - 0.16) < 0.025) | (np.abs(V - 0.84) < 0.025)
    c = mix(c, C(0.28, 0.16, 0.06), rules * 0.9)
    A[s[0]:s[1], s[2]:s[3]] = c
    # cloth: red and cream gingham
    s, V, U, sh = sub("cloth")
    a = ((U * 16) % 1) < 0.5; b = ((V * 16) % 1) < 0.5
    k = a.astype(np.float32) + b.astype(np.float32)
    c = mix(C(0.95, 0.91, 0.84), C(0.70, 0.10, 0.10), k / 2.0)
    A[s[0]:s[1], s[2]:s[3]] = c * (0.92 + 0.08 * smooth_noise(sh, 3, 34))[..., None]
    # wood: warm grain along u
    s, V, U, sh = sub("wood"); nz = smooth_noise(sh, 20, 35)
    g = np.sin((U * 40 + nz * 6) * math.pi) * 0.5 + 0.5
    A[s[0]:s[1], s[2]:s[3]] = mix(C(0.42, 0.25, 0.12), C(0.66, 0.45, 0.25), np.clip(g * 0.6 + nz * 0.4, 0, 1))
    # slab: a board cut across the trunk, growth rings out from the centre (v)
    s, V, U, sh = sub("slab"); nz = smooth_noise(sh, 10, 39)
    g = np.sin((V * 26 + nz * 1.5) * math.pi) * 0.5 + 0.5
    c = mix(C(0.45, 0.28, 0.14), C(0.70, 0.50, 0.30), np.clip(g * 0.5 + nz * 0.5, 0, 1))
    c = mix(c, C(0.30, 0.17, 0.08), np.clip((V - 0.9) * 10, 0, 1))
    A[s[0]:s[1], s[2]:s[3]] = c
    # glass: pale, the material makes it see-through
    s, V, U, sh = sub("glass")
    A[s[0]:s[1], s[2]:s[3]] = C(0.92, 0.95, 0.94)
    # gourd flesh: bright yellow-orange, paler towards the cut
    s, V, U, sh = sub("flesh"); nz = smooth_noise(sh, 6, 36)
    A[s[0]:s[1], s[2]:s[3]] = mix(C(0.96, 0.62, 0.16), C(1.0, 0.84, 0.42), np.clip(0.3 + 0.5 * nz + 0.2 * V, 0, 1))
    # agar: pale amber jelly; colonies: golden-cream with darker cores
    s, V, U, sh = sub("agar"); nz = smooth_noise(sh, 6, 40)
    A[s[0]:s[1], s[2]:s[3]] = mix(C(0.78, 0.62, 0.30), C(0.88, 0.74, 0.42), nz)
    s, V, U, sh = sub("colony"); nz = smooth_noise(sh, 4, 41)
    A[s[0]:s[1], s[2]:s[3]] = mix(C(0.62, 0.66, 0.18), C(0.95, 0.80, 0.35), np.clip(nz * 0.8 + V * 0.4, 0, 1))
    s, V, U, sh = sub("stopper")
    A[s[0]:s[1], s[2]:s[3]] = mix(C(0.45, 0.10, 0.08), C(0.62, 0.16, 0.12), smooth_noise(sh, 4, 42))
    s, V, U, sh = sub("granule"); nz = smooth_noise(sh, 3, 43)
    c = mix(C(0.22, 0.16, 0.08), C(0.40, 0.30, 0.14), nz)
    c = mix(c, C(0.40, 0.52, 0.18), (np.random.default_rng(44).random(sh) > 0.8) * 0.8)
    A[s[0]:s[1], s[2]:s[3]] = c
    # burlap sack: woven weave
    s, V, U, sh = sub("sack"); nz = smooth_noise(sh, 8, 45)
    wv = (np.sin(U * 140) * np.sin(V * 140) * 0.5 + 0.5)
    A[s[0]:s[1], s[2]:s[3]] = mix(C(0.50, 0.38, 0.22), C(0.70, 0.57, 0.36), np.clip(wv * 0.5 + nz * 0.5, 0, 1))
    # fertilizer band: green with a pale leaf repeated around it
    s, V, U, sh = sub("fzlabel")
    c = mix(C(0.16, 0.36, 0.14), C(0.22, 0.44, 0.18), smooth_noise(sh, 5, 46))
    lu = (U * 4) % 1; lv = V
    t = np.clip((lu - 0.3) / 0.4, 0, 1)
    half = 0.32 * np.sin(np.pi * t) ** 0.8 * ((lu > 0.3) & (lu < 0.7))
    leaf = np.abs(lv - 0.5 - 0.08 * np.sin(np.pi * t)) < half
    vein = (np.abs(lv - 0.5 - 0.08 * np.sin(np.pi * t)) < 0.03) & leaf
    c = mix(c, C(0.90, 0.88, 0.62), leaf * 0.95)
    c = mix(c, C(0.28, 0.48, 0.20), vein * 1.0)
    A[s[0]:s[1], s[2]:s[3]] = c
    # twine
    s, V, U, sh = sub("twine")
    A[s[0]:s[1], s[2]:s[3]] = mix(C(0.55, 0.42, 0.24), C(0.80, 0.66, 0.44), (np.sin((U * 30 + V * 8) * math.pi) * .5 + .5))
    # iron: dark seasoned cast iron
    s, V, U, sh = sub("iron"); nz = smooth_noise(sh, 6, 37)
    A[s[0]:s[1], s[2]:s[3]] = mix(C(0.06, 0.06, 0.065), C(0.16, 0.15, 0.15), nz)
    # stem: green-brown
    s, V, U, sh = sub("stem"); nz = smooth_noise(sh, 4, 38)
    A[s[0]:s[1], s[2]:s[3]] = mix(C(0.30, 0.36, 0.12), C(0.52, 0.50, 0.24), nz)
    rgba = np.ones((N, N, 4), np.float32); rgba[..., :3] = np.clip(A, 0, 1)
    img = bpy.data.images.new("atlas_food", N, N, alpha=False)
    img.pixels = rgba.ravel(); img.filepath_raw = path; img.file_format = 'PNG'; img.save()
    return img


def food_mats(img):
    out = {}
    for key, rough in (("matte", 0.62), ("glossy", 0.16), ("glass", 0.04)):
        m = bpy.data.materials.new(f"food_{key}"); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]
        t = nt.nodes.new("ShaderNodeTexImage"); t.image = img
        vc = nt.nodes.new("ShaderNodeVertexColor"); vc.layer_name = "Color"
        mx = nt.nodes.new("ShaderNodeMix"); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1.0
        nt.links.new(t.outputs["Color"], mx.inputs[6]); nt.links.new(vc.outputs["Color"], mx.inputs[7])
        nt.links.new(mx.outputs[2], b.inputs["Base Color"])
        b.inputs["Roughness"].default_value = rough
        if key == "glass":
            b.inputs["Alpha"].default_value = 0.16
            try: m.surface_render_method = 'BLENDED'
            except Exception: pass
            try: m.blend_method = 'BLEND'
            except Exception: pass
        m.use_backface_culling = False
        out[key] = m
    return out


def smooth_prof(prof, n=4):
    """Catmull-Rom through the profile points, n steps per segment: round shoulders, no facets."""
    P = [Vector(p) for p in prof]; out = []
    for i in range(len(P) - 1):
        p0 = P[max(0, i - 1)]; p1 = P[i]; p2 = P[i + 1]; p3 = P[min(len(P) - 1, i + 2)]
        for k in range(n):
            t = k / n
            q = 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3)
            out.append((q.x, q.y))
    out.append(tuple(P[-1])); return out


class Dish(Builder):
    """Builder with the food atlas and three materials ("matte", "glossy", "glass")."""

    def uvr(self, reg, u, v):
        u0, v0, u1, v1 = DREG.get(reg, DREG["stem"]); ins = 0.004
        return (u0 + ins + u * (u1 - u0 - 2 * ins), v0 + ins + v * (v1 - v0 - 2 * ins))

    def ao(self, p, extra=1.0):
        return min(1.0, max(0.5, 0.5 + p.z * 9.0)) * extra

    def grid(self, rows, cols, P, UVf, reg, mat="matte", closed=False, aof=None):
        mi = MATS.index(mat) if mat in MATS else (1 if mat == "fruit" else 0)
        base = len(self.V)
        for i in range(rows + 1):
            for j in range(cols + 1):
                p = P(i / rows, j / cols); self.V.append(p); self.UV.append(UVf(i / rows, j / cols))
                a = aof(i / rows, j / cols, p) if aof else self.ao(p); self.C.append(a); self.MI.append(mi)
        for i in range(rows):
            for j in range(cols):
                a = base + i * (cols + 1) + j; self.F.append((a, a + 1, a + cols + 2, a + cols + 1))

    def lathe(self, prof, reg, mat="matte", sides=32, M=Matrix(), rmod=None, vmap=None):
        """Revolve a profile [(r, z), ...] about +Z. rmod(theta, t) scales the radius (flutes, ribs, scallops)."""
        n = len(prof) - 1
        acc = [0.0]
        for a, b in zip(prof, prof[1:]): acc.append(acc[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
        tot = acc[-1] or 1.0

        def P(i, j):
            k = int(round(i * n)); r, z = prof[k]; th = j * 2 * math.pi
            if rmod: r *= rmod(th, acc[k] / tot)
            return M @ Vector((r * math.cos(th), r * math.sin(th), z))
        self.grid(n, sides, P, lambda i, j: self.uvr(reg, j, vmap(acc[int(round(i * n))] / tot) if vmap else acc[int(round(i * n))] / tot), reg, mat)

    def herb_leaf(self, M, L, W, seed=0):
        self.leaf(M, L, W, serr=0.0, fold=0.18, droop=0.25, seed=seed, shape=0.6, nu=8, nv=4, reg="herb")

    def finish(self, outname, preview=True):
        me = bpy.data.meshes.new(outname)
        me.from_pydata([tuple(v) for v in self.V], [], self.F); me.update()
        uv = me.uv_layers.new(name="UVMap")
        for poly in me.polygons:
            for li, vi in zip(poly.loop_indices, poly.vertices): uv.data[li].uv = self.UV[vi]
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        ca = me.color_attributes.new("Color", 'BYTE_COLOR', 'POINT')
        T = getattr(self, "T", {})
        for i, c in enumerate(self.C):
            t = T.get(i, (1.0, 1.0, 1.0)); ca.data[i].color = (c * t[0], c * t[1], c * t[2], 1.0)
        for k in MATS: me.materials.append(self.mats[k])
        for poly, f in zip(me.polygons, self.F): poly.material_index = self.MI[f[0]]
        ob = bpy.data.objects.new(outname, me); bpy.context.scene.collection.objects.link(ob)
        # drop unused material slots so the GLB carries only what it draws
        used = sorted(set(self.MI))
        bpy.context.view_layer.objects.active = ob; ob.select_set(True)
        gl = os.path.join(ROOT, "export", outname + ".glb")
        bpy.ops.export_scene.gltf(filepath=gl, use_selection=True, export_format='GLB', export_apply=True,
                                  export_vertex_color='ACTIVE')
        dims = [round(v, 3) for v in ob.dimensions]
        if preview: _preview(outname, ob)
        return {"name": outname, "tris": len(self.F) * 2, "dims": dims, "glb": os.path.getsize(gl), "mats": used}


def glossy_tube(B, pts, r0, r1, reg, sides=6):
    n0 = len(B.MI); B.tube(pts, r0, r1, reg, sides)
    for i in range(n0, len(B.MI)): B.MI[i] = 1


# ---------------- honey jar ----------------
def food_honey(B):
    # glass jar with rounded shoulders and a lip
    B.lathe(smooth_prof([(0, 0.0), (0.034, 0.0), (0.040, 0.004), (0.042, 0.016), (0.042, 0.068), (0.039, 0.079),
             (0.032, 0.086), (0.031, 0.090), (0.033, 0.092), (0.033, 0.097)], 3), "glass", "glass", 40)
    # the honey inside, just inside the glass, with a gently domed surface
    B.lathe([(0, 0.003), (0.033, 0.003), (0.0395, 0.007), (0.0405, 0.016), (0.0405, 0.066), (0.037, 0.074),
             (0.02, 0.0755), (0, 0.076)], "honey", "glossy", 40)
    # kraft label band with honeycomb print
    B.lathe([(0.0428, 0.026), (0.0428, 0.058)], "label", "matte", 40, vmap=lambda t: 1 - t)
    # gingham cloth over the lid, scalloped hem
    B.lathe([(0, 0.103), (0.02, 0.1025), (0.034, 0.100), (0.0375, 0.095), (0.041, 0.086), (0.045, 0.079)], "cloth",
            "matte", 48, rmod=lambda th, t: 1 + t * t * (0.06 * math.sin(th * 9) + 0.03 * math.sin(th * 4 + 1)))
    # twine tied round the cloth
    ring = [Vector((math.cos(a) * 0.0355, math.sin(a) * 0.0355, 0.0915)) for a in np.linspace(0, 2 * math.pi, 33)]
    B.tube(ring, 0.0018, 0.0018, "twine", 6)
    for s in (-1, 1):
        B.tube(bez(Vector((0.035, 0.0, 0.0915)), Vector((0.045, s * 0.008, 0.088)), Vector((0.05, s * 0.012, 0.075)),
                   Vector((0.049, s * 0.016, 0.064)), 6), 0.0014, 0.0011, "twine", 5)
    # a wooden honey dipper lying beside it, its grooved head coated and dripping
    a, b = Vector((0.115, 0.055, 0.004)), Vector((0.058, -0.012, 0.012))
    B.tube([a + (b - a) * t for t in np.linspace(0, 1, 6)], 0.0032, 0.0035, "wood", 8)
    d = (b - a).normalized()
    head = b + d * 0.002
    for k in range(5):
        c = head + d * (k * 0.0055)
        Mk = Matrix.Translation(c) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        B.blob(Mk, 0.0085 if k % 2 == 0 else 0.0062, reg="wood", mat="matte", nu=14, nv=7, scale=(1, 1, 0.5))
    tip = head + d * 0.024
    B.blob(Matrix.Translation(head + d * 0.012), 0.0115, reg="honey", mat="glossy", nu=16, nv=10, scale=(1.5, 1.0, 0.75),
           noise=0.06, seed=3)
    B.blob(Matrix.Translation((tip.x - 0.003, tip.y + 0.004, 0.0015)), 0.009, reg="honey", mat="glossy", nu=14, nv=6,
           scale=(1.3, 1.0, 0.18))


# ---------------- honey berry tart ----------------
def plate(B, R=0.11, deep=0.013):
    B.lathe([(0, 0.0), (R * 0.62, 0.0), (R * 0.68, 0.003), (R * 0.88, 0.0045), (R * 0.97, deep * 0.85), (R, deep),
             (R * 0.985, deep * 1.05), (R * 0.9, deep * 0.7), (R * 0.7, 0.006), (0, 0.006)], "plate", "glossy", 48,
            vmap=lambda t: min(1.0, 2 * t) if t < 0.5 else min(1.0, 2 * (1 - t)))


def food_honey_tart(B):
    rnd = random.Random(7)
    plate(B)
    z0 = 0.006
    # fluted pastry shell
    flute = lambda th, t: 1 + (0.045 if 0.15 < t < 0.85 else 0.0) * math.cos(th * 22)
    B.lathe([(0, z0), (0.058, z0), (0.064, z0 + 0.003), (0.067, z0 + 0.012), (0.068, z0 + 0.024), (0.066, z0 + 0.028),
             (0.061, z0 + 0.028), (0.058, z0 + 0.022), (0.056, z0 + 0.019)], "crust", "matte", 66, rmod=flute)
    # honey glaze under the fruit
    B.lathe([(0.056, z0 + 0.019), (0.03, z0 + 0.021), (0, z0 + 0.0215)], "honey", "glossy", 40)
    # glossy berries, packed in rings
    for ring, (rr, n, R) in enumerate(((0.0, 1, 0.011), (0.019, 6, 0.0105), (0.038, 11, 0.0105), (0.051, 16, 0.0085))):
        for k in range(n):
            a = k * 2 * math.pi / n + ring * 0.4 + rnd.uniform(-.08, .08)
            r = R * rnd.uniform(.9, 1.1)
            p = Vector((math.cos(a) * rr, math.sin(a) * rr, z0 + 0.021 + r * 0.75 - (0.003 if ring == 3 else 0)))
            B.blob(Matrix.Translation(p) @ Matrix.Rotation(rnd.random() * 6, 4, 'Z'), r, reg="berry", mat="glossy",
                   nu=14, nv=9, noise=0.04, seed=ring * 20 + k, scale=(1, 1, 0.92))
    # honey drizzled across the top in loose loops
    for k in range(4):
        y = -0.036 + k * 0.024; pts = []
        for i in range(13):
            t = i / 12; x = -0.05 + t * 0.1
            pts.append(Vector((x, y + 0.006 * math.sin(t * 9 + k), z0 + 0.043 - 0.012 * (abs(x) / 0.05) ** 3)))
        glossy_tube(B, pts, 0.0016, 0.0013, "honey")
    # mint on top
    top = Vector((0.004, 0.002, z0 + 0.044))
    for q in range(3):
        B.herb_leaf(LM(top, q * 2.1 + 0.4, math.radians(18)), 0.024, 0.014, seed=q)


# ---------------- honey-roast potatoes ----------------
def food_roast_potatoes(B):
    rnd = random.Random(12)
    # seasoned cast-iron skillet with a handle
    B.lathe([(0, 0.0), (0.082, 0.0), (0.092, 0.004), (0.098, 0.026), (0.101, 0.03), (0.098, 0.031), (0.094, 0.028),
             (0.088, 0.008), (0.08, 0.005), (0, 0.005)], "iron", "matte", 48)
    B.tube([Vector((0.096, 0, 0.024)) + Vector((t, 0, t * 0.12)) for t in np.linspace(0, 0.1, 6)], 0.008, 0.007, "iron", 8)
    B.lathe([(0.009, 0.0), (0.0, 0.0)], "iron", "matte", 12, M=Matrix.Translation((0.19, 0, 0.036)))
    # pooled honey glaze in the pan
    B.lathe([(0, 0.0065), (0.06, 0.0062), (0.078, 0.006), (0.082, 0.0055)], "honey", "glossy", 40)
    # golden potato chunks, piled
    spots = [(0.0, 0.0, 0.0), (0.036, 0.014, 0.0), (-0.03, 0.028, 0.0), (0.01, -0.04, 0.0), (-0.04, -0.022, 0.0),
             (0.046, -0.03, 0.0), (0.018, 0.05, 0.0), (-0.058, 0.008, 0.0), (0.062, 0.016, 0.0), (-0.016, 0.062, 0.0),
             (-0.024, -0.058, 0.0), (0.03, -0.062, 0.0), (0.006, 0.014, 0.02), (-0.02, -0.012, 0.019),
             (0.028, -0.01, 0.018)]
    for q, (x, y, zl) in enumerate(spots):
        R = 0.0175 * rnd.uniform(.85, 1.12)
        Mq = Matrix.Translation((x, y, 0.006 + R * 0.72 + zl)) @ Matrix.Rotation(rnd.random() * 6, 4, 'Z') @ Matrix.Rotation(rnd.uniform(-.3, .3), 4, 'X')
        B.blob(Mq, R, reg="roast", mat="glossy", noise=0.13, seed=q + 4, nu=22, nv=12, scale=(1.3, 0.95, 0.78),
               rf=lambda th, pp: 1 - 0.12 * max(0.0, math.cos(pp)) ** 6)
    # rosemary sprigs
    for k, (x, y, a) in enumerate(((0.012, 0.03, 0.6), (-0.03, -0.035, 2.4))):
        base = Vector((x, y, 0.05)); d = Vector((math.cos(a), math.sin(a), -0.05)).normalized()
        pts = [base + d * t for t in np.linspace(0, 0.06, 7)]
        B.tube(pts, 0.0012, 0.0009, "stem", 4)
        for i in range(14):
            p = pts[1 + i % 6] + d * 0.002 * (i // 6); yaw = a + (1.2 if i % 2 else -1.2) + rnd.uniform(-.2, .2)
            B.leaf(LM(p, yaw - math.pi / 2, math.radians(25)), 0.013, 0.0022, fold=0.3, droop=0.15, seed=i, shape=0.8,
                   nu=5, nv=2, reg="herb")


# ---------------- stuffed gourd ----------------
def food_stuffed_gourd(B):
    rnd = random.Random(21)
    # round wooden board
    B.lathe([(0, 0.0), (0.118, 0.0), (0.124, 0.004), (0.123, 0.010), (0.118, 0.013), (0, 0.013)], "slab", "matte", 64,
            vmap=lambda t: min(1.0, t * 3.2) if t < 0.5 else min(1.0, (1 - t) * 3.2))
    z0 = 0.013
    ribs = lambda th, t: 1 + 0.07 * math.cos(10 * th) * math.sin(math.pi * min(1.0, t * 1.1))
    # gourd body, cut open at the top
    B.lathe(smooth_prof([(0.0, z0), (0.03, z0 + 0.001), (0.05, z0 + 0.01), (0.062, z0 + 0.028), (0.064, z0 + 0.048),
             (0.058, z0 + 0.066), (0.049, z0 + 0.077)]), "gourd", "matte", 80, rmod=ribs)
    # the cut rim and the hollow inside
    B.lathe([(0.049, z0 + 0.077), (0.043, z0 + 0.0775), (0.041, z0 + 0.070), (0.040, z0 + 0.06)], "flesh", "matte", 60,
            rmod=lambda th, t: 1 + 0.07 * math.cos(10 * th) * (1 - t))
    # honeyed potato stuffing heaped up out of it
    B.blob(Matrix.Translation((0, 0, z0 + 0.074)), 0.043, reg="mash", mat="matte", nu=30, nv=14, noise=0.10, seed=5,
           scale=(1, 1, 0.55))
    for k in range(5):
        a = k * 1.3 + 0.4; p = Vector((math.cos(a) * 0.022, math.sin(a) * 0.022, z0 + 0.094))
        B.blob(Matrix.Translation(p), 0.009, reg="mash", mat="matte", nu=10, nv=6, noise=0.15, seed=k + 9,
               scale=(1, 1, 0.7))
    # honey over the top, running down the sides of the heap
    for k in range(6):
        a = k * 1.05 + 0.2; pts = []
        for i in range(8):
            t = i / 7; r = 0.004 + 0.036 * t
            pts.append(Vector((math.cos(a + t * 0.6) * r, math.sin(a + t * 0.6) * r, z0 + 0.099 - 0.024 * t * t)))
        glossy_tube(B, pts, 0.0032, 0.0024, "honey")
    B.blob(Matrix.Translation((0, 0, z0 + 0.098)), 0.015, reg="honey", mat="glossy", nu=14, nv=7, scale=(1, 1, 0.35))
    # herbs on top
    for q in range(3):
        B.herb_leaf(LM(Vector((0.003, -0.002, z0 + 0.1)), q * 2.0 + 1, math.radians(25)), 0.02, 0.011, seed=q)
    # the cut-off cap leaning on the board beside it, with its stalk
    Mc = Matrix.Translation((0.078, -0.06, 0.03)) @ Matrix.Rotation(-0.6, 4, 'Z') @ Matrix.Rotation(1.15, 4, 'Y')
    B.lathe(smooth_prof([(0.0, 0.03), (0.02, 0.028), (0.036, 0.018), (0.042, 0.006), (0.043, 0.0)]), "gourd", "matte", 60, M=Mc,
            rmod=lambda th, t: 1 + 0.06 * math.cos(10 * th) * t)
    B.lathe([(0.043, 0.0), (0.03, 0.001), (0.0, 0.002)], "flesh", "matte", 40, M=Mc)
    B.tube([Mc @ Vector(p) for p in ((0, 0, 0.028), (0, 0, 0.04), (0.004, 0, 0.05), (0.01, 0, 0.055))], 0.0045, 0.0032,
           "stem", 6)


# ---------------- Science Bench products ----------------
def item_bacteria(B):
    # a petri dish with golden colonies, and a stoppered culture vial lying across it
    B.lathe([(0, 0.0), (0.055, 0.0), (0.056, 0.012), (0.053, 0.012), (0.052, 0.002), (0, 0.002)], "glass", "glass", 40)
    B.lathe([(0, 0.0025), (0.05, 0.0025), (0.051, 0.006), (0, 0.0062)], "agar", "glossy", 40)
    rnd = random.Random(5)
    for k in range(22):
        a = rnd.random() * 6.28; r = 0.044 * math.sqrt(rnd.random()); R = rnd.uniform(0.003, 0.0075)
        B.blob(Matrix.Translation((math.cos(a) * r, math.sin(a) * r, 0.0062)), R, reg="colony", mat="glossy", nu=10, nv=5,
               scale=(1, 1, 0.45), noise=0.1, seed=k)
    # the vial, tilted on the rim of the dish
    Mv = Matrix.Translation((0.012, -0.02, 0.026)) @ Matrix.Rotation(1.25, 4, 'Y') @ Matrix.Rotation(0.5, 4, 'X')
    B.lathe(smooth_prof([(0, -0.045), (0.009, -0.044), (0.0125, -0.038), (0.0125, 0.04), (0.0135, 0.042)], 3), "glass",
            "glass", 24, M=Mv)
    B.lathe([(0, -0.042), (0.0105, -0.038), (0.011, 0.012), (0, 0.013)], "colony", "glossy", 24, M=Mv)
    B.lathe([(0.012, 0.034), (0.0145, 0.036), (0.0145, 0.056), (0.012, 0.058), (0, 0.058)], "stopper", "matte", 24, M=Mv)
    B.lathe([(0.0128, -0.02), (0.0128, 0.016)], "glass", "matte", 24, M=Mv)
    B.lathe([(0.01285, -0.006), (0.01285, 0.0)], "iron", "matte", 24, M=Mv)


def item_fertilizer(B):
    # a plump tied sack of fertilizer with a leaf mark, a scoop and spilled granules
    # rounded-square cross-section, slumped a little, so it reads as a filled bag rather than a pot
    sq = lambda th: 1.0 / (abs(math.cos(th)) ** 4 + abs(math.sin(th)) ** 4) ** 0.25
    sack = lambda th, t: sq(th) * (1.18 if abs(math.cos(th)) > abs(math.sin(th)) else 0.9) ** 0.5 * (1 + 0.03 * math.sin(th * 5 + 2))
    B.lathe(smooth_prof([(0, 0.0), (0.05, 0.001), (0.058, 0.012), (0.06, 0.05), (0.058, 0.1), (0.05, 0.128),
                         (0.03, 0.142), (0.015, 0.148), (0.013, 0.152)]), "sack", "matte", 48, rmod=sack)
    # the gathered neck and its flare
    B.lathe(smooth_prof([(0.013, 0.152), (0.018, 0.162), (0.03, 0.172), (0.034, 0.178), (0.02, 0.177), (0, 0.175)], 3),
            "sack", "matte", 32, rmod=lambda th, t: 1 + 0.18 * t * math.sin(th * 7))
    ring = [Vector((math.cos(a) * 0.0155, math.sin(a) * 0.0155, 0.155)) for a in np.linspace(0, 2 * math.pi, 25)]
    B.tube(ring, 0.0025, 0.0025, "twine", 6)
    # printed band with a leaf
    B.lathe([(0.0605, 0.045), (0.0605, 0.09)], "fzlabel", "matte", 48, rmod=lambda th, t: sack(th, t) * 1.004,
            vmap=lambda t: 1 - t)
    # spilled granules and a little scoop
    rnd = random.Random(9)
    for k in range(26):
        a = rnd.uniform(-1.2, 0.4); r = rnd.uniform(0.075, 0.11)
        B.blob(Matrix.Translation((math.cos(a) * r, math.sin(a) * r, 0.003)), rnd.uniform(0.003, 0.005), reg="granule",
               mat="matte", nu=6, nv=4, noise=0.2, seed=k)
    Ms = Matrix.Translation((0.095, -0.06, 0.012)) @ Matrix.Rotation(-0.7, 4, 'Z') @ Matrix.Rotation(0.12, 4, 'Y')
    B.lathe([(0, 0.0), (0.022, 0.003), (0.026, 0.018), (0.024, 0.019), (0.02, 0.005), (0, 0.003)], "iron", "matte", 24, M=Ms)
    B.blob(Ms @ Matrix.Translation((0, 0, 0.012)), 0.019, reg="granule", mat="matte", nu=14, nv=6, noise=0.15, seed=3,
           scale=(1, 1, 0.35))
    B.tube([Ms @ Vector((0.024 + t, 0, 0.012)) for t in np.linspace(0, 0.05, 4)], 0.004, 0.0035, "wood", 6)


# ---------------- Hen Coop: eggs, feathers and egg dishes (Matt, 2026-12-24) ----------------
def paint(B, n0, fn):
    """Tint the vertices made since n0 (the atlas texel is multiplied by the vertex colour): fn(p) -> rgb."""
    if not hasattr(B, "T"): B.T = {}
    for i in range(n0, len(B.V)): B.T[i] = fn(B.V[i])


SHELL_BROWN, SHELL_CREAM = (0.62, 0.38, 0.2), (0.95, 0.85, 0.68)


def egg(B, M, R=0.021, col=SHELL_BROWN, seed=0):
    """A whole egg, its pointed end up the local +Z, speckled."""
    n0 = len(B.V)
    B.blob(M, R, reg="glass", mat="matte", nu=22, nv=14, scale=(1, 1, 1.28), rf=lambda th, pp: 1 + 0.09 * math.cos(pp),
           aoextra=lambda v: 0.75 + 0.25 * v)
    rnd = random.Random(seed)
    def f(p):
        k = rnd.random()
        sp = 0.82 if k > 0.93 else (0.92 if k > 0.85 else 1.0)
        return tuple(c * sp for c in col)
    paint(B, n0, f)


def fried_egg(B, c, R=0.036, seed=0, yolk=True):
    """A fried egg: a frilly white with a crisp golden edge and a glossy domed yolk."""
    n0 = len(B.V)
    rnd = random.Random(seed); ph = [rnd.random() * 6 for _ in range(3)]
    edge = lambda th: 1 + 0.12 * math.sin(th * 3 + ph[0]) + 0.06 * math.sin(th * 7 + ph[1]) + 0.03 * math.sin(th * 13 + ph[2])
    B.lathe([(0, 0.0045), (R * 0.45, 0.0042), (R * 0.85, 0.003), (R * 0.97, 0.0016), (R, 0.0)], "glass", "glossy", 48,
            M=Matrix.Translation(c), rmod=lambda th, t: edge(th) if t > 0.3 else 1 + (edge(th) - 1) * t / 0.3)
    def f(p):
        d = math.hypot(p.x - c[0], p.y - c[1]) / R
        g = min(1.0, max(0.0, (d - 0.78) / 0.25))
        return (0.99 - 0.18 * g, 0.98 - 0.36 * g, 0.95 - 0.62 * g)
    paint(B, n0, f)
    if yolk:
        B.blob(Matrix.Translation((c[0] + 0.004, c[1] - 0.003, c[2] + 0.005)), R * 0.36, reg="flesh", mat="glossy", nu=20,
               nv=10, scale=(1, 1, 0.62), aoextra=lambda v: 0.85 + 0.15 * v)
        paint(B, len(B.V) - 21 * 11, lambda p: (1.0, 0.86, 0.45))


def skillet(B):
    B.lathe([(0, 0.0), (0.082, 0.0), (0.092, 0.004), (0.098, 0.026), (0.101, 0.03), (0.098, 0.031), (0.094, 0.028),
             (0.088, 0.008), (0.08, 0.005), (0, 0.005)], "iron", "matte", 48)
    B.tube([Vector((0.096, 0, 0.024)) + Vector((t, 0, t * 0.12)) for t in np.linspace(0, 0.1, 6)], 0.008, 0.007, "iron", 8)
    B.lathe([(0.009, 0.0), (0.0, 0.0)], "iron", "matte", 12, M=Matrix.Translation((0.19, 0, 0.036)))


def chives(B, rnd, n, z, spread=0.05):
    for k in range(n):
        a = rnd.random() * 6.28; r = spread * math.sqrt(rnd.random()); L = rnd.uniform(0.006, 0.01); b = rnd.random() * 6.28
        p = Vector((math.cos(a) * r, math.sin(a) * r, z)); d = Vector((math.cos(b), math.sin(b), 0)) * L
        B.tube([p - d / 2, p + d / 2], 0.0012, 0.0012, "herb", 5)


def item_egg(B):
    # a nest of dry straw with three eggs in it
    rnd = random.Random(4)
    for k in range(70):
        a = rnd.random() * 6.28; r = rnd.uniform(0.035, 0.062); h = rnd.uniform(0.0, 0.026) * (r - 0.03) / 0.032
        pts = []
        for i in range(7):
            t = i / 6; aa = a + t * rnd.uniform(0.6, 1.1)
            pts.append(Vector((math.cos(aa) * r, math.sin(aa) * r, 0.003 + h + 0.004 * math.sin(t * 3 + k))))
        B.tube(pts, 0.0016, 0.0012, "twine", 4)
    B.lathe([(0, 0.0), (0.05, 0.0), (0.056, 0.008), (0.04, 0.009), (0, 0.01)], "twine", "matte", 32)
    for k, (x, y, rz, ry, col) in enumerate(((-0.014, 0.008, 0.3, 0.25, SHELL_BROWN), (0.016, 0.012, 1.4, -0.3, SHELL_BROWN),
                                             (0.0, -0.017, 2.6, 0.55, SHELL_CREAM))):
        M = Matrix.Translation((x * 1.1, y * 1.1, 0.026 - abs(ry) * 0.008)) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(ry, 4, 'Y')
        egg(B, M, 0.0172, col, seed=k)
    # a curl of down caught in the straw
    n0 = len(B.V)
    B.leaf(LM(Vector((0.04, -0.03, 0.022)), 2.2, math.radians(-10)), 0.03, 0.014, serr=0.5, nser=11, fold=0.1, droop=0.2,
           seed=2, shape=0.7, nu=10, nv=4, reg="glass")
    paint(B, n0, lambda p: (0.86, 0.6, 0.36))


def feather(B, base, yaw, L, W, cols, seed=0, curl=0.25, lift=0.0):
    """A contour feather lying flat: quill and shaft, two vanes with a little separation, coloured base -> tip."""
    d = Vector((math.cos(yaw), math.sin(yaw), 0)); sdir = Vector((-d.y, d.x, 0))
    shaft = [base + d * (L * t) + sdir * (curl * L * 0.15 * t * t) + Vector((0, 0, 0.004 + 0.006 * math.sin(math.pi * t) + lift * L * t))
             for t in np.linspace(0, 1, 10)]
    n0 = len(B.V)
    B.tube(shaft, 0.0018, 0.0006, "glass", 5)
    paint(B, n0, lambda p: (0.92, 0.86, 0.72))
    for side in (-1, 1):
        n0 = len(B.V)
        rnd = random.Random(seed * 3 + side)
        def P(t, s, side=side):
            t = 0.14 + 0.86 * t
            i = min(8, int(t * 9)); f = t * 9 - i
            q = shaft[i].lerp(shaft[i + 1], f)
            w = W / 2 * (math.sin(math.pi * min(1.0, t * 1.03)) ** 0.55) * (1.0 if side > 0 else 0.8) * (1 - 0.25 * t ** 6)
            notch = 1 - 0.35 * max(0.0, math.sin(t * 17 + seed + side * 1.7)) ** 16
            off = sdir * side * w * s * notch - d * (W * 0.25 * s * s)
            return q + off + Vector((0, 0, -0.0035 * s * s))
        B.grid(26, 4, lambda i, j: P(i, j), lambda i, j: B.uvr("glass", j, i), "glass", "matte",
               aof=lambda i, j, p: 0.82 + 0.18 * (1 - j))
        def f(p):
            t = max(0.0, min(1.0, (p - base).dot(d) / L))
            for k in range(len(cols) - 1):
                t0, c0 = cols[k]; t1, c1 = cols[k + 1]
                if t <= t1:
                    u = (t - t0) / max(1e-6, t1 - t0); return tuple(0.75 * (a + (b - a) * u) for a, b in zip(c0, c1))
            return cols[-1][1]
        paint(B, n0, f)


def item_feather(B):
    RUSSET = [(0.0, (0.85, 0.72, 0.5)), (0.18, (0.42, 0.17, 0.05)), (0.6, (0.32, 0.1, 0.025)), (0.8, (0.26, 0.08, 0.02)),
              (0.86, (0.05, 0.03, 0.02)), (0.93, (0.05, 0.03, 0.02)), (1.0, (0.6, 0.34, 0.08))]
    TEAL = [(0.0, (0.9, 0.84, 0.7)), (0.25, (0.22, 0.18, 0.14)), (0.65, (0.06, 0.12, 0.12)), (1.0, (0.1, 0.42, 0.4))]
    feather(B, Vector((-0.07, -0.035, 0.0)), 0.5, 0.15, 0.05, RUSSET, seed=1, curl=0.3, lift=0.18)
    feather(B, Vector((-0.05, 0.035, 0.0)), -0.3, 0.115, 0.034, TEAL, seed=2, curl=-0.35, lift=0.05)


def food_fried_eggs(B):
    rnd = random.Random(31)
    skillet(B)
    # a film of butter, two fried eggs, cracked pepper and chives
    fried_egg(B, (-0.028, 0.014, 0.0052), 0.048, seed=1)
    fried_egg(B, (0.03, -0.02, 0.0056), 0.046, seed=2)
    for k in range(26):
        a = rnd.random() * 6.28; r = 0.06 * math.sqrt(rnd.random())
        B.blob(Matrix.Translation((math.cos(a) * r, math.sin(a) * r, 0.0115)), 0.0013, reg="iron", mat="matte", nu=5, nv=3)
    chives(B, rnd, 16, 0.0115)


def food_egg_hash(B):
    rnd = random.Random(33)
    plate(B)
    z0 = 0.006
    # a heap of crisp potato cubes, a fried egg on top, herbs
    for q in range(22):
        a = rnd.random() * 6.28; r = 0.055 * math.sqrt(rnd.random()); R = 0.0115 * rnd.uniform(0.85, 1.15)
        h = z0 + R * 0.7 + (0.012 if r < 0.03 else 0.0) * rnd.random()
        Mq = Matrix.Translation((math.cos(a) * r, math.sin(a) * r, h)) @ Matrix.Rotation(rnd.random() * 6, 4, 'Z')
        B.blob(Mq, R, reg="roast", mat="glossy", noise=0.08, seed=q, nu=14, nv=8, scale=(1.1, 1.0, 0.85),
               rf=lambda th, pp: 1 / max(0.7, (abs(math.cos(th)) ** 3 + abs(math.sin(th)) ** 3) ** (1 / 3)))
    fried_egg(B, (0.004, -0.004, z0 + 0.026), 0.036, seed=4)
    for q in range(4):
        B.herb_leaf(LM(Vector((-0.03 + q * 0.02, 0.035 - q * 0.012, z0 + 0.024)), q * 1.7, math.radians(20)), 0.016, 0.009, seed=q)
    chives(B, rnd, 12, z0 + 0.034, 0.03)


def food_egg_custard(B):
    rnd = random.Random(35)
    # a fluted cream ramekin of baked honey custard, a honey glaze, berries and mint
    flute = lambda th, t: 1 + (0.03 if 0.1 < t < 0.9 else 0.0) * math.cos(th * 20)
    B.lathe(smooth_prof([(0, 0.0), (0.042, 0.0), (0.046, 0.003), (0.047, 0.012), (0.048, 0.04), (0.05, 0.047),
             (0.047, 0.049), (0.043, 0.046), (0.042, 0.04)], 3), "plate", "glossy", 60, rmod=flute,
            vmap=lambda t: 0.3)
    n0 = len(B.V)
    B.lathe([(0.042, 0.04), (0.03, 0.0415), (0, 0.042)], "mash", "matte", 40)
    paint(B, n0, lambda p: (1.05, 1.0, 0.7))
    B.lathe([(0.017, 0.0422), (0.01, 0.0426), (0, 0.0428)], "honey", "glossy", 32)
    for k in range(3):
        a = k * 2.1 + 0.4
        B.blob(Matrix.Translation((math.cos(a) * 0.011, math.sin(a) * 0.011, 0.0505)), 0.008, reg="berry", mat="glossy",
               nu=14, nv=9, noise=0.04, seed=k)
    for q in range(2):
        B.herb_leaf(LM(Vector((-0.004, 0.003, 0.055)), q * 2.6 + 0.5, math.radians(18)), 0.02, 0.012, seed=q)
    # a spoon resting beside it
    n0 = len(B.V)
    a, b = Vector((0.12, -0.035, 0.003)), Vector((0.06, -0.045, 0.004))
    B.tube([a + (b - a) * t for t in np.linspace(0, 1, 5)], 0.0028, 0.0022, "iron", 6)
    B.blob(Matrix.Translation((0.048, -0.047, 0.004)), 0.011, reg="iron", mat="glossy", nu=14, nv=7, scale=(1.4, 1.0, 0.3))
    paint(B, n0, lambda p: (5.0, 5.0, 5.2))


FOOD = {"item_bacteria": item_bacteria, "item_fertilizer": item_fertilizer, "food_honey": food_honey, "food_honey_tart": food_honey_tart, "food_roast_potatoes": food_roast_potatoes,
        "food_stuffed_gourd": food_stuffed_gourd, "item_egg": item_egg, "item_feather": item_feather,
        "food_fried_eggs": food_fried_eggs, "food_egg_hash": food_egg_hash, "food_egg_custard": food_egg_custard}


def run_food(name):
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    os.makedirs(os.path.join(ROOT, "src", "tex"), exist_ok=True)
    img = bpy.data.images.get("atlas_food") or food_atlas(os.path.join(ROOT, "src", "tex", "atlas_food.png"))
    B = Dish(name, "food", food_mats(img)); FOOD[name](B)
    return B.finish(name)
