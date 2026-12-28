/**
 * The Puffram of a Shearing Shed (sim/puffram.ts says how many there are and how much wool each has on;
 * art/tools/creature_puffram.py makes the rigged model and its clips). They graze, chew, drink at the trough, rub their
 * horns on the post, roll in the dust and nap by day, and walk in to sleep on the straw at night. Come up slowly and one
 * may amble over for a sniff; run at one and it puffs up to nearly twice its size. This moves and draws them, their
 * growing coats (render/wool.ts) and the tufts that fly when they are shorn. Where they are is never saved.
 */
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { AnimalNav, Point, Walker } from '../sim/petnav';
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
import { fleeceTexture } from './decor';
import { coatGlow, furShells, shadeMesh } from './fur';
import { growFleece, makeCoat, type Coat } from './wool';

export interface ShedView {
  id: number;
  x: number;
  y: number;
  z: number;
  rot: number;
  /** how much wool each has on, 0..1 */
  puffs: { wool: number; snack: boolean }[];
}
export type PufframSoundId =
  | 'puffram-hum'
  | 'puffram-huff'
  | 'puffram-pop'
  | 'puffram-munch'
  | 'puffram-sneeze'
  | 'puffram-snip'
  | 'glimmer-step';
export interface PufframSound {
  id: PufframSoundId;
  pos: [number, number, number];
  dist: number;
  volume: number;
  rate: number;
}
/** Things about that may startle or interest them. */
export interface Around {
  player: THREE.Vector3;
  playerSpeed: number;
  /** Glimmer, if it is out */
  pet: { x: number; z: number; speed: number } | null;
}

/** How far from the shed they wander. */
export const SHED_RANGE = 8;
/** Ground speeds of the walk and trot clips, m/s (as in creature_puffram.py). */
const WALK = 0.6;
const TROT = 1.9;
const HIDE_BEYOND = 90;
/** Fur is drawn as this many shells close by, fewer further off, and not at all past the last distance. */
const SHELLS: readonly [number, number][] = [
  [7, 16],
  [14, 10],
  [26, 6],
];
const PUFF_NEAR = 2.6;
const LAYERED = [
  'neck',
  'head',
  'lid-1',
  'lid1',
  'ear-1',
  'ear1',
  'eartip-1',
  'eartip1',
  'feel-1',
  'feel1',
  'feeltip-1',
  'feeltip1',
  'tail1',
  'tail2',
];

type Act =
  | 'stand'
  | 'graze'
  | 'chew'
  | 'sniff'
  | 'drink'
  | 'lie'
  | 'sleep'
  | 'down'
  | 'rise'
  | 'shake'
  | 'sneeze'
  | 'rub'
  | 'roll'
  | 'bump'
  | 'puff'
  | 'lean'
  | 'drum'
  | 'shear'
  | 'shiver';
const ONCE: ReadonlySet<Act> = new Set([
  'down',
  'rise',
  'shake',
  'sneeze',
  'rub',
  'roll',
  'bump',
  'puff',
  'shiver',
]);
const LOW: ReadonlySet<Act> = new Set(['lie', 'sleep', 'rise']);
/** What one does next when it is left alone, and how often. */
type Idea = 'graze' | 'chew' | 'stand' | 'nap' | 'shake' | 'sneeze' | 'rub' | 'roll' | 'drink' | 'bump';
const IDEAS: readonly [Idea, number][] = [
  ['graze', 44],
  ['chew', 18],
  ['stand', 9],
  ['nap', 7],
  ['shake', 5],
  ['sneeze', 3],
  ['rub', 6],
  ['roll', 4],
  ['drink', 5],
  ['bump', 5],
];

/** The shed's floor above its base, straw and all. */
const DECK = 0.17;
/** Shed-local spots (metres, front +z): beds on the straw, the way in, the rubbing post and the trough. */
const BEDS: readonly [number, number][] = [
  [-0.82, -0.62],
  [-0.2, -0.5],
  [0.44, -0.62],
];
const FRONT_Z = 1.75;
const RUB_AT = { x: -1.0, z: 0.84, yaw: -Math.PI / 2 };
const DRINK_AT = { x: 1.0, z: 1.27, yaw: Math.PI };

type Step =
  /** `direct` walks straight there (the few steps about its own shed); `routed` is one leg of a way found */
  | { go: [number, number]; how?: 'trot' | 'strut'; direct?: boolean; routed?: boolean }
  | { face: number }
  | { act: Act; secs?: number; then?: () => void };

interface Puffram {
  i: number;
  body: Creature;
  coat: Coat;
  shells: THREE.SkinnedMesh[];
  shade: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  yaw: number;
  tilt: [number, number];
  plan: Step[];
  /** the step under way, and seconds into it */
  now: Step | null;
  t: number;
  secs: number;
  low: boolean;
  /** asleep for the night, or on its way in */
  home: boolean;
  /** the coat: wool shown (0..1), a wobble on it, how puffed up it is */
  wool: number;
  wobble: Spring;
  puffed: number;
  /** wool already cut off in this shearing, 0..1; null when it is not being shorn */
  shorn: number | null;
  curious: number;
  calm: number;
  still: number;
  /** being stroked while lying down, seconds left */
  stroked: number;
  gaze: { yaw: number; pitch: number };
  blink: { left: number; t: number };
  ears: [Spring, Spring];
  feelers: Spring;
  tail: Spring;
  flick: number;
  voice: number;
  stepped: number;
  bite: number;
  speed: number;
  rand: () => number;
}
interface Live {
  view: ShedView;
  puffs: Puffram[];
}

interface Tuft {
  from: THREE.Vector3;
  to: THREE.Vector3 | null;
  v: THREE.Vector3;
  t: number;
  life: number;
  size: number;
  spin: number;
  pink: number;
}
const TUFTS = 48;

const side = new THREE.Vector3();
const forward = new THREE.Vector3();
const hipsAt = new THREE.Vector3();
const chestAt = new THREE.Vector3();
const tmp = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const mat4 = new THREE.Matrix4();
const quat = new THREE.Quaternion();
const scale = new THREE.Vector3();
const color = new THREE.Color();

export class PufframFx {
  readonly group = new THREE.Group();
  private model: CreatureModel | null = null;
  private live = new Map<number, Live>();
  private sounds: PufframSound[] = [];
  private tufts: Tuft[] = [];
  private tuftMesh: THREE.InstancedMesh;
  private clock = 0;

  /** `nav` knows what is solid, so they go round it and into buildings only by the doorways */
  constructor(private nav: AnimalNav) {
    this.group.name = 'puffram';
    // a ragged little ball of wool
    const g = new THREE.SphereGeometry(1, 18, 12);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const k = 0.74 + 0.36 * Math.abs(Math.sin(x * 5.1 + y * 3.7) * Math.cos(z * 4.3 - y * 2.9));
      p.setXYZ(i, x * k, y * k * 0.8, z * k);
    }
    g.computeVertexNormals();
    this.tuftMesh = new THREE.InstancedMesh(
      g,
      new THREE.MeshStandardMaterial({ roughness: 1, map: fleeceTexture() }),
      TUFTS,
    );
    this.tuftMesh.count = 0;
    this.tuftMesh.frustumCulled = false;
    this.tuftMesh.setColorAt(0, color.set(0xffffff));
    this.group.add(this.tuftMesh);
  }

  async load() {
    try {
      const model = await loadCreature('creature_puffram');
      model.template.traverse((o) => {
        const mesh = o as THREE.SkinnedMesh;
        if (!mesh.isSkinnedMesh) return;
        const m = mesh.material as THREE.MeshStandardMaterial;
        if (m.name === 'puffram_fur') growFleece(mesh.geometry);
        if (m.name === 'puffram_glint') m.emissiveIntensity = 1.4;
        if (m.name === 'puffram_eye') {
          // a little light of its own, so the eyes never go dead in shadow
          m.emissive.set(0x3a1c06);
          m.emissiveIntensity = 0.6;
        }
        if (m.name === 'puffram_feeler') m.side = THREE.DoubleSide;
      });
      this.model = model;
    } catch (e) {
      console.warn('Puffram model failed', e);
    }
  }

  /** Is there anything still to draw or tidy up? */
  get busy() {
    return this.live.size > 0 || this.tufts.length > 0;
  }

  /** One in its wool and a tuft of it, for the loading warm-up (skinned and instanced shaders). */
  standIns(): THREE.Object3D[] {
    if (!this.model) return [];
    const root = cloneSkinned(this.model.template);
    this.dress(root, makeCoat());
    const tuft = new THREE.InstancedMesh(this.tuftMesh.geometry, this.tuftMesh.material, 1);
    tuft.setColorAt(0, color.set(0xffffff));
    const shade = shadeMesh();
    return [root, tuft, shade];
  }

  /** Put its own coat on: the skin that swells with wool, and the shells over it. */
  private dress(root: THREE.Object3D, coat: Coat): THREE.SkinnedMesh[] {
    const skins: THREE.SkinnedMesh[] = [];
    root.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (mesh.isSkinnedMesh && (mesh.material as THREE.Material).name === 'puffram_fur') skins.push(mesh);
    });
    return skins.map((skin) => {
      skin.material = coat.skin;
      return furShells(skin, coat.fur, SHELLS[0][1]);
    });
  }

  // ---- the shed's own space -------------------------------------------------------------------------
  private toWorld(v: ShedView, x: number, z: number): [number, number] {
    const a = (v.rot * Math.PI) / 2;
    return [v.x + x * Math.cos(a) + z * Math.sin(a), v.z - x * Math.sin(a) + z * Math.cos(a)];
  }
  private toLocal(v: ShedView, x: number, z: number): [number, number] {
    const a = (v.rot * Math.PI) / 2;
    const [dx, dz] = [x - v.x, z - v.z];
    return [dx * Math.cos(a) - dz * Math.sin(a), dx * Math.sin(a) + dz * Math.cos(a)];
  }
  private yawOf = (v: ShedView, yaw: number) => (v.rot * Math.PI) / 2 + yaw;

  /** Open ground to stand on: inside the range, off the shed and its yard, nothing in the way. */
  private open(v: ShedView, x: number, z: number): boolean {
    if (Math.hypot(x - v.x, z - v.z) > SHED_RANGE) return false;
    // off the shed and its yard, and any other shed's
    const yard = (o: ShedView) => {
      const [lx, lz] = this.toLocal(o, x, z);
      return Math.abs(lx) < 1.95 && lz > -1.75 && lz < 1.55;
    };
    if (yard(v)) return false;
    for (const L of this.live.values()) if (L.view.id !== v.id && yard(L.view)) return false;
    return this.nav.open(x, z);
  }
  /** Is the straight way from a to b clear? */
  private clear(v: ShedView, x0: number, z0: number, x1: number, z1: number): boolean {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.4));
    for (let k = 1; k <= n; k++)
      if (!this.open(v, x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n)) return false;
    return true;
  }
  /** Somewhere to amble to from where it stands, or null. */
  private spot(v: ShedView, p: Puffram, near = 1, far = 3.5): [number, number] | null {
    for (let k = 0; k < 14; k++) {
      // mostly onward, now and then back past the shed
      const a = p.yaw + (p.rand() - 0.5) * (1.4 + k * 0.4);
      const d = near + p.rand() * (far - near);
      const [x, z] = [p.x + Math.sin(a) * d, p.z + Math.cos(a) * d];
      if (this.open(v, x, z)) return [x, z];
    }
    return null;
  }
  /** Out of its own yard or off the straw: straight to the front. From anywhere else the way is found. */
  private wayRound(v: ShedView, p: Puffram): Step[] {
    const [lx, lz] = this.toLocal(v, p.x, p.z);
    const steps: Step[] = [];
    if (Math.abs(lx) < 1.5 && lz > -1.3 && lz < FRONT_Z - 0.2) {
      if (lz < 0.4) steps.push({ go: this.toWorld(v, clamp(lx, 0.6), 0.6), direct: true });
      steps.push({ go: this.toWorld(v, lz < 0.4 ? clamp(lx, 0.6) : lx, FRONT_Z), direct: true });
    }
    return steps;
  }

  private spawn(v: ShedView, i: number, wool: number, fresh: boolean, night: boolean): Puffram | null {
    if (!this.model) return null;
    const body = new Creature(this.model, 1, LAYERED);
    if (!body.has('stand') || !body.has('walk')) return null;
    const rand = rng(v.id * 7717 + i * 60493 + 11);
    const coat = makeCoat();
    const shells = this.dress(body.root, coat);
    const shade = shadeMesh();
    const p: Puffram = {
      i,
      body,
      coat,
      shells,
      shade,
      x: v.x,
      y: v.y,
      z: v.z,
      yaw: this.yawOf(v, 0),
      tilt: [0, 0],
      plan: [],
      now: null,
      t: 0,
      secs: 0,
      low: false,
      home: false,
      wool,
      wobble: new Spring(70, 5),
      puffed: 0,
      shorn: null,
      curious: 6 + rand() * 20,
      calm: 0,
      still: 0,
      stroked: 0,
      gaze: { yaw: 0, pitch: 0 },
      blink: { left: 1 + rand() * 3, t: 1 },
      ears: [new Spring(110, 8), new Spring(110, 8)],
      feelers: new Spring(60, 4),
      tail: new Spring(60, 6),
      flick: 2 + rand() * 5,
      voice: 4 + rand() * 12,
      stepped: 0,
      bite: 0,
      speed: 0,
      rand,
    };
    const [bx, bz] = BEDS[i % BEDS.length];
    if (night || fresh) {
      // a newcomer is found standing on the straw; at night they are asleep on it already
      [p.x, p.z] = this.toWorld(v, bx, bz);
      if (night) {
        p.home = p.low = true;
        this.start(p, { act: 'sleep' }, 0);
      } else this.set(p, [{ act: 'stand', secs: 2 }, ...this.comeOut(v, p)]);
    } else {
      // never starting out shut in a building; with nowhere free, on the straw
      [p.x, p.z] = this.toWorld(v, bx, bz);
      for (let k = 0; k < 20; k++) {
        const a = rand() * Math.PI * 2;
        const d = 2.6 + rand() * (SHED_RANGE - 3.5);
        const [x, z] = this.toWorld(v, Math.sin(a) * d, Math.cos(a) * d);
        if (!this.open(v, x, z) || this.nav.indoors(x, z)) continue;
        [p.x, p.z] = [x, z];
        break;
      }
      p.yaw = rand() * Math.PI * 2;
    }
    p.y = this.nav.floor(p.x, p.z);
    this.group.add(body.root, shade);
    return p;
  }

  private remove(p: Puffram) {
    p.body.dispose();
    this.group.remove(p.body.root, p.shade);
    for (const s of p.shells) s.geometry.dispose();
    p.coat.skin.dispose();
    p.coat.fur.dispose();
    p.shade.geometry.dispose();
    (p.shade.material as THREE.Material).dispose();
  }

  // ---- plans: a list of steps, and lying down or getting up between them as needed ---------------------
  private set(p: Puffram, plan: Step[]) {
    p.plan = plan;
    p.now = null;
  }

  private start(p: Puffram, s: Step, fade = 0.35) {
    p.now = s;
    p.t = 0;
    p.secs = 0;
    if ('go' in s) {
      const clip = s.how ?? 'walk';
      p.body.play(clip, { fade: 0.25 });
    } else if ('face' in s) p.body.play('walk', { fade: 0.25, rate: 0.9 });
    else {
      const once = ONCE.has(s.act);
      p.body.play(s.act, {
        fade: s.act === 'puff' ? 0.06 : s.act === 'rise' || s.act === 'lie' ? 0.2 : fade,
        once,
      });
      p.secs = s.secs ?? (once ? p.body.duration(s.act) : 3);
      if (s.act === 'lie' || s.act === 'sleep') p.low = true;
    }
  }

  /** On to the next step, getting down or up first if it needs it. */
  private next(v: ShedView, p: Puffram, flock: readonly Puffram[], night: boolean) {
    let s = p.plan[0];
    if (!s) {
      p.plan = p.home ? [{ act: 'sleep', secs: 60 }] : this.idea(v, p, flock, night);
      s = p.plan[0];
    }
    const low = 'act' in s && LOW.has(s.act);
    if (p.low && !low) {
      p.plan.unshift({ act: 'rise' });
      s = p.plan[0];
      p.low = false;
    } else if (!p.low && low && !('act' in s && s.act === 'rise')) {
      p.plan.unshift({ act: 'down' });
      s = p.plan[0];
      p.low = true;
    }
    p.plan.shift();
    if ('go' in s && !s.direct) {
      const legs: Point[] | null = this.nav.path(p.x, p.z, s.go[0], s.go[1]);
      if (!legs) {
        // no way there: it stays put and thinks of something else
        p.plan = [];
        p.home = false;
        this.start(p, { act: 'stand', secs: 1.5 });
        return;
      }
      const run = { how: s.how, direct: true, routed: true };
      p.plan.unshift(...legs.slice(1).map((go): Step => ({ ...run, go })));
      s = { ...run, go: legs[0] };
    }
    this.start(p, s);
  }

  private comeOut(v: ShedView, p: Puffram): Step[] {
    p.home = false;
    const [bx] = BEDS[p.i % BEDS.length];
    const a = (p.rand() - 0.5) * 1.6;
    return [
      { go: this.toWorld(v, bx * 0.8, 0.5), direct: true },
      { go: this.toWorld(v, bx * 0.6, FRONT_Z + 0.2), direct: true },
      { act: 'shake' },
      { go: this.toWorld(v, Math.sin(a) * 4, 2 + Math.cos(a) * 2) },
      { act: 'graze', secs: 6 + p.rand() * 8 },
    ];
  }
  private goIn(v: ShedView, p: Puffram): Step[] {
    p.home = true;
    const [bx, bz] = BEDS[p.i % BEDS.length];
    return [
      ...this.wayRound(v, p),
      { go: this.toWorld(v, bx * 0.6, FRONT_Z) },
      { go: this.toWorld(v, bx * 0.9, 0.3), direct: true },
      { go: this.toWorld(v, bx, bz), direct: true },
      { face: this.yawOf(v, (p.rand() - 0.5) * 0.5) },
      { act: 'sleep', secs: 60 },
    ];
  }

  /** What to do with itself next. */
  private idea(v: ShedView, p: Puffram, flock: readonly Puffram[], night: boolean): Step[] {
    if (night) return [{ act: 'chew', secs: 3 }];
    const pick = pickWeighted(IDEAS, p.rand());
    const walk = (): Step[] => {
      const to = this.spot(v, p);
      return to ? [{ go: to }] : [...this.wayRound(v, p), { go: this.toWorld(v, (p.rand() - 0.5) * 3, 3) }];
    };
    // only one at a time at the post or the trough
    const free = (x: number, z: number) =>
      flock.every((o) => {
        if (o === p) return true;
        const [ax, az] = this.toWorld(v, x, z);
        const goal = o.plan.find((s) => 'go' in s && Math.hypot(s.go[0] - ax, s.go[1] - az) < 0.4);
        return !goal && Math.hypot(o.x - ax, o.z - az) > 0.9;
      });
    switch (pick) {
      case 'graze':
        return [
          ...walk(),
          { act: 'graze', secs: 5 + p.rand() * 10 },
          ...(p.rand() < 0.5 ? [{ act: 'chew', secs: 3.4 } as Step] : []),
        ];
      case 'chew':
        return [{ act: 'chew', secs: 4 + p.rand() * 5 }];
      case 'nap':
        return [...walk(), { act: 'lie', secs: 16 + p.rand() * 24 }, { act: 'shake' }];
      case 'shake':
        return [{ act: 'shake' }];
      case 'sneeze':
        return [{ act: 'sneeze' }];
      case 'roll':
        return [...walk(), { act: 'roll' }, { act: 'shake' }];
      case 'rub':
        if (!free(RUB_AT.x, RUB_AT.z)) break;
        return [
          ...this.wayRound(v, p),
          { go: this.toWorld(v, RUB_AT.x + 0.5, FRONT_Z) },
          { go: this.toWorld(v, RUB_AT.x, RUB_AT.z), direct: true },
          { face: this.yawOf(v, RUB_AT.yaw) },
          { act: 'rub' },
          { go: this.toWorld(v, RUB_AT.x + 0.7, FRONT_Z + 0.6), direct: true },
        ];
      case 'drink':
        if (!free(DRINK_AT.x, DRINK_AT.z)) break;
        return [
          ...this.wayRound(v, p),
          { go: this.toWorld(v, DRINK_AT.x, FRONT_Z + 0.35) },
          { go: this.toWorld(v, DRINK_AT.x, DRINK_AT.z), direct: true },
          { face: this.yawOf(v, DRINK_AT.yaw) },
          { act: 'drink', secs: 4 + p.rand() * 4 },
          { act: 'chew', secs: 2 },
          { go: this.toWorld(v, DRINK_AT.x + 0.4, FRONT_Z + 1.4) },
        ];
      case 'bump': {
        // another one standing about not far off: walk up, face each other, and knock heads
        const o = flock.find(
          (q) =>
            q !== p &&
            !q.low &&
            !q.home &&
            q.shorn === null &&
            q.now &&
            'act' in q.now &&
            (q.now.act === 'graze' || q.now.act === 'chew' || q.now.act === 'stand') &&
            Math.hypot(q.x - p.x, q.z - p.z) < 5,
        );
        if (!o) break;
        const a = Math.atan2(p.x - o.x, p.z - o.z);
        const [mx, mz] = [o.x + Math.sin(a) * 1.02, o.z + Math.cos(a) * 1.02];
        if (!this.clear(v, p.x, p.z, mx, mz)) break;
        const wait = Math.hypot(p.x - mx, p.z - mz) / WALK + 2.2;
        this.set(o, [
          { face: a },
          { act: 'chew', secs: wait },
          { act: 'bump' },
          { act: 'bump' },
          { act: 'chew', secs: 3 },
        ]);
        return [
          { go: [mx, mz] },
          { face: a + Math.PI },
          { act: 'stand', secs: 0.5 },
          { act: 'bump' },
          { act: 'bump' },
          { act: 'shake' },
        ];
      }
    }
    return [{ act: 'stand', secs: 2 + p.rand() * 4 }];
  }

  // ---- the player ------------------------------------------------------------------------------------
  /** The ones on the move, for the doors. */
  walkers(): Walker[] {
    const out: Walker[] = [];
    for (const L of this.live.values())
      for (const p of L.puffs) {
        const legs: Point[] = [];
        if (p.now && 'go' in p.now)
          for (const s of [p.now, ...p.plan]) {
            if (!('go' in s)) break;
            legs.push(s.go);
          }
        out.push({ x: p.x, z: p.z, legs });
      }
    return out;
  }

  /** The one the player is looking at within reach. */
  aim(origin: THREE.Vector3, dir: THREE.Vector3, reach = 3): { id: number; i: number; dist: number } | null {
    let best: { id: number; i: number; dist: number } | null = null;
    for (const [id, L] of this.live)
      for (const p of L.puffs) {
        // along its body, from rump to head, a ball a bit bigger than its coat
        for (const [f, h] of p.low
          ? ([
              [-0.1, 0.17],
              [0.25, 0.2],
            ] as const)
          : ([
              [-0.12, 0.36],
              [0.28, 0.45],
            ] as const)) {
          tmp.set(p.x + Math.sin(p.yaw) * f, p.y + h, p.z + Math.cos(p.yaw) * f).sub(origin);
          const along = tmp.dot(dir);
          if (along < 0.15 || along > reach || (best && along >= best.dist)) continue;
          if (tmp.addScaledVector(dir, -along).length() < 0.2 + 0.06 * p.wool)
            best = { id, i: p.i, dist: along };
        }
      }
    return best;
  }

  private find(id: number, i: number): Puffram | undefined {
    return this.live.get(id)?.puffs[i];
  }
  /** What it is up to, for the line at the crosshair. */
  mood(id: number, i: number): 'asleep' | 'lying' | 'puffed' | 'up' {
    const p = this.find(id, i);
    if (!p) return 'up';
    if (p.home && p.low) return 'asleep';
    if (p.low) return 'lying';
    return p.puffed > 0.3 ? 'puffed' : 'up';
  }

  /** The player's hand on it: it leans in, or drums a foot if it has no wool to speak of; asleep it opens an eye. */
  pet(id: number, i: number, player: THREE.Vector3) {
    const p = this.find(id, i);
    if (!p || p.shorn !== null) return;
    this.say(p, 'puffram-hum', 0.8);
    p.wobble.v += 1.6;
    p.voice = 5;
    if (p.low || p.puffed > 0.3) {
      p.stroked = 3;
      return;
    }
    const full = p.wool > 0.3;
    // it leans to its left: stand so that is where the player is
    const yaw = Math.atan2(player.x - p.x, player.z - p.z) - (full ? 1.1 : 0.7);
    const turned = Math.abs(angleTo(p.yaw, yaw)) > 0.5;
    this.set(p, [
      ...(turned ? [{ face: yaw } as Step] : []),
      { act: full ? 'lean' : 'drum', secs: full ? 4 : 3 },
      ...(full || p.rand() < 0.5 ? [] : ([{ act: 'shake' }] as Step[])),
    ]);
  }

  /** A handful of fiber: it comes to your hand and munches. */
  feed(id: number, i: number, player: THREE.Vector3) {
    const p = this.find(id, i);
    if (!p) return;
    p.bite = 3.4;
    this.say(p, 'puffram-munch', 0.8);
    if (p.low) return;
    this.set(p, [
      { face: Math.atan2(player.x - p.x, player.z - p.z) },
      { act: 'sniff', secs: 1 },
      { act: 'chew', secs: 3.4 },
      { act: 'stand', secs: 1.5 },
    ]);
  }

  /**
   * Shearing, `done` 0..1: call every frame while the player keeps at it, with null when they stop. The coat comes away
   * as it goes, in tufts that fly to the player.
   */
  shear(id: number, i: number, done: number | null, hand: THREE.Vector3) {
    const p = this.find(id, i);
    if (!p) return;
    if (done === null) {
      p.shorn = null;
      this.set(p, [{ act: 'stand', secs: 1.5 }]);
      return;
    }
    if (p.shorn === null) {
      p.shorn = 0;
      this.set(p, p.low ? [{ act: 'rise' }, { act: 'shear', secs: 30 }] : [{ act: 'shear', secs: 30 }]);
      p.low = false;
      this.say(p, 'puffram-snip', 0.7);
    }
    const was = Math.floor(p.shorn * 9);
    p.shorn = Math.max(p.shorn, done);
    if (Math.floor(p.shorn * 9) > was) {
      this.say(p, was % 2 ? 'puffram-pop' : 'puffram-snip', 0.7, 0.9 + p.rand() * 0.25);
      p.wobble.v += 1.2;
      for (let k = 0; k < 3; k++) this.fly(p, hand);
    }
  }

  /** The fleece is off: it shivers and looks round at its stripes. */
  shorn(id: number, i: number, hand: THREE.Vector3) {
    const p = this.find(id, i);
    if (!p) return;
    p.shorn = null;
    p.wool = 0;
    for (let k = 0; k < 8; k++) this.fly(p, hand);
    this.say(p, 'puffram-pop', 0.9, 0.85);
    this.set(p, [
      { act: 'shiver' },
      { act: 'shake' },
      ...(p.home ? ([{ act: 'sleep', secs: 60 }] as Step[]) : ([{ act: 'chew', secs: 3 }] as Step[])),
    ]);
  }

  private fly(p: Puffram, hand: THREE.Vector3 | null) {
    if (this.tufts.length >= TUFTS) return;
    const a = p.rand() * Math.PI * 2;
    const up = 0.3 + p.rand() * 0.2;
    this.tufts.push({
      from: new THREE.Vector3(p.x + Math.sin(a) * 0.17, p.y + (hand ? up : 0.5), p.z + Math.cos(a) * 0.17),
      to: hand ? hand.clone() : null,
      v: new THREE.Vector3(
        Math.sin(hand ? a : p.yaw) * (hand ? 0.5 : 0.7),
        hand ? 0.9 : 0.35,
        Math.cos(hand ? a : p.yaw) * (hand ? 0.5 : 0.7),
      ),
      t: 0,
      life: hand ? 0.55 + p.rand() * 0.3 : 4.5,
      size: 0.022 + p.rand() * 0.02,
      spin: p.rand() * 6,
      pink: up > 0.42 ? 1 : 0,
    });
  }

  private flyTufts(dt: number) {
    let n = 0;
    this.tufts = this.tufts.filter((t) => (t.t += dt) < t.life);
    for (const t of this.tufts) {
      const u = t.t / t.life;
      if (t.to) {
        // out and up, then drawn in to the hand
        const k = u * u * (3 - 2 * u);
        tmp.copy(t.from).addScaledVector(t.v, t.t * (1 - u));
        tmp.lerp(t.to, k);
      } else {
        // a loose tuft drifting down
        tmp.copy(t.from).addScaledVector(t.v, (1 - Math.exp(-t.t * 1.6)) / 1.6);
        tmp.y = Math.max(this.nav.floor(tmp.x, tmp.z) + t.size * 0.6, tmp.y - 0.16 * t.t);
        tmp.x += 0.05 * Math.sin(t.t * 2.1 + t.spin);
      }
      const s = t.size * (t.to ? 1 - 0.55 * u * u : Math.min(1, (t.life - t.t) * 1.5));
      quat.setFromAxisAngle(UP, t.spin + t.t * 2);
      this.tuftMesh.setMatrixAt(n, mat4.compose(tmp, quat, scale.setScalar(s)));
      this.tuftMesh.setColorAt(n, color.set(t.pink ? 0xffb9bb : 0xffffff));
      n++;
    }
    this.tuftMesh.count = n;
    if (n) {
      this.tuftMesh.instanceMatrix.needsUpdate = true;
      this.tuftMesh.instanceColor!.needsUpdate = true;
    }
  }

  private say(p: Puffram, id: PufframSoundId, volume: number, rate = 1) {
    this.sounds.push({
      id,
      pos: [p.x, p.y + 0.35, p.z],
      dist: this.eyeDist(p),
      volume,
      // each has its own voice
      rate: rate * (id === 'puffram-hum' || id === 'puffram-huff' ? [1, 1.12, 0.9][p.i % 3] : 1),
    });
  }
  private eye = new THREE.Vector3();
  private eyeDist = (p: Puffram) => Math.hypot(this.eye.x - p.x, this.eye.z - p.z);

  // ---- every frame -----------------------------------------------------------------------------------
  update(
    views: readonly ShedView[],
    dt: number,
    night: boolean,
    around: Around,
    eye: THREE.Vector3,
  ): PufframSound[] {
    this.eye.copy(eye);
    this.clock += dt;
    if (views.length) coatGlow.value += ((night ? 0.16 : 0.03) - coatGlow.value) * Math.min(1, dt * 2);
    const seen = new Set<number>();
    for (const v of views) {
      seen.add(v.id);
      let L = this.live.get(v.id);
      const known = !!L;
      if (!L) this.live.set(v.id, (L = { view: v, puffs: [] }));
      L.view = v;
      while (L.puffs.length < v.puffs.length) {
        const i = L.puffs.length;
        const p = this.spawn(v, i, v.puffs[i].wool, known, night);
        if (!p) break;
        L.puffs.push(p);
      }
      if (dt > 0) for (const p of L.puffs) this.step(v, p, L.puffs, dt, night, around);
      for (const p of L.puffs) this.place(v, p, dt, around.player);
    }
    for (const [id, L] of this.live) {
      if (seen.has(id)) continue;
      for (const p of L.puffs) this.remove(p);
      this.live.delete(id);
    }
    this.flyTufts(dt);
    const out = this.sounds;
    this.sounds = [];
    return out;
  }

  private step(
    v: ShedView,
    p: Puffram,
    flock: readonly Puffram[],
    dt: number,
    night: boolean,
    around: Around,
  ) {
    const { player, playerSpeed, pet } = around;
    const pd = Math.hypot(player.x - p.x, player.z - p.z);
    const act = p.now && 'act' in p.now ? p.now.act : null;
    p.calm = Math.max(0, p.calm - dt);
    p.curious -= dt;
    p.stroked = Math.max(0, p.stroked - dt);
    p.still = playerSpeed < 0.2 && pd < 2.4 ? p.still + dt : 0;

    // ---- a fright: someone comes running at it
    const rushed =
      (pd < PUFF_NEAR && playerSpeed > 4.4) ||
      (!!pet && pet.speed > 3 && Math.hypot(pet.x - p.x, pet.z - p.z) < 1.1);
    if (rushed && p.calm <= 0 && p.shorn === null && !p.home && act !== 'puff') {
      p.calm = 9;
      p.curious = Math.max(p.curious, 14);
      const was = p.low;
      p.low = false;
      this.set(p, [
        ...(was ? ([{ act: 'rise' }] as Step[]) : []),
        { act: 'puff' },
        { act: 'shake' },
        { act: 'stand', secs: 2 },
      ]);
      if (!was) {
        this.next(v, p, flock, night);
        this.say(p, 'puffram-pop', 1, 0.7);
      }
    }

    // ---- dusk and dawn
    const busy = p.shorn !== null || act === 'puff' || act === 'shiver' || act === 'lean' || act === 'drum';
    if (night && !p.home && !busy && p.rand() < dt * 0.35) this.set(p, this.goIn(v, p));
    else if (!night && p.home && p.low && act === 'sleep' && p.rand() < dt * 0.12)
      this.set(p, this.comeOut(v, p));

    // ---- a quiet visitor: an amble over for a sniff, or a lie down beside them
    const easy = !night && !p.home && !busy && !p.low && p.puffed < 0.1;
    if (easy && (act === 'graze' || act === 'chew' || act === 'stand')) {
      const others = flock.some(
        (o) => o !== p && o.now && 'act' in o.now && (o.now.act === 'sniff' || o.now.act === 'lie'),
      );
      if (p.still > 7 && !others) {
        // beside them, a body's width off
        const a = Math.atan2(p.x - player.x, p.z - player.z);
        const to: [number, number] = [player.x + Math.sin(a) * 0.72, player.z + Math.cos(a) * 0.72];
        p.still = -1e9;
        if (this.open(v, ...to))
          this.set(p, [
            { go: to },
            { face: a + Math.PI / 2 },
            { act: 'lie', secs: 40 },
            { act: 'stand', secs: 2 },
          ]);
      } else if (p.curious <= 0 && pd < 5.5 && pd > 1 && playerSpeed < 2.6) {
        p.curious = 26 + p.rand() * 40;
        const a = Math.atan2(p.x - player.x, p.z - player.z);
        const to: [number, number] = [player.x + Math.sin(a) * 0.95, player.z + Math.cos(a) * 0.95];
        if (!others && this.open(v, ...to)) {
          this.set(p, [
            { act: 'chew', secs: 1.4 },
            { go: to },
            { act: 'sniff', secs: 3.2 },
            { act: 'chew', secs: 3 },
          ]);
          this.say(p, 'puffram-hum', 0.6);
        }
      }
    }
    // lying next to someone who has left
    if (act === 'lie' && p.still < 0 && pd > 3.2) p.secs = 0;

    // ---- the step under way
    p.speed = 0;
    if (!p.now) this.next(v, p, flock, night);
    const s = p.now!;
    p.t += dt;
    if ('go' in s) {
      const [dx, dz] = [s.go[0] - p.x, s.go[1] - p.z];
      const d = Math.hypot(dx, dz);
      const top = s.how === 'trot' ? TROT : WALK;
      const off = d > 0.02 ? angleTo(p.yaw, Math.atan2(dx, dz)) : 0;
      // a wide, rolling turn; from a standstill it shuffles round first
      p.yaw += clamp(off, dt * (Math.abs(off) > 1 ? 2.2 : 1.7));
      const go = top * dt * Math.max(0, Math.cos(Math.min(1.5, Math.abs(off) * 1.1)));
      if (d < 0.06 || p.t > 30) p.now = null;
      else if (d < 0.35) {
        p.x += (dx / d) * Math.min(d, go);
        p.z += (dz / d) * Math.min(d, go);
        p.speed = top;
      } else {
        // (straight along the leg when the curve of its turn would take it into something)
        const curve: Point = [p.x + Math.sin(p.yaw) * 0.45, p.z + Math.cos(p.yaw) * 0.45];
        const way = s.routed && this.nav.solid(...curve) ? Math.atan2(dx, dz) : p.yaw;
        p.x += Math.sin(way) * go;
        p.z += Math.cos(way) * go;
        p.speed = go / dt;
      }
    } else if ('face' in s) {
      const off = angleTo(p.yaw, s.face);
      p.yaw += clamp(off, dt * 2);
      if (Math.abs(off) < 0.05) p.now = null;
    } else if (s.act === 'shear') {
      if (p.shorn === null) p.now = null;
    } else if (p.t >= p.secs && !(s.act === 'sleep' && p.home && night)) {
      s.then?.();
      p.now = null;
    }
    if (!p.now) this.next(v, p, flock, night);

    this.spread(v, p, flock, player, dt);
    this.voices(p, dt, pd);
  }

  /** They don't stand inside each other or the player: ease apart. */
  private spread(v: ShedView, p: Puffram, flock: readonly Puffram[], player: THREE.Vector3, dt: number) {
    if (p.home || p.low || p.shorn !== null) return;
    const away = (x: number, z: number, room: number) => {
      const [dx, dz] = [p.x - x, p.z - z];
      const d = Math.hypot(dx, dz);
      if (d >= room || d < 0.001) return;
      const push = Math.min(room - d, dt * 0.5);
      const [nx, nz] = [p.x + (dx / d) * push, p.z + (dz / d) * push];
      if (this.open(v, nx, nz)) [p.x, p.z] = [nx, nz];
    };
    for (const o of flock) if (o !== p) away(o.x, o.z, 0.62);
    away(player.x, player.z, 0.55);
  }

  private place(v: ShedView, p: Puffram, dt: number, player: THREE.Vector3) {
    const root = p.body.root;
    const dist = this.eyeDist(p);
    const target = v.puffs[p.i]?.wool ?? 0;
    // wool shows as it grows; under the shears it goes with every cut
    if (p.shorn === null) p.wool += (target - p.wool) * (1 - Math.exp(-dt * 1.5));

    const [lx, lz] = this.toLocal(v, p.x, p.z);
    const inside = Math.abs(lx) < 1.4 && lz < 0.3 && lz > -1.3;
    const gy = this.nav.floor(p.x, p.z);
    const y = inside ? Math.max(gy, v.y + DECK) : gy;
    p.y += (y - p.y) * (dt > 0 ? 1 - Math.exp(-dt * 12) : 1);
    const tilt = inside ? [0, 0] : groundTilt((x, z) => this.nav.floor(x, z), p.x, p.z, p.yaw, 0.45, 0.24);
    const k = Math.min(1, dt * 7);
    p.tilt[0] += (tilt[0] - p.tilt[0]) * k;
    p.tilt[1] += (tilt[1] * 0.6 - p.tilt[1]) * k;
    root.position.set(p.x, p.y, p.z);
    root.rotation.set(p.tilt[0], p.yaw, p.tilt[1]);
    root.visible = dist < HIDE_BEYOND;
    p.shade.visible = root.visible;
    if (!root.visible) return;

    const shells = SHELLS.find(([d]) => dist < d)?.[1] ?? 0;
    for (const s of p.shells) {
      s.visible = shells > 0;
      (s.geometry as THREE.InstancedBufferGeometry).instanceCount = shells;
    }
    if (shells) p.coat.shells.value = shells;

    const s = p.now;
    if (s && 'go' in s && p.speed > 0) {
      const clip = s.how ?? 'walk';
      p.body.play(clip, { rate: clamp(p.speed / (clip === 'trot' ? TROT : WALK), 1.4) || 0.5 });
    }
    p.body.update(dt);

    // it swells as it breathes and quivers as it moves; frightened, it stands every curl on end
    const act = s && 'act' in s ? s.act : null;
    const up = act === 'puff' && p.t < 1.9 ? 1 : 0;
    p.puffed = up ? approach(p.puffed, 1, dt * 7) : approach(p.puffed, 0, dt * 1.5);
    const breath = 0.035 * Math.sin(this.clock * (p.home && p.low ? 1.3 : 2.3) + p.i * 2);
    const wobble = p.wobble.step(0, Math.max(dt, 1e-4));
    const wool = p.wool * (1 - (p.shorn ?? 0));
    p.coat.set(wool * (1 + breath + 0.5 * wobble), p.puffed * p.puffed * (3 - 2 * p.puffed));
    if (dt > 0 && dist < 30) this.layer(p, dt, act, player);
    this.shadeUnder(p, wool);
  }

  /** On top of the clips: eyes and head on the player, blinking, and ears, feelers and tail that lag behind. */
  private layer(p: Puffram, dt: number, act: Act | null, player: THREE.Vector3) {
    const b = p.body;
    const yaw = p.yaw;
    side.set(Math.cos(yaw), 0, -Math.sin(yaw));
    forward.set(Math.sin(yaw), 0, Math.cos(yaw));
    const [dx, dz] = [player.x - p.x, player.z - p.z];
    const d = Math.hypot(dx, dz);
    const off = angleTo(yaw, Math.atan2(dx, dz));
    const asleep = act === 'sleep';
    const free =
      act === 'stand' || act === 'chew' || act === 'lie' || act === 'sniff' || act === 'puff' || p.speed > 0;
    const look = free && d < 6 && Math.abs(off) < 2 && !p.home;
    const up = player.y + 1.5 - (p.y + (p.low ? 0.28 : 0.48));
    const k = 1 - Math.exp(-dt * 4.5);
    p.gaze.yaw += ((look ? clamp(off, 1.15) : 0) - p.gaze.yaw) * k;
    p.gaze.pitch += ((look ? clamp(-Math.atan2(up, Math.max(0.7, d)), 0.95) : 0) - p.gaze.pitch) * k;
    b.aim('neck', yaw, p.gaze.yaw * 0.4, p.gaze.pitch * 0.4);
    b.aim('head', yaw, p.gaze.yaw * 0.45, p.gaze.pitch * 0.6);

    // blinking; stroked, its eyes close in bliss, or one opens a crack if it was asleep
    p.blink.left -= dt;
    if (p.blink.left <= 0) {
      p.blink.left = 1.6 + p.rand() * 4.5;
      p.blink.t = 0;
    }
    p.blink.t += dt;
    const bliss = Math.min(1, p.stroked * 2);
    if (asleep) b.turn('lid1', side, -0.75 * bliss);
    else {
      const wink = p.blink.t < 0.2 ? Math.sin((p.blink.t / 0.2) * Math.PI) * 1.2 : 0;
      // wide-eyed at whoever it is looking at, so it never seems to scowl up at them
      const wide = act === 'lean' || act === 'drum' ? 0 : -0.3 * Math.min(1, Math.abs(p.gaze.pitch) * 2);
      const shut = Math.max(wink, act === 'lie' ? bliss : 0) || wide;
      b.turn('lid-1', side, shut);
      b.turn('lid1', side, shut);
    }

    p.flick -= dt;
    if (p.flick <= 0) {
      p.flick = 2.5 + p.rand() * 6;
      p.ears[p.rand() < 0.5 ? 0 : 1].v += (p.rand() - 0.4) * 5;
    }
    const turn = clamp((p.now && 'face' in p.now ? 1 : 0) * 0.2, 0.3);
    p.ears.forEach((spring, i) => {
      const s = i === 0 ? 1 : -1;
      const a = clamp(spring.step(look && d < 3 ? -0.12 : 0, dt), 0.5);
      b.turn(`ear${s}`, side, -a);
      b.turn(`eartip${s}`, side, -a * 0.6);
    });
    // feelers reach towards someone close, and tremble
    const reach = look && d < 2.2 ? 0.22 : 0;
    const f = p.feelers.step(reach + turn, dt) + 0.02 * Math.sin(this.clock * 7 + p.i);
    for (const s of [-1, 1]) {
      b.turn(`feel${s}`, side, f);
      b.turn(`feeltip${s}`, side, f * 0.8 + 0.03 * Math.sin(this.clock * 9 + s));
    }
    const glad = act === 'lean' || act === 'drum' || p.bite > 0 ? 0.3 : 0;
    const wag = p.tail.step(glad * Math.sin(this.clock * 10), dt);
    b.turn('tail1', UP, wag);
    b.turn('tail2', UP, wag * 0.7);
  }

  /** A soft patch of shade from hips to chest, wider under more wool and darker the lower it is. */
  private shadeUnder(p: Puffram, wool: number) {
    const root = p.body.root;
    const hips = root.getObjectByName('hips');
    const chest = root.getObjectByName('chest');
    if (!hips || !chest) return;
    root.updateMatrixWorld(true);
    root.worldToLocal(hips.getWorldPosition(hipsAt));
    root.worldToLocal(chest.getWorldPosition(chestAt));
    const low = 1 - Math.min(1, Math.max(0, (Math.min(hipsAt.y, chestAt.y) - 0.12) / 0.2));
    const fat = wool + p.puffed;
    p.shade.scale.set(
      0.42 + 0.14 * fat + 0.08 * low,
      1,
      Math.abs(chestAt.z - hipsAt.z) + 0.5 + 0.12 * fat + 0.1 * low,
    );
    hipsAt.add(chestAt).multiplyScalar(0.5).setY(0.01);
    p.shade.position.copy(root.localToWorld(hipsAt));
    p.shade.rotation.copy(root.rotation);
    (p.shade.material as THREE.MeshBasicMaterial).opacity = 0.5 + 0.25 * low;
  }

  private voices(p: Puffram, dt: number, pd: number) {
    const act = p.now && 'act' in p.now ? p.now.act : null;
    const passed = (at: number) => p.t >= at && p.t - dt < at;
    if (act === 'puff' && passed(1.9)) this.say(p, 'puffram-huff', 0.9);
    if (act === 'sneeze') {
      if (passed(0.2)) this.say(p, 'puffram-sneeze', 0.9);
      if (passed(0.97)) this.fly(p, null);
    }
    if (act === 'shake' && passed(0.35) && p.wool > 0.6 && p.rand() < 0.35) this.fly(p, null);
    if (act === 'bump' && passed(0.72)) this.say(p, 'puffram-pop', 0.7, 0.6);
    p.bite = Math.max(0, p.bite - dt);
    p.voice -= dt;
    if (p.voice <= 0) {
      if (pd > 12) p.voice = 3;
      else if (act === 'graze' || p.bite > 0) {
        this.say(p, 'puffram-munch', 0.4, 0.9 + p.rand() * 0.2);
        p.voice = p.bite > 0 ? 1.3 : 2 + p.rand() * 3;
      } else {
        this.say(p, 'puffram-hum', p.home ? 0.3 : 0.45, 0.94 + p.rand() * 0.12);
        p.voice = (p.home ? 9 : 14) + p.rand() * 18;
      }
    }
    p.stepped += p.speed * dt;
    if (p.stepped > 0.24) {
      p.stepped = 0;
      p.wobble.v += 0.35;
      if (pd < 7) this.say(p, 'glimmer-step', 0.35, 0.8);
    }
  }

  /** Where each one is and what it is doing (tests, debugging). */
  positions(id: number) {
    return (this.live.get(id)?.puffs ?? []).map((p) => ({
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: p.yaw,
      clip: p.body.clip,
      low: p.low,
      home: p.home,
      wool: p.wool,
      puffed: p.puffed,
      shells: p.shells.length,
    }));
  }
  /** Make one do something now, at a place if given (tests and screenshots). */
  perform(id: number, i: number, act: Act, secs = 60, at?: { x: number; z: number; yaw: number }) {
    const p = this.find(id, i);
    if (!p) return;
    if (at) [p.x, p.z, p.yaw] = [at.x, at.z, at.yaw];
    p.home = act === 'sleep';
    p.low = LOW.has(act);
    p.plan = [];
    this.start(p, { act, secs: ONCE.has(act) ? undefined : secs }, 0);
  }
}
