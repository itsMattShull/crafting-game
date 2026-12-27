import type { ZoneId } from './zone';

/**
 * Landmark layout for both zones (Frost Spine's list is at the end). Dust Basin: Pure data, so the terrain height function can flatten the ground under
 * each landmark. Model-local axes are the glTF ones: +y up, the Vault's airlock exit points +z.
 */
export type BasinLandmarkId =
  'vault' | 'annex' | 'lantern' | 'pumphouse' | 'bone_orchard' | 'launch_platform';
export type FrostLandmarkId =
  | 'mast_station'
  | 'lock_works'
  | 'sea_barrier'
  | 'icebreaker'
  | 'saltfall'
  | 'road_bridge'
  | 'glacier_camp'
  | 'high_camp';
export type DrownedLandmarkId =
  | 'ferry_terminal'
  | 'lowmarket'
  | 'glasshouse'
  | 'exchange'
  | 'central_station'
  | 'twin_towers'
  | 'gatehouse'
  | 'signal_tower';
export type LandmarkId = BasinLandmarkId | FrostLandmarkId | DrownedLandmarkId;

export interface LandmarkDef {
  id: LandmarkId;
  /** GLB under public/models/landmarks (without extension); empty while there is no model yet */
  glb: string;
  /** optional dressing GLB (rocks around the site) placed with the same transform */
  extra?: string[];
  x: number;
  z: number;
  /** yaw in radians (three.js convention) */
  rot: number;
  /** model-local footprint rectangle the ground is levelled under */
  foot: { x0: number; x1: number; z0: number; z1: number };
  /** ground blends back to natural over this many metres */
  fall: number;
  /** another landmark that shares this one's pad height and transform (the Annex is part of the Vault) */
  sameAs?: LandmarkId;
  /** a fixed pad height, for models built to meet a known level (sea ice, the river, the harbour) */
  level?: number;
  /** model-local rectangles kept clear of building and scatter, where the whole footprint is too much */
  keep?: { x0: number; x1: number; z0: number; z1: number }[];
  /** how far the model reaches from (x, z), when the footprint does not say */
  reach?: number;
  /** a structure on the way rather than a place: no "You reached" or compass mark */
  minor?: boolean;
  /** world (x, z) the compass and visits use, when the model's origin is not the place itself */
  mark?: [number, number];
}

export const LANDMARKS: LandmarkDef[] = [
  {
    id: 'vault',
    glb: 'lm_vault_bay7',
    x: 0,
    z: 0,
    rot: 0,
    foot: { x0: -6.2, x1: 7.4, z0: -6, z1: 10 },
    fall: 12,
  },
  {
    id: 'annex',
    glb: 'lm_vault_annex',
    x: 0,
    z: 0,
    rot: 0,
    foot: { x0: -6.4, x1: 2.9, z0: -12.4, z1: -4 },
    fall: 12,
    sameAs: 'vault',
  },
  {
    id: 'lantern',
    glb: 'lm_lantern',
    extra: ['lm_lantern_surroundings'],
    // 900 m out (opening-hour design), on high ground left of the airlock's view so it is seen on the way out;
    // the door faces the Vault
    x: -366,
    z: 822,
    rot: Math.atan2(366, -822),
    foot: { x0: -13, x1: 15, z0: -10, z1: 12 },
    fall: 16,
  },
  {
    id: 'pumphouse',
    glb: 'lm_pumphouse',
    extra: ['lm_pumphouse_surroundings', 'lm_pumphouse_rimeplug'],
    x: -330,
    z: 190,
    rot: Math.PI * 0.5,
    foot: { x0: -20, x1: 25, z0: -12, z1: 15 },
    fall: 18,
  },
  {
    id: 'bone_orchard',
    glb: 'lm_bone_orchard',
    extra: ['lm_bone_orchard_surroundings'],
    x: 360,
    z: 300,
    rot: -Math.PI * 0.35,
    foot: { x0: -20, x1: 20, z0: -12, z1: 12 },
    fall: 18,
  },
  {
    id: 'launch_platform',
    glb: 'lm_launch_platform',
    x: -120,
    z: -520,
    rot: 0,
    foot: { x0: -16, x1: 18, z0: -14, z1: 15 },
    fall: 20,
  },
];

/** Small keep-clear squares along a line, for a structure too long and slanted for one rectangle. */
function along(points: [number, number][], half: number) {
  const out: { x0: number; x1: number; z0: number; z1: number }[] = [];
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1]!;
    const [bx, bz] = points[i]!;
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / half);
    for (let k = 0; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n;
      const z = az + ((bz - az) * k) / n;
      out.push({ x0: x - half, x1: x + half, z0: z - half, z1: z + half });
    }
  }
  return out;
}

/**
 * Frost Spine landmarks (the map plan), owned by the buildings and lore work. The ground is levelled under each
 * footprint (sim/terrain.ts), and rocks, finds and the compass treat them like the basin's.
 */
export const FROST_LANDMARKS: LandmarkDef[] = [
  {
    // the origin is the landing deck the Ark stands on; the hut is to the north-east and the mast to the north
    id: 'mast_station',
    glb: 'fs_mast',
    x: 0,
    z: 0,
    rot: 0,
    foot: { x0: -13, x1: 35, z0: -36, z1: 13 },
    fall: 8,
    mark: [19, -15],
    keep: [
      { x0: -11, x1: 11, z0: -11, z1: 11 },
      { x0: 12, x1: 27, z0: -20, z1: -10 },
      { x0: -3, x1: 6, z0: -30, z1: -22 },
      { x0: 27, x1: 36, z0: -7, z1: 1 },
    ],
  },
  {
    id: 'lock_works',
    glb: 'fs_works',
    x: 405,
    z: -35,
    rot: 0,
    foot: { x0: -31, x1: 16, z0: -25, z1: 19 },
    fall: 20,
    level: 1.8,
  },
  {
    // runs 320 m south-east over the sea ice from its shore end
    id: 'sea_barrier',
    glb: 'fs_barrier',
    x: 397,
    z: -8,
    rot: 0,
    foot: { x0: -6, x1: 6, z0: -6, z1: 6 },
    fall: 4,
    level: 1.8,
    reach: 330,
    minor: true,
    keep: along(
      [
        [0, 0],
        [58, 134],
        [93, 304],
      ],
      7,
    ),
  },
  {
    id: 'icebreaker',
    glb: 'fs_icebreaker',
    x: 278,
    z: 136,
    rot: 0,
    foot: { x0: -30, x1: 30, z0: -18, z1: 18 },
    fall: 6,
    level: 0,
  },
  {
    id: 'saltfall',
    glb: 'fs_saltfall',
    x: -296,
    z: -100,
    rot: 0,
    foot: { x0: -42, x1: 36, z0: -24, z1: 20 },
    fall: 20,
  },
  {
    // origin on the river ice under mid-span; the deck meets both banks
    id: 'road_bridge',
    glb: 'fs_bridge',
    x: -22,
    z: -334.7,
    rot: 0.2403,
    foot: { x0: -5, x1: 5, z0: -20, z1: 20 },
    fall: 0,
    level: 8.72,
    minor: true,
  },
  {
    id: 'glacier_camp',
    glb: 'fs_camp',
    x: -80,
    z: -620,
    rot: 0,
    foot: { x0: -17, x1: 17, z0: -18, z1: 14 },
    fall: 16,
  },
  {
    id: 'high_camp',
    glb: 'fs_highcamp',
    x: -325,
    z: -905,
    rot: 0,
    foot: { x0: -15, x1: 14, z0: -12, z1: 12 },
    fall: 16,
  },
];

/** A rectangle `hx` by `hz` either side of a model's origin. */
const around = (hx: number, hz: number) => ({ x0: -hx, x1: hx, z0: -hz, z1: hz });

/**
 * Drowned City landmarks: the walk-in buildings, owned by the buildings and lore work (footprints in
 * sim/drowned-terrain.ts `DROWNED_SITES`, models from art/tools/dc_*.py).
 */
export const DROWNED_LANDMARKS: LandmarkDef[] = [
  {
    // the origin is the Ark's landing; the hall stands east of it on the ferry yard
    id: 'ferry_terminal',
    glb: 'dc_ferry',
    x: 0,
    z: 0,
    rot: 0,
    foot: { x0: 24, x1: 72, z0: -48, z1: -18 },
    fall: 1,
    level: 5,
    mark: [48, -33],
  },
  {
    id: 'lowmarket',
    glb: 'dc_lowmarket',
    x: -262,
    z: -22,
    rot: 0,
    foot: around(34, 28),
    fall: 4,
    level: -4,
    // the plank walk up to the viaduct runs north out of the footprint
    keep: [around(34, 28), { x0: -4, x1: 4, z0: -52, z1: -28 }],
  },
  {
    id: 'glasshouse',
    glb: 'dc_glasshouse',
    x: 336,
    z: -380,
    rot: 0,
    foot: around(44, 26),
    fall: 8,
    level: 40,
  },
  {
    // the vault floor lies six metres under the street; the building carries its own street deck
    id: 'exchange',
    glb: 'dc_exchange',
    x: -347,
    z: -369,
    rot: 0,
    foot: around(26, 24),
    fall: 2,
    level: -16,
  },
  {
    id: 'central_station',
    glb: 'dc_station',
    x: -206,
    z: -441,
    rot: 0,
    foot: around(55.5, 21.5),
    fall: 2,
    level: -16,
  },
  {
    id: 'twin_towers',
    glb: 'dc_towers',
    x: -440,
    z: -455,
    rot: 0,
    foot: around(30, 20),
    fall: 4,
    level: -10,
  },
  {
    // the lock pool beside the sea wall; its footbridge reaches the wall's walkway
    id: 'gatehouse',
    glb: 'dc_gatehouse',
    x: -734,
    z: 165,
    rot: 0,
    foot: around(26, 26),
    fall: 4,
    level: -8,
  },
  {
    id: 'signal_tower',
    glb: 'dc_signal',
    x: -648,
    z: -692,
    rot: 0,
    foot: around(18, 18),
    fall: 8,
    level: -14,
  },
];

export const landmarksOf = (zone: ZoneId): LandmarkDef[] =>
  zone === 'frost' ? FROST_LANDMARKS : zone === 'drowned' ? DROWNED_LANDMARKS : LANDMARKS;

export const LANDMARK_BY_ID = Object.fromEntries(
  [...LANDMARKS, ...FROST_LANDMARKS, ...DROWNED_LANDMARKS].map((l) => [l.id, l]),
) as Record<LandmarkId, LandmarkDef>;

/** Where the player wakes: inside the Vault, in front of cryo bay 7 (east wall, south end), facing the aisle. */
export const SPAWN = { x: 1.9, z: 2.6, yawRad: Math.PI };

/** Vault interior (hall, airlock chamber and the Annex) in model-local metres: always breathable, needs no power. */
export function inVaultAir(lx: number, lz: number): boolean {
  return (lx > -4.7 && lx < 4.7 && lz > -4.6 && lz < 7.4) || inAnnex(lx, lz);
}
/** The Vault Annex room behind the blast door in the hall's north wall (model-local metres). */
export const inAnnex = (lx: number, lz: number): boolean => lx > -5 && lx < 0.6 && lz > -11 && lz <= -4.6;

// Keep a clear lane of sight from the airlock to the Lantern: no trees or big rocks in it, so the lighthouse is the
// first thing the player sees on stepping out (Matt, 2026-12-17)
const LANE = (() => {
  const l = LANDMARK_BY_ID.lantern;
  const ox = 0;
  const oz = 12;
  const len = Math.hypot(l.x - ox, l.z - oz);
  return { ox, oz, ux: (l.x - ox) / len, uz: (l.z - oz) / len, reach: 320 };
})();
export function inLanternLane(x: number, z: number): boolean {
  const dx = x - LANE.ox;
  const dz = z - LANE.oz;
  const along = dx * LANE.ux + dz * LANE.uz;
  if (along < 4 || along > LANE.reach) return false;
  return Math.abs(dx * LANE.uz - dz * LANE.ux) < 5 + along * 0.035;
}

/** True within a landmark's footprint plus 3 m (props, rocks and Nursery trees keep out). */
export function nearLandmark(x: number, z: number, zone: ZoneId = 'basin'): boolean {
  return landmarksOf(zone).some((l) => {
    const dx = x - l.x;
    const dz = z - l.z;
    // the later zones' places are long or spread out: keep clear of the buildings, not a circle round them
    if (zone !== 'basin') {
      const cos = Math.cos(l.rot);
      const sin = Math.sin(l.rot);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      return (l.keep ?? [l.foot]).some(
        (k) => lx > k.x0 - 2 && lx < k.x1 + 2 && lz > k.z0 - 2 && lz < k.z1 + 2,
      );
    }
    const r = Math.hypot(l.foot.x1 - l.foot.x0, l.foot.z1 - l.foot.z0) / 2 + 3;
    return dx * dx + dz * dz < r * r;
  });
}
