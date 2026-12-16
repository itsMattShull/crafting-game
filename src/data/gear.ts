/** Passive gear: equipped into the backpack's gear slots, effect applies with nothing shown on the player. */
export interface GearDef {
  id: string;
  label: string;
  desc: string;
  /** Multipliers on how fast things go wrong while outside (lower is better). */
  airMult?: number;
  hazardMult?: number;
  waterMult?: number;
  /** Extra inventory slots. */
  slots?: number;
  color: string;
}

export const GEAR: Record<string, GearDef> = {
  breather: {
    id: 'breather',
    label: 'Breather',
    desc: 'Black-cup mask that scrubs the thin air. Your air lasts four times as long outside (about 5 minutes).',
    airMult: 0.25,
    color: '#2b2b30',
  },
  filter_mk1: {
    id: 'filter_mk1',
    label: 'Dust Filter Mk1',
    desc: 'Clips into the Breather and catches the worst of the spores and dust. Slows hazard buildup by 40%.',
    hazardMult: 0.6,
    color: '#8fb3a3',
  },
  canteen: {
    id: 'canteen',
    label: 'Cooling Canteen',
    desc: 'Insulated flask harness. You lose water 35% slower.',
    waterMult: 0.65,
    color: '#6fb8d6',
  },
  pack_mk1: {
    id: 'pack_mk1',
    label: 'Pack Mk1',
    desc: 'A sturdy frame pack. Adds 4 inventory slots.',
    slots: 4,
    color: '#c98a3c',
  },
  pack_mk2: {
    id: 'pack_mk2',
    label: 'Pack Mk2',
    desc: 'Reinforced frame with side pouches. Adds 8 inventory slots.',
    slots: 8,
    color: '#d6a24a',
  },
};

export const GEAR_SLOTS = 8;
export const BASE_INVENTORY_SLOTS = 24;
export const isGear = (id: string): boolean => id in GEAR;
