import type { ZoneId } from './zone';

/**
 * Landmark layout for both zones (Frost Spine's list is at the end). Dust Basin: Pure data, so the terrain height function can flatten the ground under
 * each landmark. Model-local axes are the glTF ones: +y up, the Vault's airlock exit points +z.
 */
export type BasinLandmarkId =
  'vault' | 'annex' | 'lantern' | 'pumphouse' | 'bone_orchard' | 'launch_platform';
export type FrostLandmarkId =
  'mast_station' | 'lock_works' | 'icebreaker' | 'saltfall' | 'glacier_camp' | 'high_camp';
export type LandmarkId = BasinLandmarkId | FrostLandmarkId;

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

/**
 * Frost Spine landmarks (the map plan), owned by the buildings and lore work. The ground is levelled under each
 * footprint (sim/terrain.ts), and rocks, finds and the compass treat them like the basin's.
 */
export const FROST_LANDMARKS: LandmarkDef[] = [
  { id: 'mast_station', glb: '', x: 19, z: -6, rot: 0, foot: { x0: -6, x1: 6, z0: -5, z1: 5 }, fall: 8 },
  { id: 'lock_works', glb: '', x: 406, z: -34, rot: 0, foot: { x0: -34, x1: 34, z0: -34, z1: 28 }, fall: 20 },
  { id: 'icebreaker', glb: '', x: 278, z: 136, rot: 0, foot: { x0: -80, x1: 85, z0: -18, z1: 18 }, fall: 6 },
  { id: 'saltfall', glb: '', x: -296, z: -100, rot: 0, foot: { x0: -40, x1: 44, z0: -30, z1: 30 }, fall: 20 },
  {
    id: 'glacier_camp',
    glb: '',
    x: -80,
    z: -620,
    rot: 0,
    foot: { x0: -18, x1: 18, z0: -14, z1: 14 },
    fall: 16,
  },
  {
    id: 'high_camp',
    glb: '',
    x: -325,
    z: -905,
    rot: 0,
    foot: { x0: -14, x1: 14, z0: -12, z1: 12 },
    fall: 16,
  },
];

export const landmarksOf = (zone: ZoneId): LandmarkDef[] => (zone === 'frost' ? FROST_LANDMARKS : LANDMARKS);

export const LANDMARK_BY_ID = Object.fromEntries(
  [...LANDMARKS, ...FROST_LANDMARKS].map((l) => [l.id, l]),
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
    const r = Math.hypot(l.foot.x1 - l.foot.x0, l.foot.z1 - l.foot.z0) / 2 + 3;
    return dx * dx + dz * dz < r * r;
  });
}
