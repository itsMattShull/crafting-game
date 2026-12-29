/**
 * The Drowned City's one flat water surface (the map plan and the water, boats and gear plan). Its height is the
 * drain level, which restoring the zone lowers for good in three steps, plus the tide: every 29 minutes a surge
 * lifts it 2.5 m for 8 minutes. Heights are world Y, with high tide at the start at 0. Pure functions; the world
 * keeps only `tideClock` (seconds in the zone) and `drain` (metres lowered so far, easing toward its step).
 */

import { ZONES } from './zone';

/** Length of the whole tide cycle, and of its parts, in the order they happen. The player lands at low water. */
export const TIDE_PERIOD = 29 * 60;
export const TIDE_LOW_SECONDS = 17 * 60;
export const TIDE_RISE_SECONDS = 2 * 60;
export const TIDE_HIGH_SECONDS = 8 * 60;
export const TIDE_FALL_SECONDS = 2 * 60;
/** Metres between low and high water. */
export const TIDE_RANGE = 2.5;

/** Restoration lowers high water for good: the Vi that opens each step and the level it drops to. */
export const DRAIN_STEPS: readonly { vi: number; level: number; opens: string }[] = [
  { vi: 500_000, level: -5, opens: 'Lowmarket streets and ground floors' },
  { vi: 2_400_000, level: -11, opens: 'Downtown streets and the Signal Tower door' },
  { vi: 8_000_000, level: -17, opens: 'Central Station platforms and the Exchange vault' },
];
/** The main canal's bed: it keeps water, and so boats, after every step. */
export const CANAL_BED_Y = -21;
/** How fast the water drops when a step is reached (metres a second): a step takes about a minute and a half. */
export const DRAIN_RATE = 6 / 90;

export type TidePhase = 'low' | 'rising' | 'high' | 'falling';

/** Where in the cycle `clock` is, and how long until the next part begins. */
export function tidePhase(clock: number): { phase: TidePhase; left: number; cycle: number } {
  const c = ((clock % TIDE_PERIOD) + TIDE_PERIOD) % TIDE_PERIOD;
  const cycle = Math.floor(clock / TIDE_PERIOD);
  if (c < TIDE_LOW_SECONDS) return { phase: 'low', left: TIDE_LOW_SECONDS - c, cycle };
  const r = TIDE_LOW_SECONDS + TIDE_RISE_SECONDS;
  if (c < r) return { phase: 'rising', left: r - c, cycle };
  const h = r + TIDE_HIGH_SECONDS;
  if (c < h) return { phase: 'high', left: h - c, cycle };
  return { phase: 'falling', left: TIDE_PERIOD - c, cycle };
}

const ease = (t: number) => t * t * (3 - 2 * t);

/** 0 at low water, 1 at high water. */
export function tideHeight01(clock: number): number {
  const { phase, left } = tidePhase(clock);
  if (phase === 'low') return 0;
  if (phase === 'high') return 1;
  if (phase === 'rising') return ease(1 - left / TIDE_RISE_SECONDS);
  return ease(left / TIDE_FALL_SECONDS);
}

/** High-water level that restoration `vi` has earned (0 before the first step). */
export function drainTarget(vi: number): number {
  let level = 0;
  for (const s of DRAIN_STEPS) if (vi + 1e-9 >= s.vi) level = s.level;
  return level;
}
/** Steps reached at restoration `vi` (0..3). */
export const drainStep = (vi: number): number => DRAIN_STEPS.filter((s) => vi + 1e-9 >= s.vi).length;

/**
 * The water's height for a tide clock and a restoration level. Once the zone is fully restored (`fullVi`) its surges
 * stop and the water stays low (Matt, 2026-12-26: every zone's surge stops when that zone is restored).
 */
export function waterLevelAt(
  clock: number,
  vi: number,
  fullVi = ZONES.drowned.fullVi,
  high = drainTarget(vi),
): number {
  const tide = vi >= fullVi ? 0 : tideHeight01(clock);
  return high - TIDE_RANGE * (1 - tide);
}

export interface TideState {
  /** seconds spent in the Drowned City since first landing */
  tideClock?: number;
  /** high-water level now (0, then down toward the drain step) */
  drain?: number;
}

/** One sim step: the tide runs and the water eases toward the step restoration has reached. */
export function stepTide(w: TideState, vi: number, dt: number): void {
  w.tideClock = (w.tideClock ?? 0) + dt;
  const target = drainTarget(vi);
  const at = w.drain ?? target;
  // it comes back up just as slowly if a step is lost (levels raised under an older save)
  const step = DRAIN_RATE * dt;
  w.drain = at > target ? Math.max(target, at - step) : Math.min(target, at + step);
}

/** The water's height in a world right now. */
export const waterLevelOf = (w: TideState, vi: number, fullVi?: number): number =>
  waterLevelAt(w.tideClock ?? 0, vi, fullVi, w.drain ?? drainTarget(vi));
