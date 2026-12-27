/** Passive gear: equipped into the backpack's gear slots, effect applies with nothing shown on the player. */

/**
 * Gear of one group does the same job at different tiers (Breather, Breather Mk2). Only one of a group is worn at
 * a time, like Planet Crafter's backpack and oxygen tank: equipping a better tier swaps the old one into the pack.
 */
export type GearGroup =
  | 'breather'
  | 'filter'
  | 'canteen'
  | 'pack'
  | 'compass'
  | 'lining'
  | 'suit'
  | 'fins'
  | 'tank';

export interface GearDef {
  id: string;
  label: string;
  desc: string;
  group: GearGroup;
  /** 1 = first tier of its group */
  tier: number;
  /** Multipliers on how fast things go wrong while outside (lower is better). */
  airMult?: number;
  hazardMult?: number;
  waterMult?: number;
  /** Multiplier on how fast the cold fills the hazard meter in Frost Spine (dust filters do nothing there). */
  coldMult?: number;
  /** Multiplier on how fast foul water fills the hazard meter in the Drowned City (dust filters do nothing there). */
  foulMult?: number;
  /** Multiplier on how fast air goes with your head under water, on top of airMult. */
  diveAirMult?: number;
  /** Swim Fins: you swim faster (sim/foul-water.ts FIN_SPEED). */
  fins?: boolean;
  /** Dive Tank: you can dive below DIVE_LIMIT. */
  deepDive?: boolean;
  /** Extra inventory slots. */
  slots?: number;
  color: string;
}

export const GEAR: Record<string, GearDef> = {
  breather: {
    id: 'breather',
    label: 'Breather',
    desc: 'Black-cup mask that scrubs the thin air. Your air lasts four times as long outside (about 5 minutes).',
    group: 'breather',
    tier: 1,
    airMult: 0.25,
    color: '#2b2b30',
  },
  breather_mk2: {
    id: 'breather_mk2',
    label: 'Breather Mk2',
    desc: 'The Breather rebuilt with a cobalt scrubber bed and a sea glass sight. Your air lasts eight times as long outside (about 10 minutes). Replaces the Breather.',
    group: 'breather',
    tier: 2,
    airMult: 0.125,
    color: '#3a4f7a',
  },
  filter_mk1: {
    id: 'filter_mk1',
    label: 'Dust Filter Mk1',
    desc: 'Clips into the Breather and catches the worst of the spores and dust. Slows hazard buildup by 40%.',
    group: 'filter',
    tier: 1,
    hazardMult: 0.6,
    color: '#8fb3a3',
  },
  canteen: {
    id: 'canteen',
    label: 'Cooling Canteen',
    desc: 'Insulated flask harness with a sea glass cooling coil. You lose water 35% slower.',
    group: 'canteen',
    tier: 1,
    waterMult: 0.65,
    color: '#6fb8d6',
  },
  // crafted gear, not on from the start (Matt, 2026-12-24): worn, it shows the heading strip at the top of the view
  compass: {
    id: 'compass',
    label: 'Compass',
    desc: 'A wrist compass wired to your visor. Shows a heading strip at the top of your view with your home, the places you have visited, your beacons and any bag you dropped.',
    group: 'compass',
    tier: 1,
    color: '#c9a45a',
  },
  lining_mk1: {
    id: 'lining_mk1',
    label: 'Thermal Lining Mk1',
    desc: 'A quilted liner of frost lichen wool under the suit. In Frost Spine the cold fills your hazard meter 35% slower (about 4 and a half minutes outside).',
    group: 'lining',
    tier: 1,
    coldMult: 0.65,
    color: '#5fae9e',
  },
  lining_mk2: {
    id: 'lining_mk2',
    label: 'Thermal Lining Mk2',
    desc: 'The liner rebuilt over titanium heat foil. The cold fills your hazard meter 60% slower (about 7 and a half minutes outside). Replaces the Mk1.',
    group: 'lining',
    tier: 2,
    coldMult: 0.4,
    color: '#a99adf',
  },
  lining_mk3: {
    id: 'lining_mk3',
    label: 'Thermal Lining Mk3',
    desc: 'Thick Puffram wool quilted with hen feathers. The cold fills your hazard meter 75% slower (about 12 minutes outside). Replaces the Mk2.',
    group: 'lining',
    tier: 3,
    coldMult: 0.25,
    color: '#e8c9c6',
  },
  // Drowned City (Matt approved the plan, 2026-12-26)
  swim_fins: {
    id: 'swim_fins',
    label: 'Swim Fins',
    desc: 'Latex fins that clip over your boots. In the Drowned City you swim almost twice as fast.',
    group: 'fins',
    tier: 1,
    fins: true,
    color: '#2fb7a8',
  },
  drysuit_mk1: {
    id: 'drysuit_mk1',
    label: 'Dry Suit Mk1',
    desc: 'A sealed latex suit. In the Drowned City foul water fills your hazard meter 35% slower (about 4 and a half minutes of swimming).',
    group: 'suit',
    tier: 1,
    foulMult: 0.65,
    color: '#e86f4c',
  },
  drysuit_mk2: {
    id: 'drysuit_mk2',
    label: 'Dry Suit Mk2',
    desc: 'The suit resealed around memory cores that keep it tight as you move. Foul water fills your hazard meter 60% slower (about 7 and a half minutes of swimming). Replaces the Mk1.',
    group: 'suit',
    tier: 2,
    foulMult: 0.4,
    color: '#8d7cf0',
  },
  dive_tank: {
    id: 'dive_tank',
    label: 'Dive Tank',
    desc: 'A slim twin tank on your back. Your air lasts twice as long under water, and you can dive deeper than 6 m.',
    group: 'tank',
    tier: 1,
    diveAirMult: 0.5,
    deepDive: true,
    color: '#e9e4d8',
  },
  pack_mk1: {
    id: 'pack_mk1',
    label: 'Pack Mk1',
    desc: 'A sturdy frame pack. Adds 4 inventory slots.',
    group: 'pack',
    tier: 1,
    slots: 4,
    color: '#c98a3c',
  },
  pack_mk2: {
    id: 'pack_mk2',
    label: 'Pack Mk2',
    desc: 'Reinforced cobalt frame with side pouches. Adds 8 inventory slots. Replaces the Pack Mk1.',
    group: 'pack',
    tier: 2,
    slots: 8,
    color: '#d6a24a',
  },
  pack_mk3: {
    id: 'pack_mk3',
    label: 'Pack Mk3',
    desc: 'An expedition frame with a powered load lifter. Adds 12 inventory slots. Replaces the Pack Mk2.',
    group: 'pack',
    tier: 3,
    slots: 12,
    color: '#e0b860',
  },
};

export const GEAR_SLOTS = 10;
/** The first free gear slot, or -1. Saves from before there were ten slots have shorter lists. */
export function freeGearSlot(gear: readonly (string | null)[]): number {
  const i = gear.indexOf(null);
  return i >= 0 ? i : gear.length < GEAR_SLOTS ? gear.length : -1;
}
export const BASE_INVENTORY_SLOTS = 24;
export const isGear = (id: string): boolean => id in GEAR;

/** Slot of the equipped gear of the same group as `id` (another tier, or the same item), or -1. */
export function sameGroupSlot(gear: readonly (string | null)[], id: string): number {
  const g = GEAR[id]?.group;
  if (!g) return -1;
  return gear.findIndex((x) => !!x && GEAR[x]?.group === g);
}
