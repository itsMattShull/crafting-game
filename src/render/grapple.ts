/**
 * The Grapple: anchor posts stand at the top of Frost Spine's ice cliffs (sim/frost-terrain.ts GRAPPLE_ANCHORS)
 * and on ledges in the Drowned City (sim/drowned-anchors.ts). Each holds its lit ring on a boom out over the edge, so it
 * shows from underneath (on the post itself the ledge hid it). From below, look at a post's ring and click: the line fires, bites and reels you up. From the
 * top, stand by the post and click to lower yourself again. This draws the posts and the line and moves the player
 * along it; the arm and tool are the viewmodel's.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { DROWNED_ANCHORS } from '../sim/drowned-anchors';
import { GRAPPLE_ANCHORS } from '../sim/frost-terrain';
import { heightAt } from '../sim/terrain';
import { activeZone } from '../sim/zone';

/** Height of the eye on top of a post, above its foot. */
const POST_UP = 0.6;
/** The lit ring hangs from the boom: its centre above the post's foot, low enough for the reel to pass over it. */
const RING_HANG = 0.22;
const BOOM_UP = 0.56;
const RING_RADIUS = 0.3;
/** Tipped to face out and down, so it reads as a ring from underneath. */
const RING_TILT = 0.75;
/** How far out an ice wall post's boom reaches: past the rounded lip. */
const CLIFF_REACH = 1.85;
/** How far the line reaches, and how close to the crosshair the ring has to be. */
export const GRAPPLE_RANGE = 40;
const AIM_DEG = 9;
const FIRE_SECONDS = 0.3;
const REEL_SPEED = 9;
/** The player's position is their middle: this far above their feet. */
const BODY = 1.1;

export interface GrapplePost {
  id: string;
  /** the lit ring, out at the end of the boom */
  ring: THREE.Vector3;
  /** how far out from the post it hangs */
  reach: number;
  /** where the reel ends: on the flat above the cliff */
  top: THREE.Vector3;
  /** and where lowering ends: on the flat below */
  foot: THREE.Vector3;
  /** just out over the lip, so the way up and down clears it */
  lip: THREE.Vector3;
  base: THREE.Vector3;
  /** how far below the post the line can be fired from */
  rise?: number;
}

export interface GrappleTarget {
  post: GrapplePost;
  down: boolean;
}

function ringAt(base: THREE.Vector3, lip: THREE.Vector3, reach: number): THREE.Vector3 {
  const out = lip.clone().sub(base).setY(0).normalize();
  return base
    .clone()
    .addScaledVector(out, reach)
    .setY(base.y + RING_HANG);
}

/** The Drowned City's posts are placed by hand: they stand on buildings, not on the ground. */
function cityPosts(): GrapplePost[] {
  const v = (p: { x: number; y: number; z: number }, up = 0) => new THREE.Vector3(p.x, p.y + up, p.z);
  return DROWNED_ANCHORS.map((a) => ({
    id: a.id,
    base: v(a.base),
    ring: ringAt(v(a.base), v(a.lip), a.reach),
    reach: a.reach,
    lip: v(a.lip),
    top: v(a.top, BODY + 0.05),
    foot: v(a.foot, BODY + 0.05),
    rise: a.rise,
  }));
}

export function buildPosts(seed: number): GrapplePost[] {
  if (activeZone() === 'drowned') return cityPosts();
  return GRAPPLE_ANCHORS.map((a) => {
    const dir = new THREE.Vector2(a.top.x - a.foot.x, a.top.z - a.foot.z);
    const len = dir.length();
    dir.divideScalar(len);
    const at = (s: number) => ({ x: a.foot.x + dir.x * s, z: a.foot.z + dir.y * s });
    const rise = (s: number) =>
      heightAt(at(s + 0.25).x, at(s + 0.25).z, seed) - heightAt(at(s).x, at(s).z, seed);
    // the lip is where the steepest part of the wall eases off; the ground may go on climbing gently behind it
    let edge = 0;
    for (let s = 0.25; s < len; s += 0.25) if (rise(s) > rise(edge)) edge = s;
    while (edge < len && rise(edge) > 0.2) edge += 0.25;
    const p = at(edge + 0.2);
    const base = new THREE.Vector3(p.x, heightAt(p.x, p.z, seed), p.z);
    const l = at(edge - 1.6);
    const t = at(edge + 2.2);
    const f = at(Math.max(0, edge - 4));
    const lip = new THREE.Vector3(l.x, base.y + BODY + 0.5, l.z);
    return {
      id: a.id,
      base,
      ring: ringAt(base, lip, CLIFF_REACH),
      reach: CLIFF_REACH,
      lip,
      top: new THREE.Vector3(t.x, heightAt(t.x, t.z, seed) + BODY + 0.05, t.z),
      foot: new THREE.Vector3(f.x, heightAt(f.x, f.z, seed) + BODY + 0.05, f.z),
    };
  });
}

/** A plain post with a bright ring, used until (or if) the landmark model cannot load. */
function plainPost(): THREE.Group {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0x6b7480, metalness: 0.7, roughness: 0.45 });
  const lit = new THREE.MeshStandardMaterial({
    color: 0xff9a3c,
    emissive: 0xff7a1a,
    emissiveIntensity: 1.2,
  });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, POST_UP, 10), steel);
  pole.position.y = POST_UP / 2;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 8, 20), lit);
  ring.position.y = POST_UP;
  g.add(pole, ring);
  return g;
}

/** A steel rod between two points. */
function rod(a: THREE.Vector3, b: THREE.Vector3, radius: number): THREE.BufferGeometry {
  const d = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(radius, radius, d.length(), 8);
  g.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()),
  );
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

/** The arm over the edge (+z) with its lit ring and a soft halo, so the ring can be picked out from far below. */
function boom(reach: number, halo: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const p = (y: number, z: number) => new THREE.Vector3(0, y, z);
  const tip = p(BOOM_UP, reach);
  const arm = mergeGeometries([
    rod(p(BOOM_UP - 0.08, 0), tip, 0.05),
    rod(p(0.1, 0.25), p(BOOM_UP - 0.04, reach * 0.75), 0.028),
    rod(
      tip,
      p(RING_HANG + RING_RADIUS * Math.cos(RING_TILT), reach + RING_RADIUS * Math.sin(RING_TILT)),
      0.022,
    ),
  ]);
  const steel = new THREE.MeshStandardMaterial({ color: 0x4a535c, metalness: 0.75, roughness: 0.45 });
  const lit = new THREE.MeshStandardMaterial({
    color: 0xff9a3c,
    emissive: 0xff7a1a,
    emissiveIntensity: 1.6,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(RING_RADIUS, 0.055, 10, 28), lit);
  ring.position.set(0, RING_HANG, reach);
  ring.rotation.x = RING_TILT;
  const shine = new THREE.Sprite(
    new THREE.SpriteMaterial({
      color: 0xff8a2a,
      map: halo,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0.28,
    }),
  );
  shine.position.copy(ring.position);
  shine.scale.setScalar(1.6);
  g.add(new THREE.Mesh(arm, steel), ring, shine);
  return g;
}

export class Grapple {
  readonly group = new THREE.Group();
  readonly posts: GrapplePost[];
  private line: THREE.Mesh;
  private hook: THREE.Mesh;
  private glow: THREE.Sprite;
  private run: {
    target: GrappleTarget;
    t: number;
    path: THREE.Vector3[];
    length: number;
    hit: boolean;
  } | null = null;
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();

  constructor(seed: number) {
    this.posts = buildPosts(seed);
    const halo = softDot();
    for (const p of this.posts) {
      const holder = new THREE.Group();
      holder.position.copy(p.base);
      // +z faces out over the drop
      holder.rotation.y = Math.atan2(p.lip.x - p.base.x, p.lip.z - p.base.z);
      const plain = plainPost();
      holder.add(plain, boom(p.reach, halo));
      this.group.add(holder);
      void new GLTFLoader()
        .setMeshoptDecoder(MeshoptDecoder)
        .loadAsync(`${import.meta.env.BASE_URL}models/landmarks/fs_grapple_post.glb`)
        .then((gltf) => {
          holder.remove(plain);
          holder.add(gltf.scene);
        })
        .catch(() => {});
    }
    const rope = new THREE.CylinderGeometry(0.012, 0.012, 1, 6, 1, true);
    rope.translate(0, 0.5, 0);
    rope.rotateX(Math.PI / 2);
    this.line = new THREE.Mesh(rope, new THREE.MeshStandardMaterial({ color: 0x2c2f33, roughness: 0.6 }));
    this.hook = new THREE.Mesh(
      new THREE.ConeGeometry(0.07, 0.22, 8).rotateX(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 0.8, roughness: 0.35 }),
    );
    this.line.visible = this.hook.visible = false;
    this.line.frustumCulled = this.hook.frustumCulled = false;
    this.glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        color: 0x7fe9ff,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        transparent: true,
        opacity: 0.55,
        map: dot(),
      }),
    );
    this.glow.visible = false;
    this.group.add(this.line, this.hook, this.glow);
  }

  get active(): boolean {
    return !!this.run;
  }

  /** What a click would grab: a post whose ring is under the crosshair from below, or the post you stand by on top. */
  aim(eye: THREE.Vector3, forward: THREE.Vector3): GrappleTarget | null {
    if (this.run) return null;
    let best: GrappleTarget | null = null;
    let bestAngle = Infinity;
    for (const post of this.posts) {
      const d = this.a.copy(post.ring).sub(eye);
      const dist = d.length();
      if (dist > GRAPPLE_RANGE) continue;
      const angle = THREE.MathUtils.radToDeg(d.angleTo(forward));
      // on top means standing by it, not a floor or more above it
      const onTop =
        eye.y > post.base.y &&
        eye.y < post.base.y + 4 &&
        Math.hypot(eye.x - post.base.x, eye.z - post.base.z) < 3.5;
      if (onTop) {
        if (angle < 55) return { post, down: true };
        continue;
      }
      // a near post is a bigger target
      const limit = Math.max(AIM_DEG, THREE.MathUtils.radToDeg(Math.atan(1.6 / dist)));
      const near = !post.rise || post.base.y - eye.y < post.rise;
      if (eye.y < post.base.y - 2 && near && angle < limit && angle < bestAngle) {
        best = { post, down: false };
        bestAngle = angle;
      }
    }
    return best;
  }

  /** Mark the ring that a click would grab (null: none). */
  highlight(target: GrappleTarget | null, time: number): void {
    this.glow.visible = !!target;
    if (!target) return;
    this.glow.position.copy(target.post.ring);
    this.glow.scale.setScalar(0.7 + 0.12 * Math.sin(time * 6));
  }

  fire(target: GrappleTarget, from: { x: number; y: number; z: number }): void {
    const { post, down } = target;
    const start = new THREE.Vector3(from.x, from.y, from.z);
    const path = down
      ? [start, post.lip.clone(), post.foot.clone()]
      : [start, post.lip.clone(), post.top.clone()];
    let length = 0;
    for (let i = 1; i < path.length; i++) length += path[i].distanceTo(path[i - 1]);
    this.run = { target, t: 0, path, length, hit: false };
  }

  /**
   * Move along the line. `hand` is where the line leaves the tool (world space). Returns where the player's middle
   * should be now, or null while the hook is still flying, and says which moments just happened.
   */
  update(
    dt: number,
    hand: THREE.Vector3,
  ): { pos: THREE.Vector3 | null; hit: boolean; reeling: boolean; done: boolean } {
    const run = this.run;
    if (!run) return { pos: null, hit: false, reeling: false, done: false };
    run.t += dt;
    const ring = run.target.post.ring;
    const fly = Math.min(1, run.t / FIRE_SECONDS);
    const tip = this.b.copy(hand).lerp(ring, fly);
    this.line.visible = this.hook.visible = true;
    this.line.position.copy(hand);
    this.line.lookAt(tip);
    this.line.scale.set(1, 1, Math.max(0.01, hand.distanceTo(tip)));
    this.hook.position.copy(tip);
    this.hook.lookAt(ring);
    const hit = fly >= 1 && !run.hit;
    if (hit) run.hit = true;
    if (run.t < FIRE_SECONDS + 0.1) return { pos: null, hit, reeling: false, done: false };
    // ease in and out along the path
    const total = run.length / REEL_SPEED + 0.35;
    const u = Math.min(1, (run.t - FIRE_SECONDS - 0.1) / total);
    let left = u * u * (3 - 2 * u) * run.length;
    const pos = new THREE.Vector3().copy(run.path[run.path.length - 1]);
    for (let i = 1; i < run.path.length; i++) {
      const seg = run.path[i].distanceTo(run.path[i - 1]);
      if (left <= seg) {
        pos.copy(run.path[i - 1]).lerp(run.path[i], seg ? left / seg : 1);
        break;
      }
      left -= seg;
    }
    const done = u >= 1;
    if (done) this.stop();
    return { pos, hit, reeling: !done, done };
  }

  stop(): void {
    this.run = null;
    this.line.visible = this.hook.visible = false;
  }
}

function softDot(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,0.9)');
  r.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function dot(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,0)');
  r.addColorStop(0.55, 'rgba(255,255,255,0)');
  r.addColorStop(0.72, 'rgba(255,255,255,1)');
  r.addColorStop(0.9, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
