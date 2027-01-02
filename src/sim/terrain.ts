import { fbm } from './noise';
import { LANDMARK_BY_ID, landmarksOf, type LandmarkDef } from './landmark-data';
import { frostHeight, frostSurface, type FrostSurface } from './frost-terrain';
import { drownedHeight, drownedSurface, type DrownedSurface } from './drowned-terrain';
import { activeZone } from './zone';

export const CHUNK_SIZE = 64;
export const CHUNK_RES = 64; // quads per side
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Natural heightfield before any landmark is placed. `rev` picks an earlier shape of the Dust Basin round the Seed
 * Ark (see `GROUND_REV`); only cache siting and old saves want that.
 */
export function rawHeight(x: number, z: number, seed: number, rev = GROUND_REV): number {
  if (activeZone() === 'frost') return frostHeight(x, z, seed);
  if (activeZone() === 'drowned') return drownedHeight(x, z, seed);
  const broad = fbm(x * 0.006, z * 0.006, seed, 4) * 38;
  const hills = fbm(x * 0.02, z * 0.02, seed + 7, 4) * 9;
  const ridge = 1 - Math.abs(fbm(x * 0.011, z * 0.011, seed + 19, 3));
  const raw = broad + hills + ridge * ridge * 10 - 6;
  // Gentle plateau around the landing site at the origin.
  const r = Math.hypot(x, z);
  const h = 1.2 + (raw - 1.2) * smoothstep(18, 70, r) + mountains(x, z, seed);
  return raiseArkGround(h, x, z, seed, rev);
}

// ---- the Seed Ark's ground (Matt, 2027-01-01) ------------------------------------------------------
/**
 * The launch platform stood on the bed of the lake: once the basin was restored it was under water. Everything
 * within `r` of it is raised clear of the lake (grove.ts LAKE_TOP), blending back to the natural ground over
 * `blend` metres more. `floor` is the lowest the raised ground gets; ground above `knee` is left alone.
 */
export const ARK_GROUND = {
  x: LANDMARK_BY_ID.launch_platform.x,
  z: LANDMARK_BY_ID.launch_platform.z,
  r: 80,
  blend: 60,
  floor: -1.8,
  knee: 8,
};

/**
 * The shape of the ground saves are made on: 0 the lake bed as it first was, 1 raised for 250 m round the Ark, 2 for
 * 80 m (Matt, 2027-01-01). Saves from an earlier one are moved (sim/ground-migrate.ts).
 */
export const GROUND_REV = 2;

function raiseArkGround(h: number, x: number, z: number, seed: number, rev: number): number {
  const A = ARK_GROUND;
  if (rev === 0 || h >= A.knee) return h;
  const [r, blend] = rev === 1 ? [250, 100] : [A.r, A.blend];
  const d = Math.hypot(x - A.x, z - A.z);
  if (d >= r + blend) return h;
  // low hummocks, so the raised flats are not a billiard table
  const floor = A.floor + 2.5 * (0.5 + 0.5 * fbm(x * 0.018, z * 0.018, seed + 71, 3));
  // hollows are squashed towards the floor rather than cut off at it, so the old shape of the land still shows
  const span = A.knee - floor;
  const up = floor + span * Math.exp((h - A.knee) / span);
  return h + (up - h) * (1 - smoothstep(r, r + blend, d));
}

// ---- mountains (Matt, 2026-12-17) ----------------------------------------------------------------
/** Centre of the Dust Basin: the mountain rim rings it. */
export const BASIN_CENTRE = { x: -20, z: 150 };
/** Rough inner radius of the rim, from BASIN_CENTRE. */
export const RIM_RADIUS = 1090;
/** Bearing (from the basin centre) of the Lantern: the rim dips into a low saddle behind it so it stays on the skyline. */
const LANTERN_BEARING = Math.atan2(-366 - BASIN_CENTRE.x, 822 - BASIN_CENTRE.z);
/**
 * A long rocky ridge west of the Vault that hides the Pumphouse: the way there runs round its north end. Its
 * north tip stays clear of the airlock's sightline to the Lantern.
 */
export const RIDGE = { ax: -226, az: 300, bx: -160, bz: -110, h: 60, w: 50 };

const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** Extra height from the rim ranges and the ridge. 0 over most of the basin floor. */
export function mountains(x: number, z: number, seed: number): number {
  return rim(x, z, seed) + ridge(x, z, seed);
}

function rim(x: number, z: number, seed: number): number {
  const dx = x - BASIN_CENTRE.x;
  const dz = z - BASIN_CENTRE.z;
  const r = Math.hypot(dx, dz);
  if (r < RIM_RADIUS - 330) return 0;
  const a = Math.atan2(dx, dz);
  // the inner edge wobbles with bearing (noise sampled on a circle so it wraps cleanly)
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const g = Math.exp(-Math.pow(angDiff(a, LANTERN_BEARING) / 0.26, 2));
  const edge = RIM_RADIUS + fbm(ca * 1.6 + 9.1, sa * 1.6 + 3.7, seed + 41, 3) * 300 + 140 * g;
  const rise = smoothstep(edge - 40, edge + 320, r);
  if (rise <= 0) return 0;
  // a band of ranges, falling away again on the far side
  const band = rise * (1 - smoothstep(edge + 760, edge + 1150, r));
  // ridged peaks and spurs
  const n1 = 1 - Math.abs(fbm(x * 0.0029, z * 0.0029, seed + 43, 4));
  const n2 = 1 - Math.abs(fbm(x * 0.0085, z * 0.0085, seed + 47, 3));
  const peak = 120 + 210 * n1 * n1 * n1 + 45 * n2 * n2;
  return peak * Math.pow(band, 1.35) * (1 - 0.68 * g);
}

function ridge(x: number, z: number, seed: number): number {
  const R = RIDGE;
  const m = R.w * 1.3 + 18;
  const minX = Math.min(R.ax, R.bx) - m;
  const maxX = Math.max(R.ax, R.bx) + m;
  const minZ = Math.min(R.az, R.bz) - m;
  const maxZ = Math.max(R.az, R.bz) + m;
  if (x < minX || x > maxX || z < minZ || z > maxZ) return 0;
  const ex = R.bx - R.ax;
  const ez = R.bz - R.az;
  const len = Math.hypot(ex, ez);
  const ux = ex / len;
  const uz = ez / len;
  const along = (x - R.ax) * ux + (z - R.az) * uz;
  const t = Math.min(1, Math.max(0, along / len));
  // signed distance from the crest line, which wanders a little side to side so it is not a straight wall
  const side = (x - R.ax) * uz - (z - R.az) * ux;
  const wob = fbm(t * 6.0, 1.7, seed + 53, 2) * 16;
  const over = along < 0 ? -along : along > len ? along - len : 0;
  const d = Math.hypot(over, side - wob);
  const w = R.w * (0.8 + 0.4 * (0.5 + fbm(t * 4.0, 7.3, seed + 59, 2)));
  const c = 1 - Math.min(1, d / w);
  if (c <= 0) return 0;
  const taper = smoothstep(0, 0.2, t) * (1 - smoothstep(0.84, 1, t));
  // separate peaks along the crest, and crags and gullies on the flanks
  const peaks = 0.62 + 0.62 * Math.pow(1 - Math.abs(fbm(x * 0.022, z * 0.022, seed + 61, 3)), 2);
  const crag = fbm(x * 0.09, z * 0.09, seed + 67, 3) * 9;
  const prof = Math.pow(smoothstep(0, 1, c), 1.1);
  return taper * (R.h * peaks * prof + crag * Math.min(1, prof * 2.5));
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
const landmarkPadCache = new Map<string, LandmarkPad[]>();

/** Levelled ground under each landmark: a world-space rectangle at the natural height of the site centre. */
export function landmarkPads(seed: number, rev = GROUND_REV): LandmarkPad[] {
  const zone = activeZone();
  const key = `${zone}:${seed}:${rev}`;
  let pads = landmarkPadCache.get(key);
  if (pads) return pads;
  const heights = new Map<string, number>();
  pads = landmarksOf(zone).map((def) => {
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
        sum += rawHeight(wx, wz, seed, rev);
        n++;
      }
      y = base.level ?? sum / n;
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
  landmarkPadCache.set(key, pads);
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
export function heightAt(x: number, z: number, seed: number, rev = GROUND_REV): number {
  let h = rawHeight(x, z, seed, rev);
  for (const p of landmarkPads(seed, rev)) {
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
  /**
   * Frost Spine and Drowned City only: four bytes per vertex for the ground's look (sea ice, lead, river, glacier;
   * or street, paving, water bed, once flooded).
   */
  surf?: Uint8Array;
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
  /** also describe what the ground is made of (renderer only; physics does not need it) */
  surface = false,
): ChunkMeshData {
  const steps = chunkMeshSteps(cx, cz, seed, res, hf, surface);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/**
 * `buildChunkMesh` a row of vertices at a time, so a chunk can be built over several frames (it takes 20 ms or so
 * in one go, a visible hitch when sprinting brings a new row of chunks into range).
 */
export function* chunkMeshSteps(
  cx: number,
  cz: number,
  seed: number,
  res = CHUNK_RES,
  hf: HeightFn = (x, z) => heightAt(x, z, seed),
  surface = false,
): Generator<void, ChunkMeshData, void> {
  const n = res + 1;
  const positions = new Float32Array(n * n * 3);
  const normals = new Float32Array(n * n * 3);
  const [ox, oz] = chunkOrigin(cx, cz);
  const step = CHUNK_SIZE / res;
  const nrm: [number, number, number] = [0, 1, 0];
  const surf = surface && activeZone() !== 'basin' ? new Uint8Array(n * n * 4) : undefined;
  const paint = surf && surfaceWriter(surf, seed);
  const row = (j: number) => {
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
      paint?.(j * n + i, ox + lx, positions[k + 1], oz + lz);
    }
  };
  for (let j = 0; j < n; j++) {
    row(j);
    yield;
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
  return { positions, normals, indices, surf };
}

/**
 * Writes what the ground at (x, z), height y, is made of into the 4 bytes of vertex `v` (read as a normalised
 * attribute), in the current zone's terms.
 */
export function surfaceWriter(out: Uint8Array, seed: number) {
  const put = (v: number, a: number, b: number, c: number, d: number) => {
    out[v * 4] = Math.round(a * 255);
    out[v * 4 + 1] = Math.round(b * 255);
    out[v * 4 + 2] = Math.round(c * 255);
    out[v * 4 + 3] = Math.round(d * 255);
  };
  if (activeZone() === 'drowned') {
    const at: DrownedSurface = { street: 0, paved: 0, bed: 0, flooded: 0 };
    return (v: number, x: number, y: number, z: number) => {
      const s = drownedSurface(x, z, y, at);
      put(v, s.street, s.paved, s.bed, s.flooded);
    };
  }
  const at: FrostSurface = { sea: 0, lead: 0, river: 0, glacier: 0 };
  return (v: number, x: number, _y: number, z: number) => {
    const s = frostSurface(x, z, seed, at);
    put(v, s.sea, s.lead, s.river, s.glacier);
  };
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
