/** Resource items the player carries and spends. Pure data. */
import { isDrowned, isFrost, type ZoneId, zoneViScale } from './zone';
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
  | 'potato_seed'
  | 'gourd_seed'
  | 'compost'
  | 'algae'
  | 'honey'
  | 'bacteria'
  | 'fertilizer'
  | 'egg'
  | 'feather'
  | 'wool'
  | 'emberstone'
  | 'frost_lichen'
  | 'ice_core'
  | 'titanium'
  | 'float_foam'
  | 'copper_cable'
  | 'latex'
  | 'memory_core'
  | 'drone';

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
  // a seed for each crop (Matt, 2026-12-28): `seed` is the Berry Seed
  seed: { label: 'Berry Seeds', color: '#a8325c', glyph: 'Bs' },
  potato_seed: { label: 'Potato Seeds', color: '#c9a35e', glyph: 'Ps' },
  gourd_seed: { label: 'Gourd Seeds', color: '#efe3b8', glyph: 'Gs' },
  compost: { label: 'Compost', color: '#7a5634', glyph: 'Cp' },
  // grown by the Algae Tower; the Science Bench turns it into Bacteria Culture (Matt, 2026-12-24)
  algae: { label: 'Algae', color: '#2f8a5c', glyph: 'Ag' },
  // made by the Pollinator Hive's bees; the Kitchen cooks it into better food (Matt, 2026-12-24)
  honey: { label: 'Honey', color: '#e7a22c', glyph: 'Hn' },
  // the Science Bench cultures Algae into Bacteria and mixes it into Fertilizer for the later growers (Matt, 2026-12-24)
  bacteria: { label: 'Bacteria Culture', color: '#c9a63a', glyph: 'Bc' },
  fertilizer: { label: 'Fertilizer', color: '#6a7a2c', glyph: 'Fz' },
  // laid by the Hen Coop's hens (Matt, 2026-12-24): the Kitchen cooks Eggs; Feathers are kept for later recipes
  egg: { label: 'Eggs', color: '#c99463', glyph: 'Eg' },
  feather: { label: 'Feathers', color: '#a4532a', glyph: 'Ft' },
  wool: { label: 'Wool', color: '#e6d6cb', glyph: 'Wo' },
  // Frost Spine's four (Matt, 2026-12-25): each lies in its own part of the zone
  emberstone: { label: 'Emberstone', color: '#ff8a2a', glyph: 'Em' },
  frost_lichen: { label: 'Frost Lichen', color: '#63c4b4', glyph: 'Fl' },
  ice_core: { label: 'Ice Core', color: '#9fd4ff', glyph: 'Ic' },
  titanium: { label: 'Titanium Ore', color: '#b7a9e6', glyph: 'Ti' },
  // the Drowned City's four (Matt approved the plan, 2026-12-26)
  float_foam: { label: 'Float Foam', color: '#ff7a3c', glyph: 'Ff' },
  copper_cable: { label: 'Copper Cable', color: '#d98a4e', glyph: 'Cu' },
  latex: { label: 'Latex', color: '#efe6c9', glyph: 'Lx' },
  memory_core: { label: 'Memory Core', color: '#8d7cf0', glyph: 'Mc' },
  drone: { label: 'Drone', color: '#2f8f96', glyph: 'Dr' },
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
export type ToolId = 'reclaimer' | 'shovel' | 'grapple';
export const TOOLS: Record<ToolId, { label: string; desc: string }> = {
  reclaimer: {
    label: 'Reclaimer',
    desc: 'Pulls loose resources off the ground and into your pack. Hold the left mouse button on a resource.',
  },
  shovel: {
    label: 'Shovel',
    desc: 'Digs up the buried caches a Terra Scanner finds, and cuts plant fiber from the grass around a Grass Spreader.',
  },
  grapple: {
    label: 'Grapple',
    desc: 'Fires a hook at a Warden anchor ring and winches you up to it: the way up the glacier and to High Camp. Aim at a ring and click.',
  },
};
/** What crafting a hand tool costs (from the backpack). */
export const TOOL_RECIPES: Partial<Record<ToolId, Items>> = {
  reclaimer: { scrap: 2, circuit: 1, cell: 1 },
  grapple: { alloy: 2, circuit: 1, cell: 1, frost_lichen: 2 },
};
/**
 * Tools whose pattern has to be found first: a Warden log (world.logs) that carries it. The Grapple's is with the
 * second Frost Spine log, at the Lock and Engine Works.
 */
export const TOOL_PATTERN_LOG: Partial<Record<ToolId, string>> = { grapple: 'frost_works' };

/** Gear crafted from the backpack (equipped straight away when a gear slot is free). Basic ground resources only. */
export const GEAR_RECIPES: Record<string, Items> = {
  breather: { scrap: 2, silica: 2, alloy: 1 },
};

/**
 * Where a recipe is made: parts and early gear at the Workbench, later tiers and tool upgrades at the Mender's Bench,
 * honey foods at the Kitchen, Bacteria and Fertilizer at the Science Bench.
 */
export type CraftStation = 'workbench' | 'menders_bench' | 'kitchen' | 'science_bench';

/** Permanent improvements to a hand tool, fitted at the Mender's Bench (Matt, 2026-12-24). */
export interface ToolUpgradeDef {
  label: string;
  desc: string;
  tool: ToolId;
  color: string;
  /** the upgrade it is built on: that one has to be fitted first */
  needs?: string;
}
export const TOOL_UPGRADES: Record<string, ToolUpgradeDef> = {
  fast_coil: {
    label: 'Reclaimer: Fast Coil',
    desc: 'A cobalt-wound coil. The Reclaimer pulls resources in nearly twice as fast.',
    tool: 'reclaimer',
    color: '#4f74d9',
  },
  cobalt_blade: {
    label: 'Shovel: Cobalt Blade',
    desc: 'A hard, sharp edge. Digging up buried caches and cutting grass takes half the time, and it breaks the frozen ground over the buried caches of the Frost Spine.',
    tool: 'shovel',
    color: '#7f95c9',
  },
  titanium_edge: {
    label: 'Shovel: Titanium Edge',
    desc: 'A toothed titanium edge. It breaks through the crust over the buried caches of the Drowned City, and digs faster still.',
    tool: 'shovel',
    color: '#c4cbd4',
    needs: 'cobalt_blade',
  },
  long_lens: {
    label: 'Reclaimer: Long Lens',
    desc: 'A sea glass lens that keeps the beam tight. The Reclaimer reaches 6 m instead of 4 m.',
    tool: 'reclaimer',
    color: '#86d8c4',
  },
};
/** Metres from the eye, along the crosshair, within which a machine can be opened, used or taken apart. */
export const MACHINE_REACH = 3.5;
/** The same for taking apart building pieces: a little longer, so a ceiling or the far end of a floor is not a stretch. */
export const PIECE_REACH = 5;

/** What the hand tools can do with the upgrades the player has fitted. */
export interface ToolStats {
  /** seconds the Reclaimer takes to pull one resource in */
  pullSeconds: number;
  /** metres the Reclaimer reaches */
  reach: number;
  /** how long digging and grass cutting take, against the plain Shovel */
  digScale: number;
}
export function toolStats(upgrades: readonly string[] = []): ToolStats {
  return {
    pullSeconds: upgrades.includes('fast_coil') ? 0.42 : 0.75,
    reach: upgrades.includes('long_lens') ? 6 : 4,
    digScale: upgrades.includes('titanium_edge') ? 0.35 : upgrades.includes('cobalt_blade') ? 0.5 : 1,
  };
}

/**
 * The Shovel upgrade each zone's buried caches need (Matt, 2026-12-28: every zone after the first asks for the next
 * one, fitted at the Mender's Bench). A new zone adds its line here and its upgrade above, listed from the zone before.
 */
export const DIG_UPGRADE: Partial<Record<ZoneId, string>> = {
  frost: 'cobalt_blade',
  drowned: 'titanium_edge',
};
/** The upgrade still missing to dig up a buried cache in this zone, or null when the Shovel is good enough. */
export function digLock(zone: ZoneId, upgrades: readonly string[] = []): string | null {
  const need = DIG_UPGRADE[zone];
  return need && !upgrades.includes(need) ? need : null;
}

export interface CraftRecipe {
  id: string;
  cost: Items;
  station: CraftStation;
  /** Vi the basin needs before it can be made (0 or missing: from the start). Same scale as the build menu. */
  unlock?: number;
  /**
   * The piece of gear this one is built out of: it is used up and the new tier takes its place, on the player if it
   * was worn (Matt, 2026-12-24: a Pack Mk1 becomes a Mk2 and keeps what is in it).
   */
  from?: string;
  /** Fits an upgrade to a hand tool (TOOL_UPGRADES) instead of making an item. Once per upgrade. */
  upgrade?: true;
  /** made of Frost Spine finds: not listed until the player has been there */
  frostOnly?: true;
  /** Drowned City recipes: listed there, and afterwards in later zones */
  drownedOnly?: true;
  /** a Warden log (world.logs) that carries the pattern: it must be found first */
  pattern?: string;
}

/**
 * Everything made at a crafting station, one of the output per craft, from what the Reclaimer gathers. Costs are
 * already sized for 1 item per slot. Gear upgrades unlock with Vi, like Planet Crafter's backpacks and oxygen tanks,
 * and the later tiers need the zone's rare finds (Sea Glass round the Lantern, Cobalt Ore round the Pumphouse), so
 * each upgrade is also a reason to go out exploring. The tiers from 50 kVi on are upgrades made at the Mender's Bench,
 * which unlocks at the same point.
 */
export const CRAFT_RECIPES: CraftRecipe[] = [
  // alloy is rare on the ground, so the bench smelts it from dust silica and scrap metal (Matt, 2026-12-22)
  { id: 'alloy', cost: { scrap: 3, silica: 1 }, station: 'workbench' },
  { id: 'circuit', cost: { scrap: 1, silica: 1, alloy: 1 }, station: 'workbench' },
  { id: 'cell', cost: { alloy: 1, clay: 1, silica: 1 }, station: 'workbench' },
  { id: 'polymer', cost: { clay: 2 }, station: 'workbench' },
  // a spare dragonfly for a Drone Dock (Matt, 2026-12-27)
  {
    id: 'drone',
    cost: { alloy: 2, circuit: 1, cell: 1, polymer: 1 },
    station: 'workbench',
    unlock: 2_000_000,
  },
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
    station: 'menders_bench',
    unlock: 50_000,
    from: 'pack_mk1',
  },
  {
    id: 'fast_coil',
    cost: { cobalt: 1, alloy: 1, circuit: 1 },
    station: 'menders_bench',
    unlock: 50_000,
    upgrade: true,
  },
  {
    id: 'cobalt_blade',
    cost: { cobalt: 2, alloy: 1 },
    station: 'menders_bench',
    unlock: 50_000,
    upgrade: true,
  },
  // listed from the Frost Spine: what the Drowned City's buried caches need
  {
    id: 'titanium_edge',
    cost: { titanium: 2, alloy: 2, circuit: 1 },
    station: 'menders_bench',
    upgrade: true,
    frostOnly: true,
  },
  {
    id: 'long_lens',
    cost: { sea_glass: 2, polymer: 1, circuit: 1 },
    station: 'menders_bench',
    unlock: 250_000,
    upgrade: true,
  },
  {
    id: 'breather_mk2',
    cost: { copper_cable: 2, latex: 1, alloy: 1, circuit: 1 },
    station: 'menders_bench',
    from: 'breather',
    // only in the Drowned City (Matt, 2026-12-28): one made before that stays with its owner
    drownedOnly: true,
  },
  {
    id: 'pack_mk3',
    cost: { cobalt: 3, sea_glass: 2, polymer: 2, circuit: 1, cell: 1 },
    station: 'menders_bench',
    unlock: 1_200_000,
    from: 'pack_mk2',
  },
  // honey foods (Matt, 2026-12-24): honey from the Hive cooked with other food; the Kitchen unlocks with the Hive
  { id: 'honey_tart', cost: { honey: 1, berry: 2 }, station: 'kitchen' },
  { id: 'roast_potatoes', cost: { honey: 1, potato: 2 }, station: 'kitchen' },
  { id: 'stuffed_gourd', cost: { honey: 1, gourd: 1, potato: 1 }, station: 'kitchen' },
  // egg dishes (Matt, 2026-12-24): Eggs from the Hen Coop
  { id: 'fried_eggs', cost: { egg: 2 }, station: 'kitchen' },
  { id: 'egg_hash', cost: { egg: 1, potato: 2 }, station: 'kitchen' },
  { id: 'egg_custard', cost: { egg: 1, honey: 1, berry: 1 }, station: 'kitchen' },
  // Frost Spine (Matt, 2026-12-25): the lining slows the cold, and the broth takes the edge off it
  {
    id: 'lining_mk1',
    cost: { frost_lichen: 3, fiber: 2, alloy: 1 },
    station: 'workbench',
    unlock: 10_000,
    frostOnly: true,
  },
  {
    id: 'lining_mk2',
    cost: { titanium: 2, frost_lichen: 3, polymer: 2, circuit: 1 },
    station: 'menders_bench',
    unlock: 300_000,
    from: 'lining_mk1',
    frostOnly: true,
  },
  // Puffram wool stuffed with the hens' feathers: the warmest there is
  {
    id: 'lining_mk3',
    cost: { wool: 4, feather: 3, titanium: 2 },
    station: 'menders_bench',
    unlock: 4_000_000,
    from: 'lining_mk2',
    frostOnly: true,
  },
  { id: 'lichen_broth', cost: { frost_lichen: 2, water_flask: 1 }, station: 'kitchen', frostOnly: true },
  // the Drowned City (Matt approved the plan, 2026-12-26): swimming and diving gear, and the tonic that rinses you out.
  // Tiers count the zone's own Vi: about 1 hour, 4 hours and 8 hours in
  {
    id: 'swim_fins',
    cost: { latex: 2, polymer: 1 },
    station: 'workbench',
    unlock: 10_000,
    drownedOnly: true,
  },
  {
    id: 'drysuit_mk1',
    cost: { latex: 3, fiber: 2, alloy: 1 },
    station: 'workbench',
    unlock: 10_000,
    drownedOnly: true,
  },
  {
    id: 'dive_tank',
    cost: { alloy: 3, cell: 1, latex: 2, circuit: 1 },
    station: 'workbench',
    pattern: 'drowned_locks',
    drownedOnly: true,
  },
  {
    id: 'drysuit_mk2',
    cost: { latex: 3, memory_core: 2, polymer: 2, circuit: 1 },
    station: 'menders_bench',
    unlock: 1_500_000,
    from: 'drysuit_mk1',
    drownedOnly: true,
  },
  { id: 'rinse_tonic', cost: { algae: 1, water_flask: 1 }, station: 'science_bench', drownedOnly: true },
  // the Science Bench (Matt, 2026-12-24): Algae + water grow a Bacteria Culture; Bacteria, fiber and compost make
  // Fertilizer, which the Grow Cell Mk2 and the Farm Plot plant with instead of compost
  { id: 'bacteria', cost: { algae: 1, water_flask: 1 }, station: 'science_bench' },
  { id: 'fertilizer', cost: { bacteria: 1, fiber: 2, compost: 1 }, station: 'science_bench' },
];

/** What the Workbench makes (left click it). */
export const WORKBENCH_RECIPES: CraftRecipe[] = CRAFT_RECIPES.filter((r) => r.station === 'workbench');
/** What the Mender's Bench upgrades. */
export const MENDER_RECIPES: CraftRecipe[] = CRAFT_RECIPES.filter((r) => r.station === 'menders_bench');
/** What the Kitchen cooks. */
export const KITCHEN_RECIPES: CraftRecipe[] = CRAFT_RECIPES.filter((r) => r.station === 'kitchen');
/** What the Science Bench makes. */
export const SCIENCE_RECIPES: CraftRecipe[] = CRAFT_RECIPES.filter((r) => r.station === 'science_bench');

/** Whether a station lists it here: a zone's own gear and food show there and in later zones, never before it. */
export const craftListed = (r: CraftRecipe): boolean =>
  (!r.frostOnly || isFrost() || isDrowned()) && (!r.drownedOnly || isDrowned());

/** Resources that only exist from a later zone on: like its gear, they are not offered before you are there. */
const FROST_ITEMS = ['emberstone', 'frost_lichen', 'ice_core', 'titanium'];
const DROWNED_ITEMS = ['float_foam', 'copper_cable', 'latex', 'memory_core'];
export const itemListed = (id: string): boolean =>
  (!FROST_ITEMS.includes(id) || isFrost() || isDrowned()) && (!DROWNED_ITEMS.includes(id) || isDrowned());

/** Vi a station recipe needs in the zone the player is in. */
export const craftLevel = (r: CraftRecipe): number => (r.unlock ?? 0) * zoneViScale();

/** Station recipes whose Vi unlock lies in (from, to], in unlock order (for the "new blueprint" card). */
export function craftsUnlockedBetween(from: number, to: number): CraftRecipe[] {
  if (!(to > from)) return [];
  return CRAFT_RECIPES.filter(
    (r) =>
      (!r.frostOnly || isFrost()) &&
      (!r.drownedOnly || isDrowned()) &&
      craftLevel(r) > from + 1e-9 &&
      craftLevel(r) <= to + 1e-9,
  ).sort((a, b) => a.unlock! - b.unlock!);
}

/** Vi a station recipe needs, 0 when it is there from the start. */
export const craftUnlock = (id: string): number => {
  const r = CRAFT_RECIPES.find((x) => x.id === id);
  return r ? craftLevel(r) : 0;
};

/** A generous kit (debug ?rich=1 and tests); a real new world starts with an empty pack. */
export function starterItems(): Items {
  return { scrap: 90, alloy: 24, silica: 40, clay: 24, fiber: 24, cell: 8, circuit: 8, polymer: 12, seed: 6 };
}
