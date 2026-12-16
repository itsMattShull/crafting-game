import * as THREE from 'three';
import { ITEM_VARIANTS, itemParts, itemObject } from './itemmodels';
import { resourceNodes, type ResourceNode } from '../sim/resources';
import { CHUNK_SIZE } from '../sim/terrain';
import type { Drop } from '../sim/world';

/**
 * Loose resources and dropped items on the ground, drawn as instanced item models (a few draw calls per item
 * kind), plus the Reclaimer's pull effect. Rebuilt only when the nearby set changes.
 */
const SHOW = 110;

export type GroundTarget =
  | { kind: 'node'; node: ResourceNode; x: number; y: number; z: number; item: string }
  | { kind: 'drop'; drop: Drop; x: number; y: number; z: number; item: string };

interface Placed {
  t: GroundTarget;
  /** world matrix of the model */
  m: THREE.Matrix4;
  r: number;
}

export class GroundItems {
  readonly group = new THREE.Group();
  private meshes: THREE.InstancedMesh[] = [];
  private placed: Placed[] = [];
  private key = '';
  private fx: { obj: THREE.Object3D; from: THREE.Vector3; t: number }[] = [];
  private glow: THREE.Sprite;
  private beamPts: THREE.Points;
  private beamT = 0;
  /** ground height including building pads */
  height: (x: number, z: number) => number = () => 0;

  constructor(private seed: number) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(160,240,255,1)');
    grd.addColorStop(0.35, 'rgba(90,200,240,0.45)');
    grd.addColorStop(1, 'rgba(60,160,220,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    this.glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: new THREE.CanvasTexture(c),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    );
    this.glow.visible = false;
    this.glow.renderOrder = 4;
    this.group.add(this.glow);
    const n = 40;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.beamPts = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color: 0x8fe8ff,
        size: 0.05,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.beamPts.frustumCulled = false;
    this.beamPts.visible = false;
    this.group.add(this.beamPts);
  }

  /** Rebuild when the player crosses into new ground or the gathered/drop lists change. */
  update(px: number, pz: number, gathered: readonly string[], drops: readonly Drop[], structuresKey: string) {
    const cx = Math.floor(px / 32);
    const cz = Math.floor(pz / 32);
    const key = `${cx},${cz}|${gathered.length}|${drops.map((d) => d.id).join(',')}|${structuresKey}`;
    if (key === this.key) return;
    this.key = key;
    const got = new Set(gathered);
    const list: Placed[] = [];
    const c0x = Math.floor((px - SHOW) / CHUNK_SIZE);
    const c1x = Math.floor((px + SHOW) / CHUNK_SIZE);
    const c0z = Math.floor((pz - SHOW) / CHUNK_SIZE);
    const c1z = Math.floor((pz + SHOW) / CHUNK_SIZE);
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const place = (t: GroundTarget, rot: number, v: number) => {
      const s = 0.9 + v * 0.35;
      e.set(0, rot, 0);
      q.setFromEuler(e);
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(t.x, t.y - 0.02, t.z),
        q,
        new THREE.Vector3(s, s, s),
      );
      list.push({ t, m, r: 0.32 * s });
    };
    for (let x = c0x; x <= c1x; x++)
      for (let z = c0z; z <= c1z; z++)
        for (const n of resourceNodes(x, z, this.seed)) {
          if (got.has(n.key) || Math.hypot(n.x - px, n.z - pz) > SHOW) continue;
          place(
            { kind: 'node', node: n, x: n.x, y: this.height(n.x, n.z), z: n.z, item: n.item },
            n.rot,
            n.v,
          );
        }
    for (const d of drops) {
      if (Math.hypot(d.x - px, d.z - pz) > SHOW) continue;
      place(
        { kind: 'drop', drop: d, x: d.x, y: this.height(d.x, d.z), z: d.z, item: d.item },
        d.id * 1.7,
        0.3,
      );
    }
    this.placed = list;
    this.rebuild();
  }

  private rebuild() {
    for (const m of this.meshes) {
      this.group.remove(m);
      m.dispose();
    }
    this.meshes = [];
    const by = new Map<string, Placed[]>();
    for (const p of this.placed) {
      const v = p.t.kind === 'node' ? Math.floor(p.t.node.v * ITEM_VARIANTS) % ITEM_VARIANTS : 1;
      const k = `${p.t.item}:${v}`;
      (by.get(k) ?? by.set(k, []).get(k)!).push(p);
    }
    for (const [k, list] of by) {
      const [item, v] = k.split(':');
      for (const part of itemParts(item, Number(v))) {
        const mesh = new THREE.InstancedMesh(part.geometry, part.material, list.length);
        list.forEach((p, i) => mesh.setMatrixAt(i, p.m));
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        this.meshes.push(mesh);
        this.group.add(mesh);
      }
    }
  }

  /** The ground item the ray points at, within `reach` metres. */
  aim(origin: THREE.Vector3, dir: THREE.Vector3, reach: number): GroundTarget | null {
    let best: GroundTarget | null = null;
    let bestD = reach;
    const to = new THREE.Vector3();
    for (const p of this.placed) {
      to.set(p.t.x - origin.x, p.t.y + 0.12 - origin.y, p.t.z - origin.z);
      const along = to.dot(dir);
      if (along < 0.3 || along > bestD) continue;
      const off = to.addScaledVector(dir, -along).length();
      if (off < p.r + 0.12 + along * 0.015) {
        best = p.t;
        bestD = along;
      }
    }
    return best;
  }

  /** Reclaimer beam on a target (null to stop): a pulsing glow on it and motes flowing to the tool. */
  beam(t: GroundTarget | null, hand: THREE.Vector3, dt: number) {
    this.glow.visible = !!t;
    this.beamPts.visible = !!t;
    if (!t) return;
    this.beamT += dt;
    const k = 0.55 + Math.sin(this.beamT * 14) * 0.12;
    this.glow.position.set(t.x, t.y + 0.15, t.z);
    this.glow.scale.setScalar(k);
    const pos = this.beamPts.geometry.attributes.position as THREE.BufferAttribute;
    const from = new THREE.Vector3(t.x, t.y + 0.15, t.z);
    for (let i = 0; i < pos.count; i++) {
      const f = (i / pos.count + this.beamT * 1.6) % 1;
      const wob = Math.sin(i * 12.9 + this.beamT * 9) * 0.05 * (1 - f);
      pos.setXYZ(
        i,
        from.x + (hand.x - from.x) * f + wob,
        from.y + (hand.y - from.y) * f + Math.cos(i * 7.1) * 0.04 * (1 - f),
        from.z + (hand.z - from.z) * f - wob,
      );
    }
    pos.needsUpdate = true;
  }

  /** The reclaimed item shrinks and flies into the tool. */
  collect(t: GroundTarget) {
    const obj = itemObject(t.item, 1);
    obj.position.set(t.x, t.y, t.z);
    this.group.add(obj);
    this.fx.push({ obj, from: obj.position.clone(), t: 0 });
  }

  animate(dt: number, hand: THREE.Vector3) {
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.t += dt / 0.35;
      const k = Math.min(1, f.t);
      f.obj.position.lerpVectors(f.from, hand, k * k);
      f.obj.scale.setScalar(Math.max(0.01, 1 - k * 0.9));
      if (f.t >= 1) {
        this.group.remove(f.obj);
        this.fx.splice(i, 1);
      }
    }
  }
}
