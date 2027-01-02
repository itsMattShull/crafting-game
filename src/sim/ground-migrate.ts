/**
 * The ground round the Seed Ark was raised above the lake (sim/terrain.ts ARK_GROUND). Saves store heights, so
 * whatever an older one had standing there (buildings, machines, bags, trees, the player) is moved up with it.
 */
import { footprint, padsOf, type Structure } from './build';
import { isPetNest, machineBox, type Machine } from './machines';
import { ARK_GROUND, heightAt, makeHeightFn } from './terrain';
import { activeZone, setActiveZone, zoneOf } from './zone';
import type { WorldState, ZoneState } from './world';

export const GROUND_REV = 1;

interface Moved {
  world: WorldState;
  player?: { x: number; y: number; z: number };
}

type Rect = ReturnType<typeof footprint>;
const inside = (f: Rect, x: number, z: number, m: number) =>
  x > f.x0 - m && x < f.x1 + m && z > f.z0 - m && z < f.z1 + m;

/** Move an older save's Dust Basin onto the raised ground, once. */
export function liftSave(save: Moved): void {
  const w = save.world;
  if ((w.ground ?? 0) >= GROUND_REV) return;
  w.ground = GROUND_REV;
  const here = zoneOf(w) === 'basin';
  const basin: ZoneState | undefined = here ? w : w.away?.basin;
  const was = activeZone();
  setActiveZone('basin');
  const rise = (x: number, z: number) => heightAt(x, z, w.seed) - heightAt(x, z, w.seed, false);
  const structures = basin?.structures ?? [];
  const lifts = liftBuildings(structures, w.seed);
  /** How far something at (x, z) goes up: with the floor it stands on, else with the ground. */
  const by = (x: number, y: number, z: number) => {
    const on = lifts.find((l) => inside(l.f, x, z, 0.3) && y > l.from - 0.5 && y < l.from + 3);
    return on ? on.by : rise(x, z);
  };
  const shift = (p: { x: number; y: number; z: number }) => {
    p.y += by(p.x, p.y, p.z);
  };
  for (const d of basin?.doors ?? []) shift(d);
  const ground = makeHeightFn(w.seed, padsOf(structures, w.seed));
  for (const m of basin?.machines ?? []) {
    const floor = lifts.find((l) => inside(l.f, m.x, m.z, 0) && Math.abs(m.y - l.from) < 0.5);
    if (floor) m.y += floor.by;
    else if (rise(m.x, m.z) > 0.01) m.y = restingHeight(m, ground);
    for (const j of m.jobs ?? []) {
      const up = rise(j.x, j.z);
      j.y += up;
      j.top += up;
    }
  }
  for (const p of [...(basin?.drops ?? []), ...(basin?.bags ?? []), ...(basin?.trees ?? [])]) shift(p);
  if (here) {
    if (w.pet) shift(w.pet);
    if (save.player) shift(save.player);
  }
  setActiveZone(was);
}

/** The height a machine built outdoors stands at: as `machinePlacement` picks it. */
function restingHeight(m: Machine, ground: (x: number, z: number) => number): number {
  const box = machineBox(m);
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i <= 4; i++)
    for (let j = 0; j <= 4; j++) {
      const h = ground(box.cx - box.hx + (box.hx * i) / 2, box.cz - box.hz + (box.hz * j) / 2);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
  return isPetNest(m.type) ? (lo + hi) / 2 : lo;
}

/**
 * Raise each group of joined pieces as one, by how far the ground under it rose on average, so doorways still meet.
 * Returns where each piece was (footprint and old floor) and how far it went.
 */
function liftBuildings(structures: Structure[], seed: number) {
  const out: { f: Rect; from: number; by: number }[] = [];
  const left = new Set(structures);
  for (const first of structures) {
    if (!left.delete(first)) continue;
    const group = [first];
    for (const s of group) {
      const a = footprint(s);
      for (const o of left) {
        const b = footprint(o);
        if (a.x0 - 0.3 < b.x1 && a.x1 + 0.3 > b.x0 && a.z0 - 0.3 < b.z1 && a.z1 + 0.3 > b.z0) {
          left.delete(o);
          group.push(o);
        }
      }
    }
    let up = 0;
    for (const s of group) up += heightAt(s.x, s.z, seed) - heightAt(s.x, s.z, seed, false);
    up /= group.length;
    if (up < 0.01) continue;
    // a floor that had been dug in must not end up back under the lake
    const lowest = Math.min(...group.map((s) => s.y));
    up = Math.max(up, ARK_GROUND.floor + 0.1 - lowest);
    for (const s of group) {
      out.push({ f: footprint(s), from: s.y, by: up });
      s.y += up;
    }
  }
  return out;
}
