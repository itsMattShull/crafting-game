/**
 * The Skerry's live rig, on top of its clips (art/tools/creature_skerry.py). A seal is all back: it curves its whole
 * length into a turn, tail lagging behind, bends over the lie of the ground it is hauled out on, and holds itself on
 * front flippers that stay where they are planted.
 */
import * as THREE from 'three';
import { Spring, clamp } from './creature';
import { LiveRig, spin, type Footing } from './limbs';

export interface SealMotion extends Footing {
  wet: boolean;
  /** lying on its belly, palms down */
  propped: boolean;
  /** radians a second it is turning, + to its left */
  turn: number;
}

/** Palms flat: the wrist is this high over the ground. */
const FLIPPERS = { down: 0.034, sole: 0.024, slack: 0.09, steps: 0.05 };
/** How much of a turn each length of its back takes; behind the middle it bends the other way. */
const BENDS: [string, number][] = [
  ['chest', 0.3],
  ['loin', -0.2],
  ['hips', -0.24],
  ['tail1', -0.26],
  ['tail2', -0.26],
  ['tail3', -0.22],
];
const UP = new THREE.Vector3(0, 1, 0);
const Q = new THREE.Quaternion();
const RQ = new THREE.Quaternion();

export class SkerryRig extends LiveRig {
  private back: { bone: THREE.Object3D; k: number; bend: Spring }[];
  private lie = { chest: 0, tail: 0 };
  private chest: THREE.Object3D;
  private hips: THREE.Object3D;

  constructor(root: THREE.Object3D) {
    super(root, FLIPPERS);
    // each length further back follows later and swings further
    this.back = BENDS.map(([name, k], i) => ({
      bone: this.bone(name),
      k,
      bend: new Spring(70 - i * 9, 13 - i * 1.4),
    }));
    this.chest = this.bone('chest');
    this.hips = this.bone('hips');
    for (const s of [1, -1]) this.addLeg([`uarm${s}`, `farm${s}`, `paw${s}`, `paw${s}`], s, true);
  }

  /** After the clips have advanced and the root is placed. */
  apply(dt: number, o: SealMotion) {
    this.begin(dt);
    this.root.getWorldQuaternion(RQ);
    const up = UP.clone().applyQuaternion(RQ);
    const turn = clamp(o.turn * (o.wet ? 0.34 : 0.3), 0.75);
    for (const b of this.back) {
      const a = b.bend.step(turn * b.k, dt);
      if (Math.abs(a) > 1e-3) spin(b.bone, Q.setFromAxisAngle(up, a));
    }
    this.settle(dt, o);
    this.grip = o.propped && !o.wet ? Math.min(1, this.grip + dt / 0.15) : Math.max(0, this.grip - dt / 0.15);
    for (const l of this.legs) {
      if (this.grip < 0.5) this.lift(l);
      else this.solve(l, this.plant(l, dt, o));
    }
  }

  /** Bend its two ends to the ground: chest up a rise in front of it, hips down one behind. */
  private settle(dt: number, o: SealMotion) {
    const { x, y, z } = this.root.position;
    const yaw = this.root.rotation.y;
    const tilt = -Math.tan(this.root.rotation.x);
    // how much steeper than its whole body lies the ground is, ahead and behind
    const off = (d: number) =>
      o.wet
        ? 0
        : clamp(Math.atan((o.ground(x + Math.sin(yaw) * d, z + Math.cos(yaw) * d) - y) / d - tilt), 0.35);
    const k = Math.min(1, dt * 7);
    this.lie.chest += (off(0.3) - this.lie.chest) * k;
    this.lie.tail += (off(-0.42) - this.lie.tail) * k;
    const side = new THREE.Vector3(-1, 0, 0).applyQuaternion(RQ);
    if (Math.abs(this.lie.chest) > 1e-3) spin(this.chest, Q.setFromAxisAngle(side, this.lie.chest * 0.8));
    if (Math.abs(this.lie.tail) > 1e-3) spin(this.hips, Q.setFromAxisAngle(side, this.lie.tail * 0.8));
  }
}
