/**
 * Frost Spine's caches, owned by the buildings and lore work (the heater crate included). Ids are per zone:
 * `world.collected` and `cache:<id>` containers are swapped with the zone, so they start at 1 here too. Ids are
 * saved, so only ever add to the end of these lists.
 */
import { mixSeeds } from './seeds';
import type { CacheKind, CacheSite } from './caches';
import { arrivalCrate } from './frost-crate';
import type { Items } from './items';
import { LANDMARK_BY_ID, type FrostLandmarkId } from './landmark-data';
import { FROST_LOG_SITES } from './lore';
import { heightAt, landmarkFloor, localToWorld } from './terrain';

/** What a log's Warden Cache holds besides the log itself. */
const LOG_LOOT: Items = { alloy: 2, circuit: 1, cell: 1 };

/** Finds inside the buildings: landmark, spot in model space (as for the logs), the cache's facing, and loot. */
const INSIDE: [FrostLandmarkId, number, number, number, number, CacheKind, Items][] = [
  // the cannery floor in Saltfall
  [
    'saltfall',
    14.4,
    0.15,
    4.8,
    Math.PI / 2,
    'field_locker',
    { alloy: 2, scrap: 2, polymer: 1, frost_lichen: 2 },
  ],
  // the two-room house on the south side of the street
  ['saltfall', -10.0, 0.15, 8.6, 0, 'salvage_crate_b', { fiber: 2, clay: 1, berry: 2, frost_lichen: 1 }],
  // the house the drifts keep shut until the thaw
  ['saltfall', -28.6, 0.15, 11.2, -Math.PI / 2, 'seed_box', { seed: 3, compost: 2, potato: 2 }],
  // the icebreaker's hold and engine room
  [
    'icebreaker',
    13.9,
    0.48,
    1.0,
    -Math.PI / 2,
    'salvage_crate_a',
    { scrap: 3, silica: 2, alloy: 1, water_flask: 1 },
  ],
  ['icebreaker', -8.0, 0.48, 3.6, Math.PI, 'field_locker', { circuit: 2, cell: 1, polymer: 2 }],
  // the beacon house at the end of the sea barrier
  [
    'sea_barrier',
    92.6,
    1.55,
    302.8,
    Math.PI,
    'field_locker',
    { circuit: 1, cell: 2, alloy: 2, oxygen_canister: 1 },
  ],
  // the ice-cave lab
  ['glacier_camp', 0.0, 0, -15.1, 0, 'salvage_crate_c', { alloy: 2, polymer: 1, circuit: 1, ice_core: 2 }],
  // High Camp's store tent
  [
    'high_camp',
    5.49,
    0.04,
    4.64,
    -2.18,
    'field_locker',
    { cell: 2, circuit: 1, oxygen_canister: 1, titanium: 2 },
  ],
];

/** Crates left out along the routes: world (x, z), facing, and loot. */
const OUTSIDE: [number, number, number, CacheKind, Items][] = [
  [132, -22, 0.6, 'salvage_crate_a', { scrap: 3, silica: 1, fiber: 1 }],
  [262, -52, 2.4, 'salvage_crate_c', { scrap: 2, polymer: 2, alloy: 1 }],
  [-182, -74, 1.1, 'salvage_crate_b', { scrap: 2, fiber: 2, seed: 1 }],
  [-16, -298, 3.6, 'salvage_crate_a', { scrap: 2, alloy: 1, water_flask: 1 }],
  [26, -505, 0.3, 'salvage_crate_c', { alloy: 1, cell: 1, scrap: 2 }],
  [108, -712, 4.2, 'field_locker', { circuit: 2, cell: 1, ice_core: 1 }],
];

/**
 * Buried caches a Terra Scanner finds; the Shovel needs its Cobalt Blade here (items.ts DIG_UPGRADE). World (x, z),
 * facing and loot, on flat snow. Appended last: ids are saved.
 */
const BURIED: [number, number, number, Items][] = [
  [-60, -45, 0.4, { alloy: 2, circuit: 1, frost_lichen: 2 }],
  [30, -75, 2.1, { cell: 2, polymer: 2, emberstone: 2 }],
  [75, -25, 4.0, { circuit: 2, alloy: 1, oxygen_canister: 1, frost_lichen: 1 }],
  [-96, -18, 1.3, { titanium: 1, polymer: 2, water_flask: 1 }],
  [215, -75, 5.2, { alloy: 3, cell: 1, ice_core: 1 }],
  [385, -90, 0.9, { titanium: 1, circuit: 2, cell: 1 }],
  [-250, -70, 3.3, { ice_core: 2, frost_lichen: 2, seed: 2 }],
  [-330, -170, 2.7, { titanium: 1, alloy: 2, circuit: 1 }],
  [-40, -240, 4.6, { ice_core: 1, emberstone: 2, cell: 2, polymer: 1 }],
];

export function frostCacheSites(seed: number): CacheSite[] {
  const out: CacheSite[] = [arrivalCrate(seed)];
  const inside = (id: FrostLandmarkId, lx: number, ly: number, lz: number) => {
    const def = LANDMARK_BY_ID[id];
    const [x, z] = localToWorld(def, lx, lz);
    return { x, z, y: landmarkFloor(id, seed) + 0.02 + ly };
  };
  for (const s of FROST_LOG_SITES)
    out.push({
      id: out.length + 1,
      kind: 'warden_cache',
      ...inside(s.landmark as FrostLandmarkId, s.lx, s.ly, s.lz),
      rot: LANDMARK_BY_ID[s.landmark].rot + s.rot,
      log: s.log,
      loot: { ...LOG_LOOT },
    });
  for (const [id, lx, ly, lz, rot, kind, loot] of INSIDE)
    out.push({
      id: out.length + 1,
      kind,
      ...inside(id, lx, ly, lz),
      rot: LANDMARK_BY_ID[id].rot + rot,
      loot: mixSeeds(loot, out.length + 1, seed),
    });
  for (const [x, z, rot, kind, loot] of OUTSIDE)
    out.push({
      id: out.length + 1,
      kind,
      x,
      z,
      y: heightAt(x, z, seed),
      rot,
      loot: mixSeeds(loot, out.length + 1, seed),
    });
  for (const [x, z, rot, loot] of BURIED)
    out.push({
      id: out.length + 1,
      kind: 'dust_mound',
      x,
      z,
      y: heightAt(x, z, seed),
      rot,
      loot: mixSeeds(loot, out.length + 1, seed),
    });
  return out;
}
