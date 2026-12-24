import { describe, expect, it } from 'vitest';
import { BASIN_CENTRE, RIM_RADIUS, heightAt, mountains } from '../src/sim/terrain';
import { LANDMARK_BY_ID } from '../src/sim/landmark-data';
import { ROUTES, cacheSites } from '../src/sim/caches';
import { resourceNodes, findResource } from '../src/sim/resources';
import { formatVi, viPerSecond, viTotal } from '../src/sim/vitality';
import { OBJECTIVES, openObjectives, reachedLandmarks } from '../src/sim/objectives';
import { applyCommand, createWorld } from '../src/sim/world';

const SEED = 1337;

describe('Dust Basin mountains', () => {
  it('leave the landing site and the landmark pads alone', () => {
    expect(mountains(0, 0, SEED)).toBe(0);
    expect(mountains(1, 14, SEED)).toBe(0);
    for (const id of ['lantern', 'pumphouse', 'bone_orchard', 'launch_platform'] as const) {
      const l = LANDMARK_BY_ID[id];
      expect(mountains(l.x, l.z, SEED)).toBeLessThan(1);
    }
  });
  it('ring the basin with high ranges', () => {
    let low = 0;
    for (let b = 0; b < 360; b += 15) {
      let peak = 0;
      for (let r = RIM_RADIUS - 300; r < RIM_RADIUS + 1000; r += 20)
        peak = Math.max(
          peak,
          mountains(
            BASIN_CENTRE.x + Math.sin((b * Math.PI) / 180) * r,
            BASIN_CENTRE.z + Math.cos((b * Math.PI) / 180) * r,
            SEED,
          ),
        );
      if (peak < 150) low++;
    }
    // only the saddle behind the Lantern is low
    expect(low).toBeLessThanOrEqual(3);
  });
  it('keep the Lantern in view from the airlock and hide the Pumphouse behind the ridge', () => {
    const eye = { x: 0, y: heightAt(0, 14, SEED) + 1.7, z: 14 };
    const blocked = (tx: number, ty: number, tz: number) => {
      for (let t = 0.02; t < 0.97; t += 0.005) {
        const x = eye.x + (tx - eye.x) * t;
        const z = eye.z + (tz - eye.z) * t;
        if (heightAt(x, z, SEED) > eye.y + (ty - eye.y) * t) return true;
      }
      return false;
    };
    const lan = LANDMARK_BY_ID.lantern;
    // the lamp room sits ~34 m above the pad
    expect(blocked(lan.x, heightAt(lan.x, lan.z, SEED) + 34, lan.z)).toBe(false);
    const ph = LANDMARK_BY_ID.pumphouse;
    expect(blocked(ph.x, heightAt(ph.x, ph.z, SEED) + 8, ph.z)).toBe(true);
  });
});

describe('scrap and route boxes', () => {
  it('has more scrap lying around, including small wreckage piles', () => {
    let scrap = 0;
    let piles = 0;
    let all = 0;
    for (let cx = -4; cx <= 4; cx++)
      for (let cz = -4; cz <= 4; cz++)
        for (const n of resourceNodes(cx, cz, SEED)) {
          all++;
          if (n.item === 'scrap') scrap++;
          if (n.key.startsWith('s')) {
            piles++;
            expect(findResource(n.key, SEED)?.key).toBe(n.key);
          }
        }
    expect(scrap / all).toBeGreaterThan(0.45);
    expect(piles).toBeGreaterThan(40);
  });
  it('puts a few boxes along each route, after every older cache id', () => {
    const sites = cacheSites(SEED);
    // the three Warden log caches (sim/lore.ts) come after the route boxes, then the Terra Scanner's buried caches
    const firstLog = Math.min(...sites.filter((s) => s.log).map((s) => s.id));
    const wardens = sites.filter((s) => s.kind === 'warden_cache' && !s.log);
    const lastWarden = Math.max(...wardens.map((s) => s.id));
    const routeBoxes = sites.filter((s) => s.id > lastWarden && s.id < firstLog);
    const stops = ROUTES.reduce((n, r) => n + r.stops.length, 0);
    expect(routeBoxes.length).toBeGreaterThanOrEqual(stops - 2);
    expect(routeBoxes.length).toBeLessThanOrEqual(stops);
  });
});

describe('Vitality Index and the to-do list', () => {
  it('formats with up to three digits and two decimals before the next unit', () => {
    expect(formatVi(0)).toBe('0.00 Vi');
    expect(formatVi(12.345)).toBe('12.35 Vi');
    expect(formatVi(999.99)).toBe('999.99 Vi');
    expect(formatVi(999.999)).toBe('1.00 kVi');
    expect(formatVi(6000)).toBe('6.00 kVi');
    expect(formatVi(123456)).toBe('123.46 kVi');
    expect(formatVi(2.5e6)).toBe('2.50 MVi');
    expect(viTotal({ air: 1, water: 2, soil: 3, life: 4 })).toBe(10);
  });
  it('reports a rate from working machines', () => {
    const w = createWorld();
    expect(viPerSecond(w.machines)).toBe(0);
  });
  it('teaches the Q build menu: Workbench, then a Solar Panel, then the first Extractor', () => {
    const w = createWorld();
    const ids = () => openObjectives(w).map((o) => o.id);
    const all = OBJECTIVES.map((o) => o.id);
    expect(all.slice(all.indexOf('breather'), all.indexOf('breather') + 4)).toEqual([
      'breather',
      'workbench',
      'solar',
      'extractor',
    ]);
    expect(OBJECTIVES.find((o) => o.id === 'workbench')!.text).toContain('Press Q');
    const put = (type: string) =>
      w.machines.push({ id: w.nextId++, type, x: 0, y: 0, z: 0, rot: 0, working: true });
    put('workbench');
    expect(ids()).not.toContain('workbench');
    expect(ids()).toContain('solar');
    put('solar_panel');
    expect(ids()).not.toContain('solar');
    put('extractor_2');
    expect(ids()).not.toContain('extractor');
  });
  it('drops steps as they are done, ending with the landmarks and the Sea Glass and Cobalt trips', () => {
    const w = createWorld();
    // later steps (Warden logs, Seed Ark) only appear once their `when` holds
    const opening = OBJECTIVES.filter((o) => !o.when);
    expect(openObjectives(w).map((o) => o.id)).toEqual(opening.map((o) => o.id));
    expect(opening.slice(-4).map((o) => o.id)).toEqual(['lantern', 'sea_glass', 'pumphouse', 'cobalt']);
    w.collected.push(1);
    w.tools.push('reclaimer');
    expect(openObjectives(w)[0].id).toBe('collect');
    const lan = LANDMARK_BY_ID.lantern;
    expect(reachedLandmarks(w, lan.x + 10, lan.z)).toEqual(['lantern']);
    expect(applyCommand(w, { type: 'visit', id: 'lantern' })).toBe(true);
    expect(applyCommand(w, { type: 'visit', id: 'lantern' })).toBe(false);
    expect(openObjectives(w).some((o) => o.id === 'lantern')).toBe(false);
  });
});
