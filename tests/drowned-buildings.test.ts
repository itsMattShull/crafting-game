import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cacheSites } from '../src/sim/caches';
import { DROWNED_ANCHORS } from '../src/sim/drowned-anchors';
import { DROWNED_AREAS, DROWNED_SITES } from '../src/sim/drowned-terrain';
import { DROWNED_LANDMARKS, LANDMARK_BY_ID, nearLandmark } from '../src/sim/landmark-data';
import { DROWNED_LOGS, DROWNED_VI_GATE, LOG_BY_ID, drownedExitOpen, foundIn, logsOf } from '../src/sim/lore';
import { setActiveZone } from '../src/sim/zone';

const SEED = 1337;

describe('Drowned City buildings and lore', () => {
  beforeAll(() => setActiveZone('drowned'));
  afterAll(() => setActiveZone('basin'));

  it('puts the crate first and hides one log in each of its three places', () => {
    const sites = cacheSites(SEED);
    expect(sites.map((c) => c.id)).toEqual(sites.map((_, i) => i + 1));
    expect(sites[0]!.loot.float_foam).toBe(4);
    expect(sites[0]!.x).toBe(DROWNED_AREAS.crate.x);
    expect(sites.filter((c) => c.log).map((c) => c.log)).toEqual(DROWNED_LOGS.map((l) => l.id));
    expect(logsOf('drowned')).toHaveLength(3);
    for (const l of DROWNED_LOGS) expect(LOG_BY_ID[l.id].body.length).toBeGreaterThan(0);
    for (const c of sites) expect(Number.isFinite(c.x + c.y + c.z)).toBe(true);
  });

  it('opens the way to the Glass Flats only with all three logs and the Vi', () => {
    const all = DROWNED_LOGS.map((l) => l.id);
    expect(foundIn(['frost_mast', ...all.slice(0, 2)], 'drowned')).toBe(2);
    expect(drownedExitOpen(all.slice(0, 2), DROWNED_VI_GATE)).toBe(false);
    expect(drownedExitOpen(all, DROWNED_VI_GATE - 1)).toBe(false);
    expect(drownedExitOpen(all, DROWNED_VI_GATE)).toBe(true);
  });

  it('has a model for each of the eight reserved footprints, on the same floor', () => {
    expect(DROWNED_LANDMARKS).toHaveLength(8);
    expect(DROWNED_LANDMARKS.every((l) => l.glb.startsWith('dc_'))).toBe(true);
    const floors = DROWNED_LANDMARKS.map((l) => l.level).sort((a, b) => a! - b!);
    expect(floors).toEqual(DROWNED_SITES.map((s) => s.floor).sort((a, b) => a - b));
    // the ferry hall keeps clear without fencing off the yard the player lands on
    expect(nearLandmark(48, -33, 'drowned')).toBe(true);
    expect(nearLandmark(0, 0, 'drowned')).toBe(false);
  });

  it('keeps every Grapple post above what it is fired from and inside its building', () => {
    expect(DROWNED_ANCHORS).toHaveLength(5);
    for (const a of DROWNED_ANCHORS) {
      expect(a.base.y - a.foot.y).toBeGreaterThan(3);
      expect(Math.abs(a.top.y - a.base.y)).toBeLessThan(0.1);
      const l = LANDMARK_BY_ID[a.id.startsWith('tower') ? 'twin_towers' : 'signal_tower'];
      for (const p of [a.base, a.top, a.foot]) {
        expect(p.x - l.x).toBeGreaterThan(l.foot.x0);
        expect(p.x - l.x).toBeLessThan(l.foot.x1);
      }
    }
  });

  it('keeps the lamp room above high water and the vault below it', () => {
    const top = DROWNED_ANCHORS.find((a) => a.id === 'signal_70')!;
    expect(top.base.y).toBeGreaterThan(50);
    const vault = cacheSites(SEED).filter((c) => c.loot.memory_core === 3)[0]!;
    expect(vault.y).toBeLessThan(-15);
  });
});
