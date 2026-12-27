/**
 * The Skimsail: a glider about as big as a cat that lives on its roost (Animal Habitat level 6, Drowned City). Whistle
 * and it glides to you wherever you are; load its satchel from your pack and it carries the lot home into the Storage
 * lockers by the roost. One only. Pure: main.ts steps it, and world.ts unloads it.
 */
import { isRoost, onMachine, shellAt, surfaceAt, type CompanionWorld } from './companions';
import type { Items } from './items';
import type { Machine } from './machines';

export type SailMode = 'perch' | 'loop' | 'takeoff' | 'fly' | 'land' | 'wait' | 'pet';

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
  dest?: 'player' | 'home';
  from?: Spot;
  to?: Spot;
  /** length of this flight, seconds, and how high it climbs over the straight line */
  dur: number;
  arc: number;
  /** metres a second up (+) or down, for the animation */
  climb: number;
  /** asked for: whistled, or sent home */
  call?: boolean;
  send?: boolean;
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
}

export type SailEvent =
  | { type: 'takeoff' | 'land' | 'chirp'; x: number; y: number; z: number }
  | { type: 'home' }
  | { type: 'nowhere' };

export const SAIL_PERCH = 1.25;
const TAKEOFF = 0.6;
const LAND = 0.8;
const LOOP_EVERY = 90;
const LOOP_SECONDS = 9;
const WAIT_SECONDS = 60;

export const roostOf = (w: Pick<SailWorld, 'machines'>): Machine | null =>
  w.machines.find((m) => isRoost(m.type)) ?? null;
export const satchelKey = (home: number) => `satchel:${home}`;
export const sailCarrying = (w: Pick<SailWorld, 'containers' | 'skimsail'>) =>
  !!w.skimsail && Object.values(w.containers[satchelKey(w.skimsail.home)] ?? {}).some((n) => n > 0);
export const sailNight = (time: number) => time < 6 || time > 21;
export const sailPerch = (home: Machine): Spot => onMachine(home, 0, SAIL_PERCH, -0.01);

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** Height of the highest roof along the way, so it clears the city. */
function roofsBetween(seed: number, a: Spot, b: Spot): number {
  let top = -Infinity;
  const n = Math.ceil(dist(a, b) / 6);
  for (let i = 1; i < n; i++) {
    const s = shellAt(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n, seed);
    if (s) top = Math.max(top, s.roofY);
  }
  return top;
}

function flyTo(w: SailWorld, p: SailState, to: Spot, dest: 'player' | 'home', hop = false) {
  const d = dist(p, to);
  // from far off it arrives from a little way out: nobody waits half a minute
  if (d > 160) {
    p.x = to.x + ((p.x - to.x) / d) * 160;
    p.z = to.z + ((p.z - to.z) / d) * 160;
    p.y = Math.max(p.y, to.y + 12);
  }
  p.from = { x: p.x, y: p.y, z: p.z };
  p.to = { ...to };
  p.dest = dest;
  const far = Math.min(160, d);
  p.dur = Math.max(hop ? 0.8 : 1.6, far / 11);
  const over = roofsBetween(w.seed, p.from, to) + 2.5 - (p.from.y + to.y) / 2;
  p.arc = Math.max(hop ? 0.7 : Math.min(9, 1.5 + far * 0.1), over);
  p.mode = 'takeoff';
  p.t = 0;
}

/** A dry, level place to land by the player, in front of them for choice. */
function landingBy(w: SailWorld, input: SailInput): Spot {
  const { player, ahead, boating } = input;
  if (boating) return { x: player.x + ahead.x * 0.9, y: player.y, z: player.z + ahead.z * 0.9 };
  const base = Math.atan2(ahead.x, ahead.z);
  for (const turn of [0, 0.7, -0.7, 1.5, -1.5, 2.4, -2.4, Math.PI]) {
    const x = player.x + Math.sin(base + turn) * 1.5;
    const z = player.z + Math.cos(base + turn) * 1.5;
    const s = surfaceAt(w, x, z);
    if (Math.abs(s.y - player.y) < 0.5) return { x, y: s.y, z };
  }
  return { x: player.x + ahead.x * 0.6, y: player.y, z: player.z + ahead.z * 0.6 };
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
    if (!input.open) events.push({ type: 'nowhere' });
    else if ((p.mode === 'wait' || p.mode === 'pet') && dist(p, player) < 4) {
      events.push({ type: 'chirp', ...at() });
      p.t = 0;
    } else if (!((p.mode === 'fly' || p.mode === 'takeoff') && p.dest === 'player')) {
      events.push({ type: 'chirp', ...at() });
      flyTo(w, p, landingBy(w, input), 'player');
      events.push({ type: 'takeoff', ...at() });
    }
  }
  if (p.send) {
    delete p.send;
    if (p.mode !== 'perch') {
      flyTo(w, p, perch, 'home');
      events.push({ type: 'chirp', ...at() }, { type: 'takeoff', ...at() });
    }
  }

  p.climb = 0;
  switch (p.mode) {
    case 'perch': {
      Object.assign(p, perch);
      if (dist(p, player) < 6) faceTo(p, player, dt, 1.5);
      else faceTo(p, onMachine(home, 0, 0, 3), dt, 1.5);
      if (p.t > LOOP_EVERY && !sailNight(input.time) && dist(p, player) < 50) {
        p.mode = 'loop';
        p.t = 0;
        p.from = { ...perch };
        events.push({ type: 'takeoff', ...at() });
      }
      break;
    }
    case 'loop': {
      // once round: out from the perch and back onto it
      if (p.t < TAKEOFF) break;
      const u = Math.min(1, (p.t - TAKEOFF) / LOOP_SECONDS);
      const a = u * Math.PI * 2;
      const heading = (home.rot * Math.PI) / 2;
      const fwd = Math.sin(a) * 7;
      const side = (1 - Math.cos(a)) * 6;
      const x = perch.x + Math.sin(heading) * fwd + Math.cos(heading) * side;
      const z = perch.z + Math.cos(heading) * fwd - Math.sin(heading) * side;
      const y = perch.y + Math.sin(Math.PI * u) * 2.4;
      if (u < 1) p.yaw = Math.atan2(x - p.x, z - p.z);
      p.climb = (y - p.y) / dt;
      Object.assign(p, { x, y, z });
      if (u >= 1) {
        p.mode = 'land';
        p.dest = 'home';
        p.t = 0;
        p.to = { ...perch };
        events.push({ type: 'land', ...at() });
      }
      break;
    }
    case 'takeoff': {
      faceTo(p, p.to!, dt, 10);
      if (p.t >= TAKEOFF) {
        p.mode = 'fly';
        p.t = 0;
      }
      break;
    }
    case 'fly': {
      // you keep walking: it keeps its eye on you
      if (p.dest === 'player' && input.open) p.to = landingBy(w, input);
      const from = p.from!;
      const to = p.to!;
      const u = Math.min(1, p.t / p.dur);
      const e = u * u * (3 - 2 * u) * 0.45 + u * 0.55;
      const x = from.x + (to.x - from.x) * e;
      const z = from.z + (to.z - from.z) * e;
      const y = from.y + (to.y - from.y) * e + p.arc * Math.min(1, 1.7 * Math.sin(Math.PI * u));
      if (dist(p, { x, z }) > 0.002) p.yaw = Math.atan2(x - p.x, z - p.z);
      p.climb = (y - p.y) / dt;
      Object.assign(p, { x, y, z });
      if (u >= 1) {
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
      } else {
        p.mode = 'wait';
        events.push({ type: 'chirp', ...at() });
      }
      break;
    }
    case 'wait':
    case 'pet': {
      faceTo(p, player, dt);
      // aboard, it rides along with you
      if (input.boating) Object.assign(p, landingBy(w, input));
      if (p.mode === 'pet' && p.t > 2.2) {
        p.mode = 'wait';
        p.t = 0;
      }
      if (input.busy) {
        p.t = 0;
        break;
      }
      const d = dist(p, player);
      if (d > 45 || (p.mode === 'wait' && p.t > WAIT_SECONDS)) {
        flyTo(w, p, perch, 'home');
        events.push({ type: 'takeoff', ...at() });
      } else if (input.open && (d > 4.5 || Math.abs(p.y - player.y) > 1.5)) {
        // it hops after you
        flyTo(w, p, landingBy(w, input), 'player', true);
        events.push({ type: 'takeoff', ...at() });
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
  if (p.mode === 'perch') return false;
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
