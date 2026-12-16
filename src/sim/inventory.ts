/**
 * Slot maths for the backpack and containers. Items are kept as counts by id; a slot holds up to MAX_STACK of one
 * id. Equipped gear and hand tools take no backpack slots. Pure functions over plain data.
 */
import { MAX_STACK, type Items } from './items';

export const slotsFor = (n: number): number => (n > 0 ? Math.ceil(n / MAX_STACK) : 0);

export function slotsUsed(...lists: Record<string, number>[]): number {
  let n = 0;
  for (const l of lists) for (const v of Object.values(l)) n += slotsFor(v);
  return n;
}

/** How many more of `id` fit into `items` (plus any other lists sharing the same slots) within `capacity` slots. */
export function roomFor(
  id: string,
  capacity: number,
  items: Items,
  ...others: Record<string, number>[]
): number {
  const free = capacity - slotsUsed(items, ...others);
  const have = items[id] ?? 0;
  const partial = have > 0 ? slotsFor(have) * MAX_STACK - have : 0;
  return Math.max(0, partial + Math.max(0, free) * MAX_STACK);
}

export function addTo(items: Items, id: string, n: number): void {
  items[id] = (items[id] ?? 0) + n;
}
export function takeFrom(items: Items, id: string, n: number): number {
  const have = items[id] ?? 0;
  const k = Math.min(have, n);
  if (have - k <= 0) delete items[id];
  else items[id] = have - k;
  return k;
}
