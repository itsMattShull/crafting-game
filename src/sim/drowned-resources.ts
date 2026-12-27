/**
 * The Drowned City's own finds (Float Foam, Copper Cable, Latex, Memory Core) and the ring round the crate.
 * `resourceNodes` calls `drownedExtraNodes` for every chunk of the zone, after the basic scrap, clay, alloy, silica
 * and water crystals (which lie only on dry ground). Keys are `<prefix><cx>_<cz>_<i>`: `h` the crate ring, `j` foam
 * on roofs, `u` cable, `x` latex, `y` memory cores (`r` and `s` are the basics').
 *
 * Where each lies (the approved water, boats and gear plan):
 * - Float Foam: round the crate on the ferry yard, and on Lowmarket's roofs
 * - Copper Cable: Lowmarket's streets, under water until the city drains, so dive for it at low tide
 * - Latex: Glasshouse Hill
 * - Memory Core: the Central Station platforms and the Exchange vault, the deepest places in the city
 */
import type { ResourceNode } from './resources';
import { tidePhase } from './drowned-water';
import { REGROW_SECONDS } from './frost';
import { hash2 } from './rng';
import { CHUNK_SIZE, normalAt } from './terrain';
import { drownedCity, insideShell, type Shell } from './drowned-city';
import {
  DROWNED_AREAS,
  DROWNED_SITES,
  drownedHeight,
  drownedOpenGround,
  HILLTOP,
  type DrownedSite,
} from './drowned-terrain';

/**
 * The ring round the crate. The plan: at least 14 Float Foam, 9 Scrap and 3 Alloy within 30 m, so the first Raft
 * can never be out of reach. They slowly come back (`REGROW_SECONDS` in sim/frost.ts).
 */
const HOME: [item: string, count: number][] = [
  ['float_foam', 14],
  ['scrap', 9],
  ['alloy', 3],
];
const HOME_R0 = 5;
const HOME_R1 = 27;

let home: { seed: number; nodes: ResourceNode[] } | null = null;
export function drownedHomeNodes(seed: number): ResourceNode[] {
  if (home?.seed === seed) return home.nodes;
  const nodes: ResourceNode[] = [];
  const c = DROWNED_AREAS.crate;
  let i = 0;
  for (const [item, count] of HOME) {
    for (let n = 0, tries = 0; n < count && tries < 400; tries++, i++) {
      const a = hash2(i, 71, seed) * Math.PI * 2;
      // the first few foam blocks lie close, in plain sight of the ramp
      const near = item === 'float_foam' && n < 5 ? 0.3 : 1;
      const r = HOME_R0 + hash2(i, 72, seed) * (HOME_R1 - HOME_R0) * near;
      const x = c.x + Math.sin(a) * r;
      const z = c.z + Math.cos(a) * r;
      // the ferry yard is flat and dry; keep off the Ark and the walk-in hall
      if (Math.hypot(x, z) < 8 || !drownedOpenGround(x, z, drownedHeight(x, z, seed))) continue;
      if (nodes.some((o) => Math.hypot(o.x - x, o.z - z) < 1.8)) continue;
      const key = `h${Math.floor(x / CHUNK_SIZE)}_${Math.floor(z / CHUNK_SIZE)}_${i}`;
      nodes.push({ key, item, x, z, rot: a * 7, v: hash2(i, 73, seed) });
      n++;
    }
  }
  home = { seed, nodes };
  return nodes;
}

/** Cable and latex ground: the districts they lie in. */
export const inCableGround = (x: number, z: number) =>
  Math.hypot(x - DROWNED_AREAS.lowmarket.x, z - DROWNED_AREAS.lowmarket.z) < DROWNED_AREAS.lowmarket.r;
export const inFoamGround = inCableGround;
export const inLatexGround = (x: number, z: number) => Math.hypot(x - HILLTOP.x, z - HILLTOP.z) < 130;
const siteOf = (id: string): DrownedSite => DROWNED_SITES.find((s) => s.id === id)!;
const CORE_SITES = [siteOf('station'), siteOf('exchange')];
export const inCoreGround = (x: number, z: number) =>
  CORE_SITES.some((s) => Math.abs(x - s.x) < s.hx + 20 && Math.abs(z - s.z) < s.hz + 20);

interface Spread {
  prefix: string;
  item: string;
  salt: number;
  /** pieces tried per chunk that falls in the material's ground */
  tries: number;
  most: number;
  ok: (x: number, z: number, h: number, seed: number) => boolean;
}
const SPREADS: Spread[] = [
  {
    prefix: 'u',
    item: 'copper_cable',
    salt: 91,
    tries: 14,
    most: 3,
    ok: (x, z, h, seed) =>
      inCableGround(x, z) && h < -2 && drownedOpenGround(x, z, h) && !insideShell(x, z, seed),
  },
  {
    prefix: 'x',
    item: 'latex',
    salt: 95,
    tries: 14,
    most: 3,
    // on the hill's dry slopes, outside the glasshouse itself
    ok: (x, z, h) => inLatexGround(x, z) && h > 3 && drownedOpenGround(x, z, h),
  },
];

/** A point on a flat roof, a metre in from the edges. */
function onRoof(s: Shell, u: number, v: number): [number, number] {
  const lx = (u - 0.5) * Math.max(0, s.w - 2);
  const lz = (v - 0.5) * Math.max(0, s.d - 2);
  const c = Math.cos(s.rot);
  const sn = Math.sin(s.rot);
  return [s.x + lx * c + lz * sn, s.z - lx * sn + lz * c];
}

/** Float Foam washed up on Lowmarket's roofs. */
function roofFoam(cx: number, cz: number, seed: number): ResourceNode[] {
  const out: ResourceNode[] = [];
  for (const s of drownedCity(seed).shells) {
    if (s.district !== 'lowmarket' || s.tower || s.roof !== 'flat') continue;
    if (Math.floor(s.x / CHUNK_SIZE) !== cx || Math.floor(s.z / CHUNK_SIZE) !== cz) continue;
    if (hash2(s.id, 3, seed + 99) > 0.45) continue;
    const n = hash2(s.id, 4, seed + 99) < 0.4 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const [x, z] = onRoof(s, hash2(s.id, 5 + i, seed), hash2(s.id, 9 + i, seed));
      const t = hash2(s.id, 13 + i, seed);
      out.push({
        key: `j${cx}_${cz}_${s.id * 4 + i}`,
        item: 'float_foam',
        x,
        z,
        y: s.roofY,
        rot: t * 40,
        v: t,
      });
    }
  }
  return out;
}

/**
 * Clear floor in the station and then the Exchange, as in their models (art/tools/dc_*.py): x east and y north of the
 * building's centre, z up from its floor. Platforms and tracks in one, the strong room's level in the other.
 */
export const CORE_SPOTS: readonly (readonly [number, number, number])[][] = [
  [
    [-28, -7, 0.9],
    [-12, -6, 0.9],
    [10, -7, 0.9],
    [28, -6, 0.9],
    [-30, 6, 0.9],
    [-10, 5.5, 0.9],
    [24, 6.5, 0.9],
    [-6, 1.9, 0.1],
    [8, -2, 0.1],
  ],
  [
    [-13, -9, 0.15],
    [-4, -11, 0.15],
    [8, -10, 0.15],
    [14, -5, 0.15],
    [14, 7, 0.15],
    [-13, 10, 0.15],
    [-5, 5, 0.15],
    [5, 5, 0.15],
    [0, 10, 0.15],
  ],
];

/** Memory cores on the floors of the station and the Exchange: a few to each, spread over the middle of the floor. */
function cores(cx: number, cz: number, seed: number): ResourceNode[] {
  const out: ResourceNode[] = [];
  CORE_SITES.forEach((s, k) => {
    CORE_SPOTS[k].forEach(([px, py, h], i) => {
      const x = s.x + px;
      const z = s.z - py;
      if (Math.floor(x / CHUNK_SIZE) !== cx || Math.floor(z / CHUNK_SIZE) !== cz) return;
      const t = hash2(i, k + 5, seed + 113);
      out.push({
        key: `y${cx}_${cz}_${k * 16 + i}`,
        item: 'memory_core',
        x,
        z,
        y: s.floor + h,
        rot: t * 40,
        v: t,
      });
    });
  });
  return out;
}

/**
 * What comes back as the tide clock runs from `before` to `now`: the crate ring every few minutes, and fresh cable
 * washed into Lowmarket's streets each time the tide has fallen. Returns `gathered` with those keys taken out.
 */
export function regrowDrowned(gathered: string[], before: number, now: number): string[] {
  let out = gathered;
  if (Math.floor(now / REGROW_SECONDS) > Math.floor(before / REGROW_SECONDS))
    out = out.filter((k) => !k.startsWith('h'));
  if (tidePhase(before).phase === 'falling' && tidePhase(now).phase === 'low')
    out = out.filter((k) => !k.startsWith('u'));
  return out;
}

export function drownedExtraNodes(cx: number, cz: number, seed: number): ResourceNode[] {
  const out: ResourceNode[] = drownedHomeNodes(seed).filter(
    (n) => Math.floor(n.x / CHUNK_SIZE) === cx && Math.floor(n.z / CHUNK_SIZE) === cz,
  );
  for (const s of SPREADS) {
    let got = 0;
    for (let i = 0; i < s.tries && got < s.most; i++) {
      const x = (cx + hash2(cx * 29 + i, cz, seed + s.salt)) * CHUNK_SIZE;
      const z = (cz + hash2(cx, cz * 41 + i, seed + s.salt + 1)) * CHUNK_SIZE;
      if (!s.ok(x, z, drownedHeight(x, z, seed), seed) || normalAt(x, z, seed)[1] < 0.86) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 2.5)) continue;
      const t = hash2(cx + i, cz - i, seed + s.salt + 2);
      out.push({ key: `${s.prefix}${cx}_${cz}_${i}`, item: s.item, x, z, rot: t * 40, v: t });
      got++;
    }
  }
  out.push(...roofFoam(cx, cz, seed), ...cores(cx, cz, seed));
  return out;
}
