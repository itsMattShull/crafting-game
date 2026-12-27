/**
 * The Seed Ark in the running game: where it stands, its collision, the walk-in cabin you can use things in, and the
 * cinematics (lifting off, the approach over the Drowned City, landing, and the hop onto a newly built platform).
 * The crossing between lifting off and arriving is drawn by crossing.worker.ts while the next zone loads.
 */
import * as THREE from 'three';
import { ArkModel, arkSolids, LANDED } from '../render/ark';
import {
  ARK_CHART_AT,
  ARK_HOLD_AT,
  ARK_RAMP_AT,
  CABIN,
  CABIN_STAND,
  PLATFORM_SITES,
  arkHere,
  arkSpot,
  inArkCabin,
  platformOf,
  travelOf,
  type Spot,
  type TravelWorld,
} from '../sim/travel';
import { ZONES, zoneOf, type ZoneId } from '../sim/zone';
import { CROSS_SECONDS, type Crossing, type Veil } from './crossing';
import { Puffs } from './puffs';
import { FLIGHT_LOOKS } from './looks';
import { LandingPad } from './landing-pad';
import { APPROACH_SECONDS, approachPose, finalLeg } from './drowned-approach';

export type ArkTarget = 'hold' | 'chart' | 'ramp' | 'platform';

export interface ArkSceneHooks {
  scene: THREE.Scene;
  physics: {
    setSolids(key: string, solids: { positions: Float32Array; indices: Uint32Array }[]): void;
    clearSolids(key: string): void;
  };
  world: TravelWorld & { structures: { x: number; z: number }[]; machines: { x: number; z: number }[] };
  ground(x: number, z: number): number;
  player(): { x: number; y: number; z: number };
  /** put the player down (body centre) looking `yaw` */
  place(x: number, y: number, z: number, yaw: number): void;
  play(id: string, volume?: number, rate?: number): void;
  sustain(id: string, volume: number, rate?: number): void;
  /** a cinematic starts or ends: take away and give back control and the HUD */
  cinematic(on: boolean): void;
  /** the screen is white at the end of a launch: fly (changes zone and reloads) */
  depart(to: ZoneId): void;
  /** the flight is over and the player is aboard in the new zone */
  arrived(): void;
}

const LAUNCH_END = 10.1;
const LAND_TIME = 7;
/** Coming in over Lowmarket takes a little longer than dropping straight down. */
const DROWNED_LAND_TIME = 9;
/** How long Space is held to skip the approach. */
const SKIP_HOLD = 0.7;
/** The thickest the haze gets while flying in, so the tower and the city read from hundreds of metres off. */
const APPROACH_HAZE = 0.0017;
const LAND_HEIGHT = 70;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const ramp = (a: number, b: number, t: number) => {
  const v = clamp01((t - a) / (b - a));
  return v * v * (3 - 2 * v);
};

type State = 'idle' | 'launch' | 'crossing' | 'approach' | 'landing' | 'hop';

export class ArkScene {
  readonly ark: ArkModel;
  private puffs = new Puffs();
  /** water thrown off a wet deck (the Drowned City) */
  private spray = new Puffs({ gravity: 11, lift: 8, size: 0.26, grow: 0.3, alpha: 0.9, life: 0.7 });
  private pad: LandingPad | null = null;
  private heading = 0;
  private shot = -1;
  private spaceHeld = -1;
  private hint: HTMLElement;
  private state: State = 'idle';
  private t = 0;
  private to: ZoneId = 'basin';
  private rampTarget = 1;
  private solidsKey = '';
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private shake = 0;
  private cues = new Set<string>();
  private crossing: Crossing | null = null;
  private ready = false;
  private skipOffered = false;
  private hopFrom: Spot = { x: 0, y: 0, z: 0 };
  private card: HTMLElement;

  constructor(
    private hooks: ArkSceneHooks,
    base: string,
    private veil: Veil,
  ) {
    this.ark = new ArkModel(base);
    this.ark.group.visible = false;
    hooks.scene.add(this.ark.group, this.puffs.points, this.spray.points);
    void this.ark.load().catch((e) => console.warn('seed ark failed to load', e));
    const site = PLATFORM_SITES[zoneOf(hooks.world)];
    if (site) {
      this.pad = new LandingPad(base, hooks.world, site, hooks.ground, hooks.physics);
      hooks.scene.add(this.pad.group);
    }
    this.card = document.createElement('div');
    this.card.id = 'zone-card';
    this.hint = document.createElement('div');
    this.hint.id = 'approach-skip';
    this.hint.innerHTML = 'Hold Space to skip<i></i>';
    this.hint.hidden = true;
    document.body.append(this.card, this.hint);
  }

  private onSpace = (e: KeyboardEvent) => {
    if (e.code !== 'Space' || e.repeat) return;
    e.preventDefault();
    this.spaceHeld = e.type === 'keydown' ? 0 : -1;
  };

  /** The screen belongs to a cinematic: no control, no survival, no HUD. */
  get busy(): boolean {
    return this.state !== 'idle';
  }
  /** A ceiling on the fog's density this frame (the air is clear for the flight in). */
  get hazeCap(): number {
    if (this.state === 'approach') return APPROACH_HAZE;
    if (this.state !== 'landing' || !this.drowned) return Infinity;
    // thickening back to the zone's own as the Ark settles
    return APPROACH_HAZE + 0.03 * ramp(this.landTime * 0.45, this.landTime + 2, this.t);
  }
  /** The crossing covers the game completely (nothing underneath needs drawing). */
  get covered(): boolean {
    return this.state === 'crossing' && !!this.crossing;
  }

  private get frost() {
    return zoneOf(this.hooks.world) === 'frost';
  }
  private get drowned() {
    return zoneOf(this.hooks.world) === 'drowned';
  }
  private get landTime() {
    return this.drowned ? DROWNED_LAND_TIME : LAND_TIME;
  }
  private get look() {
    return FLIGHT_LOOKS[zoneOf(this.hooks.world)];
  }

  private spot(): Spot {
    return arkSpot(this.hooks.world);
  }

  inCabin(): boolean {
    const p = this.hooks.player();
    return inArkCabin(this.hooks.world, p.x, p.y, p.z);
  }

  // ---- arriving aboard, waking aboard, getting clear ---------------------------------------------
  private boardPlayer() {
    const s = this.spot();
    this.hooks.place(s.x + CABIN_STAND.x, s.y + CABIN.floor + 0.95, s.z + CABIN_STAND.z, CABIN_STAND.yaw);
  }

  /** Wake in the cabin (the Frost Spine's fallback after blacking out). False if there is no Ark here. */
  wakeAboard(): boolean {
    if (!arkHere(this.hooks.world)) return false;
    this.rampTarget = 1;
    this.ark.pose.ramp = 1;
    this.solidsKey = '';
    this.syncSolids();
    this.boardPlayer();
    return true;
  }

  /** If the Ark has just appeared round the player, stand them at the foot of its ramp. */
  clearOfHull() {
    if (!arkHere(this.hooks.world) || this.inCabin()) return;
    const s = this.spot();
    const p = this.hooks.player();
    if (Math.abs(p.x - s.x) < 3.6 && p.z - s.z > -2.9 && p.z - s.z < 5.1 && p.y - s.y < 4.5)
      this.hooks.place(s.x + 0.4, s.y + 1.1, s.z + 6, 0);
  }

  // ---- using things aboard -----------------------------------------------------------------------
  aim(eye: THREE.Vector3, fwd: THREE.Vector3): ArkTarget | null {
    if (this.busy) return null;
    const w = this.hooks.world;
    const site = PLATFORM_SITES[zoneOf(w)];
    if (site) {
      const p = this.hooks.player();
      if (Math.hypot(p.x - site.console.x, p.z - site.console.z) < 2.4) return 'platform';
    }
    if (!this.inCabin()) return null;
    const s = arkSpot(w);
    let best: ArkTarget | null = null;
    let bestDot = 0.86;
    const consider = (id: ArkTarget, at: [number, number, number]) => {
      const dx = s.x + at[0] - eye.x;
      const dy = s.y + at[1] - eye.y;
      const dz = s.z + at[2] - eye.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > 3) return;
      const dot = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / (d || 1);
      if (dot > bestDot) {
        bestDot = dot;
        best = id;
      }
    };
    consider('hold', ARK_HOLD_AT);
    consider('chart', ARK_CHART_AT);
    if (this.rampTarget === 0) {
      consider('ramp', ARK_RAMP_AT);
      best ??= 'ramp';
    }
    return best;
  }

  prompt(target: ArkTarget): string {
    if (target === 'hold') return 'E  Open the Seed Ark hold';
    if (target === 'chart') return 'E  Flight chart';
    if (target === 'ramp') return 'E  Open the ramp';
    const built = platformOf(travelOf(this.hooks.world), zoneOf(this.hooks.world)).built;
    return built ? 'E  Flight chart' : 'E  Landing platform';
  }

  openRamp() {
    if (this.rampTarget === 1) return;
    this.rampTarget = 1;
    this.hooks.play('ark-ramp', 0.9);
  }

  /** Cabin light sources for the lamp pool, while anyone could see them. */
  lamps(night: number, from: THREE.Vector3): { p: [number, number, number]; intensity: number }[] {
    if (!this.ark.group.visible || this.busy) return [];
    const s = this.spot();
    if (Math.hypot(from.x - s.x, from.z - s.z) > 30) return [];
    const at = (x: number, y: number, z: number, intensity: number) => ({
      p: [s.x + x, s.y + y, s.z + z] as [number, number, number],
      intensity,
    });
    return [at(-0.8, 3.4, 0, 2.6 + night * 1.6), at(1.3, 3.4, 0, 2.6 + night * 1.6)];
  }

  // ---- cinematics --------------------------------------------------------------------------------
  private enter(state: State) {
    const was = this.busy;
    this.state = state;
    this.t = 0;
    this.cues.clear();
    if (was !== this.busy) this.hooks.cinematic(this.busy);
  }

  private cue(id: string, at: number, fn: () => void) {
    if (this.t >= at && !this.cues.has(id)) {
      this.cues.add(id);
      fn();
    }
  }

  /** Lift off for `to`. */
  launch(to: ZoneId) {
    if (this.busy) return;
    this.to = to;
    this.placeCamera();
    this.puffs.setColor(this.look.dust);
    this.spray.setColor(0xd4e8ea);
    this.enter('launch');
    this.veil.set(1, 'black', 0.35);
  }

  /** This page load is the end of a flight: the crossing is already up (see main.ts), covering the game. */
  beginArrival(crossing: Crossing | null) {
    // (the veil is main.ts's: white until the crossing's own picture is up)
    this.ready = false;
    this.skipOffered = false;
    // aboard from the start: the ground round the cabin is then built under the crossing, not all at once after it
    this.boardPlayer();
    this.placeCamera();
    this.puffs.setColor(this.look.dust);
    this.spray.setColor(0xd4e8ea);
    this.enter('crossing');
    this.crossing = crossing;
    if (travelOf(this.hooks.world).flights <= 1) this.cues.add('first');
  }

  /** The zone under the crossing is drawn and loaded. */
  zoneReady() {
    this.ready = true;
  }

  /** The crossing has gone white: swap to the landing underneath. Every flight ends with one, skipped or not. */
  private land() {
    this.veil.set(1, 'white');
    this.crossing?.dispose();
    this.crossing = null;
    if (this.drowned) this.startApproach();
    else this.enter('landing');
    this.veil.set(0, 'white', 1.6);
  }

  /** The Drowned City is seen on the way down: the sea gates, the Signal Tower and the drowned towers first. */
  private startApproach() {
    this.shot = -1;
    this.spaceHeld = -1;
    this.enter('approach');
    // a later visit may skip on to the landing
    if (travelOf(this.hooks.world).flights > 1) {
      addEventListener('keydown', this.onSpace, true);
      addEventListener('keyup', this.onSpace, true);
      this.hint.hidden = false;
    }
  }

  private endApproach() {
    removeEventListener('keydown', this.onSpace, true);
    removeEventListener('keyup', this.onSpace, true);
    this.hint.hidden = true;
    this.placeCamera();
    this.enter('landing');
  }

  /** The platform has just been finished: the Ark hops across from the old deck to it. */
  hop(from: Spot) {
    this.hopFrom = from;
    const to = this.spot();
    this.camPos.set((from.x + to.x) / 2 - 6, to.y + 11, to.z + 36);
    this.puffs.setColor(this.look.dust);
    this.enter('hop');
    this.veil.set(1, 'black', 0.3);
  }

  /**
   * Where the outside shots are taken from. In the basin the camera stands on the far side of the Ark from your base,
   * so you watch it leave over (or come home to) what you built; in the Frost Spine, from the south-west with the
   * Cold Stack beyond.
   */
  private placeCamera() {
    const s = this.spot();
    let dx = -1;
    let dz = 0.75;
    let lookX = s.x;
    let lookZ = s.z;
    const basin = zoneOf(this.hooks.world) === 'basin';
    if (this.drowned) {
      // from the south-east, watching it come in from over Lowmarket with the city beyond
      dx = 0.8;
      dz = 0.65;
    }
    if (basin) {
      const near = [...this.hooks.world.structures, ...this.hooks.world.machines].filter(
        (o) => Math.hypot(o.x - s.x, o.z - s.z) < 220,
      );
      const base = near.length
        ? {
            x: near.reduce((n, o) => n + o.x, 0) / near.length,
            z: near.reduce((n, o) => n + o.z, 0) / near.length,
          }
        : ZONES.basin.spawn;
      const d = Math.hypot(s.x - base.x, s.z - base.z) || 1;
      dx = (s.x - base.x) / d;
      dz = (s.z - base.z) / d + 0.55; // lean toward the ramp side, which faces +z
      lookX = s.x + (base.x - s.x) * 0.06;
      lookZ = s.z + (base.z - s.z) * 0.06;
    }
    let len = Math.hypot(dx, dz) || 1;
    if (basin) {
      // the Launch Platform's gantry tower stands north of the deck: keep it out of the shot
      const fromNorth = Math.atan2(dx / len, -dz / len);
      const clear = 0.75;
      if (Math.abs(fromNorth) < clear) {
        const a = fromNorth < 0 ? -clear : clear;
        dx = Math.sin(a);
        dz = -Math.cos(a);
        len = 1;
      }
    }
    const x = s.x + (dx / len) * 27;
    const z = s.z + (dz / len) * 27;
    this.camPos.set(x, Math.max(this.hooks.ground(x, z) + 2.4, s.y + 3.4), z);
    this.camLook.set(lookX, s.y + 2.8, lookZ);
  }

  /** A launch that could not happen after all. */
  abort() {
    this.rampTarget = 1;
    this.ark.pose.ramp = 1;
    this.solidsKey = '';
    this.enter('idle');
    this.veil.set(0, 'white', 0.6);
  }

  private cut() {
    this.boardPlayer();
    this.rampTarget = 0;
    this.ark.pose.ramp = 0;
    this.solidsKey = '';
    this.enter('idle');
    this.veil.set(0, 'black', 0.6);
    this.title();
    this.hooks.arrived();
  }

  private title() {
    this.card.innerHTML = `<div class="zc-name">${this.look.name}</div><div class="zc-sub">${this.look.arrival}</div>`;
    this.card.classList.add('show');
    setTimeout(() => this.card.classList.remove('show'), 4500);
  }

  private syncSolids() {
    const show = arkHere(this.hooks.world);
    const s = show ? this.spot() : null;
    const open = this.ark.pose.ramp > 0.9;
    const key = s ? `${s.x},${s.y.toFixed(2)},${s.z},${open}` : '';
    if (key === this.solidsKey) return;
    this.solidsKey = key;
    if (s) this.hooks.physics.setSolids('ark', [arkSolids(s, open)]);
    else this.hooks.physics.clearSolids('ark');
  }

  /** Every frame, before the camera is used. */
  update(dt: number, now: number, night: number, view: { x: number; z: number }) {
    this.t += dt;
    const t = this.t;
    const pose = this.ark.pose;
    const s = this.spot();
    let { x, y, z } = s;
    let visible = arkHere(this.hooks.world);
    let hum = 0;
    let wind = 0;
    let rate = 1;
    let rain = 0;
    let yaw = 0;

    if (this.state === 'idle') {
      const step = dt / 1.7;
      pose.ramp = clamp01(
        pose.ramp +
          Math.sign(this.rampTarget - pose.ramp) * Math.min(step, Math.abs(this.rampTarget - pose.ramp)),
      );
      pose.legs = LANDED.legs;
      pose.tilt = LANDED.tilt;
      pose.spin = Math.max(0, pose.spin - dt * 6);
      this.syncSolids();
    } else if (this.state === 'launch') {
      this.cue('out', 0.45, () => this.veil.set(0, 'black', 0.45));
      this.cue('ramp', 0.6, () => this.hooks.play('ark-ramp', 0.9));
      this.cue('lift', 3.0, () => this.hooks.play('ark-liftoff', 1));
      this.cue('cloud', 8.4, () => this.veil.set(1, 'white', 1.6));
      pose.ramp = 1 - ramp(0.6, 2.3, t);
      pose.spin = 24 * ramp(1.3, 3.4, t);
      pose.tilt = ramp(1.3, 3.0, t);
      pose.legs = ramp(3.9, 5.4, t);
      const up = Math.max(0, t - 3.2);
      y += 1.25 * up * up;
      hum = 0.25 + 0.75 * ramp(1.3, 3.5, t);
      rate = 0.8 + 0.35 * ramp(1.3, 4, t);
      wind = ramp(4, 9, t) * 0.7;
      if (t > 2.2 && y - s.y < 14) {
        this.puffs.stream(dt, 150 * ramp(2.2, 3.3, t), s.x, s.y + 0.1, s.z, 4.5, 9);
        if (this.drowned) this.spray.stream(dt, 240 * ramp(2.2, 3.3, t), s.x, s.y + 0.1, s.z, 4.5, 7);
      }
      this.cue('go', LAUNCH_END, () => this.hooks.depart(this.to));
    } else if (this.state === 'crossing') {
      y += LAND_HEIGHT;
      Object.assign(pose, { ramp: 0, legs: 1, tilt: 1, spin: 24 });
      visible = true;
      hum = 0.55;
      rate = 0.95;
      wind = 0.25 + 0.6 * ramp(1, 10, t);
      // the hull creaks with ice only where it is cold; rain sets in toward the Drowned City
      if (this.frost) {
        this.cue('creak', 6.5, () => this.hooks.play('ark-creak', 0.8));
        this.cue('creak2', 11, () => this.hooks.play('ark-creak', 0.6, 0.85));
      }
      this.cue('radio', 3.9, () => this.hooks.play('radio-call', 0.9));
      if (this.drowned) rain = ramp(3, 9, t);
      const c = this.crossing?.state.failed ? null : this.crossing;
      if (this.ready && !this.cues.has('first') && t > 3 && !this.skipOffered) {
        this.skipOffered = true;
        c?.allowSkip();
      }
      if (c?.state.white) this.land();
      else if (this.ready && t >= (c ? CROSS_SECONDS : 3))
        this.cue('finish', 0, () => (c ? c.finish() : this.land()));
    } else if (this.state === 'approach') {
      const a = approachPose(t);
      if (a.shot !== this.shot) {
        this.shot = a.shot;
        if (a.shot > 0) this.veil.set(0, 'black', 0.35);
      }
      // dip between shots and into the landing
      if (a.left < 0.25) this.cue(`dip${a.shot}`, 0, () => this.veil.set(1, 'black', 0.22));
      [x, y, z] = a.ark;
      yaw = a.yaw;
      this.camPos.set(...a.camera);
      this.camLook.set(...a.look);
      visible = true;
      Object.assign(pose, { ramp: 0, legs: 1, tilt: 1, spin: 24 });
      hum = 0.6;
      wind = 0.55;
      rain = 0.85;
      if (this.spaceHeld >= 0) this.spaceHeld += dt;
      (this.hint.lastElementChild as HTMLElement).style.transform =
        `scaleX(${clamp01(this.spaceHeld / SKIP_HOLD)})`;
      if (t >= APPROACH_SECONDS || this.spaceHeld >= SKIP_HOLD) {
        this.endApproach();
        this.veil.set(1, 'black');
        this.veil.set(0, 'black', 0.5);
        // this frame is the landing's first: hold the Ark where that starts
        const start = finalLeg(1);
        x = s.x + start.x;
        y = s.y + LAND_HEIGHT;
        z = s.z + start.z;
        yaw = start.yaw;
      }
    } else if (this.state === 'landing') {
      const land = this.landTime;
      const left = clamp01(1 - t / land);
      const h = LAND_HEIGHT * Math.pow(left, 2.1);
      y += h;
      if (this.drowned) {
        const leg = finalLeg(left);
        x += leg.x;
        z += leg.z;
        yaw = leg.yaw;
        rain = 0.7;
      }
      visible = true;
      pose.ramp = 0;
      pose.legs = clamp01((h - 1.5) / 13);
      pose.tilt = 1 - ramp(land + 0.4, land + 1.6, t);
      pose.spin = 24 * (1 - ramp(land, land + 1.7, t));
      hum = 0.85 * (1 - ramp(land, land + 1.5, t));
      rate = 1.05 - 0.3 * ramp(land - 2, land + 1.5, t);
      wind = 0.5 * left;
      if (h < 16 && t < land + 0.2) {
        this.puffs.stream(dt, 190 * (1 - h / 16), s.x, s.y + 0.1, s.z, 4.5, 8);
        if (this.drowned) this.spray.stream(dt, 320 * (1 - h / 16), x, s.y + 0.1, z, 4.5, 7);
      }
      if (t < land + 1.7)
        this.cue('thud', land, () => {
          this.hooks.play('ark-land', 1);
          this.puffs.burst(s.x, s.y + 0.1, s.z, 4.5, 160, 13);
          if (this.drowned) {
            this.hooks.play('ark-splash', 0.9);
            this.spray.burst(s.x, s.y + 0.1, s.z, 4.5, 360, 10);
          }
          this.shake = 0.22;
        });
      if (t < land + 2.4) this.cue('dip', land + 1.8, () => this.veil.set(1, 'black', 0.4));
      else this.veil.set(1, 'black');
      this.cue('aboard', land + 2.25, () => this.cut());
    } else {
      // hop
      const from = this.hopFrom;
      this.cue('out', 0.35, () => this.veil.set(0, 'black', 0.45));
      this.cue('ramp', 0.4, () => this.hooks.play('ark-ramp', 0.8));
      this.cue('lift', 1.6, () => this.hooks.play('ark-liftoff', 0.8, 1.15));
      const across = ramp(3.0, 7.0, t);
      const height = 13 * ramp(2.0, 4.2, t) * (1 - ramp(5.8, 8.4, t));
      x = from.x + (s.x - from.x) * across;
      z = from.z + (s.z - from.z) * across;
      y = from.y + (s.y - from.y) * across + height;
      visible = true;
      pose.ramp = t < 8.6 ? 1 - ramp(0.4, 1.9, t) : ramp(9, 10.4, t);
      pose.spin = 22 * ramp(1.0, 2.2, t) * (1 - ramp(8.5, 9.8, t));
      pose.tilt = ramp(1.0, 2.0, t) * (1 - ramp(8.8, 9.8, t));
      pose.legs = 0.6 * ramp(2.6, 3.8, t) * (1 - ramp(6.0, 7.4, t));
      hum = ramp(1, 2.5, t) * (1 - ramp(8.4, 9.8, t)) * 0.8;
      if ((t > 1.6 && t < 3.4) || (t > 7 && t < 8.5))
        this.puffs.stream(dt, 140, x, (t < 5 ? from.y : s.y) + 0.1, z, 4.5, 8);
      this.cue('thud', 8.4, () => {
        this.hooks.play('ark-land', 0.9);
        this.puffs.burst(s.x, s.y + 0.1, s.z, 4.5, 130, 11);
        this.shake = 0.18;
      });
      this.cue('ramp2', 9.0, () => this.hooks.play('ark-ramp', 0.8));
      this.camLook.set(x, y + 2.6, z);
      this.cue('dip', 11.2, () => this.veil.set(1, 'black', 0.35));
      this.cue('back', 11.6, () => {
        this.rampTarget = 1;
        pose.ramp = 1;
        this.solidsKey = '';
        this.enter('idle');
        this.veil.set(0, 'black', 0.5);
      });
    }

    this.ark.group.visible = visible;
    this.ark.group.position.set(x, y, z);
    this.heading = yaw;
    this.ark.group.rotation.y = this.heading;
    this.ark.setIce(this.frost);
    this.ark.setCabinVisible(Math.hypot(view.x - x, view.z - z) < 34);
    this.ark.update(now, dt, night);
    this.pad?.update(this.hooks.world, this.state === 'hop' ? this.t : 99);
    this.hooks.sustain('ark-hum', hum * 0.8, rate);
    this.hooks.sustain('ark-wind', wind * 0.7);
    this.hooks.sustain('ark-rain', rain * 0.7);
    this.shake = Math.max(0, this.shake - dt * 0.45);
  }

  /** During a cinematic, take the camera. Returns false when the player keeps it. */
  view(camera: THREE.PerspectiveCamera, now: number): boolean {
    const outside =
      this.state === 'crossing' ||
      this.state === 'approach' ||
      (this.state === 'launch' && this.t >= 0.4) ||
      (this.state === 'landing' && this.t < this.landTime + 2.25) ||
      (this.state === 'hop' && this.t >= 0.3);
    const fov = outside ? 55 : 72;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    if (!outside) return false;
    camera.position.copy(this.camPos);
    const g = this.ark.group.position;
    const look = this.camLook.clone();
    if (this.state !== 'hop' && this.state !== 'approach') {
      // follow the Ark: tilt after the climb and drift up a little with it, and turn after it on its way in
      const s = this.spot();
      const rise = Math.max(0, g.y - s.y);
      camera.position.y += rise * 0.2;
      look.y += rise * 0.86;
      look.x += (g.x - s.x) * 0.86;
      look.z += (g.z - s.z) * 0.86;
    }
    if (this.shake > 0) {
      camera.position.y += Math.sin(now * 53) * this.shake * 0.5;
      camera.position.x += Math.sin(now * 41) * this.shake * 0.3;
    }
    camera.lookAt(look);
    return true;
  }

  /** Dust and snow, after the camera has been placed. */
  drawEffects(dt: number, viewHeight: number, camera: THREE.PerspectiveCamera) {
    this.puffs.update(dt, viewHeight, camera.fov);
    this.spray.update(dt, viewHeight, camera.fov);
  }
}
