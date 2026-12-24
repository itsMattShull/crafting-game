import * as THREE from 'three';
import { SAPLING_SHARE, growth, isGrown, type GroveTree } from '../sim/grove';
import type { PropSolid } from './rocks';
import type { TerraformUniform } from './terrain';
import { leafLod, vegMaterial, vegVariants, type VegKind, type VegVariant } from './vegkit';

/**
 * Sapling Nursery trees (sim/grove.ts). Each tree starts as a sapling and grows to full height; at SAPLING_SHARE of
 * its growth the young tree model takes over at the same height, so the swap is not visible. Drawn with the
 * vegetation kit's broadleaf and pine models in shared instanced meshes, with the same distance detail levels as
 * world plants. Capacity is fixed; the sim caps trees per Nursery, and machines are capped too.
 */
const CAP = 512;
/** Height of the sapling models relative to the grown trees, so the young tree starts where the sapling ends. */
const YOUNG_START = 0.3;
/** Distances (m) where trees switch to cheaper leaf cards. */
const LOD_AT = [100, 185];

interface Slot {
  meshes: THREE.InstancedMesh[][]; // [part][lod]
}

function hashTint(t: GroveTree): THREE.Color {
  return new THREE.Color().setScalar(0.82 + 0.36 * ((t.v * 7.31 + t.s) % 1));
}

export class GroveRenderer {
  readonly group = new THREE.Group();
  private readonly slots = new Map<string, Slot>();
  private key = '';
  private timer = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly p = new THREE.Vector3();
  private readonly sc = new THREE.Vector3();
  /** Trunk colliders of the grown-up trees, rebuilt when they change. */
  solids: PropSolid[] = [];
  solidsKey = '';

  constructor(private readonly terraform: TerraformUniform) {
    this.group.name = 'grove';
  }

  private slot(kind: VegKind, vi: number, v: VegVariant): Slot {
    const id = `${kind}:${vi}`;
    let s = this.slots.get(id);
    if (s) return s;
    s = { meshes: [] };
    for (const part of v.parts) {
      const lods: THREE.InstancedMesh[] = [];
      const levels = kind === 'broad' || kind === 'pine' ? 3 : 1;
      for (let lv = 0; lv < levels; lv++) {
        const g = leafLod(part, lv).clone();
        g.setAttribute('aThr', new THREE.InstancedBufferAttribute(new Float32Array(CAP).fill(2), 1));
        g.setAttribute('aSwap', new THREE.InstancedBufferAttribute(new Float32Array(CAP), 1));
        g.setAttribute('aHeal', new THREE.InstancedBufferAttribute(new Float32Array(CAP), 1));
        const mesh = new THREE.InstancedMesh(g, vegMaterial(part.leaf, this.terraform), CAP);
        mesh.count = 0;
        mesh.visible = false;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        if (part.leaf) mesh.userData.noAO = true;
        if (part.leaf)
          mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3).fill(1), 3);
        this.group.add(mesh);
        lods.push(mesh);
      }
      s.meshes.push(lods);
    }
    this.slots.set(id, s);
    return s;
  }

  /** Redraw the trees: cheap enough to run every frame, but only rebuilds when growth or detail level changes. */
  update(trees: readonly GroveTree[], cam: THREE.Vector3, dt: number) {
    this.timer -= dt;
    let k = `${trees.length}`;
    for (const t of trees) {
      const d = Math.hypot(t.x - cam.x, t.z - cam.z);
      k += `|${t.id}:${Math.round(growth(t) * 400)}:${d > LOD_AT[1] ? 2 : d > LOD_AT[0] ? 1 : 0}`;
    }
    if (k === this.key || (this.timer > 0 && k.split('|')[0] === this.key.split('|')[0])) return;
    this.key = k;
    this.timer = 0.1;
    const counts = new Map<THREE.InstancedMesh, number>();
    for (const s of this.slots.values())
      for (const lods of s.meshes) for (const mesh of lods) counts.set(mesh, 0);
    for (const t of trees) {
      const f = growth(t);
      const young = f < SAPLING_SHARE;
      const kind: VegKind = young ? (`sapling_${t.kind}` as VegKind) : t.kind;
      const variants = vegVariants(kind);
      if (!variants.length) continue;
      const vi = Math.floor(t.v * variants.length) % variants.length;
      const s = this.slot(kind, vi, variants[vi]);
      // saplings grow from a seedling to the sapling model's size, then the young tree grows to full size
      const k2 = young
        ? 0.25 + 0.75 * (f / SAPLING_SHARE)
        : YOUNG_START + (1 - YOUNG_START) * ((f - SAPLING_SHARE) / (1 - SAPLING_SHARE));
      const size = t.s * (young ? 1 : 1.1) * k2;
      this.e.set(0, t.rot, 0);
      this.q.setFromEuler(this.e);
      this.p.set(t.x, t.y - 0.05, t.z);
      this.sc.set(size, size * (0.92 + t.v * 0.16), size);
      this.m.compose(this.p, this.q, this.sc);
      const d = Math.hypot(t.x - cam.x, t.z - cam.z);
      const lv = d > LOD_AT[1] ? 2 : d > LOD_AT[0] ? 1 : 0;
      const tint = hashTint(t);
      for (const lods of s.meshes) {
        const mesh = lods[Math.min(lv, lods.length - 1)];
        const i = counts.get(mesh) ?? 0;
        if (i >= CAP) continue;
        counts.set(mesh, i + 1);
        mesh.setMatrixAt(i, this.m);
        mesh.instanceColor?.setXYZ(i, tint.r, tint.g, tint.b);
      }
    }
    for (const [mesh, n] of counts) {
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    // trunks of the young and grown trees are solid; saplings are not
    const solid = trees.filter((t) => growth(t) >= SAPLING_SHARE);
    const sk = solid.map((t) => `${t.id}:${isGrown(t) ? 1 : 0}`).join(',');
    if (sk !== this.solidsKey) {
      this.solidsKey = sk;
      this.solids = solid.map((t) => ({
        x: t.x,
        y: t.y,
        z: t.z,
        r: 0.32 * t.s * 1.1 * (isGrown(t) ? 1 : 0.6),
        h: 4,
      }));
    }
  }
}
