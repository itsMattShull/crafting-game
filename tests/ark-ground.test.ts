import { describe, expect, it } from 'vitest';
import { cacheSites } from '../src/sim/caches';
import { padsOf, type Structure } from '../src/sim/build';
import type { Machine } from '../src/sim/machines';
import { liftSave } from '../src/sim/ground-migrate';
import { LAKE_TOP } from '../src/sim/grove';
import { LANDMARK_BY_ID } from '../src/sim/landmark-data';
import { ARK_GROUND, GROUND_REV, heightAt, landmarkFloor, makeHeightFn } from '../src/sim/terrain';
import { createWorld } from '../src/sim/world';

const SEED = 1337;
const { x: AX, z: AZ } = LANDMARK_BY_ID.launch_platform;

describe('the raised ground round the Seed Ark', () => {
  it('is all clear of the full lake within 80 m, platform included', () => {
    createWorld(SEED);
    for (let dx = -ARK_GROUND.r; dx <= ARK_GROUND.r; dx += 5)
      for (let dz = -ARK_GROUND.r; dz <= ARK_GROUND.r; dz += 5)
        if (Math.hypot(dx, dz) <= ARK_GROUND.r)
          expect(heightAt(AX + dx, AZ + dz, SEED)).toBeGreaterThan(LAKE_TOP + 2);
    expect(landmarkFloor('launch_platform', SEED)).toBeGreaterThan(LAKE_TOP + 2);
  });

  it('never lowers ground, and leaves the rest of the basin alone', () => {
    createWorld(SEED);
    for (let x = -700; x <= 500; x += 13)
      for (let z = -900; z <= 100; z += 13) {
        const rose = heightAt(x, z, SEED) - heightAt(x, z, SEED, 0);
        expect(rose).toBeGreaterThanOrEqual(-1e-9);
        // beyond the blend (and the platform pad's own skirt) nothing moves
        if (Math.hypot(x - AX, z - AZ) > ARK_GROUND.r + ARK_GROUND.blend) expect(rose).toBeCloseTo(0, 9);
      }
  });

  it('keeps every cache where older saves had it', () => {
    createWorld(SEED);
    for (const c of cacheSites(SEED)) {
      if (c.log || c.y > 20) continue;
      expect(c.y).toBeGreaterThanOrEqual(heightAt(c.x, c.z, SEED, 0) - 1e-9);
    }
  });

  it('moves an older save up with the ground, once', () => {
    const w = createWorld(SEED);
    delete w.ground;
    const x = AX + 60;
    const z = AZ + 40;
    const old = heightAt(x, z, SEED, 0);
    const floor = old + 0.2;
    const room = (id: number, dx: number): Structure => ({
      id,
      type: 'room',
      x: x + dx,
      y: floor,
      z,
      rot: 0,
    });
    w.structures = [room(1, 0), room(2, 4)];
    const outX = x + 30;
    w.machines = [
      { id: 3, type: 'workbench', x: outX, y: heightAt(outX, z, SEED, 0), z, rot: 0, working: true },
      { id: 4, type: 'workbench', x, y: floor, z, rot: 0, working: true },
    ] as Machine[];
    w.drops = [{ id: 5, item: 'scrap', x: outX + 5, y: heightAt(outX + 5, z, SEED, 0), z }];
    w.bags = [{ id: 6, x: 10, y: 3, z: 10, tick: 0 }];
    const player = { x: outX, y: heightAt(outX, z, SEED, 0) + 1.1, z };
    liftSave({ world: w, player });
    expect(w.ground).toBe(GROUND_REV);
    const [a, b] = w.structures;
    expect(a.y).toBeCloseTo(b.y, 9);
    expect(a.y).toBeGreaterThan(LAKE_TOP + 2);
    const ground = makeHeightFn(SEED, padsOf(w.structures, SEED));
    expect(w.machines[1].y).toBeCloseTo(a.y, 9);
    expect(Math.abs(w.machines[0].y - ground(outX, z))).toBeLessThan(1);
    expect(w.drops[0].y).toBeCloseTo(heightAt(outX + 5, z, SEED), 6);
    expect(player.y).toBeCloseTo(heightAt(outX, z, SEED) + 1.1, 6);
    // far from the Ark nothing moved
    expect(w.bags[0].y).toBe(3);
    const y = a.y;
    liftSave({ world: w, player });
    expect(w.structures[0].y).toBe(y);
  });

  it('brings a save made on the 250 m ground back down', () => {
    const w = createWorld(SEED);
    w.ground = 1;
    // 150 m out: raised by the first shape, left alone now
    const x = AX + 150;
    const up = heightAt(x, AZ, SEED, 1);
    expect(up - heightAt(x, AZ, SEED)).toBeGreaterThan(1);
    w.structures = [{ id: 1, type: 'room', x, y: up + 0.1, z: AZ, rot: 0 }];
    w.drops = [{ id: 2, item: 'scrap', x: x + 20, y: heightAt(x + 20, AZ, SEED, 1), z: AZ }];
    liftSave({ world: w });
    expect(w.ground).toBe(GROUND_REV);
    expect(w.structures[0].y).toBeCloseTo(heightAt(x, AZ, SEED) + 0.1, 6);
    expect(w.drops[0].y).toBeCloseTo(heightAt(x + 20, AZ, SEED), 6);
  });

  it('moves the basin of a save whose player is in another zone', () => {
    const w = createWorld(SEED);
    delete w.ground;
    const old = heightAt(AX + 60, AZ, SEED, 0);
    w.zone = 'frost';
    w.away = { basin: { drops: [{ id: 1, item: 'scrap', x: AX + 60, y: old, z: AZ }] } };
    const player = { x: AX + 60, y: 5, z: AZ };
    liftSave({ world: w, player });
    createWorld(SEED);
    expect(w.away.basin!.drops![0].y).toBeCloseTo(heightAt(AX + 60, AZ, SEED), 6);
    expect(player.y).toBe(5);
  });
});
