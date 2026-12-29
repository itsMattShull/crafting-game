/** Runs the zones the player is not in (sim/catchup.ts) off the main thread, so no frame waits for it. */
import { catchUpAway } from './sim/catchup';
import type { WorldState } from './sim/world';

onmessage = (e: MessageEvent<WorldState>) => {
  const world = e.data;
  catchUpAway(world);
  postMessage({ away: world.away, nextId: world.nextId, pet: world.pet });
};
