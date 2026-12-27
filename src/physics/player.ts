import { RAPIER, type Physics } from './physics';

const RADIUS = 0.35;
/** cosine of the steepest ground that can be jumped from (the controller's 55 degree climb limit) */
const WALKABLE = Math.cos((55 * Math.PI) / 180);
/** where `onFooting` looks: under the middle and round the rim of the capsule */
const FOOTING: [number, number][] = [
  [0, 0],
  [0.28, 0],
  [-0.28, 0],
  [0, 0.28],
  [0, -0.28],
];
const HALF = 0.55; // capsule half-height of the cylindrical part => 1.8m tall
export const EYE_HEIGHT = 1.62;
/** how far under the ground the feet must be to count as fallen through it */
const FELL_DEPTH = 1;

export interface PlayerInput {
  moveX: number; // strafe right +
  moveZ: number; // forward +
  jump: boolean;
  sprint: boolean;
  yaw: number;
}

export class PlayerBody {
  readonly pos = { x: 0, y: 0, z: 0 };
  readonly prev = { x: 0, y: 0, z: 0 };
  grounded = false;
  private vy = 0;
  private body: RAPIER.RigidBody;
  private collider: RAPIER.Collider;
  private ctrl: RAPIER.KinematicCharacterController;
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });

  constructor(
    private phys: Physics,
    x: number,
    y: number,
    z: number,
  ) {
    const w = phys.world;
    this.body = w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z));
    this.collider = w.createCollider(RAPIER.ColliderDesc.capsule(HALF, RADIUS), this.body);
    this.ctrl = w.createCharacterController(0.02);
    this.ctrl.setUp({ x: 0, y: 1, z: 0 });
    this.ctrl.enableAutostep(0.45, 0.15, true);
    this.ctrl.enableSnapToGround(0.4);
    this.ctrl.setMaxSlopeClimbAngle((55 * Math.PI) / 180);
    this.ctrl.setMinSlopeSlideAngle((60 * Math.PI) / 180);
    this.ctrl.setApplyImpulsesToDynamicBodies(false);
    Object.assign(this.pos, { x, y, z });
    Object.assign(this.prev, this.pos);
  }

  step(dt: number, input: PlayerInput) {
    Object.assign(this.prev, this.pos);
    const speed = input.sprint ? 8.5 : 4.8;
    const s = Math.sin(input.yaw);
    const c = Math.cos(input.yaw);
    // forward vector for yaw (camera looks down -Z at yaw 0)
    const fx = -s;
    const fz = -c;
    const rx = c;
    const rz = -s;
    let mx = fx * input.moveZ + rx * input.moveX;
    let mz = fz * input.moveZ + rz * input.moveX;
    const len = Math.hypot(mx, mz);
    if (len > 1) {
      mx /= len;
      mz /= len;
    }
    if (input.jump && this.grounded && this.onFooting()) this.vy = 6.2;
    this.vy -= 18 * dt;
    if (this.grounded && this.vy < 0) this.vy = -2;
    this.ctrl.computeColliderMovement(this.collider, {
      x: mx * speed * dt,
      y: this.vy * dt,
      z: mz * speed * dt,
    });
    const d = this.ctrl.computedMovement();
    this.grounded = this.ctrl.computedGrounded();
    if (this.grounded && this.vy < 0) this.vy = 0;
    const t = this.body.translation();
    this.body.setNextKinematicTranslation({ x: t.x + d.x, y: t.y + d.y, z: t.z + d.z });
    this.phys.step();
    const n = this.body.translation();
    // footprint: capsule centre -> feet
    this.pos.x = n.x;
    this.pos.y = n.y;
    this.pos.z = n.z;
  }

  /**
   * Is there ground flat enough to jump from underfoot? The controller also reports "grounded" while pressed against
   * a wall or a cliff, which let held jumps climb anything.
   */
  private onFooting() {
    return FOOTING.some(([dx, dz]) => {
      this.ray.origin = { x: this.pos.x + dx, y: this.pos.y, z: this.pos.z + dz };
      this.ray.dir = { x: 0, y: -1, z: 0 };
      const hit = this.phys.world.castRayAndGetNormal(
        this.ray,
        HALF + RADIUS + 0.35,
        true,
        undefined,
        undefined,
        this.collider,
      );
      return !!hit && Math.abs(hit.normal.y) >= WALKABLE;
    });
  }

  /** Height of the feet (bottom of the capsule). */
  get feetY(): number {
    return this.pos.y - (HALF + RADIUS);
  }

  /** True once the feet are well under the ground: nothing walkable is that deep, so the player has fallen through. */
  get fellThrough(): boolean {
    if (!Number.isFinite(this.pos.x + this.pos.y + this.pos.z)) return true;
    return this.phys.groundAbove(this.pos.x, this.feetY + FELL_DEPTH, this.pos.z) !== null;
  }

  /** The ground was reshaped (a building came or went): stand on top of it if it now covers the feet. */
  liftOntoGround() {
    let top: number | null = null;
    for (const [dx, dz] of FOOTING) {
      const g = this.phys.groundAbove(this.pos.x + dx, this.feetY - 0.05, this.pos.z + dz);
      if (g !== null && (top === null || g > top)) top = g;
    }
    if (top !== null) this.teleport(this.pos.x, top + HALF + RADIUS + 0.05, this.pos.z);
  }

  /** Eye position, interpolated between fixed steps. */
  eye(alpha: number): [number, number, number] {
    const k = (a: number, b: number) => a + (b - a) * alpha;
    return [
      k(this.prev.x, this.pos.x),
      k(this.prev.y, this.pos.y) - (HALF + RADIUS) + EYE_HEIGHT,
      k(this.prev.z, this.pos.z),
    ];
  }

  teleport(x: number, y: number, z: number) {
    this.body.setTranslation({ x, y, z }, true);
    Object.assign(this.pos, { x, y, z });
    Object.assign(this.prev, this.pos);
    this.vy = 0;
  }

  /** Metres from `o` along the unit direction `d` to the first solid that is not the player, or `max`. */
  sightDistance(o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, max: number) {
    this.ray.origin = { x: o.x, y: o.y, z: o.z };
    this.ray.dir = { x: d.x, y: d.y, z: d.z };
    const hit = this.phys.world.castRay(this.ray, max, true, undefined, undefined, this.collider);
    return hit ? hit.timeOfImpact : max;
  }
}
