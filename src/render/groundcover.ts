import * as THREE from 'three';
import { groundCoverKit } from './vegetation';
import type { TerraformUniform } from './terrain';
import { GRASS_RADIUS } from '../sim/production';

/**
 * Machine-grown ground cover. Grass and flowers are never scattered by the world: an outdoor Grass Spreader or
 * Flower Bloomer fills a disc around itself. Four unlock levels each; higher levels cover a larger radius and (for
 * flowers) accept rarer seeds, which unlock rarer colours.
 */
export type CoverKind = 'grass' | 'flower';
export type SpreaderLevel = 1 | 2 | 3 | 4 | 5;

export interface Spreader {
  id: string;
  kind: CoverKind;
  level: SpreaderLevel;
  x: number;
  z: number;
}

/** Radius in metres per level (index 0 = level 1). Placeholder numbers for the design to tune. */
export const SPREADER_RADIUS: Record<CoverKind, readonly number[]> = {
  grass: GRASS_RADIUS,
  flower: [5, 8, 12, 18, 26],
};

/** Flower colours by seed rarity; level N can use every tier up to N. */
export const FLOWER_TIERS: readonly (readonly number[])[] = [
  [0xffffff, 0xffe066], // common
  [0xff8fb8, 0xff7a59], // uncommon
  [0xb892ff, 0x7ad7ff], // rare
  [0xff3b5c, 0xffc83d, 0x58f0c0], // exotic
  [0x4f7bff, 0xff4fd8, 0xeafcff], // from the old city's seed banks (level 5)
];

const DENSITY: Record<CoverKind, number> = { grass: 1.6, flower: 0.5 }; // instances per m^2 at the centre

/** Blade size at a given fullness (0 = just cut, 1 = fully grown): cut grass is short stubble, never bare. */
const CUT_HEIGHT = 0.18;
const CUT_WIDTH = 0.65;
/** How fast a cut patch visibly drops (fullness per second); regrowth follows the sim directly. */
const SHRINK_RATE = 2.5;

interface Floor {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
interface Blade {
  x: number;
  y: number;
  z: number;
  s: number;
  r: number;
  c: number;
}
interface Patch {
  meshes: THREE.InstancedMesh[];
  pts: Blade[];
  /** Fullness shown now, the fullness the sim asks for, and the fullness last written to the matrices. */
  shown: number;
  target: number;
  written: number;
}

function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}
function rng(seed: number) {
  let a = seed || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class GroundCover {
  readonly group = new THREE.Group();
  private readonly kit;
  private readonly byId = new Map<string, Patch>();

  constructor(
    terraform: TerraformUniform,
    private readonly heightAt: (x: number, z: number) => number,
    /** Optional veto, e.g. under water or inside a building. */
    private readonly skip: (x: number, y: number, z: number) => boolean = () => false,
  ) {
    this.kit = groundCoverKit(terraform);
  }

  /** One blade of each kind, coloured per instance like a planted patch, for the loading warm-up. */
  standIns(): THREE.Object3D[] {
    return [this.kit.grass, this.kit.stem, this.kit.flower].map((geo) => {
      const g = geo.clone();
      g.setAttribute('aThr', new THREE.InstancedBufferAttribute(new Float32Array(1).fill(2), 1));
      g.setAttribute('aSwap', new THREE.InstancedBufferAttribute(new Float32Array(1), 1));
      const mesh = new THREE.InstancedMesh(g, this.kit.material, 1);
      mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      mesh.receiveShadow = true;
      return mesh;
    });
  }

  static radius(kind: CoverKind, level: SpreaderLevel): number {
    return SPREADER_RADIUS[kind][level - 1];
  }

  /** Add or replace (level up) a spreader's cover. `fullness` (0..1) sets how tall it starts. */
  set(sp: Spreader, fullness = 1) {
    this.remove(sp.id);
    const R = GroundCover.radius(sp.kind, sp.level);
    const rand = rng(hash(sp.id));
    const count = Math.round(Math.PI * R * R * DENSITY[sp.kind]);
    const pts: Blade[] = [];
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * R;
      // thin out toward the rim so the edge reads as a spreading patch, not a hard disc
      if (rand() > 1 - 0.85 * Math.pow(d / R, 2.5)) continue;
      const x = sp.x + Math.cos(a) * d;
      const z = sp.z + Math.sin(a) * d;
      const y = this.heightAt(x, z);
      if (this.skip(x, y, z)) continue;
      pts.push({ x, y, z, s: 0.7 + rand() * 0.7, r: rand() * Math.PI * 2, c: rand() });
    }
    if (!pts.length) return;
    const tint = new THREE.Color();
    const grassTint = (p: { c: number }) =>
      tint
        .setHSL(0.22 + (p.c - 0.5) * 0.1, 0.55, 0.52)
        .multiplyScalar(1.1)
        .clone();
    const palette = FLOWER_TIERS.slice(0, sp.level).flat();
    const flowerTint = (p: { c: number }) =>
      new THREE.Color(palette[Math.floor(p.c * 977) % palette.length]).multiplyScalar(1.4);
    const meshes: THREE.InstancedMesh[] = [];
    const build = (geo: THREE.BufferGeometry, tintFn: (p: { c: number }) => THREE.Color) => {
      const g = geo.clone();
      g.setAttribute('aThr', new THREE.InstancedBufferAttribute(new Float32Array(pts.length).fill(2), 1));
      g.setAttribute('aSwap', new THREE.InstancedBufferAttribute(new Float32Array(pts.length), 1));
      const mesh = new THREE.InstancedMesh(g, this.kit.material, pts.length);
      pts.forEach((p, i) => mesh.setColorAt(i, tintFn(p)));
      mesh.receiveShadow = true;
      this.group.add(mesh);
      meshes.push(mesh);
    };
    if (sp.kind === 'grass') build(this.kit.grass, grassTint);
    else {
      build(this.kit.stem, grassTint);
      build(this.kit.flower, flowerTint);
    }
    const f = clamp01(fullness);
    const patch: Patch = { meshes, pts, shown: f, target: f, written: -1 };
    this.write(patch);
    for (const mesh of meshes) mesh.computeBoundingSphere();
    this.byId.set(sp.id, patch);
  }

  /**
   * How grown a patch should be (0 = all cut, 1 = full). Cutting drops it in steps, regrowth raises it slowly;
   * the blades shrink and grow to match.
   */
  setFullness(id: string, fullness: number) {
    const p = this.byId.get(id);
    if (p) p.target = clamp01(fullness);
  }

  /** Ease each patch toward its fullness and rewrite blade sizes when they visibly change. */
  update(dt: number) {
    for (const p of this.byId.values()) {
      if (p.shown === p.target && p.written === p.shown) continue;
      // a cut shrinks quickly so the player sees it; growth already comes in small steps from the sim
      p.shown = p.target < p.shown ? Math.max(p.target, p.shown - SHRINK_RATE * dt) : p.target;
      if (Math.abs(p.shown - p.written) >= 0.01 || p.shown === p.target) this.write(p);
    }
  }

  /** Floors the grass must not poke up through: blades on them are not drawn. */
  setFloors(floors: readonly Floor[]) {
    const key = JSON.stringify(floors);
    if (key === this.floorKey) return;
    this.floorKey = key;
    this.floors = floors;
    for (const p of this.byId.values()) p.written = -1;
  }
  private floors: readonly Floor[] = [];
  private floorKey = '[]';
  private floored = (x: number, z: number) =>
    this.floors.some((f) => x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1);

  private write(p: Patch) {
    if (p.written === p.shown) return;
    p.written = p.shown;
    const h = CUT_HEIGHT + (1 - CUT_HEIGHT) * p.shown;
    const w = CUT_WIDTH + (1 - CUT_WIDTH) * p.shown;
    const off = p.pts.map((b) => this.floored(b.x, b.z));
    for (const mesh of p.meshes) {
      p.pts.forEach((b, i) => {
        _q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, b.r);
        _pos.set(b.x, b.y - 0.03, b.z);
        _scl.set(b.s * w, b.s * h, b.s * w).multiplyScalar(off[i] ? 0 : 1);
        mesh.setMatrixAt(i, _m.compose(_pos, _q, _scl));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  remove(id: string) {
    for (const m of this.byId.get(id)?.meshes ?? []) {
      this.group.remove(m);
      m.geometry.dispose();
      m.dispose();
    }
    this.byId.delete(id);
  }
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 1));
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scl = new THREE.Vector3();
