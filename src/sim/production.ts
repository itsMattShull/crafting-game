/**
 * What machines make while they run (Matt, 2026-12-17):
 * - Extractor levels 1-3 dig basic resources into their own slots (left click opens them). Level 1 finds random
 *   basics, level 2 mostly the basin's commonest resource (scrap), level 3 digs the one the player picks.
 * - The Compost Bin turns 2 plant fiber into 1 compost. The Mk2 also cuts that fiber itself from Grass Spreader grass
 *   within COMPOST_MK2_REACH (Matt, 2026-12-29).
 * - A Grass Spreader grows grass the player can cut with the Shovel for plant fiber.
 * - A Breather keeps the air breathable within its radius.
 * - Grow Cells grow their crop.
 * - The Water Condenser fills its slots with Water Flasks (left click or E opens them).
 * - Extractors near the Lantern also dig Sea Glass, and near the Pumphouse Cobalt Ore (Matt, 2026-12-23).
 * - A Pollinator Hive with a Flower Bloomer in reach spreads wildflowers, fills with Seeds and speeds growth nearby.
 * - The Destroyer takes anything and destroys what is in it at the press of a button, or by itself when its slots
 *   fill up if "Destroy when full" is on (Matt, 2026-12-23).
 * Pure data and maths: no DOM, no three.js.
 */
import { rollSeed, seedCount } from './seeds';
import { BASIC_RESOURCES, type Items } from './items';
import { addTo, roomFor, slotsUsed, takeFrom } from './inventory';
import { MACHINE_DATA } from './machine-defs';
import {
  CROP_STAGE_SECONDS,
  HABITAT_RADIUS,
  PLANT_POT_GROW,
  growerOf,
  bedsOf,
  isPetNest,
  machineBox,
  type Machine,
} from './machines';
import { isShed, stepShed } from './puffram';
import { HAUL_SLOTS, ROOST_SLOTS, isHaulOut, isRoost } from './companions';
import { hash2 } from './rng';
import { inCobaltZone, inSeaGlassZone } from './resources';
import { inEmberGround, inLichenGround, inTitaniumGround } from './frost-resources';
import { isBasin, isFrost, isDrowned } from './zone';
import { inCableGround, inCoreGround, inFoamGround, inLatexGround } from './drowned-resources';
import { NURSERY_RADIUS } from './grove';
import { heaterRadius } from './cold';
import { NEST_SLOTS, PET_SEARCH_RADIUS } from './pet';

export const EXTRACTOR_SLOTS = [4, 8, 12];
/** Seconds per item by level. */
export const EXTRACTOR_SECONDS = [60, 45, 30];
/** Level 1: the low-level basics at random. */
const L1_POOL: [string, number][] = [
  ['scrap', 1],
  ['silica', 1],
  ['clay', 1],
  ['water_crystal', 0.6],
  ['alloy', 0.4],
];
/** Level 2: mostly the Dust Basin's commonest ground resource (scrap). */
const L2_POOL: [string, number][] = [
  ['scrap', 6],
  ['silica', 1.5],
  ['clay', 1.2],
  ['alloy', 0.8],
  ['water_crystal', 0.5],
];
/**
 * What a level 3 Extractor can be set to dig (plus Sea Glass near the Lantern and Cobalt Ore near the Pumphouse, see
 * `extractChoices`).
 */
export const EXTRACT_CHOICES: readonly string[] = BASIC_RESOURCES;
/**
 * Landmark-only materials an Extractor also digs when it stands near their landmark, with their weight in the level 1
 * and level 2 pools.
 */
const ZONE_EXTRAS: {
  item: string;
  near: (x: number, z: number, seed: number) => boolean;
  weight: [number, number];
}[] = [
  // the landmark coordinates are the basin's: never in another zone
  { item: 'sea_glass', near: (x, z) => isBasin() && inSeaGlassZone(x, z), weight: [1, 1.5] },
  { item: 'cobalt', near: (x, z) => isBasin() && inCobaltZone(x, z), weight: [1, 1.5] },
  // Frost Spine: an Extractor standing in a material's own ground digs it too (Ice Cores are the Core Drill's)
  { item: 'emberstone', near: (x, z, seed) => isFrost() && inEmberGround(x, z, seed), weight: [1, 1.5] },
  { item: 'frost_lichen', near: (x, z, seed) => isFrost() && inLichenGround(x, z, seed), weight: [1, 1.5] },
  { item: 'titanium', near: (x, z) => isFrost() && inTitaniumGround(x, z), weight: [1, 1.5] },
  // the Drowned City, the same way
  { item: 'float_foam', near: (x, z) => isDrowned() && inFoamGround(x, z), weight: [1, 1.5] },
  { item: 'copper_cable', near: (x, z) => isDrowned() && inCableGround(x, z), weight: [1, 1.5] },
  { item: 'latex', near: (x, z) => isDrowned() && inLatexGround(x, z), weight: [1, 1.5] },
  { item: 'memory_core', near: (x, z) => isDrowned() && inCoreGround(x, z), weight: [0.3, 0.5] },
];
/** Everything a level 3 Extractor could be set to dig anywhere (for drawing their pictures ahead of time). */
export const allExtractChoices = (): string[] => [...EXTRACT_CHOICES, ...ZONE_EXTRAS.map((e) => e.item)];
/** The game's world seed: only the Frost Spine's shore line moves with it. */
const DEFAULT_SEED = 1337;
const zoneExtras = (m: Pick<Machine, 'x' | 'z'>, seed: number) =>
  ZONE_EXTRAS.filter((e) => e.near(m.x, m.z, seed));
/** What this level 3 Extractor may be set to dig: the basics, plus the material of the landmark it stands near. */
export function extractChoices(m: Pick<Machine, 'x' | 'z'>, seed = DEFAULT_SEED): readonly string[] {
  const extra = zoneExtras(m, seed);
  return extra.length ? [...EXTRACT_CHOICES, ...extra.map((e) => e.item)] : EXTRACT_CHOICES;
}

export const CONDENSER_SLOTS = 4;
/** Seconds the Water Condenser takes to fill one Water Flask. */
export const CONDENSER_SECONDS = 120;

/** The Core Drill on the glacier: an Ice Core every CORE_SECONDS into its rack. */
export const CORE_SLOTS = 4;
export const CORE_SECONDS = 90;
export const isCoreDrill = (m: Pick<Machine, 'type'>) => family(m) === 'core_drill';

/** Slots of the Destroyer. */
export const DESTROYER_SLOTS = 8;

/** Slots of the Assembler: what it has made waits here (sim/assembler.ts). */
export const ASSEMBLER_SLOTS = 8;

export const COMPOST_SLOTS = 6;
export const COMPOST_SECONDS = 45;
export const FIBER_PER_COMPOST = 2;
/** How far from its footprint a Compost Bin Mk2 reaches, to grass (and lockers), in metres. */
export const COMPOST_MK2_REACH = 6;

/** Grass Spreader cover radius by level (render/groundcover.ts draws the same disc). */
export const GRASS_RADIUS = [6, 10, 16, 24, 34];
/** Cuttable grass a spreader holds at most, by level, and the seconds it takes one cut to grow back. */
export const GRASS_CAP = [3, 5, 8, 12, 18];
export const GRASS_REGROW_SECONDS = 30;

/** A working Breather refills the player's air within this many metres. */
export const BREATHER_RADIUS = 12;

/**
 * Pollinator Hive (Matt, 2026-12-24): bees work a 20 m radius, but only while a Flower Bloomer stands inside it. Over
 * MEADOW_SECONDS they spread wildflowers out from the Bloomers until the whole radius is in flower; the Hive fills with
 * Seeds; Grow Cells and Nursery trees inside the radius grow POLLEN_BOOST times faster.
 * It also fills jars of Honey for the Kitchen (Matt, 2026-12-24): up to HIVE_HONEY_CAP beside HIVE_SEED_CAP Seeds.
 */
export const HIVE_RADIUS = 20;
export const HIVE_SEED_CAP = 5;
export const HIVE_HONEY_CAP = 3;
export const HIVE_SLOTS = HIVE_SEED_CAP + HIVE_HONEY_CAP;
export const HIVE_SEED_SECONDS = 240;
export const HIVE_HONEY_SECONDS = 360;
export const MEADOW_SECONDS = 900;
export const POLLEN_BOOST = 1.25;

/**
 * Animal Habitat (Matt, 2026-12-24): dune hoppers live in a HABITAT_RADIUS disc round it, but only while a Grass Spreader
 * stands inside that disc for them to graze. The first hopper comes out as soon as it works; one more joins every
 * HOPPER_SECONDS up to HOPPER_MAX. Without power or grass they stay in (render/habitat.ts draws them).
 */
export { HABITAT_RADIUS };
export const HOPPER_MAX = 4;
export const HOPPER_SECONDS = 180;

/**
 * Hen Coop (Matt, 2026-12-24): the level 2 Animal Habitat, built anywhere (no grass needed). The first hen comes as soon
 * as it works and one more every HEN_SECONDS up to HEN_MAX. Each hen lays an Egg every EGG_SECONDS and drops a Feather
 * every FEATHER_SECONDS into its nest boxes, so more hens fill it faster; Eggs and Feathers each have their own share of
 * the slots, like the Hive's seeds and honey. Hens live on without power but lay nothing (render/coop.ts draws them).
 */
export const HEN_MAX = 4;
export const HEN_SECONDS = 180;
export const COOP_EGG_CAP = 6;
export const COOP_FEATHER_CAP = 4;
export const COOP_SLOTS = COOP_EGG_CAP + COOP_FEATHER_CAP;
export const EGG_SECONDS = 360;
export const FEATHER_SECONDS = 600;

/**
 * Algae Tower (Matt, 2026-12-24): over CRUST_SECONDS a damp green-teal crust spreads out from the tower to
 * ALGAE_RADIUS, and the dust haze inside that radius thins. The lake only arrives later, so the tower needs no water;
 * once the lake reaches its radius the water there tints with algae too.
 */
export const ALGAE_RADIUS = 14;
export const CRUST_SECONDS = 300;
/** It also grows Algae you take out of it: one every ALGAE_SECONDS, up to ALGAE_SLOTS (Matt, 2026-12-24). */
export const ALGAE_SLOTS = 6;
export const ALGAE_SECONDS = 180;

/** Chance that a harvest also gives back a seed. */
export const SEED_RETURN_CHANCE = 0.6;
/** Chance that cutting grass with the Shovel also gives a seed. */
export const GRASS_SEED_CHANCE = 0.4;

export const family = (m: Pick<Machine, 'type'>) => MACHINE_DATA[m.type]?.family;
export const levelOfMachine = (m: Pick<Machine, 'type'>) => Math.max(1, MACHINE_DATA[m.type]?.level || 1);
export const isExtractor = (m: Pick<Machine, 'type'>) => family(m) === 'extractor';
export const isCompost = (m: Pick<Machine, 'type'>) => family(m) === 'compost_bin';
export const isBreather = (m: Pick<Machine, 'type'>) => family(m) === 'breather';
export const isGrassSpreader = (m: Pick<Machine, 'type'>) => family(m) === 'grass';
export const isCondenser = (m: Pick<Machine, 'type'>) => family(m) === 'water_condenser';
export const isDestroyer = (m: Pick<Machine, 'type'>) => family(m) === 'destroyer';
export const isHive = (m: Pick<Machine, 'type'>) => family(m) === 'pollinator_hive';
export const isBloomer = (m: Pick<Machine, 'type'>) => family(m) === 'flower';

/** The Flower Bloomers inside a Hive's radius (its bees need at least one). */
export function hiveFlowers(machines: readonly Machine[], hive: Pick<Machine, 'x' | 'z'>): Machine[] {
  return machines.filter((m) => isBloomer(m) && Math.hypot(m.x - hive.x, m.z - hive.z) < HIVE_RADIUS);
}
/** Working Hives with flowers to work. */
export function busyHives(machines: readonly Machine[]): Machine[] {
  return machines.filter((m) => isHive(m) && m.working && hiveFlowers(machines, m).length > 0);
}
/** Growth multiplier at (x, z): POLLEN_BOOST inside a busy Hive's radius, else 1. */
export function pollenAt(hives: readonly Machine[], x: number, z: number): number {
  for (const h of hives) if (Math.hypot(h.x - x, h.z - z) < HIVE_RADIUS) return POLLEN_BOOST;
  return 1;
}
/** The level 1 Animal Habitat (the dune hoppers' warren); level 2 is the Hen Coop. */
export const isHabitat = (m: Pick<Machine, 'type'>) =>
  family(m) === 'animal_habitat' && levelOfMachine(m) === 1;
/** The Grass Spreaders inside a Habitat's radius (its hoppers need at least one to graze). */
export function habitatGrass(machines: readonly Machine[], hab: Pick<Machine, 'x' | 'z'>): Machine[] {
  return machines.filter((m) => isGrassSpreader(m) && Math.hypot(m.x - hab.x, m.z - hab.z) < HABITAT_RADIUS);
}
/** Hoppers living round this Habitat (0 until it has worked with grass in reach). */
export const hoppersOf = (m: Pick<Machine, 'hoppers'>) => Math.min(HOPPER_MAX, m.hoppers ?? 0);
/** The level 2 Animal Habitat: the Hen Coop. */
export const isCoop = (m: Pick<Machine, 'type'>) => family(m) === 'animal_habitat' && levelOfMachine(m) === 2;
export const hensOf = (m: Pick<Machine, 'hens'>) => Math.min(HEN_MAX, m.hens ?? 0);
export const isAlgae = (m: Pick<Machine, 'type'>) => family(m) === 'algae_tower';
/** How far a tower's crust has spread, 0..1. */
export const crustOf = (m: Pick<Machine, 'crust'>) => Math.min(1, (m.crust ?? 0) / CRUST_SECONDS);
export const isAssembler = (m: Pick<Machine, 'type'>) => family(m) === 'assembler';

/**
 * Grass Spreaders whose grass comes within `reach` of machine `m`'s footprint, nearest first. The spreader itself may
 * stand much further off; its grass lies on whatever ground is there, so heights are not compared.
 */
export function grassWithin(
  m: Pick<Machine, 'type' | 'x' | 'y' | 'z' | 'rot'> & { id?: number },
  machines: readonly Machine[],
  reach: number,
): Machine[] {
  const b = machineBox(m);
  return machines
    .filter((x) => x.id !== m.id && isGrassSpreader(x))
    .map((x) => ({
      x,
      d: Math.hypot(Math.max(0, Math.abs(x.x - b.cx) - b.hx), Math.max(0, Math.abs(x.z - b.cz) - b.hz)),
    }))
    .filter((p) => p.d < GRASS_RADIUS[levelOfMachine(p.x) - 1] + reach)
    .sort((p, q) => p.d - q.d || p.x.id - q.x.id)
    .map((p) => p.x);
}
export const isCompostMk2 = (m: Pick<Machine, 'type'>) => isCompost(m) && levelOfMachine(m) >= 2;
/** Whole cuts of grass ready across `spreaders`. */
export const grassReady = (spreaders: readonly Machine[]) =>
  spreaders.reduce((s, g) => s + Math.floor(g.grass ?? 0), 0);

/** Slots of a producing machine's container (0 when it has none). */
export function producerSlots(m: Pick<Machine, 'type'>): number {
  if (isExtractor(m)) return EXTRACTOR_SLOTS[levelOfMachine(m) - 1] ?? EXTRACTOR_SLOTS[0];
  if (isCompost(m)) return COMPOST_SLOTS;
  if (isCondenser(m)) return CONDENSER_SLOTS;
  if (isCoreDrill(m)) return CORE_SLOTS;
  if (isDestroyer(m)) return DESTROYER_SLOTS;
  if (isHive(m)) return HIVE_SLOTS;
  if (isCoop(m)) return COOP_SLOTS;
  if (isPetNest(m.type)) return NEST_SLOTS;
  if (isHaulOut(m.type)) return HAUL_SLOTS;
  if (isRoost(m.type)) return ROOST_SLOTS;
  if (isAlgae(m)) return ALGAE_SLOTS;
  if (isAssembler(m)) return ASSEMBLER_SLOTS;
  return 0;
}
/**
 * May the player put `id` into this machine? (Extractors, the Condenser and the Assembler are take-only; the Compost Bin takes fiber;
 * the Destroyer takes anything.)
 */
export function acceptsInput(m: Pick<Machine, 'type'>, id: string): boolean {
  return (isCompost(m) && id === 'fiber') || isDestroyer(m);
}

/**
 * Destroy everything in a Destroyer's slots: returns how many items went (0 when it is empty or has no power).
 * `m.made` counts every item it has ever destroyed, so the game can hear each crunch.
 */
export function destroyContents(m: Machine, boxes: Record<string, Items>): number {
  const box = boxes[`machine:${m.id}`];
  if (!isDestroyer(m) || !m.working || !box) return 0;
  let n = 0;
  for (const k of Object.keys(box)) {
    n += Math.max(0, box[k]);
    delete box[k];
  }
  if (n > 0) m.made = (m.made ?? 0) + n;
  return n;
}
/** Are all of a Destroyer's slots taken? */
export function destroyerFull(m: Machine, boxes: Record<string, Items>): boolean {
  const box = boxes[`machine:${m.id}`];
  return !!box && slotsUsed(box) >= DESTROYER_SLOTS;
}

function pick(pool: [string, number][], r: number): string {
  const total = pool.reduce((s, [, w]) => s + w, 0);
  let x = r * total;
  for (const [id, w] of pool) if ((x -= w) < 0) return id;
  return pool[pool.length - 1][0];
}

/** The next thing an Extractor digs up (deterministic from the seed, the machine and its count). */
export function extractorOutput(m: Machine, seed: number): string {
  const lvl = levelOfMachine(m);
  if (lvl >= 3 && m.choice && extractChoices(m, seed).includes(m.choice)) return m.choice;
  if (lvl >= 3) return 'scrap';
  const r = hash2(m.id * 7 + 3, m.made ?? 0, seed);
  const pool = lvl === 2 ? L2_POOL : L1_POOL;
  const extra = zoneExtras(m, seed).map((e): [string, number] => [e.item, e.weight[lvl - 1]]);
  return pick(extra.length ? [...pool, ...extra] : pool, r);
}

/** Advance every working machine's process by `dt` seconds. `boxes` holds machine containers by `machine:<id>`. */
export function stepProduction(
  machines: Machine[],
  boxes: Record<string, Items>,
  dt: number,
  growRate: number,
  seed: number,
) {
  const hives = busyHives(machines);
  for (const m of machines) {
    if (!m.working) continue;
    const grower = growerOf(m.type);
    if (grower) {
      // bees from a Hive nearby speed the crops up; the later growers are faster on their own too
      const boost = (hives.length ? pollenAt(hives, m.x, m.z) : 1) * grower.speed;
      for (const c of bedsOf(m))
        if (c) c.growth = Math.min(CROP_STAGE_SECONDS * 3, c.growth + dt * growRate * boost); // ripe crops wait
      continue;
    }
    const fam = family(m);
    if (fam === 'plant_pot') {
      m.growth = Math.min(PLANT_POT_GROW, (m.growth ?? 0) + dt * growRate);
    } else if (fam === 'grass') {
      const cap = GRASS_CAP[levelOfMachine(m) - 1] ?? GRASS_CAP[0];
      m.grass = Math.min(cap, (m.grass ?? 0) + dt / GRASS_REGROW_SECONDS);
    } else if (fam === 'extractor') {
      const lvl = levelOfMachine(m);
      const period = EXTRACTOR_SECONDS[lvl - 1] ?? EXTRACTOR_SECONDS[0];
      const box = (boxes[`machine:${m.id}`] ??= {});
      const next = extractorOutput(m, seed);
      // a full extractor waits with its next item ready
      m.progress = Math.min(period, (m.progress ?? 0) + dt);
      if (m.progress >= period && roomFor(next, producerSlots(m), box) > 0) {
        addTo(box, next, 1);
        m.made = (m.made ?? 0) + 1;
        m.progress = 0;
      }
    } else if (fam === 'core_drill') {
      const box = (boxes[`machine:${m.id}`] ??= {});
      // a full rack waits with the next core drilled
      m.progress = Math.min(CORE_SECONDS, (m.progress ?? 0) + dt);
      if (m.progress >= CORE_SECONDS && roomFor('ice_core', CORE_SLOTS, box) > 0) {
        addTo(box, 'ice_core', 1);
        m.made = (m.made ?? 0) + 1;
        m.progress = 0;
      }
    } else if (fam === 'water_condenser') {
      const box = (boxes[`machine:${m.id}`] ??= {});
      // a full condenser waits with its next flask ready
      m.progress = Math.min(CONDENSER_SECONDS, (m.progress ?? 0) + dt);
      if (m.progress >= CONDENSER_SECONDS && roomFor('water_flask', CONDENSER_SLOTS, box) > 0) {
        addTo(box, 'water_flask', 1);
        m.made = (m.made ?? 0) + 1;
        m.progress = 0;
      }
    } else if (fam === 'pollinator_hive') {
      // no flowers in reach: the bees stay in, nothing spreads and no seeds come
      if (!hives.includes(m)) {
        m.progress = 0;
        continue;
      }
      m.meadow = Math.min(MEADOW_SECONDS, (m.meadow ?? 0) + dt);
      const box = (boxes[`machine:${m.id}`] ??= {});
      // seeds and honey each have their own share of the slots, so a full load of one never stops the other
      m.progress = Math.min(HIVE_SEED_SECONDS, (m.progress ?? 0) + dt);
      if (
        m.progress >= HIVE_SEED_SECONDS &&
        seedCount(box) < HIVE_SEED_CAP &&
        roomFor('seed', HIVE_SLOTS, box) > 0
      ) {
        const made = (m.made ?? 0) + 1;
        addTo(box, rollSeed(hash2(m.id, made, seed + 41)), 1);
        m.made = made;
        m.progress = 0;
      }
      m.honey = Math.min(HIVE_HONEY_SECONDS, (m.honey ?? 0) + dt);
      if (
        m.honey >= HIVE_HONEY_SECONDS &&
        (box.honey ?? 0) < HIVE_HONEY_CAP &&
        roomFor('honey', HIVE_SLOTS, box) > 0
      ) {
        addTo(box, 'honey', 1);
        m.honey = 0;
      }
    } else if (isHabitat(m)) {
      // no grass in reach: no new hoppers (the ones already living here stay)
      if (habitatGrass(machines, m).length === 0) {
        m.progress = 0;
        continue;
      }
      if ((m.hoppers ?? 0) === 0) m.hoppers = 1;
      if (m.hoppers! >= HOPPER_MAX) {
        m.progress = 0;
        continue;
      }
      m.progress = (m.progress ?? 0) + dt;
      if (m.progress >= HOPPER_SECONDS) {
        m.hoppers = m.hoppers! + 1;
        m.progress = 0;
      }
    } else if (isCoop(m)) {
      if ((m.hens ?? 0) === 0) m.hens = 1;
      if (m.hens! >= HEN_MAX) m.progress = 0;
      else {
        m.progress = (m.progress ?? 0) + dt;
        if (m.progress >= HEN_SECONDS) {
          m.hens = m.hens! + 1;
          m.progress = 0;
        }
      }
      // every hen lays, so the timers run in hen-seconds; a full share waits with the next one ready
      const hens = hensOf(m);
      const box = (boxes[`machine:${m.id}`] ??= {});
      m.laying = Math.min(EGG_SECONDS, (m.laying ?? 0) + dt * hens);
      if (m.laying >= EGG_SECONDS && (box.egg ?? 0) < COOP_EGG_CAP && roomFor('egg', COOP_SLOTS, box) > 0) {
        addTo(box, 'egg', 1);
        m.made = (m.made ?? 0) + 1;
        m.laying = 0;
      }
      m.moult = Math.min(FEATHER_SECONDS, (m.moult ?? 0) + dt * hens);
      if (
        m.moult >= FEATHER_SECONDS &&
        (box.feather ?? 0) < COOP_FEATHER_CAP &&
        roomFor('feather', COOP_SLOTS, box) > 0
      ) {
        addTo(box, 'feather', 1);
        m.moult = 0;
      }
    } else if (isShed(m)) {
      stepShed(m, dt);
    } else if (fam === 'algae_tower') {
      m.crust = Math.min(CRUST_SECONDS, (m.crust ?? 0) + dt);
      const box = (boxes[`machine:${m.id}`] ??= {});
      if (roomFor('algae', ALGAE_SLOTS, box) <= 0) continue;
      // the Mk2's three columns grow it twice as fast
      m.progress = (m.progress ?? 0) + dt * levelOfMachine(m);
      if (m.progress >= ALGAE_SECONDS) {
        addTo(box, 'algae', 1);
        m.made = (m.made ?? 0) + 1;
        m.progress = 0;
      }
    } else if (fam === 'destroyer') {
      // "Destroy when full": a Destroyer that filled up while it had no power empties as soon as power is back
      if (m.autoDestroy && destroyerFull(m, boxes)) destroyContents(m, boxes);
    } else if (fam === 'compost_bin') {
      const box = (boxes[`machine:${m.id}`] ??= {});
      const held = box.fiber ?? 0;
      const grass = isCompostMk2(m) ? grassWithin(m, machines, COMPOST_MK2_REACH) : [];
      if (held + grassReady(grass) < FIBER_PER_COMPOST) {
        m.busy = false;
        m.progress = 0;
        continue;
      }
      // fiber leaving its slots makes room; composting grass alone needs a free one
      m.busy = held > 0 || roomFor('compost', COMPOST_SLOTS, box) > 0;
      if (!m.busy) continue;
      m.progress = (m.progress ?? 0) + dt;
      if (m.progress >= COMPOST_SECONDS) {
        // what is in its slots first, the rest cut from the grass (no seeds, unlike the Shovel)
        let left = FIBER_PER_COMPOST - takeFrom(box, 'fiber', FIBER_PER_COMPOST);
        for (const g of grass) {
          const cut = Math.min(left, Math.floor(g.grass ?? 0));
          g.grass = (g.grass ?? 0) - cut;
          left -= cut;
        }
        addTo(box, 'compost', 1);
        m.progress = 0;
        m.made = (m.made ?? 0) + 1;
      }
    }
  }
}

/** The working Breather whose radius covers (x, z), if any. */
export function breatherAt(machines: readonly Machine[], x: number, z: number): Machine | null {
  for (const m of machines)
    if (m.working && isBreather(m) && Math.hypot(m.x - x, m.z - z) < BREATHER_RADIUS) return m;
  return null;
}

/** The Drowned City's Air Bell: air to breathe this close, above or below the water, with no power. */
export const AIR_BELL_RADIUS = 6;
export function airBellAt(machines: readonly Machine[], x: number, y: number, z: number): Machine | null {
  for (const m of machines)
    if (m.type === 'air_bell' && Math.hypot(m.x - x, m.y + 1 - y, m.z - z) < AIR_BELL_RADIUS) return m;
  return null;
}

/** A Grass Spreader whose grass covers (x, z) and has a cut ready. */
export function cuttableGrassAt(machines: readonly Machine[], x: number, z: number): Machine | null {
  for (const m of machines) {
    if (!isGrassSpreader(m) || (m.grass ?? 0) < 1) continue;
    const r = GRASS_RADIUS[levelOfMachine(m) - 1] ?? GRASS_RADIUS[0];
    const d = Math.hypot(m.x - x, m.z - z);
    if (d < r && d > 1.2) return m;
  }
  return null;
}

/** How grown a Grass Spreader's grass is, 0 (all cut) to 1 (full): the rendered blades shrink and grow with it. */
export function grassFullness(m: Machine): number {
  const cap = GRASS_CAP[levelOfMachine(m) - 1] ?? GRASS_CAP[0];
  return Math.min(1, Math.max(0, (m.grass ?? 0) / cap));
}

/** Radius to draw on the ground for a machine type (Breather air, Grass Spreader cover, Nursery grove), or 0. */
export function groundRadius(type: string): number {
  const d = MACHINE_DATA[type];
  if (!d) return 0;
  if (heaterRadius(type)) return heaterRadius(type);
  if (d.family === 'breather') return BREATHER_RADIUS;
  if (d.family === 'air_bell') return AIR_BELL_RADIUS;
  if (d.family === 'grass') return GRASS_RADIUS[Math.max(1, d.level) - 1] ?? 0;
  if (d.family === 'sapling_nursery') return NURSERY_RADIUS;
  if (d.family === 'pollinator_hive') return HIVE_RADIUS;
  if (d.family === 'algae_tower') return ALGAE_RADIUS;
  if (d.family === 'animal_habitat' && (d.level || 1) === 1) return HABITAT_RADIUS;
  if (isPetNest(type)) return PET_SEARCH_RADIUS;
  return 0;
}
