/** Player survival meters: air, health, water and hazard exposure. Pure simulation, no DOM or three.js. */
import { BASE_INVENTORY_SLOTS, GEAR, GEAR_SLOTS, type GearDef } from '../data/gear';
import { DIVE_AIR } from './foul-water';

export interface Vitals {
  /** 0..100. Runs down outside, refills in sealed habitats. */
  air: number;
  /** 0..100. Hunger: drains slowly all the time (slower than water), faster at a limit. Food restores it. */
  health: number;
  /** 0..100. Runs down slowly everywhere; restored by drinking and eating. */
  water: number;
  /** 0..100 exposure to spores, dust and radiation. Builds outside, bleeds off indoors. */
  hazard: number;
}

export interface PlayerState {
  vitals: Vitals;
  /** Equipped passive gear, one id (or null) per slot. */
  gear: (string | null)[];
  /** Set when health hit zero; the game respawns the player and clears it. */
  dead: boolean;
  /** Seconds of Well Fed left from a honey food: health drains half as fast (missing in older saves: none). */
  wellFed?: number;
}

export interface SurvivalContext {
  /** Inside a sealed structure. */
  indoors: boolean;
  /** Outside but inside a working Breather's radius: air refills, everything else is as outside. */
  oxygen?: boolean;
  /** World restoration 0..1: a healed world is less hazardous. */
  terraform: number;
  /**
   * Frost Spine: the hazard meter shows cold, changing by this many points a second (negative near a heat source),
   * in place of the dust hazard (sim/cold.ts coldRate).
   */
  cold?: number;
  /**
   * Drowned City: the hazard meter shows foul water, changing by this many points a second (negative while it rinses
   * off), in place of the dust hazard (sim/foul-water.ts foulRate).
   */
  foul?: number;
  /** Head under water: air goes DIVE_AIR times as fast (a Breather or an Air Bell still helps). */
  under?: boolean;
}

export const AIR_DRAIN = 100 / 45; // per second outside, no gear: 45 seconds of air (Matt, 2026-12-28: faster)
export const AIR_REFILL = 12;
export const WATER_DRAIN = 100 / 540; // 9 minutes from full to dry
export const HAZARD_BUILD = 100 / 240; // at full ruin, no filter: 4 minutes to the limit
export const HAZARD_CLEAR = 4;
/** Health drains on its own, slower than water (Matt, 2026-12-17): 25 minutes from full; eating restores it. */
export const HEALTH_DRAIN = 100 / 1500;

export function createPlayerState(): PlayerState {
  return {
    vitals: { air: 100, health: 100, water: 100, hazard: 0 },
    // nothing equipped: the Breather is the first thing the player crafts to stay out longer
    gear: Array.from({ length: GEAR_SLOTS }, () => null),
    dead: false,
  };
}

const clamp = (v: number) => Math.min(100, Math.max(0, v));

/**
 * The gear that counts: one per group (the best tier), so two packs or two Breathers never stack, even in an
 * older save that wore both.
 */
function worn(p: PlayerState): GearDef[] {
  const best = new Map<string, GearDef>();
  for (const id of p.gear) {
    const g = id ? GEAR[id] : undefined;
    if (!g) continue;
    const had = best.get(g.group);
    if (!had || g.tier > had.tier) best.set(g.group, g);
  }
  return [...best.values()];
}

/** Product of one multiplier over the equipped gear. */
function mult(
  p: PlayerState,
  key: 'airMult' | 'hazardMult' | 'waterMult' | 'coldMult' | 'foulMult' | 'diveAirMult',
): number {
  let m = 1;
  for (const g of worn(p)) if (g[key]) m *= g[key]!;
  return m;
}

/** Wearing Swim Fins or a Dive Tank (the Drowned City). */
export const wearsFins = (p: PlayerState): boolean => worn(p).some((g) => g.fins);
export const canDiveDeep = (p: PlayerState): boolean => worn(p).some((g) => g.deepDive);

/** Wearing a Compass: the heading strip and its markers show. */
export const wearsCompass = (p: PlayerState): boolean => worn(p).some((g) => g.group === 'compass');

export function inventorySlots(p: PlayerState): number {
  let n = BASE_INVENTORY_SLOTS;
  for (const g of worn(p)) if (g.slots) n += g.slots;
  return n;
}

export function stepVitals(p: PlayerState, dt: number, ctx: SurvivalContext): void {
  if (p.dead) return;
  const v = p.vitals;
  const cold = ctx.cold !== undefined;
  const foul = ctx.foul !== undefined;
  if (cold) v.hazard += ctx.cold! * (ctx.cold! > 0 ? mult(p, 'coldMult') : 1) * dt;
  if (foul) v.hazard += ctx.foul! * (ctx.foul! > 0 ? mult(p, 'foulMult') : 1) * dt;
  // cold and foul water replace the dust: none of it builds or clears the dust way
  const dust = !cold && !foul;
  if (ctx.indoors) {
    v.air += AIR_REFILL * dt;
    if (dust) v.hazard -= HAZARD_CLEAR * dt;
    v.water -= WATER_DRAIN * 0.5 * mult(p, 'waterMult') * dt;
  } else {
    if (ctx.oxygen) v.air += AIR_REFILL * 0.5 * dt;
    else v.air -= AIR_DRAIN * mult(p, 'airMult') * (ctx.under ? DIVE_AIR * mult(p, 'diveAirMult') : 1) * dt;
    if (dust) v.hazard += HAZARD_BUILD * (0.25 + 0.75 * (1 - ctx.terraform)) * mult(p, 'hazardMult') * dt;
    v.water -= WATER_DRAIN * mult(p, 'waterMult') * dt;
  }
  v.air = clamp(v.air);
  v.hazard = clamp(v.hazard);
  v.water = clamp(v.water);

  let hurt = HEALTH_DRAIN * (ctx.indoors ? 0.5 : 1);
  if (p.wellFed) {
    hurt *= WELL_FED_DRAIN;
    p.wellFed = Math.max(0, p.wellFed - dt);
  }
  if (v.air <= 0) hurt += 4;
  if (v.water <= 0) hurt += 1;
  if (v.hazard >= 100) hurt += 2;
  v.health -= hurt * dt;
  v.health = clamp(v.health);
  if (v.health <= 0) p.dead = true;
}

/**
 * Meters on waking after a death (opening-hour design: half Food and Water; Health doubles as food). Air is full
 * and hazard cleared, since the player wakes inside the Vault.
 */
export const RESPAWN_VITALS: Vitals = { air: 100, health: 50, water: 50, hazard: 0 };

/** Wakes the player after a death: fresh meters, equipped gear kept. */
export function respawnPlayer(p: PlayerState): void {
  const gear = p.gear;
  Object.assign(p, createPlayerState());
  p.vitals = { ...RESPAWN_VITALS };
  p.gear = gear;
  p.wellFed = 0;
}

/** Consumables: what they restore. Ids match world.items keys. */
export const CONSUMABLES: Record<string, Partial<Vitals>> = {
  water_flask: { water: 40 },
  berry: { water: 5, health: 15 },
  potato: { water: 2, health: 30 },
  gourd: { water: 15, health: 20 },
  // honey foods from the Kitchen (Matt, 2026-12-24): more than the raw food that goes in, and they leave you Well Fed
  honey_tart: { health: 45, water: 10 },
  roast_potatoes: { health: 70 },
  stuffed_gourd: { health: 60, water: 30 },
  // egg dishes from the Kitchen (Matt, 2026-12-24); the custard has honey in it, so it leaves you Well Fed too
  fried_eggs: { health: 50 },
  egg_hash: { health: 85, water: 5 },
  egg_custard: { health: 55, water: 15 },
  oxygen_canister: { air: 60 },
  medkit: { health: 50, hazard: -30 },
  // Frost Spine (Matt, 2026-12-25): a hot lichen broth from the Kitchen, and ice cores melted to drinking water
  lichen_broth: { health: 20, water: 15, hazard: -50 },
  ice_core: { water: 50 },
  // the Drowned City: rinses the foul water out of you
  rinse_tonic: { hazard: -50, health: 20 },
};
export const isConsumable = (id: string): boolean => id in CONSUMABLES;

/** Cooked honey foods leave the player Well Fed for WELL_FED_SECONDS: health drains WELL_FED_DRAIN times as fast. */
export const WELL_FED_FOODS: ReadonlySet<string> = new Set([
  'honey_tart',
  'roast_potatoes',
  'stuffed_gourd',
  'egg_custard',
]);
export const WELL_FED_SECONDS = 600;
export const WELL_FED_DRAIN = 0.5;

export function applyConsumable(p: PlayerState, id: string): boolean {
  const e = CONSUMABLES[id];
  if (!e) return false;
  const v = p.vitals;
  for (const k of Object.keys(e) as (keyof Vitals)[]) v[k] = clamp(v[k] + (e[k] ?? 0));
  // another honey food tops the timer back up; it never stacks past one full spell
  if (WELL_FED_FOODS.has(id)) p.wellFed = WELL_FED_SECONDS;
  return true;
}
