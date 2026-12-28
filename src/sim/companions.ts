/**
 * The Drowned City's two companions and where they live: the Skerry's haul-out (Animal Habitat level 5, sim/skerry.ts)
 * and the Skimsail's roost (level 6, sim/skimsail.ts). Each is its own build, one of each, and the animal's finds or
 * deliveries go into its machine's slots. Shared here: what stands under a point, for animals that cross water and roofs.
 */
import { MACHINE_DATA, type MachineDef } from './machine-defs';
import { insideShell, nearbyShells, type Shell } from './drowned-city';
import { deckAt } from './floating';
import { footprint, rotXZ, type Door, type Structure } from './build';
import { roomAt } from './petnav';
import { heightAt } from './terrain';
import type { Machine, MachineType } from './machines';

export const HAUL_SLOTS = 8;
export const ROOST_SLOTS = 16;
export const SATCHEL_SLOTS = 16;

const level = (t: MachineType) => (MACHINE_DATA[t] as MachineDef | undefined)?.level;
const habitat = (t: MachineType) => (MACHINE_DATA[t] as MachineDef | undefined)?.family === 'animal_habitat';
export const isHaulOut = (t: MachineType) => habitat(t) && level(t) === 5;
export const isRoost = (t: MachineType) => habitat(t) && level(t) === 6;

/** A point given in a machine's own frame (the model's x, height, z), in the world. */
export function onMachine(m: Pick<Machine, 'x' | 'y' | 'z' | 'rot'>, lx: number, ly: number, lz: number) {
  const [ox, oz] = rotXZ(lx, lz, m.rot);
  return { x: m.x + ox, y: m.y + ly, z: m.z + oz };
}

export interface CompanionWorld {
  seed: number;
  structures: Structure[];
  decks?: Machine[];
  doors: Door[];
  machines: Machine[];
}

/** The city building under (x, z), if any. */
export function shellAt(x: number, z: number, seed: number): Shell | null {
  for (const s of nearbyShells(x, z, seed)) {
    const c = Math.cos(s.rot);
    const n = Math.sin(s.rot);
    const dx = x - s.x;
    const dz = z - s.z;
    if (Math.abs(dx * c - dz * n) < s.w / 2 && Math.abs(dx * n + dz * c) < s.d / 2) return s;
  }
  return null;
}

/**
 * What one going on foot at height `y` stands on: inside a building (in by its doorway; its walls are sim/petnav.ts's
 * business) that is the floor, anywhere else whatever surfaceAt says.
 */
export function walkSurface(w: CompanionWorld, x: number, z: number, y: number) {
  const room = roomAt(w, x, z);
  return room && y < room.y + 1.6 ? { y: room.y, solid: false, deck: false } : surfaceAt(w, x, z);
}

/** What is highest under (x, z): the ground or lakebed, a city roof, a Float Deck, or a building the player put up. */
export function surfaceAt(
  w: CompanionWorld,
  x: number,
  z: number,
): { y: number; solid: boolean; deck?: boolean } {
  const deck = deckAt(w.decks, x, z);
  if (deck) return { y: deck.y, solid: false, deck: true };
  for (const s of w.structures) {
    const f = footprint(s);
    if (x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1) return { y: s.y + 3, solid: true };
  }
  const ground = heightAt(x, z, w.seed);
  if (!insideShell(x, z, w.seed, 0)) return { y: ground, solid: false };
  const shell = shellAt(x, z, w.seed);
  if (!shell) return { y: ground, solid: false };
  // pitched roofs and towers are walls to anything on foot
  return { y: shell.roofY, solid: shell.tower || shell.roof !== 'flat' };
}
