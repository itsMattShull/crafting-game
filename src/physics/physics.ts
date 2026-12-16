import RAPIER from '@dimforge/rapier3d-compat';
import { CHUNK_SIZE, buildChunkMesh, chunkOrigin, heightAt, type HeightFn } from '../sim/terrain';
import { worldBoxes, type Structure } from '../sim/build';
import { MACHINE_DATA, machineBox, type Machine } from '../sim/machines';

export { RAPIER };
export type { PropSolid } from '../render/rocks';
import type { PropSolid } from '../render/rocks';

/** Rapier world with streamed terrain trimesh colliders around the player. */
export class Physics {
  readonly world: RAPIER.World;
  private colliders = new Map<string, RAPIER.Collider>();
  private structureColliders = new Map<number, RAPIER.Collider[]>();
  private propColliders = new Map<string, RAPIER.Collider[]>();
  private machineColliders = new Map<number, { type: string; collider: RAPIER.Collider }>();

  /** Terrain height including levelled building pads; set by the game when structures change. */
  field: HeightFn;

  private constructor(
    private seed: number,
    private radius = 1,
  ) {
    this.field = (x, z) => heightAt(x, z, seed);
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  }

  static async create(seed: number): Promise<Physics> {
    await RAPIER.init();
    return new Physics(seed);
  }

  private key = (cx: number, cz: number) => `${cx},${cz}`;

  /** Adds up to `budget` missing colliders near (x, z) and removes far ones. Returns true when settled. */
  update(x: number, z: number, budget = 1): boolean {
    const pcx = Math.floor(x / CHUNK_SIZE);
    const pcz = Math.floor(z / CHUNK_SIZE);
    for (const [k, c] of this.colliders) {
      const [cx, cz] = k.split(',').map(Number);
      if (Math.abs(cx - pcx) > this.radius + 1 || Math.abs(cz - pcz) > this.radius + 1) {
        this.world.removeCollider(c, false);
        this.colliders.delete(k);
      }
    }
    const missing: [number, number, number][] = [];
    for (let dz = -this.radius; dz <= this.radius; dz++)
      for (let dx = -this.radius; dx <= this.radius; dx++)
        if (!this.colliders.has(this.key(pcx + dx, pcz + dz)))
          missing.push([dx * dx + dz * dz, pcx + dx, pcz + dz]);
    missing.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < Math.min(budget, missing.length); i++) {
      const [, cx, cz] = missing[i];
      this.buildCollider(cx, cz);
    }
    return missing.length <= budget;
  }

  private buildCollider(cx: number, cz: number) {
    const data = buildChunkMesh(cx, cz, this.seed, undefined, this.field);
    const [ox, oz] = chunkOrigin(cx, cz);
    const desc = RAPIER.ColliderDesc.trimesh(data.positions, data.indices).setTranslation(ox, 0, oz);
    this.colliders.set(this.key(cx, cz), this.world.createCollider(desc));
  }

  /** Rebuild loaded terrain colliders overlapping the rectangle (building pads changed the ground). */
  reshapeRect(x0: number, z0: number, x1: number, z1: number) {
    for (const [k, c] of [...this.colliders]) {
      const [cx, cz] = k.split(',').map(Number);
      const ox = cx * CHUNK_SIZE;
      const oz = cz * CHUNK_SIZE;
      if (x1 > ox && x0 < ox + CHUNK_SIZE && z1 > oz && z0 < oz + CHUNK_SIZE) {
        this.world.removeCollider(c, false);
        this.buildCollider(cx, cz);
      }
    }
  }

  /** Diffs the structure list against the colliders that exist (add new, remove deleted). */
  syncStructures(structures: Structure[]) {
    const live = new Set(structures.map((s) => s.id));
    for (const [id, list] of this.structureColliders)
      if (!live.has(id)) {
        list.forEach((c) => this.world.removeCollider(c, false));
        this.structureColliders.delete(id);
      }
    for (const s of structures) {
      if (this.structureColliders.has(s.id)) continue;
      this.structureColliders.set(
        s.id,
        worldBoxes(s).map((b) =>
          this.world.createCollider(
            RAPIER.ColliderDesc.cuboid(b.hx, b.hy, b.hz).setTranslation(b.cx, b.cy, b.cz),
          ),
        ),
      );
    }
  }

  /** Trees, rocks and pillars of one chunk become cylinder colliders (null removes them). */
  setProps(key: string, solids: PropSolid[] | null) {
    this.propColliders.get(key)?.forEach((c) => this.world.removeCollider(c, false));
    this.propColliders.delete(key);
    if (!solids?.length) return;
    this.propColliders.set(
      key,
      solids.map((s) =>
        this.world.createCollider(
          RAPIER.ColliderDesc.cylinder(s.h / 2, s.r).setTranslation(s.x, s.y + s.h / 2, s.z),
        ),
      ),
    );
  }

  /** One footprint-sized box per machine, so the player cannot walk through them. */
  syncMachines(machines: Machine[]) {
    const live = new Map(machines.map((m) => [m.id, m]));
    for (const [id, c] of this.machineColliders) {
      const m = live.get(id);
      // a levelled-up machine keeps its id but has a new footprint
      if (!m || m.type !== c.type) {
        this.world.removeCollider(c.collider, false);
        this.machineColliders.delete(id);
      }
    }
    for (const m of machines) {
      if (this.machineColliders.has(m.id)) continue;
      const b = machineBox(m);
      const h = MACHINE_DATA[m.type].h;
      const collider = this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(b.hx, h / 2 + 0.3, b.hz).setTranslation(
          b.cx,
          m.y + h / 2 - 0.3 + 0.3,
          b.cz,
        ),
      );
      this.machineColliders.set(m.id, { type: m.type, collider });
    }
  }

  step() {
    this.world.step();
  }
}
