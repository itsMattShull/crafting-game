/**
 * The Drowned City's caches and the arrival crate, owned by the buildings and lore work. Ids are per zone, as in the
 * Frost Spine (sim/frost-caches.ts): they are saved, so only ever add to the end of these lists.
 */
import { mixSeeds } from './seeds';
import type { CacheKind, CacheSite } from './caches';
import { DROWNED_AREAS, VIADUCT_Y } from './drowned-terrain';
import { ARRIVAL_CRATE_ID } from './frost-crate';
import type { Items } from './items';
import { LANDMARK_BY_ID, type DrownedLandmarkId } from './landmark-data';
import { DROWNED_LOG_SITES } from './lore';
import { heightAt, landmarkFloor, localToWorld } from './terrain';

/** What a log's Warden Cache holds besides the log itself. */
const LOG_LOOT: Items = { alloy: 2, circuit: 1, cell: 1 };

/**
 * The supply crate under its lamp on the ferry yard, with a start on the first Raft (the rest of its Float Foam
 * lies in the ring round it) and the Warden's note on top. A Breather is added for a player who arrives without one
 * (sim/world.ts `openCache`). Every zone's arrival crate is cache 1.
 */
export function drownedCrate(seed: number): CacheSite {
  const { x, z } = DROWNED_AREAS.crate;
  return {
    id: ARRIVAL_CRATE_ID,
    kind: 'field_locker',
    x,
    z,
    y: heightAt(x, z, seed),
    // its front faces the Ark
    rot: Math.atan2(-x, -z),
    loot: { float_foam: 4, scrap: 3, alloy: 1, water_flask: 1 },
  };
}

const S = Math.PI;
const E = Math.PI / 2;
const W = -Math.PI / 2;
const N = 0;

/**
 * Finds inside the buildings. The spot is written as in the model scripts (art/tools/dc_*.py): x east, y north,
 * z up from that building's floor level; then the way the cache's front faces, its kind and what is in it.
 */
const INSIDE: [DrownedLandmarkId, number, number, number, number, CacheKind, Items][] = [
  // the ticket hall
  ['ferry_terminal', 30.0, 40.6, 0.15, N, 'salvage_crate_a', { float_foam: 3, scrap: 2 }],
  ['ferry_terminal', 63.0, 24.6, 0.15, S, 'salvage_crate_b', { float_foam: 2, water_flask: 1, berry: 2 }],
  // Lowmarket: two homes upstairs, the covered market and a flooded shop
  ['lowmarket', -24.2, 17.6, 3.3, S, 'field_locker', { float_foam: 2, copper_cable: 2 }],
  ['lowmarket', 20.8, -17.6, 3.3, S, 'field_locker', { copper_cable: 3, circuit: 1 }],
  ['lowmarket', 7.0, -12.0, 0.0, W, 'salvage_crate_c', { float_foam: 3, fiber: 2 }],
  ['lowmarket', -19.4, -18.4, 0.15, W, 'salvage_crate_a', { copper_cable: 2, scrap: 2 }],
  // the potting shed and the glasshouse itself
  ['glasshouse', 26.5, 1.2, 0.12, S, 'seed_box', { latex: 3, seed: 2, compost: 2 }],
  ['glasshouse', -6.0, 4.0, 0.02, N, 'seed_box', { latex: 2, berry: 2, potato: 2 }],
  // the Exchange: the records floor, and the strong room at the bottom
  ['exchange', -18.0, 15.0, 17.0, N, 'field_locker', { memory_core: 1, circuit: 2, polymer: 1 }],
  ['exchange', 3.5, 12.4, 0.15, N, 'field_locker', { memory_core: 3, cell: 2, alloy: 3 }],
  // Central Station: both platforms, a standing carriage and the concourse
  ['central_station', -36.0, -16.0, 0.9, N, 'salvage_crate_c', { memory_core: 2, alloy: 2 }],
  ['central_station', 33.0, 9.0, 0.9, N, 'salvage_crate_b', { memory_core: 2, circuit: 2 }],
  ['central_station', -0.5, -2.2, 0.97, W, 'field_locker', { memory_core: 1, latex: 1, polymer: 2 }],
  ['central_station', 44.0, -17.0, 6.0, W, 'field_locker', { circuit: 1, cell: 1, copper_cable: 2 }],
  // the towers: the west one's top flat, and the two flats only the Grapple reaches
  ['twin_towers', -9.3, 2.2, 13.0, W, 'salvage_crate_b', { copper_cable: 2, circuit: 1 }],
  ['twin_towers', 12.0, -2.0, 9.5, E, 'field_locker', { cell: 2, alloy: 2 }],
  ['twin_towers', 12.6, -4.2, 17.0, E, 'field_locker', { memory_core: 2, circuit: 2, oxygen_canister: 1 }],
  // the Gatehouse's pump hall
  ['gatehouse', -14.2, -3.6, 9.5, E, 'salvage_crate_a', { alloy: 2, copper_cable: 2, cell: 1 }],
  // the landings of the Signal Tower
  ['signal_tower', -3.0, 2.0, 35.0, E, 'salvage_crate_c', { latex: 2, oxygen_canister: 1, water_flask: 1 }],
  ['signal_tower', 0.0, 3.2, 53.0, N, 'field_locker', { memory_core: 2, cell: 2 }],
];

/** Crates left out along the ways: world (x, y or null for the ground, z), facing, kind and loot. */
const OUTSIDE: [number, number | null, number, number, CacheKind, Items][] = [
  // on the viaduct to Downtown
  [-150, VIADUCT_Y, -46, 0.4, 'salvage_crate_a', { scrap: 3, silica: 2, alloy: 1 }],
  [-330, VIADUCT_Y, -118, 2.2, 'salvage_crate_c', { scrap: 2, polymer: 2, water_flask: 1 }],
  // the yard's far corner, where the first base goes
  [-78, null, -50, 1.0, 'salvage_crate_b', { float_foam: 2, fiber: 2, clay: 2 }],
];

/**
 * Buried caches a Terra Scanner finds; the Shovel needs its Titanium Edge here (items.ts DIG_UPGRADE). World (x, z),
 * facing and loot, on ground that is dry from the start. Appended last: ids are saved.
 */
const BURIED: [number, number, number, Items][] = [
  [211, -41, 0.6, { float_foam: 3, copper_cable: 2, circuit: 1 }],
  [246, -338, 2.4, { latex: 3, polymer: 2, seed: 2 }],
  [320, -250, 4.1, { copper_cable: 3, cell: 2, alloy: 2 }],
  [404, -420, 1.2, { latex: 2, memory_core: 1, circuit: 2 }],
  [-127, -694, 5.0, { memory_core: 2, cell: 2, oxygen_canister: 1 }],
  [-486, 316, 3.0, { copper_cable: 2, memory_core: 1, alloy: 3 }],
];

export function drownedCacheSites(seed: number): CacheSite[] {
  const out: CacheSite[] = [drownedCrate(seed)];
  const inside = (id: DrownedLandmarkId, lx: number, ly: number, lz: number) => {
    const [x, z] = localToWorld(LANDMARK_BY_ID[id], lx, lz);
    return { x, z, y: landmarkFloor(id, seed) + 0.02 + ly };
  };
  for (const s of DROWNED_LOG_SITES)
    out.push({
      id: out.length + 1,
      kind: 'warden_cache',
      ...inside(s.landmark as DrownedLandmarkId, s.lx, s.ly, s.lz),
      rot: s.rot,
      log: s.log,
      loot: { ...LOG_LOOT },
    });
  for (const [id, mx, my, mz, rot, kind, loot] of INSIDE)
    out.push({
      id: out.length + 1,
      kind,
      ...inside(id, mx, mz, -my),
      rot,
      loot: mixSeeds(loot, out.length + 1, seed),
    });
  for (const [x, y, z, rot, kind, loot] of OUTSIDE)
    out.push({
      id: out.length + 1,
      kind,
      x,
      z,
      y: y ?? heightAt(x, z, seed),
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
