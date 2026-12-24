/**
 * Leaving the Dust Basin (Matt, 2026-12-23): three Warden logs must be found, at the Pumphouse, the Bone Orchard
 * and the Vault Annex, AND the basin must be restored to the Vi gate (about halfway on the visual curve). Then the
 * Seed Ark can be built on the Launch Platform. The next zone is not built yet, so boarding the Ark only says so.
 * Pure data and pure functions: no imports from world.ts, so caches.ts can use the log sites.
 */
import type { Items } from './items';
import type { LandmarkId } from './landmark-data';

export type LogId = 'pumphouse' | 'bone_orchard' | 'annex';

export interface WardenLog {
  id: LogId;
  /** shown as the log's heading */
  title: string;
  /** who left it */
  author: string;
  /** where it was found, for the pack's log list */
  place: string;
  /** paragraphs */
  body: string[];
}

/** In the order a player usually meets them: the to-do list sends players to the Pumphouse first. */
export const WARDEN_LOGS: WardenLog[] = [
  {
    id: 'pumphouse',
    title: 'Pumphouse log',
    author: 'Warden 2',
    place: 'the Pumphouse',
    body: [
      'Day 41. Got pump two turning for most of an hour before the bearings seized. There is water under the basin. A lot of it. The old reservoir never drained, it just sank out of reach.',
      'That water will not come back up for one Warden with a wrench. The whole basin has to come alive first, and that means machines. Lots of them.',
      'Warden 3 has gone east to the old orchard to try the seed stock in real ground. If you are reading this, look for their camp among the dead trees. They keep the spare Annex key with them.',
    ],
  },
  {
    id: 'bone_orchard',
    title: "Warden 3's journal",
    author: 'Warden 3',
    place: 'the Bone Orchard',
    body: [
      'Day 212. Nothing has taken. Not one row. The ground is still too dead to hold a root, but the dust is thinner than it was, and the dish keeps picking up a pulse from the north-west.',
      'I am leaving the Annex key in my lockbox for whoever comes after me. The best seed stock is behind that door in the Vault, and the Annex holds what we learned about the Ark.',
      'Take the key home. Open the Annex. Do better than we did.',
    ],
  },
  {
    id: 'annex',
    title: 'Annex record',
    author: 'Warden 5',
    place: 'the Vault Annex',
    body: [
      'The Seed Ark is not wrecked. It was never finished. The platform south of the Vault can still put it together if someone brings it enough parts.',
      'But an Ark that leaves a dead basin leaves nothing behind it. The rule we agreed on: no launch until the basin is about halfway alive, so that what we planted keeps growing while we are gone.',
      'Past the rim the land falls away to the old coast, and something out there still answers our beacons. That is where the Ark should go.',
    ],
  },
];
export const LOG_BY_ID = Object.fromEntries(WARDEN_LOGS.map((l) => [l.id, l])) as Record<LogId, WardenLog>;
export const LOG_COUNT = WARDEN_LOGS.length;
export const isLogId = (id: string): id is LogId => id in LOG_BY_ID;

/** The key found with Warden 3's journal: it opens the Vault Annex. */
export const WARDEN_KEY = 'warden_key';

/**
 * Where each log's Warden Cache stands, in its landmark's model space (metres, glTF axes: +y up). Fixed spots,
 * not the random scatter, so they never end up jammed into a boulder. `rot` turns the cache's front (+z).
 */
export const LOG_SITES: {
  log: LogId;
  landmark: LandmarkId;
  lx: number;
  ly: number;
  lz: number;
  rot: number;
}[] = [
  // inside the pump station, on the open floor in front of the Pump Core's glass case, facing the doors
  { log: 'pumphouse', landmark: 'pumphouse', lx: 7.4, ly: 0.45, lz: 4.2, rot: 0 },
  // Warden 3's camp at the west end of the orchard, in front of the lean-to
  { log: 'bone_orchard', landmark: 'bone_orchard', lx: -12.6, ly: 0, lz: 5.8, rot: Math.PI / 2 },
  // the Vault Annex, under the Warden plaque on the east wall
  { log: 'annex', landmark: 'annex', lx: -0.3, ly: 0, lz: -10.4, rot: -Math.PI / 2 },
];

/** Vi the Dust Basin must reach before the Seed Ark can be built (4 MVi: about 48% restored on the visual curve). */
export const ARK_VI_GATE = 4_000_000;

/** What the Seed Ark takes, delivered to the Launch Platform over as many trips as it needs. */
export const ARK_COST: Items = {
  alloy: 12,
  circuit: 8,
  cell: 6,
  polymer: 6,
  silica: 10,
  sea_glass: 6,
  cobalt: 6,
};

/** Progress toward leaving the basin. Optional on the world: older saves lack it. */
export interface ArkState {
  /** materials already handed over at the Launch Platform */
  delivered: Items;
  /** the Ark stands on the deck */
  built: boolean;
}

/** Both conditions for building the Seed Ark: every log found and the Vi gate reached. */
export function arkUnlocked(logs: readonly string[], vi: number): boolean {
  return WARDEN_LOGS.every((l) => logs.includes(l.id)) && vi + 1e-9 >= ARK_VI_GATE;
}

/** How many of each Ark material are still to be delivered. */
export function arkMissing(delivered: Items): Items {
  const out: Items = {};
  for (const [k, n] of Object.entries(ARK_COST)) {
    const left = n - (delivered[k] ?? 0);
    if (left > 0) out[k] = left;
  }
  return out;
}
export const arkComplete = (delivered: Items) => Object.keys(arkMissing(delivered)).length === 0;
