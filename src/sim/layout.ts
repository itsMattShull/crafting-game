/**
 * Where each item sits in a slot grid (the backpack, a cache, a locker, a machine). The sim keeps items as counts by
 * id (inventory.ts); a layout is only the player's arrangement of those counts over the slots, saved with the world
 * so drag-and-drop sorting sticks. A layout entry is honoured while the item is still there; anything not placed by
 * the layout comes after, in the order the counts list it. Items always sit together from the first slot with no
 * empty gaps between them (Matt, 2026-12-24), so a layout only keeps their order. Pure functions over plain data.
 */
import { MAX_STACK, type Items } from './items';
import { slotsFor } from './inventory';

/** One slot of a grid: the item in it and how many (up to MAX_STACK), or null for an empty slot. */
export type Slot = { id: string; n: number } | null;

/**
 * Lays `items` out over at least `slots` slots, honouring the order of `layout` (item id per slot index) where it
 * still matches, with every item packed to the front and the empty slots after them.
 * The grid grows past `slots` when more is held than fits (a pack bonus taken off), so nothing is ever hidden.
 */
export function arrange(items: Items, slots: number, layout?: readonly (string | null)[]): Slot[] {
  // how many slots each item still needs
  const need = new Map<string, number>();
  let total = 0;
  for (const [id, n] of Object.entries(items)) {
    const s = slotsFor(n);
    if (s > 0) need.set(id, s);
    total += s;
  }
  const len = Math.max(slots, total);
  // the layout's items in its order, then everything it does not place: no empty slots between them
  const ids: (string | null)[] = [];
  if (layout)
    for (const id of layout) {
      const left = id ? (need.get(id) ?? 0) : 0;
      if (id && left > 0) {
        ids.push(id);
        need.set(id, left - 1);
      }
    }
  for (const [id, left] of need) for (let k = 0; k < left; k++) ids.push(id);
  while (ids.length < len) ids.push(null);
  // spread each item's count over its slots in grid order: full stacks first, the remainder in its last slot
  const left = new Map<string, number>(Object.entries(items).filter(([, n]) => n > 0));
  return ids.map((id) => {
    if (!id) return null;
    const have = left.get(id) ?? 0;
    const n = Math.min(MAX_STACK, have);
    left.set(id, have - n);
    return { id, n };
  });
}

/** The layout (item id per slot) of an arranged grid, to store back. */
export const layoutOf = (grid: readonly Slot[]): (string | null)[] => grid.map((s) => s?.id ?? null);
