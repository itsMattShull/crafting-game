import { seedCount } from '../src/sim/seeds';
import { describe, expect, it } from 'vitest';
import {
  HIVE_RADIUS,
  HIVE_HONEY_CAP,
  HIVE_SEED_CAP,
  HIVE_SEED_SECONDS,
  HIVE_SLOTS,
  MEADOW_SECONDS,
  POLLEN_BOOST,
  busyHives,
  groundRadius,
  pollenAt,
  producerSlots,
  stepProduction,
} from '../src/sim/production';
import { CROP_STAGE_SECONDS } from '../src/sim/machines';
import { applyCommand, createWorld, stepWorld, SIM_DT } from '../src/sim/world';

function world() {
  const w = createWorld(1337);
  w.free = true;
  return w;
}
const place = (w: ReturnType<typeof world>, machine: string, x: number, z: number) =>
  applyCommand(w, { type: 'placeMachine', machine, aimX: x, aimZ: z, rot: 0 });
const hiveOf = (w: ReturnType<typeof world>) => w.machines.find((m) => m.type === 'pollinator_hive')!;
const run = (w: ReturnType<typeof world>, s: number) => {
  for (let i = 0; i < s; i++) stepProduction(w.machines, w.containers, 1, 1, w.seed);
};

describe('Pollinator Hive', () => {
  it('needs a Flower Bloomer in reach before its bees work', () => {
    const w = world();
    expect(place(w, 'pollinator_hive', -10, 20)).toBe(true);
    const h = hiveOf(w);
    run(w, HIVE_SEED_SECONDS * 2);
    expect(busyHives(w.machines)).toHaveLength(0);
    expect(seedCount(w.containers[`machine:${h.id}`] ?? {})).toBe(0);
    expect(h.meadow ?? 0).toBe(0);
    expect(place(w, 'flower_1', -2, 16)).toBe(true);
    expect(busyHives(w.machines)).toEqual([h]);
  });

  it('spreads wildflowers and fills with Seeds up to its slots', () => {
    const w = world();
    place(w, 'pollinator_hive', -10, 20);
    place(w, 'flower_1', -2, 16);
    const h = hiveOf(w);
    run(w, HIVE_SEED_SECONDS);
    expect(seedCount(w.containers[`machine:${h.id}`])).toBe(1);
    expect(h.meadow).toBeCloseTo(HIVE_SEED_SECONDS);
    run(w, HIVE_SEED_SECONDS * (HIVE_SLOTS + 3));
    // seeds and honey each fill their own share of the slots
    expect(seedCount(w.containers[`machine:${h.id}`])).toBe(HIVE_SEED_CAP);
    expect(w.containers[`machine:${h.id}`].honey).toBe(HIVE_HONEY_CAP);
    expect(h.meadow).toBe(MEADOW_SECONDS);
    expect(producerSlots(h)).toBe(HIVE_SLOTS);
    expect(groundRadius(h.type)).toBe(HIVE_RADIUS);
  });

  it('ignores a Bloomer outside its radius', () => {
    const w = world();
    place(w, 'pollinator_hive', -10, 20);
    place(w, 'flower_1', -10 + HIVE_RADIUS + 4, 20);
    expect(busyHives(w.machines)).toHaveLength(0);
  });

  it('makes Grow Cells in its radius grow faster', () => {
    const w = world();
    place(w, 'pollinator_hive', -10, 20);
    place(w, 'flower_1', -2, 16);
    place(w, 'grow_cell', -14, 26);
    const cell = w.machines.find((m) => m.type === 'grow_cell')!;
    cell.crop = { kind: 'berry', growth: 0 };
    run(w, 40);
    expect(cell.crop.growth).toBeCloseTo(40 * POLLEN_BOOST);
    expect(cell.crop.growth).toBeLessThan(CROP_STAGE_SECONDS * 3);
    expect(pollenAt(busyHives(w.machines), cell.x, cell.z)).toBe(POLLEN_BOOST);
    expect(pollenAt(busyHives(w.machines), 200, 200)).toBe(1);
  });

  it('makes Nursery trees in its radius grow faster', () => {
    const w = world();
    place(w, 'solar_panel', 4, 14);
    place(w, 'solar_panel', 8, 14);
    place(w, 'sapling_nursery', -10, 20);
    place(w, 'pollinator_hive', -2, 24);
    place(w, 'flower_1', -2, 16);
    for (let i = 0; i < 60 / SIM_DT; i++) stepWorld(w, false);
    const t = w.trees![0];
    const before = t.age;
    for (let i = 0; i < 10 / SIM_DT; i++) stepWorld(w, false);
    const near = Math.hypot(t.x + 2, t.z - 24) < HIVE_RADIUS;
    expect(t.age - before).toBeCloseTo(near ? 10 * POLLEN_BOOST : 10, 3);
  });
});
