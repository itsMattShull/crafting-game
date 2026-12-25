"""Frost Spine building helpers (prefix fs_), on top of lm_common. Run the fs_*.py scripts with the bpy module
(or a headless Blender): FS_FAST=1 python fs_mast.py [--shots]. Z-up metres, x = map east, y = map north, so a
landmark is modelled exactly as it lies on the Frost Spine map (game z = -y, landmark rot = 0).

Node names the game reads (src/render/landmarks.ts):
  *_ext, *_int, *_props   drawn and solid
  *_glass, *_lights       drawn, never solid (lamps are emissive)
  snow_*                  roof and ledge snow, never solid; melts away as the zone thaws
  drift_*                 snow drifts, solid while frozen; sink as the zone thaws
  col_*                   invisible collision (smooth ramps under stairs, rails)
  adoor_l_*, adoor_r_*    door leaves with their origin on the hinge; they open when the player walks up
"""
import math
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
os.environ.setdefault("LM_FAST", os.environ.get("FS_FAST", ""))

import bpy  # first: the bpy module provides bmesh and mathutils
import bmesh
import numpy as np
from mathutils import Matrix, Vector, noise as mnoise

from lm_common import Kit, ROOT, aged_bake, extrude_profile, lathe, make_mat, tube

FAST = bool(os.environ.get("FS_FAST"))
SHOTS = "--shots" in sys.argv
TAU = math.tau


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


# name -> (hex, roughness, metallic). Weathered but lively: the old coast was a painted place.
PALETTE = {
    "concrete": ("#8d8a83", 0.93, 0.0),
    "concrete_dark": ("#55555a", 0.93, 0.0),
    "stone": ("#6f6b66", 0.96, 0.0),
    "steel": ("#6e767d", 0.45, 0.8),
    "steel_dark": ("#3a4148", 0.5, 0.75),
    "steel_light": ("#a9b0b4", 0.4, 0.75),
    "rust": ("#7c4a30", 0.85, 0.3),
    "red": ("#9e3b2e", 0.7, 0.15),
    "red_dark": ("#6e2a24", 0.75, 0.15),
    "orange": ("#d2752c", 0.62, 0.1),
    "ochre": ("#c89434", 0.72, 0.05),
    "teal": ("#2f7d7a", 0.68, 0.1),
    "blue": ("#3d5f86", 0.68, 0.1),
    "sage": ("#71846a", 0.8, 0.0),
    "cream": ("#d8d0bb", 0.8, 0.0),
    "white": ("#d9dcda", 0.65, 0.05),
    "black": ("#1c1e22", 0.55, 0.4),
    "rubber": ("#232325", 0.9, 0.0),
    "wood": ("#77573a", 0.85, 0.0),
    "wood_dark": ("#4d3826", 0.88, 0.0),
    "wood_pale": ("#a58862", 0.85, 0.0),
    "canvas": ("#a59776", 0.95, 0.0),
    "cloth_red": ("#8a3a30", 0.95, 0.0),
    "cloth_green": ("#4c5a3f", 0.95, 0.0),
    "cloth_blue": ("#33486a", 0.95, 0.0),
    "paper": ("#cfc39f", 0.9, 0.0),
    "brass": ("#b08a3c", 0.4, 0.8),
    "plaster": ("#b3aa94", 0.93, 0.0),
    "glacier": ("#a8c9da", 0.3, 0.05),
    "moss": ("#4c9a28", 0.95, 0.0),
}


def snoise(v, seed=0.0):
    return mnoise.noise(Vector((v[0] + seed * 7.31, v[1] - seed * 3.17, v[2] + seed * 1.93)))


class Site:
    """One landmark under construction: collects parts into groups, then bakes and exports them."""

    def __init__(self, name, seed=1):
        self.k = Kit(name)
        self.name = name
        self.M = self.k.M
        for key, (hexv, rough, metal) in PALETTE.items():
            self.M[key] = make_mat("fs_" + key, srgb(hexv), rough, metal)
        self.M["glass"] = self._glass()
        self.M["snow"] = make_mat("fs_snow", (0.80, 0.84, 0.90), 0.62, 0.0)
        self.M["ice"] = make_mat("fs_ice", (0.30, 0.55, 0.72), 0.12, 0.0, alpha=0.82)
        self.M["pane"] = make_mat("fs_pane", (0.6, 0.82, 0.9), 0.08, 0.0, alpha=0.18)  # clear ice
        self.M["amber"] = make_mat("e_amber", (1, 0.66, 0.30), 0.3, 0, (1, 0.52, 0.18), 5.0)
        self.M["cyan"] = make_mat("e_cyan", (0.45, 0.85, 1.0), 0.3, 0, (0.30, 0.75, 1.0), 1.8)
        self.M["redlamp"] = make_mat("e_red", (1.0, 0.18, 0.12), 0.3, 0, (1.0, 0.10, 0.06), 5.0)
        self.M["green"] = make_mat("e_green", (0.25, 1.0, 0.5), 0.3, 0, (0.15, 1.0, 0.4), 2.5)
        self.M["col"] = make_mat("col_invisible", (1, 0, 1), 1.0, 0.0)
        self.groups = {}
        self.nodes = []  # (object, name) exported as their own node (doors)
        self.rng = random.Random(seed)
        self.n = 0
        self.lamps = []  # interior lamps: (x, y, z, watts) in Blender axes; printed for render/landmarks.ts

    def _glass(self):
        """A frosted window: clear in the middle, rime creeping in from the edges."""
        size = 256
        y, x = np.mgrid[0:size, 0:size].astype(np.float32) / (size - 1)
        edge = np.minimum(np.minimum(x, 1 - x), np.minimum(y, 1 - y))
        rng = np.random.default_rng(5)

        def vnoise(cells):
            g = rng.random((cells + 1, cells + 1), dtype=np.float32)
            xs, ys = x * cells, y * cells
            ix, iy = np.minimum(xs.astype(int), cells - 1), np.minimum(ys.astype(int), cells - 1)
            fx, fy = xs - ix, ys - iy
            a = g[iy, ix] * (1 - fx) + g[iy, ix + 1] * fx
            b = g[iy + 1, ix] * (1 - fx) + g[iy + 1, ix + 1] * fx
            return a * (1 - fy) + b * fy

        rim = np.clip((0.22 - edge + (vnoise(9) - 0.5) * 0.22 + (vnoise(33) - 0.5) * 0.1) / 0.16, 0, 1)
        rgba = np.zeros((size, size, 4), np.float32)
        rgba[..., 0] = 0.10 + 0.72 * rim
        rgba[..., 1] = 0.16 + 0.72 * rim
        rgba[..., 2] = 0.22 + 0.73 * rim
        rgba[..., 3] = 0.30 + 0.62 * rim
        img = bpy.data.images.new("fs_frost_glass", size, size, alpha=True)
        img.pixels.foreach_set(rgba.ravel())
        img.pack()
        m = bpy.data.materials.new("g_fs_glass")
        m.use_nodes = True
        nt = m.node_tree
        b = nt.nodes["Principled BSDF"]
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = img
        nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
        nt.links.new(t.outputs["Alpha"], b.inputs["Alpha"])
        b.inputs["Roughness"].default_value = 0.12
        try:
            m.surface_render_method = "BLENDED"
        except Exception:
            pass
        return m

    # ------------------------------------------------------------------ bookkeeping
    def add(self, group, o):
        self.groups.setdefault(group, []).append(o)
        return o

    def uid(self, p):
        self.n += 1
        return f"{p}{self.n}"

    def lamp(self, x, y, z, intensity=30):
        self.lamps.append((x, y, z, intensity))

    # ------------------------------------------------------------------ primitives
    def mesh(self, group, bm, mat, smooth=False, sharp=40, name="m", recalc=True):
        if recalc:
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        for f in bm.faces:
            f.smooth = smooth
        if smooth:
            for e in bm.edges:
                if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(sharp):
                    e.smooth = False
        me = bpy.data.meshes.new(self.uid(name))
        bm.to_mesh(me)
        bm.free()
        o = bpy.data.objects.new(me.name, me)
        me.materials.append(self.M[mat])
        self.k.col.objects.link(o)
        if group:
            self.add(group, o)
        return o

    def box(self, group, size, loc, mat, r=0.0, rot=(0, 0, 0), seg=None):
        """Box centred at loc. r > 0 rounds its edges (the look Matt likes: nothing razor-sharp)."""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=size, verts=bm.verts)
        if r > 0:
            r = min(r, min(size) * 0.45)
            n = seg or (1 if r < 0.05 else 2 if r < 0.3 else 4)
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=r, segments=n, affect="EDGES", profile=0.5,
                            clamp_overlap=True)
        mat_ = Matrix.Translation(loc) @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ \
            Matrix.Rotation(rot[0], 4, "X")
        bm.transform(mat_)
        return self.mesh(group, bm, mat, smooth=r > 0, sharp=50, name="bx")

    def vbox(self, group, size, loc, mat, r=0.0, rot=(0, 0, 0)):
        """Box whose loc is the centre of its floor."""
        return self.box(group, size, (loc[0], loc[1], loc[2] + size[2] / 2), mat, r, rot)

    def cyl(self, group, r, h, loc, mat, seg=16, r2=None, rot=(0, 0, 0), bevel=0.0):
        """Cylinder or cone standing on loc."""
        r2 = r if r2 is None else r2
        b = min(bevel, h * 0.3, max(r, r2) * 0.4)
        prof = [(0, 0), (r - b, 0), (r, b), (r2, h - b), (r2 - b, h), (0, h)] if b > 0 else [(0, 0), (r, 0), (r2, h), (0, h)]
        return self.lathe(group, prof, mat, loc, seg, rot)

    def lathe(self, group, prof, mat, loc=(0, 0, 0), seg=24, rot=(0, 0, 0), sharp=38, scale=(1, 1, 1)):
        o = lathe(self.k, self.uid("la"), prof, mat, seg, sharp_deg=sharp)
        o.data.transform(Matrix.Translation(loc) @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @
                         Matrix.Rotation(rot[0], 4, "X") @ Matrix.Diagonal((*scale, 1)))
        return self.add(group, o) if group else o

    def tube(self, group, pts, r, mat, sides=6, taper=1.0):
        o = tube(self.k, self.uid("tu"), pts, r, mat, sides, taper)
        return self.add(group, o) if group else o

    def ico(self, group, rad, loc, mat, scale=(1, 1, 1), sub=2, rough=0.0, seed=1, rot=(0, 0, 0), flat=False):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=rad)
        if rough:
            for v in bm.verts:
                v.co += v.co.normalized() * snoise(v.co * (1.6 / rad), seed) * rough * rad
        bm.transform(Matrix.Translation(loc) @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @
                     Matrix.Rotation(rot[0], 4, "X") @ Matrix.Diagonal((*scale, 1)))
        return self.mesh(group, bm, mat, smooth=not flat, sharp=60, name="ico")

    def prism(self, group, pts, depth, mat, loc=(0, 0, 0), rot=(0, 0, 0), r=0.0):
        """Extrude a profile of (x, z) points by depth along local y (centred)."""
        bm = bmesh.new()
        vs = [bm.verts.new((x, -depth / 2, z)) for x, z in pts]
        f = bm.faces.new(vs)
        ex = bmesh.ops.extrude_face_region(bm, geom=[f])
        nv = [e for e in ex["geom"] if isinstance(e, bmesh.types.BMVert)]
        bmesh.ops.translate(bm, verts=nv, vec=(0, depth, 0))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if r > 0:
            sharp = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(30)]
            bmesh.ops.bevel(bm, geom=sharp, offset=r, segments=2 if r < 0.3 else 3, affect="EDGES", profile=0.5,
                            clamp_overlap=True)
        bm.transform(Matrix.Translation(loc) @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @
                     Matrix.Rotation(rot[0], 4, "X"))
        return self.mesh(group, bm, mat, smooth=r > 0, sharp=45, name="pr", recalc=False)

    # ------------------------------------------------------------------ booleans (one cutter at a time)
    def cut(self, target, cutter):
        """Difference, keeping the cutter's material on the new faces (so inner walls take the inside paint)."""
        m = target.modifiers.new("cut", "BOOLEAN")
        m.object = cutter
        m.operation = "DIFFERENCE"
        m.solver = "EXACT"
        m.material_mode = "TRANSFER"
        bpy.context.view_layer.objects.active = target
        bpy.ops.object.modifier_apply(modifier="cut")
        for g in self.groups.values():
            if cutter in g:
                g.remove(cutter)
        bpy.data.objects.remove(cutter, do_unlink=True)
        return target

    def split(self, obj, inside_mats, group):
        """Move obj's faces whose material is one of inside_mats into a new object in `group`."""
        names = {self.M[m].name for m in inside_mats}
        idx = {i for i, m in enumerate(obj.data.materials) if m and m.name in names}
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        other = bm.copy()
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in idx], context="FACES")
        bmesh.ops.delete(other, geom=[f for f in other.faces if f.material_index not in idx], context="FACES")
        bm.to_mesh(obj.data)
        bm.free()
        me = bpy.data.meshes.new(self.uid("split"))
        for m in obj.data.materials:
            me.materials.append(m)
        other.to_mesh(me)
        other.free()
        o = bpy.data.objects.new(me.name, me)
        self.k.col.objects.link(o)
        return self.add(group, o)

    # ------------------------------------------------------------------ architecture
    def shell(self, x, y, w, d, h, wall_mat, in_mat, floor_z=0.15, t=0.28, r=0.45, roof_t=0.25, ext="ext",
              inner="int", floor_mat="wood_dark", plinth="concrete_dark"):
        """A room as one rounded-rectangle block with its inside cut out. Returns the block; call openings on it,
        then finish_shell(block, in_mat)."""
        body = self.box(None, (w, d, h + roof_t), (x, y, (h + roof_t) / 2), wall_mat, r=r)
        void = self.box(None, (w - 2 * t, d - 2 * t, h - floor_z), (x, y, floor_z + (h - floor_z) / 2), in_mat,
                        r=max(0.05, r - t))
        self.cut(body, void)
        if floor_mat:
            self.box(inner, (w - 2 * t - 0.02, d - 2 * t - 0.02, 0.04), (x, y, floor_z - 0.012), floor_mat)
        if plinth:
            # a footing that sinks into uneven ground; it is notched at doorways by openings()
            self.box(ext, (w + 0.14, d + 0.14, 0.5), (x, y, floor_z - 0.29), plinth, r=0.06)
        return body

    def finish_shell(self, body, in_mats, ext="ext", inner="int"):
        self.add(ext, body)
        self.split(body, in_mats, inner)
        return body

    def _face_frame(self, face, x, y):
        """Unit tangent and outward normal for a wall face: 'S' (-y), 'N', 'E' (+x), 'W'."""
        n = {"S": (0, -1), "N": (0, 1), "E": (1, 0), "W": (-1, 0)}[face]
        tg = (-n[1], n[0])
        return Vector((tg[0], tg[1], 0)), Vector((n[0], n[1], 0))

    def wall_box(self, group, face, at, along, out, z, size, mat, r=0.02):
        """A box placed relative to a wall point `at` (x, y): `along` the wall, `out` from it, z centre.
        size = (width along, depth out, height)."""
        tg, n = self._face_frame(face, *at)
        p = Vector((at[0], at[1], 0)) + tg * along + n * out
        sx, sy = (size[0], size[1]) if face in "SN" else (size[1], size[0])
        return self.box(group, (sx, sy, size[2]), (p.x, p.y, z), mat, r)

    def window(self, body, face, at, w, h, sill, depth=0.28, frame="steel_dark", ext="ext", mullions=1, glass=True,
               shutters=None):
        """A window built into the wall: cut through, lined with a frame that sits back from the face."""
        tg, n = self._face_frame(face, *at)
        cz = sill + h / 2
        p = Vector((at[0], at[1], cz))
        cutter = self.box(None, (w, 1.6, h) if face in "SN" else (1.6, w, h), (p.x - n.x * depth / 2,
                          p.y - n.y * depth / 2, cz), frame, r=0.07)
        self.cut(body, cutter)
        f = 0.075
        for dz in (-h / 2 + f / 2, h / 2 - f / 2):
            self.wall_box(ext, face, at, 0, -0.09, cz + dz, (w, 0.13, f), frame)
        for du in (-w / 2 + f / 2, w / 2 - f / 2):
            self.wall_box(ext, face, at, du, -0.09, cz, (f, 0.13, h), frame)
        for i in range(mullions):
            du = -w / 2 + w * (i + 1) / (mullions + 1)
            self.wall_box(ext, face, at, du, -0.09, cz, (0.045, 0.09, h), frame, r=0.01)
        # sill that throws water clear, and a lintel
        self.wall_box(ext, face, at, 0, 0.04, sill - 0.05, (w + 0.24, 0.2, 0.09), "concrete", r=0.03)
        self.wall_box(ext, face, at, 0, 0.02, sill + h + 0.07, (w + 0.2, 0.12, 0.1), frame, r=0.03)
        if glass:
            self.pane(face, (at[0] - n.x * 0.1, at[1] - n.y * 0.1), cz, w - 0.06, h - 0.06)
        if shutters:
            for s in (-1, 1):
                self.wall_box(ext, face, at, s * (w / 2 + 0.24), 0.04, cz, (0.4, 0.06, h + 0.06), shutters, r=0.02)
                for j in range(5):
                    self.wall_box(ext, face, at, s * (w / 2 + 0.24), 0.078, sill + h * (j + 0.5) / 5,
                                  (0.32, 0.02, h / 5 - 0.05), shutters, r=0.008)
        self.snow_strip(face, at, 0, 0.07, sill - 0.005, w + 0.16, 0.14)

    def pane(self, face, at, cz, w, h):
        tg, n = self._face_frame(face, *at)
        bm = bmesh.new()
        c = Vector((at[0], at[1], cz))
        up = Vector((0, 0, 1))
        pts = [c - tg * w / 2 - up * h / 2, c + tg * w / 2 - up * h / 2, c + tg * w / 2 + up * h / 2,
               c - tg * w / 2 + up * h / 2]
        f = bm.faces.new([bm.verts.new(p) for p in pts])
        uv = bm.loops.layers.uv.new("UVMap")
        for loop, co in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
            loop[uv].uv = co
        bm.normal_update()
        if f.normal.dot(n) < 0:
            f.normal_flip()
        o = self.mesh("glass", bm, "glass", name="pane", recalc=False)
        return o

    def doorway(self, body, face, at, w=1.3, h=2.3, floor_z=0.15, frame="steel_dark", ext="ext", step=True,
                depth=0.3):
        """An open doorway (frame, threshold and a short ramp the player can walk up)."""
        tg, n = self._face_frame(face, *at)
        cz = floor_z + h / 2
        cutter = self.box(None, (w, 1.4, h) if face in "SN" else (1.4, w, h),
                          (at[0] - n.x * depth / 2, at[1] - n.y * depth / 2, cz + 0.001), frame, r=0.1)
        self.cut(body, cutter)
        for s in (-1, 1):
            self.wall_box(ext, face, at, s * (w / 2 + 0.06), 0.02, floor_z + h / 2, (0.14, 0.14, h + 0.02), frame, r=0.04)
        self.wall_box(ext, face, at, 0, 0.02, floor_z + h + 0.08, (w + 0.34, 0.16, 0.18), frame, r=0.05)
        self.wall_box(ext, face, at, 0, -0.12, floor_z - 0.035, (w, 0.5, 0.07), "steel", r=0.02)
        if step:
            self.ramp(ext, face, at, w + 0.3, 0.9, floor_z, "concrete_dark")
        self.snow_strip(face, at, 0, 0.09, floor_z + h + 0.17, w + 0.3, 0.18)

    def ramp(self, group, face, at, w, run, rise, mat):
        """A low ramp from the ground up to a doorsill."""
        tg, n = self._face_frame(face, *at)
        bm = bmesh.new()
        a = Vector((at[0], at[1], 0)) + n * 0.05
        pts = []
        for u in (-w / 2, w / 2):
            base = a + tg * u
            pts.append([base + Vector((0, 0, rise)), base + n * run + Vector((0, 0, 0.0)),
                        base + n * run + Vector((0, 0, -0.25)), base + Vector((0, 0, -0.25))])
        v0 = [bm.verts.new(p) for p in pts[0]]
        v1 = [bm.verts.new(p) for p in pts[1]]
        bm.faces.new(v0)
        bm.faces.new(v1[::-1])
        for i in range(4):
            bm.faces.new((v0[i], v1[i], v1[(i + 1) % 4], v0[(i + 1) % 4]))
        return self.mesh(group, bm, mat, name="ramp")

    def door_leaf(self, side, face, at, w, h, floor_z, mat, offset=0.0, window=True):
        """A hinged door leaf that the game swings inward. side 'l' or 'r' (seen from outside)."""
        tg, n = self._face_frame(face, *at)
        s = -1 if side == "l" else 1
        hinge = Vector((at[0], at[1], floor_z)) + tg * (s * (w / 2 + offset)) - n * 0.14
        parts = []
        sx, sy = (w - 0.04, 0.09) if face in "SN" else (0.09, w - 0.04)
        mid = hinge - tg * (s * w / 2)
        parts.append(self.box(None, (sx, sy, h - 0.05), (mid.x, mid.y, floor_z + h / 2), mat, r=0.03))
        for zz in (0.35, h - 0.4):
            q = mid + n * 0.055
            sx2, sy2 = (w - 0.2, 0.03) if face in "SN" else (0.03, w - 0.2)
            parts.append(self.box(None, (sx2, sy2, 0.1), (q.x, q.y, floor_z + zz), "steel_dark", r=0.012))
        q = mid - tg * (s * w * 0.32) + n * 0.09
        parts.append(self.ico(None, 0.05, (q.x, q.y, floor_z + 1.05), "brass", sub=1))
        if window:
            q = mid + n * 0.05
            parts.append(self.lathe(None, [(0.13, -0.02), (0.17, 0.0), (0.13, 0.025)], "steel_dark",
                                    (q.x, q.y, floor_z + h * 0.7), 20,
                                    rot=(math.pi / 2, 0, {"S": 0, "N": math.pi, "E": math.pi / 2, "W": -math.pi / 2}[face])))
            parts.append(self.lathe(None, [(0.0, 0.012), (0.135, 0.012)], "black", (q.x, q.y, floor_z + h * 0.7), 20,
                                    rot=(math.pi / 2, 0, {"S": 0, "N": math.pi, "E": math.pi / 2, "W": -math.pi / 2}[face])))
        self.nodes.append((parts, f"adoor_{side}_{self.uid('d')}", (hinge.x, hinge.y, floor_z)))
        return parts

    def gable_roof(self, x, y, w, d, z, rise, mat, over=0.4, axis="x", thick=0.16, ext="ext", snow=0.22,
                   gable_mat=None, snow_cell=0.45):
        """A pitched roof over a w x d room whose ridge runs along `axis`, with rounded edges and seams."""
        span = (d if axis == "x" else w) / 2 + over
        length = (w if axis == "x" else d) + over * 2
        base = (d if axis == "x" else w) / 2
        slope = rise / base
        rz = 0.0 if axis == "x" else math.pi / 2
        eave = z - slope * over
        for s in (-1, 1):
            pts = [(s * span, eave), (0, z + rise), (0, z + rise + thick), (s * span, eave + thick)]
            if s < 0:
                pts = pts[::-1]
            # profile in (across, z); extruded along the ridge
            o = self.prism(ext, pts, length, mat, (x, y, 0), rot=(0, 0, rz + math.pi / 2), r=0.05)
            if snow:
                self.snow_cap(o, snow, seed=self.rng.random() * 9, cell=snow_cell)
            ang = math.atan2(rise, base)
            n_seam = int(length / 0.9)
            for i in range(n_seam + 1):
                u = -length / 2 + 0.1 + i * (length - 0.2) / n_seam
                a = (s * span, eave + thick + 0.02)
                b = (s * 0.06, z + rise + thick - slope * 0.06 + 0.02)
                if axis == "x":
                    self.tube(ext, [(x + u, y + a[0], a[1]), (x + u, y + b[0], b[1])], 0.03, mat, 5)
                else:
                    self.tube(ext, [(x + a[0], y + u, a[1]), (x + b[0], y + u, b[1])], 0.03, mat, 5)
        # ridge cap
        half = length / 2
        if axis == "x":
            self.tube(ext, [(x - half, y, z + rise + thick), (x + half, y, z + rise + thick)], 0.1, "steel_dark", 8)
        else:
            self.tube(ext, [(x, y - half, z + rise + thick), (x, y + half, z + rise + thick)], 0.1, "steel_dark", 8)
        # gable ends
        if gable_mat:
            for s in (-1, 1):
                tri = [(-base, z - 0.02), (base, z - 0.02), (0, z + rise)]
                off = (w / 2 - 0.14) * s if axis == "x" else (d / 2 - 0.14) * s
                pos = (x + off, y, 0) if axis == "x" else (x, y + off, 0)
                self.prism(ext, tri, 0.26, gable_mat, pos, rot=(0, 0, rz + math.pi / 2), r=0.02)

    # ------------------------------------------------------------------ snow
    def snow_cap(self, obj, thick, seed=0.0, cell=0.45, group="snow", min_up=0.45):
        """Snow lying on the upward faces of obj: a soft blanket, thinner at the edges, lumpy on top."""
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bm.normal_update()
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < min_up], context="FACES")
        if not bm.faces:
            bm.free()
            return None
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.001)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        for _ in range(8):
            long = [e for e in bm.edges if e.calc_length() > cell]
            if not long:
                break
            bmesh.ops.subdivide_edges(bm, edges=long, cuts=1)
            bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
        bm.normal_update()
        rim = set()
        for e in bm.edges:
            if e.is_boundary:
                rim.update(e.verts)
        near = set()
        for v in rim:
            for e in v.link_edges:
                near.add(e.other_vert(v))
        near -= rim
        for v in bm.verts:
            t = 0.22 if v in rim else 0.72 if v in near else 1.0
            lump = 1 + 0.55 * snoise(v.co * 0.9, seed) + 0.25 * snoise(v.co * 2.6, seed + 3)
            v.co.z += 0.015 + thick * t * max(0.25, lump)
        # a short skirt drops the rim back to the surface
        edges = [e for e in bm.edges if e.is_boundary]
        ex = bmesh.ops.extrude_edge_only(bm, edges=edges)
        for v in [g for g in ex["geom"] if isinstance(g, bmesh.types.BMVert)]:
            v.co.z -= thick * 0.34 + 0.015
        return self.mesh(group, bm, "snow", smooth=True, sharp=75, name="snowcap")

    def snow_strip(self, face, at, along, out, z, w, d, group="snow"):
        """A little ridge of snow on a sill or lintel."""
        tg, n = self._face_frame(face, *at)
        c = Vector((at[0], at[1], 0)) + tg * along + n * out
        steps = max(4, int(w / 0.16))
        pts = [c + tg * (-w / 2 + w * i / steps) + Vector((0, 0, z + 0.012)) for i in range(steps + 1)]
        bm = bmesh.new()
        rings = []
        for i, p in enumerate(pts):
            e = min(1.0, min(i, steps - i) / 2.0)
            h = d * 0.42 * (0.35 + 0.65 * e) * (1 + 0.5 * snoise(p * 3.1, 2))
            ring = [p + n * (d * 0.5), p + n * (d * 0.34) + Vector((0, 0, h * 0.75)), p + Vector((0, 0, h)),
                    p - n * (d * 0.34) + Vector((0, 0, h * 0.7)), p - n * (d * 0.5)]
            rings.append([bm.verts.new(q) for q in ring])
        for a, b in zip(rings, rings[1:]):
            for i in range(4):
                bm.faces.new((a[i], b[i], b[i + 1], a[i + 1]))
        bm.faces.new(rings[0])
        bm.faces.new(rings[-1][::-1])
        return self.mesh(group, bm, "snow", smooth=True, sharp=80, name="snowstrip")

    def drift(self, cx, cy, rx, ry, h, rot=0.0, seed=1.0, group="drift", z=0.0, segs=28, rings=9, avoid=()):
        """A wind-shaped snow mound, steeper on one side. Its rim dips just under the ground.
        `avoid` = (x0, y0, x1, y1) rectangles (rooms): the snow banks against them and never pokes through."""
        bm = bmesh.new()
        c, s = math.cos(rot), math.sin(rot)

        def pt(t, a):
            wob = 1 + 0.22 * snoise((math.cos(a) * 1.7, math.sin(a) * 1.7, 0), seed)
            u, v = math.cos(a) * rx * t * wob, math.sin(a) * ry * t * wob
            prof = max(0.0, 1 - t ** 2) ** 1.25
            skew = 1 + 0.32 * math.sin(a) * t
            zz = h * prof * skew + 0.1 * h * snoise((u * 0.7, v * 0.7, 0), seed + 5) * (1 - t)
            if t >= 0.999:
                zz = -0.12
            px, py = cx + u * c - v * s, cy + u * s + v * c
            for area in avoid:
                if len(area) == 3:  # a round room
                    ax, ay, r = area
                    d = math.hypot(px - ax, py - ay)
                    if d < r:
                        px, py = ax + (px - ax) * r / max(d, 0.01), ay + (py - ay) * r / max(d, 0.01)
                    continue
                x0, y0, x1, y1 = area
                if x0 < px < x1 and y0 < py < y1:  # out to the nearest face
                    d, px, py = min((px - x0, x0, py), (x1 - px, x1, py), (py - y0, px, y0), (y1 - py, px, y1))
            return Vector((px, py, z + zz))

        top = bm.verts.new(pt(0, 0))
        prev = None
        for i in range(1, rings + 1):
            t = i / rings
            ring = [bm.verts.new(pt(t, TAU * j / segs)) for j in range(segs)]
            for j in range(segs):
                if prev is None:
                    bm.faces.new((top, ring[j], ring[(j + 1) % segs]))
                else:
                    bm.faces.new((prev[j], ring[j], ring[(j + 1) % segs], prev[(j + 1) % segs]))
            prev = ring
        return self.mesh(group, bm, "snow", smooth=True, sharp=80, name="drift", recalc=False)

    def icicles(self, a, b, n, length, group="snow", seed=3):
        rng = random.Random(seed)
        a, b = Vector(a), Vector(b)
        for i in range(n):
            p = a.lerp(b, (i + rng.random() * 0.8) / n)
            ln = length * (0.35 + rng.random() * 0.9)
            self.lathe(group, [(0, -ln), (0.012 + 0.02 * rng.random(), -ln * 0.3), (0.022 + 0.018 * rng.random(), 0.02), (0, 0.03)],
                       "ice", (p.x, p.y, p.z), 6)

    # ------------------------------------------------------------------ furniture and clutter (all stand on z)
    def table(self, x, y, z, w=1.4, d=0.8, h=0.76, top="wood", leg="wood_dark", rot=0.0, group="props"):
        c, s = math.cos(rot), math.sin(rot)
        self.box(group, (w, d, 0.05), (x, y, z + h - 0.025), top, r=0.015, rot=(0, 0, rot))
        for sx in (-1, 1):
            for sy in (-1, 1):
                u, v = sx * (w / 2 - 0.08), sy * (d / 2 - 0.08)
                self.box(group, (0.07, 0.07, h - 0.05), (x + u * c - v * s, y + u * s + v * c, z + (h - 0.05) / 2),
                         leg, r=0.012, rot=(0, 0, rot))
        return z + h

    def chair(self, x, y, z, rot=0.0, seat="cloth_green", frame="steel_dark", group="props"):
        """rot 0: the back is on the +y side."""
        c, s = math.cos(rot), math.sin(rot)

        def p(u, v, w):
            return (x + u * c - v * s, y + u * s + v * c, z + w)

        self.box(group, (0.44, 0.44, 0.08), p(0, 0, 0.47), seat, r=0.03, rot=(0, 0, rot))
        self.box(group, (0.44, 0.06, 0.42), p(0, 0.22, 0.82), seat, r=0.025, rot=(0, 0, rot))
        for u in (-0.18, 0.18):
            self.tube(group, [p(u, -0.18, 0), p(u, -0.18, 0.45)], 0.022, frame)
            self.tube(group, [p(u, 0.18, 0), p(u, 0.2, 0.45), p(u, 0.23, 0.98)], 0.022, frame)

    def bunk(self, x, y, z, rot=0.0, blanket="cloth_red", frame="steel_dark", double=False, group="props"):
        """A bed 2 m long along local y, pillow at +y."""
        c, s = math.cos(rot), math.sin(rot)

        def p(u, v, w):
            return (x + u * c - v * s, y + u * s + v * c, z + w)

        for lvl in ((0.35, 1.45) if double else (0.35,)):
            self.box(group, (0.86, 2.02, 0.07), p(0, 0, lvl), frame, r=0.02, rot=(0, 0, rot))
            self.box(group, (0.8, 1.94, 0.16), p(0, 0, lvl + 0.11), "canvas", r=0.06, rot=(0, 0, rot))
            self.box(group, (0.84, 1.36, 0.07), p(0, -0.3, lvl + 0.21), blanket, r=0.03, rot=(0, 0, rot))
            self.box(group, (0.5, 0.34, 0.11), p(0, 0.73, lvl + 0.24), "cream", r=0.05, rot=(0, 0, rot))
        top = 1.95 if double else 0.62
        for u in (-0.41, 0.41):
            for v in (-0.99, 0.99):
                self.box(group, (0.055, 0.055, top), p(u, v, top / 2), frame, r=0.012, rot=(0, 0, rot))

    def crate(self, x, y, z, s=0.6, rot=0.0, mat="wood_pale", band="wood_dark", group="props"):
        self.box(group, (s, s, s * 0.85), (x, y, z + s * 0.425), mat, r=0.025, rot=(0, 0, rot))
        for zz in (0.06, s * 0.85 - 0.06):
            self.box(group, (s + 0.025, s + 0.025, 0.07), (x, y, z + zz), band, r=0.012, rot=(0, 0, rot))
        self.box(group, (s + 0.02, 0.07, s * 0.8), (x, y, z + s * 0.42), band, r=0.01, rot=(0, 0, rot))

    def barrel(self, x, y, z, r=0.3, h=0.85, mat="blue", group="props", lying=False, rot=0.0):
        prof = [(0, 0), (r * 0.9, 0), (r, 0.04), (r * 0.94, h * 0.3), (r * 1.03, h * 0.34), (r * 0.94, h * 0.38),
                (r * 0.94, h * 0.62), (r * 1.03, h * 0.66), (r * 0.94, h * 0.7), (r, h - 0.04), (r * 0.9, h), (r * 0.82, h - 0.03), (0, h - 0.03)]
        if lying:
            self.lathe(group, prof, mat, (x, y, z + r), 18, rot=(math.pi / 2, 0, rot))
        else:
            self.lathe(group, prof, mat, (x, y, z), 18)

    def shelf(self, x, y, z, w=1.2, rot=0.0, levels=4, h=1.9, fill=True, group="props", frame="steel_dark"):
        """Open shelving, 0.4 deep, back towards local +y; stocked with tins, boxes and rolls."""
        c, s = math.cos(rot), math.sin(rot)
        rng = self.rng

        def p(u, v, zz):
            return (x + u * c - v * s, y + u * s + v * c, z + zz)

        for u in (-w / 2, w / 2):
            for v in (-0.18, 0.18):
                self.box(group, (0.045, 0.045, h), p(u, v, h / 2), frame, r=0.008, rot=(0, 0, rot))
        for i in range(levels):
            zz = 0.12 + i * (h - 0.2) / (levels - 1)
            self.box(group, (w, 0.4, 0.035), p(0, 0, zz), frame, r=0.008, rot=(0, 0, rot))
            if not fill or i == levels - 1:
                continue
            u = -w / 2 + 0.12
            while u < w / 2 - 0.12:
                kind = rng.random()
                if kind < 0.3:
                    r = 0.055 + rng.random() * 0.03
                    self.cyl(group, r, 0.14 + rng.random() * 0.1, p(u, rng.uniform(-0.06, 0.06), zz + 0.018),
                             rng.choice(["steel_light", "rust", "teal", "cream"]), 10, bevel=0.012)
                    u += r * 2 + 0.03
                elif kind < 0.68:
                    bw, bh = 0.14 + rng.random() * 0.2, 0.1 + rng.random() * 0.18
                    self.box(group, (bw, 0.22 + rng.random() * 0.1, bh), p(u + bw / 2, 0, zz + 0.018 + bh / 2),
                             rng.choice(["wood_pale", "canvas", "cloth_blue", "ochre", "cloth_green"]), r=0.02,
                             rot=(0, 0, rot + rng.uniform(-0.12, 0.12)))
                    u += bw + 0.04
                else:
                    u += 0.1 + rng.random() * 0.14

    def paper(self, x, y, z, w=0.22, d=0.3, rot=0.0, group="props"):
        self.box(group, (w, d, 0.006), (x, y, z + 0.004), "paper", rot=(0, 0, rot))
        for i in range(5):
            u, v = self.rng.uniform(-0.02, 0.02), d * 0.32 - i * d * 0.14
            c, s = math.cos(rot), math.sin(rot)
            self.box(group, (w * self.rng.uniform(0.45, 0.75), 0.008, 0.002), (x + u * c - v * s, y + u * s + v * c, z + 0.0085),
                     "black", rot=(0, 0, rot))

    def book(self, x, y, z, rot=0.0, mat="cloth_red", group="props"):
        self.box(group, (0.24, 0.31, 0.05), (x, y, z + 0.027), mat, r=0.008, rot=(0, 0, rot))
        self.box(group, (0.225, 0.29, 0.034), (x + math.cos(rot) * 0.014, y + math.sin(rot) * 0.014, z + 0.027), "paper", rot=(0, 0, rot))

    def mug(self, x, y, z, mat="teal", group="props"):
        self.lathe(group, [(0, 0), (0.042, 0), (0.047, 0.1), (0.039, 0.1), (0.035, 0.015), (0, 0.015)], mat, (x, y, z), 12)
        self.tube(group, [(x + 0.044, y, z + 0.08), (x + 0.075, y, z + 0.055), (x + 0.043, y, z + 0.025)], 0.009, mat, 5)

    def hanging_lamp(self, x, y, ceil_z, drop=0.35, group="props"):
        self.tube(group, [(x, y, ceil_z), (x, y, ceil_z - drop)], 0.012, "black", 5)
        self.lathe(group, [(0.02, 0.1), (0.07, 0.085), (0.2, -0.03), (0.185, -0.035), (0.06, 0.06), (0.02, 0.07)], "steel_dark",
                   (x, y, ceil_z - drop - 0.08), 18)
        self.ico("lights", 0.065, (x, y, ceil_z - drop - 0.085), "amber", sub=2)

    def wall_lamp(self, face, at, z, color="amber", group="props"):
        tg, n = self._face_frame(face, *at)
        p = Vector((at[0], at[1], z)) + n * 0.09
        self.wall_box(group, face, at, 0, 0.03, z, (0.16, 0.06, 0.24), "steel_dark", r=0.02)
        self.ico("lights", 0.075, p, color, scale=(1, 1, 1.25), sub=2)
        for dz in (-0.11, 0.11):
            self.lathe(group, [(0.0, -0.012), (0.1, -0.012), (0.085, 0.015), (0.0, 0.02)], "steel_dark", (p.x, p.y, z + dz), 14)

    def stove_cold(self, x, y, z, ceil_z, group="props"):
        """An old iron stove, long dead, with its pipe running up out of the room."""
        self.lathe(group, [(0, 0.16), (0.27, 0.18), (0.31, 0.3), (0.31, 0.72), (0.26, 0.82), (0.34, 0.85), (0.34, 0.9), (0, 0.92)], "steel_dark", (x, y, z), 20)
        for a in (0.8, 2.4, 3.9, 5.5):
            self.tube(group, [(x + math.cos(a) * 0.2, y + math.sin(a) * 0.2, z + 0.2), (x + math.cos(a) * 0.3, y + math.sin(a) * 0.3, z)], 0.03, "steel_dark")
        self.box(group, (0.26, 0.05, 0.22), (x, y - 0.31, z + 0.48), "rust", r=0.015)
        self.tube(group, [(x, y + 0.05, z + 0.9), (x, y + 0.05, ceil_z + 0.1)], 0.085, "black", 10)

    def rail(self, pts, h=1.05, post=1.6, mat="steel_dark", group="ext", col=True, r=0.028):
        """A handrail along a polyline, with posts; an invisible wall stops the player going through."""
        pts = [Vector(p) for p in pts]
        for a, b in zip(pts, pts[1:]):
            n = max(1, int(round((b - a).length / post)))
            for i in range(n + 1):
                p = a.lerp(b, i / n)
                self.tube(group, [p, p + Vector((0, 0, h))], r, mat, 6)
            for hh in (h, h * 0.55):
                self.tube(group, [a + Vector((0, 0, hh)), b + Vector((0, 0, hh))], r * 0.85, mat, 6)
            if col:
                self.col_wall(a, b, h + 0.25)

    def col_wall(self, a, b, h):
        a, b = Vector(a), Vector(b)
        bm = bmesh.new()
        side = (b - a).cross(Vector((0, 0, 1))).normalized() * 0.05
        base = [a - side, b - side, b + side, a + side]
        lo = [bm.verts.new(p) for p in base]
        hi = [bm.verts.new(p + Vector((0, 0, h))) for p in base]
        bm.faces.new(lo[::-1])
        bm.faces.new(hi)
        for i in range(4):
            bm.faces.new((lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]))
        return self.mesh("col", bm, "col", name="colw")

    def col_quad(self, corners, thick=0.15):
        """An invisible slab whose top is the given four corners (ramps, deck plates)."""
        bm = bmesh.new()
        top = [bm.verts.new(Vector(p)) for p in corners]
        bot = [bm.verts.new(Vector(p) - Vector((0, 0, thick))) for p in corners]
        bm.faces.new(top)
        bm.faces.new(bot[::-1])
        for i in range(4):
            bm.faces.new((top[i], bot[i], bot[(i + 1) % 4], top[(i + 1) % 4]))
        return self.mesh("col", bm, "col", name="colq")

    def stairs(self, start, end, width, mat="steel_dark", group="ext", rails=(True, True), tread=0.3, solid_under=None):
        """Treads from start (foot, on the lower floor) to end (head, level with the upper floor), over a smooth
        collision ramp. start and end are (x, y, z) at the centre line."""
        a, b = Vector(start), Vector(end)
        flat = Vector((b.x - a.x, b.y - a.y, 0))
        run, rise = flat.length, b.z - a.z
        d = flat.normalized()
        side = Vector((-d.y, d.x, 0)) * (width / 2)
        yaw = math.atan2(d.y, d.x)
        n = max(2, int(math.ceil(abs(rise) / 0.2)))
        for i in range(n):
            p = a + d * (run * (i + 0.5) / n)
            z = a.z + rise * (i + 1) / n
            self.box(group, (run / n + 0.05, width, 0.07), (p.x, p.y, z - 0.035), mat, r=0.015, rot=(0, 0, yaw))
            if solid_under:
                self.box(group, (run / n + 0.02, width - 0.1, z - 0.07 - a.z), (p.x, p.y, (a.z + z - 0.07) / 2), solid_under, rot=(0, 0, yaw))
        for s in (-1, 1):
            self.tube(group, [a + side * s + Vector((0, 0, -0.05)), b + side * s + Vector((0, 0, -0.1))], 0.07, mat, 6)
        self.col_quad([a - side, a + side, b + side, b - side], thick=0.2)
        for s, on in zip((-1, 1), rails):
            if on:
                for hh in (1.0,):
                    self.tube(group, [a + side * s + Vector((0, 0, hh)), b + side * s + Vector((0, 0, hh))], 0.028, mat, 6)
                for i in range(int(run // 1.2) + 2):
                    t = i / (int(run // 1.2) + 1)
                    p = a.lerp(b, t) + side * s
                    self.tube(group, [p, p + Vector((0, 0, 1.0))], 0.022, mat, 5)
                bm = bmesh.new()
                q = [a + side * s * 1.06, b + side * s * 1.06, b + side * s * 1.06 + Vector((0, 0, 1.3)),
                     a + side * s * 1.06 + Vector((0, 0, 1.3))]
                bm.faces.new([bm.verts.new(v) for v in q])
                self.mesh("col", bm, "col", name="colr")

    # ------------------------------------------------------------------ bake and export
    def _apply(self, o):
        bpy.context.view_layer.objects.active = o
        for md in list(o.modifiers):
            try:
                bpy.ops.object.modifier_apply(modifier=md.name)
            except RuntimeError:
                o.modifiers.remove(md)

    def join(self, objs, name):
        bpy.context.view_layer.update()
        for o in objs:
            self._apply(o)
            o.data.transform(o.matrix_world)
            o.matrix_world = Matrix.Identity(4)
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        if len(objs) > 1:
            bpy.ops.object.join()
        j = bpy.context.view_layer.objects.active
        j.name = name
        j.data.name = name
        return j

    def finish(self, fname, atlases, preview=(), ground=60, extra_preview=None):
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
            if g == "snow":
                nm = "snow_" + self.name
            elif g == "drift":
                nm = "drift_" + self.name
            elif g.startswith("drift"):
                nm = g.replace("drift", "drift_" + self.name)
            elif g == "col":
                nm = "col_" + self.name
            else:
                nm = self.name + names.get(g, "_" + g)
            out[g] = self.join(objs, nm)
        # doors take the exterior atlas's look: bake them with their own small one
        for o in node_objs:
            aged_bake(self.k, o, o.name, size=64 if FAST else 256, samples=4 if FAST else 8, style="frost")
        for g, (size, style) in atlases.items():
            if g in out:
                aged_bake(self.k, out[g], f"{self.name}_{g}", size=256 if FAST else size, samples=4 if FAST else 12, style=style)
                print("baked", g, flush=True)
        objs = list(out.values()) + node_objs
        tris = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs}
        os.makedirs(os.path.join(ROOT, "export"), exist_ok=True)
        size = self.k.export(objs, fname)
        print("FS_STATS", self.name, tris, "total", sum(tris.values()), "bytes", size, flush=True)
        for x, y, z, i in self.lamps:  # glTF axes: (x, z, -y)
            print(f"FS_LAMP {{ landmark: '{self.name}', at: [{x:.2f}, {z:.2f}, {-y:.2f}], intensity: {i} }},")
        if preview and SHOTS:
            self.preview(out, preview, ground)
        return out

    # ------------------------------------------------------------------ preview renders (Cycles, CPU)
    def preview(self, out, shots, ground):
        sc = self.k.sc
        if "col" in out:
            out["col"].hide_render = True
        sc.render.engine = "CYCLES"
        sc.cycles.samples = 24
        sc.cycles.use_denoising = True
        sc.cycles.device = "CPU"
        sc.render.resolution_x, sc.render.resolution_y = 960, 540
        bm = bmesh.new()
        bmesh.ops.create_circle(bm, cap_ends=True, radius=ground, segments=64)
        bm.transform(Matrix.Translation((0, 0, -0.02)))
        g = self.mesh(None, bm, "snow", name="preview_ground")
        w = bpy.data.worlds.new("W")
        sc.world = w
        w.use_nodes = True
        bg = w.node_tree.nodes["Background"]
        bg.inputs["Color"].default_value = (0.50, 0.62, 0.82, 1)
        bg.inputs["Strength"].default_value = 0.75
        sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
        sun.rotation_euler = (math.radians(58), 0, math.radians(-28))
        sun.data.color = (1.0, 0.90, 0.76)
        sun.data.energy = 2.6
        sun.data.angle = math.radians(2)
        sc.collection.objects.link(sun)
        sc.view_settings.view_transform = "AgX"
        for x, y, z, i in self.lamps:  # stand-ins for the game's interior lights
            li = bpy.data.objects.new("lamp", bpy.data.lights.new("lamp", "POINT"))
            li.location = (x, y, z)
            li.data.color = (1.0, 0.72, 0.45)
            li.data.energy = i * 2.2
            li.data.shadow_soft_size = 0.15
            sc.collection.objects.link(li)
        prev = os.path.join(ROOT, "previews", "frost")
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
