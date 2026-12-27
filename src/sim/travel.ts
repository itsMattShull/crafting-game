/**
 * The Seed Ark between zones (Matt, 2026-12-25; plan doc "Regrowth: travel to the icy zone"): where the Ark stands,
 * its 24-slot hold, the refit every departure after the first needs, the landing platform built in the Frost Spine,
 * and the warm walk-in cabin. Pure data and pure functions; the commands that change it live in world.ts.
 *
 * Positions are in the Ark's own frame (art/tools/lm_seed_ark.py, glTF axes: nose +x, up +y, ramp side +z), with the
 * origin on the deck under its centre. Both landing spots are unrotated, so Ark frame = world minus the spot.
 */
import type { Items } from './items';
import { slotsUsed } from './inventory';
import { LANDMARK_BY_ID } from './landmark-data';
import { heightAt, landmarkFloor } from './terrain';
import { zoneOf, type ZoneId } from './zone';

/** The hold's container key: `ark:` containers travel with the player (world.ts `travel`). */
export const ARK_HOLD = 'ark:hold';
export const ARK_HOLD_SLOTS = 24;
/** Backpack slots that must be free to fly to the Frost Spine, for the arrival crate and the ice. */
export const FROST_FREE_SLOTS = 8;
/** What every departure after the first costs (cold plan, approved by Matt 2026-12-25). Found in either zone. */
export const REFIT_COST: Items = { cell: 6, alloy: 4, circuit: 2 };
/** The landing platform the player builds in the Frost Spine before the Ark can fly home. */
export const PLATFORM_COST: Items = { alloy: 8, scrap: 12, clay: 8 };

export interface TravelState {
  /** departures made */
  flights: number;
  /** the zone the Ark stands in */
  ark: ZoneId;
  /** it has flown since it was last fitted out: a refit is needed before it can leave again */
  spent: boolean;
  /** refit parts handed over so far */
  refit: Items;
  /** the Frost Spine landing platform */
  platform: { delivered: Items; built: boolean };
  /** set while a flight is under way (the zone it left), so a closed tab resumes the flight */
  pending?: ZoneId;
}

export const freshTravel = (): TravelState => ({
  flights: 0,
  ark: 'basin',
  spent: false,
  refit: {},
  platform: { delivered: {}, built: false },
});

/** The parts of a world the travel rules read (WorldState satisfies it). */
export interface TravelWorld {
  seed: number;
  zone?: ZoneId;
  ark?: { built: boolean };
  travel?: TravelState;
}

export const travelOf = (w: TravelWorld): TravelState => w.travel ?? freshTravel();

/** Is the built Ark standing in the zone the player is in? */
export const arkHere = (w: TravelWorld): boolean => !!w.ark?.built && travelOf(w).ark === zoneOf(w);

/** How many of each material in `cost` are still to be delivered. */
export function missingOf(cost: Items, delivered: Items): Items {
  const out: Items = {};
  for (const [k, n] of Object.entries(cost)) {
    const left = n - (delivered[k] ?? 0);
    if (left > 0) out[k] = left;
  }
  return out;
}

export interface LaunchCheck {
  id: 'built' | 'here' | 'platform' | 'refit' | 'slots';
  ok: boolean;
  label: string;
}

/** Everything that has to hold before the Ark can leave for `to`, with what to do about each. */
export function launchChecks(
  w: TravelWorld & { items: Items; inventory: Record<string, number> },
  to: ZoneId,
  packSlots: number,
): LaunchCheck[] {
  const t = travelOf(w);
  const zone = zoneOf(w);
  const out: LaunchCheck[] = [
    { id: 'built', ok: !!w.ark?.built, label: 'The Seed Ark is built' },
    { id: 'here', ok: t.ark === zone && to !== zone, label: 'The Ark is here' },
  ];
  if (zone === 'frost')
    out.push({ id: 'platform', ok: t.platform.built, label: 'A landing platform is built' });
  if (t.flights > 0) out.push({ id: 'refit', ok: !t.spent, label: 'Refitted: fuel and lift gas topped up' });
  if (to === 'frost')
    out.push({
      id: 'slots',
      ok: packSlots - slotsUsed(w.items, w.inventory) >= FROST_FREE_SLOTS,
      label: `${FROST_FREE_SLOTS} free backpack slots`,
    });
  return out;
}
export const canLaunch = (w: Parameters<typeof launchChecks>[0], to: ZoneId, packSlots: number): boolean =>
  launchChecks(w, to, packSlots).every((c) => c.ok);

// ---- where the Ark stands -----------------------------------------------------------------------

/** Top of a landing deck above the ground it is built on (the launch platform, Warden 1's deck and yours). */
export const DECK_TOP = 0.6;
/** The player-built platform's centre in the Frost Spine (buildings plan: room west of the landing deck). */
export const FROST_PLATFORM = { x: -43, z: 7, radius: 9 };
/** The console post beside the platform site, where its materials are delivered. */
export const PLATFORM_CONSOLE = { x: -33, z: 7 };
/** Where the Ark stands on the Launch Platform, south of the deck's centre. */
export const LAUNCH_OFFSET_Z = 1.8;

export interface Spot {
  x: number;
  y: number;
  z: number;
}

/** The deck the Ark stands on in the current zone (the ground functions describe that zone). */
export function arkSpot(w: TravelWorld): Spot {
  // the Drowned City's ferry yard is its own landing deck
  if (zoneOf(w) === 'drowned') return { x: 0, z: 0, y: heightAt(0, 0, w.seed) + 0.02 };
  if (zoneOf(w) === 'frost') {
    const { x, z } = travelOf(w).platform.built ? FROST_PLATFORM : { x: 0, z: 0 };
    return { x, z, y: heightAt(x, z, w.seed) + 0.02 + DECK_TOP };
  }
  const lp = LANDMARK_BY_ID.launch_platform;
  // a little toward the ramp side of the deck, clear of the gantry tower's fuel hose
  return {
    x: lp.x,
    z: lp.z + LAUNCH_OFFSET_Z,
    y: landmarkFloor('launch_platform', w.seed) + 0.02 + DECK_TOP,
  };
}

// ---- the Ark's shape ----------------------------------------------------------------------------

export const CABIN = { x0: -2.2, x1: 2.35, z0: -1.25, z1: 1.25, floor: 1.75, ceil: 3.82 };
/** The ramp hinges at the sill and reaches the deck: 3.7 m long, 27.7 degrees. */
export const RAMP = { x0: -0.2, x1: 1.0, hingeZ: 1.72, endZ: 5.0, angle: Math.asin(1.72 / 3.7) };

/** A spot inside the cabin where the player arrives and wakes, and the way they face (toward the ramp). */
export const CABIN_STAND = { x: -0.5, z: -0.15, yaw: Math.atan2(-(0.4 + 0.5), -(3 + 0.15)) };
/** Where you aim to use things aboard, in the Ark frame. */
export const ARK_HOLD_AT: [number, number, number] = [-0.55, 2.45, -0.9];
export const ARK_CHART_AT: [number, number, number] = [2.15, 2.95, -0.12];
export const ARK_RAMP_AT: [number, number, number] = [0.4, 2.6, 1.55];

/**
 * Is (x, y, z) (a player body position: y at its middle) inside the landed Ark's cabin? The cabin is warm and has
 * air whatever the zone; the cold and survival steps treat it as the one indoor place the cold never reaches.
 */
export function inArkCabin(w: TravelWorld, x: number, y: number, z: number): boolean {
  if (!arkHere(w)) return false;
  const s = arkSpot(w);
  const lx = x - s.x;
  const lz = z - s.z;
  const feet = y - 0.9 - s.y;
  return (
    lx > CABIN.x0 &&
    lx < CABIN.x1 &&
    lz > -1.45 &&
    lz < 1.45 &&
    feet > CABIN.floor - 0.35 &&
    feet < CABIN.floor + 1.1
  );
}
