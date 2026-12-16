import { fbm } from './noise';
import { LANDMARKS, LANDMARK_BY_ID, type LandmarkDef } from './landmark-data';

export const CHUNK_SIZE = 64;
export const CHUNK_RES = 64; // quads per side
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Natural heightfield before any landmark is placed. */
export function rawHeight(x: number, z: number, seed: number): number {
  const broad = fbm(x * 0.006, z * 0.006, seed, 4) * 38;
  const hills = fbm(x * 0.02, z * 0.02, seed + 7, 4) * 9;
  const ridge = 1 - Math.abs(fbm(x * 0.011, z * 0.011, seed + 19, 3));
  const raw = broad + hills + ridge * ridge * 10 - 6;
  // Gentle plateau around the landing site at the origin.
  const r = Math.hypot(x, z);
  return 1.2 + (raw - 1.2) * smoothstep(18, 70, r);
}

interface LandmarkPad {
  def: LandmarkDef;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y: number;
  fall: number;
}
const landmarkPadCache = new Map<number, LandmarkPad[]>();

/** Levelled ground under each landmark: a world-space rectangle at the natural height of the site centre. */
export function landmarkPads(seed: number): LandmarkPad[] {
  let pads = landmarkPadCache.get(seed);
  if (pads) return pads;
  const heights = new Map<string, number>();
  pads = LANDMARKS.map((def) => {
    const base = def.sameAs ? LANDMARK_BY_ID[def.sameAs] : def;
    let y = heights.get(base.id);
    if (y === undefined) {
      const f = base.foot;
      let sum = 0;
      let n = 0;
      for (const [fx, fz] of [
        [(f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2],
        [f.x0, f.z0],
        [f.x1, f.z0],
        [f.x0, f.z1],
        [f.x1, f.z1],
      ]) {
        const [wx, wz] = localToWorld(base, fx, fz);
        sum += rawHeight(wx, wz, seed);
        n++;
      }
      y = sum / n;
      // The vault sits on the flat landing plateau; everything else is just the average of its site
      heights.set(base.id, y);
    }
    const f = def.foot;
    const c = [
      localToWorld(def, f.x0, f.z0),
      localToWorld(def, f.x1, f.z0),
      localToWorld(def, f.x0, f.z1),
      localToWorld(def, f.x1, f.z1),
    ];
    return {
      def,
      x0: Math.min(...c.map((p) => p[0])),
      x1: Math.max(...c.map((p) => p[0])),
      z0: Math.min(...c.map((p) => p[1])),
      z1: Math.max(...c.map((p) => p[1])),
      y,
      fall: def.fall,
    };
  });
  landmarkPadCache.set(seed, pads);
  return pads;
}

/** Model-local (x, z) of a landmark to world (x, z). */
export function localToWorld(def: LandmarkDef, lx: number, lz: number): [number, number] {
  const c = Math.cos(def.rot);
  const s = Math.sin(def.rot);
  return [def.x + lx * c + lz * s, def.z - lx * s + lz * c];
}

/** World (x, z) to a landmark's model-local (x, z). */
export function worldToLocal(def: LandmarkDef, wx: number, wz: number): [number, number] {
  const c = Math.cos(def.rot);
  const s = Math.sin(def.rot);
  const dx = wx - def.x;
  const dz = wz - def.z;
  return [dx * c - dz * s, dx * s + dz * c];
}

/** Floor height of a landmark in the world (its levelled pad). */
export function landmarkFloor(id: LandmarkDef['id'], seed: number): number {
  return landmarkPads(seed).find((p) => p.def.id === id)!.y;
}

/** Pure heightfield. Deterministic from the seed; shared by renderer, physics and (later) the server. */
export function heightAt(x: number, z: number, seed: number): number {
  let h = rawHeight(x, z, seed);
  for (const p of landmarkPads(seed)) {
    if (x < p.x0 - p.fall || x > p.x1 + p.fall || z < p.z0 - p.fall || z > p.z1 + p.fall) continue;
    const d = Math.hypot(Math.max(p.x0 - x, 0, x - p.x1), Math.max(p.z0 - z, 0, z - p.z1));
    if (d >= p.fall) continue;
    h += (p.y - h) * (1 - smoothstep(0, p.fall, d));
  }
  return h;
}

/**
 * A levelled building pad: terrain inside the (x0..x1, z0..z1) rectangle is pulled to height `y`, and
 * blends back to the natural ground over `fall` metres. This is how habitats sit flat on slopes.
 */
export interface Pad {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y: number;
  fall: number;
}

export type HeightFn = (x: number, z: number) => number;

/** Natural terrain with building pads applied. Pads are applied in order; far-away pads are skipped cheaply. */
export function makeHeightFn(seed: number, pads: readonly Pad[]): HeightFn {
  if (pads.length === 0) return (x, z) => heightAt(x, z, seed);
  return (x, z) => {
    let h = heightAt(x, z, seed);
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (x < p.x0 - p.fall || x > p.x1 + p.fall || z < p.z0 - p.fall || z > p.z1 + p.fall) continue;
      const dx = Math.max(p.x0 - x, 0, x - p.x1);
      const dz = Math.max(p.z0 - z, 0, z - p.z1);
      const d = Math.hypot(dx, dz);
      if (d >= p.fall) continue;
      const w = 1 - smoothstep(0, p.fall, d);
      h += (p.y - h) * w;
    }
    return h;
  };
}

export function normalAt(
  x: number,
  z: number,
  seed: number,
  out: [number, number, number] = [0, 1, 0],
  hf: HeightFn = (px, pz) => heightAt(px, pz, seed),
) {
  const e = 0.5;
  const dx = hf(x + e, z) - hf(x - e, z);
  const dz = hf(x, z + e) - hf(x, z - e);
  const inv = 1 / Math.hypot(dx, 2 * e, dz);
  out[0] = -dx * inv;
  out[1] = 2 * e * inv;
  out[2] = -dz * inv;
  return out;
}

export interface ChunkMeshData {
  /** (CHUNK_RES+1)^2 * 3 vertex positions, local to the chunk origin. */
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
}

export function chunkOrigin(cx: number, cz: number): [number, number] {
  return [cx * CHUNK_SIZE, cz * CHUNK_SIZE];
}

export function buildChunkMesh(
  cx: number,
  cz: number,
  seed: number,
  res = CHUNK_RES,
  hf: HeightFn = (x, z) => heightAt(x, z, seed),
): ChunkMeshData {
  const n = res + 1;
  const positions = new Float32Array(n * n * 3);
  const normals = new Float32Array(n * n * 3);
  const [ox, oz] = chunkOrigin(cx, cz);
  const step = CHUNK_SIZE / res;
  const nrm: [number, number, number] = [0, 1, 0];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = (j * n + i) * 3;
      const lx = i * step;
      const lz = j * step;
      positions[k] = lx;
      positions[k + 1] = hf(ox + lx, oz + lz);
      positions[k + 2] = lz;
      normalAt(ox + lx, oz + lz, seed, nrm, hf);
      normals[k] = nrm[0];
      normals[k + 1] = nrm[1];
      normals[k + 2] = nrm[2];
    }
  }
  const indices = new Uint32Array(res * res * 6);
  let p = 0;
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const a = j * n + i;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      indices[p++] = a;
      indices[p++] = c;
      indices[p++] = b;
      indices[p++] = b;
      indices[p++] = c;
      indices[p++] = d;
    }
  }
  return { positions, normals, indices };
}

export interface Scatter {
  x: number;
  z: number;
  y: number;
  /** 0..1 random value; lower grows/appears earlier as the world heals. */
  threshold: number;
  scale: number;
  rot: number;
}

/** Deterministic scatter of props for a chunk. `kind` salts the stream. */
export function scatterChunk(
  cx: number,
  cz: number,
  seed: number,
  kind: number,
  count: number,
  rng: (cx: number, cz: number, i: number, salt: number) => number,
  maxSlope = 0.75,
  hf: HeightFn = (x, z) => heightAt(x, z, seed),
): Scatter[] {
  const out: Scatter[] = [];
  const [ox, oz] = chunkOrigin(cx, cz);
  for (let i = 0; i < count; i++) {
    const x = ox + rng(cx, cz, i, kind * 10 + 1) * CHUNK_SIZE;
    const z = oz + rng(cx, cz, i, kind * 10 + 2) * CHUNK_SIZE;
    if (Math.hypot(x, z) < 9) continue; // keep the landing pad clear
    const n = normalAt(x, z, seed, undefined, hf);
    if (n[1] < maxSlope) continue;
    out.push({
      x,
      z,
      y: hf(x, z),
      threshold: rng(cx, cz, i, kind * 10 + 3),
      scale: 0.7 + rng(cx, cz, i, kind * 10 + 4) * 0.8,
      rot: rng(cx, cz, i, kind * 10 + 5) * Math.PI * 2,
    });
  }
  return out;
}
