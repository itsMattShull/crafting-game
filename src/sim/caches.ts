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

const LOOT: Record<CacheKind, [string, number, number][]> = {
  salvage_crate_a: [
    ['scrap', 6, 12],
    ['silica', 2, 5],
    ['alloy', 0, 2],
  ],
  salvage_crate_b: [
    ['scrap', 8, 14],
    ['fiber', 1, 4],
    ['clay', 0, 3],
  ],
  salvage_crate_c: [
    ['scrap', 5, 10],
    ['polymer', 1, 3],
    ['alloy', 0, 2],
  ],
  field_locker: [
    ['circuit', 1, 2],
    ['cell', 1, 2],
    ['polymer', 2, 4],
    ['scrap', 2, 5],
  ],
  seed_box: [
    ['seed', 2, 3],
    ['fiber', 3, 6],
  ],
  dust_mound: [
    ['silica', 6, 12],
    ['clay', 4, 9],
    ['scrap', 0, 4],
  ],
  warden_cache: [
    ['alloy', 4, 7],
    ['cell', 2, 3],
    ['circuit', 2, 3],
    ['oxygen_canister', 1, 1],
    ['water_flask', 1, 2],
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

const cache = new Map<number, CacheSite[]>();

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
  // 1. a first ring right outside the vault so the opening has something to find
  for (let i = 0; i < 400 && out.length < 8; i++) {
    const a = hash2(i, 1, seed) * Math.PI * 2;
    const r = 14 + hash2(i, 2, seed) * 24;
    tryPlace(COMMON[i % COMMON.length], Math.sin(a) * r + 2, 9 + Math.cos(a) * r, 9);
  }
  // 2. a wider scatter
  for (let i = 400; i < 4000 && out.length < 60; i++) {
    const a = hash2(i, 1, seed) * Math.PI * 2;
    const r = 40 + hash2(i, 2, seed) * 260;
    tryPlace(COMMON[i % COMMON.length], Math.sin(a) * r, Math.cos(a) * r, 22);
  }
  // 3. a Warden cache and a locker near every landmark except the Vault
  for (const l of LANDMARKS) {
    if (l.id === 'vault' || l.id === 'annex') continue;
    let placed = 0;
    for (let i = 0; i < 300 && placed < 2; i++) {
      const a = hash2(i, 5, seed + l.x) * Math.PI * 2;
      const r = 26 + hash2(i, 6, seed + l.z) * 16;
      const before = out.length;
      tryPlace(
        placed === 0 ? 'warden_cache' : 'field_locker',
        l.x + Math.sin(a) * r,
        l.z + Math.cos(a) * r,
        8,
      );
      if (out.length > before) placed++;
    }
  }
  cache.set(seed, out);
  return out;
}
