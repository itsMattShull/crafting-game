import * as D from './dsp';
import { Rng, SR, type Buf } from './dsp';
import type { SoundDef } from './library';

const TAU = Math.PI * 2;
const loopFrom = (x: Buf, level: number): Buf[] => D.normalize([D.makeLoop(D.dcBlock(x), 1.5)], level);

/**
 * Four-cylinder engine model. Each firing event excites body/exhaust resonances, so the sound is a
 * stream of slightly uneven "chugs" (not a smooth synth tone). rpm(t) can wander for a living feel.
 * `misfire(t)` is the probability of skipping a firing (used for starting up).
 */
function engine(
  seconds: number,
  rpm: (t: number) => number,
  seed: number,
  o: { drive: number; misfire?: (t: number) => number },
): Buf {
  const rng = new Rng(seed);
  const n = Math.round(seconds * SR);
  const pulses = new Float32Array(n);
  const ticks = new Float32Array(n);
  const cyl = [1, 0.82, 0.94, 0.76];
  let ph = rng.next();
  let k = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    ph += ((rpm(t) / 60) * 2) / SR; // 4-stroke, 4 cylinders: two firings per revolution
    if (ph >= 1) {
      ph -= 1;
      k++;
      if (rng.next() < (o.misfire ? o.misfire(t) : 0)) continue;
      const jitter = 1 + (rng.next() - 0.5) * 0.18;
      const at = Math.min(n - 1, i + Math.floor(rng.next() * 40));
      pulses[at] += cyl[k % 4] * jitter * (0.6 + o.drive * 0.8);
      ticks[Math.min(n - 1, i + 300)] += 0.2 * (0.5 + rng.next());
    }
  }
  // body resonances ring after each firing
  const lowRes = D.bp(pulses, 110, 3.5);
  const midRes = D.bp(pulses, 230, 3);
  const exhaust = D.bp(pulses, 520, 2.2);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = lowRes[i] * 1.6 + midRes[i] * 1.1 + exhaust[i] * (0.5 + o.drive * 0.5);
  D.softclip(out, 0.9 + o.drive * 0.7);
  // intake / combustion noise pulsing with the firing rate, and valve tick
  const intake = D.bp(D.pink(seconds, new Rng(seed + 1)), 700, 0.8);
  for (let i = 0; i < n; i++) out[i] += intake[i] * 0.02 * (0.6 + o.drive);
  D.mixInto(out, D.hp(D.lp(ticks, 3500), 1200), 0, 0.12 + o.drive * 0.05);
  return D.lp(out, 2400 + o.drive * 900, 0.7);
}

function roadNoise(seconds: number, seed: number, speed: number): Buf {
  const rng = new Rng(seed);
  const out = D.buf(seconds);
  // tyre hum
  D.mixInto(
    out,
    D.mul(D.lp(D.pink(seconds, new Rng(seed + 1)), 900), (t) => 0.5 + 0.1 * Math.sin(TAU * 0.4 * t)),
    0,
    0.5 * speed,
  );
  // gravel: dense small impacts, in swells
  const gr = D.buf(seconds);
  for (let i = 0; i < seconds * 700 * speed; i++) {
    const at = rng.range(0, seconds - 0.01);
    const f = rng.range(1500, 4500);
    D.mixInto(
      gr,
      D.bp(
        D.mul(D.white(0.006, rng), (t) => Math.exp(-t / 0.0012)),
        f,
        2,
      ),
      at,
      rng.range(0.15, 0.7) * (0.5 + 0.5 * Math.sin(TAU * 0.7 * at + 1) ** 2),
    );
  }
  D.mixInto(out, gr, 0, 0.35 * speed);
  // low rumble and occasional suspension bumps
  D.mixInto(out, D.lp(D.brown(seconds, new Rng(seed + 2)), 160), 0, 0.5 * speed);
  for (let i = 0; i < seconds * 0.8; i++) {
    const at = rng.range(0, seconds - 0.4);
    D.mixInto(
      out,
      D.chirp(70, 45, 0.25, (t) => Math.exp(-t / 0.07)),
      at,
      rng.range(0.15, 0.4) * speed,
    );
    D.mixInto(
      out,
      D.bp(
        D.mul(D.white(0.15, rng), (t) => Math.exp(-t / 0.04)),
        500,
        1,
      ),
      at,
      0.12 * speed,
    );
  }
  return out;
}

export const vehicleSounds: SoundDef[] = [
  {
    id: 'rover-idle',
    category: 'Vehicles',
    title: 'Rover idle (loop)',
    desc: 'A rugged four-cylinder utility engine ticking over: uneven low chugs, a little valve tick and intake noise. Modelled from firing pulses rather than a synth tone.',
    loop: true,
    make: () => {
      const T = 8;
      const eng = engine(
        T,
        (t) => 840 + 22 * Math.sin(TAU * 0.5 * t) + 12 * Math.sin(TAU * 2.2 * t + 1),
        301,
        { drive: 0.1 },
      );
      D.scale(eng, 0.9);
      D.mixInto(eng, D.lp(D.brown(T, new Rng(302)), 120), 0, 0.06);
      return loopFrom(eng, 0.5);
    },
  },
  {
    id: 'rover-drive',
    category: 'Vehicles',
    title: 'Rover driving (loop)',
    desc: 'The same engine under load at higher revs, with tyre hum, gravel crunch, suspension bumps and a little wind. Pitch-shift or crossfade with idle by speed in game.',
    loop: true,
    make: () => {
      const T = 8;
      const eng = engine(
        T,
        (t) => 1750 + 160 * Math.sin(TAU * 0.25 * t) + 40 * Math.sin(TAU * 1.3 * t + 2),
        311,
        { drive: 0.4 },
      );
      D.scale(eng, 0.7);
      const out = new Float32Array(eng.length);
      D.mixInto(out, eng, 0, 1);
      D.mixInto(out, roadNoise(T, 312, 0.55), 0, 0.9);
      D.mixInto(
        out,
        D.mul(D.bp(D.pink(T, new Rng(313)), 650, 0.6), () => 0.05),
        0,
        1,
      );
      return loopFrom(D.lp(D.lp(out, 1400, 0.6), 1800, 0.5), 0.3);
    },
  },
  {
    id: 'rover-start',
    category: 'Vehicles',
    title: 'Rover start-up',
    desc: 'Starter motor cranking, the engine catching with a couple of rough firings, then settling to idle.',
    make: () => {
      const T = 3.4;
      const out = D.buf(T);
      // starter motor: gritty whirr with a cranking pulse
      const crank = D.gen(
        1.1,
        (t) =>
          (Math.sin(TAU * 140 * t) + 0.4 * Math.sin(TAU * 280 * t)) *
          (0.55 + 0.45 * Math.sin(TAU * 9 * t)) *
          Math.min(1, t / 0.05) *
          (t > 1 ? Math.max(0, 1 - (t - 1) / 0.1) : 1),
      );
      D.mixInto(
        out,
        D.lp(
          D.mul(crank, (t) => 0.5 + 0.5 * Math.sin(TAU * 3.5 * t) ** 2),
          900,
        ),
        0.1,
        0.35,
      );
      D.mixInto(out, D.bp(D.white(1.1, new Rng(321)), 2200, 1.5), 0.1, 0.02);
      D.mixInto(
        out,
        D.chirp(90, 70, 0.1, (t) => Math.exp(-t / 0.03)),
        0.08,
        0.6,
      );
      // engine catches at ~0.9 s, revs up then settles
      const eng = engine(
        T - 0.8,
        (t) =>
          300 +
          650 * D.smooth(0, 0.5, t) +
          250 * Math.exp(-Math.pow((t - 0.7) / 0.3, 2)) -
          120 * D.smooth(1.0, 2, t) * 0 +
          20 * Math.sin(TAU * 1.5 * t),
        322,
        {
          drive: 0.25,
          misfire: (t) => Math.max(0, 0.6 - t * 1.2),
        },
      );
      D.mul(eng, (t) => D.smooth(0, 0.25, t));
      D.mixInto(out, eng, 0.8, 0.95);
      return D.normalize([D.fade(D.dcBlock(out), 0.005, 0.2)], 0.7);
    },
  },
  {
    id: 'hover-drone',
    category: 'Vehicles',
    title: 'Hover drone / lift (loop)',
    desc: 'A ducted fan: broadband air rush with a faint blade-pass flutter and low turbine tone. Quieter and smoother than before.',
    loop: true,
    make: () => {
      const T = 6;
      const air = D.mul(
        D.bp(D.pink(T, new Rng(331)), 1300, 0.45),
        (t) => 0.8 + 0.2 * Math.sin(TAU * 52 * t) * 0.5,
      );
      const out = D.scale(air, 0.6);
      D.mixInto(out, D.hp(D.white(T, new Rng(332)), 6000), 0, 0.02);
      D.mixInto(
        out,
        D.lp(
          D.gen(T, (t) => Math.sin(TAU * 210 * t) + 0.4 * Math.sin(TAU * 420.5 * t)),
          700,
        ),
        0,
        0.05,
      );
      D.mixInto(out, D.lp(D.brown(T, new Rng(333)), 150), 0, 0.3);
      return loopFrom(out, 0.45);
    },
  },
];
