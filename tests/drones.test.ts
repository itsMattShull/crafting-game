import { describe, expect, it } from 'vitest';
import { applyCommand, createWorld, dronesGrounded, stepWorld, type WorldState } from '../src/sim/world';
import type { Machine } from '../src/sim/machines';
import { stepAssemblers } from '../src/sim/assembler';
import {
  DRONES_MAX,
  dispatchDrones,
  dockContents,
  idleDrones,
  parkedDrones,
  stepDrones,
} from '../src/sim/drones';
import { RECIPE_BY_KEY } from '../src/sim/recipes';
import { energyCost } from '../src/sim/energy';

/** Put a machine straight into the world (no terrain checks). */
function put(w: WorldState, type: string, x: number, z: number): Machine {
  const m: Machine = { id: w.nextId++, type, x, y: 0, z, rot: 0, working: true };
  w.machines.push(m);
  return m;
}
const box = (w: WorldState, m: Machine) => (w.containers[`machine:${m.id}`] ??= {});
function locker(w: WorldState, x: number, stock: string | null, held: Record<string, number> = {}): Machine {
  const m = put(w, 'storage_1', x, 0);
  if (stock) applyCommand(w, { type: 'setStock', id: m.id, item: stock });
  Object.assign(box(w, m), held);
  return m;
}
function producer(w: WorldState, type: string, x: number, held: Record<string, number>): Machine {
  const m = put(w, type, x, 8);
  applyCommand(w, { type: 'setCollect', id: m.id, on: true });
  Object.assign(box(w, m), held);
  return m;
}
/** Fly for `seconds`, without power or production in the way. */
function run(w: WorldState, seconds: number): void {
  for (let i = 0; i < seconds * 10; i++) {
    if (i % 5 === 0) dispatchDrones(w, false);
    stepDrones(w, 0.1);
  }
}
const world = () => {
  const w = createWorld(7);
  w.machines = [];
  return w;
};

describe('drone docks', () => {
  it('cost, unlock and power', () => {
    const r = RECIPE_BY_KEY.get('machine:drone_dock')!;
    expect(r.unlock).toBe(2_000_000);
    expect(r.cost).toEqual({ alloy: 8, circuit: 4, polymer: 4, cell: 2, sea_glass: 4, cobalt: 3 });
    expect(RECIPE_BY_KEY.get('machine:drone_dock_2')!.zoneEarned).toBe(true);
    expect([energyCost('drone_dock'), energyCost('drone_dock_2')]).toEqual([8, 12]);
  });

  it('keeps the spare drone off the Assembler until 2 MVi', () => {
    const w = world();
    const asm = put(w, 'assembler', 0, 0);
    expect(applyCommand(w, { type: 'setAssembler', id: asm.id, item: 'drone' })).toBe(false);
    w.factors = { air: 500_000, water: 500_000, soil: 500_000, life: 500_000 };
    expect(applyCommand(w, { type: 'setAssembler', id: asm.id, item: 'drone' })).toBe(true);
  });

  it('takes what a switched-on machine made to a locker, 3 at a time, one drone to a job', () => {
    const w = world();
    const dock = put(w, 'drone_dock', 0, 0);
    const ex = producer(w, 'extractor', 30, { scrap: 4 });
    const lk = locker(w, -20, 'any');
    dispatchDrones(w, false);
    dispatchDrones(w, false);
    expect(dock.jobs!.map((j) => j.n)).toEqual([3, 1]);
    expect(idleDrones(dock)).toBe(0);
    run(w, 60);
    expect(box(w, ex).scrap ?? 0).toBe(0);
    expect(box(w, lk).scrap).toBe(4);
    expect(dock.jobs).toEqual([]);
  });

  it('takes Ice Cores out of a Core Drill', () => {
    const w = world();
    put(w, 'drone_dock', 0, 0);
    const drill = producer(w, 'core_drill', 30, { ice_core: 2 });
    const lk = locker(w, -20, 'any');
    expect(applyCommand(w, { type: 'setCollect', id: drill.id, on: true })).toBe(true);
    run(w, 60);
    expect(box(w, drill).ice_core ?? 0).toBe(0);
    expect(box(w, lk).ice_core).toBe(2);
  });

  it('leaves lockers with no choice set, and machines with the switch off, alone', () => {
    const w = world();
    const dock = put(w, 'drone_dock', 0, 0);
    const ex = producer(w, 'extractor', 30, { scrap: 4 });
    locker(w, -20, null);
    run(w, 5);
    expect(dock.jobs ?? []).toEqual([]);
    applyCommand(w, { type: 'setCollect', id: ex.id, on: false });
    locker(w, -24, 'any');
    run(w, 5);
    expect(dock.jobs ?? []).toEqual([]);
    expect(box(w, ex).scrap).toBe(4);
  });

  it('fills the locker chosen for an item before one for anything', () => {
    const w = world();
    put(w, 'drone_dock', 0, 0);
    producer(w, 'extractor', 10, { clay: 2 });
    const any = locker(w, 11, 'any');
    const clay = locker(w, -40, 'clay');
    run(w, 60);
    expect(box(w, clay).clay).toBe(2);
    expect(box(w, any).clay ?? 0).toBe(0);
  });

  it('waits on the dock with a load when the lockers fill, and delivers when there is room', () => {
    const w = world();
    const dock = put(w, 'drone_dock', 0, 0);
    producer(w, 'extractor', 30, { scrap: 3 });
    const lk = locker(w, -20, 'any', { clay: 13 });
    dispatchDrones(w, false);
    box(w, lk).clay = 16; // the player fills it while the drone is out
    run(w, 60);
    expect(dock.jobs!.map((j) => [j.phase, j.n])).toEqual([['hold', 3]]);
    expect(parkedDrones(dock)).toBe(2);
    expect(dockContents(dock)).toEqual({ scrap: 3 });
    box(w, lk).clay = 0;
    run(w, 60);
    expect(box(w, lk).scrap).toBe(3);
    expect(dock.jobs).toEqual([]);
  });

  it('keeps a Compost Bin in fiber and an Assembler in materials', () => {
    const w = world();
    put(w, 'drone_dock', 0, 0);
    const bin = put(w, 'compost_bin', 12, 0);
    const fiber = locker(w, -20, 'fiber', { fiber: 10 });
    const asm = put(w, 'assembler', 25, 0);
    applyCommand(w, { type: 'setAssembler', id: asm.id, item: 'polymer' });
    const clay = locker(w, -24, 'clay', { clay: 10 });
    run(w, 120);
    expect(box(w, bin).fiber).toBe(4);
    expect(box(w, fiber).fiber).toBe(6);
    expect(w.containers[`feed:${asm.id}`].clay).toBe(4);
    expect(box(w, clay).clay).toBe(6);
    stepAssemblers(w.machines, w.structures, w.containers, 40);
    expect(box(w, asm).polymer).toBe(1);
    expect(w.containers[`feed:${asm.id}`].clay).toBe(2);
    // a new part with other materials gives the leftovers back
    applyCommand(w, { type: 'setAssembler', id: asm.id, item: 'water_flask' });
    expect(w.containers[`feed:${asm.id}`].clay ?? 0).toBe(0);
    expect(w.items.clay).toBe(2);
  });

  it('holds up to 25, and gives everything back when taken apart', () => {
    const w = world();
    const dock = put(w, 'drone_dock', 0, 0);
    w.items = { drone: 2 };
    expect(applyCommand(w, { type: 'loadDrone', id: dock.id, all: true })).toBe(true);
    expect(dock.drones).toBe(4);
    expect(applyCommand(w, { type: 'unloadDrone', id: dock.id })).toBe(true);
    expect([dock.drones, w.items.drone]).toEqual([3, 1]);
    dock.drones = DRONES_MAX;
    expect(applyCommand(w, { type: 'loadDrone', id: dock.id })).toBe(false);
    dock.drones = 3;
    w.items = {};
    applyCommand(w, { type: 'removeMachine', id: dock.id });
    // what the pack has no room for lands on the ground
    const got = (id: string) => (w.items[id] ?? 0) + w.drops.filter((d) => d.item === id).length;
    expect([got('drone'), got('alloy')]).toEqual([1, 8]);
  });

  it('flies from a powered dock inside the game loop, and not without power', () => {
    const w = world();
    const dock = put(w, 'drone_dock', 0, 0);
    producer(w, 'water_condenser', 20, { water_flask: 2 });
    const lk = locker(w, -20, 'any');
    for (let i = 0; i < 60; i++) stepWorld(w, false);
    expect(dock.jobs ?? []).toEqual([]);
    put(w, 'wind_turbine', 0, -30);
    for (let i = 0; i < 60 * 60; i++) stepWorld(w, false);
    expect(box(w, lk).water_flask).toBe(2);
    expect(dronesGrounded(w)).toBe(false);
  });
});
