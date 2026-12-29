import RAPIER from '@dimforge/rapier3d-compat';
import {
  CHUNK_SIZE,
  buildChunkMesh,
  chunkOrigin,
  heightAt,
  type ChunkMeshData,
  type HeightFn,
} from '../sim/terrain';
import { CACHE_SOLIDS, type CacheSite } from '../sim/caches';
import { cutsKey, doorLeafBox, rotXZ, worldBoxes, type Door, type Structure } from '../sim/build';
import { MACHINE_DATA, machineBox, type Machine } from '../sim/machines';
import { BOATS, DECK_BOXES, headingOf, isBoatType, toWorld } from '../sim/floating';

export { RAPIER };
export type { PropSolid } from '../render/rocks';
import type { PropSolid } from '../render/rocks';

/** Rapier world with streamed terrain trimesh colliders around the player. */
export class Physics {
  readonly world: RAPIER.World;
  private colliders = new Map<string, RAPIER.Collider>();
  private structureColliders = new Map<number, { key: string; y: number; list: RAPIER.Collider[] }>();
  private doorColliders = new Map<number, { x: number; y: number; z: number; collider: RAPIER.Collider }>();
  private propColliders = new Map<string, RAPIER.Collider[]>();
  private machineColliders = new Map<number, { type: string; y: number; colliders: RAPIER.Collider[] }>();

  /** Terrain height including levelled building pads; set by the game when structures change. */
  field: HeightFn;

  /** The mesh the renderer already built for a chunk (set by the game), so it is not built twice. */
  builtChunk: (cx: number, cz: number) => ChunkMeshData | undefined = () => undefined;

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
    // ground is never missing: if the renderer has not got this far, it is built here and now
    const data = this.builtChunk(cx, cz) ?? buildChunkMesh(cx, cz, this.seed, undefined, this.field);
    const [ox, oz] = chunkOrigin(cx, cz);
    const desc = RAPIER.ColliderDesc.trimesh(data.positions, data.indices).setTranslation(ox, 0, oz);
    this.colliders.set(this.key(cx, cz), this.world.createCollider(desc));
  }

  /**
   * Height of the ground overhead at (x, y, z), or null when nothing of it is above that point. The ground is a single
   * surface, so a player who has it overhead is under the map.
   */
  groundAbove(x: number, y: number, z: number): number | null {
    // a ray running exactly along a seam between triangles can slip through, so it is nudged off the 1 m grid
    for (const [dx, dz] of [
      [0.013, 0.007],
      [-0.009, -0.017],
    ]) {
      const cx = Math.floor((x + dx) / CHUNK_SIZE);
      const cz = Math.floor((z + dz) / CHUNK_SIZE);
      if (!this.colliders.has(this.key(cx, cz))) this.buildCollider(cx, cz);
      const ray = new RAPIER.Ray({ x: x + dx, y, z: z + dz }, { x: 0, y: 1, z: 0 });
      const t = this.colliders.get(this.key(cx, cz))!.castRay(ray, 1e6, false);
      if (t >= 0) return y + t;
    }
    return null;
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

  /** Diffs structures and doors against the colliders that exist; walls are rebuilt when their openings change. */
  syncStructures(structures: Structure[], doors: Door[] = []) {
    const ctx = { structures, doors };
    const keys = new Map(structures.map((s) => [s.id, cutsKey(s, ctx)]));
    for (const [id, c] of this.structureColliders)
      if (keys.get(id) !== c.key) {
        c.list.forEach((x) => this.world.removeCollider(x, false));
        this.structureColliders.delete(id);
      }
    for (const s of structures) {
      if (this.structureColliders.has(s.id)) continue;
      this.structureColliders.set(s.id, {
        key: keys.get(s.id)!,
        y: s.y,
        list: worldBoxes(s, ctx).map((b) =>
          this.world.createCollider(
            RAPIER.ColliderDesc.cuboid(b.hx, b.hy, b.hz).setTranslation(b.cx, b.cy, b.cz),
          ),
        ),
      });
    }
    // a closed door blocks its doorway; an open one has no collider
    const live = new Map(doors.map((d) => [d.id, d]));
    for (const [id, c] of this.doorColliders) {
      const d = live.get(id);
      if (!d || d.open || c.x !== d.x || c.z !== d.z) {
        this.world.removeCollider(c.collider, false);
        this.doorColliders.delete(id);
      }
    }
    for (const d of doors) {
      if (d.open || this.doorColliders.has(d.id)) continue;
      const b = doorLeafBox(d);
      this.doorColliders.set(d.id, {
        x: d.x,
        y: d.y,
        z: d.z,
        collider: this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(b.hx, b.hy, b.hz).setTranslation(b.cx, b.cy, b.cz),
        ),
      });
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
        for (const x of c.colliders) this.world.removeCollider(x, false);
        this.machineColliders.delete(id);
      }
    }
    for (const m of machines) {
      // rugs and things hung high on a wall are walked through (or under)
      if (this.machineColliders.has(m.id) || MACHINE_DATA[m.type].solid === false) continue;
      const h = MACHINE_DATA[m.type].h;
      const walls = MACHINE_DATA[m.type].walls;
      const boxes = walls
        ? walls.map(([x, z, w, d, tall]) => {
            const [ox, oz] = rotXZ(x, z, m.rot);
            const swap = m.rot & 1;
            return { cx: m.x + ox, cz: m.z + oz, hx: (swap ? d : w) / 2, hz: (swap ? w : d) / 2, h: tall };
          })
        : [{ ...machineBox(m), h }];
      const colliders = boxes.map((b) =>
        this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(b.hx, b.h / 2 + 0.3, b.hz).setTranslation(
            b.cx,
            m.y + b.h / 2 - (walls ? 0.3 : 0),
            b.cz,
          ),
        ),
      );
      this.machineColliders.set(m.id, { type: m.type, y: m.y, colliders });
    }
  }

  /** Machines that ride the tide (on Float Decks, and the Tide Wheel): follow their height. */
  moveMachines(machines: readonly Machine[]) {
    for (const m of machines) {
      const c = this.machineColliders.get(m.id);
      if (!c || c.y === m.y) continue;
      for (const col of c.colliders) {
        const t = col.translation();
        col.setTranslation({ x: t.x, y: t.y + m.y - c.y, z: t.z });
      }
      c.y = m.y;
    }
  }

  private floatColliders = new Map<number, { type: string; list: RAPIER.Collider[]; at: string }>();

  /** The Drowned City's boats and Float Decks: their parts, moved with them. Safe to call every step. */
  syncFloating(things: readonly Machine[]) {
    const live = new Map(things.map((m) => [m.id, m]));
    for (const [id, c] of this.floatColliders)
      if (live.get(id)?.type !== c.type) {
        c.list.forEach((x) => this.world.removeCollider(x, false));
        this.floatColliders.delete(id);
      }
    for (const m of things) {
      const parts = isBoatType(m.type) ? BOATS[m.type].boxes : DECK_BOXES;
      let c = this.floatColliders.get(m.id);
      if (!c) {
        c = {
          type: m.type,
          at: '',
          list: parts.map(([, , w, d, y0, y1]) =>
            this.world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, (y1 - y0) / 2, d / 2)),
          ),
        };
        this.floatColliders.set(m.id, c);
      }
      const at = `${m.x.toFixed(3)},${m.y.toFixed(3)},${m.z.toFixed(3)},${(m.rot as number).toFixed(3)}`;
      if (at === c.at) continue;
      c.at = at;
      const half = headingOf(m) / 2;
      const q = { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
      parts.forEach(([lx, lz, , , y0, y1], i) => {
        const [x, z] = toWorld(m, lx, lz);
        c!.list[i].setTranslation({ x, y: m.y + (y0 + y1) / 2, z });
        c!.list[i].setRotation(q);
      });
    }
  }

  /**
   * Is something solid standing at the waterline at (x, y, z)? Boats ask this of walls, piers and wrecks; the player
   * and the other boats and decks are left out (the sim checks those itself).
   */
  blockedAt(x: number, y: number, z: number, player: number): boolean {
    const own = new Set<number>([player]);
    for (const c of this.floatColliders.values()) for (const col of c.list) own.add(col.handle);
    return !!this.world.intersectionWithShape(
      { x, y, z },
      { x: 0, y: 0, z: 0, w: 1 },
      new RAPIER.Ball(0.22),
      undefined,
      undefined,
      undefined,
      undefined,
      (col) => !own.has(col.handle),
    );
  }

  /** Rooms on Float Decks ride the tide: move their colliders to the pieces' new height. */
  floatStructures(structures: readonly Structure[], doors: readonly Door[] = []) {
    for (const s of structures) {
      const c = this.structureColliders.get(s.id);
      if (!c || s.deck === undefined || c.y === s.y) continue;
      for (const col of c.list) {
        const t = col.translation();
        col.setTranslation({ x: t.x, y: t.y + s.y - c.y, z: t.z });
      }
      c.y = s.y;
    }
    for (const d of doors) {
      const c = this.doorColliders.get(d.id);
      if (!c || d.deck === undefined || c.y === d.y) continue;
      const t = c.collider.translation();
      c.collider.setTranslation({ x: t.x, y: t.y + d.y - c.y, z: t.z });
      c.y = d.y;
    }
  }

  private solidColliders = new Map<string, RAPIER.Collider[]>();
  /** x0, x1, z0, z1 of each collider set by setSolids, so solidAt can pass most of them by */
  private solidBounds = new WeakMap<RAPIER.Collider, readonly [number, number, number, number]>();

  /** The zone's scavenge caches, so neither the player nor an animal walks through them. */
  setCaches(sites: readonly CacheSite[]) {
    this.clearSolids('caches');
    const list: RAPIER.Collider[] = [];
    for (const s of sites) {
      const size = CACHE_SOLIDS[s.kind];
      if (!size) continue;
      const [w, h, d] = size;
      const c = this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
          .setTranslation(s.x, s.y + h / 2, s.z)
          .setRotation({ x: 0, y: Math.sin(s.rot / 2), z: 0, w: Math.cos(s.rot / 2) }),
      );
      const r = Math.hypot(w, d) / 2;
      this.solidBounds.set(c, [s.x - r, s.x + r, s.z - r, s.z + r]);
      list.push(c);
    }
    this.solidColliders.set('caches', list);
  }

  /** Static triangle-mesh colliders (landmark models). Replaces any earlier set under the same key. */
  setSolids(key: string, solids: { positions: Float32Array; indices: Uint32Array }[]) {
    this.clearSolids(key);
    this.solidColliders.set(
      key,
      solids.map((m) => {
        const c = this.world.createCollider(RAPIER.ColliderDesc.trimesh(m.positions, m.indices));
        let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
        for (let i = 0; i < m.positions.length; i += 3) {
          x0 = Math.min(x0, m.positions[i]);
          x1 = Math.max(x1, m.positions[i]);
          z0 = Math.min(z0, m.positions[i + 2]);
          z1 = Math.max(z1, m.positions[i + 2]);
        }
        this.solidBounds.set(c, [x0, x1, z0, z1]);
        return c;
      }),
    );
  }

  /** Is a landmark (or the city's works) within `r` of this point? For the animals (sim/petnav.ts). */
  solidAt(x: number, y: number, z: number, r: number): boolean {
    let ball: RAPIER.Ball | null = null;
    for (const list of this.solidColliders.values())
      for (const c of list) {
        const b = this.solidBounds.get(c);
        if (b && (x < b[0] - r || x > b[1] + r || z < b[2] - r || z > b[3] + r)) continue;
        ball ??= new RAPIER.Ball(r);
        if (c.intersectsShape(ball, { x, y, z }, { x: 0, y: 0, z: 0, w: 1 })) return true;
      }
    return false;
  }

  clearSolids(key: string) {
    for (const c of this.solidColliders.get(key) ?? []) this.world.removeCollider(c, false);
    this.solidColliders.delete(key);
  }

  hasSolids(key: string) {
    return this.solidColliders.has(key);
  }

  /** A single invisible cuboid (a closed door) that can be switched on and off. */
  setBlock(
    key: string,
    on: boolean,
    box?: { cx: number; cy: number; cz: number; hx: number; hy: number; hz: number },
  ) {
    const have = this.solidColliders.has(key);
    if (on && !have && box)
      this.solidColliders.set(key, [
        this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(box.hx, box.hy, box.hz).setTranslation(box.cx, box.cy, box.cz),
        ),
      ]);
    else if (!on && have) this.clearSolids(key);
  }

  step() {
    this.world.step();
  }
}
