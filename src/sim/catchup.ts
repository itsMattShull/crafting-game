/**
 * A zone keeps running while the player is in another (Matt, 2026-12-29). Only the zone the player is in is stepped
 * live, so `travel` notes when a zone was left and this replays the time since: `catchUp` on the way back in, and
 * `catchUpAway` for the zones still left behind (every ten minutes and on save, in catchup.worker.ts), so their Vi
 * stays current. That covers machines, drones, crops, animals, Vi, and the Frost Spine's surges and the Drowned City's
 * tides. Only played time counts, as the world's tick stands still while the game is paused or closed.
 */
import { stepPet } from './pet';
import { stepSkerry } from './skerry';
import { waterLevelOf } from './drowned-water';
import { zoneFullVi } from './vitality';
import { setActiveZone, zoneOf, type ZoneId } from './zone';
import {
  clockRate,
  DAY_SECONDS,
  SIM_DT,
  SLOW_TICKS,
  stepZone,
  worldVi,
  ZONE_KEYS,
  type WorldState,
  type ZoneState,
} from './world';

/** One replayed step is as long as the live game's gap between look-arounds. */
const STEP = SIM_DT * SLOW_TICKS;
/** Animals walk and drones land, so they take finer steps. */
const FINE = 5;
/** Where the player is while the zone is replayed: nowhere near it. */
const AWAY = { x: 1e6, y: 0, z: 1e6 };

/** `steps` of the zone `state` is in, from `hour` of the day. Returns the hour it got to. */
function replay(state: WorldState, steps: number, hour: number, withPet: boolean): number {
  setActiveZone(zoneOf(state));
  const dt = STEP / FINE;
  for (let i = 0; i < steps; i++) {
    stepZone(state, STEP, true, FINE);
    for (let j = 0; j < FINE; j++) {
      hour = (hour + (dt * 24 * clockRate(hour)) / DAY_SECONDS) % 24;
      // the Glimmer and the Skerry bring home finds on their own
      if (withPet) stepPet(state, { player: AWAY, time: hour }, dt);
      if (zoneOf(state) !== 'drowned') continue;
      const level = waterLevelOf(state, worldVi(state), zoneFullVi());
      stepSkerry(
        state,
        { player: AWAY, afloat: false, time: hour, tideClock: state.tideClock ?? 0, level },
        dt,
      );
    }
  }
  return hour;
}

/** Replay the time the current zone is owed. Returns how many seconds that was. */
export function catchUp(state: WorldState): number {
  const owed = state.catchUp;
  if (!owed) return 0;
  delete state.catchUp;
  replay(state, Math.round(owed.seconds / STEP), owed.hour, true);
  return owed.seconds;
}

/** Bring every zone the player is not in up to now. */
export function catchUpAway(state: WorldState): void {
  const here = zoneOf(state);
  for (const [id, zone] of Object.entries(state.away ?? {}) as [ZoneId, ZoneState][]) {
    const left = zone.leftAt;
    if (!left) continue;
    const seconds = (zone.catchUp?.seconds ?? 0) + (state.tick - left.tick) * SIM_DT;
    const steps = Math.floor(seconds / STEP);
    if (!steps) continue;
    // the world as it would be with the player standing in that zone
    const view = { ...state } as unknown as Record<string, unknown>;
    for (const k of ZONE_KEYS) delete view[k];
    const there = Object.assign(view, zone, { zone: id }) as unknown as WorldState;
    // there is one Glimmer: it is only run where its nest is
    const nest = there.machines.some((m) => m.id === state.pet?.home);
    const hour = replay(there, steps, zone.catchUp?.hour ?? left.hour, nest);
    for (const k of ZONE_KEYS) if (view[k] !== undefined) (zone as Record<string, unknown>)[k] = view[k];
    delete zone.catchUp;
    // what is left over, short of a whole step, counts next time
    zone.leftAt = { tick: state.tick - Math.round((seconds - steps * STEP) / SIM_DT), hour, vi: left.vi };
    state.nextId = there.nextId;
    if (nest) state.pet = there.pet;
  }
  setActiveZone(here);
}
