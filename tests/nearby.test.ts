import { describe, expect, it } from 'vitest';
import { applyCommand, createWorld, linkedStorage, nearbyItems, type WorldState } from '../src/sim/world';
import { CROP_STAGE_SECONDS, MACHINE_DATA, machineBox, type Machine } from '../src/sim/machines';
import {
  ASSEMBLER_REACH,
  NEARBY_REACH,
  boxGap,
  linked,
  nearbyStorage,
  reachOf,
  servedBy,
} from '../src/sim/nearby';
import { footprint, type Structure } from '../src/sim/build';
import { inventorySlots } from '../src/sim/survival';

/** Put a machine straight into the world (no terrain checks) so the gaps are exact. */
function put(w: WorldState, type: string, x: number, z: number, y = 0): Machine {
  const m: Machine = { id: w.nextId++, type, x, y, z, rot: 0, working: true };
  w.machines.push(m);
  return m;
}
/** A Storage locker whose near edge is `gap` metres to the right (+x) of machine `m`. */
function lockerRight(w: WorldState, m: Machine, gap: number, type = 'storage_1'): Machine {
  const b = machineBox(m);
  const d = MACHINE_DATA[type];
  const x = b.cx + b.hx + gap + d.w / 2 - d.cx;
  return put(w, type, x, b.cz - d.cz);
}
const fillPack = (w: WorldState) => {
  w.items = { clay: inventorySlots(w.player) };
};

describe('nearby storage links', () => {
  it('links a locker within one locker width of the machine, edge to edge', () => {
    expect(NEARBY_REACH).toBeCloseTo(MACHINE_DATA.storage_1.w);
    const w = createWorld(7);
    const bench = put(w, 'workbench', 0, 0);
    const near = lockerRight(w, bench, 0.4);
    const edge = lockerRight(w, bench, NEARBY_REACH - 0.01);
    const far = lockerRight(w, bench, NEARBY_REACH + 0.3);
    expect(boxGap(machineBox(bench), machineBox(near))).toBeCloseTo(0.4);
    expect(linkedStorage(w, bench.id).map((m) => m.id)).toEqual([near.id, edge.id]);
    expect(servedBy(far, w.machines, w.structures)).toEqual([]);
    expect(servedBy(near, w.machines, w.structures).map((m) => m.id)).toEqual([bench.id]);
  });
  it('the Assembler reaches four times the area, and only the Assembler', () => {
    const w = createWorld(7);
    const a = put(w, 'assembler', 0, 0);
    const { w: wide, d: deep } = MACHINE_DATA.assembler;
    const area = (r: number) => wide * deep + 2 * r * (wide + deep) + Math.PI * r * r;
    expect(area(ASSEMBLER_REACH) / area(NEARBY_REACH)).toBeCloseTo(4, 1);
    const edge = lockerRight(w, a, ASSEMBLER_REACH - 0.01);
    const far = lockerRight(w, a, ASSEMBLER_REACH + 0.3);
    expect(linkedStorage(w, a.id).map((m) => m.id)).toEqual([edge.id]);
    expect(servedBy(edge, w.machines, w.structures).map((m) => m.id)).toEqual([a.id]);
    expect(servedBy(far, w.machines, w.structures)).toEqual([]);
    for (const t of ['workbench', 'compost_bin', 'grow_cell'])
      expect(reachOf({ type: t })).toBe(NEARBY_REACH);
  });
  it('only machines that take materials use nearby storage', () => {
    const w = createWorld(7);
    const ex = put(w, 'extractor', 0, 0);
    lockerRight(w, ex, 0.3);
    expect(nearbyStorage(ex, w.machines, w.structures)).toEqual([]);
    for (const t of ['workbench', 'compost_bin', 'grow_cell']) {
      const w2 = createWorld(7);
      const m = put(w2, t, 0, 0);
      lockerRight(w2, m, 0.3);
      expect(linkedStorage(w2, m.id)).toHaveLength(1);
    }
  });
  it('does not link through a wall (one indoors, one outdoors)', () => {
    const room: Structure = { id: 99, type: 'room', x: 0, y: 0, z: 0, rot: 0 };
    const f = footprint(room);
    const wb = MACHINE_DATA.workbench;
    const bench: Machine = {
      id: 1,
      type: 'workbench',
      x: f.x1 - 0.45 - wb.w / 2 - wb.cx,
      y: 0,
      z: -wb.cz,
      rot: 0,
      working: true,
    };
    const st = MACHINE_DATA.storage_1;
    const outside: Machine = {
      id: 2,
      type: 'storage_1',
      x: f.x1 + 0.1 + st.w / 2 - st.cx,
      y: 0,
      z: -st.cz,
      rot: 0,
      working: true,
    };
    expect(boxGap(machineBox(bench), machineBox(outside))).toBeLessThan(NEARBY_REACH);
    expect(linked(bench, outside, [room])).toBe(false);
    expect(linked(bench, outside, [])).toBe(true);
    const inside: Machine = { ...outside, id: 3, x: bench.x - 0.1, z: bench.z + wb.d / 2 + 0.4 + st.d / 2 };
    expect(linked(bench, inside, [room])).toBe(true);
  });
});

describe('Workbench with nearby storage', () => {
  it('crafts from the pack first, then the lockers next to it', () => {
    const w = createWorld(7);
    const bench = put(w, 'workbench', 0, 0);
    const a = lockerRight(w, bench, 0.3);
    w.containers[`machine:${a.id}`] = { scrap: 5, silica: 2 };
    w.items = { scrap: 1 };
    // alloy = 3 scrap + 1 silica: 1 scrap from the pack, 2 scrap + 1 silica from the locker
    expect(applyCommand(w, { type: 'craftItem', machine: bench.id, id: 'alloy' })).toBe(true);
    expect(w.items).toEqual({ alloy: 1 });
    expect(w.containers[`machine:${a.id}`]).toEqual({ scrap: 3, silica: 1 });
    expect(nearbyItems(w, bench.id)).toEqual({ scrap: 3, silica: 1 });
  });
  it('refuses when pack and lockers together fall short, and spends nothing', () => {
    const w = createWorld(7);
    const bench = put(w, 'workbench', 0, 0);
    const a = lockerRight(w, bench, 0.3);
    w.containers[`machine:${a.id}`] = { scrap: 1 };
    w.items = { scrap: 1, silica: 1 };
    expect(applyCommand(w, { type: 'craftItem', machine: bench.id, id: 'alloy' })).toBe(false);
    expect(w.items).toEqual({ scrap: 1, silica: 1 });
    expect(w.containers[`machine:${a.id}`]).toEqual({ scrap: 1 });
  });
  it('ignores a locker that is too far away', () => {
    const w = createWorld(7);
    const bench = put(w, 'workbench', 0, 0);
    const far = lockerRight(w, bench, NEARBY_REACH + 0.5);
    w.containers[`machine:${far.id}`] = { clay: 2 };
    expect(applyCommand(w, { type: 'craftItem', machine: bench.id, id: 'polymer' })).toBe(false);
  });
  it('puts what it makes in a locker when the pack is full', () => {
    const w = createWorld(7);
    const bench = put(w, 'workbench', 0, 0);
    const a = lockerRight(w, bench, 0.3);
    fillPack(w);
    w.containers[`machine:${a.id}`] = { water_crystal: 2 };
    expect(applyCommand(w, { type: 'craftItem', machine: bench.id, id: 'water_flask' })).toBe(true);
    expect(w.containers[`machine:${a.id}`]).toEqual({ water_flask: 1 });
    expect(w.items.water_flask).toBeUndefined();
  });
});

describe('Compost Bin and Grow Cell with nearby storage', () => {
  it('feeds the Compost Bin from a locker next to it, and takes compost out into the locker when the pack is full', () => {
    const w = createWorld(7);
    const bin = put(w, 'compost_bin', 0, 0);
    const a = lockerRight(w, bin, 0.3);
    const key = `machine:${bin.id}`;
    w.containers[`machine:${a.id}`] = { fiber: 2, scrap: 1 };
    expect(applyCommand(w, { type: 'transfer', container: key, id: 'fiber', dir: 'put', from: 'near' })).toBe(
      true,
    );
    expect(applyCommand(w, { type: 'transfer', container: key, id: 'scrap', dir: 'put', from: 'near' })).toBe(
      false,
    );
    expect(w.containers[key]).toEqual({ fiber: 1 });
    expect(w.containers[`machine:${a.id}`]).toEqual({ fiber: 1, scrap: 1 });
    w.containers[key] = { compost: 1 };
    fillPack(w);
    expect(applyCommand(w, { type: 'transfer', container: key, id: 'compost', dir: 'take' })).toBe(true);
    expect(w.containers[`machine:${a.id}`].compost).toBe(1);
  });
  it('a Storage locker cannot be fed "from near" (only machines that take materials)', () => {
    const w = createWorld(7);
    const s1 = put(w, 'storage_1', 0, 0);
    const s2 = lockerRight(w, s1, 0.3);
    w.containers[`machine:${s2.id}`] = { scrap: 1 };
    expect(
      applyCommand(w, {
        type: 'transfer',
        container: `machine:${s1.id}`,
        id: 'scrap',
        dir: 'put',
        from: 'near',
      }),
    ).toBe(false);
  });
  it('plants from a locker next to the Grow Cell and harvests into it when the pack is full', () => {
    const w = createWorld(7);
    const cell = put(w, 'grow_cell', 0, 0);
    const a = lockerRight(w, cell, 0.3);
    w.containers[`machine:${a.id}`] = { seed: 1, compost: 1 };
    expect(applyCommand(w, { type: 'plantCrop', id: cell.id, crop: 'berry' })).toBe(true);
    expect(w.containers[`machine:${a.id}`]).toEqual({});
    cell.crop!.growth = CROP_STAGE_SECONDS * 3;
    fillPack(w);
    expect(applyCommand(w, { type: 'harvest', id: cell.id })).toBe(true);
    expect(w.containers[`machine:${a.id}`].berry).toBe(1);
    expect(w.inventory.berry).toBe(0);
  });
});
