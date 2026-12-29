/** Supply lockers and the other caches are solid: the player is stopped by them (physics.setCaches). */
import { describe, expect, it } from 'vitest';
import { Physics } from '../src/physics/physics';
import { PlayerBody, type PlayerInput } from '../src/physics/player';
import { cacheSites, STARTER_ID } from '../src/sim/caches';

const SEED = 1337;
const STILL: PlayerInput = { moveX: 0, moveZ: 0, jump: false, sprint: false, yaw: 0 };
const locker = cacheSites(SEED).find((c) => c.id === STARTER_ID)!;

/** A player on the ground `dist` metres south of the starter locker, walking north at it for two seconds. */
async function walkAt(dist: number, sprint = false, jump = false) {
  const physics = await Physics.create(SEED);
  physics.update(locker.x, locker.z, 9);
  physics.setCaches(cacheSites(SEED));
  const player = new PlayerBody(physics, locker.x, locker.y + 1.2, locker.z + dist);
  for (let i = 0; i < 60; i++) player.step(1 / 60, STILL);
  let closest = Infinity;
  for (let i = 0; i < 120; i++) {
    player.step(1 / 60, { ...STILL, moveZ: 1, sprint, jump });
    closest = Math.min(closest, Math.hypot(player.pos.x - locker.x, player.pos.z - locker.z));
  }
  return { physics, player, closest };
}

describe('supply lockers', () => {
  for (const [name, sprint, jump] of [
    ['walking', false, false],
    ['sprinting', true, false],
    ['jumping', true, true],
  ] as const)
    it(`cannot be passed through ${name}`, async () => {
      // the body's radius and the locker's half depth keep the two centres apart
      expect((await walkAt(2, sprint, jump)).closest).toBeGreaterThan(0.45);
    });

  it('lets a player saved inside one walk out', async () => {
    const { player } = await walkAt(0);
    expect(Math.hypot(player.pos.x - locker.x, player.pos.z - locker.z)).toBeGreaterThan(1);
  });

  it('are walls to the animals too', async () => {
    const physics = await Physics.create(SEED);
    physics.setCaches(cacheSites(SEED));
    expect(physics.solidAt(locker.x, locker.y + 0.45, locker.z, 0.2)).toBe(true);
    expect(physics.solidAt(locker.x + 1, locker.y + 0.45, locker.z, 0.2)).toBe(false);
  });
});
