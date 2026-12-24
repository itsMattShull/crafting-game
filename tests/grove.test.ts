import { describe, expect, it } from 'vitest';
import {
  NURSERY_CLEAR,
  NURSERY_RADIUS,
  NURSERY_TREES,
  PLANT_SECONDS,
  POD_MAX,
  POD_SECONDS,
  TREE_GROW_SECONDS,
  TREE_SPACING,
  groveOf,
  isGrown,
  nurseryStatus,
  stepGroves,
} from '../src/sim/grove';
import { machineBox } from '../src/sim/machines';
import { groundRadius } from '../src/sim/production';
import { applyCommand, createWorld } from '../src/sim/world';

/** A world with a powered Sapling Nursery out on open ground. */
function setup() {
  const w = createWorld(1337);
  w.free = true;
  expect(applyCommand(w, { type: 'placeMachine', machine: 'solar_panel', aimX: -6, aimZ: 16, rot: 0 })).toBe(
    true,
  );
  expect(
    applyCommand(w, { type: 'placeMachine', machine: 'sapling_nursery', aimX: -10, aimZ: 20, rot: 0 }),
  ).toBe(true);
  const m = w.machines.find((x) => x.type === 'sapling_nursery')!;
  return { w, m };
}
/** Run the grove sim for `seconds` in one-second steps (machines stay powered). */
function run(w: ReturnType<typeof createWorld>, seconds: number) {
  for (let i = 0; i < seconds; i++) stepGroves(w, 1);
}

describe('Sapling Nursery groves', () => {
  it('plants a sapling every PLANT_SECONDS, up to NURSERY_TREES', () => {
    const { w, m } = setup();
    run(w, PLANT_SECONDS - 1);
    expect(groveOf(w, m.id)).toHaveLength(0);
    run(w, 1);
    expect(groveOf(w, m.id)).toHaveLength(1);
    run(w, PLANT_SECONDS * (NURSERY_TREES + 6));
    expect(groveOf(w, m.id).length).toBeGreaterThan(NURSERY_TREES / 2);
    expect(groveOf(w, m.id).length).toBeLessThanOrEqual(NURSERY_TREES);
  });

  it('keeps trees in its radius, clear of itself and spaced apart', () => {
    const { w, m } = setup();
    run(w, PLANT_SECONDS * (NURSERY_TREES + 4));
    const trees = groveOf(w, m.id);
    const b = machineBox(m);
    for (const t of trees) {
      expect(Math.hypot(t.x - m.x, t.z - m.z)).toBeLessThanOrEqual(NURSERY_RADIUS + 1e-6);
      expect(
        Math.abs(t.x - b.cx) >= b.hx + NURSERY_CLEAR || Math.abs(t.z - b.cz) >= b.hz + NURSERY_CLEAR,
      ).toBe(true);
      for (const o of trees)
        if (o !== t) expect(Math.hypot(t.x - o.x, t.z - o.z)).toBeGreaterThanOrEqual(TREE_SPACING);
    }
    expect(groundRadius(m.type)).toBe(NURSERY_RADIUS);
  });

  it('grows trees only while it has power', () => {
    const { w, m } = setup();
    run(w, PLANT_SECONDS);
    const t = groveOf(w, m.id)[0];
    m.working = false;
    run(w, 100);
    expect(t.age).toBe(0);
    m.working = true;
    run(w, TREE_GROW_SECONDS);
    expect(isGrown(t)).toBe(true);
  });

  it('takes its saplings when taken apart but leaves grown trees', () => {
    const { w, m } = setup();
    run(w, PLANT_SECONDS);
    run(w, TREE_GROW_SECONDS);
    run(w, PLANT_SECONDS * 2);
    const grown = groveOf(w, m.id).filter(isGrown).length;
    expect(grown).toBeGreaterThan(0);
    expect(groveOf(w, m.id).length).toBeGreaterThan(grown);
    expect(applyCommand(w, { type: 'removeMachine', id: m.id })).toBe(true);
    expect(w.trees!.length).toBe(grown);
    expect(w.trees!.every(isGrown)).toBe(true);
  });

  it('clears a tree when a building is placed on it', () => {
    const { w, m } = setup();
    run(w, PLANT_SECONDS);
    run(w, TREE_GROW_SECONDS);
    const t = groveOf(w, m.id)[0];
    expect(applyCommand(w, { type: 'place', piece: 'room', aimX: t.x, aimZ: t.z, variant: 0, rot: 0 })).toBe(
      true,
    );
    expect(w.trees!.includes(t)).toBe(false);
  });

  it('drops a seed pod under grown trees now and then, a few at most', () => {
    const { w, m } = setup();
    run(w, PLANT_SECONDS + TREE_GROW_SECONDS);
    const before = w.drops.length;
    run(w, POD_SECONDS);
    expect(w.drops.length).toBe(before + 1);
    expect(w.drops.at(-1)!.item).toBe('seed');
    run(w, POD_SECONDS * (POD_MAX + 3));
    expect(w.drops.filter((d) => d.item === 'seed').length).toBe(POD_MAX);
    expect(m.pod).toBeLessThan(POD_SECONDS);
  });

  it('plants the same grove every run', () => {
    const a = setup();
    const b = setup();
    run(a.w, PLANT_SECONDS * 5);
    run(b.w, PLANT_SECONDS * 5);
    expect(a.w.trees!.map((t) => [t.x, t.z, t.kind])).toEqual(b.w.trees!.map((t) => [t.x, t.z, t.kind]));
  });
});

describe('Nursery status line', () => {
  it('counts trees, the next sapling, and says when there is no room', () => {
    const { w, m } = setup();
    expect(nurseryStatus(w, m)).toBe(`0 of ${NURSERY_TREES} trees · next sapling in ${PLANT_SECONDS}s`);
    run(w, PLANT_SECONDS);
    expect(nurseryStatus(w, m)).toMatch(/^1 of 12 trees/);
    m.working = false;
    expect(nurseryStatus(w, m)).toBe('1 of 12 trees · growth paused');
    m.working = true;
    m.stuck = true;
    expect(nurseryStatus(w, m)).toMatch(/no room left/);
  });
});
