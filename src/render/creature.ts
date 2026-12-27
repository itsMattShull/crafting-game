import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

/**
 * Shared parts of the little animals (render/habitat.ts hoppers, render/coop.ts hens): one skinned model cloned per
 * animal with its authored clips, plus a live layer on top of them so no two moments look the same: heads that follow
 * the player, ears, tails and wattles that lag and bounce on springs, and bodies that lean with the ground.
 */
export interface CreatureModel {
  template: THREE.Object3D;
  clips: THREE.AnimationClip[];
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

export async function loadCreature(file: string): Promise<CreatureModel> {
  const g = await loader.loadAsync(`${import.meta.env.BASE_URL}models/machines/${file}.glb`);
  g.scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
      // leaps and flaps take it well outside its rest bounds
      m.frustumCulled = false;
    }
  });
  return { template: g.scene, clips: g.animations };
}

const UP = new THREE.Vector3(0, 1, 0);

export class Creature {
  readonly root: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private acts = new Map<string, THREE.AnimationAction>();
  private current = '';
  /** bones the live layer turns, with the pose the clips gave them (put back before the clips advance) */
  private bones = new Map<string, { bone: THREE.Object3D; anim: THREE.Quaternion }>();

  constructor(model: CreatureModel, scale: number, layered: readonly string[]) {
    this.root = cloneSkinned(model.template);
    this.root.scale.setScalar(scale);
    this.root.rotation.order = 'YXZ';
    this.mixer = new THREE.AnimationMixer(this.root);
    for (const c of model.clips) this.acts.set(c.name, this.mixer.clipAction(c));
    for (const name of layered) {
      const bone = this.root.getObjectByName(name);
      if (bone) this.bones.set(name, { bone, anim: bone.quaternion.clone() });
    }
  }

  get clip() {
    return this.current;
  }
  /** How far through its clip it is, 0..1. */
  get phase() {
    const a = this.acts.get(this.current);
    return a ? (a.time / a.getClip().duration) % 1 : 0;
  }
  has(name: string) {
    return this.acts.has(name);
  }
  duration(name: string) {
    return this.acts.get(name)?.getClip().duration ?? 1;
  }

  /** Cross-fade to a clip. `once` plays it through and holds the last frame; `at` is the start time (seconds). */
  play(name: string, o: { fade?: number; once?: boolean; rate?: number; at?: number } = {}) {
    const next = this.acts.get(name);
    if (!next) return;
    next.setEffectiveTimeScale(o.rate ?? 1);
    if (this.current === name && !o.once) return;
    const prev = this.acts.get(this.current);
    next.reset();
    next.setEffectiveTimeScale(o.rate ?? 1);
    next.setEffectiveWeight(1);
    next.setLoop(o.once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = !!o.once;
    next.time = o.at ?? 0;
    next.play();
    if (prev && prev !== next) prev.crossFadeTo(next, o.fade ?? 0.25, false);
    this.current = name;
  }

  /** Drive a clip's time by hand (the hoppers' leaps follow their path, so they never slide at a low frame rate). */
  scrub(time: number) {
    const a = this.acts.get(this.current);
    if (!a) return;
    a.setEffectiveTimeScale(0);
    a.time = time;
  }

  private posed = false;

  /** Advance the clips. Call before any `turn`. */
  update(dt: number) {
    // paused: hold the pose as it is, turned bones and all
    if (dt <= 0 && this.posed) return;
    this.posed = true;
    for (const b of this.bones.values()) b.bone.quaternion.copy(b.anim);
    this.mixer.update(dt);
    for (const b of this.bones.values()) b.anim.copy(b.bone.quaternion);
  }

  /** Turn a bone by `angle` about a world-space axis, on top of its animation. */
  turn(name: string, axis: THREE.Vector3, angle: number) {
    const b = this.bones.get(name)?.bone;
    if (!b?.parent || Math.abs(angle) < 1e-4) return;
    b.parent.getWorldQuaternion(PARENT);
    DELTA.setFromAxisAngle(axis, angle);
    b.quaternion.premultiply(PARENT).premultiply(DELTA).premultiply(PARENT.invert());
  }

  /** Yaw (about up) and pitch (nose down positive) a bone, for an animal facing `yaw`. */
  aim(name: string, yaw: number, turnBy: number, pitch: number) {
    this.turn(name, UP, turnBy);
    this.turn(name, SIDE.set(Math.cos(yaw), 0, -Math.sin(yaw)), pitch);
  }

  dispose() {
    this.mixer.stopAllAction();
  }
}
const PARENT = new THREE.Quaternion();
const DELTA = new THREE.Quaternion();
const SIDE = new THREE.Vector3();

/** A damped spring: floppy things chase `target` and overshoot a little. Stable at any frame rate. */
export class Spring {
  x = 0;
  v = 0;
  constructor(
    private k: number,
    private c: number,
  ) {}
  step(target: number, dt: number): number {
    let left = Math.min(dt, 0.2);
    while (left > 1e-5) {
      const h = Math.min(left, 1 / 60);
      this.v += ((target - this.x) * this.k - this.v * this.c) * h;
      this.x += this.v * h;
      left -= h;
    }
    return this.x;
  }
}

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** The shortest signed angle from a to b. */
export function angleTo(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
export const clamp = (v: number, lim: number) => Math.max(-lim, Math.min(lim, v));
/** Move a towards b by at most `step`. */
export const approach = (a: number, b: number, step: number) => a + clamp(b - a, step);

/** How a body `len` long and `wide` across, facing `yaw`, pitches and rolls to sit on the ground at (x, z). */
export function groundTilt(
  ground: (x: number, z: number) => number,
  x: number,
  z: number,
  yaw: number,
  len: number,
  wide: number,
): [pitch: number, roll: number] {
  const fx = Math.sin(yaw) * (len / 2);
  const fz = Math.cos(yaw) * (len / 2);
  const sx = Math.cos(yaw) * (wide / 2);
  const sz = -Math.sin(yaw) * (wide / 2);
  const pitch = -Math.atan2(ground(x + fx, z + fz) - ground(x - fx, z - fz), len);
  const roll = Math.atan2(ground(x + sx, z + sz) - ground(x - sx, z - sz), wide);
  return [clamp(pitch, 0.5), clamp(roll, 0.4)];
}

/** Pick from weighted choices. */
export function pickWeighted<T extends string>(choices: readonly [T, number][], r: number): T {
  let total = 0;
  for (const [, w] of choices) total += w;
  let at = r * total;
  for (const [name, w] of choices) {
    at -= w;
    if (at <= 0) return name;
  }
  return choices[choices.length - 1][0];
}
