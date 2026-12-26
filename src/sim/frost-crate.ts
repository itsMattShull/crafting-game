/**
 * The heater crate by the landing deck (the cold plan): exactly one Ember Stove's materials and a water flask, so
 * the first heater can be built as soon as it is open. A Breather is added for a player who arrives without one
 * (sim/world.ts `openCache`).
 */
import type { CacheSite } from './caches';
import { FROST_AREAS } from './frost-terrain';
import { heightAt } from './terrain';

export const ARRIVAL_CRATE_ID = 1;

export function arrivalCrate(seed: number): CacheSite {
  const { x, z } = FROST_AREAS.crate;
  return {
    id: ARRIVAL_CRATE_ID,
    kind: 'field_locker',
    x,
    z,
    // on the deck, whose top is this far above the levelled ground (sim/travel.ts DECK_TOP)
    y: heightAt(x, z, seed) + 0.62,
    // its front faces the Ark
    rot: Math.atan2(-x, -z),
    loot: { scrap: 3, clay: 2, alloy: 1, emberstone: 2, water_flask: 1 },
  };
}
