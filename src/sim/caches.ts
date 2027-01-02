/**
 * Exploration caches scattered over the Dust Basin: salvage crates, lockers, seed boxes, buried mounds and the
 * rare Warden caches beside landmarks. Positions and loot are pure functions of the seed; the world only stores
 * which ones the player has already opened (`world.collected`).
 */
import { mixSeeds } from './seeds';
import { drownedCacheSites } from './drowned-caches';
import { hash2 } from './rng';
import { LANDMARKS, LANDMARK_BY_ID } from './landmark-data';
import { heightAt, landmarkFloor, localToWorld, normalAt } from './terrain';
import { LAKE_TOP } from './grove';
import { LOG_SITES, type LogId } from './lore';
import { frostCacheSites } from './frost-caches';
import { activeZone } from './zone';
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
  /** a Warden Cache holding one of the three Warden logs (sim/lore.ts) */
  log?: LogId;
}

/** The locker up the Lantern. */
const TOWER_LOOT: Items = { circuit: 2, cell: 2, alloy: 2, water_flask: 1, oxygen_canister: 1 };

/** What a log's Warden Cache holds besides the log itself. */
const LOG_LOOT: Items = { alloy: 2, circuit: 1, cell: 1 };

// Small hauls: every item takes its own slot (MAX_STACK = 1), so a full cache is a full trip home.
const LOOT: Record<CacheKind, [string, number, number][]> = {
  salvage_crate_a: [
    ['scrap', 2, 4],
    ['silica', 1, 2],
    ['alloy', 0, 1],
    ['potato', 0, 1],
  ],
  salvage_crate_b: [
    ['scrap', 2, 4],
    ['fiber', 1, 2],
    ['clay', 0, 2],
    ['berry', 0, 2],
    ['seed', 0, 1],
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
    ['compost', 0, 2],
  ],
  dust_mound: [
    // found only with a Terra Scanner, so they pay better than the crates lying in plain sight (Matt, 2026-12-24)
    ['alloy', 1, 2],
    ['polymer', 1, 2],
    ['circuit', 1, 1],
    ['cell', 0, 1],
    ['seed', 0, 2],
  ],
  warden_cache: [
    ['alloy', 2, 3],
    ['cell', 1, 2],
    ['circuit', 1, 2],
    ['oxygen_canister', 1, 1],
    ['water_flask', 1, 1],
  ],
};
/**
 * A piece of gear left in the Warden cache outside each landmark, so a long walk out pays with an upgrade you can
 * wear on the way home (the rest are made at the Workbench as the basin's Vi rises). The Lantern is the first trip,
 * so its cache holds the first bigger pack.
 */
export const WARDEN_GEAR: Partial<Record<string, string>> = {
  lantern: 'pack_mk1',
  pumphouse: 'canteen',
  bone_orchard: 'filter_mk1',
  launch_platform: 'filter_mk1',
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

/**
 * What of each cache model is solid: width along its front, height and depth, closed. Dust mounds are flat heaps
 * that are walked over, so they have none.
 */
export const CACHE_SOLIDS: Partial<Record<CacheKind, readonly [w: number, h: number, d: number]>> = {
  field_locker: [0.54, 1.79, 0.46],
  salvage_crate_a: [0.9, 0.4, 0.42],
  salvage_crate_b: [1.0, 0.47, 0.56],
  salvage_crate_c: [0.71, 0.37, 0.37],
  seed_box: [0.79, 0.55, 0.52],
  warden_cache: [0.83, 0.62, 0.52],
};

/** Seconds a buried mound takes to dig out before its hatch opens. */
export const DIG_SECONDS = 3;

/** Slots in a cache once it is open (it can hold things the player leaves in it, too). */
export const CACHE_SLOTS = 12;

/**
 * The supply locker by the Vault airlock: exactly what the first Reclaimer needs, plus a little water, air, food
 * and the first two seeds with compost for a Grow Cell.
 * Always cache id 1.
 */
export const STARTER_CACHE = {
  kind: 'field_locker' as CacheKind,
  x: 4.2,
  z: 15.5,
  // plus the first seeds and a little food (Matt, 2026-12-17: seeds should be findable from the start)
  loot: {
    scrap: 2,
    circuit: 1,
    cell: 1,
    water_flask: 1,
    oxygen_canister: 1,
    seed: 2,
    compost: 1,
    berry: 2,
  } as Items,
};

/** The supply locker's cache id. */
export const STARTER_ID = 1;
/** Extra buried caches for the Terra Scanner to find: a few in reach of one by the Vault, some
 * further out, and some round each other landmark. */
const HOME_MOUNDS = 5;
const OUTER_MOUNDS = 4;
const LANDMARK_MOUNDS = 2;

const cache = new Map<number, CacheSite[]>();

/** The starter locker, a few crates near the Vault, a scatter over the basin, and a Warden cache by each landmark. */
export function cacheSites(seed: number): CacheSite[] {
  if (activeZone() === 'frost') return frostCacheSites(seed);
  if (activeZone() === 'drowned') return drownedCacheSites(seed);
  const hit = cache.get(seed);
  if (hit) return hit;
  const out: CacheSite[] = [];
  const clear = (x: number, z: number) =>
    !LANDMARKS.some(
      (l) => Math.hypot(x - l.x, z - l.z) < Math.hypot(l.foot.x1 - l.foot.x0, l.foot.z1 - l.foot.z0) / 2 + 6,
    );
  // sites are picked on the ground as it was before the Seed Ark's was raised, so every cache keeps its id and its
  // place in older saves; they stand at the height the ground is now
  const oldGround = (x: number, z: number) => heightAt(x, z, seed, false);
  const tryPlace = (kind: CacheKind, x: number, z: number, minGap: number) => {
    if (!clear(x, z)) return;
    if (normalAt(x, z, seed, undefined, oldGround)[1] < 0.9) return;
    if (out.some((c) => Math.hypot(c.x - x, c.z - z) < minGap)) return;
    const id = out.length + 1;
    const loot: Items = {};
    LOOT[kind].forEach(([item, lo, hi], i) => {
      const n = lo + Math.floor(hash2(id, i + 31, seed) * (hi - lo + 1));
      if (n > 0) loot[item] = n;
    });
    const rot = hash2(id, 7, seed) * Math.PI * 2;
    out.push({ id, kind, x, z, y: heightAt(x, z, seed), rot, loot: mixSeeds(loot, id, seed) });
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
      if (out.length > before) {
        const gear = WARDEN_GEAR[l.id];
        if (gear) out[out.length - 1].loot[gear] = 1;
        break;
      }
    }
  }
  // 5. a few boxes along the way out to the landmarks, so a walk to the Lantern or round the ridge to the Pumphouse
  //    turns up something (Matt, 2026-12-17). Appended last so earlier cache ids (in saves) keep their meaning.
  ROUTES.forEach((route, ri) => {
    const kinds = ROUTE_KINDS[ri % ROUTE_KINDS.length];
    route.stops.forEach((f, k) => {
      const [bx, bz, dx, dz] = alongRoute(route.path, f);
      // off to one side of the straight line, alternating, so they are found by looking around, not on rails
      const side = k % 2 === 0 ? 1 : -1;
      for (let i = 0; i < 40; i++) {
        const off = side * (7 + hash2(ri * 31 + k, i, seed + 77) * 14);
        const slide = (hash2(ri * 17 + k, i, seed + 78) - 0.5) * 24;
        const x = bx - dz * off + dx * slide;
        const z = bz + dx * off + dz * slide;
        const before = out.length;
        tryPlace(kinds[k % kinds.length], x, z, 20);
        if (out.length > before) break;
      }
    });
  });
  // 6. the three Warden log caches, at fixed spots inside or beside their landmarks (sim/lore.ts). Appended last so
  //    earlier cache ids keep their meaning in older saves.
  for (const s of LOG_SITES) {
    const def = LANDMARK_BY_ID[s.landmark];
    const base = def.sameAs ? LANDMARK_BY_ID[def.sameAs] : def;
    const [x, z] = localToWorld(base, s.lx, s.lz);
    out.push({
      id: out.length + 1,
      kind: 'warden_cache',
      x,
      z,
      y: landmarkFloor(base.id, seed) + 0.02 + s.ly,
      rot: base.rot + s.rot,
      loot: { ...LOG_LOOT },
      log: s.log,
    });
  }
  // 7. more buried caches, so a Terra Scanner has something to find near home and at every landmark (Matt,
  //    2026-12-24). Kept above the lake line, and appended last again.
  const mounds = (cx: number, cz: number, r0: number, r1: number, count: number, salt: number) => {
    for (let i = 0, n = 0; i < 400 && n < count; i++) {
      const a = hash2(i, salt, seed + 501) * Math.PI * 2;
      const r = r0 + hash2(i, salt, seed + 502) * (r1 - r0);
      const x = cx + Math.sin(a) * r;
      const z = cz + Math.cos(a) * r;
      if (oldGround(x, z) < LAKE_TOP + 0.3) continue;
      const before = out.length;
      tryPlace('dust_mound', x, z, 22);
      if (out.length > before) n++;
    }
  };
  mounds(0, 0, 45, 145, HOME_MOUNDS, 1);
  mounds(0, 0, 150, 280, OUTER_MOUNDS, 2);
  LANDMARKS.forEach((l, i) => {
    if (l.id !== 'vault' && !l.sameAs) mounds(l.x, l.z, 45, 130, LANDMARK_MOUNDS, 10 + i);
  });
  // 8. a locker on the Lantern's upper landing, for whoever makes the climb (lm_lantern.py's second landing).
  //    Appended last so earlier cache ids keep their meaning.
  {
    const def = LANDMARK_BY_ID.lantern;
    const [x, z] = localToWorld(def, -2.0, 1.41);
    out.push({
      id: out.length + 1,
      kind: 'field_locker',
      x,
      z,
      y: landmarkFloor('lantern', seed) + 0.02 + 23.06,
      rot: def.rot + 2.18,
      loot: { ...TOWER_LOOT },
    });
  }
  cache.set(seed, out);
  return out;
}

/** The Warden Cache that holds a given log. */
export const logCache = (seed: number, log: LogId): CacheSite | undefined =>
  cacheSites(seed).find((c) => c.log === log);

/**
 * Walking routes from the Vault airlock to the landmarks, as polylines (the Pumphouse route goes round the north
 * end of the ridge that hides it), with the fractions along each where a box waits.
 */
export const ROUTES: { to: string; path: [number, number][]; stops: number[] }[] = [
  {
    to: 'lantern',
    path: [
      [0, 14],
      [-366, 822],
    ],
    stops: [0.2, 0.42, 0.63, 0.84],
  },
  {
    to: 'pumphouse',
    path: [
      [0, 14],
      [-150, 360],
      [-235, 400],
      [-330, 190],
    ],
    stops: [0.32, 0.58, 0.85],
  },
  {
    to: 'bone_orchard',
    path: [
      [0, 14],
      [360, 300],
    ],
    stops: [0.35, 0.7],
  },
  {
    to: 'launch_platform',
    path: [
      [0, -10],
      [-120, -520],
    ],
    stops: [0.4, 0.75],
  },
];
const ROUTE_KINDS: CacheKind[][] = [
  ['salvage_crate_a', 'salvage_crate_b', 'field_locker', 'salvage_crate_c'],
  ['salvage_crate_b', 'seed_box', 'salvage_crate_a'],
  ['salvage_crate_c', 'salvage_crate_a'],
  ['salvage_crate_a', 'field_locker'],
];

/** Point and unit direction at fraction f (0..1) of a polyline's length. */
function alongRoute(path: [number, number][], f: number): [number, number, number, number] {
  let total = 0;
  for (let i = 1; i < path.length; i++)
    total += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  let want = f * total;
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1];
    const [bx, bz] = path[i];
    const len = Math.hypot(bx - ax, bz - az);
    if (want <= len || i === path.length - 1) {
      const t = Math.min(1, want / len);
      return [ax + (bx - ax) * t, az + (bz - az) * t, (bx - ax) / len, (bz - az) / len];
    }
    want -= len;
  }
  return [path[0][0], path[0][1], 0, 1];
}
