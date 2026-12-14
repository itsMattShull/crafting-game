/**
 * Machines: placeable, footprint-based devices (power, water, industry, life, terraforming). Pure data and math,
 * like build.ts; the renderer derives its models from `MACHINE_DATA` (generated from the art exports).
 *
 * A machine's footprint is the ground bounding box of its model. `x, z` is where the model origin sits, and the
 * footprint centre is offset from it by the model's own (cx, cz), rotated with the machine.
 */
import { MACHINE_DATA, type MachineData } from './machine-data.gen';
import { footprint as structureFootprint, rotXZ, terrainHeight, type Structure } from './build';

export { MACHINE_DATA };
export type MachineType = string;
export type CropKind = 'berry' | 'potato' | 'gourd';
export const CROP_KINDS: readonly CropKind[] = ['berry', 'potato', 'gourd'];

export interface Machine {
  id: number;
  type: MachineType;
  x: number;
  y: number; // ground height under the machine
  z: number;
  rot: 0 | 1 | 2 | 3;
  /** Running machines play their work animation. Placeholder until power and inputs exist. */
  working: boolean;
  /** Grow Cell only: the crop in the bed and how many seconds it has grown. */
  crop?: { kind: CropKind; growth: number };
}

export const MACHINE_ORDER = Object.keys(MACHINE_DATA);
/** Placeable families in menu order (one entry per family; leveled families cycle through their levels). */
export const MACHINE_FAMILIES: { family: string; label: string; types: MachineType[] }[] = [];
for (const [id, d] of Object.entries(MACHINE_DATA)) {
  let f = MACHINE_FAMILIES.find((x) => x.family === d.family);
  if (!f) MACHINE_FAMILIES.push((f = { family: d.family, label: d.label, types: [] }));
  f.types.push(id);
}

export const MAX_MACHINES = 400;
/** Ground under a machine may vary by at most this many metres across its footprint. */
export const MACHINE_MAX_DEV = 1.0;
/** Seconds a crop spends in each of its three growth stages. */
export const CROP_STAGE_SECONDS = 40;

export const isGrowCell = (t: MachineType) => t === 'grow_cell';
export const isStatic = (t: MachineType) => MACHINE_DATA[t].clips.length === 0;

export function machineDef(t: MachineType): MachineData {
  return MACHINE_DATA[t];
}

/** Crop stage 1..3 for a growth time; `ripe` once the third stage has run its course. */
export function cropStage(growth: number): { stage: 1 | 2 | 3; ripe: boolean } {
  const s = Math.floor(growth / CROP_STAGE_SECONDS);
  return { stage: (Math.min(2, Math.max(0, s)) + 1) as 1 | 2 | 3, ripe: growth >= CROP_STAGE_SECONDS * 3 };
}

/** Next/previous level of a leveled family, or the same type when there is none. */
export function levelOf(t: MachineType, delta: number): MachineType {
  const fam = MACHINE_FAMILIES.find((f) => f.family === MACHINE_DATA[t].family);
  if (!fam) return t;
  const i = fam.types.indexOf(t) + delta;
  return fam.types[Math.min(fam.types.length - 1, Math.max(0, i))];
}

export interface MachineBox {
  cx: number;
  cz: number;
  hx: number;
  hz: number;
}

/** World-space footprint rectangle (axis-aligned, since machines turn in quarter turns). */
export function machineBox(m: Pick<Machine, 'type' | 'x' | 'z' | 'rot'>): MachineBox {
  const d = MACHINE_DATA[m.type];
  const [ox, oz] = rotXZ(d.cx, d.cz, m.rot);
  const swap = m.rot & 1;
  return { cx: m.x + ox, cz: m.z + oz, hx: (swap ? d.d : d.w) / 2, hz: (swap ? d.w : d.d) / 2 };
}

export interface MachinePlacement {
  type: MachineType;
  x: number;
  y: number;
  z: number;
  rot: 0 | 1 | 2 | 3;
  valid: boolean;
}

interface MachineState {
  seed: number;
  structures: Structure[];
  machines: Machine[];
}

/** Keep this much clear space between machines and between a machine and a building. */
const GAP = 0.25;

/** Where `type` would go if the player aims at (ax, az): the footprint centre follows the aim point. */
export function findMachinePlacement(
  state: MachineState,
  type: MachineType,
  ax: number,
  az: number,
  rotIn: number,
): MachinePlacement {
  const rot = (((rotIn % 4) + 4) % 4) as Machine['rot'];
  const d = MACHINE_DATA[type];
  const [ox, oz] = rotXZ(d.cx, d.cz, rot);
  const x = ax - ox;
  const z = az - oz;
  const box = machineBox({ type, x, z, rot });
  const hf = terrainHeight(state);
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i <= 4; i++)
    for (let j = 0; j <= 4; j++) {
      const h = hf(box.cx - box.hx + (2 * box.hx * i) / 4, box.cz - box.hz + (2 * box.hz * j) / 4);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
  // sit on the lowest corner so nothing floats; the uphill side is buried a little
  const p: MachinePlacement = { type, x, y: lo, z, rot, valid: false };
  if (state.machines.length >= MAX_MACHINES || hi - lo > MACHINE_MAX_DEV) return p;
  for (const s of state.structures) {
    const f = structureFootprint(s);
    if (
      box.cx - box.hx < f.x1 + GAP &&
      box.cx + box.hx > f.x0 - GAP &&
      box.cz - box.hz < f.z1 + GAP &&
      box.cz + box.hz > f.z0 - GAP
    )
      return p;
  }
  for (const m of state.machines) {
    const o = machineBox(m);
    if (Math.abs(box.cx - o.cx) < box.hx + o.hx + GAP && Math.abs(box.cz - o.cz) < box.hz + o.hz + GAP)
      return p;
  }
  p.valid = true;
  return p;
}

/** Nearest machine whose footprint contains the point (for aiming and removal). */
export function machineAt(machines: readonly Machine[], x: number, y: number, z: number, pad = 0.1) {
  for (const m of machines) {
    const b = machineBox(m);
    if (
      Math.abs(x - b.cx) < b.hx + pad &&
      Math.abs(z - b.cz) < b.hz + pad &&
      y > m.y - 0.6 &&
      y < m.y + MACHINE_DATA[m.type].h + 0.5
    )
      return m;
  }
  return null;
}

/** True if (x, z) is within `margin` metres of any machine (keeps props and rocks out from under them). */
export function nearMachine(machines: readonly Machine[], x: number, z: number, margin: number): boolean {
  for (const m of machines) {
    const b = machineBox(m);
    if (Math.abs(x - b.cx) < b.hx + margin && Math.abs(z - b.cz) < b.hz + margin) return true;
  }
  return false;
}

/** Advance machine processes by `dt` seconds of game time. */
export function stepMachines(machines: Machine[], dt: number, rate: number) {
  for (const m of machines)
    if (m.working && m.crop) m.crop.growth = Math.min(CROP_STAGE_SECONDS * 3, m.crop.growth + dt * rate); // ripe crops wait to be harvested
}

/** First machine along a ray (origin, unit dir), within `maxDist` metres. */
export function aimMachineRay(
  machines: readonly Machine[],
  origin: [number, number, number],
  dir: [number, number, number],
  maxDist = 14,
): { machine: Machine; dist: number } | null {
  for (let t = 0.3; t < maxDist; t += 0.15) {
    const m = machineAt(machines, origin[0] + dir[0] * t, origin[1] + dir[1] * t, origin[2] + dir[2] * t, 0);
    if (m) return { machine: m, dist: t };
  }
  return null;
}
