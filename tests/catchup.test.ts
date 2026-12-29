import { describe, expect, it } from 'vitest';
import { catchUp, catchUpAway } from '../src/sim/catchup';
import { viTotal } from '../src/sim/vitality';
import type { Machine, MachineType } from '../src/sim/machines';
import { applyCommand, createWorld, stepWorld, SIM_DT, type WorldState } from '../src/sim/world';

function put(w: WorldState, type: MachineType, x: number, z: number): Machine {
  const m: Machine = { id: w.nextId++, type, x, y: 0, z, rot: 0, working: true };
  w.machines.push(m);
  return m;
}
/** A powered Dust Basin base: an Extractor whose finds drones carry to a locker, a Grow Cell and a Hen Coop. */
function base() {
  const w = createWorld(7);
  w.machines = [];
  for (let i = 0; i < 8; i++) put(w, 'solar_panel', 40 + i * 4, 44);
  const ex = put(w, 'extractor', 30, 8);
  applyCommand(w, { type: 'setCollect', id: ex.id, on: true });
  const locker = put(w, 'storage_1', -20, 0);
  applyCommand(w, { type: 'setStock', id: locker.id, item: 'any' });
  put(w, 'drone_dock', 0, 0);
  const cell = put(w, 'grow_cell', 10, 0);
  cell.crop = { kind: 'berry', growth: 0 };
  return { w, locker, cell };
}
const run = (w: WorldState, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / SIM_DT); i++) stepWorld(w);
};
const stored = (w: WorldState, m: Machine) =>
  Object.values(w.containers[`machine:${m.id}`] ?? {}).reduce((a, b) => a + b, 0);
const go = (w: WorldState, zone: 'basin' | 'frost') =>
  expect(applyCommand(w, { type: 'travel', zone })).toBe(true);

describe('a zone keeps running while the player is elsewhere', () => {
  it('comes back with what it would have made had the player stayed', () => {
    const stayed = base();
    const left = base();
    run(stayed.w, 600);
    run(left.w, 120);
    go(left.w, 'frost');
    run(left.w, 480);
    go(left.w, 'basin');
    expect(left.w.catchUp?.seconds).toBeCloseTo(480);
    expect(stored(left.w, left.locker)).toBeLessThan(stored(stayed.w, stayed.locker));
    expect(catchUp(left.w)).toBeCloseTo(480);
    // a drone's load may still be on the way in one of the two
    expect(Math.abs(stored(left.w, left.locker) - stored(stayed.w, stayed.locker))).toBeLessThanOrEqual(3);
    expect(stored(stayed.w, stayed.locker)).toBeGreaterThanOrEqual(6);
    expect(left.w.factors!.soil / stayed.w.factors!.soil).toBeCloseTo(1, 2);
    const grown = (w: WorldState) => w.machines.find((m) => m.type === 'grow_cell')!.crop!.growth;
    expect(grown(left.w)).toBeCloseTo(grown(stayed.w), 0);
  });

  it('replays the time once, and only time spent away', () => {
    const { w } = base();
    go(w, 'frost');
    run(w, 60);
    go(w, 'basin');
    expect(catchUp(w)).toBeCloseTo(60);
    expect(catchUp(w)).toBe(0);
    // there and straight back, as when the save for a flight fails: nothing to replay
    go(w, 'frost');
    go(w, 'basin');
    expect(w.catchUp).toBeUndefined();
    expect(w.leftAt).toBeUndefined();
  });

  it('adds up absences that were never replayed', () => {
    const { w } = base();
    for (let i = 0; i < 2; i++) {
      go(w, 'frost');
      run(w, 30);
      go(w, 'basin');
    }
    expect(catchUp(w)).toBeCloseTo(60);
  });

  it('owes nothing to a zone left before this was tracked, or never visited', () => {
    const { w } = base();
    go(w, 'frost');
    expect(w.catchUp).toBeUndefined();
    delete w.away!.basin!.leftAt;
    run(w, 30);
    go(w, 'basin');
    expect(catchUp(w)).toBe(0);
  });

  it('lets the Glimmer keep bringing finds to its nest', () => {
    const w = createWorld(1337);
    w.machines = [];
    applyCommand(w, { type: 'setTime', hour: 8 });
    const nest = put(w, 'animal_habitat_3', 8, 8);
    go(w, 'frost');
    run(w, 400);
    go(w, 'basin');
    catchUp(w);
    expect(stored(w, nest)).toBeGreaterThanOrEqual(1);
  });
});

describe('zones left behind are brought up to date from where the player is', () => {
  const locked = (w: WorldState, m: Machine) =>
    Object.values(w.away!.basin!.containers![`machine:${m.id}`] ?? {}).reduce((a, b) => a + b, 0);

  it('runs them in place without owing the same time twice', () => {
    const { w, locker } = base();
    go(w, 'frost');
    run(w, 300);
    const vi = w.away!.basin!.factors!.soil;
    catchUpAway(w);
    expect(w.zone).toBe('frost');
    expect(w.away!.basin!.factors!.soil).toBeGreaterThan(vi);
    const had = locked(w, locker);
    expect(had).toBeGreaterThanOrEqual(3);
    catchUpAway(w);
    expect(locked(w, locker)).toBe(had);
    run(w, 60);
    go(w, 'basin');
    expect(catchUp(w)).toBeCloseTo(60, 0);
  });

  it('keeps the Vi from when the player left, to announce what unlocked since', () => {
    const { w } = base();
    go(w, 'frost');
    run(w, 120);
    catchUpAway(w);
    go(w, 'basin');
    expect(w.catchUp!.vi).toBeLessThan(viTotal(w.factors!));
  });
});
