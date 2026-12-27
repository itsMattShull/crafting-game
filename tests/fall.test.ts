import { describe, expect, it } from 'vitest';
import { Physics } from '../src/physics/physics';
import { PlayerBody, type PlayerInput } from '../src/physics/player';
import { padOf, terrainHeight } from '../src/sim/build';
import { CHUNK_SIZE, heightAt } from '../src/sim/terrain';
import { applyCommand, createWorld } from '../src/sim/world';

const STILL: PlayerInput = { moveX: 0, moveZ: 0, jump: false, sprint: false, yaw: 0 };

/** A room cut into a slope, and the spot inside it where taking it away raises the ground the most. */
function roomCutIntoSlope() {
  const w = createWorld(1337);
  w.free = true;
  for (let x = -200; x <= 200; x += 7)
    for (let z = -200; z <= 200; z += 7) {
      if (!applyCommand(w, { type: 'place', piece: 'room', aimX: x, aimZ: z, variant: 0, rot: 0 })) continue;
      const room = w.structures[0];
      const pad = padOf(room, w.seed);
      for (let dx = -1.2; dx <= 1.2; dx += 0.4)
        for (let dz = -1.2; dz <= 1.2; dz += 0.4)
          if (heightAt(room.x + dx, room.z + dz, w.seed) - pad.y > 1.6)
            return { w, room, x: room.x + dx, z: room.z + dz };
      applyCommand(w, { type: 'remove', id: room.id });
    }
  throw new Error('no slope found');
}

async function standInsideThenTakeApart() {
  const { w, room, x, z } = roomCutIntoSlope();
  const physics = await Physics.create(w.seed);
  physics.field = terrainHeight(w);
  physics.update(x, z, 9);
  physics.syncStructures(w.structures, w.doors);
  const player = new PlayerBody(physics, x, room.y + 1, z);
  for (let i = 0; i < 90; i++) player.step(1 / 60, STILL);
  expect(player.fellThrough).toBe(false);

  applyCommand(w, { type: 'remove', id: room.id });
  physics.field = terrainHeight(w);
  physics.reshapeRect(x - CHUNK_SIZE, z - CHUNK_SIZE, x + CHUNK_SIZE, z + CHUNK_SIZE);
  physics.syncStructures(w.structures, w.doors);
  return { w, physics, player, x, z };
}

describe('falling through the map', () => {
  it('notices a player left under the ground when a building is taken apart', async () => {
    const { player } = await standInsideThenTakeApart();
    expect(player.fellThrough).toBe(true);
    for (let i = 0; i < 180; i++) player.step(1 / 60, STILL);
    expect(player.fellThrough).toBe(true);
  });

  it('stands them on top of the returned ground, where they stay', async () => {
    const { w, player, x, z } = await standInsideThenTakeApart();
    player.liftOntoGround();
    for (let i = 0; i < 180; i++) player.step(1 / 60, STILL);
    expect(player.fellThrough).toBe(false);
    expect(player.feetY).toBeGreaterThan(heightAt(x, z, w.seed) - 0.8);
  });

  it('leaves a player who is over the ground where they are', async () => {
    const physics = await Physics.create(1337);
    physics.update(3, 4, 9);
    const player = new PlayerBody(physics, 3, heightAt(3, 4, 1337) + 5, 4);
    player.liftOntoGround();
    expect(player.pos.y).toBeCloseTo(heightAt(3, 4, 1337) + 5);
    expect(player.fellThrough).toBe(false);
  });
});
