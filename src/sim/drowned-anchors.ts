/**
 * Where the Grapple bites in the Drowned City: on the east tower (from the west roof or from the water) and up
 * through the floors of the Signal Tower. Written as in the model scripts (art/tools/dc_towers.py, dc_signal.py):
 * x east, y north, z up from the building's floor level.
 */
import { LANDMARK_BY_ID, type DrownedLandmarkId } from './landmark-data';

type Spot = { x: number; y: number; z: number };

export interface DrownedAnchor {
  id: string;
  /** the post's foot */
  base: Spot;
  /** how far toward the lip the post's boom holds its ring: past the edge */
  reach: number;
  /** just out from the post, past the edge, where the line clears it */
  lip: Spot;
  /** feet, after reeling up */
  top: Spot;
  /** feet, after lowering */
  foot: Spot;
  /** how far below the post the line can be fired from (the range alone would reach through a floor) */
  rise?: number;
}

/** A point of a building's model in the world (game axes). */
function at(id: DrownedLandmarkId, x: number, y: number, z: number): Spot {
  const l = LANDMARK_BY_ID[id];
  return { x: l.x + x, y: l.level! + z + 0.02, z: l.z - y };
}

/** A post by the hole in a Signal Tower floor: the post is `toward` metres (north +) of the hole's centre. */
function hatch(id: string, floor: number, below: number, holeY: number, toward: number): DrownedAnchor {
  const postY = holeY + toward * 1.75;
  return {
    id,
    base: at('signal_tower', 0, postY, floor),
    // over the hole, but clear of the line up its middle
    reach: 1.1,
    lip: at('signal_tower', 0, holeY, floor + 1.6),
    top: at('signal_tower', 0, postY + toward * 1.8, floor),
    foot: at('signal_tower', 0, holeY, below),
    rise: 22,
  };
}

export const DROWNED_ANCHORS: DrownedAnchor[] = [
  // the east tower's roof, fired from the west tower's
  {
    id: 'tower_roof',
    base: at('twin_towers', 10.9, -6, 24),
    reach: 1.6,
    lip: at('twin_towers', 9.3, -6, 25.6),
    top: at('twin_towers', 12.9, -6, 24),
    foot: at('twin_towers', -9.4, 0.2, 19.5),
  },
  // its balcony, fired from a boat
  {
    id: 'tower_balcony',
    base: at('twin_towers', 8.5, -6, 17),
    reach: 0.9,
    lip: at('twin_towers', 6.8, -6, 18.6),
    top: at('twin_towers', 9.7, -6, 17),
    foot: at('twin_towers', 5.6, -6, 0),
  },
  // up the Signal Tower: the first landing to the second, to the third, to the lamp room
  hatch('signal_35', 35, 17, 2.2, -1),
  hatch('signal_53', 53, 35, -2.0, 1),
  hatch('signal_70', 70, 53, 2.0, -1),
];
