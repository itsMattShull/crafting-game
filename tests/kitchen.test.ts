import { describe, expect, it } from 'vitest';
import { HIVE_HONEY_SECONDS, stepProduction } from '../src/sim/production';
import { KITCHEN_RECIPES } from '../src/sim/items';
import {
  CONSUMABLES,
  HEALTH_DRAIN,
  WELL_FED_DRAIN,
  WELL_FED_SECONDS,
  applyConsumable,
  createPlayerState,
  respawnPlayer,
  stepVitals,
} from '../src/sim/survival';
import { applyCommand, createWorld } from '../src/sim/world';

function world() {
  const w = createWorld(1337);
  w.free = true;
  return w;
}
const place = (w: ReturnType<typeof world>, machine: string, x: number, z: number) =>
  applyCommand(w, { type: 'placeMachine', machine, aimX: x, aimZ: z, rot: 0 });

describe('Honey and the Kitchen', () => {
  it('the Hive fills a jar of Honey every few minutes while its bees work', () => {
    const w = world();
    place(w, 'pollinator_hive', -10, 20);
    place(w, 'flower_1', -2, 16);
    const h = w.machines.find((m) => m.type === 'pollinator_hive')!;
    for (const m of w.machines) m.working = true;
    for (let i = 0; i < HIVE_HONEY_SECONDS - 1; i++) stepProduction(w.machines, w.containers, 1, 1, w.seed);
    expect(w.containers[`machine:${h.id}`].honey ?? 0).toBe(0);
    stepProduction(w.machines, w.containers, 1, 1, w.seed);
    expect(w.containers[`machine:${h.id}`].honey).toBe(1);
  });

  it('cooks honey foods from what you carry, and only at a Kitchen', () => {
    const w = world();
    w.unlockAll = true;
    // crops ride in the pack's food list, honey with the materials
    w.items = { honey: 1 };
    w.inventory.berry = 2;
    place(w, 'kitchen', -10, 20);
    place(w, 'workbench', -6, 20);
    w.free = false;
    const k = w.machines.find((m) => m.type === 'kitchen')!;
    const bench = w.machines.find((m) => m.type === 'workbench')!;
    expect(applyCommand(w, { type: 'craftItem', machine: bench.id, id: 'honey_tart' })).toBe(false);
    expect(applyCommand(w, { type: 'craftItem', machine: k.id, id: 'roast_potatoes' })).toBe(false);
    expect(applyCommand(w, { type: 'craftItem', machine: k.id, id: 'honey_tart' })).toBe(true);
    expect(w.items.honey_tart).toBe(1);
    expect(w.items.honey ?? 0).toBe(0);
    expect(w.inventory.berry).toBe(0);
  });

  it('every honey food beats the raw food that goes in it', () => {
    for (const r of KITCHEN_RECIPES) {
      const raw = Object.entries(r.cost)
        .filter(([id]) => id !== 'honey')
        .reduce((s, [id, n]) => s + (CONSUMABLES[id]?.health ?? 0) * n, 0);
      expect(CONSUMABLES[r.id].health!).toBeGreaterThan(raw);
    }
  });

  it('a honey food leaves you Well Fed: health drains half as fast, then it wears off', () => {
    const p = createPlayerState();
    const ctx = { indoors: false, terraform: 1 };
    p.vitals.health = 50;
    applyConsumable(p, 'roast_potatoes');
    expect(p.vitals.health).toBe(100);
    expect(p.wellFed).toBe(WELL_FED_SECONDS);
    p.vitals.air = 100;
    stepVitals(p, 10, { ...ctx, oxygen: true });
    expect(100 - p.vitals.health).toBeCloseTo(HEALTH_DRAIN * WELL_FED_DRAIN * 10);
    expect(p.wellFed).toBe(WELL_FED_SECONDS - 10);
    applyConsumable(p, 'berry');
    expect(p.wellFed).toBe(WELL_FED_SECONDS - 10);
    respawnPlayer(p);
    expect(p.wellFed).toBe(0);
  });
});
