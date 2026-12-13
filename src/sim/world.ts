/**
 * Authoritative game state. Plain, JSON-serializable data only; no renderer, DOM or physics types.
 * All mutations go through commands so a server can later validate and replicate them.
 */
export const SIM_DT = 1 / 60;

export interface WorldState {
  version: 1;
  seed: number;
  tick: number;
  /** 0 = ruined and harsh, 1 = fully restored. Placeholder for the real 4-meter Vitality Index. */
  terraform: number;
}

export type Command = { type: 'setTerraform'; value: number };

export function createWorld(seed = 1337): WorldState {
  return { version: 1, seed, tick: 0, terraform: 0 };
}

export function applyCommand(state: WorldState, cmd: Command): void {
  switch (cmd.type) {
    case 'setTerraform':
      state.terraform = Math.min(1, Math.max(0, cmd.value));
      break;
  }
}

export function stepWorld(state: WorldState): void {
  state.tick++;
}

/** Fixed-timestep accumulator. Returns the render interpolation alpha. */
export class FixedStepper {
  private acc = 0;
  constructor(
    private readonly dt: number,
    private readonly maxSteps = 5,
  ) {}
  advance(frameSeconds: number, step: (dt: number) => void): number {
    this.acc += Math.min(frameSeconds, 0.25);
    let n = 0;
    while (this.acc >= this.dt && n++ < this.maxSteps) {
      step(this.dt);
      this.acc -= this.dt;
    }
    if (n >= this.maxSteps) this.acc = 0;
    return this.acc / this.dt;
  }
}
