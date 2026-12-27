/**
 * The Drowned City's shells: the buildings you cannot enter but can stand on, laid out on each district's street
 * grid, and the plank bridges between Lowmarket's roofs and from the viaduct. A pure function of the seed, shared by
 * the renderer (render/drowned-city.ts), the physics colliders and whatever lies on the roofs.
 */
import { hash2 } from './rng';
import {
  CANAL,
  CAUSEWAY,
  DISTRICTS,
  DROWNED_AREAS,
  RIVER,
  VIADUCT,
  VIADUCT_W,
  VIADUCT_Y,
  YARD,
  alongLine,
  districtCoords,
  districtPoint,
  drownedHeight,
  hillRim,
  nearSite,
  wallX,
  type District,
} from './drowned-terrain';

export const STOREY = 3.2;

export interface Shell {
  id: number;
  /** centre, and yaw (three.js rotation.y) */
  x: number;
  z: number;
  rot: number;
  /** size along local x and z */
  w: number;
  d: number;
  storeys: number;
  /** street level at the plot and the walkable roof level */
  base: number;
  roofY: number;
  tower: boolean;
  roof: 'flat' | 'gable';
  /** 0..1 picks: facade style, colour and rooftop clutter */
  style: number;
  tint: number;
  clutter: number;
  /** towers only: a slight lean, radians about local x and z */
  leanX: number;
  leanZ: number;
  district: District['id'];
  /** grid cell, for finding neighbours */
  gu: number;
  gv: number;
}

export interface Plank {
  /** ends, at roof (or deck) level */
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
}
/** Plank width. */
export const PLANK_W = 1.5;

export interface City {
  shells: Shell[];
  planks: Plank[];
}

const cache = new Map<number, City>();

export function drownedCity(seed: number): City {
  let c = cache.get(seed);
  if (!c) {
    const shells = layShells(seed);
    c = { shells, planks: layPlanks(shells, seed) };
    cache.set(seed, c);
  }
  return c;
}

const rectDist = (x: number, z: number) =>
  Math.hypot(Math.max(YARD.x0 - x, 0, x - YARD.x1), Math.max(YARD.z0 - z, 0, z - YARD.z1));

function layShells(seed: number): Shell[] {
  const out: Shell[] = [];
  let id = 1;
  for (const d of DISTRICTS) {
    const bu = d.bw - d.street;
    const bv = d.bn - d.street;
    const gap = 2.2;
    const nu = Math.ceil(d.rx / d.bw) + 2;
    const nv = Math.ceil(d.rn / d.bn) + 2;
    for (let i = -nu - 2; i <= nu + 2; i++)
      for (let j = -nv - 2; j <= nv + 2; j++) {
        // blocks of 2 x 2 plots; downtown often gives a whole block to one tower
        const blockRoll = hash2(i * 7 + d.seed, j * 13 - d.seed, seed + 601);
        const whole = d.towers && blockRoll < 0.22;
        const splitU = whole ? 1 : 2;
        const splitV = whole ? 1 : d.towers && blockRoll < 0.45 ? 1 : 2;
        for (let su = 0; su < splitU; su++)
          for (let sv = 0; sv < splitV; sv++) {
            const w = bu / splitU - gap;
            const dd = bv / splitV - gap;
            const u = i * d.bw + d.street + (su + 0.5) * (bu / splitU) + gap / 2;
            const v = j * d.bn + d.street + (sv + 0.5) * (bv / splitV) + gap / 2;
            const [x, z] = districtPoint(d, u, v);
            const key = i * 131 + su * 37 + d.seed * 911;
            const key2 = j * 151 + sv * 91;
            const r = (salt: number) => hash2(key, key2, seed + salt);
            if (districtCoords(d, x, z).e >= 1 || r(610) > d.fill) continue;
            const size = Math.max(w, dd);
            if (alongLine(RIVER, x, z).d < 52 + size * 0.55) continue;
            if (alongLine(CANAL, x, z).d < 24 + size * 0.55) continue;
            if (alongLine(VIADUCT, x, z).d < size * 0.55 + VIADUCT_W / 2 + 3) continue;
            if (alongLine(CAUSEWAY, x, z).d < size * 0.55 + 8) continue;
            if (rectDist(x, z) < 12 + size * 0.5 || x < wallX(z) + 30) continue;
            if (nearSite(x, z, size * 0.55 + 3) || hillRim(x, z, seed) > 0.12) continue;
            const st = DROWNED_AREAS.signalTower;
            if (Math.hypot(x - st.x, z - st.z) < st.r + size * 0.5) continue;
            const rad = Math.hypot(w, dd) / 2;
            if (out.some((o) => Math.hypot(o.x - x, o.z - z) < (rad + Math.hypot(o.w, o.d) / 2) * 0.82))
              continue;
            const base = drownedHeight(x, z, seed);
            const height = d.hmin + (d.hmax - d.hmin) * Math.pow(r(620), d.towers ? 1.7 : 1);
            const storeys = Math.max(
              2,
              Math.round((whole ? Math.min(d.hmax, height * 1.15) : height) / STOREY),
            );
            const gable = !d.towers && r(630) < 0.3;
            out.push({
              id: id++,
              x,
              z,
              rot: (d.ang * Math.PI) / 180,
              w: w - (d.towers ? r(640) * 3 : r(640) * 1.6),
              d: dd - (d.towers ? r(641) * 3 : r(641) * 1.6),
              storeys,
              base,
              roofY: base + storeys * STOREY,
              tower: d.towers,
              roof: gable ? 'gable' : 'flat',
              style: r(650),
              tint: r(660),
              clutter: r(670),
              leanX: d.towers && r(680) < 0.22 ? (r(681) - 0.5) * 0.07 : 0,
              leanZ: d.towers && r(680) < 0.22 ? (r(682) - 0.5) * 0.07 : 0,
              district: d.id,
              gu: i * 2 + su,
              gv: j * 2 + sv,
            });
          }
      }
  }
  return out;
}

/** The point on a shell's roof edge facing (tx, tz), a little inside the wall. */
function roofEdge(s: Shell, tx: number, tz: number, inset = 0.5): [number, number] {
  const c = Math.cos(s.rot);
  const sn = Math.sin(s.rot);
  const dx = tx - s.x;
  const dz = tz - s.z;
  // into the shell's own axes
  const lx = dx * c - dz * sn;
  const lz = dx * sn + dz * c;
  const hw = s.w / 2 - inset;
  const hd = s.d / 2 - inset;
  const ex = Math.max(-hw, Math.min(hw, lx));
  const ez = Math.max(-hd, Math.min(hd, lz));
  return [s.x + ex * c + ez * sn, s.z - ex * sn + ez * c];
}

function layPlanks(shells: Shell[], seed: number): Plank[] {
  const out: Plank[] = [];
  const at = new Map<string, Shell>();
  for (const s of shells) if (!s.tower) at.set(`${s.district}:${s.gu}:${s.gv}`, s);
  const bridge = (a: Shell, b: Shell, chance: number, salt: number) => {
    if (a.roof !== 'flat' || b.roof !== 'flat' || Math.abs(a.roofY - b.roofY) > 4) return;
    if (hash2(a.id, b.id, seed + salt) > chance) return;
    const [ax, az] = roofEdge(a, b.x, b.z);
    const [bx, bz] = roofEdge(b, a.x, a.z);
    const len = Math.hypot(bx - ax, bz - az);
    // no longer than a long scaffold plank run, and never steeper than a walk
    if (len < 1.2 || len > 16 || Math.abs(a.roofY - b.roofY) / len > 0.45) return;
    out.push({ ax, ay: a.roofY, az, bx, by: b.roofY, bz });
  };
  for (const s of shells) {
    if (s.tower) continue;
    const right = at.get(`${s.district}:${s.gu + 1}:${s.gv}`);
    const up = at.get(`${s.district}:${s.gu}:${s.gv + 1}`);
    if (right) bridge(s, right, s.district === 'lowmarket' ? 0.85 : 0.55, 701);
    if (up) bridge(s, up, s.district === 'lowmarket' ? 0.6 : 0.35, 702);
    // onto the roofs from the viaduct
    const near = alongLine(VIADUCT, s.x, s.z);
    if (s.roof !== 'flat' || near.d > 26 || Math.abs(s.roofY - VIADUCT_Y) > 4.5) continue;
    const [vx, vz] = pointAlong(VIADUCT, near.s);
    const nx = (s.x - vx) / near.d;
    const nz = (s.z - vz) / near.d;
    const ax = vx + nx * (VIADUCT_W / 2 - 0.3);
    const az = vz + nz * (VIADUCT_W / 2 - 0.3);
    const [bx, bz] = roofEdge(s, ax, az);
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1 || Math.abs(s.roofY - VIADUCT_Y) / len > 0.55 || len > 18) continue;
    out.push({ ax, ay: VIADUCT_Y, az, bx, by: s.roofY, bz });
  }
  return out;
}

/** The point `s` metres along a line. */
export function pointAlong(line: readonly (readonly [number, number])[], s: number): [number, number] {
  let run = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i];
    const [bx, bz] = line[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (s <= run + len || i === line.length - 2) {
      const t = Math.max(0, Math.min(1, (s - run) / len));
      return [ax + (bx - ax) * t, az + (bz - az) * t];
    }
    run += len;
  }
  return [line[0][0], line[0][1]];
}

/** True within `pad` m of a shell's walls (finds, rubble and weeds keep out of them). */
export function insideShell(x: number, z: number, seed: number, pad = 0.5): boolean {
  for (const s of nearbyShells(x, z, seed)) {
    const c = Math.cos(s.rot);
    const sn = Math.sin(s.rot);
    const dx = x - s.x;
    const dz = z - s.z;
    if (Math.abs(dx * c - dz * sn) < s.w / 2 + pad && Math.abs(dx * sn + dz * c) < s.d / 2 + pad) return true;
  }
  return false;
}

const CELL = 64;
const grids = new Map<number, Map<string, Shell[]>>();
/** Shells whose footprint may reach within a few metres of (x, z). */
export function nearbyShells(x: number, z: number, seed: number): readonly Shell[] {
  let g = grids.get(seed);
  if (!g) {
    g = new Map();
    for (const s of drownedCity(seed).shells) {
      const r = Math.hypot(s.w, s.d) / 2 + 6;
      for (let i = Math.floor((s.x - r) / CELL); i <= Math.floor((s.x + r) / CELL); i++)
        for (let j = Math.floor((s.z - r) / CELL); j <= Math.floor((s.z + r) / CELL); j++) {
          const k = `${i},${j}`;
          const list = g.get(k);
          if (list) list.push(s);
          else g.set(k, [s]);
        }
    }
    grids.set(seed, g);
  }
  return g.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? [];
}
