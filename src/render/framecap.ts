/**
 * Frame rate cap. A loop keeps asking for every display refresh and skips the ones that come too soon, so a laptop
 * with a 120 Hz screen can be told to draw 60 or 30 and run cooler. Pure timing, no three.js or DOM.
 */

/** Frames a second; 0 = uncapped (the display's own rate). */
export type FpsCap = 0 | 30 | 60;

export const FPS_CAPS: readonly { cap: FpsCap; label: string }[] = [
  { cap: 30, label: '30 FPS' },
  { cap: 60, label: '60 FPS' },
  { cap: 0, label: 'Uncapped' },
];

/** Refresh timestamps wobble a little; under half the gap of a 240 Hz screen. */
const SLACK_MS = 1.5;

/** Returns `due(now, cap)`: whether to run this refresh. Call it once per requestAnimationFrame. */
export function frameLimiter(): (now: number, cap: FpsCap) => boolean {
  let next = 0;
  return (now, cap) => {
    if (!cap) return true;
    if (now < next - SLACK_MS) return false;
    // stepped from the last due time, not from now, so 144 Hz still averages 60; a stall is not made up
    next = Math.max(next + 1000 / cap, now);
    return true;
  };
}
