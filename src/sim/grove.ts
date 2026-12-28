/**
 * Sapling Nursery groves (Matt, 2026-12-24): living trees come only from Nurseries. A working Nursery plants a
 * sapling every PLANT_SECONDS somewhere in its radius until it has NURSERY_TREES; each sapling grows into a full tree
 * over TREE_GROW_SECONDS while its Nursery runs. Grown trees now and then drop a seed pod under them.
 *  - Taking a Nursery apart takes its saplings with it, but fully grown trees stay.
 *  - Trees keep out of buildings, machines, landmarks, the Lantern sight lane, steep ground and the lakebed. A building
 *    or machine placed on top of a tree later clears that tree, so trees never block the base.
 *  - Spots are picked from the Nursery's id and an attempt counter, so they are the same every run; the trees
 *    themselves are saved (world.trees) because grown ones outlive their Nursery.
 * Pure data and maths: no DOM, no three.js.
 */
import { SEED_ITEMS, rollSeed } from './seeds';
import { nearStructure, terrainHeight } from './build';
import { nearLandmark, inLanternLane } from './landmark-data';
import { MACHINE_DATA } from './machine-defs';
import { machineBox, nearMachine, type Machine } from './machines';
import { hash2 } from './rng';
import type { Structure } from './build';
import type { HeightFn } from './terrain';

export type TreeKind = 'broad' | 'pine';
export interface GroveTree {
  id: number;
  /** id of the Nursery that planted it */
  by: number;
  kind: TreeKind;
  x: number;
  y: number;
  z: number;
  /** 0..1 picks the model variant */
  v: number;
  /** size multiplier of the grown tree */
  s: number;
  /** yaw, radians */
  rot: number;
  /** seconds grown so far (TREE_GROW_SECONDS = fully grown) */
  age: number;
}

export const NURSERY_RADIUS = 16;
export const NURSERY_TREES = 12;
export const PLANT_SECONDS = 50;
export const TREE_GROW_SECONDS = 600;
/** Share of the growth spent as a sapling before the young tree takes over (render/grove.ts). */
export const SAPLING_SHARE = 0.35;
/** Trees stand at least this far apart, and this far from the Nursery's own footprint. */
export const TREE_SPACING = 4;
export const NURSERY_CLEAR = 3;
/** Seconds between seed pods from a grove with grown trees, and how many may lie around it at once. */
export const POD_SECONDS = 240;
export const POD_MAX = 3;
/**
 * Ground below this height ends up under the lake once the basin is restored (render/water.ts WATER_STEPS ends at
 * -4 m): no tree is planted there.
 */
export const LAKE_TOP = -4;
/** Steepest ground a tree is planted on: most height difference across a 1.6 m step. */
const MAX_RISE = 0.9;

export const isNursery = (m: Pick<Machine, 'type'>) => MACHINE_DATA[m.type]?.family === 'sapling_nursery';
export const isGrown = (t: GroveTree) => t.age >= TREE_GROW_SECONDS;
export const growth = (t: GroveTree) => Math.min(1, t.age / TREE_GROW_SECONDS);

interface GroveState {
  seed: number;
  structures: Structure[];
  machines: Machine[];
  trees?: GroveTree[];
  drops: { id: number; item: string; x: number; y: number; z: number }[];
  nextId: number;
}

/**
 * Extra places to keep out of that only the renderer knows (rocks, the basin's dead trees and logs). The game sets it;
 * tests and the background tick leave it empty.
 */
let obstacles: (x: number, z: number) => boolean = () => false;
export function setGroveObstacles(fn: (x: number, z: number) => boolean): void {
  obstacles = fn;
}

/** Is (x, z) kept clear of trees by the base or the world (not counting other trees)? */
export function treeBlocked(
  state: Pick<GroveState, 'structures' | 'machines'>,
  x: number,
  z: number,
): boolean {
  return (
    nearStructure(state.structures, x, z, 1.5) ||
    nearMachine(state.machines, x, z, 1.0) ||
    nearLandmark(x, z) ||
    inLanternLane(x, z)
  );
}

function spotOk(state: GroveState, m: Machine, x: number, z: number, hf: HeightFn): boolean {
  const b = machineBox(m);
  if (Math.abs(x - b.cx) < b.hx + NURSERY_CLEAR && Math.abs(z - b.cz) < b.hz + NURSERY_CLEAR) return false;
  if (treeBlocked(state, x, z) || obstacles(x, z)) return false;
  for (const t of state.trees ?? [])
    if ((t.x - x) * (t.x - x) + (t.z - z) * (t.z - z) < TREE_SPACING * TREE_SPACING) return false;
  const h = hf(x, z);
  if (h < LAKE_TOP + 0.3) return false;
  let lo = h;
  let hi = h;
  for (const [dx, dz] of [
    [0.8, 0],
    [-0.8, 0],
    [0, 0.8],
    [0, -0.8],
  ]) {
    const k = hf(x + dx, z + dz);
    lo = Math.min(lo, k);
    hi = Math.max(hi, k);
  }
  return hi - lo <= MAX_RISE;
}

/** Try a few deterministic spots in the Nursery's radius; plant the first good one. */
function plant(state: GroveState, m: Machine, hf: HeightFn): GroveTree | null {
  const inner = NURSERY_CLEAR + 1;
  for (let k = 0; k < 24; k++) {
    const n = (m.made ?? 0) + 1;
    m.made = n;
    const a = hash2(m.id * 31 + n, 11, state.seed) * Math.PI * 2;
    const u = hash2(m.id * 31 + n, 12, state.seed);
    // uniform over the ring between `inner` and the radius
    const r = Math.sqrt(inner * inner + u * (NURSERY_RADIUS * NURSERY_RADIUS - inner * inner));
    const x = m.x + Math.cos(a) * r;
    const z = m.z + Math.sin(a) * r;
    if (!spotOk(state, m, x, z, hf)) continue;
    const pick = hash2(m.id * 31 + n, 13, state.seed);
    const t: GroveTree = {
      id: state.nextId++,
      by: m.id,
      kind: pick < 0.5 ? 'broad' : 'pine',
      x,
      y: hf(x, z),
      z,
      v: hash2(m.id * 31 + n, 14, state.seed),
      s: 0.85 + hash2(m.id * 31 + n, 15, state.seed) * 0.35,
      rot: hash2(m.id * 31 + n, 16, state.seed) * Math.PI * 2,
      age: 0,
    };
    (state.trees ??= []).push(t);
    return t;
  }
  return null;
}

/** Trees a Nursery planted that are still standing. */
export function groveOf(state: Pick<GroveState, 'trees'>, id: number): GroveTree[] {
  return (state.trees ?? []).filter((t) => t.by === id);
}

/** One fixed step: working Nurseries plant and grow their trees; grown groves drop seed pods. */
export function stepGroves(state: GroveState, dt: number, speed: (t: GroveTree) => number = () => 1): void {
  let hf: HeightFn | null = null;
  for (const m of state.machines) {
    if (!isNursery(m) || !m.working) continue;
    const mine = groveOf(state, m.id);
    for (const t of mine)
      if (t.age < TREE_GROW_SECONDS) t.age = Math.min(TREE_GROW_SECONDS, t.age + dt * speed(t));
    if (mine.length < NURSERY_TREES) {
      m.progress = (m.progress ?? 0) + dt;
      if (m.progress >= PLANT_SECONDS) {
        hf ??= terrainHeight(state);
        // no room: wait another round, then look again (the base may have moved)
        m.stuck = !plant(state, m, hf);
        m.progress = 0;
      }
    } else m.progress = 0;
    const grown = mine.filter(isGrown);
    if (!grown.length) continue;
    m.pod = (m.pod ?? 0) + dt;
    if (m.pod < POD_SECONDS) continue;
    m.pod = 0;
    const lying = state.drops.filter(
      (d) => SEED_ITEMS.includes(d.item) && Math.hypot(d.x - m.x, d.z - m.z) < NURSERY_RADIUS + 2,
    ).length;
    if (lying >= POD_MAX) continue;
    const n = (m.made ?? 0) + 1;
    m.made = n;
    const t = grown[Math.floor(hash2(m.id, n, state.seed + 7) * grown.length)];
    const a = hash2(m.id, n, state.seed + 8) * Math.PI * 2;
    const x = t.x + Math.cos(a) * 1.3;
    const z = t.z + Math.sin(a) * 1.3;
    hf ??= terrainHeight(state);
    const item = rollSeed(hash2(m.id, n, state.seed + 9));
    state.drops.push({ id: state.nextId++, item, x, y: hf(x, z), z });
  }
}

/**
 * Clear trees the base now stands on, and saplings whose Nursery is gone (grown trees stay). Run after anything is
 * placed or taken apart. Returns how many went.
 */
export function pruneTrees(state: Pick<GroveState, 'structures' | 'machines' | 'trees'>): number {
  if (!state.trees?.length) return 0;
  const nurseries = new Set(state.machines.filter(isNursery).map((m) => m.id));
  const before = state.trees.length;
  state.trees = state.trees.filter(
    (t) =>
      (isGrown(t) || nurseries.has(t.by)) &&
      !nearStructure(state.structures, t.x, t.z, 0.6) &&
      !nearMachine(state.machines, t.x, t.z, 0.5),
  );
  return before - state.trees.length;
}

/** One line for the crosshair: how the Nursery's grove is doing. */
export function nurseryStatus(state: Pick<GroveState, 'trees'>, m: Machine): string {
  const mine = groveOf(state, m.id);
  const grown = mine.filter(isGrown).length;
  if (!m.working) return `${mine.length} of ${NURSERY_TREES} trees · growth paused`;
  if (mine.length >= NURSERY_TREES)
    return grown === mine.length ? `grove full: ${grown} trees` : `${grown} of ${mine.length} trees grown`;
  if (m.stuck)
    return `${mine.length} of ${NURSERY_TREES} trees · no room left: saplings need open, flat ground above the lake line`;
  const next = Math.max(1, Math.ceil(PLANT_SECONDS - (m.progress ?? 0)));
  return `${mine.length} of ${NURSERY_TREES} trees · next sapling in ${next}s`;
}
