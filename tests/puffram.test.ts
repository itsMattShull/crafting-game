import { describe, expect, it } from 'vitest';
import { energyCost } from '../src/sim/energy';
import { MACHINE_DATA, machineBox } from '../src/sim/machines';
import { stepProduction } from '../src/sim/production';
import {
  PUFF_MAX,
  PUFF_SECONDS,
  SNACK_SECONDS,
  WOOL_PER_FLEECE,
  WOOL_SECONDS,
  isShed,
  puffsOf,
  readyToShear,
  woolSecondsLeft,
} from '../src/sim/puffram';
import { RECIPE_BY_KEY } from '../src/sim/recipes';
import { applyCommand, createWorld } from '../src/sim/world';

function shed() {
  const w = createWorld(1337);
  w.free = true;
  expect(
    applyCommand(w, { type: 'placeMachine', machine: 'animal_habitat_4', aimX: 0, aimZ: 20, rot: 0 }),
  ).toBe(true);
  const m = w.machines.find(isShed)!;
  m.working = true;
  const run = (s: number) => {
    for (let i = 0; i < s; i++) stepProduction(w.machines, w.containers, 1, 1, w.seed);
  };
  return { w, m, run };
}

describe('Shearing Shed (level 4 Animal Habitat)', () => {
  it('unlocks at 4 MVi, needs power, and stands open at the front', () => {
    const r = RECIPE_BY_KEY.get('machine:animal_habitat_4')!;
    expect(r.unlock).toBe(4_000_000);
    expect(r.level).toBe(4);
    expect(energyCost('animal_habitat_4')).toBe(5);
    // its walls lie inside its footprint
    const b = machineBox({ type: 'animal_habitat_4', x: 0, z: 0, rot: 0 });
    for (const [x, z, w, d] of MACHINE_DATA.animal_habitat_4.walls!) {
      expect(Math.abs(x - b.cx) + w / 2).toBeLessThanOrEqual(b.hx + 0.01);
      expect(Math.abs(z - b.cz) + d / 2).toBeLessThanOrEqual(b.hz + 0.01);
    }
  });

  it('is not made out of a nest, nor turned back into one', () => {
    const { w, m } = shed();
    expect(applyCommand(w, { type: 'levelMachine', id: m.id, delta: -1 })).toBe(false);
    expect(m.type).toBe('animal_habitat_4');
  });

  it('has one Puffram at once and up to three', () => {
    const { m, run } = shed();
    run(1);
    expect(puffsOf(m)).toHaveLength(1);
    run(PUFF_SECONDS);
    expect(puffsOf(m)).toHaveLength(2);
    run(PUFF_SECONDS);
    expect(puffsOf(m)).toHaveLength(PUFF_MAX);
    // no two coats fill at the same moment
    expect(new Set(puffsOf(m).map((p) => Math.round(p.wool))).size).toBe(PUFF_MAX);
    run(PUFF_SECONDS * 2);
    expect(puffsOf(m)).toHaveLength(PUFF_MAX);
  });

  it('gives Wool by hand once a coat is full, and the coat grows back', () => {
    const { w, m, run } = shed();
    run(1);
    const shear = () => applyCommand(w, { type: 'shearPuff', id: m.id, index: 0 });
    expect(shear()).toBe(false);
    run(WOOL_SECONDS);
    expect(readyToShear(puffsOf(m)[0])).toBe(true);
    expect(shear()).toBe(true);
    expect(w.items.wool).toBe(WOOL_PER_FLEECE);
    expect(puffsOf(m)[0].wool).toBe(0);
    expect(shear()).toBe(false);
  });

  it('grows no wool without power, but keeps its animals', () => {
    const { m, run } = shed();
    run(1);
    const was = puffsOf(m)[0].wool;
    m.working = false;
    run(60);
    expect(puffsOf(m)).toHaveLength(1);
    expect(puffsOf(m)[0].wool).toBeCloseTo(was);
  });

  it('grows wool twice as fast on Plant Fiber, and tells the time left right', () => {
    const { w, m, run } = shed();
    run(1);
    const p = puffsOf(m)[0];
    p.wool = 0;
    const feed = () => applyCommand(w, { type: 'feedPuff', id: m.id, index: 0 });
    expect(feed()).toBe(false);
    w.items.fiber = 2;
    expect(feed()).toBe(true);
    expect(w.items.fiber).toBe(1);
    // one snack at a time
    expect(feed()).toBe(false);
    const left = woolSecondsLeft(p);
    expect(left).toBe(WOOL_SECONDS - SNACK_SECONDS);
    run(left - 1);
    expect(readyToShear(p)).toBe(false);
    run(1);
    expect(readyToShear(p)).toBe(true);
    expect(p.snack).toBeUndefined();
  });

  it('leaves what the pack cannot hold on its back', () => {
    const { w, m, run } = shed();
    run(1);
    puffsOf(m)[0].wool = WOOL_SECONDS;
    // fill the pack with Wool, then make one slot free
    for (let i = 0; i < 200 && applyCommand(w, { type: 'shearPuff', id: m.id, index: 0 }); i++)
      puffsOf(m)[0].wool = WOOL_SECONDS;
    expect(puffsOf(m)[0].wool).toBe(WOOL_SECONDS);
    w.items.wool!--;
    expect(applyCommand(w, { type: 'shearPuff', id: m.id, index: 0 })).toBe(true);
    expect(puffsOf(m)[0].wool).toBeCloseTo(WOOL_SECONDS / 2);
  });
});
