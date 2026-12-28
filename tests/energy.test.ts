import { SEED_ITEMS, seedCount } from '../src/sim/seeds';
import { describe, expect, it } from 'vitest';
import { SIM_DT, applyCommand, createWorld, packRoom, stepWorld, worldVi } from '../src/sim/world';
import { energyCost, energyMade, powerState } from '../src/sim/energy';
import { BASIN_VI, terraformFromVi } from '../src/sim/vitality';
import {
  BREATHER_RADIUS,
  COMPOST_SECONDS,
  EXTRACTOR_SECONDS,
  EXTRACTOR_SLOTS,
  GRASS_CAP,
  GRASS_REGROW_SECONDS,
  grassFullness,
  breatherAt,
} from '../src/sim/production';
import { createPlayerState, stepVitals, HEALTH_DRAIN, WATER_DRAIN } from '../src/sim/survival';

const place = (w: ReturnType<typeof createWorld>, machine: string, x: number, z: number) =>
  applyCommand(w, { type: 'placeMachine', machine, aimX: x, aimZ: z, rot: 0 });
const run = (w: ReturnType<typeof createWorld>, s: number) => {
  for (let i = 0; i < s / SIM_DT; i++) stepWorld(w, false);
};
function freeWorld() {
  const w = createWorld(7);
  w.free = true;
  return w;
}

describe('zone energy budget', () => {
  it('generators make energy, machines cost it, benches and screens cost nothing', () => {
    expect(energyMade('solar_panel')).toBe(10);
    expect(energyMade('solar_cell_array')).toBe(32);
    expect(energyCost('solar_panel')).toBe(0);
    expect(energyCost('workbench')).toBe(0);
    expect(energyCost('vi_screen')).toBe(0);
    expect(energyCost('storage_1')).toBe(0);
    expect(energyCost('grass_2')).toBeGreaterThan(energyCost('grass_1'));
    expect(energyCost('extractor_3')).toBeGreaterThan(energyCost('extractor'));
  });
  it('turns every machine off when they cost more than the generators make', () => {
    const w = freeWorld();
    place(w, 'grass_1', 0, 0);
    place(w, 'breather', 8, 0);
    run(w, 0.1);
    expect(w.machines.every((m) => !m.working)).toBe(true);
    place(w, 'solar_panel', -8, 0);
    run(w, 0.1);
    expect(powerState(w.machines)).toEqual({ budget: 10, use: 6, ok: true });
    expect(w.machines.every((m) => m.working)).toBe(true);
    // one more Grass Spreader (2 kW) and a Water Condenser (3 kW): 11 kW > 10 kW, so ALL stop
    place(w, 'grass_1', 0, 12);
    place(w, 'water_condenser', 8, 12);
    run(w, 0.1);
    expect(powerState(w.machines).ok).toBe(false);
    expect(w.machines.filter((m) => m.type !== 'solar_panel').every((m) => !m.working)).toBe(true);
  });
});

describe('Vi from factors', () => {
  it('only grows from working machines, factor by factor', () => {
    const w = freeWorld();
    run(w, 5);
    expect(worldVi(w)).toBe(0);
    place(w, 'solar_panel', -8, 0);
    place(w, 'breather', 0, 0);
    place(w, 'grass_1', 8, 0);
    run(w, 10);
    expect(w.factors!.air).toBeCloseTo(128, 0);
    expect(w.factors!.soil).toBeCloseTo(80, 0);
    expect(w.factors!.water).toBe(0);
    expect(w.terraform).toBeCloseTo(terraformFromVi(worldVi(w)), 6);
    expect(terraformFromVi(BASIN_VI)).toBe(1);
  });
  it('gives an older save factors that match its restoration', () => {
    const w = createWorld();
    w.terraform = 0.5;
    delete w.factors;
    stepWorld(w, false);
    expect(w.terraform).toBeCloseTo(0.5, 3);
  });
});

describe('Extractor', () => {
  it('adds a little Soil while powered', () => {
    const w = freeWorld();
    place(w, 'extractor', 0, 0);
    run(w, 10);
    expect(w.factors!.soil).toBe(0);
    place(w, 'solar_panel', -8, 0);
    run(w, 10);
    expect(w.factors!.soil).toBeCloseTo(48, 0);
  });

  it('digs basic resources into its slots while powered, and only gives', () => {
    const w = freeWorld();
    place(w, 'solar_panel', -8, 0);
    place(w, 'extractor', 0, 0);
    const ex = w.machines[1];
    run(w, EXTRACTOR_SECONDS[0] * 2 + 1);
    const box = w.containers[`machine:${ex.id}`];
    expect(Object.values(box).reduce((a, b) => a + b, 0)).toBe(2);
    // the player cannot put things in
    w.items = { scrap: 1 };
    expect(
      applyCommand(w, { type: 'transfer', container: `machine:${ex.id}`, id: 'scrap', dir: 'put' }),
    ).toBe(false);
    const id = Object.keys(box)[0];
    expect(applyCommand(w, { type: 'transfer', container: `machine:${ex.id}`, id, dir: 'take' })).toBe(true);
  });
  it('stops when its slots are full and lets level 3 choose what to dig', () => {
    const w = freeWorld();
    place(w, 'solar_cell_array', -10, 0);
    place(w, 'extractor_3', 0, 0);
    const ex = w.machines[1];
    expect(applyCommand(w, { type: 'setExtractorChoice', id: ex.id, item: 'clay' })).toBe(true);
    expect(applyCommand(w, { type: 'setExtractorChoice', id: ex.id, item: 'circuit' })).toBe(false);
    run(w, EXTRACTOR_SECONDS[2] * (EXTRACTOR_SLOTS[2] + 3));
    expect(w.containers[`machine:${ex.id}`]).toEqual({ clay: EXTRACTOR_SLOTS[2] });
  });
});

describe('compost, grass and seeds', () => {
  it('cuts fiber from a Grass Spreader with the Shovel and composts it', () => {
    const w = freeWorld();
    place(w, 'solar_panel', -8, 0);
    place(w, 'grass_1', 0, 0);
    place(w, 'compost_bin', 8, 0);
    const [, grass, bin] = w.machines;
    expect(applyCommand(w, { type: 'cutGrass', id: grass.id })).toBe(false); // nothing grown yet
    run(w, GRASS_REGROW_SECONDS * 2 + 1);
    expect(applyCommand(w, { type: 'cutGrass', id: grass.id })).toBe(true);
    expect(applyCommand(w, { type: 'cutGrass', id: grass.id })).toBe(true);
    expect(w.items.fiber).toBe(2);
    const key = `machine:${bin.id}`;
    expect(applyCommand(w, { type: 'transfer', container: key, id: 'fiber', dir: 'put' })).toBe(true);
    expect(applyCommand(w, { type: 'transfer', container: key, id: 'fiber', dir: 'put' })).toBe(true);
    run(w, COMPOST_SECONDS + 1);
    expect(w.containers[key]).toEqual({ compost: 1 });
  });
  it('cutting grass also drops a seed about 40% of the time', () => {
    const w = freeWorld();
    place(w, 'grass_1', 0, 0);
    const grass = w.machines[0];
    let seeds = 0;
    const cuts = 2000;
    for (let i = 0; i < cuts; i++) {
      w.tick += 37;
      grass.grass = 1;
      w.items = {};
      expect(applyCommand(w, { type: 'cutGrass', id: grass.id })).toBe(true);
      expect(w.items.fiber).toBe(1);
      seeds += seedCount(w.items);
    }
    expect(seeds / cuts).toBeGreaterThan(0.36);
    expect(seeds / cuts).toBeLessThan(0.44);
  });
  it('leaves the seed on the ground when the fiber takes the last free slot', () => {
    const w = freeWorld();
    place(w, 'grass_1', 0, 0);
    const grass = w.machines[0];
    // fill every slot but one, then cut until a seed turns up
    w.items = { scrap: packRoom(w, 'scrap') - 1 };
    for (let i = 0; i < 100 && !w.drops.length; i++) {
      w.tick += 37;
      grass.grass = 1;
      delete w.items.fiber;
      applyCommand(w, { type: 'cutGrass', id: grass.id, at: [3, 0, 4] });
    }
    expect(seedCount(w.items)).toBe(0);
    expect(w.drops).toHaveLength(1);
    expect(SEED_ITEMS).toContain(w.drops[0].item);
    expect(Math.hypot(w.drops[0].x - 3, w.drops[0].z - 4)).toBeLessThan(1);
  });
  it('grass gets shorter as fiber is cut and taller as it regrows', () => {
    const w = freeWorld();
    place(w, 'solar_panel', -8, 0);
    place(w, 'grass_1', 0, 0);
    const grass = w.machines[1];
    expect(grassFullness(grass)).toBe(0); // a new spreader starts as stubble
    run(w, GRASS_REGROW_SECONDS * GRASS_CAP[0] + 1);
    expect(grassFullness(grass)).toBe(1);
    applyCommand(w, { type: 'cutGrass', id: grass.id });
    const afterCut = grassFullness(grass);
    expect(afterCut).toBeCloseTo(1 - 1 / GRASS_CAP[0], 5);
    run(w, GRASS_REGROW_SECONDS / 2);
    expect(grassFullness(grass)).toBeGreaterThan(afterCut);
    expect(grassFullness(grass)).toBeLessThan(1);
  });
});

describe('survival', () => {
  it('health drains slower than water, and food restores it', () => {
    const p = createPlayerState();
    expect(HEALTH_DRAIN).toBeLessThan(WATER_DRAIN);
    for (let i = 0; i < 600; i++) stepVitals(p, 1, { indoors: true, terraform: 0 });
    expect(p.vitals.health).toBeLessThan(100);
    expect(p.vitals.health).toBeGreaterThan(p.vitals.water);
  });
  it('a working Breather refills air within its radius', () => {
    const w = freeWorld();
    place(w, 'solar_panel', -8, 0);
    place(w, 'breather', 0, 0);
    run(w, 0.1);
    const b = w.machines[1];
    expect(breatherAt(w.machines, b.x + BREATHER_RADIUS - 1, b.z)).not.toBeNull();
    expect(breatherAt(w.machines, b.x + BREATHER_RADIUS + 1, b.z)).toBeNull();
    const p = createPlayerState();
    p.vitals.air = 50;
    stepVitals(p, 1, { indoors: false, oxygen: true, terraform: 0 });
    expect(p.vitals.air).toBeGreaterThan(50);
  });
});
