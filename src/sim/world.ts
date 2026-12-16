/**
 * Authoritative game state. Plain, JSON-serializable data only; no renderer, DOM or physics types.
 * All mutations go through commands so a server can later validate and replicate them.
 */
import { cutsFor, findPlacement, isDoorType, type Door, type PieceType, type Structure } from './build';
import {
  CROP_KINDS,
  cropStage,
  findMachinePlacement,
  isGrowCell,
  levelOf,
  stepMachines,
  type CropKind,
  type Machine,
  type MachineType,
} from './machines';
import { starterItems, type Items } from './items';
import { applyConsumable, createPlayerState, isConsumable, type PlayerState } from './survival';
import { GEAR } from '../data/gear';
import { canAfford, machineCost, pieceCost, refund, spend } from './recipes';

import { cacheSites } from './caches';
import { MACHINE_DATA } from './machine-data.gen';

export const SIM_DT = 1 / 60;

export interface WorldState {
  version: 1;
  seed: number;
  tick: number;
  /** 0 = ruined and harsh, 1 = fully restored. Placeholder for the real 4-meter Vitality Index. */
  terraform: number;
  structures: Structure[];
  /** Doors added onto wall sides; rooms that touch are joined without one. */
  doors: Door[];
  machines: Machine[];
  /** Carried resources by item id (see items.ts). Building spends these. */
  items: Items;
  /** Survival meters and equipped gear. */
  player: PlayerState;
  /** Debug/creative: building costs nothing and nothing is refunded. */
  free?: boolean;
  /** Harvested food by crop. */
  inventory: Record<CropKind, number>;
  /** Ids of scavenge caches already opened (see sim/caches.ts). */
  collected: number[];
  /** Multiplier on crop growth time (debug: ?grow=10). */
  growRate: number;
  nextId: number;
  /** Hour of day, 0..24. */
  time: number;
}

/** Real seconds for a full day/night cycle. */
export const DAY_SECONDS = 1200;

export type Command =
  | { type: 'setTerraform'; value: number }
  /** Placement is re-derived and validated from the aim point, so a server can run the same command. */
  | { type: 'place'; piece: PieceType; aimX: number; aimZ: number; variant: number; rot: number }
  | { type: 'remove'; id: number }
  | { type: 'removeDoor'; id: number }
  | { type: 'toggleDoor'; id: number }
  | { type: 'placeMachine'; machine: MachineType; aimX: number; aimZ: number; rot: number }
  | { type: 'removeMachine'; id: number }
  /** Swap a Grass Spreader / Flower Bloomer / Storage for its next (+1) or previous (-1) level. */
  | { type: 'levelMachine'; id: number; delta: number }
  | { type: 'toggleMachine'; id: number }
  | { type: 'plantCrop'; id: number; crop: CropKind }
  | { type: 'harvest'; id: number }
  | { type: 'setTime'; hour: number }
  | { type: 'equipGear'; id: string }
  | { type: 'unequipGear'; slot: number }
  | { type: 'useItem'; id: string }
  /** Open a scavenge cache (loot comes from the seed, so a server can validate it). */
  | { type: 'collectCache'; id: number };

export function createWorld(seed = 1337): WorldState {
  return {
    version: 1,
    seed,
    tick: 0,
    terraform: 0,
    structures: [],
    doors: [],
    machines: [],
    items: { ...starterItems(), water_flask: 3, oxygen_canister: 1, filter_mk1: 1 },
    player: createPlayerState(),
    inventory: { berry: 0, potato: 0, gourd: 0 },
    collected: [],
    growRate: 1,
    nextId: 1,
    time: 10.5,
  };
}

/** Returns false if the command was rejected. */
export function applyCommand(state: WorldState, cmd: Command): boolean {
  switch (cmd.type) {
    case 'setTerraform':
      state.terraform = Math.min(1, Math.max(0, cmd.value));
      return true;
    case 'place': {
      const p = findPlacement(state, cmd.piece, cmd.aimX, cmd.aimZ, cmd.variant, cmd.rot);
      if (!p.valid) return false;
      if (!state.free) {
        const cost = pieceCost(p.type);
        if (!canAfford(state.items, cost)) return false;
        spend(state.items, cost);
      }
      if (isDoorType(p.type)) {
        state.doors.push({
          id: state.nextId++,
          x: p.x,
          y: p.y,
          z: p.z,
          rot: p.rot === 1 ? 1 : 0,
          open: false,
        });
        return true;
      }
      state.structures.push({ id: state.nextId++, type: p.type, x: p.x, y: p.y, z: p.z, rot: p.rot });
      pruneDoors(state);
      return true;
    }
    case 'equipGear': {
      if (!GEAR[cmd.id]) return false;
      const gear = state.player.gear;
      const from = state.items[cmd.id] ?? 0;
      const slot = gear.indexOf(null);
      if (from < 1) return false;
      if (slot < 0) return false;
      // one of each kind: replace an equipped item of the same id is pointless, so refuse duplicates of non-stacking gear
      if (gear.includes(cmd.id)) return false;
      state.items[cmd.id] = from - 1;
      if (state.items[cmd.id] <= 0) delete state.items[cmd.id];
      gear[slot] = cmd.id;
      return true;
    }
    case 'unequipGear': {
      const id = state.player.gear[cmd.slot];
      if (!id) return false;
      state.player.gear[cmd.slot] = null;
      state.items[id] = (state.items[id] ?? 0) + 1;
      return true;
    }
    case 'useItem': {
      const have = state.items[cmd.id] ?? (state.inventory as Record<string, number>)[cmd.id] ?? 0;
      if (have < 1 || !isConsumable(cmd.id)) return false;
      applyConsumable(state.player, cmd.id);
      if (cmd.id in state.inventory) (state.inventory as Record<string, number>)[cmd.id]--;
      else if (--state.items[cmd.id] <= 0) delete state.items[cmd.id];
      return true;
    }
    case 'collectCache': {
      const site = cacheSites(state.seed).find((c) => c.id === cmd.id);
      if (!site || state.collected.includes(site.id)) return false;
      state.collected.push(site.id);
      for (const [k, n] of Object.entries(site.loot)) state.items[k] = (state.items[k] ?? 0) + n;
      return true;
    }
    case 'setTime':
      state.time = ((cmd.hour % 24) + 24) % 24;
      return true;
    case 'placeMachine': {
      const p = findMachinePlacement(state, cmd.machine, cmd.aimX, cmd.aimZ, cmd.rot);
      if (!p.valid) return false;
      if (!state.free) {
        const cost = machineCost(p.type);
        if (!canAfford(state.items, cost)) return false;
        spend(state.items, cost);
      }
      state.machines.push({
        id: state.nextId++,
        type: p.type,
        x: p.x,
        y: p.y,
        z: p.z,
        rot: p.rot,
        working: true,
      });
      return true;
    }
    case 'removeMachine': {
      const i = state.machines.findIndex((m) => m.id === cmd.id);
      if (i < 0) return false;
      if (!state.free) refund(state.items, machineCost(state.machines[i].type));
      state.machines.splice(i, 1);
      return true;
    }
    case 'levelMachine': {
      const m = state.machines.find((x) => x.id === cmd.id);
      if (!m) return false;
      const next = levelOf(m.type, cmd.delta);
      if (next === m.type) return false;
      if (!state.free) {
        // pay the new level, get the old one back
        refund(state.items, machineCost(m.type));
        const cost = machineCost(next);
        if (!canAfford(state.items, cost)) {
          spend(state.items, machineCost(m.type));
          return false;
        }
        spend(state.items, cost);
      }
      m.type = next;
      return true;
    }
    case 'toggleMachine': {
      const m = state.machines.find((x) => x.id === cmd.id);
      if (!m) return false;
      m.working = !m.working;
      return true;
    }
    case 'plantCrop': {
      const m = state.machines.find((x) => x.id === cmd.id);
      if (!m || !isGrowCell(m.type) || m.crop || !CROP_KINDS.includes(cmd.crop)) return false;
      m.crop = { kind: cmd.crop, growth: 0 };
      return true;
    }
    case 'harvest': {
      const m = state.machines.find((x) => x.id === cmd.id);
      if (!m?.crop || !cropStage(m.crop.growth).ripe) return false;
      state.inventory[m.crop.kind]++;
      m.crop.growth = 0; // the bed replants itself
      return true;
    }
    case 'remove': {
      const i = state.structures.findIndex((s) => s.id === cmd.id);
      if (i < 0) return false;
      if (!state.free) refund(state.items, pieceCost(state.structures[i].type));
      state.structures.splice(i, 1);
      pruneDoors(state);
      return true;
    }
    case 'removeDoor': {
      const i = state.doors.findIndex((d) => d.id === cmd.id);
      if (i < 0) return false;
      if (!state.free) refund(state.items, pieceCost('door'));
      state.doors.splice(i, 1);
      return true;
    }
    case 'toggleDoor': {
      const d = state.doors.find((x) => x.id === cmd.id);
      if (!d) return false;
      d.open = !d.open;
      return true;
    }
  }
}

/** Drop doors that no longer sit on an exterior wall (the wall was removed, or a room joined against it). */
function pruneDoors(state: WorldState): void {
  state.doors = state.doors.filter((d) =>
    state.structures.some((s) => {
      const cuts = cutsFor(s, { structures: state.structures, doors: [d] });
      return Object.values(cuts).some((l) => l?.some((c) => !c.full));
    }),
  );
}

/** A pre-joined starter habitat: rooms snapped flush (their shared walls open), plus doors on the outside. */
export function addStarterBase(state: WorldState, cx: number, cz: number): void {
  const wasFree = state.free;
  state.free = true; // the vault is already built
  try {
    buildStarterBase(state, cx, cz);
  } finally {
    state.free = wasFree;
  }
}
function buildStarterBase(state: WorldState, cx: number, cz: number): void {
  applyCommand(state, { type: 'place', piece: 'dome', aimX: cx, aimZ: cz, variant: 0, rot: 0 });
  const hub = state.structures[state.structures.length - 1];
  if (!hub) return; // site too steep to build on
  const at = (piece: PieceType, x: number, z: number, variant: number) =>
    applyCommand(state, { type: 'place', piece, aimX: x, aimZ: z, variant, rot: 0 });
  at('corridor', hub.x - 3.5, hub.z, 0);
  const cor = state.structures[state.structures.length - 1];
  at('room', cor.x - 3.5, cor.z, 0);
  at('airlock', hub.x + 3.5, hub.z, 0);
  at('greenhouse', hub.x, hub.z - 3.5, 3);
  // the airlock gets an exterior door on its far side
  const lock = state.structures.find((s) => s.type === 'airlock');
  if (lock)
    applyCommand(state, { type: 'place', piece: 'door', aimX: lock.x + 2, aimZ: lock.z, variant: 0, rot: 0 });
}

export function stepWorld(state: WorldState, advanceTime = true): void {
  state.tick++;
  stepMachines(state.machines, SIM_DT, state.growRate);
  // Restoration grows from real play: every working machine nudges the world, terraformers most of all
  let push = 0;
  for (const m of state.machines) {
    if (!m.working) continue;
    const d = MACHINE_DATA[m.type];
    push += d.category === 'terraform' || d.category === 'life' ? Math.max(1, d.level) : 0.25;
  }
  if (push > 0) state.terraform = Math.min(1, state.terraform + SIM_DT * 0.0003 * push);
  if (advanceTime) state.time = (state.time + (SIM_DT * 24) / DAY_SECONDS) % 24;
}

/** Fixed-timestep accumulator. Returns the render interpolation alpha. */
export class FixedStepper {
  private acc = 0;
  constructor(
    private readonly dt: number,
    private readonly maxSteps = 5,
  ) {}
  advance(frameSeconds: number, step: (dt: number) => void): number {
    this.acc += Math.min(frameSeconds, 0.25);
    let n = 0;
    while (this.acc >= this.dt && n++ < this.maxSteps) {
      step(this.dt);
      this.acc -= this.dt;
    }
    if (n >= this.maxSteps) this.acc = 0;
    return this.acc / this.dt;
  }
}
