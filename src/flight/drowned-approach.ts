/**
 * The way into the Drowned City, played in the zone itself once it has loaded (map plan, "The flight in"): out over
 * the sea wall and its open gates, past the Signal Tower's lamp, across the drowned towers, then round over
 * Lowmarket onto the ferry yard. Positions are world metres (y from the first high tide), from the map plan.
 */

type V = [number, number, number];

interface Shot {
  seconds: number;
  /** the Ark's path: a gentle curve from → via → to */
  ark: [V, V, V];
  camera: (ark: V, u: number) => V;
  look: (ark: V, u: number) => V;
}

const mix = (a: V, b: V, u: number): V => [
  a[0] + (b[0] - a[0]) * u,
  a[1] + (b[1] - a[1]) * u,
  a[2] + (b[2] - a[2]) * u,
];
const add = (a: V, x: number, y: number, z: number): V => [a[0] + x, a[1] + y, a[2] + z];

/** The Signal Tower's lamp (sim/drowned-terrain.ts puts the tower at -648, -692). */
const LAMP: V = [-648, 60, -692];

export const SHOTS: readonly Shot[] = [
  // the sea gates, the tower standing ahead
  {
    seconds: 3.8,
    ark: [
      [-872, 82, 366],
      [-800, 76, 260],
      [-752, 72, 140],
    ],
    camera: (a, u) => add(a, -18 - u * 10, 13 - u * 2, 40),
    look: (a) => add(a, 14, -15, -46),
  },
  // close past the lamp: the camera hangs off the tower's west side and the Ark slides by behind it
  {
    seconds: 4.2,
    ark: [
      [-636, 70, -766],
      [-604, 65, -700],
      [-584, 63, -628],
    ],
    camera: (_a, u) => mix([-694, 64, -668], [-690, 68, -656], u),
    look: (a) => mix(LAMP, a, 0.55),
  },
  // high over Downtown, looking down past the Ark into the streets
  {
    seconds: 4,
    ark: [
      [-524, 108, -488],
      [-440, 102, -370],
      [-346, 96, -268],
    ],
    camera: (a, u) => add(a, -28 + u * 8, 19, -20 - u * 6),
    look: (a) => add(a, 16, -17, 20),
  },
];

export const APPROACH_SECONDS = SHOTS.reduce((n, s) => n + s.seconds, 0);

export interface ApproachPose {
  shot: number;
  /** seconds left in this shot */
  left: number;
  ark: V;
  /** the Ark's heading (rotation.y; its nose is +x) */
  yaw: number;
  camera: V;
  look: V;
}

const curve = ([a, b, c]: [V, V, V], u: number): V => mix(mix(a, b, u), mix(b, c, u), u);

/** Where everything is `t` seconds into the approach. */
export function approachPose(t: number): ApproachPose {
  let start = 0;
  let i = 0;
  while (i < SHOTS.length - 1 && t >= start + SHOTS[i].seconds) start += SHOTS[i++].seconds;
  const s = SHOTS[i];
  const u = Math.min(1, Math.max(0, (t - start) / s.seconds));
  const ark = curve(s.ark, u);
  const next = curve(s.ark, u + 0.02);
  return {
    shot: i,
    left: start + s.seconds - t,
    ark,
    yaw: Math.atan2(-(next[2] - ark[2]), next[0] - ark[0]),
    camera: s.camera(ark, u),
    look: s.look(ark, u),
  };
}

/**
 * The last leg is the landing itself: in from over Lowmarket, levelling onto the pad with the nose east (the way the
 * Ark stands). `left` runs from 1 to 0 over the landing; the offset is from the pad.
 */
export function finalLeg(left: number): { x: number; z: number; yaw: number } {
  return { x: -150 * left * left, z: -55 * left * left * left, yaw: -Math.atan(0.55 * left) };
}
