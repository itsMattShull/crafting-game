/**
 * The Drowned City's hazard: the floodwater is foul (the approved water, boats and gear plan). There is no new meter:
 * the hazard meter fills while the player is in the water and empties out of it. The only way to drown is to stay
 * under until the air runs out. Pure functions; main.ts asks where the player's feet and eyes are.
 */

/** dry: out of it (ground, roof, deck, boat). wading: feet in. swimming: floating, head out. diving: head under. */
export type Immersion = 'dry' | 'wading' | 'swimming' | 'diving';

/** Seconds for the meter to fill from empty, before a Dry Suit. */
export const WADE_FILL_SECONDS = 6 * 60;
export const SWIM_FILL_SECONDS = 3 * 60;
/** Seconds to rinse a full meter: out in the air, and inside one of your own sealed buildings. */
export const DRY_CLEAR_SECONDS = 60;
export const INDOOR_CLEAR_SECONDS = 10;
/** Air runs out this many times as fast with your head under water. */
export const DIVE_AIR = 3;
/** Without a Dive Tank the water's weight stops you here: metres of water over your eyes. */
export const DIVE_LIMIT = 6;
/** Warnings on the way up the meter. */
export const FOUL_WARNINGS = [60, 85] as const;

/** Water this far over the feet floats you off them, and you keep floating until it is shallower than FOOTING. */
export const FLOAT_DEPTH = 1.35;
export const FOOTING_DEPTH = 1.1;
/** Swimming speed as a share of walking speed: bare, and with Swim Fins. */
export const SWIM_SPEED = 0.4;
export const FIN_SPEED = 0.7;

/** How deep the player is, from the water's height, their feet and eyes, and whether they are floating. */
export function immersion(level: number, feetY: number, eyeY: number, swimming: boolean): Immersion {
  if (eyeY < level - 0.04) return 'diving';
  if (swimming) return 'swimming';
  // a few centimetres over the soles is a wet street, not wading
  return level - feetY > 0.12 ? 'wading' : 'dry';
}

/** Points a second the hazard meter changes by (negative while it rinses off). */
export function foulRate(where: Immersion, indoors: boolean): number {
  if (where === 'wading') return 100 / WADE_FILL_SECONDS;
  if (where === 'swimming' || where === 'diving') return 100 / SWIM_FILL_SECONDS;
  return -100 / (indoors ? INDOOR_CLEAR_SECONDS : DRY_CLEAR_SECONDS);
}
