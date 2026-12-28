import { describe, expect, it } from 'vitest';
import { cacheSites } from '../src/sim/caches';
import { RECIPE_BY_KEY, inBuildMenu, lockReason, machineCost, recipeUnlock } from '../src/sim/recipes';
import { SEED_ITEMS, mixSeeds, rollSeed, seedCount } from '../src/sim/seeds';
import { createWorld } from '../src/sim/world';
import { setActiveZone } from '../src/sim/zone';

const farm = () => RECIPE_BY_KEY.get('machine:farm_plot')!;

describe('seeds for each crop', () => {
  it('rolls better food less often', () => {
    const n: Record<string, number> = {};
    for (let i = 0; i < 1000; i++) n[rollSeed(i / 1000)] = (n[rollSeed(i / 1000)] ?? 0) + 1;
    expect(n).toEqual({ seed: 650, potato_seed: 250, gourd_seed: 100 });
  });

  it('keeps the number of seeds in a cache and every other item', () => {
    const loot = mixSeeds({ seed: 3, scrap: 2 }, 5, 1337);
    expect(seedCount(loot)).toBe(3);
    expect(loot.scrap).toBe(2);
  });

  it('puts all three kinds in Dust Basin caches, berry most, and starts the player on Berry Seeds', () => {
    createWorld(1337);
    const sites = cacheSites(1337);
    const n = SEED_ITEMS.map((id) => sites.reduce((s, c) => s + (c.loot[id] ?? 0), 0));
    expect(n[0]).toBeGreaterThan(n[1]);
    expect(n[1]).toBeGreaterThan(n[2]);
    expect(n[2]).toBeGreaterThan(0);
    expect(sites[0].loot.seed).toBe(2);
  });
});

describe('Farm Plot unlock', () => {
  it('takes 4 Fertilizer to build and no Dust Basin materials', () => {
    const cost = machineCost('farm_plot');
    expect(cost.fertilizer).toBe(4);
    expect(cost.sea_glass).toBeUndefined();
    expect(cost.cobalt).toBeUndefined();
  });

  it('unlocks at 2 MVi in the Frost Spine, whatever the basin unlocked before', () => {
    const kept = ['machine:farm_plot'];
    const none = new Set<string>();
    setActiveZone('basin');
    expect(inBuildMenu(farm(), kept)).toBe(false);
    setActiveZone('frost');
    expect(recipeUnlock(farm())).toBe(2_000_000);
    expect(lockReason(farm(), 1_999_000, none, false, kept)).toBe('Unlocks at 2 MVi');
    expect(lockReason(farm(), 2_000_000, none, false, kept)).toBeNull();
    setActiveZone('drowned');
    expect(lockReason(farm(), 0, none)).toBeNull();
    setActiveZone('basin');
  });
});
