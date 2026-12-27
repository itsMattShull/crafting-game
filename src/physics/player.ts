import { FLOAT_DEPTH, FOOTING_DEPTH } from '../sim/foul-water';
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
  /** look up (+) or down, radians: swimming goes where you look */
  pitch?: number;
  /** swim down (C) */
  down?: boolean;
  /** share of walking speed left underfoot (deep silt) */
  slow?: number;
}

/** The water the player is in (the Drowned City; sim/foul-water.ts has the rules). */
export interface SwimWater {
  /** height of the surface */
  level: number;
  /** swimming speed as a share of walking speed */
  speed: number;
  /** deepest the eyes may go under the surface, metres */
  limit: number;
}

const WALK = 4.8;
/** Floating: the eyes ride this far above the surface. */
const FLOAT_EYE = 0.24;

export class PlayerBody {
  readonly pos = { x: 0, y: 0, z: 0 };
  readonly prev = { x: 0, y: 0, z: 0 };
  grounded = false;
  /** floating or diving rather than on foot */
  swimming = false;
  /** swimming down was stopped by the depth limit this step */
  atLimit = false;
  private vy = 0;
  /** hauling out of the water onto a ledge or a boat: where from, where to, how far along */
  private haul: { from: [number, number, number]; to: [number, number, number]; t: number } | null = null;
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

  step(dt: number, input: PlayerInput, water?: SwimWater) {
    Object.assign(this.prev, this.pos);
    this.atLimit = false;
    if (this.haul) return this.stepHaul(dt);
    const depth = water ? water.level - this.feetY : 0;
    if (water && depth > (this.swimming ? FOOTING_DEPTH : FLOAT_DEPTH))
      return this.stepSwim(dt, input, water);
    this.swimming = false;
    // wading pushes back a little
    const drag = depth > 0.45 ? 0.75 : 1;
    const speed = (input.sprint ? 8.5 : WALK) * drag * (input.slow ?? 1);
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
    this.moveBy(d);
  }

  private moveBy(d: { x: number; y: number; z: number }) {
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
   * Swimming: forward goes where you look (look down and swim to dive), Space rises, C sinks, and with no input you
   * drift back up and float with your head out. Space at the surface against a ledge or a deck climbs out onto it.
   */
  private stepSwim(dt: number, input: PlayerInput, water: SwimWater) {
    if (!this.swimming) {
      this.swimming = true;
      // the water takes the fall
      this.vy *= 0.25;
    }
    this.grounded = false;
    const eyeDepth = water.level - (this.feetY + EYE_HEIGHT);
    const under = eyeDepth > 0.05;
    const pitch = input.pitch ?? 0;
    const s = Math.sin(input.yaw);
    const c = Math.cos(input.yaw);
    // looking steeply down turns forward into a dive; at the surface a level look stays on top
    const tilt = under || pitch < -0.45 ? pitch : 0;
    const flat = Math.cos(tilt);
    let mx = -s * input.moveZ * flat + c * input.moveX;
    let mz = -c * input.moveZ * flat - s * input.moveX;
    const len = Math.hypot(mx, mz);
    if (len > 1) {
      mx /= len;
      mz /= len;
    }
    const speed = WALK * water.speed * (input.sprint ? 1.25 : 1);
    let want = Math.sin(tilt) * input.moveZ * speed;
    if (input.jump) want = speed;
    if (input.down) want = -speed;
    // where the feet ride when floating
    const float = water.level + FLOAT_EYE - EYE_HEIGHT;
    const off = float - this.feetY;
    if (!input.down && want >= -0.05) {
      // near the top the water holds you there (it also carries you as the tide moves); deeper you drift up slowly
      if (off < 0.6) want = Math.max(-speed, Math.min(speed, off * 3));
      else if (!input.jump && Math.abs(input.moveZ * Math.sin(tilt)) < 0.05) want = 0.45;
    }
    if (input.jump && !under && this.startHaul(input.yaw, water.level)) return this.stepHaul(dt);
    if (want < 0 && eyeDepth >= water.limit) {
      want = 0;
      this.atLimit = true;
    }
    this.vy += (want - this.vy) * Math.min(1, dt * 8);
    let dy = this.vy * dt;
    // never pop out of the water above the float line
    if (this.feetY <= float + 0.02 && this.feetY + dy > float) dy = Math.max(0, float - this.feetY);
    this.ctrl.disableSnapToGround();
    this.ctrl.computeColliderMovement(this.collider, { x: mx * speed * dt, y: dy, z: mz * speed * dt });
    this.ctrl.enableSnapToGround(0.4);
    this.moveBy(this.ctrl.computedMovement());
  }

  /**
   * Is there something to climb onto just ahead: a flat top within reach of the water with room to stand? Starts the
   * climb if so.
   */
  private startHaul(yaw: number, level: number): boolean {
    for (const reach of [0.7, 1.05]) {
      const x = this.pos.x - Math.sin(yaw) * reach;
      const z = this.pos.z - Math.cos(yaw) * reach;
      this.ray.origin = { x, y: level + 1.5, z };
      this.ray.dir = { x: 0, y: -1, z: 0 };
      const hit = this.phys.world.castRayAndGetNormal(
        this.ray,
        2.1,
        true,
        undefined,
        undefined,
        this.collider,
      );
      // a ray that starts inside something solid hits at once: that is a wall too tall to climb
      if (!hit || hit.timeOfImpact < 0.02 || hit.normal.y < WALKABLE) continue;
      const top = level + 1.5 - hit.timeOfImpact;
      const to: [number, number, number] = [x, top + HALF + RADIUS + 0.04, z];
      const room = this.phys.world.intersectionWithShape(
        { x: to[0], y: to[1] + 0.03, z: to[2] },
        { x: 0, y: 0, z: 0, w: 1 },
        new RAPIER.Capsule(HALF, RADIUS * 0.85),
        undefined,
        undefined,
        this.collider,
      );
      if (room) continue;
      this.haul = { from: [this.pos.x, this.pos.y, this.pos.z], to, t: 0 };
      return true;
    }
    return false;
  }

  /** The climb itself: up first, then forward onto the top. */
  private stepHaul(dt: number) {
    const h = this.haul!;
    h.t = Math.min(1, h.t + dt / 0.45);
    const up = Math.min(1, h.t / 0.65);
    const along = Math.max(0, (h.t - 0.35) / 0.65);
    const ease = (v: number) => v * v * (3 - 2 * v);
    const x = h.from[0] + (h.to[0] - h.from[0]) * ease(along);
    const y = h.from[1] + (h.to[1] - h.from[1]) * ease(up);
    const z = h.from[2] + (h.to[2] - h.from[2]) * ease(along);
    this.body.setNextKinematicTranslation({ x, y, z });
    this.phys.step();
    Object.assign(this.pos, { x, y, z });
    this.vy = 0;
    this.swimming = false;
    if (h.t >= 1) {
      this.haul = null;
      this.grounded = true;
    }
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

  get colliderHandle(): number {
    return this.collider.handle;
  }

  /** Held on a helm: put the feet here this step (the boat moves, the player with it). */
  place(x: number, feetY: number, z: number) {
    Object.assign(this.prev, this.pos);
    const y = feetY + HALF + RADIUS;
    this.body.setNextKinematicTranslation({ x, y, z });
    this.phys.step();
    Object.assign(this.pos, { x, y, z });
    this.vy = 0;
    this.grounded = true;
    this.swimming = false;
    this.haul = null;
  }

  /** The floor under the feet rose or fell (the tide under a boat or a deck). */
  lift(dy: number) {
    const t = this.body.translation();
    this.body.setTranslation({ x: t.x, y: t.y + dy, z: t.z }, true);
    this.body.setNextKinematicTranslation({ x: t.x, y: t.y + dy, z: t.z });
    this.pos.y += dy;
  }

  teleport(x: number, y: number, z: number) {
    this.body.setTranslation({ x, y, z }, true);
    Object.assign(this.pos, { x, y, z });
    Object.assign(this.prev, this.pos);
    this.vy = 0;
    this.swimming = false;
    this.haul = null;
  }

  /** Metres from `o` along the unit direction `d` to the first solid that is not the player, or `max`. */
  sightDistance(o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, max: number) {
    this.ray.origin = { x: o.x, y: o.y, z: o.z };
    this.ray.dir = { x: d.x, y: d.y, z: d.z };
    const hit = this.phys.world.castRay(this.ray, max, true, undefined, undefined, this.collider);
    return hit ? hit.timeOfImpact : max;
  }
}
