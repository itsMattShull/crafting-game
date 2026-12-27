"""What the furry creatures' scripts share (creature_glimmer.py, creature_puffram.py): sculpting and painting helpers, and
a posing toolkit that keeps planted feet planted and lays bodies on the ground. Importing it empties the scene.
Blender Z-up, animals face -Y, their left is +X.
"""
import bpy, bmesh, math, os
from mathutils import Vector, Matrix

FPS = 30
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.fps = FPS


def V(*a):
    return Vector(a)


def D(a):
    return math.radians(a)


def lin(c):
    return tuple((x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c)


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def step(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------ materials
def mat(name, rough=0.8, emit=None, spec=0.3):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bs = nt.nodes["Principled BSDF"]
    bs.inputs["Roughness"].default_value = rough
    bs.inputs["Specular IOR Level"].default_value = spec
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Col"
    nt.links.new(vc.outputs["Color"], bs.inputs["Base Color"])
    if emit:
        bs.inputs["Emission Color"].default_value = (*lin(emit), 1)
        bs.inputs["Emission Strength"].default_value = 1.0
    return m


# ------------------------------------------------------------------ mesh helpers
def link(me, name="o"):
    o = bpy.data.objects.new(name, me)
    sc.collection.objects.link(o)
    return o


def smooth_shade(o):
    for p in o.data.polygons:
        p.use_smooth = True


def ell(c, r, rot=(0, 0, 0), seg=16):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2 + 2, radius=1)
    me = bpy.data.meshes.new("e")
    bm.to_mesh(me)
    bm.free()
    r = r if hasattr(r, "__len__") else (r, r, r)
    M = Matrix.Translation(c) @ Matrix.Rotation(D(rot[2]), 4, "Z") @ Matrix.Rotation(D(rot[1]), 4, "Y") \
        @ Matrix.Rotation(D(rot[0]), 4, "X") @ Matrix.Diagonal((*r, 1))
    me.transform(M)
    o = link(me)
    smooth_shade(o)
    return o


def catmull(pts, radii, n=10):
    pts = [Vector(p) for p in pts]
    path, rad = [], []
    for i in range(len(pts) - 1):
        p0, p1, p2, p3 = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, len(pts) - 1)]
        for k in range(n):
            t = k / n
            path.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                               + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
            rad.append(radii[i] + (radii[i + 1] - radii[i]) * t)
    path.append(pts[-1])
    rad.append(radii[-1])
    return path, rad


def tube(pts, radii, seg=10, n=4):
    path, rad = catmull(pts, radii, n)
    bm = bmesh.new()
    rings, side = [], None
    for i, p in enumerate(path):
        d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        if side is None:
            side = d.cross(V(0, 0, 1) if abs(d.z) < 0.9 else V(1, 0, 0)).normalized()
        else:
            side = (side - d * side.dot(d)).normalized()
        o2 = d.cross(side)
        rings.append([bm.verts.new(p + (side * math.cos(a) + o2 * math.sin(a)) * rad[i])
                      for a in (2 * math.pi * j / seg for j in range(seg))])
    for a, b in zip(rings, rings[1:]):
        for j in range(seg):
            bm.faces.new((a[j], a[(j + 1) % seg], b[(j + 1) % seg], b[j]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("t")
    bm.to_mesh(me)
    bm.free()
    o = link(me)
    smooth_shade(o)
    return o


def join(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    objs[0].name = name
    return objs[0]


def apply_mod(o, name, kind, **kw):
    bpy.context.view_layer.objects.active = o
    md = o.modifiers.new(name, kind)
    for k, v in kw.items():
        setattr(md, k, v)
    bpy.ops.object.modifier_apply(modifier=md.name)


def blob(parts, voxel=0.003, sm=8, name="body"):
    objs = []
    for p in parts:
        if p[0] == "cap":
            _, a, b, ra, rb = p
            a, b = Vector(a), Vector(b)
            n = max(5, int((b - a).length / (min(ra, rb) * 0.35)) + 1)
            for i in range(n + 1):
                u = i / n
                objs.append(ell(a.lerp(b, u), ra + (rb - ra) * u, seg=12))
        else:
            objs.append(ell(p[0], p[1], p[2] if len(p) > 2 else (0, 0, 0), seg=20))
    body = join(objs, name)
    apply_mod(body, "rm", "REMESH", mode="VOXEL", voxel_size=voxel)
    apply_mod(body, "sm", "SMOOTH", factor=0.6, iterations=sm)
    smooth_shade(body)
    return body


def carve(o, centre, radius, depth, axis=None):
    me = o.data
    me.update()
    c = Vector(centre)
    ns = [v.normal.copy() for v in me.vertices]
    for i, v in enumerate(me.vertices):
        d = (v.co - c).length
        if d < radius:
            w = 1 - step(0, 1, d / radius)
            v.co -= (Vector(axis) if axis else ns[i]) * depth * w
    me.update()


def decimate(o, tris):
    n = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if n > tris:
        apply_mod(o, "dec", "DECIMATE", ratio=tris / n)
    smooth_shade(o)


def paint(o, material, col, furlen=None, flow=None):
    """Vertex colour (given as sRGB), fur length (m) and comb direction (Blender axes) from position and normal."""
    me = o.data
    me.update()
    ns = [v.normal.copy() for v in me.vertices]
    cols, lens, flows = [], [], []
    for i, v in enumerate(me.vertices):
        p, n = v.co, ns[i]
        cols += [*lin(col(p, n)), 1.0]
        lens.append(furlen(p, n) if furlen else 0.0)
        f = Vector(flow(p, n)) if flow else V(0, 0, -1)
        f = f - n * f.dot(n)
        f = f.normalized() if f.length > 1e-5 else V(0, 0, 0)
        flows += [f.x, f.z, -f.y]  # glTF axes: the exporter leaves custom attributes as they are
    for a in ("Col", "_furlen", "_flow"):
        if a in me.attributes:
            me.attributes.remove(me.attributes[a])
    me.color_attributes.new("Col", "FLOAT_COLOR", "POINT").data.foreach_set("color", cols)
    me.attributes.new("_furlen", "FLOAT", "POINT").data.foreach_set("value", lens)
    me.attributes.new("_flow", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", flows)
    me.color_attributes.active_color = me.color_attributes["Col"]
    me.materials.clear()
    me.materials.append(material)


# ------------------------------------------------------------------ eyes
def frame(look):
    l = look.normalized()
    right = l.cross(V(0, 0, 1)).normalized()
    return l, right, right.cross(l)


def shell(c, r, look, keep, col, material, segs=(24, 18)):
    """Part of a ball facing `look`: keep(d, l, right, up) picks which directions d stay, col paints them."""
    l, right, up = frame(look)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs[0], v_segments=segs[1], radius=r)
    bmesh.ops.transform(bm, matrix=l.to_track_quat("Z", "Y").to_matrix().to_4x4(), verts=bm.verts)
    if keep:
        dead = [f for f in bm.faces if not keep(f.calc_center_median().normalized(), l, right, up)]
        bmesh.ops.delete(bm, geom=dead, context="FACES")
    bmesh.ops.translate(bm, verts=bm.verts, vec=c)
    me = bpy.data.meshes.new("s")
    bm.to_mesh(me)
    bm.free()
    o = link(me)
    smooth_shade(o)
    paint(o, material, lambda p, n: col((p - c).normalized(), l, right, up))
    return o


def make_eye(c, r, look, gaze, s, iris, skin, eye, glint, lid, pupil=26, rim=54, wide=49, high=41, low=29, tilt=7):
    """An eyeball looking along `gaze`, with catchlights, the lids that are always there and the lid that blinks.
    iris: (dark, mid, bright) colours. Returns [(object, bone)]."""
    out = []

    def eye_col(d, l, right, up):
        ang = math.degrees(math.acos(max(-1, min(1, d.dot(gaze)))))
        if ang < pupil:
            return (0.02, 0.012, 0.01)
        if ang < rim:
            k = (ang - pupil) / (rim - pupil)
            below = step(0.1, -0.7, d.dot(up))
            c_ = mix(iris[0], iris[1], step(0.0, 0.4, k))
            c_ = mix(c_, iris[2], below * step(0.05, 0.5, k))
            return mix(c_, (0.07, 0.035, 0.02), step(0.75, 1.0, k))
        return mix((0.2, 0.12, 0.09), (0.55, 0.42, 0.36), step(rim + 3, rim + 22, ang))

    out.append((shell(c, r, gaze, None, eye_col, eye, segs=(32, 24)), "head"))
    to_eye = (gaze + V(0, -0.2, 0)).normalized()
    for off, size in ((V(0.3, 0, 0.36), 0.17), (V(-0.3, 0, -0.32), 0.07)):
        gd = (to_eye + off).normalized()
        g = ell((0, 0, 0), (r * size, r * size, r * size * 0.35), seg=10)
        g.data.transform(gd.to_track_quat("Z", "Y").to_matrix().to_4x4())
        g.data.transform(Matrix.Translation(c + gd * r * 1.01))
        paint(g, glint, lambda p, n: (1, 0.98, 0.95))
        out.append((g, "head"))
    dark = (0.05, 0.032, 0.038)

    def opening(d, l, right, up):
        z = d.dot(l)
        if z <= 0:
            return 9.0
        az = math.degrees(math.atan2(d.dot(right), z))
        el = math.degrees(math.asin(max(-1, min(1, d.dot(up)))))
        t = D(tilt) * (1 if right.x * s > 0 else -1)
        a2 = az * math.cos(t) + el * math.sin(t)
        e2 = -az * math.sin(t) + el * math.cos(t)
        return (abs(a2) / wide) ** 2 + (abs(e2) / (high if e2 > 0 else low)) ** 2

    # the lids that are always there, leaving an almond opening with a dark rim
    out.append((shell(c, r * 1.075, look, lambda *d: opening(*d) > 0.95 and d[0].dot(d[1]) > -0.15,
                      lambda *d: mix(dark, skin, step(1.05, 1.6, opening(*d))), lid, segs=(64, 48)), "head"))
    # the upper lid that blinks: rests above the opening and swings down over it
    phi = lambda d, l, right, up: math.degrees(math.atan2(d.dot(up), d.dot(l)))
    out.append((shell(c, r * 1.12, look, lambda *d: 42 < phi(*d) < 156 and abs(d[0].dot(d[2])) < 0.93,
                      lambda *d: mix(dark, skin, step(46, 58, phi(*d))), lid, segs=(32, 24)), f"lid{s}"))
    return out


# ------------------------------------------------------------------ rigging
def make_rig(name, bones):
    """An armature from [(name, head, tail, parent)]."""
    arm = bpy.data.armatures.new(name)
    rig = bpy.data.objects.new(name, arm)
    sc.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for bn, h, t, parent in bones:
        b = arm.edit_bones.new(bn)
        b.head, b.tail = h, t
        b.roll = 0
        if parent:
            b.parent = arm.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


def heat_weights(o, rig, names):
    """Blender's automatic weights to these bones alone."""
    for b in rig.data.bones:
        b.use_deform = b.name in names
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    heavy = sum(1 for v in o.data.vertices if v.groups)
    print("RESULT heat verts", heavy, "of", len(o.data.vertices))
    assert heavy == len(o.data.vertices)
    o.parent = None
    for m in list(o.modifiers):
        o.modifiers.remove(m)
    for b in rig.data.bones:
        b.use_deform = b.name != "root"


def group(o, name):
    return o.vertex_groups.get(name) or o.vertex_groups.new(name=name)


def chain_weights(o, names, at):
    """Weights along a chain of bones: at(co) says how far along a point is, in bones; they blend at the joints."""
    for v in o.data.vertices:
        i = at(v.co)
        k = min(len(names) - 1, int(i))
        f = i - k
        w = {}
        if f > 0.7 and k < len(names) - 1:
            a = (f - 0.7) / 0.6
            w[names[k]] = w.get(names[k], 0) + 1 - a
            w[names[k + 1]] = w.get(names[k + 1], 0) + a
        elif f < 0.3 and k > 0:
            a = (0.3 - f) / 0.6
            w[names[k]] = w.get(names[k], 0) + 1 - a
            w[names[k - 1]] = w.get(names[k - 1], 0) + a
        else:
            w[names[k]] = 1
        for bn, x in w.items():
            group(o, bn).add([v.index], x, "ADD")


def finish_mesh(objs, rig, name):
    mesh = join(objs, name)
    mesh.modifiers.new("rig", "ARMATURE").object = rig
    mesh.parent = rig
    return mesh


def export_creature(path, rig, mesh):
    print("RESULT tris", sum(len(p.vertices) - 2 for p in mesh.data.polygons), "verts", len(mesh.data.vertices),
          "bones", len(rig.data.bones), CLIPS)
    for n, (sunk, over) in LOW.items():
        if sunk or over > 3:
            print("RESULT check", n, "sinks (mm):", sunk, "legs overreach (mm):", over)
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = rig
    rig.animation_data.action = bpy.data.actions["stand"]
    sc.frame_set(1)
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB", export_skins=True,
                              export_animations=True, export_animation_mode="ACTIONS", export_vertex_color="ACTIVE",
                              export_def_bones=False, export_force_sampling=True, export_attributes=True,
                              export_morph=False)
    print("RESULT glb", os.path.getsize(path))


# ------------------------------------------------------------------ machine models
SOLIDS = {}


def solid(col, rough=0.85, name="tone", glow=0.0):
    """The game draws machine models in their materials' plain colours (render/merged.ts), so one material a tone."""
    if (col, rough, glow) not in SOLIDS:
        m = bpy.data.materials.new(f"{name}{len(SOLIDS)}")
        m.use_nodes = True
        bs = m.node_tree.nodes["Principled BSDF"]
        bs.inputs["Base Color"].default_value = (*lin(col), 1)
        bs.inputs["Roughness"].default_value = rough
        if glow:
            bs.inputs["Emission Color"].default_value = (*lin(col), 1)
            bs.inputs["Emission Strength"].default_value = glow
        SOLIDS[(col, rough, glow)] = m
    return SOLIDS[(col, rough, glow)]


def tinted(o, col, pieces, rough=0.85, glow=0.0):
    o.data.materials.clear()
    o.data.materials.append(solid(col, rough, glow=glow))
    pieces.append(o)
    return o


def export_plain(path, o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB", export_animations=False,
                              export_vertex_color="NONE")
    print("RESULT", os.path.basename(path), "tris", sum(len(p.vertices) - 2 for p in o.data.polygons), "bytes",
          os.path.getsize(path))


# ------------------------------------------------------------------ posing
# A pose: {bone: {"r": (pitch, roll, yaw), "w": offset, "q": rotation}} in armature axes: pitch + tips the nose down,
# roll + rolls the top toward +x (its left), yaw + turns toward +x. On top of that a pose can ask, in world terms, for
# where its feet stand ("_feet"), which way each length of tail points ("_tail") and which way it faces ("_head");
# finish() works out the bones, so feet stay planted and joints never come apart.
# Filled in by bind(), and shared with the scripts that import them
RIG, MESH, NOSE, TAIL_BASE = [], [], [], []
REST, HEADS, PARENT, LEG, TOE = {}, {}, {}, {}, {}
CHAIN, TAIL_REST, VG = [], [], []
HOOKS = []  # called with each pose as it is finished, before its legs are solved
I3 = Matrix.Identity(3)
TORSO = {"hips", "mid", "chest"}


def bind(rig, mesh, legs, nose, tail, toe=(0, -0.02, -0.014)):
    """Pose this rig from now on. legs: {(kind, side): [hip, knee, hock, ankle]}; tail: [(bone, from, to)]."""
    rig.animation_data_create()
    for pb in rig.pose.bones:
        pb.rotation_mode = "QUATERNION"
    RIG.append(rig)
    MESH.append(mesh)
    NOSE.append(nose)
    TAIL_BASE.append(tail[0][1])
    for b in rig.data.bones:
        REST[b.name] = b.matrix_local.to_3x3()
        HEADS[b.name] = b.head_local.copy()
        PARENT[b.name] = b.parent.name if b.parent else None
    LEG.update(legs)
    # what a foot turns about: where its toes meet the ground
    TOE.update({k: j[3] + Vector(toe) for k, j in legs.items()})
    CHAIN.extend(bn for bn, _, _ in tail)
    TAIL_REST.extend(b - a for _, a, b in tail)
    groups = {g.index: g.name for g in mesh.vertex_groups}
    VG.extend(max(((g.weight, groups[g.group]) for g in v.groups), default=(0, ""))[1] for v in mesh.data.vertices)


def P():
    return {}


def add(pose, bn, r=None, w=None):
    d = pose.setdefault(bn, {})
    if r is not None:
        d["r"] = tuple(a + b for a, b in zip(d.get("r", (0, 0, 0)), r))
    if w is not None:
        d["w"] = tuple(a + b for a, b in zip(d.get("w", (0, 0, 0)), w))
    return pose


def qarm(r):
    pitch, roll, yaw = r
    return Matrix.Rotation(D(yaw), 3, "Z") @ Matrix.Rotation(D(roll), 3, "Y") @ Matrix.Rotation(D(pitch), 3, "X")


def fk(pose, bn):
    """The matrix taking rest points on this bone to where the pose puts them."""
    if bn is None:
        return Matrix.Identity(4)
    d = pose.get(bn, {})
    turn = qarm(d.get("r", (0, 0, 0))) @ d.get("q", I3)
    h = HEADS[bn]
    return fk(pose, PARENT[bn]) @ Matrix.Translation(h + Vector(d.get("w", (0, 0, 0)))) @ turn.to_4x4() @ Matrix.Translation(-h)


def face(pose, bn, R):
    """Turn a bone to this orientation in the world (relative to rest), whatever its parents do."""
    pose.setdefault(bn, {})["q"] = fk(pose, PARENT[bn]).to_3x3().inverted() @ R
    pose[bn]["r"] = (0, 0, 0)


def point(pose, bn, rest_dir, to):
    """Swing a bone so that its rest direction points along `to` in the world."""
    par = fk(pose, PARENT[bn]).to_3x3()
    d = pose.setdefault(bn, {})
    d["q"] = Vector(rest_dir).rotation_difference(par.inverted() @ Vector(to)).to_matrix()


BONES = {"f": ("uarm", "farm", "paw"), "h": ("thigh", "shank", "foot")}
OVER = [0.0]


def basis(a, n):
    a = a.normalized()
    n = (n - a * n.dot(a)).normalized()
    return Matrix((a, n, a.cross(n))).transposed()


def leg(pose, kind, s, toe, R):
    """Foot at `toe` turned to R (world); then the two leg bones above it, knee forward or elbow back."""
    up, low, foot = (f"{b}{s}" for b in BONES[kind])
    A, B_, C, _ = LEG[(kind, s)]
    parent = PARENT[up]
    top = fk(pose, parent)
    hip = top @ A
    want = toe + R @ (C - TOE[(kind, s)])
    la, lb = (B_ - A).length, (C - B_).length
    d = want - hip
    far = (la + lb) * 0.997
    if d.length > far:
        OVER[0] = max(OVER[0], d.length - far)
        d = d.normalized() * far
        want = hip + d
    if d.length < abs(la - lb) + 0.004:
        d = d.normalized() * (abs(la - lb) + 0.004)
        want = hip + d
    dn = d.normalized()
    across = top.to_3x3() @ V(1, 0, 0)  # the joint folds in the plane of the body, a little outward
    pole = across.cross(dn).normalized() * (1 if kind == "f" else -1) + across * s * (0.06 if kind == "f" else 0.3)
    if kind == "h":  # sitting folds the knees up beside the belly
        fold = pose.get("_haunch", 0.0)
        pole = pole * (1 - fold) + V(s * 0.35, -0.5, 1).normalized() * fold
    side = (pole - dn * pole.dot(dn)).normalized()
    x = (la * la - lb * lb + d.length_squared) / (2 * d.length)
    knee = hip + dn * x + side * math.sqrt(max(0.0, la * la - x * x))
    nr = (B_ - A).cross(C - B_)
    n = (knee - hip).cross(want - knee)
    par = top.to_3x3()
    Ru = basis(knee - hip, n) @ basis(B_ - A, nr).inverted()
    Rl = basis(want - knee, n) @ basis(C - B_, nr).inverted()
    pose[up] = {"q": par.inverted() @ Ru}
    pose[low] = {"q": Ru.inverted() @ Rl}
    root = fk(pose, "root")
    pose[foot] = {"q": root.to_3x3().inverted() @ R, "w": tuple(root.inverted() @ want - C)}


def finish(pose):
    for i, to in enumerate(pose.get("_tail", ())):
        point(pose, CHAIN[i], TAIL_REST[i], to)
    if "_head" in pose:
        face(pose, "head", qarm(pose["_head"]))
    for hook in HOOKS:
        hook(pose)
    root = fk(pose, "root")
    for (kind, s), (toe, tilt, yaw) in pose.get("_feet", {}).items():
        R = qarm((tilt, 0, yaw))
        if pose.get("_rolled"):  # feet that ride with the body, off the ground
            toe, R = root @ Vector(toe), root.to_3x3() @ R
        leg(pose, kind, s, Vector(toe), R)
    return pose


def apply(pose):
    for pb in RIG[0].pose.bones:
        d = pose.get(pb.name, {})
        R = REST[pb.name]
        turn = qarm(d.get("r", (0, 0, 0))) @ d.get("q", I3)
        pb.rotation_quaternion = (R.inverted() @ turn @ R).to_quaternion()
        pb.location = R.inverted() @ Vector(d.get("w", (0, 0, 0)))
        k = d.get("s", 1.0)  # a bone may shrink what hangs on it (a sail folded away)
        pb.scale = (k, k, k)


def paw(pose, kind, s, dy=0.0, dz=0.0, dx=0.0, tilt=0.0, yaw=0.0):
    """Stand a foot this far from its rest place (dx outward), tipped (+ heel up and over the toes) and turned."""
    pose.setdefault("_feet", {})[(kind, s)] = (TOE[(kind, s)] + V(s * dx, dy, dz), tilt, s * yaw)


def smooth(u):
    u = max(0.0, min(1.0, u))
    return u * u * (3 - 2 * u)


def curve(f, pts):
    if f <= pts[0][0]:
        return pts[0][1]
    for (a, va), (b, vb) in zip(pts, pts[1:]):
        if f <= b:
            return va + (vb - va) * smooth((f - a) / max(1e-6, b - a))
    return pts[-1][1]


LOW = {}


def lowest(pose):
    """How low each part of the skin comes in a finished pose."""
    RIG[0].animation_data.action = None  # or it would pose the rig instead
    apply(pose)
    bpy.context.view_layer.update()
    ev = MESH[0].evaluated_get(bpy.context.evaluated_depsgraph_get())
    low = {}
    for v, g in zip(ev.data.vertices, VG):
        if v.co.z < low.get(g, 9):
            low[g] = v.co.z
    return low


def rest_on(build, bones, z=0.002, steps=5):
    """How far to lower a pose for these parts to rest on the ground (the skin shifts as the legs fold, so step up to it)."""
    drop = 0.0
    for _ in range(steps):
        low = lowest(finish(build(drop)))
        drop += min(low[b] for b in bones if b in low) - z
    return drop


CLIPS = {}


def make(name, N, fn, loop=True):
    OVER[0] = 0.0
    poses = [finish(fn(f, f / N)) for f in range(N)]
    over = OVER[0]
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    poses.append(poses[0] if loop else finish(fn(N, 1.0)))
    RIG[0].animation_data.action = None
    worst = {}
    for pose in poses[:: max(1, N // 12)]:
        for g, z in lowest(pose).items():
            worst[g] = min(worst.get(g, 9), z)
    LOW[name] = ({g: round(z * 1000) for g, z in worst.items() if z < -0.006}, round(over * 1000))
    last = {}
    scaled = {bn for pose in poses for bn, d in pose.items() if isinstance(d, dict) and "s" in d}
    for i, pose in enumerate(poses):
        RIG[0].animation_data.action = act
        apply(pose)
        for pb in RIG[0].pose.bones:  # key every bone so clips never inherit a stale pose
            q = pb.rotation_quaternion.copy()
            if pb.name in last:
                q.make_compatible(last[pb.name])
                pb.rotation_quaternion = q
            last[pb.name] = q
            pb.keyframe_insert("rotation_quaternion", frame=i + 1)
            pb.keyframe_insert("location", frame=i + 1)
            if pb.name in scaled:
                pb.keyframe_insert("scale", frame=i + 1)
    CLIPS[name] = N


TAU = 2 * math.pi


def breathe(pose, t, n=2, k=1.0):
    q = math.sin(TAU * n * t)
    add(pose, "chest", r=(-1.0 * q * k, 0, 0))
    add(pose, "mid", r=(0.6 * q * k, 0, 0))
    add(pose, "neck", r=(0.5 * q * k, 0, 0))


def tail(pose, up=0.0, side=0.0, lag=0.0, curl=0.0):
    """The tail carried high, its own shape; side + swings it toward its left (+x)."""
    for i, bn in enumerate(CHAIN):
        k = (1.0, 0.7, 0.5, 0.35)[i]
        add(pose, bn, r=(up * (1 if i == 0 else 0) + curl * (i > 0), 0, -(side + lag * i) * k))


def tail_down(pose, sweep=0.0, lag=0.0, k=1.0):
    """The tail let down to lie along the ground in an easy curve, tip and light lifted. k 0 carries it high instead."""
    hips = fk(pose, "hips")
    z = (hips @ TAIL_BASE[0]).z
    dirs = []
    for i, (x, y, up) in enumerate(((0.12, 1.0, 0), (0.45, 0.9, 0), (0.75, 0.68, 0.1), (0.55, -0.1, 0.9))):
        long = TAIL_REST[i].length
        if i < 2:
            up = max(-0.8, min(0.1, (0.034 - z) / long))
        flat = V(x, y, 0).normalized() * math.sqrt(1 - up * up) if i < 3 else V(x, y, 0)
        d = Matrix.Rotation(D(-(sweep + lag * i)), 3, "Z") @ (flat + V(0, 0, up)).normalized()
        z += d.z * long
        high = hips.to_3x3() @ TAIL_REST[i].normalized()
        dirs.append((high * (1 - k) + d * k + V(1e-4, 0, 0)).normalized())
    pose["_tail"] = dirs


def ears(pose, back=0.0, out=0.0, tip=0.0, left=0.0, right=0.0):
    for s, extra in ((1, left), (-1, right)):
        add(pose, f"ear{s}", r=(-(back + extra), s * out, 0))
        add(pose, f"eartip{s}", r=(-tip, 0, 0))


def lids(pose, k):
    """0 open .. 1 shut"""
    for s in (-1, 1):
        add(pose, f"lid{s}", r=(76 * k, 0, 0))


def blink(pose, f, *at):
    for b in at:
        if b <= f < b + 5:
            lids(pose, (0.7, 1, 1, 0.6, 0.25)[int(f - b)])


def mouth(pose, k):
    add(pose, "jaw", r=(20 * k, 0, 0))


def reach_nose(build, z, bone="neck"):
    """The neck pitch that brings the nose to height z in the pose `build(pitch)` makes."""
    lo, hi = -20.0, 130.0
    for _ in range(24):
        m = (lo + hi) / 2
        if (fk(finish(build(m)), "head") @ NOSE[0]).z > z:
            lo = m
        else:
            hi = m
    return (lo + hi) / 2


def limb(pose, up, low, end, wrist, hint, R=None):
    """Two bones reaching from their parent for `wrist` (world), the elbow bent toward `hint`, and the end bone turned
    to R (world) if given. For limbs that are posed, not stood on: see leg() for planted feet."""
    top = fk(pose, PARENT[up])
    A = top @ HEADS[up]
    la, lb = (HEADS[low] - HEADS[up]).length, (HEADS[end] - HEADS[low]).length
    d = Vector(wrist) - A
    length = max(abs(la - lb) + 0.004, min(d.length, (la + lb) * 0.997))
    dn = d.normalized()
    pole = Vector(hint)
    pole = (pole - dn * pole.dot(dn)).normalized()
    x = (la * la - lb * lb + length * length) / (2 * length)
    elbow = A + dn * x + pole * math.sqrt(max(0.0, la * la - x * x))
    point(pose, up, HEADS[low] - HEADS[up], elbow - A)
    point(pose, low, HEADS[end] - HEADS[low], A + dn * length - elbow)
    if R is not None:
        face(pose, end, R)
