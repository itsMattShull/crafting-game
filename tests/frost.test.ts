import { describe, expect, it } from 'vitest';
import {
  COLD_CLEAR,
  STORM_IN,
  STORM_OUT,
  SURGE_EVERY,
  SURGE_SECONDS,
  coldRate,
  surgeAt,
  zoneStorm,
  zoneSurge,
} from '../src/sim/cold';
import { REGROW_SECONDS } from '../src/sim/frost';
import { cacheSites } from '../src/sim/caches';
import { RECIPE_BY_KEY, inBuildMenu, lockReason } from '../src/sim/recipes';
import { buildPosts } from '../src/render/grapple';
import { heightAt } from '../src/sim/terrain';
import { findResource, resourceNodes } from '../src/sim/resources';
import { applyCommand, createWorld, stepWorld, type WorldState } from '../src/sim/world';

const SEED = 1337;
const frostWorld = () => {
  const w = createWorld(SEED);
  applyCommand(w, { type: 'travel', zone: 'frost' });
  return w;
};
const place = (w: WorldState, machine: string, x: number, z: number) =>
  applyCommand(w, { type: 'placeMachine', machine, aimX: x, aimZ: z, rot: 0 });

describe('Frost Spine cold', () => {
  it('fills outside in 3 minutes, indoors in 6, faster at night or in a surge, and clears by heat', () => {
    const at = { indoors: false, warm: false, night: false, surge: false };
    expect(100 / coldRate(at)).toBeCloseTo(180);
    expect(100 / coldRate({ ...at, indoors: true })).toBeCloseTo(360);
    expect(coldRate({ ...at, night: true })).toBeCloseTo(coldRate(at) * 1.5);
    // night and surge do not stack
    expect(coldRate({ ...at, night: true, surge: true })).toBeCloseTo(coldRate(at) * 4);
    // a surge fills the meter in 45 s outside, 90 s in an unheated building
    expect(100 / coldRate({ ...at, surge: true })).toBeCloseTo(45);
    expect(100 / coldRate({ ...at, indoors: true, surge: true })).toBeCloseTo(90);
    expect(coldRate({ ...at, warm: true })).toBe(-COLD_CLEAR);
  });

  it('has no surge for the first 29 minutes and warns a minute ahead', () => {
    expect(surgeAt(5).phase).toBe('calm');
    expect(surgeAt(SURGE_EVERY - 30).phase).toBe('warning');
    expect(surgeAt(SURGE_EVERY + 10).phase).toBe('surge');
    expect(surgeAt(SURGE_EVERY + 100).phase).toBe('calm');
  });

  it('stops surging once the zone is fully restored', () => {
    const full = 25_000_000;
    for (const t of [SURGE_EVERY - 30, SURGE_EVERY + 10]) {
      expect(zoneSurge(t, full - 1, full)).toEqual(surgeAt(t));
      expect(zoneSurge(t, full, full).phase).toBe('calm');
    }
  });

  it('closes a snow storm in at the end of the warning and blows it out after the surge', () => {
    const full = 25_000_000;
    const at = (t: number) => zoneStorm(t, 0, full);
    expect(at(5)).toBe(0);
    expect(at(SURGE_EVERY - STORM_IN - 1)).toBe(0);
    expect(at(SURGE_EVERY - STORM_IN / 2)).toBeCloseTo(0.5);
    expect(at(SURGE_EVERY + 10)).toBe(1);
    expect(at(SURGE_EVERY + SURGE_SECONDS + STORM_OUT / 2)).toBeCloseTo(0.5);
    expect(at(SURGE_EVERY + SURGE_SECONDS + STORM_OUT + 1)).toBe(0);
    expect(zoneStorm(SURGE_EVERY + 10, full, full)).toBe(0);
  });

  it('gives exactly one stove from the heater crate, which builds it', () => {
    const w = frostWorld();
    w.free = false;
    w.items = {};
    const crate = cacheSites(SEED)[0];
    expect(applyCommand(w, { type: 'openCache', id: crate.id })).toBe(true);
    expect(applyCommand(w, { type: 'takeAll', container: `cache:${crate.id}` })).toBe(true);
    expect(w.items.breather ?? 0).toBe(w.player.gear.includes('breather') ? 0 : 1);
    expect(place(w, 'ember_stove', -12, -6)).toBe(true);
    for (const k of ['scrap', 'clay', 'alloy', 'emberstone']) expect(w.items[k] ?? 0).toBe(0);
  });

  it('has the stove basics lying within 30 m of the crate', () => {
    createWorld(SEED);
    frostWorld();
    const crate = cacheSites(SEED)[0];
    const count: Record<string, number> = {};
    for (let cx = -1; cx <= 0; cx++)
      for (let cz = -1; cz <= 0; cz++)
        for (const n of resourceNodes(cx, cz, SEED)) {
          if (Math.hypot(n.x - crate.x, n.z - crate.z) > 30) continue;
          count[n.item] = (count[n.item] ?? 0) + 1;
          expect(findResource(n.key, SEED)).toEqual(n);
        }
    expect(count.emberstone).toBeGreaterThanOrEqual(12);
    expect(count.scrap).toBeGreaterThanOrEqual(9);
    expect(count.clay).toBeGreaterThanOrEqual(6);
    expect(count.alloy).toBeGreaterThanOrEqual(3);
  });

  it('freezes crop and water machines until a heater reaches them', () => {
    const w = frostWorld();
    w.free = true;
    expect(place(w, 'grow_cell', -20, -8)).toBe(true);
    expect(place(w, 'solar_panel', -30, -14)).toBe(true);
    stepWorld(w);
    expect(w.machines[0].frozen).toBe(true);
    expect(w.machines[0].working).toBe(false);
    expect(place(w, 'ember_stove', -17, -8)).toBe(true);
    stepWorld(w);
    expect(w.machines[0].frozen).toBeUndefined();
    expect(w.machines[0].working).toBe(true);
  });

  it('brings the landing finds back', () => {
    const w = frostWorld();
    w.gathered.push('h0_0_1', 'r0_0_1');
    w.coldClock = REGROW_SECONDS - 0.001;
    stepWorld(w);
    expect(w.gathered).toEqual(['r0_0_1']);
  });

  it('offers the Frost machines in the Drowned City, where the Melt Tower stands idle', () => {
    const w = frostWorld();
    applyCommand(w, { type: 'travel', zone: 'drowned' });
    const types = [
      'ember_stove',
      'radiant_heater',
      'thermal_tower',
      'thaw_engine',
      'core_drill',
      'melt_tower',
    ];
    for (const t of types) expect(inBuildMenu(RECIPE_BY_KEY.get(`machine:${t}`)!)).toBe(true);
    w.machines.push(
      { id: 900, type: 'solar_panel', x: 0, y: 0, z: 0, rot: 0, working: true },
      { id: 901, type: 'melt_tower', x: 5, y: 0, z: 0, rot: 0, working: true },
    );
    stepWorld(w);
    expect(w.machines.find((m) => m.id === 901)!.working).toBe(false);
    expect(w.factors!.water).toBe(0);
  });

  it('keeps Frost heaters out of the basin menu and gates the Grapple on its log', () => {
    const stove = RECIPE_BY_KEY.get('machine:ember_stove')!;
    createWorld(SEED);
    expect(lockReason(stove, 0, new Set())).toBe('Not until the Frost Spine');
    const w = frostWorld();
    expect(lockReason(stove, 0, new Set())).toBeNull();
    w.free = false;
    w.items = { alloy: 2, circuit: 1, cell: 1, frost_lichen: 2 };
    expect(applyCommand(w, { type: 'craftTool', tool: 'grapple' })).toBe(false);
    (w.logs ??= []).push('frost_works' as never);
    expect(applyCommand(w, { type: 'craftTool', tool: 'grapple' })).toBe(true);
  });

  it('shows every Grapple ring from the foot of its cliff', () => {
    frostWorld(); // makes Frost Spine the active terrain
    for (const post of buildPosts(1337)) {
      const out = post.foot.clone().sub(post.base).setY(0).normalize();
      const eye = post.base.clone().addScaledVector(out, 10);
      eye.y = heightAt(eye.x, eye.z, 1337) + 1.6;
      expect(post.ring.y - eye.y, post.id).toBeGreaterThan(5);
      // out past the lip with nothing but air under it, or the rounded ice hides it
      expect(post.ring.y - heightAt(post.ring.x, post.ring.z, 1337), post.id).toBeGreaterThan(5);
      for (let t = 0.05; t < 0.95; t += 0.02) {
        const p = eye.clone().lerp(post.ring, t);
        expect(p.y, `${post.id} at ${t.toFixed(2)}`).toBeGreaterThan(heightAt(p.x, p.z, 1337));
      }
    }
  });
});
