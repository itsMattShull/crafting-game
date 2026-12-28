import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { AnimalNav, Point, Walker } from '../sim/petnav';
import { HABITAT_RADIUS } from '../sim/production';
import {
  Creature,
  Spring,
  angleTo,
  approach,
  clamp,
  groundTilt,
  loadCreature,
  pickWeighted,
  rng,
  type CreatureModel,
} from './creature';

/**
 * Dune hoppers round an Animal Habitat (sim/production.ts counts them; art/tools/creature_hopper.py makes the rigged
 * model and its clips). Each hopper lives inside the Habitat's radius: it grazes, sits up to nibble, washes its face,
 * scratches an ear, digs, sniffs the air, stretches and now and then leaps for joy; it travels in hops, turning with
 * one first and pausing between them; it rears up to watch the player, its head and ears following, thumps a warning
 * and bolts in long bounds if they rush it (the others look up), and at night hops home and curls up on the Habitat's
 * straw. Nothing here is saved: the hoppers are placed fresh from the Habitat's id each load. They move along the
 * ground with no physics.
 */
export interface HabitatView {
  id: number;
  x: number;
  y: number;
  z: number;
  /** quarter turns, as the machine is drawn (render/machines.ts) */
  rot: number;
  hoppers: number;
  /** Grass Spreader cover in reach, where the hoppers like to graze */
  grass: { x: number; z: number; r: number }[];
}
export interface HopperSound {
  id: 'hopper-chirp' | 'hopper-hop';
  pos: [number, number, number];
  /** metres from the listener */
  dist: number;
}

/** The model is a little jerboa-sized animal; drawn a bit bigger so it reads at a distance. */
const SCALE = 1.25;
/** Metres covered by one leap: the pottering hop and the long bound it bolts with. */
const STRIDE = 0.4 * SCALE;
const BOUND = 0.72 * SCALE;
const FLEE_SPEED = 1.25;
const HIDE_BEYOND = 75;
const LOOK_RANGE = 7;
const SCARE_RANGE = 2.6;
/** Where things are on the Habitat model, in its own space (metres, +z = its front). */
const TUNNEL = new THREE.Vector2(-0.32, 0.5);
const PORCH = new THREE.Vector2(0.4, 1.5);
const BEDS = [
  { p: new THREE.Vector2(0.26, 0.42), r: 2.2, y: 0.11 },
  { p: new THREE.Vector2(0.64, 0.5), r: -2.6, y: 0.11 },
  { p: new THREE.Vector2(0.0, 1.0), r: 1.4, y: 0.06 },
  { p: new THREE.Vector2(0.86, 1.0), r: -1.1, y: 0.06 },
];

/** Things it does where it is. Loops run for a while; the rest play through once. */
type Act =
  | 'sit'
  | 'graze'
  | 'nibble'
  | 'sniff'
  | 'groom'
  | 'scratch'
  | 'dig'
  | 'stretch'
  | 'shake'
  | 'thump'
  | 'binky';
const ACTS: [Act, number][] = [
  ['graze', 30],
  ['sit', 20],
  ['nibble', 12],
  ['sniff', 10],
  ['groom', 10],
  ['dig', 7],
  ['scratch', 6],
  ['stretch', 3],
  ['binky', 4],
  ['shake', 2],
];
const LOOPS: ReadonlySet<Act> = new Set(['sit', 'graze']);
/** When each drum of the thump clip lands (seconds): a paw thump sounds with it. */
const THUMPS = [0.27, 0.53, 0.8];
/** Bones the live layer turns on top of the clips. */
const LAYERED = ['neck', 'head', 'ear-1', 'ear1', 'eartip-1', 'eartip1', 'tail1', 'tail2', 'tail3'];
type State = 'idle' | 'hop' | 'look' | 'sleep';

interface Path {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  /** leaps to cover the distance, after `pre` leaps on the spot to turn round */
  n: number;
  pre: number;
  speed: number;
  t: number;
  /** seconds of hesitation left between two leaps */
  rest: number;
}
interface Hopper {
  i: number;
  body: Creature;
  state: State;
  x: number;
  z: number;
  y: number;
  yaw: number;
  /** seconds left in what it is doing */
  wait: number;
  act: Act;
  path: Path | null;
  /** corners still to turn after this path, on the way round something */
  legs: Point[];
  /** seconds before it looks for a way again, having found none */
  think: number;
  /** where to go after this path (a chain: porch then bed, porch then out) */
  then: { x: number; z: number; sleep: boolean } | null;
  home: boolean;
  thumps: number[];
  /** seconds until it next might chirp */
  chirp: number;
  gaze: { yaw: number; pitch: number };
  ears: [Spring, Spring];
  tips: [Spring, Spring];
  flick: [number, number];
  tail: Spring;
  pitch: number;
  roll: number;
  rand: () => number;
}
interface Live {
  view: HabitatView;
  hoppers: Hopper[];
}

const ease = (t: number) => {
  const u = Math.min(1, Math.max(0, (t - 0.12) / 0.72));
  return u * u * (3 - 2 * u);
};

export class HabitatFx {
  readonly group = new THREE.Group();
  private model: CreatureModel | null = null;
  private live = new Map<number, Live>();
  private sounds: HopperSound[] = [];

  /** `nav` knows what is solid, so they go round it and into buildings only by the doorways */
  constructor(private nav: AnimalNav) {
    this.group.name = 'habitat-hoppers';
  }

  /** A hopper, for the loading warm-up (skinned shaders). */
  standIns(): THREE.Object3D[] {
    return this.model ? [cloneSkinned(this.model.template)] : [];
  }

  async load() {
    try {
      this.model = await loadCreature('creature_hopper');
    } catch (e) {
      console.warn('dune hopper model failed', e);
    }
  }

  /** Habitat-local point -> world. */
  private toWorld(v: HabitatView, p: THREE.Vector2): [number, number] {
    const a = (v.rot * Math.PI) / 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [v.x + p.x * c + p.y * s, v.z - p.x * s + p.y * c];
  }

  private spawn(v: HabitatView, i: number, fresh: boolean): Hopper | null {
    if (!this.model) return null;
    const body = new Creature(this.model, SCALE, LAYERED);
    if (!body.has('sit') || !body.has('hop')) return null;
    const rand = rng(v.id * 7919 + i * 104729);
    // a hopper that is new right now comes out of the burrow; one already living here is somewhere in its range
    let x: number, z: number;
    if (fresh) [x, z] = this.toWorld(v, TUNNEL);
    else {
      const a = rand() * Math.PI * 2;
      const d = 3 + rand() * (HABITAT_RADIUS * 0.6);
      // never starting out shut in a building
      [x, z] = this.pick(v, v.x + Math.cos(a) * d, v.z + Math.sin(a) * d, rand, true);
    }
    const h: Hopper = {
      i,
      body,
      state: 'idle',
      x,
      z,
      y: this.nav.floor(x, z),
      yaw: rand() * Math.PI * 2,
      wait: 1 + rand() * 3,
      act: 'sit',
      path: null,
      legs: [],
      think: 0,
      then: null,
      home: false,
      thumps: [],
      chirp: 4 + rand() * 20,
      gaze: { yaw: 0, pitch: 0 },
      ears: [new Spring(130, 9), new Spring(130, 9)],
      tips: [new Spring(90, 5), new Spring(90, 5)],
      flick: [1 + rand() * 5, 2 + rand() * 5],
      tail: new Spring(60, 7),
      pitch: 0,
      roll: 0,
      rand,
    };
    // stagger the clips so a group never moves in step
    body.play('sit', { at: rand() * body.duration('sit') });
    if (fresh) {
      const [px, pz] = this.toWorld(v, PORCH);
      this.go(h, px, pz, 1, true);
    }
    this.group.add(body.root);
    return h;
  }

  /** Nearest open spot to (x, z) inside the radius: falls back to the Habitat's porch. */
  private pick(v: HabitatView, x: number, z: number, rand: () => number, outdoors = false): [number, number] {
    for (let t = 0; t < 8; t++) {
      const dx = x - v.x;
      const dz = z - v.z;
      const d = Math.hypot(dx, dz);
      if (d > HABITAT_RADIUS - 1) {
        x = v.x + (dx / d) * (HABITAT_RADIUS - 1 - rand() * 3);
        z = v.z + (dz / d) * (HABITAT_RADIUS - 1 - rand() * 3);
      }
      const ok =
        Math.hypot(x - v.x, z - v.z) > 2.2 && this.nav.open(x, z) && !(outdoors && this.nav.indoors(x, z));
      if (ok) return [x, z];
      x += (rand() - 0.5) * 4;
      z += (rand() - 0.5) * 4;
    }
    return this.toWorld(v, PORCH);
  }

  /** Where to graze next: a few metres on, preferring grass cover. */
  private nextSpot(v: HabitatView, h: Hopper): [number, number] {
    let best: [number, number] | null = null;
    for (let t = 0; t < 10; t++) {
      const a = h.rand() * Math.PI * 2;
      const d = 2 + h.rand() * 5;
      const x = h.x + Math.cos(a) * d;
      const z = h.z + Math.sin(a) * d;
      if (Math.hypot(x - v.x, z - v.z) > HABITAT_RADIUS - 1 || Math.hypot(x - v.x, z - v.z) < 2.2) continue;
      if (!this.nav.open(x, z)) continue;
      best = [x, z];
      if (v.grass.some((g) => Math.hypot(g.x - x, g.z - z) < g.r)) return best;
    }
    if (best) return best;
    // wandered somewhere awkward: head back towards the nearest grass, or home
    const g = v.grass[0];
    return this.pick(v, g ? g.x : v.x, g ? g.z : v.z + 4, h.rand);
  }

  /**
   * Set off for (x, z), round whatever is in the way. `direct` is for the few steps about its own burrow. False when
   * there is no way there.
   */
  private go(h: Hopper, x: number, z: number, speed: number, direct = false): boolean {
    if (Math.hypot(x - h.x, z - h.z) < 0.05) return true;
    const legs: Point[] | null = direct ? [[x, z]] : this.nav.path(h.x, h.z, x, z);
    if (!legs) {
      h.think = 1.5;
      return false;
    }
    h.legs = legs;
    this.leg(h, speed);
    return true;
  }

  /** The next straight run of leaps. */
  private leg(h: Hopper, speed: number) {
    const [x, z] = h.legs.shift()!;
    const d = Math.hypot(x - h.x, z - h.z);
    const bolting = speed > 1;
    // facing well away from where it is going: one leap on the spot to come round first
    const pre = !bolting && Math.abs(angleTo(h.yaw, Math.atan2(x - h.x, z - h.z))) > 1.1 ? 1 : 0;
    const n = Math.max(1, Math.round(d / (bolting ? BOUND : STRIDE)));
    h.path = { ax: h.x, az: h.z, bx: x, bz: z, n, pre, speed, t: 0, rest: 0 };
    h.state = 'hop';
    h.thumps.length = 0;
    h.body.play(bolting ? 'bound' : 'hop', { fade: 0.12 });
    // the path's own clock drives the clip, so the leaps and the ground covered never drift apart
    h.body.scrub(0);
  }

  /** Stay put and do something: graze, sit, nibble, wash, scratch, dig, stretch, sniff, thump or leap for joy. */
  private doAct(h: Hopper, what: Act = pickWeighted(ACTS, h.rand()), seconds?: number) {
    h.state = 'idle';
    h.act = what;
    h.path = null;
    h.legs.length = 0;
    h.thumps.length = 0;
    if (LOOPS.has(what)) {
      h.body.play(what, { fade: 0.3 });
      h.wait = seconds ?? (what === 'graze' ? 4 + h.rand() * 7 : 2.5 + h.rand() * 4);
    } else {
      h.body.play(what, { fade: 0.22, once: true });
      h.wait = seconds ?? h.body.duration(what);
    }
    if (what === 'thump') h.thumps.push(...THUMPS);
  }

  /** One bolts: the others nearby sit up, and some drum a warning. */
  private alarm(from: Hopper, others: readonly Hopper[]) {
    for (const o of others) {
      if (o === from || o.home || o.state !== 'idle' || o.act === 'thump') continue;
      if (Math.hypot(o.x - from.x, o.z - from.z) > 7) continue;
      if (o.rand() < 0.45) this.doAct(o, 'thump');
      else this.watch(o, 1.5 + o.rand() * 2);
    }
  }

  private watch(h: Hopper, seconds: number) {
    h.state = 'look';
    h.path = null;
    h.legs.length = 0;
    h.thumps.length = 0;
    h.body.play('look', { fade: 0.3 });
    h.wait = seconds;
  }

  update(
    views: readonly HabitatView[],
    dt: number,
    night: boolean,
    player: THREE.Vector3,
    playerSpeed: number,
    eye: THREE.Vector3,
  ): HopperSound[] {
    this.sounds.length = 0;
    const seen = new Set<number>();
    for (const v of views) {
      seen.add(v.id);
      let L = this.live.get(v.id);
      if (!L) {
        L = { view: v, hoppers: [] };
        this.live.set(v.id, L);
        // hoppers that were already out when the game loaded start out in the open (or asleep at night)
        for (let i = 0; i < v.hoppers; i++) {
          const h = this.spawn(v, i, false);
          if (h) L.hoppers.push(h);
        }
      }
      L.view = v;
      while (L.hoppers.length < v.hoppers && this.model) {
        const h = this.spawn(v, L.hoppers.length, true);
        if (!h) break;
        L.hoppers.push(h);
      }
      for (const h of L.hoppers) this.step(v, h, L.hoppers, dt, night, player, playerSpeed, eye);
    }
    for (const [id, L] of this.live) {
      if (seen.has(id)) continue;
      for (const h of L.hoppers) {
        h.body.dispose();
        this.group.remove(h.body.root);
      }
      this.live.delete(id);
    }
    return this.sounds;
  }

  private step(
    v: HabitatView,
    h: Hopper,
    others: readonly Hopper[],
    dt: number,
    night: boolean,
    player: THREE.Vector3,
    playerSpeed: number,
    eye: THREE.Vector3,
  ) {
    const pd = Math.hypot(player.x - h.x, player.z - h.z);
    const bed = BEDS[h.i % BEDS.length];
    const was = h.yaw;
    h.think = Math.max(0, h.think - dt);
    // ---- decide
    if (night && !h.home && h.state !== 'hop' && h.rand() < dt * 0.25) {
      // bed time: hop to the porch, then onto the straw (with no way there just now, it tries again later)
      const [px, pz] = this.toWorld(v, PORCH);
      const [bx, bz] = this.toWorld(v, bed.p);
      if (this.go(h, px, pz, 1)) {
        h.home = true;
        h.then = { x: bx, z: bz, sleep: true };
      }
    } else if (!night && h.home && h.state === 'sleep' && h.rand() < dt * 0.2) {
      // morning: wake with a long stretch; it hops out when that is done
      h.home = false;
      this.doAct(h, 'stretch');
    } else if (!h.home && h.state !== 'sleep') {
      const scared = pd < SCARE_RANGE || (pd < 5 && playerSpeed > 4.5);
      if (scared && h.think <= 0 && !(h.state === 'hop' && h.path && h.path.speed > 1)) {
        // scatter: bound away from the player, keeping inside the range
        const ax = (h.x - player.x) / Math.max(0.1, pd);
        const az = (h.z - player.z) / Math.max(0.1, pd);
        const d = 5 + h.rand() * 4;
        const [x, z] = this.pick(
          v,
          h.x + ax * d + (h.rand() - 0.5) * 2,
          h.z + az * d + (h.rand() - 0.5) * 2,
          h.rand,
        );
        h.then = null;
        if (!this.go(h, x, z, FLEE_SPEED)) this.watch(h, 1.5);
        this.chirp(h, pd, 0.6);
        this.alarm(h, others);
      } else if (h.state === 'idle' && h.act !== 'thump' && pd < LOOK_RANGE && h.rand() < dt * 0.7) {
        this.watch(h, 2.5 + h.rand() * 3);
        this.chirp(h, pd, 0.35);
      }
    }
    // ---- act
    if (h.state === 'hop' && h.path) this.travel(v, h, dt, pd, bed);
    else if (h.state === 'look') {
      const want = Math.atan2(player.x - h.x, player.z - h.z);
      // head and ears follow first; it only shuffles round when you get behind it
      if (Math.abs(angleTo(h.yaw, want)) > 1.2) h.yaw += clamp(angleTo(h.yaw, want), dt * 2.5);
      h.wait -= dt;
      if (h.wait <= 0 || pd > LOOK_RANGE + 1) this.doAct(h);
    } else if (h.state === 'idle') {
      h.wait -= dt;
      for (let i = h.thumps.length - 1; i >= 0; i--) {
        h.thumps[i] -= dt;
        if (h.thumps[i] <= 0) {
          h.thumps.splice(i, 1);
          this.thud(h, pd);
        }
      }
      if (h.wait <= 0) {
        // up from the straw: stretch, shake, then out by the porch
        const indoors = nearPad(v, h.x, h.z);
        if (indoors && h.act === 'stretch') this.doAct(h, 'shake');
        else if (indoors && h.act === 'shake') {
          const [x, z] = this.nextSpot(v, h);
          const [px, pz] = this.toWorld(v, PORCH);
          h.then = { x, z, sleep: false };
          this.go(h, px, pz, 1, true);
        } else if (h.act === 'groom' && h.rand() < 0.4) this.doAct(h, 'shake');
        else if (h.act === 'dig' && h.rand() < 0.5) this.doAct(h, 'sniff');
        else if (h.rand() < 0.7) this.doAct(h);
        else {
          const [x, z] = this.nextSpot(v, h);
          if (!this.go(h, x, z, 1)) this.doAct(h);
        }
      }
      h.chirp -= dt;
      if (h.chirp <= 0) {
        h.chirp = 14 + h.rand() * 26;
        this.chirp(h, pd, 0.3);
      }
    }
    this.place(v, h, dt, was, bed, player, eye);
  }

  private travel(v: HabitatView, h: Hopper, dt: number, pd: number, bed: (typeof BEDS)[number]) {
    const p = h.path!;
    const bolting = p.speed > 1;
    const dur = h.body.duration(bolting ? 'bound' : 'hop');
    const total = p.n + p.pre;
    if (p.rest > 0) p.rest -= dt;
    else {
      const was = Math.floor(p.t / dur);
      p.t += dt * p.speed;
      const now = Math.floor(p.t / dur);
      if (now > was) {
        this.thud(h, pd);
        // now and then it stops a moment between leaps, as if listening
        if (!bolting && !h.home && now < total && h.rand() < 0.22) {
          p.t = now * dur;
          p.rest = 0.3 + h.rand() * 0.9;
        }
      }
    }
    const k = Math.floor(p.t / dur);
    h.body.scrub(k < total ? p.t - k * dur : 0);
    const moved = k - p.pre + (k < total ? ease(p.t / dur - k) : 0);
    const u = Math.min(1, Math.max(0, k < p.pre ? 0 : moved) / p.n);
    h.x = p.ax + (p.bx - p.ax) * u;
    h.z = p.az + (p.bz - p.az) * u;
    // it turns while it is off the ground
    const phase = p.t / dur - k;
    if (phase > 0.12 && phase < 0.84)
      h.yaw += clamp(angleTo(h.yaw, Math.atan2(p.bx - p.ax, p.bz - p.az)), dt * (bolting ? 12 : 7));
    if (k < total) return;
    h.path = null;
    if (h.legs.length) return this.leg(h, p.speed);
    const next = h.then;
    h.then = null;
    // porch to straw is a step or two, straight; porch to grass goes round what it must
    if (next) this.go(h, next.x, next.z, next.sleep ? 0.8 : 1, next.sleep);
    // no next leg: settle down (asleep on the straw when it came home)
    if (!h.path) {
      if (h.home) this.sleep(h, v, bed);
      else if (bolting) this.watch(h, 1.5 + h.rand() * 2.5);
      else this.doAct(h);
    }
  }

  private place(
    v: HabitatView,
    h: Hopper,
    dt: number,
    was: number,
    bed: (typeof BEDS)[number],
    player: THREE.Vector3,
    eye: THREE.Vector3,
  ) {
    const [bx, bz] = this.toWorld(v, bed.p);
    const onStraw = h.state !== 'hop' && Math.hypot(h.x - bx, h.z - bz) < 0.1;
    const gy = this.nav.floor(h.x, h.z);
    const pad = nearPad(v, h.x, h.z);
    h.y = onStraw ? Math.max(gy, v.y + bed.y) : pad ? Math.max(gy, v.y + 0.06) : gy;
    const tilt = pad ? [0, 0] : groundTilt((x, z) => this.nav.floor(x, z), h.x, h.z, h.yaw, 0.32, 0.18);
    const ease = Math.min(1, dt * 8);
    h.pitch += (tilt[0] - h.pitch) * ease;
    h.roll += (tilt[1] - h.roll) * ease;
    const root = h.body.root;
    root.position.set(h.x, h.y, h.z);
    root.rotation.set(h.pitch, h.yaw, h.roll);
    const dist = Math.hypot(eye.x - h.x, eye.z - h.z);
    root.visible = dist <= HIDE_BEYOND;
    if (!root.visible) return;
    h.body.update(dt);
    if (dist < 30 && dt > 0) this.layer(h, dt, angleTo(was, h.yaw) / dt, player, eye);
  }

  /** On top of the clips: head and ears that follow you, ears that flick and flop, and a trailing tail. */
  private layer(h: Hopper, dt: number, spin: number, player: THREE.Vector3, eye: THREE.Vector3) {
    const pd = Math.hypot(player.x - h.x, player.z - h.z);
    const busy = h.state === 'sleep' || h.state === 'hop';
    const free = !busy && (h.state === 'look' || h.act === 'sit' || h.act === 'sniff');
    const off = angleTo(h.yaw, Math.atan2(eye.x - h.x, eye.z - h.z));
    const watching = pd < LOOK_RANGE && Math.abs(off) < 2.2;
    const flat = Math.max(0.3, Math.hypot(eye.x - h.x, eye.z - h.z));
    const up = clamp(-Math.atan2(eye.y - (h.y + 0.3), flat), 0.55);
    h.gaze.yaw = approach(h.gaze.yaw, free && watching ? clamp(off, 1.3) : 0, dt * 4);
    h.gaze.pitch = approach(h.gaze.pitch, free && watching ? up : 0, dt * 2.5);
    h.body.aim('neck', h.yaw, h.gaze.yaw * 0.4, h.gaze.pitch * 0.35);
    h.body.aim('head', h.yaw, h.gaze.yaw * 0.6, h.gaze.pitch * 0.55);
    // an ear swivels your way while the head is busy elsewhere
    const listen = !busy && !free && watching ? clamp(off * 0.5, 0.7) : 0;
    for (const [k, side] of [-1, 1].entries()) {
      h.flick[k] -= dt;
      if (h.flick[k] <= 0 && h.state !== 'sleep') {
        h.flick[k] = 1.2 + h.rand() * 6;
        h.ears[k].v += (h.rand() < 0.5 ? -1 : 1) * (3 + h.rand() * 3);
      }
      const bend = h.ears[k].step(0, dt);
      h.body.aim(`ear${side}`, h.yaw, listen + clamp(-spin * 0.03, 0.3), bend);
      h.body.aim(`eartip${side}`, h.yaw, 0, h.tips[k].step(bend * 1.4, dt) - bend);
    }
    const swing = h.tail.step(clamp(-spin * 0.14, 0.6), dt);
    for (const name of ['tail1', 'tail2', 'tail3']) h.body.aim(name, h.yaw, swing * 0.5, 0);
  }

  private sleep(h: Hopper, v: HabitatView, bed: (typeof BEDS)[number]) {
    const [bx, bz] = this.toWorld(v, bed.p);
    h.x = bx;
    h.z = bz;
    h.yaw = bed.r + (v.rot * Math.PI) / 2;
    h.state = 'sleep';
    h.path = null;
    h.legs.length = 0;
    h.body.play('sleep', { fade: 1.1, at: h.rand() * h.body.duration('sleep') });
  }

  private chirp(h: Hopper, dist: number, chance: number) {
    if (dist < 14 && h.rand() < chance + 0.3)
      this.sounds.push({ id: 'hopper-chirp', pos: [h.x, h.y + 0.2, h.z], dist });
  }
  private thud(h: Hopper, dist: number) {
    if (dist < 9) this.sounds.push({ id: 'hopper-hop', pos: [h.x, h.y, h.z], dist });
  }

  /** The ones on the move, for the doors. */
  walkers(): Walker[] {
    const out: Walker[] = [];
    for (const L of this.live.values())
      for (const h of L.hoppers)
        out.push({ x: h.x, z: h.z, legs: h.path ? [[h.path.bx, h.path.bz], ...h.legs] : [] });
    return out;
  }

  /** Where each hopper is and what it is doing (for tests and the debug view). */
  positions(id: number): { x: number; z: number; state: string; clip: string; yaw: number }[] {
    return (this.live.get(id)?.hoppers ?? []).map((h) => ({
      x: h.x,
      z: h.z,
      yaw: h.yaw,
      state: h.state,
      clip: h.body.clip,
    }));
  }

  /** Make hopper `i` of Habitat `id` do something now (for tests and screenshots). */
  perform(id: number, i: number, what: Act, seconds?: number) {
    const h = this.live.get(id)?.hoppers[i];
    if (h) this.doAct(h, what, seconds);
  }
}

/** On the Habitat's packed-earth pad (it stands 6 cm proud of the ground). */
function nearPad(v: HabitatView, x: number, z: number) {
  return Math.hypot(x - v.x, z - v.z) < 1.25;
}
