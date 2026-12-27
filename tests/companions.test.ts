import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HAUL_SLOTS, ROOST_SLOTS, SATCHEL_SLOTS, surfaceAt } from '../src/sim/companions';
import { DROWNED_AREAS } from '../src/sim/drowned-terrain';
import type { Machine } from '../src/sim/machines';
import { producerSlots } from '../src/sim/production';
import { RECIPE_BY_KEY } from '../src/sim/recipes';
import { SKERRY_DIVE_SECONDS, SKERRY_SEARCH_SECONDS, diveSpot, stepSkerry } from '../src/sim/skerry';
import { sailPerch, satchelKey, stepSail, type SailInput } from '../src/sim/skimsail';
import { applyCommand, containerSlots, createWorld } from '../src/sim/world';
import { setActiveZone } from '../src/sim/zone';

beforeAll(() => setActiveZone('drowned'));
afterAll(() => setActiveZone('basin'));

/** A world with both homes set on the ferry yard, where the first base goes. */
function world() {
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
  const roost = put('animal_habitat_6', 8);
  return { w, haul, roost };
}

const input = (m: Machine, over: Partial<SailInput> = {}): SailInput => ({
  player: { x: m.x + 20, y: m.y, z: m.z },
  ahead: { x: 0, z: 1 },
  boating: false,
  open: true,
  time: 12,
  busy: false,
  ...over,
});

describe('Habitat levels 5 and 6', () => {
  it('are built only in the Drowned City, one of each, with their own slots', () => {
    const { w, haul, roost } = world();
    expect(RECIPE_BY_KEY.get('machine:animal_habitat_5')!.label).toBe('Skerry Haul-out');
    expect(RECIPE_BY_KEY.get('machine:animal_habitat_6')!.label).toBe('Skimsail Roost');
    expect(producerSlots(haul)).toBe(HAUL_SLOTS);
    expect(producerSlots(roost)).toBe(ROOST_SLOTS);
    expect(containerSlots(w, satchelKey(roost.id))).toBe(SATCHEL_SLOTS);
    expect(
      applyCommand(w, {
        type: 'placeMachine',
        machine: 'animal_habitat_5',
        aimX: haul.x,
        aimZ: haul.z - 9,
        rot: 0,
      }),
    ).toBe(false);
    expect(applyCommand(w, { type: 'levelMachine', id: haul.id, delta: 1 })).toBe(false);
    expect(applyCommand(w, { type: 'levelMachine', id: haul.id, delta: -1 })).toBe(false);
  });

  it('the Skerry dives for salvage and leaves it in its crate', () => {
    const { w, haul } = world();
    const level = 0;
    expect(diveSpot(w, haul.x, haul.z, level, 0)).not.toBeNull();
    const there = { x: haul.x + 100, y: haul.y, z: haul.z };
    const seen: string[] = [];
    for (let t = 0; t < SKERRY_SEARCH_SECONDS + SKERRY_DIVE_SECONDS + 300; t += 0.1) {
      for (const e of stepSkerry(w, { player: there, afloat: false, time: 12, tideClock: 0, level }, 0.1))
        seen.push(e.type);
      if (Object.keys(w.containers[`machine:${haul.id}`] ?? {}).length) break;
    }
    expect(seen).toContain('found');
    expect(Object.values(w.containers[`machine:${haul.id}`])).toEqual([1]);
    expect(w.skerry!.mode).toBe('rest');
  });

  it('swims along when you take to the water, and comes in to a whistle', () => {
    const { w, haul } = world();
    const spot = diveSpot(w, haul.x, haul.z, 0, 0)!;
    const me = { x: spot.x, y: 0, z: spot.z };
    const inWater = { player: me, afloat: true, time: 12, tideClock: 0, level: 0 };
    for (let t = 0; t < 150; t += 0.1) stepSkerry(w, inWater, 0.1);
    expect(w.skerry!.mode).toBe('follow');
    expect(w.skerry!.wet).toBe(true);
    expect(Math.hypot(w.skerry!.x - me.x, w.skerry!.z - me.z)).toBeLessThan(8);
    expect(applyCommand(w, { type: 'skerryWhistle' })).toBe(true);
    for (let t = 0; t < 10; t += 0.1) stepSkerry(w, inWater, 0.1);
    expect(Math.hypot(w.skerry!.x - me.x, w.skerry!.z - me.z)).toBeLessThan(3);
  });

  it('slaps the water over a sunken crate near you until you open it', () => {
    const { w, haul } = world();
    const spot = diveSpot(w, haul.x, haul.z, 0, 0)!;
    const cache = {
      id: 900,
      kind: 'field_locker' as const,
      ...spot,
      y: surfaceAt(w, spot.x, spot.z).y,
      rot: 0,
      loot: {},
    };
    const me = { x: spot.x + 8, y: 0, z: spot.z };
    let slaps = 0;
    for (let t = 0; t < 60; t += 0.1)
      for (const e of stepSkerry(
        w,
        { player: me, afloat: true, time: 12, tideClock: 0, level: 0, caches: [cache] },
        0.1,
      ))
        if (e.type === 'slap') slaps++;
    expect(slaps).toBeGreaterThan(3);
    w.collected.push(cache.id);
    for (let t = 0; t < 3; t += 0.1)
      stepSkerry(w, { player: me, afloat: true, time: 12, tideClock: 0, level: 0, caches: [cache] }, 0.1);
    expect(w.skerry!.mode).not.toBe('slap');
  });

  it('the Skimsail comes to a whistle, waits, and takes its load home into the lockers', () => {
    const { w, roost } = world();
    const me = input(roost);
    stepSail(w, me, 0.1);
    expect(w.skimsail!.mode).toBe('perch');
    applyCommand(w, { type: 'sailWhistle' });
    for (let t = 0; t < 20 && w.skimsail!.mode !== 'wait'; t += 0.05) stepSail(w, me, 0.05);
    expect(w.skimsail!.mode).toBe('wait');
    expect(Math.hypot(w.skimsail!.x - me.player.x, w.skimsail!.z - me.player.z)).toBeLessThan(2.5);

    w.items.scrap = 3;
    const key = satchelKey(roost.id);
    for (let i = 0; i < 3; i++)
      expect(applyCommand(w, { type: 'transfer', container: key, id: 'scrap', dir: 'put' })).toBe(true);
    expect(applyCommand(w, { type: 'sailSend' })).toBe(true);
    let home = false;
    for (let t = 0; t < 30 && !home; t += 0.05) home = stepSail(w, me, 0.05).some((e) => e.type === 'home');
    expect(home).toBe(true);
    expect(w.skimsail!.y).toBeCloseTo(sailPerch(roost).y, 1);
    // no locker by the roost: it lays them in the basket
    expect(applyCommand(w, { type: 'sailUnload' })).toBe(true);
    expect(w.containers[`machine:${roost.id}`].scrap).toBe(3);
    expect(w.containers[key]?.scrap ?? 0).toBe(0);
  });

  it('the Skimsail comes down a few steps off, walks up to you, and follows you about on foot', () => {
    const { w, roost } = world();
    const me = input(roost);
    const stand = () => (me.player.y = surfaceAt(w, me.player.x, me.player.z).y);
    stand();
    const run = (seconds: number, each: () => void) => {
      for (let t = 0; t < seconds; t += 0.05) {
        stepSail(w, me, 0.05);
        each();
      }
    };
    const s = () => w.skimsail!;
    const off = () => Math.hypot(s().x - me.player.x, s().z - me.player.z);
    stepSail(w, me, 0.05);
    applyCommand(w, { type: 'sailWhistle' });
    let landed = 0;
    let fell = 0;
    run(20, () => {
      if (s().mode === 'land') landed = off();
      // one leap and then a glide: once it is coming down it never climbs again
      if (s().mode === 'fly' && s().climb < -0.2) fell++;
      if (fell > 3 && s().mode === 'fly') expect(s().climb).toBeLessThan(0.05);
    });
    expect(landed).toBeGreaterThan(2.5);
    expect(fell).toBeGreaterThan(3);
    expect(off()).toBeLessThan(2.5);

    // you walk off: it comes along on its feet, on the ground all the way
    const modes = new Set<string>();
    let fastest = 0;
    run(10, () => {
      me.player.x += 0.05 * 3;
      stand();
      modes.add(s().mode);
      fastest = Math.max(fastest, s().speed ?? 0);
      expect(Math.abs(s().y - surfaceAt(w, s().x, s().z).y)).toBeLessThan(0.3);
    });
    expect(modes).toEqual(new Set(['wait', 'walk']));
    expect(fastest).toBeGreaterThan(2);
    run(10, () => {});
    expect(off()).toBeLessThan(3);
  });

  it('the Skimsail takes the air by itself, potters about by its roost and hops back up', () => {
    const { w, roost } = world();
    const me = input(roost);
    const seen: string[] = [];
    for (let t = 0; t < 200; t += 0.05) {
      stepSail(w, me, 0.05);
      const mode = w.skimsail!.mode;
      if (seen[seen.length - 1] !== mode) seen.push(mode);
      if (mode === 'perch' && seen.length > 3) break;
    }
    expect(seen.slice(0, 3)).toEqual(['perch', 'loop', 'land']);
    expect(seen).toContain('walk');
    expect(seen.slice(-4)).toEqual(['takeoff', 'fly', 'land', 'perch']);
  });

  it('will not try to land indoors', () => {
    const { w, roost } = world();
    stepSail(w, input(roost), 0.1);
    applyCommand(w, { type: 'sailWhistle' });
    const events = stepSail(w, input(roost, { open: false }), 0.1);
    expect(events.map((e) => e.type)).toContain('nowhere');
    expect(w.skimsail!.mode).toBe('perch');
  });
});
