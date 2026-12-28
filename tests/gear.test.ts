import { describe, expect, it } from 'vitest';
import { applyCommand, createWorld, type WorldState } from '../src/sim/world';
import { inventorySlots, createPlayerState, stepVitals } from '../src/sim/survival';
import { BASE_INVENTORY_SLOTS, GEAR } from '../src/data/gear';
import { CRAFT_RECIPES, WORKBENCH_RECIPES } from '../src/sim/items';
import { WARDEN_GEAR, cacheSites } from '../src/sim/caches';
import { LANDMARK_BY_ID } from '../src/sim/landmark-data';
import { openObjectives } from '../src/sim/objectives';
import type { Machine } from '../src/sim/machines';

function bench(w: WorldState, type = 'workbench'): Machine {
  const m: Machine = { id: w.nextId++, type, x: 0, y: 0, z: 0, rot: 0, working: true };
  w.machines.push(m);
  return m;
}
const setVi = (w: WorldState, vi: number) => {
  w.factors = { air: vi / 4, water: vi / 4, soil: vi / 4, life: vi / 4 };
};
const make = (w: WorldState, b: Machine, id: string) =>
  applyCommand(w, { type: 'craftItem', machine: b.id, id });
const costOf = (id: string) => CRAFT_RECIPES.find((r) => r.id === id)!.cost;

describe('gear upgrades', () => {
  it('every gear piece has a recipe, and every gear recipe is real gear', () => {
    for (const id of Object.keys(GEAR)) expect(CRAFT_RECIPES.some((r) => r.id === id)).toBe(true);
    for (const r of WORKBENCH_RECIPES) expect(r.station).toBe('workbench');
  });

  it('a Vi-gated recipe cannot be made until the basin reaches it', () => {
    const w = createWorld(3);
    const b = bench(w);
    w.items = { ...costOf('pack_mk1') };
    setVi(w, 1_000);
    expect(make(w, b, 'pack_mk1')).toBe(false);
    expect(w.items.polymer).toBe(2);
    setVi(w, 2_000);
    expect(make(w, b, 'pack_mk1')).toBe(true);
    // first pack goes straight on
    expect(w.player.gear).toContain('pack_mk1');
    expect(inventorySlots(w.player)).toBe(BASE_INVENTORY_SLOTS + 4);
  });

  it("the Mender's Bench turns a worn Pack Mk1 into a Mk2; packs never stack", () => {
    const w = createWorld(3);
    const b = bench(w);
    const mender = bench(w, 'menders_bench');
    setVi(w, 60_000);
    w.items = { ...costOf('pack_mk1') };
    make(w, b, 'pack_mk1');
    w.items = { ...costOf('pack_mk2'), clay: 3 };
    // not a Workbench job any more
    expect(make(w, b, 'pack_mk2')).toBe(false);
    expect(make(w, mender, 'pack_mk2')).toBe(true);
    expect(w.player.gear.filter((g) => g?.startsWith('pack_'))).toEqual(['pack_mk2']);
    // the Mk1 is used up, everything carried stays
    expect(w.items.pack_mk1 ?? 0).toBe(0);
    expect(w.items.clay).toBe(3);
    expect(inventorySlots(w.player)).toBe(BASE_INVENTORY_SLOTS + 8);
    // wearing a spare Mk1 swaps the Mk2 back out
    w.items.pack_mk1 = 1;
    expect(applyCommand(w, { type: 'equipGear', id: 'pack_mk1' })).toBe(true);
    expect(w.items.pack_mk2).toBe(1);
    expect(w.player.gear.filter((g) => g?.startsWith('pack_'))).toEqual(['pack_mk1']);
    // an older save wearing two packs only gets the best one
    const p = createPlayerState();
    p.gear[0] = 'pack_mk2';
    p.gear[1] = 'pack_mk2';
    p.gear[2] = 'pack_mk1';
    expect(inventorySlots(p)).toBe(BASE_INVENTORY_SLOTS + 8);
  });

  it('will not take off or shrink a pack when what you carry would not fit', () => {
    const w = createWorld(3);
    w.player.gear[0] = 'pack_mk2';
    w.items = { clay: BASE_INVENTORY_SLOTS + 8, pack_mk1: 0 };
    expect(applyCommand(w, { type: 'unequipGear', slot: 0 })).toBe(false);
    expect(w.player.gear[0]).toBe('pack_mk2');
    w.items = { clay: BASE_INVENTORY_SLOTS + 4, pack_mk1: 1 };
    expect(applyCommand(w, { type: 'equipGear', id: 'pack_mk1' })).toBe(false);
    expect(w.player.gear[0]).toBe('pack_mk2');
    expect(w.items.pack_mk1).toBe(1);
    w.items = { clay: 4 };
    expect(applyCommand(w, { type: 'unequipGear', slot: 0 })).toBe(true);
  });

  it('Breather Mk2 doubles the Breather and does not stack with it', () => {
    const one = createPlayerState();
    one.gear[0] = 'breather';
    const two = createPlayerState();
    two.gear[0] = 'breather';
    two.gear[1] = 'breather_mk2';
    for (let i = 0; i < 600; i++) {
      stepVitals(one, 0.1, { indoors: false, terraform: 0 });
      stepVitals(two, 0.1, { indoors: false, terraform: 0 });
    }
    // 60 s outside: a third of the air with the Breather (3 minutes), a sixth with the Mk2 (6 minutes)
    expect(100 - one.vitals.air).toBeCloseTo(33.3, 0);
    expect(100 - two.vitals.air).toBeCloseTo(16.7, 0);
  });

  it('the Cooling Canteen slows water loss', () => {
    const a = createPlayerState();
    const c = createPlayerState();
    c.gear[0] = 'canteen';
    for (let i = 0; i < 3000; i++) {
      stepVitals(a, 0.1, { indoors: false, terraform: 0 });
      stepVitals(c, 0.1, { indoors: false, terraform: 0 });
    }
    expect((100 - c.vitals.water) / (100 - a.vitals.water)).toBeCloseTo(0.65, 2);
  });

  it('a lower or equal tier made at the bench goes in the pack instead', () => {
    const w = createWorld(3);
    const b = bench(w);
    setVi(w, 60_000);
    w.player.gear[0] = 'pack_mk2';
    w.items = { ...costOf('pack_mk1') };
    expect(make(w, b, 'pack_mk1')).toBe(true);
    expect(w.player.gear[0]).toBe('pack_mk2');
    expect(w.items.pack_mk1).toBe(1);
  });

  it('the Warden cache outside each landmark holds its piece of gear', () => {
    const sites = cacheSites(1337);
    for (const [lm, gear] of Object.entries(WARDEN_GEAR)) {
      const l = LANDMARK_BY_ID[lm as keyof typeof LANDMARK_BY_ID];
      const c = sites.find(
        (s) => s.kind === 'warden_cache' && !s.log && Math.hypot(s.x - l.x, s.z - l.z) < 45,
      );
      expect(c, lm).toBeTruthy();
      expect(c!.loot[gear!]).toBe(1);
    }
  });

  it('lists the Pack Mk1 step once it unlocks, and drops it once a pack is worn', () => {
    const w = createWorld(3);
    expect(openObjectives(w).some((o) => o.id === 'pack')).toBe(false);
    setVi(w, 2_500);
    w.tools.push('reclaimer');
    expect(openObjectives(w).some((o) => o.id === 'pack')).toBe(true);
    w.player.gear[0] = 'pack_mk1';
    expect(openObjectives(w).some((o) => o.id === 'pack')).toBe(false);
  });
});

describe('gear unlock announcements', () => {
  it('names the gear recipes whose Vi was just passed, never the starting ones', async () => {
    const { craftsUnlockedBetween } = await import('../src/sim/items');
    expect(craftsUnlockedBetween(1_000, 2_500).map((r) => r.id)).toEqual(['pack_mk1']);
    expect(craftsUnlockedBetween(5_000, 60_000).map((r) => r.id)).toEqual([
      'canteen',
      'pack_mk2',
      'fast_coil',
      'cobalt_blade',
    ]);
    expect(craftsUnlockedBetween(0, 1_000)).toEqual([]);
    expect(craftsUnlockedBetween(2_000, 2_000)).toEqual([]);
  });
});
