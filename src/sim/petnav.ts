/**
 * Where animals can walk (Glimmer, the habitat animals, the Drowned City pair): round walls, machines and scenery, into
 * buildings only by their doorways, not into water or up cliffs. A grid A* over the area between start and goal, then
 * pulled into straight legs. Pure data and maths.
 */
import {
  doorLeafBox,
  footprint,
  isWindow,
  openingWidth,
  rotXZ,
  terrainHeight,
  worldBoxes,
  type Door,
  type Structure,
} from './build';
import { machineBox, MACHINE_DATA, type Machine } from './machines';
import { activeZone } from './zone';

export interface NavWorld {
  seed: number;
  structures: Structure[];
  doors: Door[];
  machines: Machine[];
  trees?: { x: number; z: number }[];
}

export type Point = [x: number, z: number];

/** Half an animal's width, kept clear of walls and furniture, unless a search says otherwise. */
const BODY = 0.22;
/** Grid cell, metres. Doorways are 2 m, so this finds them easily. */
const CELL = 0.3;
/** Steepest ground it walks: height change over half a metre. */
const MAX_RISE = 0.5;
/** Ground below this is under the lake once the basin is restored. */
const LAKE_TOP = -4;
/** Extra way round it would take rather than push a shut door open (metres). */
const DOOR_COST = 4;
/** Cells a search may open before giving up. */
const MAX_OPEN = 14000;
/** How far round the start and goal a search looks, metres. */
const MARGIN = 9;
/** Machine parts no taller than this are stepped onto (a low deck). */
const STEP_OVER = 0.15;

/** Water the game knows of; a swimmer's search leaves it out. The game sets it, tests leave it empty. */
let obstacles: (x: number, z: number) => boolean = () => false;
export function setPetObstacles(fn: (x: number, z: number) => boolean): void {
  obstacles = fn;
}
/** Rocks, landmarks and other scenery only the game knows, at height y. Solid to every animal. */
let scenery: (x: number, y: number, z: number) => boolean = () => false;
export function setAnimalSolids(fn: (x: number, y: number, z: number) => boolean): void {
  scenery = fn;
}

export interface NavOpts {
  body?: number;
  margin?: number;
  maxOpen?: number;
  /** replaces the ground rules (for one that swims or climbs); `area.solid` still has to be asked */
  walkable?: (area: NavArea, x: number, z: number) => boolean;
  /** shut doors do not break a straight leg: they open for it */
  throughDoors?: boolean;
}

interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
const rect = (cx: number, cz: number, hx: number, hz: number, grow: number): Rect => ({
  x0: cx - hx - grow,
  x1: cx + hx + grow,
  z0: cz - hz - grow,
  z1: cz + hz + grow,
});
const inRect = (r: Rect, x: number, z: number) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
const touches = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;

/** The building whose floor (x, z) is on. */
export function roomAt(w: Pick<NavWorld, 'structures'>, x: number, z: number): Structure | null {
  for (const s of w.structures) {
    const f = footprint(s);
    if (x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1) return s;
  }
  return null;
}

/** Height of what it stands on: a building's floor, else the ground. */
export function floorAt(w: Pick<NavWorld, 'seed' | 'structures'>, x: number, z: number): number {
  return roomAt(w, x, z)?.y ?? terrainHeight(w)(x, z);
}

/** The solid things in one area, gathered once for a search. */
export class NavArea {
  private walls: Rect[] = [];
  private shut: { r: Rect; id: number }[] = [];
  private rooms: (Rect & { y: number })[] = [];
  private ground: (x: number, z: number) => number;

  constructor(
    w: NavWorld,
    area: Rect,
    private opts: NavOpts = {},
  ) {
    const body = opts.body ?? BODY;
    this.ground = terrainHeight(w);
    const ctx = { structures: w.structures, doors: w.doors };
    for (const s of w.structures) {
      const f = footprint(s);
      if (!touches(f, area)) continue;
      this.rooms.push({ ...f, y: s.y });
      // walls and window sills block; floors, roofs and lintels over doorways do not
      for (const b of worldBoxes(s, ctx))
        if (b.kind === 'wall' || b.kind === 'sill') this.walls.push(rect(b.cx, b.cz, b.hx, b.hz, body));
    }
    for (const d of w.doors) {
      if (isWindow(d) || d.open) continue;
      const b = doorLeafBox(d);
      this.shut.push({ r: rect(b.cx, b.cz, b.hx, b.hz, body), id: d.id });
    }
    for (const m of w.machines) {
      const def = MACHINE_DATA[m.type];
      // rugs, wall things and its own nest are walked over or under
      if (def.solid === false) continue;
      // open-sided ones (sheds, perches) are only solid where their parts are
      const parts = def.walls
        ? def.walls
            .filter((p) => p[4] > STEP_OVER)
            .map(([x, z, wide, deep]) => {
              const [ox, oz] = rotXZ(x, z, m.rot);
              const swap = m.rot & 1;
              return {
                cx: m.x + ox,
                cz: m.z + oz,
                hx: (swap ? deep : wide) / 2,
                hz: (swap ? wide : deep) / 2,
              };
            })
        : [machineBox(m)];
      for (const b of parts) {
        const r = rect(b.cx, b.cz, b.hx, b.hz, body * 0.7);
        if (touches(r, area)) this.walls.push(r);
      }
    }
    for (const t of w.trees ?? []) {
      const r = rect(t.x, t.z, 0.25, 0.25, body);
      if (touches(r, area)) this.walls.push(r);
    }
  }

  /** The shut door at (x, z), if any. */
  doorAt(x: number, z: number): number | null {
    for (const d of this.shut) if (inRect(d.r, x, z)) return d.id;
    return null;
  }

  /** A wall, a machine, a tree or scenery here. */
  solid(x: number, z: number): boolean {
    for (const r of this.walls) if (inRect(r, x, z)) return true;
    return scenery(x, this.rooms.find((r) => inRect(r, x, z))?.y ?? this.ground(x, z), z);
  }

  walkable(x: number, z: number): boolean {
    if (this.opts.walkable) return this.opts.walkable(this, x, z);
    if (this.solid(x, z)) return false;
    if (this.rooms.some((r) => inRect(r, x, z))) return true;
    const h = this.ground(x, z);
    if (h < LAKE_TOP + 0.15 && activeZone() === 'basin') return false;
    if (Math.abs(this.ground(x + 0.5, z) - h) > MAX_RISE || Math.abs(this.ground(x, z + 0.5) - h) > MAX_RISE)
      return false;
    return !obstacles(x, z);
  }

  /** Can it walk straight from a to b (without going through a shut door)? */
  clear(a: Point, b: Point): boolean {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.ceil(len / 0.12);
    for (let i = 1; i <= n; i++) {
      const x = a[0] + ((b[0] - a[0]) * i) / n;
      const z = a[1] + ((b[1] - a[1]) * i) / n;
      if (!this.walkable(x, z) || (!this.opts.throughDoors && this.doorAt(x, z) !== null)) return false;
    }
    return true;
  }
}

export function navArea(w: NavWorld, a: Point, b: Point, margin = MARGIN, opts?: NavOpts): NavArea {
  return new NavArea(
    w,
    {
      x0: Math.min(a[0], b[0]) - margin,
      x1: Math.max(a[0], b[0]) + margin,
      z0: Math.min(a[1], b[1]) - margin,
      z1: Math.max(a[1], b[1]) + margin,
    },
    opts,
  );
}

/** The nearest clear spot to one that has something built on it. */
function wayOut(area: NavArea, [x, z]: Point): Point | null {
  for (let r = 0.15; r <= 3; r += 0.15)
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const at: Point = [x + Math.cos(a) * r, z + Math.sin(a) * r];
      if (area.walkable(at[0], at[1])) return at;
    }
  return null;
}

/**
 * The legs to walk from `from` to `to` (not including `from`), or null when there is no way. The goal may be inside
 * something (a nest against furniture, the player's feet): the path then ends as near as it can. A start inside
 * something (built round it) steps out to the nearest clear spot first.
 */
export function findPath(w: NavWorld, from: Point, to: Point, opts: NavOpts = {}): Point[] | null {
  const margin = opts.margin ?? MARGIN;
  const area = navArea(w, from, to, margin, opts);
  if (area.solid(from[0], from[1])) {
    const out = wayOut(area, from);
    if (!out) return null;
    const rest = findPath(w, out, to, opts);
    return rest ? [out, ...rest] : [out];
  }
  if (area.clear(from, to)) return [to];
  const x0 = Math.min(from[0], to[0]) - margin;
  const z0 = Math.min(from[1], to[1]) - margin;
  const nx = Math.ceil((Math.abs(to[0] - from[0]) + margin * 2) / CELL) + 1;
  const nz = Math.ceil((Math.abs(to[1] - from[1]) + margin * 2) / CELL) + 1;
  if (nx * nz > 160_000) return null;
  const pos = (i: number): Point => [x0 + (i % nx) * CELL, z0 + Math.floor(i / nx) * CELL];
  const cellOf = (p: Point) => Math.round((p[0] - x0) / CELL) + Math.round((p[1] - z0) / CELL) * nx;
  const start = cellOf(from);
  const goal = cellOf(to);
  const state = new Int8Array(nx * nz); // 0 unknown, 1 walkable, 2 blocked
  const walkable = (i: number) => {
    if (!state[i]) {
      const [x, z] = pos(i);
      state[i] = area.walkable(x, z) ? 1 : 2;
    }
    return state[i] === 1;
  };
  const cost = new Float32Array(nx * nz).fill(Infinity);
  const prev = new Int32Array(nx * nz).fill(-1);
  const done = new Uint8Array(nx * nz);
  const heap: [number, number][] = [];
  const push = (f: number, i: number) => {
    heap.push([f, i]);
    let k = heap.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heap[p][0] <= heap[k][0]) break;
      [heap[p], heap[k]] = [heap[k], heap[p]];
      k = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        const l = k * 2 + 1;
        const r = l + 1;
        let m = k;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return top[1];
  };
  const estimate = (i: number) => {
    const [x, z] = pos(i);
    return Math.hypot(to[0] - x, to[1] - z);
  };
  cost[start] = 0;
  push(estimate(start), start);
  let opened = 0;
  const reachable = walkable(goal);
  let best = start;
  let bestD = estimate(start);
  while (heap.length && opened < (opts.maxOpen ?? MAX_OPEN)) {
    const i = pop();
    if (done[i]) continue;
    done[i] = 1;
    opened++;
    const d = estimate(i);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
    // (a goal with something on it: beside it will do)
    if (i === goal || (!reachable && d < 0.5)) break;
    const cx = i % nx;
    const cz = Math.floor(i / nx);
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dz) || cx + dx < 0 || cx + dx >= nx || cz + dz < 0 || cz + dz >= nz) continue;
        const j = i + dx + dz * nx;
        if (done[j] || !walkable(j)) continue;
        // no cutting a wall corner diagonally
        if (dx && dz && (!walkable(i + dx) || !walkable(i + dz * nx))) continue;
        const [x, z] = pos(j);
        const c =
          cost[i] + (dx && dz ? CELL * Math.SQRT2 : CELL) + (area.doorAt(x, z) === null ? 0 : DOOR_COST / 6);
        if (c >= cost[j]) continue;
        cost[j] = c;
        prev[j] = i;
        push(c + estimate(j), j);
      }
  }
  // no way there: fine if we at least get right next to it
  const end = done[goal] ? goal : bestD < 0.9 ? best : -1;
  if (end < 0) return null;
  const cells: Point[] = [];
  for (let i = end; i !== start && i >= 0; i = prev[i]) cells.push(pos(i));
  cells.reverse();
  if (done[goal] && cells.length) cells[cells.length - 1] = to;
  // pull the zig-zag into straight legs (a shut door keeps its own points, so the pet meets it head on)
  const out: Point[] = [];
  let at = from;
  for (let i = 0; i < cells.length;) {
    let j = cells.length - 1;
    while (j > i && !area.clear(at, cells[j])) j--;
    out.push(cells[j]);
    at = cells[j];
    i = j + 1;
  }
  return out.length ? out : [from];
}

/** What a wandering habitat animal asks of the world (render/habitat.ts, coop.ts, puffram.ts). */
export interface AnimalNav {
  /** may it stop here? */
  open(x: number, z: number): boolean;
  /** is a wall, a machine or scenery here? */
  solid(x: number, z: number): boolean;
  indoors(x: number, z: number): boolean;
  /** height it stands at: a building's floor, else the ground */
  floor(x: number, z: number): number;
  /** the legs from one spot to another, or null when there is no way */
  path(x0: number, z0: number, x1: number, z1: number): Point[] | null;
}

export function animalNav(
  world: () => NavWorld,
  ground: (x: number, z: number) => number,
  body: number,
): AnimalNav {
  const opts: NavOpts = { body, margin: 6, maxOpen: 3000, throughDoors: true };
  const at = (x: number, z: number) => navArea(world(), [x, z], [x, z], 1, opts);
  return {
    open: (x, z) => at(x, z).walkable(x, z),
    solid: (x, z) => at(x, z).solid(x, z),
    indoors: (x, z) => !!roomAt(world(), x, z),
    floor: (x, z) => roomAt(world(), x, z)?.y ?? ground(x, z),
    path: (x0, z0, x1, z1) => findPath(world(), [x0, z0], [x1, z1], opts),
  };
}

/** A walker heading for somewhere that may move: its legs, kept between steps. */
export interface Route {
  path?: Point[];
  goal?: Point;
  /** seconds before it may look for another way, having just looked */
  think?: number;
}

/** The next point to make for on the way from `from` to `to`, or null when there is no way. */
export function waypoint(
  w: NavWorld,
  route: Route,
  from: Point,
  to: Point,
  dt: number,
  opts: NavOpts,
): Point | null {
  route.think = Math.max(0, (route.think ?? 0) - dt);
  while (route.path?.length && Math.hypot(route.path[0][0] - from[0], route.path[0][1] - from[1]) < 0.15)
    route.path.shift();
  const moved = !route.goal || Math.hypot(route.goal[0] - to[0], route.goal[1] - to[1]) > 0.7;
  if ((!route.path?.length || moved) && !route.think) {
    const path = findPath(w, from, to, opts);
    route.goal = [to[0], to[1]];
    route.think = path ? 0.4 : 1.5;
    route.path = path ?? undefined;
  }
  return route.path?.[0] ?? null;
}

/** Is one going this way about to walk through the doorway of this door? */
export function headingThrough(d: Door, from: Point, legs: readonly Point[]): boolean {
  if (isWindow(d)) return false;
  // across the wall (u) and along it (v)
  const local = ([x, z]: Point) => (d.rot === 0 ? [z - d.z, x - d.x] : [x - d.x, z - d.z]);
  let a = local(from);
  for (const leg of legs) {
    const b = local(leg);
    if (a[0] * b[0] <= 0 && a[0] !== b[0]) {
      const v = a[1] + ((b[1] - a[1]) * a[0]) / (a[0] - b[0]);
      if (Math.abs(v) < openingWidth(d) / 2) return true;
    }
    a = b;
  }
  return false;
}

/** An animal as a door sees it: where it is, and the legs it still means to walk. */
export interface Walker {
  x: number;
  z: number;
  legs: Point[];
}
