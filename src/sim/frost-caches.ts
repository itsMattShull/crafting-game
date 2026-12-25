/**
 * Frost Spine's caches, owned by the buildings and lore work (the heater crate included). Ids are per zone:
 * `world.collected` and `cache:<id>` containers are swapped with the zone, so they start at 1 here too.
 */
import type { CacheSite } from './caches';
import { arrivalCrate } from './frost-crate';

export function frostCacheSites(seed: number): CacheSite[] {
  return [arrivalCrate(seed)];
}
