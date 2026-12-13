import { fbm } from './noise';

export const CHUNK_SIZE = 64;
export const CHUNK_RES = 64; // quads per side
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Pure heightfield. Deterministic from the seed; shared by renderer, physics and (later) the server. */
export function heightAt(x: number, z: number, seed: number): number {
  const broad = fbm(x * 0.006, z * 0.006, seed, 4) * 38;
  const hills = fbm(x * 0.02, z * 0.02, seed + 7, 4) * 9;
  const ridge = 1 - Math.abs(fbm(x * 0.011, z * 0.011, seed + 19, 3));
  const raw = broad + hills + ridge * ridge * 10 - 6;
  // Gentle plateau around the landing site at the origin.
  const r = Math.hypot(x, z);
  return 1.2 + (raw - 1.2) * smoothstep(18, 70, r);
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
