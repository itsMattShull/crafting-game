/**
 * The Assembler (Matt, 2026-12-24): a hands-free Workbench and, once its blueprint is unlocked, Science Bench (Matt,
 * 2026-12-28; assemblerCanMake in sim/world.ts). The player picks one part; whenever its materials are in
 * reach it makes one every ASSEMBLER_SECONDS into its own slots. Materials come out of Extractors, Storage lockers
 * and, from Matt, 2026-12-29, other Assemblers, Water Condensers, Algae Towers,
 * Compost Bins (their compost, never the fiber waiting in them) and the
 * grass of a Grass Spreader (as Plant Fiber), all within ASSEMBLER_REACH of it (sim/nearby.ts). When its slots are full
 * it stops, using nothing up, until something is taken out: it never puts what it makes into lockers.
 *
 * Materials are taken when an item is finished, not when it is started, so nothing is lost if the machine is moved
 * or switched to another part halfway. Pure data and maths: no DOM, no three.js.
 */
import type { Structure } from './build';
import { addTo, roomFor, takeFrom } from './inventory';
import { SCIENCE_RECIPES, WORKBENCH_RECIPES, type CraftRecipe, type Items } from './items';
import { GEAR } from '../data/gear';
import type { Machine } from './machines';
import { nearbyStorage, producersBeside } from './nearby';
import { ASSEMBLER_SLOTS, isAssembler, isCompost, isGrassSpreader } from './production';

export const ASSEMBLER_SECONDS = 40;

/** What it can make: the Workbench's parts and supplies (gear is made one at a time by hand) and the Science Bench's. */
export const ASSEMBLER_RECIPES: CraftRecipe[] = [
  ...WORKBENCH_RECIPES.filter((r) => !GEAR[r.id]),
  ...SCIENCE_RECIPES,
];

export const assemblerRecipe = (m: Pick<Machine, 'choice'>): CraftRecipe | undefined =>
  ASSEMBLER_RECIPES.find((r) => r.id === m.choice);

/** Where it draws materials from: machines and grass that make them first (so they keep working), then lockers. */
export function assemblerSources(
  m: Machine,
  machines: readonly Machine[],
  structures: readonly Structure[],
): Machine[] {
  return [...producersBeside(m, machines), ...nearbyStorage(m, machines, structures)];
}

export type AssemblerState =
  | { kind: 'off' }
  | { kind: 'idle' }
  | { kind: 'full' | 'making'; recipe: CraftRecipe }
  | { kind: 'missing'; recipe: CraftRecipe; missing: Items; sources: number };

const boxOf = (boxes: Record<string, Items>, m: Machine): Items => boxes[`machine:${m.id}`] ?? {};
/** The container key of what drones have brought an Assembler (sim/drones.ts): used before anything beside it. */
export const feedKey = (m: Pick<Machine, 'id'>) => `feed:${m.id}`;

/** How much of `item` an Assembler may take from source `x`. */
export function stockOf(x: Machine, item: string, boxes: Record<string, Items>): number {
  if (isGrassSpreader(x)) return item === 'fiber' ? Math.floor(x.grass ?? 0) : 0;
  if (isCompost(x) && item !== 'compost') return 0;
  return boxOf(boxes, x)[item] ?? 0;
}

/** Take up to `n` of `item` out of source `x`; returns how many came. */
function takeStock(x: Machine, item: string, n: number, boxes: Record<string, Items>): number {
  const got = Math.min(n, stockOf(x, item, boxes));
  if (got <= 0) return 0;
  // grass is cut, not stored: the spreader has that much less until it grows back (no seeds, unlike the Shovel)
  if (isGrassSpreader(x)) x.grass = (x.grass ?? 0) - got;
  else takeFrom(boxOf(boxes, x), item, got);
  return got;
}

/** What the machine is doing right now, and what holds it up. */
export function assemblerState(
  m: Machine,
  machines: readonly Machine[],
  structures: readonly Structure[],
  boxes: Record<string, Items>,
): AssemblerState {
  if (!m.working) return { kind: 'off' };
  const recipe = assemblerRecipe(m);
  if (!recipe) return { kind: 'idle' };
  if (roomFor(recipe.id, ASSEMBLER_SLOTS, boxOf(boxes, m)) < 1) return { kind: 'full', recipe };
  const from = assemblerSources(m, machines, structures);
  const missing: Items = {};
  for (const [k, n] of Object.entries(recipe.cost)) {
    const have = from.reduce((s, x) => s + stockOf(x, k, boxes), boxes[feedKey(m)]?.[k] ?? 0);
    if (have < n) missing[k] = n - have;
  }
  if (Object.keys(missing).length) return { kind: 'missing', recipe, missing, sources: from.length };
  return { kind: 'making', recipe };
}

/** Advance every Assembler by `dt` seconds. */
export function stepAssemblers(
  machines: readonly Machine[],
  structures: readonly Structure[],
  boxes: Record<string, Items>,
  dt: number,
): void {
  for (const m of machines) {
    if (!isAssembler(m)) continue;
    const s = assemblerState(m, machines, structures, boxes);
    m.busy = s.kind === 'making';
    // held up (full, short of materials, no power): keeps the time already put in and carries on from there
    if (s.kind !== 'making') continue;
    m.progress = (m.progress ?? 0) + dt;
    if (m.progress < ASSEMBLER_SECONDS) continue;
    const from = assemblerSources(m, machines, structures);
    for (const [k, n] of Object.entries(s.recipe.cost)) {
      const fed = boxes[feedKey(m)];
      let left = fed ? n - takeFrom(fed, k, n) : n;
      for (const x of from) if (left > 0) left -= takeStock(x, k, left, boxes);
    }
    addTo((boxes[`machine:${m.id}`] ??= {}), s.recipe.id, 1);
    m.made = (m.made ?? 0) + 1;
    m.progress = 0;
  }
}
