/**
 * Modular building: pieces are box shells with doorway "ports" on their sides. A new piece snaps so one
 * of its ports meets an open port of an existing piece, which is how small habitats chain into bigger bases.
 * Pure data and math; the renderer and physics both derive their geometry from `pieceBoxes`.
 */
import { heightAt, makeHeightFn, type HeightFn, type Pad } from './terrain';

export type Side = 'E' | 'W' | 'N' | 'S'; // E=+x, W=-x, S=+z, N=-z
export type PieceType = 'dome' | 'room' | 'corridor' | 'junction' | 'elbow' | 'greenhouse' | 'airlock';

export interface PieceDef {
  label: string;
  /** footprint along x and z at rotation 0 */
  w: number;
  d: number;
  h: number;
  ports: Side[];
}

export const HATCH_W = 2.2;
export const HATCH_H = 2.4;
const WALL_T = 0.3;

export const PIECES: Record<PieceType, PieceDef> = {
  dome: { label: 'Habitat dome', w: 6.4, d: 6.4, h: 3.2, ports: ['E', 'W', 'N', 'S'] },
  room: { label: 'Large module', w: 8, d: 6, h: 3.2, ports: ['E', 'W', 'N', 'S'] },
  corridor: { label: 'Corridor', w: 4, d: 3, h: 3.0, ports: ['E', 'W'] },
  junction: { label: 'Junction', w: 3, d: 3, h: 3.0, ports: ['E', 'W', 'N', 'S'] },
  elbow: { label: 'Corner', w: 3, d: 3, h: 3.0, ports: ['W', 'S'] },
  greenhouse: { label: 'Greenhouse', w: 8, d: 8, h: 3.8, ports: ['E', 'W', 'N', 'S'] },
  airlock: { label: 'Airlock', w: 3, d: 3, h: 3.0, ports: ['W'] },
};
export const PIECE_ORDER = Object.keys(PIECES) as PieceType[];

export interface Structure {
  id: number;
  type: PieceType;
  x: number;
  y: number; // floor height
  z: number;
  rot: 0 | 1 | 2 | 3; // quarter turns about Y (three.js rotation.y = rot * PI/2)
}

export interface Box {
  kind: 'floor' | 'roof' | 'wall' | 'lintel';
  cx: number;
  cy: number;
  cz: number;
  hx: number;
  hy: number;
  hz: number;
}

const SIDE_DIR: Record<Side, [number, number]> = { E: [1, 0], W: [-1, 0], S: [0, 1], N: [0, -1] };

/** Rotate a local (x,z) offset by `rot` quarter turns, matching three.js rotation.y. */
export function rotXZ(x: number, z: number, rot: number): [number, number] {
  switch (rot & 3) {
    case 1:
      return [z, -x];
    case 2:
      return [-x, -z];
    case 3:
      return [-z, x];
    default:
      return [x, z];
  }
}

export interface WorldPort {
  x: number;
  z: number;
  dx: number;
  dz: number;
}

export function localPort(def: PieceDef, side: Side): WorldPort {
  const [dx, dz] = SIDE_DIR[side];
  return { x: (dx * def.w) / 2, z: (dz * def.d) / 2, dx, dz };
}

export function worldPorts(s: Structure): WorldPort[] {
  return PIECES[s.type].ports.map((side) => {
    const p = localPort(PIECES[s.type], side);
    const [x, z] = rotXZ(p.x, p.z, s.rot);
    const [dx, dz] = rotXZ(p.dx, p.dz, s.rot);
    return { x: s.x + x, z: s.z + z, dx, dz };
  });
}

/** Local-space collision/render boxes for a piece (floor top at y=0). */
export function pieceBoxes(type: PieceType): Box[] {
  const def = PIECES[type];
  const { w, d, h } = def;
  const out: Box[] = [
    { kind: 'floor', cx: 0, cy: -0.15, cz: 0, hx: w / 2, hy: 0.15, hz: d / 2 },
    { kind: 'roof', cx: 0, cy: h + 0.15, cz: 0, hx: w / 2, hy: 0.15, hz: d / 2 },
  ];
  const t = WALL_T / 2;
  for (const side of ['E', 'W', 'N', 'S'] as Side[]) {
    const [dx, dz] = SIDE_DIR[side];
    const alongX = dx === 0; // N/S walls run along x
    const len = alongX ? w : d;
    const off = alongX ? (dz * d) / 2 - dz * t : (dx * w) / 2 - dx * t;
    const mk = (a0: number, a1: number, y0: number, y1: number, kind: Box['kind']) => {
      const c = (a0 + a1) / 2;
      const half = (a1 - a0) / 2;
      const cy = (y0 + y1) / 2;
      const hy = (y1 - y0) / 2;
      out.push(
        alongX
          ? { kind, cx: c, cy, cz: off, hx: half, hy, hz: t }
          : { kind, cx: off, cy, cz: c, hx: t, hy, hz: half },
      );
    };
    if (def.ports.includes(side)) {
      mk(-len / 2, -HATCH_W / 2, 0, h, 'wall');
      mk(HATCH_W / 2, len / 2, 0, h, 'wall');
      mk(-HATCH_W / 2, HATCH_W / 2, HATCH_H, h, 'lintel');
    } else {
      mk(-len / 2, len / 2, 0, h, 'wall');
    }
  }
  return out;
}

/** Collision boxes in world space (axis-aligned since pieces rotate in quarter turns). */
export function worldBoxes(s: Structure): Box[] {
  return pieceBoxes(s.type).map((b) => {
    const [x, z] = rotXZ(b.cx, b.cz, s.rot);
    const swap = s.rot & 1;
    return { ...b, cx: s.x + x, cy: s.y + b.cy, cz: s.z + z, hx: swap ? b.hz : b.hx, hz: swap ? b.hx : b.hz };
  });
}

export function footprint(s: Structure): { x0: number; x1: number; z0: number; z1: number } {
  const def = PIECES[s.type];
  const hx = (s.rot & 1 ? def.d : def.w) / 2;
  const hz = (s.rot & 1 ? def.w : def.d) / 2;
  return { x0: s.x - hx, x1: s.x + hx, z0: s.z - hz, z1: s.z + hz };
}

function overlaps(a: Structure, b: Structure): boolean {
  const A = footprint(a);
  const B = footprint(b);
  const m = 0.15; // pieces that merely touch at a hatch are fine
  if (Math.abs(a.y - b.y) > 2.5) return false;
  return A.x0 + m < B.x1 && A.x1 - m > B.x0 && A.z0 + m < B.z1 && A.z1 - m > B.z0;
}

export interface Placement {
  type: PieceType;
  x: number;
  y: number;
  z: number;
  rot: 0 | 1 | 2 | 3;
  snapped: boolean;
  valid: boolean;
}

export const MAX_STRUCTURES = 300;

interface BuildState {
  seed: number;
  structures: Structure[];
}

/** Floor top sits this far above the levelled ground under it; the slab is buried so there is no lip. */
const FLOOR_LIFT = 0.1;
/** Sites needing more cut/fill than this (metres, either way) are too steep to build on. */
export const MAX_CUT_FILL = 3.5;
/** Metres the levelled ground extends past the footprint before it starts blending back. */
const PAD_MARGIN = 1.4;

const padCache = new WeakMap<Structure, { seed: number; pad: Pad }>();

/** The levelled pad under one piece. Derived from the piece and the natural terrain, never stored. */
export function padOf(s: Structure, seed: number): Pad {
  const hit = padCache.get(s);
  if (hit && hit.seed === seed) return hit.pad;
  const f = footprint(s);
  const level = s.y - FLOOR_LIFT;
  let dev = 0;
  for (let i = 0; i <= 4; i++)
    for (let j = 0; j <= 4; j++)
      dev = Math.max(
        dev,
        Math.abs(heightAt(f.x0 + ((f.x1 - f.x0) * i) / 4, f.z0 + ((f.z1 - f.z0) * j) / 4, seed) - level),
      );
  const pad: Pad = {
    x0: f.x0 - PAD_MARGIN,
    x1: f.x1 + PAD_MARGIN,
    z0: f.z0 - PAD_MARGIN,
    z1: f.z1 + PAD_MARGIN,
    y: level,
    // gentler blend where more earth had to move, so cuts and fills read as embankments not walls
    fall: Math.min(14, Math.max(4, dev * 2.6)),
  };
  padCache.set(s, { seed, pad });
  return pad;
}

export function padsOf(structures: readonly Structure[], seed: number): Pad[] {
  return structures.map((s) => padOf(s, seed));
}

let fieldCache: { seed: number; key: string; fn: HeightFn } | null = null;
/** Terrain height including levelled pads under every structure. Cached until the structure set changes. */
export function terrainHeight(state: BuildState): HeightFn {
  let sum = 0;
  for (const s of state.structures) sum += s.id;
  const key = `${state.structures.length}:${sum}`;
  if (fieldCache && fieldCache.seed === state.seed && fieldCache.key === key) return fieldCache.fn;
  const fn = makeHeightFn(state.seed, padsOf(state.structures, state.seed));
  fieldCache = { seed: state.seed, key, fn };
  return fn;
}

/** Largest cut or fill (metres) the candidate would need, measured against the current ground. */
function cutFill(state: BuildState, cand: Structure): number {
  const f = footprint(cand);
  const hf = terrainHeight(state);
  const level = cand.y - FLOOR_LIFT;
  let dev = 0;
  for (let i = 0; i <= 4; i++)
    for (let j = 0; j <= 4; j++)
      dev = Math.max(
        dev,
        Math.abs(hf(f.x0 + ((f.x1 - f.x0) * i) / 4, f.z0 + ((f.z1 - f.z0) * j) / 4) - level),
      );
  return dev;
}

function openPorts(all: Structure[]): WorldPort[] {
  const ports = all.flatMap(worldPorts);
  return ports.filter(
    (p) =>
      !ports.some(
        (q) => q !== p && q.dx === -p.dx && q.dz === -p.dz && Math.hypot(q.x - p.x, q.z - p.z) < 0.3,
      ),
  );
}

function validate(state: BuildState, p: Omit<Placement, 'valid'>): boolean {
  if (state.structures.length >= MAX_STRUCTURES) return false;
  const cand: Structure = { id: -1, type: p.type, x: p.x, y: p.y, z: p.z, rot: p.rot };
  if (cutFill(state, cand) > MAX_CUT_FILL) return false;
  return !state.structures.some((s) => overlaps(cand, s));
}

/**
 * Where would `type` go if the player aims at (ax, az)?
 * Snaps to the nearest open port within `snapRange`; `variant` picks which of the new piece's ports joins.
 * Otherwise places free-standing on the terrain with rotation `freeRot`.
 */
export function findPlacement(
  state: BuildState,
  type: PieceType,
  ax: number,
  az: number,
  variant: number,
  freeRot: number,
  snapRange = 7,
): Placement {
  const def = PIECES[type];
  let best: WorldPort | null = null;
  let bestD = snapRange;
  for (const p of openPorts(state.structures)) {
    const dist = Math.hypot(p.x - ax, p.z - az);
    if (dist < bestD) {
      bestD = dist;
      best = p;
    }
  }
  if (best) {
    const parent = state.structures.find(
      (s) => worldPorts(s).includes(best!) || worldPorts(s).some((q) => q.x === best!.x && q.z === best!.z),
    );
    const side = def.ports[((variant % def.ports.length) + def.ports.length) % def.ports.length];
    const lp = localPort(def, side);
    // find rotation that turns the new port's direction to face the open port
    for (let r = 0; r < 4; r++) {
      const [dx, dz] = rotXZ(lp.dx, lp.dz, r);
      if (dx === -best.dx && dz === -best.dz) {
        const [ox, oz] = rotXZ(lp.x, lp.z, r);
        const base = {
          type,
          x: best.x - ox,
          y: parent?.y ?? 0,
          z: best.z - oz,
          rot: r as Placement['rot'],
          snapped: true,
        };
        return { ...base, valid: validate(state, base) };
      }
    }
  }
  const rot = (((freeRot % 4) + 4) % 4) as Placement['rot'];
  const swap = rot & 1;
  const hx = (swap ? def.d : def.w) / 2;
  const hz = (swap ? def.w : def.d) / 2;
  // level the pad to the average ground under the footprint so cut and fill balance out
  const hf = terrainHeight(state);
  let sum = 0;
  let n = 0;
  for (let i = 0; i <= 4; i++)
    for (let j = 0; j <= 4; j++) {
      sum += hf(ax - hx + (2 * hx * i) / 4, az - hz + (2 * hz * j) / 4);
      n++;
    }
  const base = { type, x: ax, y: sum / n + FLOOR_LIFT, z: az, rot, snapped: false };
  return { ...base, valid: validate(state, base) };
}

/** Nearest structure whose footprint contains the point (for removal). */
export function structureAt(
  structures: Structure[],
  x: number,
  y: number,
  z: number,
  pad = 0.1,
): Structure | null {
  for (const s of structures) {
    const f = footprint(s);
    if (
      x > f.x0 - pad &&
      x < f.x1 + pad &&
      z > f.z0 - pad &&
      z < f.z1 + pad &&
      y > s.y - 0.6 &&
      y < s.y + PIECES[s.type].h + 0.5
    )
      return s;
  }
  return null;
}

/** Raycast from the eye along `dir` against terrain and structures. */
export function aimRay(
  state: BuildState,
  origin: [number, number, number],
  dir: [number, number, number],
  maxDist = 14,
): { point: [number, number, number]; structure: Structure | null } | null {
  const hf = terrainHeight(state);
  for (let t = 0.3; t < maxDist; t += 0.2) {
    const x = origin[0] + dir[0] * t;
    const y = origin[1] + dir[1] * t;
    const z = origin[2] + dir[2] * t;
    const s = structureAt(state.structures, x, y, z, 0);
    if (s) return { point: [x, y, z], structure: s };
    if (y < hf(x, z)) return { point: [x, y, z], structure: null };
  }
  return null;
}

/** True if (x, z) lies within `margin` metres of any piece's footprint (used to keep props out of buildings). */
export function nearStructure(structures: Structure[], x: number, z: number, margin: number): boolean {
  for (const s of structures) {
    const f = footprint(s);
    if (x > f.x0 - margin && x < f.x1 + margin && z > f.z0 - margin && z < f.z1 + margin) return true;
  }
  return false;
}
