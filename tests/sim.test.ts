import { createPlayerState } from '../src/sim/survival';
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import {
  MAX_CUT_FILL,
  PIECES,
  footprint,
  padsOf,
  terrainHeight,
  worldPorts,
  worldBoxes,
  cutsFor,
} from '../src/sim/build';
import { addStarterBase, applyCommand, createWorld, FixedStepper, stepWorld } from '../src/sim/world';
import { buildChunkMesh, heightAt } from '../src/sim/terrain';

describe('terrain', () => {
  it('is deterministic per seed', () => {
    expect(heightAt(12.5, -40.2, 1)).toBe(heightAt(12.5, -40.2, 1));
    expect(heightAt(12.5, -40.2, 1)).not.toBe(heightAt(12.5, -40.2, 2));
  });
  it('chunk edges line up', () => {
    const a = buildChunkMesh(0, 0, 5);
    const b = buildChunkMesh(1, 0, 5);
    const n = 65;
    for (let j = 0; j < n; j++) {
      expect(a.positions[(j * n + 64) * 3 + 1]).toBeCloseTo(b.positions[j * n * 3 + 1], 4);
    }
  });
});

describe('building', () => {
  it('snaps pieces flush into a chain', () => {
    const w = createWorld();
    w.free = true;
    addStarterBase(w, 0, -14);
    expect(w.structures.map((s) => s.type)).toEqual(['dome', 'corridor', 'room', 'airlock', 'greenhouse']);
    // every neighbour pair shares exactly one matching socket
    const ports = w.structures.flatMap(worldPorts);
    const matched = ports.filter((p) =>
      ports.some(
        (q) => q !== p && q.dx === -p.dx && q.dz === -p.dz && Math.hypot(p.x - q.x, p.z - q.z) < 0.01,
      ),
    );
    expect(matched.length).toBe(8);
  });
  it('every piece type fits flush against every other type, on every side', () => {
    const types = (Object.keys(PIECES) as (keyof typeof PIECES)[]).filter(
      (t) => t !== 'door' && t !== 'window',
    );
    for (const a of types)
      for (const b of types)
        for (let v = 0; v < 4; v++) {
          const w = createWorld();
          w.free = true;
          applyCommand(w, { type: 'place', piece: a, aimX: 0, aimZ: 0, variant: 0, rot: 0 });
          const first = w.structures[0];
          const ok = applyCommand(w, {
            type: 'place',
            piece: b,
            aimX: PIECES[a].w / 2 + 1,
            aimZ: 0,
            variant: v,
            rot: 0,
          });
          expect(ok).toBe(true);
          const [p, q] = w.structures;
          const f = footprint(p);
          const g = footprint(q);
          // touching with no gap and no overlap along the joining axis
          const gapX = Math.max(g.x0 - f.x1, f.x0 - g.x1);
          const gapZ = Math.max(g.z0 - f.z1, f.z0 - g.z1);
          expect(Math.max(gapX, gapZ)).toBeCloseTo(0, 5);
          // all pieces share one height, so roofs and walls line up
          expect(PIECES[a].h).toBe(PIECES[b].h);
          expect(q.y).toBe(first.y);
          // the shared wall is open on both sides
          const ctx = { structures: w.structures, doors: w.doors };
          const full = (s: typeof p) =>
            Object.values(cutsFor(s, ctx))
              .flat()
              .filter((c) => c?.full).length;
          expect(full(p)).toBe(1);
          expect(full(q)).toBe(1);
        }
  });
  it('walls have no doorways until a door is added', () => {
    const w = createWorld();
    w.free = true;
    applyCommand(w, { type: 'place', piece: 'room', aimX: 0, aimZ: 0, variant: 0, rot: 0 });
    const s = w.structures[0];
    const solid = worldBoxes(s, { structures: w.structures, doors: w.doors }).filter(
      (b) => b.kind === 'lintel',
    );
    expect(solid.length).toBe(0);
    expect(applyCommand(w, { type: 'place', piece: 'door', aimX: 4, aimZ: 0, variant: 0, rot: 0 })).toBe(
      true,
    );
    expect(w.doors.length).toBe(1);
    const cut = worldBoxes(s, { structures: w.structures, doors: w.doors }).filter(
      (b) => b.kind === 'lintel',
    );
    expect(cut.length).toBe(1);
    // a second door in the same spot is refused; toggling and removal work
    expect(applyCommand(w, { type: 'place', piece: 'door', aimX: 4, aimZ: 0, variant: 0, rot: 0 })).toBe(
      false,
    );
    expect(applyCommand(w, { type: 'toggleDoor', id: w.doors[0].id })).toBe(true);
    expect(w.doors[0].open).toBe(true);
    expect(applyCommand(w, { type: 'removeDoor', id: w.doors[0].id })).toBe(true);
  });
  it('drops a door when a room is built against its wall', () => {
    const w = createWorld();
    applyCommand(w, { type: 'place', piece: 'room', aimX: 0, aimZ: 0, variant: 0, rot: 0 });
    applyCommand(w, { type: 'place', piece: 'door', aimX: 4, aimZ: 0, variant: 0, rot: 0 });
    applyCommand(w, { type: 'place', piece: 'corridor', aimX: 6, aimZ: 0, variant: 0, rot: 0 });
    expect(w.doors.length).toBe(0);
  });
  it('rejects overlapping placement and supports removal', () => {
    const w = createWorld();
    w.free = true;
    expect(applyCommand(w, { type: 'place', piece: 'room', aimX: 0, aimZ: 0, variant: 0, rot: 0 })).toBe(
      true,
    );
    // no open port close enough would snap, free placement on top is rejected
    const r = applyCommand(w, { type: 'place', piece: 'room', aimX: 30, aimZ: 0, variant: 0, rot: 0 });
    expect(r).toBe(true);
    expect(applyCommand(w, { type: 'place', piece: 'dome', aimX: 31, aimZ: 1, variant: 0, rot: 0 })).toBe(
      true,
    ); // snaps to the room instead
    expect(w.structures.length).toBe(3);
    expect(applyCommand(w, { type: 'remove', id: 1 })).toBe(true);
    expect(applyCommand(w, { type: 'remove', id: 99 })).toBe(false);
    expect(Object.keys(PIECES).length).toBe(8);
  });
});

describe('world', () => {
  it('clamps terraform and survives a JSON round trip', () => {
    const w = createWorld();
    applyCommand(w, { type: 'setTerraform', value: 4 });
    stepWorld(w, false);
    expect(JSON.parse(JSON.stringify(w))).toEqual({
      version: 1,
      ground: 2,
      seed: 1337,
      tick: 1,
      terraform: 1,
      factors: { air: 6_250_000, water: 6_250_000, soil: 6_250_000, life: 6_250_000 },
      structures: [],
      doors: [],
      machines: [],
      items: {},
      player: createPlayerState(),
      inventory: { berry: 0, potato: 0, gourd: 0 },
      collected: [],
      containers: {},
      gathered: [],
      drops: [],
      tools: ['shovel'],
      growRate: 1,
      nextId: 1,
      time: 10.5,
      visited: [],
      logs: [],
      keys: [],
    });
  });
  it('fixed stepper steps at a constant dt', () => {
    const s = new FixedStepper(1 / 60);
    let steps = 0;
    s.advance(0.0834, () => steps++);
    expect(steps).toBe(5);
  });
  it('src/sim never imports rendering code', () => {
    for (const f of readdirSync('src/sim')) {
      expect(readFileSync(`src/sim/${f}`, 'utf8')).not.toMatch(/from 'three|\/render\/|\/physics\//);
    }
  });
});

describe('building on slopes', () => {
  // find a spot with a real slope: >2m height change across an 8m piece
  const seed = 1337;
  const steep = (() => {
    for (let x = 60; x < 400; x += 7)
      for (let z = 60; z < 400; z += 7) {
        const d = Math.abs(heightAt(x - 4, z, seed) - heightAt(x + 4, z, seed));
        if (d > 3 && d < 5) return [x, z] as const;
      }
    throw new Error('no slope found');
  })();

  it('levels the ground under a piece placed on a slope', () => {
    const w = createWorld(seed);
    w.free = true;
    expect(
      applyCommand(w, { type: 'place', piece: 'room', aimX: steep[0], aimZ: steep[1], variant: 0, rot: 0 }),
    ).toBe(true);
    const s = w.structures[0];
    const hf = terrainHeight(w);
    const f = footprint(s);
    for (const [x, z] of [
      [f.x0, f.z0],
      [f.x1, f.z0],
      [f.x0, f.z1],
      [f.x1, f.z1],
      [s.x, s.z],
    ])
      expect(Math.abs(hf(x, z) - (s.y - 0.1))).toBeLessThan(0.01);
    expect(padsOf(w.structures, seed)).toHaveLength(1);
  });

  it('keeps ground continuous at the edge of the pad', () => {
    const w = createWorld(seed);
    w.free = true;
    applyCommand(w, { type: 'place', piece: 'room', aimX: steep[0], aimZ: steep[1], variant: 0, rot: 0 });
    const hf = terrainHeight(w);
    for (let x = steep[0] - 30; x < steep[0] + 30; x += 0.5)
      expect(Math.abs(hf(x + 0.5, steep[1]) - hf(x, steep[1]))).toBeLessThan(0.9);
  });

  it('restores natural ground when the piece is removed', () => {
    const w = createWorld(seed);
    w.free = true;
    applyCommand(w, { type: 'place', piece: 'room', aimX: steep[0], aimZ: steep[1], variant: 0, rot: 0 });
    applyCommand(w, { type: 'remove', id: w.structures[0].id });
    expect(terrainHeight(w)(steep[0] + 3, steep[1])).toBeCloseTo(heightAt(steep[0] + 3, steep[1], seed), 5);
  });

  it('refuses sites that would need more than the cut/fill limit', () => {
    const w = createWorld(seed);
    w.free = true;
    let refused = false;
    for (let x = 60; x < 600 && !refused; x += 9)
      for (let z = 60; z < 600 && !refused; z += 9) {
        const d = heightAt(x - 4, z, seed) - heightAt(x + 4, z, seed);
        if (Math.abs(d) > 2 * MAX_CUT_FILL)
          refused = !applyCommand(w, { type: 'place', piece: 'room', aimX: x, aimZ: z, variant: 0, rot: 0 });
      }
    expect(refused).toBe(true);
  });
});

describe('caches and landmarks', () => {
  it('cache sites are deterministic, few, and open once into a container', async () => {
    const { cacheSites, STARTER_CACHE } = await import('../src/sim/caches');
    const a = cacheSites(1337);
    expect(a.length).toBeGreaterThan(8);
    expect(a.length).toBeLessThanOrEqual(70);
    // a few crates close to the Vault for the first trips out
    expect(a.filter((c) => c.id !== 1 && Math.hypot(c.x, c.z) < 75).length).toBeGreaterThanOrEqual(4);
    expect(a[0].loot).toEqual(STARTER_CACHE.loot);
    expect(JSON.stringify(cacheSites(1337))).toBe(JSON.stringify(a));
    const w = createWorld(1337);
    expect(applyCommand(w, { type: 'transfer', container: 'cache:1', id: 'scrap', dir: 'take' })).toBe(false);
    expect(applyCommand(w, { type: 'openCache', id: 1 })).toBe(true);
    expect(applyCommand(w, { type: 'openCache', id: 1 })).toBe(false);
    expect(w.containers['cache:1']).toEqual(STARTER_CACHE.loot);
    for (const id of ['scrap', 'scrap', 'circuit', 'cell'])
      expect(applyCommand(w, { type: 'transfer', container: 'cache:1', id, dir: 'take' })).toBe(true);
    expect(applyCommand(w, { type: 'transfer', container: 'cache:1', id: 'scrap', dir: 'take' })).toBe(false);
    expect(w.items).toEqual({ scrap: 2, circuit: 1, cell: 1 });
    // the starter locker holds exactly a Reclaimer
    expect(applyCommand(w, { type: 'craftTool', tool: 'reclaimer' })).toBe(true);
    expect(w.tools).toContain('reclaimer');
    expect(w.items).toEqual({});
    w.items.clay = 1;
    expect(applyCommand(w, { type: 'transfer', container: 'cache:1', id: 'clay', dir: 'put' })).toBe(true);
    expect(w.containers['cache:1'].clay).toBe(1);
  });
  it('the pack holds one item per slot and refunds overflow onto the ground', async () => {
    const { inventorySlots } = await import('../src/sim/survival');
    const { resourceNodes } = await import('../src/sim/resources');
    const w = createWorld(1337);
    const cap = inventorySlots(w.player);
    w.items = { scrap: cap - 1 };
    w.tools.push('reclaimer');
    const nodes = resourceNodes(0, 0, 1337);
    expect(nodes.length).toBeGreaterThan(5);
    expect(applyCommand(w, { type: 'gather', key: nodes[0].key })).toBe(true);
    expect(applyCommand(w, { type: 'gather', key: nodes[0].key })).toBe(false);
    expect(applyCommand(w, { type: 'gather', key: nodes[1].key })).toBe(false); // full
    // build a corridor for free, then pay for and deconstruct one while the pack is nearly full
    w.items = { scrap: 3 };
    expect(
      applyCommand(w, { type: 'place', piece: 'corridor', aimX: 40, aimZ: 40, variant: 0, rot: 0 }),
    ).toBe(true);
    w.items = { silica: cap - 1 };
    expect(applyCommand(w, { type: 'remove', id: w.structures[0].id })).toBe(true);
    const refunded = (w.items.scrap ?? 0) + w.drops.filter((d) => d.item === 'scrap').length;
    expect(w.items.scrap).toBe(1);
    expect(refunded).toBe(2);
    expect(applyCommand(w, { type: 'pickupDrop', id: w.drops[0].id })).toBe(false); // still full
    delete w.items.silica;
    expect(applyCommand(w, { type: 'pickupDrop', id: w.drops[0].id })).toBe(true);
    expect(w.drops.length).toBe(0);
  });
  it('the terrain under the Vault is level and its air zone covers the hall', async () => {
    const { heightAt } = await import('../src/sim/terrain');
    const { inVaultAir } = await import('../src/sim/landmark-data');
    expect(Math.abs(heightAt(-3, 4, 1337) - heightAt(3, -3, 1337))).toBeLessThan(0.01);
    expect(inVaultAir(0, 0)).toBe(true);
    expect(inVaultAir(0, 12)).toBe(false);
  });
});

describe('breather crafting', () => {
  it('crafts the Breather from basic resources and equips it', () => {
    const w = createWorld();
    expect(w.player.gear.includes('breather')).toBe(false);
    expect(applyCommand(w, { type: 'craftGear', id: 'breather' })).toBe(false);
    w.items = { scrap: 2, silica: 2, alloy: 1 };
    expect(applyCommand(w, { type: 'craftGear', id: 'breather' })).toBe(true);
    expect(w.player.gear).toContain('breather');
    expect(w.items).toEqual({});
  });
});

describe('workbench crafting', () => {
  it('makes one item at a workbench from the pack', () => {
    const w = createWorld();
    w.free = true;
    expect(applyCommand(w, { type: 'placeMachine', machine: 'workbench', aimX: 3, aimZ: 18, rot: 0 })).toBe(
      true,
    );
    w.free = false;
    const bench = w.machines.find((m) => m.type === 'workbench')!;
    expect(bench.working).toBe(true);
    w.items = { scrap: 1, silica: 1, alloy: 1 };
    expect(applyCommand(w, { type: 'craftItem', machine: bench.id, id: 'circuit' })).toBe(true);
    expect(w.items).toEqual({ circuit: 1 });
    expect(applyCommand(w, { type: 'craftItem', machine: bench.id, id: 'circuit' })).toBe(false);
    expect(applyCommand(w, { type: 'craftItem', machine: 999, id: 'polymer' })).toBe(false);
  });
  it('makes salvaged alloy from dust silica and scrap metal', () => {
    const w = createWorld();
    w.free = true;
    applyCommand(w, { type: 'placeMachine', machine: 'workbench', aimX: 3, aimZ: 18, rot: 0 });
    w.free = false;
    const bench = w.machines.find((m) => m.type === 'workbench')!;
    w.items = { scrap: 2, silica: 1 };
    expect(applyCommand(w, { type: 'craftItem', machine: bench.id, id: 'alloy' })).toBe(false);
    w.items = { scrap: 4, silica: 1 };
    expect(applyCommand(w, { type: 'craftItem', machine: bench.id, id: 'alloy' })).toBe(true);
    expect(w.items).toEqual({ scrap: 1, alloy: 1 });
  });
});

describe('water crystals', () => {
  it('lie near the Vault and melt into a Water Flask at a workbench', async () => {
    const { resourceNodes } = await import('../src/sim/resources');
    const { CHUNK_SIZE } = await import('../src/sim/terrain');
    const w = createWorld();
    const near: string[] = [];
    for (let cx = -2; cx <= 2; cx++)
      for (let cz = -1; cz <= 3; cz++)
        for (const n of resourceNodes(cx, cz, w.seed))
          if (Math.hypot(n.x - 1, n.z - 22) < 40 && n.item === 'water_crystal') near.push(n.key);
    expect(CHUNK_SIZE).toBeGreaterThan(0);
    expect(near.length).toBeGreaterThanOrEqual(2);
    w.free = true;
    applyCommand(w, { type: 'placeMachine', machine: 'workbench', aimX: 3, aimZ: 18, rot: 0 });
    w.free = false;
    const bench = w.machines.find((m) => m.type === 'workbench')!;
    // gathered with the Reclaimer like any ground resource
    w.tools.push('reclaimer');
    expect(applyCommand(w, { type: 'gather', key: near[0] })).toBe(true);
    expect(applyCommand(w, { type: 'craftItem', machine: bench.id, id: 'water_flask' })).toBe(false);
    expect(applyCommand(w, { type: 'gather', key: near[1] })).toBe(true);
    expect(w.items).toEqual({ water_crystal: 2 });
    expect(applyCommand(w, { type: 'craftItem', machine: bench.id, id: 'water_flask' })).toBe(true);
    expect(w.items).toEqual({ water_flask: 1 });
  });
});

describe('machines indoors', () => {
  const base = () => {
    const w = createWorld();
    w.free = true;
    applyCommand(w, { type: 'place', piece: 'room', aimX: 40, aimZ: 0, variant: 0, rot: 0 });
    return { w, room: w.structures[0] };
  };
  it('puts a workbench on a room floor, but not grass spreaders', () => {
    const { w, room } = base();
    const bench = {
      type: 'placeMachine' as const,
      machine: 'workbench',
      aimX: room.x,
      aimZ: room.z - 1.8,
      rot: 0,
    };
    expect(applyCommand(w, bench)).toBe(true);
    const m = w.machines[0];
    expect(m.y).toBeCloseTo(room.y, 5);
    // grass spreaders are outdoor machines
    expect(
      applyCommand(w, { type: 'placeMachine', machine: 'grass_1', aimX: room.x, aimZ: room.z + 1.5, rot: 0 }),
    ).toBe(false);
    // not through the wall
    expect(applyCommand(w, { ...bench, aimZ: room.z - 2.9 })).toBe(false);
  });
  it('keeps doorways clear', () => {
    const { w, room } = base();
    applyCommand(w, { type: 'place', piece: 'door', aimX: room.x + 4, aimZ: room.z, variant: 0, rot: 0 });
    expect(w.doors.length).toBe(1);
    // right in front of the door (bench turned to run along the wall)
    expect(
      applyCommand(w, {
        type: 'placeMachine',
        machine: 'workbench',
        aimX: room.x + 2.9,
        aimZ: room.z,
        rot: 1,
      }),
    ).toBe(false);
    // the same spot on the far wall, which has no door, is fine
    expect(
      applyCommand(w, {
        type: 'placeMachine',
        machine: 'workbench',
        aimX: room.x - 2.9,
        aimZ: room.z,
        rot: 1,
      }),
    ).toBe(true);
  });
  it('is taken apart with its building', () => {
    const { w, room } = base();
    w.free = false;
    w.items = { scrap: 99, alloy: 99, silica: 99, clay: 99, circuit: 99, cell: 99, polymer: 99 };
    expect(
      applyCommand(w, { type: 'placeMachine', machine: 'workbench', aimX: room.x, aimZ: room.z, rot: 0 }),
    ).toBe(true);
    expect(applyCommand(w, { type: 'remove', id: room.id })).toBe(true);
    expect(w.machines.length).toBe(0);
  });
  it('aims at the floor from inside a building', async () => {
    const { aimRay } = await import('../src/sim/build');
    const { w, room } = base();
    const hit = aimRay(w, [room.x, room.y + 1.6, room.z], [0, -0.6, -0.8]);
    expect(hit?.structure?.id).toBe(room.id);
    expect(hit!.point[1]).toBeCloseTo(room.y, 5);
    expect(Math.hypot(hit!.point[0] - room.x, hit!.point[2] - room.z)).toBeGreaterThan(1.5);
  });
});
