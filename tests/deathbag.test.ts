import { describe, expect, it } from 'vitest';
import { applyCommand, containerAccepts, containerSlots, createWorld } from '../src/sim/world';
import { RESPAWN_VITALS } from '../src/sim/survival';
import { slotsUsed } from '../src/sim/inventory';

function dyingWorld() {
  const w = createWorld(7);
  w.items = { scrap: 3, silica: 2 };
  w.inventory.berry = 2;
  w.tools.push('reclaimer');
  w.player.gear[0] = 'breather';
  w.keys = ['warden_key'];
  w.logs = ['pumphouse'];
  w.player.vitals.health = 0;
  w.player.dead = true;
  return w;
}

describe('dropped bag on death', () => {
  it('moves the whole pack into a bag where the player fell, keeping gear, tools, keys and logs', () => {
    const w = dyingWorld();
    expect(applyCommand(w, { type: 'die', x: 10, y: 2, z: -5 })).toBe(true);
    expect(w.bags).toHaveLength(1);
    const bag = w.bags![0];
    expect([bag.x, bag.y, bag.z]).toEqual([10, 2, -5]);
    expect(w.containers[`bag:${bag.id}`]).toEqual({ scrap: 3, silica: 2, berry: 2 });
    expect(slotsUsed(w.items, w.inventory)).toBe(0);
    expect(w.tools).toContain('reclaimer');
    expect(w.player.gear[0]).toBe('breather');
    expect(w.keys).toEqual(['warden_key']);
    expect(w.logs).toEqual(['pumphouse']);
    expect(w.player.dead).toBe(false);
    expect(w.player.vitals).toEqual(RESPAWN_VITALS);
  });

  it('drops no bag when the pack was empty', () => {
    const w = createWorld(7);
    applyCommand(w, { type: 'die', x: 0, y: 0, z: 0 });
    expect(w.bags ?? []).toHaveLength(0);
  });

  it('only empties: nothing can be put back, and it goes away once empty', () => {
    const w = dyingWorld();
    applyCommand(w, { type: 'die', x: 0, y: 0, z: 0 });
    const key = `bag:${w.bags![0].id}`;
    expect(containerSlots(w, key)).toBe(7);
    expect(containerAccepts(w, key, 'scrap')).toBe(false);
    expect(applyCommand(w, { type: 'transfer', container: key, id: 'scrap', dir: 'take' })).toBe(true);
    expect(w.items.scrap).toBe(1);
    expect(containerSlots(w, key)).toBe(6);
    expect(applyCommand(w, { type: 'transfer', container: key, id: 'scrap', dir: 'put' })).toBe(false);
    expect(applyCommand(w, { type: 'takeBag', id: w.bags![0].id })).toBe(true);
    expect(w.items).toEqual({ scrap: 3, silica: 2 });
    expect(w.inventory.berry).toBe(2);
    expect(w.bags).toHaveLength(0);
    expect(w.containers[key]).toBeUndefined();
    expect(containerSlots(w, key)).toBe(0);
  });

  it('take all stops when the pack is full and leaves the rest in the bag', () => {
    const w = createWorld(7);
    w.items = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`x${i}`, 1]));
    w.items.scrap = 20; // 32 slots: more than the 24-slot pack holds
    const all = slotsUsed(w.items);
    applyCommand(w, { type: 'die', x: 0, y: 0, z: 0 });
    const id = w.bags![0].id;
    w.items = { silica: 1 };
    applyCommand(w, { type: 'takeBag', id });
    const left = slotsUsed(w.containers[`bag:${id}`] ?? {});
    expect(left).toBeGreaterThan(0);
    expect(slotsUsed(w.items) + left).toBe(all + 1);
    expect(w.bags).toHaveLength(1);
  });

  it('keeps one bag per death and survives a save round trip', () => {
    const w = dyingWorld();
    applyCommand(w, { type: 'die', x: 1, y: 0, z: 1 });
    w.items = { clay: 1 };
    applyCommand(w, { type: 'die', x: 2, y: 0, z: 2 });
    expect(w.bags).toHaveLength(2);
    const back = JSON.parse(JSON.stringify(w));
    expect(back.bags).toEqual(w.bags);
    expect(back.containers[`bag:${w.bags![1].id}`]).toEqual({ clay: 1 });
  });
});

describe('bag to-do step', () => {
  it('leads to the newest bag and drops off once every bag is emptied', async () => {
    const { openObjectives } = await import('../src/sim/objectives');
    const w = dyingWorld();
    expect(openObjectives(w).some((o) => o.id === 'bag')).toBe(false);
    applyCommand(w, { type: 'die', x: 5, y: 0, z: 6 });
    w.tick = 50;
    w.items = { clay: 1 };
    applyCommand(w, { type: 'die', x: -40, y: 0, z: 12 });
    const step = openObjectives(w)[0];
    expect(step.id).toBe('bag');
    expect(step.target!(w)).toMatchObject({ x: -40, z: 12 });
    for (const b of [...w.bags!]) applyCommand(w, { type: 'takeBag', id: b.id });
    expect(openObjectives(w).some((o) => o.id === 'bag')).toBe(false);
  });
});

describe('bag and drag and drop', () => {
  it('dragging the last item out empties and removes the bag; dragging in is refused', () => {
    const w = createWorld(7);
    w.items = { scrap: 2 };
    applyCommand(w, { type: 'die', x: 0, y: 0, z: 0 });
    const key = `bag:${w.bags![0].id}`;
    w.items = { clay: 1 };
    expect(
      applyCommand(w, { type: 'moveItem', from: { inv: 'pack', slot: 0 }, to: { inv: key, slot: 0 } }),
    ).toBe(false);
    expect(
      applyCommand(w, { type: 'moveItem', from: { inv: key, slot: 0 }, to: { inv: 'pack', slot: 5 } }),
    ).toBe(true);
    expect(w.bags).toHaveLength(1);
    expect(
      applyCommand(w, { type: 'moveItem', from: { inv: key, slot: 0 }, to: { inv: 'pack', slot: 6 } }),
    ).toBe(true);
    expect(w.bags).toHaveLength(0);
    expect(w.items).toEqual({ clay: 1, scrap: 2 });
  });
});
