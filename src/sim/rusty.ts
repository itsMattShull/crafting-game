/**
 * Rusted roof bridges in the Drowned City: they creak for two seconds under you and drop into the water (the approved
 * water, boats and gear plan). They are extra short cuts between roofs, laid where there is no sound plank bridge, so
 * a rusted one is never the only way through.
 */
import { drownedCity, type Plank, type Shell } from './drowned-city';
import { hash2 } from './rng';

export const CREAK_SECONDS = 2;
/** A fallen bridge is back after this long, once nobody is near. */
export const REBUILD_SECONDS = 90;

/** Where a bridge lands on `s` coming from (tx, tz): half a metre in from the nearest roof edge. */
function roofEdge(s: Shell, tx: number, tz: number): [number, number] {
  const c = Math.cos(s.rot);
  const n = Math.sin(s.rot);
  const dx = tx - s.x;
  const dz = tz - s.z;
  const hw = s.w / 2 - 0.5;
  const hd = s.d / 2 - 0.5;
  const x = Math.max(-hw, Math.min(hw, dx * c - dz * n));
  const z = Math.max(-hd, Math.min(hd, dx * n + dz * c));
  return [s.x + x * c + z * n, s.z - x * n + z * c];
}

const cache = new Map<number, Plank[]>();

export function rustyPlanks(seed: number): readonly Plank[] {
  let out = cache.get(seed);
  if (out) return out;
  cache.set(seed, (out = []));
  const { shells, planks } = drownedCity(seed);
  const at = new Map<string, Shell>();
  for (const s of shells) if (!s.tower && s.roof === 'flat') at.set(`${s.district}:${s.gu}:${s.gv}`, s);
  // a sound bridge already there: nothing rusted beside it
  const bridged = (x: number, z: number) =>
    planks.some((k) => Math.hypot((k.ax + k.bx) / 2 - x, (k.az + k.bz) / 2 - z) < 7);
  for (const a of at.values()) {
    for (const [du, dv, salt] of [
      [1, 0, 1],
      [0, 1, 2],
    ]) {
      const b = at.get(`${a.district}:${a.gu + du}:${a.gv + dv}`);
      if (!b || Math.abs(a.roofY - b.roofY) > 4) continue;
      const [ax, az] = roofEdge(a, b.x, b.z);
      const [bx, bz] = roofEdge(b, a.x, a.z);
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 2.4 || len > 16 || Math.abs(a.roofY - b.roofY) / len > 0.45) continue;
      if (bridged((ax + bx) / 2, (az + bz) / 2)) continue;
      if (hash2(a.id * 3 + salt, b.id, seed + 911) < (a.district === 'lowmarket' ? 0.8 : 0.45))
        out.push({ ax, ay: a.roofY, az, bx, by: b.roofY, bz });
    }
  }
  return out;
}

/** Height of a plank bridge's boards over its ends' roof level (render/drowned-city.ts lays them the same way). */
export const PLANK_LIFT = 0.31;

/** Is someone with their feet at (x, y, z) standing on this bridge? */
export function onPlank(k: Plank, x: number, y: number, z: number): boolean {
  const dx = k.bx - k.ax;
  const dz = k.bz - k.az;
  const len = Math.hypot(dx, dz);
  const s = ((x - k.ax) * dx + (z - k.az) * dz) / len;
  const side = Math.abs((x - k.ax) * dz - (z - k.az) * dx) / len;
  // well clear of the roofs at both ends
  if (s < 0.5 || s > len - 0.5 || side > 0.85) return false;
  return Math.abs(y - (k.ay + ((k.by - k.ay) * s) / len + PLANK_LIFT)) < 0.4;
}
