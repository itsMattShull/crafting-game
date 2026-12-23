import { describe, expect, it } from 'vitest';
import { SIM_DT, applyCommand, createWorld, stepWorld } from '../src/sim/world';
import { DESTROYER_SLOTS, extractChoices, extractorOutput } from '../src/sim/production';
import { LANDMARK_BY_ID } from '../src/sim/landmark-data';
import {
  COBALT_FIELD,
  COBALT_ZONE,
  cobaltNodes,
  findResource,
  inCobaltZone,
  inSeaGlassZone,
  resourceNodes,
  seaGlassNodes,
} from '../src/sim/resources';
import { RECIPES, machineCost } from '../src/sim/recipes';
import { CHUNK_SIZE } from '../src/sim/terrain';
import { canGoIndoors } from '../src/sim/machines';
import { OBJECTIVES } from '../src/sim/objectives';

const pump = LANDMARK_BY_ID.pumphouse;
const run = (w: ReturnType<typeof createWorld>, s: number) => {
  for (let i = 0; i < s / SIM_DT; i++) stepWorld(w, false);
};
/** Place a machine on the first spot that takes it, walking out along a ring round (cx, cz). */
function placeNear(w: ReturnType<typeof createWorld>, machine: string, cx: number, cz: number, r0 = 0) {
  for (let r = r0; r < r0 + 60; r += 3)
    for (let a = 0; a < Math.PI * 2; a += 0.4) {
      const n = w.machines.length;
      const ok = applyCommand(w, {
        type: 'placeMachine',
        machine,
        aimX: cx + Math.sin(a) * r,
        aimZ: cz + Math.cos(a) * r,
        rot: 0,
      });
      if (ok && w.machines.length > n) return w.machines[n];
    }
  throw new Error(`could not place ${machine}`);
}
/** A world with a powered Destroyer near the Vault. */
function withDestroyer() {
  const w = createWorld(7);
  w.free = true;
  placeNear(w, 'solar_panel', 0, 30, 6);
  const d = placeNear(w, 'destroyer', 0, 30, 12);
  return { w, d, key: `machine:${d.id}` };
}
const put = (w: ReturnType<typeof createWorld>, key: string, id: string) =>
  applyCommand(w, { type: 'transfer', container: key, id, dir: 'put' });

describe('Cobalt Ore', () => {
  it('lies only around the Pumphouse, and every piece can be found by key', () => {
    for (const seed of [1, 7, 1337]) {
      const nodes = cobaltNodes(seed);
      expect(nodes.length).toBe(COBALT_FIELD.count);
      for (const n of nodes) {
        expect(n.item).toBe('cobalt');
        expect(n.key.startsWith('c')).toBe(true);
        const d = Math.hypot(n.x - pump.x, n.z - pump.z);
        expect(d).toBeGreaterThanOrEqual(COBALT_FIELD.r0 - 0.01);
        expect(d).toBeLessThanOrEqual(COBALT_FIELD.r1 + 0.01);
        expect(findResource(n.key, seed)).toEqual(n);
        const list = resourceNodes(Math.floor(n.x / CHUNK_SIZE), Math.floor(n.z / CHUNK_SIZE), seed);
        expect(list.some((x) => x.key === n.key)).toBe(true);
      }
      // Sea Glass keeps its keys and places (saves remember which were taken)
      expect(seaGlassNodes(seed).every((n) => n.key.startsWith('g') && n.item === 'sea_glass')).toBe(true);
    }
    for (let cx = -6; cx <= 6; cx++)
      for (let cz = -6; cz <= 6; cz++)
        for (const n of resourceNodes(cx, cz, 3))
          if (!n.key.startsWith('c')) expect(n.item).not.toBe('cobalt');
  });
  it('can be gathered with the Reclaimer', () => {
    const w = createWorld(7);
    w.tools.push('reclaimer');
    const n = cobaltNodes(7)[0];
    expect(applyCommand(w, { type: 'gather', key: n.key })).toBe(true);
    expect(w.items.cobalt).toBe(1);
  });
  it('the Destroyer and later-tier machines need it, early machines do not', () => {
    expect(machineCost('destroyer').cobalt).toBe(3);
    for (const t of ['extractor_3', 'grass_3', 'terra_scanner', 'weather_engine', 'storage_3'])
      expect(machineCost(t).cobalt ?? 0).toBeGreaterThan(0);
    for (const t of ['solar_panel', 'extractor', 'extractor_2', 'workbench', 'water_condenser', 'grass_1'])
      expect(machineCost(t).cobalt).toBeUndefined();
    expect(machineCost('weather_engine').cobalt!).toBeGreaterThan(machineCost('extractor_3').cobalt!);
    for (const r of RECIPES) if (r.kind === 'piece') expect(r.cost.cobalt).toBeUndefined();
  });
  it('adds a to-do step after the Pumphouse', () => {
    const ids = OBJECTIVES.map((o) => o.id);
    expect(ids.indexOf('cobalt')).toBe(ids.indexOf('pumphouse') + 1);
  });
});

describe('Extractor near the Pumphouse', () => {
  it('digs Cobalt Ore only when it stands near the Pumphouse', () => {
    const near = {
      id: 3,
      type: 'extractor',
      x: pump.x + 50,
      y: 0,
      z: pump.z,
      rot: 0,
      working: true,
    } as const;
    const far = { ...near, x: 0, z: 30 };
    expect(inCobaltZone(near.x, near.z)).toBe(true);
    expect(inSeaGlassZone(near.x, near.z)).toBe(false);
    expect(inCobaltZone(pump.x + COBALT_ZONE + 1, pump.z)).toBe(false);
    const picks = (m: typeof near | typeof far, type: string) => {
      const out = new Set<string>();
      for (let made = 0; made < 400; made++) out.add(extractorOutput({ ...m, type, made }, 7));
      return out;
    };
    expect(picks(near, 'extractor').has('cobalt')).toBe(true);
    expect(picks(near, 'extractor_2').has('cobalt')).toBe(true);
    expect(picks(near, 'extractor').has('sea_glass')).toBe(false);
    expect(picks(far, 'extractor').has('cobalt')).toBe(false);
    expect(extractChoices(near)).toContain('cobalt');
    expect(extractChoices(near)).not.toContain('sea_glass');
    expect(extractChoices(far)).not.toContain('cobalt');
  });
  it('a level 3 Extractor near the Pumphouse can be set to dig Cobalt Ore', () => {
    const w = createWorld(7);
    w.free = true;
    placeNear(w, 'solar_cell_array', 0, 30, 6);
    const home = placeNear(w, 'extractor_3', 10, 40);
    const out = placeNear(w, 'extractor_3', pump.x, pump.z, 40);
    expect(applyCommand(w, { type: 'setExtractorChoice', id: home.id, item: 'cobalt' })).toBe(false);
    expect(applyCommand(w, { type: 'setExtractorChoice', id: out.id, item: 'cobalt' })).toBe(true);
    run(w, 61);
    expect(w.containers[`machine:${out.id}`].cobalt).toBe(2);
  });
});

describe('Destroyer', () => {
  it('takes anything, and Destroy empties it for good', () => {
    const { w, d, key } = withDestroyer();
    w.items = { scrap: 2, clay: 1, water_flask: 1 };
    w.inventory.berry = 1;
    for (const id of ['scrap', 'scrap', 'clay', 'water_flask', 'berry']) expect(put(w, key, id)).toBe(true);
    expect(w.containers[key]).toEqual({ scrap: 2, clay: 1, water_flask: 1, berry: 1 });
    // a change of heart: things can be taken back out before the button is pressed
    expect(applyCommand(w, { type: 'transfer', container: key, id: 'clay', dir: 'take' })).toBe(true);
    expect(applyCommand(w, { type: 'destroyItems', id: d.id })).toBe(true);
    expect(w.containers[key]).toEqual({});
    expect(d.made).toBe(4);
    expect(w.items.clay).toBe(1);
    // nothing to destroy
    expect(applyCommand(w, { type: 'destroyItems', id: d.id })).toBe(false);
  });
  it('holds its slots, and "Destroy when full" empties it as the last slot fills', () => {
    const { w, d, key } = withDestroyer();
    w.items = { scrap: DESTROYER_SLOTS * 2 + 1 };
    for (let i = 0; i < DESTROYER_SLOTS; i++) expect(put(w, key, 'scrap')).toBe(true);
    expect(put(w, key, 'scrap')).toBe(false);
    expect(applyCommand(w, { type: 'setAutoDestroy', id: d.id, on: true })).toBe(true);
    // switching it on while full destroys straight away
    expect(w.containers[key]).toEqual({});
    for (let i = 0; i < DESTROYER_SLOTS - 1; i++) put(w, key, 'scrap');
    expect(w.containers[key].scrap).toBe(DESTROYER_SLOTS - 1);
    expect(put(w, key, 'scrap')).toBe(true);
    expect(w.containers[key]).toEqual({});
    expect(d.made).toBe(DESTROYER_SLOTS * 2);
    expect(w.items.scrap).toBe(1);
    // off again: it fills up and waits
    applyCommand(w, { type: 'setAutoDestroy', id: d.id, on: false });
    expect(d.autoDestroy).toBe(false);
  });
  it('needs power to destroy, and catches up when power returns', () => {
    const w = createWorld(7);
    w.free = true;
    const d = placeNear(w, 'destroyer', 0, 30, 12);
    const key = `machine:${d.id}`;
    run(w, 1);
    expect(d.working).toBe(false); // no generator yet
    w.items = { scrap: DESTROYER_SLOTS };
    applyCommand(w, { type: 'setAutoDestroy', id: d.id, on: true });
    for (let i = 0; i < DESTROYER_SLOTS; i++) put(w, key, 'scrap');
    expect(applyCommand(w, { type: 'destroyItems', id: d.id })).toBe(false);
    expect(w.containers[key].scrap).toBe(DESTROYER_SLOTS);
    placeNear(w, 'solar_panel', 0, 30, 6);
    run(w, 1);
    expect(w.containers[key]).toEqual({});
  });
  it('needs Cobalt Ore to build, and can stand indoors', () => {
    const w = createWorld(7);
    w.items = { ...machineCost('destroyer') };
    delete w.items.cobalt;
    expect(() => placeNear(w, 'destroyer', 0, 40)).toThrow();
    w.items.cobalt = 3;
    placeNear(w, 'destroyer', 0, 40);
    expect(w.items.cobalt ?? 0).toBe(0);
    expect(canGoIndoors('destroyer')).toBe(true);
  });
  it('keeps its "Destroy when full" setting in a save', () => {
    const { w, d } = withDestroyer();
    applyCommand(w, { type: 'setAutoDestroy', id: d.id, on: true });
    const back = JSON.parse(JSON.stringify(w));
    expect(back.machines.find((m: { id: number }) => m.id === d.id).autoDestroy).toBe(true);
  });
});
