import { describe, expect, it } from 'vitest';
import {
  ARK_HOLD,
  FROST_PLATFORM,
  PLATFORM_COST,
  REFIT_COST,
  arkSpot,
  canLaunch,
  inArkCabin,
} from '../src/sim/travel';
import { applyCommand, arkState, containerSlots, createWorld, travelState } from '../src/sim/world';
import { BASE_INVENTORY_SLOTS } from '../src/data/gear';

const built = () => {
  const w = createWorld(1337);
  arkState(w).built = true;
  return w;
};
const fly = (w: ReturnType<typeof built>, to: 'basin' | 'frost') => {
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
