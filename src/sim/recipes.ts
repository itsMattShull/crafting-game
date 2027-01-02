/**
 * Build recipes: resource costs, unlock gates and descriptions for every structure piece and machine.
 * Pure data. Machine costs are derived from a per-family base cost scaled by level.
 */
import { MACHINE_DATA } from './machine-defs';
import { isBasin, isDrowned, isFrost, zoneViScale } from './zone';
import { PIECE_ORDER, PIECES, type PieceType } from './build';
import type { Items } from './items';
import { GENERATOR_LEVEL, BASIN_GENERATOR_LEVELS, RETIRED_MACHINES } from './energy';

/** Unlock value for things that cannot be built in the Dust Basin at all. */
export const LATER_ZONE = Infinity;

export type Cost = Items;
export type BuildKey = { kind: 'piece'; type: PieceType } | { kind: 'machine'; type: string };

export interface Recipe {
  /** unique key: `piece:room` or `machine:grass_2` */
  key: string;
  kind: 'piece' | 'machine';
  type: string;
  label: string;
  /** menu row */
  group: string;
  description: string;
  cost: Cost;
  /** Vi needed before this can be built (Infinity: unlocks in a later zone) */
  unlock: number;
  /** a machine family that must already stand in the world (the Compost Bin needs a Grass Spreader) */
  requires?: string;
  /** built only in the Drowned City: not offered before it */
  drownedOnly?: boolean;
  /** offered from the Frost Spine on, never in the Dust Basin (its heaters and ice machines, Glimmer, Puffram) */
  fromFrost?: boolean;
  /** unlocked by Frost Spine Vi alone: open in later zones, and never by a blueprint kept from the Dust Basin */
  frostGate?: boolean;
  /**
   * A higher level (Matt, 2026-12-27): offered from the Drowned City on, and every zone has to earn it again, so it
   * never carries over as an unlocked blueprint
   */
  zoneEarned?: boolean;
  /** earning it in the Dust Basin does not carry over: every later zone's level has to be reached (Weather Engine) */
  notFromBasin?: boolean;
  /** Frost Vi needed in the Frost Spine, where it differs from `unlock` */
  frostUnlock?: number;
  /** retired pieces that stay loadable from older saves but are not offered in the menu */
  hidden?: boolean;
  /** level within a leveled family (1 when not leveled) and the number of levels */
  level: number;
  levels: number;
}

export const GROUPS = [
  'Base Building',
  'Furnishing',
  'Power',
  'Water',
  'Industry',
  'Life',
  'Terraforming',
  'Logistics',
] as const;
const CATEGORY_GROUP: Record<string, string> = {
  power: 'Power',
  water: 'Water',
  industry: 'Industry',
  life: 'Life',
  terraform: 'Terraforming',
  logistics: 'Logistics',
  decor: 'Furnishing',
};

const PIECE_INFO: Record<PieceType, { cost: Cost; text: string }> = {
  dome: {
    cost: { scrap: 10, silica: 6 },
    text: 'A pressurised dome. The hub of any habitat.',
  },
  room: {
    cost: { scrap: 14, alloy: 4 },
    text: 'A large module with room for benches, lockers and machines.',
  },
  corridor: { cost: { scrap: 6 }, text: 'A short sealed passage that joins two modules.' },
  junction: { cost: { scrap: 5 }, text: 'A four-way connector for branching your base.' },
  greenhouse: {
    cost: { scrap: 12, silica: 14, fiber: 4 },
    text: 'A glazed hall for sheltering soil and seedlings from the dust.',
  },
  airlock: {
    cost: { scrap: 10, alloy: 4, circuit: 1 },
    text: 'A sealed chamber that keeps the dust out of your base.',
  },
  door: {
    cost: { scrap: 3, alloy: 1 },
    text: 'A sliding door. Add it to an outside wall; rooms that touch open into each other on their own.',
  },
  window: {
    cost: { scrap: 4, silica: 7 },
    text: 'A glazed window for an outside wall, so you can see the basin from inside. Long walls take more than one.',
  },
};

interface FamilyInfo {
  cost: Cost;
  /** Vi to unlock; one value per level for leveled families */
  unlock: number | number[];
  text: string;
  /** leveled families whose levels are different machines: one description / level 1 cost per level */
  levelText?: string[];
  levelCost?: Cost[];
  requires?: string;
  frostUnlock?: number;
  notFromBasin?: boolean;
  drownedOnly?: boolean;
  /** levels from this one up are offered from the Frost Spine on (Recipe.fromFrost) */
  frostFrom?: number;
  /** levels from this one up are higher levels (Recipe.zoneEarned); their cost is in `highCost`, as written */
  highFrom?: number;
  highCost?: Cost[];
  /** the cost is as written: not divided by COST_DIVISOR (the Frost Spine plan gives whole counts) */
  exact?: boolean;
  /** added to the cost as written, after it is worked out */
  extraCost?: Cost;
  /**
   * `unlock` is Frost Spine Vi: not offered in the Dust Basin, open from the start in the zones after the Frost Spine,
   * and a blueprint carried out of the basin does not count (Recipe.frostGate)
   */
  frostGate?: boolean;
}
/** Level 1 cost; higher levels scale it up (see `scaleCost`). */
const FAMILIES: Record<string, FamilyInfo> = {
  grass: {
    cost: { scrap: 4, silica: 2, cell: 1 },
    unlock: [0, 2_000, 50_000, 1_200_000, 6_000_000],
    text: 'Sprays a radius of ground with hardy grass. Higher levels reach further.',
    highFrom: 5,
    highCost: [{ alloy: 6, silica: 4, circuit: 3, cell: 2, copper_cable: 3, memory_core: 1 }],
  },
  flower: {
    cost: { scrap: 5, circuit: 1, seed: 2 },
    unlock: [2_000, 50_000, 250_000, 4_000_000, 10_000_000],
    text: 'Scatters flowers over its radius. Takes Berry Seeds to build; higher levels take rarer materials.',
    highFrom: 5,
    highCost: [{ alloy: 8, circuit: 4, seed: 4, latex: 3, copper_cable: 3, memory_core: 2 }],
  },
  storage: {
    cost: { scrap: 6, alloy: 1 },
    unlock: [0, 2_000, 250_000],
    text: 'A locker for spare resources. Crafting draws from nearby storage.',
  },
  solar_panel: {
    cost: { scrap: 5, silica: 6, circuit: 1 },
    unlock: 0,
    text: "Level 1 generator. Adds 10 kW to this zone's energy budget.",
  },
  solar_cell_array: {
    cost: { alloy: 6, silica: 14, circuit: 3 },
    unlock: 10_000,
    text: "Level 2 generator. A bank of high-yield cells: adds 32 kW to this zone's energy budget.",
  },
  wind_turbine: {
    cost: { scrap: 12, alloy: 3, circuit: 2 },
    unlock: LATER_ZONE,
    frostUnlock: 10_000,
    text: 'Level 3 generator (80 kW). Power from the steady wind.',
  },
  // ---- the Drowned City (Matt approved the plan, 2026-12-26) ----
  raft: {
    cost: { float_foam: 4, scrap: 3, alloy: 1 },
    exact: true,
    unlock: 0,
    drownedOnly: true,
    text: 'A paddle-wheel Raft. Place it on open water, step on and take the helm with E. It goes 3.5 m a second and rides the tide.',
  },
  skiff: {
    cost: { alloy: 3, circuit: 1, cell: 1, float_foam: 2, copper_cable: 2 },
    exact: true,
    unlock: 300_000,
    drownedOnly: true,
    text: 'A quick electric boat with a seat: 10 m a second, for the far side of the city. Charged from its own cell, so it needs no power.',
  },
  float_deck: {
    cost: { float_foam: 4, scrap: 2 },
    exact: true,
    unlock: 10_000,
    drownedOnly: true,
    text: 'A platform you can build your base on. It rides the tide. Decks fit edge to edge, and whatever stands on one moves with it.',
  },
  tide_wheel: {
    cost: { alloy: 4, circuit: 2, copper_cable: 4 },
    exact: true,
    unlock: 10_000,
    drownedOnly: true,
    text: 'A floating wheel that turns the tide into 400 kW. It stands only in the canal or at the sea gates.',
  },
  drain_pump: {
    cost: { alloy: 3, circuit: 1, copper_cable: 2, float_foam: 2 },
    exact: true,
    unlock: [10_000, 2_000_000],
    drownedOnly: true,
    text: 'Pumps the floodwater clean and away, raising Water and Soil. It stands at the water’s edge or on a Float Deck. Uses 6 kW.',
    levelText: [
      'Pumps the floodwater clean and away, raising Water and Soil. It stands at the water’s edge or on a Float Deck. Uses 6 kW.',
      'A twin intake and a governed flywheel: half as much again as the Drain Pump. Uses 9 kW.',
    ],
    highFrom: 2,
    highCost: [{ alloy: 6, circuit: 3, cell: 2, copper_cable: 4, float_foam: 3 }],
  },
  air_bell: {
    cost: { alloy: 2, silica: 3, latex: 1 },
    exact: true,
    unlock: 10_000,
    drownedOnly: true,
    text: 'Sits on a drowned floor and refills your air within 6 m: an outpost for long dives. Needs no power.',
  },
  // ---- Frost Spine (Matt, 2026-12-25). Each heater warms only the ground within its reach; walls do not help ----
  ember_stove: {
    cost: { scrap: 3, clay: 2, alloy: 1, emberstone: 2 },
    exact: true,
    unlock: 0,
    frostFrom: 1,
    text: 'A stove that burns Emberstone. Warms everything within 6 m, indoors or out, and needs no power. Take it apart and you get all of it back, so it can travel with you.',
  },
  radiant_heater: {
    cost: { alloy: 3, circuit: 1, emberstone: 2, frost_lichen: 2 },
    exact: true,
    unlock: 50_000,
    frostFrom: 1,
    text: 'An electric dish heater that warms everything within 12 m. Uses 4 kW.',
  },
  thermal_tower: {
    cost: { alloy: 4, circuit: 2, emberstone: 3, ice_core: 3, titanium: 1 },
    exact: true,
    unlock: 500_000,
    frostFrom: 1,
    text: 'A tall heat mast that warms everything within 25 m. Uses 10 kW.',
  },
  thaw_engine: {
    cost: { alloy: 6, circuit: 3, emberstone: 4, ice_core: 4, titanium: 4 },
    exact: true,
    unlock: 2_000_000,
    frostFrom: 1,
    text: 'A great engine that warms everything within 50 m and melts the snow around it. Uses 20 kW.',
  },
  core_drill: {
    cost: { scrap: 4, alloy: 3, circuit: 2, emberstone: 2 },
    exact: true,
    unlock: 50_000,
    frostFrom: 1,
    text: 'Bores into the glacier and racks an Ice Core every minute and a half. It can only stand on the ice. Uses 5 kW.',
  },
  melt_tower: {
    cost: { alloy: 3, circuit: 1, emberstone: 3, frost_lichen: 2 },
    exact: true,
    unlock: 50_000,
    frostFrom: 1,
    text: 'Melts the snow around it and returns water to the land, so it only works in the Frost Spine. It freezes up unless a heater reaches it. Uses 4 kW.',
  },
  hydro_wheel: {
    cost: { scrap: 16, alloy: 4 },
    unlock: LATER_ZONE,
    text: 'Level 5 generator (400 kW). Turns flowing water into power.',
  },
  geothermal_plant: {
    cost: { alloy: 12, scrap: 20, circuit: 5 },
    unlock: LATER_ZONE,
    text: 'Level 6 generator (850 kW). Taps heat from deep rock.',
  },
  biomass_burner: {
    cost: { scrap: 10, clay: 6, alloy: 2 },
    unlock: LATER_ZONE,
    text: 'Level 4 generator (180 kW). Burns plant waste for power.',
  },
  fuel_cell_stack: {
    cost: { alloy: 8, polymer: 4, circuit: 3 },
    unlock: LATER_ZONE,
    text: 'Level 7 generator (1800 kW). Clean power from chemical fuel.',
  },
  battery: {
    cost: { scrap: 6, alloy: 2, cell: 2 },
    unlock: LATER_ZONE,
    text: 'Stores surplus power for the night.',
  },
  lithium_battery: {
    cost: { alloy: 6, cell: 5, polymer: 3 },
    unlock: LATER_ZONE,
    text: 'A dense battery that holds far more charge.',
  },
  beacon: {
    cost: { scrap: 7, alloy: 3 },
    unlock: 0,
    text: 'A light post you can name and colour (E). Worn, the Compass shows it on its strip. Needs no power.',
  },
  pylon: {
    cost: { scrap: 3, alloy: 1 },
    unlock: LATER_ZONE,
    text: 'Carries power between machines across open ground.',
  },
  well_pump: {
    cost: { scrap: 12, alloy: 2, circuit: 1 },
    unlock: 10_000,
    text: 'Draws water up from deep beneath the basin.',
  },
  water_condenser: {
    // sea glass is not shrunk: exactly 3, found only around the Lantern (see SEA_GLASS_COST)
    cost: { scrap: 10, silica: 4, circuit: 1 },
    unlock: 0,
    text: 'Wrings drinking water out of the air into Water Flasks: open it to take them. Needs Sea Glass, found only around the Lantern.',
  },
  extractor: {
    cost: { scrap: 12, alloy: 2, circuit: 1 },
    unlock: [0, 2_000, 50_000],
    text: "Digs basic resources out of the ground into its slots. Level 1 finds random basics, level 2 mostly the basin's commonest (scrap), level 3 lets you choose. Turning the ground over also adds a little Soil. Near the Lantern it also digs Sea Glass, near the Pumphouse Cobalt Ore.",
  },
  destroyer: {
    // cobalt is not shrunk: exactly 3, found only around the Pumphouse (see COBALT_COST)
    cost: { scrap: 10, alloy: 4, circuit: 2 },
    unlock: 0,
    text: 'Shreds whatever you put in it when you press its button. Turn on "Destroy when full" and it empties itself whenever its slots fill up. Needs Cobalt Ore, found only around the Pumphouse.',
  },
  drone_dock: {
    // Matt, 2026-12-27: a bit more than an Extractor line, and it brings its first two drones with it
    cost: { alloy: 8, circuit: 4, polymer: 4, cell: 2 },
    unlock: [2_000_000, 8_000_000],
    text: 'Comes with 2 drones and holds up to 25. Switch on "Drones collect" on a machine and set what a locker holds: they carry 3 at a time, and keep Assemblers and Compost Bins supplied.',
    levelText: [
      'Comes with 2 drones and holds up to 25. Switch on "Drones collect" on a machine and set what a locker holds: they carry 3 at a time, and keep Assemblers and Compost Bins supplied.',
      'Faster drones that carry 6 at a time.',
    ],
    exact: true,
    highFrom: 2,
    highCost: [{ alloy: 6, circuit: 3, cell: 2, copper_cable: 3, memory_core: 2 }],
  },
  assembler: {
    cost: { scrap: 14, alloy: 4, circuit: 3 },
    unlock: 50_000,
    text: 'Pick one part and it keeps making it, using materials within 3 m of it: from Storage lockers, Extractors, Water Condensers, Algae Towers, Compost Bins, other Assemblers and Grass Spreader grass. It stops when its own slots are full. With the Science Bench unlocked it makes its items too.',
  },
  workbench: {
    cost: { scrap: 8, silica: 2 },
    unlock: 0,
    text: 'Craft tools and parts from what you carry and what is stored nearby.',
  },
  menders_bench: {
    cost: { scrap: 10, alloy: 3, circuit: 2 },
    unlock: 50_000,
    text: 'Upgrade your gear and tools: bigger Packs, a faster and longer-reaching Reclaimer, a sharper Shovel.',
  },
  kitchen: {
    cost: { scrap: 10, alloy: 2, polymer: 2, circuit: 1 },
    unlock: 1_200_000,
    text: 'Cooks Honey from a Pollinator Hive with your crops into better food: Honey Berry Tarts, Honey-Roast Potatoes and Stuffed Gourds. They fill you up more, and leave you Well Fed: health drains half as fast for 10 minutes. Uses the storage right next to it.',
  },
  science_bench: {
    cost: { scrap: 10, alloy: 3, silica: 4, circuit: 2 },
    unlock: 50_000,
    text: 'A lab bench. Cultures Bacteria from Algae and a Water Flask, and mixes Fertilizer from Bacteria, plant fiber and compost for planting the Grow Cell Mk2 and building the Farm Plot. Uses the storage right next to it.',
  },
  compost_bin: {
    cost: { scrap: 5, clay: 3 },
    levelCost: [
      { scrap: 5, clay: 3 },
      { scrap: 14, clay: 7, alloy: 7, circuit: 4 },
    ],
    unlock: [0, 50_000],
    text: 'Rots plant fiber into compost for Grow Cells: 2 fiber makes 1 compost. Cut fiber from Grass Spreader grass with the Shovel.',
    levelText: [
      'Rots plant fiber into compost for Grow Cells: 2 fiber makes 1 compost. Cut fiber from Grass Spreader grass with the Shovel.',
      'Composts by itself: it cuts fiber from Grass Spreader grass within 6 m of it, with no seeds. 2 fiber makes 1 compost. It stops when its slots are full.',
    ],
    requires: 'grass',
  },
  grow_cell: {
    cost: { scrap: 8, silica: 6, fiber: 2 },
    unlock: 0,
    text: "A sheltered bed that grows berries, potatoes and gourds. Plant the crop's seed with 1 compost; harvests can return a seed.",
  },
  grow_cell_mk2: {
    cost: { scrap: 12, silica: 8, alloy: 3, circuit: 2 },
    unlock: 250_000,
    text: 'Two beds under one canopy that grow 30% faster than a Grow Cell and give 2 to 3 food per harvest. Each planting takes a seed and a Fertilizer instead of compost.',
  },
  farm_plot: {
    cost: { scrap: 14, clay: 10, fiber: 8, circuit: 2 },
    extraCost: { fertilizer: 4 },
    // Matt (2026-12-28): 2 MVi in the second zone
    unlock: 2_000_000,
    frostFrom: 1,
    frostGate: true,
    text: 'Four raised outdoor beds round an irrigation pump. Grows 30% faster than a Grow Cell and gives 2 to 3 food per bed. Building it takes 4 Fertilizer; planting takes only a seed.',
  },
  algae_tower: {
    cost: { scrap: 8, silica: 10, polymer: 2 },
    unlock: [10_000, 8_000_000],
    text: 'Spreads a damp algae crust over the ground and rocks within 14 m, clears the dust haze there, and grows Algae you can take out. Raises the air meter.',
    levelText: [
      'Spreads a damp algae crust over the ground and rocks within 14 m, clears the dust haze there, and grows Algae you can take out. Raises the air meter.',
      'Three columns timed by a Memory Core: half as much again as the Algae Tower, and it grows Algae twice as fast.',
    ],
    highFrom: 2,
    highCost: [{ alloy: 6, silica: 6, polymer: 3, circuit: 3, latex: 2, memory_core: 1 }],
  },
  fungal_bed: {
    cost: { clay: 8, fiber: 6, scrap: 3 },
    unlock: 50_000,
    text: 'Cultivates fungi that break dust into living soil.',
  },
  sapling_nursery: {
    cost: { scrap: 8, fiber: 8, seed: 3 },
    unlock: 250_000,
    text: 'Plants saplings within 16 m of itself that grow into trees: up to 12, one every 50 s. Grown trees drop seed pods now and then.',
  },
  pollinator_hive: {
    cost: { scrap: 8, fiber: 10, polymer: 3 },
    unlock: 1_200_000,
    text: 'Bees that work 20 m around the Hive once a Flower Bloomer stands in reach: they spread wildflowers, fill the Hive with Seeds and Honey for the Kitchen, and make Grow Cells and trees nearby grow faster.',
  },
  animal_habitat: {
    // Matt (2026-12-24): level 1 unlocks once the ground first greens (the 250k tier); level 2 is the Hen Coop
    cost: { scrap: 14, silica: 10, fiber: 12 },
    levelCost: [
      { scrap: 12, silica: 8, fiber: 12 },
      { scrap: 14, alloy: 4, fiber: 16, seed: 2 },
      { fiber: 20, alloy: 5, polymer: 3, seed: 3 },
      { scrap: 18, fiber: 24, alloy: 6, polymer: 4 },
    ],
    // level 3 is the Frost Spine's first habitat: 750k Vi there (Matt, 2027-01-01), written before that zone's x2
    unlock: [250_000, 1_200_000, 375_000, 4_000_000, 3_000_000, 5_000_000],
    // Matt (2026-12-27): Glimmer and Puffram (levels 3 and 4) belong to the second zone, not the Dust Basin
    frostFrom: 3,
    // levels 5 and 6 are the Drowned City's two companions, made from what the city gives
    highFrom: 5,
    highCost: [
      { float_foam: 4, copper_cable: 2, alloy: 2, fiber: 8 },
      { latex: 3, copper_cable: 2, alloy: 3, scrap: 6, fiber: 10, seed: 2 },
    ],
    levelText: [
      'A burrow warren for the first animals to return. Build it within 25 m of a Grass Spreader: one dune hopper moves in at once and three more join over time. They graze, hop about and sleep on its straw at night.',
      'A Hen Coop: dust hens peck about round it anywhere, lay Eggs and drop Feathers into its nest boxes for you to collect, and roost inside at night. One hen comes at once and three more join over time.',
      'A woven nest for Glimmer, a dog-sized companion, indoors or out. It follows you round the base, searches nearby and brings small finds home to the nest, lights your way after dark and curls up in it at night. One Glimmer only.',
      'A plank lean-to for Puffram, shy woolly grazers with curling horns. One comes at once and two more join over time. Each grows a full fleece in about 10 minutes: shear it by hand for 2 Wool. They sleep on the straw at night.',
      'A raft of salvaged timber for the Skerry, a seal that dives for salvage and drops it in the crate. It swims beside you, slaps the water over a sunken crate, barks when the tide turns and comes when you whistle (V). One Skerry only.',
      'A perch on a mast for the Skimsail, a little glider. Whistle (V) and it glides to you wherever you are: fill its satchel and it carries the lot to the Storage lockers within 50 m of its roost, like with like, then comes back to you. One Skimsail only.',
    ],
    text: 'A warren for the first animals to return: dune hoppers live 25 m around it once a Grass Spreader stands in reach. One comes out at once and more join over time, up to 4. They graze, hop about and sleep on its straw at night.',
  },
  breather: {
    cost: { scrap: 8, silica: 4, circuit: 2 },
    unlock: 0,
    text: 'Pumps breathable air around itself: your air refills inside its 12 m radius.',
  },
  mineral_spreader: {
    cost: { scrap: 10, clay: 6, circuit: 2 },
    unlock: 50_000,
    text: 'Spreads minerals that wake the soil.',
  },
  cloud_seeder: {
    cost: { alloy: 8, polymer: 5, circuit: 4 },
    unlock: 1_200_000,
    text: 'Seeds clouds so that rain can return.',
  },
  weather_engine: {
    cost: { alloy: 20, polymer: 12, circuit: 10 },
    unlock: 10_000_000,
    notFromBasin: true,
    text: 'Drives a whole weather system. Greatly speeds restoration.',
  },
  vi_screen: {
    cost: { scrap: 8, silica: 6, circuit: 2 },
    unlock: 0,
    text: 'A wall screen that shows air, water, soil and life, their Vi per second, and the total Vi.',
  },
  energy_screen: {
    cost: { scrap: 8, silica: 6, circuit: 2 },
    unlock: 0,
    text: "A wall screen that shows the zone's energy budget and what its machines draw.",
  },
  terra_scanner: {
    cost: { alloy: 10, circuit: 8, cell: 4 },
    unlock: 10_000,
    text: 'Sweeps the ground around it. Buried caches within 150 m show as a ripple you can dig up, and its screen gives the direction of unopened lockers and seed boxes.',
  },
  // ---- Furnishing (Matt, 2026-12-24): the base's furniture, lights and decorations ----
  bed: {
    cost: { scrap: 7, fiber: 7 },
    unlock: 0,
    text: 'A bunk for inside your base. Press E on it to wake up here after you black out instead of in the Vault.',
  },
  wall_lamp: {
    cost: { scrap: 4, silica: 4 },
    unlock: 0,
    text: 'A warm lamp for an inside wall. Press E to switch it on or off. Uses 1 kW while on.',
  },
  floor_lamp: {
    cost: { scrap: 5, silica: 4 },
    unlock: 0,
    text: 'A standing lamp with a fabric shade. Press E to switch it on or off. Uses 1 kW while on.',
  },
  light_post: {
    cost: { scrap: 8, alloy: 3, silica: 4 },
    unlock: 2_000,
    text: 'A tall outdoor light for paths and the ground around your base. Press E to switch it on or off. Uses 2 kW while on.',
  },
  table: {
    cost: { scrap: 7, alloy: 3 },
    unlock: 0,
    text: 'A sturdy work table.',
  },
  chair: {
    cost: { scrap: 4, fiber: 3 },
    unlock: 0,
    text: 'A padded chair.',
  },
  shelf: {
    cost: { scrap: 7, alloy: 3 },
    unlock: 0,
    text: 'Open shelves that stand against an inside wall.',
  },
  rug: {
    cost: { fiber: 10, clay: 3 },
    unlock: 2_000,
    text: 'A woven rug in Warden colours, dyed with clay. You can walk over it.',
  },
  fleece_rug: {
    cost: { wool: 4, clay: 1 },
    unlock: 4_000_000,
    frostFrom: 1,
    text: 'A deep, soft rug of Puffram wool in its own colours. You can walk over it.',
  },
  plant_pot: {
    cost: { clay: 5, seed: 2, compost: 2 },
    unlock: 2_000,
    text: 'A glazed pot with a seed planted in it. A leafy plant grows over the next few minutes.',
  },
  banner: {
    cost: { fiber: 7, clay: 3 },
    unlock: 2_000,
    text: 'A cloth banner with the Warden sprout, for an inside wall.',
  },
  log_frame: {
    cost: { scrap: 4, silica: 3, circuit: 1 },
    unlock: 0,
    text: 'A wall display that lists the Warden logs you have found.',
  },
};

/**
 * The cost tables above were written for stacks of 20. With one item per slot (items.MAX_STACK) the player carries
 * at most a few dozen things, so every base cost is divided by this and rounded (never below 1). Set it back to 1
 * when stacking returns.
 */
export const COST_DIVISOR = 3.5;
function shrink(c: Cost): Cost {
  const out: Cost = {};
  for (const [k, v] of Object.entries(c)) out[k] = Math.max(1, Math.round(v / COST_DIVISOR));
  return out;
}

/**
 * Sea Glass (only found around the Lantern) goes into the Water Condenser and every later-tier machine
 * (Matt, 2026-12-23), so building past the first tier means trips out to the lighthouse. Exact counts, added after
 * COST_DIVISOR and level scaling: more for machines that unlock later. The Vi and Energy screens take 1 each
 * (Matt, 2026-12-23).
 */
export const SEA_GLASS_COST: Record<string, number> = { water_condenser: 3, vi_screen: 1, energy_screen: 1 };
export function seaGlassFor(id: string, unlock: number): number {
  if (SEA_GLASS_COST[id] !== undefined) return SEA_GLASS_COST[id];
  if (!Number.isFinite(unlock) || unlock < 10_000) return 0;
  if (unlock < 50_000) return 1;
  if (unlock < 250_000) return 2;
  if (unlock < 1_200_000) return 3;
  if (unlock < 4_000_000) return 4;
  return 5;
}

/**
 * Cobalt Ore (only found around the Pumphouse) goes into the Destroyer and the later-tier machines (Matt,
 * 2026-12-23). Like Sea Glass, exact counts added after COST_DIVISOR and level scaling. The Pumphouse lies further
 * round the ridge than the Lantern, so cobalt starts one tier later than sea glass.
 */
export const COBALT_COST: Record<string, number> = { destroyer: 3 };
export function cobaltFor(id: string, unlock: number): number {
  if (COBALT_COST[id] !== undefined) return COBALT_COST[id];
  if (!Number.isFinite(unlock) || unlock < 50_000) return 0;
  if (unlock < 250_000) return 1;
  if (unlock < 1_200_000) return 2;
  if (unlock < 4_000_000) return 3;
  return 4;
}

/** Cost grows with level: x1, x1.9, x2.8, ... rounded up. */
export function scaleCost(base: Cost, level: number): Cost {
  const m = 1 + (level - 1) * 0.9;
  const out: Cost = {};
  for (const [k, v] of Object.entries(base)) out[k] = Math.max(1, Math.ceil(v * m));
  return out;
}

export const RECIPES: Recipe[] = [];
export const RECIPE_BY_KEY = new Map<string, Recipe>();
function add(r: Recipe) {
  RECIPES.push(r);
  RECIPE_BY_KEY.set(r.key, r);
}
for (const t of PIECE_ORDER) {
  const info = PIECE_INFO[t];
  add({
    key: `piece:${t}`,
    kind: 'piece',
    type: t,
    label: PIECES[t].label,
    group: 'Base Building',
    description: info.text,
    cost: shrink(info.cost),
    unlock: 0,
    level: 1,
    levels: 1,
  });
}
const levelCount: Record<string, number> = {};
for (const d of Object.values(MACHINE_DATA))
  levelCount[d.family] = Math.max(levelCount[d.family] ?? 0, d.level || 1);
for (const [id, d] of Object.entries(MACHINE_DATA)) {
  const fam = FAMILIES[d.family];
  const level = d.level || 1;
  const u = fam?.unlock ?? 0;
  const gen = GENERATOR_LEVEL[id];
  const unlock =
    gen && gen > BASIN_GENERATOR_LEVELS
      ? LATER_ZONE
      : Array.isArray(u)
        ? (u[level - 1] ?? u[u.length - 1])
        : u;
  const high = !!fam?.highFrom && level >= fam.highFrom;
  const cost = high
    ? { ...fam!.highCost![level - fam!.highFrom!] }
    : fam?.exact
      ? { ...fam.cost }
      : fam?.levelCost
        ? shrink(fam.levelCost[level - 1] ?? fam.cost)
        : scaleCost(shrink(fam?.cost ?? { scrap: 10 }), level);
  // Sea Glass and Cobalt are Dust Basin materials: nothing made for a later zone asks for them
  const fromFrost = !!fam?.frostFrom && level >= fam.frostFrom;
  const local = fam?.drownedOnly || fromFrost || high;
  const glass = local ? 0 : seaGlassFor(d.family, unlock);
  if (glass > 0) cost.sea_glass = glass;
  const ore = local ? 0 : cobaltFor(d.family, unlock);
  if (ore > 0) cost.cobalt = ore;
  Object.assign(cost, fam?.extraCost);
  add({
    key: `machine:${id}`,
    kind: 'machine',
    type: id,
    label: d.label,
    group: CATEGORY_GROUP[d.category] ?? 'Logistics',
    description: fam?.levelText?.[level - 1] ?? fam?.text ?? d.label,
    cost,
    unlock,
    requires: fam?.requires,
    frostUnlock: fam?.frostUnlock,
    drownedOnly: fam?.drownedOnly,
    fromFrost,
    frostGate: fam?.frostGate,
    notFromBasin: fam?.notFromBasin,
    zoneEarned: high,
    hidden: RETIRED_MACHINES.has(id),
    level,
    levels: levelCount[d.family],
  });
}

export const pieceCost = (t: PieceType): Cost => RECIPE_BY_KEY.get(`piece:${t}`)!.cost;
export const machineCost = (t: string): Cost => RECIPE_BY_KEY.get(`machine:${t}`)?.cost ?? {};

export function canAfford(items: Items, cost: Cost): boolean {
  return Object.entries(cost).every(([k, v]) => (items[k] ?? 0) >= v);
}
export function spend(items: Items, cost: Cost): void {
  for (const [k, v] of Object.entries(cost)) items[k] = (items[k] ?? 0) - v;
}
export function refund(items: Items, cost: Cost): void {
  for (const [k, v] of Object.entries(cost)) items[k] = (items[k] ?? 0) + v;
}
/** Vi this blueprint needs in the zone the player is in. */
export const recipeUnlock = (r: Recipe): number => {
  if (r.frostGate && isDrowned()) return 0;
  return (isFrost() && r.frostUnlock !== undefined ? r.frostUnlock : r.unlock) * zoneViScale();
};
/** Whether the current zone has this blueprint at all (buildable now or later). */
export const inThisZone = (r: Recipe): boolean =>
  !r.hidden && (!r.fromFrost || !isBasin()) && (!(r.drownedOnly || r.zoneEarned) || isDrowned());
/**
 * Whether the build menu lists it. A later zone's things stay off until the player is there (Matt, 2026-12-28), even
 * ones already unlocked: the Wind Turbine shows in the Frost Spine and the zones after it, never in the Dust Basin.
 * `kept` is world.blueprints, `all` the debug unlock-all and free-build modes.
 */
export const inBuildMenu = (r: Recipe, kept: readonly string[] = [], all = false): boolean =>
  inThisZone(r) && (all || recipeUnlock(r) !== LATER_ZONE || (!isBasin() && kept.includes(r.key)));
export const isUnlocked = (r: Recipe, vi: number, all = false) => all || vi + 1e-9 >= recipeUnlock(r);

/** Why a recipe cannot be built yet, or null when it can (affordability aside). */
export function lockReason(
  r: Recipe,
  vi: number,
  builtFamilies: ReadonlySet<string>,
  all = false,
  /** blueprints unlocked in a zone already left (world.blueprints): they stay unlocked */
  kept?: readonly string[],
): string | null {
  if (all) return null;
  if (r.fromFrost && isBasin()) return 'Not until the Frost Spine';
  if ((r.drownedOnly || r.zoneEarned) && !isDrowned()) return 'Only in the Drowned City';
  const known = !r.zoneEarned && !r.frostGate && !!kept?.includes(r.key);
  if (recipeUnlock(r) === LATER_ZONE && !known) return 'Unlocks in a later zone';
  if (!isUnlocked(r, vi) && !known) return `Unlocks at ${formatViShort(recipeUnlock(r))}`;
  if (r.requires && !builtFamilies.has(r.requires))
    return `Build a ${MACHINE_DATA[`${r.requires}_1`]?.label ?? r.requires} first`;
  return null;
}
export const formatViShort = (v: number) =>
  v >= 1e6 ? `${+(v / 1e6).toFixed(2)} MVi` : v >= 1e3 ? `${+(v / 1e3).toFixed(1)} kVi` : `${v} Vi`;

/**
 * Blueprints that became buildable as the basin's Vi climbed from `from` to `to`: every menu recipe whose unlock
 * threshold lies in (from, to]. Things that start unlocked (0 Vi) and later-zone ones (Infinity) never show.
 * In threshold order, then menu order.
 */
export function unlockedBetween(from: number, to: number): Recipe[] {
  if (!(to > from)) return [];
  return RECIPES.filter(
    (r) =>
      inThisZone(r) &&
      Number.isFinite(recipeUnlock(r)) &&
      recipeUnlock(r) > 0 &&
      !isUnlocked(r, from) &&
      isUnlocked(r, to),
  ).sort((a, b) => recipeUnlock(a) - recipeUnlock(b));
}
