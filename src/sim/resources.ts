/**
 * Loose basic resources lying on the ground (scrap, silica, clay, water crystals, a little alloy), picked up with
 * the Reclaimer.
 * Positions are a pure function of the seed; the world only stores which ones were taken (`world.gathered`).
 * A denser field lies just outside the Vault so the first minutes have something to collect.
 * Sea Glass lies nowhere else but on the ground around the Lantern (see `seaGlassNodes`), and Cobalt Ore only around
 * the Pumphouse (see `cobaltNodes`).
 */
import { hash2 } from './rng';
import { CHUNK_SIZE, heightAt, normalAt } from './terrain';
import { LANDMARKS, landmarksOf, nearLandmark } from './landmark-data';
import { frostExtraNodes } from './frost-resources';
import { FROST_AREAS, frostUnbuildable, leadAt } from './frost-terrain';
import { activeZone } from './zone';
import { drownedOpenGround, DROWNED_AREAS } from './drowned-terrain';
import { insideShell } from './drowned-city';
import { drownedExtraNodes } from './drowned-resources';

export interface ResourceNode {
  key: string;
  item: string;
  x: number;
  z: number;
  rot: number;
  /** 0..1, picks a model variant and size */
  v: number;
  /** height it lies at, when that is not the ground (a roof or a building's floor) */
  y?: number;
}

// scrap is the most common find (Matt, 2026-12-17: the basin needed more scrap metal lying around)
const WEIGHTS: [string, number][] = [
  ['scrap', 0.42],
  ['silica', 0.22],
  ['clay', 0.14],
  ['alloy', 0.09],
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

const PER_CHUNK = 8;
/** Outside the Vault airlock (model +z) the ground opens onto the basin. */
const FIELD = { x: 1, z: 22, r0: 6, r1: 34, count: 26 };
/** Chance that a chunk holds a little pile of wreckage: 3 to 5 pieces of scrap lying together. */
const SCRAP_PILE_CHANCE = 0.55;

/** Frost Spine: the crate's starter field (the plan: scrap, clay and alloy all within 30 m of the heater crate). */
const FROST_FIELD = { x: FROST_AREAS.crate.x, z: FROST_AREAS.crate.z, r0: 7, r1: 28, count: 26 };
/** Drowned City: the same round the crate on the ferry yard, which never floods. */
const DROWNED_FIELD = { x: DROWNED_AREAS.crate.x, z: DROWNED_AREAS.crate.z, r0: 7, r1: 28, count: 24 };
const field0 = () =>
  activeZone() === 'frost' ? FROST_FIELD : activeZone() === 'drowned' ? DROWNED_FIELD : FIELD;

function clear(x: number, z: number, seed: number): boolean {
  const zone = activeZone();
  if (zone === 'frost' && (frostUnbuildable(x, z, seed) || leadAt(x, z, seed) > 0.2)) return false;
  if (zone === 'frost' && nearLandmark(x, z, zone)) return false;
  if (zone === 'drowned')
    return (
      drownedOpenGround(x, z, heightAt(x, z, seed)) &&
      !insideShell(x, z, seed) &&
      normalAt(x, z, seed)[1] > 0.86
    );
  for (const l of zone === 'frost' ? [] : landmarksOf(zone)) {
    const r = Math.hypot(l.foot.x1 - l.foot.x0, l.foot.z1 - l.foot.z0) / 2 + 4;
    if (Math.hypot(x - l.x, z - l.z) < r) return false;
  }
  return normalAt(x, z, seed)[1] > 0.86;
}

/**
 * Sea Glass: frosted glass from the old sea, found only around the Lantern (the lighthouse). The Water Condenser
 * and later-tier machines need it, so the player has to walk out there (Matt, 2026-12-23). Never in the random
 * scatter or caches; an Extractor digs it only when it stands near the Lantern (`inSeaGlassZone`). The ground
 * pieces lie in a ring round the lighthouse, outside its levelled pad.
 */
const lantern = LANDMARKS.find((l) => l.id === 'lantern')!;
export const SEA_GLASS_FIELD = { r0: 24, r1: 85, count: 20 };
/** An Extractor standing within this many metres of the Lantern digs up Sea Glass too. */
export const SEA_GLASS_ZONE = 130;
export const inSeaGlassZone = (x: number, z: number) =>
  Math.hypot(x - lantern.x, z - lantern.z) < SEA_GLASS_ZONE;

/**
 * Cobalt Ore: blue-black ore the old pumps drew up from under the dam, found only around the Pumphouse. The Destroyer
 * and later-tier machines need it (Matt, 2026-12-23), so the player has to go round the ridge for it. Like Sea Glass:
 * never in the scatter or caches, and an Extractor digs it only when it stands near the Pumphouse.
 */
const pumphouse = LANDMARKS.find((l) => l.id === 'pumphouse')!;
export const COBALT_FIELD = { r0: 32, r1: 90, count: 20 };
/** An Extractor standing within this many metres of the Pumphouse digs up Cobalt Ore too. */
export const COBALT_ZONE = 130;
export const inCobaltZone = (x: number, z: number) =>
  Math.hypot(x - pumphouse.x, z - pumphouse.z) < COBALT_ZONE;

const byChunk = new Map<string, ResourceNode[]>();

/** Nodes whose position falls in chunk (cx, cz), including the starter field's. */
export function resourceNodes(cx: number, cz: number, seed: number): ResourceNode[] {
  const zone = activeZone();
  const ck = `${zone}:${seed}:${cx}:${cz}`;
  const hit = byChunk.get(ck);
  if (hit) return hit;
  const out: ResourceNode[] = [];
  const x0 = cx * CHUNK_SIZE;
  const z0 = cz * CHUNK_SIZE;
  for (let i = 0; i < PER_CHUNK * 3 && out.length < PER_CHUNK; i++) {
    const x = x0 + hash2(cx * 31 + i, cz, seed + 501) * CHUNK_SIZE;
    const z = z0 + hash2(cx, cz * 37 + i, seed + 502) * CHUNK_SIZE;
    const near = field0();
    if (Math.hypot(x - near.x, z - near.z) < near.r1 + 4 || !clear(x, z, seed)) continue;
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
  // a pile of wreckage: several scrap pieces close together, as if something broke apart here
  if (hash2(cx * 13 + 5, cz * 17 - 3, seed + 505) < SCRAP_PILE_CHANCE) {
    const px = x0 + 8 + hash2(cx, cz, seed + 506) * (CHUNK_SIZE - 16);
    const pz = z0 + 8 + hash2(cz, cx, seed + 507) * (CHUNK_SIZE - 16);
    const n = 3 + Math.floor(hash2(cx - 9, cz + 9, seed + 508) * 3);
    const near = field0();
    if (Math.hypot(px - near.x, pz - near.z) > near.r1 + 4)
      for (let i = 0; i < n; i++) {
        const a = hash2(cx + i * 5, cz - i, seed + 509) * Math.PI * 2;
        const r = 0.8 + hash2(cx - i, cz + i * 3, seed + 510) * 3.2;
        const x = px + Math.sin(a) * r;
        const z = pz + Math.cos(a) * r;
        if (!clear(x, z, seed) || out.some((o) => Math.hypot(o.x - x, o.z - z) < 0.9)) continue;
        out.push({
          key: `s${cx}_${cz}_${i}`,
          item: 'scrap',
          x,
          z,
          rot: a * 7,
          v: hash2(i, cx + cz, seed + 511),
        });
      }
  }
  for (const n of fieldNodes(seed))
    if (Math.floor(n.x / CHUNK_SIZE) === cx && Math.floor(n.z / CHUNK_SIZE) === cz) out.push(n);
  if (zone === 'frost')
    out.push(
      ...frostExtraNodes(cx, cz, seed).filter(
        (n) => !out.some((o) => Math.hypot(o.x - n.x, o.z - n.z) < 1.2),
      ),
    );
  else if (zone === 'drowned')
    out.push(
      ...drownedExtraNodes(cx, cz, seed).filter(
        (n) => !out.some((o) => Math.hypot(o.x - n.x, o.z - n.z) < 1.2),
      ),
    );
  else
    for (const n of [...seaGlassNodes(seed), ...cobaltNodes(seed)])
      if (Math.floor(n.x / CHUNK_SIZE) === cx && Math.floor(n.z / CHUNK_SIZE) === cz) out.push(n);
  byChunk.set(ck, out);
  return out;
}

let field: { key: string; nodes: ResourceNode[] } | null = null;
function fieldNodes(seed: number): ResourceNode[] {
  const key = `${activeZone()}:${seed}`;
  if (field?.key === key) return field.nodes;
  const FIELD_HERE = field0();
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
  for (let i = 0; i < 400 && nodes.length < FIELD_HERE.count; i++) {
    const a = hash2(i, 11, seed) * Math.PI * 2;
    const spread = (FIELD_HERE.r1 - FIELD_HERE.r0) * (nodes.length < firsts.length ? 0.45 : 1);
    const r = FIELD_HERE.r0 + hash2(i, 12, seed) * spread;
    const x = FIELD_HERE.x + Math.sin(a) * r;
    const z = FIELD_HERE.z + Math.cos(a) * r;
    if (!clear(x, z, seed) || nodes.some((n) => Math.hypot(n.x - x, n.z - z) < 3.2)) continue;
    const t = hash2(i, 13, seed);
    const item = firsts[nodes.length] ?? pick(t);
    nodes.push({ key: `f${i}`, item, x, z, rot: t * 40, v: hash2(i, 14, seed) });
  }
  field = { key, nodes };
  return nodes;
}

/**
 * A ring of `count` pieces of `item` round (cx, cz), keyed `<prefix><i>`: a pure function of the seed. The first few
 * lie close, so a player who reaches the landmark spots some straight away.
 */
function ringNodes(
  seed: number,
  item: string,
  prefix: string,
  salt: number,
  cx: number,
  cz: number,
  f: { r0: number; r1: number; count: number },
): ResourceNode[] {
  const nodes: ResourceNode[] = [];
  for (let i = 0; i < 600 && nodes.length < f.count; i++) {
    const a = hash2(i, salt, seed) * Math.PI * 2;
    const r = f.r0 + hash2(i, salt + 1, seed) * (f.r1 - f.r0) * (nodes.length < 5 ? 0.3 : 1);
    const x = cx + Math.sin(a) * r;
    const z = cz + Math.cos(a) * r;
    if (!clear(x, z, seed) || nodes.some((n) => Math.hypot(n.x - x, n.z - z) < 4)) continue;
    const t = hash2(i, salt + 2, seed);
    nodes.push({ key: `${prefix}${i}`, item, x, z, rot: t * 40, v: hash2(i, salt + 3, seed) });
  }
  return nodes;
}

let glass: { seed: number; nodes: ResourceNode[] } | null = null;
/** The Sea Glass round the Lantern: a pure function of the seed, keyed `g<i>`. */
export function seaGlassNodes(seed: number): ResourceNode[] {
  if (glass?.seed === seed) return glass.nodes;
  glass = { seed, nodes: ringNodes(seed, 'sea_glass', 'g', 21, lantern.x, lantern.z, SEA_GLASS_FIELD) };
  return glass.nodes;
}

let cobalt: { seed: number; nodes: ResourceNode[] } | null = null;
/** The Cobalt Ore round the Pumphouse: a pure function of the seed, keyed `c<i>`. */
export function cobaltNodes(seed: number): ResourceNode[] {
  if (cobalt?.seed === seed) return cobalt.nodes;
  cobalt = { seed, nodes: ringNodes(seed, 'cobalt', 'c', 31, pumphouse.x, pumphouse.z, COBALT_FIELD) };
  return cobalt.nodes;
}

export function findResource(key: string, seed: number): ResourceNode | null {
  if (key.startsWith('f')) return fieldNodes(seed).find((n) => n.key === key) ?? null;
  if (/^g\d+$/.test(key)) return seaGlassNodes(seed).find((n) => n.key === key) ?? null;
  if (/^c\d+$/.test(key)) return cobaltNodes(seed).find((n) => n.key === key) ?? null;
  const m = /^[a-z]+(-?\d+)_(-?\d+)_\d+$/.exec(key);
  if (!m) return null;
  return resourceNodes(Number(m[1]), Number(m[2]), seed).find((n) => n.key === key) ?? null;
}
