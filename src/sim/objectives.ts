/**
 * The opening to-do list (shown under the Vitality Index). Every step is read from the world state, so loading a
 * save shows exactly what is still left, and finished steps simply drop off the list.
 */
import { LANDMARK_BY_ID, type LandmarkId } from './landmark-data';
import { STARTER_CACHE } from './caches';
import type { WorldState } from './world';

export interface Objective {
  id: string;
  text: string;
  done: (w: WorldState) => boolean;
  /** e.g. "3/8" */
  progress?: (w: WorldState) => string;
  /** a place to walk to: the HUD shows its distance and direction */
  goal?: { x: number; z: number; landmark: LandmarkId };
}

/** Resources to reclaim for the "collect" step. */
export const COLLECT_GOAL = 8;
/** Coming within this many metres of a landmark's centre counts as reaching it. */
export const VISIT_RADIUS = 40;

const lm = (id: LandmarkId) => ({ x: LANDMARK_BY_ID[id].x, z: LANDMARK_BY_ID[id].z, landmark: id });
const hasGear = (w: WorldState, id: string) => w.player.gear.includes(id) || (w.items[id] ?? 0) > 0;

export const OBJECTIVES: Objective[] = [
  {
    id: 'locker',
    text: 'Open the supply locker outside the airlock (E)',
    done: (w) => w.collected.includes(1),
    goal: { x: STARTER_CACHE.x, z: STARTER_CACHE.z, landmark: 'vault' },
  },
  {
    id: 'reclaimer',
    text: 'Craft a Reclaimer in your backpack (Tab)',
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
    text: 'Craft a Breather in your backpack to stay out longer',
    done: (w) => hasGear(w, 'breather'),
  },
  {
    id: 'lantern',
    text: 'Reach the Lantern, the lighthouse out in the basin',
    done: (w) => (w.visited ?? []).includes('lantern'),
    goal: lm('lantern'),
  },
  {
    id: 'pumphouse',
    text: 'Explore the Pumphouse behind the ridge',
    done: (w) => (w.visited ?? []).includes('pumphouse'),
    goal: lm('pumphouse'),
  },
];

export const openObjectives = (w: WorldState): Objective[] => OBJECTIVES.filter((o) => !o.done(w));

/** Landmarks the player is close enough to count as reached and has not been credited with yet. */
export function reachedLandmarks(w: WorldState, x: number, z: number): LandmarkId[] {
  const out: LandmarkId[] = [];
  for (const o of OBJECTIVES) {
    if (!o.goal || o.goal.landmark === 'vault') continue;
    if ((w.visited ?? []).includes(o.goal.landmark)) continue;
    if (Math.hypot(x - o.goal.x, z - o.goal.z) < VISIT_RADIUS) out.push(o.goal.landmark);
  }
  return out;
}
