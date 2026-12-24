import { describe, expect, it } from 'vitest';
import { arrange, layoutOf } from '../src/sim/layout';
import { PACK, applyCommand, createWorld, slotGrid, type WorldState } from '../src/sim/world';
import { type Machine } from '../src/sim/machines';
import { inventorySlots } from '../src/sim/survival';

function put(w: WorldState, type: string): Machine {
  const m: Machine = { id: w.nextId++, type, x: 0, y: 0, z: 0, rot: 0, working: true };
  w.machines.push(m);
  return m;
}
const ids = (w: WorldState, inv: string) => layoutOf(slotGrid(w, inv)!);
const move = (w: WorldState, a: string, i: number, b: string, j: number) =>
  applyCommand(w, { type: 'moveItem', from: { inv: a, slot: i }, to: { inv: b, slot: j } });

describe('slot layouts', () => {
  it('fills empty slots in count order, honours a stored order and closes up the gaps', () => {
    expect(layoutOf(arrange({ scrap: 2, clay: 1 }, 5))).toEqual(['scrap', 'scrap', 'clay', null, null]);
    // the layout's order is kept, but nothing is left with an empty slot before it
    expect(layoutOf(arrange({ scrap: 2, clay: 1 }, 5, [null, null, null, 'clay', 'scrap']))).toEqual([
      'clay',
      'scrap',
      'scrap',
      null,
      null,
    ]);
    // a stale entry whose item is gone is skipped; the grid grows when more is held than fits
    expect(layoutOf(arrange({ scrap: 3 }, 2, ['clay']))).toEqual(['scrap', 'scrap', 'scrap']);
  });

  it('dragging inside the pack onto an empty slot moves it to the end, onto an item swaps', () => {
    const w = createWorld(3);
    w.items = { scrap: 2, clay: 1 };
    expect(move(w, PACK, 0, PACK, 7)).toBe(true);
    expect(ids(w, PACK).slice(0, 4)).toEqual(['scrap', 'clay', 'scrap', null]);
    expect(move(w, PACK, 0, PACK, 1)).toBe(true);
    expect(ids(w, PACK).slice(0, 4)).toEqual(['clay', 'scrap', 'scrap', null]);
    // the sorting is kept as items come and go: a new item goes after the others
    w.items.silica = 1;
    expect(ids(w, PACK).slice(0, 5)).toEqual(['clay', 'scrap', 'scrap', 'silica', null]);
    // and taking one out of the middle closes the gap
    w.items.clay = 0;
    applyCommand(w, { type: 'setTime', hour: 9 });
    expect(ids(w, PACK).slice(0, 4)).toEqual(['scrap', 'scrap', 'silica', null]);
  });

  it('forgets a spot once its item leaves, so the next item fills the first empty slot', () => {
    const w = createWorld(3);
    const locker = put(w, 'storage_1');
    const key = `machine:${locker.id}`;
    w.items = { scrap: 1 };
    expect(move(w, PACK, 0, key, 3)).toBe(true);
    expect(ids(w, key)[0]).toBe('scrap');
    expect(w.items.scrap).toBeUndefined();
    w.items.clay = 1;
    expect(ids(w, PACK)[0]).toBe('clay');
  });

  it('dragging between the pack and a locker moves to that slot, and swaps with what is there', () => {
    const w = createWorld(3);
    const locker = put(w, 'storage_1');
    const key = `machine:${locker.id}`;
    w.items = { scrap: 1 };
    w.containers[key] = { clay: 1 };
    expect(move(w, PACK, 0, key, 0)).toBe(true);
    expect(w.items).toEqual({ clay: 1 });
    expect(w.containers[key]).toEqual({ scrap: 1 });
    expect(ids(w, PACK)[0]).toBe('clay');
    expect(ids(w, key)[0]).toBe('scrap');
    // into an empty slot further down
    expect(move(w, PACK, 0, key, 9)).toBe(true);
    expect(ids(w, key).slice(0, 3)).toEqual(['scrap', 'clay', null]);
  });

  it('swaps even when both sides are full', () => {
    const w = createWorld(3);
    const locker = put(w, 'storage_1');
    const key = `machine:${locker.id}`;
    w.items = { scrap: inventorySlots(w.player) };
    w.containers[key] = { clay: 16 };
    expect(move(w, key, 4, PACK, 2)).toBe(true);
    expect(w.items.clay).toBe(1);
    expect(w.containers[key].scrap).toBe(1);
    expect(ids(w, PACK)[2]).toBe('clay');
    expect(ids(w, key)[4]).toBe('scrap');
    // a plain move into a full grid is refused
    w.items = { scrap: inventorySlots(w.player) };
    w.containers[key] = { clay: 15 };
    w.layouts = {};
    expect(move(w, key, 0, PACK, 0)).toBe(true); // swap
    expect(move(w, PACK, 0, key, 15)).toBe(true); // last empty slot
    expect(move(w, key, 1, PACK, inventorySlots(w.player))).toBe(false); // past the end
  });

  it('moves food in and out of the pack', () => {
    const w = createWorld(3);
    const locker = put(w, 'storage_1');
    const key = `machine:${locker.id}`;
    w.inventory.berry = 1;
    expect(move(w, PACK, 0, key, 2)).toBe(true);
    expect(w.inventory.berry).toBe(0);
    expect(w.containers[key]).toEqual({ berry: 1 });
    expect(move(w, key, 0, PACK, 4)).toBe(true);
    expect(w.inventory.berry).toBe(1);
    expect(ids(w, PACK)[0]).toBe('berry');
  });

  it('respects what a machine takes: nothing it refuses goes in, by drop or by swap', () => {
    const w = createWorld(3);
    const compost = put(w, 'compost_bin');
    const key = `machine:${compost.id}`;
    w.items = { scrap: 1, fiber: 1 };
    expect(move(w, PACK, 0, key, 0)).toBe(false); // scrap refused
    expect(move(w, PACK, 1, key, 0)).toBe(true); // fiber goes in
    w.containers[key].compost = 1;
    // taking compost onto the scrap would put scrap in the bin: it lands in the first empty pack slot instead
    expect(move(w, key, 1, PACK, 0)).toBe(true);
    expect(w.items).toEqual({ scrap: 1, compost: 1 });
    expect(ids(w, PACK).slice(0, 2)).toEqual(['scrap', 'compost']);
  });

  it('refuses moves that make no sense', () => {
    const w = createWorld(3);
    w.items = { scrap: 1 };
    expect(move(w, PACK, 3, PACK, 0)).toBe(false); // empty source
    expect(move(w, PACK, 0, PACK, 0)).toBe(false);
    expect(move(w, PACK, 0, 'machine:999', 0)).toBe(false);
    expect(move(w, 'cache:1', 0, 'machine:2', 0)).toBe(false);
  });

  it('Take all empties a cache or locker into the pack, as far as it fits', () => {
    const w = createWorld(3);
    const locker = put(w, 'storage_1');
    const key = `machine:${locker.id}`;
    w.containers[key] = { scrap: 3, clay: 2 };
    expect(applyCommand(w, { type: 'takeAll', container: key })).toBe(true);
    expect(w.items).toEqual({ scrap: 3, clay: 2 });
    expect(Object.values(w.containers[key]).reduce((a, b) => a + b, 0)).toBe(0);
    // nothing left: refused
    expect(applyCommand(w, { type: 'takeAll', container: key })).toBe(false);
    // a nearly full pack takes what fits and leaves the rest
    const slots = inventorySlots(w.player);
    w.items = { silica: slots - 2 };
    w.containers[key] = { scrap: 5 };
    expect(applyCommand(w, { type: 'takeAll', container: key })).toBe(true);
    expect(w.items.scrap).toBe(2);
    expect(w.containers[key].scrap).toBe(3);
    // a full pack: refused
    expect(applyCommand(w, { type: 'takeAll', container: key })).toBe(false);
    expect(applyCommand(w, { type: 'takeAll', container: PACK })).toBe(false);
    expect(applyCommand(w, { type: 'takeAll', container: 'machine:999' })).toBe(false);
  });
});
