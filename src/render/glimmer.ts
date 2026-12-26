/**
 * Glimmer (sim/pet.ts decides what it does; art/tools/creature_glimmer.py makes the rigged model and its clips). This
 * draws it: shell fur over the skinned body, the clips that go with what it is doing, and a live layer on top (head
 * following the player, blinking, ears and tail on springs), the find in its mouth, the pile in its nest, the glow of
 * its tail light and spots, and its voice.
 */
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { TROT, WALK, type PetMode } from '../sim/pet';
import {
  Creature,
  Spring,
  angleTo,
  clamp,
  groundTilt,
  loadCreature,
  rng,
  type CreatureModel,
} from './creature';
import { itemObject } from './itemmodels';

export interface GlimmerView {
  x: number;
  y: number;
  z: number;
  yaw: number;
  mode: PetMode;
  speed: number;
  /** seconds in this mode */
  t: number;
  carry?: string;
  boost: number;
  /** the nest, and what lies in it (one entry a slot) */
  nest: { x: number; y: number; z: number; finds: string[] };
}

export type GlimmerSoundId =
  'glimmer-yip' | 'glimmer-snuffle' | 'glimmer-warble' | 'glimmer-hum' | 'glimmer-step';
export interface GlimmerSound {
  id: GlimmerSoundId;
  pos: [number, number, number];
  dist: number;
}

/** How many shells the fur is drawn with. */
const SHELLS = 16;
/** Past this the fur is not worth drawing: the coloured skin under it looks the same. */
const FUR_RANGE = 28;
const HIDE_BEYOND = 110;
/** Its clips' ground speed: walk and trot as the sim's, the gallop as it was authored. */
const RUN_CLIP = 6;
/** The mouth, in the model's own space at rest (+z forward). */
const MOUTH = new THREE.Vector3(0, 0.374, 0.292);
const LAYERED = [
  'neck',
  'head',
  'lid-1',
  'lid1',
  'ear-1',
  'ear1',
  'eartip-1',
  'eartip1',
  'tail1',
  'tail2',
  'tail3',
  'lantern',
];
/**
 * A soft patch of shade under it, so it stands and sits on the ground at every quality: Low has no sun shadows, and the
 * others' are too coarse for something this small.
 */
function shadeMesh(): THREE.Mesh {
  const N = 32;
  const px = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const r = Math.min(1, Math.hypot(x - (N - 1) / 2, y - (N - 1) / 2) / (N / 2 - 1));
      px[(y * N + x) * 4 + 3] = 255 * (1 - r * r) ** 2;
    }
  const map = new THREE.DataTexture(px, N, N);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: 0x2c1004,
      fog: false,
      map,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }),
  );
  mesh.rotation.order = 'YXZ';
  return mesh;
}
const UP = new THREE.Vector3(0, 1, 0);
const hipsAt = new THREE.Vector3();
const chestAt = new THREE.Vector3();
const side = new THREE.Vector3();
const forward = new THREE.Vector3();

/** A little of its own light in the coat, so it never turns into a black shape after dark. */
const coatGlow = { value: 0 };
function addCoatGlow(shader: { uniforms: Record<string, THREE.IUniform>; fragmentShader: string }) {
  shader.uniforms.uCoatGlow = coatGlow;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float uCoatGlow;')
    .replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uCoatGlow;',
    );
}

/** Fur as shells: the skin drawn again, a little further out each time, keeping only the dots where hairs pass. */
function furMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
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
float shell = ( float( gl_InstanceID ) + 1.0 ) / ${SHELLS}.0;
// hairs stand out at the root and lie over towards the lie of the coat at the tip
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
vec3 cell = vRoot * 520.0;
vec3 id = floor( cell );
float tall = 0.35 + 0.65 * furHash( id );
// far off the hairs are smaller than a pixel: thin them evenly instead of letting them sparkle
float blur = smoothstep( 0.6, 1.6, length( fwidth( cell ) ) );
float thick = mix( 0.78 * ( 1.0 - 0.7 * vShell / tall ), 0.62 - 0.3 * vShell, blur );
if ( vShell > mix( tall, 0.8, blur ) || length( fract( cell ) - 0.5 ) > thick ) discard;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
diffuseColor.rgb *= mix( 0.74, 1.22, vShell ) * ( 0.92 + 0.16 * furHash( floor( vRoot * 520.0 ) + 7.0 ) );`,
      );
  };
  m.customProgramCacheKey = () => 'glimmer-fur';
  return m;
}

export class GlimmerFx {
  readonly group = new THREE.Group();
  private model: CreatureModel | null = null;
  private body: Creature | null = null;
  private shells: THREE.SkinnedMesh[] = [];
  private fur = furMaterial();
  private glows: { m: THREE.MeshStandardMaterial; k: number }[] = [];
  /** the tail light: always in the scene, so no material ever has to compile for it */
  private light = new THREE.PointLight(0xffa445, 0, 7, 2);
  private carried = new THREE.Group();
  private carriedId = '';
  private pile = new THREE.Group();
  private pileKey = '';
  private sounds: GlimmerSound[] = [];
  private rand = rng(4177);
  private clock = 0;
  private pos = new THREE.Vector3();
  private yaw = 0;
  private placed = false;
  private lastMode: PetMode | null = null;
  private idle = { act: 'stand', left: 4 };
  private waking = 0;
  private spinAngle = 0;
  private gaze = { yaw: 0, pitch: 0 };
  private blink = { left: 2, t: 1 };
  private ears = [new Spring(120, 9), new Spring(120, 9)];
  private tips = [new Spring(80, 5), new Spring(80, 5)];
  private tail = new Spring(45, 5);
  private hang = new Spring(30, 2.2);
  private flick = [3, 5];
  private voice = 4;
  private stepped = 0;
  private lift = 0;
  private shade = shadeMesh();

  constructor(private ground: (x: number, z: number) => number) {
    this.group.name = 'glimmer';
    this.shade.visible = false;
    this.group.add(this.light, this.carried, this.pile, this.shade);
  }

  /** Glimmer, its fur and light, for the loading warm-up (skinned and instanced shaders). */
  standIns(): THREE.Object3D[] {
    if (!this.model) return [];
    const root = cloneSkinned(this.model.template);
    this.dress(root);
    // its finds as plain meshes (the ground items' warm-up only covers instanced ones)
    return [
      root,
      new THREE.Mesh(this.shade.geometry, this.shade.material),
      ...['scrap', 'silica', 'clay', 'alloy', 'water_crystal', 'seed'].map((id) => itemObject(id)),
    ];
  }

  async load() {
    try {
      const model = await loadCreature('creature_glimmer');
      model.template.traverse((o) => {
        const mesh = o as THREE.SkinnedMesh;
        if (!mesh.isMesh) return;
        const m = mesh.material as THREE.MeshStandardMaterial;
        if (m.name === 'glimmer_fur') {
          m.onBeforeCompile = addCoatGlow;
          m.customProgramCacheKey = () => 'glimmer-skin';
        }
        if (m.name === 'glimmer_glow') this.glows.push({ m, k: 0.9 });
        if (m.name === 'glimmer_lantern') this.glows.push({ m, k: 1.5 });
        if (m.name === 'glimmer_glint') m.emissiveIntensity = 1.4;
        if (m.name === 'glimmer_eye') {
          // a little light of its own, so the eyes never go dead in shadow
          m.emissive.set(0x2a1606);
          m.emissiveIntensity = 0.6;
        }
      });
      this.model = model;
    } catch (e) {
      console.warn('Glimmer model failed', e);
    }
  }

  /** Put the fur shells over the furry skin. */
  private dress(root: THREE.Object3D): THREE.SkinnedMesh[] {
    const skins: THREE.SkinnedMesh[] = [];
    root.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (mesh.isSkinnedMesh && (mesh.material as THREE.Material).name === 'glimmer_fur') skins.push(mesh);
    });
    return skins.map((skin) => {
      const g = new THREE.InstancedBufferGeometry();
      g.index = skin.geometry.index;
      for (const [name, a] of Object.entries(skin.geometry.attributes)) g.setAttribute(name, a);
      g.instanceCount = SHELLS;
      const shell = new THREE.SkinnedMesh(g, this.fur);
      shell.bind(skin.skeleton, skin.bindMatrix);
      shell.position.copy(skin.position);
      shell.quaternion.copy(skin.quaternion);
      shell.scale.copy(skin.scale);
      shell.receiveShadow = true;
      shell.frustumCulled = false;
      skin.parent!.add(shell);
      return shell;
    });
  }

  private spawn(): Creature | null {
    if (!this.model) return null;
    const body = new Creature(this.model, 1, LAYERED);
    if (!body.has('stand') || !body.has('walk')) return null;
    this.shells = this.dress(body.root);
    this.group.add(body.root);
    body.play('stand');
    return body;
  }

  private drop() {
    if (!this.body) return;
    this.body.dispose();
    this.shade.visible = false;
    this.group.remove(this.body.root);
    for (const s of this.shells) s.geometry.dispose();
    this.shells = [];
    this.body = null;
    this.placed = false;
  }

  private say(id: GlimmerSoundId, dist: number) {
    this.sounds.push({ id, pos: [this.pos.x, this.pos.y + 0.35, this.pos.z], dist });
  }

  /** Which clip goes with what it is doing. */
  private clip(v: GlimmerView, dt: number) {
    const b = this.body!;
    const moving = v.speed > 0.05;
    if (v.mode !== this.lastMode) {
      if (this.lastMode === 'sleep' && v.mode === 'rest') this.waking = b.duration('bow');
      this.idle.left = 0;
      this.idle.act = v.mode === 'rest' ? 'sit' : 'stand';
    }
    this.waking = Math.max(0, this.waking - dt);
    if (moving) {
      this.waking = 0;
      if (v.speed > TROT * 1.5) b.play('run', { fade: 0.18, rate: clamp(v.speed / RUN_CLIP, 1.3) });
      else if (v.speed > WALK * 1.5) b.play('trot', { fade: 0.18, rate: v.speed / TROT });
      else b.play('walk', { fade: 0.25, rate: v.speed / WALK });
      return;
    }
    if (this.waking > 0) return b.play('bow', { fade: 0.4, once: true });
    switch (v.mode) {
      case 'sleep':
        return b.play('sleep', { fade: 0.9 });
      case 'sniff':
        return b.play('sniff', { fade: 0.3 });
      case 'dig':
        return b.play('dig', { fade: 0.25 });
      case 'drop':
        return b.play('drop', { fade: 0.15, once: true });
      case 'spin':
        return b.play('bounce', { fade: 0.15 });
      case 'petted':
        return b.play('pet', { fade: 0.3 });
      case 'belly':
        return b.play('belly', { fade: 0.2, once: true });
      case 'watch':
      case 'guard':
        return b.play('sit', { fade: 0.5 });
      case 'rest': {
        this.idle.left -= dt;
        if (this.idle.left <= 0) {
          const r = this.rand();
          // curl of the day: mostly sits and lies about, now and then a scratch or a shake
          this.idle.act =
            this.idle.act === 'scratch' || this.idle.act === 'shake'
              ? 'sit'
              : r < 0.36
                ? 'sit'
                : r < 0.68
                  ? 'lie'
                  : r < 0.86
                    ? 'stand'
                    : r < 0.93
                      ? 'scratch'
                      : 'shake';
          const once = this.idle.act === 'scratch' || this.idle.act === 'shake';
          this.idle.left = once ? b.duration(this.idle.act) : 6 + this.rand() * 10;
          return b.play(this.idle.act, { fade: once ? 0.3 : 0.6, once });
        }
        const once = this.idle.act === 'scratch' || this.idle.act === 'shake';
        if (!once) b.play(this.idle.act, { fade: 0.6 });
        return;
      }
      default:
        return b.play('stand', { fade: 0.35 });
    }
  }

  private carry(id: string | undefined) {
    if ((id ?? '') === this.carriedId) return;
    this.carriedId = id ?? '';
    this.carried.clear();
    if (!id) return;
    const o = itemObject(id);
    const box = new THREE.Box3().setFromObject(o);
    const size = box.getSize(new THREE.Vector3());
    o.scale.setScalar(0.085 / Math.max(size.x, size.y, size.z, 0.01));
    box.setFromObject(o);
    o.position.sub(box.getCenter(new THREE.Vector3()));
    this.carried.add(o);
  }

  /** What it has brought home, heaped against one side of the nest. */
  private heap(nest: GlimmerView['nest']) {
    const key = `${nest.x},${nest.y},${nest.z}:${nest.finds.join()}`;
    if (key === this.pileKey) return;
    this.pileKey = key;
    this.pile.clear();
    nest.finds.forEach((id, i) => {
      const o = itemObject(id, i);
      const box = new THREE.Box3().setFromObject(o);
      const size = box.getSize(new THREE.Vector3());
      o.scale.setScalar(0.072 / Math.max(size.x, size.y, size.z, 0.01));
      o.rotation.y = i * 2.4;
      // round the back of the nest, inside the woven wall
      const a = Math.PI * (0.75 + (i % 6) * 0.14);
      const r = 0.222 - (i >= 6 ? 0.03 : 0);
      o.position.set(
        nest.x + Math.sin(a) * r,
        nest.y + 0.058 + (i >= 6 ? 0.03 : 0),
        nest.z + Math.cos(a) * r,
      );
      this.pile.add(o);
    });
  }

  update(
    v: GlimmerView | null,
    dt: number,
    night: boolean,
    player: THREE.Vector3,
    eye: THREE.Vector3,
  ): GlimmerSound[] {
    this.sounds.length = 0;
    if (!v) {
      this.drop();
      this.pile.clear();
      this.pileKey = '';
      this.carry(undefined);
      this.light.intensity = 0;
      return this.sounds;
    }
    this.body ??= this.spawn();
    const b = this.body;
    if (!b) return this.sounds;
    this.clock += dt;
    this.heap(v.nest);

    // follow the sim a touch softly, so its sharp path corners read as turns
    if (!this.placed || Math.hypot(v.x - this.pos.x, v.z - this.pos.z) > 3) {
      this.placed = true;
      this.pos.set(v.x, v.y, v.z);
      this.yaw = v.yaw;
    }
    const k = 1 - Math.exp(-dt * 18);
    this.pos.x += (v.x - this.pos.x) * k;
    this.pos.z += (v.z - this.pos.z) * k;
    this.pos.y += (v.y - this.pos.y) * (1 - Math.exp(-dt * 10));
    const turned = angleTo(this.yaw, v.yaw);
    this.yaw += turned * (1 - Math.exp(-dt * 9));

    const dist = Math.hypot(eye.x - this.pos.x, eye.z - this.pos.z);
    b.root.visible = dist < HIDE_BEYOND;
    for (const s of this.shells) s.visible = dist < FUR_RANGE;

    this.clip(v, dt);
    const entered = v.mode !== this.lastMode;
    const from = this.lastMode;
    this.lastMode = v.mode;

    // the happy spin goes round on the spot; asleep it lies turned a little in its nest
    this.spinAngle = v.mode === 'spin' && v.speed < 0.05 ? this.spinAngle + dt * 5.2 : 0;
    const yaw = this.yaw + this.spinAngle;
    const slope = groundTilt(this.ground, this.pos.x, this.pos.z, yaw, 0.4, 0.2);
    const [pitch, roll] = v.mode === 'sleep' || v.mode === 'belly' ? [0, 0] : slope;
    // on a floor or in the nest the ground under them does not matter
    const onGround = Math.abs(this.ground(this.pos.x, this.pos.z) - this.pos.y) < 0.08 ? 1 : 0;
    b.root.position.copy(this.pos);
    b.root.rotation.set(pitch * onGround, yaw, roll * onGround * 0.6);
    b.update(dt);

    if (dt > 0 && b.root.visible) this.layer(v, dt, yaw, turned, player);

    this.shadeUnder(b.root, slope[0] * onGround, yaw, slope[1] * onGround);

    // the find in its mouth rides with its head
    this.carry(v.carry);
    const head = b.root.getObjectByName('head');
    if (head && v.carry) {
      b.root.updateMatrixWorld(true);
      this.carried.position.copy(this.mouthAt(head));
      head.getWorldQuaternion(this.carried.quaternion);
    }

    coatGlow.value += ((night ? 0.16 : 0.03) - coatGlow.value) * Math.min(1, dt * 2);
    // glow: soft by day, warm and bright after dark, an ember while it sleeps, brighter after a treat
    const want = v.mode === 'sleep' ? 0.3 : (night ? 1 : 0.45) * (v.boost > 0 ? 1.5 : 1);
    this.lift += (want - this.lift) * (1 - Math.exp(-dt * 2));
    for (const g of this.glows)
      g.m.emissiveIntensity = g.k * this.lift * (1 + 0.06 * Math.sin(this.clock * 2.3));
    const lamp = b.root.getObjectByName('lantern');
    if (lamp) {
      lamp.getWorldPosition(this.light.position);
      this.light.position.y -= 0.05;
    }
    this.light.intensity = b.root.visible ? (night ? 1.6 : 0.15) * this.lift : 0;

    if (dt > 0) this.voices(v, dt, dist, entered, from);
    return this.sounds;
  }

  /** Lay the shade under its body, from hips to chest: darker the lower it is. */
  private shadeUnder(root: THREE.Object3D, pitch: number, yaw: number, roll: number) {
    const hips = root.getObjectByName('hips');
    const chest = root.getObjectByName('chest');
    // in the nest the woven wall does the shading
    this.shade.visible = root.visible && !!hips && !!chest && this.body!.clip !== 'sleep';
    if (!hips || !chest || !this.shade.visible) return;
    root.updateMatrixWorld(true);
    root.worldToLocal(hips.getWorldPosition(hipsAt));
    root.worldToLocal(chest.getWorldPosition(chestAt));
    const low = 1 - Math.min(1, Math.max(0, (Math.min(hipsAt.y, chestAt.y) - 0.06) / 0.2));
    this.shade.scale.set(0.3 + 0.06 * low, 1, Math.abs(chestAt.z - hipsAt.z) + 0.36 + 0.16 * low);
    hipsAt.add(chestAt).multiplyScalar(0.5).setY(0.008);
    hipsAt.z += 0.05 * low;
    this.shade.position.copy(root.localToWorld(hipsAt));
    this.shade.rotation.set(pitch, yaw, roll);
    (this.shade.material as THREE.MeshBasicMaterial).opacity = 0.5 + 0.25 * low;
  }

  private rest = new WeakMap<THREE.Object3D, THREE.Vector3>();
  /** Where the mouth is now: its place on the head bone, worked out once from the model at rest. */
  private mouthAt(head: THREE.Object3D): THREE.Vector3 {
    let local = this.rest.get(head);
    if (!local) {
      const t = cloneSkinned(this.model!.template);
      t.updateMatrixWorld(true);
      local = t.getObjectByName('head')!.worldToLocal(MOUTH.clone());
      this.rest.set(head, local);
    }
    return head.localToWorld(local.clone());
  }

  private layer(v: GlimmerView, dt: number, yaw: number, turned: number, player: THREE.Vector3) {
    const b = this.body!;
    const dx = player.x - this.pos.x;
    const dz = player.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    side.set(Math.cos(yaw), 0, -Math.sin(yaw));
    forward.set(Math.sin(yaw), 0, Math.cos(yaw));

    // head follows the player when they are close and it is not busy
    const free = v.mode === 'rest' || v.mode === 'follow' || v.mode === 'watch' || v.mode === 'guard';
    const off = angleTo(yaw, Math.atan2(dx, dz));
    const look = free && d < 7 && Math.abs(off) < 2.1;
    const up = player.y + 1.55 - (this.pos.y + 0.42);
    const k = 1 - Math.exp(-dt * 6);
    this.gaze.yaw += ((look ? clamp(off, 1.1) : 0) - this.gaze.yaw) * k;
    this.gaze.pitch += ((look ? clamp(-Math.atan2(up, Math.max(0.6, d)), 0.75) : 0) - this.gaze.pitch) * k;
    b.aim('neck', yaw, this.gaze.yaw * 0.4, this.gaze.pitch * 0.45);
    b.aim('head', yaw, this.gaze.yaw * 0.45, this.gaze.pitch * 0.5);

    // carrying: head held up, proud
    if (v.mode === 'carry') b.turn('neck', side, -0.14);

    // blinking
    this.blink.left -= dt;
    if (this.blink.left <= 0) {
      this.blink.left = 1.5 + this.rand() * 4.5;
      this.blink.t = 0;
    }
    this.blink.t += dt;
    const shutting = v.mode === 'sleep' || v.mode === 'petted' || v.mode === 'belly';
    if (!shutting && this.blink.t < 0.18) {
      const a = Math.sin((this.blink.t / 0.18) * Math.PI) * 1.2;
      b.turn('lid-1', side, a);
      b.turn('lid1', side, a);
    }

    // ears lag behind turns and bounce with the gait, and flick on their own
    for (let i = 0; i < 2; i++) {
      this.flick[i] -= dt;
      if (this.flick[i] <= 0) {
        this.flick[i] = 2 + this.rand() * 7;
        if (v.mode !== 'sleep') this.ears[i].v += (this.rand() - 0.3) * 4;
      }
      const s = i === 0 ? 1 : -1;
      const bounce = v.speed > 0.05 ? Math.sin(this.clock * (v.speed > 2 ? 16 : 11)) * 0.1 : 0;
      const alert = look && d < 3.5 ? -0.1 : 0;
      const a = this.ears[i].step(alert + bounce + turned * s * 0.3, dt);
      b.turn(`ear${s}`, side, -clamp(a, 0.5));
      b.turn(`eartip${s}`, side, -clamp(this.tips[i].step(a * 0.8, dt) - a * 0.5, 0.5));
    }

    // the tail swings wide of a turn, and wags when the player is near
    const glad = look && d < 4 ? (v.boost > 0 ? 0.42 : 0.28) : 0;
    const wag = glad * Math.sin(this.clock * 9);
    const swing = this.tail.step(clamp(turned * 1.4, 0.6), dt);
    b.turn('tail1', UP, wag + swing);
    b.turn('tail2', UP, wag * 0.6 + swing * 0.5);
    b.turn('tail3', UP, glad * 0.5 * Math.sin(this.clock * 9 - 1.2) + swing * 0.4);
    // the light hangs and sways on its stalk
    const sway = this.hang.step(clamp(v.speed * 0.12, 0.5) + turned, dt);
    b.turn('lantern', forward, clamp(sway - v.speed * 0.1, 0.6));
    b.turn('lantern', side, clamp(sway * 0.5, 0.4));
  }

  private voices(v: GlimmerView, dt: number, dist: number, entered: boolean, from: PetMode | null) {
    if (dist > 30) return;
    if (entered) {
      if (v.mode === 'greet' || (v.mode === 'come' && from !== 'greet')) this.say('glimmer-yip', dist);
      if (v.mode === 'spin' || v.mode === 'belly' || v.mode === 'petted') this.say('glimmer-warble', dist);
      if (v.mode === 'drop') this.say('glimmer-yip', dist);
      this.voice = 0.3;
    }
    this.voice -= dt;
    if (this.voice <= 0) {
      if (v.mode === 'sniff' || v.mode === 'dig') {
        this.say('glimmer-snuffle', dist);
        this.voice = 1.1 + this.rand();
      } else if (v.mode === 'sleep') {
        this.say('glimmer-hum', dist);
        this.voice = 7 + this.rand() * 5;
      } else if (v.mode === 'petted' || v.mode === 'belly') {
        this.say('glimmer-hum', dist);
        this.voice = 2.6;
      } else this.voice = 2;
    }
    // paw pats as it goes
    this.stepped += v.speed * dt;
    const stride = v.speed > 2 ? 0.55 : 0.3;
    if (this.stepped > stride) {
      this.stepped = 0;
      if (dist < 9 && v.speed > 0.05) this.say('glimmer-step', dist);
    }
  }

  /** tests: what is being shown */
  debug() {
    return this.body
      ? {
          clip: this.body.clip,
          x: this.pos.x,
          y: this.pos.y,
          z: this.pos.z,
          yaw: this.yaw,
          fur: this.shells.length,
        }
      : null;
  }
}
