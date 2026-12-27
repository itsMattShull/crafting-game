/**
 * The opening to-do list (shown under the Vitality Index). Every step is read from the world state, so loading a
 * save shows exactly what is still left, and finished steps simply drop off the list.
 */
import { LANDMARK_BY_ID, type LandmarkId } from './landmark-data';
import { STARTER_CACHE } from './caches';
import type { Bag, WorldState } from './world';
import { COBALT_COST, SEA_GLASS_COST } from './recipes';
import { ICE_BY_ID, iceMelted } from './ice';
import { ARK_VI_GATE, DROWNED_VI_GATE, FROST_VI_GATE, LOG_COUNT, foundIn } from './lore';
import { GEAR } from '../data/gear';
import { formatVi } from './vitality';
import { reachableLandmarks } from './beacons';
import { zoneOf } from './zone';
import { ARRIVAL_CRATE_ID } from './frost-crate';
import { FROST_AREAS } from './frost-terrain';
import { DROWNED_AREAS } from './drowned-terrain';
import { craftUnlock } from './items';
import { arkState, canBuildArk, worldVi } from './world';
import { MACHINE_DATA } from './machine-defs';
import { powerState } from './energy';

const SEA_GLASS_FOR_CONDENSER = SEA_GLASS_COST.water_condenser;
const COBALT_FOR_DESTROYER = COBALT_COST.destroyer;

export interface Objective {
  id: string;
  text: string;
  done: (w: WorldState) => boolean;
  /** e.g. "3/8" */
  progress?: (w: WorldState) => string;
  /** a place to walk to: the HUD shows its distance and direction */
  goal?: { x: number; z: number; landmark: LandmarkId };
  /** a place that moves (a dropped bag): the HUD shows its distance and direction while it returns one */
  target?: (w: WorldState) => { x: number; z: number } | null;
  /** only listed once this is true (it must never turn false again, or the step would look finished) */
  when?: (w: WorldState) => boolean;
}

/** Resources to reclaim for the "collect" step. */
export const COLLECT_GOAL = 8;
/** Coming within this many metres of a landmark's centre counts as reaching it. */
export const VISIT_RADIUS = 40;

/** Some machine of this family (any level) stands in the world. */
const hasBuilt = (w: WorldState, family: string) =>
  w.machines.some((m) => MACHINE_DATA[m.type]?.family === family);

const lm = (id: LandmarkId) => ({ x: LANDMARK_BY_ID[id].x, z: LANDMARK_BY_ID[id].z, landmark: id });
/** Worn or carried, this piece or a better tier of it. */
const hasGear = (w: WorldState, id: string) =>
  [...w.player.gear, ...Object.keys(w.items).filter((k) => w.items[k] > 0)].some(
    (g) => !!g && GEAR[g]?.group === GEAR[id].group && GEAR[g].tier >= GEAR[id].tier,
  );

/** The newest dropped bag, if any. */
const newestBag = (w: WorldState) =>
  (w.bags ?? []).reduce<Bag | null>((a, b) => (!a || b.tick >= a.tick ? b : a), null);

export const OBJECTIVES: Objective[] = [
  {
    // death drops the pack where the player fell (opening-hour design); this step leads them back to it
    id: 'bag',
    text: 'Get your things back from your dropped bag',
    when: (w) => (w.bags ?? []).length > 0,
    done: (w) => (w.bags ?? []).length === 0,
    target: newestBag,
  },
  {
    id: 'locker',
    text: 'Open the supply locker outside the airlock (E)',
    done: (w) => w.collected.includes(1),
    goal: { x: STARTER_CACHE.x, z: STARTER_CACHE.z, landmark: 'vault' },
  },
  {
    id: 'reclaimer',
    text: 'Press Tab to open your backpack and craft a Reclaimer',
    done: (w) => w.tools.includes('reclaimer'),
  },
  {
    id: 'collect',
    text: 'Collect resources: hold left click with the Reclaimer',
    done: (w) => w.gathered.length >= COLLECT_GOAL,
    progress: (w) => `${Math.min(COLLECT_GOAL, w.gathered.length)}/${COLLECT_GOAL}`,
  },
  {
    id: 'breather',
    text: 'Press Tab and craft a Breather to stay out longer',
    done: (w) => hasGear(w, 'breather'),
  },
  {
    // the build menu was easy to miss, so the next steps name its key (Matt, 2026-12-24)
    id: 'workbench',
    text: 'Press Q to open the build menu and place a Workbench',
    done: (w) => hasBuilt(w, 'workbench'),
  },
  {
    // the Solar Panel and the Extractor each need a Circuit Board, which only the Workbench makes
    id: 'solar',
    text: 'Make a Circuit Board at the Workbench (E), then build a Solar Panel (Q) for power',
    done: (w) => powerState(w.machines).budget > 0,
  },
  {
    id: 'extractor',
    text: 'Build your first Extractor (Q): it digs up resources for you',
    done: (w) => hasBuilt(w, 'extractor'),
  },
  {
    // the first gear upgrade, once the basin's Vi unlocks it (or the Lantern's Warden cache gives one early)
    id: 'pack',
    text: 'Make a Pack Mk1 at a Workbench for 4 more slots',
    when: (w) => worldVi(w) >= craftUnlock('pack_mk1'),
    done: (w) => hasGear(w, 'pack_mk1'),
  },
  {
    id: 'lantern',
    text: 'Reach the Lantern, the lighthouse out in the basin',
    done: (w) => (w.visited ?? []).includes('lantern'),
    goal: lm('lantern'),
  },
  {
    // the Water Condenser needs Sea Glass, which lies only around the Lantern (Matt, 2026-12-23)
    id: 'sea_glass',
    text: 'Gather Sea Glass around the Lantern and build a Water Condenser',
    done: (w) => w.machines.some((m) => m.type === 'water_condenser'),
    progress: (w) =>
      `${Math.min(SEA_GLASS_FOR_CONDENSER, w.items.sea_glass ?? 0)}/${SEA_GLASS_FOR_CONDENSER}`,
    goal: lm('lantern'),
  },
  {
    id: 'pumphouse',
    text: 'Explore the Pumphouse behind the ridge',
    done: (w) => (w.visited ?? []).includes('pumphouse'),
    goal: lm('pumphouse'),
  },
  {
    // the Destroyer needs Cobalt Ore, which lies only around the Pumphouse (Matt, 2026-12-23)
    id: 'cobalt',
    text: 'Gather Cobalt Ore around the Pumphouse and build a Destroyer',
    done: (w) => w.machines.some((m) => m.type === 'destroyer'),
    progress: (w) => `${Math.min(COBALT_FOR_DESTROYER, w.items.cobalt ?? 0)}/${COBALT_FOR_DESTROYER}`,
    goal: lm('pumphouse'),
  },
  {
    // leaving the basin (Matt, 2026-12-23): three logs plus the Vi gate unlock the Seed Ark
    id: 'logs',
    text: 'Find the three Warden logs left in the basin',
    when: (w) => (w.visited ?? []).includes('pumphouse') || foundIn(w.logs ?? [], 'basin') > 0,
    done: (w) => foundIn(w.logs ?? [], 'basin') >= LOG_COUNT,
    progress: (w) => `${foundIn(w.logs ?? [], 'basin')}/${LOG_COUNT}`,
  },
  {
    id: 'annex',
    text: 'Open the Vault Annex with the Warden Key',
    when: (w) => (w.keys ?? []).includes('warden_key'),
    done: (w) => !!w.annexOpen,
  },
  {
    id: 'vi_gate',
    text: `Restore the basin to ${formatVi(ARK_VI_GATE)}`,
    when: (w) => (w.visited ?? []).includes('pumphouse') || (w.logs ?? []).length > 0,
    done: (w) => worldVi(w) >= ARK_VI_GATE,
    progress: (w) => `${Math.min(100, Math.floor((worldVi(w) / ARK_VI_GATE) * 100))}%`,
  },
  {
    id: 'ark',
    text: 'Build the Seed Ark at the Launch Platform',
    when: (w) => canBuildArk(w) || !!w.ark?.built,
    done: (w) => arkState(w).built,
    goal: lm('launch_platform'),
  },
];

/** What the to-do list adds while a place is still under the ice (sim/ice.ts). */
function iceNote(id: string, w: WorldState): string {
  const ice = ICE_BY_ID.get(id);
  return ice && !iceMelted(ice, worldVi(w)) ? `iced until ${formatVi(ice.vi)}` : '';
}

/** Frost Spine's to-do steps (the cold and buildings work add theirs here). The dropped-bag step is shared. */
export const FROST_OBJECTIVES: Objective[] = [
  {
    // the cold starts as soon as the ramp opens: the crate and the first stove come first
    id: 'crate',
    text: 'Open the heater crate by the landing deck (E)',
    done: (w) => w.collected.includes(ARRIVAL_CRATE_ID),
    target: () => FROST_AREAS.crate,
  },
  {
    id: 'stove',
    text: 'Build the Ember Stove (Q, Terraforming) and warm yourself by it',
    done: (w) => hasBuilt(w, 'ember_stove') || hasBuilt(w, 'radiant_heater'),
  },
  {
    id: 'frost_power',
    text: 'Set up power and a Radiant Heater to push further out',
    when: (w) => w.collected.includes(ARRIVAL_CRATE_ID),
    done: (w) => hasBuilt(w, 'radiant_heater') || hasBuilt(w, 'thermal_tower') || hasBuilt(w, 'thaw_engine'),
  },
  {
    id: 'frost_mast_log',
    text: "Find Warden 1's log in the Mast Station hut",
    when: (w) => w.collected.includes(ARRIVAL_CRATE_ID),
    done: (w) => (w.logs ?? []).includes('frost_mast'),
    target: () => ({ x: LANDMARK_BY_ID.mast_station.x + 19, z: LANDMARK_BY_ID.mast_station.z - 15 }),
  },
  {
    id: 'frost_works',
    text: 'Follow the shore east to the Lock and Engine Works and find the log inside',
    when: (w) => (w.logs ?? []).includes('frost_mast'),
    done: (w) => (w.logs ?? []).includes('frost_works'),
    goal: lm('lock_works'),
    progress: (w) => iceNote('lock_works', w),
  },
  {
    id: 'frost_grapple',
    text: 'Make the Grapple at a Workbench',
    when: (w) => (w.logs ?? []).includes('frost_works'),
    done: (w) => w.tools.includes('grapple') || (w.logs ?? []).includes('frost_highcamp'),
  },
  {
    id: 'frost_highcamp',
    text: 'Climb the glacier to High Camp and find the last log',
    when: (w) => w.tools.includes('grapple') || (w.logs ?? []).includes('frost_highcamp'),
    done: (w) => (w.logs ?? []).includes('frost_highcamp'),
    goal: lm('high_camp'),
    progress: (w) => iceNote('high_camp', w),
  },
  {
    id: 'frost_restore',
    text: `Restore Frost Spine to ${formatVi(FROST_VI_GATE)} so the way downriver opens`,
    when: (w) => foundIn(w.logs ?? [], 'frost') >= LOG_COUNT,
    done: (w) => worldVi(w) >= FROST_VI_GATE,
    progress: (w) => `${formatVi(worldVi(w))}/${formatVi(FROST_VI_GATE)}`,
  },
];
/** The Drowned City's to-do steps (the water and the lore work add theirs here). */
export const DROWNED_OBJECTIVES: Objective[] = [
  {
    id: 'drowned_crate',
    text: 'Open the supply crate under its lamp (E)',
    done: (w) => w.collected.includes(ARRIVAL_CRATE_ID),
    target: () => DROWNED_AREAS.crate,
  },
  {
    id: 'drowned_ferry_log',
    text: "Find the ferry log in the Terminal's harbour office",
    when: (w) => w.collected.includes(ARRIVAL_CRATE_ID),
    done: (w) => (w.logs ?? []).includes('drowned_ferry'),
    goal: lm('ferry_terminal'),
  },
  {
    id: 'drowned_raft',
    text: 'Put a Raft on the water (B, Water), step on and press E to steer it',
    done: (w) => w.lastBoat !== undefined || !!w.boats?.length,
  },
  {
    id: 'drowned_pump',
    text: 'Build a Drain Pump at the water’s edge to start draining the city',
    when: (w) => w.lastBoat !== undefined || !!w.boats?.length || worldVi(w) > 0,
    done: (w) => w.machines.some((m) => m.type.startsWith('drain_pump')),
  },
  {
    id: 'drowned_locks_log',
    text: 'Follow the river west to the Gatehouse at the Locks and read the duty book',
    when: (w) => (w.logs ?? []).includes('drowned_ferry'),
    done: (w) => (w.logs ?? []).includes('drowned_locks'),
    goal: lm('gatehouse'),
  },
  {
    id: 'drowned_tank',
    text: 'Make the Dive Tank at a Workbench',
    when: (w) => (w.logs ?? []).includes('drowned_locks'),
    done: (w) => hasGear(w, 'dive_tank') || (w.logs ?? []).includes('drowned_signal'),
  },
  {
    id: 'drowned_signal_log',
    text: 'Dive into the Signal Tower and climb to the lamp room',
    when: (w) => (w.logs ?? []).includes('drowned_locks'),
    done: (w) => (w.logs ?? []).includes('drowned_signal'),
    goal: lm('signal_tower'),
  },
  {
    id: 'drowned_restore',
    text: `Restore the city to ${formatVi(DROWNED_VI_GATE)} so the way to the Glass Flats opens`,
    when: (w) => foundIn(w.logs ?? [], 'drowned') >= LOG_COUNT,
    done: (w) => worldVi(w) >= DROWNED_VI_GATE,
    progress: (w) => `${formatVi(worldVi(w))}/${formatVi(DROWNED_VI_GATE)}`,
  },
];
const stepsFor = (w: WorldState): Objective[] => {
  const zone = zoneOf(w);
  if (zone === 'basin') return OBJECTIVES;
  return [
    ...OBJECTIVES.filter((o) => o.id === 'bag'),
    ...(zone === 'frost' ? FROST_OBJECTIVES : DROWNED_OBJECTIVES),
  ];
};

export const openObjectives = (w: WorldState): Objective[] =>
  stepsFor(w).filter((o) => !o.done(w) && (!o.when || o.when(w)));

/** Landmarks the player is close enough to count as reached and has not been credited with yet. */
export function reachedLandmarks(w: WorldState, x: number, z: number): LandmarkId[] {
  // every landmark counts, not only the to-do goals: the Compass marks the places the player has been
  const out: LandmarkId[] = [];
  for (const l of reachableLandmarks()) {
    if ((w.visited ?? []).includes(l.id)) continue;
    const [mx, mz] = l.mark ?? [l.x, l.z];
    if (Math.hypot(x - mx, z - mz) < VISIT_RADIUS) out.push(l.id);
  }
  return out;
}
