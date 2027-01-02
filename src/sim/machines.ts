/**
 * Machines: placeable, footprint-based devices (power, water, industry, life, terraforming). Pure data and math,
 * like build.ts; the renderer derives its models from `MACHINE_DATA` (generated from the art exports).
 *
 * A machine's footprint is the ground bounding box of its model. `x, z` is where the model origin sits, and the
 * footprint centre is offset from it by the model's own (cx, cz), rotated with the machine.
 */
import type { DroneJob } from './drones';
import type { Puff } from './puffram';
import { MACHINE_DATA, type MachineDef as MachineData } from './machine-defs';
import {
  PIECES,
  cutsFor,
  footprint as structureFootprint,
  onFrostIce,
  openingWidth,
  rotXZ,
  terrainHeight,
  type Door,
  type Side,
  type Structure,
  type StructureType,
} from './build';
import { glacierEdge } from './frost-terrain';
import { waterLevelOf } from './drowned-water';
import { isHaulOut, isRoost } from './companions';
import { deckAt, floatPlacement, isFloatingType, onDecks } from './floating';
import { viTotal, zoneFullVi } from './vitality';
import { isDrowned, isFrost } from './zone';

export { MACHINE_DATA };
export type MachineType = string;
export type CropKind = 'berry' | 'potato' | 'gourd';
export const CROP_KINDS: readonly CropKind[] = ['berry', 'potato', 'gourd'];

export interface Machine {
  id: number;
  type: MachineType;
  x: number;
  y: number; // ground height under the machine
  z: number;
  rot: 0 | 1 | 2 | 3;
  /** Running: set every tick from the zone's energy budget (sim/energy.ts). Working machines animate. */
  working: boolean;
  /** Drowned City: built on this Float Deck, and riding the tide with it (sim/floating.ts). */
  deck?: number;
  /** Growers: the crop in the first bed and how many seconds it has grown. */
  crop?: Crop;
  /** Growers with more than one bed (Grow Cell Mk2, Farm Plot): beds 2 and on, null when empty. */
  beds?: (Crop | null)[];
  /** Extractor / Compost Bin: seconds into the current item (sim/production.ts). */
  progress?: number;
  /** Extractor / Compost Bin: items made so far (drives the Extractor's random picks). Destroyer: items destroyed. */
  made?: number;
  /** Level 3 Extractor: the basic resource the player chose to dig. Assembler: the part it makes. */
  choice?: string;
  /** Grass Spreader: grass ready to cut with the Shovel (fractional while it regrows). */
  grass?: number;
  /** Sapling Nursery: seconds towards its next seed pod (sim/grove.ts); `progress` times the next sapling. */
  pod?: number;
  /** Pollinator Hive: seconds its bees have spread wildflowers (up to MEADOW_SECONDS, sim/production.ts). */
  meadow?: number;
  /** Pollinator Hive: seconds towards its next jar of Honey (sim/production.ts). */
  honey?: number;
  /** Animal Habitat: dune hoppers living round it (up to HOPPER_MAX, sim/production.ts). */
  hoppers?: number;
  /** Hen Coop: hens living round it (up to HEN_MAX), and seconds towards its next Egg and Feather (hen-seconds). */
  hens?: number;
  laying?: number;
  moult?: number;
  /** Algae Tower: seconds its crust has been spreading (stops at CRUST_SECONDS) */
  crust?: number;
  /** Sapling Nursery: its last try found no open, flat ground above the lake line to plant on. */
  stuck?: boolean;
  /** Shearing Shed: its Puffram and how much wool each has on (sim/puffram.ts); `progress` times the next to come. */
  puffs?: Puff[];
  /** Destroyer: "Destroy when full" is on, so it empties itself whenever its slots fill up. */
  autoDestroy?: boolean;
  /** Frost Spine crop and water machines: no heater reaches it, so it stands still (sim/cold.ts). */
  frozen?: boolean;
  /** Assembler: making something right now (not full, short of materials or without a job). Set by the sim. */
  busy?: boolean;
  /** Drone Dock: how many drones live here (missing: the two it came with) and the flights under way (sim/drones.ts). */
  drones?: number;
  jobs?: DroneJob[];
  /** "Drones collect" is on: they take what it makes to a locker. */
  collect?: boolean;
  /** Storage: what drones keep in it, an item id or 'any' (missing: they leave it alone). */
  stock?: string;
  /** Beacon: the name the player gave it (missing: "Beacon N") and its colour (index into BEACON_COLORS). */
  label?: string;
  color?: number;
  /** Lamps: switched off with E (draws no power, gives no light). */
  off?: boolean;
  /** Plant Pot: seconds its plant has grown (see PLANT_POT_GROW). */
  growth?: number;
}

/** Seconds a Plant Pot's plant takes to grow to full size. */
export const PLANT_POT_GROW = 300;

export const MACHINE_ORDER = Object.keys(MACHINE_DATA);
/** Placeable families in menu order (one entry per family; leveled families cycle through their levels). */
export const MACHINE_FAMILIES: { family: string; label: string; types: MachineType[] }[] = [];
for (const [id, d] of Object.entries(MACHINE_DATA)) {
  let f = MACHINE_FAMILIES.find((x) => x.family === d.family);
  if (!f) MACHINE_FAMILIES.push((f = { family: d.family, label: d.label, types: [] }));
  f.types.push(id);
}

export const MAX_MACHINES = 400;
/** Ground under a machine may vary by at most this many metres across its footprint. */
export const MACHINE_MAX_DEV = 1.0;
/**
 * Low, wide machines sit at the lowest ground under them, so on a slope the high side would bury them: their raised
 * beds need flatter ground (a Farm Plot's beds are only 0.42 m tall, the Shearing Shed's floor 0.15 m).
 */
const FLAT_DEV: Record<string, number> = {
  farm_plot: 0.3,
  grow_cell_mk2: 0.45,
  animal_habitat_4: 0.3,
  animal_habitat_5: 0.35,
};
/** Seconds a crop spends in each of its three growth stages. */
export const CROP_STAGE_SECONDS = 40;

export interface Crop {
  kind: CropKind;
  growth: number;
}

/**
 * Machines that grow crops (Matt, 2026-12-24): the Grow Cell plants on compost; the later Grow Cell Mk2 and Farm Plot
 * have more beds, grow faster and give more per harvest, but each planting needs Fertilizer from the Science Bench.
 */
export interface GrowerDef {
  beds: number;
  /** growth speed against the Grow Cell */
  speed: number;
  /** what each planting takes besides a seed; the Farm Plot takes only the seed (Matt, 2026-12-28) */
  feed?: 'compost' | 'fertilizer';
  /** food per harvest of one bed, lowest and highest */
  yield: [number, number];
}
export const GROWERS: Record<string, GrowerDef> = {
  grow_cell: { beds: 1, speed: 1, feed: 'compost', yield: [1, 1] },
  grow_cell_mk2: { beds: 2, speed: 1.3, feed: 'fertilizer', yield: [2, 3] },
  farm_plot: { beds: 4, speed: 1.3, yield: [2, 3] },
};
export const growerOf = (t: MachineType): GrowerDef | undefined => GROWERS[MACHINE_DATA[t]?.family];
export const isGrowCell = (t: MachineType) => !!growerOf(t);
/** The crop in each bed of a grower (undefined when empty), first bed first. */
export function bedsOf(m: Pick<Machine, 'type' | 'crop' | 'beds'>): (Crop | undefined)[] {
  const n = growerOf(m.type)?.beds ?? 0;
  return Array.from({ length: n }, (_, i) => (i === 0 ? m.crop : (m.beds?.[i - 1] ?? undefined)));
}
export function setBed(m: Machine, i: number, c: Crop | undefined): void {
  if (i === 0) {
    if (c) m.crop = c;
    else delete m.crop;
    return;
  }
  const n = (growerOf(m.type)?.beds ?? 1) - 1;
  const beds = (m.beds ??= Array.from({ length: n }, () => null));
  beds[i - 1] = c ?? null;
}
export const isStatic = (t: MachineType) => MACHINE_DATA[t].clips.length === 0;

export function machineDef(t: MachineType): MachineData {
  return MACHINE_DATA[t];
}

/** Crop stage 1..3 for a growth time; `ripe` once the third stage has run its course. */
export function cropStage(growth: number): { stage: 1 | 2 | 3; ripe: boolean } {
  const s = Math.floor(growth / CROP_STAGE_SECONDS);
  return { stage: (Math.min(2, Math.max(0, s)) + 1) as 1 | 2 | 3, ripe: growth >= CROP_STAGE_SECONDS * 3 };
}

/** Next/previous level of a leveled family, or the same type when there is none. */
export function levelOf(t: MachineType, delta: number): MachineType {
  const fam = MACHINE_FAMILIES.find((f) => f.family === MACHINE_DATA[t].family);
  if (!fam) return t;
  const types = fam.types.filter((x) => !MACHINE_DATA[x].zoneOnly || isDrowned() || x === t);
  const i = types.indexOf(t) + delta;
  return types[Math.min(types.length - 1, Math.max(0, i))];
}

export interface MachineBox {
  cx: number;
  cz: number;
  hx: number;
  hz: number;
}

/** World-space footprint rectangle (axis-aligned, since machines turn in quarter turns). */
export function machineBox(m: Pick<Machine, 'type' | 'x' | 'z' | 'rot'>): MachineBox {
  const d = MACHINE_DATA[m.type];
  const [ox, oz] = rotXZ(d.cx, d.cz, m.rot);
  const swap = m.rot & 1;
  return { cx: m.x + ox, cz: m.z + oz, hx: (swap ? d.d : d.w) / 2, hz: (swap ? d.w : d.d) / 2 };
}

export interface MachinePlacement {
  type: MachineType;
  x: number;
  y: number;
  z: number;
  rot: 0 | 1 | 2 | 3;
  valid: boolean;
  /** why it can't go here, when that isn't plain from the ghost (shown on a refused click) */
  reason?: string;
  /** Drowned City: it would stand on this Float Deck */
  deck?: number;
}

/**
 * The level 1 Animal Habitat must stand within HABITAT_RADIUS of a Grass Spreader, so its dune hoppers have grass to
 * graze (Matt, 2026-12-24). The level 2 Hen Coop can go anywhere.
 */
export const HABITAT_RADIUS = 25;
export const needsGrass = (t: MachineType) =>
  MACHINE_DATA[t]?.family === 'animal_habitat' && (MACHINE_DATA[t].level || 1) === 1;
export function grassInReach(machines: readonly Machine[], x: number, z: number): boolean {
  return machines.some(
    (m) => MACHINE_DATA[m.type]?.family === 'grass' && Math.hypot(m.x - x, m.z - z) < HABITAT_RADIUS,
  );
}

interface MachineState {
  seed: number;
  structures: Structure[];
  machines: Machine[];
  doors?: Door[];
  /** the Drowned City's water and what floats on it */
  boats?: Machine[];
  decks?: Machine[];
  tideClock?: number;
  drain?: number;
  factors?: Parameters<typeof viTotal>[0];
}

/**
 * Things may touch but not overlap (Matt, 2027-01-01). This is the overlap still counted as touching, so that two
 * footprints placed flush are not refused over floating point noise.
 */
const TOUCH = 0.001;
/** Aiming this far into a neighbour or a wall slides the new thing out flush against it instead of refusing. */
const NUDGE = 0.35;
/** Outside, a building's corner posts stand this far proud of its footprint. */
const POST_PROUD = 0.04;
/** Door and window frames (and the window sill) stick out this far either side of the wall plane. */
const FRAME_OUT = { door: 0.31, window: 0.42 };
/** Corner posts reach this far in from the outer edge, inside a building. */
const POST_IN = 0.39;

/**
 * Benches and lockers can also stand inside a building, on its floor (Matt, 2026-12-16: the Workbench belongs
 * indoors). Everything else stays outside.
 */
export const INDOOR_FAMILIES: ReadonlySet<string> = new Set([
  'workbench',
  'menders_bench',
  // the Kitchen stands in the base beside its storage (Matt, 2026-12-24)
  'kitchen',
  // heaters warm their own radius, so they go wherever the warmth is wanted (Matt, 2026-12-25)
  'ember_stove',
  'radiant_heater',
  // a lab bench belongs indoors too (Matt, 2026-12-24)
  'science_bench',
  'assembler',
  'storage',
  'vi_screen',
  'energy_screen',
  // a bin for junk belongs in the base too (Matt, 2026-12-23)
  'destroyer',
  // furniture, lamps and decorations (Matt, 2026-12-24); the light post is for outside only
  'bed',
  'wall_lamp',
  'floor_lamp',
  'table',
  'chair',
  'shelf',
  'rug',
  'fleece_rug',
  'plant_pot',
  'banner',
  'log_frame',
]);
/** Screens are thin and go flat against an inside wall; everything else keeps clear of the corner posts. */
const WALL_HUGGERS: ReadonlySet<string> = new Set(['vi_screen', 'energy_screen']);
export const canGoIndoors = (t: MachineType) => INDOOR_FAMILIES.has(MACHINE_DATA[t]?.family) || isPetNest(t);
/** The level 3 Animal Habitat: Glimmer's nest, which may also stand indoors; there is only ever one Glimmer. */
export const isPetNest = (t: MachineType) =>
  MACHINE_DATA[t]?.family === 'animal_habitat' && MACHINE_DATA[t].level === 3;
/** Building types with a clear floor for machines (the greenhouse is full of planters, the airlock is a passage). */
const INDOOR_PIECES: ReadonlySet<StructureType> = new Set(['dome', 'room', 'corridor', 'junction']);
/** Keep this far in from the outer edge: the wall thickness (the corner posts are checked on their own). */
const INDOOR_EDGE = 0.31;
/** Keep this much floor clear in front of every doorway and joined opening, so nothing blocks the way through. */
const DOORWAY_CLEAR = 1.0;

const SIDES: Side[] = ['E', 'W', 'N', 'S'];

/**
 * World rectangles in front of each opening of building `s` that machines must leave clear. Windows only count for
 * things hung on the wall (a lamp or banner would cover the glass); a bed or a table may stand under a window.
 */
function doorwayZones(s: Structure, state: MachineState, windows: boolean): MachineBox[] {
  const def = PIECES[s.type];
  const cuts = cutsFor(s, { structures: state.structures, doors: state.doors ?? [] });
  const out: MachineBox[] = [];
  for (const side of SIDES)
    for (const c of cuts[side] ?? []) {
      if (c.window && !windows) continue;
      // local rectangle: the opening's span along the wall, DOORWAY_CLEAR deep into the room
      const a0 = c.a0 - 0.1;
      const a1 = c.a1 + 0.1;
      let x0: number, x1: number, z0: number, z1: number;
      if (side === 'E' || side === 'W') {
        const e = side === 'E' ? def.w / 2 : -def.w / 2;
        x0 = Math.min(e, e - Math.sign(e) * DOORWAY_CLEAR);
        x1 = Math.max(e, e - Math.sign(e) * DOORWAY_CLEAR);
        z0 = a0;
        z1 = a1;
      } else {
        const e = side === 'S' ? def.d / 2 : -def.d / 2;
        z0 = Math.min(e, e - Math.sign(e) * DOORWAY_CLEAR);
        z1 = Math.max(e, e - Math.sign(e) * DOORWAY_CLEAR);
        x0 = a0;
        x1 = a1;
      }
      const [ax, az] = rotXZ(x0, z0, s.rot);
      const [bx, bz] = rotXZ(x1, z1, s.rot);
      out.push({
        cx: s.x + (ax + bx) / 2,
        cz: s.z + (az + bz) / 2,
        hx: Math.abs(ax - bx) / 2,
        hz: Math.abs(az - bz) / 2,
      });
    }
  return out;
}

/** The building whose floor the footprint centre is over, if any. */
function hostOf(state: MachineState, box: MachineBox): Structure | null {
  for (const s of state.structures) {
    const f = structureFootprint(s);
    if (box.cx > f.x0 && box.cx < f.x1 && box.cz > f.z0 && box.cz < f.z1) return s;
  }
  return null;
}

/** True if the footprint fits on the host building's floor: inside its walls, clear of doorways, under the ceiling. */
function fitsIndoors(state: MachineState, type: MachineType, box: MachineBox, host: Structure): boolean {
  if (!canGoIndoors(type) || !INDOOR_PIECES.has(host.type)) return false;
  if (MACHINE_DATA[type].h > PIECES[host.type].h - 0.2) return false;
  const inner = floorInside(host, type);
  if (
    box.cx - box.hx < inner.x0 - TOUCH ||
    box.cx + box.hx > inner.x1 + TOUCH ||
    box.cz - box.hz < inner.z0 - TOUCH ||
    box.cz + box.hz > inner.z1 + TOUCH
  )
    return false;
  return !overlapsAny(box, [
    ...cornerPosts(host),
    ...doorwayZones(host, state, !!MACHINE_DATA[type].wallMount),
  ]);
}

/** The part of a building's floor that `type` may cover: up to the walls. */
function floorInside(host: Structure, type: MachineType) {
  const f = structureFootprint(host);
  const edge = WALL_HUGGERS.has(MACHINE_DATA[type].family)
    ? 0.16
    : MACHINE_DATA[type].wallMount
      ? WALL_INNER - 0.01
      : INDOOR_EDGE;
  return { x0: f.x0 + edge, x1: f.x1 - edge, z0: f.z0 + edge, z1: f.z1 - edge };
}

/** The corner posts standing on a building's floor. */
function cornerPosts(host: Structure): MachineBox[] {
  const f = structureFootprint(host);
  const h = POST_IN / 2;
  return [f.x0 + h, f.x1 - h].flatMap((cx) => [f.z0 + h, f.z1 - h].map((cz) => ({ cx, cz, hx: h, hz: h })));
}

/** The inside face of a wall lies this far in from the building's footprint edge (the wall thickness). */
const WALL_INNER = 0.3;
/** Wall-mounted things keep this far from the side walls, clear of the corner posts. */
const MOUNT_CORNER = 0.46;

/**
 * A wall-mounted thing (lamp, banner, shelf, log frame) goes on the inside wall nearest the aim point: turned to
 * face into the room, its back flat on the wall, and slid along the wall to stay clear of the corners.
 */
function wallMountPlacement(
  state: MachineState,
  type: MachineType,
  host: Structure,
  ax: number,
  az: number,
): MachinePlacement {
  const d = MACHINE_DATA[type];
  const f = structureFootprint(host);
  const sides = [
    { dist: az - f.z0, rot: 0 as const }, // north wall: face +z
    { dist: ax - f.x0, rot: 1 as const }, // west wall: face +x
    { dist: f.z1 - az, rot: 2 as const }, // south wall: face -z
    { dist: f.x1 - ax, rot: 3 as const }, // east wall: face -x
  ];
  const { rot } = sides.reduce((a, b) => (b.dist < a.dist ? b : a));
  const back = WALL_INNER + d.d / 2;
  const half = d.w / 2 + MOUNT_CORNER;
  const clampTo = (v: number, lo: number, hi: number) =>
    lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v));
  let x: number;
  let z: number;
  if (rot === 0 || rot === 2) {
    z = rot === 0 ? f.z0 + back : f.z1 - back;
    x = clampTo(ax, f.x0 + half, f.x1 - half);
  } else {
    x = rot === 1 ? f.x0 + back : f.x1 - back;
    z = clampTo(az, f.z0 + half, f.z1 - half);
  }
  const at = machineBox({ type, x, z, rot });
  // slide along the wall (never off it) to sit flush beside whatever is already there
  const obstacles = state.machines.map(machineBox);
  const box = nudged(at, obstacles, undefined, rot === 0 || rot === 2 ? 'x' : 'z');
  const p: MachinePlacement = {
    type,
    x: x + box.cx - at.cx,
    y: host.y,
    z: z + box.cz - at.cz,
    rot,
    valid: false,
  };
  if (state.machines.length >= MAX_MACHINES || !fitsIndoors(state, type, box, host)) return p;
  p.valid = !overlapsMachine(state.machines, box);
  return p;
}

/** The building whose floor (x, z) is over, if any. */
function buildingAt(state: MachineState, x: number, z: number): Structure | null {
  return hostOf(state, { cx: x, cz: z, hx: 0, hz: 0 });
}

/** Where `type` would go if the player aims at (ax, az): the footprint centre follows the aim point. */
export function findMachinePlacement(
  state: MachineState,
  type: MachineType,
  ax: number,
  az: number,
  rotIn: number,
): MachinePlacement {
  const rot = (((rotIn % 4) + 4) % 4) as Machine['rot'];
  const d = MACHINE_DATA[type];
  if (isFloatingType(type)) {
    const whole = { boats: state.boats, decks: state.decks, doors: state.doors ?? [], ...state };
    if (!isDrowned())
      return { type, x: ax, y: 0, z: az, rot, valid: false, reason: 'Only in the Drowned City' };
    const level = waterLevelOf(state, state.factors ? viTotal(state.factors) : 0, zoneFullVi());
    return { type, ...floatPlacement(whole, type, ax, az, rot, level) };
  }
  const only = isPetNest(type)
    ? ([isPetNest, 'You already have a Glimmer and its nest'] as const)
    : isHaulOut(type)
      ? ([isHaulOut, 'You already have a Skerry and its haul-out'] as const)
      : isRoost(type)
        ? ([isRoost, 'You already have a Skimsail and its roost'] as const)
        : null;
  if (only && state.machines.some((m) => only[0](m.type)))
    return { type, x: ax, y: terrainHeight(state)(ax, az), z: az, rot, valid: false, reason: only[1] };
  if (d.wallMount) {
    const s = buildingAt(state, ax, az);
    if (s) return wallMountPlacement(state, type, s, ax, az);
    return { type, x: ax, y: terrainHeight(state)(ax, az), z: az, rot, valid: false };
  }
  const [ox, oz] = rotXZ(d.cx, d.cz, rot);
  let x = ax - ox;
  let z = az - oz;
  let box = machineBox({ type, x, z, rot });
  const host = hostOf(state, box);
  const deck = isDrowned() ? deckAt(state.decks, box.cx, box.cz) : null;
  const machines = state.machines.map(machineBox);
  /** Slide off neighbours and walls, so the thing ends up flush against what it was aimed into. */
  const settle = (obstacles: readonly MachineBox[], inside?: Rect) => {
    const to = nudged(box, obstacles, inside);
    x += to.cx - box.cx;
    z += to.cz - box.cz;
    box = to;
  };
  if (host) {
    // aimed at a building's floor: benches and lockers stand on it, everything else is refused
    if (canGoIndoors(type) && INDOOR_PIECES.has(host.type))
      settle([...machines, ...cornerPosts(host)], floorInside(host, type));
    const p: MachinePlacement = { type, x, y: host.y, z, rot, valid: false };
    if (host.deck !== undefined) p.deck = host.deck;
    if (state.machines.length >= MAX_MACHINES || !fitsIndoors(state, type, box, host)) return p;
    p.valid = !overlapsMachine(state.machines, box);
    return p;
  }
  if (deck) {
    // out on a Float Deck: anything that stands outdoors, wholly on the planks
    settle([...machines, ...buildingBoxes(state)]);
    const p: MachinePlacement = { type, x, y: deck.y, z, rot, valid: false, deck: deck.id };
    if (state.machines.length >= MAX_MACHINES || d.place === 'indoor') return p;
    if (!onDecks(state.decks, box.cx - box.hx, box.cx + box.hx, box.cz - box.hz, box.cz + box.hz)) return p;
    if (d.family === 'air_bell' || d.family === 'core_drill') return p;
    if (overlapsAny(box, buildingBoxes(state)) || overlapsMachine(state.machines, box)) return p;
    p.valid = !needsGrass(type) && !isPetNest(type);
    return p;
  }
  settle([...machines, ...buildingBoxes(state)]);
  const hf = terrainHeight(state);
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i <= 4; i++)
    for (let j = 0; j <= 4; j++) {
      const h = hf(box.cx - box.hx + (2 * box.hx * i) / 4, box.cz - box.hz + (2 * box.hz * j) / 4);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
  // sit on the lowest corner so nothing floats; the uphill side is buried a little. Glimmer's nest is shallow and
  // woven to the ground, so it settles halfway up instead and wants gentler ground
  const nest = isPetNest(type);
  const p: MachinePlacement = { type, x, y: nest ? (lo + hi) / 2 : lo, z, rot, valid: false };
  if (
    state.machines.length >= MAX_MACHINES ||
    hi - lo > (nest ? 0.2 : (FLAT_DEV[type] ?? FLAT_DEV[MACHINE_DATA[type].family] ?? MACHINE_MAX_DEV))
  )
    return p;
  // beds, rugs and things hung on walls belong inside a building
  if (d.place === 'indoor') return p;
  // the Core Drill bites only into glacier ice
  if (d.family === 'core_drill' && !(isFrost() && glacierEdge(box.cx, box.cz) > Math.max(box.hx, box.hz))) {
    p.reason = 'The Core Drill can only stand on the glacier';
    return p;
  }
  const foot = { x0: box.cx - box.hx, x1: box.cx + box.hx, z0: box.cz - box.hz, z1: box.cz + box.hz };
  if (onFrostIce(foot, state.seed)) {
    p.reason = 'Nothing can be built on the ice: it will break as the zone thaws';
    return p;
  }
  if (isDrowned()) {
    const why = drownedRule(d.family, lo, hi, state.drain ?? 0);
    if (why) {
      p.reason = why;
      return p;
    }
  }
  if (overlapsAny(box, buildingBoxes(state))) return p;
  if (overlapsMachine(state.machines, box)) return p;
  if (needsGrass(type) && !grassInReach(state.machines, x, z)) {
    p.reason = `Build it within ${HABITAT_RADIUS} m of a Grass Spreader: the green areas show where`;
    return p;
  }
  p.valid = true;
  return p;
}

interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** The ground buildings take up seen from outside: the pieces themselves and their door and window frames. */
function buildingBoxes(state: MachineState): MachineBox[] {
  const out = state.structures.map((s) => {
    const f = structureFootprint(s);
    return {
      cx: (f.x0 + f.x1) / 2,
      cz: (f.z0 + f.z1) / 2,
      hx: (f.x1 - f.x0) / 2 + POST_PROUD,
      hz: (f.z1 - f.z0) / 2 + POST_PROUD,
    };
  });
  for (const d of state.doors ?? []) {
    const along = openingWidth(d) / 2 + 0.12;
    const across = FRAME_OUT[d.kind ?? 'door'];
    out.push({ cx: d.x, cz: d.z, hx: d.rot ? across : along, hz: d.rot ? along : across });
  }
  return out;
}

/** True if two footprints cover some of the same ground (touching edges do not count). */
const overlap = (a: MachineBox, b: MachineBox) =>
  Math.abs(a.cx - b.cx) < a.hx + b.hx - TOUCH && Math.abs(a.cz - b.cz) < a.hz + b.hz - TOUCH;
const overlapsAny = (box: MachineBox, others: readonly MachineBox[]) => others.some((o) => overlap(box, o));

/**
 * `box` moved no more than NUDGE along each axis so that it lies in `inside` and overlaps none of `obstacles`, each
 * push going the shortest way out (or only along `axis`). The box comes back unmoved when that is not enough.
 */
function nudged(
  box: MachineBox,
  obstacles: readonly MachineBox[],
  inside?: Rect,
  axis?: 'x' | 'z',
): MachineBox {
  const to = { ...box };
  const clampTo = (v: number, lo: number, hi: number) => (lo > hi ? v : Math.min(hi, Math.max(lo, v)));
  // a few passes: getting off one neighbour can run into the next
  for (let i = 0; i < 4; i++) {
    if (inside) {
      to.cx = clampTo(to.cx, inside.x0 + to.hx, inside.x1 - to.hx);
      to.cz = clampTo(to.cz, inside.z0 + to.hz, inside.z1 - to.hz);
    }
    const o = obstacles.find((b) => overlap(to, b));
    if (!o) {
      const near = Math.abs(to.cx - box.cx) <= NUDGE && Math.abs(to.cz - box.cz) <= NUDGE;
      return near ? to : box;
    }
    const px = to.hx + o.hx - Math.abs(to.cx - o.cx);
    const pz = to.hz + o.hz - Math.abs(to.cz - o.cz);
    if (axis === 'x' || (!axis && px < pz)) to.cx += to.cx < o.cx ? -px : px;
    else to.cz += to.cz < o.cz ? -pz : pz;
  }
  return box;
}

/**
 * True if machine `m` can become `next` (another level, with its own footprint) without growing into a neighbour,
 * a building or a wall. Anything it already overlaps does not count against it.
 */
export function levelFits(state: MachineState, m: Machine, next: MachineType): boolean {
  const old = machineBox(m);
  const box = machineBox({ type: next, x: m.x, z: m.z, rot: m.rot });
  const others = state.machines.filter((o) => o !== m).map(machineBox);
  const host = hostOf(state, old);
  if (host) {
    const inner = floorInside(host, next);
    const past = (b: MachineBox) =>
      Math.max(
        inner.x0 - (b.cx - b.hx),
        b.cx + b.hx - inner.x1,
        inner.z0 - (b.cz - b.hz),
        b.cz + b.hz - inner.z1,
        0,
      );
    if (past(box) > past(old) + TOUCH) return false;
    others.push(...cornerPosts(host), ...doorwayZones(host, state, false));
  } else others.push(...buildingBoxes(state));
  return !others.some((o) => overlap(box, o) && !overlap(old, o));
}

/**
 * Drowned City ground rules against the high-water line (`high`): nothing is built below it except water machines.
 * The Drain Pump stands at the water's edge and the Air Bell on a drowned floor.
 */
function drownedRule(family: string, lo: number, hi: number, high: number): string | null {
  if (family === 'air_bell')
    return hi > high - 3 ? 'The Air Bell stands on a drowned floor, at least 3 m under high water' : null;
  if (family === 'drain_pump')
    return lo < high - 0.3 || lo > high + 1.8 ? "The Drain Pump stands at the water's edge" : null;
  return lo < high - 0.05 ? 'Below the high water line: build higher up, or on a Float Deck' : null;
}

function overlapsMachine(machines: readonly Machine[], box: MachineBox): boolean {
  return machines.some((m) => overlap(box, machineBox(m)));
}

/** Machines standing on building `s`'s floor (taken apart with it). */
export function machinesInside(machines: readonly Machine[], s: Structure): Machine[] {
  const f = structureFootprint(s);
  return machines.filter((m) => {
    const b = machineBox(m);
    return b.cx > f.x0 && b.cx < f.x1 && b.cz > f.z0 && b.cz < f.z1 && Math.abs(m.y - s.y) < 0.5;
  });
}

/** Nearest machine whose footprint contains the point (for aiming and removal). */
export function machineAt(machines: readonly Machine[], x: number, y: number, z: number, pad = 0.1) {
  for (const m of machines) {
    const b = machineBox(m);
    if (
      Math.abs(x - b.cx) < b.hx + pad &&
      Math.abs(z - b.cz) < b.hz + pad &&
      y > m.y - 0.6 &&
      y < m.y + MACHINE_DATA[m.type].h + 0.5
    )
      return m;
  }
  return null;
}

/** True if (x, z) is within `margin` metres of any machine (keeps props and rocks out from under them). */
export function nearMachine(machines: readonly Machine[], x: number, z: number, margin: number): boolean {
  for (const m of machines) {
    const b = machineBox(m);
    if (Math.abs(x - b.cx) < b.hx + margin && Math.abs(z - b.cz) < b.hz + margin) return true;
  }
  return false;
}

/** First machine along a ray (origin, unit dir), within `maxDist` metres. */
export function aimMachineRay(
  machines: readonly Machine[],
  origin: [number, number, number],
  dir: [number, number, number],
  maxDist = 14,
): { machine: Machine; dist: number } | null {
  for (let t = 0.3; t < maxDist; t += 0.15) {
    const m = machineAt(machines, origin[0] + dir[0] * t, origin[1] + dir[1] * t, origin[2] + dir[2] * t, 0);
    if (m) return { machine: m, dist: t };
  }
  return null;
}
