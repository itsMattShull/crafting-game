/**
 * One seed per crop (Matt, 2026-12-28). `seed` is the Berry Seed, so every seed in an older save is one. Where a seed
 * turns up by chance (caches, cut grass, the Hive, seed pods, Rusty), the better the food the rarer its seed.
 */
import type { CropKind } from './machines';
import type { Items } from './items';
import { hash2 } from './rng';

export const SEED_OF: Record<CropKind, string> = {
  berry: 'seed',
  potato: 'potato_seed',
  gourd: 'gourd_seed',
};
export const SEED_ITEMS: readonly string[] = Object.values(SEED_OF);
/** How often a found seed is each kind: they add up to 1. */
export const SEED_ODDS: Record<CropKind, number> = { berry: 0.65, potato: 0.25, gourd: 0.1 };

/** The seed for a roll in [0, 1). */
export function rollSeed(r: number): string {
  if (r < SEED_ODDS.berry) return SEED_OF.berry;
  return r < SEED_ODDS.berry + SEED_ODDS.potato ? SEED_OF.potato : SEED_OF.gourd;
}
/** Seeds of every kind held. */
export const seedCount = (items: Items): number => SEED_ITEMS.reduce((n, id) => n + (items[id] ?? 0), 0);

/** A cache's loot with each of its seeds rolled for a kind (the same every time, from the world seed and cache id). */
export function mixSeeds(loot: Items, id: number, worldSeed: number): Items {
  const { seed: n = 0, ...out } = loot;
  for (let k = 0; k < n; k++) {
    const kind = rollSeed(hash2(id * 37 + k, 211, worldSeed));
    out[kind] = (out[kind] ?? 0) + 1;
  }
  return out;
}
