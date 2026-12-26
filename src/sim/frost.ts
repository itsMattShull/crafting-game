/**
 * What happens in the Frost Spine each sim step: the zone's own clock (which times the Deep Cold surges), frozen
 * machines, and the finds that slowly come back. The cold itself is in sim/cold.ts.
 */
import { applyFrost, surgeAt } from './cold';
import type { Machine } from './machines';

/** The finds round the landing come back this often (seconds), so nobody can run out of stove materials. */
export const REGROW_SECONDS = 300;

export interface FrostState {
  machines: Machine[];
  gathered: string[];
  /** seconds spent in the Frost Spine since first landing */
  coldClock?: number;
}

/** Run once per sim step, after the power budget has set which machines are working. */
export function stepFrost(state: FrostState, dt: number): void {
  applyFrost(state.machines);
  const before = state.coldClock ?? 0;
  const now = before + dt;
  state.coldClock = now;
  if (Math.floor(now / REGROW_SECONDS) > Math.floor(before / REGROW_SECONDS))
    state.gathered = state.gathered.filter((k) => !k.startsWith('h'));
  // a surge leaves fresh Emberstone behind it. The cycle keeps doing this in a restored zone, where no surge is felt,
  // so Emberstone never runs out
  if (surgeAt(before).phase === 'surge' && surgeAt(now).phase !== 'surge')
    state.gathered = state.gathered.filter((k) => !k.startsWith('e') && !k.startsWith('h'));
}
