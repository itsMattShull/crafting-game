/**
 * The Skerry and the Skimsail on screen (sim/skerry.ts and sim/skimsail.ts move them): their models with shell fur,
 * the clip for what each is doing, heads that find you, what they carry, and the water they throw up.
 */
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  Creature,
  Spring,
  angleTo,
  clamp,
  groundTilt,
  loadCreature,
  pickWeighted,
  rng,
  type CreatureModel,
} from './creature';
import { addCoatGlow, furShells, shadeMesh } from './fur';
import { itemObject } from './itemmodels';
import type { SkerryMode } from '../sim/skerry';
import { SAIL_LOOP_SECONDS, SAIL_TAKEOFF, type SailDest, type SailMode } from '../sim/skimsail';
import { SkerryRig } from './skerry-rig';
import { SkimsailRig } from './skimsail-rig';

export type CompanionSoundId =
  | 'skerry-bark'
  | 'skerry-coo'
  | 'skerry-slap'
  | 'skerry-splash'
  | 'skimsail-chirp'
  | 'skimsail-coo'
  | 'skimsail-flutter';
export interface CompanionSound {
  id: CompanionSoundId;
  pos: [number, number, number];
}

export interface SkerryView {
  x: number;
  y: number;
  z: number;
  yaw: number;
  mode: SkerryMode;
  t: number;
  speed: number;
  wet: boolean;
  carry?: string;
  /** what waits in the haul-out's crate, and where that is */
  crate: { x: number; y: number; z: number; finds: string[] };
  level: number;
  /** height of what it lies on at a point */
  ground: (x: number, z: number) => number;
}

export interface SailView {
  x: number;
  y: number;
  z: number;
  yaw: number;
  mode: SailMode;
  t: number;
  climb: number;
  /** on foot, metres a second */
  speed?: number;
  dest?: SailDest;
  /** how long this flight takes */
  dur: number;
  /** height of what it walks on at a point */
  ground: (x: number, z: number) => number;
  carrying: boolean;
  /** what is left in the roost's basket, and where that is */
  basket: { x: number; y: number; z: number; finds: string[] };
}

/** Past these the fur, then the whole animal, is not worth drawing. */
const FUR_RANGE = 26;
const HIDE_BEYOND = 130;
const UP = new THREE.Vector3(0, 1, 0);
const AXIS = new THREE.Vector3();
const MIDDLE = new THREE.Vector3();
/** The Skerry's: hauling along on its belly, and the pace its swimming strokes are made for. */
const SEAL = { slide: 0.557, swim: 2.2 };
/** The Skimsail's gaits: the speed each clip covers the ground at (art/tools/creature_skimsail.py). */
const GAITS = { walk: 0.38, trot: 1.38, run: 2.5 };
/** The seal's mouth, in the model's own space at rest (+z forward). */
const MOUTH = new THREE.Vector3(0, 0.33, 0.45);

/** Play a clip through once and hold its end; asking again while it plays leaves it be. */
function playOnce(b: Creature, name: string, fade: number) {
  if (b.clip !== name) b.play(name, { once: true, fade });
}

/** Fur as shells (as render/glimmer.ts), with `fine` hair cells to the metre. */
function furMaterial(shells: number, fine: number, roughness: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    addCoatGlow(shader);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float _furlen;
attribute vec3 _flow;
varying float vShell;
varying float vFur;
varying vec3 vRoot;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float shell = ( float( gl_InstanceID ) + 1.0 ) / ${shells}.0;
vec3 lie = normalize( normal * ( 1.0 - 0.45 * shell ) + _flow * ( 0.35 + 1.0 * shell ) );
transformed += lie * _furlen * shell;
vShell = shell;
vFur = _furlen;
vRoot = position;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying float vShell;
varying float vFur;
varying vec3 vRoot;
float furHash( vec3 p ) {
  p = fract( p * 0.3183099 + vec3( 0.11, 0.17, 0.13 ) );
  p *= 17.0;
  return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
if ( vFur < 0.0008 ) discard;
vec3 cell = vRoot * ${fine}.0;
vec3 id = floor( cell );
float tall = 0.35 + 0.65 * furHash( id );
float blur = smoothstep( 0.6, 1.6, length( fwidth( cell ) ) );
float thick = mix( 0.8 * ( 1.0 - 0.7 * vShell / tall ), 0.62 - 0.3 * vShell, blur );
if ( vShell > mix( tall, 0.8, blur ) || length( fract( cell ) - 0.5 ) > thick ) discard;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
diffuseColor.rgb *= mix( 0.78, 1.18, vShell ) * ( 0.92 + 0.16 * furHash( floor( vRoot * ${fine}.0 ) + 7.0 ) );`,
      );
  };
  m.customProgramCacheKey = () => `companion-fur-${shells}-${fine}`;
  return m;
}

/** One animal's model: loaded once, its materials set right, the fur drawn over its skin. */
class Animal {
  private model: CreatureModel | null = null;
  private onHead: THREE.Vector3 | null = null;
  body: Creature | null = null;
  shells: THREE.SkinnedMesh[] = [];
  private fur: THREE.MeshStandardMaterial;
  /** materials that shine by themselves, and how hard at night */
  glows: { m: THREE.MeshStandardMaterial; day: number; night: number }[] = [];

  constructor(
    private name: 'skerry' | 'skimsail',
    private count: number,
    fine: number,
    roughness: number,
    private layered: readonly string[],
    /** lifts its painted coat to read as painted under the zone's overcast light */
    private lift: readonly [number, number, number] = [1, 1, 1],
  ) {
    this.fur = furMaterial(count, fine, roughness);
    this.fur.color.setRGB(...lift);
  }

  async load() {
    try {
      const model = await loadCreature(`creature_${this.name}`);
      model.template.traverse((o) => {
        const mesh = o as THREE.SkinnedMesh;
        if (!mesh.isMesh) return;
        const m = mesh.material as THREE.MeshStandardMaterial;
        const kind = m.name.slice(this.name.length + 1);
        if (kind === 'fur' || kind === 'skin') m.color.setRGB(...this.lift);
        if (kind === 'fur') {
          m.onBeforeCompile = addCoatGlow;
          m.customProgramCacheKey = () => 'companion-skin';
        }
        if (kind === 'eye') {
          // a little light of its own, so the eyes never go dead in shadow
          m.emissive.set(0x261305);
          m.emissiveIntensity = 0.55;
        }
        if (kind === 'glint') m.emissiveIntensity = 1.4;
        if (kind === 'glow') this.glows.push({ m, day: 0.35, night: 1.5 });
        if (kind === 'web') {
          // light comes through the thin membranes
          m.side = THREE.DoubleSide;
          m.transparent = true;
          m.opacity = 0.88;
          m.emissive.set(0x0b2a28);
        }
        if (kind === 'sail') {
          m.side = THREE.DoubleSide;
          m.emissive.set(0x2a1004);
        }
        if (kind === 'hair') m.side = THREE.DoubleSide;
      });
      this.model = model;
    } catch (e) {
      console.warn(`${this.name} model failed`, e);
    }
  }

  private dress(root: THREE.Object3D): THREE.SkinnedMesh[] {
    const skins: THREE.SkinnedMesh[] = [];
    root.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (mesh.isSkinnedMesh && (mesh.material as THREE.Material).name === `${this.name}_fur`)
        skins.push(mesh);
    });
    return skins.map((skin) => furShells(skin, this.fur, this.count));
  }

  /** For the loading warm-up (skinned and instanced shaders). */
  standIns(): THREE.Object3D[] {
    if (!this.model) return [];
    const root = cloneSkinned(this.model.template);
    this.dress(root);
    return [root];
  }

  spawn(group: THREE.Group, first: string): Creature | null {
    if (this.body || !this.model) return this.body;
    const body = new Creature(this.model, 1, this.layered);
    this.shells = this.dress(body.root);
    group.add(body.root);
    body.play(first);
    return (this.body = body);
  }

  /** Where a point of the model at rest is now, riding the head bone (written into `out`). */
  atHead(rest: THREE.Vector3, out: THREE.Vector3): THREE.Object3D | null {
    const head = this.body?.root.getObjectByName('head');
    if (!head) return null;
    if (!this.onHead) {
      const t = cloneSkinned(this.model!.template);
      t.updateMatrixWorld(true);
      this.onHead = t.getObjectByName('head')!.worldToLocal(rest.clone());
    }
    this.body!.root.updateMatrixWorld(true);
    head.localToWorld(out.copy(this.onHead));
    return head;
  }

  drop() {
    if (!this.body) return;
    this.body.root.removeFromParent();
    this.body.dispose();
    this.body = null;
    this.shells = [];
  }
}

/** Rings spreading on the water and drops thrown up. A small fixed pool, always in the scene. */
class Splashes {
  readonly group = new THREE.Group();
  private rings: {
    mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
    age: number;
    life: number;
    size: number;
  }[] = [];
  private drops: { mesh: THREE.Mesh; v: THREE.Vector3; age: number; floor: number }[] = [];
  private nextRing = 0;
  private nextDrop = 0;
  private rand = rng(9091);

  constructor() {
    const ring = new THREE.RingGeometry(0.92, 1, 56).rotateX(-Math.PI / 2);
    for (let i = 0; i < 10; i++) {
      const mesh = new THREE.Mesh(
        ring,
        new THREE.MeshBasicMaterial({ color: 0x9fbcb2, transparent: true, depthWrite: false, opacity: 0 }),
      );
      mesh.visible = false;
      this.rings.push({ mesh, age: 0, life: 1, size: 1 });
      this.group.add(mesh);
    }
    const bead = new THREE.SphereGeometry(0.012, 6, 4);
    const water = new THREE.MeshBasicMaterial({ color: 0xaecbc2, transparent: true, opacity: 0.8 });
    for (let i = 0; i < 48; i++) {
      const mesh = new THREE.Mesh(bead, water);
      mesh.visible = false;
      this.drops.push({ mesh, v: new THREE.Vector3(), age: 0, floor: 0 });
      this.group.add(mesh);
    }
  }

  standIns(): THREE.Object3D[] {
    return [this.rings[0].mesh.clone(), this.drops[0].mesh.clone()];
  }

  add(x: number, y: number, z: number, big: boolean) {
    for (let i = 0; i < (big ? 3 : 2); i++) {
      const r = this.rings[this.nextRing++ % this.rings.length];
      r.age = -i * 0.18;
      r.life = big ? 1.5 : 1;
      r.size = (big ? 1.7 : 0.8) * (1 - i * 0.22);
      r.mesh.position.set(x, y + 0.02, z);
    }
    for (let i = 0; i < (big ? 22 : 8); i++) {
      const d = this.drops[this.nextDrop++ % this.drops.length];
      const a = this.rand() * Math.PI * 2;
      const out = this.rand() * (big ? 1.3 : 0.6);
      d.v.set(Math.cos(a) * out, (big ? 2.2 : 1.2) + this.rand() * 1.4, Math.sin(a) * out);
      d.mesh.position.set(x + Math.cos(a) * 0.15, y, z + Math.sin(a) * 0.15);
      d.mesh.scale.setScalar(0.5 + this.rand());
      d.mesh.visible = true;
      d.age = 0;
      d.floor = y - 0.05;
    }
  }

  update(dt: number) {
    for (const r of this.rings) {
      if (!r.life || (r.age += dt) > r.life) {
        r.mesh.visible = false;
        continue;
      }
      const u = Math.max(0, r.age / r.life);
      r.mesh.visible = r.age >= 0;
      r.mesh.scale.setScalar(0.12 + r.size * (1 - (1 - u) ** 2));
      r.mesh.material.opacity = 0.45 * (1 - u);
    }
    for (const d of this.drops) {
      if (!d.mesh.visible) continue;
      d.v.y -= 9.8 * dt;
      d.mesh.position.addScaledVector(d.v, dt);
      d.age += dt;
      if (d.mesh.position.y < d.floor || d.age > 2) d.mesh.visible = false;
    }
  }
}

/** A heap of finds in a crate or basket: two layers, turned every which way. */
function heap(into: THREE.Group, at: { x: number; y: number; z: number }, finds: readonly string[]) {
  into.clear();
  finds.forEach((id, i) => {
    const o = itemObject(id, i);
    const size = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
    o.scale.setScalar(0.13 / Math.max(size.x, size.y, size.z, 0.01));
    // small things in a crate or basket need no shadows of their own
    o.traverse((part) => (part.castShadow = false));
    o.rotation.y = i * 2.4;
    o.position.set(
      at.x + ((i % 3) - 1) * 0.11,
      at.y + Math.floor(i / 4) * 0.07,
      at.z + ((i % 4) - 1.5) * 0.065,
    );
    into.add(o);
  });
}

export class CompanionFx {
  readonly group = new THREE.Group();
  private skerry = new Animal('skerry', 9, 760, 0.45, ['neck', 'head'], [1.45, 1.6, 1.9]);
  private sail = new Animal('skimsail', 10, 620, 0.9, ['neck', 'head']);
  private splashes = new Splashes();
  private shades = [shadeMesh(), shadeMesh()];
  private crate = new THREE.Group();
  private crateKey = '';
  private basket = new THREE.Group();
  private basketKey = '';
  private carried = new THREE.Group();
  private carriedId = '';
  private sounds: CompanionSound[] = [];
  private rand = rng(3109);
  private seal = {
    pos: new THREE.Vector3(),
    yaw: 0,
    placed: false,
    mode: '' as SkerryMode | '',
    idle: 'stand',
    left: 3,
    shake: 0,
    wet: false,
    /** seconds since it came up from a dive (counts down), and how far it is through a roll */
    under: 0,
    spin: 0,
    spinIn: 9,
    /** seconds left of a clip that plays through: scratching, stretching */
    busy: 0,
    rig: null as SkerryRig | null,
    pitch: new Spring(60, 13),
    roll: 0,
    turn: 0,
    pace: 0,
    vy: 0,
    depth: 0,
    swum: 0,
    gaze: 0,
    voice: 0,
  };
  private bird = {
    pos: new THREE.Vector3(),
    yaw: 0,
    placed: false,
    mode: '' as SailMode | '',
    idle: 'perch',
    left: 6,
    /** seconds left of a clip that plays through before anything else: greeting, stretching, sitting down */
    busy: 0,
    /** it has just flown to you: it says hello once it has sat down */
    came: false,
    /** its haunches are down */
    sat: true,
    rig: null as SkimsailRig | null,
    roll: 0,
    pitch: new Spring(70, 14),
    /** the ground under it, eased */
    rise: 0,
    gaze: 0,
    turn: 0,
    pace: 0,
  };

  constructor() {
    this.group.name = 'companions';
    for (const s of this.shades) s.visible = false;
    this.group.add(this.splashes.group, this.crate, this.basket, this.carried, ...this.shades);
  }

  async load() {
    await Promise.all([this.skerry.load(), this.sail.load()]);
  }

  standIns(): THREE.Object3D[] {
    const shade = new THREE.Mesh(this.shades[0].geometry, this.shades[0].material);
    return [...this.skerry.standIns(), ...this.sail.standIns(), ...this.splashes.standIns(), shade];
  }

  private say(id: CompanionSoundId, at: THREE.Vector3) {
    this.sounds.push({ id, pos: [at.x, at.y + 0.2, at.z] });
  }

  splash(x: number, y: number, z: number, big = false) {
    this.splashes.add(x, y, z, big);
  }

  update(
    skerry: SkerryView | null,
    sail: SailView | null,
    dt: number,
    night: boolean,
    player: THREE.Vector3,
    eye: THREE.Vector3,
  ): CompanionSound[] {
    this.sounds.length = 0;
    this.splashes.update(dt);
    this.updateSkerry(skerry, dt, night, player, eye);
    this.updateSail(sail, dt, night, player, eye);
    return this.sounds;
  }

  private updateSkerry(
    v: SkerryView | null,
    dt: number,
    night: boolean,
    player: THREE.Vector3,
    eye: THREE.Vector3,
  ) {
    const s = this.seal;
    const shade = this.shades[0];
    if (!v) {
      this.skerry.drop();
      s.rig = null;
      this.crate.clear();
      this.crateKey = '';
      this.hold(undefined);
      shade.visible = false;
      s.placed = false;
      return;
    }
    const key = `${v.crate.x},${v.crate.y},${v.crate.z}:${v.crate.finds.join()}`;
    if (key !== this.crateKey) {
      this.crateKey = key;
      heap(this.crate, v.crate, v.crate.finds);
    }
    const b = this.skerry.spawn(this.group, 'stand');
    if (!b) return;

    const rig = (s.rig ??= new SkerryRig(b.root));
    if (!s.placed || Math.hypot(v.x - s.pos.x, v.z - s.pos.z) > 4) {
      s.placed = true;
      s.pos.set(v.x, v.y, v.z);
      s.yaw = v.yaw;
      s.wet = v.wet;
      rig.forget();
    }
    const was = { x: s.pos.x, y: s.pos.y, z: s.pos.z, yaw: s.yaw };
    const k = 1 - Math.exp(-dt * 16);
    s.pos.x += (v.x - s.pos.x) * k;
    s.pos.z += (v.z - s.pos.z) * k;
    s.pos.y += (v.y - s.pos.y) * (1 - Math.exp(-dt * 14));
    s.yaw += angleTo(s.yaw, v.yaw) * (1 - Math.exp(-dt * 7));
    if (dt > 0) {
      const ease = Math.min(1, dt * 9);
      s.turn += (clamp(angleTo(was.yaw, s.yaw) / dt, 4) - s.turn) * ease;
      s.pace += (Math.hypot(s.pos.x - was.x, s.pos.z - was.z) / dt - s.pace) * ease;
      s.vy += ((s.pos.y - was.y) / dt - s.vy) * ease;
    }

    const entered = v.mode !== s.mode;
    const from = s.mode;
    s.mode = v.mode;
    if (entered && v.mode === 'pet') this.say('skerry-coo', s.pos);
    // out of the water, it shakes itself as soon as it stops
    if (s.wet && !v.wet) s.shake = b.duration('shake') + 0.3;
    if (v.wet) s.shake = 0;
    s.wet = v.wet;
    if (v.speed <= 0.05) s.shake = Math.max(0, s.shake - dt);
    s.busy = Math.max(0, s.busy - dt);
    if (from === 'dive' && entered) s.under = 1;
    s.under = Math.max(0, s.under - dt);

    let lift = 0;
    const moving = v.speed > 0.05;
    const swimming = v.wet && moving && v.mode !== 'dive';
    if (moving || v.wet || (v.mode !== 'rest' && v.mode !== 'wait')) s.busy = 0;
    if (s.vy < -2 && !v.wet) playOnce(b, 'dive', 0.15);
    else if (v.mode === 'dive') {
      playOnce(b, 'dive', 0.3);
      lift = -Math.min(1.9, Math.max(0, v.t - 0.45) ** 1.4 * 1.3);
    } else if (v.mode === 'slap') {
      b.play('slap', { fade: 0.35, at: v.t % b.duration('slap') });
      lift = 0.02;
    } else if (v.mode === 'pet') {
      if (v.wet) b.play('bob', { fade: 0.35 });
      else playOnce(b, 'pet', 0.3);
    } else if (v.mode === 'call') b.play(v.wet ? 'bob' : 'call', { fade: 0.25 });
    else if (moving) {
      if (v.wet) b.play('swim', { rate: Math.max(0.6, Math.min(1.9, v.speed / SEAL.swim)), fade: 0.35 });
      else b.play('slide', { rate: Math.max(0.5, v.speed / SEAL.slide), fade: 0.2 });
    } else if (v.wet) b.play('bob', { fade: 0.5 });
    else if (s.shake > 0 && s.shake <= b.duration('shake')) playOnce(b, 'shake', 0.2);
    else if (s.busy <= 0) {
      s.left -= dt;
      if (s.left <= 0 || (entered && v.mode !== 'rest')) {
        const r = this.rand();
        const dozy = v.mode === 'rest' && Math.hypot(player.x - s.pos.x, player.z - s.pos.z) > 6;
        const own = pickWeighted(
          [
            ['stand', 45],
            ['look', 17],
            ['scratch', 20],
            ['banana', 18],
          ],
          this.rand(),
        );
        s.idle = dozy && (night || r < 0.25) ? 'sleep' : own;
        if (entered) s.idle = 'stand';
        s.left =
          s.idle === 'sleep'
            ? 12 + this.rand() * (night ? 16 : 5)
            : s.idle === 'stand'
              ? 4 + this.rand() * 6
              : b.duration(s.idle);
        if (s.idle === 'scratch' || s.idle === 'banana') {
          s.busy = b.duration(s.idle);
          s.left = 0;
          b.play(s.idle, { once: true, fade: 0.35 });
          s.idle = 'stand';
        }
      }
      if (v.mode === 'wait' && s.idle === 'sleep') s.idle = 'stand';
      if (s.busy <= 0) b.play(s.idle, { fade: s.idle === 'sleep' ? 0.9 : 0.35 });
    }

    // swimming, it runs just under and comes up to breathe; now and then it rolls right over, as seals do
    s.swum = swimming ? s.swum + dt : 0;
    const under = swimming ? -0.03 - 0.17 * Math.sin(Math.min(Math.PI, (s.swum % 5.5) * 0.75)) ** 2 : 0;
    const rising = s.under > 0 ? -1.5 * s.under ** 2 : 0;
    const depth = under + rising;
    const dive = dt > 0 ? (depth - s.depth) / dt : 0;
    s.depth = depth;
    if (swimming && s.pace > 1.5) {
      s.spinIn -= dt;
      if (s.spinIn <= 0 && Math.abs(s.turn) < 0.5) {
        s.spin = 1;
        s.spinIn = 10 + this.rand() * 14;
      }
    }
    s.spin = Math.max(0, s.spin - dt / 1.5);
    const over = s.spin * s.spin * (3 - 2 * s.spin) * Math.PI * 2;

    let tilt = 0;
    let lean: number;
    if (v.wet) {
      // it goes where its nose points, and rolls its belly out of the turn
      if (swimming) tilt = clamp(-Math.atan2(s.vy + dive, Math.max(0.9, s.pace)), 0.9);
      lean = swimming ? clamp(-s.turn * 0.5, 0.95) : 0;
    } else {
      const [pitch, roll] = groundTilt(v.ground, s.pos.x, s.pos.z, s.yaw, 0.7, 0.3);
      // hauling out: the front end goes up over the edge first
      tilt = clamp(pitch - Math.atan2(clamp(s.vy, 3), 1.4) * (s.vy > 0.6 ? 0.7 : 0), 0.9);
      lean = roll;
    }
    s.roll += (lean - s.roll) * Math.min(1, dt * 5);

    // bobbing, its clip's water line is at the origin; swimming, it rides a little under
    const afloat = b.clip === 'bob' ? v.level - v.y : 0;
    b.root.position.set(s.pos.x, s.pos.y + lift + afloat + depth, s.pos.z);
    b.root.rotation.set(s.pitch.step(tilt, dt), s.yaw, s.roll + over);
    // it turns about its own middle, not about the ground under it
    if (v.wet && b.clip !== 'bob') {
      const middle = AXIS.set(0, 0.145, 0);
      b.root.position.add(middle).sub(MIDDLE.copy(middle).applyEuler(b.root.rotation));
    }
    const dist = Math.hypot(eye.x - s.pos.x, eye.z - s.pos.z);
    b.root.visible = dist < HIDE_BEYOND && !(v.mode === 'dive' && v.t > 1.9);
    for (const f of this.skerry.shells) f.visible = dist < FUR_RANGE;
    if (dt > 0) rig.restore();
    b.update(dt);
    if (dt > 0 && b.root.visible && dist < 60)
      rig.apply(dt, {
        wet: v.wet,
        propped: !['sleep', 'scratch', 'pet', 'shake'].includes(b.clip) && s.busy <= 0,
        still: !v.wet && s.pace < 0.06,
        turn: s.turn,
        speed: s.pace,
        ground: v.ground,
      });

    // it turns its head to you
    const dx = player.x - s.pos.x;
    const dz = player.z - s.pos.z;
    const near = Math.hypot(dx, dz) < 7 && ['stand', 'bob'].includes(b.clip);
    const want = near ? clamp(angleTo(s.yaw, Math.atan2(dx, dz)), 0.9) : clamp(s.turn * 0.3, 0.5);
    s.gaze += (want - s.gaze) * Math.min(1, dt * 4);
    if (dt > 0 && b.root.visible) {
      b.turn('neck', UP, s.gaze * 0.45);
      b.turn('head', UP, s.gaze * 0.55);
    }

    for (const g of this.skerry.glows)
      g.m.emissiveIntensity =
        (night || v.mode === 'dive' ? g.night : g.day) * (0.9 + 0.1 * Math.sin(performance.now() / 500));

    shade.visible = b.root.visible && !v.wet;
    if (shade.visible) {
      shade.position.set(s.pos.x - Math.sin(s.yaw) * 0.05, s.pos.y + 0.008, s.pos.z - Math.cos(s.yaw) * 0.05);
      shade.rotation.set(0, s.yaw, 0);
      shade.scale.set(0.55, 1, 1.05);
      (shade.material as THREE.MeshBasicMaterial).opacity = 0.55;
    }

    this.hold(v.carry);
    const head = v.carry ? this.skerry.atHead(MOUTH, this.carried.position) : null;
    if (head) head.getWorldQuaternion(this.carried.quaternion);
    this.carried.visible = !!head && b.root.visible;

    // wake where it swims
    if (dt > 0 && v.wet && v.speed > 1 && v.mode !== 'dive' && s.depth > -0.12) {
      s.voice -= dt;
      if (s.voice <= 0) {
        s.voice = 0.55;
        this.splashes.add(s.pos.x, v.level, s.pos.z, false);
      }
    }
  }

  /** The find in its mouth. */
  private hold(id: string | undefined) {
    if ((id ?? '') === this.carriedId) return;
    this.carriedId = id ?? '';
    this.carried.clear();
    if (!id) return;
    const o = itemObject(id);
    const size = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
    o.scale.setScalar(0.1 / Math.max(size.x, size.y, size.z, 0.01));
    this.carried.add(o);
  }

  private updateSail(
    v: SailView | null,
    dt: number,
    night: boolean,
    player: THREE.Vector3,
    eye: THREE.Vector3,
  ) {
    const s = this.bird;
    const shade = this.shades[1];
    if (!v) {
      this.sail.drop();
      s.rig = null;
      this.basket.clear();
      this.basketKey = '';
      shade.visible = false;
      s.placed = false;
      return;
    }
    const key = `${v.basket.x},${v.basket.y},${v.basket.z}:${v.basket.finds.join()}`;
    if (key !== this.basketKey) {
      this.basketKey = key;
      heap(this.basket, v.basket, v.basket.finds);
    }
    const b = this.sail.spawn(this.group, 'perch');
    if (!b) return;
    const rig = (s.rig ??= new SkimsailRig(b.root));
    const crouched = v.mode === 'takeoff' || (v.mode === 'loop' && v.t < SAIL_TAKEOFF);
    const flying = !crouched && (v.mode === 'fly' || v.mode === 'loop');
    const jump = Math.hypot(v.x - s.pos.x, v.z - s.pos.z) > 8;
    if (!s.placed || jump) {
      s.placed = true;
      s.pos.set(v.x, v.y, v.z);
      s.yaw = v.yaw;
      s.rise = 0;
      rig.forget();
    }
    const before = { x: s.pos.x, z: s.pos.z, yaw: s.yaw };
    const k = 1 - Math.exp(-dt * 20);
    s.pos.x += (v.x - s.pos.x) * k;
    s.pos.y += (v.y - s.pos.y) * k;
    s.pos.z += (v.z - s.pos.z) * k;
    s.yaw += angleTo(s.yaw, v.yaw) * (1 - Math.exp(-dt * 9));
    if (dt > 0) {
      const ease = Math.min(1, dt * 9);
      s.turn += (clamp(angleTo(before.yaw, s.yaw) / dt, 5) - s.turn) * ease;
      s.pace += (Math.hypot(s.pos.x - before.x, s.pos.z - before.z) / dt - s.pace) * ease;
    }

    const entered = v.mode !== s.mode;
    s.mode = v.mode;
    if (entered && v.mode === 'pet') this.say('skimsail-coo', s.pos);
    this.playSail(b, v, dt, night, player, entered, crouched, flying);

    // it leans into turns: a bank in the air, a cat's lean at a run
    const lean = clamp(-s.turn * (flying ? 0.42 : 0.05 * Math.min(2.5, s.pace)), flying ? 0.75 : 0.3);
    s.roll += (lean - s.roll) * Math.min(1, dt * 6);
    let tilt = 0;
    let rise = 0;
    if (flying) {
      // nose up a little even going down: it falls on its sails. The flare clip rears up by itself
      tilt = b.clip === 'glide' ? clamp(-0.1 - v.climb * 0.06, 0.5) : 0;
    } else if (!crouched || v.mode === 'takeoff') {
      const fx = Math.sin(s.yaw) * 0.1;
      const fz = Math.cos(s.yaw) * 0.1;
      const front = v.ground(s.pos.x + fx, s.pos.z + fz);
      const back = v.ground(s.pos.x - fx, s.pos.z - fz);
      if (Math.abs(front - back) < 0.25) {
        tilt = -Math.atan2(front - back, 0.2) * 0.85;
        rise = clamp((front + back) / 2 - s.pos.y, 0.15);
      }
    }
    s.rise += (rise - s.rise) * Math.min(1, dt * 14);
    b.root.position.set(s.pos.x, s.pos.y + s.rise, s.pos.z);
    b.root.rotation.set(s.pitch.step(tilt, dt), s.yaw, s.roll);
    const dist = Math.hypot(eye.x - s.pos.x, eye.z - s.pos.z);
    b.root.visible = dist < HIDE_BEYOND;
    for (const f of this.sail.shells) f.visible = dist < FUR_RANGE;
    // the parcel shows only while it is carrying something through the air
    const inAir = flying || crouched || v.mode === 'land';
    b.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && (mesh.material as THREE.Material).name === 'skimsail_load')
        mesh.visible = v.carrying && inAir;
    });
    if (dt > 0) rig.restore();
    b.update(dt);

    const dx = player.x - s.pos.x;
    const dz = player.z - s.pos.z;
    const near = Math.hypot(dx, dz) < 7 && ['perch', 'stand', 'walk', 'sitdown'].includes(b.clip);
    const want = near ? clamp(angleTo(s.yaw, Math.atan2(dx, dz)), 1.1) : clamp(s.turn * 0.25, 0.5);
    s.gaze += (want - s.gaze) * Math.min(1, dt * 5);
    if (dt > 0 && b.root.visible) {
      if (dist < 60)
        rig.apply(dt, {
          air: flying,
          still: !flying && s.pace < 0.08,
          turn: s.turn,
          speed: s.pace,
          climb: v.climb,
          ground: v.ground,
        });
      b.turn('neck', UP, s.gaze * 0.4);
      b.turn('head', UP, s.gaze * 0.6);
    }

    shade.visible = b.root.visible && !inAir;
    if (shade.visible) {
      shade.position.set(s.pos.x, s.pos.y + 0.008, s.pos.z);
      shade.rotation.set(0, s.yaw, 0);
      shade.scale.set(0.36, 1, 0.4);
      (shade.material as THREE.MeshBasicMaterial).opacity = 0.6;
    }
  }

  /** What the Skimsail does with itself: which clip, and when it sits, stretches and sleeps. */
  private playSail(
    b: Creature,
    v: SailView,
    dt: number,
    night: boolean,
    player: THREE.Vector3,
    entered: boolean,
    crouched: boolean,
    flying: boolean,
  ) {
    const s = this.bird;
    s.busy = Math.max(0, s.busy - dt);
    if (crouched || flying || v.mode === 'land' || v.mode === 'walk') {
      s.busy = 0;
      s.sat = false;
      s.left = 0;
    }
    if (v.dest === 'player' && flying) s.came = true;
    if (crouched) playOnce(b, 'launch', 0.12);
    else if (flying) {
      const t = v.mode === 'loop' ? v.t - SAIL_TAKEOFF : v.t;
      const left = (v.mode === 'loop' ? SAIL_LOOP_SECONDS : v.dur) - t;
      if (left < 0.42 && t > 0.3) {
        playOnce(b, 'flare', 0.14);
      } else if (t < b.duration('leap')) {
        playOnce(b, 'leap', 0.05);
      } else b.play('glide', { fade: 0.12 });
    } else if (v.mode === 'land') {
      playOnce(b, 'land', 0.08);
    } else if (v.mode === 'walk') {
      const pace = v.speed ?? 0;
      // it does not dither between gaits at the change
      const over = (clip: string, at: number) => pace > at * (b.clip === clip ? 0.85 : 1.1);
      const gait = over('run', 2.3) ? 'run' : over('trot', 0.8) ? 'trot' : pace > 0.06 ? 'walk' : 'stand';
      if (gait === 'stand') b.play('stand', { fade: 0.25 });
      else {
        // the same foot carries on from one gait into the next
        const at = b.clip in GAITS ? b.phase * b.duration(gait) : 0;
        b.play(gait, { rate: Math.max(0.45, pace / GAITS[gait]), fade: 0.2, at });
      }
    } else if (v.mode === 'pet') {
      s.busy = 0;
      s.sat = true;
      if (entered) b.play('pet', { once: true, fade: 0.3 });
    } else if (s.busy > 0) {
      // let it finish
    } else if (!s.sat) {
      s.sat = true;
      s.busy = b.duration('sitdown');
      b.play('sitdown', { once: true, fade: 0.2 });
      s.left = 0;
      s.idle = v.mode === 'wait' && s.came ? 'greet' : 'perch';
      s.came = false;
    } else {
      s.left -= dt;
      if (s.idle === 'greet') {
        s.idle = 'perch';
        s.left = 4 + this.rand() * 4;
        s.busy = b.duration('greet');
        b.play('greet', { once: true, fade: 0.25 });
        return;
      }
      if (s.left <= 0) {
        const r = this.rand();
        const dozy = v.mode === 'perch' && Math.hypot(player.x - s.pos.x, player.z - s.pos.z) > 6;
        s.idle = dozy && (night || r < 0.2) ? 'sleep' : r < 0.62 ? 'perch' : r < 0.86 ? 'preen' : 'stretch';
        s.left =
          s.idle === 'sleep' ? 16 + this.rand() * 14 : b.duration(s.idle) * (s.idle === 'perch' ? 2 : 1);
      }
      if (v.mode === 'wait' && s.idle === 'sleep') s.idle = 'perch';
      if (s.idle === 'stretch') {
        // up, a long stretch, and down again
        s.busy = b.duration('stretch');
        s.sat = false;
        b.play('stretch', { once: true, fade: 0.45 });
      } else b.play(s.idle, { fade: s.idle === 'sleep' ? 0.9 : 0.35 });
    }
  }

  /** tests: what is being shown */
  debug() {
    const of = (a: Animal) =>
      a.body
        ? {
            clip: a.body.clip,
            x: a.body.root.position.x,
            y: a.body.root.position.y,
            z: a.body.root.position.z,
            yaw: a.body.root.rotation.y,
            fur: a.shells.length,
            visible: a.body.root.visible,
          }
        : null;
    return {
      skerry: of(this.skerry),
      skimsail: of(this.sail),
      flippers: (ground: (x: number, z: number) => number) => this.seal.rig?.paws(ground),
      paws: (ground: (x: number, z: number) => number) => this.bird.rig?.paws(ground),
    };
  }
}
