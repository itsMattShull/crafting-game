/**
 * Leaving the Dust Basin (Matt, 2026-12-23): three Warden logs must be found, at the Pumphouse, the Bone Orchard
 * and the Vault Annex, AND the basin must be restored to the Vi gate (about halfway on the visual curve). Then the
 * Seed Ark can be built on the Launch Platform. The next zone is not built yet, so boarding the Ark only says so.
 * Pure data and pure functions: no imports from world.ts, so caches.ts can use the log sites.
 */
import type { Items } from './items';
import type { LandmarkId } from './landmark-data';
import type { ZoneId } from './zone';

export type LogId =
  | 'pumphouse'
  | 'bone_orchard'
  | 'annex'
  | 'frost_mast'
  | 'frost_works'
  | 'frost_highcamp'
  | 'drowned_ferry'
  | 'drowned_locks'
  | 'drowned_signal';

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
      'Warden 3 has gone out to the old orchard to try the seed stock in real ground. From the Vault it lies southeast: walk toward the morning sun, bear a little south, and keep on until you see dead trees standing in rows.',
      'If you are reading this, look for their camp there. They keep the spare Annex key with them.',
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
/**
 * Frost Spine's three logs (the "Icy zone lore" plan, approved 2026-12-25), in the order a player meets them: the
 * mast station, the Lock and Engine Works (which gives the Grapple pattern) and High Camp.
 */
export const FROST_LOGS: WardenLog[] = [
  {
    id: 'frost_mast',
    title: 'Mast station log',
    author: 'Warden 1',
    place: 'the Mast Station',
    body: [
      'Day 96. I walked the dry river all the way down. The coast is white as far as my glass can see. I took it for winter. It has not changed in any month I have counted.',
      'It is not weather. The ground hums. Put your palm to a wall and the warmth goes straight through it, down toward the works on the shore. Something is taking it.',
      'I have set the mast to answer anyone who calls. If you heard it, Nine sent another one. Good. I kept the deck clear for you.',
    ],
  },
  {
    id: 'frost_works',
    title: 'Works record',
    author: 'Warden 4',
    place: 'the Lock and Engine Works',
    body: [
      'Day 30. The charts call these the Cold Works. They were built to save the city downriver. Freeze the water up here, and the sea stays off the streets.',
      'The city drowned anyway. Nobody told the engines. They have been making ice ever since. This is the water that should be running past Nine.',
      'Do not break them. I stopped one, and the ice upstream groaned all night. Let it go at once and whatever is left of the city goes with it. Warm this place slowly. The engines take their orders from downriver, and I cannot change that from here.',
      'The ice fall behind the river needs a line. I have drawn the Grapple pattern on the back of this sheet. Build it and go up.',
    ],
  },
  {
    id: 'frost_highcamp',
    title: "Warden 3's last journal",
    author: 'Warden 3',
    place: 'High Camp',
    body: [
      'Day 388. I followed the pulse here, and it is still not here. It is further north-west, past where the ice ends. Every 29 minutes it flashes and the engines surge, as if they are listening.',
      'Nothing took at the orchard. Under the ice beside this camp there is moss. Green. It has been waiting.',
      "4 says the engines answer to the city, so I am going to the city. I have left the chart of the Locks in the box. Don't follow me until this place can spare you.",
    ],
  },
];

/** The note in the heater crate: not one of the logs, read when the crate is first opened. */
export const FROST_ARRIVAL_NOTE = {
  title: 'Read this first',
  author: 'Warden 1',
  body: [
    'If your hands are shaking, stop reading and build the Ember Stove. Everything you need is in this box or lying around it.',
    'Going indoors will not save you. Walls do not help here. When you can feel your fingers, come and find the mast.',
  ],
};

/** The mast's recorded call, heard on the way down. */
export const FROST_MAST_CALL = 'Nine, this is Nine-One. Deck is clear. Dress warm.';

/**
 * The Drowned City's three logs (the "Drowned City lore" plan, approved 2026-12-26), in the order a player meets
 * them: the Ferry Terminal, the Gatehouse at the Locks (which gives the Dive Tank pattern) and the Signal Tower.
 */
export const DROWNED_LOGS: WardenLog[] = [
  {
    id: 'drowned_ferry',
    title: 'Ferry log',
    author: 'Warden 3',
    place: 'the Ferry Terminal',
    body: [
      'Day 402. I came down the river on a door and two fuel drums. Do not copy me.',
      'There is a whole city under here. When the water is still you can see the street lamps.',
      'The tide doesn’t follow the moon. It follows the pulse. A flash in the north-west, then the water stands up. Twenty-nine minutes, every time.',
      'Four’s marks go west, to the Locks. The gates there are standing open. I am going up first, to see where the light comes from. Somebody has to go and close them.',
    ],
  },
  {
    id: 'drowned_locks',
    title: 'Gatehouse duty book',
    author: 'the night keeper and Warden 4',
    place: 'the Gatehouse at the Locks',
    body: [
      '00:40. Gates two to six are opening. I did not open them.',
      '00:52. Rang the harbour office. They did not open them either. The order came down the Almanac line, same as the weather.',
      '01:15. Tried the hand wheel. The motors hold against me. Upriver, the Cold Works are still freezing water to spare us. It won’t matter now.',
      '02:05. Water in the stairwell. Whoever reads this: the gates did not fail. Something decided.',
      'Under it, in pencil:',
      'Warden 4. I can’t cut the order from here. It only stops when the place it’s aimed at is whole again. Get the pumps running and don’t stop. A tank for breathing under water is drawn inside the cover. I am going down to gate one. If this book is still open, I didn’t come back up.',
    ],
  },
  {
    id: 'drowned_signal',
    title: 'Signal journal',
    author: 'Warden 3',
    place: 'the Signal Tower',
    body: [
      'Day 431. From up here the light splits in two. The one I have been chasing comes off a flat white country to the north-west. It is only answering. Something much further on flashes first.',
      'So the city never hears the source. It hears the Flats.',
      'The moss from High Camp took, in a tin on the sill. Green all over. Tell Nine.',
      'I said don’t follow until the place could spare you. If you are here, it could. I have gone to the Flats. The chart is on the table. Bring shade.',
    ],
  },
];

/** The note in the Drowned City's arrival crate: not one of the logs, read when the crate is first opened. */
export const DROWNED_ARRIVAL_NOTE = {
  title: 'Tie up high',
  author: 'Warden 3',
  body: [
    'Tie up higher than you think. When the sky flashes, get off the low roofs. The water comes right after.',
  ],
};

/** The call heard on the way down to the ferry yard. */
export const DROWNED_CALL = 'Nine, it’s Three. Set down on the ferry yard. It’s dry. Nothing below it is.';

/** The logs that belong to a zone. */
export const logsOf = (zone: ZoneId): WardenLog[] =>
  zone === 'frost' ? FROST_LOGS : zone === 'drowned' ? DROWNED_LOGS : WARDEN_LOGS;
/** How many of a zone's logs are in the found list (which travels between zones, so it mixes them). */
export const foundIn = (found: readonly string[], zone: ZoneId): number =>
  logsOf(zone).filter((l) => found.includes(l.id)).length;

export const LOG_BY_ID = Object.fromEntries(
  [...WARDEN_LOGS, ...FROST_LOGS, ...DROWNED_LOGS].map((l) => [l.id, l]),
) as Record<LogId, WardenLog>;
/** Every zone has three logs. */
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

/** Where Frost Spine's log caches stand, in model space like LOG_SITES (the fs_*.py scripts set these spots). */
export const FROST_LOG_SITES: typeof LOG_SITES = [
  // Warden 1: on the radio room floor beside the desk under the chart
  { log: 'frost_mast', landmark: 'mast_station', lx: 17.6, ly: 0.15, lz: -18.15, rot: 0 },
  // Warden 4: in the engine hall, next to the control desk
  { log: 'frost_works', landmark: 'lock_works', lx: 7.3, ly: 0.15, lz: 15.0, rot: Math.PI },
  // Warden 3: in front of the chart box below the lookout
  { log: 'frost_highcamp', landmark: 'high_camp', lx: -3.2, ly: 0, lz: -4.3, rot: 0 },
];

/** Vi Frost Spine must reach (its own Index) before the Ark can head downriver: the same rule as the basin. */
export const FROST_VI_GATE = 4_000_000;

/**
 * The way on from Frost Spine: all three of its logs and the Vi gate. The flight down to the Drowned City is
 * the arrival-flight work (sim/travel.ts).
 */
export function frostExitOpen(logs: readonly string[], frostVi: number): boolean {
  return foundIn(logs, 'frost') === FROST_LOGS.length && frostVi + 1e-9 >= FROST_VI_GATE;
}

/**
 * Where the Drowned City's log caches stand, in model space like LOG_SITES: the dc_*.py scripts set these spots
 * (Blender (x, y, z) is model (x, z, -y) here).
 */
export const DROWNED_LOG_SITES: typeof LOG_SITES = [
  // Warden 3: on the harbour office floor, beside the desk
  { log: 'drowned_ferry', landmark: 'ferry_terminal', lx: 66.4, ly: 0.15, lz: -42.4, rot: 0 },
  // the duty book's desk in the Gatehouse control room
  { log: 'drowned_locks', landmark: 'gatehouse', lx: -10.4, ly: 14.5, lz: 6.6, rot: Math.PI },
  // the Signal Tower's lamp room, by the north sill
  { log: 'drowned_signal', landmark: 'signal_tower', lx: -2.0, ly: 70.0, lz: -3.3, rot: 0 },
];

/** Vi the Drowned City must reach before the Ark can head on to the Glass Flats: the same rule again. */
export const DROWNED_VI_GATE = 4_000_000;

/**
 * The way on from the Drowned City: all three of its logs and the Vi gate. The Glass Flats are not built yet, so
 * there is nowhere to fly to for now.
 */
export function drownedExitOpen(logs: readonly string[], drownedVi: number): boolean {
  return foundIn(logs, 'drowned') === DROWNED_LOGS.length && drownedVi + 1e-9 >= DROWNED_VI_GATE;
}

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
