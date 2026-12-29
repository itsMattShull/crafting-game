/**
 * Keeps the zones the player is not in up to date while playing (Matt, 2026-12-29): a copy of the world goes to
 * catchup.worker.ts and what it ran comes back. The time each zone is owed is in the save either way, so a failed or
 * skipped run loses nothing.
 */
import { refreshBlueprints, type WorldState } from './sim/world';

type Result = Pick<WorldState, 'away' | 'nextId' | 'pet'>;

/** Longer than any run should take: a Save is not held up past this. */
const WAIT_MS = 15_000;

export function createAwayZones(world: WorldState, travelling: () => boolean) {
  let worker: Worker | null = null;
  let running: Promise<void> | null = null;

  function run(): Promise<void> {
    return new Promise((done) => {
      const finish = () => {
        clearTimeout(timer);
        running = null;
        done();
      };
      const fail = (e: unknown) => {
        console.warn('away zones', e);
        worker?.terminate();
        worker = null;
        finish();
      };
      const timer = setTimeout(() => fail('timed out'), WAIT_MS);
      try {
        worker ??= new Worker(new URL('./catchup.worker.ts', import.meta.url), { type: 'module' });
        worker.onerror = fail;
        worker.onmessage = (e: MessageEvent<Result>) => {
          // a flight that started meanwhile has already swapped the zones round
          if (!travelling()) {
            world.away = e.data.away;
            world.nextId = Math.max(world.nextId, e.data.nextId);
            // the Glimmer is left alone while its nest is here: the game is running it
            if (!world.machines.some((m) => m.id === world.pet?.home)) world.pet = e.data.pet;
            refreshBlueprints(world);
          }
          finish();
        };
        worker.postMessage(world);
      } catch (e) {
        fail(e);
      }
    });
  }

  return {
    refresh(): Promise<void> {
      if (travelling() || !Object.values(world.away ?? {}).some((z) => z.leftAt)) return Promise.resolve();
      return (running ??= run());
    },
  };
}
