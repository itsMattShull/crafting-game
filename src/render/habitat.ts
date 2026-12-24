import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { HABITAT_RADIUS } from '../sim/production';

/**
 * Dune hoppers round an Animal Habitat (sim/production.ts counts them; art/tools/creature_hopper.py makes the rigged
 * model with its sit, graze, look, hop and sleep clips). Each hopper lives inside the Habitat's radius: it grazes,
 * sits, hops to the next patch (mostly onto Grass Spreader cover), turns to watch the player when they come close,
 * scatters if they rush at it, and at night hops home and curls up on the Habitat's straw. Nothing here is saved:
 * the hoppers are placed fresh from the Habitat's id each load. They move along the ground with no physics.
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

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
/** The model is a little jerboa-sized animal; drawn a bit bigger so it reads at a distance. */
const SCALE = 1.25;
/** Metres covered by one bound of the hop clip at its normal speed (0.53 s). */
const STRIDE = 0.4 * SCALE;
const FLEE_SPEED = 1.8;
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

type Clip = 'sit' | 'graze' | 'look' | 'hop' | 'sleep';
type State = 'idle' | 'hop' | 'look' | 'sleep';

interface Hopper {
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
  /** seconds left in the current idle / look / sleep */
  wait: number;
  /** current hop path: from, to, number of bounds, bounds done, speed multiplier */
  path: { ax: number; az: number; bx: number; bz: number; n: number; speed: number; t: number } | null;
  /** where to go after this path (a chain: porch then bed, porch then out) */
  then: { x: number; z: number; sleep: boolean } | null;
  home: boolean;
  /** seconds until it next might chirp */
  chirp: number;
  rand: () => number;
}
interface Live {
  view: HabitatView;
  hoppers: Hopper[];
}

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const ease = (t: number) => {
  const u = Math.min(1, Math.max(0, (t - 0.1) / 0.75));
  return u * u * (3 - 2 * u);
};

export class HabitatFx {
  readonly group = new THREE.Group();
  private template: THREE.Object3D | null = null;
  private clips: THREE.AnimationClip[] = [];
  private live = new Map<number, Live>();
  private sounds: HopperSound[] = [];

  constructor(
    private ground: (x: number, z: number) => number,
    /** water, buildings or machines in the way */
    private blocked: (x: number, y: number, z: number) => boolean,
  ) {
    this.group.name = 'habitat-hoppers';
  }

  async load() {
    try {
      const g = await loader.loadAsync(`${import.meta.env.BASE_URL}models/machines/creature_hopper.glb`);
      g.scene.traverse((o) => {
        const m = o as THREE.SkinnedMesh;
        if (m.isMesh) {
          m.castShadow = true;
          m.receiveShadow = true;
          // the hop lifts it off its rest bounds
          m.frustumCulled = false;
        }
      });
      this.template = g.scene;
      this.clips = g.animations;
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
    if (!this.template) return null;
    const root = cloneSkinned(this.template);
    root.scale.setScalar(SCALE);
    const mixer = new THREE.AnimationMixer(root);
    const acts = {} as Record<Clip, THREE.AnimationAction>;
    for (const name of ['sit', 'graze', 'look', 'hop', 'sleep'] as Clip[]) {
      const clip = this.clips.find((c) => c.name === name);
      if (clip) acts[name] = mixer.clipAction(clip);
    }
    if (!acts.sit || !acts.hop) return null;
    const rand = rng(v.id * 7919 + i * 104729);
    // a hopper that is new right now comes out of the burrow; one already living here is somewhere in its range
    let x: number, z: number;
    if (fresh) [x, z] = this.toWorld(v, TUNNEL);
    else {
      const a = rand() * Math.PI * 2;
      const d = 3 + rand() * (HABITAT_RADIUS * 0.6);
      [x, z] = this.pick(v, v.x + Math.cos(a) * d, v.z + Math.sin(a) * d, rand);
    }
    const h: Hopper = {
      i,
      root,
      mixer,
      acts,
      clip: 'sit',
      state: 'idle',
      x,
      z,
      y: this.ground(x, z),
      yaw: rand() * Math.PI * 2,
      wait: 1 + rand() * 3,
      path: null,
      then: null,
      home: false,
      chirp: 4 + rand() * 20,
      rand,
    };
    // stagger the clips so a group never moves in step
    acts.sit.play();
    acts.sit.time = rand() * acts.sit.getClip().duration;
    if (fresh) {
      const [px, pz] = this.toWorld(v, PORCH);
      this.go(h, px, pz, 1);
    }
    this.group.add(root);
    return h;
  }

  /** Nearest open spot to (x, z) inside the radius: falls back to the Habitat's porch. */
  private pick(v: HabitatView, x: number, z: number, rand: () => number): [number, number] {
    for (let t = 0; t < 8; t++) {
      const dx = x - v.x;
      const dz = z - v.z;
      const d = Math.hypot(dx, dz);
      if (d > HABITAT_RADIUS - 1) {
        x = v.x + (dx / d) * (HABITAT_RADIUS - 1 - rand() * 3);
        z = v.z + (dz / d) * (HABITAT_RADIUS - 1 - rand() * 3);
      }
      const ok = Math.hypot(x - v.x, z - v.z) > 2.2 && !this.blocked(x, this.ground(x, z), z);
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
      if (this.blocked(x, this.ground(x, z), z)) continue;
      best = [x, z];
      if (v.grass.some((g) => Math.hypot(g.x - x, g.z - z) < g.r)) return best;
    }
    if (best) return best;
    // wandered somewhere awkward: head back towards the nearest grass, or home
    const g = v.grass[0];
    return this.pick(v, g ? g.x : v.x, g ? g.z : v.z + 4, h.rand);
  }

  private play(h: Hopper, clip: Clip, fade = 0.25) {
    if (h.clip === clip) return;
    const next = h.acts[clip] ?? h.acts.sit;
    const prev = h.acts[h.clip];
    next.reset();
    next.setEffectiveWeight(1);
    next.play();
    if (prev) prev.crossFadeTo(next, fade, false);
    h.clip = clip;
  }

  private go(h: Hopper, x: number, z: number, speed: number) {
    const d = Math.hypot(x - h.x, z - h.z);
    if (d < 0.05) return;
    h.path = { ax: h.x, az: h.z, bx: x, bz: z, n: Math.max(1, Math.round(d / STRIDE)), speed, t: 0 };
    h.state = 'hop';
    this.play(h, 'hop', 0.12);
    // the path's own clock drives the clip, so the bounds and the ground covered never drift apart (even at a low frame rate)
    h.acts.hop.timeScale = 0;
    h.acts.hop.time = 0;
  }

  private idle(h: Hopper) {
    h.state = 'idle';
    const graze = h.rand() < 0.62;
    this.play(h, graze ? 'graze' : 'sit');
    h.wait = graze ? 4 + h.rand() * 7 : 2.5 + h.rand() * 4;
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
      while (L.hoppers.length < v.hoppers && this.template) {
        const h = this.spawn(v, L.hoppers.length, true);
        if (!h) break;
        L.hoppers.push(h);
      }
      for (const h of L.hoppers) this.step(v, h, dt, night, player, playerSpeed, eye);
    }
    for (const [id, L] of this.live) {
      if (seen.has(id)) continue;
      for (const h of L.hoppers) {
        h.mixer.stopAllAction();
        this.group.remove(h.root);
      }
      this.live.delete(id);
    }
    return this.sounds;
  }

  private step(
    v: HabitatView,
    h: Hopper,
    dt: number,
    night: boolean,
    player: THREE.Vector3,
    playerSpeed: number,
    eye: THREE.Vector3,
  ) {
    const pd = Math.hypot(player.x - h.x, player.z - h.z);
    const bed = BEDS[h.i % BEDS.length];
    // ---- decide
    if (night && !h.home && h.state !== 'hop' && h.rand() < dt * 0.25) {
      // bed time: hop to the porch, then onto the straw
      const [px, pz] = this.toWorld(v, PORCH);
      const [bx, bz] = this.toWorld(v, bed.p);
      h.home = true;
      h.then = { x: bx, z: bz, sleep: true };
      this.go(h, px, pz, 1);
    } else if (!night && h.home && h.state === 'sleep' && h.rand() < dt * 0.2) {
      // morning: wake, hop off the straw past the porch and out
      h.home = false;
      const [px, pz] = this.toWorld(v, PORCH);
      this.play(h, 'sit');
      h.state = 'idle';
      h.wait = 1.5;
      h.then = null;
      this.go(h, px, pz, 1);
    } else if (!h.home && h.state !== 'sleep') {
      const scared = pd < SCARE_RANGE || (pd < 5 && playerSpeed > 4.5);
      if (scared && !(h.state === 'hop' && h.path && h.path.speed > 1)) {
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
        this.go(h, x, z, FLEE_SPEED);
        this.chirp(h, pd, 0.6);
      } else if (h.state === 'idle' && pd < LOOK_RANGE && h.rand() < dt * 1.5) {
        h.state = 'look';
        this.play(h, 'look', 0.3);
        h.wait = 2.5 + h.rand() * 3;
        this.chirp(h, pd, 0.35);
      }
    }
    // ---- act
    if (h.state === 'hop' && h.path) {
      const p = h.path;
      const dur = h.acts.hop.getClip().duration;
      const was = Math.floor(p.t / dur);
      p.t += dt * p.speed;
      const k = Math.floor(p.t / dur);
      if (k > was) this.thud(h, pd);
      h.acts.hop.time = k < p.n ? p.t - k * dur : 0;
      const u = Math.min(1, (k + (k < p.n ? ease(p.t / dur - k) : 0)) / p.n);
      h.x = p.ax + (p.bx - p.ax) * u;
      h.z = p.az + (p.bz - p.az) * u;
      const want = Math.atan2(p.bx - p.ax, p.bz - p.az);
      h.yaw = turn(h.yaw, want, dt * 9);
      if (k >= p.n) {
        h.path = null;
        const nx = h.then;
        h.then = null;
        if (nx) this.go(h, nx.x, nx.z, nx.sleep ? 0.8 : 1);
        // no next leg: settle down (asleep on the straw when it came home)
        if (!h.path) {
          if (h.home) this.sleep(h, v, bed);
          else this.idle(h);
        }
      }
    } else if (h.state === 'look') {
      h.yaw = turn(h.yaw, Math.atan2(player.x - h.x, player.z - h.z), dt * 3);
      h.wait -= dt;
      if (h.wait <= 0) this.idle(h);
    } else if (h.state === 'idle') {
      h.wait -= dt;
      if (h.wait <= 0) {
        if (h.rand() < 0.3) this.idle(h);
        else {
          const [x, z] = this.nextSpot(v, h);
          this.go(h, x, z, 1);
        }
      }
      h.chirp -= dt;
      if (h.chirp <= 0) {
        h.chirp = 14 + h.rand() * 26;
        this.chirp(h, pd, 0.3);
      }
    }
    // ---- place
    const onStraw = h.home && h.state === 'sleep';
    const gy = this.ground(h.x, h.z);
    h.y = onStraw ? Math.max(gy, v.y + bed.y) : nearPad(v, h.x, h.z) ? Math.max(gy, v.y + 0.06) : gy;
    h.root.position.set(h.x, h.y, h.z);
    h.root.rotation.y = h.yaw;
    const far = Math.hypot(eye.x - h.x, eye.z - h.z) > HIDE_BEYOND;
    h.root.visible = !far;
    if (!far) h.mixer.update(dt);
  }

  private sleep(h: Hopper, v: HabitatView, bed: (typeof BEDS)[number]) {
    const [bx, bz] = this.toWorld(v, bed.p);
    h.x = bx;
    h.z = bz;
    h.yaw = bed.r + (v.rot * Math.PI) / 2;
    h.state = 'sleep';
    h.path = null;
    this.play(h, 'sleep', 0.6);
  }

  private chirp(h: Hopper, dist: number, chance: number) {
    if (dist < 14 && h.rand() < chance + 0.3)
      this.sounds.push({ id: 'hopper-chirp', pos: [h.x, h.y + 0.2, h.z], dist });
  }
  private thud(h: Hopper, dist: number) {
    if (dist < 9) this.sounds.push({ id: 'hopper-hop', pos: [h.x, h.y, h.z], dist });
  }

  /** Where each hopper is (for tests and the debug view). */
  positions(id: number): { x: number; z: number; state: string }[] {
    return (this.live.get(id)?.hoppers ?? []).map((h) => ({ x: h.x, z: h.z, state: h.state }));
  }
}

function turn(a: number, b: number, k: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * Math.min(1, k);
}
/** On the Habitat's packed-earth pad (it stands 6 cm proud of the ground). */
function nearPad(v: HabitatView, x: number, z: number) {
  return Math.hypot(x - v.x, z - v.z) < 1.25;
}
