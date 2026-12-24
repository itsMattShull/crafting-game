"""cache_dropbag: the Warden's field pack, dropped where the player died. Bone canvas body slumped on its back in the
dust, charcoal front pocket, ochre compression straps, rolled top with buckle, one shoulder strap flopped out on the
ground, and an amber recovery tag lamp (node `dropbag_light`, not baked) the game pulses so the bag reads at night.
No clips: the game just removes the bag once it is emptied.
blender -b --factory-startup --python cache_dropbag.py   (or: python cache_dropbag.py with the bpy module)"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cache_common import *
from cache_common import _fin

# soft goods for the pack (canvas bake style): ochre webbing and charcoal panels
PALETTE["webbing"] = ((0.36, 0.19, 0.035), 0.88, 0.0, "canvas_dark")
PALETTE["panel"] = ((0.04, 0.043, 0.047), 0.86, 0.0, "canvas_dark")

random.seed(71)
c = Cache("dropbag", "dropbag"); k = c.k
S = lambda *a, **kw: slab(k, *a, **kw)
A = lambda p, *o: c.add(p, *o)
W, L, T = 0.38, 0.56, 0.21   # across (x), top-to-bottom (y, top end at +y), thickness (z, lying on its back)
c.piece("body"); c.piece("dropbag_light", pivot=(0.0, 0.14, T + 0.074), bake=False)

def strap(name, pts, w, t, mat, out=None):
    """Flat webbing along a path: a w x t rectangle section whose wide side faces `out(p)` (default straight up)."""
    pts = [Vector(p) for p in pts]; bm = bmesh.new(); rings = []
    for i, p in enumerate(pts):
        tg = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        n = Vector(out(p) if out else (0, 0, 1)); n = (n - tg * n.dot(tg)).normalized(); sd = tg.cross(n).normalized()
        rings.append([bm.verts.new(p + sd * (a * w / 2) + n * (b * t / 2)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    for i in range(len(rings) - 1):
        for j in range(4):
            bm.faces.new((rings[i][j], rings[i][(j + 1) % 4], rings[i + 1][(j + 1) % 4], rings[i + 1][j]))
    for r_ in (rings[0], rings[-1][::-1]): bm.faces.new(r_)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    return _fin(k, me, name, mat, bevel=min(t * 0.4, 0.002), seg=1, wn=True)

def chaikin(pts, n=2):
    P = [Vector(p) for p in pts]
    for _ in range(n):
        Q = [P[0]]
        for a, b in zip(P, P[1:]): Q += [a * 0.75 + b * 0.25, a * 0.25 + b * 0.75]
        P = Q + [P[-1]]
    return P

def nz(x, y, z, s=6.0, seed=0.0):
    return mnoise.noise(Vector((x * s + seed, y * s, z * s)))

def sag(x, y, z):
    # cloth: a full belly on top, sides slumping out, the bottom edge flattening into the dust, small wrinkles
    u, v = x / (W / 2), y / (L / 2)
    top = max(0.0, z) / (T / 2)
    # a pack narrows toward its top end and its top face is a full, rounded belly
    taper = -x * 0.16 * max(0.0, v)
    belly = (1 - u * u) * (1 - 0.6 * v * v) * 0.06 * top
    side = x * 0.12 * (1 - abs(z) / (T / 2)) * (1 - 0.4 * v * v)   # sides bulge out at mid height
    flat = -0.015 * (1 - top) if z < 0 else 0.0
    wr = nz(x, y, z, 7.0, 3.0) * 0.011 + nz(x, y, z, 19.0, 9.0) * 0.004
    return (taper + side + wr * 0.5, wr * 0.5, belly + flat + wr)

body = S("bag_body", (W, L, T), (0, 0, T / 2), "canvas", r=0.095, cuts=(5, 6, 3), dent=sag, seg=3)
A("body", body)
# base panel (charcoal, heavier canvas) peeking out under the body
A("body", S("base_panel", (W + 0.012, L - 0.05, 0.05), (0, 0, 0.022), "panel", r=0.02, cuts=(3, 4, 0),
            dent=lambda x, y, z: (0, 0, nz(x, y, z, 8.0, 1.0) * 0.006)))
# rolled top closure across the top end, with its ochre buckle strap
A("body", cylx(k, "roll", 0.062, W - 0.03, (0, L / 2 - 0.005, T * 0.56), "canvas", 'X', 14))
for sx in (-1, 1):
    A("body", cylx(k, "roll_end", 0.05, 0.03, (sx * (W / 2 - 0.02), L / 2 - 0.005, T * 0.56), "panel", 'X', 12))
RC = Vector((0, L / 2 - 0.005, T * 0.56))
A("body", strap("roll_strap", chaikin([(0.0, L / 2 - 0.1, T + 0.045), (0.0, L / 2 - 0.01, T * 0.56 + 0.068),
                                      (0.0, L / 2 + 0.066, T * 0.56), (0.0, L / 2 + 0.03, T * 0.18)]), 0.036, 0.005, "webbing",
               out=lambda p: p - RC))
A("body", S("roll_buckle", (0.05, 0.016, 0.04), (0.0, L / 2 + 0.065, T * 0.42), "steel_worn", r=0.005, rot=(math.radians(-15), 0, 0)))
# front pocket on the up-facing side: charcoal panel, bone flap, ochre zip pull line
A("body", S("pocket", (W - 0.1, L * 0.42, 0.06), (0, -0.07, T + 0.02), "panel", r=0.03, cuts=(3, 3, 1),
            dent=lambda x, y, z: (0, 0, (1 - (x / 0.14) ** 2) * 0.01 + nz(x, y, z, 14.0, 5.0) * 0.004)))
A("body", S("pocket_flap", (W - 0.085, 0.09, 0.022), (0, 0.06, T + 0.05), "canvas", r=0.01, rot=(math.radians(-8), 0, 0)))
A("body", S("zip", (W - 0.13, 0.008, 0.006), (0, -0.07 - L * 0.21 + 0.012, T + 0.052), "webbing"))
A("body", S("zip_pull", (0.016, 0.03, 0.006), (0.09, -0.07 - L * 0.21 + 0.002, T + 0.054), "steel_worn"))
# two ochre compression straps wrapping across the body, with buckles
BC = Vector((0, 0, T * 0.45))
for yy, wid in ((-0.15, 0.04), (0.12, 0.034)):
    hw = W / 2 + 0.12 * W / 2 * (1 - 0.4 * (yy / (L / 2)) ** 2) - 0.16 * W / 2 * max(0.0, yy / (L / 2))
    pts = [(-hw + 0.012, yy, 0.02), (-hw - 0.008, yy, T * 0.5), (-hw + 0.06, yy, T + 0.035), (0.0, yy, T + (0.105 if yy < 0 else 0.07)),
           (hw - 0.06, yy, T + 0.035), (hw + 0.008, yy, T * 0.5), (hw - 0.012, yy, 0.02)]
    A("body", strap("comp_strap", chaikin(pts), wid, 0.006, "webbing", out=lambda p: Vector((p.x, 0, p.z)) - BC))
    A("body", S("comp_buckle", (0.016, wid + 0.012, 0.034), (hw + 0.012, yy, T * 0.5), "steel_worn", r=0.004))
# side bottle sleeve (left) and a loop of cord (right)
A("body", cylx(k, "sleeve", 0.045, 0.16, (-W / 2 - 0.035, -0.1, 0.07), "panel", 'Y', 12))
A("body", cylx(k, "sleeve_rim", 0.048, 0.02, (-W / 2 - 0.035, -0.02, 0.07), "webbing", 'Y', 12))
A("body", torus_arc(k, "cord", 0.05, 0.005, (W / 2 + 0.01, -0.22, 0.12), "rope", a0=-1.2, a1=4.2, seg=14, sides=5, plane='YZ'))
# shoulder straps: one tucked along the base, one flopped out across the ground
flop = chaikin([(0.12, L / 2 - 0.08, 0.03), (W / 2 + 0.06, L / 2 - 0.03, 0.012), (W / 2 + 0.17, 0.13, 0.008),
                 (W / 2 + 0.21, -0.05, 0.008), (W / 2 + 0.13, -0.21, 0.01), (W / 2 + 0.0, -L / 2 + 0.05, 0.02)], 3)
A("body", strap("strap_flop", flop, 0.05, 0.012, "webbing"))
pad = flop[3:len(flop) - 6]
A("body", strap("strap_pad", [p + Vector((0, 0, 0.007)) for p in pad], 0.066, 0.016, "panel"))
A("body", S("strap_buckle", (0.05, 0.03, 0.01), tuple(flop[-5] + Vector((0, 0, 0.01))), "steel_worn", r=0.003))
# grab loop at the top
A("body", strap("grab", [(0.0, L / 2 - 0.02, T + 0.0), (0.0, L / 2 + 0.02, T + 0.04), (0.0, L / 2 + 0.07, T + 0.03), (0.0, L / 2 + 0.07, T * 0.8)],
               0.026, 0.005, "webbing", out=lambda p: p - RC))
# the Warden mark (ring + sprout) stencilled on the pocket in ochre
A("body", torus_arc(k, "mark_ring", 0.032, 0.0035, (-0.0, -0.11, T + 0.052), "webbing", a0=0, a1=2 * math.pi, seg=18, sides=4, plane='XY'))
A("body", S("mark_stem", (0.005, 0.034, 0.003), (0, -0.115, T + 0.054), "webbing"))
# recovery tag on the flap: charcoal housing with the amber lamp (its own piece)
A("body", cylx(k, "tag_housing", 0.032, 0.03, (0.0, 0.14, T + 0.055), "charcoal", 'Z', 14))
A("dropbag_light", cylx(k, "tag_lens", 0.022, 0.012, (0.0, 0.14, T + 0.074), "lamp_amber", 'Z', 14))

c.interact = (0.0, 0.0, T * 0.8)
c.extras = {"light_node": "dropbag_light", "light_states": "pulses amber while the bag waits to be emptied"}
c.cam.update(az=-32, el=30, dist=1.9)
c.poses = {"rest": {}}
stats = c.finish(atlas=(512 if FAST else 1024), samples=(8 if FAST else 24))
# the stock exporter in the bpy module has no meshopt: run gltf-transform meshopt on the result (see reclaimer notes)
path, size = c.export(meshopt=False)
outs = []
if not os.environ.get('CACHE_EXPORT_ONLY'):
    c.stage(res=(800, 450) if FAST else (1600, 900)); c.freeze_bbox()
    if os.environ.get('CACHE_CYCLES'):  # no GPU/EGL (cloud container): preview with Cycles on the CPU
        c.sc.render.engine = 'CYCLES'; c.sc.cycles.samples = 48; c.sc.cycles.device = 'CPU'
    outs.append(c.render("dropbag_rest", bb="rest"))
    outs.append(c.render("dropbag_top", bb="rest", az=10, el=70, dist=1.7))
    outs.append(c.render("dropbag_far", bb="rest", az=150, el=22, dist=3.2))
print("CACHE_DONE", c.cid, {"tris": stats["_total"], "bytes": size}, outs)
