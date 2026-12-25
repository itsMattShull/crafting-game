/**
 * Opens the Pumphouse's doorway and windows. lm_pumphouse.py cuts them with one joined boolean whose cutters
 * overlap, which left a pocket behind each opening and the wall's inner face whole across it, so nobody could walk
 * in. This edits the shipped GLB only (the baked textures are kept): it removes the pockets and the inner faces and
 * rebuilds those faces with the openings in them. It also lays the lifted-off pump motor flat. Safe to run twice.
 *
 *   npm i --no-save @gltf-transform/core@4 @gltf-transform/extensions@4 meshoptimizer
 *   node tools/patch_pumphouse.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { ShapeUtils, Vector2 } from 'three';

const file = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../public/models/landmarks/lm_pumphouse.glb',
);

// the building's frame in the Blender script: MB = translate(6.5, yFace, 0.45) * rotateZ(-turn)
const R = 26;
const turn = Math.asin(6.5 / R);
const yFace = -R + Math.sqrt(R * R - 6.5 * 6.5);
const cos = Math.cos(turn);
const sin = Math.sin(turn);
/** glTF model space -> building-local Blender space (z up, door on -y) */
function toLocal([gx, gy, gz]) {
  const x = gx - 6.5;
  const y = -gz - yFace;
  return [cos * x - sin * y, sin * x + cos * y, gy - 0.45];
}
function toModel([x, y, z]) {
  return [cos * x + sin * y + 6.5, z + 0.45, -(-sin * x + cos * y + yFace)];
}

/** door opening (local x, z): 2.2 m wide, straight to 1.8, then round */
const inDoor = (x, z, grow = 0) =>
  z > -0.02 && (z <= 1.8 ? Math.abs(x) <= 1.1 + grow : Math.hypot(x, z - 1.8) <= 1.1 + grow);
const WINDOWS = [-1.7, -3.2, -4.7];
/** window opening (local y, z): 1.0 m wide from z 1.25, straight 1.1, then round */
const inWindow = (y, z, wy, grow = 0) =>
  z >= 1.25 - grow &&
  (z <= 2.35 ? Math.abs(y - wy) <= 0.5 + grow : Math.hypot(y - wy, z - 2.35) <= 0.5 + grow);

function arch(cx, z0, half, spring, steps = 16) {
  const pts = [
    [cx - half, z0],
    [cx + half, z0],
  ];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI;
    pts.push([cx + half * Math.cos(a), spring + half * Math.sin(a)]);
  }
  pts.push([cx - half, z0]);
  return pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 1e-4);
}

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(file);
const node = doc
  .getRoot()
  .listNodes()
  .find((n) => n.getName() === 'ph_exterior');
const prim = node.getMesh().listPrimitives()[0];
const attr = (s) => prim.getAttribute(s);
const pos = [...attr('POSITION').getArray()];
const nrm = [...attr('NORMAL').getArray()];
const uv = [...attr('TEXCOORD_0').getArray()];
const idx = [...prim.getIndices().getArray()];

const vert = (i) => toLocal(pos.slice(i * 3, i * 3 + 3));
const near = (a, b) => Math.abs(a - b) < 0.006;

/** The three inner wall faces that were never cut: which local axis/value they lie on and their openings. */
const WALLS = [
  { axis: 1, at: -6.3, along: 0, holes: [], door: true },
  { axis: 0, at: -4.1, along: 1, holes: WINDOWS },
  { axis: 0, at: 4.1, along: 1, holes: WINDOWS },
];
const found = WALLS.map(() => []);
const keep = [];
let dropped = 0;
for (let t = 0; t < idx.length; t += 3) {
  const tri = [idx[t], idx[t + 1], idx[t + 2]];
  const p = tri.map(vert);
  // the whole inner wall faces (large triangles flat on the wall plane)
  const w = WALLS.findIndex((wall) => p.every((v) => near(v[wall.axis], wall.at)));
  if (w >= 0) {
    const span = Math.max(...p.map((v) => v[WALLS[w].along])) - Math.min(...p.map((v) => v[WALLS[w].along]));
    const tall = Math.max(...p.map((v) => v[2])) - Math.min(...p.map((v) => v[2]));
    if (span > 5 && tall > 3) {
      found[w].push(tri);
      continue;
    }
  }
  // the pockets the boolean left behind each opening, sticking into the room
  const pocket =
    p.every((v) => v[1] >= -6.301 && v[1] <= -6.0 && inDoor(v[0], v[2], 0.006)) ||
    [-1, 1].some((sx) =>
      WINDOWS.some((wy) =>
        p.every((v) => sx * v[0] >= 3.8 && sx * v[0] <= 4.101 && inWindow(v[1], v[2], wy, 0.006)),
      ),
    );
  if (pocket) {
    dropped++;
    continue;
  }
  keep.push(...tri);
}

let added = 0;
for (let w = 0; w < WALLS.length; w++) {
  const wall = WALLS[w];
  if (!found[w].length) continue; // already patched
  const verts = [...new Set(found[w].flat())];
  const local = verts.map(vert);
  const a0 = Math.min(...local.map((v) => v[wall.along]));
  const a1 = Math.max(...local.map((v) => v[wall.along]));
  const z0 = Math.min(...local.map((v) => v[2]));
  const z1 = Math.max(...local.map((v) => v[2]));
  // the face's UVs are flat, so they are an affine function of (along, z): take them from its corners
  const corner = (a, z) => {
    let best = 0;
    for (let i = 1; i < local.length; i++)
      if (
        Math.hypot(local[i][wall.along] - a, local[i][2] - z) <
        Math.hypot(local[best][wall.along] - a, local[best][2] - z)
      )
        best = i;
    return verts[best];
  };
  const [c00, c10, c01] = [corner(a0, z0), corner(a1, z0), corner(a0, z1)];
  const uvAt = (a, z) => {
    const s = (a - a0) / (a1 - a0);
    const u = (z - z0) / (z1 - z0);
    return [0, 1].map(
      (k) =>
        uv[c00 * 2 + k] + s * (uv[c10 * 2 + k] - uv[c00 * 2 + k]) + u * (uv[c01 * 2 + k] - uv[c00 * 2 + k]),
    );
  };
  const contour = [];
  const holes = [];
  if (wall.door) {
    // the doorway reaches the floor, so it is a notch in the outline rather than a hole
    contour.push([a0, z0], [-1.1, z0]);
    for (let i = 0; i <= 16; i++) {
      const a = Math.PI - (i / 16) * Math.PI;
      contour.push([1.1 * Math.cos(a), 1.8 + 1.1 * Math.sin(a)]);
    }
    contour.push([1.1, z0], [a1, z0], [a1, z1], [a0, z1]);
  } else {
    contour.push([a0, z0], [a1, z0], [a1, z1], [a0, z1]);
    for (const wy of wall.holes) holes.push(arch(wy, 1.25, 0.5, 2.35).slice(0, -1));
  }
  const all = [...contour, ...holes.flat()];
  const v2 = (l) => l.map(([x, y]) => new Vector2(x, y));
  const faces = ShapeUtils.triangulateShape(v2(contour), holes.map(v2));
  // inward normal of the wall face, in model space
  const inward = [0, 0, 0];
  inward[wall.axis] = wall.axis === 1 ? 1 : -Math.sign(wall.at);
  const o = toModel([0, 0, 0]);
  const n = toModel(inward).map((c, i) => c - o[i]);
  const base = pos.length / 3;
  for (const [a, z] of all) {
    const l = [0, 0, z];
    l[wall.axis] = wall.at;
    l[wall.along] = a;
    pos.push(...toModel(l));
    nrm.push(...n);
    uv.push(...uvAt(a, z));
  }
  for (const f of faces) {
    const q = f.map((i) => pos.slice((base + i) * 3, (base + i) * 3 + 3));
    const e1 = q[1].map((c, k) => c - q[0][k]);
    const e2 = q[2].map((c, k) => c - q[0][k]);
    const cross = [
      e1[1] * e2[2] - e1[2] * e2[1],
      e1[2] * e2[0] - e1[0] * e2[2],
      e1[0] * e2[1] - e1[1] * e2[0],
    ];
    const facing = cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2];
    const order = facing >= 0 ? f : [f[0], f[2], f[1]];
    keep.push(...order.map((i) => base + i));
    added++;
  }
}

/**
 * The second pump's motor, lifted off and set down, was left tipped on its rim, which reads as floating from the
 * floor. Lay it on its side: turn it about its base until its axis is level, then drop it onto the floor.
 */
function layMotorDown() {
  const inner = doc
    .getRoot()
    .listNodes()
    .find((n) => n.getName() === 'ph_interior');
  if (inner.getExtras().motorDown) return false;
  // node space is building-local with y up: blender (x, y, z) = (vx, -vz, vy)
  const base = [1.6, 0.5, 3.9];
  // blender Euler XYZ (1.35, 0, 0.6) applied to +z
  const tilt = 1.35;
  const spin = 0.6;
  const bz = [Math.sin(spin) * Math.sin(tilt), -Math.cos(spin) * Math.sin(tilt), Math.cos(tilt)];
  const axis = [bz[0], bz[2], -bz[1]];
  const level = Math.hypot(axis[0], axis[2]);
  // turn about the horizontal line square to the axis, by the angle the axis stands above level
  const k = [-axis[2] / level, 0, axis[0] / level];
  const angle = -Math.atan2(axis[1], level);
  const turn = (v) => {
    const c = Math.cos(angle);
    const sn = Math.sin(angle);
    const dot = k[0] * v[0] + k[1] * v[1] + k[2] * v[2];
    const cr = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]];
    return v.map((x, i) => x * c + cr[i] * sn + k[i] * dot * (1 - c));
  };
  for (const part of inner.getMesh().listPrimitives()) {
    const p = part.getAttribute('POSITION').getArray().slice();
    const n = part.getAttribute('NORMAL').getArray().slice();
    const mine = [];
    for (let i = 0; i < p.length; i += 3) {
      const d = [p[i] - base[0], p[i + 1] - base[1], p[i + 2] - base[2]];
      const t = d[0] * axis[0] + d[1] * axis[1] + d[2] * axis[2];
      if (t > -0.03 && t < 1.17 && Math.hypot(...d.map((x, j) => x - t * axis[j])) < 0.53) mine.push(i);
    }
    const moved = mine.map((i) => turn([p[i] - base[0], p[i + 1] - base[1], p[i + 2] - base[2]]));
    const drop = Math.min(...moved.map((v) => v[1] + base[1])) - 0.005;
    mine.forEach((i, m) => {
      p.set([moved[m][0] + base[0], moved[m][1] + base[1] - drop, moved[m][2] + base[2]], i);
      n.set(turn([n[i], n[i + 1], n[i + 2]]), i);
    });
    part.getAttribute('POSITION').setArray(p);
    part.getAttribute('NORMAL').setArray(n);
    console.log(`motor: moved ${mine.length} vertices`);
  }
  inner.setExtras({ motorDown: true });
  return true;
}

const motor = layMotorDown();
if (!added && !dropped && !motor) {
  console.log('already patched');
  process.exit(0);
}
const set = (name, array) => attr(name).setArray(new Float32Array(array));
set('POSITION', pos);
set('NORMAL', nrm);
set('TEXCOORD_0', uv);
prim.getIndices().setArray(new Uint32Array(keep));
// drop vertices nothing points at any more (the collider is built from the whole vertex list)
const { prune, weld } = await import('@gltf-transform/functions').catch(() => ({}));
if (prune && weld) await doc.transform(weld(), prune());
await io.write(file, doc);
console.log(`removed ${dropped} pocket triangles and ${found.flat().length} wall triangles, added ${added}`);
