import { afterEach, describe, expect, it } from 'vitest';
import { MACHINE_DATA } from '../src/sim/machine-defs';
import { PIECE_ORDER } from '../src/sim/build';
import {
  GROUPS,
  RECIPES,
  RECIPE_BY_KEY,
  inBuildMenu,
  isUnlocked,
  lockReason,
  machineCost,
  pieceCost,
  unlockedBetween,
} from '../src/sim/recipes';
import { setActiveZone } from '../src/sim/zone';
import { CRAFT_RECIPES, ITEMS, craftListed } from '../src/sim/items';
import { applyCommand, createWorld } from '../src/sim/world';

const stocked = (seed = 1337) => {
  const w = createWorld(seed);
  w.items = { scrap: 6, alloy: 2, silica: 4, clay: 2, fiber: 2, cell: 2, circuit: 2, polymer: 2, seed: 2 };
  w.player.gear[1] = 'pack_mk2';
  w.player.gear[2] = 'pack_mk2';
  return w;
};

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
  it('only the first two generator levels can be built in the Dust Basin', () => {
    const r = (t: string) => RECIPES.find((x) => x.type === t)!;
    expect(r('solar_panel').unlock).toBe(0);
    expect(Number.isFinite(r('solar_cell_array').unlock)).toBe(true);
    for (const t of ['wind_turbine', 'biomass_burner', 'hydro_wheel', 'geothermal_plant', 'fuel_cell_stack'])
      expect(r(t).unlock).toBe(Infinity);
    expect(r('battery').hidden).toBe(true);
    expect(r('compost_bin').requires).toBe('grass');
  });
  it('costs are small enough to carry with one item per slot', () => {
    for (const k of ['workbench', 'solar_panel', 'grass_1', 'grow_cell', 'storage_1']) {
      const n = Object.values(machineCost(k)).reduce((a, b) => a + b, 0);
      expect(n).toBeLessThanOrEqual(8);
    }
    expect(Object.values(pieceCost('dome')).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(6);
  });
});

describe('building spends resources', () => {
  it('charges on place, refuses when short, refunds on remove', () => {
    const w = stocked();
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
    const w = stocked();
    const s = w.items.scrap;
    expect(
      applyCommand(w, { type: 'place', piece: 'corridor', aimX: 20, aimZ: 20, variant: 0, rot: 0 }),
    ).toBe(true);
    expect(w.items.scrap).toBe(s - pieceCost('corridor').scrap);
  });
  it('free mode costs nothing', () => {
    const w = stocked();
    w.free = true;
    const before = { ...w.items };
    applyCommand(w, { type: 'placeMachine', machine: 'workbench', aimX: 20, aimZ: 20, rot: 0 });
    expect(w.items).toEqual(before);
  });
});

describe('unlockedBetween', () => {
  it('names the blueprints whose threshold the Vi just passed, and nothing on either side', () => {
    const keys = (a: number, b: number) => unlockedBetween(a, b).map((r) => r.key);
    expect(keys(1_999, 2_000)).toEqual(
      expect.arrayContaining([
        'machine:grass_2',
        'machine:flower_1',
        'machine:storage_2',
        'machine:extractor_2',
      ]),
    );
    expect(keys(1_999, 2_000)).not.toContain('machine:solar_cell_array');
    expect(keys(2_000, 2_500)).toEqual([]);
    expect(keys(9_000, 60_000)).toEqual(
      expect.arrayContaining(['machine:solar_cell_array', 'machine:grass_3']),
    );
    // sorted by threshold
    const u = unlockedBetween(0, 1e12).map((r) => r.unlock);
    expect(u).toEqual([...u].sort((a, b) => a - b));
  });
  it('never lists start-unlocked, later-zone or retired recipes, and is empty when Vi does not grow', () => {
    const all = unlockedBetween(-1, 1e12);
    for (const r of all) {
      expect(r.unlock).toBeGreaterThan(0);
      expect(Number.isFinite(r.unlock)).toBe(true);
      expect(r.hidden).toBeFalsy();
    }
    expect(all.some((r) => r.type === 'wind_turbine')).toBe(false);
    expect(unlockedBetween(5_000, 5_000)).toEqual([]);
    expect(unlockedBetween(5_000, 4_000)).toEqual([]);
  });
});

describe('menus across zones', () => {
  const built = (kept: string[] = [], all = false) =>
    RECIPES.filter((r) => inBuildMenu(r, kept, all)).map((r) => r.type);
  const crafts = () => CRAFT_RECIPES.filter(craftListed).map((r) => r.id);
  const turbine = ['machine:wind_turbine'];
  const laterGenerators = ['biomass_burner', 'hydro_wheel', 'geothermal_plant', 'fuel_cell_stack'];
  afterEach(() => setActiveZone('basin'));

  it('keeps every later zone thing out of the Dust Basin, even once unlocked', () => {
    setActiveZone('basin');
    expect(built(turbine)).not.toContain('wind_turbine');
    for (const t of laterGenerators) expect(built(turbine)).not.toContain(t);
    for (const id of ['lining_mk1', 'lichen_broth', 'swim_fins']) expect(crafts()).not.toContain(id);
    // things this zone unlocks later on stay listed, locked
    expect(built()).toContain('weather_engine');
    expect(built([], true)).toContain('wind_turbine');
  });
  it('offers Glimmer, Puffram and the wool rug from the Frost Spine on, not in the Dust Basin', () => {
    const zone2 = ['animal_habitat_3', 'animal_habitat_4', 'fleece_rug'];
    const all = (t: string) => RECIPE_BY_KEY.get(`machine:${t}`)!;
    setActiveZone('basin');
    for (const t of zone2) {
      expect(built()).not.toContain(t);
      // nor does a blueprint earned there before the change bring it back
      expect(built([`machine:${t}`], true)).not.toContain(t);
      expect(lockReason(all(t), 25_000_000, new Set())).toBe('Not until the Frost Spine');
    }
    expect(built()).toContain('animal_habitat_2');
    for (const zone of ['frost', 'drowned'] as const) {
      setActiveZone(zone);
      for (const t of zone2) {
        expect(built()).toContain(t);
        expect(all(t).cost.sea_glass).toBeUndefined();
        expect(all(t).cost.cobalt).toBeUndefined();
      }
    }
  });
  it('lists the Frost Spine things there, and not the Drowned City ones', () => {
    setActiveZone('frost');
    expect(built()).toContain('wind_turbine');
    expect(crafts()).toContain('lining_mk1');
    expect(crafts()).not.toContain('swim_fins');
  });
  it('keeps earlier zone things in the Drowned City', () => {
    setActiveZone('drowned');
    expect(built(turbine)).toContain('wind_turbine');
    expect(built()).not.toContain('wind_turbine');
    for (const id of ['lining_mk1', 'swim_fins']) expect(crafts()).toContain(id);
  });
});
