/**
 * The Assembler (Matt, 2026-12-24): a hands-free Workbench and, once its blueprint is unlocked, Science Bench (Matt,
 * 2026-12-28; assemblerCanMake in sim/world.ts). The player picks one part; whenever its materials are in
 * reach it makes one every ASSEMBLER_SECONDS into its own slots. Materials come out of Extractors and Storage
 * lockers standing within ASSEMBLER_REACH of it (sim/nearby.ts). When its slots are full it stops, using nothing up, until the player
 * takes something out: it never puts what it makes into lockers.
 *
 * Materials are taken when an item is finished, not when it is started, so nothing is lost if the machine is moved
 * or switched to another part halfway. Pure data and maths: no DOM, no three.js.
 */
import type { Structure } from './build';
import { addTo, roomFor, takeFrom } from './inventory';
import { SCIENCE_RECIPES, WORKBENCH_RECIPES, type CraftRecipe, type Items } from './items';
import { GEAR } from '../data/gear';
import type { Machine } from './machines';
import { extractorsBeside, nearbyStorage } from './nearby';
import { ASSEMBLER_SLOTS, isAssembler } from './production';

export const ASSEMBLER_SECONDS = 40;

/** What it can make: the Workbench's parts and supplies (gear is made one at a time by hand) and the Science Bench's. */
export const ASSEMBLER_RECIPES: CraftRecipe[] = [
  ...WORKBENCH_RECIPES.filter((r) => !GEAR[r.id]),
  ...SCIENCE_RECIPES,
];

export const assemblerRecipe = (m: Pick<Machine, 'choice'>): CraftRecipe | undefined =>
  ASSEMBLER_RECIPES.find((r) => r.id === m.choice);

/** Where it draws materials from: Extractors first (so they keep digging), then lockers, nearest first. */
export function assemblerSources(
  m: Machine,
  machines: readonly Machine[],
  structures: readonly Structure[],
): Machine[] {
  return [...extractorsBeside(m, machines), ...nearbyStorage(m, machines, structures)];
}

export type AssemblerState =
  | { kind: 'off' }
  | { kind: 'idle' }
  | { kind: 'full' | 'making'; recipe: CraftRecipe }
  | { kind: 'missing'; recipe: CraftRecipe; missing: Items; sources: number };

const boxOf = (boxes: Record<string, Items>, m: Machine): Items => boxes[`machine:${m.id}`] ?? {};
/** The container key of what drones have brought an Assembler (sim/drones.ts): used before anything beside it. */
export const feedKey = (m: Pick<Machine, 'id'>) => `feed:${m.id}`;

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
    const have = from.reduce((s, x) => s + (boxOf(boxes, x)[k] ?? 0), boxes[feedKey(m)]?.[k] ?? 0);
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
      for (const x of from) if (left > 0) left -= takeFrom(boxOf(boxes, x), k, left);
    }
    addTo((boxes[`machine:${m.id}`] ??= {}), s.recipe.id, 1);
    m.made = (m.made ?? 0) + 1;
    m.progress = 0;
  }
}
