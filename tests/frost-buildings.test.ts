import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { meltAt } from '../src/render/landmarks';
import { cacheSites } from '../src/sim/caches';
import { FROST_LANDMARKS, nearLandmark } from '../src/sim/landmark-data';
import { FROST_LOGS, FROST_VI_GATE, LOG_BY_ID, foundIn, frostExitOpen } from '../src/sim/lore';
import { FROST_AREAS } from '../src/sim/frost-terrain';
import { setActiveZone } from '../src/sim/zone';

const SEED = 1337;

describe('Frost Spine buildings and lore', () => {
  beforeAll(() => setActiveZone('frost'));
  afterAll(() => setActiveZone('basin'));

  it('keeps the crate first and hides one log in each of its three places', () => {
    const sites = cacheSites(SEED);
    expect(sites.map((c) => c.id)).toEqual(sites.map((_, i) => i + 1));
    expect(sites[0]!.loot.emberstone).toBe(2);
    const logs = sites.filter((c) => c.log);
    expect(logs.map((c) => c.log)).toEqual(FROST_LOGS.map((l) => l.id));
    for (const c of sites) expect(Number.isFinite(c.x + c.y + c.z)).toBe(true);
    for (const c of logs) expect(LOG_BY_ID[c.log!].body.length).toBeGreaterThan(0);
  });

  it('opens the way downriver only with all three logs and the Vi', () => {
    const all = FROST_LOGS.map((l) => l.id);
    expect(foundIn(['pumphouse', ...all.slice(0, 2)], 'frost')).toBe(2);
    expect(frostExitOpen(all.slice(0, 2), FROST_VI_GATE)).toBe(false);
    expect(frostExitOpen(all, FROST_VI_GATE - 1)).toBe(false);
    expect(frostExitOpen(all, FROST_VI_GATE)).toBe(true);
  });

  it('keeps the buildings clear but leaves the base ground by the landing open', () => {
    expect(nearLandmark(0, 0, 'frost')).toBe(true);
    expect(nearLandmark(19, -15, 'frost')).toBe(true);
    const g = FROST_AREAS.buildGround;
    expect(nearLandmark(g.x, g.z, 'frost')).toBe(false);
    expect(FROST_LANDMARKS.every((l) => l.glb !== '')).toBe(true);
  });

  it('thaws the coast before the summit', () => {
    expect(meltAt(2, 0)).toBe(0);
    expect(meltAt(2, 0.5)).toBeGreaterThan(0.95);
    expect(meltAt(110, 0.5)).toBe(0);
    expect(meltAt(110, 1)).toBeGreaterThan(0.5);
  });
});
