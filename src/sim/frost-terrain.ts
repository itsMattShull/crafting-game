/**
 * Frost Spine ground (the "Frost Spine: map and buildings" plan): a frozen old coast with sea ice to the south, a
 * landing shelf, a harbour to the east, the buried town of Saltfall to the west, a glacier and High Camp behind ice
 * cliffs to the north, and a frozen river running north-west. Axes match the compass: east is +x, north is -z, and
 * the landing deck is at (0, 0). Pure functions of (x, z, seed).
 */
import { fbm, valueNoise } from './noise';
import { hash2 } from './rng';

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
/** Smoothstep from a to b (a may be greater than b, for falling edges). */
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export interface FrostArea {
  x: number;
  z: number;
  /** rough radius in metres */
  r: number;
}
/** Named places of the map plan, for spawns, chests, buildings and objectives. */
export const FROST_AREAS = {
  landing: { x: 0, z: 0, r: 10 },
  /** the heater crate, on the landing deck about 8 m from the Ark on the hut side */
  crate: { x: 8.2, z: 0.9, r: 1.5 },
  hut: { x: 19, z: -6, r: 7 },
  mast: { x: 1, z: -26, r: 2 },
  /** flat ground west of the deck for the first base */
  buildGround: { x: -23, z: -10, r: 14 },
  platform: { x: -43, z: 7, r: 12 },
  harbour: { x: 260, z: -30, r: 80 },
  icebreaker: { x: 278, z: 136, r: 85 },
  coldStack: { x: 405, z: -48, r: 16 },
  saltfall: { x: -300, z: -105, r: 110 },
  /** the old road bridge over the river at the glacier foot */
  roadBridge: { x: -22, z: -328, r: 20 },
  glacierFoot: { x: 14, z: -368, r: 20 },
  glacierCamp: { x: -80, z: -620, r: 30 },
  firn: { x: 95, z: -735, r: 55 },
  highCamp: { x: -325, z: -905, r: 40 },
} satisfies Record<string, FrostArea>;

/** Height of the sea ice (and of the water under it once it breaks). */
export const SEA_Y = 0;

/** World z of the coast at x: everything south of it (greater z) is sea ice. */
export function coastZ(x: number, seed: number): number {
  const wob = fbm(x * 0.011, 3.7, seed + 131, 3) * 30 * smooth(30, 120, Math.abs(x));
  return 45 - 30 * Math.sin(x / 170) - 18 * Math.sin(x / 61 + 1) - wob;
}

/** Centre line of the pressure ridge: the southern edge of the zone. */
export const ridgeZ = (x: number) => 312 + 14 * Math.sin(x / 37) + 10 * Math.sin(x / 13);

// ---- polylines ----------------------------------------------------------------------------------
type Line = readonly (readonly [number, number])[];
export const RIVER: Line = [
  [20, -345],
  [-90, -318],
  [-210, -335],
  [-320, -400],
  [-430, -500],
  [-520, -640],
  [-660, -750],
  [-830, -900],
];

/** Scratch result of `nearest` (avoids allocating in the height function, which is called millions of times). */
const hit = { d: 0, side: 0, s: 0 };
/** Distance to a polyline, which side (+1 north of an east-to-west line) and the distance along it. */
function nearest(line: Line, x: number, z: number) {
  let best = 1e18;
  let side = 1;
  let along = 0;
  let run = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const ax = line[i][0];
    const az = line[i][1];
    const vx = line[i + 1][0] - ax;
    const vz = line[i + 1][1] - az;
    const len2 = vx * vx + vz * vz;
    const len = Math.sqrt(len2);
    const t = clamp01(((x - ax) * vx + (z - az) * vz) / len2);
    const dx = x - ax - vx * t;
    const dz = z - az - vz * t;
    const d2 = dx * dx + dz * dz;
    if (d2 < best) {
      best = d2;
      side = vx * (z - az) - vz * (x - ax) >= 0 ? 1 : -1;
      along = run + len * t;
    }
    run += len;
  }
  hit.d = Math.sqrt(best);
  hit.side = side;
  hit.s = along;
  return hit;
}
const RIVER_LEN = RIVER.reduce(
  (n, p, i) => (i ? n + Math.hypot(p[0] - RIVER[i - 1][0], p[1] - RIVER[i - 1][1]) : 0),
  0,
);

// ---- ice cliffs: what only the Grapple climbs ---------------------------------------------------
/** Each runs east to west; the ground on the north side stands `h` metres higher. */
export const CLIFFS: { line: Line; h: number }[] = [
  // across the whole zone at the glacier foot (the ice fall), then up the river's north-east bank
  {
    line: [
      [1600, -470],
      [620, -430],
      [250, -398],
      [14, -385],
      [-120, -376],
      [-250, -422],
      [-350, -502],
      [-450, -590],
      [-560, -690],
      [-700, -810],
      [-1500, -1500],
    ],
    h: 11,
  },
  // the shoulder below High Camp
  {
    line: [
      [-40, -1700],
      [-40, -850],
      [-105, -770],
      [-170, -718],
      [-250, -690],
      [-420, -672],
      [-520, -668],
    ],
    h: 12,
  },
  // the last wall under High Camp
  {
    line: [
      [-150, -1700],
      [-165, -930],
      [-205, -862],
      [-275, -825],
      [-390, -808],
      [-500, -795],
      [-600, -780],
    ],
    h: 13,
  },
];

export interface GrappleAnchor {
  id: string;
  /** a point on the flat ground below the cliff */
  foot: { x: number; z: number };
  /** and one on the flat ground above it */
  top: { x: number; z: number };
}
/** Where a Grapple line can be fired up a cliff (the hooks on the map plan). */
export const GRAPPLE_ANCHORS: GrappleAnchor[] = [
  { id: 'ice_fall', foot: { x: 14, z: -380 }, top: { x: 14, z: -390 } },
  { id: 'shoulder', foot: { x: -167, z: -712 }, top: { x: -173, z: -724 } },
  { id: 'high_wall', foot: { x: -272, z: -819 }, top: { x: -278, z: -831 } },
];

function cliffHeight(x: number, z: number, seed: number): number {
  if (z > -340) return 0;
  let h = 0;
  for (let i = 0; i < CLIFFS.length; i++) {
    const c = CLIFFS[i];
    const n = nearest(c.line, x, z);
    // a jagged lip; steady where the hooks are so the Grapple always has a clean wall
    const sd = n.d * n.side + (n.d < 8 ? valueNoise(x * 0.19, z * 0.19, seed + 201 + i) * 1.4 - 0.7 : 0);
    h += c.h * smooth(-1.25, 1.25, sd);
  }
  return h;
}

// ---- glacier ------------------------------------------------------------------------------------
export const GLACIER: Line = [
  [30, -330],
  [70, -362],
  [120, -520],
  [95, -660],
  [190, -800],
  [235, -880],
  [120, -905],
  [30, -800],
  [-35, -660],
  [5, -520],
  [-25, -380],
  [30, -330],
];
/** Signed distance to the glacier's edge: positive on the ice. */
export function glacierEdge(x: number, z: number): number {
  if (x < -75 || x > 275 || z > -290 || z < -945) return -40;
  let inside = false;
  for (let i = 0; i < GLACIER.length - 1; i++) {
    const [ax, az] = GLACIER[i];
    const [bx, bz] = GLACIER[i + 1];
    if (az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * (bx - ax)) inside = !inside;
  }
  const d = nearest(GLACIER, x, z).d;
  return inside ? d : -d;
}
/** Crevasses across the glacier: slots 2 m deep with walls a player can still walk out of. */
const CREVASSES: [number, number, number, number][] = [
  // z at the middle, x of the middle, half-length, slope of the line
  [-452, 40, 46, 0.2],
  [-492, 62, 38, -0.14],
  [-562, 38, 40, 0.12],
  [-612, 52, 44, -0.22],
  [-688, 68, 40, 0.16],
  [-832, 120, 55, -0.2],
];
export function crevasseDepth(x: number, z: number): number {
  let deep = 0;
  for (let i = 0; i < CREVASSES.length; i++) {
    const [cz, cx, half, k] = CREVASSES[i];
    if (Math.abs(z - cz) > 24 || Math.abs(x - cx) > half) continue;
    const line = cz + (x - cx) * k + Math.sin(x * 0.17 + i * 2.1) * 2.2;
    const w = 2.4 * smooth(half, half * 0.45, Math.abs(x - cx));
    if (w < 0.3) continue;
    const d = Math.abs(z - line);
    if (d < w) deep = Math.max(deep, (1 - d / w) * w * 0.95);
  }
  return deep;
}

// ---- sea ice floes ------------------------------------------------------------------------------
const FLOE = 23;
/**
 * The cracks between sea-ice floes: 1 in the middle of a lead, 0 on a floe. The ground dips there, so when the
 * ice breaks up the water fills the leads and the floes stand clear of it.
 */
export function leadAt(x: number, z: number, seed: number): number {
  const wx = x + fbm(x * 0.045, z * 0.045, seed + 141, 2) * 7;
  const wz = z + fbm(x * 0.045, z * 0.045, seed + 143, 2) * 7;
  const gx = Math.floor(wx / FLOE);
  const gz = Math.floor(wz / FLOE);
  let d1 = 1e9;
  let d2 = 1e9;
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const cx = (gx + i + 0.15 + 0.7 * hash2(gx + i, gz + j, seed + 145)) * FLOE;
      const cz = (gz + j + 0.15 + 0.7 * hash2(gx + i, gz + j, seed + 147)) * FLOE;
      const d = (wx - cx) * (wx - cx) + (wz - cz) * (wz - cz);
      if (d < d1) {
        d2 = d1;
        d1 = d;
      } else if (d < d2) d2 = d;
    }
  const edge = Math.sqrt(d2) - Math.sqrt(d1);
  const wide = 2.1 + valueNoise(x * 0.02, z * 0.02, seed + 149) * 2.6;
  return smooth(wide + 1.1, wide - 0.9, edge);
}
/** How far the ice dips in the middle of a lead. */
export const LEAD_DEPTH = 0.55;

// ---- the height function ------------------------------------------------------------------------
/** A flat rectangle blended into the natural ground over `fall` metres. */
function level(
  h: number,
  x: number,
  z: number,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y: number,
  fall: number,
): number {
  if (x < x0 - fall || x > x1 + fall || z < z0 - fall || z > z1 + fall) return h;
  const d = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
  return h + (y - h) * smooth(fall, 0, d);
}

/** Inland ground before the glacier, cliffs and river are cut into it. */
function upland(x: number, z: number, d: number, seed: number): number {
  const far = smooth(40, 260, Math.hypot(x, z));
  let h = smooth(0, 9, d) * 1.3 + smooth(9, 80, d) * 2.4 + smooth(80, 600, d) * 5;
  h += smooth(140, 940, -z) * 66;
  // drifts and hummocks everywhere, broad swells further out
  h += fbm(x * 0.047, z * 0.047, seed + 101, 3) * 1.1 * smooth(3, 25, d);
  h += fbm(x * 0.012, z * 0.012, seed + 103, 3) * (2 + 8 * far) * smooth(10, 90, d) * far;
  // the ranges that close the zone to the east, west and north
  const out = Math.max(x - 560, -(x + 700), -(z + 1050));
  if (out > -90) {
    const rise = smooth(0, 320, out + fbm(x * 0.006, z * 0.006, seed + 105, 3) * 120);
    if (rise > 0) {
      const n1 = 1 - Math.abs(fbm(x * 0.0035, z * 0.0035, seed + 107, 4));
      const n2 = 1 - Math.abs(fbm(x * 0.011, z * 0.011, seed + 109, 3));
      // they come down to the sea in long broken spurs; a short drop would end them in a straight edge
      const spur = smooth(20, 420, d + fbm(x * 0.009, z * 0.009, seed + 113, 3) * 110);
      h += rise * (110 + 190 * n1 * n1 * n1 + 40 * n2 * n2) * smooth(0, 40, d) * (0.08 + 0.92 * spur);
    }
  }
  // the summit above the glacier and the spine behind it
  if (z < -620) {
    const crag = 0.7 + 0.6 * (1 - Math.abs(fbm(x * 0.012, z * 0.012, seed + 111, 3)));
    const g = (cx: number, cz: number, rx: number, rz: number) =>
      Math.exp(-(((x - cx) / rx) ** 2) - ((z - cz) / rz) ** 2);
    h += (g(330, -1010, 170, 130) * 190 + g(-560, -1030, 150, 130) * 150) * crag;
  }
  return h;
}

export function frostHeight(x: number, z: number, seed: number): number {
  const d = coastZ(x, seed) - z; // > 0 inland
  if (d <= 0) {
    // sea ice: flat, dipping in the leads, with the pressure ridge thrown up along the zone's south edge
    let h = SEA_Y;
    if (d < -3) h -= leadAt(x, z, seed) * LEAD_DEPTH * smooth(-3, -9, d);
    const r = Math.abs(z - ridgeZ(x));
    if (r < 12) {
      const block = valueNoise(x * 0.34, z * 0.34, seed + 151) + valueNoise(x * 0.11, z * 0.11, seed + 153);
      h +=
        smooth(6.5, 2.5, r) * (3.6 + block * 1.9) +
        smooth(12, 5, r) * valueNoise(x * 0.5, z * 0.5, seed) * 0.6;
    }
    return h;
  }
  let h = upland(x, z, d, seed);

  // glacier: a raised tongue of ice with crevasses, and the flat firn field where Core Drills go
  const g = glacierEdge(x, z);
  if (g > -22) {
    h += smooth(-4, 24, g) * 3.5;
    const f = FROST_AREAS.firn;
    const fd = Math.hypot(x - f.x, z - f.z);
    if (fd < f.r + 40) {
      const flat = smooth(140, 940, -f.z) * 66 + 12;
      h += (flat - h) * smooth(f.r + 40, f.r, fd);
    } else if (g > 0) h -= crevasseDepth(x, z);
  }

  // High Camp's shelf and the glacier camp's
  if (z < -560) {
    const hc = FROST_AREAS.highCamp;
    h = level(h, x, z, hc.x - 26, hc.x + 26, hc.z - 22, hc.z + 22, smooth(140, 940, -hc.z) * 66 + 9, 34);
    const gc = FROST_AREAS.glacierCamp;
    h = level(h, x, z, gc.x - 22, gc.x + 22, gc.z - 18, gc.z + 18, smooth(140, 940, -gc.z) * 66 + 8, 30);
  }

  // the frozen river: it runs downhill to the north-west in a shallow valley
  if (z < -220 && x < 90) {
    const n = nearest(RIVER, x, z);
    if (n.d < 75) {
      const bed = 9 - (n.s / RIVER_LEN) * 7;
      const banks = bed + smooth(6, 14, n.d) * 2.4;
      h += (banks - h) * smooth(75, 14, n.d);
    }
  }

  // after the river, so its valley never wears a ramp into the cliffs
  h += cliffHeight(x, z, seed);

  // flat places to stand and build (never dipping under the sea ice)
  h = level(h, x, z, -56, 30, -28, 18, 2.6, 34);
  h = level(h, x, z, 196, 330, -74, 8, 1.8, 30);
  h = level(h, x, z, -390, -225, -165, -50, 5.2, 55);
  // the shore meets the ice without a wall
  return h * smooth(0, 7, d) + 0.02 * clamp01(d);
}

/** What the ground is made of, for the terrain's look, footsteps, wind drifts and building rules. */
export interface FrostSurface {
  /** 1 on sea ice */
  sea: number;
  /** 1 in the middle of a lead between floes */
  lead: number;
  /** 1 on the frozen river */
  river: number;
  /** 1 on glacier ice, the ice cliffs included */
  glacier: number;
}
export function frostSurface(x: number, z: number, seed: number, out?: FrostSurface): FrostSurface {
  const o = out ?? { sea: 0, lead: 0, river: 0, glacier: 0 };
  const d = coastZ(x, seed) - z;
  o.sea = smooth(1.2, -0.6, d);
  o.lead = d < -3 ? leadAt(x, z, seed) * smooth(-3, -9, d) * smooth(7, 12, Math.abs(z - ridgeZ(x))) : 0;
  o.river = z < -220 && x < 90 ? smooth(9, 6, nearest(RIVER, x, z).d) : 0;
  o.glacier = smooth(-1.5, 1.5, glacierEdge(x, z));
  if (z < -340 && z > -960 && x > -700 && x < 560)
    for (let i = 0; i < CLIFFS.length; i++)
      o.glacier = Math.max(o.glacier, smooth(7, 3, nearest(CLIFFS[i].line, x, z).d));
  return o;
}

const probe: FrostSurface = { sea: 0, lead: 0, river: 0, glacier: 0 };
/** Nothing can be built on sea ice (it breaks as the zone thaws) or on the river. */
export function frostUnbuildable(x: number, z: number, seed: number): boolean {
  const s = frostSurface(x, z, seed, probe);
  return s.sea > 0.5 || s.river > 0.5;
}
