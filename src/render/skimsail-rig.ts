/**
 * The Skimsail's live rig, on top of its clips (art/tools/creature_skimsail.py). On the ground every paw is solved onto
 * the ground really under it: planted ones stay where they were put down however the body turns, and one left too far
 * behind takes a step of its own. In the air the four limbs work the sails: pulled in on the inside of a turn, trimming
 * all the time, with the membrane bellying and shivering between them and the tail trailing after.
 */
import * as THREE from 'three';
import { Spring, clamp } from './creature';

export interface RigInput {
  /** in the air: no ground under the paws */
  air: boolean;
  /** standing or sitting still: paws may take a step by themselves */
  still: boolean;
  /** radians a second it is turning, + to its left */
  turn: number;
  /** metres a second forward, and up */
  speed: number;
  climb: number;
  /** height of the ground at a point */
  ground: (x: number, z: number) => number;
}

interface Leg {
  up: THREE.Object3D;
  low: THREE.Object3D;
  end: THREE.Object3D;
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
  pull: [Spring, Spring, Spring];
}

interface Net {
  bone: THREE.Object3D;
  row: number;
  col: number;
  side: number;
  was: THREE.Vector3;
}

/** A knuckle this high in the clips is on the ground (metres above the model's own ground). */
const DOWN = 0.019;
/** No knuckle goes lower over the ground than this. */
const SOLE = 0.011;
/** A planted paw may trail or lead the clip's by this much before it gives. */
const SLACK = 0.06;
const STEP_SECONDS = 0.2;
const UP = new THREE.Vector3(0, 1, 0);

const A = new THREE.Vector3();
const B = new THREE.Vector3();
const C = new THREE.Vector3();
const N = new THREE.Vector3();
const T = new THREE.Vector3();
const Q = new THREE.Quaternion();
const PQ = new THREE.Quaternion();
const RQ = new THREE.Quaternion();

/** Turn a bone by a world-space rotation and bring what hangs on it along. */
function spin(bone: THREE.Object3D, by: THREE.Quaternion) {
  bone.parent!.getWorldQuaternion(PQ);
  bone.quaternion.premultiply(PQ).premultiply(by).premultiply(PQ.invert());
  bone.updateWorldMatrix(false, true);
}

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
/** The angle between two sides a and b of a triangle whose third side is c. */
const angleAt = (a: number, b: number, c: number) =>
  Math.acos(clamp((a * a + b * b - c * c) / (2 * a * b), 1));

export class SkimsailRig {
  private legs: Leg[] = [];
  private nets: Net[] = [];
  private tail: { bone: THREE.Object3D; yaw: Spring; pitch: Spring }[] = [];
  private spine: { bone: THREE.Object3D; bend: number }[] = [];
  private kept: { bone: THREE.Object3D; q: THREE.Quaternion; p: THREE.Vector3 }[] = [];
  private grip = 1;
  private bend = new Spring(60, 13);
  private billow = new Spring(120, 9);
  private lastClimb = 0;
  private clock = 0;

  constructor(private root: THREE.Object3D) {
    const bone = (name: string) => {
      const o = root.getObjectByName(name);
      if (!o) throw new Error(`skimsail bone ${name}`);
      if (!this.kept.some((k) => k.bone === o))
        this.kept.push({ bone: o, q: o.quaternion.clone(), p: o.position.clone() });
      return o;
    };
    for (const side of [1, -1])
      for (const fore of [true, false]) {
        const n = fore ? ['uarm', 'farm', 'paw', 'toef'] : ['thigh', 'shank', 'foot', 'toeh'];
        this.legs.push({
          up: bone(n[0] + side),
          low: bone(n[1] + side),
          end: bone(n[2] + side),
          toe: bone(n[3] + side),
          side,
          fore,
          knuckle: new THREE.Vector3(),
          ankle: new THREE.Vector3(),
          turned: new THREE.Quaternion(),
          height: 0,
          last: new THREE.Vector3(),
          drift: 0,
          planted: false,
          lock: new THREE.Vector3(),
          off: new THREE.Vector3(),
          step: 0,
          from: new THREE.Vector3(),
          pull: [new Spring(130, 14), new Spring(130, 14), new Spring(130, 14)],
        });
      }
    for (const side of [1, -1])
      for (const row of [1, 2])
        for (const col of [0, 1, 2, 3])
          this.nets.push({ bone: bone(`sl${row}${col}${side}`), row, col, side, was: new THREE.Vector3() });
    for (let i = 1; i <= 6; i++)
      this.tail.push({
        bone: bone(`tail${i}`),
        yaw: new Spring(90 - i * 9, 9 - i * 0.6),
        pitch: new Spring(90 - i * 9, 9 - i * 0.6),
      });
    // it curves its whole back into a turn
    this.spine = [
      { bone: bone('chest'), bend: 0.55 },
      { bone: bone('loin'), bend: -0.35 },
      { bone: bone('hips'), bend: -0.3 },
    ];
  }

  /** Before the clips advance: give them back the bones as they left them. */
  restore() {
    for (const k of this.kept) {
      k.bone.quaternion.copy(k.q);
      k.bone.position.copy(k.p);
    }
  }

  /** It has been moved: forget where the paws were. */
  forget() {
    for (const l of this.legs) {
      l.planted = false;
      l.step = 0;
      l.off.set(0, 0, 0);
    }
  }

  /** After the clips have advanced and the root is placed. */
  apply(dt: number, o: RigInput) {
    const { root } = this;
    this.clock += dt;
    for (const k of this.kept) {
      k.q.copy(k.bone.quaternion);
      k.p.copy(k.bone.position);
    }
    root.updateMatrixWorld(true);
    root.getWorldQuaternion(RQ);
    for (const l of this.legs) {
      l.knuckle.setFromMatrixPosition(l.toe.matrixWorld);
      l.ankle.setFromMatrixPosition(l.end.matrixWorld);
      l.end.getWorldQuaternion(l.turned);
      l.height = root.worldToLocal(A.copy(l.knuckle)).y;
      if (dt > 0) l.drift = Math.hypot(l.knuckle.x - l.last.x, l.knuckle.z - l.last.z) / dt;
      l.last.copy(l.knuckle);
    }
    for (const n of this.nets) n.was.setFromMatrixPosition(n.bone.matrixWorld);

    this.grip += clamp((o.air ? 0 : 1) - this.grip, dt / 0.1);
    this.bendSpine(dt, o);
    this.swingTail(dt, o);
    for (const l of this.legs) {
      const to = o.air ? this.reach(l, dt, o) : this.plant(l, dt, o);
      to.add(l.ankle).sub(l.knuckle);
      solveLimb(l.up, l.low, l.end, to);
      // the paw keeps the turn the clip gave it
      l.end.getWorldQuaternion(PQ);
      spin(l.end, Q.copy(l.turned).multiply(PQ.invert()));
    }
    if (this.grip < 1) this.fill(dt, o);
    this.lastClimb = o.climb;
  }

  private bendSpine(dt: number, o: RigInput) {
    const k = this.bend.step(clamp(o.turn * (o.air ? 0.08 : 0.13), 0.42), dt);
    if (Math.abs(k) < 1e-3) return;
    const up = C.copy(UP).applyQuaternion(RQ).clone();
    for (const s of this.spine) spin(s.bone, Q.setFromAxisAngle(up, k * s.bend));
  }

  private swingTail(dt: number, o: RigInput) {
    const side = new THREE.Vector3(1, 0, 0).applyQuaternion(RQ);
    const lift = dt > 0 ? clamp((o.climb - this.lastClimb) / dt, 30) : 0;
    this.tail.forEach((t, i) => {
      const w = 0.5 + i * 0.16;
      const yaw = t.yaw.step(clamp(-o.turn * 0.06 * w, 0.2), dt);
      const pitch = t.pitch.step(o.air ? clamp(lift * 0.006 * w + o.climb * 0.006, 0.12) : 0, dt);
      if (Math.abs(yaw) > 1e-3) spin(t.bone, Q.setFromAxisAngle(UP, yaw));
      if (Math.abs(pitch) > 1e-3) spin(t.bone, Q.setFromAxisAngle(side, pitch));
    });
  }

  /** On the ground: where this knuckle goes. */
  private plant(l: Leg, dt: number, o: RigInput): THREE.Vector3 {
    const to = T.copy(l.knuckle).clone();
    // walking, a paw is down once it has stopped over the ground, not while it still swings in low
    const stopped = o.still || l.drift < (l.planted ? 0.75 : 0.4) * o.speed + 0.12;
    const down = l.height < DOWN && stopped;
    const flat = (v: THREE.Vector3) => Math.hypot(v.x, v.z);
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
    } else if (down) {
      if (!l.planted) {
        l.planted = true;
        l.lock.copy(l.knuckle).add(l.off);
      }
      l.off.subVectors(l.lock, l.knuckle).setY(0);
      const far = flat(l.off);
      const others = this.legs.filter((x) => x.step > 0).length;
      if (o.still && far > 0.032 && !others) {
        l.step = 1e-3;
        l.from.copy(l.lock);
      }
      if (far > SLACK) {
        l.off.multiplyScalar(SLACK / far);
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
    if (this.grip > 0.5) to.y = Math.max(to.y, ground + SOLE);
    return to;
  }

  /** In the air: where this limb holds its corner of the sail. */
  private reach(l: Leg, dt: number, o: RigInput): THREE.Vector3 {
    l.planted = false;
    l.step = 0;
    l.off.set(0, 0, 0);
    const into = clamp(o.turn / 1.2, 1) * l.side; // + on the inside of the turn
    const k = l.fore ? 1 : 0.6;
    const t = this.clock * (l.fore ? 1 : 0.83) + l.side * 1.7;
    const trim = 0.0045 * (Math.sin(t * 3.1) + 0.6 * Math.sin(t * 7.3));
    const inside = Math.max(0, into);
    const outside = Math.max(0, -into);
    A.set(
      l.pull[0].step((-0.03 * inside + 0.008 * outside) * k * l.side, dt),
      l.pull[1].step((-0.036 * inside + 0.02 * outside) * k + trim, dt),
      l.pull[2].step((l.fore ? -0.022 : 0.012) * inside, dt),
    );
    return T.copy(A)
      .applyQuaternion(RQ)
      .multiplyScalar(1 - this.grip)
      .add(l.knuckle)
      .clone();
  }

  /** The membrane between the limbs: it follows them, bellies up under load and shivers along its free edge. */
  private fill(dt: number, o: RigInput) {
    const pace = Math.hypot(o.speed, o.climb);
    const load = dt > 0 ? clamp((o.climb - this.lastClimb) / dt, 25) : 0;
    const belly = this.billow.step(clamp((pace * pace) / 70 - 0.8, 0.9) * 0.013 + load * 0.0009, dt);
    const up = N.copy(UP).applyQuaternion(RQ).clone();
    const w = 1 - this.grip;
    const moved = (n: Net, col: number, out: THREE.Vector3) => {
      const edge = this.nets.find((x) => x.side === n.side && x.row === n.row && x.col === col)!;
      return out.setFromMatrixPosition(edge.bone.matrixWorld).sub(edge.was);
    };
    for (const n of this.nets) {
      if (n.col === 0 || n.col === 3) continue;
      const f = n.col / 3;
      const t = this.clock * 6.283;
      const shiver =
        (n.row === 2 ? 1 : 0.25) *
        0.0032 *
        Math.min(1.4, pace / 7) *
        (Math.sin(t * 7.3 - n.col * 1.9 + n.side) + 0.5 * Math.sin(t * 11.7 - n.col * 2.7));
      B.setFromMatrixPosition(n.bone.matrixWorld);
      const to = moved(n, 0, A)
        .multiplyScalar(1 - f)
        .add(moved(n, 3, C).multiplyScalar(f))
        .add(n.was)
        .addScaledVector(up, belly * (n.row === 1 ? 1 : 0.7) + shiver);
      B.lerp(to, w);
      n.bone.position.copy(n.bone.parent!.worldToLocal(B));
      n.bone.updateWorldMatrix(false, true);
    }
  }

  /** tests: the four paws, whether each is down, and how far off the ground its knuckle is */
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
