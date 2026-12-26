import * as THREE from 'three';
import { HIVE_RADIUS, MEADOW_SECONDS } from '../sim/production';
import { FLOWER_TIERS, SPREADER_RADIUS } from './groundcover';
import { groundCoverKit } from './vegetation';
import type { TerraformUniform } from './terrain';

/**
 * What a busy Pollinator Hive does to the world around it (sim/production.ts):
 *  - wildflowers creep out from each Flower Bloomer in its radius until the whole 20 m disc is in flower
 *  - bees (small glowing specks) fly out to the flowers, hover, and fly home; at night they stay in the Hive
 */
export interface HiveView {
  id: number;
  x: number;
  y: number;
  z: number;
  /** top of the Hive, where the bees go in and out */
  top: number;
  /** seconds of spreading (0..MEADOW_SECONDS) */
  meadow: number;
  /** busy: powered with a Bloomer in reach */
  busy: boolean;
  /** Flower Bloomers in reach: position and level */
  bloomers: { x: number; z: number; level: number }[];
}

const DENSITY = 0.32; // wildflowers per m^2 when the meadow is full
const BEES = 16;
const BEE_SPEED = 2.6;
/** How far ahead of a flower's reach distance the spread front fades it in (m). */
const FRONT = 2.5;

interface Flower {
  x: number;
  y: number;
  z: number;
  s: number;
  r: number;
  /** distance past the nearest Bloomer's edge: the spread front reaches it at this many metres */
  at: number;
}
interface Bee {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  /** 0..1 along the current flight, then hovering for `wait` seconds */
  u: number;
  len: number;
  wait: number;
  home: boolean;
  seed: number;
}
interface Hive {
  key: string;
  flowers: Flower[];
  reach: number;
  meshes: THREE.InstancedMesh[];
  shown: number;
  bees: Bee[];
  points: THREE.Points;
}

function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let beeTex: THREE.Texture | null = null;
function beeTexture(): THREE.Texture {
  if (beeTex) return beeTex;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,240,170,1)');
  grad.addColorStop(0.35, 'rgba(255,200,60,0.95)');
  grad.addColorStop(1, 'rgba(255,170,30,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  beeTex = new THREE.CanvasTexture(c);
  beeTex.colorSpace = THREE.SRGBColorSpace;
  return beeTex;
}

export class HiveFx {
  readonly group = new THREE.Group();
  private readonly kit;
  private readonly hives = new Map<number, Hive>();
  private clock = 0;
  private readonly beeMat = new THREE.PointsMaterial({
    size: 0.11,
    map: beeTexture(),
    transparent: true,
    depthWrite: false,
    color: 0xffffff,
  });

  constructor(
    terraform: TerraformUniform,
    private readonly heightAt: (x: number, z: number) => number,
    /** where no wildflower may grow (buildings, machines, water) */
    private readonly skip: (x: number, y: number, z: number) => boolean,
  ) {
    this.kit = groundCoverKit(terraform);
    this.group.name = 'hives';
  }

  /** The bees' point sprites, for the loading warm-up (their flowers share the ground cover's shaders). */
  standIns(): THREE.Object3D[] {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
    return [new THREE.Points(g, this.beeMat)];
  }

  /** How many bees are out right now (tests and the buzz). */
  beesOut(id: number): number {
    return this.hives.get(id)?.bees.filter((b) => !b.home).length ?? 0;
  }

  update(views: readonly HiveView[], dt: number, night: boolean) {
    this.clock += dt;
    const live = new Set<number>();
    for (const v of views) {
      live.add(v.id);
      const key = `${v.x.toFixed(1)},${v.z.toFixed(1)}|${v.bloomers.map((b) => `${b.x.toFixed(1)},${b.z.toFixed(1)},${b.level}`).join(';')}`;
      let h = this.hives.get(v.id);
      if (!h || h.key !== key) {
        if (h) this.drop(v.id);
        h = this.build(v, key);
        this.hives.set(v.id, h);
      }
      this.grow(h, v.meadow / MEADOW_SECONDS);
      this.fly(h, v, dt, night);
    }
    for (const id of [...this.hives.keys()]) if (!live.has(id)) this.drop(id);
  }

  private build(v: HiveView, key: string): Hive {
    const rand = rng(v.id * 7919 + 17);
    const flowers: Flower[] = [];
    let reach = 1;
    const n = Math.round(Math.PI * HIVE_RADIUS * HIVE_RADIUS * DENSITY);
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * HIVE_RADIUS;
      const x = v.x + Math.cos(a) * d;
      const z = v.z + Math.sin(a) * d;
      const s = 0.65 + rand() * 0.7;
      const r = rand() * Math.PI * 2;
      // a Bloomer's own flowers already cover its disc: the meadow fills the rest of the Hive's reach
      let at = Infinity;
      for (const b of v.bloomers)
        at = Math.min(at, Math.hypot(x - b.x, z - b.z) - SPREADER_RADIUS.flower[b.level - 1] * 0.85);
      if (at < 0 || !Number.isFinite(at)) continue;
      const y = this.heightAt(x, z);
      if (this.skip(x, y, z)) continue;
      flowers.push({ x, y, z, s, r, at });
      reach = Math.max(reach, at);
    }
    const lvl = Math.max(1, ...v.bloomers.map((b) => b.level));
    const palette = FLOWER_TIERS.slice(0, lvl).flat();
    const grassTint = (c: number) =>
      new THREE.Color().setHSL(0.22 + (c - 0.5) * 0.1, 0.55, 0.52).multiplyScalar(1.1);
    const meshes: THREE.InstancedMesh[] = [];
    for (const [geo, tint] of [
      [this.kit.stem, (i: number) => grassTint((i * 0.618) % 1)],
      [
        this.kit.flower,
        (i: number) => new THREE.Color(palette[(i * 7 + 3) % palette.length]).multiplyScalar(1.4),
      ],
    ] as const) {
      if (!flowers.length) break;
      const g = geo.clone();
      g.setAttribute('aThr', new THREE.InstancedBufferAttribute(new Float32Array(flowers.length).fill(2), 1));
      g.setAttribute('aSwap', new THREE.InstancedBufferAttribute(new Float32Array(flowers.length), 1));
      const mesh = new THREE.InstancedMesh(g, this.kit.material, flowers.length);
      flowers.forEach((_, i) => mesh.setColorAt(i, tint(i)));
      mesh.receiveShadow = true;
      this.group.add(mesh);
      meshes.push(mesh);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BEES * 3), 3));
    const points = new THREE.Points(geo, this.beeMat);
    points.frustumCulled = false;
    this.group.add(points);
    const bees: Bee[] = [];
    for (let i = 0; i < BEES; i++)
      bees.push({
        ax: v.x,
        ay: v.top,
        az: v.z,
        bx: v.x,
        by: v.top,
        bz: v.z,
        u: 1,
        len: 0,
        wait: rand() * 4,
        home: true,
        seed: rand() * 100,
      });
    const h: Hive = { key, flowers, reach, meshes, shown: -1, bees, points };
    for (const m of meshes) m.computeBoundingSphere();
    return h;
  }

  /** Fade the wildflowers in as the spread front passes them. */
  private grow(h: Hive, p: number) {
    if (Math.abs(p - h.shown) < 0.003 && h.shown >= 0) return;
    h.shown = p;
    const front = p * (h.reach + FRONT);
    h.flowers.forEach((f, i) => {
      const k = Math.min(1, Math.max(0, (front - f.at) / FRONT));
      const e = k * k * (3 - 2 * k);
      _q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, f.r);
      _pos.set(f.x, f.y - 0.03, f.z);
      _scl.setScalar(f.s * e);
      _m.compose(_pos, _q, _scl);
      for (const mesh of h.meshes) mesh.setMatrixAt(i, _m);
    });
    for (const mesh of h.meshes) mesh.instanceMatrix.needsUpdate = true;
  }

  /** Bees fly from the Hive to a flower, hover a moment, and fly back; a busy Hive keeps most of them out by day. */
  private fly(h: Hive, v: HiveView, dt: number, night: boolean) {
    const out = v.busy && !night;
    const pos = h.points.geometry.attributes.position as THREE.BufferAttribute;
    const open = h.flowers.filter(
      (f) => f.at < (v.meadow / MEADOW_SECONDS) * (h.reach + FRONT) - FRONT * 0.5,
    );
    let visible = 0;
    h.bees.forEach((b, i) => {
      if (b.u < 1) {
        b.u = Math.min(1, b.u + (BEE_SPEED * dt) / Math.max(0.5, b.len));
      } else if ((b.wait -= dt) <= 0) {
        // pick the next leg: home if it was out (or the bees are called in), else out to a flower
        const goHome = !b.home || !out;
        let tx = v.x;
        let ty = v.top;
        let tz = v.z;
        if (!goHome) {
          const r = Math.abs(Math.sin(b.seed * 12.9898 + this.clock * 0.37));
          if (open.length && r < 0.7) {
            const f = open[Math.floor(r * 1000) % open.length];
            tx = f.x;
            ty = f.y + 0.5 * f.s;
            tz = f.z;
          } else if (v.bloomers.length) {
            const bl = v.bloomers[Math.floor(r * 97) % v.bloomers.length];
            const a = r * 40;
            const d = 1.5 + ((r * 31) % 1) * SPREADER_RADIUS.flower[bl.level - 1] * 0.8;
            tx = bl.x + Math.cos(a) * d;
            tz = bl.z + Math.sin(a) * d;
            ty = this.heightAt(tx, tz) + 0.45;
          }
        }
        if (goHome && b.home) {
          b.wait = 0.5 + Math.random() * 2;
        } else {
          b.ax = b.bx;
          b.ay = b.by;
          b.az = b.bz;
          b.bx = tx;
          b.by = ty;
          b.bz = tz;
          b.len = Math.hypot(tx - b.ax, ty - b.ay, tz - b.az);
          b.u = 0;
          b.home = goHome;
          b.wait = goHome ? 1 + Math.random() * 3 : 1.2 + Math.random() * 2.5;
        }
      }
      const atHome = b.home && b.u >= 1;
      if (atHome) {
        pos.setXYZ(i, 0, -9999, 0);
        return;
      }
      visible++;
      // an arc with a lazy wobble; hovering bees drift around their flower
      const u = b.u;
      const t = this.clock * 6 + b.seed;
      const lift = Math.sin(Math.PI * u) * Math.min(2.2, b.len * 0.18);
      const wob = (1 - u) * u * 0.8 + (u >= 1 ? 0.18 : 0.06);
      pos.setXYZ(
        i,
        b.ax + (b.bx - b.ax) * u + Math.sin(t) * wob,
        b.ay + (b.by - b.ay) * u + lift + Math.sin(t * 1.7) * wob * 0.5,
        b.az + (b.bz - b.az) * u + Math.cos(t * 1.3) * wob,
      );
    });
    pos.needsUpdate = true;
    h.points.visible = visible > 0;
  }

  private drop(id: number) {
    const h = this.hives.get(id);
    if (!h) return;
    for (const m of h.meshes) {
      this.group.remove(m);
      m.geometry.dispose();
      m.dispose();
    }
    this.group.remove(h.points);
    h.points.geometry.dispose();
    this.hives.delete(id);
  }
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scl = new THREE.Vector3();
