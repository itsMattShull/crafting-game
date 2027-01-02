/**
 * Authoritative game state. Plain, JSON-serializable data only; no renderer, DOM or physics types.
 * All mutations go through commands so a server can later validate and replicate them.
 */
import { SEED_OF, rollSeed } from './seeds';
import {
  cutsFor,
  findPlacement,
  isWallPiece,
  isWindow,
  type Door,
  type PieceType,
  type Structure,
} from './build';
import {
  CROP_KINDS,
  cropStage,
  findMachinePlacement,
  isGrowCell,
  growerOf,
  bedsOf,
  setBed,
  levelOf,
  levelFits,
  type CropKind,
  type Machine,
  type MachineType,
  machinesInside,
  isPetNest,
} from './machines';
import {
  CRAFT_RECIPES,
  craftListed,
  GEAR_RECIPES,
  ITEMS,
  TOOL_PATTERN_LOG,
  TOOL_RECIPES,
  TOOL_UPGRADES,
  digLock,
  type CraftRecipe,
  type Items,
  type ToolId,
  craftLevel,
} from './items';
import { ASSEMBLER_RECIPES, assemblerSources, stepAssemblers } from './assembler';
import { cacheRevealed, stepScanners } from './scanner';
import { addTo, roomFor, slotsUsed, takeFrom } from './inventory';
import { arrange, layoutOf, type Slot } from './layout';
import { findResource } from './resources';
import { inventorySlots } from './survival';
import {
  applyConsumable,
  createPlayerState,
  isConsumable,
  respawnPlayer,
  type PlayerState,
} from './survival';
import { freeGearSlot, GEAR, sameGroupSlot } from '../data/gear';
import { canAfford, machineCost, pieceCost, refund, spend } from './recipes';

import { CACHE_SLOTS, cacheSites } from './caches';
import { MACHINE_DATA } from './machine-defs';
import {
  zoneFullVi,
  FACTORS,
  factorRates,
  factorsForTerraform,
  terraformFromVi,
  viTotal,
  zeroFactors,
  type Factors,
} from './vitality';
import { applyPower } from './energy';
import {
  busyHives,
  extractChoices,
  pollenAt,
  SEED_RETURN_CHANCE,
  GRASS_SEED_CHANCE,
  acceptsInput,
  destroyContents,
  destroyerFull,
  isAssembler,
  isDestroyer,
  isExtractor,
  producerSlots,
  stepProduction,
} from './production';
import { hash2 } from './rng';
import { pruneTrees, stepGroves, type GroveTree } from './grove';
import { BEACON_COLORS, BEACON_TYPE, cleanBeaconName, isBeacon, nextBeaconColor } from './beacons';
import { STORAGE_SLOTS, isStorage, nearbyStorage, storageSlots, usesNearby } from './nearby';
import { feedKey } from './assembler';
import {
  ANY_STOCK,
  DRONES_MAX,
  DRONES_WITH_DOCK,
  canCollect,
  dispatchDrones,
  dockContents,
  droneCount,
  idleDrones,
  isDroneDock,
  stepDrones,
} from './drones';
import { SNACK_SECONDS, WOOL_PER_FLEECE, WOOL_SECONDS, isShed, puffsOf, readyToShear } from './puffram';
import { cleanPetName, nestOf, strokePet, treatPet, whistlePet, type PetState } from './pet';
import { SATCHEL_SLOTS, isHaulOut, isRoost } from './companions';
import { haulOutOf, strokeSkerry, whistleSkerry, type SkerryState } from './skerry';
import {
  roostOf,
  sailCarrying,
  sailLockers,
  satchelKey,
  sendSail,
  strokeSail,
  whistleSail,
  type SailState,
} from './skimsail';
import { arkComplete, arkMissing, arkUnlocked, WARDEN_KEY, type ArkState } from './lore';
import { BED_TYPE, currentBed, isBed } from './bed';
import { ARRIVAL_CRATE_ID } from './frost-crate';
import { stepFrost } from './frost';
import { heightAt } from './terrain';
import { GROUND_REV } from './ground-migrate';
import { TIDE_RANGE, stepTide, tidePhase, waterLevelOf } from './drowned-water';
import { zoneSurge, idleMeltTowers } from './cold';
import { DECK_TYPE, floatY, isBoatType, mooringFor, stepFloating } from './floating';
import { regrowDrowned } from './drowned-resources';
import { isBasin, isDrowned, isFrost, setActiveZone, zoneOf, type ZoneId } from './zone';
import {
  ARK_HOLD,
  ARK_HOLD_SLOTS,
  PLATFORM_SITES,
  platformRecord,
  REFIT_COST,
  arkHere,
  canLaunch,
  freshTravel,
  missingOf,
  type TravelState,
} from './travel';
import { RECIPES, RECIPE_BY_KEY, inThisZone, lockReason, recipeUnlock } from './recipes';

export const SIM_DT = 1 / 60;

export interface WorldState {
  version: 1;
  seed: number;
  /** Which shape of the ground the saved heights stand on (sim/ground-migrate.ts). Older saves lack it. */
  ground?: number;
  tick: number;
  /** 0 = ruined and harsh, 1 = fully restored. Derived from Vi (sim/vitality.ts) for the visuals. */
  terraform: number;
  /** Vi earned per factor (air, water, soil, life); their sum is the Vitality Index. Older saves lack it. */
  factors?: Factors;
  structures: Structure[];
  /** Doors added onto wall sides; rooms that touch are joined without one. */
  doors: Door[];
  machines: Machine[];
  /** Drowned City: the Raft and the Skiff, and the Float Decks, riding the tide (sim/floating.ts). */
  boats?: Machine[];
  decks?: Machine[];
  /** the boat last steered: it drifts home if its owner blacks out */
  lastBoat?: number;
  /** Carried resources by item id (see items.ts). Building spends these. */
  items: Items;
  /** Survival meters and equipped gear. */
  player: PlayerState;
  /** Debug/creative: building costs nothing and nothing is refunded. */
  free?: boolean;
  /** Debug (?unlock=all): every Vi-gated recipe can be made now. Not saved. */
  unlockAll?: boolean;
  /** Harvested food by crop. */
  inventory: Record<CropKind, number>;
  /** Ids of scavenge caches already opened (see sim/caches.ts). */
  collected: number[];
  /** Contents of opened caches (`cache:<id>`) and storage machines (`machine:<id>`). */
  containers: Record<string, Items>;
  /** Keys of ground resources already reclaimed (see sim/resources.ts). */
  gathered: string[];
  /** Items lying on the ground (deconstruction refunds that did not fit in the pack). */
  drops: Drop[];
  /** Hand tools the player owns (hotbar). */
  tools: ToolId[];
  /** Multiplier on crop growth time (debug: ?grow=10). */
  growRate: number;
  nextId: number;
  /** Hour of day, 0..24. */
  time: number;
  /** Landmarks the player has reached (the opening to-do list). Optional: older saves lack it. */
  visited?: string[];
  /** Warden logs found (sim/lore.ts LogId). Optional: older saves lack it. */
  logs?: string[];
  /** Key items (the Warden Key): kept apart from the pack so they never take a slot or get left in a locker. */
  keys?: string[];
  /** The Vault Annex blast door has been unsealed with the Warden Key. */
  annexOpen?: boolean;
  /** Seed Ark materials delivered at the Launch Platform, and whether it is built. */
  ark?: ArkState;
  /**
   * Bags dropped where the player died, holding what was in the pack (contents in containers['bag:<id>']). A bag
   * goes away once it is emptied. Optional: older saves lack it.
   */
  bags?: Bag[];
  /**
   * How the player sorted each slot grid by drag and drop: item id per slot, keyed `pack` or a container key
   * (sim/layout.ts). Only an arrangement of the counts above; optional, older saves lack it.
   */
  layouts?: Record<string, (string | null)[]>;
  /** Caches a Terra Scanner has found (sim/scanner.ts): buried ones only show once they are here. Optional as above. */
  scanned?: number[];
  /** Hand tool upgrades fitted at the Mender's Bench (items.ts TOOL_UPGRADES). Optional as above. */
  upgrades?: string[];
  /** The Bed (a machine id) the player wakes at after blacking out; missing: bay 7 in the Vault. */
  bed?: number;
  /** Glimmer (sim/pet.ts): its name and where it is. Travels with the player; its nest belongs to a zone. */
  pet?: PetState;
  /** The Skerry and the Skimsail (sim/skerry.ts, sim/skimsail.ts): where they are. They stay in the Drowned City. */
  skerry?: SkerryState;
  skimsail?: SailState;
  /**
   * Set while the player is in another zone: the world's tick and the hour this one has been run up to, and its Vi when
   * the player left (so what it unlocked since is announced on the way back).
   */
  leftAt?: { tick: number; hour: number; vi: number };
  /** Time the zone ran without the player that has still to be replayed (sim/catchup.ts). */
  catchUp?: { seconds: number; hour: number; vi: number };
  /** Trees Sapling Nurseries planted (sim/grove.ts); grown ones outlive their Nursery. Optional: older saves lack it. */
  trees?: GroveTree[];
  /** Seconds spent in the Frost Spine since first landing (sim/frost.ts): times the Deep Cold surges. */
  coldClock?: number;
  /** Seconds spent in the Drowned City since first landing (sim/drowned-water.ts): times the tide. */
  tideClock?: number;
  /** The Drowned City's high-water level now: 0, easing down as restoration drains it. */
  drain?: number;
  /** The zone the per-zone fields above describe (sim/zone.ts). Missing: the Dust Basin. */
  zone?: ZoneId;
  /** The per-zone fields of the zones the player is not in (see `ZONE_KEYS`). */
  away?: Partial<Record<ZoneId, ZoneState>>;
  /** Blueprints unlocked in a zone already left (recipe keys and craft ids): they stay unlocked everywhere. */
  blueprints?: string[];
  /** Flights of the Seed Ark: where it stands, its refit and the landing platforms (sim/travel.ts). */
  travel?: TravelState;
}

/**
 * The fields that stay behind with a zone. Everything else in `WorldState` travels with the player: the pack, food,
 * gear, tools, upgrades, keys, logs, meters, the Ark and the clock. Containers keyed `ark:...` (the Ark's hold) and
 * the pack's layout travel too.
 */
export const ZONE_KEYS = [
  'terraform',
  'factors',
  'structures',
  'doors',
  'machines',
  'collected',
  'containers',
  'gathered',
  'drops',
  'visited',
  'bags',
  'layouts',
  'scanned',
  'bed',
  'trees',
  'coldClock',
  'tideClock',
  'drain',
  'boats',
  'decks',
  'skerry',
  'skimsail',
  'leftAt',
  'catchUp',
] as const;
export type ZoneState = Partial<Pick<WorldState, (typeof ZONE_KEYS)[number]>>;

/** A zone nobody has set foot in: no base, nothing opened or gathered, Vi at 0. */
function freshZone(): ZoneState {
  return {
    terraform: 0,
    factors: zeroFactors(),
    structures: [],
    doors: [],
    machines: [],
    collected: [],
    containers: {},
    gathered: [],
    drops: [],
    visited: [],
  };
}

/** Every blueprint the current zone's Vi has unlocked. */
function unlockedHere(state: WorldState): string[] {
  const vi = worldVi(state) + 1e-9;
  return [
    ...RECIPES.filter(
      (r) =>
        inThisZone(r) &&
        !r.zoneEarned &&
        !(r.notFromBasin && isBasin()) &&
        recipeUnlock(r) > 0 &&
        recipeUnlock(r) <= vi,
    ).map((r) => r.key),
    ...CRAFT_RECIPES.filter(
      (r) =>
        (!r.frostOnly || isFrost()) &&
        (!r.drownedOnly || isDrowned()) &&
        (r.unlock ?? 0) > 0 &&
        craftLevel(r) <= vi,
    ).map((r) => r.id),
  ];
}

/**
 * Work out again what the zones left behind have earned (world.blueprints), from their Vi at today's levels: raising a
 * level locks what no longer reaches it, and a zone that kept running while the player was away can open more. The zone
 * the player is in needs none of this: its Vi is read as it stands.
 */
export function refreshBlueprints(state: WorldState): void {
  const here = zoneOf(state);
  const earned = new Set<string>();
  for (const [id, zone] of Object.entries(state.away ?? {}) as [ZoneId, ZoneState][]) {
    if (!zone.factors) continue;
    setActiveZone(id);
    const there = { ...state, zone: id, factors: zone.factors };
    for (const key of unlockedHere(there)) earned.add(key);
  }
  setActiveZone(here);
  state.blueprints = [...earned];
}

/** Swap the world over to another zone, keeping the one left behind as it was. */
function travel(state: WorldState, to: ZoneId): boolean {
  const from = zoneOf(state);
  if (to === from) return false;
  state.leftAt = { tick: state.tick, hour: state.time, vi: worldVi(state) };
  const left: Record<string, unknown> = {};
  const here = state as unknown as Record<string, unknown>;
  const arrive = (state.away?.[to] ?? freshZone()) as Record<string, unknown>;
  for (const k of ZONE_KEYS) if (here[k] !== undefined) left[k] = here[k];
  // the Ark's hold and the pack's sorting come along
  const carried: Record<string, Items> = {};
  for (const [k, v] of Object.entries(state.containers)) if (k.startsWith('ark:')) carried[k] = v;
  const oldLayouts = state.layouts ?? {};
  left.containers = Object.fromEntries(Object.entries(state.containers).filter(([k]) => !(k in carried)));
  left.layouts = Object.fromEntries(
    Object.entries(oldLayouts).filter(([k]) => k !== PACK && !k.startsWith('ark:')),
  );
  for (const k of ZONE_KEYS) delete here[k];
  Object.assign(here, arrive);
  const gone = state.leftAt;
  if (gone) {
    const seconds = (state.catchUp?.seconds ?? 0) + (state.tick - gone.tick) * SIM_DT;
    // nothing is owed after a swap straight back, as when a flight's save fails
    if (seconds > 0 || worldVi(state) > gone.vi)
      state.catchUp = { seconds, hour: state.catchUp?.hour ?? gone.hour, vi: gone.vi };
    delete state.leftAt;
  }
  state.containers = { ...state.containers, ...carried };
  for (const [k, v] of Object.entries(oldLayouts))
    if (k === PACK || k.startsWith('ark:')) (state.layouts ??= {})[k] = v;
  (state.away ??= {})[from] = left as ZoneState;
  delete state.away[to];
  state.zone = to;
  setActiveZone(to);
  refreshBlueprints(state);
  return true;
}

/** What the player dropped on dying: lies where they fell until everything in it is taken back. */
export interface Bag {
  id: number;
  /** feet position where the player fell */
  x: number;
  y: number;
  z: number;
  /** world tick of the death, so the newest bag can be told apart */
  tick: number;
}

/** The layout key of the backpack grid (containers use their own keys, `cache:<id>` / `machine:<id>`). */
export const PACK = 'pack';
/** A slot in a grid: `inv` is PACK or a container key. */
export interface SlotRef {
  inv: string;
  slot: number;
}

export interface Drop {
  id: number;
  item: string;
  x: number;
  y: number;
  z: number;
}

/** Real seconds a full day/night cycle would take at daytime speed (24 game hours). */
export const DAY_SECONDS = 1200;
/**
 * Night is short (Matt, 2026-12-24: no sleeping through it, but about 5 real minutes of dark instead of 9). Between
 * NIGHT_FROM and NIGHT_TO (the sun well below the horizon) the clock runs NIGHT_SPEED times faster, easing in and out
 * over NIGHT_EASE hours so the stars do not jump. Dusk and dawn keep their daytime pace.
 */
export const NIGHT_FROM = 18.5;
export const NIGHT_TO = 5.5;
const NIGHT_EASE = 0.5;
export const NIGHT_SPEED = 1.89;
/** How many times faster than daytime the clock runs at `hour`. */
export function clockRate(hour: number): number {
  // hours into the night (wrapping past midnight); the night spans NIGHT_FROM .. 24 + NIGHT_TO
  const into = (((hour - NIGHT_FROM) % 24) + 24) % 24;
  const span = 24 - NIGHT_FROM + NIGHT_TO;
  if (into >= span) return 1;
  const edge = Math.min(into, span - into);
  const k = Math.min(1, edge / NIGHT_EASE);
  return 1 + (NIGHT_SPEED - 1) * k;
}

export type Command =
  | { type: 'setTerraform'; value: number }
  /** Placement is re-derived and validated from the aim point, so a server can run the same command. */
  | { type: 'place'; piece: PieceType; aimX: number; aimZ: number; variant: number; rot: number }
  | { type: 'remove'; id: number }
  | { type: 'removeDoor'; id: number }
  | { type: 'toggleDoor'; id: number }
  | { type: 'placeMachine'; machine: MachineType; aimX: number; aimZ: number; rot: number }
  | { type: 'removeMachine'; id: number }
  /** Swap a Grass Spreader / Flower Bloomer / Storage for its next (+1) or previous (-1) level. */
  | { type: 'levelMachine'; id: number; delta: number }
  | { type: 'toggleMachine'; id: number }
  /** Wake up at this Bed from now on after blacking out. */
  | { type: 'setBed'; id: number }
  /** Switch a lamp on or off. */
  | { type: 'toggleLamp'; id: number }
  /** Plant the first empty bed (or `bed`). */
  | { type: 'plantCrop'; id: number; crop: CropKind; bed?: number }
  | { type: 'harvest'; id: number }
  | { type: 'setTime'; hour: number }
  | { type: 'equipGear'; id: string }
  | { type: 'unequipGear'; slot: number }
  | { type: 'useItem'; id: string }
  /** Open a scavenge cache for the first time: its loot (from the seed) becomes the cache's contents. */
  | { type: 'openCache'; id: number }
  /** Move one item between the pack and a container (`take` = container to pack). */
  /**
   * Move one item between the pack and a container (`take` = container to pack). For a machine that uses nearby
   * storage, `from: 'near'` puts the item in from its nearest linked locker instead of the pack, and a take that does
   * not fit in the pack goes into a linked locker.
   */
  | { type: 'transfer'; container: string; id: string; dir: 'take' | 'put'; from?: 'near' }
  /** Everything out of a cache, locker, machine or dropped bag into the pack, in slot order, as far as it fits. */
  | { type: 'takeAll'; container: string }
  /**
   * Drag and drop: move what is in slot `from` to slot `to`. In the same grid the two slots swap. Between the pack
   * and a container the item moves over, and if `to` holds a different item the two swap sides (when the container
   * would not take that item, the dragged one goes to the first empty slot instead).
   */
  | { type: 'moveItem'; from: SlotRef; to: SlotRef }
  | { type: 'craftTool'; tool: ToolId }
  /** Craft passive gear in the backpack: equipped at once when a gear slot is free, else put in the pack. */
  | { type: 'craftGear'; id: string }
  /**
   * Make one item at a Workbench or Mender's Bench (machine `machine`): the cost comes from the pack first, then from the Storage
   * lockers next to the bench; the item goes in the pack, or a locker next to the bench when the pack is full.
   */
  | { type: 'craftItem'; machine: number; id: string }
  /** Reclaim a ground resource into the pack. */
  | { type: 'gather'; key: string }
  | { type: 'pickupDrop'; id: number }
  /** The player reached a landmark. */
  | { type: 'visit'; id: string }
  /** Pick what a level 3 Extractor digs. */
  | { type: 'setExtractorChoice'; id: number; item: string }
  /** Pick the part an Assembler keeps making (null: stop). */
  | { type: 'setAssembler'; id: number; item: string | null }
  /** Turn a machine's "Drones collect" switch on or off. */
  | { type: 'setCollect'; id: number; on: boolean }
  /** What drones keep in a locker: an item, 'any', or nothing (null), which they leave alone. */
  | { type: 'setStock'; id: number; item: string | null }
  /** Move drones from the pack into a Drone Dock, one or as many as fit. */
  | { type: 'loadDrone'; id: number; all?: boolean }
  /** Take one waiting drone out of a dock into the pack (the two it came with stay). */
  | { type: 'unloadDrone'; id: number }
  /**
   * Cut a Grass Spreader's grass with the Shovel: one plant fiber into the pack, and sometimes a seed. `at` is the
   * spot that was cut, where the seed lands if the pack has no room for it.
   */
  | { type: 'cutGrass'; id: number; at?: [number, number, number] }
  /** Press a Destroyer's button: everything in its slots is destroyed (needs power). */
  | { type: 'destroyItems'; id: number }
  /** Turn a Destroyer's "Destroy when full" on or off. */
  | { type: 'setAutoDestroy'; id: number; on: boolean }
  /** Name and colour a beacon (an empty name goes back to "Beacon N"). */
  | { type: 'setBeacon'; id: number; label?: string; color?: number }
  /** Unseal the Vault Annex blast door (needs the Warden Key). */
  | { type: 'openAnnex' }
  /** Hand over every Seed Ark material in the pack that the Ark still needs (needs the Ark unlocked). */
  | { type: 'deliverArk' }
  /** Put the Seed Ark together once every material is delivered. */
  | { type: 'buildArk' }
  /**
   * The player died at (x, y, z) (feet): everything in the pack goes into a bag left there, and the player wakes
   * with fresh meters (Health and Water at RESPAWN_VITALS). Gear, hand tools, key items and logs are kept.
   */
  | { type: 'die'; x: number; y: number; z: number }
  /** Take as much out of a dropped bag as fits in the pack. */
  | { type: 'takeBag'; id: number }
  /** Move to another zone: this one's base and finds stay behind (`ZONE_KEYS`), the pack and gear come along. */
  | { type: 'travel'; zone: ZoneId }
  /** The Seed Ark leaves for another zone (before `travel`): needs it here, refitted and, for the frost, 8 slots free. */
  | { type: 'launchArk'; to: ZoneId }
  /** The flight that was under way has landed. */
  | { type: 'arriveArk' }
  /** Hand over refit parts from the pack and the Ark's hold; the last one fits the Ark out to leave again. */
  | { type: 'refitArk' }
  /** Hand over materials from the pack for this zone's landing platform; the last one finishes it. */
  | { type: 'deliverPlatform' }
  /** E on Glimmer: take what it carries, else stroke it (again for a belly rub). */
  | { type: 'shearPuff'; id: number; index: number }
  | { type: 'feedPuff'; id: number; index: number }
  | { type: 'petStroke' }
  | { type: 'petWhistle' }
  | { type: 'skerryStroke' }
  | { type: 'skerryWhistle' }
  | { type: 'sailWhistle' }
  | { type: 'sailStroke' }
  | { type: 'sailSend' }
  | { type: 'sailUnload' }
  /** One Berry from the food in the pack. */
  | { type: 'petTreat' }
  | { type: 'petName'; name: string };

const FOOD = new Set(['berry', 'potato', 'gourd']);
/** What planting one bed of a grower takes: the crop's seed, and the grower's feed if it has one. */
export function plantCost(type: string, crop: CropKind): Items {
  const feed = growerOf(type)?.feed;
  return { [SEED_OF[crop]]: 1, ...(feed ? { [feed]: 1 } : {}) };
}
export { STORAGE_SLOTS };

/** How many more of `id` the backpack can take. Food (in `inventory`) shares the pack's slots. */
export function packRoom(state: WorldState, id: string): number {
  const cap = inventorySlots(state.player);
  const inv = state.inventory as Record<string, number>;
  return FOOD.has(id) ? roomFor(id, cap, inv, state.items) : roomFor(id, cap, state.items, inv);
}
/** Puts up to `n` of `id` in the pack; returns how many fit. */
export function giveToPack(state: WorldState, id: string, n: number): number {
  const k = Math.min(n, packRoom(state, id));
  if (k <= 0) return 0;
  if (FOOD.has(id)) (state.inventory as Record<string, number>)[id] += k;
  else addTo(state.items, id, k);
  return k;
}
function takeFromPack(state: WorldState, id: string, n: number): number {
  if (FOOD.has(id)) {
    const inv = state.inventory as Record<string, number>;
    const k = Math.min(inv[id] ?? 0, n);
    inv[id] -= k;
    return k;
  }
  return takeFrom(state.items, id, n);
}
/** Slots of a container key (opened cache or storage machine); 0 if it does not exist. */
export function containerSlots(state: WorldState, key: string): number {
  if (key.startsWith('bag:')) {
    // a bag holds just what was in the pack: exactly as many slots as it still has things in
    if (!(state.bags ?? []).some((b) => b.id === Number(key.slice(4)))) return 0;
    return Math.max(1, slotsUsed(state.containers[key] ?? {}));
  }
  if (key === ARK_HOLD) return arkHere(state) ? ARK_HOLD_SLOTS : 0;
  if (key.startsWith('satchel:')) {
    const id = Number(key.slice(8));
    return state.machines.some((m) => m.id === id && isRoost(m.type)) ? SATCHEL_SLOTS : 0;
  }
  if (key.startsWith('cache:')) return state.collected.includes(Number(key.slice(6))) ? CACHE_SLOTS : 0;
  if (key.startsWith('machine:')) {
    const m = state.machines.find((x) => x.id === Number(key.slice(8)));
    if (!m) return 0;
    if (MACHINE_DATA[m.type]?.family !== 'storage') return producerSlots(m);
    return storageSlots(m);
  }
  return 0;
}
/** May the player put `id` into container `key`? Caches and storage take anything; machines only their input. */
export function containerAccepts(state: WorldState, key: string, id: string): boolean {
  // nothing goes back into a dropped bag: it only empties
  if (key.startsWith('bag:')) return false;
  if (!key.startsWith('machine:')) return true;
  const m = state.machines.find((x) => x.id === Number(key.slice(8)));
  if (!m) return false;
  return MACHINE_DATA[m.type]?.family === 'storage' || acceptsInput(m, id);
}
/** Storage lockers standing next to machine `id` (see sim/nearby.ts), nearest first. */
export function linkedStorage(state: WorldState, id: number): Machine[] {
  const m = state.machines.find((x) => x.id === id);
  return m ? nearbyStorage(m, state.machines, state.structures) : [];
}
/** Everything an Assembler can draw on: the machines, grass spreaders and lockers that supply it. */
export function linkedSources(state: WorldState, id: number): Machine[] {
  const m = state.machines.find((x) => x.id === id);
  if (!m) return [];
  return isAssembler(m)
    ? assemblerSources(m, state.machines, state.structures)
    : nearbyStorage(m, state.machines, state.structures);
}
const lockerKey = (m: Machine) => `machine:${m.id}`;
/** What the Skimsail may fill, in this zone: the Storage lockers round its roost, or the basket at its roost if there are none. */
function sailBoxes(state: WorldState): Machine[] {
  const lockers = sailLockers(state);
  const roost = lockers.length ? null : roostOf(state);
  return roost ? [roost] : lockers;
}
/** Is there room at home for anything in the Skimsail's satchel? */
export function sailRoom(state: WorldState): boolean {
  const satchel = state.containers[satchelKey(state.skimsail?.home ?? -1)] ?? {};
  return sailBoxes(state).some((m) => {
    const key = lockerKey(m);
    return Object.keys(satchel).some(
      (id) => satchel[id] > 0 && roomFor(id, containerSlots(state, key), state.containers[key] ?? {}) > 0,
    );
  });
}
/**
 * The Skimsail empties its satchel. Each thing goes in with others of its kind if a locker with some has room, or else
 * in the first free slot, nearest the roost first. What fits nowhere stays in the satchel, and it carries that until
 * there is room. Returns how many items it put down.
 */
export function unloadSatchel(state: WorldState): number {
  const satchel = state.skimsail && state.containers[satchelKey(state.skimsail.home)];
  if (!satchel) return 0;
  const boxes = sailBoxes(state).map((m) => (state.containers[lockerKey(m)] ??= {}));
  const slots = sailBoxes(state).map((m) => containerSlots(state, lockerKey(m)));
  let moved = 0;
  const fill = (id: string, only: (box: Items) => boolean) =>
    boxes.forEach((box, i) => {
      if (!only(box)) return;
      const take = Math.min(satchel[id] ?? 0, roomFor(id, slots[i], box));
      if (take <= 0) return;
      addTo(box, id, take);
      takeFrom(satchel, id, take);
      moved += take;
    });
  const ids = Object.keys(satchel);
  // all the matching first, so nothing new takes a slot that something already there could use
  for (const id of ids) fill(id, (box) => (box[id] ?? 0) > 0);
  for (const id of ids) fill(id, () => true);
  if (sailCarrying(state)) state.skimsail!.full = true;
  else delete state.skimsail!.full;
  return moved;
}
/** Everything in the lockers next to machine `id`, added up by item. */
export function nearbyItems(state: WorldState, id: number): Items {
  const out: Items = {};
  for (const s of linkedStorage(state, id))
    for (const [k, n] of Object.entries(state.containers[lockerKey(s)] ?? {})) if (n > 0) addTo(out, k, n);
  return out;
}
function packCount(state: WorldState, id: string): number {
  return (FOOD.has(id) ? (state.inventory as Record<string, number>)[id] : state.items[id]) ?? 0;
}
/** How many of `id` machine `machine` can draw on: carried plus stored next to it. */
export function haveNear(state: WorldState, machine: number, id: string): number {
  return packCount(state, id) + (nearbyItems(state, machine)[id] ?? 0);
}
export function canAffordNear(state: WorldState, machine: number, cost: Items): boolean {
  if (state.free) return true;
  const near = nearbyItems(state, machine);
  return Object.entries(cost).every(([k, n]) => packCount(state, k) + (near[k] ?? 0) >= n);
}
/** Where each spent item came from (`null` = the pack), so a refused craft can put it all back. */
type SpendLog = [string | null, string, number][];
/** Takes `cost` from the pack first (freeing its slots), then from the lockers next to `machine`, nearest first. */
function spendNear(state: WorldState, machine: number, cost: Items): SpendLog {
  const log: SpendLog = [];
  const lockers = linkedStorage(state, machine);
  for (const [k, n] of Object.entries(cost)) {
    let left = n - takeFromPack(state, k, n);
    if (left < n) log.push([null, k, n - left]);
    for (const s of lockers) {
      if (left <= 0) break;
      const box = state.containers[lockerKey(s)];
      if (!box) continue;
      const got = takeFrom(box, k, left);
      if (got > 0) log.push([lockerKey(s), k, got]);
      left -= got;
    }
  }
  return log;
}
function undoSpend(state: WorldState, log: SpendLog): void {
  for (const [where, k, n] of log) {
    if (!where) {
      if (FOOD.has(k)) (state.inventory as Record<string, number>)[k] += n;
      else addTo(state.items, k, n);
    } else addTo((state.containers[where] ??= {}), k, n);
  }
}
/** Room for `id` in the pack plus the lockers next to `machine`. */
export function roomNear(state: WorldState, machine: number, id: string): number {
  let n = packRoom(state, id);
  for (const s of linkedStorage(state, machine))
    n += roomFor(id, containerSlots(state, lockerKey(s)), state.containers[lockerKey(s)] ?? {});
  return n;
}
/** Puts up to `n` of `id` in the pack, and what does not fit into the lockers next to `machine`; returns how many. */
export function giveNear(state: WorldState, machine: number, id: string, n: number): number {
  let k = giveToPack(state, id, n);
  for (const s of linkedStorage(state, machine)) {
    if (k >= n) break;
    const key = lockerKey(s);
    const box = (state.containers[key] ??= {});
    const fit = Math.min(n - k, roomFor(id, containerSlots(state, key), box));
    if (fit > 0) addTo(box, id, fit);
    k += Math.max(0, fit);
  }
  return k;
}

/** A dropped bag that has been emptied disappears. */
function dropEmptyBag(state: WorldState, id: number): void {
  const key = `bag:${id}`;
  if (slotsUsed(state.containers[key] ?? {}) > 0) return;
  delete state.containers[key];
  state.bags = (state.bags ?? []).filter((b) => b.id !== id);
}

/** Everything carried still fits in the pack's slots (food shares them). */
function packFits(state: WorldState): boolean {
  return slotsUsed(state.items, state.inventory as Record<string, number>) <= inventorySlots(state.player);
}

/**
 * Freshly made gear goes straight on when it is the first of its group and a gear slot is free, or when it is a
 * better tier than the one worn (the old one goes in the pack, or a locker next to `machine`). Returns false, having
 * changed nothing, when it should simply go in the pack.
 */
function wearNew(state: WorldState, machine: number, id: string): boolean {
  const gear = state.player.gear;
  const same = sameGroupSlot(gear, id);
  if (same < 0) {
    const free = freeGearSlot(gear);
    if (free < 0) return false;
    gear[free] = id;
    return true;
  }
  const old = gear[same]!;
  if (GEAR[old].tier >= GEAR[id].tier) return false;
  gear[same] = id;
  if (giveNear(state, machine, old, 1) < 1) {
    gear[same] = old;
    return false;
  }
  return true;
}

/** The pack's contents as one list: carried items plus harvested food (both share the pack's slots). */
export function packCounts(state: WorldState): Items {
  const all: Items = {};
  for (const [k, n] of Object.entries(state.items)) if (n > 0) all[k] = n;
  for (const [k, n] of Object.entries(state.inventory as Record<string, number>)) if (n > 0) addTo(all, k, n);
  return all;
}
const invCounts = (state: WorldState, inv: string): Items =>
  inv === PACK ? packCounts(state) : (state.containers[inv] ?? {});
const invSlots = (state: WorldState, inv: string): number =>
  inv === PACK ? inventorySlots(state.player) : containerSlots(state, inv);
/** A grid as the player sees it: what sits in each slot, in their sorted order. Null if the grid does not exist. */
export function slotGrid(state: WorldState, inv: string): Slot[] | null {
  const slots = invSlots(state, inv);
  if (inv !== PACK && !slots) return null;
  return arrange(invCounts(state, inv), slots, state.layouts?.[inv]);
}
function setLayout(state: WorldState, inv: string, layout: (string | null)[]): void {
  let end = layout.length;
  while (end > 0 && layout[end - 1] === null) end--;
  const layouts = (state.layouts ??= {});
  if (end === 0) delete layouts[inv];
  else layouts[inv] = layout.slice(0, end);
}
/** Rewrites every stored layout from what is really there, so an item that left frees its spot for the next one. */
export function syncLayouts(state: WorldState): void {
  for (const inv of Object.keys(state.layouts ?? {})) {
    const grid = slotGrid(state, inv);
    if (grid) setLayout(state, inv, layoutOf(grid));
    else delete state.layouts![inv];
  }
}
/** Room for `n` of `id` in a grid, and putting it there / taking it out (the pack keeps food apart). */
function roomIn(state: WorldState, inv: string, id: string): number {
  return inv === PACK
    ? packRoom(state, id)
    : roomFor(id, containerSlots(state, inv), state.containers[inv] ?? {});
}
function putIn(state: WorldState, inv: string, id: string, n: number): void {
  if (inv === PACK) giveToPack(state, id, n);
  else addTo((state.containers[inv] ??= {}), id, n);
}
function takeOut(state: WorldState, inv: string, id: string, n: number): number {
  return inv === PACK ? takeFromPack(state, id, n) : takeFrom(state.containers[inv] ?? {}, id, n);
}
function moveItem(state: WorldState, from: SlotRef, to: SlotRef): boolean {
  const src = slotGrid(state, from.inv);
  const a = src?.[from.slot];
  if (!src || !a) return false;
  if (from.inv === to.inv) {
    if (from.slot === to.slot || to.slot < 0 || to.slot >= src.length || !Number.isInteger(to.slot))
      return false;
    const lay = layoutOf(src);
    [lay[from.slot], lay[to.slot]] = [lay[to.slot], lay[from.slot]];
    setLayout(state, from.inv, lay);
    return true;
  }
  // only between the pack and one container
  if (from.inv !== PACK && to.inv !== PACK) return false;
  const box = from.inv === PACK ? to.inv : from.inv;
  const dst = slotGrid(state, to.inv);
  if (
    !dst ||
    !containerSlots(state, box) ||
    !Number.isInteger(to.slot) ||
    to.slot < 0 ||
    to.slot >= dst.length
  )
    return false;
  if (to.inv === box && !containerAccepts(state, box, a.id)) return false;
  let b = dst[to.slot];
  if (b && b.id === a.id) return false;
  let at = to.slot;
  // the container will not take the item it would get back: drop the dragged one in the first empty slot instead
  if (b && from.inv === box && !containerAccepts(state, box, b.id)) {
    at = dst.findIndex((s) => s === null);
    if (at < 0) return false;
    b = null;
  }
  // take both out first so a swap fits even when both grids are full, then put them back if it still does not
  const gotA = takeOut(state, from.inv, a.id, a.n);
  const gotB = b ? takeOut(state, to.inv, b.id, b.n) : 0;
  if (roomIn(state, to.inv, a.id) < gotA || (b && roomIn(state, from.inv, b.id) < gotB)) {
    putIn(state, from.inv, a.id, gotA);
    if (b) putIn(state, to.inv, b.id, gotB);
    return false;
  }
  putIn(state, to.inv, a.id, gotA);
  if (b) putIn(state, from.inv, b.id, gotB);
  const dl = layoutOf(dst);
  dl[at] = a.id;
  const sl = layoutOf(src);
  sl[from.slot] = b ? b.id : null;
  setLayout(state, to.inv, dl);
  setLayout(state, from.inv, sl);
  // a Destroyer set to "Destroy when full" empties itself the moment its last slot is filled
  const host = state.machines.find((x) => `machine:${x.id}` === box);
  if (host?.autoDestroy && isDestroyer(host) && destroyerFull(host, state.containers))
    destroyContents(host, state.containers);
  return true;
}

/** The Vitality Index (sum of the factors), adding factors to an older save on first use. */
export function ensureFactors(state: WorldState): Factors {
  return (state.factors ??= factorsForTerraform(state.terraform));
}
export const worldVi = (state: WorldState): number => viTotal(ensureFactors(state));
/** Puts items (a refund, a find) into the pack; whatever does not fit is dropped on the ground around (x, z). */
function refundOrDrop(state: WorldState, cost: Items, x: number, y: number, z: number): void {
  let k = 0;
  for (const [id, n] of Object.entries(cost)) {
    const left = n - giveToPack(state, id, n);
    for (let i = 0; i < left; i++, k++) {
      const a = k * 2.399; // golden-angle spiral so the pile spreads out
      const r = 0.6 + Math.sqrt(k) * 0.45;
      state.drops.push({ id: state.nextId++, item: id, x: x + Math.cos(a) * r, y, z: z + Math.sin(a) * r });
    }
  }
}

/** Has restoration (or an old blueprint) opened this recipe? */
export function partUnlocked(state: WorldState, r: CraftRecipe): boolean {
  return (
    !!state.free || !!state.unlockAll || !!state.blueprints?.includes(r.id) || worldVi(state) >= craftLevel(r)
  );
}

/** May an Assembler be set to make this? What the Science Bench makes also waits for the bench's own blueprint. */
export function assemblerCanMake(state: WorldState, r: CraftRecipe): boolean {
  if (!craftListed(r) || !partUnlocked(state, r)) return false;
  if (r.station !== 'science_bench') return true;
  const bench = RECIPE_BY_KEY.get('machine:science_bench')!;
  const all = !!state.free || !!state.unlockAll;
  return lockReason(bench, worldVi(state), new Set(), all, state.blueprints) === null;
}

export function createWorld(seed = 1337): WorldState {
  setActiveZone('basin');
  return {
    version: 1,
    seed,
    ground: GROUND_REV,
    tick: 0,
    terraform: 0,
    factors: zeroFactors(),
    structures: [],
    doors: [],
    machines: [],
    items: {},
    player: createPlayerState(),
    inventory: { berry: 0, potato: 0, gourd: 0 },
    collected: [],
    containers: {},
    gathered: [],
    drops: [],
    tools: ['shovel'],
    growRate: 1,
    nextId: 1,
    time: 10.5,
    visited: [],
    logs: [],
    keys: [],
  };
}

/** Seed Ark flights, created on first use (older saves lack it). */
export const travelState = (state: WorldState): TravelState => (state.travel ??= freshTravel());

/** Seed Ark progress, created on first use (older saves lack it). */
export const arkState = (state: WorldState): ArkState => (state.ark ??= { delivered: {}, built: false });
/** May the Seed Ark be built yet: all three logs found and the Vi gate reached. */
export const canBuildArk = (state: WorldState): boolean => arkUnlocked(state.logs ?? [], worldVi(state));
export const hasKey = (state: WorldState, id: string): boolean => (state.keys ?? []).includes(id);

const hasBreather = (state: WorldState): boolean =>
  ['breather', 'breather_mk2'].some((id) => state.player.gear.includes(id) || (state.items[id] ?? 0) > 0);

/** Returns false if the command was rejected. */
export function applyCommand(state: WorldState, cmd: Command): boolean {
  setActiveZone(zoneOf(state));
  const ok = runCommand(state, cmd);
  if (ok && state.layouts) syncLayouts(state);
  return ok;
}

function runCommand(state: WorldState, cmd: Command): boolean {
  switch (cmd.type) {
    case 'travel':
      return travel(state, cmd.zone);
    case 'setTerraform':
      state.terraform = Math.min(1, Math.max(0, cmd.value));
      state.factors = factorsForTerraform(state.terraform);
      return true;
    case 'place': {
      const p = findPlacement(state, cmd.piece, cmd.aimX, cmd.aimZ, cmd.variant, cmd.rot);
      if (!p.valid) return false;
      if (!state.free) {
        const cost = pieceCost(p.type);
        if (!canAfford(state.items, cost)) return false;
        spend(state.items, cost);
        prune(state.items);
      }
      if (isWallPiece(p.type)) {
        state.doors.push({
          ...(p.deck !== undefined ? { deck: p.deck } : {}),
          id: state.nextId++,
          x: p.x,
          y: p.y,
          z: p.z,
          rot: p.rot === 1 ? 1 : 0,
          open: false,
          ...(p.type === 'window' ? { kind: 'window' as const } : {}),
        });
        return true;
      }
      state.structures.push({
        id: state.nextId++,
        type: p.type,
        x: p.x,
        y: p.y,
        z: p.z,
        rot: p.rot,
        ...(p.deck !== undefined ? { deck: p.deck } : {}),
      });
      pruneDoors(state);
      // a building placed on a Nursery tree clears it
      pruneTrees(state);
      return true;
    }
    case 'equipGear': {
      if (!GEAR[cmd.id] || (state.items[cmd.id] ?? 0) < 1) return false;
      const gear = state.player.gear;
      // one of each group (Breather or Breather Mk2, one pack): another tier of it is swapped into the pack
      const same = sameGroupSlot(gear, cmd.id);
      if (same >= 0 && gear[same] === cmd.id) return false;
      const slot = same >= 0 ? same : freeGearSlot(gear);
      if (slot < 0) return false;
      const old = gear[slot] ?? null;
      takeFrom(state.items, cmd.id, 1);
      gear[slot] = cmd.id;
      if (old) addTo(state.items, old, 1);
      if (!packFits(state)) {
        // a smaller pack would leave things with nowhere to go
        if (old) takeFrom(state.items, old, 1);
        gear[slot] = old;
        addTo(state.items, cmd.id, 1);
        return false;
      }
      return true;
    }
    case 'unequipGear': {
      const id = state.player.gear[cmd.slot];
      if (!id) return false;
      state.player.gear[cmd.slot] = null;
      addTo(state.items, id, 1);
      // taking a pack off loses its slots: everything carried (and the pack itself) must still fit
      if (!packFits(state)) {
        takeFrom(state.items, id, 1);
        state.player.gear[cmd.slot] = id;
        return false;
      }
      return true;
    }
    case 'useItem': {
      const have = state.items[cmd.id] ?? (state.inventory as Record<string, number>)[cmd.id] ?? 0;
      if (have < 1 || !isConsumable(cmd.id)) return false;
      applyConsumable(state.player, cmd.id);
      if (cmd.id in state.inventory) (state.inventory as Record<string, number>)[cmd.id]--;
      else if (--state.items[cmd.id] <= 0) delete state.items[cmd.id];
      return true;
    }
    case 'openCache': {
      const site = cacheSites(state.seed).find((c) => c.id === cmd.id);
      if (!site || state.collected.includes(site.id) || !cacheRevealed(state, site)) return false;
      // later zones' buried caches need a better Shovel
      if (site.kind === 'dust_mound' && !state.free && digLock(zoneOf(state), state.upgrades)) return false;
      state.collected.push(site.id);
      state.containers[`cache:${site.id}`] = { ...site.loot };
      // a later zone's arrival crate holds a Breather for a player who arrived without one
      if (zoneOf(state) !== 'basin' && site.id === ARRIVAL_CRATE_ID && !hasBreather(state))
        state.containers[`cache:${site.id}`].breather = 1;
      if (site.log) {
        state.logs ??= [];
        if (!state.logs.includes(site.log)) state.logs.push(site.log);
        // Warden 3 left the Annex key in the lockbox with the journal
        if (site.log === 'bone_orchard' && !hasKey(state, WARDEN_KEY)) (state.keys ??= []).push(WARDEN_KEY);
      }
      return true;
    }
    case 'openAnnex': {
      if (state.annexOpen || !hasKey(state, WARDEN_KEY)) return false;
      state.annexOpen = true;
      return true;
    }
    case 'launchArk': {
      if (!canLaunch(state, cmd.to)) return false;
      const t = travelState(state);
      t.pending = zoneOf(state);
      t.ark = cmd.to;
      t.flights++;
      t.spent = true;
      t.refit = {};
      return true;
    }
    case 'arriveArk': {
      if (!state.travel?.pending) return false;
      delete state.travel.pending;
      return true;
    }
    case 'refitArk': {
      const t = travelState(state);
      if (!arkHere(state) || !t.spent) return false;
      let given = 0;
      const hold = state.containers[ARK_HOLD];
      for (const [k, n] of Object.entries(missingOf(REFIT_COST, t.refit))) {
        // the pack first, then what is stowed aboard
        let got = takeFromPack(state, k, n);
        if (got < n && hold) got += takeFrom(hold, k, n - got);
        if (got > 0) t.refit[k] = (t.refit[k] ?? 0) + got;
        given += got;
      }
      if (!Object.keys(missingOf(REFIT_COST, t.refit)).length) {
        t.spent = false;
        t.refit = {};
        return true;
      }
      return given > 0;
    }
    case 'deliverPlatform': {
      const site = PLATFORM_SITES[zoneOf(state)];
      const pad = site && platformRecord(travelState(state), zoneOf(state));
      if (!site || !pad || pad.built) return false;
      let given = 0;
      for (const [k, n] of Object.entries(missingOf(site.cost, pad.delivered))) {
        const got = takeFromPack(state, k, n);
        if (got > 0) pad.delivered[k] = (pad.delivered[k] ?? 0) + got;
        given += got;
      }
      if (!Object.keys(missingOf(site.cost, pad.delivered)).length) pad.built = true;
      return given > 0;
    }
    case 'deliverArk': {
      const ark = arkState(state);
      if (ark.built || !canBuildArk(state)) return false;
      let moved = 0;
      for (const [k, n] of Object.entries(arkMissing(ark.delivered))) {
        const got = takeFromPack(state, k, n);
        if (got > 0) ark.delivered[k] = (ark.delivered[k] ?? 0) + got;
        moved += got;
      }
      prune(state.items);
      return moved > 0;
    }
    case 'buildArk': {
      const ark = arkState(state);
      if (ark.built || !canBuildArk(state) || !arkComplete(ark.delivered)) return false;
      ark.built = true;
      return true;
    }
    case 'transfer': {
      const cap = containerSlots(state, cmd.container);
      if (!cap) return false;
      const box = (state.containers[cmd.container] ??= {});
      const host = cmd.container.startsWith('machine:') ? Number(cmd.container.slice(8)) : NaN;
      const hostM = state.machines.find((x) => x.id === host);
      const near = hostM && usesNearby(hostM) ? host : null;
      if (cmd.dir === 'take') {
        if (!((box[cmd.id] ?? 0) > 0)) return false;
        if (near === null ? packRoom(state, cmd.id) < 1 : roomNear(state, near, cmd.id) < 1) return false;
        takeFrom(box, cmd.id, 1);
        if (near === null) giveToPack(state, cmd.id, 1);
        else giveNear(state, near, cmd.id, 1);
        if (cmd.container.startsWith('bag:')) dropEmptyBag(state, Number(cmd.container.slice(4)));
      } else {
        if (!containerAccepts(state, cmd.container, cmd.id) || roomFor(cmd.id, cap, box) < 1) return false;
        if (cmd.from === 'near') {
          if (near === null) return false;
          const src = linkedStorage(state, near).find(
            (s) => (state.containers[lockerKey(s)]?.[cmd.id] ?? 0) > 0,
          );
          if (!src) return false;
          takeFrom(state.containers[lockerKey(src)], cmd.id, 1);
        } else if (takeFromPack(state, cmd.id, 1) < 1) return false;
        addTo(box, cmd.id, 1);
        // a Destroyer set to "Destroy when full" empties itself the moment its last slot is filled
        if (hostM?.autoDestroy && isDestroyer(hostM) && destroyerFull(hostM, state.containers))
          destroyContents(hostM, state.containers);
      }
      return true;
    }
    case 'takeAll': {
      const k = cmd.container;
      if (k.startsWith('bag:')) return runCommand(state, { type: 'takeBag', id: Number(k.slice(4)) });
      const grid = slotGrid(state, k);
      if (k === PACK || !grid) return false;
      let moved = 0;
      // one at a time through the plain take, so a machine's output still overflows into its nearby lockers
      for (const s of grid)
        for (let i = 0; s && i < s.n; i++) {
          if (!runCommand(state, { type: 'transfer', container: k, id: s.id, dir: 'take' })) break;
          moved++;
        }
      return moved > 0;
    }
    case 'moveItem': {
      if (!moveItem(state, cmd.from, cmd.to)) return false;
      // dragging the last thing out of a dropped bag empties it
      if (cmd.from.inv.startsWith('bag:')) dropEmptyBag(state, Number(cmd.from.inv.slice(4)));
      return true;
    }
    case 'craftTool': {
      const cost = TOOL_RECIPES[cmd.tool];
      if (!cost || state.tools.includes(cmd.tool)) return false;
      // some patterns have to be found first (the Grapple's is with Warden 4's log)
      const pattern = TOOL_PATTERN_LOG[cmd.tool];
      if (pattern && !state.free && !state.unlockAll && !state.logs?.includes(pattern)) return false;
      if (!state.free) {
        if (!canAfford(state.items, cost)) return false;
        spend(state.items, cost);
        for (const k of Object.keys(cost)) if ((state.items[k] ?? 0) <= 0) delete state.items[k];
      }
      state.tools.push(cmd.tool);
      return true;
    }
    case 'craftGear': {
      const cost = GEAR_RECIPES[cmd.id];
      if (!cost || !GEAR[cmd.id]) return false;
      const gear = state.player.gear;
      const slot = gear.indexOf(null);
      const equip = slot >= 0 && sameGroupSlot(gear, cmd.id) < 0;
      if (!state.free) {
        if (!canAfford(state.items, cost)) return false;
        spend(state.items, cost);
        for (const k of Object.keys(cost)) if ((state.items[k] ?? 0) <= 0) delete state.items[k];
      }
      if (equip) gear[slot] = cmd.id;
      else if (giveToPack(state, cmd.id, 1) < 1) {
        // no room at all: hand the materials back rather than lose them
        if (!state.free)
          for (const [k, n] of Object.entries(cost)) state.items[k] = (state.items[k] ?? 0) + n;
        return false;
      }
      return true;
    }
    case 'craftItem': {
      const bench = state.machines.find((x) => x.id === cmd.machine);
      const station = bench && MACHINE_DATA[bench.type]?.family;
      const r = CRAFT_RECIPES.find((x) => x.id === cmd.id && x.station === station);
      if (!bench || !r) return false;
      // a later zone's recipe cannot be made before you are there
      if (!craftListed(r) || !partUnlocked(state, r)) return false;
      // the pattern comes with a Warden log (the Dive Tank's is at the Gatehouse)
      if (r.pattern && !state.free && !state.unlockAll && !state.logs?.includes(r.pattern)) return false;
      if (!canAffordNear(state, bench.id, r.cost)) return false;
      if (r.upgrade) {
        // fitted to the tool itself, once
        const up = (state.upgrades ??= []);
        const { tool, needs } = TOOL_UPGRADES[r.id];
        if (up.includes(r.id) || !state.tools.includes(tool)) return false;
        if (needs && !up.includes(needs) && !state.free) return false;
        if (!state.free) spendNear(state, bench.id, r.cost);
        up.push(r.id);
        return true;
      }
      if (r.from) {
        const worn = state.player.gear.indexOf(r.from);
        if (worn >= 0) {
          // the worn tier becomes the new one where it sits, so a pack keeps everything in it
          if (!state.free) spendNear(state, bench.id, r.cost);
          state.player.gear[worn] = r.id;
          return true;
        }
        if (!state.free && haveNear(state, bench.id, r.from) < 1) return false;
      }
      const cost = r.from ? { ...r.cost, [r.from]: 1 } : r.cost;
      const log = state.free ? [] : spendNear(state, bench.id, cost);
      if (GEAR[r.id] && wearNew(state, bench.id, r.id)) return true;
      if (giveNear(state, bench.id, r.id, 1) < 1) {
        undoSpend(state, log);
        return false;
      }
      return true;
    }
    case 'gather': {
      if (!state.tools.includes('reclaimer') || state.gathered.includes(cmd.key)) return false;
      const node = findResource(cmd.key, state.seed);
      if (!node || giveToPack(state, node.item, 1) < 1) return false;
      state.gathered.push(cmd.key);
      return true;
    }
    case 'pickupDrop': {
      const i = state.drops.findIndex((d) => d.id === cmd.id);
      if (i < 0 || giveToPack(state, state.drops[i].item, 1) < 1) return false;
      state.drops.splice(i, 1);
      return true;
    }
    case 'die': {
      // the pack (resources and food) goes into a bag where the player fell; nothing is lost
      const contents: Items = {};
      for (const [k, n] of Object.entries(state.items)) if (n > 0) contents[k] = n;
      for (const [k, n] of Object.entries(state.inventory)) if (n > 0) contents[k] = (contents[k] ?? 0) + n;
      state.items = {};
      for (const k of Object.keys(state.inventory)) (state.inventory as Record<string, number>)[k] = 0;
      if (Object.keys(contents).length) {
        const id = state.nextId++;
        (state.bags ??= []).push({ id, x: cmd.x, y: cmd.y, z: cmd.z, tick: state.tick });
        state.containers[`bag:${id}`] = contents;
      }
      respawnPlayer(state.player);
      // Drowned City: the boat drifts home to the slipway
      const boat = state.boats?.find((b) => b.id === state.lastBoat);
      if (boat && zoneOf(state) === 'drowned') {
        const level = waterLevelOf(state, worldVi(state), zoneFullVi());
        Object.assign(boat, mooringFor(state, boat, level - TIDE_RANGE));
        boat.rot = 0;
        boat.y = floatY(boat, level, state.seed);
        delete state.lastBoat;
      }
      return true;
    }
    case 'takeBag': {
      const key = `bag:${cmd.id}`;
      const box = state.containers[key];
      if (!box || !(state.bags ?? []).some((b) => b.id === cmd.id)) return false;
      let moved = 0;
      for (const id of Object.keys(box)) {
        const k = giveToPack(state, id, box[id]);
        if (k > 0) takeFrom(box, id, k);
        moved += k;
      }
      dropEmptyBag(state, cmd.id);
      return moved > 0;
    }
    case 'setTime':
      state.time = ((cmd.hour % 24) + 24) % 24;
      return true;
    case 'setExtractorChoice': {
      const m = state.machines.find((x) => x.id === cmd.id);
      if (!m || !isExtractor(m) || (MACHINE_DATA[m.type].level || 1) < 3) return false;
      if (!extractChoices(m, state.seed).includes(cmd.item)) return false;
      if (m.choice !== cmd.item) m.progress = 0;
      m.choice = cmd.item;
      return true;
    }
    case 'setAssembler': {
      const m = state.machines.find((x) => x.id === cmd.id);
      if (!m || !isAssembler(m)) return false;
      const part = ASSEMBLER_RECIPES.find((r) => r.id === cmd.item);
      if (cmd.item !== null && (!part || !assemblerCanMake(state, part))) return false;
      if (m.choice !== (cmd.item ?? undefined)) m.progress = 0;
      if (cmd.item === null) delete m.choice;
      else m.choice = cmd.item;
      // what drones brought for the old part and the new one has no use for comes back
      const fed = state.containers[feedKey(m)];
      const need = ASSEMBLER_RECIPES.find((r) => r.id === cmd.item)?.cost ?? {};
      for (const [k, n] of Object.entries(fed ?? {}))
        if (!need[k]) takeFrom(fed!, k, giveNear(state, m.id, k, n));
      return true;
    }
    case 'setCollect': {
      const m = state.machines.find((x) => x.id === cmd.id);
      if (!m || !canCollect(m)) return false;
      if (cmd.on) m.collect = true;
      else delete m.collect;
      return true;
    }
    case 'setStock': {
      const m = state.machines.find((x) => x.id === cmd.id);
      if (!m || !isStorage(m) || (cmd.item !== null && cmd.item !== ANY_STOCK && !(cmd.item in ITEMS)))
        return false;
      if (cmd.item === null) delete m.stock;
      else m.stock = cmd.item;
      return true;
    }
    case 'loadDrone': {
      const m = state.machines.find((x) => x.id === cmd.id);
      if (!m || !isDroneDock(m)) return false;
      let added = 0;
      while (droneCount(m) < DRONES_MAX && (state.free || takeFromPack(state, 'drone', 1) > 0)) {
        m.drones = droneCount(m) + 1;
        added++;
        if (!cmd.all) break;
      }
      return added > 0;
    }
    case 'unloadDrone': {
      const m = state.machines.find((x) => x.id === cmd.id);
      if (!m || !isDroneDock(m) || droneCount(m) <= DRONES_WITH_DOCK || idleDrones(m) < 1) return false;
      if (!state.free && giveToPack(state, 'drone', 1) < 1) return false;
      m.drones = droneCount(m) - 1;
      return true;
    }
    case 'destroyItems': {
      const m = state.machines.find((x) => x.id === cmd.id);
      return !!m && destroyContents(m, state.containers) > 0;
    }
    case 'setAutoDestroy': {
      const m = state.machines.find((x) => x.id === cmd.id);
      if (!m || !isDestroyer(m)) return false;
      m.autoDestroy = cmd.on;
      if (cmd.on && destroyerFull(m, state.containers)) destroyContents(m, state.containers);
      return true;
    }
    case 'cutGrass': {
      const m = state.machines.find((x) => x.id === cmd.id);
      if (!m || MACHINE_DATA[m.type]?.family !== 'grass' || (m.grass ?? 0) < 1) return false;
      if (!state.tools.includes('shovel') || giveToPack(state, 'fiber', 1) < 1) return false;
      m.grass = (m.grass ?? 0) - 1;
      // the grass left is part of the roll, so two cuts in one tick do not share it
      if (hash2(m.id * 17 + Math.floor(m.grass * 1000), state.tick, state.seed + 11) < GRASS_SEED_CHANCE) {
        const [x, y, z] = cmd.at ?? [m.x, m.y, m.z];
        const kind = rollSeed(hash2(m.id * 31 + Math.floor(m.grass * 1000), state.tick, state.seed + 12));
        refundOrDrop(state, { [kind]: 1 }, x, y, z);
      }
      return true;
    }
    case 'visit': {
      state.visited ??= [];
      if (state.visited.includes(cmd.id)) return false;
      state.visited.push(cmd.id);
      return true;
    }
    case 'placeMachine': {
      const p = findMachinePlacement(state, cmd.machine, cmd.aimX, cmd.aimZ, cmd.rot);
      if (!p.valid) return false;
      if (!state.free) {
        const cost = machineCost(p.type);
        if (!canAfford(state.items, cost)) return false;
        spend(state.items, cost);
      }
      const list = isBoatType(p.type)
        ? (state.boats ??= [])
        : p.type === DECK_TYPE
          ? (state.decks ??= [])
          : state.machines;
      list.push({
        id: state.nextId++,
        type: p.type,
        x: p.x,
        y: p.y,
        z: p.z,
        rot: p.rot,
        // a boat's paddle or screw only turns while it is driven
        working: !isBoatType(p.type),
        ...(p.deck !== undefined ? { deck: p.deck } : {}),
        ...(p.type === BEACON_TYPE ? { color: nextBeaconColor(state.machines) } : {}),
      });
      if (list !== state.machines) return true;
      pruneTrees(state);
      // the first bed built is where the player wakes (E on another bed picks that one)
      if (p.type === BED_TYPE && !currentBed(state)) state.bed = state.machines[state.machines.length - 1].id;
      return true;
    }
    case 'shearPuff': {
      const m = state.machines.find((x) => x.id === cmd.id);
      const p = m && isShed(m) ? puffsOf(m)[cmd.index] : undefined;
      if (!p || !readyToShear(p)) return false;
      const got = giveToPack(state, 'wool', WOOL_PER_FLEECE);
      if (got < 1) return false;
      // what the pack had no room for stays on its back
      p.wool = WOOL_SECONDS * (1 - got / WOOL_PER_FLEECE);
      m!.made = (m!.made ?? 0) + got;
      return true;
    }
    case 'feedPuff': {
      const m = state.machines.find((x) => x.id === cmd.id);
      const p = m && isShed(m) ? puffsOf(m)[cmd.index] : undefined;
      if (!p || p.snack || readyToShear(p) || (state.items.fiber ?? 0) < 1) return false;
      spend(state.items, { fiber: 1 });
      p.snack = SNACK_SECONDS;
      return true;
    }
    case 'petStroke': {
      const p = state.pet;
      if (!p || !nestOf(state)) return false;
      if (p.carry) {
        if (giveToPack(state, p.carry, 1) < 1) return false;
        delete p.carry;
        return true;
      }
      return strokePet(p);
    }
    case 'petWhistle':
      return !!state.pet && !!nestOf(state) && whistlePet(state.pet);
    case 'petTreat': {
      if (!state.pet || !nestOf(state) || (state.inventory.berry ?? 0) < 1) return false;
      state.inventory.berry--;
      treatPet(state.pet);
      return true;
    }
    case 'petName': {
      if (!state.pet) return false;
      const name = cleanPetName(String(cmd.name));
      if (name) state.pet.name = name;
      state.pet.met = true;
      return true;
    }
    case 'skerryStroke': {
      const p = state.skerry;
      if (!p || !haulOutOf(state)) return false;
      if (p.carry) {
        if (giveToPack(state, p.carry, 1) < 1) return false;
        delete p.carry;
        return true;
      }
      return strokeSkerry(p);
    }
    case 'skerryWhistle':
      return !!state.skerry && !!haulOutOf(state) && whistleSkerry(state.skerry);
    case 'sailWhistle':
      return !!state.skimsail && whistleSail(state.skimsail);
    case 'sailStroke':
      return !!state.skimsail && strokeSail(state.skimsail);
    case 'sailSend':
      if (!state.skimsail) return false;
      if (sailCarrying(state) && !sailRoom(state)) {
        state.skimsail.full = true;
        return false;
      }
      return sendSail(state.skimsail);
    case 'sailUnload':
      return unloadSatchel(state) > 0;
    case 'setBed': {
      const m = state.machines.find((x) => x.id === cmd.id);
      if (!m || !isBed(m)) return false;
      state.bed = m.id;
      return true;
    }
    case 'toggleLamp': {
      const m = state.machines.find((x) => x.id === cmd.id);
      if (!m || !MACHINE_DATA[m.type]?.light) return false;
      if (m.off) delete m.off;
      else m.off = true;
      applyPower(state.machines);
      return true;
    }
    case 'setBeacon': {
      const m = state.machines.find((x) => x.id === cmd.id);
      if (!m || !isBeacon(m)) return false;
      if (cmd.label !== undefined) {
        const name = cleanBeaconName(String(cmd.label));
        if (name) m.label = name;
        else delete m.label;
      }
      if (cmd.color !== undefined) {
        if (!Number.isInteger(cmd.color) || cmd.color < 0 || cmd.color >= BEACON_COLORS.length) return false;
        m.color = cmd.color;
      }
      return true;
    }
    case 'removeMachine': {
      for (const list of [state.boats, state.decks]) {
        const k = list?.findIndex((b) => b.id === cmd.id) ?? -1;
        if (k < 0) continue;
        const b = list![k];
        if (b.type === DECK_TYPE) {
          // whatever stands on a deck comes apart with it
          for (const st of state.structures.filter((st) => st.deck === b.id))
            applyCommand(state, { type: 'remove', id: st.id });
          for (const m of state.machines.filter((m) => m.deck === b.id))
            applyCommand(state, { type: 'removeMachine', id: m.id });
        }
        if (!state.free) refundOrDrop(state, machineCost(b.type), b.x, b.y, b.z);
        list!.splice(k, 1);
        return true;
      }
      const i = state.machines.findIndex((m) => m.id === cmd.id);
      if (i < 0) return false;
      const m = state.machines[i];
      if (!state.free) refundOrDrop(state, machineCost(m.type), m.x, m.y, m.z);
      // a dock hands back its extra drones and what they carried; an Assembler what drones brought it
      if (isDroneDock(m)) refundOrDrop(state, dockContents(m), m.x, m.y, m.z);
      const fed = state.containers[feedKey(m)];
      if (fed) {
        refundOrDrop(state, fed, m.x, m.y, m.z);
        delete state.containers[feedKey(m)];
      }
      // a storage locker spills what it held
      const box = state.containers[`machine:${m.id}`];
      if (box) {
        refundOrDrop(state, box, m.x, m.y, m.z);
        delete state.containers[`machine:${m.id}`];
      }
      // so does the Skimsail's satchel, and the animals leave with their homes
      const satchel = state.containers[satchelKey(m.id)];
      if (satchel) {
        refundOrDrop(state, satchel, m.x, m.y, m.z);
        delete state.containers[satchelKey(m.id)];
      }
      if (state.skerry?.home === m.id) {
        if (state.skerry.carry) refundOrDrop(state, { [state.skerry.carry]: 1 }, m.x, m.y, m.z);
        delete state.skerry;
      }
      if (state.skimsail?.home === m.id) delete state.skimsail;
      state.machines.splice(i, 1);
      if (state.bed === m.id) delete state.bed;
      // its saplings go with it; grown trees stay
      pruneTrees(state);
      return true;
    }
    case 'levelMachine': {
      const m = state.machines.find((x) => x.id === cmd.id);
      if (!m) return false;
      const next = levelOf(m.type, cmd.delta);
      if (next === m.type) return false;
      // a nest is its own build: nothing turns into one, or out of one
      const own = (t: string) => isPetNest(t) || isHaulOut(t) || isRoost(t);
      if (own(next) || own(m.type)) return false;
      if (!levelFits(state, m, next)) return false;
      if (!state.free) {
        // pay the new level, get the old one back
        refund(state.items, machineCost(m.type));
        const cost = machineCost(next);
        if (!canAfford(state.items, cost)) {
          spend(state.items, machineCost(m.type));
          return false;
        }
        spend(state.items, cost);
      }
      m.type = next;
      return true;
    }
    case 'toggleMachine': {
      const m = state.machines.find((x) => x.id === cmd.id);
      if (!m) return false;
      m.working = !m.working;
      return true;
    }
    case 'plantCrop': {
      const m = state.machines.find((x) => x.id === cmd.id);
      if (!m || !isGrowCell(m.type) || !CROP_KINDS.includes(cmd.crop)) return false;
      const beds = bedsOf(m);
      const bed = cmd.bed ?? beds.findIndex((c) => !c);
      if (bed < 0 || bed >= beds.length || beds[bed]) return false;
      // the crop's seed, and compost or Fertilizer where the grower takes it, from the pack or the lockers next to it
      const cost = plantCost(m.type, cmd.crop);
      if (!canAffordNear(state, m.id, cost)) return false;
      if (!state.free) spendNear(state, m.id, cost);
      setBed(m, bed, { kind: cmd.crop, growth: 0 });
      return true;
    }
    case 'harvest': {
      const m = state.machines.find((x) => x.id === cmd.id);
      const g = m && growerOf(m.type);
      if (!m || !g) return false;
      // every ripe bed at once, into the pack or a locker next to the grower when the pack is full
      let got = 0;
      bedsOf(m).forEach((c, i) => {
        if (!c || !cropStage(c.growth).ripe) return;
        const [lo, hi] = g.yield;
        const n = lo + Math.floor(hash2(m.id * 13 + i, state.tick, state.seed + 7) * (hi - lo + 1));
        const k = giveNear(state, m.id, c.kind, n);
        if (k < 1) return;
        got += k;
        // the bed empties; often a seed comes back so the loop can keep going
        if (hash2(m.id + i * 31, state.tick, state.seed) < SEED_RETURN_CHANCE)
          giveNear(state, m.id, SEED_OF[c.kind], 1);
        setBed(m, i, undefined);
      });
      return got > 0;
    }
    case 'remove': {
      const i = state.structures.findIndex((s) => s.id === cmd.id);
      if (i < 0) return false;
      const st = state.structures[i];
      // benches and lockers standing inside come apart with the building (same as taking each apart)
      for (const m of machinesInside(state.machines, st))
        applyCommand(state, { type: 'removeMachine', id: m.id });
      if (!state.free) refundOrDrop(state, pieceCost(st.type), st.x, st.y, st.z);
      state.structures.splice(i, 1);
      pruneDoors(state);
      return true;
    }
    case 'removeDoor': {
      const i = state.doors.findIndex((d) => d.id === cmd.id);
      if (i < 0) return false;
      const d = state.doors[i];
      if (!state.free) refundOrDrop(state, pieceCost(isWindow(d) ? 'window' : 'door'), d.x, d.y, d.z);
      state.doors.splice(i, 1);
      return true;
    }
    case 'toggleDoor': {
      const d = state.doors.find((x) => x.id === cmd.id);
      if (!d || isWindow(d)) return false;
      d.open = !d.open;
      return true;
    }
  }
}

function prune(items: Items): void {
  for (const k of Object.keys(items)) if (!(items[k] > 0)) delete items[k];
}

/** Drop doors that no longer sit on an exterior wall (the wall was removed, or a room joined against it). */
function pruneDoors(state: WorldState): void {
  state.doors = state.doors.filter((d) =>
    state.structures.some((s) => {
      const cuts = cutsFor(s, { structures: state.structures, doors: [d] });
      return Object.values(cuts).some((l) => l?.some((c) => !c.full));
    }),
  );
}

/** A pre-joined starter habitat: rooms snapped flush (their shared walls open), plus doors on the outside. */
export function addStarterBase(state: WorldState, cx: number, cz: number): void {
  const wasFree = state.free;
  state.free = true; // the vault is already built
  try {
    buildStarterBase(state, cx, cz);
  } finally {
    state.free = wasFree;
  }
}
function buildStarterBase(state: WorldState, cx: number, cz: number): void {
  applyCommand(state, { type: 'place', piece: 'dome', aimX: cx, aimZ: cz, variant: 0, rot: 0 });
  const hub = state.structures[state.structures.length - 1];
  if (!hub) return; // site too steep to build on
  const at = (piece: PieceType, x: number, z: number, variant: number) =>
    applyCommand(state, { type: 'place', piece, aimX: x, aimZ: z, variant, rot: 0 });
  at('corridor', hub.x - 3.5, hub.z, 0);
  const cor = state.structures[state.structures.length - 1];
  at('room', cor.x - 3.5, cor.z, 0);
  at('airlock', hub.x + 3.5, hub.z, 0);
  at('greenhouse', hub.x, hub.z - 3.5, 3);
  // the airlock gets an exterior door on its far side
  const lock = state.structures.find((s) => s.type === 'airlock');
  if (lock)
    applyCommand(state, { type: 'place', piece: 'door', aimX: lock.x + 2, aimZ: lock.z, variant: 0, rot: 0 });
}

/** No drone takes off in a hazard surge: the Frost Spine's cold, the Drowned City's tide. Full Vi ends both. */
export function dronesGrounded(state: WorldState): boolean {
  const zone = zoneOf(state);
  if (zone === 'frost')
    return zoneSurge(state.coldClock ?? 0, worldVi(state), zoneFullVi()).phase === 'surge';
  if (zone !== 'drowned' || worldVi(state) >= zoneFullVi()) return false;
  const tide = tidePhase(state.tideClock ?? 0).phase;
  return tide === 'rising' || tide === 'high';
}

export function stepWorld(state: WorldState, advanceTime = true): void {
  setActiveZone(zoneOf(state));
  state.tick++;
  stepZone(state, SIM_DT, state.tick % SLOW_TICKS === 0);
  if (advanceTime) state.time = (state.time + (SIM_DT * 24 * clockRate(state.time)) / DAY_SECONDS) % 24;
}

/** The look-around work (assemblers, scanners, drone dispatch) runs once in this many ticks. */
export const SLOW_TICKS = 30;

/**
 * `dt` seconds of everything in the current zone that runs without the player: stepWorld calls it every tick, and
 * sim/catchup.ts in longer steps for the time spent in another zone. `slow` runs the look-around work, which is due
 * every SLOW_TICKS * SIM_DT seconds. Drones move in `droneSteps` parts, so a long step loses little at each landing.
 */
export function stepZone(state: WorldState, dt: number, slow: boolean, droneSteps = 1): void {
  if (zoneOf(state) !== 'frost') idleMeltTowers(state.machines);
  // the zone's energy budget decides which machines run (all or none of the energy users)
  applyPower(state.machines);
  // the cold freezes what no heater reaches, and times the surges
  if (zoneOf(state) === 'frost') stepFrost(state, dt);
  if (zoneOf(state) === 'drowned') {
    const before = state.tideClock ?? 0;
    stepTide(state, worldVi(state), dt);
    state.gathered = regrowDrowned(state.gathered, before, state.tideClock!);
    const level = waterLevelOf(state, worldVi(state), zoneFullVi());
    stepFloating(state, level);
    // a bag dropped in the water floats where its owner fell, rising and falling with the tide
    for (const b of state.bags ?? []) {
      const bed = heightAt(b.x, b.z, state.seed);
      if (bed < -1 && b.y < level + 0.5) b.y = Math.max(bed, level - 0.12);
    }
  }
  stepProduction(state.machines, state.containers, dt, state.growRate, state.seed);
  // Nursery trees inside a busy Pollinator Hive's radius grow faster
  const hives = busyHives(state.machines);
  stepGroves(state, dt * (state.growRate || 1), hives.length ? (t) => pollenAt(hives, t.x, t.z) : undefined);
  // Vi grows only from working machines, factor by factor
  const f = ensureFactors(state);
  const rates = factorRates(state.machines);
  for (const k of FACTORS) f[k] += rates[k] * dt;
  state.terraform = terraformFromVi(viTotal(f));
  // machines fill and empty their own slots: forget sorted spots whose item has gone, twice a second
  if (state.layouts && slow) syncLayouts(state);
  // these look around for neighbours, so twice a second is plenty
  if (slow) {
    stepAssemblers(state.machines, state.structures, state.containers, SIM_DT * SLOW_TICKS);
    stepScanners(state, SIM_DT * SLOW_TICKS);
    dispatchDrones(state, dronesGrounded(state));
  }
  for (let i = 0; i < droneSteps; i++) stepDrones(state, dt / droneSteps);
}

/** Fixed-timestep accumulator. Returns the render interpolation alpha. */
export class FixedStepper {
  private acc = 0;
  constructor(
    private readonly dt: number,
    private readonly maxSteps = 5,
  ) {}
  advance(frameSeconds: number, step: (dt: number) => void): number {
    this.acc += Math.min(frameSeconds, 0.25);
    let n = 0;
    while (this.acc >= this.dt && n++ < this.maxSteps) {
      step(this.dt);
      this.acc -= this.dt;
    }
    if (n >= this.maxSteps) this.acc = 0;
    return this.acc / this.dt;
  }
}
