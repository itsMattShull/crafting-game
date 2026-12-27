/**
 * The Drowned City's water: under the surface, going in and out of it, the boats, the tide warning and the floors
 * that give way. All made in code like the rest of the sound library.
 */
import * as D from './dsp';
import { Rng, type Buf } from './dsp';
import type { SoundDef } from './library';

const TAU = Math.PI * 2;
const loop = (x: Buf, level: number): Buf[] => D.normalize([D.makeLoop(D.dcBlock(x), 1.5)], level);
const shot = (x: Buf, level: number, out = 0.02): Buf[] =>
  D.normalize([D.fade(D.dcBlock(x), 0.003, out)], level);
const env = (len: number, attack: number, tau: number) => (t: number) =>
  Math.min(1, t / attack) * Math.exp(-Math.max(0, t - attack) / tau) * Math.min(1, (len - t) / 0.02);

/** A rising bubble: a short sine that slides up. */
function bubble(out: Buf, rng: Rng, at: number, level: number, lo = 260, hi = 900) {
  const f = rng.range(lo, hi);
  const len = rng.range(0.035, 0.09);
  D.mixInto(
    out,
    D.chirp(f, f * rng.range(1.5, 2.4), len, (t) => Math.sin((Math.PI * t) / len) ** 2),
    at,
    level,
  );
}

/** A wash of water: filtered noise with a swell, plus the droplets that break off it. */
function wash(out: Buf, rng: Rng, at: number, len: number, f: number, level: number) {
  const hiss = D.bp(D.mul(D.white(len, rng), env(len, len * 0.18, len * 0.28)), f, 0.8);
  D.mixInto(out, hiss, at, level);
  const low = D.lp(D.mul(D.pink(len, rng), env(len, len * 0.1, len * 0.3)), f * 0.4);
  D.mixInto(out, low, at, level * 1.4);
}

export const waterSounds: SoundDef[] = [
  {
    id: 'amb-underwater',
    category: 'Ambience',
    title: 'Under the water',
    desc: 'Heard with your head under: a muffled pressure rumble, slow swells and the odd stream of bubbles.',
    loop: true,
    make: () => {
      const T = 14;
      const rng = new Rng(301);
      const out = D.lp(D.brown(T, rng), 220);
      D.mul(out, (t) => 0.8 + 0.2 * Math.sin(TAU * 0.14 * t));
      const hum = D.gen(T, (t) => Math.sin(TAU * 54 * t) + 0.7 * Math.sin(TAU * 54.6 * t));
      D.mixInto(out, hum, 0, 0.05);
      D.mixInto(out, D.lp(D.pink(T, new Rng(302)), 700), 0, 0.08);
      for (const at of [1.4, 4.9, 8.2, 11.6]) {
        const n = Math.floor(rng.range(3, 8));
        for (let i = 0; i < n; i++) bubble(out, rng, at + i * rng.range(0.05, 0.14), 0.1);
      }
      return loop(out, 0.45);
    },
  },
  {
    id: 'water-splash',
    category: 'Interaction',
    title: 'Splash in',
    desc: 'Going into deep water.',
    make: () => {
      const rng = new Rng(311);
      const out = D.buf(1.1);
      wash(out, rng, 0, 0.8, 1500, 0.9);
      D.mixInto(
        out,
        D.chirp(150, 55, 0.25, (t) => Math.exp(-t / 0.07)),
        0,
        0.8,
      );
      for (let i = 0; i < 16; i++) bubble(out, rng, rng.range(0.15, 0.95), rng.range(0.05, 0.16));
      return shot(out, 0.75, 0.1);
    },
  },
  {
    id: 'water-surface',
    category: 'Interaction',
    title: 'Surfacing',
    desc: 'Your head breaking the surface: a slosh and water running off the visor.',
    make: () => {
      const rng = new Rng(321);
      const out = D.buf(0.9);
      wash(out, rng, 0, 0.45, 2100, 0.7);
      for (let i = 0; i < 12; i++) {
        const f = rng.range(1400, 3400);
        D.mixInto(
          out,
          D.chirp(f, f * 1.4, 0.015, (t) => Math.exp(-t / 0.004)),
          rng.range(0.18, 0.8),
          rng.range(0.08, 0.25),
        );
      }
      return shot(out, 0.55, 0.1);
    },
  },
  {
    id: 'swim-stroke',
    category: 'Footsteps',
    title: 'Swim stroke',
    desc: 'One arm sweep while swimming.',
    make: () => {
      const rng = new Rng(331);
      const out = D.buf(0.6);
      wash(out, rng, 0, 0.55, 900, 0.8);
      for (let i = 0; i < 4; i++) bubble(out, rng, rng.range(0.1, 0.45), 0.08, 350, 1100);
      return shot(out, 0.4, 0.1);
    },
  },
  {
    id: 'boat-paddle',
    category: 'Vehicles',
    title: 'Raft paddle',
    desc: 'The paddle wheel of the Raft dipping.',
    make: () => {
      const rng = new Rng(341);
      const out = D.buf(0.7);
      wash(out, rng, 0.02, 0.45, 1200, 0.8);
      wash(out, rng, 0.22, 0.4, 700, 0.5);
      D.mixInto(
        out,
        D.chirp(190, 120, 0.09, (t) => Math.exp(-t / 0.025)),
        0,
        0.45,
      );
      return shot(out, 0.45, 0.1);
    },
  },
  {
    id: 'boat-motor',
    category: 'Vehicles',
    title: 'Skiff motor',
    desc: 'The Skiff running: a clean electric whine over the churn of the screw.',
    loop: true,
    make: () => {
      const T = 6;
      const out = D.gen(
        T,
        (t) =>
          Math.sin(TAU * 112 * t) +
          0.5 * Math.sin(TAU * 224 * t) +
          0.22 * Math.sin(TAU * 448 * t + Math.sin(TAU * 3 * t)),
      );
      D.scale(out, 0.16);
      const churn = D.lp(D.pink(T, new Rng(351)), 650);
      D.mixInto(
        out,
        D.mul(churn, (t) => 0.7 + 0.3 * Math.sin(TAU * 7 * t)),
        0,
        0.9,
      );
      D.mixInto(out, D.bp(D.white(T, new Rng(352)), 2400, 0.8), 0, 0.03);
      return loop(out, 0.4);
    },
  },
  {
    id: 'tide-horn',
    category: 'UI & feedback',
    title: 'Tide warning',
    desc: 'The city’s old flood horn, far off: two long low notes before the water comes up.',
    make: () => {
      const out = D.buf(4.4);
      for (const at of [0, 1.9]) {
        const note = D.tone(
          146.8,
          1.7,
          [1, 0.6, 0.42, 0.22, 0.12],
          (t) => Math.min(1, t / 0.18) * Math.min(1, (1.7 - t) / 0.5),
          0.006,
          4,
        );
        D.mixInto(out, note, at, 0.5);
        D.mixInto(
          out,
          D.tone(147.9, 1.7, [1, 0.4], (t) => Math.min(1, t / 0.18) * Math.min(1, (1.7 - t) / 0.5)),
          at,
          0.3,
        );
      }
      const far = D.mono(D.reverb(D.lp(out, 1100), 0.45, 0.86, 0.4, 2));
      return shot(far, 0.6, 0.5);
    },
  },
  {
    id: 'floor-creak',
    category: 'Interaction',
    title: 'Floor creaking',
    desc: 'A rotten floor taking weight: two seconds of groaning before it goes.',
    make: () => {
      const rng = new Rng(361);
      const out = D.buf(2.1);
      for (const at of [0, 0.55, 1.05, 1.45, 1.75]) {
        const len = rng.range(0.22, 0.4);
        const f = rng.range(130, 260);
        const groan = D.gen(len, (t) => {
          const k = f * (1 + 0.25 * Math.sin(TAU * 9 * t));
          return ((t * k) % 1) * 2 - 1;
        });
        D.mul(groan, (t) => Math.sin((Math.PI * t) / len) ** 2);
        D.mixInto(out, D.bp(groan, rng.range(500, 1100), 4), at, 0.5 + at * 0.4);
        D.mixInto(
          out,
          D.hp(
            D.mul(D.white(0.02, rng), (t) => Math.exp(-t / 0.004)),
            1500,
          ),
          at,
          0.4,
        );
      }
      return shot(out, 0.7, 0.05);
    },
  },
  {
    id: 'floor-collapse',
    category: 'Interaction',
    title: 'Floor giving way',
    desc: 'The crack, the slabs falling and the splash below.',
    make: () => {
      const rng = new Rng(371);
      const out = D.buf(1.8);
      D.mixInto(
        out,
        D.mul(D.white(0.12, rng), (t) => Math.exp(-t / 0.02)),
        0,
        0.8,
      );
      for (let i = 0; i < 14; i++) {
        const at = rng.range(0.02, 0.8);
        const f = rng.range(70, 220);
        D.mixInto(
          out,
          D.chirp(f, f * 0.6, 0.18, (t) => Math.exp(-t / 0.045)),
          at,
          rng.range(0.25, 0.7),
        );
        D.mixInto(
          out,
          D.bp(
            D.mul(D.white(0.08, rng), (t) => Math.exp(-t / 0.018)),
            rng.range(600, 2600),
            1.5,
          ),
          at,
          rng.range(0.2, 0.5),
        );
      }
      D.mixInto(out, D.lp(D.mul(D.brown(1.6, rng), env(1.6, 0.05, 0.4)), 300), 0.05, 0.9);
      return shot(out, 0.85, 0.2);
    },
  },
];
