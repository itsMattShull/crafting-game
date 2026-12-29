/**
 * The zones of the world. A world is in one zone at a time (`WorldState.zone`); each zone has its own ground,
 * landmarks, resources, caches, base and Vitality Index. Travelling swaps the per-zone fields of the world
 * (`ZONE_KEYS` in sim/world.ts) and reloads the page, so everything that reads the ground sees one zone for its
 * whole life. Pure data: no imports, so any sim module can use it.
 */
export type ZoneId = 'basin' | 'frost' | 'drowned';
export const ZONE_IDS: readonly ZoneId[] = ['basin', 'frost', 'drowned'];

export interface ZoneDef {
  name: string;
  /** Vi at which the zone is fully restored (its own Vitality Index, counted from 0). */
  fullVi: number;
  /**
   * How many times higher the zone's Vi levels are than the recipe tables say (Matt, 2026-12-29): a later zone starts
   * with the machines of the ones before it, so it has to ask for more.
   */
  viScale: number;
  /** Where a player first stands: beside the Vault's bay 7, or at the foot of the Seed Ark's ramp. */
  spawn: { x: number; z: number; yawRad: number };
}

export const ZONES: Record<ZoneId, ZoneDef> = {
  basin: { name: 'Dust Basin', fullVi: 25_000_000, viScale: 1, spawn: { x: 1.9, z: 2.6, yawRad: Math.PI } },
  // the Ark sets down on the landing deck at (0, 0); the player steps out east, toward the crate and the Cold Stack
  frost: {
    name: 'Frost Spine',
    fullVi: 50_000_000,
    viScale: 2,
    spawn: { x: 5.5, z: 1.2, yawRad: -Math.PI / 2 },
  },
  // the Ark sets down on the ferry yard at (0, 0); the player steps out east toward the crate and the terminal
  drowned: {
    name: 'Drowned City',
    fullVi: 50_000_000,
    viScale: 2,
    spawn: { x: 5.5, z: 1.2, yawRad: -Math.PI / 2 },
  },
};

let active: ZoneId = 'basin';
/** The zone the ground functions (`heightAt` and friends) describe. */
export const activeZone = (): ZoneId => active;
/** The multiplier on recipe Vi levels in the zone the player is in. */
export const zoneViScale = (): number => ZONES[active].viScale;
/** Set by `applyCommand` and `stepWorld` from the world they are given, and by the game when it boots. */
export function setActiveZone(z: ZoneId): void {
  active = z;
}
export const zoneOf = (w: { zone?: ZoneId }): ZoneId => w.zone ?? 'basin';
export const isFrost = (): boolean => active === 'frost';
export const isBasin = (): boolean => active === 'basin';
export const isDrowned = (): boolean => active === 'drowned';
