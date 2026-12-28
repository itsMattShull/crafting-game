/**
 * The Skimsail: a glider about as big as a cat that lives on its roost (Animal Habitat level 6, Drowned City). Whistle
 * and it glides to you wherever you are, and stays with you. Load its satchel from your pack and it carries the lot to
 * the Storage lockers round its roost, then comes back; with no room there it keeps the things and stays. In the air it goes like a flying squirrel: one great leap, a long glide, a swoop up to land and
 * never a wingbeat. On the ground it is a cat, and follows you about on foot. One only. Pure: main.ts steps it, and
 * world.ts unloads it.
 */
import { isRoost, onMachine, shellAt, surfaceAt, walkSurface, type CompanionWorld } from './companions';
import type { Items } from './items';
import { machineAt, type Machine } from './machines';
import { isStorage } from './nearby';
import { findPath, navArea, roomAt, waypoint, type NavOpts, type Route } from './petnav';

export type SailMode = 'perch' | 'loop' | 'takeoff' | 'fly' | 'land' | 'walk' | 'wait' | 'pet';
/** `away` is out of sight, on the way to a roost far off. */
export type SailDest = 'player' | 'home' | 'away';

interface Spot {
  x: number;
  y: number;
  z: number;
}

export interface SailState extends Spot {
  /** machine id of its roost */
  home: number;
  /** facing, radians about +y; 0 = +z */
  yaw: number;
  mode: SailMode;
  /** seconds in the current mode */
  t: number;
  /** where it is flying to */
  dest?: SailDest;
  from?: Spot;
  to?: Spot;
  /** length of this flight, seconds, how high over both its ends the leap takes it, and how far it bows to one side */
  dur: number;
  arc: number;
  bow?: number;
  /** metres a second up (+) or down, for the animation */
  climb: number;
  /** on foot: metres a second, where to, and how long it has got no nearer */
  speed?: number;
  goal?: { x: number; z: number };
  /** the goal is you, wherever you go */
  after?: boolean;
  stuck?: number;
  /** the way round walls, when the straight one is blocked */
  route?: Route;
  /** indoors, walking out by the door before it takes off for here */
  out?: SailDest;
  /** just landed to a whistle: it chirps when it has come up to you */
  hail?: boolean;
  /** pottering about on the ground by its roost: walks still to take before it hops back up */
  rounds?: number;
  /** seconds since you last had anything to do with it, and strolls taken so far */
  idle?: number;
  strolls?: number;
  /** asked for: whistled, or sent home */
  call?: boolean;
  send?: boolean;
  /** taking a load home: it comes back to you afterwards */
  trip?: boolean;
  /** nothing at home has room for its load: it carries it with you until something has */
  full?: boolean;
}

export interface SailWorld extends CompanionWorld {
  machines: Machine[];
  containers: Record<string, Items>;
  skimsail?: SailState;
}

export interface SailInput {
  /** the player's feet */
  player: Spot;
  /** unit vector the player faces, flat */
  ahead: { x: number; z: number };
  /** aboard a boat */
  boating: boolean;
  /** there is somewhere to land by them: not indoors, not swimming */
  open: boolean;
  /** hour of the day, 0..24 */
  time: number;
  /** its satchel is open on screen */
  busy: boolean;
  /** height of the water now */
  level?: number;
}

export type SailEvent =
  | { type: 'takeoff' | 'land' | 'chirp'; x: number; y: number; z: number }
  | { type: 'home' }
  | { type: 'nowhere' };

export const SAIL_PERCH = 1.25;
/** Crouch, judge the distance, spring: the launch clip. */
export const SAIL_TAKEOFF = 0.6;
const LAND = 0.67;
const LOOP_EVERY = 75;
export const SAIL_LOOP_SECONDS = 9;
/** With nothing to carry, it goes home when you have stayed put this long. */
const WAIT_SECONDS = 180;
/** How far from its roost the Skimsail will put things in a Storage locker: room for a whole base. */
export const SAIL_REACH = 50;
/** Past this it is out of sight, and the middle of a flight is skipped. */
const SIGHT = 160;
/** It comes down this far from you and walks the rest. */
const LAND_OFF = 3.2;
/** Close enough to sit down by you; further than FOLLOW it gets up and comes along; past FLY it glides instead. */
const SIT = 1.5;
const FOLLOW = 3.6;
const FLY = 22;
/** On foot, metres a second. */
export const SAIL_WALK = 0.5;
export const SAIL_TROT = 1.5;
export const SAIL_RUN = 4.4;
/** The highest step it takes without a leap. */
const STEP = 0.4;

export const roostOf = (w: Pick<SailWorld, 'machines'>): Machine | null =>
  w.machines.find((m) => isRoost(m.type)) ?? null;
export const satchelKey = (home: number) => `satchel:${home}`;
export const sailCarrying = (w: Pick<SailWorld, 'containers' | 'skimsail'>) =>
  !!w.skimsail && Object.values(w.containers[satchelKey(w.skimsail.home)] ?? {}).some((n) => n > 0);
export const sailNight = (time: number) => time < 6 || time > 21;
export const sailPerch = (home: Machine): Spot => onMachine(home, 0, SAIL_PERCH, -0.01);

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** How far along a flight it is at `u` of its time: it holds its speed, then the flare takes it off. */
const along = (u: number) => (u < 0.85 ? u : u - (0.65 * (u - 0.85) ** 2) / 0.3) / 0.95125;

/** From 0 to 1 with a soft start and finish and a dead straight middle: the glide itself. */
function slope(w: number): number {
  const r = 0.22;
  const v = 1 / (1 - r);
  if (w < r) return (v * w * w) / (2 * r);
  if (w > 1 - r) return 1 - (v * (1 - w) ** 2) / (2 * r);
  return v * (w - r / 2);
}

/** Where a flight is at `u` (0..1) of its time: leap, then glide down, and a swoop up onto anything raised. */
function flightAt(from: Spot, to: Spot, arc: number, bow: number, swoop: number, u: number): Spot {
  const e = along(u);
  const d = dist(from, to) || 1;
  const apex = Math.max(from.y, to.y) + arc;
  const top = Math.max(0.2, Math.min(0.42, (arc * 1.7) / d));
  const w = (e - top) / (1 - top);
  const y =
    e < top
      ? from.y + (apex - from.y) * (1 - (1 - e / top) ** 2)
      : to.y + (apex - to.y) * (1 - slope(w)) - swoop * Math.sin(Math.PI * Math.max(0, (w - 0.6) / 0.4));
  const side = (bow * Math.sin(Math.PI * e)) / d;
  return {
    x: from.x + (to.x - from.x) * e + (to.z - from.z) * side,
    y,
    z: from.z + (to.z - from.z) * e - (to.x - from.x) * side,
  };
}

/** On foot it goes where its paws can (footing sees to the height); walls and things it walks round. */
const WAY: NavOpts = {
  body: 0.2,
  margin: 8,
  maxOpen: 3000,
  throughDoors: true,
  walkable: (area, x, z) => !area.solid(x, z),
};

const indoors = (w: SailWorld, p: Spot) => {
  const room = roomAt(w, p.x, p.z);
  return !!room && p.y < room.y + 1.6;
};

/** The nearest spot out in the open that it can walk to, to take off from. */
function doorstep(w: SailWorld, p: SailState): { x: number; z: number } | null {
  for (let r = 1.5; r <= 9; r += 1.5)
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const x = p.x + Math.cos(a) * r;
      const z = p.z + Math.sin(a) * r;
      // clear of the eaves all round, so the leap does not take it through a roof
      const open = [-1, 0, 1].every((dx) => [-1, 0, 1].every((dz) => !roomAt(w, x + dx, z + dz)));
      if (!open || surfaceAt(w, x, z).solid) continue;
      const path = findPath(w, [p.x, p.z], [x, z], WAY);
      const end = path?.[path.length - 1];
      if (end && Math.hypot(end[0] - x, end[1] - z) < 0.3) return { x, z };
    }
  return null;
}

/**
 * Take off for `to`. From indoors it walks out by the door first (false: not in the air yet), unless there is no way
 * out, or `now` says it has tried.
 */
function flyTo(w: SailWorld, p: SailState, to: Spot, dest: SailDest, now = false): boolean {
  if (!now && p.mode !== 'perch' && indoors(w, p)) {
    if (p.out) {
      p.out = dest;
      return false;
    }
    const step = doorstep(w, p);
    if (step) {
      walkTo(p, step);
      p.out = dest;
      return false;
    }
  }
  const d = dist(p, to);
  // from far off it arrives from a little way out: nobody waits half a minute
  if (d > SIGHT) {
    p.x = to.x + ((p.x - to.x) / d) * SIGHT;
    p.z = to.z + ((p.z - to.z) / d) * SIGHT;
    p.y = Math.max(p.y, to.y + 12);
  }
  const from = { x: p.x, y: p.y, z: p.z };
  const far = Math.min(SIGHT, d);
  // long glides bow a little to one side, so it steers and banks its way in
  p.bow = far < 8 ? 0 : Math.min(7, far * 0.09) * (hash(w.seed, Math.round(far * 7)) < 0.5 ? -1 : 1);
  p.arc = Math.min(11, 0.35 + far * 0.13);
  const swoop = dest === 'home' ? Math.min(0.6, far * 0.06) : 0;
  // leap as high as it takes to clear the roofs on the way
  const n = Math.ceil(far / 4);
  const clears = (yours: boolean) => {
    for (let i = 1; i < n; i++) {
      const at = flightAt(from, to, p.arc, p.bow!, swoop, i / n);
      const s = shellAt(at.x, at.z, w.seed);
      if (s && at.y < s.roofY + 1.2) return false;
      if (yours && w.structures.length) {
        const top = surfaceAt(w, at.x, at.z);
        if (top.solid && at.y < top.y + 1) return false;
      }
    }
    return true;
  };
  const low = p.arc;
  while (p.arc < 14 && !clears(true)) p.arc += 1.5;
  if (!clears(true)) {
    p.arc = low;
    while (p.arc < 28 && !clears(false)) p.arc += 1.5;
  }
  p.from = from;
  p.to = { ...to };
  p.dest = dest;
  p.dur = Math.max(0.75, far / Math.min(10.5, 4.6 + far * 0.08));
  p.mode = 'takeoff';
  p.t = 0;
  p.speed = 0;
  delete p.goal;
  delete p.rounds;
  delete p.out;
  delete p.route;
  return true;
}

/** Off to its roost. If that is far, you see it glide away first. */
function goHome(w: SailWorld, p: SailState, perch: Spot, now = false): boolean {
  const d = dist(p, perch);
  if (d <= SIGHT) return flyTo(w, p, perch, 'home', now);
  const x = p.x + ((perch.x - p.x) / d) * 70;
  const z = p.z + ((perch.z - p.z) / d) * 70;
  return flyTo(w, p, { x, y: Math.max(p.y, surfaceAt(w, x, z).y) + 9, z }, 'away', now);
}

/**
 * The Storage lockers it may fill, nearest its roost first. `machines` is the zone's own list, so another zone's
 * lockers are never in here.
 */
export function sailLockers(w: Pick<SailWorld, 'machines'>): Machine[] {
  const roost = roostOf(w);
  if (!roost) return [];
  return w.machines
    .filter((m) => isStorage(m) && dist(m, roost) <= SAIL_REACH)
    .sort((a, b) => dist(a, roost) - dist(b, roost) || a.id - b.id);
}

/** 0..1 from two numbers. */
function hash(a: number, b: number): number {
  let h = (a ^ Math.imul(b + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Can it put its paws down at (x, z), coming from height y? Gives the height there. `inside` lets it be indoors. */
function footing(
  w: SailWorld,
  x: number,
  z: number,
  y: number,
  level?: number,
  step = STEP,
  inside = false,
): number | null {
  if (!inside && roomAt(w, x, z)) return null;
  const s = walkSurface(w, x, z, y);
  if (s.solid || Math.abs(s.y - y) > step || (level !== undefined && !s.deck && s.y < level)) return null;
  if (machineAt(w.machines, x, y, z, 0.12) || navArea(w, [x, z], [x, z], 1, WAY).solid(x, z)) return null;
  return s.y;
}

/** A dry, level place to land by the player, in front of them for choice, a few steps off if there is room. */
function landingBy(w: SailWorld, input: SailInput): Spot {
  const { player, ahead, boating, level } = input;
  if (boating) return { x: player.x + ahead.x * 0.9, y: player.y, z: player.z + ahead.z * 0.9 };
  const base = Math.atan2(ahead.x, ahead.z);
  for (const off of [LAND_OFF, 1.5])
    for (const turn of [0.35, -0.35, 0.9, -0.9, 1.5, -1.5, 2.4, -2.4, Math.PI]) {
      const at = (r: number) => ({
        x: player.x + Math.sin(base + turn) * r,
        z: player.z + Math.cos(base + turn) * r,
      });
      const { x, z } = at(off);
      const y = footing(w, x, z, player.y, level, 0.3 + off * 0.35);
      const mid = at(off * 0.6);
      if (y !== null && footing(w, mid.x, mid.z, y, level, 0.9) !== null) return { x, y, z };
    }
  return { x: player.x + ahead.x * 0.6, y: player.y, z: player.z + ahead.z * 0.6 };
}

/** On foot toward its goal, turning as it goes and edging round what is in the way. False when there is no way on. */
function stepOnFoot(w: SailWorld, p: SailState, pace: number, dt: number, level?: number): boolean {
  const all = dist(p, p.goal!);
  const next = waypoint(w, (p.route ??= {}), [p.x, p.z], [p.goal!.x, p.goal!.z], dt, WAY);
  const was = p.speed ?? 0;
  if (!next) {
    p.speed = Math.max(0, was - dt * 8);
    p.stuck = (p.stuck ?? 0) + dt;
    return false;
  }
  const g = { x: next[0], z: next[1] };
  const d = dist(p, g);
  // (built round it: any way out of that will do)
  const shut = navArea(w, [p.x, p.z], [p.x, p.z], 1, WAY).solid(p.x, p.z);
  const step1 = (x: number, z: number) =>
    shut ? walkSurface(w, x, z, p.y).y : footing(w, x, z, p.y, level, STEP, true);
  const want = Math.atan2(g.x - p.x, g.z - p.z);
  let way: number | null = null;
  for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) {
    const x = p.x + Math.sin(want + turn) * 0.45;
    const z = p.z + Math.cos(want + turn) * 0.45;
    if (step1(x, z) !== null) {
      way = want + turn;
      break;
    }
  }
  if (way === null) {
    p.speed = Math.max(0, was - dt * 8);
    p.stuck = (p.stuck ?? 0) + dt;
    return false;
  }
  const off = Math.atan2(Math.sin(way - p.yaw), Math.cos(way - p.yaw));
  const rate = 3.2 + was * 1.1;
  p.yaw += Math.max(-rate * dt, Math.min(rate * dt, off));
  // it slows to turn, and as it comes up to where it is going
  const target = pace * Math.max(0.25, Math.cos(off)) * (pace > SAIL_WALK ? Math.min(1, 0.3 + all * 0.5) : 1);
  p.speed = was + Math.max(-dt * 7, Math.min(dt * 5, target - was));
  const step = Math.min(d, p.speed * dt);
  const x = p.x + Math.sin(p.yaw) * step;
  const z = p.z + Math.cos(p.yaw) * step;
  const y = step1(x, z);
  if (y !== null) {
    p.x = x;
    p.z = z;
    p.y += Math.max(-dt * 2.5, Math.min(dt * 2.5, y - p.y));
  }
  p.stuck = y !== null && dist(p, g) < d - step * 0.2 ? 0 : (p.stuck ?? 0) + dt;
  return true;
}

function sit(p: SailState) {
  p.mode = 'wait';
  p.t = 0;
  p.speed = 0;
  p.stuck = 0;
  delete p.goal;
  delete p.out;
  delete p.route;
}
function walkTo(p: SailState, goal: { x: number; z: number }, after = false) {
  if (p.mode !== 'walk') p.t = 0;
  p.mode = 'walk';
  p.stuck = 0;
  p.goal = { x: goal.x, z: goal.z };
  p.after = after;
  delete p.out;
}

/** Somewhere to stroll to, `near`..`far` metres round a point, that it can walk to. */
function strollSpot(
  w: SailWorld,
  p: SailState,
  round: { x: number; z: number },
  near: number,
  far: number,
  level?: number,
) {
  for (let i = 0; i < 6; i++) {
    const n = (p.strolls = (p.strolls ?? 0) + 1);
    const a = hash(w.seed, n * 2) * Math.PI * 2;
    const r = near + (far - near) * hash(w.seed, n * 2 + 1);
    const g = { x: round.x + Math.sin(a) * r, z: round.z + Math.cos(a) * r };
    if (dist(p, g) < 0.8) continue;
    let y: number | null = p.y;
    for (let k = 1; k <= 5 && y !== null; k++)
      y = footing(w, p.x + ((g.x - p.x) * k) / 5, p.z + ((g.z - p.z) * k) / 5, y, level, STEP, true);
    if (y !== null) return g;
  }
  return null;
}

function faceTo(p: SailState, at: { x: number; z: number }, dt: number, rate = 4) {
  const d = Math.atan2(at.x - p.x, at.z - p.z) - p.yaw;
  p.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * Math.min(1, dt * rate);
}

const fresh = (home: Machine): SailState => ({
  home: home.id,
  ...sailPerch(home),
  yaw: (home.rot * Math.PI) / 2,
  mode: 'perch',
  t: 0,
  dur: 1,
  arc: 0,
  climb: 0,
});

/** Advance the Skimsail by dt seconds. Returns things to hear and see this step. */
export function stepSail(w: SailWorld, input: SailInput, dt: number): SailEvent[] {
  const events: SailEvent[] = [];
  let p = w.skimsail;
  let home = p ? w.machines.find((m) => m.id === p!.home && isRoost(m.type)) : undefined;
  if (!home) {
    const found = roostOf(w);
    if (!found) return events;
    p = w.skimsail = fresh(found);
    home = found;
  }
  p = p!;
  p.t += dt;
  const perch = sailPerch(home);
  const { player } = input;
  const at = () => ({ x: p!.x, y: p!.y, z: p!.z });

  if (p.call) {
    delete p.call;
    delete p.send;
    if (input.open) delete p.trip;
    if (!input.open) events.push({ type: 'nowhere' });
    else if ((p.mode === 'wait' || p.mode === 'pet' || p.mode === 'walk') && dist(p, player) < 8) {
      events.push({ type: 'chirp', ...at() });
      delete p.rounds;
      p.idle = 0;
      walkTo(p, player, true);
    } else if (!((p.mode === 'fly' || p.mode === 'takeoff') && p.dest === 'player')) {
      events.push({ type: 'chirp', ...at() });
      if (flyTo(w, p, landingBy(w, input), 'player')) events.push({ type: 'takeoff', ...at() });
    }
  }
  if (p.send) {
    delete p.send;
    const load = sailCarrying(w);
    if (p.mode === 'perch') {
      if (load) events.push({ type: 'home' });
    } else {
      if (load) p.trip = true;
      events.push({ type: 'chirp', ...at() });
      if (goHome(w, p, perch)) events.push({ type: 'takeoff', ...at() });
    }
  }

  p.climb = 0;
  if (p.mode !== 'walk') p.speed = 0;
  switch (p.mode) {
    case 'perch': {
      Object.assign(p, perch);
      if (dist(p, player) < 6) faceTo(p, player, dt, 1.5);
      else faceTo(p, onMachine(home, 0, 0, 3), dt, 1.5);
      if (p.trip) {
        // it only came by with your things: back to you, as soon as you are somewhere it can land
        if (p.t > 2 && input.open) {
          delete p.trip;
          flyTo(w, p, landingBy(w, input), 'player');
          events.push({ type: 'takeoff', ...at() });
        }
        break;
      }
      if (p.t > LOOP_EVERY && !sailNight(input.time) && dist(p, player) < 50) {
        // not round the roost if a building stands where it would fly
        const built = [...Array(24).keys()].some((i) => {
          const a = (i / 24) * Math.PI * 2;
          const at = onMachine(home!, (1 - Math.cos(a)) * 7, 0, Math.sin(a) * 8);
          return !!roomAt(w, at.x, at.z);
        });
        if (built) {
          p.t = 0;
          break;
        }
        p.mode = 'loop';
        p.t = 0;
        p.from = { ...perch };
        events.push({ type: 'takeoff', ...at() });
      }
      break;
    }
    case 'loop': {
      // off the perch, once round, and down onto the ground in front of its roost to potter about
      if (p.t < SAIL_TAKEOFF) break;
      const u = Math.min(1, (p.t - SAIL_TAKEOFF) / SAIL_LOOP_SECONDS);
      const spot = onMachine(home, 0, 0, 3.4);
      const down = footing(w, spot.x, spot.z, home.y, input.level);
      const a = along(u) * Math.PI * 2;
      const out = down === null ? 0 : 3.4 * u;
      const { x, z } = onMachine(home, (1 - Math.cos(a)) * 7, 0, Math.sin(a) * 8 + out);
      const end = down ?? perch.y;
      const top = perch.y + 2.4;
      const y =
        u < 0.16
          ? perch.y + (top - perch.y) * (1 - (1 - u / 0.16) ** 2)
          : top + (end - top) * slope((u - 0.16) / 0.84);
      if (u < 1) p.yaw = Math.atan2(x - p.x, z - p.z);
      p.climb = (y - p.y) / dt;
      Object.assign(p, { x, y, z });
      if (u >= 1) {
        p.mode = 'land';
        p.dest = down === null ? 'home' : undefined;
        p.rounds = down === null ? undefined : 3;
        p.t = 0;
        p.to = { x, y: end, z };
        events.push({ type: 'land', ...at() });
      }
      break;
    }
    case 'takeoff': {
      faceTo(p, p.to!, dt, 10);
      if (p.t >= SAIL_TAKEOFF) {
        p.mode = 'fly';
        p.t = 0;
      }
      break;
    }
    case 'fly': {
      // you keep walking: it keeps its eye on you
      if (p.dest === 'player' && input.open && p.t < p.dur * 0.8) {
        const to = landingBy(w, input);
        const k = Math.min(1, dt * 3);
        const o = p.to!;
        p.to = { x: o.x + (to.x - o.x) * k, y: o.y + (to.y - o.y) * k, z: o.z + (to.z - o.z) * k };
      }
      const u = Math.min(1, p.t / p.dur);
      const swoop = p.dest === 'home' ? Math.min(0.6, dist(p.from!, p.to!) * 0.06) : 0;
      const { x, y, z } = flightAt(p.from!, p.to!, p.arc, p.bow ?? 0, swoop, u);
      if (dist(p, { x, z }) > 0.002) p.yaw = Math.atan2(x - p.x, z - p.z);
      p.climb = (y - p.y) / dt;
      Object.assign(p, { x, y, z });
      if (u >= 1 && p.dest === 'away') {
        flyTo(w, p, perch, 'home');
        p.mode = 'fly';
      } else if (u >= 1) {
        p.mode = 'land';
        p.t = 0;
        events.push({ type: 'land', ...at() });
      }
      break;
    }
    case 'land': {
      if (p.t < LAND) break;
      p.t = 0;
      if (p.dest === 'home') {
        p.mode = 'perch';
        events.push({ type: 'home' });
      } else if (p.rounds) sit(p);
      else if (input.boating || dist(p, player) <= SIT + 0.2) {
        sit(p);
        p.idle = 0;
        events.push({ type: 'chirp', ...at() });
      } else {
        p.hail = true;
        p.idle = 0;
        walkTo(p, player, true);
      }
      break;
    }
    case 'walk': {
      const d = dist(p, player);
      const own = !p.after;
      if (!own) p.goal = { x: player.x, z: player.z };
      else if (p.rounds === undefined && !p.out && d > FOLLOW) walkTo(p, player, true);
      const toGo = dist(p, p.goal!);
      const near = own ? 0.12 : SIT;
      if (p.out && (toGo <= near || (p.stuck ?? 0) > 2)) {
        // out of doors (or as far as it can get): off it goes
        const flew =
          p.out === 'player' ? flyTo(w, p, landingBy(w, input), 'player', true) : goHome(w, p, perch, true);
        if (flew) events.push({ type: 'takeoff', ...at() });
        break;
      }
      if (toGo <= near) {
        // up to you: it sits, and says so if you whistled for it
        sit(p);
        if (p.hail) events.push({ type: 'chirp', ...at() });
        delete p.hail;
        break;
      }
      const pace = own || toGo < 2.4 ? SAIL_WALK : toGo < 7 ? SAIL_TROT : SAIL_RUN;
      stepOnFoot(w, p, pace, dt, input.level);
      if (p.out) break;
      if (
        (p.stuck ?? 0) > 1 ||
        (!own && (input.boating || d > FLY || Math.abs(p.y - player.y) > 1.2 + d * 0.5))
      ) {
        if (own) sit(p);
        else if (input.open) {
          if (flyTo(w, p, landingBy(w, input), 'player')) events.push({ type: 'takeoff', ...at() });
        } else sit(p);
      }
      break;
    }
    case 'wait':
    case 'pet': {
      const d = dist(p, player);
      p.idle = (p.idle ?? 0) + dt;
      if (d < 7) faceTo(p, player, dt, p.t < 1 ? 3 : 1.2);
      // aboard, it rides along with you
      if (input.boating && p.rounds === undefined && d < 2.5) {
        const { player: you, ahead } = input;
        Object.assign(p, { x: you.x + ahead.x * 0.9, y: you.y, z: you.z + ahead.z * 0.9 });
      }
      if (p.mode === 'pet' && p.t > 2.2) {
        p.mode = 'wait';
        p.t = 0;
        p.idle = 0;
      }
      if (input.busy) {
        p.t = p.idle = 0;
        break;
      }
      if (p.mode === 'pet') break;
      if (p.rounds !== undefined) {
        // its own time: a stroll, a sit, another stroll, and back up
        if (p.t < 6) break;
        const g = p.rounds-- > 0 ? strollSpot(w, p, onMachine(home, 0, 0, 3.4), 0.6, 2.6, input.level) : null;
        if (g) walkTo(p, g);
        else {
          if (flyTo(w, p, perch, 'home')) events.push({ type: 'takeoff', ...at() });
        }
      } else if (input.open && (input.boating ? d >= 2.5 : d > FLY || Math.abs(p.y - player.y) > 1.5)) {
        p.idle = 0;
        if (flyTo(w, p, landingBy(w, input), 'player')) events.push({ type: 'takeoff', ...at() });
      } else if (p.idle > WAIT_SECONDS && !sailCarrying(w)) {
        if (goHome(w, p, perch)) events.push({ type: 'takeoff', ...at() });
      } else if (!input.boating && d > FOLLOW && p.t > 0.25) {
        if (d < FLY) p.idle = 0;
        walkTo(p, player, true);
      } else if (!input.boating && p.t > 11) {
        // round you once in a while, to see what there is
        const g = strollSpot(w, p, player, 1.2, 2.4, input.level);
        if (g) walkTo(p, g);
        else p.t = 0;
      }
      break;
    }
  }
  return events;
}

/** A whistle: it comes to you, from the roost or wherever it is. */
export function whistleSail(p: SailState): boolean {
  p.call = true;
  return true;
}
/** Off home with what is in the satchel. */
export function sendSail(p: SailState): boolean {
  delete p.full;
  p.send = true;
  return true;
}
/** A stroke, when it is sitting by you or on its perch. */
export function strokeSail(p: SailState): boolean {
  if (p.mode !== 'wait') return false;
  p.mode = 'pet';
  p.t = 0;
  return true;
}
