/**
 * The Vitality Index (Vi): how alive the Dust Basin is. For now it is the restoration value scaled to the basin's
 * target (Basin Restored = 6,000 Vi in the opening-hour design), and it grows from working machines.
 */
import { MACHINE_DATA } from './machine-data.gen';
import type { Machine } from './machines';

/** Vi when the basin is fully restored (world.terraform = 1). */
export const BASIN_VI = 6000;
/** Restoration gained per second for each unit of machine push. */
export const TERRAFORM_PER_PUSH = 0.0003;

/** How hard the working machines are pushing the world back to life right now (terraformers count most). */
export function machinePush(machines: readonly Machine[]): number {
  let push = 0;
  for (const m of machines) {
    if (!m.working) continue;
    const d = MACHINE_DATA[m.type];
    push += d.category === 'terraform' || d.category === 'life' ? Math.max(1, d.level) : 0.25;
  }
  return push;
}

export const viTotal = (terraform: number): number => terraform * BASIN_VI;

/** Vi gained per second at the current machine push (0 once the basin is fully restored). */
export function viPerSecond(machines: readonly Machine[], terraform: number): number {
  return terraform >= 1 ? 0 : machinePush(machines) * TERRAFORM_PER_PUSH * BASIN_VI;
}

const TIERS = ['Vi', 'kVi', 'MVi', 'GVi', 'TVi', 'PVi'];
/**
 * Up to three digits, a dot and two decimals, then the next unit: 999.99 Vi, then 1.00 kVi ... 999.99 kVi, 1.00 MVi.
 */
export function formatVi(v: number): string {
  let x = Math.max(0, v);
  let t = 0;
  // round first so 999.996 shows as 1.00 kVi, not 1000.00 Vi
  while (t < TIERS.length - 1 && Math.round(x * 100) / 100 >= 1000) {
    x /= 1000;
    t++;
  }
  return `${x.toFixed(2)} ${TIERS[t]}`;
}
