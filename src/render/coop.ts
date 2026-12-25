import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

/**
 * Dust hens round a Hen Coop (the level 2 Animal Habitat; sim/production.ts counts them and their eggs, and
 * art/tools/creature_hen.py makes the rigged hen with its idle, peck, walk, flap and roost clips). Each hen pecks and
 * potters about within COOP_RANGE of the coop, stops to eye the player when they come close, runs off flapping if
 * they rush her, and at dusk walks up the ramp and in through the pop door; in the morning she comes back down.
 * Nothing here is saved: the hens are placed fresh from the coop's id each load. They walk on the ground, no physics.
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

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const SCALE = 1.0;
/** Metres covered by one walk cycle at its normal speed (0.63 s). */
const WALK_SPEED = (0.16 * SCALE) / 0.63;
const RUN_SPEED = 2.1;
export const COOP_RANGE = 10;
const HIDE_BEYOND = 75;
const LOOK_RANGE = 5;
const SCARE_RANGE = 1.8;
/** Where things are on the coop model, in its own space (metres, +z = its front). */
const DOOR = new THREE.Vector2(-0.45, 0.42);
const RAMP_FOOT = new THREE.Vector2(-0.45, 1.5);
const FLOOR = 0.53;
const YARD = 1.3;

type Clip = 'idle' | 'peck' | 'walk' | 'flap' | 'roost';
type State = 'idle' | 'walk' | 'look' | 'in';

interface Leg {
  x: number;
  z: number;
}
interface Hen {
  i: number;
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  acts: Record<Clip, THREE.AnimationAction>;
  clip: Clip;
  state: State;
  x: number;
  z: number;
  y: number;
  yaw: number;
  wait: number;
  /** waypoints still to walk, and how fast */
  path: Leg[];
  speed: number;
  /** walking the ramp (its height comes from the ramp, not the ground) */
  ramp: boolean;
  /** heading in for the night (or already inside) */
  home: boolean;
  cluck: number;
  rand: () => number;
}
interface Live {
  view: CoopView;
  hens: Hen[];
}

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class CoopFx {
  readonly group = new THREE.Group();
  private template: THREE.Object3D | null = null;
  private clips: THREE.AnimationClip[] = [];
  private live = new Map<number, Live>();
  private sounds: HenSound[] = [];

  constructor(
    private ground: (x: number, z: number) => number,
    /** water, buildings or machines in the way */
    private blocked: (x: number, y: number, z: number) => boolean,
  ) {
    this.group.name = 'coop-hens';
  }

  async load() {
    try {
      const g = await loader.loadAsync(`${import.meta.env.BASE_URL}models/machines/creature_hen.glb`);
      g.scene.traverse((o) => {
        const m = o as THREE.SkinnedMesh;
        if (m.isMesh) {
          m.castShadow = true;
          m.receiveShadow = true;
          m.frustumCulled = false;
        }
      });
      this.template = g.scene;
      this.clips = g.animations;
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
    if (!this.template) return null;
    const root = cloneSkinned(this.template);
    root.scale.setScalar(SCALE);
    const mixer = new THREE.AnimationMixer(root);
    const acts = {} as Record<Clip, THREE.AnimationAction>;
    for (const name of ['idle', 'peck', 'walk', 'flap', 'roost'] as Clip[]) {
      const clip = this.clips.find((c) => c.name === name);
      if (clip) acts[name] = mixer.clipAction(clip);
    }
    if (!acts.idle || !acts.walk) return null;
    const rand = rng(v.id * 6007 + i * 92821);
    const h: Hen = {
      i,
      root,
      mixer,
      acts,
      clip: 'idle',
      state: 'idle',
      x: 0,
      z: 0,
      y: 0,
      yaw: rand() * Math.PI * 2,
      wait: 1 + rand() * 3,
      path: [],
      speed: WALK_SPEED,
      ramp: false,
      home: false,
      cluck: 3 + rand() * 15,
      rand,
    };
    acts.idle.play();
    acts.idle.time = rand() * acts.idle.getClip().duration;
    if (fresh || night) {
      // a new hen comes out of the pop door and down the ramp; at night they are all inside already
      [h.x, h.z] = this.toWorld(v, DOOR);
      if (night) {
        h.home = true;
        h.state = 'in';
      } else this.comeOut(v, h);
    } else {
      const a = rand() * Math.PI * 2;
      const d = YARD + 0.5 + rand() * (COOP_RANGE * 0.55);
      [h.x, h.z] = this.pick(v, v.x + Math.cos(a) * d, v.z + Math.sin(a) * d, rand);
    }
    this.group.add(root);
    return h;
  }

  /** Nearest open spot to (x, z) inside the range, off the coop itself: falls back to the foot of the ramp. */
  private pick(v: CoopView, x: number, z: number, rand: () => number): [number, number] {
    for (let t = 0; t < 8; t++) {
      const dx = x - v.x;
      const dz = z - v.z;
      const d = Math.hypot(dx, dz);
      if (d > COOP_RANGE - 0.5) {
        x = v.x + (dx / d) * (COOP_RANGE - 0.5 - rand() * 2);
        z = v.z + (dz / d) * (COOP_RANGE - 0.5 - rand() * 2);
      }
      if (this.open(v, x, z)) return [x, z];
      x += (rand() - 0.5) * 3;
      z += (rand() - 0.5) * 3;
    }
    return this.toWorld(v, RAMP_FOOT);
  }
  private open(v: CoopView, x: number, z: number): boolean {
    const [lx, lz] = this.toLocal(v, x, z);
    // the coop body, its legs and the feeder stand inside about 1.2 m of the middle; the ramp runs out to the front
    const onCoop = Math.abs(lx) < 1.25 && lz > -0.7 && lz < 0.95;
    return !onCoop && !this.blocked(x, this.ground(x, z), z);
  }

  private nextSpot(v: CoopView, h: Hen): [number, number] {
    for (let t = 0; t < 10; t++) {
      const a = h.rand() * Math.PI * 2;
      const d = 0.8 + h.rand() * 3.5;
      const x = h.x + Math.cos(a) * d;
      const z = h.z + Math.sin(a) * d;
      if (Math.hypot(x - v.x, z - v.z) > COOP_RANGE - 0.5) continue;
      if (this.open(v, x, z)) return [x, z];
    }
    // somewhere awkward: back towards the coop's yard
    return this.pick(v, ...this.toWorld(v, RAMP_FOOT), h.rand);
  }

  private play(h: Hen, clip: Clip, fade = 0.25) {
    if (h.clip === clip) return;
    const next = h.acts[clip] ?? h.acts.idle;
    const prev = h.acts[h.clip];
    next.reset();
    next.setEffectiveWeight(1);
    next.play();
    if (prev) prev.crossFadeTo(next, fade, false);
    h.clip = clip;
  }

  private walk(h: Hen, legs: Leg[], speed = WALK_SPEED) {
    h.path = legs;
    h.speed = speed;
    h.state = 'walk';
    this.play(h, speed > WALK_SPEED * 1.5 ? 'flap' : 'walk', 0.15);
    // the walk clip keeps step with the ground she covers
    h.acts.walk.timeScale = speed > WALK_SPEED * 1.5 ? 1 : speed / WALK_SPEED;
  }
  private idle(h: Hen) {
    h.state = 'idle';
    const peck = h.rand() < 0.6;
    this.play(h, peck ? 'peck' : 'idle');
    h.wait = peck ? 2.4 + h.rand() * 5 : 2 + h.rand() * 4;
  }
  private comeOut(v: CoopView, h: Hen) {
    const [fx, fz] = this.toWorld(v, RAMP_FOOT);
    h.ramp = true;
    h.home = false;
    h.state = 'walk';
    const [nx, nz] = this.nextSpot(v, { ...h, x: fx, z: fz });
    this.walk(h, [
      { x: fx, z: fz },
      { x: nx, z: nz },
    ]);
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
      while (L.hens.length < v.hens && this.template) {
        const h = this.spawn(v, L.hens.length, true, night);
        if (!h) break;
        L.hens.push(h);
      }
      for (const h of L.hens) this.step(v, h, dt, night, player, playerSpeed, eye);
    }
    for (const [id, L] of this.live) {
      if (seen.has(id)) continue;
      for (const h of L.hens) {
        h.mixer.stopAllAction();
        this.group.remove(h.root);
      }
      this.live.delete(id);
    }
    return this.sounds;
  }

  private step(
    v: CoopView,
    h: Hen,
    dt: number,
    night: boolean,
    player: THREE.Vector3,
    playerSpeed: number,
    eye: THREE.Vector3,
  ) {
    const pd = Math.hypot(player.x - h.x, player.z - h.z);
    // ---- decide
    if (night && !h.home && h.rand() < dt * 0.2) {
      // dusk: to the foot of the ramp, up it and in through the pop door
      h.home = true;
      const legs: Leg[] = [];
      // from behind or beside the coop, round its side first
      const [lx, lz] = this.toLocal(v, h.x, h.z);
      if (lz < 1.1) {
        const side = lx < 0 ? -1.75 : 1.75;
        legs.push(this.leg(this.toWorld(v, new THREE.Vector2(side, Math.max(-1.2, lz)))));
        legs.push(this.leg(this.toWorld(v, new THREE.Vector2(side, RAMP_FOOT.y))));
      }
      legs.push(this.leg(this.toWorld(v, RAMP_FOOT)), this.leg(this.toWorld(v, DOOR)));
      this.walk(h, legs);
    } else if (!night && h.state === 'in' && h.rand() < dt * 0.15) {
      // morning: out of the door and down
      h.root.visible = true;
      this.comeOut(v, h);
    } else if (!h.home && !h.ramp) {
      const scared = pd < SCARE_RANGE || (pd < 4 && playerSpeed > 4.5);
      if (scared && !(h.state === 'walk' && h.speed > WALK_SPEED * 1.5)) {
        // a flapping run away from the player
        const ax = (h.x - player.x) / Math.max(0.1, pd);
        const az = (h.z - player.z) / Math.max(0.1, pd);
        const d = 3.5 + h.rand() * 3;
        const [x, z] = this.pick(
          v,
          h.x + ax * d + (h.rand() - 0.5) * 2,
          h.z + az * d + (h.rand() - 0.5) * 2,
          h.rand,
        );
        this.walk(h, [{ x, z }], RUN_SPEED);
        if (pd < 14) this.sounds.push({ id: 'hen-flap', pos: [h.x, h.y + 0.3, h.z], dist: pd });
        this.cluck(h, pd, 0.7);
      } else if ((h.state === 'idle' || h.state === 'walk') && pd < LOOK_RANGE && h.rand() < dt * 0.8) {
        h.state = 'look';
        h.path = [];
        this.play(h, 'idle', 0.3);
        h.wait = 2 + h.rand() * 3;
        this.cluck(h, pd, 0.4);
      }
    }
    // ---- act
    if (h.state === 'walk') {
      const leg = h.path[0];
      if (!leg) this.arrive(v, h);
      else {
        const dx = leg.x - h.x;
        const dz = leg.z - h.z;
        const d = Math.hypot(dx, dz);
        const s = h.speed * dt;
        if (d <= s) {
          h.x = leg.x;
          h.z = leg.z;
          h.path.shift();
          // on the ramp only between its foot and the door
          if (h.home && h.path.length === 1) h.ramp = true;
          else if (!h.home && h.ramp && h.path.length === 1) h.ramp = false;
          if (!h.path.length) this.arrive(v, h);
        } else {
          h.x += (dx / d) * s;
          h.z += (dz / d) * s;
        }
        if (d > 0.01) h.yaw = turn(h.yaw, Math.atan2(dx, dz), dt * 8);
      }
    } else if (h.state === 'look') {
      h.yaw = turn(h.yaw, Math.atan2(player.x - h.x, player.z - h.z), dt * 4);
      h.wait -= dt;
      if (h.wait <= 0) this.idle(h);
    } else if (h.state === 'idle') {
      h.wait -= dt;
      if (h.wait <= 0) {
        if (h.rand() < 0.35) this.idle(h);
        else this.walk(h, [this.leg(this.nextSpot(v, h))]);
      }
    }
    if (h.state !== 'in') {
      h.cluck -= dt;
      if (h.cluck <= 0) {
        h.cluck = 10 + h.rand() * 22;
        this.cluck(h, pd, 0.5);
      }
    }
    // ---- place
    const gy = this.ground(h.x, h.z);
    const [lx, lz] = this.toLocal(v, h.x, h.z);
    if (h.ramp && Math.abs(lx - DOOR.x) < 0.3) {
      const u = Math.min(1, Math.max(0, (RAMP_FOOT.y - lz) / (RAMP_FOOT.y - DOOR.y)));
      h.y = Math.max(gy, v.y + 0.04 + (FLOOR - 0.04) * u);
    } else h.y = Math.hypot(h.x - v.x, h.z - v.z) < YARD ? Math.max(gy, v.y + 0.04) : gy;
    h.root.position.set(h.x, h.y, h.z);
    h.root.rotation.y = h.yaw;
    const far = Math.hypot(eye.x - h.x, eye.z - h.z) > HIDE_BEYOND;
    h.root.visible = !far && h.state !== 'in';
    if (h.root.visible) h.mixer.update(dt);
  }

  private leg([x, z]: [number, number]): Leg {
    return { x, z };
  }

  /** Reached the end of a walk: in for the night, off the ramp, or back to pottering about. */
  private arrive(v: CoopView, h: Hen) {
    h.path = [];
    if (h.home) {
      h.state = 'in';
      h.ramp = false;
      this.play(h, 'roost', 0.1);
      return;
    }
    const [lx, lz] = this.toLocal(v, h.x, h.z);
    // stepped off the foot of the ramp
    if (h.ramp && (lz > RAMP_FOOT.y - 0.05 || Math.abs(lx - DOOR.x) > 0.3)) h.ramp = false;
    if (h.ramp) return;
    this.idle(h);
  }

  private cluck(h: Hen, dist: number, chance: number) {
    if (dist < 14 && h.rand() < chance + 0.2)
      this.sounds.push({ id: 'hen-cluck', pos: [h.x, h.y + 0.35, h.z], dist });
  }

  /** Where each hen is (for tests and the debug view). */
  positions(id: number): { x: number; z: number; y: number; state: string; visible: boolean }[] {
    return (this.live.get(id)?.hens ?? []).map((h) => ({
      x: h.x,
      z: h.z,
      y: h.y,
      state: h.state,
      visible: h.root.visible,
    }));
  }
}

function turn(a: number, b: number, k: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * Math.min(1, k);
}
