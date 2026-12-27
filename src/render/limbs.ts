/**
 * Live limbs for skinned animals, on top of their clips: two-bone legs solved so each paw stands on the ground really
 * under it, stays where it was put down however the body turns, and takes a step of its own when left too far behind.
 * Shared by the Skimsail (skimsail-rig.ts) and the Skerry (skerry-rig.ts).
 */
import * as THREE from 'three';
import { clamp } from './creature';

export interface Leg {
  up: THREE.Object3D;
  low: THREE.Object3D;
  end: THREE.Object3D;
  /** the joint that meets the ground (the knuckles; the wrist for a flipper laid flat) */
  toe: THREE.Object3D;
  side: number;
  fore: boolean;
  /** this frame, from the clips: knuckle and ankle, and how the paw is turned */
  knuckle: THREE.Vector3;
  ankle: THREE.Vector3;
  turned: THREE.Quaternion;
  height: number;
  /** where the clips had the knuckle last frame, and how fast that goes over the ground */
  last: THREE.Vector3;
  drift: number;
  /** where the paw is planted, or how far it is still off the clip's place after lifting */
  planted: boolean;
  lock: THREE.Vector3;
  off: THREE.Vector3;
  /** a step of its own: 0..1, and from where */
  step: number;
  from: THREE.Vector3;
}

/** What a paw is like. Heights are of the knuckle over the ground, metres. */
export interface Tread {
  /** this low in the clips is down */
  down: number;
  /** and no knuckle goes lower than this */
  sole: number;
  /** a planted paw may trail or lead the clip's by this much before it gives */
  slack: number;
  /** standing still, one this far out of place steps back in */
  steps: number;
}

export interface Footing {
  /** standing or sitting still: paws may take a step by themselves */
  still: boolean;
  /** metres a second over the ground */
  speed: number;
  /** height of the ground at a point */
  ground: (x: number, z: number) => number;
}

const STEP_SECONDS = 0.2;
const A = new THREE.Vector3();
const B = new THREE.Vector3();
const C = new THREE.Vector3();
const N = new THREE.Vector3();
const T = new THREE.Vector3();
const Q = new THREE.Quaternion();
const PQ = new THREE.Quaternion();

/** Turn a bone by a world-space rotation and bring what hangs on it along. */
export function spin(bone: THREE.Object3D, by: THREE.Quaternion) {
  bone.parent!.getWorldQuaternion(PQ);
  bone.quaternion.premultiply(PQ).premultiply(by).premultiply(PQ.invert());
  bone.updateWorldMatrix(false, true);
}

/** The angle between two sides a and b of a triangle whose third side is c. */
const angleAt = (a: number, b: number, c: number) =>
  Math.acos(clamp((a * a + b * b - c * c) / (2 * a * b), 1));

/** Bend a two-bone limb so its end is at `to`, keeping the way its joint points. */
export function solveLimb(up: THREE.Object3D, low: THREE.Object3D, end: THREE.Object3D, to: THREE.Vector3) {
  A.setFromMatrixPosition(up.matrixWorld);
  B.setFromMatrixPosition(low.matrixWorld);
  C.setFromMatrixPosition(end.matrixWorld);
  const a = A.distanceTo(B);
  const b = B.distanceTo(C);
  const want = Math.min(a + b - 1e-4, Math.max(Math.abs(a - b) + 1e-4, A.distanceTo(to)));
  const now = Math.PI - angleAt(a, b, A.distanceTo(C));
  const then = Math.PI - angleAt(a, b, want);
  N.subVectors(B, A).cross(T.subVectors(C, B));
  if (N.lengthSq() > 1e-12) spin(low, Q.setFromAxisAngle(N.normalize(), then - now));
  C.setFromMatrixPosition(end.matrixWorld).sub(A).normalize();
  spin(up, Q.setFromUnitVectors(C, T.subVectors(to, A).normalize()));
}

/** A live rig: the bones it turns, put back as the clips had them before the clips advance, and its legs. */
export class LiveRig {
  protected legs: Leg[] = [];
  /** 1 on the ground .. 0 off it */
  protected grip = 1;
  private kept: { bone: THREE.Object3D; q: THREE.Quaternion; p: THREE.Vector3 }[] = [];

  constructor(
    protected root: THREE.Object3D,
    private tread: Tread,
  ) {}

  /** A bone this rig will turn. */
  protected bone(name: string): THREE.Object3D {
    const o = this.root.getObjectByName(name);
    if (!o) throw new Error(`no bone ${name}`);
    if (!this.kept.some((k) => k.bone === o))
      this.kept.push({ bone: o, q: o.quaternion.clone(), p: o.position.clone() });
    return o;
  }

  protected addLeg(names: readonly [string, string, string, string], side: number, fore: boolean) {
    const [up, low, end, toe] = names.map((n) => this.bone(n));
    const v = () => new THREE.Vector3();
    this.legs.push({
      ...{ up, low, end, toe, side, fore },
      ...{ knuckle: v(), ankle: v(), turned: new THREE.Quaternion(), height: 0, last: v(), drift: 0 },
      ...{ planted: false, lock: v(), off: v(), step: 0, from: v() },
    });
  }

  /** Before the clips advance: give them back the bones as they left them. */
  restore() {
    for (const k of this.kept) {
      k.bone.quaternion.copy(k.q);
      k.bone.position.copy(k.p);
    }
  }

  /** It has been moved, or left the ground: forget where the paws were. */
  forget() {
    for (const l of this.legs) this.lift(l);
  }
  protected lift(l: Leg) {
    l.planted = false;
    l.step = 0;
    l.off.set(0, 0, 0);
  }

  /** The clips have advanced and the root is placed: note how they have it all. */
  protected begin(dt: number) {
    for (const k of this.kept) {
      k.q.copy(k.bone.quaternion);
      k.p.copy(k.bone.position);
    }
    this.root.updateMatrixWorld(true);
    for (const l of this.legs) {
      l.knuckle.setFromMatrixPosition(l.toe.matrixWorld);
      l.ankle.setFromMatrixPosition(l.end.matrixWorld);
      l.end.getWorldQuaternion(l.turned);
      l.height = this.root.worldToLocal(A.copy(l.knuckle)).y;
      if (dt > 0) l.drift = Math.hypot(l.knuckle.x - l.last.x, l.knuckle.z - l.last.z) / dt;
      l.last.copy(l.knuckle);
    }
  }

  /** Bring a leg's knuckle to a point, the paw keeping the turn the clips gave it. */
  protected solve(l: Leg, knuckle: THREE.Vector3) {
    solveLimb(l.up, l.low, l.end, knuckle.add(l.ankle).sub(l.knuckle));
    l.end.getWorldQuaternion(PQ);
    spin(l.end, Q.copy(l.turned).multiply(PQ.invert()));
  }

  /** On the ground: where this knuckle goes. */
  protected plant(l: Leg, dt: number, o: Footing): THREE.Vector3 {
    const { tread } = this;
    const to = l.knuckle.clone();
    // walking, a paw is down once it has stopped over the ground, not while it still swings in low
    const stopped = o.still || l.drift < (l.planted ? 0.75 : 0.4) * o.speed + 0.12;
    if (l.step > 0) {
      // a step of its own, back to where the body now wants the paw
      l.step = Math.min(1, l.step + dt / STEP_SECONDS);
      const u = l.step;
      const e = u * u * (3 - 2 * u);
      to.x = l.from.x + (l.knuckle.x - l.from.x) * e;
      to.z = l.from.z + (l.knuckle.z - l.from.z) * e;
      to.y += 0.024 * Math.sin(Math.PI * u);
      l.off.set(to.x - l.knuckle.x, 0, to.z - l.knuckle.z);
      if (u >= 1) {
        l.step = 0;
        l.planted = false;
      }
    } else if (l.height < tread.down && stopped) {
      if (!l.planted) {
        l.planted = true;
        l.lock.copy(l.knuckle).add(l.off);
      }
      l.off.subVectors(l.lock, l.knuckle).setY(0);
      const far = Math.hypot(l.off.x, l.off.z);
      if (o.still && far > tread.steps && !this.legs.some((x) => x.step > 0)) {
        l.step = 1e-3;
        l.from.copy(l.lock);
      }
      if (far > tread.slack) {
        l.off.multiplyScalar(tread.slack / far);
        l.lock.copy(l.knuckle).add(l.off);
      }
      to.x += l.off.x;
      to.z += l.off.z;
    } else {
      l.planted = false;
      l.off.multiplyScalar(Math.exp(-dt * 13));
      to.x += l.off.x;
      to.z += l.off.z;
    }
    // over the ground that is really there: all of it for a paw that is down, less the higher it is held
    const plane = l.knuckle.y - l.height;
    const ground = o.ground(to.x, to.z);
    const rise = clamp(ground - plane, 0.12);
    to.y += rise * clamp(1.4 - l.height / 0.1, 1) * this.grip;
    if (this.grip > 0.5) to.y = Math.max(to.y, ground + tread.sole);
    return to;
  }

  /** tests: the paws, whether each is down, and how far off the ground its knuckle is */
  paws(ground: (x: number, z: number) => number) {
    return this.legs.map((l) => {
      const at = new THREE.Vector3().setFromMatrixPosition(l.toe.matrixWorld);
      return {
        leg: `${l.fore ? 'f' : 'h'}${l.side}`,
        down: l.planted,
        x: at.x,
        z: at.z,
        gap: at.y - ground(at.x, at.z),
      };
    });
  }
}
