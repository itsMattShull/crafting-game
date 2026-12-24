/**
 * The Bed (Matt, 2026-12-24): it does not skip the night. It is where the player wakes after blacking out, in place
 * of bay 7 in the Vault. Pure math, like machines.ts.
 */
import { footprint, rotXZ, type Structure } from './build';
import { MACHINE_DATA, machineBox, type Machine } from './machines';

export const BED_TYPE = 'bed';
export const isBed = (m: Pick<Machine, 'type'>) => m.type === BED_TYPE;

/** Keep the wake-up spot this far inside the building's walls. */
const WALL_CLEAR = 0.65;
/** ... and this far from every machine's footprint. */
const MACHINE_CLEAR = 0.3;

export interface BedSpawn {
  /** feet position */
  x: number;
  y: number;
  z: number;
  /** camera yaw (radians) that faces the bed */
  yaw: number;
}

/**
 * Where the player stands on waking at bed `m`: beside it (either side) or at its foot, whichever spot is clear of
 * the walls and of other machines. Null when the bed is boxed in, so the game falls back to the Vault.
 */
export function bedSpawn(
  state: { structures: readonly Structure[]; machines: readonly Machine[] },
  m: Machine,
): BedSpawn | null {
  const d = MACHINE_DATA[m.type];
  const host = state.structures.find((s) => {
    const f = footprint(s);
    return m.x > f.x0 && m.x < f.x1 && m.z > f.z0 && m.z < f.z1 && Math.abs(m.y - s.y) < 0.5;
  });
  if (!host) return null;
  const f = footprint(host);
  const tries: [number, number][] = [
    [d.w / 2 + 0.5, 0.25],
    [-(d.w / 2 + 0.5), 0.25],
    [0, d.d / 2 + 0.5],
  ];
  for (const [lx, lz] of tries) {
    const [ox, oz] = rotXZ(lx, lz, m.rot);
    const x = m.x + ox;
    const z = m.z + oz;
    if (x < f.x0 + WALL_CLEAR || x > f.x1 - WALL_CLEAR || z < f.z0 + WALL_CLEAR || z > f.z1 - WALL_CLEAR)
      continue;
    const blocked = state.machines.some((o) => {
      if (MACHINE_DATA[o.type].solid === false) return false;
      const b = machineBox(o);
      return Math.abs(x - b.cx) < b.hx + MACHINE_CLEAR && Math.abs(z - b.cz) < b.hz + MACHINE_CLEAR;
    });
    if (blocked) continue;
    // face the bed
    return { x, y: host.y, z, yaw: Math.atan2(ox, oz) };
  }
  return null;
}

/** The bed the player wakes at, if it still stands. */
export function currentBed(state: { bed?: number; machines: readonly Machine[] }): Machine | null {
  if (state.bed === undefined) return null;
  return state.machines.find((m) => m.id === state.bed && isBed(m)) ?? null;
}
