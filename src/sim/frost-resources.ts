/**
 * Frost Spine's own ground finds (Emberstone, Frost Lichen, Ice Core, Titanium Ore) and the warm ring round the
 * landing. `resourceNodes` calls `frostExtraNodes` for every chunk of the zone, after the basic scrap, clay, alloy,
 * silica and water crystals. Keys end `<prefix><cx>_<cz>_<i>` so `findResource` can find the chunk again:
 * `h` the landing ring, `e` Emberstone, `l` Frost Lichen, `i` Ice Core, `t` Titanium Ore.
 *
 * Where each material lies (the "Frost Spine: cold, heaters and icy materials" plan):
 * - Emberstone: the shore and the harbour, with plenty round the landing
 * - Frost Lichen: the shore and Saltfall
 * - Ice Core: the glacier only
 * - Titanium Ore: round High Camp only
 */
import type { ResourceNode } from './resources';
import { FROST_AREAS, coastZ, frostUnbuildable, glacierEdge, leadAt, type FrostArea } from './frost-terrain';
import { FROST_LANDMARKS } from './landmark-data';
import { hash2 } from './rng';
import { CHUNK_SIZE, normalAt } from './terrain';

/** Somewhere a piece can lie: not on sea ice or the river, not too steep, and not inside a landmark. */
function open(x: number, z: number, seed: number, ice = false): boolean {
  if (frostUnbuildable(x, z, seed) || leadAt(x, z, seed) > 0.2) return false;
  for (const l of FROST_LANDMARKS) {
    const r = Math.hypot(l.foot.x1 - l.foot.x0, l.foot.z1 - l.foot.z0) / 2 + 3;
    if (Math.hypot(x - l.x, z - l.z) < r) return false;
  }
  return normalAt(x, z, seed)[1] > (ice ? 0.9 : 0.86);
}

/**
 * The ring round the heater crate. The plan: at least 12 Emberstone, 9 Scrap, 6 Clay and 3 Alloy within 30 m, so
 * the first Ember Stove can never be out of reach. These slowly come back (`REGROW_SECONDS` in sim/frost.ts).
 */
const HOME: [item: string, count: number][] = [
  ['emberstone', 14],
  ['scrap', 9],
  ['clay', 6],
  ['alloy', 3],
];
const HOME_R0 = 5;
const HOME_R1 = 26;

let home: { seed: number; nodes: ResourceNode[] } | null = null;
export function homeNodes(seed: number): ResourceNode[] {
  if (home?.seed === seed) return home.nodes;
  const nodes: ResourceNode[] = [];
  const c = FROST_AREAS.crate;
  let i = 0;
  for (const [item, count] of HOME) {
    for (let n = 0, tries = 0; n < count && tries < 300; tries++, i++) {
      const a = hash2(i, 61, seed) * Math.PI * 2;
      // the first few Emberstone lie close, in plain sight of the ramp
      const near = item === 'emberstone' && n < 5 ? 0.3 : 1;
      const r = HOME_R0 + hash2(i, 62, seed) * (HOME_R1 - HOME_R0) * near;
      const x = c.x + Math.sin(a) * r;
      const z = c.z + Math.cos(a) * r;
      if (!open(x, z, seed) || nodes.some((o) => Math.hypot(o.x - x, o.z - z) < 1.8)) continue;
      const key = `h${Math.floor(x / CHUNK_SIZE)}_${Math.floor(z / CHUNK_SIZE)}_${i}`;
      nodes.push({ key, item, x, z, rot: a * 7, v: hash2(i, 63, seed) });
      n++;
    }
  }
  home = { seed, nodes };
  return nodes;
}

const near = (x: number, z: number, a: FrostArea, pad = 0) => Math.hypot(x - a.x, z - a.z) < a.r + pad;
/** Metres inland from the shore (negative out on the sea ice). */
const inland = (x: number, z: number, seed: number) => coastZ(x, seed) - z;
const onShore = (x: number, z: number, seed: number) => {
  const d = inland(x, z, seed);
  return d > 1 && d < 34 && x > -420 && x < 420;
};

export const inEmberGround = (x: number, z: number, seed: number) =>
  onShore(x, z, seed) || near(x, z, FROST_AREAS.harbour, 30) || near(x, z, FROST_AREAS.landing, 30);
export const inLichenGround = (x: number, z: number, seed: number) =>
  onShore(x, z, seed) || near(x, z, FROST_AREAS.saltfall, 25);
export const inIceGround = (x: number, z: number) => glacierEdge(x, z) > 2;
export const inTitaniumGround = (x: number, z: number) => near(x, z, FROST_AREAS.highCamp, 55);

interface Spread {
  prefix: string;
  item: string;
  salt: number;
  /** pieces tried per chunk that falls in the material's ground */
  tries: number;
  most: number;
  in: (x: number, z: number, seed: number) => boolean;
  ice?: boolean;
}
const SPREADS: Spread[] = [
  { prefix: 'e', item: 'emberstone', salt: 71, tries: 16, most: 3, in: inEmberGround },
  { prefix: 'l', item: 'frost_lichen', salt: 75, tries: 16, most: 3, in: inLichenGround },
  { prefix: 'i', item: 'ice_core', salt: 79, tries: 5, most: 1, in: inIceGround, ice: true },
  { prefix: 't', item: 'titanium', salt: 83, tries: 8, most: 3, in: inTitaniumGround },
];

export function frostExtraNodes(cx: number, cz: number, seed: number): ResourceNode[] {
  const out: ResourceNode[] = homeNodes(seed).filter(
    (n) => Math.floor(n.x / CHUNK_SIZE) === cx && Math.floor(n.z / CHUNK_SIZE) === cz,
  );
  for (const s of SPREADS) {
    let got = 0;
    for (let i = 0; i < s.tries && got < s.most; i++) {
      const x = (cx + hash2(cx * 29 + i, cz, seed + s.salt)) * CHUNK_SIZE;
      const z = (cz + hash2(cx, cz * 41 + i, seed + s.salt + 1)) * CHUNK_SIZE;
      // the landing has its own ring
      if (Math.hypot(x - FROST_AREAS.crate.x, z - FROST_AREAS.crate.z) < HOME_R1 + 4) continue;
      if (!s.in(x, z, seed) || !open(x, z, seed, s.ice)) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 2.5)) continue;
      const t = hash2(cx + i, cz - i, seed + s.salt + 2);
      out.push({ key: `${s.prefix}${cx}_${cz}_${i}`, item: s.item, x, z, rot: t * 40, v: t });
      got++;
    }
  }
  return out;
}
