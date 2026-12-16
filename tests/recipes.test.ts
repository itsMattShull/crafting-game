import { describe, expect, it } from 'vitest';
import { MACHINE_DATA } from '../src/sim/machine-data.gen';
import { PIECE_ORDER } from '../src/sim/build';
import { GROUPS, RECIPES, isUnlocked, machineCost, pieceCost } from '../src/sim/recipes';
import { ITEMS } from '../src/sim/items';
import { applyCommand, createWorld } from '../src/sim/world';

describe('recipes', () => {
  it('has a recipe for every piece and machine, with known items and a known group', () => {
    expect(RECIPES.length).toBe(PIECE_ORDER.length + Object.keys(MACHINE_DATA).length);
    for (const r of RECIPES) {
      expect(GROUPS).toContain(r.group);
      expect(Object.keys(r.cost).length).toBeGreaterThan(0);
      for (const k of Object.keys(r.cost)) expect(ITEMS).toHaveProperty(k);
    }
  });
  it('higher levels cost more and unlock later', () => {
    expect(machineCost('grass_2').scrap).toBeGreaterThan(machineCost('grass_1').scrap);
    const r = (t: string) => RECIPES.find((x) => x.type === t)!;
    expect(r('grass_4').unlock).toBeGreaterThan(r('grass_1').unlock);
    expect(isUnlocked(r('weather_engine'), 0)).toBe(false);
    expect(isUnlocked(r('weather_engine'), 0, true)).toBe(true);
  });
  it('the starting stock covers the first things to build', () => {
    const w = createWorld(1337);
    for (const k of ['workbench', 'solar_panel', 'grass_1', 'grow_cell'])
      for (const [i, n] of Object.entries(machineCost(k))) expect(w.items[i]).toBeGreaterThanOrEqual(n * 2);
  });
});

describe('building spends resources', () => {
  it('charges on place, refuses when short, refunds on remove', () => {
    const w = createWorld(1337);
    const before = { ...w.items };
    const cmd = { type: 'placeMachine', machine: 'workbench', aimX: 20, aimZ: 20, rot: 0 } as const;
    expect(applyCommand(w, cmd)).toBe(true);
    for (const [k, v] of Object.entries(machineCost('workbench'))) expect(w.items[k]).toBe(before[k] - v);
    expect(applyCommand(w, { type: 'removeMachine', id: w.machines[0].id })).toBe(true);
    expect(w.items).toEqual(before);
    w.items.scrap = 0;
    expect(applyCommand(w, cmd)).toBe(false);
    expect(w.machines.length).toBe(0);
  });
  it('charges for structures', () => {
    const w = createWorld(1337);
    const s = w.items.scrap;
    expect(
      applyCommand(w, { type: 'place', piece: 'corridor', aimX: 20, aimZ: 20, variant: 0, rot: 0 }),
    ).toBe(true);
    expect(w.items.scrap).toBe(s - pieceCost('corridor').scrap);
  });
  it('free mode costs nothing', () => {
    const w = createWorld(1337);
    w.free = true;
    const before = { ...w.items };
    applyCommand(w, { type: 'placeMachine', machine: 'workbench', aimX: 20, aimZ: 20, rot: 0 });
    expect(w.items).toEqual(before);
  });
});
