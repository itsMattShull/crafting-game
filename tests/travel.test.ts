import { describe, expect, it } from 'vitest';
import {
  ARK_HOLD,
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
  recommendedFor,
} from '../src/sim/travel';
import { slotsUsed } from '../src/sim/inventory';
import { FROST_LOGS, FROST_VI_GATE } from '../src/sim/lore';
import { applyCommand, arkState, containerSlots, createWorld, travelState } from '../src/sim/world';
import { BASE_INVENTORY_SLOTS } from '../src/data/gear';
import { ARRIVAL_CRATE_ID } from '../src/sim/frost-crate';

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
  it('needs only a built Ark for the frost', () => {
    const w = createWorld(1337);
    expect(canLaunch(w, 'frost')).toBe(false);
    arkState(w).built = true;
    expect(canLaunch(w, 'frost')).toBe(true);
  });

  it('flies with a full pack and leaves the arrival crate loot in the crate until there is room', () => {
    const w = built();
    w.items = { fiber: BASE_INVENTORY_SLOTS };
    fly(w, 'frost');
    expect(w.items).toEqual({ fiber: BASE_INVENTORY_SLOTS });
    expect(applyCommand(w, { type: 'openCache', id: ARRIVAL_CRATE_ID })).toBe(true);
    const key = `cache:${ARRIVAL_CRATE_ID}`;
    const loot = { ...w.containers[key] };
    expect(applyCommand(w, { type: 'takeAll', container: key })).toBe(false);
    expect(w.containers[key]).toEqual(loot);
    // room for one: one comes out, the rest stays
    w.items = { fiber: BASE_INVENTORY_SLOTS - 1 };
    expect(applyCommand(w, { type: 'takeAll', container: key })).toBe(true);
    expect(slotsUsed(w.items, w.inventory)).toBe(BASE_INVENTORY_SLOTS);
    expect(slotsUsed(w.containers[key])).toBe(slotsUsed(loot) - 1);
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

  it('flies with a full pack, the first time and after', () => {
    const w = downriver();
    w.items = { fiber: BASE_INVENTORY_SLOTS };
    fly(w, 'drowned');
    travelState(w).spent = false;
    travelState(w).drownedPlatform = { delivered: {}, built: true };
    fly(w, 'basin');
    travelState(w).spent = false;
    expect(canLaunch(w, 'drowned')).toBe(true);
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
    expect(canLaunch(w, 'frost')).toBe(true);
    expect(canLaunch(w, 'basin')).toBe(true);
    // the Frost Spine's platform is its own
    expect(travelState(w).platform.built).toBe(true);
  });
});

describe('Recommended Resources', () => {
  const counts = (rows: { id: string; have: number }[]) =>
    Object.fromEntries(rows.map((r) => [r.id, r.have]));

  it('lists the platform and the flight back, counting each material once', () => {
    const w = built();
    w.items = { alloy: 10, scrap: 3 };
    w.containers[ARK_HOLD] = { cell: 2 };
    const r = recommendedFor(w, 'frost')!;
    expect(Object.fromEntries(r.platform.map((x) => [x.id, x.need]))).toEqual(PLATFORM_COST);
    expect(Object.fromEntries(r.back.map((x) => [x.id, x.need]))).toEqual(REFIT_COST);
    expect(counts(r.platform)).toEqual({ alloy: 8, scrap: 3, clay: 0 });
    expect(counts(r.back)).toEqual({ cell: 2, alloy: 2, circuit: 0 });
    expect(recommendedFor(w, 'basin')).toBeNull();
  });

  it('drops the platform once it is built and sets aside this departure’s refit', () => {
    const w = built();
    fly(w, 'frost');
    w.items = { ...PLATFORM_COST };
    applyCommand(w, { type: 'deliverPlatform' });
    w.items = { ...REFIT_COST };
    applyCommand(w, { type: 'refitArk' });
    fly(w, 'basin');
    w.items = { cell: 8 };
    const r = recommendedFor(w, 'frost')!;
    expect(r.platform).toEqual([]);
    // six of the eight cells are wanted to leave the basin first
    expect(counts(r.back)).toEqual({ cell: 2, alloy: 0, circuit: 0 });
  });
});
