/**
 * Drone Docks (Matt, 2026-12-27): mechanical dragonflies that fetch and carry, set up with simple switches.
 * - A machine with "Drones collect" on has what it made taken to a Storage locker.
 * - A locker is told what to hold (one item, or anything); only those lockers are dropped off at or taken from.
 * - An Assembler and a Compost Bin are brought what they are short of.
 * A dock comes with two drones and holds up to 25. Each carries 3 of one item (6 from the Mk2), one drone to a job,
 * with no range limit: what it goes for and the room it goes to are held for it before it takes off. They never
 * touch the backpack or caches. No new flights without power or during a hazard surge; those in the air finish.
 * Pure data and maths: no DOM, no three.js.
 */
import { WALL_H, rotXZ, type Structure } from './build';
import { assemblerRecipe, assemblerSources, feedKey, stockOf } from './assembler';
import { roomFor, slotsUsed, takeFrom, addTo } from './inventory';
import type { Items } from './items';
import { MACHINE_DATA } from './machine-defs';
import { machineBox, type Machine } from './machines';
import { floorOf, isStorage, storageSlots } from './nearby';
import {
  ASSEMBLER_SLOTS,
  COMPOST_SLOTS,
  isAlgae,
  isAssembler,
  isCompost,
  isCondenser,
  isCoop,
  isCoreDrill,
  isExtractor,
  isHive,
  levelOfMachine,
  producerSlots,
} from './production';
import { heightAt } from './terrain';

export const DRONES_WITH_DOCK = 2;
export const DRONES_MAX = 25;
/** By dock level. */
export const DRONE_CARRY = [3, 6];
export const DRONE_SPEED = [8, 12];
/** What a locker set to take every item is set to. */
export const ANY_STOCK = 'any';
/** Seconds of each flight spent lifting off and setting down, on top of the distance. */
const LIFT_SECONDS = 2.4;
/** Fiber a Compost Bin is kept stocked with. */
const COMPOST_FIBER = 4;
/** Crafts' worth of each material an Assembler is brought. */
const ASSEMBLER_BATCHES = 2;

/**
 * The dock's six landing pads in its own space: angle (degrees from +x, towards -z), height of the pad. All 1.02 m
 * out. Must match PADS in art/tools/mach_drones.py.
 */
export const DOCK_PADS = [30, 90, 150, 210, 270, 330].map((deg, i) => {
  const a = (deg * Math.PI) / 180;
  return { x: Math.cos(a) * 1.02, y: i % 2 === 0 ? 1.22 : 0.8, z: -Math.sin(a) * 1.02 };
});
/** A parked drone's origin above its pad. */
export const PARK_LIFT = 0.3;

export type DronePhase = 'out' | 'carry' | 'back' | 'hold';
export interface DroneJob {
  item: string;
  /** reserved at the source while flying out, carried after */
  n: number;
  /** out to the source, carrying to the destination, flying home, or waiting on its pad with nowhere to put it */
  phase: DronePhase;
  from: number;
  to: number;
  /** where this leg started, and the height it cruises at */
  x: number;
  y: number;
  z: number;
  top: number;
  /** seconds into the leg, and how long it takes */
  t: number;
  dur: number;
  /** the pad it left, or is coming home to */
  pad: number;
}

export interface Point {
  x: number;
  y: number;
  z: number;
}

export interface DroneWorld {
  machines: Machine[];
  structures: readonly Structure[];
  containers: Record<string, Items>;
  seed: number;
}

export const isDroneDock = (m: Pick<Machine, 'type'>) => MACHINE_DATA[m.type]?.family === 'drone_dock';
export const droneCount = (m: Machine) => m.drones ?? DRONES_WITH_DOCK;
export const idleDrones = (m: Machine) => droneCount(m) - (m.jobs?.length ?? 0);
/** Drones sitting at the dock: free ones and those waiting with a load. */
export const parkedDrones = (m: Machine) =>
  droneCount(m) - (m.jobs?.filter((j) => j.phase !== 'hold').length ?? 0);

/** Machines that have something for a drone to take away. */
export const canCollect = (m: Pick<Machine, 'type'>) =>
  isExtractor(m) ||
  isCondenser(m) ||
  isCompost(m) ||
  isHive(m) ||
  isCoop(m) ||
  isAlgae(m) ||
  isAssembler(m) ||
  isCoreDrill(m);

/** Everything in a removed dock beyond what its own cost gives back: extra drones and what they were carrying. */
export function dockContents(m: Machine): Items {
  const out: Items = {};
  const extra = droneCount(m) - DRONES_WITH_DOCK;
  if (extra > 0) out.drone = extra;
  for (const j of m.jobs ?? []) if (j.phase !== 'out' && j.n > 0) out[j.item] = (out[j.item] ?? 0) + j.n;
  return out;
}

/** Where a drone hovers to load or unload at `m`: just over it, or over the roof when it is indoors. */
export function hoverPoint(m: Machine, structures: readonly Structure[]): Point {
  const b = machineBox(m);
  const floor = floorOf(m, structures);
  const y = floor ? floor.y + WALL_H + 1.6 : m.y + (MACHINE_DATA[m.type]?.h ?? 1) + 0.55;
  return { x: b.cx, y, z: b.cz };
}

/** A drone's place on pad `pad` of a dock. */
export function padPoint(dock: Machine, pad: number): Point {
  const p = DOCK_PADS[pad % DOCK_PADS.length];
  const [x, z] = rotXZ(p.x, p.z, dock.rot);
  return { x: dock.x + x, y: dock.y + p.y + PARK_LIFT, z: dock.z + z };
}

const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** The flight path: up, across at `top`, and down. `u` runs 0 to 1. */
export function flightPoint(a: Point, b: Point, top: number, u: number): Point {
  const s = smooth((u - 0.08) / 0.84);
  let y = a.y + (top - a.y) * smooth(u / 0.28);
  y += (b.y - y) * smooth((u - 0.72) / 0.28);
  return { x: a.x + (b.x - a.x) * s, y, z: a.z + (b.z - a.z) * s };
}

/** Where a job's current leg ends. A machine taken apart mid-flight leaves its drone where it set out. */
export function legEnd(
  dock: Machine,
  j: DroneJob,
  byId: (id: number) => Machine | undefined,
  structures: readonly Structure[],
): Point {
  if (j.phase === 'back' || j.phase === 'hold') return padPoint(dock, j.pad);
  const m = byId(j.phase === 'out' ? j.from : j.to);
  return m ? hoverPoint(m, structures) : { x: j.x, y: j.y, z: j.z };
}

/** Start a leg from `a` to `b`. */
function fly(w: DroneWorld, dock: Machine, j: DroneJob, phase: DronePhase, a: Point, b: Point): void {
  let top = Math.max(a.y, b.y) + 1;
  // clear the ground and any roofs between
  for (let i = 1; i < 8; i++) {
    const k = i / 8;
    const ground = heightAt(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k, w.seed);
    top = Math.max(top, ground + WALL_H + 1.8);
  }
  const speed = DRONE_SPEED[levelOfMachine(dock) - 1] ?? DRONE_SPEED[0];
  j.phase = phase;
  j.x = a.x;
  j.y = a.y;
  j.z = a.z;
  j.top = top;
  j.t = 0;
  j.dur = LIFT_SECONDS + Math.hypot(b.x - a.x, b.z - a.z) / speed;
}

const boxKey = (m: Machine) => (isAssembler(m) ? feedKey(m) : `machine:${m.id}`);

/** Drones' reservations across every dock, as of now. */
function reservations(w: DroneWorld) {
  const out: DroneJob[] = [];
  for (const m of w.machines) if (m.jobs) out.push(...m.jobs);
  return {
    /** of `item` promised to drones still flying out to `from` */
    taken: (from: number, item: string) =>
      out.reduce((s, j) => s + (j.phase === 'out' && j.from === from && j.item === item ? j.n : 0), 0),
    /** of `item` (or of anything) on its way to `to` */
    coming: (to: number, item?: string) =>
      out.reduce(
        (s, j) =>
          s +
          ((j.phase === 'out' || j.phase === 'carry') && j.to === to && (!item || j.item === item) ? j.n : 0),
        0,
      ),
  };
}
type Reserved = ReturnType<typeof reservations>;

/** How many more `item` a destination will take, counting what is already on its way. */
function roomAt(w: DroneWorld, m: Machine, item: string, r: Reserved): number {
  const box = w.containers[boxKey(m)] ?? {};
  if (isStorage(m))
    return m.stock === ANY_STOCK || m.stock === item
      ? roomFor(item, storageSlots(m), box) - r.coming(m.id)
      : 0;
  if (isCompost(m)) {
    if (item !== 'fiber') return 0;
    const want = COMPOST_FIBER - (box.fiber ?? 0) - r.coming(m.id, item);
    return Math.min(want, roomFor(item, COMPOST_SLOTS, box) - r.coming(m.id));
  }
  if (isAssembler(m)) {
    const need = assemblerRecipe(m)?.cost[item];
    if (!need) return 0;
    return need * ASSEMBLER_BATCHES - inReach(w, m, item) - r.coming(m.id, item);
  }
  return 0;
}

/** How much of `item` an Assembler already has to hand: brought by drones, or in the machines beside it. */
function inReach(w: DroneWorld, m: Machine, item: string): number {
  let n = w.containers[feedKey(m)]?.[item] ?? 0;
  for (const s of assemblerSources(m, w.machines, w.structures)) n += stockOf(s, item, w.containers);
  return n;
}

/** The locker to put `item` in: one set to it before one set to anything, then the nearest. */
function pickLocker(w: DroneWorld, item: string, near: Point, r: Reserved, not?: number): Machine | null {
  let best: Machine | null = null;
  let score = Infinity;
  for (const m of w.machines) {
    if (!isStorage(m) || !m.stock || m.id === not || roomAt(w, m, item, r) < 1) continue;
    const d = Math.hypot(m.x - near.x, m.z - near.z) + (m.stock === item ? 0 : 1e6);
    if (d < score) [best, score] = [m, d];
  }
  return best;
}

/** What a drone may still take of `item` from `m`. */
function spare(w: DroneWorld, m: Machine, item: string, r: Reserved): number {
  if (isStorage(m)) {
    if (m.stock !== ANY_STOCK && m.stock !== item) return 0;
  } else {
    if (!m.collect || !canCollect(m)) return 0;
    if (isCompost(m) && item !== 'compost') return 0;
  }
  return (w.containers[`machine:${m.id}`]?.[item] ?? 0) - r.taken(m.id, item);
}

interface Wanted {
  item: string;
  n: number;
  from: Machine;
  to: Machine;
}

/** The next flight worth making: feed what is short first, then empty the fullest machine. */
function nextFlight(w: DroneWorld, carry: number, r: Reserved): Wanted | null {
  // materials an Assembler draws on itself are left where they are
  const held = new Map<string, number>();
  for (const a of w.machines) {
    if (!isAssembler(a) || !assemblerRecipe(a)) continue;
    for (const s of assemblerSources(a, w.machines, w.structures))
      for (const [k, n] of Object.entries(assemblerRecipe(a)!.cost)) {
        const key = `${s.id}:${k}`;
        held.set(key, Math.max(held.get(key) ?? 0, n * ASSEMBLER_BATCHES));
      }
  }
  const free = (m: Machine, item: string) => spare(w, m, item, r) - (held.get(`${m.id}:${item}`) ?? 0);

  for (const to of w.machines) {
    let needs: string[];
    if (isCompost(to)) needs = ['fiber'];
    else if (isAssembler(to)) {
      const recipe = assemblerRecipe(to);
      if (!recipe || roomFor(recipe.id, ASSEMBLER_SLOTS, w.containers[`machine:${to.id}`] ?? {}) < 1)
        continue;
      needs = Object.keys(recipe.cost);
    } else continue;
    for (const item of needs) {
      const room = roomAt(w, to, item, r);
      if (room < 1) continue;
      let from: Machine | null = null;
      let best = Infinity;
      for (const m of w.machines) {
        if (m === to || free(m, item) < 1) continue;
        // producers before lockers, so they are emptied; then the nearest
        const d = Math.hypot(m.x - to.x, m.z - to.z) + (isStorage(m) ? 1e6 : 0);
        if (d < best) [from, best] = [m, d];
      }
      if (from) return { item, n: Math.min(carry, room, free(from, item)), from, to };
    }
  }

  const producers = w.machines
    .filter((m) => m.collect && canCollect(m))
    .map((m) => ({ m, full: slotsUsed(w.containers[`machine:${m.id}`] ?? {}) / (producerSlots(m) || 1) }))
    .filter((p) => p.full > 0)
    .sort((a, b) => b.full - a.full);
  // an item no locker will take is not asked about again: with them all full, that is most of this function's work
  const nowhere = new Set<string>();
  for (const { m } of producers) {
    for (const item of Object.keys(w.containers[`machine:${m.id}`] ?? {})) {
      const have = free(m, item);
      if (have < 1 || nowhere.has(item)) continue;
      const to = pickLocker(w, item, m, r);
      if (to) return { item, n: Math.min(carry, have, roomAt(w, to, item, r)), from: m, to };
      nowhere.add(item);
    }
  }
  return null;
}

/** Send drones out: called a couple of times a second. Each dock launches at most one at a time. */
export function dispatchDrones(w: DroneWorld, grounded: boolean): void {
  if (grounded) return;
  const docks = w.machines.filter((m) => isDroneDock(m) && m.working);
  if (!docks.length) return;
  // loads with nowhere to go leave as soon as somewhere opens up
  const stuck = new Set<string>();
  for (const dock of docks)
    for (const j of dock.jobs ?? []) {
      if (j.phase !== 'hold' || stuck.has(j.item)) continue;
      const a = padPoint(dock, j.pad);
      const to = pickLocker(w, j.item, a, reservations(w));
      if (!to) {
        stuck.add(j.item);
        continue;
      }
      j.to = to.id;
      fly(w, dock, j, 'carry', a, hoverPoint(to, w.structures));
    }
  const free = docks.filter((m) => idleDrones(m) > 0);
  while (free.length) {
    const carry = Math.max(...free.map((m) => DRONE_CARRY[levelOfMachine(m) - 1] ?? DRONE_CARRY[0]));
    const want = nextFlight(w, carry, reservations(w));
    if (!want) return;
    // the nearest dock with a drone free takes it
    const at = want.from;
    free.sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z));
    const dock = free.shift()!;
    const pad = Math.min(DOCK_PADS.length, parkedDrones(dock)) - 1;
    const job: DroneJob = {
      item: want.item,
      n: Math.min(want.n, DRONE_CARRY[levelOfMachine(dock) - 1] ?? DRONE_CARRY[0]),
      phase: 'out',
      from: want.from.id,
      to: want.to.id,
      x: 0,
      y: 0,
      z: 0,
      top: 0,
      t: 0,
      dur: 1,
      pad: Math.max(0, pad),
    };
    fly(w, dock, job, 'out', padPoint(dock, job.pad), hoverPoint(want.from, w.structures));
    (dock.jobs ??= []).push(job);
  }
}

/** A drone reached the end of its leg. Returns false once it is home with nothing left to do. */
function arrive(w: DroneWorld, dock: Machine, j: DroneJob): boolean {
  const byId = (id: number) => w.machines.find((m) => m.id === id);
  const here = legEnd(dock, j, byId, w.structures);
  const home = () => {
    j.pad = Math.min(DOCK_PADS.length - 1, parkedDrones(dock));
    fly(w, dock, j, 'back', here, padPoint(dock, j.pad));
  };
  const onward = (not?: number) => {
    // while it chooses, its own load must not count against the room
    j.phase = 'back';
    const r = reservations(w);
    const kept = not === undefined ? byId(j.to) : undefined;
    const to = kept && roomAt(w, kept, j.item, r) > 0 ? kept : pickLocker(w, j.item, here, r, not);
    if (!to) return home();
    j.to = to.id;
    fly(w, dock, j, 'carry', here, hoverPoint(to, w.structures));
  };

  if (j.phase === 'out') {
    const src = byId(j.from);
    const got = src ? takeFrom((w.containers[`machine:${src.id}`] ??= {}), j.item, j.n) : 0;
    j.n = got;
    if (got > 0) onward();
    else home();
    return true;
  }
  if (j.phase === 'carry') {
    const to = byId(j.to);
    if (to) {
      // a locker set to something else since takeoff is left alone
      let k = 0;
      const box = (w.containers[boxKey(to)] ??= {});
      if (isAssembler(to)) k = assemblerRecipe(to)?.cost[j.item] ? j.n : 0;
      else if (isCompost(to)) k = j.item === 'fiber' ? Math.min(j.n, roomFor(j.item, COMPOST_SLOTS, box)) : 0;
      else if (isStorage(to) && (to.stock === ANY_STOCK || to.stock === j.item))
        k = Math.min(j.n, roomFor(j.item, storageSlots(to), box));
      if (k > 0) addTo(box, j.item, k);
      j.n -= k;
    }
    if (j.n > 0) onward(j.to);
    else home();
    return true;
  }
  // home: wait with a load nobody has room for, else it is free again
  if (j.n > 0) {
    j.phase = 'hold';
    j.t = 0;
    return true;
  }
  return false;
}

/** Move every drone in the air. */
export function stepDrones(w: DroneWorld, dt: number): void {
  for (const dock of w.machines) {
    const jobs = dock.jobs;
    if (!jobs?.length) continue;
    for (let i = jobs.length - 1; i >= 0; i--) {
      const j = jobs[i];
      if (j.phase === 'hold') continue;
      j.t += dt;
      if (j.t >= j.dur && !arrive(w, dock, j)) jobs.splice(i, 1);
    }
  }
}
