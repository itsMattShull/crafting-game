/**
 * Nearby storage (Matt, 2026-12-22): machines that take materials (the Workbench, the Mender's
 * Bench, the Kitchen, the Assembler, the Compost Bin, Grow Cells) also
 * use what is in Storage lockers standing right next to them, so a base can keep its materials in lockers and still
 * craft and feed machines without carrying everything.
 *
 * "Right next to" is one locker wide: a locker links when any part of it is within NEARBY_REACH (the width of a
 * level 1 Storage locker) of the machine's footprint, measured edge to edge. Both must be on the same side of a
 * wall: both outdoors, or both standing on building floors at the same height (joined buildings share open walls).
 * Pure data and maths: no DOM, no three.js.
 */
import { footprint, type Structure } from './build';
import { MACHINE_DATA } from './machine-defs';
import { machineBox, type Machine, type MachineBox } from './machines';

/** One Storage locker wide (the level 1 locker's long side), in metres. */
export const NEARBY_REACH = MACHINE_DATA.storage_1?.w ?? 1.06;

/** Machine families whose screens draw on nearby storage. */
export const USES_NEARBY: ReadonlySet<string> = new Set([
  'workbench',
  'menders_bench',
  'kitchen',
  'science_bench',
  'assembler',
  'compost_bin',
  'grow_cell',
  'grow_cell_mk2',
  'farm_plot',
]);

export const isStorage = (m: Pick<Machine, 'type'>) => MACHINE_DATA[m.type]?.family === 'storage';
export const usesNearby = (m: Pick<Machine, 'type'>) => USES_NEARBY.has(MACHINE_DATA[m.type]?.family);

/** Edge-to-edge distance between two footprints (0 when they touch or overlap). */
export function boxGap(a: MachineBox, b: MachineBox): number {
  const gx = Math.max(0, Math.abs(a.cx - b.cx) - a.hx - b.hx);
  const gz = Math.max(0, Math.abs(a.cz - b.cz) - a.hz - b.hz);
  return Math.hypot(gx, gz);
}

/** The building floor a machine stands on, or null outdoors. */
export function floorOf(
  m: Pick<Machine, 'type' | 'x' | 'y' | 'z' | 'rot'>,
  structures: readonly Structure[],
) {
  const b = machineBox(m);
  for (const s of structures) {
    const f = footprint(s);
    if (b.cx > f.x0 && b.cx < f.x1 && b.cz > f.z0 && b.cz < f.z1 && Math.abs(m.y - s.y) < 0.5) return s;
  }
  return null;
}

type Placed = Pick<Machine, 'type' | 'x' | 'y' | 'z' | 'rot'>;

/** Do machine `a` and locker `b` stand next to each other (one locker wide, same side of any wall)? */
export function linked(a: Placed, b: Placed, structures: readonly Structure[]): boolean {
  if (boxGap(machineBox(a), machineBox(b)) > NEARBY_REACH + 1e-6) return false;
  const fa = floorOf(a, structures);
  const fb = floorOf(b, structures);
  if (!fa !== !fb) return false; // one indoors, one outdoors: a wall is in between
  return Math.abs(a.y - b.y) < 1.5;
}

/** Storage lockers next to `m`, nearest first. Empty for machines that do not use nearby storage. */
export function nearbyStorage(
  m: Placed & { id?: number },
  machines: readonly Machine[],
  structures: readonly Structure[],
): Machine[] {
  if (!usesNearby(m)) return [];
  const box = machineBox(m);
  return machines
    .filter((x) => x.id !== m.id && isStorage(x) && linked(m, x, structures))
    .map((x) => ({ x, d: boxGap(box, machineBox(x)) }))
    .sort((p, q) => p.d - q.d || p.x.id - q.x.id)
    .map((p) => p.x);
}

/**
 * Extractors within one locker of Assembler `m`, nearest first. A wall in between does not matter: an Assembler in the
 * base can be fed by an Extractor standing right outside.
 */
export function extractorsBeside(m: Placed & { id?: number }, machines: readonly Machine[]): Machine[] {
  if (MACHINE_DATA[m.type]?.family !== 'assembler') return [];
  const box = machineBox(m);
  return machines
    .filter((x) => x.id !== m.id && MACHINE_DATA[x.type]?.family === 'extractor' && Math.abs(x.y - m.y) < 1.5)
    .map((x) => ({ x, d: boxGap(box, machineBox(x)) }))
    .filter((p) => p.d <= NEARBY_REACH + 1e-6)
    .sort((p, q) => p.d - q.d || p.x.id - q.x.id)
    .map((p) => p.x);
}

/** Machines that use nearby storage and that locker `s` (placed or about to be placed) would serve. */
export function servedBy(
  s: Placed & { id?: number },
  machines: readonly Machine[],
  structures: readonly Structure[],
) {
  if (!isStorage(s)) return [];
  return machines.filter((x) => x.id !== s.id && usesNearby(x) && linked(x, s, structures));
}
