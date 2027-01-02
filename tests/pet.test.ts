import { describe, expect, it } from 'vitest';
import { findMachinePlacement } from '../src/sim/machines';
import {
  NEST_SLOTS,
  PET_SEARCH_SECONDS,
  nestOf,
  petName,
  stepPet,
  type PetEvent,
  type PetInput,
} from '../src/sim/pet';
import { findPath, navArea, setPetObstacles } from '../src/sim/petnav';
import { producerSlots, groundRadius } from '../src/sim/production';
import { RECIPE_BY_KEY } from '../src/sim/recipes';
import { energyCost } from '../src/sim/energy';
import { applyCommand, createWorld, type WorldState } from '../src/sim/world';

function world() {
  const w = createWorld(1337);
  w.free = true;
  return w;
}
const place = (w: WorldState, machine: string, x: number, z: number, rot = 0) =>
  applyCommand(w, { type: 'placeMachine', machine, aimX: x, aimZ: z, rot });
const build = (w: WorldState, piece: 'room' | 'door', x: number, z: number) =>
  applyCommand(w, { type: 'place', piece, aimX: x, aimZ: z, variant: 0, rot: 0 });

/** Step Glimmer for `s` seconds with the player at (x, z). */
function run(w: WorldState, s: number, player: [number, number], time = 12, until?: () => boolean) {
  const input: PetInput = { player: { x: player[0], y: 0, z: player[1] }, time };
  const events: PetEvent[] = [];
  for (let i = 0; i < s * 20; i++) {
    events.push(...stepPet(w, input, 0.05));
    if (until?.()) break;
  }
  return events;
}
const nestBox = (w: WorldState) => w.containers[`machine:${nestOf(w)!.id}`] ?? {};
const count = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

describe('Glimmer Nest', () => {
  it('is the level 3 Animal Habitat: 750 kVi in the Frost Spine, no power, 8 slots, a 25 m search ring', () => {
    expect(RECIPE_BY_KEY.get('machine:animal_habitat_3')!.unlock).toBe(375_000);
    expect(energyCost('animal_habitat_3')).toBe(0);
    expect(producerSlots({ type: 'animal_habitat_3' })).toBe(NEST_SLOTS);
    expect(groundRadius('animal_habitat_3')).toBe(25);
  });

  it('can be built outdoors or in a room, and only once', () => {
    const w = world();
    expect(build(w, 'room', 20, 20)).toBe(true);
    expect(findMachinePlacement(w, 'animal_habitat_3', 0, 20, 0).valid).toBe(true);
    expect(findMachinePlacement(w, 'animal_habitat_3', 20, 20, 0).valid).toBe(true);
    expect(place(w, 'animal_habitat_3', 20, 20)).toBe(true);
    const again = findMachinePlacement(w, 'animal_habitat_3', 0, 20, 0);
    expect(again.valid).toBe(false);
    expect(again.reason).toMatch(/already/);
  });

  it('wants gentle ground out of doors', () => {
    const w = world();
    expect(findMachinePlacement(w, 'animal_habitat_3', -10, 20, 0).valid).toBe(false);
  });

  it('does not turn into another level, or another level into it', () => {
    const w = world();
    place(w, 'animal_habitat_2', -10, 20);
    expect(applyCommand(w, { type: 'levelMachine', id: w.machines[0].id, delta: 1 })).toBe(false);
  });
});

describe('Glimmer', () => {
  it('moves in, goes searching and brings a find home to the nest', () => {
    const w = world();
    place(w, 'animal_habitat_3', 0, 20);
    run(w, 1, [4, 22]);
    expect(w.pet && nestOf(w)).toBeTruthy();
    expect(petName(w)).toBe('Glimmer');
    w.pet!.search = PET_SEARCH_SECONDS;
    const events = run(w, 90, [4, 22], 12, () => count(nestBox(w)) > 0);
    expect(events).toContain('sniff');
    expect(events).toContain('found');
    expect(count(nestBox(w))).toBe(1);
  });

  it('stops searching when the nest is full, and the finds can be taken out', () => {
    const w = world();
    place(w, 'animal_habitat_3', 0, 20);
    run(w, 1, [4, 22]);
    w.containers[`machine:${nestOf(w)!.id}`] = { scrap: NEST_SLOTS };
    w.pet!.search = PET_SEARCH_SECONDS;
    const events = run(w, 30, [4, 22]);
    expect(events).not.toContain('sniff');
    expect(applyCommand(w, { type: 'takeAll', container: `machine:${nestOf(w)!.id}` })).toBe(true);
    expect(w.items.scrap).toBe(NEST_SLOTS);
  });

  it('follows the player round the base, stops at 40 m and greets them coming back', () => {
    const w = world();
    place(w, 'animal_habitat_3', 0, 20);
    run(w, 1, [3, 20]);
    run(w, 6, [12, 24]);
    expect(Math.hypot(w.pet!.x - 12, w.pet!.z - 24)).toBeLessThan(3);
    for (let x = 14; x <= 70; x += 4) run(w, 1, [x, 24]);
    expect(Math.hypot(w.pet!.x, w.pet!.z - 20)).toBeLessThan(45);
    run(w, 60, [70, 24]);
    const events = run(w, 2, [16, 22]);
    expect(events).toContain('greet');
  });

  it('curls up in the nest at night and comes when whistled for', () => {
    const w = world();
    place(w, 'animal_habitat_3', 0, 20);
    run(w, 1, [6, 20]);
    run(w, 30, [14, 30], 23);
    expect(w.pet!.mode).toBe('sleep');
    expect(Math.hypot(w.pet!.x, w.pet!.z - 20)).toBeLessThan(0.4);
    expect(applyCommand(w, { type: 'petWhistle' })).toBe(true);
    run(w, 10, [14, 30], 23);
    expect(Math.hypot(w.pet!.x - 14, w.pet!.z - 30)).toBeLessThan(3);
  });

  it('is stroked, rolls over, takes a berry and a name', () => {
    const w = world();
    place(w, 'animal_habitat_3', 0, 20);
    run(w, 1, [1, 20]);
    expect(applyCommand(w, { type: 'petStroke' })).toBe(true);
    expect(w.pet!.mode).toBe('petted');
    run(w, 1, [1, 20]);
    applyCommand(w, { type: 'petStroke' });
    expect(w.pet!.mode).toBe('belly');
    expect(applyCommand(w, { type: 'petTreat' })).toBe(false);
    w.inventory.berry = 1;
    expect(applyCommand(w, { type: 'petTreat' })).toBe(true);
    expect(w.pet!.boost).toBeGreaterThan(0);
    applyCommand(w, { type: 'petName', name: '  Pip  ' });
    expect(petName(w)).toBe('Pip');
    w.pet!.carry = 'alloy';
    expect(applyCommand(w, { type: 'petStroke' })).toBe(true);
    expect(w.items.alloy).toBe(1);
  });

  it('goes round the walls and through the doorway of a room', () => {
    const w = world();
    build(w, 'room', 20, 20);
    const room = w.structures[0];
    // a door on the south wall
    expect(build(w, 'door', room.x, room.z + 3)).toBe(true);
    const inside: [number, number] = [room.x - 2, room.z - 1];
    const outside: [number, number] = [room.x, room.z - 8];
    const path = findPath(w, outside, inside);
    expect(path).not.toBeNull();
    // every leg stays out of the walls, and one goes through the doorway on the south side
    let at = outside;
    let throughDoor = false;
    for (const next of path!) {
      for (let i = 0; i <= 40; i++) {
        const x = at[0] + ((next[0] - at[0]) * i) / 40;
        const z = at[1] + ((next[1] - at[1]) * i) / 40;
        expect(navArea(w, [x, z], [x, z], 6).walkable(x, z)).toBe(true);
        if (Math.abs(x - w.doors[0].x) < 1 && Math.abs(z - w.doors[0].z) < 0.3) throughDoor = true;
      }
      at = next;
    }
    expect(throughDoor).toBe(true);
    place(w, 'animal_habitat_3', inside[0], inside[1]);
    run(w, 1, inside);
    // shut doors are no obstacle to the path: they open for it in the game, as for the player
    applyCommand(w, { type: 'petWhistle' });
    run(w, 20, outside);
    expect(Math.hypot(w.pet!.x - outside[0], w.pet!.z - outside[1])).toBeLessThan(3);
  });
});

describe('Glimmer finding no way', () => {
  it('thinks a moment before trying again, rather than searching every step', () => {
    const w = world();
    place(w, 'animal_habitat_3', 0, 20);
    run(w, 1, [4, 22]);
    // a lake-sized obstacle everywhere but right round the nest
    setPetObstacles((x, z) => Math.hypot(x, z - 20) > 1.5);
    w.pet!.awake = 0;
    applyCommand(w, { type: 'petWhistle' });
    const t0 = performance.now();
    run(w, 10, [14, 30]);
    setPetObstacles(() => false);
    expect(performance.now() - t0).toBeLessThan(600);
    expect(Math.hypot(w.pet!.x, w.pet!.z - 20)).toBeLessThan(2.5);
  });
});
