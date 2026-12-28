import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { AnimalNav, Walker } from '../sim/petnav';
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
 * Dust hens round a Hen Coop (the level 2 Animal Habitat; sim/production.ts counts them and their eggs, and
 * art/tools/creature_hen.py makes the rigged hen and its clips). Each hen potters within COOP_RANGE of the coop,
 * walking with a head bob and turning before she sets off; she pecks, scratches the ground, preens, shakes her
 * feathers, stretches a wing and clucks, keeps loosely with the others, cocks her head to watch the player, runs off
 * (flapping if they are right on top of her), and at dusk walks up the ramp and in through the pop door; in the
 * morning she comes back down and stretches. Nothing here is saved: the hens are placed fresh from the coop's id each
 * load. They walk on the ground, no physics.
 */
export interface CoopView {
  id: number;
  x: number;
  y: number;
  z: number;
  /** quarter turns, as the machine is drawn (render/machines.ts) */
  rot: number;
  hens: number;
}
export interface HenSound {
  id: 'hen-cluck' | 'hen-flap';
  pos: [number, number, number];
  /** metres from the listener */
  dist: number;
}

const SCALE = 1.0;
/** Ground speeds, and the speeds the walk and run clips were animated at (so feet never slide). */
const WALK_SPEED = 0.26;
const WALK_CLIP = 0.2;
const RUN_SPEED = 1.7;
const RUN_CLIP = 1.2;
export const COOP_RANGE = 10;
const HIDE_BEYOND = 75;
const LOOK_RANGE = 5;
const SCARE_RANGE = 1.8;
/** Where things are on the coop model, in its own space (metres, +z = its front). */
const DOOR = new THREE.Vector2(-0.45, 0.42);
const RAMP_FOOT = new THREE.Vector2(-0.45, 1.5);
const FLOOR = 0.53;
const YARD = 1.3;

/** Things she does standing still. Loops run for a while; the rest play through once. */
type Act = 'idle' | 'peck' | 'scratch' | 'preen' | 'shake' | 'stretch' | 'cluck';
const ACTS: [Act, number][] = [
  ['peck', 36],
  ['idle', 22],
  ['scratch', 16],
  ['preen', 10],
  ['shake', 5],
  ['stretch', 4],
  ['cluck', 7],
];
const LOOPS: ReadonlySet<Act> = new Set(['idle', 'peck']);
/** Bones the live layer turns on top of the clips. */
const LAYERED = ['neck1', 'neck2', 'head', 'wattle', 'tail'];
type State = 'idle' | 'walk' | 'look' | 'in';

interface Leg {
  x: number;
  z: number;
}
interface Hen {
  i: number;
  body: Creature;
  state: State;
  x: number;
  z: number;
  y: number;
  yaw: number;
  wait: number;
  /** waypoints still to walk */
  path: Leg[];
  running: boolean;
  /** seconds before she looks for a way again, having found none */
  think: number;
  /** walking the ramp (its height comes from the ramp, not the ground) */
  ramp: boolean;
  /** heading in for the night (or already inside) */
  home: boolean;
  /** do this when the current walk ends (ruffled after a fright, a stretch in the morning) */
  after: Act | null;
  cluck: number;
  /** head tracking: where it points now, where it is snapping to, and seconds until the next quick turn */
  gaze: { yaw: number; pitch: number; toYaw: number; toPitch: number; next: number };
  tail: Spring;
  wattle: Spring;
  pitch: number;
  roll: number;
  rand: () => number;
}
interface Live {
  view: CoopView;
  hens: Hen[];
}

export class CoopFx {
  readonly group = new THREE.Group();
  private model: CreatureModel | null = null;
  private live = new Map<number, Live>();
  private sounds: HenSound[] = [];

  /** `nav` knows what is solid, so they go round it and into buildings only by the doorways */
  constructor(private nav: AnimalNav) {
    this.group.name = 'coop-hens';
  }

  /** A hen, for the loading warm-up (skinned shaders). */
  standIns(): THREE.Object3D[] {
    return this.model ? [cloneSkinned(this.model.template)] : [];
  }

  async load() {
    try {
      this.model = await loadCreature('creature_hen');
    } catch (e) {
      console.warn('hen model failed', e);
    }
  }

  /** Coop-local point -> world. */
  private toWorld(v: CoopView, p: THREE.Vector2): [number, number] {
    const a = (v.rot * Math.PI) / 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [v.x + p.x * c + p.y * s, v.z - p.x * s + p.y * c];
  }
  /** World -> coop-local. */
  private toLocal(v: CoopView, x: number, z: number): [number, number] {
    const a = (v.rot * Math.PI) / 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const dx = x - v.x;
    const dz = z - v.z;
    return [dx * c - dz * s, dx * s + dz * c];
  }

  private spawn(v: CoopView, i: number, fresh: boolean, night: boolean): Hen | null {
    if (!this.model) return null;
    const body = new Creature(this.model, SCALE, LAYERED);
    if (!body.has('idle') || !body.has('walk')) return null;
    const rand = rng(v.id * 6007 + i * 92821);
    const h: Hen = {
      i,
      body,
      state: 'idle',
      x: 0,
      z: 0,
      y: 0,
      yaw: rand() * Math.PI * 2,
      wait: 1 + rand() * 3,
      path: [],
      think: 0,
      running: false,
      ramp: false,
      home: false,
      after: null,
      cluck: 3 + rand() * 15,
      gaze: { yaw: 0, pitch: 0, toYaw: 0, toPitch: 0, next: 0 },
      tail: new Spring(90, 9),
      wattle: new Spring(140, 6),
      pitch: 0,
      roll: 0,
      rand,
    };
    // stagger the clips so the flock never moves in step
    body.play('idle', { at: rand() * body.duration('idle') });
    if (fresh || night) {
      // a new hen comes out of the pop door and down the ramp; at night they are all inside already
      [h.x, h.z] = this.toWorld(v, DOOR);
      h.yaw = (v.rot * Math.PI) / 2;
      if (night) {
        h.home = true;
        h.state = 'in';
      } else this.comeOut(v, h);
    } else {
      const a = rand() * Math.PI * 2;
      const d = YARD + 0.5 + rand() * (COOP_RANGE * 0.55);
      // never starting out shut in a building
      [h.x, h.z] = this.pick(v, v.x + Math.cos(a) * d, v.z + Math.sin(a) * d, rand, true);
    }
    this.group.add(body.root);
    return h;
  }

  /** Nearest open spot to (x, z) inside the range, off the coop itself: falls back to the foot of the ramp. */
  private pick(v: CoopView, x: number, z: number, rand: () => number, outdoors = false): [number, number] {
    for (let t = 0; t < 8; t++) {
      const dx = x - v.x;
      const dz = z - v.z;
      const d = Math.hypot(dx, dz);
      if (d > COOP_RANGE - 0.5) {
        x = v.x + (dx / d) * (COOP_RANGE - 0.5 - rand() * 2);
        z = v.z + (dz / d) * (COOP_RANGE - 0.5 - rand() * 2);
      }
      if (this.open(v, x, z) && !(outdoors && this.nav.indoors(x, z))) return [x, z];
      x += (rand() - 0.5) * 3;
      z += (rand() - 0.5) * 3;
    }
    return this.toWorld(v, RAMP_FOOT);
  }
  private open(v: CoopView, x: number, z: number): boolean {
    const [lx, lz] = this.toLocal(v, x, z);
    // the coop body, its legs and the feeder stand inside about 1.2 m of the middle; the ramp runs out to the front
    const onCoop = Math.abs(lx) < 1.25 && lz > -0.7 && lz < 0.95;
    return !onCoop && this.nav.open(x, z);
  }

  /** Where to potter next: a little way on, drifting back towards the others if she has strayed from them. */
  private nextSpot(v: CoopView, h: Hen, flock: readonly Hen[]): [number, number] {
    const out = flock.filter((o) => o !== h && o.state !== 'in');
    let cx = 0;
    let cz = 0;
    for (const o of out) {
      cx += o.x / out.length;
      cz += o.z / out.length;
    }
    const strayed = out.length > 0 && Math.hypot(h.x - cx, h.z - cz) > 3.5 && h.rand() < 0.7;
    const toward = Math.atan2(cz - h.z, cx - h.x);
    for (let t = 0; t < 10; t++) {
      const a = strayed ? toward + (h.rand() - 0.5) * 1.2 : h.rand() * Math.PI * 2;
      const d = 0.3 + h.rand() * (strayed ? 2.6 : 1.5);
      const x = h.x + Math.cos(a) * d;
      const z = h.z + Math.sin(a) * d;
      if (Math.hypot(x - v.x, z - v.z) > COOP_RANGE - 0.5) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 0.55)) continue;
      if (this.open(v, x, z)) return [x, z];
    }
    // somewhere awkward: back towards the coop's yard
    return this.pick(v, ...this.toWorld(v, RAMP_FOOT), h.rand);
  }

  private walk(h: Hen, legs: Leg[], running = false, flapping = false) {
    h.path = legs;
    h.running = running;
    h.state = 'walk';
    if (running) h.body.play(flapping ? 'flap' : 'run', { fade: 0.12, rate: RUN_SPEED / RUN_CLIP });
    else h.body.play('walk', { fade: 0.2, rate: WALK_SPEED / WALK_CLIP });
  }

  /** The legs to (x, z) round whatever is in the way, or null when there is none. */
  private route(x0: number, z0: number, x: number, z: number): Leg[] | null {
    return this.nav.path(x0, z0, x, z)?.map(([px, pz]) => ({ x: px, z: pz })) ?? null;
  }
  /** Walk to (x, z); false (and she thinks a moment) when there is no way there. */
  private walkTo(h: Hen, x: number, z: number, running = false, flapping = false): boolean {
    const legs = this.route(h.x, h.z, x, z);
    if (!legs) {
      h.think = 1.5;
      return false;
    }
    this.walk(h, legs, running, flapping);
    return true;
  }

  /** Stand and do something: peck at the ground, scratch, preen, shake, stretch, cluck or just look about. */
  private act(h: Hen, what: Act = pickWeighted(ACTS, h.rand())) {
    h.state = 'idle';
    if (LOOPS.has(what)) {
      h.body.play(what, { fade: 0.3 });
      h.wait = what === 'peck' ? 2 + h.rand() * 5 : 1.5 + h.rand() * 4;
    } else {
      h.body.play(what, { fade: 0.2, once: true });
      h.wait = h.body.duration(what);
    }
  }

  private comeOut(v: CoopView, h: Hen) {
    const [fx, fz] = this.toWorld(v, RAMP_FOOT);
    h.ramp = true;
    h.home = false;
    h.after = h.rand() < 0.5 ? 'stretch' : 'shake';
    const [nx, nz] = this.nextSpot(v, { ...h, x: fx, z: fz }, []);
    this.walk(h, [{ x: fx, z: fz }, ...(this.route(fx, fz, nx, nz) ?? [])]);
  }

  update(
    views: readonly CoopView[],
    dt: number,
    night: boolean,
    player: THREE.Vector3,
    playerSpeed: number,
    eye: THREE.Vector3,
  ): HenSound[] {
    this.sounds.length = 0;
    const seen = new Set<number>();
    for (const v of views) {
      seen.add(v.id);
      let L = this.live.get(v.id);
      if (!L) {
        L = { view: v, hens: [] };
        this.live.set(v.id, L);
        for (let i = 0; i < v.hens; i++) {
          const h = this.spawn(v, i, false, night);
          if (h) L.hens.push(h);
        }
      }
      L.view = v;
      while (L.hens.length < v.hens && this.model) {
        const h = this.spawn(v, L.hens.length, true, night);
        if (!h) break;
        L.hens.push(h);
      }
      for (const h of L.hens) this.step(v, h, L.hens, dt, night, player, playerSpeed, eye);
    }
    for (const [id, L] of this.live) {
      if (seen.has(id)) continue;
      for (const h of L.hens) {
        h.body.dispose();
        this.group.remove(h.body.root);
      }
      this.live.delete(id);
    }
    return this.sounds;
  }

  private step(
    v: CoopView,
    h: Hen,
    flock: readonly Hen[],
    dt: number,
    night: boolean,
    player: THREE.Vector3,
    playerSpeed: number,
    eye: THREE.Vector3,
  ) {
    const pd = Math.hypot(player.x - h.x, player.z - h.z);
    const was = h.yaw;
    h.think = Math.max(0, h.think - dt);
    // ---- decide
    if (night && !h.home && h.rand() < dt * 0.2) {
      // dusk: to the foot of the ramp (round the coop from behind it), up it and in through the pop door
      const foot = this.leg(this.toWorld(v, RAMP_FOOT));
      const way = this.route(h.x, h.z, foot.x, foot.z);
      if (way) {
        h.home = true;
        this.walk(h, [...way, this.leg(this.toWorld(v, DOOR))]);
      }
    } else if (!night && h.state === 'in' && h.rand() < dt * 0.15) {
      // morning: out of the door and down
      h.body.root.visible = true;
      this.comeOut(v, h);
    } else if (!h.home && !h.ramp) {
      const scared = pd < SCARE_RANGE || (pd < 4 && playerSpeed > 4.5);
      if (scared && h.think <= 0 && !(h.state === 'walk' && h.running)) {
        // a dash away from the player, wings going if they are right on top of her
        const ax = (h.x - player.x) / Math.max(0.1, pd);
        const az = (h.z - player.z) / Math.max(0.1, pd);
        const d = 3.5 + h.rand() * 3;
        const [x, z] = this.pick(
          v,
          h.x + ax * d + (h.rand() - 0.5) * 2,
          h.z + az * d + (h.rand() - 0.5) * 2,
          h.rand,
        );
        const flapping = pd < SCARE_RANGE && (playerSpeed > 2 || h.rand() < 0.5);
        h.after = h.rand() < 0.5 ? 'shake' : 'cluck';
        this.walkTo(h, x, z, true, flapping);
        if (flapping && pd < 14) this.sounds.push({ id: 'hen-flap', pos: [h.x, h.y + 0.3, h.z], dist: pd });
        this.sound(h, pd, 0.7);
      } else if (
        (h.state === 'idle' || h.state === 'walk') &&
        !h.running &&
        pd < LOOK_RANGE &&
        h.rand() < dt * 0.6
      ) {
        h.state = 'look';
        h.path = [];
        h.body.play('look', { fade: 0.35 });
        h.wait = 2 + h.rand() * 3;
        this.sound(h, pd, 0.3);
      }
    }
    // ---- act
    if (h.state === 'walk') this.travel(v, h, dt);
    else if (h.state === 'look') {
      // turn her body only when the player is too far round for her neck
      const want = Math.atan2(player.x - h.x, player.z - h.z);
      if (Math.abs(angleTo(h.yaw, want)) > 1.5) h.yaw += clamp(angleTo(h.yaw, want), dt * 2);
      h.wait -= dt;
      if (h.wait <= 0 || pd > LOOK_RANGE + 1) this.act(h);
    } else if (h.state === 'idle') {
      h.wait -= dt;
      if (h.wait <= 0) {
        if (h.rand() < 0.65) this.act(h);
        else if (!this.walkTo(h, ...this.nextSpot(v, h, flock))) this.act(h);
      }
    }
    if (h.state !== 'in') {
      this.spread(v, h, flock, dt);
      h.cluck -= dt;
      if (h.cluck <= 0) {
        h.cluck = 10 + h.rand() * 22;
        // she throws her head up to cluck when she is just standing about
        if (h.state === 'idle' && h.rand() < 0.6) this.act(h, 'cluck');
        this.sound(h, pd, 0.5);
      }
    }
    this.place(v, h, dt, was, player, eye);
  }

  /** Walk the path: turn towards the next point first, then go where she is facing, so turns curve naturally. */
  private travel(v: CoopView, h: Hen, dt: number) {
    const leg = h.path[0];
    if (!leg) return this.arrive(v, h);
    const dx = leg.x - h.x;
    const dz = leg.z - h.z;
    const d = Math.hypot(dx, dz);
    const speed = h.running ? RUN_SPEED : WALK_SPEED;
    const diff = d > 0.01 ? angleTo(h.yaw, Math.atan2(dx, dz)) : 0;
    h.yaw += clamp(diff, dt * (h.running ? 10 : 3.5));
    // too far round: she shuffles round on the spot first
    if (Math.abs(diff) > (h.running ? 1.6 : 0.8) && d > 0.15) return;
    const s = speed * dt;
    if (d <= s + 0.03) {
      h.x = leg.x;
      h.z = leg.z;
      h.path.shift();
      // on the ramp only between its foot and the door
      if (h.home && h.path.length === 1) h.ramp = true;
      else if (!h.home && h.ramp) h.ramp = false;
      if (!h.path.length) this.arrive(v, h);
    } else if (
      h.ramp ||
      h.home ||
      d < 0.5 ||
      this.nav.solid(h.x + Math.sin(h.yaw) * 0.3, h.z + Math.cos(h.yaw) * 0.3)
    ) {
      // (straight along the leg when her curve would take her into something)
      h.x += (dx / d) * s;
      h.z += (dz / d) * s;
    } else {
      h.x += Math.sin(h.yaw) * s;
      h.z += Math.cos(h.yaw) * s;
    }
  }

  /** Hens don't stand inside each other: ease apart. */
  private spread(v: CoopView, h: Hen, flock: readonly Hen[], dt: number) {
    if (h.ramp || h.home) return;
    for (const o of flock) {
      if (o === h || o.state === 'in' || o.ramp) continue;
      const dx = h.x - o.x;
      const dz = h.z - o.z;
      const d = Math.hypot(dx, dz);
      if (d >= 0.34) continue;
      const push = Math.min(0.34 - d, dt * 0.25);
      const ux = d > 0.001 ? dx / d : Math.cos(h.i * 2.4);
      const uz = d > 0.001 ? dz / d : Math.sin(h.i * 2.4);
      if (this.open(v, h.x + ux * push, h.z + uz * push)) {
        h.x += ux * push;
        h.z += uz * push;
      }
    }
  }

  private place(v: CoopView, h: Hen, dt: number, was: number, player: THREE.Vector3, eye: THREE.Vector3) {
    const gy = this.nav.floor(h.x, h.z);
    const [lx, lz] = this.toLocal(v, h.x, h.z);
    let tilt: [number, number] = [0, 0];
    if (h.ramp && Math.abs(lx - DOOR.x) < 0.3) {
      const run = RAMP_FOOT.y - DOOR.y;
      const u = Math.min(1, Math.max(0, (RAMP_FOOT.y - lz) / run));
      h.y = Math.max(gy, v.y + 0.04 + (FLOOR - 0.04) * u);
      // lean into the climb (or back on the way down)
      const up = Math.atan2(FLOOR, run) * 0.8;
      if (u > 0 && u < 1) tilt = [h.home ? -up : up, 0];
    } else if (Math.hypot(h.x - v.x, h.z - v.z) < YARD) h.y = Math.max(gy, v.y + 0.04);
    else {
      h.y = gy;
      tilt = groundTilt((x, z) => this.nav.floor(x, z), h.x, h.z, h.yaw, 0.3, 0.2);
    }
    const k = Math.min(1, dt * 8);
    h.pitch += (tilt[0] - h.pitch) * k;
    h.roll += (tilt[1] - h.roll) * k;
    const root = h.body.root;
    root.position.set(h.x, h.y, h.z);
    root.rotation.set(h.pitch, h.yaw, h.roll);
    const dist = Math.hypot(eye.x - h.x, eye.z - h.z);
    root.visible = dist <= HIDE_BEYOND && h.state !== 'in';
    if (!root.visible) return;
    h.body.update(dt);
    if (dist < 30 && dt > 0) this.layer(h, dt, angleTo(was, h.yaw) / dt, player, eye);
  }

  /** On top of the clips: the quick, held head turns of a watching hen, a swinging wattle and a trailing tail. */
  private layer(h: Hen, dt: number, spin: number, player: THREE.Vector3, eye: THREE.Vector3) {
    const g = h.gaze;
    g.next -= dt;
    const pd = Math.hypot(player.x - h.x, player.z - h.z);
    const watching = h.state === 'look' || (pd < 3.5 && h.state === 'walk' && !h.running);
    if (g.next <= 0) {
      g.next = 0.35 + h.rand() * 0.9;
      const off = angleTo(h.yaw, Math.atan2(eye.x - h.x, eye.z - h.z));
      if (watching && Math.abs(off) < 2.2) {
        // she looks with one eye then the other, so never quite straight on
        g.toYaw = clamp(off + (h.rand() < 0.5 ? -0.55 : 0.55), 1.7);
        g.toPitch = clamp(
          -Math.atan2(eye.y - (h.y + 0.42), Math.max(0.3, Math.hypot(eye.x - h.x, eye.z - h.z))),
          0.5,
        );
      } else {
        g.toYaw = h.state === 'walk' ? clamp(spin * 0.2, 0.6) : (h.rand() - 0.5) * 0.3;
        g.toPitch = 0;
      }
    }
    // busy clips (head in the feathers, beak on the ground) keep their own heads
    const free = h.state === 'look' || h.state === 'walk' || h.body.clip === 'idle';
    g.yaw = approach(g.yaw, free ? g.toYaw : 0, dt * 9);
    g.pitch = approach(g.pitch, free ? g.toPitch : 0, dt * 5);
    h.body.aim('neck1', h.yaw, g.yaw * 0.2, g.pitch * 0.2);
    h.body.aim('neck2', h.yaw, g.yaw * 0.3, g.pitch * 0.2);
    h.body.aim('head', h.yaw, g.yaw * 0.5, g.pitch * 0.6);
    h.body.aim('tail', h.yaw, h.tail.step(clamp(-spin * 0.12, 0.5), dt), 0);
    h.body.aim(
      'wattle',
      h.yaw,
      0,
      h.wattle.step(h.state === 'walk' && h.running ? 0.6 : 0, dt) - g.pitch * 0.5,
    );
  }

  private leg([x, z]: [number, number]): Leg {
    return { x, z };
  }

  /** Reached the end of a walk: in for the night, off the ramp, or back to pottering about. */
  private arrive(v: CoopView, h: Hen) {
    h.path = [];
    h.running = false;
    if (h.home) {
      h.state = 'in';
      h.ramp = false;
      h.body.play('roost', { fade: 0.1 });
      return;
    }
    const [lx, lz] = this.toLocal(v, h.x, h.z);
    // stepped off the foot of the ramp
    if (h.ramp && (lz > RAMP_FOOT.y - 0.05 || Math.abs(lx - DOOR.x) > 0.3)) h.ramp = false;
    if (h.ramp) return;
    const after = h.after;
    h.after = null;
    this.act(h, after ?? undefined);
  }

  private sound(h: Hen, dist: number, chance: number) {
    if (dist < 14 && h.rand() < chance + 0.2)
      this.sounds.push({ id: 'hen-cluck', pos: [h.x, h.y + 0.35, h.z], dist });
  }

  /** The ones on the move, for the doors. */
  walkers(): Walker[] {
    const out: Walker[] = [];
    for (const L of this.live.values())
      for (const h of L.hens) {
        if (h.state === 'in') continue;
        const legs = h.state === 'walk' ? h.path.map((l): [number, number] => [l.x, l.z]) : [];
        out.push({ x: h.x, z: h.z, legs });
      }
    return out;
  }

  /** Where each hen is and what she is doing (for tests and the debug view). */
  positions(
    id: number,
  ): { x: number; z: number; y: number; state: string; clip: string; visible: boolean; yaw: number }[] {
    return (this.live.get(id)?.hens ?? []).map((h) => ({
      x: h.x,
      z: h.z,
      y: h.y,
      yaw: h.yaw,
      state: h.state,
      clip: h.body.clip,
      visible: h.body.root.visible,
    }));
  }

  /** Make hen `i` of coop `id` do something now (for tests and screenshots). */
  perform(id: number, i: number, what: Act, seconds?: number) {
    const h = this.live.get(id)?.hens[i];
    if (!h) return;
    h.path = [];
    h.running = false;
    this.act(h, what);
    if (seconds) h.wait = seconds;
  }
}
