/** Animals keep out of walls and go into buildings only by the doorways (sim/petnav.ts). */
import { afterAll, describe, expect, it } from 'vitest';
import { animalNav, findPath, headingThrough, navArea, setAnimalSolids, type Point } from '../src/sim/petnav';
import { applyCommand, createWorld, type WorldState } from '../src/sim/world';
import { roostOf, stepSail, type SailInput } from '../src/sim/skimsail';
import { stepSkerry, whistleSkerry } from '../src/sim/skerry';
import { DROWNED_AREAS } from '../src/sim/drowned-terrain';
import { setActiveZone } from '../src/sim/zone';

afterAll(() => {
  setActiveZone('basin');
  setAnimalSolids(() => false);
});

const build = (w: WorldState, piece: 'room' | 'door', x: number, z: number) =>
  applyCommand(w, { type: 'place', piece, aimX: x, aimZ: z, variant: 0, rot: 0 });

/** A room with one door on its south side. */
function house() {
  const w = createWorld(1337);
  w.free = true;
  expect(build(w, 'room', 20, 20)).toBe(true);
  const room = w.structures[0];
  expect(build(w, 'door', room.x, room.z + 3)).toBe(true);
  return { w, room, door: w.doors[0] };
}

/** Every step of the way is clear of walls; true if it went through the doorway. */
function walk(w: WorldState, from: Point, legs: Point[]) {
  let at = from;
  let through = false;
  for (const next of legs) {
    for (let i = 0; i <= 40; i++) {
      const x = at[0] + ((next[0] - at[0]) * i) / 40;
      const z = at[1] + ((next[1] - at[1]) * i) / 40;
      expect(navArea(w, [x, z], [x, z], 4).solid(x, z)).toBe(false);
    }
    through ||= headingThrough(w.doors[0], at, [next]);
    at = next;
  }
  return through;
}

describe('habitat animals and walls', () => {
  it('go into a room by its door and no other way', () => {
    const { w, room } = house();
    const nav = animalNav(
      () => w,
      () => 0,
      0.25,
    );
    const outside: Point = [room.x, room.z - 8];
    const inside: Point = [room.x, room.z - 1];
    const path = nav.path(...outside, ...inside)!;
    expect(walk(w, outside, path)).toBe(true);
    expect(nav.indoors(...inside)).toBe(true);
  });

  it('find no way into a room with no door', () => {
    const w = createWorld(1337);
    w.free = true;
    build(w, 'room', 20, 20);
    const { x, z } = w.structures[0];
    expect(findPath(w, [x, z - 8], [x, z], { margin: 6, maxOpen: 3000 })).toBeNull();
  });

  it('step out of something built over them', () => {
    const { w, room } = house();
    const nav = animalNav(
      () => w,
      () => 0,
      0.25,
    );
    // in the north wall
    const stuck: Point = [room.x + 1.5, room.z - 2.95];
    expect(nav.solid(...stuck)).toBe(true);
    const path = nav.path(...stuck, room.x + 1.5, room.z - 8)!;
    expect(nav.solid(...path[0])).toBe(false);
  });

  it('keep out of scenery only the game knows about', () => {
    const nav = animalNav(
      () => house().w,
      () => 0,
      0.25,
    );
    setAnimalSolids((x) => x > 100);
    expect(nav.open(101, 100)).toBe(false);
    setAnimalSolids(() => false);
  });

  it('only open a door they are heading through', () => {
    const { door } = house();
    const at: Point = [door.x, door.z + 1];
    expect(headingThrough(door, at, [[door.x, door.z - 1]])).toBe(true);
    expect(headingThrough(door, at, [[door.x + 4, door.z + 1]])).toBe(false);
    expect(headingThrough(door, at, [[door.x + 6, door.z - 1]])).toBe(false);
  });
});

describe('Skerry and Skimsail indoors', () => {
  /** The ferry yard with a haul-out, a roost, and a room with a door on its south side. */
  function yard() {
    setActiveZone('drowned');
    const w = createWorld(1337);
    w.free = true;
    const at = DROWNED_AREAS.crate;
    const put = (type: string, dx: number) => {
      for (let dz = 0; dz < 60; dz += 3)
        if (
          applyCommand(w, {
            type: 'placeMachine',
            machine: type,
            aimX: at.x + dx,
            aimZ: at.z - 10 - dz,
            rot: 0,
          })
        )
          return w.machines.find((m) => m.type === type)!;
      throw new Error(`no room for ${type}`);
    };
    const haul = put('animal_habitat_5', 0);
    put('animal_habitat_6', 8);
    let room;
    for (let dz = 6; dz < 40 && !room; dz += 2)
      if (build(w, 'room', haul.x, haul.z + dz)) room = w.structures[0];
    expect(room).toBeDefined();
    expect(build(w, 'door', room!.x, room!.z + 3)).toBe(true);
    return { w, haul, room: room!, door: w.doors[0] };
  }

  /** Step, checking it is never in a wall; true if it passed through the doorway. */
  function follow(w: WorldState, who: () => { x: number; z: number }, step: () => boolean, secs: number) {
    let through = false;
    let last: Point = [who().x, who().z];
    for (let t = 0; t < secs; t += 0.05) {
      const done = step();
      const now: Point = [who().x, who().z];
      through ||= headingThrough(w.doors[0], last, [now]);
      for (const s of w.structures)
        if (Math.abs(now[0] - s.x) < 3.2 && Math.abs(now[1] - s.z) < 3.2)
          expect(navArea(w, now, now, 3, { body: 0.02 }).solid(...now)).toBe(false);
      last = now;
      if (done) break;
    }
    return through;
  }

  it('the Skerry comes to a whistle indoors by the door', () => {
    const { w, room } = yard();
    const me = { x: room.x, y: room.y, z: room.z - 1 };
    const input = { player: me, afloat: false, time: 12, tideClock: 0, level: -50 };
    stepSkerry(w, input, 0.05);
    whistleSkerry(w.skerry!);
    const through = follow(
      w,
      () => w.skerry!,
      () => {
        stepSkerry(w, input, 0.05);
        return w.skerry!.mode === 'wait';
      },
      120,
    );
    expect(through).toBe(true);
    expect(Math.hypot(w.skerry!.x - me.x, w.skerry!.z - me.z)).toBeLessThan(3);
    expect(w.skerry!.y).toBeCloseTo(room.y, 1);
  });

  it('the Skimsail walks in after you, and out again before it flies home', () => {
    const { w, room, door } = yard();
    const me: SailInput = {
      player: { x: door.x, y: room.y, z: door.z + 4 },
      ahead: { x: 0, z: 1 },
      boating: false,
      open: true,
      time: 12,
      busy: false,
    };
    stepSail(w, me, 0.05);
    w.skimsail!.call = true;
    for (let t = 0; t < 30 && w.skimsail!.mode !== 'wait'; t += 0.05) stepSail(w, me, 0.05);
    expect(w.skimsail!.mode).toBe('wait');
    me.player = { x: room.x, y: room.y, z: room.z - 1 };
    me.open = false;
    const inside = () => Math.abs(w.skimsail!.x - room.x) < 3 && Math.abs(w.skimsail!.z - room.z) < 3;
    const wentIn = follow(
      w,
      () => w.skimsail!,
      () => {
        stepSail(w, me, 0.05);
        return inside() && w.skimsail!.mode === 'wait';
      },
      60,
    );
    expect(wentIn).toBe(true);
    expect(inside()).toBe(true);
    w.skimsail!.send = true;
    let flewFromInside = false;
    const cameOut = follow(
      w,
      () => w.skimsail!,
      () => {
        stepSail(w, me, 0.05);
        if (w.skimsail!.mode === 'takeoff' && inside()) flewFromInside = true;
        return w.skimsail!.mode === 'fly';
      },
      60,
    );
    expect(cameOut).toBe(true);
    expect(flewFromInside).toBe(false);
    expect(roostOf(w)).toBeTruthy();
  });
});
