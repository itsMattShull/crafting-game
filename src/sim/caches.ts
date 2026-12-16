/**
 * Exploration caches scattered over the Dust Basin: salvage crates, lockers, seed boxes, buried mounds and the
 * rare Warden caches beside landmarks. Positions and loot are pure functions of the seed; the world only stores
 * which ones the player has already opened (`world.collected`).
 */
import { hash2 } from './rng';
import { LANDMARKS } from './landmark-data';
import { heightAt, normalAt } from './terrain';
import type { Items } from './items';

export type CacheKind =
  | 'salvage_crate_a'
  | 'salvage_crate_b'
  | 'salvage_crate_c'
  | 'field_locker'
  | 'seed_box'
  | 'dust_mound'
  | 'warden_cache';

export interface CacheSite {
  id: number;
  kind: CacheKind;
  x: number;
  z: number;
  y: number;
  rot: number;
  loot: Items;
}

// Small hauls: every item takes its own slot (MAX_STACK = 1), so a full cache is a full trip home.
const LOOT: Record<CacheKind, [string, number, number][]> = {
  salvage_crate_a: [
    ['scrap', 2, 4],
    ['silica', 1, 2],
    ['alloy', 0, 1],
  ],
  salvage_crate_b: [
    ['scrap', 2, 4],
    ['fiber', 1, 2],
    ['clay', 0, 2],
  ],
  salvage_crate_c: [
    ['scrap', 2, 3],
    ['polymer', 1, 2],
    ['alloy', 0, 1],
  ],
  field_locker: [
    ['circuit', 1, 2],
    ['cell', 1, 1],
    ['polymer', 1, 2],
    ['scrap', 1, 2],
  ],
  seed_box: [
    ['seed', 2, 3],
    ['fiber', 1, 3],
  ],
  dust_mound: [
    ['silica', 2, 4],
    ['clay', 2, 3],
    ['scrap', 0, 1],
  ],
  warden_cache: [
    ['alloy', 2, 3],
    ['cell', 1, 2],
    ['circuit', 1, 2],
    ['oxygen_canister', 1, 1],
    ['water_flask', 1, 1],
  ],
};
const COMMON: CacheKind[] = [
  'salvage_crate_a',
  'salvage_crate_b',
  'salvage_crate_c',
  'salvage_crate_a',
  'salvage_crate_b',
  'field_locker',
  'seed_box',
  'dust_mound',
  'dust_mound',
];

/** Seconds a buried mound takes to dig out before its hatch opens. */
export const DIG_SECONDS = 3;

/** Slots in a cache once it is open (it can hold things the player leaves in it, too). */
export const CACHE_SLOTS = 12;

/**
 * The supply locker by the Vault airlock: exactly what the first Reclaimer needs, plus a little water and air.
 * Always cache id 1.
 */
export const STARTER_CACHE = {
  kind: 'field_locker' as CacheKind,
  x: 4.2,
  z: 15.5,
  loot: { scrap: 2, circuit: 1, cell: 1, water_flask: 1, oxygen_canister: 1 } as Items,
};

const cache = new Map<number, CacheSite[]>();

/** The starter locker, a few crates near the Vault, a scatter over the basin, and a Warden cache by each landmark. */
export function cacheSites(seed: number): CacheSite[] {
  const hit = cache.get(seed);
  if (hit) return hit;
  const out: CacheSite[] = [];
  const clear = (x: number, z: number) =>
    !LANDMARKS.some(
      (l) => Math.hypot(x - l.x, z - l.z) < Math.hypot(l.foot.x1 - l.foot.x0, l.foot.z1 - l.foot.z0) / 2 + 6,
    );
  const tryPlace = (kind: CacheKind, x: number, z: number, minGap: number) => {
    if (!clear(x, z)) return;
    if (normalAt(x, z, seed)[1] < 0.9) return;
    if (out.some((c) => Math.hypot(c.x - x, c.z - z) < minGap)) return;
    const id = out.length + 1;
    const loot: Items = {};
    LOOT[kind].forEach(([item, lo, hi], i) => {
      const n = lo + Math.floor(hash2(id, i + 31, seed) * (hi - lo + 1));
      if (n > 0) loot[item] = n;
    });
    out.push({ id, kind, x, z, y: heightAt(x, z, seed), rot: hash2(id, 7, seed) * Math.PI * 2, loot });
  };
  // 1. the starter locker (id 1), turned to face the airlock
  {
    const { x, z, kind, loot } = STARTER_CACHE;
    out.push({ id: 1, kind, x, z, y: heightAt(x, z, seed), rot: Math.PI + 0.5, loot: { ...loot } });
  }
  // 2. a few salvage crates within sight of the Vault, so the first trips outside pay off (Matt, 2026-12-16)
  const NEAR: CacheKind[] = [
    'salvage_crate_a',
    'salvage_crate_b',
    'salvage_crate_a',
    'salvage_crate_c',
    'salvage_crate_b',
  ];
  for (let i = 100, k = 0; i < 1000 && k < NEAR.length; i++) {
    const a = hash2(i, 1, seed) * Math.PI * 2;
    const r = 24 + hash2(i, 2, seed) * 40;
    const before = out.length;
    tryPlace(NEAR[k], Math.sin(a) * r, 6 + Math.cos(a) * r, 16);
    if (out.length > before) k++;
  }
  // 3. a scatter over the basin out to the Lantern
  for (let i = 400; i < 6000 && out.length < 34; i++) {
    const a = hash2(i, 1, seed) * Math.PI * 2;
    const r = 70 + hash2(i, 2, seed) * 560;
    tryPlace(COMMON[i % COMMON.length], Math.sin(a) * r, Math.cos(a) * r, 55);
  }
  // 4. a Warden cache near every landmark except the Vault
  for (const l of LANDMARKS) {
    if (l.id === 'vault' || l.id === 'annex') continue;
    for (let i = 0; i < 300; i++) {
      const a = hash2(i, 5, seed + l.x) * Math.PI * 2;
      const r = 26 + hash2(i, 6, seed + l.z) * 16;
      const before = out.length;
      tryPlace('warden_cache', l.x + Math.sin(a) * r, l.z + Math.cos(a) * r, 8);
      if (out.length > before) break;
    }
  }
  cache.set(seed, out);
  return out;
}
