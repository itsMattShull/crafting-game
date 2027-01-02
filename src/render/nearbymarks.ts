import * as THREE from 'three';
import type { MachineBox } from '../sim/machines';
import { FLOOR_LIFT, layOverFloors, type Floor } from './floormarks';

/**
 * Ground outlines for nearby storage (sim/nearby.ts): the band around a machine that takes materials (a rounded
 * rectangle at the reach distance), and a tight outline under each Storage locker it is linked
 * to. Shown while looking at such a machine or a locker, and while placing either in build mode.
 */
export interface Mark {
  box: MachineBox;
  /** grow the box by this much, with rounded corners of the same radius (0 = a tight outline) */
  pad: number;
  /** a building floor height to lie on, or null to follow the ground */
  floorY: number | null;
  color: number;
  /** band width in metres */
  width: number;
}

// enough for the Assembler's wider reach over a full storage corner
export const MAX_MARKS = 32;

export class NearbyMarks {
  readonly group = new THREE.Group();
  private readonly meshes: THREE.Mesh[] = [];
  private readonly keys: string[] = [];

  constructor(
    private readonly heightAt: (x: number, z: number) => number,
    private readonly floors: () => readonly Floor[],
  ) {
    for (let i = 0; i < MAX_MARKS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x9fe8c4,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
      mesh.visible = false;
      this.group.add(mesh);
      this.meshes.push(mesh);
      this.keys.push('');
    }
  }

  show(marks: Mark[], t: number) {
    const floors = this.floors();
    const under = floors.map((f) => `${f.x0},${f.z0},${f.x1},${f.z1},${f.y.toFixed(2)}`).join(';');
    for (let i = 0; i < MAX_MARKS; i++) {
      const mk = marks[i];
      const mesh = this.meshes[i];
      if (!mk) {
        mesh.visible = false;
        continue;
      }
      const b = mk.box;
      const key = [b.cx, b.cz, b.hx, b.hz, mk.pad, mk.floorY ?? 'g', mk.width]
        .map((v) => (typeof v === 'number' ? v.toFixed(2) : v))
        .join(',')
        .concat('|', under);
      if (key !== this.keys[i]) {
        this.keys[i] = key;
        mesh.geometry.dispose();
        mesh.geometry = this.build(mk, floors);
      }
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(mk.color);
      mat.opacity = mk.pad > 0 ? 0.8 + 0.15 * Math.sin(t * 3) : 0.95;
      mesh.visible = true;
    }
  }

  hide() {
    for (const m of this.meshes) m.visible = false;
  }

  /** A band along a rounded rectangle: the box grown by `pad`, corners rounded with radius `pad` (or 0.08). */
  private build(mk: Mark, floors: readonly Floor[]): THREE.BufferGeometry {
    const { cx, cz, hx, hz } = mk.box;
    const r = Math.max(0.08, mk.pad);
    const ix = hx + mk.pad - r; // straight half-lengths
    const iz = hz + mk.pad - r;
    const y = (x: number, z: number) =>
      mk.floorY !== null ? mk.floorY + FLOOR_LIFT : this.heightAt(x, z) + 0.07;
    // walk the outline: four straight sides and four quarter circles, as (x, z, normal x, normal z)
    const path: [number, number, number, number][] = [];
    const corners: [number, number, number][] = [
      [ix, iz, 0],
      [-ix, iz, Math.PI / 2],
      [-ix, -iz, Math.PI],
      [ix, -iz, (Math.PI * 3) / 2],
    ];
    for (const [ox, oz, a0] of corners) {
      for (let k = 0; k <= 8; k++) {
        const a = a0 + (k / 8) * (Math.PI / 2);
        const nx = Math.cos(a);
        const nz = Math.sin(a);
        path.push([cx + ox + nx * r, cz + oz + nz * r, nx, nz]);
      }
    }
    // subdivide the straight runs so a ground-following band bends with the ground
    const dense: [number, number, number, number][] = [];
    for (let i = 0; i < path.length; i++) {
      const a = path[i];
      const b = path[(i + 1) % path.length];
      const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.4));
      for (let s = 0; s < steps; s++) {
        const f = s / steps;
        const nx = a[2] + (b[2] - a[2]) * f;
        const nz = a[3] + (b[3] - a[3]) * f;
        const l = Math.hypot(nx, nz) || 1;
        dense.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, nx / l, nz / l]);
      }
    }
    const pos: number[] = [];
    const idx: number[] = [];
    const w = mk.width / 2;
    for (const [x, z, nx, nz] of dense)
      for (const o of [-w, w]) {
        const px = x + nx * o;
        const pz = z + nz * o;
        pos.push(px, y(px, pz), pz);
      }
    const n = dense.length;
    for (let i = 0; i < n; i++) {
      const a = i * 2;
      const b = ((i + 1) % n) * 2;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    const g = new THREE.BufferGeometry();
    const laid = layOverFloors(pos, idx, floors);
    g.setAttribute('position', new THREE.Float32BufferAttribute(laid.positions, 3));
    g.setIndex(laid.index);
    return g;
  }
}
