/**
 * The Skerry: a seal about as big as a dog that lives on its haul-out (Animal Habitat level 5, Drowned City). It dives
 * for salvage and drops it in the crate, swims beside you on the water, slaps the surface over a crate that has sunk,
 * hauls out to you when you whistle and barks when the tide turns to come in. One only. Pure: main.ts steps it.
 */
import type { CacheSite } from './caches';
import { isHaulOut, onMachine, surfaceAt, walkSurface, HAUL_SLOTS, type CompanionWorld } from './companions';
import { navArea, waypoint, type NavOpts, type Route } from './petnav';
import { tidePhase, type TidePhase } from './drowned-water';
import type { Items, ItemId } from './items';
import type { Machine } from './machines';

export type SkerryMode = 'rest' | 'go' | 'dive' | 'slap' | 'wait' | 'follow' | 'call' | 'pet';
export type SkerryErrand = 'search' | 'home' | 'player' | 'slap';

export interface SkerryState {
  /** machine id of the haul-out it lives on */
  home: number;
  x: number;
  /** height of the model's origin: the ground under it, or (swimming) just under the water line */
  y: number;
  z: number;
  /** facing, radians about +y; 0 = +z (the model's front) */
  yaw: number;
  mode: SkerryMode;
  /** why it is on the move */
  errand?: SkerryErrand;
  goal?: { x: number; z: number };
  /** seconds in the current mode */
  t: number;
  speed: number;
  /** in the water just now */
  wet: boolean;
  /** seconds towards the next dive for salvage */
  search: number;
  /** finds made so far (drives the next pick) */
  finds: number;
  carry?: ItemId;
  /** the sunken crate it is slapping the water over, and seconds before it bothers again */
  cache?: number;
  quiet: number;
  /** the tide phase last seen, to bark at the turn */
  tide?: TidePhase;
  /** dropping off an edge: metres a second */
  fall?: number;
  /** seconds without getting any nearer the goal */
  stuck: number;
  /** the way round walls, when the straight one is blocked */
  route?: Route;
}

export interface SkerryWorld extends CompanionWorld {
  machines: Machine[];
  containers: Record<string, Items>;
  collected: number[];
  skerry?: SkerryState;
}

export interface SkerryInput {
  player: { x: number; y: number; z: number };
  /** swimming, or aboard a boat */
  afloat: boolean;
  /** hour of the day, 0..24 */
  time: number;
  tideClock: number;
  /** height of the water now */
  level: number;
  /** the crates still to open (the caller filters out the ones not yet revealed) */
  caches?: readonly CacheSite[];
}

export type SkerryEvent =
  | { type: 'bark' | 'splash' | 'slap' | 'surface'; x: number; y: number; z: number }
  | { type: 'found'; item: ItemId }
  | { type: 'tide' };

export const SKERRY_SEARCH_SECONDS = 150;
export const SKERRY_DIVE_SECONDS = 9;
export const SKERRY_SLIDE = 0.56;
export const SKERRY_SWIM = 2.6;
/** How far from home it looks for water deep enough to dive in. */
export const SKERRY_RANGE = 55;
/** The model's origin this far under the water line when swimming. */
const SWIM_DEPTH = 0.17;
const FINDS: [ItemId, number][] = [
  ['scrap', 10],
  ['float_foam', 6],
  ['silica', 4],
  ['copper_cable', 3],
  ['alloy', 3],
];

export const haulOutOf = (w: Pick<SkerryWorld, 'machines' | 'skerry'>): Machine | null =>
  w.machines.find((m) => isHaulOut(m.type)) ?? null;
export const skerryBox = (home: Pick<Machine, 'id'>) => `machine:${home.id}`;
export const skerryCrateFull = (w: Pick<SkerryWorld, 'containers'>, home: Pick<Machine, 'id'>) =>
  Object.values(w.containers[skerryBox(home)] ?? {}).reduce((a, b) => a + b, 0) >= HAUL_SLOTS;
export const skerryNight = (time: number) => time < 6 || time > 21;

/** Where it lies on the haul-out. */
export const skerryBed = (home: Machine) => onMachine(home, -0.2, 0.1, -0.05);

/** The next thing it brings up. */
export function skerryPick(seed: number, finds: number): ItemId {
  let h = (seed ^ (finds * 0x9e3779b1) ^ 0x5ea1) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  let at = ((h ^ (h >>> 16)) >>> 0) % FINDS.reduce((a, [, n]) => a + n, 0);
  for (const [id, n] of FINDS) if ((at -= n) < 0) return id;
  return FINDS[0][0];
}

const dist = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);

/** Deep enough to swim at (x, z)? */
export const swimmable = (w: CompanionWorld, x: number, z: number, level: number, deep = 0.45): boolean => {
  const s = surfaceAt(w, x, z);
  return !s.deck && s.y < level - deep;
};

/** A spot near (x, z) with water to dive in, picked by `n`. */
export function diveSpot(w: CompanionWorld, x: number, z: number, level: number, n: number) {
  for (let r = 7; r <= SKERRY_RANGE; r += 6) {
    const ring: { x: number; z: number }[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      if (swimmable(w, px, pz, level, 1.5)) ring.push({ x: px, z: pz });
    }
    if (ring.length) return ring[(n * 7 + r) % ring.length];
  }
  return null;
}

/** A spot `r` m from the player, toward the side it is already on: dry footing by them if there is any, else water. */
function beside(w: SkerryWorld, p: SkerryState, input: SkerryInput, r: number) {
  const from = Math.atan2(p.z - input.player.z, p.x - input.player.x);
  for (const turn of [0, 0.6, -0.6, 1.3, -1.3, 2.2, -2.2, Math.PI]) {
    const x = input.player.x + Math.cos(from + turn) * r;
    const z = input.player.z + Math.sin(from + turn) * r;
    const s = walkSurface(w, x, z, input.player.y);
    if (swimmable(w, x, z, input.level) || (!s.solid && Math.abs(s.y - input.player.y) < 1.2))
      return { x, z };
  }
  return { x: input.player.x, z: input.player.z };
}

function freshSkerry(home: Machine, old?: SkerryState): SkerryState {
  const at = skerryBed(home);
  return {
    home: home.id,
    ...at,
    yaw: (home.rot * Math.PI) / 2,
    mode: 'rest',
    t: 0,
    speed: 0,
    wet: false,
    search: 0,
    finds: old?.finds ?? 0,
    quiet: 0,
    stuck: 0,
  };
}

function setSkerry(p: SkerryState, mode: SkerryMode, errand?: SkerryErrand, goal?: { x: number; z: number }) {
  p.mode = mode;
  p.t = 0;
  p.stuck = 0;
  p.errand = errand;
  p.goal = goal;
  if (mode !== 'go' && mode !== 'follow') p.speed = 0;
}

/** Its height where it stands: on the ground or a roof, or afloat. */
function settle(w: SkerryWorld, p: SkerryState, level: number, dt: number) {
  const s = walkSurface(w, p.x, p.z, p.y);
  const sea = !s.deck && s.y < level - 0.3;
  const want = sea ? level - SWIM_DEPTH : s.y;
  const d = want - p.y;
  if (d < -0.6) {
    // off an edge: it goes in head first
    p.fall = (p.fall ?? 0) + 9.8 * dt;
    p.y += Math.max(d, -p.fall * dt);
  } else {
    // it heaves up onto a roof or slips down off it, rather than teleporting
    delete p.fall;
    const rate = d > 0 ? 2.6 : 3.4;
    p.y += Math.abs(d) < dt * rate ? d : Math.sign(d) * dt * rate;
  }
  p.wet = sea && p.y < level + 0.3;
}

/** It takes to water and roofs, so only walls and things stop it. */
const WAY: NavOpts = {
  body: 0.3,
  margin: 8,
  maxOpen: 3000,
  throughDoors: true,
  walkable: (area, x, z) => !area.solid(x, z),
};

/** Step toward the goal, edging round anything too high to haul up on. True once there. */
function travel(w: SkerryWorld, p: SkerryState, level: number, dt: number, near: number): boolean {
  const goal = p.goal!;
  const all = dist(p.x, p.z, goal.x, goal.z);
  if (all <= near) return true;
  const speed = p.wet ? SKERRY_SWIM : SKERRY_SLIDE * (all > 6 ? 1.6 : 1);
  // the next corner of the way there (in by a doorway, round a locker). A long swim, or one with no way found, is
  // steered straight as before, still keeping out of walls
  const way =
    !p.wet || all < 15 ? waypoint(w, (p.route ??= {}), [p.x, p.z], [goal.x, goal.z], dt, WAY) : null;
  if (!way) delete p.route?.path;
  const next = way ?? [goal.x, goal.z];
  const g = { x: next[0], z: next[1] };
  const d = dist(p.x, p.z, g.x, g.z);
  const area = navArea(w, [p.x, p.z], [p.x, p.z], 2, WAY);
  // (built round it: any way out of that will do)
  const shut = area.solid(p.x, p.z);
  const clear = (a: number, far: number) =>
    shut || !area.solid(p.x + Math.sin(a) * far, p.z + Math.cos(a) * far);
  const want = Math.atan2(g.x - p.x, g.z - p.z);
  for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9]) {
    const a = want + turn;
    const probe = Math.max(0.7, speed * dt);
    const s = walkSurface(w, p.x + Math.sin(a) * probe, p.z + Math.cos(a) * probe, p.y);
    const top = Math.max(p.y, level - SWIM_DEPTH);
    if (s.y > top + 1.3 || (s.solid && s.y > level - 0.3)) continue;
    if (!clear(a, Math.min(0.35, d))) continue;
    let diff = a - p.yaw;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    // a wide turn at a swim, a slow heave round on land
    p.yaw += Math.max(-dt * 2.6, Math.min(dt * 2.6, diff * Math.min(1, dt * (p.wet ? 4 : 5))));
    // it goes where its nose points, easing off to come round, and straight for it only if that way is blocked
    diff = Math.atan2(Math.sin(a - p.yaw), Math.cos(a - p.yaw));
    const pace = speed * Math.max(0.25, Math.cos(diff));
    const step = Math.min(pace * dt, d);
    const on = walkSurface(w, p.x + Math.sin(p.yaw) * probe, p.z + Math.cos(p.yaw) * probe, p.y);
    const way =
      on.y > top + 1.3 || (on.solid && on.y > level - 0.3) || !clear(p.yaw, Math.min(0.35, d)) ? a : p.yaw;
    p.x += Math.sin(way) * step;
    p.z += Math.cos(way) * step;
    p.speed = pace;
    // getting no nearer (round and round a wall) counts as stuck
    p.stuck = dist(p.x, p.z, g.x, g.z) < d - step * 0.2 ? 0 : p.stuck + dt;
    return false;
  }
  p.speed = 0;
  p.stuck += dt;
  return false;
}

/** Advance the Skerry by dt seconds. Returns things to hear and see this step. */
export function stepSkerry(w: SkerryWorld, input: SkerryInput, dt: number): SkerryEvent[] {
  const events: SkerryEvent[] = [];
  let p = w.skerry;
  let home = p ? w.machines.find((m) => m.id === p!.home && isHaulOut(m.type)) : undefined;
  if (!home) {
    const found = haulOutOf(w);
    if (!found) return events;
    p = w.skerry = freshSkerry(found, p);
    home = found;
  }
  p = p!;
  const bed = skerryBed(home);
  const { player, level, time } = input;
  p.t += dt;
  p.quiet = Math.max(0, p.quiet - dt);
  const toPlayer = dist(p.x, p.z, player.x, player.z);
  const at = () => ({ x: p!.x, y: p!.y, z: p!.z });

  /** back on the haul-out: what it carries goes into the crate, if there is room */
  const arrive = () => {
    Object.assign(p!, bed);
    if (p!.carry && !skerryCrateFull(w, home!)) {
      const box = (w.containers[skerryBox(home!)] ??= {});
      box[p!.carry] = (box[p!.carry] ?? 0) + 1;
      delete p!.carry;
    }
    setSkerry(p!, 'rest');
  };
  const goHome = () => setSkerry(p!, 'go', 'home', { x: bed.x, z: bed.z });

  // the tide turning to come in: a bark to warn you, if you are near enough to matter
  const tide = tidePhase(input.tideClock).phase;
  if (p.tide && tide !== p.tide && tide === 'rising') {
    if (toPlayer < 70 && p.mode !== 'dive') {
      setSkerry(p, 'call');
      events.push({ type: 'bark', ...at() }, { type: 'tide' });
    }
  }
  p.tide = tide;

  // a crate sunk near you, and it has a moment: it goes to point it out
  if (
    !p.carry &&
    p.quiet <= 0 &&
    (p.mode === 'rest' || p.mode === 'follow' || p.mode === 'wait') &&
    !(p.mode === 'rest' && skerryNight(time))
  ) {
    const sunk = input.caches?.find(
      (c) =>
        !w.collected.includes(c.id) &&
        c.y < level - 0.8 &&
        dist(c.x, c.z, player.x, player.z) < 30 &&
        dist(c.x, c.z, p!.x, p!.z) < 45 &&
        swimmable(w, c.x, c.z, level),
    );
    if (sunk) {
      p.cache = sunk.id;
      setSkerry(p, 'go', 'slap', { x: sunk.x, z: sunk.z });
    }
  }

  switch (p.mode) {
    case 'rest': {
      // lying on the haul-out (which may be a deck, riding the tide)
      p.x = bed.x;
      p.y = bed.y;
      p.z = bed.z;
      p.wet = false;
      let diff = (home.rot * Math.PI) / 2 - p.yaw;
      if (toPlayer < 5) diff = Math.atan2(player.x - p.x, player.z - p.z) - p.yaw;
      p.yaw += Math.atan2(Math.sin(diff), Math.cos(diff)) * Math.min(1, dt * 1.5);
      // you set out on the water nearby: it comes along
      if (input.afloat && toPlayer < 35 && !skerryNight(time)) setSkerry(p, 'follow');
      else if (!skerryNight(time) && !skerryCrateFull(w, home) && (p.search += dt) >= SKERRY_SEARCH_SECONDS) {
        const spot = diveSpot(w, home.x, home.z, level, p.finds);
        p.search = 0;
        if (spot) setSkerry(p, 'go', 'search', spot);
      }
      break;
    }
    case 'go': {
      if (p.errand === 'player') p.goal = beside(w, p, input, 1.7);
      const near = p.errand === 'home' ? 0.25 : p.errand === 'slap' ? 0.8 : 0.5;
      const wasWet = p.wet;
      const there = travel(w, p, level, dt, near);
      settle(w, p, level, dt);
      if (p.wet !== wasWet) events.push({ type: 'splash', x: p.x, y: level, z: p.z });
      if (p.stuck > 8 || (dist(p.x, p.z, home.x, home.z) > 120 && toPlayer > 40)) {
        // stuck (under a quay wall, say): it finds its own way home
        arrive();
        break;
      }
      if (!there) break;
      if (p.errand === 'search') {
        if (p.wet) {
          setSkerry(p, 'dive');
          events.push({ type: 'splash', x: p.x, y: level, z: p.z });
        } else goHome();
      } else if (p.errand === 'slap') setSkerry(p, 'slap');
      else if (p.errand === 'player') setSkerry(p, 'wait');
      else arrive();
      break;
    }
    case 'dive': {
      p.y = level - SWIM_DEPTH;
      if (p.t >= SKERRY_DIVE_SECONDS) {
        p.carry = skerryPick(w.seed, p.finds++);
        events.push({ type: 'surface', x: p.x, y: level, z: p.z }, { type: 'found', item: p.carry });
        goHome();
      }
      break;
    }
    case 'follow': {
      if (!input.afloat && p.t > 3) {
        setSkerry(p, 'go', 'player', beside(w, p, input, 1.7));
        break;
      }
      if (toPlayer > 60) {
        goHome();
        break;
      }
      const side = beside(w, p, input, 4);
      p.goal = side;
      const wasWet = p.wet;
      if (travel(w, p, level, dt, 1.2)) {
        p.speed = 0;
        let diff = Math.atan2(player.x - p.x, player.z - p.z) - p.yaw;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        p.yaw += diff * Math.min(1, dt * 3);
      } else if (toPlayer > 12) {
        // a boat outruns it: it porpoises to keep up
        const d = dist(p.x, p.z, side.x, side.z) || 1;
        const extra = Math.min(d, dt * 5);
        const nx = p.x + ((side.x - p.x) / d) * extra;
        const nz = p.z + ((side.z - p.z) / d) * extra;
        if (p.wet && swimmable(w, nx, nz, level)) {
          p.x = nx;
          p.z = nz;
          p.speed = SKERRY_SWIM + 5;
        }
      }
      settle(w, p, level, dt);
      if (p.wet !== wasWet) events.push({ type: 'splash', x: p.x, y: level, z: p.z });
      if (p.stuck > 8) goHome();
      break;
    }
    case 'wait': {
      settle(w, p, level, dt);
      let diff = Math.atan2(player.x - p.x, player.z - p.z) - p.yaw;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      p.yaw += diff * Math.min(1, dt * 3);
      if (input.afloat && toPlayer > 5) setSkerry(p, 'follow');
      else if (p.t > 25 || toPlayer > 14) goHome();
      break;
    }
    case 'slap': {
      settle(w, p, level, dt);
      let diff = Math.atan2(player.x - p.x, player.z - p.z) - p.yaw;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      p.yaw += diff * Math.min(1, dt * 2);
      // the tail comes down at 0.55 of the way through the slap clip (1.4 s long)
      const beat = (x: number) => Math.floor((x - 0.75) / 1.4);
      if (p.t > 0.75 && beat(p.t) !== beat(p.t - dt)) events.push({ type: 'slap', x: p.x, y: level, z: p.z });
      const found = w.collected.includes(p.cache!);
      if (found || p.t > 40 || (toPlayer < 4 && p.t > 3) || toPlayer > 45 || !p.wet) {
        p.quiet = found ? 20 : 240;
        delete p.cache;
        if (toPlayer < 12) setSkerry(p, 'wait');
        else goHome();
      }
      break;
    }
    case 'call':
    case 'pet': {
      settle(w, p, level, dt);
      let diff = Math.atan2(player.x - p.x, player.z - p.z) - p.yaw;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      p.yaw += diff * Math.min(1, dt * 3);
      if (p.t > 2.5) {
        if (dist(p.x, p.z, bed.x, bed.z) < 0.6) setSkerry(p, 'rest');
        else if (p.mode === 'pet') setSkerry(p, 'wait');
        else goHome();
      }
      break;
    }
  }
  return events;
}

/** A whistle: it drops what it is doing and comes to you (or barks back and brings in its find). */
export function whistleSkerry(p: SkerryState): boolean {
  if (p.mode === 'dive') return false;
  if (p.carry) return false;
  delete p.cache;
  p.quiet = Math.max(p.quiet, 60);
  setSkerry(p, 'go', 'player', { x: p.x, z: p.z });
  return true;
}

/** A stroke: it leans into your hand. */
export function strokeSkerry(p: SkerryState): boolean {
  if (p.mode === 'dive' || p.mode === 'pet') return false;
  setSkerry(p, 'pet');
  return true;
}
