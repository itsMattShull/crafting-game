import { describe, expect, it } from 'vitest';
import { CRAFT_RECIPES, craftLevel } from '../src/sim/items';
import { RECIPE_BY_KEY, lockReason, recipeUnlock } from '../src/sim/recipes';
import { applyCommand, createWorld, refreshBlueprints, type WorldState } from '../src/sim/world';
import { setActiveZone, type ZoneId } from '../src/sim/zone';

const recipe = (k: string) => RECIPE_BY_KEY.get(`machine:${k}`)!;
const vi = (n: number) => ({ air: n, water: 0, soil: 0, life: 0 });
const fly = (w: WorldState, zone: ZoneId) => applyCommand(w, { type: 'travel', zone });
/** Why `key` is locked for a player standing in the zone the world is in, with `at` Vi there. */
const why = (w: WorldState, key: string, at = 0) =>
  lockReason(recipe(key), at, new Set(['grass']), false, w.blueprints);

describe('Vi levels in later zones', () => {
  it('asks twice the Vi after the Dust Basin', () => {
    setActiveZone('basin');
    expect(recipeUnlock(recipe('cloud_seeder'))).toBe(1_200_000);
    for (const zone of ['frost', 'drowned'] as const) {
      setActiveZone(zone);
      expect(recipeUnlock(recipe('cloud_seeder'))).toBe(2_400_000);
      expect(craftLevel(CRAFT_RECIPES.find((r) => r.id === 'pack_mk3')!)).toBe(2_400_000);
    }
    setActiveZone('basin');
  });

  it('opens the Glimmer Nest, the Frost Spine’s first habitat, at 750 kVi there', () => {
    const w = createWorld(1337);
    fly(w, 'frost');
    expect(why(w, 'animal_habitat_3', 749_000)).toBe('Unlocks at 750 kVi');
    expect(why(w, 'animal_habitat_3', 750_000)).toBeNull();
    setActiveZone('basin');
  });

  it('carries the basin blueprints on, but not the Weather Engine', () => {
    const w = createWorld(1337);
    w.factors = vi(20_000_000);
    fly(w, 'frost');
    expect(why(w, 'cloud_seeder')).toBeNull();
    expect(why(w, 'weather_engine', 19_999_000)).toBe('Unlocks at 20 MVi');
    expect(why(w, 'weather_engine', 20_000_000)).toBeNull();
    // earned in the Frost Spine, it does carry on
    w.factors = vi(20_000_000);
    fly(w, 'drowned');
    expect(why(w, 'weather_engine')).toBeNull();
    setActiveZone('basin');
  });

  it('locks again what an older save had open below the new level', () => {
    const w = createWorld(1337);
    w.factors = vi(5_000_000);
    fly(w, 'frost');
    w.factors = vi(5_000_000); // enough for Glimmer at the old 2.5 MVi, and for Puffram at the old 4 MVi
    fly(w, 'drowned');
    w.blueprints!.push('machine:animal_habitat_4', 'machine:weather_engine'); // as the older save had them
    refreshBlueprints(w);
    expect(w.blueprints).toContain('machine:animal_habitat_3');
    expect(w.blueprints).not.toContain('machine:animal_habitat_4');
    expect(w.blueprints).not.toContain('machine:weather_engine');
    // the Frost Spine ran on while the player was away and got there
    w.away!.frost!.factors = vi(8_000_000);
    refreshBlueprints(w);
    expect(w.blueprints).toContain('machine:animal_habitat_4');
    setActiveZone('basin');
  });
});
