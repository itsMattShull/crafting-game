import * as THREE from 'three';
import { layOverFloors, type Floor } from './floormarks';

/**
 * A glowing band lying on the ground, showing a machine's area of effect (a Breather's air, a Grass Spreader's
 * cover) while it is being placed or looked at. The band follows the terrain height, and lies on top of the floor
 * wherever it crosses a building.
 */
export class RadiusRing {
  readonly mesh: THREE.Mesh;
  private key = '';
  private readonly mat: THREE.MeshBasicMaterial;
  private readonly fill: THREE.Mesh;
  private readonly fillMat: THREE.MeshBasicMaterial;

  constructor(
    private readonly heightAt: (x: number, z: number) => number,
    private readonly floors: () => readonly Floor[],
    fillOpacity = 0.045,
  ) {
    this.mat = new THREE.MeshBasicMaterial({
      color: 0x8fe8ff,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.fillMat = new THREE.MeshBasicMaterial({
      color: 0x8fe8ff,
      transparent: true,
      opacity: fillOpacity,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.fill = new THREE.Mesh(new THREE.BufferGeometry(), this.fillMat);
    this.mesh.add(this.fill);
    this.mesh.frustumCulled = false;
    this.fill.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.fill.renderOrder = 3;
    this.mesh.visible = false;
  }

  show(x: number, z: number, r: number, color: number, t: number) {
    const floors = this.floors().filter(
      (f) => f.x1 > x - r - 1 && f.x0 < x + r + 1 && f.z1 > z - r - 1 && f.z0 < z + r + 1,
    );
    // rooms on Float Decks ride the tide, so the floors' heights are part of what was built
    const under = floors.map((f) => `${f.x0},${f.z0},${f.x1},${f.z1},${f.y.toFixed(2)}`).join(';');
    const key = `${x.toFixed(2)},${z.toFixed(2)},${r}|${under}`;
    if (key !== this.key) {
      this.key = key;
      this.build(x, z, r, floors);
    }
    this.mat.color.setHex(color);
    this.fillMat.color.setHex(color);
    this.mat.opacity = 0.55 + 0.25 * Math.sin(t * 3);
    this.mesh.visible = true;
  }

  hide() {
    this.mesh.visible = false;
  }

  private build(cx: number, cz: number, r: number, floors: readonly Floor[]) {
    const N = Math.max(64, Math.round(r * 10));
    const W = 0.22;
    const band: number[] = [];
    const disc: number[] = [cx, this.heightAt(cx, cz) + 0.1, cz];
    const idx: number[] = [];
    const didx: number[] = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      for (const rr of [r - W, r + W]) {
        const x = cx + c * rr;
        const z = cz + s * rr;
        band.push(x, this.heightAt(x, z) + 0.12, z);
      }
      if (i < N) {
        const k = i * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    // a faint filled disc, sampled on a few rings so it follows the ground
    const RINGS = 6;
    for (let j = 1; j <= RINGS; j++) {
      const rr = (r * j) / RINGS;
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        const x = cx + Math.cos(a) * rr;
        const z = cz + Math.sin(a) * rr;
        disc.push(x, this.heightAt(x, z) + 0.1, z);
      }
    }
    for (let i = 0; i < N; i++) didx.push(0, 1 + i, 2 + i);
    for (let j = 1; j < RINGS; j++) {
      const a0 = 1 + (j - 1) * (N + 1);
      const b0 = 1 + j * (N + 1);
      for (let i = 0; i < N; i++) didx.push(a0 + i, b0 + i, a0 + i + 1, a0 + i + 1, b0 + i, b0 + i + 1);
    }
    this.swap(this.mesh, layOverFloors(band, idx, floors));
    this.swap(this.fill, layOverFloors(disc, didx, floors));
  }

  private swap(mesh: THREE.Mesh, { positions, index }: { positions: number[]; index: number[] }) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setIndex(index);
    mesh.geometry.dispose();
    mesh.geometry = g;
  }
}
