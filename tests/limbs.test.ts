import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { LiveRig, solveLimb, type Footing } from '../src/render/limbs';

/** A bone chain hung from `root`: each entry is a name and its offset from the one before. */
function chain(root: THREE.Object3D, bones: [string, number, number, number][]) {
  let at = root;
  return bones.map(([name, x, y, z]) => {
    const b = new THREE.Object3D();
    b.name = name;
    b.position.set(x, y, z);
    at.add(b);
    at = b;
    return b;
  });
}

class OneLeg extends LiveRig {
  constructor(root: THREE.Object3D) {
    super(root, { down: 0.02, sole: 0.01, slack: 0.06, steps: 0.03 });
    this.addLeg(['up', 'low', 'end', 'toe'], 1, true);
  }
  step(dt: number, o: Footing) {
    this.begin(dt);
    for (const l of this.legs) this.solve(l, this.plant(l, dt, o));
  }
}

const leg = () => {
  const root = new THREE.Object3D();
  const bones = chain(root, [
    ['up', 0, 0.2, 0],
    ['low', 0, -0.1, -0.03],
    ['end', 0, -0.075, 0.03],
    ['toe', 0, -0.013, 0.02],
  ]);
  root.updateMatrixWorld(true);
  return { root, bones };
};
const where = (o: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);

describe('live limbs', () => {
  it('bend to reach a point, and stretch no further than they are long', () => {
    const { bones } = leg();
    const [up, low, end] = bones;
    const to = new THREE.Vector3(0.03, 0.06, 0.05);
    solveLimb(up, low, end, to);
    expect(where(end).distanceTo(to)).toBeLessThan(1e-3);
    solveLimb(up, low, end, new THREE.Vector3(0, -1, 0));
    const long = Math.hypot(0.1, 0.03) + Math.hypot(0.075, 0.03);
    expect(where(end).distanceTo(where(up))).toBeCloseTo(long, 3);
  });

  it('keep a planted paw where it stands while the body moves over it, on ground of any height', () => {
    const { root, bones } = leg();
    const toe = bones[3];
    const rig = new OneLeg(root);
    const ground = () => 0.03;
    root.position.set(0, 0.02, 0);
    rig.step(1 / 60, { still: true, speed: 0, ground });
    const stood = where(toe);
    expect(stood.y).toBeGreaterThan(0.039);
    for (let i = 0; i < 5; i++) {
      rig.restore();
      root.position.x += 0.004;
      root.rotation.y += 0.02;
      rig.step(1 / 60, { still: true, speed: 0, ground });
    }
    expect(where(toe).distanceTo(stood)).toBeLessThan(1e-3);
  });
});
