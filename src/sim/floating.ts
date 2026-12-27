/**
 * What floats in the Drowned City (the approved water, boats and gear plan): the Raft and the Skiff, Float Decks to
 * build on, and the Tide Wheel. They ride the tide. Boats and decks are kept beside the machines (world.boats,
 * world.decks) in the same shape, so the machine art, ghosts and costs serve them too; a boat's `rot` is its heading
 * in quarter turns and may be any number. Anything built on a deck carries the deck's id and moves with it.
 *
 * Pure: the only thing asked of the world outside is `Obstacle`, "is something solid standing here above the water",
 * which the game answers from its colliders.
 */
import { insideShell, nearbyShells } from './drowned-city';
import { CANAL, GATE, alongLine, wallX } from './drowned-terrain';
import type { Door, Structure } from './build';
import type { Machine } from './machines';
import { heightAt } from './terrain';
import { MACHINE_DATA } from './machine-defs';

export const BOAT_TYPES = ['raft', 'skiff'] as const;
export type BoatType = (typeof BOAT_TYPES)[number];
export const DECK_TYPE = 'float_deck';
export const isBoatType = (t: string): t is BoatType => t === 'raft' || t === 'skiff';
export const isFloatingType = (t: string): boolean => isBoatType(t) || t === DECK_TYPE || t === 'tide_wheel';

/** A box of a boat's or a deck's solid parts, in its own frame: centre x/z, size w/d, bottom and top over its origin. */
export type HullBox = [x: number, z: number, w: number, d: number, y0: number, y1: number];

export interface BoatSpec {
  /** top speed forward, m/s, and how fast it gets there */
  speed: number;
  accel: number;
  /** turn rate at speed, radians a second */
  turn: number;
  /** hull size (x, z), for what it bumps into */
  w: number;
  d: number;
  /** where the one steering has their feet, in the boat's own frame: x, height of the deck there, z */
  helm: [number, number, number];
  /** eye height over the helm's deck while steering (the Skiff has a seat) */
  eye: number;
  /** water it needs under it */
  draught: number;
  boxes: HullBox[];
}
export const BOATS: Record<BoatType, BoatSpec> = {
  raft: {
    speed: 3.5,
    accel: 1.4,
    turn: 0.85,
    w: 2.5,
    d: 3.8,
    helm: [0, 0.27, -1.45],
    eye: 1.62,
    draught: 0.5,
    boxes: [[0, -0.1, 2.6, 3.7, -0.45, 0.27]],
  },
  skiff: {
    speed: 10,
    accel: 3.2,
    turn: 1.15,
    w: 2,
    d: 4.8,
    helm: [0, 0.07, -0.45],
    eye: 1.18,
    draught: 0.5,
    boxes: [
      [0, -0.1, 1.9, 4.5, -0.42, 0.07],
      [-0.97, -0.25, 0.14, 4.1, 0, 0.44],
      [0.97, -0.25, 0.14, 4.1, 0, 0.44],
      [0, 2.3, 1.1, 0.45, 0, 0.5],
      [0, 0.62, 0.95, 0.34, 0.06, 0.92],
    ],
  },
};

/** A Float Deck is a square this wide, its top this far over the water. */
export const DECK_SIZE = 4;
export const DECK_FREEBOARD = 0.44;
export const DECK_BOXES: HullBox[] = [[0, 0, 4.06, 4.06, -0.7, 0]];
/** The Tide Wheel rides with its axle's foot this far below the surface. */
export const WHEEL_SINK = 0.35;

/** Is something solid standing above the water at (x, z)? `ignore` is the boat asking. */
export type Obstacle = (x: number, z: number, level: number, ignore: number) => boolean;

export interface FloatState {
  seed: number;
  boats?: Machine[];
  decks?: Machine[];
  machines: Machine[];
  structures: Structure[];
  doors: Door[];
}

/** The deck under (x, z), or null. */
export function deckAt(decks: readonly Machine[] | undefined, x: number, z: number, pad = 0): Machine | null {
  const h = DECK_SIZE / 2 + pad;
  for (const k of decks ?? []) if (Math.abs(x - k.x) <= h && Math.abs(z - k.z) <= h) return k;
  return null;
}

/** Every point of the rectangle stands on some deck. */
export function onDecks(
  decks: readonly Machine[] | undefined,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
): boolean {
  const nx = Math.max(2, Math.ceil((x1 - x0) / 0.5));
  const nz = Math.max(2, Math.ceil((z1 - z0) / 0.5));
  for (let i = 0; i <= nx; i++)
    for (let j = 0; j <= nz; j++)
      if (!deckAt(decks, x0 + ((x1 - x0) * i) / nx, z0 + ((z1 - z0) * j) / nz, 0.06)) return false;
  return true;
}

/** Heading of a boat in radians (three.js rotation.y): its bow points along (sin, cos). */
export const headingOf = (m: Pick<Machine, 'rot'>) => (m.rot as number) * (Math.PI / 2);

/** A point in a floating thing's own frame, in the world. */
export function toWorld(m: Pick<Machine, 'x' | 'z' | 'rot'>, lx: number, lz: number): [number, number] {
  const h = headingOf(m);
  const c = Math.cos(h);
  const s = Math.sin(h);
  return [m.x + lx * c + lz * s, m.z - lx * s + lz * c];
}
export function toLocal(m: Pick<Machine, 'x' | 'z' | 'rot'>, x: number, z: number): [number, number] {
  const h = headingOf(m);
  const c = Math.cos(h);
  const s = Math.sin(h);
  const dx = x - m.x;
  const dz = z - m.z;
  return [dx * c - dz * s, dx * s + dz * c];
}

/** The points round a hull that have to stay afloat and clear. */
function hullPoints(spec: BoatSpec): [number, number][] {
  const w = spec.w / 2;
  const d = spec.d / 2;
  return [
    [0, d],
    [0, -d],
    [-w, d * 0.55],
    [w, d * 0.55],
    [-w, -d * 0.55],
    [w, -d * 0.55],
    [-w, 0],
    [w, 0],
    [0, 0],
  ];
}

/** How many of a boat's hull points are aground or against something, at a given place and heading. */
export function hullBlocked(
  boat: Pick<Machine, 'id' | 'type' | 'x' | 'z' | 'rot'>,
  level: number,
  seed: number,
  solid?: Obstacle,
): number {
  const spec = BOATS[boat.type as BoatType];
  let n = 0;
  for (const [lx, lz] of hullPoints(spec)) {
    const [x, z] = toWorld(boat, lx, lz);
    if (heightAt(x, z, seed) > level - spec.draught || solid?.(x, z, level, boat.id)) n++;
  }
  return n;
}

export interface Helm {
  /** -1 astern .. 1 ahead */
  throttle: number;
  /** -1 port .. 1 starboard (the player's left and right as they face the bow) */
  steer: number;
}

/**
 * Drive a boat one step. `speed` is kept by the caller (it is not saved). Returns the new speed; the boat stops dead
 * against anything, and a boat already stuck can still be steered back out.
 */
export function stepBoat(
  boat: Machine,
  speed: number,
  helm: Helm,
  dt: number,
  level: number,
  seed: number,
  solid?: Obstacle,
): number {
  const spec = BOATS[boat.type as BoatType];
  const want = helm.throttle >= 0 ? helm.throttle * spec.speed : helm.throttle * spec.speed * 0.4;
  const rate = spec.accel * (helm.throttle === 0 ? 0.8 : 1);
  let v = speed + Math.max(-rate * dt, Math.min(rate * dt, want - speed));
  const grip = 0.4 + 0.6 * Math.min(1, Math.abs(v) / (spec.speed * 0.6));
  const turn = -helm.steer * spec.turn * grip * dt * (v < -0.05 ? -1 : 1);
  const before = hullBlocked(boat, level, seed, solid);
  const next = { ...boat, rot: (boat.rot + turn / (Math.PI / 2)) as Machine['rot'] };
  const h = headingOf(next);
  next.x += Math.sin(h) * v * dt;
  next.z += Math.cos(h) * v * dt;
  const after = hullBlocked(next, level, seed, solid);
  if (after > before) return 0;
  if (after > 0) v = Math.max(-1, Math.min(1, v));
  boat.x = next.x;
  boat.z = next.z;
  boat.rot = next.rot;
  return v;
}

/** Where a boat or deck sits now: on the water, or resting on the ground where that has run out. */
export function floatY(m: Pick<Machine, 'type' | 'x' | 'z'>, level: number, seed: number): number {
  const ground = heightAt(m.x, m.z, seed);
  if (m.type === DECK_TYPE) return Math.max(level, ground + 0.05) + DECK_FREEBOARD;
  if (m.type === 'tide_wheel') return Math.max(level - WHEEL_SINK, ground);
  return Math.max(level, ground + 0.3);
}

/** One sim step: everything afloat takes the water's height, and what stands on a deck goes with it. */
export function stepFloating(state: FloatState, level: number): void {
  for (const b of state.boats ?? []) b.y = floatY(b, level, state.seed);
  const tops = new Map<number, number>();
  for (const k of state.decks ?? []) {
    k.y = floatY(k, level, state.seed);
    tops.set(k.id, k.y);
  }
  for (const m of state.machines) {
    if (m.type === 'tide_wheel') m.y = floatY(m, level, state.seed);
    const top = m.deck === undefined ? undefined : tops.get(m.deck);
    if (top !== undefined) m.y = top;
  }
  for (const s of state.structures) {
    const top = s.deck === undefined ? undefined : tops.get(s.deck);
    if (top === undefined) continue;
    const dy = top + DECK_FLOOR_LIFT - s.y;
    if (!dy) continue;
    // doors and windows on this piece's walls ride with it
    for (const d of state.doors)
      if (d.deck === s.deck && Math.abs(d.y - s.y) < 0.02 && Math.hypot(d.x - s.x, d.z - s.z) < 9) d.y += dy;
    s.y += dy;
  }
}
/** A building piece's floor sits this far over the deck it stands on. */
export const DECK_FLOOR_LIFT = 0.1;

// ---- placing ------------------------------------------------------------------------------------
export interface FloatPlacement {
  x: number;
  y: number;
  z: number;
  rot: 0 | 1 | 2 | 3;
  valid: boolean;
  reason?: string;
}

const MAX_BOATS = 6;
const MAX_DECKS = 80;

/** Water deep enough, and nothing standing in it, under a square or a hull. */
function open(points: [number, number][], level: number, seed: number, need: number): boolean {
  return points.every(([x, z]) => {
    if (heightAt(x, z, seed) > level - need) return false;
    // roofs that reach the surface are in the way; ones well below it are sailed over
    return !(insideShell(x, z, seed, 0.2) && shellTop(x, z, seed) > level - 0.35);
  });
}

function shellTop(x: number, z: number, seed: number): number {
  let top = -Infinity;
  for (const s of nearbyShells(x, z, seed)) {
    const c = Math.cos(s.rot);
    const sn = Math.sin(s.rot);
    const dx = x - s.x;
    const dz = z - s.z;
    if (Math.abs(dx * c - dz * sn) < s.w / 2 + 0.2 && Math.abs(dx * sn + dz * c) < s.d / 2 + 0.2)
      top = Math.max(top, s.roofY);
  }
  return top;
}

const overlaps = (a: Machine, x: number, z: number, r: number) => {
  const data = MACHINE_DATA[a.type];
  return Math.hypot(a.x - x, a.z - z) < r + Math.min(data.w, data.d) / 2;
};

/** Where a boat, a deck or the Tide Wheel would go if the player aims at the water at (ax, az). */
export function floatPlacement(
  state: FloatState,
  type: string,
  ax: number,
  az: number,
  rot: 0 | 1 | 2 | 3,
  level: number,
): FloatPlacement {
  let x = ax;
  let z = az;
  if (type === DECK_TYPE) {
    // decks fit edge to edge: take the grid of the nearest one
    let best: Machine | null = null;
    let bestD = DECK_SIZE * 1.5;
    for (const k of state.decks ?? []) {
      const d = Math.hypot(k.x - ax, k.z - az);
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
    if (best) {
      x = best.x + Math.round((ax - best.x) / DECK_SIZE) * DECK_SIZE;
      z = best.z + Math.round((az - best.z) / DECK_SIZE) * DECK_SIZE;
    } else {
      x = Math.round(ax * 2) / 2;
      z = Math.round(az * 2) / 2;
    }
  }
  const y = floatY({ type, x, z }, level, state.seed);
  const p: FloatPlacement = { x, y, z, rot, valid: false };
  const boats = state.boats ?? [];
  const decks = state.decks ?? [];
  if (isBoatType(type)) {
    if (boats.length >= MAX_BOATS) return { ...p, reason: 'You have boats enough: take one apart first' };
    const spec = BOATS[type];
    const probe = { x, z, rot } as Machine;
    const points = hullPoints(spec).map(([lx, lz]) => toWorld(probe, lx, lz));
    if (!open(points, level, state.seed, spec.draught))
      return { ...p, reason: `The ${MACHINE_DATA[type].label} needs open water` };
    if (boats.some((b) => overlaps(b, x, z, spec.d / 2)) || decks.some((k) => deckAt([k], x, z, spec.w / 2)))
      return p;
  } else if (type === DECK_TYPE) {
    if (decks.length >= MAX_DECKS) return p;
    const h = DECK_SIZE / 2 - 0.05;
    const points: [number, number][] = [];
    for (const dx of [-h, 0, h]) for (const dz of [-h, 0, h]) points.push([x + dx, z + dz]);
    if (!open(points, level, state.seed, 0.45)) return { ...p, reason: 'A Float Deck needs open water' };
    if (decks.some((k) => Math.abs(k.x - x) < DECK_SIZE - 0.05 && Math.abs(k.z - z) < DECK_SIZE - 0.05))
      return p;
    if (boats.some((b) => overlaps(b, x, z, DECK_SIZE / 2))) return p;
  } else {
    // the Tide Wheel: in the canal or at the sea gates, where the tide runs hardest
    const inCanal = alongLine(CANAL, x, z).d < 20;
    const atGate = z > GATE.z0 - 10 && z < GATE.z1 + 10 && Math.abs(x - wallX(z)) < 40;
    const data = MACHINE_DATA[type];
    const r = data.w / 2;
    const points: [number, number][] = [
      [x, z],
      [x - r, z],
      [x + r, z],
      [x, z - r],
      [x, z + r],
    ];
    if ((!inCanal && !atGate) || !open(points, level, state.seed, 0.8))
      return { ...p, reason: 'The Tide Wheel stands only in the canal or at the sea gates' };
    if (state.machines.some((m) => m.type === type && Math.hypot(m.x - x, m.z - z) < data.w + 0.5)) return p;
    if (boats.some((b) => overlaps(b, x, z, r))) return p;
  }
  p.valid = true;
  return p;
}

// ---- aiming and standing ------------------------------------------------------------------------
const hullOf = (m: Pick<Machine, 'type'>): HullBox[] =>
  isBoatType(m.type) ? BOATS[m.type].boxes : m.type === DECK_TYPE ? DECK_BOXES : [];

/** Height of the walking surface over a boat's or deck's origin. */
export const topOf = (m: Pick<Machine, 'type'>): number => (isBoatType(m.type) ? BOATS[m.type].helm[1] : 0);

/** The nearest boat or deck along a ray from the eye (`dir` is a unit vector). */
export function aimFloating(
  things: readonly Machine[],
  origin: readonly [number, number, number],
  dir: readonly [number, number, number],
  maxDist = 14,
): { thing: Machine; dist: number } | null {
  let best: { thing: Machine; dist: number } | null = null;
  for (const m of things) {
    const [ox, oz] = toLocal(m, origin[0], origin[2]);
    const [ex, ez] = toLocal(m, origin[0] + dir[0], origin[2] + dir[2]);
    const o = [ox, origin[1] - m.y, oz];
    const d = [ex - ox, dir[1], ez - oz];
    for (const [x, z, w, dp, y0, y1] of hullOf(m)) {
      const lo = [x - w / 2, y0, z - dp / 2];
      const hi = [x + w / 2, y1, z + dp / 2];
      let t0 = 0;
      let t1 = maxDist;
      for (let k = 0; k < 3; k++) {
        if (Math.abs(d[k]) < 1e-9) {
          if (o[k] < lo[k] || o[k] > hi[k]) t1 = -1;
          continue;
        }
        const a = (lo[k] - o[k]) / d[k];
        const b = (hi[k] - o[k]) / d[k];
        t0 = Math.max(t0, Math.min(a, b));
        t1 = Math.min(t1, Math.max(a, b));
      }
      if (t1 >= t0 && (!best || t0 < best.dist)) best = { thing: m, dist: t0 };
    }
  }
  return best;
}

/** The boat or deck under somebody's feet (rooms built on a deck count), or null. */
export function standingOn(things: readonly Machine[], x: number, feetY: number, z: number): Machine | null {
  for (const m of things) {
    const [lx, lz] = toLocal(m, x, z);
    const boat = isBoatType(m.type) ? BOATS[m.type] : null;
    const hw = boat ? boat.w / 2 + 0.15 : DECK_SIZE / 2 + 0.1;
    const hd = boat ? boat.d / 2 + 0.15 : DECK_SIZE / 2 + 0.1;
    const over = feetY - (m.y + topOf(m));
    if (Math.abs(lx) <= hw && Math.abs(lz) <= hd && over > -0.25 && over < 0.5) return m;
  }
  return null;
}

/** Where the one steering has their feet. */
export function helmAt(boat: Machine): [number, number, number] {
  const [lx, ly, lz] = BOATS[boat.type as BoatType].helm;
  const [x, z] = toWorld(boat, lx, lz);
  return [x, boat.y + ly, z];
}

/** The slipway below the Ferry Terminal, where a boat drifts home to. */
export const MOORING = { x: -38, z: 100 };
/** The nearest open water to the slipway for this boat, clear of the others. */
export function mooringFor(state: FloatState, boat: Machine, level: number): { x: number; z: number } {
  const others = (state.boats ?? []).filter((b) => b.id !== boat.id);
  for (let r = 0; r < 160; r += 2)
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      const probe = { ...boat, x: MOORING.x + Math.sin(ang) * r, z: MOORING.z + Math.cos(ang) * r };
      // decks rest on the ground where the water has gone; a boat only ties up where it floats at low water
      if (hullBlocked(probe, level, state.seed)) continue;
      if (others.some((b) => Math.hypot(b.x - probe.x, b.z - probe.z) < 5.5)) continue;
      if (deckAt(state.decks, probe.x, probe.z, 2.5)) continue;
      return { x: probe.x, z: probe.z };
    }
  return { x: boat.x, z: boat.z };
}
