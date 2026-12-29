/**
 * The ice sealing Frost Spine's buildings (Matt, 2026-12-25): the zone has to be restored far enough to melt it
 * before the player can get in, to pace the exploring. Pure data; render/ice.ts draws it and makes it solid.
 *
 * The Mast Station stays open (log 1), so does the sea barrier. Saltfall and the icebreaker open early, the Engine
 * Works (the Grapple pattern) in the middle and the two high camps late, all below the Vi the way downriver needs.
 * Grass Spreaders, Breathers, Solar Panels and Extractors are buildable from 0 Vi with what an Extractor digs, so
 * every threshold can always be reached.
 */
import { LANDMARK_BY_ID, type FrostLandmarkId } from './landmark-data';
import { worldToLocal } from './terrain';

/** One rounded mass of ice: centre and half sizes in the landmark's model space (+x east, +z south), and height. */
export interface IceBlock {
  lx: number;
  lz: number;
  hx: number;
  hz: number;
  h: number;
}

export interface IceSeal {
  id: FrostLandmarkId;
  /** what the messages call it */
  name: string;
  /** Frost Spine Vi at which it melts away */
  vi: number;
  blocks: IceBlock[];
}

const block = (lx: number, lz: number, hx: number, hz: number, h: number): IceBlock => ({
  lx,
  lz,
  hx,
  hz,
  h,
});

export const ICE_SEALS: readonly IceSeal[] = [
  {
    id: 'saltfall',
    name: 'Saltfall',
    vi: 60_000,
    blocks: [
      block(-26, -11, 4.9, 4.2, 5.8), // red house
      block(-12, 11, 5.5, 4.4, 5.8), // ochre house
      block(-2, -10.2, 4.7, 6.6, 5.8), // teal house and its snow tunnel
      block(-31, 12, 4.4, 4.2, 5.8), // blue house
      block(23, 1, 11.2, 7.6, 10), // cannery
    ],
  },
  {
    id: 'icebreaker',
    name: 'the icebreaker',
    vi: 60_000,
    // a pressure ridge up to the deck all round, heaped over the gangway: the upper works stand clear of it
    blocks: [block(0.5, 0, 31, 8.6, 4.6), block(-1.9, -11.4, 3, 6.4, 6.6)],
  },
  {
    id: 'lock_works',
    name: 'the Engine Works',
    vi: 300_000,
    blocks: [block(0, 8, 14.2, 9.4, 12.5), block(-19.5, 9, 7.2, 5.6, 5.8)],
  },
  {
    id: 'glacier_camp',
    name: 'the Glacier Camp',
    vi: 1_000_000,
    blocks: [
      block(-9, 3, 4.9, 4.9, 5.2),
      block(1.5, 7, 4.4, 4.4, 4.8),
      block(9.5, -0.5, 4.2, 4.2, 4.6),
      block(-0.8, -11.4, 5.6, 6.8, 6.4), // the ice-cave lab's mouth
    ],
  },
  {
    id: 'high_camp',
    name: 'High Camp',
    vi: 2_400_000,
    blocks: [
      block(-6, 4, 3.4, 3.4, 3.4),
      block(5.5, 5.5, 3.2, 3.2, 3.2),
      block(8, -3.5, 3, 3, 3.1),
      block(-3.2, -4.9, 2, 2, 3), // the chart box and the last log
    ],
  },
];

export const ICE_BY_ID = new Map<string, IceSeal>(ICE_SEALS.map((s) => [s.id, s]));

export const iceMelted = (seal: IceSeal, vi: number): boolean => vi + 1e-9 >= seal.vi;

/** The seal whose ice still covers world point (x, z) at this Vi, or null. `pad` widens the blocks. */
export function sealedAt(x: number, z: number, vi: number, pad = 0): IceSeal | null {
  for (const s of ICE_SEALS) {
    if (iceMelted(s, vi)) continue;
    const def = LANDMARK_BY_ID[s.id];
    const [lx, lz] = worldToLocal(def, x, z);
    for (const b of s.blocks)
      if (Math.abs(lx - b.lx) <= b.hx + pad && Math.abs(lz - b.lz) <= b.hz + pad) return s;
  }
  return null;
}
