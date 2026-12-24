/**
 * Dust Basin landmark layout. Pure data (no imports) so the terrain height function can flatten the ground under
 * each landmark. Model-local axes are the glTF ones: +y up, the Vault's airlock exit points +z.
 */
export type LandmarkId = 'vault' | 'annex' | 'lantern' | 'pumphouse' | 'bone_orchard' | 'launch_platform';

export interface LandmarkDef {
  id: LandmarkId;
  /** GLB under public/models/landmarks (without extension) */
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

export const LANDMARK_BY_ID = Object.fromEntries(LANDMARKS.map((l) => [l.id, l])) as Record<
  LandmarkId,
  LandmarkDef
>;

/** Where the player wakes: inside the Vault, in front of cryo bay 7 (east wall, south end), facing the aisle. */
export const SPAWN = { x: 1.9, z: 2.6, yawRad: Math.PI };

/** Vault interior (hall, airlock chamber and the Annex) in model-local metres: always breathable, needs no power. */
export function inVaultAir(lx: number, lz: number): boolean {
  return (lx > -4.7 && lx < 4.7 && lz > -4.6 && lz < 7.4) || inAnnex(lx, lz);
}
/** The Vault Annex room behind the blast door in the hall's north wall (model-local metres). */
export const inAnnex = (lx: number, lz: number): boolean => lx > -5 && lx < 0.6 && lz > -11 && lz <= -4.6;
