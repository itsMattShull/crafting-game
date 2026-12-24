/** Resource items the player carries and spends. Pure data. */
export type ItemId =
  | 'scrap'
  | 'alloy'
  | 'silica'
  | 'clay'
  | 'water_crystal'
  | 'sea_glass'
  | 'cobalt'
  | 'fiber'
  | 'cell'
  | 'circuit'
  | 'polymer'
  | 'seed'
  | 'compost';

export interface ItemDef {
  label: string;
  /** hex colour used for icons and bars */
  color: string;
  /** one-letter glyph drawn in the icon */
  glyph: string;
}

export const ITEMS: Record<ItemId, ItemDef> = {
  scrap: { label: 'Scrap Metal', color: '#9aa3ab', glyph: 'Fe' },
  alloy: { label: 'Salvaged Alloy', color: '#d6a35c', glyph: 'Al' },
  silica: { label: 'Dust Silica', color: '#d9c7a0', glyph: 'Si' },
  clay: { label: 'Clay', color: '#c0694a', glyph: 'Cl' },
  water_crystal: { label: 'Water Crystal', color: '#6cc8ee', glyph: 'Wc' },
  // only lies around the Lantern: the Water Condenser needs it, so building one means a trip out (Matt, 2026-12-23)
  sea_glass: { label: 'Sea Glass', color: '#86d8c4', glyph: 'Sg' },
  // only lies around the Pumphouse: the Destroyer and later machines need it (Matt, 2026-12-23)
  cobalt: { label: 'Cobalt Ore', color: '#4f74d9', glyph: 'Co' },
  fiber: { label: 'Plant Fiber', color: '#79b85a', glyph: 'Fb' },
  cell: { label: 'Power Cell', color: '#5ad1e6', glyph: 'Pc' },
  circuit: { label: 'Circuit Board', color: '#3fa56a', glyph: 'Cb' },
  polymer: { label: 'Polymer', color: '#c98bd6', glyph: 'Po' },
  seed: { label: 'Seeds', color: '#e3c35b', glyph: 'Sd' },
  compost: { label: 'Compost', color: '#7a5634', glyph: 'Cp' },
};
export const ITEM_ORDER = Object.keys(ITEMS) as ItemId[];

export type Items = Record<string, number>;

/**
 * How many of one item fit in a single backpack or container slot. 1 for now (Matt, 2026-12-16): every item takes
 * its own slot, so the player has to go home to store things. Raise it later to allow stacking; slot maths and the
 * UI follow this constant.
 */
export const MAX_STACK = 1;

/** Ground resources the Reclaimer picks up out in the world. */
export const BASIC_RESOURCES = ['scrap', 'silica', 'clay', 'alloy', 'water_crystal'] as const;

/** Hand tools: held in the right hand, chosen from the hotbar, never take backpack slots. */
export type ToolId = 'reclaimer' | 'shovel';
export const TOOLS: Record<ToolId, { label: string; desc: string }> = {
  reclaimer: {
    label: 'Reclaimer',
    desc: 'Pulls loose resources off the ground and into your pack. Hold the left mouse button on a resource.',
  },
  shovel: {
    label: 'Shovel',
    desc: 'Digs up buried mounds, and cuts plant fiber from the grass around a Grass Spreader.',
  },
};
/** What crafting a hand tool costs (from the backpack). */
export const TOOL_RECIPES: Partial<Record<ToolId, Items>> = {
  reclaimer: { scrap: 2, circuit: 1, cell: 1 },
};

/** Gear crafted from the backpack (equipped straight away when a gear slot is free). Basic ground resources only. */
export const GEAR_RECIPES: Record<string, Items> = {
  breather: { scrap: 2, silica: 2, alloy: 1 },
};

/** Where a recipe is made. Only the Workbench for now; later gear tiers may move to another station. */
export type CraftStation = 'workbench';

export interface CraftRecipe {
  id: string;
  cost: Items;
  station: CraftStation;
  /** Vi the basin needs before it can be made (0 or missing: from the start). Same scale as the build menu. */
  unlock?: number;
}

/**
 * Everything made at a crafting station, one of the output per craft, from what the Reclaimer gathers. Costs are
 * already sized for 1 item per slot. Gear upgrades unlock with Vi, like Planet Crafter's backpacks and oxygen tanks,
 * and the later tiers need the zone's rare finds (Sea Glass round the Lantern, Cobalt Ore round the Pumphouse), so
 * each upgrade is also a reason to go out exploring. To move a tier to another station, change its `station`.
 */
export const CRAFT_RECIPES: CraftRecipe[] = [
  // alloy is rare on the ground, so the bench smelts it from dust silica and scrap metal (Matt, 2026-12-22)
  { id: 'alloy', cost: { scrap: 3, silica: 1 }, station: 'workbench' },
  { id: 'circuit', cost: { scrap: 1, silica: 1, alloy: 1 }, station: 'workbench' },
  { id: 'cell', cost: { alloy: 1, clay: 1, silica: 1 }, station: 'workbench' },
  { id: 'polymer', cost: { clay: 2 }, station: 'workbench' },
  { id: 'oxygen_canister', cost: { alloy: 1, cell: 1 }, station: 'workbench' },
  // water crystals melt down into drinking water (Matt, 2026-12-16)
  { id: 'water_flask', cost: { water_crystal: 2 }, station: 'workbench' },
  // gear, in the order it unlocks
  { id: 'breather', cost: { scrap: 2, silica: 2, alloy: 1 }, station: 'workbench' },
  { id: 'filter_mk1', cost: { scrap: 1, silica: 2 }, station: 'workbench' },
  { id: 'compass', cost: { scrap: 1, silica: 1, circuit: 1 }, station: 'workbench' },
  { id: 'pack_mk1', cost: { scrap: 2, polymer: 2, fiber: 2 }, station: 'workbench', unlock: 2_000 },
  { id: 'canteen', cost: { sea_glass: 1, polymer: 1, alloy: 1 }, station: 'workbench', unlock: 10_000 },
  {
    id: 'pack_mk2',
    cost: { cobalt: 2, alloy: 2, polymer: 2, fiber: 2 },
    station: 'workbench',
    unlock: 50_000,
  },
  {
    id: 'breather_mk2',
    cost: { cobalt: 2, sea_glass: 1, alloy: 1, circuit: 1 },
    station: 'workbench',
    unlock: 250_000,
  },
  {
    id: 'pack_mk3',
    cost: { cobalt: 3, sea_glass: 2, polymer: 2, circuit: 1, cell: 1 },
    station: 'workbench',
    unlock: 1_200_000,
  },
];

/** What the Workbench makes (left click it). */
export const WORKBENCH_RECIPES: CraftRecipe[] = CRAFT_RECIPES.filter((r) => r.station === 'workbench');

/** Station recipes whose Vi unlock lies in (from, to], in unlock order (for the "new blueprint" card). */
export function craftsUnlockedBetween(from: number, to: number): CraftRecipe[] {
  if (!(to > from)) return [];
  return CRAFT_RECIPES.filter((r) => (r.unlock ?? 0) > from + 1e-9 && (r.unlock ?? 0) <= to + 1e-9).sort(
    (a, b) => a.unlock! - b.unlock!,
  );
}

/** Vi a station recipe needs, 0 when it is there from the start. */
export const craftUnlock = (id: string): number => CRAFT_RECIPES.find((r) => r.id === id)?.unlock ?? 0;

/** A generous kit (debug ?rich=1 and tests); a real new world starts with an empty pack. */
export function starterItems(): Items {
  return { scrap: 90, alloy: 24, silica: 40, clay: 24, fiber: 24, cell: 8, circuit: 8, polymer: 12, seed: 6 };
}
