import { describe, expect, it } from 'vitest';
import { SIM_DT, applyCommand, createWorld, stepWorld } from '../src/sim/world';
import { CONDENSER_SECONDS, CONDENSER_SLOTS, extractChoices, extractorOutput } from '../src/sim/production';
import { LANDMARK_BY_ID } from '../src/sim/landmark-data';
import {
  SEA_GLASS_FIELD,
  SEA_GLASS_ZONE,
  findResource,
  inSeaGlassZone,
  resourceNodes,
  seaGlassNodes,
} from '../src/sim/resources';
import { RECIPES, machineCost } from '../src/sim/recipes';
import { CHUNK_SIZE } from '../src/sim/terrain';
import { CONSUMABLES } from '../src/sim/survival';

const lantern = LANDMARK_BY_ID.lantern;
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

describe('Sea Glass', () => {
  it('lies only around the Lantern, and every piece can be found by key', () => {
    for (const seed of [1, 7, 1337]) {
      const nodes = seaGlassNodes(seed);
      expect(nodes.length).toBe(SEA_GLASS_FIELD.count);
      for (const n of nodes) {
        const d = Math.hypot(n.x - lantern.x, n.z - lantern.z);
        expect(d).toBeGreaterThanOrEqual(SEA_GLASS_FIELD.r0 - 0.01);
        expect(d).toBeLessThanOrEqual(SEA_GLASS_FIELD.r1 + 0.01);
        expect(findResource(n.key, seed)).toEqual(n);
        // shows up in its chunk's node list (what the renderer and the Reclaimer read)
        const list = resourceNodes(Math.floor(n.x / CHUNK_SIZE), Math.floor(n.z / CHUNK_SIZE), seed);
        expect(list.some((x) => x.key === n.key)).toBe(true);
      }
    }
    // the random scatter never holds any
    for (let cx = -6; cx <= 6; cx++)
      for (let cz = -6; cz <= 6; cz++)
        for (const n of resourceNodes(cx, cz, 3))
          if (!n.key.startsWith('g')) expect(n.item).not.toBe('sea_glass');
  });
  it('can be gathered with the Reclaimer', () => {
    const w = createWorld(7);
    w.tools.push('reclaimer');
    const n = seaGlassNodes(7)[0];
    expect(applyCommand(w, { type: 'gather', key: n.key })).toBe(true);
    expect(w.items.sea_glass).toBe(1);
  });
  it('the Water Condenser and later-tier machines need it, the first tier does not', () => {
    expect(machineCost('water_condenser').sea_glass).toBe(3);
    expect(machineCost('vi_screen').sea_glass).toBe(1);
    expect(machineCost('energy_screen').sea_glass).toBe(1);
    for (const t of [
      'solar_cell_array',
      'well_pump',
      'assembler',
      'extractor_3',
      'grass_3',
      'weather_engine',
    ])
      expect(machineCost(t).sea_glass ?? 0).toBeGreaterThan(0);
    for (const t of [
      'solar_panel',
      'extractor',
      'workbench',
      'breather',
      'grass_1',
      'grow_cell',
      'storage_1',
    ])
      expect(machineCost(t).sea_glass).toBeUndefined();
    // machines that unlock later cost more of it
    expect(machineCost('weather_engine').sea_glass!).toBeGreaterThan(machineCost('assembler').sea_glass!);
    for (const r of RECIPES) if (r.kind === 'piece') expect(r.cost.sea_glass).toBeUndefined();
  });
});

describe('Extractor near the Lantern', () => {
  it('digs Sea Glass among its picks only when it stands near the Lantern', () => {
    const near = {
      id: 3,
      type: 'extractor',
      x: lantern.x + 50,
      y: 0,
      z: lantern.z,
      rot: 0,
      working: true,
    } as const;
    const far = { ...near, x: 0, z: 30 };
    expect(inSeaGlassZone(near.x, near.z)).toBe(true);
    expect(inSeaGlassZone(lantern.x + SEA_GLASS_ZONE + 1, lantern.z)).toBe(false);
    const picks = (m: typeof near | typeof far, type: string) => {
      const out = new Set<string>();
      for (let made = 0; made < 400; made++) out.add(extractorOutput({ ...m, type, made }, 7));
      return out;
    };
    expect(picks(near, 'extractor').has('sea_glass')).toBe(true);
    expect(picks(near, 'extractor_2').has('sea_glass')).toBe(true);
    expect(picks(far, 'extractor').has('sea_glass')).toBe(false);
    expect(picks(far, 'extractor_2').has('sea_glass')).toBe(false);
    expect(extractChoices(near)).toContain('sea_glass');
    expect(extractChoices(far)).not.toContain('sea_glass');
  });
  it('a level 3 Extractor near the Lantern can be set to dig Sea Glass, one in the base cannot', () => {
    const w = createWorld(7);
    w.free = true;
    placeNear(w, 'solar_cell_array', 0, 30, 6);
    placeNear(w, 'solar_cell_array', 0, 30, 20);
    const home = placeNear(w, 'extractor_3', 10, 40);
    const out = placeNear(w, 'extractor_3', lantern.x, lantern.z, 40);
    expect(applyCommand(w, { type: 'setExtractorChoice', id: home.id, item: 'sea_glass' })).toBe(false);
    expect(applyCommand(w, { type: 'setExtractorChoice', id: out.id, item: 'sea_glass' })).toBe(true);
    run(w, 61);
    expect(w.containers[`machine:${out.id}`].sea_glass).toBe(2);
  });
});

describe('Water Condenser', () => {
  it('fills Water Flasks while powered, stops when full, and only gives', () => {
    const w = createWorld(7);
    w.free = true;
    placeNear(w, 'solar_panel', 0, 30, 6);
    const c = placeNear(w, 'water_condenser', 0, 30, 12);
    const key = `machine:${c.id}`;
    run(w, CONDENSER_SECONDS + 1);
    expect(w.containers[key]).toEqual({ water_flask: 1 });
    run(w, CONDENSER_SECONDS * (CONDENSER_SLOTS + 2));
    expect(w.containers[key]).toEqual({ water_flask: CONDENSER_SLOTS });
    w.items = { scrap: 1 };
    expect(applyCommand(w, { type: 'transfer', container: key, id: 'scrap', dir: 'put' })).toBe(false);
    expect(applyCommand(w, { type: 'transfer', container: key, id: 'water_flask', dir: 'take' })).toBe(true);
    expect(w.items.water_flask).toBe(1);
    // drinking one restores water
    expect(CONSUMABLES.water_flask.water).toBe(40);
    w.player.vitals.water = 30;
    expect(applyCommand(w, { type: 'useItem', id: 'water_flask' })).toBe(true);
    expect(w.player.vitals.water).toBe(70);
  });
  it('needs Sea Glass to build', () => {
    const w = createWorld(7);
    w.items = { scrap: 3, silica: 1, circuit: 1 };
    expect(() => placeNear(w, 'water_condenser', 0, 40)).toThrow();
    w.items.sea_glass = 3;
    const n = w.machines.length;
    placeNear(w, 'water_condenser', 0, 40);
    expect(w.machines.length).toBe(n + 1);
    expect(w.items.sea_glass ?? 0).toBe(0);
  });
});
