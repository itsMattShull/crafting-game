/**
 * Where each item sits in a slot grid (the backpack, a cache, a locker, a machine). The sim keeps items as counts by
 * id (inventory.ts); a layout is only the player's arrangement of those counts over the slots, saved with the world
 * so drag-and-drop sorting sticks. A layout entry is honoured while the item is still there; anything not placed by
 * the layout fills the first empty slots, in the order the counts list it. Pure functions over plain data.
 */
import { MAX_STACK, type Items } from './items';
import { slotsFor } from './inventory';

/** One slot of a grid: the item in it and how many (up to MAX_STACK), or null for an empty slot. */
export type Slot = { id: string; n: number } | null;

/**
 * Lays `items` out over at least `slots` slots, honouring `layout` (item id per slot index) where it still matches.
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
  const ids: (string | null)[] = new Array(len).fill(null);
  if (layout)
    for (let i = 0; i < Math.min(len, layout.length); i++) {
      const id = layout[i];
      const left = id ? (need.get(id) ?? 0) : 0;
      if (id && left > 0) {
        ids[i] = id;
        need.set(id, left - 1);
      }
    }
  let free = 0;
  for (const [id, left] of need)
    for (let k = 0; k < left; k++) {
      while (ids[free] !== null) free++;
      ids[free] = id;
    }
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
