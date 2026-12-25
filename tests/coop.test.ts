import { describe, expect, it } from 'vitest';
import {
  COOP_EGG_CAP,
  COOP_FEATHER_CAP,
  COOP_SLOTS,
  EGG_SECONDS,
  FEATHER_SECONDS,
  HEN_MAX,
  HEN_SECONDS,
  groundRadius,
  hensOf,
  isCoop,
  isHabitat,
  producerSlots,
  stepProduction,
} from '../src/sim/production';
import { RECIPE_BY_KEY } from '../src/sim/recipes';
import { findMachinePlacement } from '../src/sim/machines';
import { KITCHEN_RECIPES, ITEMS } from '../src/sim/items';
import { CONSUMABLES, WELL_FED_FOODS } from '../src/sim/survival';
import { applyCommand, createWorld } from '../src/sim/world';

function world() {
  const w = createWorld(1337);
  w.free = true;
  return w;
}
const place = (w: ReturnType<typeof world>, machine: string, x: number, z: number) =>
  applyCommand(w, { type: 'placeMachine', machine, aimX: x, aimZ: z, rot: 0 });
const coopOf = (w: ReturnType<typeof world>) => w.machines.find((m) => m.type === 'animal_habitat_2')!;
const run = (w: ReturnType<typeof world>, s: number) => {
  for (let i = 0; i < s; i++) stepProduction(w.machines, w.containers, 1, 1, w.seed);
};
const box = (w: ReturnType<typeof world>) => w.containers[`machine:${coopOf(w).id}`] ?? {};

describe('Hen Coop (level 2 Animal Habitat)', () => {
  it('is the Habitat family level 2, unlocks at 1.2 MVi and has no grass ring', () => {
    const r = RECIPE_BY_KEY.get('machine:animal_habitat_2')!;
    expect(r.label).toBe('Hen Coop');
    expect(r.level).toBe(2);
    expect(r.levels).toBe(2);
    expect(r.unlock).toBe(1_200_000);
    expect(r.description).toMatch(/Egg/);
    expect(groundRadius('animal_habitat_2')).toBeFalsy();
  });

  it('can be built anywhere (no Grass Spreader needed), and a hen comes at once', () => {
    const w = world();
    const p = findMachinePlacement(w, 'animal_habitat_2', -10, 20, 0);
    expect(p.valid).toBe(true);
    expect(place(w, 'animal_habitat_2', -10, 20)).toBe(true);
    const c = coopOf(w);
    expect(isCoop(c)).toBe(true);
    expect(isHabitat(c)).toBe(false);
    expect(producerSlots(c)).toBe(COOP_SLOTS);
    run(w, 1);
    expect(hensOf(c)).toBe(1);
  });

  it('gains a hen every few minutes up to four', () => {
    const w = world();
    place(w, 'animal_habitat_2', -10, 20);
    const c = coopOf(w);
    run(w, HEN_SECONDS + 1);
    expect(hensOf(c)).toBe(2);
    run(w, HEN_SECONDS * 6);
    expect(hensOf(c)).toBe(HEN_MAX);
  });

  it('lays Eggs and drops Feathers, faster with more hens, each up to its own share', () => {
    const w = world();
    place(w, 'animal_habitat_2', -10, 20);
    const c = coopOf(w);
    run(w, 1);
    // every hen lays: with four hens the first egg comes after a quarter of EGG_SECONDS
    c.hens = HEN_MAX;
    c.laying = 0;
    run(w, EGG_SECONDS / HEN_MAX - 1);
    expect(box(w).egg ?? 0).toBe(0);
    run(w, 2);
    expect(box(w).egg).toBe(1);
    run(w, FEATHER_SECONDS * 3);
    expect(box(w).egg).toBe(COOP_EGG_CAP);
    expect(box(w).feather).toBe(COOP_FEATHER_CAP);
  });

  it('lays nothing without power, but keeps its hens', () => {
    const w = world();
    place(w, 'animal_habitat_2', -10, 20);
    const c = coopOf(w);
    run(w, HEN_SECONDS * 2 + 2);
    const hens = hensOf(c);
    expect(hens).toBeGreaterThan(1);
    const eggs = box(w).egg ?? 0;
    c.working = false;
    run(w, EGG_SECONDS * 3);
    expect(hensOf(c)).toBe(hens);
    expect(box(w).egg ?? 0).toBe(eggs);
  });

  it('Eggs and Feathers are items; eggs cook at the Kitchen into three dishes', () => {
    expect(ITEMS.egg.label).toBe('Eggs');
    expect(ITEMS.feather.label).toBe('Feathers');
    const eggDishes = KITCHEN_RECIPES.filter((r) => r.cost.egg);
    expect(eggDishes.map((r) => r.id).sort()).toEqual(['egg_custard', 'egg_hash', 'fried_eggs']);
    for (const r of eggDishes) expect(CONSUMABLES[r.id].health).toBeGreaterThan(0);
    // the custard has honey in it, so it leaves you Well Fed like the honey foods
    expect(WELL_FED_FOODS.has('egg_custard')).toBe(true);
    expect(WELL_FED_FOODS.has('fried_eggs')).toBe(false);
  });

  it('cooks Fried Eggs from two eggs at a Kitchen', () => {
    const w = world();
    w.unlockAll = true;
    w.items = { egg: 2 };
    place(w, 'kitchen', -10, 20);
    w.free = false;
    const k = w.machines.find((m) => m.type === 'kitchen')!;
    expect(applyCommand(w, { type: 'craftItem', machine: k.id, id: 'fried_eggs' })).toBe(true);
    expect(w.items.fried_eggs).toBe(1);
    expect(w.items.egg ?? 0).toBe(0);
  });
});
