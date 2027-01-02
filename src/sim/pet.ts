/**
 * Glimmer (Matt, 2026-12-26): an invented dog-sized pet, the level 3 Animal Habitat. Its home is a woven nest the
 * player places indoors or out. From there it follows the player about the base, goes searching within
 * PET_SEARCH_RADIUS and carries small finds back to the nest, greets the player coming home, sits and watches them
 * leave, lights the way after dark and curls up in the nest at night. One per save; its name and state travel with the
 * player (world.pet), the nest belongs to its zone. Pure data and maths: render/glimmer.ts draws it.
 */
import { rollSeed } from './seeds';
import { terrainHeight, type Door, type Structure } from './build';
import { nearLandmark } from './landmark-data';
import { addTo, roomFor, slotsUsed } from './inventory';
import type { Items } from './items';
import { isPetNest, type Machine } from './machines';
import { GLIMMER_SIZE as SIZE } from './machine-defs';
import { findPath, floorAt, navArea, roomAt, type NavWorld, type Point } from './petnav';
import { hash2 } from './rng';

/** Slots of the nest: one find each. */
export const NEST_SLOTS = 8;
/** How far from the nest it goes looking. */
export const PET_SEARCH_RADIUS = 25;
/** Seconds between searching trips. */
export const PET_SEARCH_SECONDS = 180;
/** "Near the base": it follows the player this far from the nest, no farther. */
export const PET_HOME_RANGE = 40;
/** A berry treat: finds come twice as often for this long. */
export const TREAT_SECONDS = 600;
export const PET_NAME_MAX = 16;
export const PET_DEFAULT_NAME = 'Glimmer';

export const WALK = 1.3;
export const TROT = 3.2;
export const RUN = 6;

/** What it brings home, with weights. Never landmark-only materials or lore. */
/** Half its width and a bit for its nose, kept clear of walls. */
const BODY = 0.32;

const FINDS: [string, number][] = [
  ['scrap', 10],
  ['silica', 7],
  ['clay', 7],
  ['alloy', 2],
  ['water_crystal', 1.5],
  ['seed', 1],
];

export type PetMode =
  | 'rest'
  | 'sleep'
  | 'follow'
  | 'search'
  | 'sniff'
  | 'dig'
  | 'carry'
  | 'drop'
  | 'come'
  | 'greet'
  | 'spin'
  | 'petted'
  | 'belly'
  | 'watch'
  | 'guard';

export interface PetState {
  name?: string;
  /** met once: the name box has been offered */
  met?: boolean;
  /** machine id of the nest it lives in (missing or gone: it is not about) */
  home?: number;
  x: number;
  y: number;
  z: number;
  /** facing, radians about +y; 0 = +z (the model's front) */
  yaw: number;
  mode: PetMode;
  /** seconds in the current mode */
  t: number;
  /** how fast it is moving right now (m/s), for the animation */
  speed: number;
  /** legs still to walk, and where the whole path was headed */
  path?: Point[];
  goal?: Point;
  /** seconds before it may look for another way, having just looked */
  think?: number;
  /** seconds counted towards the next searching trip */
  search: number;
  /** the find in its mouth */
  carry?: string;
  /** finds made so far (drives the next pick) */
  finds: number;
  /** seconds of treat left */
  boost: number;
  /** seconds it stays up after being whistled for */
  awake: number;
  /** the player has been away: greet them when they are back */
  away: number;
}

export interface PetWorld extends NavWorld {
  seed: number;
  structures: Structure[];
  doors: Door[];
  machines: Machine[];
  containers: Record<string, Items>;
  bags?: { x: number; z: number }[];
  pet?: PetState;
}

export interface PetInput {
  /** the player's feet */
  player: { x: number; z: number; y: number };
  /** hour of the day, 0..24 */
  time: number;
}

export type PetEvent = 'found' | 'dropped' | 'greet' | 'woke' | 'settle' | 'sniff' | 'dig' | 'arrive';

export const isNest = (m: Pick<Machine, 'type'>) => isPetNest(m.type);
export const nestOf = (w: Pick<PetWorld, 'machines' | 'pet'>): Machine | null =>
  w.machines.find((m) => isNest(m) && m.id === w.pet?.home) ?? null;
export const petName = (w: Pick<PetWorld, 'pet'>) => w.pet?.name || PET_DEFAULT_NAME;
export const isPetNight = (time: number) => time >= 21 || time < 6;
export const isPetDark = (time: number) => time >= 18.5 || time < 6;
/** Modes in which it holds still enough to be stroked. */
export const atEase = (mode: PetMode) => mode === 'rest' || mode === 'follow' || mode === 'watch';

export function cleanPetName(s: string): string {
  return s.replace(/\s+/g, ' ').trim().slice(0, PET_NAME_MAX);
}

/** The nest holds no more. */
export const nestFull = (w: Pick<PetWorld, 'containers'>, nest: Machine) =>
  slotsUsed(w.containers[`machine:${nest.id}`] ?? {}) >= NEST_SLOTS;

function freshPet(nest: Machine, old?: PetState): PetState {
  return {
    name: old?.name,
    met: old?.met,
    home: nest.id,
    x: nest.x,
    y: nest.y,
    z: nest.z,
    yaw: (nest.rot * Math.PI) / 2,
    mode: 'rest',
    t: 0,
    speed: 0,
    search: old?.search ?? PET_SEARCH_SECONDS * 0.6,
    finds: old?.finds ?? 0,
    boost: old?.boost ?? 0,
    awake: 0,
    away: 0,
  };
}

function setMode(p: PetState, mode: PetMode) {
  p.mode = mode;
  p.t = 0;
  p.speed = 0;
  delete p.path;
  delete p.goal;
  p.think = 0;
}

const dist = (ax: number, az: number, bx: number, bz: number) => Math.hypot(bx - ax, bz - az);

function turnTo(p: PetState, want: number, dt: number, rate = 8) {
  let d = (want - p.yaw) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  p.yaw += Math.max(-rate * dt, Math.min(rate * dt, d));
}
export const face = (p: PetState, x: number, z: number, dt: number) => {
  if (dist(p.x, p.z, x, z) > 0.05) turnTo(p, Math.atan2(x - p.x, z - p.z), dt);
};

/**
 * Walk towards (x, z) at `speed`, finding a way round walls. Returns true once there (within `near`). When there is no
 * way at all it stays put and returns false.
 */
function goTo(
  w: PetWorld,
  p: PetState,
  x: number,
  z: number,
  speed: number,
  dt: number,
  near = 0.25,
): boolean {
  if (dist(p.x, p.z, x, z) <= near) {
    p.speed = 0;
    delete p.path;
    delete p.goal;
    return true;
  }
  // a new path when there is none, or the goal has moved. Finding one is costly, so when there is no way (or only part
  // of one) it thinks a moment before trying again
  const moved = !p.goal || dist(p.goal[0], p.goal[1], x, z) > 0.7;
  if ((!p.path?.length || moved) && !((p.think ?? 0) > 0)) {
    const path = findPath(w, [p.x, p.z], [x, z], { body: BODY });
    p.goal = [x, z];
    p.think = path ? 0.3 : 1.5;
    if (path) p.path = path;
    else delete p.path;
  }
  if (!p.path?.length) {
    p.speed = 0;
    return false;
  }
  let left = speed * dt;
  while (left > 1e-6 && p.path?.length) {
    const [tx, tz] = p.path[0];
    const d = dist(p.x, p.z, tx, tz);
    const step = Math.min(left, d);
    if (d > 1e-6) {
      face(p, tx, tz, dt);
      p.x += ((tx - p.x) / d) * step;
      p.z += ((tz - p.z) / d) * step;
    }
    left -= step;
    if (d - step < 1e-3) p.path.shift();
  }
  p.speed = speed;
  if (p.path?.length) return dist(p.x, p.z, x, z) <= near;
  // the end of the way: as close as it can get
  delete p.path;
  return true;
}

/** A spot out of doors to go searching, the same for the same find number. */
function searchSpot(w: PetWorld, nest: Machine, p: PetState, attempt: number): Point | null {
  for (let i = attempt; i < attempt + 12; i++) {
    const a = hash2(p.finds * 31 + i, 5, w.seed) * Math.PI * 2;
    const r = 7 + hash2(i, p.finds * 13 + 1, w.seed) * (PET_SEARCH_RADIUS - 8);
    const x = nest.x + Math.cos(a) * r;
    const z = nest.z + Math.sin(a) * r;
    if (roomAt(w, x, z) || nearLandmark(x, z)) continue;
    const area = navArea(w, [x, z], [x, z], 1, { body: BODY });
    if (!area.walkable(x, z)) continue;
    return [x, z];
  }
  return null;
}

/** What it turns up next. */
export function nextFind(seed: number, finds: number): string {
  const total = FINDS.reduce((s, [, n]) => s + n, 0);
  let r = hash2(finds * 17 + 3, 11, seed) * total;
  for (const [id, n] of FINDS)
    if ((r -= n) < 0) return id === 'seed' ? rollSeed(hash2(finds * 19 + 5, 13, seed)) : id;
  return FINDS[0][0];
}

/** Where it lies down in the nest. */
const atNest = (nest: Machine, p: PetState) => dist(p.x, p.z, nest.x, nest.z) < 0.35 * SIZE;

/** A place to stand by the player: behind and to one side, or a step ahead to light the way after dark. */
function besidePlayer(
  w: PetWorld,
  p: PetState,
  px: number,
  pz: number,
  lead: boolean,
  hx: number,
  hz: number,
): Point {
  const d = dist(px, pz, p.x, p.z) || 1;
  const bx = (p.x - px) / d;
  const bz = (p.z - pz) / d;
  const want: Point = lead && (hx || hz) ? [px + hx * 2.3, pz + hz * 2.3] : [px + bx * 1.9, pz + bz * 1.9];
  return navArea(w, want, want, 1, { body: BODY }).walkable(want[0], want[1])
    ? want
    : [px + bx * 1.3, pz + bz * 1.3];
}

/** The player's last position, to tell which way they are heading (not saved). */
const lastPlayer = new WeakMap<PetState, { x: number; z: number; hx: number; hz: number; still: number }>();

/** Advance Glimmer by dt seconds. Returns things to hear and see this step. */
export function stepPet(w: PetWorld, input: PetInput, dt: number): PetEvent[] {
  const events: PetEvent[] = [];
  let p = w.pet;
  let nest = p ? nestOf(w) : null;
  if (!nest) {
    const found = w.machines.find(isNest);
    if (!found) return events;
    p = w.pet = freshPet(found, p);
    nest = found;
  }
  p = p!;
  const { player, time } = input;
  p.t += dt;
  p.boost = Math.max(0, p.boost - dt);
  p.awake = Math.max(0, p.awake - dt);
  p.think = Math.max(0, (p.think ?? 0) - dt);
  const night = isPetNight(time);

  let lp = lastPlayer.get(p);
  if (!lp) lastPlayer.set(p, (lp = { x: player.x, z: player.z, hx: 0, hz: 0, still: 0 }));
  const moved = dist(lp.x, lp.z, player.x, player.z);
  if (moved > dt * 0.6 && moved < 2) {
    lp.hx = (player.x - lp.x) / moved;
    lp.hz = (player.z - lp.z) / moved;
    lp.still = 0;
  } else lp.still += dt;
  lp.x = player.x;
  lp.z = player.z;

  const playerFromNest = dist(player.x, player.z, nest.x, nest.z);
  const playerFromPet = dist(player.x, player.z, p.x, p.z);
  const playerHome = playerFromNest < PET_HOME_RANGE;
  if (playerFromNest > PET_HOME_RANGE + 10) p.away += dt;

  // coming home after a while away: run to meet them
  if (p.away > 45 && playerFromNest < 22 && p.mode !== 'carry' && !night) {
    p.away = 0;
    setMode(p, 'greet');
    events.push('greet');
  } else if (playerHome) p.away = 0;

  const idle = p.mode === 'rest' || p.mode === 'follow' || p.mode === 'watch' || p.mode === 'guard';
  const bag = w.bags?.find((b) => dist(b.x, b.z, nest.x, nest.z) < 80);

  if (p.mode === 'sleep') {
    if (!night || p.awake > 0) {
      setMode(p, p.awake > 0 ? 'come' : 'rest');
      events.push('woke');
    }
  } else if (night && p.awake <= 0 && !p.carry && p.mode !== 'petted' && p.mode !== 'belly' && !bag) {
    // bedtime: home, turn round and curl up
    if (goTo(w, p, nest.x, nest.z, TROT, dt, 0.12) && atNest(nest, p)) {
      setMode(p, 'sleep');
      events.push('settle');
    } else if (p.mode !== 'rest') {
      p.mode = 'rest';
    }
  } else if (idle && bag && !p.carry) {
    if (p.mode !== 'guard') setMode(p, 'guard');
    if (goTo(w, p, bag.x + 0.9, bag.z + 0.45, RUN * 0.7, dt, 0.3)) face(p, player.x, player.z, dt);
  } else {
    if (idle && !night) p.search += dt * (p.boost > 0 ? 2 : 1);
    switch (p.mode) {
      case 'guard':
        setMode(p, 'rest');
        break;
      case 'rest':
      case 'follow':
      case 'watch': {
        if (p.search >= PET_SEARCH_SECONDS && !p.carry && !nestFull(w, nest)) {
          const spot = searchSpot(w, nest, p, 0);
          p.search = 0;
          if (spot) {
            setMode(p, 'search');
            p.goal = spot;
            break;
          }
        }
        if (playerHome && (playerFromPet < 16 || p.mode === 'follow')) {
          const lead = isPetDark(time) && lp.still < 0.4;
          const [tx, tz] = besidePlayer(w, p, player.x, player.z, lead, lp.hx, lp.hz);
          const far = dist(p.x, p.z, tx, tz);
          if (p.mode !== 'follow' && (playerFromPet > 3 || lead)) setMode(p, 'follow');
          if (p.mode === 'follow') {
            const speed = playerFromPet > 7 || (lead && lp.still < 0.4) ? RUN : far > 2 ? TROT : WALK;
            if (lead || playerFromPet > 2.8) {
              goTo(w, p, tx, tz, speed, dt, 0.3);
              if (!p.path) p.speed = 0;
            } else {
              p.speed = 0;
              delete p.path;
              face(p, player.x, player.z, dt);
              if (lp.still > 6) setMode(p, 'rest');
            }
          }
        } else if (!playerHome && p.mode !== 'rest') {
          // as far as it goes: sit and watch them off, then trot home
          if (p.mode === 'follow') setMode(p, 'watch');
          face(p, player.x, player.z, dt);
          if (p.t > 25) setMode(p, 'rest');
        } else if (p.mode === 'rest') {
          p.speed = 0;
          // drift home when left alone
          if (p.t > 20 && !atNest(nest, p)) goTo(w, p, nest.x, nest.z, WALK, dt, 0.12);
        } else setMode(p, 'rest');
        break;
      }
      case 'search': {
        const goal = p.goal ?? searchSpot(w, nest, p, 3);
        if (!goal || p.t > 60) {
          setMode(p, 'rest');
          break;
        }
        if (goTo(w, p, goal[0], goal[1], TROT, dt, 0.3)) {
          setMode(p, 'sniff');
          events.push('sniff');
        } else p.goal = goal;
        break;
      }
      case 'sniff':
        if (p.t > 4) {
          setMode(p, 'dig');
          events.push('dig');
        }
        break;
      case 'dig':
        if (p.t > 4) {
          p.carry = nextFind(w.seed, p.finds++);
          setMode(p, 'carry');
          events.push('found');
        }
        break;
      case 'carry':
        // (should the way home be walled off, it finds some gap of its own after a while)
        if (p.t > 60) {
          p.x = nest.x;
          p.z = nest.z;
        }
        if (goTo(w, p, nest.x, nest.z, TROT, dt, 0.35 * SIZE)) {
          face(p, nest.x, nest.z, 1);
          setMode(p, 'drop');
        }
        break;
      case 'drop':
        if (p.t > 1.4) {
          if (p.carry) {
            const box = (w.containers[`machine:${nest.id}`] ??= {});
            if (roomFor(p.carry, NEST_SLOTS, box) > 0) {
              addTo(box, p.carry, 1);
              events.push('dropped');
            }
            delete p.carry;
          }
          setMode(p, 'rest');
        }
        break;
      case 'come': {
        const near = goTo(w, p, player.x, player.z, playerFromPet > 4 ? RUN : TROT, dt, 1.6);
        if (near || playerFromPet < 1.7) {
          setMode(p, 'follow');
          events.push('arrive');
        } else if (p.t > 30) setMode(p, 'rest');
        break;
      }
      case 'greet': {
        const near = goTo(w, p, player.x, player.z, RUN, dt, 1.7);
        if (near || playerFromPet < 1.8) setMode(p, 'spin');
        else if (p.t > 15) setMode(p, 'rest');
        break;
      }
      case 'spin':
        if (p.t > 2.4) setMode(p, 'follow');
        break;
      case 'petted':
        face(p, player.x, player.z, dt);
        if (p.t > 3.2) setMode(p, 'rest');
        break;
      case 'belly':
        if (p.t > 4.5) setMode(p, 'rest');
        break;
    }
  }
  const inNest = dist(p.x, p.z, nest.x, nest.z) < 0.28 * SIZE;
  p.y = inNest && p.speed === 0 ? nest.y + 0.04 * SIZE : floorAt(w, p.x, p.z);
  // never left standing inside a wall that was built round it
  if (!Number.isFinite(p.x + p.z + p.y)) {
    p.x = nest.x;
    p.z = nest.z;
    p.y = terrainHeight(w)(nest.x, nest.z);
  }
  return events;
}

/** E on Glimmer: stroke it; again while it enjoys that, and it rolls over. Returns false if it is busy. */
export function strokePet(p: PetState): boolean {
  if (p.mode === 'petted' && p.t > 0.4) setMode(p, 'belly');
  else if (p.mode === 'sleep' || atEase(p.mode) || p.mode === 'guard') {
    // a sleeping one only thumps its tail and sleeps on
    if (p.mode !== 'sleep') setMode(p, 'petted');
  } else return false;
  return true;
}

export function whistlePet(p: PetState): boolean {
  p.awake = 90;
  if (p.mode === 'carry' || p.mode === 'drop') return true;
  setMode(p, 'come');
  return true;
}

export function treatPet(p: PetState): void {
  p.boost = TREAT_SECONDS;
  if (p.mode !== 'carry' && p.mode !== 'drop' && p.mode !== 'sleep') setMode(p, 'spin');
}
