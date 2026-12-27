/**
 * The Skimsail's live rig, on top of its clips (art/tools/creature_skimsail.py). On the ground every paw is solved onto
 * the ground really under it: planted ones stay where they were put down however the body turns, and one left too far
 * behind takes a step of its own. In the air the four limbs work the sails: pulled in on the inside of a turn, trimming
 * all the time, with the membrane bellying and shivering between them and the tail trailing after.
 */
import * as THREE from 'three';
import { Spring, clamp } from './creature';
import { LiveRig, spin, type Footing, type Leg } from './limbs';

export interface SailMotion extends Footing {
  /** in the air: no ground under the paws */
  air: boolean;
  /** radians a second it is turning, + to its left */
  turn: number;
  /** metres a second up */
  climb: number;
}

interface Net {
  bone: THREE.Object3D;
  row: number;
  col: number;
  side: number;
  was: THREE.Vector3;
}

const UP = new THREE.Vector3(0, 1, 0);

const A = new THREE.Vector3();
const B = new THREE.Vector3();
const C = new THREE.Vector3();
const N = new THREE.Vector3();
const Q = new THREE.Quaternion();
const RQ = new THREE.Quaternion();

/** The knuckles of a small cat's paw. */
const PAWS = { down: 0.019, sole: 0.011, slack: 0.06, steps: 0.032 };

export class SkimsailRig extends LiveRig {
  private pull = new Map<Leg, [Spring, Spring, Spring]>();
  private nets: Net[] = [];
  private tail: { bone: THREE.Object3D; yaw: Spring; pitch: Spring }[] = [];
  private spine: { bone: THREE.Object3D; bend: number }[] = [];
  private bend = new Spring(60, 13);
  private billow = new Spring(120, 9);
  private lastClimb = 0;
  private clock = 0;

  constructor(root: THREE.Object3D) {
    super(root, PAWS);
    const bone = (name: string) => this.bone(name);
    for (const s of [1, -1]) {
      this.addLeg([`uarm${s}`, `farm${s}`, `paw${s}`, `toef${s}`], s, true);
      this.addLeg([`thigh${s}`, `shank${s}`, `foot${s}`, `toeh${s}`], s, false);
    }
    for (const l of this.legs)
      this.pull.set(l, [new Spring(130, 14), new Spring(130, 14), new Spring(130, 14)]);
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

  /** After the clips have advanced and the root is placed. */
  apply(dt: number, o: SailMotion) {
    this.clock += dt;
    this.begin(dt);
    this.root.getWorldQuaternion(RQ);
    for (const n of this.nets) n.was.setFromMatrixPosition(n.bone.matrixWorld);

    this.grip += clamp((o.air ? 0 : 1) - this.grip, dt / 0.1);
    this.bendSpine(dt, o);
    this.swingTail(dt, o);
    for (const l of this.legs) this.solve(l, o.air ? this.reach(l, dt, o) : this.plant(l, dt, o));
    if (this.grip < 1) this.fill(dt, o);
    this.lastClimb = o.climb;
  }

  private bendSpine(dt: number, o: SailMotion) {
    const k = this.bend.step(clamp(o.turn * (o.air ? 0.08 : 0.13), 0.42), dt);
    if (Math.abs(k) < 1e-3) return;
    const up = C.copy(UP).applyQuaternion(RQ).clone();
    for (const s of this.spine) spin(s.bone, Q.setFromAxisAngle(up, k * s.bend));
  }

  private swingTail(dt: number, o: SailMotion) {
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

  /** In the air: where this limb holds its corner of the sail. */
  private reach(l: Leg, dt: number, o: SailMotion): THREE.Vector3 {
    this.lift(l);
    const pull = this.pull.get(l)!;
    const into = clamp(o.turn / 1.2, 1) * l.side; // + on the inside of the turn
    const k = l.fore ? 1 : 0.6;
    const t = this.clock * (l.fore ? 1 : 0.83) + l.side * 1.7;
    const trim = 0.0045 * (Math.sin(t * 3.1) + 0.6 * Math.sin(t * 7.3));
    const inside = Math.max(0, into);
    const outside = Math.max(0, -into);
    A.set(
      pull[0].step((-0.03 * inside + 0.008 * outside) * k * l.side, dt),
      pull[1].step((-0.036 * inside + 0.02 * outside) * k + trim, dt),
      pull[2].step((l.fore ? -0.022 : 0.012) * inside, dt),
    );
    return A.clone()
      .applyQuaternion(RQ)
      .multiplyScalar(1 - this.grip)
      .add(l.knuckle);
  }

  /** The membrane between the limbs: it follows them, bellies up under load and shivers along its free edge. */
  private fill(dt: number, o: SailMotion) {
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
}
