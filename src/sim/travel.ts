/**
 * The Seed Ark between zones (Matt, 2026-12-25; plan doc "Regrowth: travel to the icy zone"): where the Ark stands,
 * its 24-slot hold, the refit every departure after the first needs, the landing platforms built in the Frost Spine
 * and the Drowned City, and the warm walk-in cabin. Pure data and pure functions; the commands that change it live in world.ts.
 *
 * Positions are in the Ark's own frame (art/tools/lm_seed_ark.py, glTF axes: nose +x, up +y, ramp side +z), with the
 * origin on the deck under its centre. Every landing spot is unrotated, so Ark frame = world minus the spot.
 */
import type { Items } from './items';
import { slotsUsed } from './inventory';
import { LANDMARK_BY_ID } from './landmark-data';
import { heightAt, landmarkFloor } from './terrain';
import { frostExitOpen } from './lore';
import { viTotal, type Factors } from './vitality';
import { zoneOf, type ZoneId } from './zone';

/** The hold's container key: `ark:` containers travel with the player (world.ts `travel`). */
export const ARK_HOLD = 'ark:hold';
export const ARK_HOLD_SLOTS = 24;
/** Backpack slots that must be free to fly to the Frost Spine, for the arrival crate and the ice. */
export const FROST_FREE_SLOTS = 8;
/** Backpack slots that must be free the first time you fly to the Drowned City, for what its arrival crate holds. */
export const DROWNED_FREE_SLOTS = 9;
/** What every departure after the first costs (cold plan, approved by Matt 2026-12-25). Found in either zone. */
export const REFIT_COST: Items = { cell: 6, alloy: 4, circuit: 2 };
/** The landing platform the player builds in the Frost Spine or the Drowned City before the Ark can leave it. */
export const PLATFORM_COST: Items = { alloy: 8, scrap: 12, clay: 8 };

export interface PlatformState {
  delivered: Items;
  built: boolean;
}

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
  platform: PlatformState;
  /** the Drowned City landing platform (missing until something is delivered; older saves lack it) */
  drownedPlatform?: PlatformState;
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
  logs?: string[];
  factors?: Factors;
  away?: Partial<Record<ZoneId, { factors?: Factors }>>;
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

/** Has the player ever been to the Drowned City (or is there, or the Ark is)? */
export const drownedVisited = (w: TravelWorld): boolean =>
  zoneOf(w) === 'drowned' || !!w.away?.drowned || travelOf(w).ark === 'drowned';

/**
 * The course to the Drowned City opens on Frost Spine's exit rule (its three logs and its Vi gate, counted from that
 * zone's own Index wherever you are), and stays open once you have been there.
 */
export function drownedOpen(w: TravelWorld): boolean {
  if (drownedVisited(w)) return true;
  const factors = zoneOf(w) === 'frost' ? w.factors : w.away?.frost?.factors;
  return frostExitOpen(w.logs ?? [], factors ? viTotal(factors) : 0);
}

/** The zones the Ark's chart can set a course for from here. */
export function openCourses(w: TravelWorld): ZoneId[] {
  const open: ZoneId[] = ['basin', 'frost'];
  if (drownedOpen(w)) open.push('drowned');
  return open.filter((z) => z !== zoneOf(w));
}

export interface LaunchCheck {
  id: 'built' | 'here' | 'open' | 'platform' | 'refit' | 'slots';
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
  if (to === 'drowned') {
    const ok = drownedOpen(w);
    const label = ok ? 'The way downriver is open' : 'Restore Frost Spine and find its logs to open the way';
    out.push({ id: 'open', ok, label });
  }
  if (PLATFORM_SITES[zone])
    out.push({ id: 'platform', ok: platformOf(t, zone).built, label: 'A landing platform is built' });
  if (t.flights > 0) out.push({ id: 'refit', ok: !t.spent, label: 'Refitted: fuel and lift gas topped up' });
  if (to === 'frost')
    out.push({
      id: 'slots',
      ok: packSlots - slotsUsed(w.items, w.inventory) >= FROST_FREE_SLOTS,
      label: `${FROST_FREE_SLOTS} free backpack slots`,
    });
  if (to === 'drowned' && !drownedVisited(w))
    out.push({
      id: 'slots',
      ok: packSlots - slotsUsed(w.items, w.inventory) >= DROWNED_FREE_SLOTS,
      label: `${DROWNED_FREE_SLOTS} free backpack slots`,
    });
  return out;
}
export const canLaunch = (w: Parameters<typeof launchChecks>[0], to: ZoneId, packSlots: number): boolean =>
  launchChecks(w, to, packSlots).every((c) => c.ok);

// ---- what to bring ------------------------------------------------------------------------------

export interface BringRow {
  id: string;
  need: number;
  /** how many of them the pack and the hold already have to spare, up to `need` */
  have: number;
}

/**
 * The chart's "Recommended Resources" for a place where the Ark needs a platform: what that platform still takes
 * (empty once built) and the refit for the flight back. Null anywhere else. Each material is counted once: the
 * refit for this departure is set aside first, then the platform, and the flight back gets what is left.
 */
export function recommendedFor(
  w: TravelWorld & { items: Items; containers: Record<string, Items> },
  to: ZoneId,
): { platform: BringRow[]; back: BringRow[] } | null {
  const site = PLATFORM_SITES[to];
  if (!site) return null;
  const t = travelOf(w);
  const stock: Items = { ...w.containers[ARK_HOLD] };
  for (const [k, n] of Object.entries(w.items)) stock[k] = (stock[k] ?? 0) + n;
  const setAside = (cost: Items): BringRow[] =>
    Object.entries(cost).map(([id, need]) => {
      const have = Math.min(need, stock[id] ?? 0);
      stock[id] = (stock[id] ?? 0) - have;
      return { id, need, have };
    });
  if (t.flights > 0 && t.spent) setAside(missingOf(REFIT_COST, t.refit));
  return {
    platform: setAside(missingOf(site.cost, platformOf(t, to).delivered)),
    back: setAside(REFIT_COST),
  };
}

// ---- where the Ark stands -----------------------------------------------------------------------

/** Top of a landing deck above the ground it is built on (the launch platform, Warden 1's deck and yours). */
export const DECK_TOP = 0.6;
/** The player-built platform's centre in the Frost Spine (buildings plan: room west of the landing deck). */
export const FROST_PLATFORM = { x: -43, z: 7, radius: 9 };
/** The console post beside the platform site, where its materials are delivered. */
export const PLATFORM_CONSOLE = { x: -33, z: 7 };
/** The same in the Drowned City: on the ferry yard, south of the flat build ground (map plan). */
export const DROWNED_PLATFORM = { x: -64, z: 28, radius: 9 };
export const DROWNED_CONSOLE = { x: -52.5, z: 28 };

export interface PlatformSite {
  x: number;
  z: number;
  radius: number;
  console: { x: number; z: number };
  cost: Items;
}
/** The zones where the Ark needs a platform built before it can leave (the Dust Basin has its Launch Platform). */
export const PLATFORM_SITES: Partial<Record<ZoneId, PlatformSite>> = {
  frost: { ...FROST_PLATFORM, console: PLATFORM_CONSOLE, cost: PLATFORM_COST },
  drowned: { ...DROWNED_PLATFORM, console: DROWNED_CONSOLE, cost: PLATFORM_COST },
};

const NO_PLATFORM: PlatformState = { delivered: {}, built: false };
/** A zone's platform as it stands (read only: a site nothing was delivered to yet may have no record). */
export const platformOf = (t: TravelState, zone: ZoneId): PlatformState =>
  (zone === 'frost' ? t.platform : zone === 'drowned' ? t.drownedPlatform : undefined) ?? NO_PLATFORM;
/** The same record to write deliveries into, made on first use. Null where no platform is needed. */
export function platformRecord(t: TravelState, zone: ZoneId): PlatformState | null {
  if (zone === 'frost') return t.platform;
  if (zone === 'drowned') return (t.drownedPlatform ??= { delivered: {}, built: false });
  return null;
}
/** Where the Ark stands on the Launch Platform, south of the deck's centre. */
export const LAUNCH_OFFSET_Z = 1.8;

export interface Spot {
  x: number;
  y: number;
  z: number;
}

/** The deck the Ark stands on in the current zone (the ground functions describe that zone). */
export function arkSpot(w: TravelWorld): Spot {
  const zone = zoneOf(w);
  const site = PLATFORM_SITES[zone];
  if (site) {
    const built = platformOf(travelOf(w), zone).built;
    const { x, z } = built ? site : { x: 0, z: 0 };
    // Frost Spine's old landing deck is as tall as a platform; the Drowned City's first landing is on the bare yard
    const deck = built || zone === 'frost' ? DECK_TOP : 0;
    return { x, z, y: heightAt(x, z, w.seed) + 0.02 + deck };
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
