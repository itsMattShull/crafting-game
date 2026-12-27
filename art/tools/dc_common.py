"""Drowned City building helpers (prefix dc_), on top of fs_common.Site and lm_common. Run the dc_*.py scripts
with the bpy module (or a headless Blender): DC_FAST=1 python dc_ferry.py [--shots]. Z-up metres, x = map east,
y = map north. A model's z = 0 is its landmark's floor `level` (sim/landmark-data.ts), so local z = world y - level.

Node names the game reads are the Frost Spine ones (see fs_common.py): *_ext, *_int, *_props, *_glass, *_lights,
col_*, adoor_l_* / adoor_r_*, plus dc_beacon* (a lamp the game blinks, never solid).
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
FAST = bool(os.environ.get("DC_FAST"))
if FAST:
    os.environ["FS_FAST"] = "1"
    os.environ["LM_FAST"] = "1"

import bpy
import bmesh
from mathutils import Matrix, Vector

import lm_common
from lm_common import ROOT, aged_bake, make_mat
from fs_common import Site, srgb, snoise

SHOTS = "--shots" in sys.argv
TAU = math.tau

# name -> (hex, roughness, metallic). A painted city: brick, brass and red steel, livelier than the first two zones.
PALETTE = {
    "brick_red": ("#a8503a", 0.9, 0.0),
    "brick_ochre": ("#c08a45", 0.9, 0.0),
    "brick_rose": ("#b06a62", 0.9, 0.0),
    "brick_teal": ("#3f7f7a", 0.85, 0.0),
    "brick_cream": ("#c9b893", 0.9, 0.0),
    "brick_blue": ("#4d6d94", 0.88, 0.0),
    "tile_teal": ("#2f8f8a", 0.35, 0.0),
    "tile_cream": ("#d9d2bd", 0.35, 0.0),
    "tile_blue": ("#2e5f8f", 0.35, 0.0),
    "tile_green": ("#4f7a4a", 0.4, 0.0),
    "slate": ("#54606c", 0.75, 0.05),
    "slate_red": ("#8c4a38", 0.8, 0.0),
    "stone_pale": ("#b3ab9a", 0.9, 0.0),
    "marble": ("#cfc8b8", 0.3, 0.0),
    "red_steel": ("#b23a2a", 0.55, 0.45),
    "copper": ("#4f9a86", 0.6, 0.35),  # weathered copper roofs
    "brass_bright": ("#c89a3e", 0.32, 0.85),
    "asphalt": ("#46464a", 0.95, 0.0),
    "soil": ("#3d2d1e", 0.98, 0.0),
    "leaf": ("#5f9a3a", 0.75, 0.0),
    "leaf_dark": ("#3f7430", 0.8, 0.0),
    "bark": ("#6d6458", 0.95, 0.0),
    "latex": ("#e6ddc4", 0.5, 0.0),
    "car_blue": ("#3b6a9c", 0.4, 0.55),
    "car_red": ("#a63d32", 0.4, 0.55),
    "car_yellow": ("#d0a03a", 0.4, 0.55),
    "car_green": ("#4d8268", 0.4, 0.55),
    "train": ("#c8553a", 0.45, 0.4),
}


def _strip(*_a, **_k):
    return None


class City(Site):
    """A Drowned City building: the Frost Spine builder without the snow, with the city's paint and algae."""

    @staticmethod
    def flat_walls(o):
        """Flat-shade the big flat faces of a rounded block, so smoothing across its bevel does not streak them."""
        for p in o.data.polygons:
            n = p.normal
            if max(abs(n.x), abs(n.y), abs(n.z)) > 0.999:
                p.use_smooth = False
                continue
            vs = [o.data.vertices[i].co for i in p.vertices]
            perimeter = sum((vs[i] - vs[i - 1]).length for i in range(len(vs)))
            if perimeter and 2 * p.area / perimeter > 0.7:
                p.use_smooth = False

    def box(self, group, size, loc, mat, r=0.0, rot=(0, 0, 0), seg=None):
        o = super().box(group, size, loc, mat, r, rot, seg)
        if r > 0:
            self.flat_walls(o)
        return o

    def finish_shell(self, body, in_mats, ext="ext", inner="int"):
        body.data.update()
        self.flat_walls(body)
        return super().finish_shell(body, in_mats, ext, inner)

    def __init__(self, name, level, seed=1):
        super().__init__(name, seed=seed)
        self.level = level
        for key, (hexv, rough, metal) in PALETTE.items():
            self.M[key] = make_mat("dc_" + key, srgb(hexv), rough, metal)
        self.M["glass"] = self._glass()
        self.M["pane"] = make_mat("dc_pane", (0.45, 0.78, 0.72), 0.06, 0.0, alpha=0.16)
        self.M["map_lit"] = make_mat("e_map", (0.2, 0.9, 0.55), 0.3, 0, (0.1, 0.9, 0.45), 2.2)
        lm_common.ALGAE_Z = -level  # world height 0, the old high water

    # no snow in the city: fs_common's doors, windows and roofs ask for it
    snow_cap = _strip
    snow_strip = _strip
    icicles = _strip

    def _glass(self):
        """A city window: green-tinted, smeared with silt along the bottom."""
        if "g_dc_glass" in bpy.data.materials:
            return bpy.data.materials["g_dc_glass"]
        import numpy as np

        size = 128
        y, x = np.mgrid[0:size, 0:size].astype(np.float32) / (size - 1)
        rng = np.random.default_rng(9)
        grain = rng.random((size, size)).astype(np.float32)
        smear = np.clip((0.3 - y) / 0.3, 0, 1) * (0.6 + 0.4 * grain)
        rgba = np.zeros((size, size, 4), np.float32)
        rgba[..., 0] = 0.07 + 0.12 * smear
        rgba[..., 1] = 0.20 + 0.08 * smear
        rgba[..., 2] = 0.20 - 0.04 * smear
        rgba[..., 3] = 0.34 + 0.45 * smear
        img = bpy.data.images.new("dc_glass", size, size, alpha=True)
        img.pixels.foreach_set(rgba.ravel())
        img.pack()
        m = bpy.data.materials.new("g_dc_glass")
        m.use_nodes = True
        nt = m.node_tree
        b = nt.nodes["Principled BSDF"]
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = img
        nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
        nt.links.new(t.outputs["Alpha"], b.inputs["Alpha"])
        b.inputs["Roughness"].default_value = 0.08
        try:
            m.surface_render_method = "BLENDED"
        except Exception:
            pass
        return m

    # ------------------------------------------------------------------ floors, walls, roofs
    def slab(self, rect, top, mat, holes=(), thick=0.25, group="int"):
        """A floor over rect = (x0, x1, y0, y1) with its top at `top`, leaving rectangular holes open."""
        x0, x1, y0, y1 = rect
        if x1 - x0 < 0.02 or y1 - y0 < 0.02:
            return
        for i, (hx0, hx1, hy0, hy1) in enumerate(holes):
            if hx1 <= x0 or hx0 >= x1 or hy1 <= y0 or hy0 >= y1:
                continue
            rest = holes[i + 1:]
            cx0, cx1 = max(x0, hx0), min(x1, hx1)
            self.slab((x0, cx0, y0, y1), top, mat, rest, thick, group)
            self.slab((cx1, x1, y0, y1), top, mat, rest, thick, group)
            self.slab((cx0, cx1, y0, max(y0, hy0)), top, mat, rest, thick, group)
            self.slab((cx0, cx1, min(y1, hy1), y1), top, mat, rest, thick, group)
            return
        self.box(group, (x1 - x0, y1 - y0, thick), ((x0 + x1) / 2, (y0 + y1) / 2, top - thick / 2), mat)

    def wall(self, a, b, z0, z1, mat, t=0.4, openings=(), group="ext", r=0.06):
        """A straight wall from a to b (x, y), z0..z1, with openings [(u0, u1, zlo, zhi)], u metres from a."""
        a, b = Vector((a[0], a[1], 0)), Vector((b[0], b[1], 0))
        d = b - a
        length = d.length
        d.normalize()
        yaw = math.atan2(d.y, d.x)

        def piece(u0, u1, lo, hi):
            if u1 - u0 < 0.05 or hi - lo < 0.05:
                return
            p = a + d * ((u0 + u1) / 2)
            self.box(group, (u1 - u0, t, hi - lo), (p.x, p.y, (lo + hi) / 2), mat, r=min(r, (u1 - u0) * 0.3), rot=(0, 0, yaw))

        cuts = sorted({0.0, length, *[min(length, max(0.0, v)) for o in openings for v in o[:2]]})
        for u0, u1 in zip(cuts, cuts[1:]):
            mid = (u0 + u1) / 2
            spans = sorted((o[2], o[3]) for o in openings if o[0] < mid < o[1])
            z = z0
            for lo, hi in spans:
                piece(u0, u1, z, min(lo, z1))
                z = max(z, hi)
            piece(u0, u1, z, z1)

    def arch(self, face, at, sill, w, h, frame="stone_pale", group="ext", out=0.04, r=0.09):
        """A raised surround round an arched opening whose straight sides rise h - w/2 from the sill."""
        tg, n = self._face_frame(face, *at)
        base = Vector((at[0], at[1], 0)) + n * out
        spring = sill + h - w / 2
        pts = [base - tg * (w / 2) + Vector((0, 0, sill))]
        for i in range(13):
            a = math.pi - math.pi * i / 12
            pts.append(base + tg * (math.cos(a) * w / 2) + Vector((0, 0, spring + math.sin(a) * w / 2)))
        pts.append(base + tg * (w / 2) + Vector((0, 0, sill)))
        self.tube(group, pts, r, frame, 8)
        key = base + Vector((0, 0, sill + h + 0.02))
        sx, sy = (0.28, 0.2) if face in "SN" else (0.2, 0.28)
        self.box(group, (sx, sy, 0.36), (key.x, key.y, key.z), frame, r=0.05)

    def arch_window(self, body, face, at, w, h, sill, depth=0.3, frame="stone_pale", bars="steel_dark",
                    glass=True, broken=False, group="ext"):
        """A tall round-headed window cut through body, set back in the wall."""
        tg, n = self._face_frame(face, *at)
        spring = sill + h - w / 2
        p = Vector((at[0], at[1], 0)) - n * (depth / 2)
        sx, sy = (w, 1.8) if face in "SN" else (1.8, w)
        self.cut(body, self.box(None, (sx, sy, spring - sill), (p.x, p.y, (sill + spring) / 2), bars))
        rot = (math.pi / 2, 0, 0) if face in "SN" else (0, math.pi / 2, 0)
        axis = Vector((0, 1, 0)) if face in "SN" else Vector((1, 0, 0))
        start = Vector((p.x, p.y, spring)) + axis * (0.9 if face in "SN" else -0.9)
        self.cut(body, self.cyl(None, w / 2, 1.8, (start.x, start.y, start.z), bars, seg=24, rot=rot))
        self.arch(face, at, sill, w, h, frame, group)
        self.wall_box(group, face, at, 0, 0.05, sill - 0.08, (w + 0.34, 0.26, 0.14), frame, r=0.04)
        for u in (-w / 6, w / 6):
            top = spring + math.sqrt(max(0.0, (w / 2) ** 2 - u * u)) - 0.05
            self.wall_box(group, face, at, u, -0.14, (sill + top) / 2, (0.05, 0.08, top - sill), bars, r=0.012)
        for z in (sill + (spring - sill) * 0.5, spring):
            self.wall_box(group, face, at, 0, -0.14, z, (w - 0.06, 0.08, 0.06), bars, r=0.012)
        if glass and not broken:
            self.pane(face, (at[0] - n.x * 0.18, at[1] - n.y * 0.18), (sill + spring) / 2, w - 0.08, spring - sill - 0.08)
        elif broken:
            # a few shards left in the lower corners
            for s in (-1, 1):
                self.pane(face, (at[0] - n.x * 0.18 + tg.x * s * w * 0.3, at[1] - n.y * 0.18 + tg.y * s * w * 0.3),
                          sill + 0.3, w * 0.28, 0.55)

    def cornice(self, rect, z, mat="stone_pale", out=0.18, h=0.22, group="ext"):
        """A moulded band round a rectangular block at height z."""
        x0, x1, y0, y1 = rect
        for (cx, cy, sx, sy) in (((x0 + x1) / 2, y0 - out / 2 + 0.05, x1 - x0 + out * 2, out + 0.1),
                                 ((x0 + x1) / 2, y1 + out / 2 - 0.05, x1 - x0 + out * 2, out + 0.1),
                                 (x0 - out / 2 + 0.05, (y0 + y1) / 2, out + 0.1, y1 - y0),
                                 (x1 + out / 2 - 0.05, (y0 + y1) / 2, out + 0.1, y1 - y0)):
            self.box(group, (sx, sy, h), (cx, cy, z), mat, r=0.05)

    def parapet(self, rect, z, mat, h=1.0, t=0.28, gaps=(), group="ext", cap="stone_pale"):
        """A low wall round a flat roof. gaps = [(face, u0, u1)] with u from the face's west or south end."""
        x0, x1, y0, y1 = rect
        sides = {"S": ((x0, y0 + t / 2), (x1, y0 + t / 2)), "N": ((x0, y1 - t / 2), (x1, y1 - t / 2)),
                 "W": ((x0 + t / 2, y0), (x0 + t / 2, y1)), "E": ((x1 - t / 2, y0), (x1 - t / 2, y1))}
        for face, (a, b) in sides.items():
            open_ = [(u0, u1, z, z + h + 1) for f, u0, u1 in gaps if f == face]
            self.wall(a, b, z, z + h, mat, t, open_, group)
            self.wall(a, b, z + h, z + h + 0.1, cap, t + 0.08, open_, group, r=0.03)

    def column(self, x, y, z0, z1, r=0.34, mat="stone_pale", group="ext"):
        h = z1 - z0
        self.lathe(group, [(0, 0), (r * 1.45, 0), (r * 1.45, 0.18), (r * 1.15, 0.3), (r, 0.42), (r * 0.86, h - 0.45),
                           (r * 1.2, h - 0.2), (r * 1.4, h - 0.16), (r * 1.4, h), (0, h)], mat, (x, y, z0), 16)

    def plank_bridge(self, a, b, w=1.8, posts_to=None, rail=True):
        """A plank walk from a to b (x, y, z), with a smooth collision ramp, rope rails and posts below."""
        a, b = Vector(a), Vector(b)
        d = b - a
        flat = Vector((d.x, d.y, 0))
        run = flat.length
        fd = flat.normalized()
        side = Vector((-fd.y, fd.x, 0)) * (w / 2)
        yaw = math.atan2(fd.y, fd.x)
        n = max(2, int(run / 0.34))
        for i in range(n):
            p = a.lerp(b, (i + 0.5) / n)
            self.box("ext", (run / n - 0.04, w + self.rng.uniform(-0.08, 0.1), 0.07),
                     (p.x, p.y, p.z - 0.035 + self.rng.uniform(-0.008, 0.008)),
                     self.rng.choice(["wood", "wood", "wood_pale", "wood_dark"]), r=0.015,
                     rot=(0, -math.atan2(d.z, run), yaw + self.rng.uniform(-0.02, 0.02)))
        for s in (-1, 1):
            self.tube("ext", [a + side * s * 0.82 + Vector((0, 0, -0.16)), b + side * s * 0.82 + Vector((0, 0, -0.16))],
                      0.09, "wood_dark", 8)
        self.col_quad([a - side, a + side, b + side, b - side], thick=0.22)
        if rail:
            m = max(1, int(run / 2.4))
            for s in (-1, 1):
                posts = [a.lerp(b, i / m) + side * s for i in range(m + 1)]
                for p in posts:
                    self.tube("ext", [p + Vector((0, 0, -0.1)), p + Vector((0, 0, 0.95))], 0.04, "wood_dark", 6)
                for p, q in zip(posts, posts[1:]):
                    mid = (p + q) / 2
                    self.tube("ext", [p + Vector((0, 0, 0.9)), mid + Vector((0, 0, 0.72)), q + Vector((0, 0, 0.9))],
                              0.018, "canvas", 5)
        if posts_to is not None:
            m = max(1, int(run / 7))
            for i in range(1, m + 1):
                p = a.lerp(b, i / (m + 1))
                for s in (-1, 1):
                    self.tube("ext", [(p.x + side.x * s * 0.8, p.y + side.y * s * 0.8, posts_to),
                                      (p.x + side.x * s * 0.7, p.y + side.y * s * 0.7, p.z - 0.1)], 0.13, "wood_dark", 8)

    def grapple_post(self, x, y, z, mat="brass_bright"):
        """The bright ring a Grapple line bites on (render/grapple.ts aims 0.6 m above its foot)."""
        self.cyl("ext", 0.07, 0.6, (x, y, z), "steel_dark", 10)
        self.lathe("ext", [(0, 0), (0.2, 0), (0.18, 0.06), (0, 0.08)], "steel_dark", (x, y, z), 14)
        ring = [(x + math.cos(TAU * i / 16) * 0.17, y, z + 0.62 + math.sin(TAU * i / 16) * 0.17) for i in range(17)]
        self.tube("lights", ring, 0.03, "amber", 8)
        ring2 = [(x, y + math.cos(TAU * i / 16) * 0.17, z + 0.62 + math.sin(TAU * i / 16) * 0.17) for i in range(17)]
        self.tube("ext", ring2, 0.022, mat, 6)

    def lantern_post(self, x, y, z, h=2.6, group="ext"):
        self.lathe(group, [(0, 0), (0.17, 0), (0.13, 0.14), (0.06, 0.24), (0.045, h - 0.3), (0, h - 0.3)], "steel_dark", (x, y, z), 12)
        self.lathe(group, [(0.03, 0.0), (0.17, 0.02), (0.15, 0.05), (0.0, 0.14)], "brass", (x, y, z + h), 14)
        self.ico("lights", 0.11, (x, y, z + h - 0.12), "amber", scale=(1, 1, 1.3), sub=2)
        for a in range(4):
            ang = a * math.pi / 2 + 0.4
            self.tube(group, [(x + math.cos(ang) * 0.13, y + math.sin(ang) * 0.13, z + h - 0.3),
                              (x + math.cos(ang) * 0.13, y + math.sin(ang) * 0.13, z + h + 0.02)], 0.012, "steel_dark", 4)

    def weed(self, x, y, z, n=5, h=0.9, r=0.4):
        """Wrack hanging or standing where water has been: flat ribbons."""
        for i in range(n):
            a = self.rng.uniform(0, TAU)
            d = self.rng.uniform(0, r)
            px, py = x + math.cos(a) * d, y + math.sin(a) * d
            hh = h * self.rng.uniform(0.5, 1.2)
            lean = self.rng.uniform(-0.3, 0.3)
            self.tube("props", [(px, py, z), (px + lean * 0.4, py + lean * 0.2, z + hh * 0.5),
                                (px + lean, py - lean * 0.3, z + hh)], 0.035, self.rng.choice(["leaf_dark", "moss", "leaf_dark"]), 4, taper=0.25)

    def rubble(self, x, y, z, rx, ry, n=16, mats=("stone_pale", "concrete", "brick_red"), group="ext"):
        for _ in range(n):
            s = self.rng.uniform(0.12, 0.46)
            self.box(group, (s * self.rng.uniform(0.8, 2), s, s * 0.6),
                     (x + self.rng.uniform(-rx, rx), y + self.rng.uniform(-ry, ry), z + s * 0.22), self.rng.choice(mats),
                     r=s * 0.18, rot=(self.rng.uniform(-0.3, 0.3), self.rng.uniform(-0.3, 0.3), self.rng.uniform(0, 3.1)))

    def car(self, x, y, z, rot, paint):
        """A stranded car: rounded body, cabin, four flat tyres."""
        c, s = math.cos(rot), math.sin(rot)

        def p(u, v, w):
            return (x + u * c - v * s, y + u * s + v * c, z + w)

        self.box("ext", (4.3, 1.9, 0.62), p(0, 0, 0.66), paint, r=0.26, rot=(0, 0, rot))
        self.box("ext", (2.2, 1.72, 0.62), p(-0.25, 0, 1.16), paint, r=0.28, rot=(0, 0, rot))
        self.box("ext", (2.24, 1.6, 0.34), p(-0.25, 0, 1.2), "black", r=0.1, rot=(0, 0, rot))
        self.box("ext", (1.7, 1.76, 0.34), p(-0.25, 0, 1.2), "black", r=0.1, rot=(0, 0, rot))
        for u in (-1.35, 1.4):
            for v in (-0.92, 0.92):
                self.lathe("ext", [(0, -0.13), (0.3, -0.13), (0.37, -0.06), (0.37, 0.06), (0.3, 0.13), (0, 0.13)], "rubber",
                           p(u, v, 0.35), 16, rot=(math.pi / 2, 0, rot))
                self.lathe("ext", [(0, -0.145), (0.16, -0.14), (0, -0.14)] if v < 0 else [(0, 0.14), (0.16, 0.14), (0, 0.145)],
                           "steel_light", p(u, v, 0.35), 12, rot=(math.pi / 2, 0, rot))
        for v in (-0.6, 0.6):
            self.ico("ext", 0.1, p(2.14, v, 0.72), "cream", scale=(0.5, 1, 0.8), sub=1)
            self.ico("ext", 0.08, p(-2.14, v, 0.74), "cloth_red", scale=(0.5, 1, 0.8), sub=1)
        self.col_quad([p(-2.1, -0.9, 1.35), p(2.1, -0.9, 1.35), p(2.1, 0.9, 1.35), p(-2.1, 0.9, 1.35)], thick=1.2)

    def sign(self, text, loc, size, face="S", mat="cream", group="ext", depth=0.05):
        """Raised lettering facing the way a wall face does ('S' reads from the south, and so on), or 'U' flat up."""
        cu = bpy.data.curves.new("txt", "FONT")
        cu.body = text
        cu.size = size
        cu.align_x = "CENTER"
        cu.align_y = "CENTER"
        cu.extrude = depth / 2
        cu.resolution_u = 2
        tmp = bpy.data.objects.new("txt", cu)
        self.k.col.objects.link(tmp)
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg))
        bpy.data.objects.remove(tmp, do_unlink=True)
        bpy.data.curves.remove(cu)
        yaw = {"S": 0.0, "E": math.pi / 2, "N": math.pi, "W": -math.pi / 2, "U": 0.0}[face]
        me.transform(Matrix.Translation(loc) @ Matrix.Rotation(yaw, 4, "Z") @
                     Matrix.Rotation(0.0 if face == "U" else math.pi / 2, 4, "X"))
        o = bpy.data.objects.new(self.uid("sign"), me)
        me.materials.append(self.M[mat])
        self.k.col.objects.link(o)
        return self.add(group, o)

    def chimney_pot(self, x, y, z, h=1.2, mat="brick_red"):
        self.box("ext", (0.7, 0.55, h), (x, y, z + h / 2), mat, r=0.06)
        self.box("ext", (0.86, 0.7, 0.12), (x, y, z + h + 0.03), "stone_pale", r=0.03)
        for s in (-0.17, 0.17):
            self.cyl("ext", 0.11, 0.34, (x + s, y, z + h + 0.08), "slate_red", 10)

    def bench(self, x, y, z, rot=0.0, w=2.4, mat="wood"):
        """A slatted waiting bench, back to local +y."""
        c, s = math.cos(rot), math.sin(rot)

        def p(u, v, zz):
            return (x + u * c - v * s, y + u * s + v * c, z + zz)

        for i, v in enumerate((-0.17, 0.0, 0.17)):
            self.box("props", (w, 0.14, 0.05), p(0, v, 0.46), mat, r=0.012, rot=(0, 0, rot))
        for zz, v in ((0.68, 0.27), (0.86, 0.3)):
            self.box("props", (w, 0.045, 0.13), p(0, v, zz), mat, r=0.012, rot=(0, 0, rot))
        for u in (-w / 2 + 0.1, 0, w / 2 - 0.1):
            self.tube("props", [p(u, -0.22, 0), p(u, -0.2, 0.44), p(u, 0.22, 0.44), p(u, 0.24, 0)], 0.03, "steel_dark", 6)
            self.tube("props", [p(u, 0.22, 0.44), p(u, 0.32, 0.93)], 0.028, "steel_dark", 6)

    def room(self, x, y, w, d, z0, z1, wall_mat, in_mat, t=0.4, r=0.5, floor_t=0.3, roof_t=0.3):
        """A hollow rounded block standing from z0 (its floor's top is z0) with a ceiling at z1. Cut openings in
        it, then finish_shell(block, [in_mat])."""
        lo, hi = z0 - floor_t, z1 + roof_t
        body = self.box(None, (w, d, hi - lo), (x, y, (lo + hi) / 2), wall_mat, r=r)
        void = self.box(None, (w - 2 * t, d - 2 * t, z1 - z0), (x, y, (z0 + z1) / 2), in_mat, r=max(0.05, r - t))
        self.cut(body, void)
        return body

    def quad(self, group, pts, mat, name="quad"):
        bm = bmesh.new()
        bm.faces.new([bm.verts.new(p) for p in pts])
        return self.mesh(group, bm, mat, name=name, recalc=False)

    def tree(self, x, y, z, h=6.0, spread=2.6, latex=True, group="props"):
        """An old rubber tree: a split grey trunk, a broad crown of leaves, and latex bled out round the roots."""
        rng = self.rng
        top = Vector((x + rng.uniform(-0.4, 0.4), y + rng.uniform(-0.4, 0.4), z + h * 0.5))
        for k in range(3):
            a = TAU * k / 3 + rng.random()
            self.tube(group, [(x + math.cos(a) * 0.35, y + math.sin(a) * 0.35, z - 0.05), (x + math.cos(a) * 0.14, y + math.sin(a) * 0.14, z + h * 0.22), tuple(top)],
                      0.2, "bark", 8, taper=0.6)
        clumps = []
        for k in range(7):
            a = TAU * k / 7 + rng.uniform(-0.3, 0.3)
            d = spread * rng.uniform(0.45, 1.0) if k else 0.0
            end = Vector((x + math.cos(a) * d, y + math.sin(a) * d, z + h * rng.uniform(0.68, 0.95) + (0.6 if k == 0 else 0)))
            mid = top.lerp(end, 0.5) + Vector((0, 0, h * 0.08))
            self.tube(group, [tuple(top), tuple(mid), tuple(end)], 0.11, "bark", 6, taper=0.35)
            clumps.append(end)
        for c in clumps:
            for leaf_mat, n in (("leaf", 60), ("leaf_dark", 34)):
                bm = bmesh.new()
                for _ in range(n):
                    p = c + Vector((rng.gauss(0, 0.55), rng.gauss(0, 0.55), rng.gauss(0, 0.33)))
                    a, tilt = rng.uniform(0, TAU), rng.uniform(-0.6, 0.6)
                    u = Vector((math.cos(a), math.sin(a), math.sin(tilt) * 0.5)) * 0.24
                    v = Vector((-math.sin(a), math.cos(a), rng.uniform(-0.3, 0.3))) * 0.11
                    bm.faces.new([bm.verts.new(q) for q in (p - u, p + v, p + u, p - v)])
                self.mesh("leaves", bm, leaf_mat, name="leaves", recalc=False)
        if latex:
            for _ in range(7):
                a, d = rng.uniform(0, TAU), rng.uniform(0.35, 1.0)
                self.ico(group, rng.uniform(0.07, 0.16), (x + math.cos(a) * d, y + math.sin(a) * d, z + 0.05), "latex", scale=(1, 1, 0.55), sub=2, rough=0.35, seed=rng.random() * 9)
        self.box("col", (0.6, 0.6, 2.4), (x, y, z + 1.2), "col")

    # ------------------------------------------------------------------ bake and export
    def finish(self, fname, atlases, preview=(), ground=60, water=None, ground_z=0.0):
        """atlases: {group: (size, style)} to bake. Groups not listed keep their plain materials."""
        out = {}
        node_objs = []
        for parts, name, origin in self.nodes:
            o = self.join(parts, name)
            o.data.transform(Matrix.Translation(-Vector(origin)))
            o.location = origin
            node_objs.append(o)
        names = {"ext": "_ext", "int": "_int", "props": "_props", "glass": "_glass", "lights": "_lights"}
        for g, objs in self.groups.items():
            if not objs:
                continue
            if g == "col":
                nm = "col_" + self.name
            elif g == "beacon":
                nm = "dc_beacon_" + self.name
            else:
                nm = self.name + names.get(g, "_" + g)
            out[g] = self.join(objs, nm)
        for o in node_objs:
            lm_common.ALGAE_Z = -self.level - o.location.z
            aged_bake(self.k, o, o.name, size=64 if FAST else 256, samples=4 if FAST else 8, style="drowned")
        lm_common.ALGAE_Z = -self.level
        for g, (size, style) in atlases.items():
            if g in out:
                aged_bake(self.k, out[g], f"{self.name}_{g}", size=256 if FAST else size, samples=4 if FAST else 10, style=style)
                print("baked", g, flush=True)
        objs = list(out.values()) + node_objs
        tris = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs}
        os.makedirs(os.path.join(ROOT, "export"), exist_ok=True)
        size = self.k.export(objs, fname)
        print("DC_STATS", self.name, tris, "total", sum(tris.values()), "bytes", size, flush=True)
        for x, y, z, i in self.lamps:  # glTF axes: (x, z, -y)
            print(f"DC_LAMP {{ landmark: '{self.name}', at: [{x:.2f}, {z:.2f}, {-y:.2f}], intensity: {i} }},")
        if preview and SHOTS:
            self.city_preview(out, preview, ground, water, ground_z)
        return out

    def city_preview(self, out, shots, ground, water, ground_z):
        sc = self.k.sc
        if "col" in out:
            out["col"].hide_render = True
        sc.render.engine = "CYCLES"
        sc.cycles.samples = 16
        sc.cycles.use_denoising = True
        sc.cycles.device = "CPU"
        sc.render.resolution_x, sc.render.resolution_y = 960, 540

        def disc(z, mat, name):
            bm = bmesh.new()
            bmesh.ops.create_circle(bm, cap_ends=True, radius=ground, segments=64)
            bm.transform(Matrix.Translation((0, 0, z)))
            return self.mesh(None, bm, mat, name=name)

        disc(ground_z - 0.03, "asphalt", "preview_ground")
        if water is not None:
            self.M["water"] = make_mat("preview_water", (0.05, 0.22, 0.22), 0.06, 0.0, alpha=0.6)
            disc(water, "water", "preview_water")
        w = bpy.data.worlds.new("W")
        sc.world = w
        w.use_nodes = True
        bg = w.node_tree.nodes["Background"]
        bg.inputs["Color"].default_value = (0.55, 0.66, 0.78, 1)
        bg.inputs["Strength"].default_value = 0.85
        sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
        sun.rotation_euler = (math.radians(50), 0, math.radians(-30))
        sun.data.color = (1.0, 0.93, 0.80)
        sun.data.energy = 3.0
        sun.data.angle = math.radians(2)
        sc.collection.objects.link(sun)
        sc.view_settings.view_transform = "AgX"
        for x, y, z, i in self.lamps:
            li = bpy.data.objects.new("lamp", bpy.data.lights.new("lamp", "POINT"))
            li.location = (x, y, z)
            li.data.color = (1.0, 0.72, 0.45)
            li.data.energy = i * 2.6
            li.data.shadow_soft_size = 0.15
            sc.collection.objects.link(li)
        prev = os.path.join(ROOT, "previews", "city")
        os.makedirs(prev, exist_ok=True)
        for fname, cam_loc, target, lens in shots:
            cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
            sc.collection.objects.link(cam)
            sc.camera = cam
            cam.location = cam_loc
            cam.data.lens = lens
            cam.data.clip_end = 1500
            d = Vector(target) - Vector(cam_loc)
            cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
            sc.render.filepath = os.path.join(prev, fname)
            bpy.ops.render.render(write_still=True)
            bpy.data.objects.remove(cam)
            print("shot", fname, flush=True)
