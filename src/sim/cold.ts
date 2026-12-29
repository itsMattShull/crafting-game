/**
 * Frost Spine's cold (Matt, 2026-12-25). There is no separate warmth meter: the hazard meter that shows dust in the
 * Basin shows cold here. It fills everywhere, including inside your own buildings, and only heat sources stop it:
 * the heaters you build (each warms just a radius round itself, never a whole building) and the Ark's cabin.
 * Every 29 minutes the old cold engines pulse (a Deep Cold surge) until the zone is fully
 * restored. Night makes it colder too; the two do not stack.
 * Pure data and maths: no DOM, no three.js.
 */
import { MACHINE_DATA } from './machine-defs';
import type { Machine } from './machines';

/** Hazard points per second with nothing to keep the cold off: 3 minutes outside, 6 in an unheated building. */
export const COLD_OUTDOORS = 100 / 180;
export const COLD_INDOORS = 100 / 360;
export const COLD_NIGHT = 1.5;
/** A Deep Cold surge: full meter in 45 s outside, 90 s in an unheated building (Matt, 2026-12-28: twice as harsh). */
export const COLD_SURGE = 4;
/** In reach of a heat source the meter stops filling and empties in 10 seconds. */
export const COLD_CLEAR = 100 / 10;

export const SURGE_EVERY = 29 * 60;
export const SURGE_WARNING = 60;
export const SURGE_SECONDS = 90;

/** Warnings while the meter climbs (frost creeps in, teeth chatter). */
export const COLD_WARN = [60, 85] as const;

/** Heater level by level: how far each one warms round itself, in metres. */
export const HEATER_RADIUS: Record<string, number> = {
  ember_stove: 6,
  radiant_heater: 12,
  thermal_tower: 25,
  thaw_engine: 50,
};
export const heaterRadius = (type: string): number => HEATER_RADIUS[type] ?? 0;
export const isHeater = (type: string): boolean => type in HEATER_RADIUS;

/** Machines that stop with a "Frozen" tag unless a heater reaches them: crops and everything that handles water. */
export const FREEZABLE: ReadonlySet<string> = new Set([
  'grow_cell',
  'grow_cell_mk2',
  'farm_plot',
  'water_condenser',
  'well_pump',
  'algae_tower',
  'melt_tower',
]);
export const canFreeze = (type: string): boolean => FREEZABLE.has(MACHINE_DATA[type]?.family);

/** The working heater whose warmth reaches (x, y, z), if any. y is a feet or floor height. */
export function heaterAt(machines: readonly Machine[], x: number, y: number, z: number): Machine | null {
  for (const m of machines) {
    const r = heaterRadius(m.type);
    if (!r || !m.working) continue;
    // a heater far down a cliff does not warm the ledge above it
    if (Math.hypot(m.x - x, m.z - z) < r && Math.abs(m.y - y) < Math.max(4, r * 0.5)) return m;
  }
  return null;
}
/** Is (x, y, z) warmed by a heater? The Ark's cabin is separate (sim/travel.ts). */
export const isHeated = (world: { machines: readonly Machine[] }, x: number, y: number, z: number): boolean =>
  heaterAt(world.machines, x, y, z) !== null;

/** Outside the Frost Spine there is no snow to melt: a Melt Tower built there stands idle and draws no power. */
export function idleMeltTowers(machines: Machine[]): void {
  for (const m of machines) if (MACHINE_DATA[m.type]?.family === 'melt_tower') m.off = true;
}

/** Freeze or thaw the crop and water machines. Run after the power budget has set which machines are working. */
export function applyFrost(machines: Machine[]): void {
  // run every sim step: look through the heaters only, not every machine for every machine
  const heaters = machines.filter((m) => isHeater(m.type));
  for (const m of machines) {
    if (!canFreeze(m.type)) continue;
    const frozen = !heaterAt(heaters, m.x, m.y, m.z);
    if (frozen) {
      m.frozen = true;
      m.working = false;
    } else delete m.frozen;
  }
}

export type SurgePhase = 'calm' | 'warning' | 'surge';
export interface Surge {
  phase: SurgePhase;
  /** seconds until the surge starts (warning) or ends (surge); 0 when calm */
  left: number;
  /** surges that have started so far */
  count: number;
}
/** Where the engines' pulse cycle stands, `t` seconds after landing. No surge comes in the first 29 minutes. */
export function surgeAt(t: number): Surge {
  const count = Math.floor(t / SURGE_EVERY);
  const into = t - count * SURGE_EVERY;
  if (count > 0 && into < SURGE_SECONDS) return { phase: 'surge', left: SURGE_SECONDS - into, count };
  const until = SURGE_EVERY - into;
  if (until <= SURGE_WARNING) return { phase: 'warning', left: until, count };
  return { phase: 'calm', left: 0, count };
}

/** The surge as the player feels it: once the zone is fully restored the engines go quiet and none come. */
export function zoneSurge(t: number, vi: number, fullVi: number): Surge {
  const s = surgeAt(t);
  return vi >= fullVi ? { phase: 'calm', left: 0, count: s.count } : s;
}

/** How long the surge's snow storm takes to close in (the end of the warning) and to blow itself out after. */
export const STORM_IN = 12;
export const STORM_OUT = 8;

/** How thick the surge's snow storm is, 0..1: what the player sees. None once the zone is fully restored. */
export function zoneStorm(t: number, vi: number, fullVi: number): number {
  const s = zoneSurge(t, vi, fullVi);
  if (vi >= fullVi) return 0;
  if (s.phase === 'surge') return 1;
  if (s.phase === 'warning') return Math.max(0, 1 - s.left / STORM_IN);
  const after = t - s.count * SURGE_EVERY - SURGE_SECONDS;
  return s.count > 0 ? Math.max(0, 1 - after / STORM_OUT) : 0;
}

/** Night for the cold is the same stretch the clock hurries through: sun well below the horizon. */
export const isNight = (hour: number): boolean => hour >= 18.5 || hour < 5.5;

export interface ColdSpot {
  /** under a roof of your own (or a building of the old coast) */
  indoors: boolean;
  /** in reach of a heater, or in the Ark's cabin */
  warm: boolean;
  night: boolean;
  surge: boolean;
}
/** How fast the hazard meter changes here, in points per second, before any Thermal Lining. */
export function coldRate(s: ColdSpot): number {
  if (s.warm) return -COLD_CLEAR;
  const base = s.indoors ? COLD_INDOORS : COLD_OUTDOORS;
  return base * Math.max(1, s.night ? COLD_NIGHT : 1, s.surge ? COLD_SURGE : 1);
}
