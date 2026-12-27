import { describe, expect, it } from 'vitest';
import {
  ARK_HOLD,
  DROWNED_FREE_SLOTS,
  DROWNED_PLATFORM,
  FROST_PLATFORM,
  PLATFORM_COST,
  REFIT_COST,
  arkSpot,
  canLaunch,
  drownedOpen,
  inArkCabin,
  openCourses,
  platformOf,
} from '../src/sim/travel';
import { FROST_LOGS, FROST_VI_GATE } from '../src/sim/lore';
import { applyCommand, arkState, containerSlots, createWorld, travelState } from '../src/sim/world';
import { BASE_INVENTORY_SLOTS } from '../src/data/gear';

const built = () => {
  const w = createWorld(1337);
  arkState(w).built = true;
  return w;
};
const fly = (w: ReturnType<typeof built>, to: 'basin' | 'frost' | 'drowned') => {
  expect(applyCommand(w, { type: 'launchArk', to })).toBe(true);
  expect(applyCommand(w, { type: 'travel', zone: to })).toBe(true);
  expect(applyCommand(w, { type: 'arriveArk' })).toBe(true);
};

describe('Seed Ark flights', () => {
  it('needs a built Ark and free slots for the frost', () => {
    const w = createWorld(1337);
    expect(canLaunch(w, 'frost', BASE_INVENTORY_SLOTS)).toBe(false);
    arkState(w).built = true;
    expect(canLaunch(w, 'frost', BASE_INVENTORY_SLOTS)).toBe(true);
    w.items = { scrap: 10 * (BASE_INVENTORY_SLOTS - 7) };
    expect(applyCommand(w, { type: 'launchArk', to: 'frost' })).toBe(false);
  });

  it('carries the hold and the pack between zones', () => {
    const w = built();
    w.items = { scrap: 3 };
    expect(containerSlots(w, ARK_HOLD)).toBe(24);
    expect(applyCommand(w, { type: 'transfer', container: ARK_HOLD, id: 'scrap', dir: 'put' })).toBe(true);
    fly(w, 'frost');
    expect(w.containers[ARK_HOLD].scrap).toBe(1);
    expect(containerSlots(w, ARK_HOLD)).toBe(24);
    expect(w.items.scrap).toBe(2);
  });

  it('asks for a platform and a refit before flying home', () => {
    const w = built();
    fly(w, 'frost');
    expect(applyCommand(w, { type: 'launchArk', to: 'basin' })).toBe(false);
    w.items = { ...PLATFORM_COST };
    expect(applyCommand(w, { type: 'deliverPlatform' })).toBe(true);
    expect(travelState(w).platform.built).toBe(true);
    expect(arkSpot(w).x).toBe(FROST_PLATFORM.x);
    expect(applyCommand(w, { type: 'launchArk', to: 'basin' })).toBe(false);
    w.items = { ...REFIT_COST, cell: 2 };
    w.containers[ARK_HOLD] = { cell: 4 };
    expect(applyCommand(w, { type: 'refitArk' })).toBe(true);
    expect(travelState(w).spent).toBe(false);
    fly(w, 'basin');
    expect(travelState(w).flights).toBe(2);
    // leaving again from the basin needs a refit too
    expect(applyCommand(w, { type: 'launchArk', to: 'frost' })).toBe(false);
  });

  it('knows the warm cabin', () => {
    const w = built();
    const s = arkSpot(w);
    expect(inArkCabin(w, s.x, s.y + 1.75 + 0.9, s.z)).toBe(true);
    expect(inArkCabin(w, s.x, s.y + 0.9, s.z)).toBe(false);
    expect(inArkCabin(w, s.x + 4, s.y + 1.75 + 0.9, s.z)).toBe(false);
  });
});

describe('the Drowned City course', () => {
  /** A world whose Frost Spine exit is earned: all three logs and the Vi gate there. */
  const downriver = () => {
    const w = built();
    fly(w, 'frost');
    w.logs = FROST_LOGS.map((l) => l.id);
    w.factors = { air: FROST_VI_GATE, water: 0, soil: 0, life: 0 };
    w.items = { ...PLATFORM_COST };
    expect(applyCommand(w, { type: 'deliverPlatform' })).toBe(true);
    travelState(w).spent = false;
    return w;
  };

  it('opens on the Frost Spine exit rule, wherever you are', () => {
    const w = built();
    expect(drownedOpen(w)).toBe(false);
    expect(openCourses(w)).toEqual(['frost']);
    expect(applyCommand(w, { type: 'launchArk', to: 'drowned' })).toBe(false);
    const f = downriver();
    expect(openCourses(f)).toEqual(['basin', 'drowned']);
    fly(f, 'basin');
    expect(openCourses(f)).toEqual(['frost', 'drowned']);
  });

  it('needs room for the arrival crate only on the first visit', () => {
    const w = downriver();
    w.items = { scrap: BASE_INVENTORY_SLOTS - DROWNED_FREE_SLOTS + 1 };
    expect(canLaunch(w, 'drowned', BASE_INVENTORY_SLOTS)).toBe(false);
    w.items = { scrap: BASE_INVENTORY_SLOTS - DROWNED_FREE_SLOTS };
    expect(canLaunch(w, 'drowned', BASE_INVENTORY_SLOTS)).toBe(true);
    fly(w, 'drowned');
    travelState(w).spent = false;
    travelState(w).drownedPlatform = { delivered: {}, built: true };
    fly(w, 'basin');
    travelState(w).spent = false;
    w.items = { scrap: BASE_INVENTORY_SLOTS };
    expect(canLaunch(w, 'drowned', BASE_INVENTORY_SLOTS)).toBe(true);
  });

  it('stands on the yard until a platform is built, and needs one to leave', () => {
    const w = downriver();
    fly(w, 'drowned');
    travelState(w).spent = false;
    expect(arkSpot(w)).toMatchObject({ x: 0, z: 0 });
    expect(applyCommand(w, { type: 'launchArk', to: 'frost' })).toBe(false);
    w.items = { ...PLATFORM_COST };
    expect(applyCommand(w, { type: 'deliverPlatform' })).toBe(true);
    expect(platformOf(travelState(w), 'drowned').built).toBe(true);
    expect(arkSpot(w)).toMatchObject({ x: DROWNED_PLATFORM.x, z: DROWNED_PLATFORM.z });
    expect(canLaunch(w, 'frost', BASE_INVENTORY_SLOTS)).toBe(true);
    expect(canLaunch(w, 'basin', BASE_INVENTORY_SLOTS)).toBe(true);
    // the Frost Spine's platform is its own
    expect(travelState(w).platform.built).toBe(true);
  });
});
