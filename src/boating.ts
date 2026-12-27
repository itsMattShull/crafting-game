/**
 * The Drowned City's boats and Float Decks in the running game: taking the helm and driving, being carried by what
 * is underfoot as the tide moves it, and keeping the models, colliders and sounds where the sim has them.
 * The rules are in sim/floating.ts.
 */
import type { Physics } from './physics/physics';
import { EYE_HEIGHT, type PlayerBody, type PlayerInput } from './physics/player';
import type { BuildingRenderer } from './render/buildings';
import type { MachineRenderer } from './render/machines';
import {
  BOATS,
  deckAt,
  headingOf,
  helmAt,
  isBoatType,
  standingOn,
  stepBoat,
  toLocal,
  type BoatType,
} from './sim/floating';
import type { Machine } from './sim/machines';
import type { WorldState } from './sim/world';

export interface Boating {
  /** the boat being steered */
  readonly helm: Machine | null;
  /** boats and decks together (reused: read it, don't keep it) */
  things(): readonly Machine[];
  /** can the player take this boat's helm from where they stand */
  within(boat: Machine): boolean;
  /** take the helm: returns the heading to look along (camera yaw) */
  board(boat: Machine): number;
  leave(): void;
  /** before the world steps: note what is underfoot */
  before(): void;
  /**
   * After the world steps and in place of walking: drive, or ride what is underfoot. Returns null when the player
   * still has to take their own step, else how far the boat turned (radians), for the view to turn with it.
   */
  step(dt: number, input: PlayerInput): number | null;
  /** how much lower the eyes are than standing (a seated helm) */
  eyeDrop(): number;
  /** once a frame: models and colliders follow the sim */
  frame(paused: boolean): void;
}

export function createBoating(o: {
  world: WorldState;
  player: PlayerBody;
  physics: Physics;
  machines: MachineRenderer;
  buildings: BuildingRenderer;
  level: () => number;
  play: (id: string, at: [number, number, number], volume: number) => void;
  sustain: (id: string, volume: number, rate: number) => void;
}): Boating {
  const { world, player, physics } = o;
  let helm: Machine | null = null;
  let speed = 0;
  let stroke = 0;
  let under: Machine | null = null;
  let underY = 0;
  const all: Machine[] = [];
  const riders: Machine[] = [];
  const things = () => {
    all.length = 0;
    if (world.boats) all.push(...world.boats);
    if (world.decks) all.push(...world.decks);
    return all;
  };
  // other boats, decks and the Tide Wheel are in the way, and so is anything solid at the waterline
  const solid = (x: number, z: number, level: number, ignore: number) => {
    if (deckAt(world.decks, x, z)) return true;
    for (const b of world.boats ?? []) {
      if (b.id === ignore) continue;
      const [lx, lz] = toLocal(b, x, z);
      const s = BOATS[b.type as BoatType];
      if (Math.abs(lx) < s.w / 2 && Math.abs(lz) < s.d / 2) return true;
    }
    for (const m of world.machines)
      if (m.type === 'tide_wheel' && Math.hypot(m.x - x, m.z - z) < 1.6) return true;
    return physics.blockedAt(x, level - 0.05, z, player.colliderHandle);
  };
  const quiet = () => o.sustain('boat-motor', 0, 1);
  const leave = () => {
    if (helm) helm.working = false;
    helm = null;
    speed = 0;
    quiet();
  };

  return {
    get helm() {
      return helm;
    },
    things,
    within(boat) {
      if (!isBoatType(boat.type)) return false;
      const [x, y, z] = helmAt(boat);
      return Math.hypot(player.pos.x - x, player.pos.z - z) < 3.2 && Math.abs(player.feetY - y) < 1.6;
    },
    board(boat) {
      leave();
      helm = boat;
      world.lastBoat = boat.id;
      return headingOf(boat) + Math.PI;
    },
    leave,
    before() {
      under =
        !helm && !player.swimming ? standingOn(things(), player.pos.x, player.feetY, player.pos.z) : null;
      underY = under?.y ?? 0;
    },
    step(dt, input) {
      // the boat was taken apart, or drifted off without us
      if (helm && !world.boats?.includes(helm)) leave();
      if (!helm) {
        if (under && under.y !== underY) player.lift(under.y - underY);
        return null;
      }
      const spec = BOATS[helm.type as BoatType];
      const heading = headingOf(helm);
      speed = stepBoat(
        helm,
        speed,
        { throttle: input.moveZ, steer: input.moveX },
        dt,
        o.level(),
        world.seed,
        solid,
      );
      const moving = Math.abs(speed) > 0.25;
      helm.working = moving;
      const [x, y, z] = helmAt(helm);
      player.place(x, y, z);
      if (helm.type === 'skiff')
        o.sustain('boat-motor', moving ? 0.55 : 0.18, 0.75 + (Math.abs(speed) / spec.speed) * 0.5);
      else if (moving) {
        stroke -= dt * (0.4 + Math.abs(speed) / spec.speed);
        if (stroke <= 0) {
          stroke = 1.35;
          o.play('boat-paddle', [x, y, z], 0.5);
        }
      }
      return headingOf(helm) - heading;
    },
    eyeDrop: () => (helm ? EYE_HEIGHT - BOATS[helm.type as BoatType].eye : 0),
    frame(paused) {
      if (paused && helm?.type === 'skiff') quiet();
      const list = things();
      physics.syncFloating(list);
      o.machines.move(list);
      riders.length = 0;
      for (const m of world.machines) if (m.deck !== undefined || m.type === 'tide_wheel') riders.push(m);
      if (riders.length) {
        o.machines.move(riders);
        physics.moveMachines(riders);
      }
      physics.floatStructures(world.structures, world.doors);
      o.buildings.float(world.structures, world.doors);
    },
  };
}
