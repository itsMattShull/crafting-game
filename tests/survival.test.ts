import { describe, expect, it } from 'vitest';
import { applyCommand, createWorld } from '../src/sim/world';
import { createPlayerState, stepVitals } from '../src/sim/survival';

const run = (p: ReturnType<typeof createPlayerState>, secs: number, indoors: boolean, terraform = 0) => {
  for (let i = 0; i < secs * 10; i++) stepVitals(p, 0.1, { indoors, terraform });
};

describe('survival', () => {
  it('drains air and builds hazard outside, refills inside', () => {
    const p = createPlayerState();
    expect(p.gear.every((g) => g === null)).toBe(true); // the Breather has to be crafted
    p.gear[0] = 'breather';
    run(p, 120, false);
    expect(p.vitals.air).toBeLessThan(85);
    expect(p.vitals.air).toBeGreaterThan(0);
    expect(p.vitals.hazard).toBeGreaterThan(20);
    const air = p.vitals.air;
    run(p, 10, true);
    expect(p.vitals.air).toBeGreaterThan(air);
    expect(p.vitals.hazard).toBeLessThan(30);
  });
  it('hurts when air runs out and eventually dies', () => {
    const p = createPlayerState();
    p.gear = p.gear.map(() => null);
    run(p, 400, false);
    expect(p.dead).toBe(true);
  });
  it('gear slows the drain and a healed world is gentler', () => {
    const a = createPlayerState();
    a.gear[0] = 'breather';
    const b = createPlayerState();
    run(b, 30, false);
    // 75 s of air without a Breather
    expect(b.vitals.air).toBeLessThan(65);
    expect(b.vitals.air).toBeGreaterThan(55);
    run(b, 30, false);
    run(a, 60, false);
    run(b, 60, false);
    expect(a.vitals.air).toBeGreaterThan(b.vitals.air);
    const c = createPlayerState();
    c.gear[0] = 'breather';
    run(c, 60, false, 1);
    expect(c.vitals.hazard).toBeLessThan(a.vitals.hazard);
  });
  it('equips, unequips and uses items through commands', () => {
    const w = createWorld();
    w.items = { water_flask: 3, filter_mk1: 1 };
    expect(applyCommand(w, { type: 'equipGear', id: 'filter_mk1' })).toBe(true);
    expect(w.player.gear).toContain('filter_mk1');
    expect(w.items.filter_mk1).toBeUndefined();
    expect(applyCommand(w, { type: 'equipGear', id: 'filter_mk1' })).toBe(false);
    applyCommand(w, { type: 'unequipGear', slot: w.player.gear.indexOf('filter_mk1') });
    expect(w.items.filter_mk1).toBe(1);
    w.player.vitals.water = 10;
    expect(applyCommand(w, { type: 'useItem', id: 'water_flask' })).toBe(true);
    expect(w.player.vitals.water).toBe(50);
    expect(w.items.water_flask).toBe(2);
    expect(applyCommand(w, { type: 'useItem', id: 'scrap' })).toBe(false);
  });
});
