import { audio } from './engine';
import { STEP_TAKES } from './footsteps';

export type Surface = 'dust' | 'grass' | 'rock' | 'metal' | 'water' | 'snow' | 'ice';

export interface AudioFrame {
  dt: number;
  x: number;
  y: number;
  z: number;
  grounded: boolean;
  /** Movement keys held. Steps only count while the player is actually walking (no steps from settling or sliding). */
  moving?: boolean;
  sprint: boolean;
  /** Camera forward vector, for 3D placement. */
  fwd: { x: number; y: number; z: number };
  /** 0..1 world restoration. */
  terraform: number;
  /** 0..24 hour of day. */
  hour: number;
  surface: Surface;
  indoors: boolean;
  /** head under water (the Drowned City) */
  under?: boolean;
  /** Frost Spine has its own ambience until it is well thawed. */
  frost?: boolean;
  /** Optional: true while a menu is open. Omit to leave pausing to audio.setPaused / the 'game-pause' event. */
  paused?: boolean;
}

/**
 * Turns game state into sound each frame: footsteps by distance walked, landing thumps, and the
 * ambience bed chosen by restoration level and time of day. One-shot gameplay sounds (tools, gathering,
 * building, machines) are fired directly with `audio.play(id, { pos })`.
 */
export class GameAudio {
  private px = NaN;
  private pz = NaN;
  private stride = 0;
  private lastTake = -1;
  private ambKey = '';
  private warmed = new Set<string>();
  /** seconds on the ground since the last landing: no steps in the air or on the frame of a hop */
  private groundT = 0;
  private air = 0;
  private wasGrounded = true;
  private alt = 0;
  /** Counts for headless tests. */
  steps = 0;

  constructor() {
    audio.startMusic();
  }

  update(f: AudioFrame) {
    if (f.paused !== undefined) audio.setPaused(f.paused);
    if (audio.isPaused) {
      this.px = NaN;
      return;
    }
    audio.listener({ x: f.x, y: f.y, z: f.z }, f.fwd);

    // footsteps: one step per stride walked while on the ground
    if (!Number.isNaN(this.px)) {
      const d = Math.hypot(f.x - this.px, f.z - this.pz);
      if (f.moving === false) this.stride = 0;
      else if (!f.grounded || this.groundT < 0.12) this.stride = Math.min(this.stride, 1.2);
      else if (d < 2 && d > 0.004) {
        this.stride += d;
        const len = f.sprint ? 3.0 : 2.2;
        if (this.stride >= len) {
          this.stride -= len;
          this.step(f);
        }
      }
    }
    this.px = f.x;
    this.pz = f.z;

    // landing
    this.groundT = f.grounded ? this.groundT + f.dt : 0;
    if (f.grounded) {
      if (!this.wasGrounded && this.air > 0.3)
        audio.play('land', { volume: Math.min(1, 0.5 + this.air * 0.5), jitter: 0.04 });
      this.air = 0;
    } else this.air += f.dt;
    this.wasGrounded = f.grounded;

    this.ambience(f);
  }

  private step(f: AudioFrame) {
    this.steps++;
    this.alt ^= 1;
    // a single footfall (the step-* sounds are eight-step walking demos for the sound lab)
    let take = Math.floor(Math.random() * STEP_TAKES);
    if (take === this.lastTake) take = (take + 1) % STEP_TAKES;
    this.lastTake = take;
    const set = f.surface === 'dust' && f.sprint ? 'foot-dust-run' : `foot-${f.surface}`;
    const id = `${set}-${take}`;
    if (!this.warmed.has(set)) {
      // render every take of this surface now, so later steps never skip while one is being made
      this.warmed.add(set);
      for (let i = 0; i < STEP_TAKES; i++)
        void audio.load(`${set}-${i}`).catch(() => this.warmed.delete(set));
    }
    audio.play(id, { volume: (f.sprint ? 0.8 : 0.6) * (this.alt ? 0.92 : 1), jitter: 0.05 });
  }

  // wind comes and goes: a quiet bed most of the time, an occasional swell every minute or two
  private windT = 0;
  private nextGust = 40 + Math.random() * 50;
  private gust = 0; // 0..1 envelope
  private gustLen = 0;
  private windLevel(dt: number): number {
    this.windT += dt;
    if (this.gustLen <= 0 && this.windT >= this.nextGust) {
      this.gustLen = 10 + Math.random() * 8;
      this.windT = 0;
    }
    if (this.gustLen > 0) {
      this.gustLen -= dt;
      this.gust = Math.min(1, this.gust + dt / 4);
      if (this.gustLen <= 0) this.nextGust = 60 + Math.random() * 70;
    } else this.gust = Math.max(0, this.gust - dt / 6);
    const s = this.gust * this.gust * (3 - 2 * this.gust);
    return 0.3 + 0.45 * s;
  }

  private ambience(f: AudioFrame) {
    const wind = this.windLevel(f.dt);
    const night = f.hour < 5.5 || f.hour >= 20;
    const dusk = f.hour >= 17.5 && f.hour < 20;
    let bed: string;
    if (f.frost && f.terraform < 0.55)
      bed = f.terraform > 0.25 ? 'amb-frost-thaw' : night || dusk ? 'amb-frost-night' : 'amb-frost-day';
    else if (f.terraform < 0.2) bed = night ? 'amb-ruined-night' : 'amb-ruined-day';
    else if (f.terraform < 0.5) bed = night ? 'amb-ruined-night' : 'amb-recovering-day';
    else bed = night ? 'amb-restored-night' : dusk ? 'amb-restored-dusk' : 'amb-restored-day';
    // only push a new mix when the level has moved noticeably (each call schedules gain ramps)
    const level = Math.round((f.indoors ? 0.25 : wind) * 50) / 50;
    const key = `${bed}|${f.indoors ? 1 : 0}|${level}|${f.under ? 1 : 0}`;
    if (key === this.ambKey) return;
    this.ambKey = key;
    audio.setSubmerged(!!f.under);
    audio.setAmbience(
      f.under
        ? [{ id: 'amb-underwater', level: 1.2 }]
        : f.indoors
          ? [
              { id: bed, level: 0.25 },
              { id: 'amb-habitat', level: 0.9 },
            ]
          : [{ id: bed, level }],
    );
  }
}
