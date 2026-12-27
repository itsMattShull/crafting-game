import { beforeEach, describe, expect, it } from 'vitest';
import { setActiveZone } from '../src/sim/zone';
import { createWorld, applyCommand, stepWorld, type WorldState } from '../src/sim/world';
import { BOATS, aimFloating, helmAt, hullBlocked, standingOn, stepBoat, topOf } from '../src/sim/floating';
import { waterLevelOf } from '../src/sim/drowned-water';
import { heightAt } from '../src/sim/terrain';
import { drownedCity } from '../src/sim/drowned-city';
import { onPlank, rustyPlanks } from '../src/sim/rusty';
import { inSilt } from '../src/sim/silt';

const WATER = { x: -38, z: 90 };

function drowned(): WorldState {
  const w = createWorld(1337);
  w.zone = 'drowned';
  w.free = true;
  setActiveZone('drowned');
  return w;
}
const place = (w: WorldState, machine: string, x: number, z: number, rot = 0) =>
  applyCommand(w, { type: 'placeMachine', machine, aimX: x, aimZ: z, rot });

describe('boats and Float Decks', () => {
  beforeEach(() => setActiveZone('drowned'));

  it('puts a Raft on open water, not on dry land', () => {
    const w = drowned();
    expect(heightAt(0, 0, w.seed)).toBeGreaterThan(2);
    expect(place(w, 'raft', 0, 0)).toBe(false);
    expect(place(w, 'raft', WATER.x, WATER.z)).toBe(true);
    expect(w.boats).toHaveLength(1);
    expect(w.machines).toHaveLength(0);
    expect(w.boats![0].y).toBeCloseTo(waterLevelOf(w, 0));
  });

  it('has the helm on the deck, where one standing there is found', () => {
    const w = drowned();
    place(w, 'raft', WATER.x, WATER.z);
    const raft = w.boats![0];
    const [x, y, z] = helmAt(raft);
    expect(y).toBeCloseTo(raft.y + topOf(raft));
    expect(Math.abs(z - raft.z)).toBeLessThan(BOATS.raft.d / 2);
    expect(standingOn(w.boats!, x, y, z)).toBe(raft);
    expect(aimFloating(w.boats!, [x, y + 1.6, z], [0, -1, 0])?.thing).toBe(raft);
  });

  it('drives ahead and turns, and stops against the shore', () => {
    const w = drowned();
    place(w, 'raft', WATER.x, WATER.z);
    const raft = w.boats![0];
    const level = waterLevelOf(w, 0);
    let v = 0;
    for (let i = 0; i < 240; i++) v = stepBoat(raft, v, { throttle: 1, steer: 0 }, 1 / 60, level, w.seed);
    expect(v).toBeCloseTo(BOATS.raft.speed);
    expect(raft.z).toBeGreaterThan(WATER.z + 5);
    for (let i = 0; i < 60; i++) v = stepBoat(raft, v, { throttle: 1, steer: 1 }, 1 / 60, level, w.seed);
    expect(raft.rot).toBeLessThan(0);
    // turn for the Ferry yard and it never goes aground
    raft.x = WATER.x;
    raft.z = WATER.z;
    raft.rot = (Math.atan2(-WATER.x, -WATER.z) / (Math.PI / 2)) as 0;
    for (let i = 0; i < 60 * 60; i++) v = stepBoat(raft, v, { throttle: 1, steer: 0 }, 1 / 60, level, w.seed);
    expect(hullBlocked(raft, level, w.seed)).toBe(0);
    expect(heightAt(raft.x, raft.z, w.seed)).toBeLessThan(level);
  });

  it('carries decks and the room on them up with the tide', () => {
    const w = drowned();
    for (const [dx, dz] of [
      [0, 0],
      [4, 0],
      [0, 4],
      [4, 4],
    ])
      expect(place(w, 'float_deck', -52 + dx, 88 + dz)).toBe(true);
    const k = w.decks![0];
    expect(
      applyCommand(w, { type: 'place', piece: 'room', aimX: k.x + 2, aimZ: k.z + 2, variant: 0, rot: 0 }),
    ).toBe(true);
    const room = w.structures[0];
    expect(room.deck).toBe(k.id);
    const before = { deck: k.y, room: room.y };
    w.tideClock = 20 * 60; // high water
    stepWorld(w);
    expect(k.y - before.deck).toBeCloseTo(2.5, 1);
    expect(room.y - before.room).toBeCloseTo(2.5, 1);
    // taking the deck apart takes the room with it
    expect(applyCommand(w, { type: 'removeMachine', id: k.id })).toBe(true);
    expect(w.structures).toHaveLength(0);
  });

  it('builds nothing but water machines below the high water line', () => {
    const w = drowned();
    expect(
      applyCommand(w, { type: 'place', piece: 'room', aimX: WATER.x, aimZ: WATER.z, variant: 0, rot: 0 }),
    ).toBe(false);
    expect(place(w, 'storage_1', WATER.x, WATER.z)).toBe(false);
    expect(place(w, 'storage_1', 0, 12)).toBe(true);
    expect(place(w, 'air_bell', 0, 30)).toBe(false);
  });

  it('keeps Drowned City levels out of the other zones', () => {
    const w = createWorld(1337);
    w.free = true;
    setActiveZone('basin');
    expect(place(w, 'raft', 30, 30)).toBe(false);
  });
});

describe('rusted roof bridges and silt', () => {
  beforeEach(() => setActiveZone('drowned'));

  it('are never the only way between two roofs', () => {
    const { planks } = drownedCity(1337);
    const rusty = rustyPlanks(1337);
    expect(rusty.length).toBeGreaterThan(5);
    // extra short cuts: no sound bridge is one of them, or lies along one
    for (const r of rusty)
      for (const k of planks)
        expect(Math.hypot(k.ax + k.bx - r.ax - r.bx, k.az + k.bz - r.az - r.bz) / 2).toBeGreaterThan(6.9);
    const k = rusty[0];
    const mid = [(k.ax + k.bx) / 2, (k.ay + k.by) / 2 + 0.31, (k.az + k.bz) / 2] as const;
    expect(onPlank(k, ...mid)).toBe(true);
    expect(onPlank(k, mid[0], mid[1] + 2, mid[2])).toBe(false);
  });

  it('slows the walker on ground the sea has left, until grass covers it', () => {
    const w = drowned();
    let at: [number, number, number] | null = null;
    for (let x = -100; x > -400 && !at; x -= 5)
      if (heightAt(x, 0, w.seed) < -3) at = [x, heightAt(x, 0, w.seed), 0];
    expect(at).not.toBeNull();
    const [x, y, z] = at!;
    expect(inSilt(x, y, z, 0, w.seed, [])).toBe(false); // still under water
    expect(inSilt(x, y, z, y - 1, w.seed, [])).toBe(true);
    expect(inSilt(0, heightAt(0, 0, w.seed), 0, -20, w.seed, [])).toBe(false);
    const grass = { id: 1, type: 'grass_2', x, y, z, rot: 0 as const, working: true };
    expect(inSilt(x, y, z, y - 1, w.seed, [grass])).toBe(false);
  });
});
