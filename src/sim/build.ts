/**
 * Modular building. Every piece is a sealed box shell on one shared grid: all heights are `WALL_H`, all
 * footprints are multiples of `GRID`, and every side has a socket at its centre, so any piece meets any other
 * flush with no gaps. Walls have no openings; a Door or a Window is its own piece that is placed on a wall socket
 * and cuts a doorway or a glazed opening through the wall (a door cuts both walls where two pieces touch).
 * Pure data and math; the renderer and physics both derive their geometry from `pieceBoxes`.
 */
import { DECK_FLOOR_LIFT, deckAt, onDecks } from './floating';
import type { Machine } from './machines';
import { heightAt, makeHeightFn, type HeightFn, type Pad } from './terrain';
import { frostUnbuildable } from './frost-terrain';
import { activeZone, isDrowned, isFrost } from './zone';

export type Side = 'E' | 'W' | 'N' | 'S'; // E=+x, W=-x, S=+z, N=-z
export type StructureType = 'dome' | 'room' | 'corridor' | 'junction' | 'greenhouse' | 'airlock';
export type PieceType = StructureType | 'door' | 'window';

export interface PieceDef {
  label: string;
  /** footprint along x and z at rotation 0 */
  w: number;
  d: number;
  h: number;
  /** sides that carry a socket (all four for every structure; doors have none) */
  ports: Side[];
}

/** Shared grid: every footprint dimension is a multiple of this. */
export const GRID = 2;
/** Every enclosed piece is exactly this tall so roofs and walls line up across types. */
export const WALL_H = 3.2;
export const HATCH_W = 2;
export const HATCH_H = 2.4;
/** Window opening (Matt, 2026-12-24: base extras): 1.4 m wide, from a 0.95 m sill up to 2.25 m. */
export const WIN_W = 1.4;
export const WIN_SILL = 0.95;
export const WIN_TOP = 2.25;
const WALL_T = 0.3;
const ALL_SIDES: Side[] = ['E', 'W', 'N', 'S'];

export const PIECES: Record<PieceType, PieceDef> = {
  dome: { label: 'Habitat dome', w: 6, d: 6, h: WALL_H, ports: ALL_SIDES },
  room: { label: 'Large module', w: 8, d: 6, h: WALL_H, ports: ALL_SIDES },
  corridor: { label: 'Corridor', w: 6, d: 4, h: WALL_H, ports: ALL_SIDES },
  junction: { label: 'Junction', w: 4, d: 4, h: WALL_H, ports: ALL_SIDES },
  greenhouse: { label: 'Greenhouse', w: 8, d: 8, h: WALL_H, ports: ALL_SIDES },
  airlock: { label: 'Airlock', w: 4, d: 4, h: WALL_H, ports: ALL_SIDES },
  // The door is not a room: it is added onto a wall side and cuts a doorway there. w is the opening width,
  // d the frame depth (spanning the wall of both pieces where they touch).
  door: { label: 'Door', w: HATCH_W, d: 0.6, h: HATCH_H, ports: [] },
  // A window is added onto a wall like a door, but cuts a glazed opening between a sill and a header.
  window: { label: 'Window', w: WIN_W, d: 0.6, h: WIN_TOP - WIN_SILL, ports: [] },
};
export const PIECE_ORDER = Object.keys(PIECES) as PieceType[];
export const isDoorType = (t: PieceType): t is 'door' => t === 'door';
/** Pieces that go onto a wall (stored with the doors) rather than standing on the ground. */
export const isWallPiece = (t: PieceType): t is 'door' | 'window' => t === 'door' || t === 'window';

export interface Door {
  id: number;
  /** centre of the opening on the wall plane (the outer face of the piece it is added to) */
  x: number;
  y: number; // floor height
  z: number;
  /** 0: the wall runs along x (normal along z); 1: the wall runs along z (normal along x) */
  rot: 0 | 1;
  /** windows never open: `open` stays false and the glass always blocks */
  open: boolean;
  /** on a piece standing on a Float Deck */
  deck?: number;
  /** a window rather than a door (missing: a door, so older saves load unchanged) */
  kind?: 'window';
}

export const isWindow = (d: Pick<Door, 'kind'>) => d.kind === 'window';
/** Width of the opening a door or window cuts. */
export const openingWidth = (d: Pick<Door, 'kind'>) => (isWindow(d) ? WIN_W : HATCH_W);

export interface Structure {
  id: number;
  type: StructureType;
  x: number;
  y: number; // floor height
  z: number;
  rot: 0 | 1 | 2 | 3; // quarter turns about Y (three.js rotation.y = rot * PI/2)
  /** Drowned City: built on this Float Deck, and riding the tide with it (sim/floating.ts). */
  deck?: number;
}

export interface Box {
  kind: 'floor' | 'roof' | 'wall' | 'lintel' | 'sill';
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

/** An opening in one wall, as an interval (metres) along the wall from its centre in piece-local space. */
export interface Cut {
  a0: number;
  a1: number;
  /** true: wall removed floor to roof (two pieces joined); false: a door-height doorway with a lintel */
  full: boolean;
  /** a window: the wall stays up to the sill and above the window's header */
  window?: boolean;
}
export type Cuts = Partial<Record<Side, Cut[]>>;

/** Local-space collision/render boxes for a piece (floor top at y=0). Walls are solid except at `cuts`. */
export function pieceBoxes(type: StructureType, cuts: Cuts = {}): Box[] {
  const def = PIECES[type];
  const { w, d, h } = def;
  const out: Box[] = [
    { kind: 'floor', cx: 0, cy: -0.15, cz: 0, hx: w / 2, hy: 0.15, hz: d / 2 },
    { kind: 'roof', cx: 0, cy: h + 0.15, cz: 0, hx: w / 2, hy: 0.15, hz: d / 2 },
  ];
  const t = WALL_T / 2;
  for (const side of ALL_SIDES) {
    const [dx, dz] = SIDE_DIR[side];
    const alongX = dx === 0; // N/S walls run along x
    const len = alongX ? w : d;
    const off = alongX ? (dz * d) / 2 - dz * t : (dx * w) / 2 - dx * t;
    const mk = (a0: number, a1: number, y0: number, y1: number, kind: Box['kind']) => {
      if (a1 - a0 < 0.01) return;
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
    let cursor = -len / 2;
    for (const c of [...(cuts[side] ?? [])].sort((x, y) => x.a0 - y.a0)) {
      mk(cursor, c.a0, 0, h, 'wall');
      if (c.window) {
        mk(c.a0, c.a1, 0, WIN_SILL, 'sill');
        mk(c.a0, c.a1, WIN_TOP, h, 'lintel');
      } else if (!c.full) mk(c.a0, c.a1, HATCH_H, h, 'lintel');
      cursor = Math.max(cursor, c.a1);
    }
    mk(cursor, len / 2, 0, h, 'wall');
  }
  return out;
}

export interface BuildCtx {
  structures: readonly Structure[];
  doors: readonly Door[];
}

/** World-space outward normal and face-centre coordinates of a piece's side. */
function worldSide(s: Structure, side: Side) {
  const def = PIECES[s.type];
  const p = localPort(def, side);
  const [x, z] = rotXZ(p.x, p.z, s.rot);
  const [nx, nz] = rotXZ(p.dx, p.dz, s.rot);
  // unit vector along the wall in world space
  const [ax, az] = rotXZ(p.dx === 0 ? 1 : 0, p.dx === 0 ? 0 : 1, s.rot);
  return { cx: s.x + x, cz: s.z + z, nx, nz, ax, az, len: p.dx === 0 ? def.w : def.d };
}

/**
 * The openings in a piece's walls: full-height wherever another piece touches the wall (the two rooms
 * become one space), and door-height where a Door sits on the wall.
 */
export function cutsFor(s: Structure, ctx: BuildCtx): Cuts {
  const cuts: Cuts = {};
  const f = footprint(s);
  for (const side of ALL_SIDES) {
    const ws = worldSide(s, side);
    const list: Cut[] = [];
    // joined neighbours
    for (const o of ctx.structures) {
      if (o === s || o.id === s.id || Math.abs(o.y - s.y) > 1.5) continue;
      const g = footprint(o);
      let lo: number;
      let hi: number;
      if (ws.nx !== 0) {
        const edge = ws.nx > 0 ? g.x0 : g.x1;
        if (Math.abs(edge - (ws.nx > 0 ? f.x1 : f.x0)) > 0.1) continue;
        lo = Math.max(f.z0, g.z0);
        hi = Math.min(f.z1, g.z1);
      } else {
        const edge = ws.nz > 0 ? g.z0 : g.z1;
        if (Math.abs(edge - (ws.nz > 0 ? f.z1 : f.z0)) > 0.1) continue;
        lo = Math.max(f.x0, g.x0);
        hi = Math.min(f.x1, g.x1);
      }
      if (hi - lo < HATCH_W * 0.9) continue; // a sliver of contact stays a wall
      const c0 = (lo - (ws.nx !== 0 ? ws.cz : ws.cx)) * (ws.nx !== 0 ? ws.az : ws.ax);
      const c1 = (hi - (ws.nx !== 0 ? ws.cz : ws.cx)) * (ws.nx !== 0 ? ws.az : ws.ax);
      list.push({ a0: Math.min(c0, c1), a1: Math.max(c0, c1), full: true });
    }
    // doors and windows on this wall
    for (const door of ctx.doors) {
      const normalX = door.rot === 1;
      if (normalX !== (ws.nx !== 0)) continue;
      const n = normalX ? door.x - ws.cx : door.z - ws.cz;
      if (Math.abs(n) > 0.1) continue;
      const a = ((normalX ? door.z - ws.cz : door.x - ws.cx) * (normalX ? ws.az : ws.ax)) as number;
      const half = openingWidth(door) / 2;
      if (Math.abs(a) > ws.len / 2 - half - 0.05) continue;
      if (list.some((c) => c.full && a > c.a0 - 0.2 && a < c.a1 + 0.2)) continue;
      // windows are only cut into solid walls: a greenhouse is glass already
      if (isWindow(door) && s.type === 'greenhouse') continue;
      list.push({ a0: a - half, a1: a + half, full: false, ...(isWindow(door) ? { window: true } : {}) });
    }
    if (list.length) cuts[side] = list;
  }
  return cuts;
}

/** Collision boxes in world space (axis-aligned since pieces rotate in quarter turns). */
export function worldBoxes(s: Structure, ctx: BuildCtx = { structures: [], doors: [] }): Box[] {
  return pieceBoxes(s.type, cutsFor(s, ctx)).map((b) => {
    const [x, z] = rotXZ(b.cx, b.cz, s.rot);
    const swap = s.rot & 1;
    return { ...b, cx: s.x + x, cy: s.y + b.cy, cz: s.z + z, hx: swap ? b.hz : b.hx, hz: swap ? b.hx : b.hz };
  });
}

/** Box filling a closed door's opening, or a window's glass (world space). */
export function doorLeafBox(d: Door): Box {
  const alongX = d.rot === 0;
  const half = openingWidth(d) / 2;
  const y0 = isWindow(d) ? WIN_SILL : 0;
  const y1 = isWindow(d) ? WIN_TOP : HATCH_H;
  return {
    kind: 'wall',
    cx: d.x,
    cy: d.y + (y0 + y1) / 2,
    cz: d.z,
    hx: alongX ? half : 0.1,
    hy: (y1 - y0) / 2,
    hz: alongX ? 0.1 : half,
  };
}

/** A key that changes whenever the walls of piece `s` change (neighbours or doors added/removed). */
export function cutsKey(s: Structure, ctx: BuildCtx): string {
  const c = cutsFor(s, ctx);
  return ALL_SIDES.map((k) =>
    (c[k] ?? [])
      .map((v) => `${k}${v.a0.toFixed(2)}:${v.a1.toFixed(2)}${v.full ? 'f' : v.window ? 'w' : 'd'}`)
      .join(','),
  ).join('|');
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
  /** Drowned City: why not, and the Float Deck it would stand on */
  reason?: string;
  deck?: number;
}

export const MAX_STRUCTURES = 300;

interface BuildState {
  seed: number;
  structures: Structure[];
  doors: Door[];
  /** Drowned City: the Float Decks, and the high-water line nothing is built below */
  decks?: Machine[];
  drain?: number;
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
  return structures.filter((s) => s.deck === undefined).map((s) => padOf(s, seed));
}

let fieldCache: { seed: number; key: string; fn: HeightFn } | null = null;
/** Terrain height including levelled pads under every structure. Cached until the structure set changes. */
export function terrainHeight(state: Pick<BuildState, 'seed' | 'structures'>): HeightFn {
  let sum = 0;
  for (const s of state.structures) sum += s.id;
  const key = `${activeZone()}:${state.structures.length}:${sum}`;
  if (fieldCache && fieldCache.seed === state.seed && fieldCache.key === key) return fieldCache.fn;
  const fn = makeHeightFn(state.seed, padsOf(state.structures, state.seed));
  fieldCache = { seed: state.seed, key, fn };
  return fn;
}

/** Largest cut or fill (metres) the candidate would need, measured against the current ground. */
function cutFill(state: Pick<BuildState, 'seed' | 'structures'>, cand: Structure): number {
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

/** Frost Spine: nothing stands on the sea ice (it breaks as the zone thaws) or on the river. */
export function onFrostIce(f: { x0: number; x1: number; z0: number; z1: number }, seed: number): boolean {
  if (!isFrost()) return false;
  return [
    [f.x0, f.z0],
    [f.x1, f.z0],
    [f.x0, f.z1],
    [f.x1, f.z1],
  ].some(([x, z]) => frostUnbuildable(x, z, seed));
}
function validate(
  state: BuildState,
  p: Omit<Placement, 'valid'>,
): { valid: boolean; reason?: string; deck?: number; y?: number } {
  const no = { valid: false };
  if (state.structures.length >= MAX_STRUCTURES) return no;
  const cand: Structure = { id: -1, type: p.type as StructureType, x: p.x, y: p.y, z: p.z, rot: p.rot };
  const clear = () => !state.structures.some((s) => overlaps(cand, s));
  if (isDrowned()) {
    const f = footprint(cand);
    const deck = deckAt(state.decks, p.x, p.z);
    if (deck) {
      // on the water: the whole floor has to sit on planks, and it takes the deck's height
      cand.y = deck.y + DECK_FLOOR_LIFT;
      const held = onDecks(state.decks, f.x0, f.x1, f.z0, f.z1);
      if (!held) return { ...no, y: cand.y, reason: 'It needs Float Decks under all of it' };
      return { valid: clear(), y: cand.y, deck: deck.id };
    }
    const hf = terrainHeight(state);
    const high = state.drain ?? 0;
    for (let i = 0; i <= 4; i++)
      for (let j = 0; j <= 4; j++)
        if (hf(f.x0 + ((f.x1 - f.x0) * i) / 4, f.z0 + ((f.z1 - f.z0) * j) / 4) < high - 0.05)
          return { ...no, reason: 'Below the high water line: build higher up, or on a Float Deck' };
  }
  if (cutFill(state, cand) > MAX_CUT_FILL) return no;
  if (onFrostIce(footprint(cand), state.seed)) return no;
  return { valid: clear() };
}

/** Along-wall offsets (from the wall centre) where a window may go, by wall length. */
function windowOffsets(len: number): number[] {
  if (len >= 7.9) return [0, -2.4, 2.4];
  if (len >= 5.9) return [0, -1.6, 1.6];
  return [0];
}
/** Openings on the same wall must keep this much solid wall between them (room for both frames). */
const OPENING_GAP = 0.45;

/**
 * Wall sockets where a door or window may be added. Doors go on the centre of every exterior wall; windows on the
 * centre or, on longer walls, either side of it. A socket is free when no other door or window overlaps it.
 * Walls already joined to another piece are open, so they take neither.
 */
export function doorSockets(
  state: Pick<BuildState, 'structures' | 'doors'>,
  kind: 'door' | 'window' = 'door',
): { x: number; y: number; z: number; rot: 0 | 1 }[] {
  const out: { x: number; y: number; z: number; rot: 0 | 1 }[] = [];
  const ctx = { structures: state.structures, doors: [] as Door[] };
  const half = (kind === 'window' ? WIN_W : HATCH_W) / 2;
  for (const s of state.structures) {
    if (kind === 'window' && s.type === 'greenhouse') continue;
    const cuts = cutsFor(s, ctx);
    for (const side of ALL_SIDES) {
      const ws = worldSide(s, side);
      const rot = (ws.nx !== 0 ? 1 : 0) as 0 | 1;
      for (const a of kind === 'window' ? windowOffsets(ws.len) : [0]) {
        // skip if the opening would run into a joined opening
        const joined = (cuts[side] ?? []).some(
          (c) => c.full && c.a0 - 0.2 < a + half && c.a1 + 0.2 > a - half,
        );
        if (joined) continue;
        const x = ws.cx + ws.ax * a;
        const z = ws.cz + ws.az * a;
        const taken = state.doors.some((d) => {
          if (d.rot !== rot) return false;
          // same wall plane, overlapping along it
          const across = rot === 1 ? d.x - x : d.z - z;
          const along = rot === 1 ? d.z - z : d.x - x;
          return Math.abs(across) < 0.8 && Math.abs(along) < half + openingWidth(d) / 2 + OPENING_GAP;
        });
        if (taken) continue;
        out.push({ x, y: s.y, z, rot });
      }
    }
  }
  return out;
}

function findDoorPlacement(state: BuildState, type: 'door' | 'window', ax: number, az: number): Placement {
  let best: { x: number; y: number; z: number; rot: 0 | 1 } | null = null;
  let bestD = 3.5;
  for (const k of doorSockets(state, type)) {
    const d = Math.hypot(k.x - ax, k.z - az);
    if (d < bestD) {
      bestD = d;
      best = k;
    }
  }
  if (!best) return { type, x: ax, y: 0, z: az, rot: 0, snapped: false, valid: false };
  const on = state.structures.find(
    (s) =>
      s.deck !== undefined && Math.abs(s.y - best!.y) < 0.02 && structureAt([s], best!.x, s.y, best!.z, 0.2),
  );
  const deck = on ? { deck: on.deck } : {};
  return { type, x: best.x, y: best.y, z: best.z, rot: best.rot, snapped: true, valid: true, ...deck };
}

/**
 * Where would `type` go if the player aims at (ax, az)?
 * Rooms snap to the nearest open wall socket within `snapRange`; `variant` picks which side of the new piece
 * joins. A door snaps onto the centre of the nearest exterior wall. Otherwise a room is placed free-standing
 * with rotation `freeRot`.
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
  if (isWallPiece(type)) return findDoorPlacement(state, type, ax, az);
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
    const parent = state.structures.find((s) =>
      worldPorts(s).some((q) => q.x === best!.x && q.z === best!.z && q.dx === best!.dx && q.dz === best!.dz),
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
        return { ...base, ...validate(state, base) };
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
  return { ...base, ...validate(state, base) };
}

/** Closest door to a ray (within `reach` metres along it), for opening, closing and removal. */
export function doorAtRay(
  doors: readonly Door[],
  origin: [number, number, number],
  dir: [number, number, number],
  reach = 4,
): Door | null {
  let best: Door | null = null;
  let bestT = Infinity;
  for (const d of doors) {
    const win = isWindow(d);
    const hw = openingWidth(d) / 2;
    const hh = (win ? WIN_TOP - WIN_SILL : HATCH_H) / 2;
    const cx = d.x;
    const cy = d.y + (win ? WIN_SILL : 0) + hh;
    const cz = d.z;
    const t = (cx - origin[0]) * dir[0] + (cy - origin[1]) * dir[1] + (cz - origin[2]) * dir[2];
    if (t < 0.2 || t > reach) continue;
    const px = origin[0] + dir[0] * t - cx;
    const py = origin[1] + dir[1] * t - cy;
    const pz = origin[2] + dir[2] * t - cz;
    const along = d.rot === 0 ? px : pz;
    const across = d.rot === 0 ? pz : px;
    if (Math.abs(along) < hw + 0.15 && Math.abs(py) < hh + 0.15 && Math.abs(across) < 0.8 && t < bestT) {
      bestT = t;
      best = d;
    }
  }
  return best;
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

/**
 * Raycast from the eye along `dir` against terrain and structures. From outside, the first building volume the
 * ray enters is the hit. From inside a building the ray travels through its rooms (and joined neighbours) and
 * hits the floor, the ceiling or the wall where it would leave, so the player can aim at things indoors.
 */
export function aimRay(
  state: BuildState,
  origin: [number, number, number],
  dir: [number, number, number],
  maxDist = 14,
): { point: [number, number, number]; structure: Structure | null } | null {
  const hf = terrainHeight(state);
  const indoors = structureAt(state.structures, origin[0], origin[1], origin[2], 0) !== null;
  const step = indoors ? 0.05 : 0.2;
  let last: { point: [number, number, number]; structure: Structure } | null = null;
  for (let t = 0.3; t < maxDist; t += step) {
    const x = origin[0] + dir[0] * t;
    const y = origin[1] + dir[1] * t;
    const z = origin[2] + dir[2] * t;
    const s = structureAt(state.structures, x, y, z, 0);
    if (!indoors) {
      if (s) return { point: [x, y, z], structure: s };
    } else if (s) {
      if (y <= s.y) return { point: [x, s.y, z], structure: s };
      if (y >= s.y + PIECES[s.type].h) return { point: [x, y, z], structure: s };
      last = { point: [x, y, z], structure: s };
      continue;
    } else if (last) return last; // left the building: the wall it passed through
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
