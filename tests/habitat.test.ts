import { describe, expect, it } from 'vitest';
import {
  HABITAT_RADIUS,
  HOPPER_MAX,
  HOPPER_SECONDS,
  groundRadius,
  habitatGrass,
  hoppersOf,
  stepProduction,
} from '../src/sim/production';
import { RECIPE_BY_KEY } from '../src/sim/recipes';
import { applyCommand, createWorld } from '../src/sim/world';

function world() {
  const w = createWorld(1337);
  w.free = true;
  return w;
}
const place = (w: ReturnType<typeof world>, machine: string, x: number, z: number) =>
  applyCommand(w, { type: 'placeMachine', machine, aimX: x, aimZ: z, rot: 0 });
const habOf = (w: ReturnType<typeof world>) => w.machines.find((m) => m.type === 'animal_habitat')!;
const run = (w: ReturnType<typeof world>, s: number) => {
  for (let i = 0; i < s; i++) stepProduction(w.machines, w.containers, 1, 1, w.seed);
};

describe('Animal Habitat', () => {
  it('unlocks at 4 MVi and shows its 25 m range', () => {
    expect(RECIPE_BY_KEY.get('machine:animal_habitat')!.unlock).toBe(4_000_000);
    expect(groundRadius('animal_habitat')).toBe(HABITAT_RADIUS);
  });

  it('needs a Grass Spreader in reach before any hopper comes out', () => {
    const w = world();
    expect(place(w, 'animal_habitat', -10, 20)).toBe(true);
    const h = habOf(w);
    run(w, HOPPER_SECONDS * 2);
    expect(hoppersOf(h)).toBe(0);
    expect(place(w, 'grass_1', -2, 16)).toBe(true);
    expect(habitatGrass(w.machines, h)).toHaveLength(1);
    run(w, 1);
    expect(hoppersOf(h)).toBe(1);
  });

  it('gains a hopper every few minutes up to four, and keeps them without power', () => {
    const w = world();
    place(w, 'animal_habitat', -10, 20);
    place(w, 'grass_1', -2, 16);
    const h = habOf(w);
    run(w, HOPPER_SECONDS + 1);
    expect(hoppersOf(h)).toBe(2);
    run(w, HOPPER_SECONDS * 6);
    expect(hoppersOf(h)).toBe(HOPPER_MAX);
    h.working = false;
    run(w, HOPPER_SECONDS * 2);
    expect(hoppersOf(h)).toBe(HOPPER_MAX);
  });

  it('a Grass Spreader out of reach does not count', () => {
    const w = world();
    place(w, 'animal_habitat', -10, 20);
    const h = habOf(w);
    expect(place(w, 'grass_1', -10 + HABITAT_RADIUS + 4, 20)).toBe(true);
    expect(habitatGrass(w.machines, h)).toHaveLength(0);
  });
});
