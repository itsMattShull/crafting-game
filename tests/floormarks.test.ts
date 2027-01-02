import { describe, expect, it } from 'vitest';
import { FLOOR_LIFT, layOverFloors, type Floor } from '../src/render/floormarks';

const floor: Floor = { x0: 0, x1: 2, z0: 0, z1: 2, y: 5 };
/** Total flat area of the triangles, and of those lying at `y`. */
function areas({ positions, index }: { positions: number[]; index: number[] }, y: number) {
  let all = 0;
  let raised = 0;
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => positions.slice(index[t + k] * 3, index[t + k] * 3 + 3));
    const area = Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) / 2;
    all += area;
    if ([a, b, c].every((v) => Math.abs(v[1] - y) < 1e-9)) raised += area;
  }
  return { all, raised };
}

describe('ground markings over building floors', () => {
  it('leaves a marking alone when no floor is near', () => {
    const pos = [10, 1, 10, 12, 1, 10, 10, 1, 12];
    expect(layOverFloors(pos, [0, 1, 2], [floor]).positions).toBe(pos);
  });

  it('lifts exactly the part inside the walls above the floor', () => {
    // a 4 x 4 square of ground around a 2 x 2 room, as two triangles whose corners are all outside it
    const pos = [-1, 1, -1, 3, 1, -1, 3, 1, 3, -1, 1, 3];
    const { all, raised } = areas(layOverFloors(pos, [0, 1, 2, 0, 2, 3], [floor]), floor.y + FLOOR_LIFT);
    expect(all).toBeCloseTo(16);
    expect(raised).toBeCloseTo(4);
  });

  it('covers two joined rooms with no gap or overlap', () => {
    const pos = [0.5, 1, 0.5, 3.5, 1, 0.5, 3.5, 1, 1.5, 0.5, 1, 1.5];
    const next: Floor = { ...floor, x0: 2, x1: 4 };
    const { all, raised } = areas(layOverFloors(pos, [0, 1, 2, 0, 2, 3], [floor, next]), 5 + FLOOR_LIFT);
    expect(all).toBeCloseTo(3);
    expect(raised).toBeCloseTo(3);
  });
});
