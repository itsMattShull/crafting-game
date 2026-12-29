/**
 * Nearby storage (Matt, 2026-12-22): machines that take materials (the Workbench, the Mender's
 * Bench, the Kitchen, the Assembler, the Compost Bin, Grow Cells) also
 * use what is in Storage lockers standing right next to them, so a base can keep its materials in lockers and still
 * craft and feed machines without carrying everything.
 *
 * "Right next to" is one locker wide: a locker links when any part of it is within NEARBY_REACH (the width of a
 * level 1 Storage locker) of the machine's footprint, measured edge to edge. The Assembler reaches further
 * (ASSEMBLER_REACH, to lockers, Extractors, Compost Bins, Water Condensers, Algae Towers, other Assemblers and Grass
 * Spreader grass alike). A machine
 * and a locker must be on the same side of a wall: both outdoors, or both standing on building floors at the same height (joined buildings share open
 * walls).
 * Pure data and maths: no DOM, no three.js.
 */
import { footprint, type Structure } from './build';
import { MACHINE_DATA } from './machine-defs';
import { machineBox, type Machine, type MachineBox } from './machines';
import { COMPOST_MK2_REACH, grassWithin, isCompostMk2 } from './production';

/** One Storage locker wide (the level 1 locker's long side), in metres. */
export const NEARBY_REACH = MACHINE_DATA.storage_1?.w ?? 1.06;

/**
 * How far the Assembler reaches (Matt, 2026-12-28: 4x the area). Its 2 x 2.1 m footprint grown by this much, with
 * rounded corners, covers 4x what it did at one locker wide.
 */
export const ASSEMBLER_REACH = 3.3;

/**
 * How much higher or lower something outdoors may stand and still be within reach. The ground is rarely level: at
 * 1.5 m, about 1 in 12 machines standing inside the ring on a slope were left out (Matt, 2026-12-29).
 */
export const OUTDOOR_RISE = ASSEMBLER_REACH;
/** Indoors, only what stands on a floor at about the same height. */
const FLOOR_RISE = 1.5;

/** How far from its footprint machine `m` draws on what is around it, in metres. */
export const reachOf = (m: Pick<Machine, 'type'>) =>
  MACHINE_DATA[m.type]?.family === 'assembler'
    ? ASSEMBLER_REACH
    : isCompostMk2(m)
      ? COMPOST_MK2_REACH
      : NEARBY_REACH;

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
/** Slots of a storage machine by level. */
export const STORAGE_SLOTS = [16, 24, 32];
export const storageSlots = (m: Pick<Machine, 'type'>) =>
  STORAGE_SLOTS[Math.max(0, (MACHINE_DATA[m.type]?.level || 1) - 1)] ?? STORAGE_SLOTS[0];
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

/** Is locker `b` within reach of machine `a`, on the same side of any wall? */
export function linked(a: Placed, b: Placed, structures: readonly Structure[]): boolean {
  if (boxGap(machineBox(a), machineBox(b)) > reachOf(a) + 1e-6) return false;
  const fa = floorOf(a, structures);
  const fb = floorOf(b, structures);
  if (!fa !== !fb) return false; // one indoors, one outdoors: a wall is in between
  return Math.abs(a.y - b.y) < (fa ? FLOOR_RISE : OUTDOOR_RISE);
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
 * What Assembler `m` draws on besides lockers: Extractors, other Assemblers, Compost Bins, Water
 * Condensers and Algae Towers within its reach, then
 * Grass Spreaders whose grass comes within its reach (the spreader itself may stand much further off). Each group is
 * nearest first. A wall in between does not matter: an Assembler in the base can be fed by an Extractor standing right
 * outside.
 */
export function producersBeside(m: Placed & { id?: number }, machines: readonly Machine[]): Machine[] {
  // a Compost Bin Mk2 takes from grass alone
  if (isCompostMk2(m)) return grassWithin(m, machines, COMPOST_MK2_REACH);
  if (MACHINE_DATA[m.type]?.family !== 'assembler') return [];
  const box = machineBox(m);
  const others = machines.filter((x) => x.id !== m.id);
  const nearest = (list: { x: Machine; d: number }[]) =>
    list.sort((p, q) => p.d - q.d || p.x.id - q.x.id).map((p) => p.x);
  const beside = (family: string) =>
    nearest(
      others
        .filter((x) => MACHINE_DATA[x.type]?.family === family && Math.abs(x.y - m.y) < OUTDOOR_RISE)
        .map((x) => ({ x, d: boxGap(box, machineBox(x)) }))
        .filter((p) => p.d <= ASSEMBLER_REACH + 1e-6),
    );
  return [
    ...beside('extractor'),
    ...beside('assembler'),
    ...beside('compost_bin'),
    ...beside('water_condenser'),
    ...beside('algae_tower'),
    ...grassWithin(m, machines, ASSEMBLER_REACH),
  ];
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
