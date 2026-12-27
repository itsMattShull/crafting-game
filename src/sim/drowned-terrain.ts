/**
 * Drowned City ground (the "Regrowth: Drowned City map and arrival" plan): a sunken city about 1.5 km across. You
 * land on a raised ferry yard in the south-east; Lowmarket's blocks lie west of it, Downtown's towers north-west, the
 * old Signal Tower stands alone in a dock basin, a sea wall with open gates closes the west, and hills close the north,
 * east and south. The thawed river runs in from the south-east past the yard to the sea gates, and a canal branches
 * north-west through Downtown.
 *
 * Axes match the compass: east is +x, north is -z, the Ark lands at (0, 0). Heights are world Y with high tide at the
 * start at 0 (sim/drowned-water.ts lowers it). Pure functions of (x, z, seed).
 */
import { fbm } from './noise';

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
/** Smoothstep from a to b (a may be greater than b, for falling edges). */
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export interface DrownedArea {
  x: number;
  z: number;
  /** rough radius in metres */
  r: number;
}
/** Named places of the map plan, for spawns, chests, resources and objectives. */
export const DROWNED_AREAS = {
  landing: { x: 0, z: 0, r: 10 },
  /** the supply crate, under its lamp about 10 m from the Ark */
  crate: { x: 10.3, z: -4.6, r: 1.5 },
  /** flat ground west of the Ark for the first base */
  buildGround: { x: -60, z: -24, r: 30 },
  platform: { x: -64, z: 28, r: 12 },
  slip: { x: -38, z: 56, r: 10 },
  lowmarket: { x: -300, z: -60, r: 180 },
  glasshouse: { x: 330, z: -380, r: 45 },
  downtown: { x: -390, z: -370, r: 200 },
  locks: { x: -740, z: 230, r: 60 },
  gatehouse: { x: -734, z: 165, r: 30 },
  signalTower: { x: -648, z: -692, r: 95 },
} satisfies Record<string, DrownedArea>;

/**
 * The eight walk-in buildings' footprints (game x/z centre, half sizes, floor height). The buildings work owns their
 * models and landmark entries; shells, rubble and finds keep off these.
 */
export interface DrownedSite {
  id: string;
  x: number;
  z: number;
  hx: number;
  hz: number;
  floor: number;
}
export const DROWNED_SITES: readonly DrownedSite[] = [
  { id: 'ferry_hall', x: 48, z: -33, hx: 24, hz: 15, floor: 5 },
  { id: 'lowmarket', x: -262, z: -22, hx: 34, hz: 28, floor: -4 },
  { id: 'glasshouse', x: 336, z: -380, hx: 44, hz: 26, floor: 40 },
  { id: 'exchange', x: -347, z: -369, hx: 30, hz: 28, floor: -16 },
  { id: 'station', x: -206, z: -441, hx: 58, hz: 24, floor: -16 },
  { id: 'towers', x: -440, z: -455, hx: 30, hz: 20, floor: -10 },
  { id: 'gatehouse', x: -734, z: 165, hx: 26, hz: 26, floor: -8 },
  { id: 'signal_tower', x: -648, z: -692, hx: 18, hz: 18, floor: -14 },
];
/** The walk-in buildings' own plank walk up to the viaduct. */
export const PLANK_STRIP = { x0: -266, x1: -258, z0: -72, z1: -50 };

/** Inside (or within `pad` m of) a walk-in building's footprint. */
export function nearSite(x: number, z: number, pad = 0): boolean {
  for (const s of DROWNED_SITES)
    if (Math.abs(x - s.x) < s.hx + pad && Math.abs(z - s.z) < s.hz + pad) return true;
  return (
    x > PLANK_STRIP.x0 - pad &&
    x < PLANK_STRIP.x1 + pad &&
    z > PLANK_STRIP.z0 - pad &&
    z < PLANK_STRIP.z1 + pad
  );
}

// ---- lines --------------------------------------------------------------------------------------
type Line = readonly (readonly [number, number])[];
/** The thawed river, from Frost Spine in the south-east out through the sea gates. */
export const RIVER: Line = [
  [560, 330],
  [420, 250],
  [260, 175],
  [90, 130],
  [-90, 125],
  [-300, 165],
  [-520, 215],
  [-760, 240],
  [-1010, 245],
];
/** The canal from the river up through Downtown to the Signal Tower's dock. */
export const CANAL: Line = [
  [-90, 125],
  [-150, -60],
  [-190, -200],
  [-330, -270],
  [-520, -400],
  [-600, -560],
  [-640, -640],
];
/** The sea wall, south to north: the sea is west of it. */
export const WALL: Line = [
  [-770, 470],
  [-775, 300],
  [-765, 180],
  [-790, -60],
  [-800, -330],
  [-770, -560],
  [-735, -760],
  [-690, -900],
];
/** Top of the sea wall's walkway. */
export const WALL_TOP = 6;
/** The gates standing open in the wall: z from a to b. */
export const GATE = { z0: 205, z1: 285 };
/** The viaduct from the yard over the canal to the edge of Downtown: deck top and width. */
export const VIADUCT: Line = [
  [-105, -30],
  [-150, -48],
  [-250, -70],
  [-330, -120],
  [-362, -200],
  [-425, -268],
];
export const VIADUCT_Y = 5.4;
export const VIADUCT_W = 9;
/** The stone causeway from the yard up to Glasshouse Hill. */
export const CAUSEWAY: Line = [
  [62, -55],
  [150, -122],
  [220, -215],
  [275, -302],
  [318, -346],
];
export const CAUSEWAY_W = 9;

/** x of the sea wall at z. */
export function wallX(z: number): number {
  if (z >= WALL[0][1]) return WALL[0][0];
  for (let i = 1; i < WALL.length; i++)
    if (z >= WALL[i][1]) {
      const [ax, az] = WALL[i - 1];
      const [bx, bz] = WALL[i];
      return bx + ((z - bz) / (az - bz)) * (ax - bx);
    }
  return WALL[WALL.length - 1][0];
}

const hit = { d: 0, s: 0 };
/** Distance to a polyline and the distance along it (scratch result, reused). */
export function alongLine(line: Line, x: number, z: number) {
  let best = 1e18;
  let along = 0;
  let run = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const ax = line[i][0];
    const az = line[i][1];
    const vx = line[i + 1][0] - ax;
    const vz = line[i + 1][1] - az;
    const len2 = vx * vx + vz * vz;
    const t = clamp01(((x - ax) * vx + (z - az) * vz) / len2);
    const dx = x - ax - vx * t;
    const dz = z - az - vz * t;
    const d2 = dx * dx + dz * dz;
    const len = Math.sqrt(len2);
    if (d2 < best) {
      best = d2;
      along = run + len * t;
    }
    run += len;
  }
  hit.d = Math.sqrt(best);
  hit.s = along;
  return hit;
}
const dist = (line: Line, x: number, z: number) => alongLine(line, x, z).d;

/** The ferry yard: the landing, the build ground and the terminal hall, 5 m above the highest tide. */
export const YARD = { x0: -105, x1: 78, z0: -58, z1: 50, y: 5 };
/** The ferry slipway: from the yard's south edge down the bank to the river bed, so boats are reached at any level. */
export const SLIP = { x0: -48, x1: -28, z0: 50, z1: 112, y1: -19.5 };
/** The flat top of Glasshouse Hill. */
export const HILLTOP = { x: 336, z: -380, hx: 52, hz: 34, y: 40 };

const inRect = (x: number, z: number, x0: number, x1: number, z0: number, z1: number) =>
  x > x0 && x < x1 && z > z0 && z < z1;
/** Signed-free distance to a rectangle (0 inside). */
const rectDist = (x: number, z: number, x0: number, x1: number, z0: number, z1: number) =>
  Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));

/** How much of the ground at (x, z) is the zone's hill rim (0 in the city). */
export function hillRim(x: number, z: number, seed: number): number {
  const n = -z;
  const wob = fbm(x * 0.006, z * 0.006, seed + 301, 3);
  const north = smooth(560, 860, n + wob * 120 + 0.22 * (x + 200));
  const east = smooth(170, 470, x + wob * 110 + 0.12 * n);
  const south = smooth(-265, -440, n + wob * 60 + 0.12 * x);
  const rim = 1 - (1 - north) * (1 - east) * (1 - south);
  return rim * (0.85 * smooth(-560, -330, x) + 0.15 * smooth(-770, -560, x));
}

/** Where Downtown's streets sink below Lowmarket's: 0 outside, 1 in the middle of it. */
const downtownDip = (x: number, z: number) =>
  smooth(0.15, 0.75, Math.exp(-((((x + 400) / 250) ** 2 + ((z + 380) / 210) ** 2) ** 2)));

export function drownedHeight(x: number, z: number, seed: number): number {
  const west = wallX(z);
  // the sea outside the wall
  if (x < west) {
    const out = west - x;
    return -16 - 8 * smooth(0, 150, out) + fbm(x * 0.02, z * 0.02, seed + 303, 3) * 2;
  }
  // street level: Lowmarket at -4, Downtown at -10, with only a little unevenness underfoot
  let h = -4 - 6.3 * downtownDip(x, z) + fbm(x * 0.05, z * 0.05, seed + 305, 2) * 0.18;
  const rim = hillRim(x, z, seed);
  if (rim > 0) {
    const n1 = fbm(x * 0.005, z * 0.005, seed + 307, 4);
    const n2 = 1 - Math.abs(fbm(x * 0.014, z * 0.014, seed + 309, 3));
    h += rim * 95 * (0.82 + 0.7 * n1 + 0.22 * n2 * n2);
    h += rim * fbm(x * 0.05, z * 0.05, seed + 311, 3) * 2.6;
  }
  // Glasshouse Hill: a rounded hill with a flat top for the glasshouse
  {
    const d2 = ((x - HILLTOP.x) / 120) ** 2 + ((z - HILLTOP.z) / 100) ** 2;
    if (d2 < 5) {
      const hill = -4 + 46 * Math.exp(-d2) + fbm(x * 0.03, z * 0.03, seed + 313, 3) * 2;
      h = Math.max(h, hill);
      const fd = rectDist(
        x,
        z,
        HILLTOP.x - HILLTOP.hx,
        HILLTOP.x + HILLTOP.hx,
        HILLTOP.z - HILLTOP.hz,
        HILLTOP.z + HILLTOP.hz,
      );
      if (fd < 34) h += (HILLTOP.y - h) * smooth(34, 0, fd);
    }
  }
  // the Signal Tower's old dock basin
  {
    const d = Math.hypot(x - DROWNED_AREAS.signalTower.x, z - DROWNED_AREAS.signalTower.z);
    if (d < 95) h = Math.min(h, -14 + 22 * smooth(38, 95, d));
  }
  // the river and the canal, cut down to the bed that keeps water at every drain step
  {
    const dr = dist(RIVER, x, z);
    const dc = dist(CANAL, x, z);
    const carve = Math.max(smooth(52, 30, dr), smooth(24, 14, dc));
    if (carve > 0) h = h * (1 - carve) + Math.min(h, -21) * carve;
  }
  // the causeway: an embankment rising from the yard to the hill
  {
    const c = alongLine(CAUSEWAY, x, z);
    if (c.d < CAUSEWAY_W) {
      const top = causewayY(c.s);
      if (top > h) h += (top - h) * smooth(CAUSEWAY_W, CAUSEWAY_W * 0.55, c.d);
    }
  }
  // the ferry yard, its edges a steep quay (the wall meshes cover them)
  {
    const d = rectDist(x, z, YARD.x0, YARD.x1, YARD.z0, YARD.z1);
    if (d < 1.2) h += (YARD.y - h) * smooth(1.2, 0, d);
  }
  // the slipway down to the river
  if (inRect(x, z, SLIP.x0 - 1.2, SLIP.x1 + 1.2, SLIP.z0, SLIP.z1 + 8)) {
    const top = slipY(z);
    const d = Math.max(SLIP.x0 - x, 0, x - SLIP.x1);
    if (top > h || d === 0) h += (top - h) * smooth(1.2, 0, d) * smooth(SLIP.z1 + 8, SLIP.z1, z);
  }
  return h;
}

/** Height of the causeway's top, `s` metres along it from the yard. */
export function causewayY(s: number): number {
  return 5 + 35 * smooth(150, 320, s);
}
/** Height of the slipway at z. */
export function slipY(z: number): number {
  const t = clamp01((z - SLIP.z0) / (SLIP.z1 - SLIP.z0));
  return YARD.y + (SLIP.y1 - YARD.y) * t;
}

// ---- street grid ----------------------------------------------------------------------------------
/**
 * A district's street grid, in map terms (x, n = -z): centred on (cx, cn), an ellipse rx by rn, turned by `ang`
 * degrees, with blocks `bw` by `bn` metres between streets `street` wide. The shells (sim/drowned-city.ts) stand in
 * the blocks and the ground is paved between them.
 */
export interface District {
  id: 'downtown' | 'lowmarket' | 'westside' | 'northgate';
  cx: number;
  cn: number;
  rx: number;
  rn: number;
  ang: number;
  bw: number;
  bn: number;
  street: number;
  /** building height range in metres */
  hmin: number;
  hmax: number;
  towers: boolean;
  seed: number;
  /** share of plots that hold a building */
  fill: number;
}
export const DISTRICTS: readonly District[] = [
  {
    id: 'downtown',
    cx: -400,
    cn: 375,
    rx: 235,
    rn: 190,
    ang: 24,
    bw: 74,
    bn: 64,
    street: 17,
    hmin: 16,
    hmax: 92,
    towers: true,
    seed: 5,
    fill: 0.84,
  },
  {
    id: 'lowmarket',
    cx: -245,
    cn: 40,
    rx: 165,
    rn: 170,
    ang: -9,
    bw: 46,
    bn: 38,
    street: 10,
    hmin: 7,
    hmax: 12,
    towers: false,
    seed: 3,
    fill: 0.9,
  },
  {
    id: 'westside',
    cx: -540,
    cn: 40,
    rx: 200,
    rn: 230,
    ang: 6,
    bw: 50,
    bn: 42,
    street: 11,
    hmin: 6,
    hmax: 13,
    towers: false,
    seed: 8,
    fill: 0.75,
  },
  {
    id: 'northgate',
    cx: -55,
    cn: 300,
    rx: 160,
    rn: 195,
    ang: 3,
    bw: 48,
    bn: 40,
    street: 11,
    hmin: 6,
    hmax: 12,
    towers: false,
    seed: 11,
    fill: 0.72,
  },
];

/** (x, z) in a district's grid coordinates, and how far into the district it is (< 1 inside). */
export function districtCoords(d: District, x: number, z: number): { u: number; v: number; e: number } {
  const a = (d.ang * Math.PI) / 180;
  const dx = x - d.cx;
  const dn = -z - d.cn;
  return {
    u: dx * Math.cos(a) + dn * Math.sin(a),
    v: -dx * Math.sin(a) + dn * Math.cos(a),
    e: (dx / d.rx) ** 2 + (dn / d.rn) ** 2,
  };
}
/** And back: grid coordinates to world (x, z). */
export function districtPoint(d: District, u: number, v: number): [number, number] {
  const a = (d.ang * Math.PI) / 180;
  return [d.cx + u * Math.cos(a) - v * Math.sin(a), -(d.cn + u * Math.sin(a) + v * Math.cos(a))];
}

/** 0..1: how much of (x, z) is paved roadway between blocks (with a soft kerb edge). */
export function streetAt(x: number, z: number): number {
  let best = 0;
  for (const d of DISTRICTS) {
    const { u, v, e } = districtCoords(d, x, z);
    if (e > 1.15) continue;
    const fu = ((u % d.bw) + d.bw) % d.bw;
    const fv = ((v % d.bn) + d.bn) % d.bn;
    // distance into the road from the nearer kerb (negative on a block)
    const into = Math.max(Math.min(fu, d.street - fu), Math.min(fv, d.street - fv));
    const road = smooth(-0.6, 0.6, into) * smooth(1.15, 0.95, e);
    if (road > best) best = road;
  }
  return best;
}

/** What the ground is made of, for the terrain's look, footsteps and props. */
export interface DrownedSurface {
  /** 1 on roadway between blocks */
  street: number;
  /** 1 on the concrete yard, slipway and causeway */
  paved: number;
  /** 1 on the river, canal, dock and sea beds */
  bed: number;
  /** 1 on the city floor that was underwater at the start (silt, weed), 0 on hills and dry ground */
  flooded: number;
}
export function drownedSurface(x: number, z: number, h: number, out?: DrownedSurface): DrownedSurface {
  const o = out ?? { street: 0, paved: 0, bed: 0, flooded: 0 };
  const yard = smooth(0.8, 0, rectDist(x, z, YARD.x0, YARD.x1, YARD.z0, YARD.z1));
  const slip = smooth(0.8, 0, rectDist(x, z, SLIP.x0, SLIP.x1, SLIP.z0, SLIP.z1));
  const cause = smooth(CAUSEWAY_W * 0.6, CAUSEWAY_W * 0.45, dist(CAUSEWAY, x, z));
  o.paved = Math.max(yard, slip, cause);
  const seaward = x < wallX(z);
  o.bed = seaward
    ? 1
    : Math.max(
        smooth(48, 36, dist(RIVER, x, z)),
        smooth(22, 15, dist(CANAL, x, z)),
        smooth(60, 40, Math.hypot(x - DROWNED_AREAS.signalTower.x, z - DROWNED_AREAS.signalTower.z)),
      ) *
      (1 - o.paved);
  o.street = seaward ? 0 : streetAt(x, z) * (1 - o.paved) * (1 - o.bed) * smooth(2, -1, h);
  o.flooded = smooth(1.5, -0.5, h) * (1 - o.paved);
  return o;
}

const probe: DrownedSurface = { street: 0, paved: 0, bed: 0, flooded: 0 };
/** Somewhere loose finds, rubble and caches can lie: not on a water bed, a walk-in site or steep ground. */
export function drownedOpenGround(x: number, z: number, h: number): boolean {
  if (x < wallX(z) + 6 || nearSite(x, z, 2)) return false;
  return drownedSurface(x, z, h, probe).bed < 0.3;
}
