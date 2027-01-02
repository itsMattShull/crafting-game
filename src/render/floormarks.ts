import { footprint, type Structure } from '../sim/build';

/**
 * Lays ground markings (radius rings, nearby-storage outlines) over building floors. A marking draped on the terrain
 * lies in nearly the same plane as a floor slab and flickers, so whatever part of it is inside a building is cut out
 * and drawn flat, clear above that floor.
 */
export interface Floor {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** top of the floor slab */
  y: number;
}

/** Height of a marking above a floor: over the thickest thing built into one (the airlock's 7 cm plate). */
export const FLOOR_LIFT = 0.09;

export const floorsOf = (structures: readonly Structure[]): Floor[] =>
  structures.map((s) => ({ ...footprint(s), y: s.y }));

type V = [number, number, number];
/** axis (0 = x, 2 = z), edge, and which way is inside (1: above the edge, -1: below it) */
type Edge = [0 | 2, number, 1 | -1];

/** The part of a convex polygon on one side of an edge. */
function clip(poly: V[], [axis, at, side]: Edge): V[] {
  const out: V[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = (a[axis] - at) * side;
    const db = (b[axis] - at) * side;
    if (da >= 0) out.push(a);
    if (da >= 0 !== db >= 0) {
      const f = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
    }
  }
  return out.length >= 3 ? out : [];
}

/**
 * Takes a marking's triangles (xyz per vertex) and returns them with everything over a floor moved to FLOOR_LIFT above
 * it, split exactly at the walls. Returns the same arrays when no floor is near.
 */
export function layOverFloors(positions: number[], index: number[], floors: readonly Floor[]) {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    x0 = Math.min(x0, positions[i]);
    x1 = Math.max(x1, positions[i]);
    z0 = Math.min(z0, positions[i + 2]);
    z1 = Math.max(z1, positions[i + 2]);
  }
  const near = floors.filter((f) => f.x1 > x0 && f.x0 < x1 && f.z1 > z0 && f.z0 < z1);
  if (!near.length) return { positions, index };

  const pos: number[] = [];
  const idx: number[] = [];
  const emit = (poly: V[]) => {
    const first = pos.length / 3;
    for (const v of poly) pos.push(...v);
    for (let i = 2; i < poly.length; i++) idx.push(first, first + i - 1, first + i);
  };
  for (let t = 0; t < index.length; t += 3) {
    const tri = [0, 1, 2].map((k): V => {
      const i = index[t + k] * 3;
      return [positions[i], positions[i + 1], positions[i + 2]];
    });
    const xs = tri.map((v) => v[0]);
    const zs = tri.map((v) => v[2]);
    let outside = [tri];
    for (const f of near) {
      if (f.x0 >= Math.max(...xs) || f.x1 <= Math.min(...xs)) continue;
      if (f.z0 >= Math.max(...zs) || f.z1 <= Math.min(...zs)) continue;
      const edges: Edge[] = [
        [0, f.x0, 1],
        [0, f.x1, -1],
        [2, f.z0, 1],
        [2, f.z1, -1],
      ];
      const left: V[][] = [];
      for (let poly of outside) {
        // peel off what is beyond each wall; what remains at the end is over the floor
        for (const [axis, at, side] of edges) {
          const beyond = clip(poly, [axis, at, side === 1 ? -1 : 1]);
          if (beyond.length) left.push(beyond);
          poly = clip(poly, [axis, at, side]);
        }
        if (poly.length) emit(poly.map((v): V => [v[0], f.y + FLOOR_LIFT, v[2]]));
      }
      outside = left;
    }
    for (const poly of outside) emit(poly);
  }
  return { positions: pos, index: idx };
}
