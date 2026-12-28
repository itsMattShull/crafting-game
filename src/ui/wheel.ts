/**
 * Turns raw mouse wheel events into tool steps (-1, 0 or 1). A wheel sends more than clean notches: sideways and
 * zero deltas, a bounce back the other way from a worn or loose wheel, and the tail of a scroll that began in a
 * menu. Taking each of those as a step switched tools by itself and flickered between the Shovel and empty hands.
 */

/** A pause this long (ms) ends a scroll; the next event starts a new one. */
const SCROLL_END = 200;
/** A turn the other way only counts after the wheel has been still this long (ms), so a bounce does not. */
const REVERSE_QUIET = 100;
/** At most one step per this long (ms): one notch of a fine-grained wheel arrives as several events. */
const STEP_EVERY = 100;

export function wheelStepper() {
  let lastAt = -Infinity;
  let stepAt = -Infinity;
  let lastDir = 0;
  let fromMenu = false;
  /** `playing` is false while something else has the wheel (a menu, the mouse not taken, building). */
  return (e: { deltaX: number; deltaY: number }, now: number, playing: boolean): -1 | 0 | 1 => {
    const quiet = now - lastAt;
    lastAt = now;
    if (!playing) fromMenu = true;
    else if (quiet > SCROLL_END) fromMenu = false;
    if (fromMenu || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return 0;
    const dir = e.deltaY > 0 ? 1 : -1;
    // a turn straight back is a bounce, and so is each turn after it while the wheel keeps rattling
    const bounce = dir !== lastDir && quiet < REVERSE_QUIET;
    lastDir = dir;
    if (bounce || now - stepAt < STEP_EVERY) return 0;
    stepAt = now;
    return dir;
  };
}
