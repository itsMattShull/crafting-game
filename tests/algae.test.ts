import { describe, expect, it } from 'vitest';
import {
  ALGAE_RADIUS,
  ALGAE_SECONDS,
  ALGAE_SLOTS,
  CRUST_SECONDS,
  crustOf,
  groundRadius,
  producerSlots,
  stepProduction,
} from '../src/sim/production';
import { applyCommand, createWorld } from '../src/sim/world';

function world() {
  const w = createWorld(1337);
  w.free = true;
  return w;
}

describe('Algae Tower', () => {
  it('spreads its crust while working, holds it when unpowered, and stops at full', () => {
    const w = world();
    expect(
      applyCommand(w, { type: 'placeMachine', machine: 'algae_tower', aimX: -10, aimZ: 20, rot: 0 }),
    ).toBe(true);
    const t = w.machines.find((m) => m.type === 'algae_tower')!;
    expect(groundRadius(t.type)).toBe(ALGAE_RADIUS);
    t.working = true;
    for (let i = 0; i < 60; i++) stepProduction(w.machines, w.containers, 1, 1, w.seed);
    expect(crustOf(t)).toBeCloseTo(60 / CRUST_SECONDS);
    t.working = false;
    for (let i = 0; i < 60; i++) stepProduction(w.machines, w.containers, 1, 1, w.seed);
    expect(crustOf(t)).toBeCloseTo(60 / CRUST_SECONDS);
    t.working = true;
    for (let i = 0; i < CRUST_SECONDS * 2; i++) stepProduction(w.machines, w.containers, 1, 1, w.seed);
    expect(crustOf(t)).toBe(1);
    expect(t.crust).toBe(CRUST_SECONDS);
  });

  it('grows Algae up to its slots', () => {
    const w = world();
    applyCommand(w, { type: 'placeMachine', machine: 'algae_tower', aimX: -10, aimZ: 20, rot: 0 });
    const t = w.machines.find((m) => m.type === 'algae_tower')!;
    t.working = true;
    expect(producerSlots(t)).toBe(ALGAE_SLOTS);
    for (let i = 0; i < ALGAE_SECONDS; i++) stepProduction(w.machines, w.containers, 1, 1, w.seed);
    expect(w.containers[`machine:${t.id}`].algae).toBe(1);
    for (let i = 0; i < ALGAE_SECONDS * (ALGAE_SLOTS + 3); i++)
      stepProduction(w.machines, w.containers, 1, 1, w.seed);
    expect(w.containers[`machine:${t.id}`].algae).toBe(ALGAE_SLOTS);
  });
});
