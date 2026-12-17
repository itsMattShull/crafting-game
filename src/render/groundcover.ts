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
export type SpreaderLevel = 1 | 2 | 3 | 4;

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
  flower: [5, 8, 12, 18],
};

/** Flower colours by seed rarity; level N can use every tier up to N. */
export const FLOWER_TIERS: readonly (readonly number[])[] = [
  [0xffffff, 0xffe066], // common
  [0xff8fb8, 0xff7a59], // uncommon
  [0xb892ff, 0x7ad7ff], // rare
  [0xff3b5c, 0xffc83d, 0x58f0c0], // exotic
];

const DENSITY: Record<CoverKind, number> = { grass: 1.6, flower: 0.5 }; // instances per m^2 at the centre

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
  private readonly byId = new Map<string, THREE.InstancedMesh[]>();

  constructor(
    terraform: TerraformUniform,
    private readonly heightAt: (x: number, z: number) => number,
    /** Optional veto, e.g. under water or inside a building. */
    private readonly skip: (x: number, y: number, z: number) => boolean = () => false,
  ) {
    this.kit = groundCoverKit(terraform);
  }

  static radius(kind: CoverKind, level: SpreaderLevel): number {
    return SPREADER_RADIUS[kind][level - 1];
  }

  /** Add or replace (level up) a spreader's cover. */
  set(sp: Spreader) {
    this.remove(sp.id);
    const R = GroundCover.radius(sp.kind, sp.level);
    const rand = rng(hash(sp.id));
    const count = Math.round(Math.PI * R * R * DENSITY[sp.kind]);
    const pts: { x: number; y: number; z: number; s: number; r: number; c: number }[] = [];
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
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      pts.forEach((p, i) => {
        q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, p.r);
        m.compose(new THREE.Vector3(p.x, p.y - 0.03, p.z), q, new THREE.Vector3(p.s, p.s, p.s));
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, tintFn(p));
      });
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
      meshes.push(mesh);
    };
    if (sp.kind === 'grass') build(this.kit.grass, grassTint);
    else {
      build(this.kit.stem, grassTint);
      build(this.kit.flower, flowerTint);
    }
    this.byId.set(sp.id, meshes);
  }

  remove(id: string) {
    for (const m of this.byId.get(id) ?? []) {
      this.group.remove(m);
      m.geometry.dispose();
      m.dispose();
    }
    this.byId.delete(id);
  }
}
