import { describe, expect, it } from 'vitest';
import { applyCommand, createWorld, stepWorld, type WorldState } from '../src/sim/world';
import {
  ASSEMBLER_RECIPES,
  ASSEMBLER_SECONDS,
  assemblerState,
  stepAssemblers,
  assemblerSources,
} from '../src/sim/assembler';
import { ASSEMBLER_SLOTS, COMPOST_SECONDS, COMPOST_SLOTS, GRASS_RADIUS } from '../src/sim/production';
import { MACHINE_DATA, machineBox, type Machine } from '../src/sim/machines';
import { ASSEMBLER_REACH, producersBeside } from '../src/sim/nearby';
import { cacheSites } from '../src/sim/caches';
import { LANDMARKS } from '../src/sim/landmark-data';
import { SCAN_RANGE, SCAN_SECONDS, cacheRevealed, scanReport } from '../src/sim/scanner';
import { TOOL_UPGRADES, toolStats } from '../src/sim/items';
import { RECIPE_BY_KEY } from '../src/sim/recipes';
import { openObjectives } from '../src/sim/objectives';
import { heightAt, normalAt } from '../src/sim/terrain';
import { frostSurface } from '../src/sim/frost-terrain';
import { setActiveZone } from '../src/sim/zone';

const SEED = 1337;
function put(w: WorldState, type: string, x: number, z: number): Machine {
  const m: Machine = { id: w.nextId++, type, x, y: 0, z, rot: 0, working: true };
  w.machines.push(m);
  return m;
}
/** A machine whose near edge is `gap` metres to the right (+x) of `m`. */
function right(w: WorldState, m: Machine, type: string, gap: number): Machine {
  const b = machineBox(m);
  const d = MACHINE_DATA[type];
  return put(w, type, b.cx + b.hx + gap + d.w / 2 - d.cx, b.cz - d.cz);
}
const power = (w: WorldState) => [0, 1, 2].forEach((i) => put(w, 'solar_panel', 300 + i * 9, 300));
const run = (w: WorldState, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) stepWorld(w, false);
};
const state = (w: WorldState, m: Machine) => assemblerState(m, w.machines, w.structures, w.containers);

describe('Assembler', () => {
  const setup = () => {
    const w = createWorld(SEED);
    power(w);
    const a = put(w, 'assembler', 0, 0);
    const locker = right(w, a, 'storage_1', 0.3);
    return { w, a, locker, box: `machine:${a.id}`, store: `machine:${locker.id}` };
  };
  it('makes Workbench parts and Science Bench items, not gear', () => {
    expect(ASSEMBLER_RECIPES.map((r) => r.id)).toEqual([
      'alloy',
      'circuit',
      'cell',
      'polymer',
      'drone',
      'oxygen_canister',
      'water_flask',
      'rinse_tonic',
      'bacteria',
      'fertilizer',
    ]);
    const { w, a } = setup();
    expect(applyCommand(w, { type: 'setAssembler', id: a.id, item: 'pack_mk1' })).toBe(false);
  });
  it('makes Science Bench items once the bench is unlocked', () => {
    const { w, a, box, store } = setup();
    const set = (item: string) => applyCommand(w, { type: 'setAssembler', id: a.id, item });
    expect(set('bacteria')).toBe(false);
    w.factors = { air: 12_500, water: 12_500, soil: 12_500, life: 12_500 };
    // the Rinse Tonic belongs to the Drowned City
    expect(set('rinse_tonic')).toBe(false);
    expect(set('bacteria')).toBe(true);
    w.containers[store] = { algae: 1, water_flask: 1 };
    run(w, ASSEMBLER_SECONDS + 1);
    expect(w.containers[box]).toEqual({ bacteria: 1 });
    expect(set('fertilizer')).toBe(true);
    w.containers[store] = { bacteria: 1, fiber: 2, compost: 1 };
    run(w, ASSEMBLER_SECONDS + 1);
    expect(w.containers[box].fertilizer).toBe(1);
  });
  it('makes the picked part from the locker next to it, into its own slots', () => {
    const { w, a, box, store } = setup();
    w.containers[store] = { clay: 5 };
    expect(state(w, a).kind).toBe('idle');
    applyCommand(w, { type: 'setAssembler', id: a.id, item: 'polymer' });
    run(w, ASSEMBLER_SECONDS - 2);
    expect(w.containers[box]?.polymer ?? 0).toBe(0);
    // nothing is used until the item is done
    expect(w.containers[store]).toEqual({ clay: 5 });
    run(w, 3);
    expect(w.containers[box]).toEqual({ polymer: 1 });
    expect(w.containers[store]).toEqual({ clay: 3 });
    run(w, ASSEMBLER_SECONDS * 3);
    expect(w.containers[box]).toEqual({ polymer: 2 });
    expect(state(w, a)).toMatchObject({ kind: 'missing', missing: { clay: 1 } });
    expect(a.busy).toBe(false);
  });
  it('stops when full, uses nothing up, puts nothing in lockers, and carries on once there is room', () => {
    const { w, a, box, store } = setup();
    w.containers[store] = { clay: 8 };
    w.containers[box] = { polymer: ASSEMBLER_SLOTS };
    applyCommand(w, { type: 'setAssembler', id: a.id, item: 'polymer' });
    run(w, ASSEMBLER_SECONDS * 2);
    expect(state(w, a).kind).toBe('full');
    expect(w.containers[box]).toEqual({ polymer: ASSEMBLER_SLOTS });
    expect(w.containers[store]).toEqual({ clay: 8 });
    applyCommand(w, { type: 'transfer', container: box, id: 'polymer', dir: 'take' });
    run(w, ASSEMBLER_SECONDS + 1);
    expect(w.containers[box]).toEqual({ polymer: ASSEMBLER_SLOTS });
    expect(w.containers[store]).toEqual({ clay: 6 });
  });
  it('draws on an Extractor next to it but not one further off', () => {
    const w = createWorld(SEED);
    power(w);
    const a = put(w, 'assembler', 0, 0);
    const far = right(w, a, 'extractor', ASSEMBLER_REACH + 0.4);
    w.containers[`machine:${far.id}`] = { water_crystal: 4 };
    applyCommand(w, { type: 'setAssembler', id: a.id, item: 'water_flask' });
    expect(state(w, a)).toMatchObject({ kind: 'missing', sources: 0 });
    far.x -= 0.6;
    expect(state(w, a).kind).toBe('making');
    run(w, ASSEMBLER_SECONDS + 1);
    expect(w.containers[`machine:${a.id}`]).toEqual({ water_flask: 1 });
    expect(w.containers[`machine:${far.id}`].water_crystal).toBe(2);
  });
  it('draws on what another Assembler has made, but not one further off', () => {
    const w = createWorld(SEED);
    power(w);
    const a = put(w, 'assembler', 0, 0);
    const near = right(w, a, 'assembler', ASSEMBLER_REACH - 0.1);
    const far = put(w, 'assembler', -(ASSEMBLER_REACH + 5), 0);
    applyCommand(w, { type: 'setAssembler', id: a.id, item: 'circuit' });
    const cost = ASSEMBLER_RECIPES.find((r) => r.id === 'circuit')!.cost;
    w.containers[`machine:${far.id}`] = { ...cost };
    expect(state(w, a).kind).toBe('missing');
    w.containers[`machine:${near.id}`] = { ...cost };
    run(w, ASSEMBLER_SECONDS + 1);
    expect(w.containers[`machine:${a.id}`]).toEqual({ circuit: 1 });
    expect(Object.values(w.containers[`machine:${near.id}`]).filter((n) => n > 0)).toEqual([]);
  });
  it('draws Water Flasks from a Water Condenser and Algae from an Algae Tower beside it', () => {
    const w = createWorld(SEED);
    w.unlockAll = true;
    power(w);
    const a = put(w, 'assembler', 0, 0);
    const condenser = right(w, a, 'water_condenser', 0.3);
    w.containers[`machine:${condenser.id}`] = { water_flask: 1 };
    const tower = put(w, 'algae_tower', -3, 0);
    w.containers[`machine:${tower.id}`] = { algae: 1 };
    applyCommand(w, { type: 'setAssembler', id: a.id, item: 'bacteria' });
    stepAssemblers(w.machines, w.structures, w.containers, ASSEMBLER_SECONDS);
    expect(w.containers[`machine:${a.id}`]).toEqual({ bacteria: 1 });
    expect(w.containers[`machine:${condenser.id}`].water_flask ?? 0).toBe(0);
    expect(w.containers[`machine:${tower.id}`].algae ?? 0).toBe(0);
  });
  it('reaches machines and lockers up or down a slope from it', () => {
    const w = createWorld(SEED);
    const a = put(w, 'assembler', 0, 0);
    const tower = put(w, 'algae_tower', -3, 0);
    const locker = right(w, a, 'storage_1', 0.3);
    tower.y = 2.8;
    locker.y = -2.8;
    expect(assemblerSources(a, w.machines, w.structures)).toEqual([tower, locker]);
  });
  it('takes compost from a Compost Bin and fiber from the grass of a Grass Spreader further off', () => {
    const w = createWorld(SEED);
    w.unlockAll = true;
    power(w);
    const a = put(w, 'assembler', 0, 0);
    const bin = right(w, a, 'compost_bin', 0.3);
    // its own footprint is well out of reach, but its grass comes within it
    const spreader = put(w, 'grass_1', -9, 0);
    spreader.grass = 3;
    applyCommand(w, { type: 'setAssembler', id: a.id, item: 'fertilizer' });
    w.containers[`feed:${a.id}`] = { bacteria: 1 };
    // the fiber waiting in the bin is the bin's own
    w.containers[`machine:${bin.id}`] = { fiber: 2 };
    spreader.working = false;
    expect(state(w, a)).toMatchObject({ kind: 'missing', missing: { compost: 1 } });
    w.containers[`machine:${bin.id}`] = { compost: 1 };
    expect(state(w, a).kind).toBe('making');
    stepAssemblers(w.machines, w.structures, w.containers, ASSEMBLER_SECONDS);
    expect(w.containers[`machine:${a.id}`]).toEqual({ fertilizer: 1 });
    expect(spreader.grass).toBe(1);
  });
  it('a Compost Bin Mk2 composts spreader grass by itself from further off, and stops when full', () => {
    const w = createWorld(SEED);
    power(w);
    const mk1 = put(w, 'compost_bin', 0, 40);
    const mk2 = put(w, 'compost_bin_2', 0, 0);
    // level 1 spreaders 10 m off each: inside 6 m + their 6 m of grass
    const near = put(w, 'grass_1', 10, 0);
    const other = put(w, 'grass_1', 10, 40);
    near.grass = other.grass = 3;
    run(w, COMPOST_SECONDS + 1);
    expect(w.containers[`machine:${mk2.id}`]).toEqual({ compost: 1 });
    expect(w.containers[`machine:${mk1.id}`] ?? {}).toEqual({});
    expect(Math.floor(other.grass!)).toBeGreaterThanOrEqual(3);
    w.containers[`machine:${mk2.id}`] = { compost: COMPOST_SLOTS };
    const grass = near.grass!;
    run(w, COMPOST_SECONDS + 1);
    expect(w.containers[`machine:${mk2.id}`]).toEqual({ compost: COMPOST_SLOTS });
    expect(near.grass!).toBeGreaterThanOrEqual(grass);
    expect(mk2.busy).toBe(false);
  });
  it('does not reach the grass of a spreader that is too far off', () => {
    const w = createWorld(SEED);
    const a = put(w, 'assembler', 0, 0);
    const b = machineBox(a);
    const edge = GRASS_RADIUS[0] + ASSEMBLER_REACH;
    put(w, 'grass_1', b.cx - b.hx - edge - 0.1, b.cz);
    expect(producersBeside(a, w.machines)).toEqual([]);
    const near = put(w, 'grass_1', b.cx - b.hx - edge + 0.1, b.cz);
    expect(producersBeside(a, w.machines)).toEqual([near]);
  });
  it('does nothing without power, and switching parts starts over', () => {
    const { w, a, box, store } = setup();
    w.containers[store] = { clay: 8, scrap: 3, silica: 1 };
    applyCommand(w, { type: 'setAssembler', id: a.id, item: 'polymer' });
    run(w, 20);
    applyCommand(w, { type: 'setAssembler', id: a.id, item: 'alloy' });
    expect(a.progress).toBe(0);
    w.machines = w.machines.filter((m) => m.type !== 'solar_panel');
    run(w, ASSEMBLER_SECONDS * 2);
    expect(state(w, a).kind).toBe('off');
    expect(w.containers[box]).toBeUndefined();
  });
});

describe('buried caches in later zones', () => {
  for (const [zone, need] of [
    ['frost', 'cobalt_blade'],
    ['drowned', 'titanium_edge'],
  ] as const) {
    it(`${zone}: there to be scanned, and dug only with the ${need}`, () => {
      const w = createWorld(SEED);
      w.zone = zone;
      setActiveZone(zone);
      const sites = cacheSites(SEED);
      const buried = sites.filter((c) => c.kind === 'dust_mound');
      expect(buried.length).toBeGreaterThanOrEqual(6);
      // added after every other cache, so ids in saves keep their meaning
      expect(sites.slice(-buried.length)).toEqual(buried);
      for (const c of buried) {
        expect(normalAt(c.x, c.z, SEED)[1]).toBeGreaterThan(0.95);
        if (zone === 'drowned') expect(heightAt(c.x, c.z, SEED)).toBeGreaterThan(1);
        else expect(frostSurface(c.x, c.z, SEED).sea).toBeLessThan(0.05);
      }
      const id = buried[0].id;
      w.scanned = [id];
      w.upgrades = zone === 'drowned' ? ['cobalt_blade'] : [];
      expect(applyCommand(w, { type: 'openCache', id })).toBe(false);
      w.upgrades.push(need);
      expect(applyCommand(w, { type: 'openCache', id })).toBe(true);
      setActiveZone('basin');
    });
  }
  it('leaves the Dust Basin ones open to the plain Shovel', () => {
    const w = createWorld(SEED);
    const mound = cacheSites(SEED).find((c) => c.kind === 'dust_mound')!;
    w.scanned = [mound.id];
    expect(applyCommand(w, { type: 'openCache', id: mound.id })).toBe(true);
  });
});

describe('Terra Scanner', () => {
  const mounds = cacheSites(SEED).filter((c) => c.kind === 'dust_mound');
  it('buried caches are hidden and cannot be dug up until a sweep passes over them', () => {
    const w = createWorld(SEED);
    power(w);
    const near = mounds.find((c) => Math.hypot(c.x, c.z) < 150)!;
    expect(cacheRevealed(w, near)).toBe(false);
    expect(applyCommand(w, { type: 'openCache', id: near.id })).toBe(false);
    const s = put(w, 'terra_scanner', 0, 0);
    run(w, SCAN_SECONDS + 1);
    expect(cacheRevealed(w, near)).toBe(true);
    const before = scanReport(w, s).length;
    expect(applyCommand(w, { type: 'openCache', id: near.id })).toBe(true);
    expect(scanReport(w, s)).toHaveLength(before - 1);
    // it stays found when the Scanner is taken away, and in a save
    w.machines = [];
    const copy = JSON.parse(JSON.stringify(w)) as WorldState;
    expect(cacheRevealed(copy, near)).toBe(true);
  });
  it('finds only what is in range, never Warden caches, crates or the starter locker', () => {
    const w = createWorld(SEED);
    power(w);
    put(w, 'terra_scanner', 0, 0);
    run(w, SCAN_SECONDS + 1);
    const found = cacheSites(SEED).filter((c) => w.scanned!.includes(c.id));
    for (const c of found) {
      expect(['dust_mound', 'field_locker', 'seed_box']).toContain(c.kind);
      expect(Math.hypot(c.x, c.z)).toBeLessThanOrEqual(SCAN_RANGE[c.kind]!);
      expect(c.id).not.toBe(1);
    }
    expect(found).toHaveLength(
      cacheSites(SEED).filter((c) => c.id !== 1 && Math.hypot(c.x, c.z) <= (SCAN_RANGE[c.kind] ?? -1)).length,
    );
  });
  it('gives the right direction and band', () => {
    const w = createWorld(SEED);
    const c = mounds[0];
    w.scanned = [c.id];
    const hit = (dx: number, dz: number) => scanReport(w, put(w, 'terra_scanner', c.x - dx, c.z - dz))[0];
    expect(hit(0, -80)).toEqual({ kind: 'dust_mound', dir: 0, band: 1 }); // north is -z
    expect(hit(30, 0)).toEqual({ kind: 'dust_mound', dir: 2, band: 0 });
    expect(hit(-80, 80)).toEqual({ kind: 'dust_mound', dir: 5, band: 2 });
  });
  it('has something to find near the Vault and round every landmark, in any world', () => {
    for (const seed of [SEED, 1, 42, 9001]) {
      const m = cacheSites(seed).filter((c) => c.kind === 'dust_mound');
      expect(m.filter((c) => Math.hypot(c.x, c.z) < 150).length).toBeGreaterThanOrEqual(2);
      for (const l of LANDMARKS)
        if (!l.sameAs && l.id !== 'vault')
          expect(m.filter((c) => Math.hypot(c.x - l.x, c.z - l.z) < 150).length, l.id).toBeGreaterThanOrEqual(
            1,
          );
    }
  });
  it('unlocks at 10 kVi', () => {
    expect(RECIPE_BY_KEY.get('machine:terra_scanner')!.unlock).toBe(10_000);
  });
});

describe("Mender's Bench", () => {
  const at = (vi: number) => {
    const w = createWorld(SEED);
    w.factors = { air: vi, water: 0, soil: 0, life: 0 };
    return { w, b: put(w, 'menders_bench', 0, 0) };
  };
  const make = (w: WorldState, b: Machine, id: string) =>
    applyCommand(w, { type: 'craftItem', machine: b.id, id });
  it('needs the earlier tier, worn or carried', () => {
    const { w, b } = at(0);
    w.zone = 'drowned';
    w.items = { copper_cable: 2, latex: 1, alloy: 1, circuit: 1 };
    expect(make(w, b, 'breather_mk2')).toBe(false);
    expect(w.items.copper_cable).toBe(2);
    w.items.breather = 1;
    expect(make(w, b, 'breather_mk2')).toBe(true);
    expect(w.items.breather ?? 0).toBe(0);
    expect(w.player.gear).toContain('breather_mk2');
    // the early "craft a Breather" step does not come back
    expect(openObjectives(w).some((o) => o.id === 'breather')).toBe(false);
  });
  it('makes the Breather Mk2 only in the Drowned City, and leaves an old one with its owner', () => {
    const { w, b } = at(10_000_000);
    w.items = { breather: 1, breather_mk2: 1, copper_cable: 2, latex: 1, alloy: 1, circuit: 1 };
    w.blueprints = ['breather_mk2']; // unlocked in the basin before the move
    for (const zone of ['basin', 'frost'] as const) {
      w.zone = zone;
      expect(make(w, b, 'breather_mk2')).toBe(false);
    }
    expect(applyCommand(w, { type: 'equipGear', id: 'breather_mk2' })).toBe(true);
    expect(w.player.gear).toContain('breather_mk2');
  });
  it('upgrades a full pack without dropping anything', () => {
    const { w, b } = at(60_000);
    w.player.gear[0] = 'pack_mk1';
    w.items = { cobalt: 2, alloy: 2, polymer: 2, fiber: 2, clay: 20 };
    expect(make(w, b, 'pack_mk2')).toBe(true);
    expect(w.player.gear[0]).toBe('pack_mk2');
    expect(w.items.clay).toBe(20);
  });
  it('fits each tool upgrade once, to a tool the player has', () => {
    const { w, b } = at(300_000);
    w.items = { cobalt: 9, sea_glass: 4, alloy: 5, circuit: 5, polymer: 2 };
    expect(make(w, b, 'fast_coil')).toBe(false);
    w.tools.push('reclaimer');
    // the ones offered in the Dust Basin; the later ones are below
    for (const id of ['fast_coil', 'cobalt_blade', 'long_lens']) {
      expect(make(w, b, id)).toBe(true);
      const left = { ...w.items };
      expect(make(w, b, id)).toBe(false);
      expect(w.items).toEqual(left);
    }
    const s = toolStats(w.upgrades);
    const plain = toolStats();
    expect(s.pullSeconds).toBeLessThan(plain.pullSeconds);
    expect(s.reach).toBeGreaterThan(plain.reach);
    expect(s.digScale).toBe(0.5);
  });
  it('offers the Titanium Edge from the Frost Spine, on top of the Cobalt Blade', () => {
    const { w, b } = at(300_000);
    w.items = { cobalt: 2, titanium: 2, alloy: 3, circuit: 1 };
    w.blueprints = ['cobalt_blade'];
    expect(make(w, b, 'titanium_edge')).toBe(false); // not listed in the Dust Basin
    w.zone = 'frost';
    expect(make(w, b, 'titanium_edge')).toBe(false); // no Cobalt Blade yet
    expect(make(w, b, 'cobalt_blade')).toBe(true);
    expect(make(w, b, 'titanium_edge')).toBe(true);
    expect(toolStats(w.upgrades).digScale).toBeLessThan(toolStats(['cobalt_blade']).digScale);
    expect(TOOL_UPGRADES.titanium_edge.needs).toBe('cobalt_blade');
  });
});
