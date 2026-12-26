/**
 * The Shearing Shed (level 4 Animal Habitat) and its Puffram: woolly animals about the size of a cat with horns and
 * feelers. One comes as soon as the shed works and more join, up to PUFF_MAX. Each grows a fleece over WOOL_SECONDS;
 * once it is full the player shears it by hand for Wool. A little Plant Fiber makes the wool come in faster for a while.
 * They live on without power, but grow no wool then and none join. Where they wander is not saved: render/puffram.ts
 * moves them. Pure data and maths: no DOM, no three.js.
 */
import { MACHINE_DATA } from './machine-defs';
import type { Machine } from './machines';

export interface Puff {
  /** seconds of wool grown, up to WOOL_SECONDS */
  wool: number;
  /** seconds left of growing faster after a snack */
  snack?: number;
}

export const PUFF_MAX = 3;
export const PUFF_SECONDS = 300;
export const WOOL_SECONDS = 600;
export const WOOL_PER_FLEECE = 2;
export const SNACK_SECONDS = 240;
export const SNACK_BOOST = 2;
/** How grown the fleece of each newcomer is: the first is worth shearing within a few minutes, and no two match. */
const ARRIVES_WITH = [0.65, 0.35, 0.5];

/** The level 4 Animal Habitat: the Shearing Shed. */
export const isShed = (m: Pick<Machine, 'type'>) =>
  MACHINE_DATA[m.type]?.family === 'animal_habitat' && MACHINE_DATA[m.type].level === 4;
export const puffsOf = (m: Pick<Machine, 'puffs'>): Puff[] => m.puffs ?? [];
/** 0 just sheared .. 1 a full fleece */
export const woolOf = (p: Puff) => Math.min(1, p.wool / WOOL_SECONDS);
export const readyToShear = (p: Puff) => p.wool >= WOOL_SECONDS;

/** One step of a working shed. */
export function stepShed(m: Machine, dt: number) {
  const puffs = (m.puffs ??= []);
  if (puffs.length === 0) puffs.push({ wool: ARRIVES_WITH[0] * WOOL_SECONDS });
  if (puffs.length >= PUFF_MAX) m.progress = 0;
  else {
    m.progress = (m.progress ?? 0) + dt;
    if (m.progress >= PUFF_SECONDS) {
      puffs.push({ wool: ARRIVES_WITH[puffs.length] * WOOL_SECONDS });
      m.progress = 0;
    }
  }
  for (const p of puffs) {
    const fast = Math.min(dt, p.snack ?? 0);
    p.wool = Math.min(WOOL_SECONDS, p.wool + dt + fast * (SNACK_BOOST - 1));
    if (p.snack !== undefined) {
      p.snack -= fast;
      if (p.snack <= 0) delete p.snack;
    }
  }
}

/** Seconds until this one's fleece is full (0 when it is). */
export function woolSecondsLeft(p: Puff): number {
  const need = WOOL_SECONDS - p.wool;
  const fast = (p.snack ?? 0) * SNACK_BOOST;
  return Math.max(0, need <= fast ? need / SNACK_BOOST : need - fast + (p.snack ?? 0));
}
