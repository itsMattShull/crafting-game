import { describe, expect, it } from 'vitest';
import { CROP_STAGE_SECONDS, GROWERS, bedsOf } from '../src/sim/machines';
import { stepProduction } from '../src/sim/production';
import { RECIPE_BY_KEY } from '../src/sim/recipes';
import { applyCommand, createWorld } from '../src/sim/world';

function world() {
  const w = createWorld(1337);
  w.free = true;
  return w;
}
const place = (w: ReturnType<typeof world>, machine: string, x: number, z: number) =>
  applyCommand(w, { type: 'placeMachine', machine, aimX: x, aimZ: z, rot: 0 });
const grow = (w: ReturnType<typeof world>, s: number) => {
  for (let i = 0; i < s; i++) stepProduction(w.machines, w.containers, 1, 1, w.seed);
};

describe('Science Bench, Bacteria and Fertilizer', () => {
  it('unlocks at 50 kVi and needs Sea Glass and Cobalt', () => {
    const r = RECIPE_BY_KEY.get('machine:science_bench')!;
    expect(r.unlock).toBe(50_000);
    expect(r.cost.sea_glass).toBeGreaterThan(0);
    expect(r.cost.cobalt).toBeGreaterThan(0);
  });

  it('cultures Bacteria from Algae and water, then mixes Fertilizer', () => {
    const w = world();
    expect(place(w, 'science_bench', -10, 20)).toBe(true);
    w.free = false;
    w.unlockAll = true;
    const b = w.machines[0];
    w.items = { algae: 1, water_flask: 1, fiber: 2, compost: 1 };
    expect(applyCommand(w, { type: 'craftItem', machine: b.id, id: 'fertilizer' })).toBe(false);
    expect(applyCommand(w, { type: 'craftItem', machine: b.id, id: 'bacteria' })).toBe(true);
    expect(w.items.bacteria).toBe(1);
    expect(applyCommand(w, { type: 'craftItem', machine: b.id, id: 'fertilizer' })).toBe(true);
    expect(w.items.fertilizer).toBe(1);
    expect(w.items.algae ?? 0).toBe(0);
    expect(w.items.compost ?? 0).toBe(0);
  });
});

describe('Grow Cell Mk2 and Farm Plot', () => {
  it("plant each bed with the crop's seed, grow faster and give more", () => {
    for (const type of ['grow_cell_mk2', 'farm_plot']) {
      const w = world();
      expect(place(w, type, 0, 18)).toBe(true);
      const m = w.machines[0];
      m.working = true;
      const g = GROWERS[type];
      w.free = false;
      w.items = { potato_seed: 10, compost: 10, fertilizer: 10 };
      // another crop's seed will not do
      expect(applyCommand(w, { type: 'plantCrop', id: m.id, crop: 'berry' })).toBe(false);
      if (g.feed) {
        w.items = { seed: 10, compost: 10 };
        expect(applyCommand(w, { type: 'plantCrop', id: m.id, crop: 'berry' })).toBe(false);
      }
      // the Farm Plot takes only the seed
      const fed = g.feed ? g.beds : 0;
      // a few only: each seed takes a pack slot the harvest needs
      w.items = { seed: 3, potato_seed: 3, fertilizer: fed };
      for (let i = 0; i < g.beds; i++)
        expect(applyCommand(w, { type: 'plantCrop', id: m.id, crop: i % 2 ? 'potato' : 'berry' })).toBe(true);
      expect(applyCommand(w, { type: 'plantCrop', id: m.id, crop: 'berry' })).toBe(false);
      expect(bedsOf(m).every((c) => c)).toBe(true);
      expect(w.items.fertilizer ?? 0).toBe(0);
      // 30% faster: ripe well before a Grow Cell would be
      grow(w, Math.ceil((CROP_STAGE_SECONDS * 3) / g.speed) + 1);
      expect(applyCommand(w, { type: 'harvest', id: m.id })).toBe(true);
      const got = w.inventory.berry + w.inventory.potato;
      expect(got).toBeGreaterThanOrEqual(g.beds * g.yield[0]);
      expect(got).toBeLessThanOrEqual(g.beds * g.yield[1]);
      expect(bedsOf(m).every((c) => !c)).toBe(true);
    }
  });

  it('the level 1 Grow Cell still plants on compost, one bed, one food', () => {
    const w = world();
    place(w, 'grow_cell', -10, 20);
    const m = w.machines[0];
    m.working = true;
    w.free = false;
    w.items = { gourd_seed: 1, compost: 1 };
    expect(applyCommand(w, { type: 'plantCrop', id: m.id, crop: 'gourd' })).toBe(true);
    expect(m.crop?.kind).toBe('gourd');
    grow(w, CROP_STAGE_SECONDS * 3);
    expect(applyCommand(w, { type: 'harvest', id: m.id })).toBe(true);
    expect(w.inventory.gourd).toBe(1);
  });
});
