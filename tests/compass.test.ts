import { describe, expect, it } from 'vitest';
import { applyCommand, createWorld, type WorldState } from '../src/sim/world';
import { wearsCompass } from '../src/sim/survival';
import { CRAFT_RECIPES } from '../src/sim/items';
import { machineCost, RECIPE_BY_KEY } from '../src/sim/recipes';
import { energyCost } from '../src/sim/energy';
import { machineRates } from '../src/sim/vitality';
import { reachedLandmarks } from '../src/sim/objectives';
import { LANDMARK_BY_ID } from '../src/sim/landmark-data';
import {
  BEACON_COLORS,
  BEACON_NAME_MAX,
  beaconName,
  cleanBeaconName,
  compassMarkers,
  headingDeg,
  relBearing,
} from '../src/sim/beacons';
import type { Machine } from '../src/sim/machines';

const placeBeacon = (w: WorldState, x: number, z: number) =>
  applyCommand(w, { type: 'placeMachine', machine: 'beacon', aimX: x, aimZ: z, rot: 0 });
const beacons = (w: WorldState) => w.machines.filter((m) => m.type === 'beacon');

describe('compass gear', () => {
  it('is made at the Workbench from the start and switches the strip on when worn', () => {
    const r = CRAFT_RECIPES.find((x) => x.id === 'compass')!;
    expect(r.station).toBe('workbench');
    expect(r.unlock ?? 0).toBe(0);
    const w = createWorld(5);
    const bench: Machine = { id: w.nextId++, type: 'workbench', x: 0, y: 0, z: 0, rot: 0, working: true };
    w.machines.push(bench);
    expect(wearsCompass(w.player)).toBe(false);
    w.items = { ...r.cost };
    expect(applyCommand(w, { type: 'craftItem', machine: bench.id, id: 'compass' })).toBe(true);
    expect(w.player.gear).toContain('compass');
    expect(wearsCompass(w.player)).toBe(true);
    const slot = w.player.gear.indexOf('compass');
    expect(applyCommand(w, { type: 'unequipGear', slot })).toBe(true);
    expect(wearsCompass(w.player)).toBe(false);
  });
});

describe('beacons', () => {
  it('are cheap, start unlocked, need no power and add no Vi', () => {
    const r = RECIPE_BY_KEY.get('machine:beacon')!;
    expect(r.unlock).toBe(0);
    expect(r.group).toBe('Logistics');
    expect(machineCost('beacon')).toEqual({ scrap: 2, alloy: 1 });
    expect(energyCost('beacon')).toBe(0);
    expect(Object.values(machineRates('beacon')).every((v) => !v)).toBe(true);
  });

  it('come out in different colours and can be named and recoloured', () => {
    const w = createWorld(7);
    w.free = true;
    expect(placeBeacon(w, 30, 30)).toBe(true);
    expect(placeBeacon(w, 40, 30)).toBe(true);
    const [a, b] = beacons(w);
    expect(a.color).not.toBe(b.color);
    expect(beaconName(a, w.machines)).toBe('Beacon 1');
    expect(beaconName(b, w.machines)).toBe('Beacon 2');

    expect(applyCommand(w, { type: 'setBeacon', id: a.id, label: '  Silica   field ', color: 5 })).toBe(true);
    expect(a.label).toBe('Silica field');
    expect(a.color).toBe(5);
    expect(applyCommand(w, { type: 'setBeacon', id: a.id, color: BEACON_COLORS.length })).toBe(false);
    expect(applyCommand(w, { type: 'setBeacon', id: a.id, color: 1.5 })).toBe(false);
    expect(a.color).toBe(5);
    // clearing the name goes back to the default
    expect(applyCommand(w, { type: 'setBeacon', id: a.id, label: '   ' })).toBe(true);
    expect(a.label).toBeUndefined();
    expect(beaconName(a, w.machines)).toBe('Beacon 1');
    // only beacons take a name
    const bench: Machine = { id: w.nextId++, type: 'workbench', x: 0, y: 0, z: 0, rot: 0, working: true };
    w.machines.push(bench);
    expect(applyCommand(w, { type: 'setBeacon', id: bench.id, label: 'nope' })).toBe(false);
    expect(bench.label).toBeUndefined();
  });

  it('keep names short and printable', () => {
    expect(cleanBeaconName('a\u0007b\nc')).toBe('ab c');
    expect(cleanBeaconName('x'.repeat(80))).toHaveLength(BEACON_NAME_MAX);
  });

  it('keep their name and colour through a save', () => {
    const w = createWorld(9);
    w.free = true;
    placeBeacon(w, 30, 30);
    const id = beacons(w)[0].id;
    applyCommand(w, { type: 'setBeacon', id, label: 'Home field', color: 3 });
    const back = JSON.parse(JSON.stringify(w)) as WorldState;
    expect(beacons(back)[0]).toMatchObject({ label: 'Home field', color: 3 });
  });
});

describe('compass markers', () => {
  it('always mark home, and landmarks only once reached', () => {
    const w = createWorld(11);
    let ms = compassMarkers(w);
    expect(ms.map((m) => m.kind)).toEqual(['home']);
    const bo = LANDMARK_BY_ID.bone_orchard;
    // every landmark counts as reached, not only the to-do goals
    for (const id of reachedLandmarks(w, bo.x + 5, bo.z)) applyCommand(w, { type: 'visit', id });
    expect(w.visited).toContain('bone_orchard');
    ms = compassMarkers(w);
    expect(ms.find((m) => m.key === 'lm:bone_orchard')).toMatchObject({ kind: 'landmark', x: bo.x, z: bo.z });
    expect(ms.some((m) => m.key === 'lm:lantern')).toBe(false);
  });

  it('mark beacons in their colour and dropped bags', () => {
    const w = createWorld(13);
    w.free = true;
    placeBeacon(w, 30, 30);
    const b = beacons(w)[0];
    applyCommand(w, { type: 'setBeacon', id: b.id, label: 'Clay pit', color: 6 });
    const ms = compassMarkers({ ...w, bags: [{ id: 99, x: 5, y: 1, z: 6 }] });
    expect(ms.find((m) => m.kind === 'beacon')).toMatchObject({
      label: 'Clay pit',
      color: BEACON_COLORS[6].hex,
      x: b.x,
      z: b.z,
    });
    expect(ms.find((m) => m.kind === 'bag')).toMatchObject({ key: 'bag:99', x: 5, z: 6 });
  });

  it('read headings with north at -z and east at +x', () => {
    expect(headingDeg(0)).toBeCloseTo(0);
    expect(headingDeg(-Math.PI / 2)).toBeCloseTo(90);
    expect(headingDeg(Math.PI)).toBeCloseTo(180);
    // looking north, a point to the east is to the right
    expect(relBearing(0, 0, 0, 10, 0)).toBeCloseTo(Math.PI / 2);
    expect(relBearing(0, 0, 0, 0, -10)).toBeCloseTo(0);
  });
});
