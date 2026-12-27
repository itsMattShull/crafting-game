/**
 * What a zone's per-chunk props share (render/frost-props.ts, render/drowned-props.ts): placing instanced shapes,
 * planting the vegetation kit with its healing, and distance detail as render/vegetation.ts does it.
 */
import * as THREE from 'three';
import { CHUNK_SIZE, type Scatter } from '../sim/terrain';
import type { PropSolid } from './rocks';
import { leafLod, tuftMaterial, vegMaterial, vegVariants, type VegKind, type VegPart } from './vegkit';
import type { TerraformUniform } from './terrain';

export interface Placed {
  s: Scatter;
  sx: number;
  sy: number;
  sz: number;
  tilt?: number;
  yaw?: number;
  lift?: number;
  /** ground normal to lie flat against */
  up?: [number, number, number];
}

export class ChunkProps {
  readonly group = new THREE.Group();
  protected meshes: THREE.InstancedMesh[] = [];
  protected rockMeshes: THREE.InstancedMesh[] = [];
  private lodMeshes: THREE.InstancedMesh[][] = [[], [], []];
  private level = 0;
  private shadows = true;
  readonly solids: PropSolid[] = [];
  readonly obstacles: [number, number, number][] = [];
  private readonly centreX: number;
  private readonly centreZ: number;

  constructor(
    cx: number,
    cz: number,
    protected terraform: TerraformUniform,
  ) {
    this.centreX = (cx + 0.5) * CHUNK_SIZE;
    this.centreZ = (cz + 0.5) * CHUNK_SIZE;
  }

  protected place(geo: THREE.BufferGeometry, mat: THREE.Material, items: Placed[], cast: boolean) {
    if (!items.length) return;
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const lean = new THREE.Quaternion();
    items.forEach((it, i) => {
      e.set(it.tilt ?? 0, it.yaw ?? it.s.rot, (it.tilt ?? 0) * 0.6);
      q.setFromEuler(e);
      if (it.up) q.premultiply(lean.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, p.set(...it.up)));
      p.set(it.s.x, it.s.y + (it.lift ?? 0), it.s.z);
      m.compose(p, q, sc.set(it.sx, it.sy, it.sz));
      mesh.setMatrixAt(i, m);
    });
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    // the shared geometry is not the chunk's to dispose
    this.rockMeshes.push(mesh);
    this.group.add(mesh);
  }

  protected addKit(kind: VegKind, items: Scatter[], heal: (s: Scatter, part: VegPart) => number) {
    const variants = vegVariants(kind);
    if (!variants.length || !items.length) return;
    variants.forEach((v, vi) => {
      const mine = items.filter((s) => Math.floor(s.rot * 997) % variants.length === vi);
      if (!mine.length) return;
      for (const part of v.parts) {
        const levels = part.leaf || kind === 'dead' ? 3 : 1;
        for (let lv = 0; lv < levels; lv++) {
          const g = leafLod(part, lv).clone();
          const mesh = new THREE.InstancedMesh(
            g,
            part.tuft ? tuftMaterial(this.terraform) : vegMaterial(part.leaf, this.terraform),
            mine.length,
          );
          const healAt = new Float32Array(mine.length);
          const m = new THREE.Matrix4();
          const q = new THREE.Quaternion();
          const p = new THREE.Vector3();
          const sc = new THREE.Vector3();
          mine.forEach((s, i) => {
            q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, s.rot);
            m.compose(p.set(s.x, s.y - 0.08, s.z), q, sc.setScalar(s.scale));
            mesh.setMatrixAt(i, m);
            healAt[i] = heal(s, part);
          });
          g.setAttribute(
            'aThr',
            new THREE.InstancedBufferAttribute(new Float32Array(mine.length).fill(2), 1),
          );
          g.setAttribute('aSwap', new THREE.InstancedBufferAttribute(new Float32Array(mine.length), 1));
          g.setAttribute('aHeal', new THREE.InstancedBufferAttribute(healAt, 1));
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          if (part.leaf) mesh.userData.noAO = true;
          if (part.tuft) mesh.userData.from = Math.min(...healAt);
          mesh.computeBoundingSphere();
          if (levels > 1) {
            mesh.visible = lv === 0;
            mesh.userData.lod = lv + 1;
            this.lodMeshes[lv].push(mesh);
          }
          this.meshes.push(mesh);
          this.group.add(mesh);
        }
      }
    });
    this.showLevel();
  }

  private showLevel() {
    const t = this.terraform.value;
    for (const m of this.meshes) {
      const lod = m.userData.lod as number | undefined;
      const sprouted = m.userData.from === undefined || t >= (m.userData.from as number);
      m.visible = sprouted && (!lod || lod === this.level + 1);
    }
  }

  private tKey = -1;
  /** Distance detail, as render/vegetation.ts does it. */
  updateLod(x: number, z: number) {
    const d = Math.hypot(x - this.centreX, z - this.centreZ);
    let lv = this.level;
    if (lv === 0 && d > 108) lv = 1;
    else if (lv === 1 && d < 92) lv = 0;
    else if (lv === 1 && d > 193) lv = 2;
    else if (lv === 2 && d < 177) lv = 1;
    const tKey = Math.round(this.terraform.value * 200);
    if (lv !== this.level || tKey !== this.tKey) {
      this.level = lv;
      this.tKey = tKey;
      this.showLevel();
      const frac = [1, 0.6, 0.35][lv];
      for (const m of this.rockMeshes) {
        m.userData.full ??= m.count;
        m.count = Math.max(1, Math.ceil((m.userData.full as number) * frac));
      }
    }
    const shadows = this.shadows ? d < 138 : d < 122;
    if (shadows !== this.shadows) {
      this.shadows = shadows;
      for (const m of this.meshes) m.castShadow = shadows;
      for (const m of this.rockMeshes) m.castShadow = shadows;
    }
  }

  dispose() {
    for (const m of this.rockMeshes) m.dispose();
    for (const m of this.meshes) {
      m.geometry.dispose();
      m.dispose();
    }
  }
}
