/**
 * Loose basic resources lying on the ground (scrap, silica, clay, water crystals, a little alloy), picked up with
 * the Reclaimer.
 * Positions are a pure function of the seed; the world only stores which ones were taken (`world.gathered`).
 * A denser field lies just outside the Vault so the first minutes have something to collect.
 */
import { hash2 } from './rng';
import { CHUNK_SIZE, normalAt } from './terrain';
import { LANDMARKS } from './landmark-data';

export interface ResourceNode {
  key: string;
  item: string;
  x: number;
  z: number;
  rot: number;
  /** 0..1, picks a model variant and size */
  v: number;
}

const WEIGHTS: [string, number][] = [
  ['scrap', 0.33],
  ['silica', 0.26],
  ['clay', 0.17],
  ['alloy', 0.11],
  // frost-bound water crystals: the player's drinking water comes from these (Workbench makes Water Flasks)
  ['water_crystal', 0.13],
];
function pick(t: number): string {
  let a = 0;
  for (const [id, w] of WEIGHTS) {
    a += w;
    if (t < a) return id;
  }
  return 'scrap';
}

const PER_CHUNK = 6;
/** Outside the Vault airlock (model +z) the ground opens onto the basin. */
const FIELD = { x: 1, z: 22, r0: 6, r1: 34, count: 20 };

function clear(x: number, z: number, seed: number): boolean {
  for (const l of LANDMARKS) {
    const r = Math.hypot(l.foot.x1 - l.foot.x0, l.foot.z1 - l.foot.z0) / 2 + 4;
    if (Math.hypot(x - l.x, z - l.z) < r) return false;
  }
  return normalAt(x, z, seed)[1] > 0.86;
}

const byChunk = new Map<string, ResourceNode[]>();

/** Nodes whose position falls in chunk (cx, cz), including the starter field's. */
export function resourceNodes(cx: number, cz: number, seed: number): ResourceNode[] {
  const ck = `${seed}:${cx}:${cz}`;
  const hit = byChunk.get(ck);
  if (hit) return hit;
  const out: ResourceNode[] = [];
  const x0 = cx * CHUNK_SIZE;
  const z0 = cz * CHUNK_SIZE;
  for (let i = 0; i < PER_CHUNK * 3 && out.length < PER_CHUNK; i++) {
    const x = x0 + hash2(cx * 31 + i, cz, seed + 501) * CHUNK_SIZE;
    const z = z0 + hash2(cx, cz * 37 + i, seed + 502) * CHUNK_SIZE;
    if (Math.hypot(x - FIELD.x, z - FIELD.z) < FIELD.r1 + 4 || !clear(x, z, seed)) continue;
    const t = hash2(cx + i * 7, cz - i * 3, seed + 503);
    out.push({
      key: `r${cx}_${cz}_${i}`,
      item: pick(t),
      x,
      z,
      rot: t * 40,
      v: hash2(i, cx * cz, seed + 504),
    });
  }
  for (const n of fieldNodes(seed))
    if (Math.floor(n.x / CHUNK_SIZE) === cx && Math.floor(n.z / CHUNK_SIZE) === cz) out.push(n);
  byChunk.set(ck, out);
  return out;
}

let field: { seed: number; nodes: ResourceNode[] } | null = null;
function fieldNodes(seed: number): ResourceNode[] {
  if (field?.seed === seed) return field.nodes;
  const nodes: ResourceNode[] = [];
  // the first few are guaranteed and close: two of each common kind, and enough water crystals for a flask
  const firsts = [
    'scrap',
    'silica',
    'clay',
    'water_crystal',
    'scrap',
    'silica',
    'clay',
    'water_crystal',
    'alloy',
  ];
  for (let i = 0; i < 400 && nodes.length < FIELD.count; i++) {
    const a = hash2(i, 11, seed) * Math.PI * 2;
    const r =
      FIELD.r0 + hash2(i, 12, seed) * (FIELD.r1 - FIELD.r0) * (nodes.length < firsts.length ? 0.45 : 1);
    const x = FIELD.x + Math.sin(a) * r;
    const z = FIELD.z + Math.cos(a) * r;
    if (!clear(x, z, seed) || nodes.some((n) => Math.hypot(n.x - x, n.z - z) < 3.2)) continue;
    const t = hash2(i, 13, seed);
    const item = firsts[nodes.length] ?? pick(t);
    nodes.push({ key: `f${i}`, item, x, z, rot: t * 40, v: hash2(i, 14, seed) });
  }
  field = { seed, nodes };
  return nodes;
}

export function findResource(key: string, seed: number): ResourceNode | null {
  if (key.startsWith('f')) return fieldNodes(seed).find((n) => n.key === key) ?? null;
  const m = /^r(-?\d+)_(-?\d+)_\d+$/.exec(key);
  if (!m) return null;
  return resourceNodes(Number(m[1]), Number(m[2]), seed).find((n) => n.key === key) ?? null;
}
