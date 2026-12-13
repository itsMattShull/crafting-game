import RAPIER from '@dimforge/rapier3d-compat';
import { CHUNK_SIZE, buildChunkMesh, chunkOrigin } from '../sim/terrain';

export { RAPIER };

/** Rapier world with streamed terrain trimesh colliders around the player. */
export class Physics {
  readonly world: RAPIER.World;
  private colliders = new Map<string, RAPIER.Collider>();

  private constructor(
    private seed: number,
    private radius = 1,
  ) {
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
      const data = buildChunkMesh(cx, cz, this.seed);
      const [ox, oz] = chunkOrigin(cx, cz);
      const desc = RAPIER.ColliderDesc.trimesh(data.positions, data.indices).setTranslation(ox, 0, oz);
      this.colliders.set(this.key(cx, cz), this.world.createCollider(desc));
    }
    return missing.length <= budget;
  }

  addStaticBox(x: number, y: number, z: number, hx: number, hy: number, hz: number) {
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z));
  }

  step() {
    this.world.step();
  }
}
