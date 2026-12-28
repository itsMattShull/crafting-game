import * as D from './dsp';
import { Rng, type Buf } from './dsp';
import { footstepSounds } from './footsteps';
import { music } from './music';
import { vehicleSounds } from './vehicles';
import { waterSounds } from './water';

export type Category =
  | 'Ambience'
  | 'Interaction'
  | 'Footsteps'
  | 'Grapple'
  | 'Vehicles'
  | 'UI & feedback'
  | 'Regrowth moments'
  | 'Music';

export interface SoundDef {
  id: string;
  category: Category;
  title: string;
  /** What it is for and what to listen for. */
  desc: string;
  loop?: boolean;
  make: () => Buf[]; // 1 channel or 2
}

const TAU = Math.PI * 2;
const sinLfo = (t: number, hz: number, ph = 0) => Math.sin(TAU * hz * t + ph);

// ---------------------------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------------------------
function finishLoop(x: Buf, level = 0.45): Buf[] {
  const l = D.makeLoop(D.dcBlock(x), 1.5);
  return D.normalize([l], level);
}
function finishShot(x: Buf, level = 0.8, fadeOut = 0.01): Buf[] {
  return D.normalize([D.fade(D.dcBlock(x), 0.002, fadeOut)], level);
}

/** Wind: band-passed noise with slow gusts. */
function wind(
  seconds: number,
  seed: number,
  o: { lo: number; hi: number; q?: number; gust: number; rumble: number; hiss?: number },
): Buf {
  const rng = new Rng(seed);
  const n = D.pink(seconds, rng);
  const lfo = (t: number) =>
    0.5 +
    0.5 * (0.5 * sinLfo(t, 0.07, seed) + 0.3 * sinLfo(t, 0.13, seed * 2) + 0.2 * sinLfo(t, 0.31, seed * 3));
  const body = D.bp(n, (t) => o.lo + (o.hi - o.lo) * lfo(t), o.q ?? 1.1);
  D.mul(body, (t) => 0.25 + o.gust * Math.pow(lfo(t), 1.8));
  const out = new Float32Array(body.length);
  D.mixInto(out, body, 0, 1);
  D.mixInto(out, D.lp(D.brown(seconds, new Rng(seed + 1)), 140), 0, o.rumble);
  if (o.hiss)
    D.mixInto(
      out,
      D.mul(D.hp(D.white(seconds, new Rng(seed + 2)), 3500), (t) => 0.03 * lfo(t) * lfo(t)),
      0,
      o.hiss * 10,
    );
  return out;
}

const birdEnv = (d: number) => (t: number) =>
  Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t / d))), 1.5);
function bird(kind: number, rng: Rng, base = 1): Buf {
  switch (kind % 4) {
    case 0: {
      const out = D.buf(0.5);
      const f = rng.range(3000, 4200) * base;
      for (let i = 0; i < 3; i++) D.mixInto(out, D.chirp(f, f * 1.35, 0.08, birdEnv(0.08)), i * 0.115, 1);
      return out;
    }
    case 1:
      return D.chirp(2100 * base, 2900 * base, 0.38, birdEnv(0.38), 0.012, 28);
    case 2:
      return D.chirp(3600 * base, 3300 * base, 0.5, birdEnv(0.5), 0.06, 55);
    default: {
      const out = D.buf(0.75);
      D.mixInto(out, D.chirp(760 * base, 700 * base, 0.22, birdEnv(0.22)), 0, 1);
      D.mixInto(out, D.chirp(600 * base, 520 * base, 0.3, birdEnv(0.3)), 0.28, 1);
      return out;
    }
  }
}
function scatterBirds(out: Buf, rng: Rng, count: number, level: number, kinds: number[] = [0, 1, 2, 3]) {
  for (let i = 0; i < count; i++) {
    const b = bird(rng.pick(kinds), rng, rng.range(0.9, 1.15));
    D.mixInto(out, D.hp(b, 400), rng.range(0.3, D.dur(out) - 1), level * rng.range(0.5, 1));
  }
}

function crickets(seconds: number, rng: Rng, voices: number, level: number): Buf {
  const out = D.buf(seconds);
  for (let v = 0; v < voices; v++) {
    const f = rng.range(4300, 5200);
    const period = rng.range(0.5, 0.7);
    let t0 = rng.range(0, period);
    while (t0 < seconds - 0.3) {
      for (let p = 0; p < 3; p++) {
        const pulse = D.gen(0.02, (t) => Math.sin(TAU * f * t) * Math.sin((Math.PI * t) / 0.02));
        D.mixInto(out, pulse, t0 + p * 0.045, level);
      }
      t0 += period * rng.range(0.95, 1.05);
    }
  }
  return out;
}

function drips(seconds: number, rng: Rng, rate: number): Buf {
  const out = D.buf(seconds);
  let t = rng.range(0.1, 1);
  while (t < seconds - 0.5) {
    const f = rng.range(700, 1800);
    D.mixInto(out, D.bell(f, 0.35, 1, [1, 2.0, 3.4], [1, 0.4, 0.2]), t, rng.range(0.3, 1));
    t += rng.range(0.4, 1) / rate;
  }
  return out;
}

/** Deep, sliding groans of ice under strain, each opening with a dull crack. */
function iceGroans(out: Buf, rng: Rng, at: number[], level: number) {
  for (const t0 of at) {
    const len = rng.range(0.9, 1.7);
    const f = rng.range(95, 170);
    const groan = D.chirp(
      f,
      f * rng.range(0.55, 0.75),
      len,
      (t) => Math.sin((Math.PI * t) / len) ** 2,
      0.05,
      9,
    );
    D.mixInto(out, D.bp(groan, f * 1.6, 2), t0, level);
    D.mixInto(
      out,
      D.lp(
        D.mul(D.white(0.25, rng), (t) => Math.exp(-t / 0.035)),
        700,
      ),
      t0,
      level * 0.9,
    );
  }
}

// ---------------------------------------------------------------------------------------------
// ambience
// ---------------------------------------------------------------------------------------------
const ambience: SoundDef[] = [
  {
    id: 'amb-ruined-day',
    category: 'Ambience',
    title: 'Ruined world, day',
    desc: 'Stage 0. Dry wind over dust, grit pattering, a distant metal creak. Empty and a little oppressive.',
    loop: true,
    make: () => {
      const T = 14;
      const out = wind(T, 11, { lo: 260, hi: 1100, gust: 1.2, rumble: 0.5, hiss: 0.25 });
      const rng = new Rng(5);
      for (let i = 0; i < 90; i++)
        D.mixInto(
          out,
          D.hp(
            D.mul(D.white(0.01, rng), (t) => Math.exp(-t / 0.002)),
            3500,
          ),
          rng.range(0, T - 0.1),
          rng.range(0.02, 0.07),
        );
      for (const at of [3.2, 9.4]) {
        const creak = D.gen(
          1.6,
          (t) =>
            Math.sin(TAU * (210 + 25 * Math.sin(t * 2.4)) * t) * 0.5 * Math.sin((Math.PI * t) / 1.6) ** 2,
        );
        D.mixInto(out, D.bp(creak, 420, 4), at, 0.05);
      }
      return finishLoop(out, 0.5);
    },
  },
  {
    id: 'amb-frost-day',
    category: 'Ambience',
    title: 'Frost Spine, frozen day',
    desc: 'A clean, hard wind with spindrift hissing over the crust, and now and then the sea ice groaning.',
    loop: true,
    make: () => {
      const T = 16;
      const out = wind(T, 111, { lo: 380, hi: 1700, q: 1.4, gust: 1.5, rumble: 0.45, hiss: 0.7 });
      iceGroans(out, new Rng(112), [4.1, 11.8], 0.16);
      return finishLoop(out, 0.5);
    },
  },
  {
    id: 'amb-frost-night',
    category: 'Ambience',
    title: 'Frost Spine, frozen night',
    desc: 'Lower, whistling wind. The ice ticks and groans as it tightens in the cold.',
    loop: true,
    make: () => {
      const T = 18;
      const rng = new Rng(121);
      const out = wind(T, 121, { lo: 200, hi: 800, q: 2.2, gust: 1.2, rumble: 0.6, hiss: 0.25 });
      iceGroans(out, rng, [2.6, 8.4, 14.2], 0.22);
      for (let i = 0; i < 14; i++)
        D.mixInto(
          out,
          D.bell(rng.range(1400, 3400), 0.12, 1, [1, 2.7], [1, 0.3]),
          rng.range(0, T - 0.3),
          rng.range(0.008, 0.03),
        );
      return finishLoop(out, 0.45);
    },
  },
  {
    id: 'amb-frost-thaw',
    category: 'Ambience',
    title: 'Frost Spine, thawing',
    desc: 'A softer breeze, meltwater running under the ice, steady drips and the odd floe knocking.',
    loop: true,
    make: () => {
      const T = 16;
      const rng = new Rng(131);
      const out = wind(T, 131, { lo: 320, hi: 1100, gust: 0.7, rumble: 0.3, hiss: 0.15 });
      D.scale(out, 0.6);
      const stream = D.mul(
        D.bp(D.pink(T, new Rng(132)), (t) => 900 + 320 * sinLfo(t, 0.17), 0.7),
        (t) => 0.16 * (0.65 + 0.35 * sinLfo(t, 0.13)),
      );
      D.mixInto(out, stream, 0, 1);
      D.mixInto(out, drips(T, rng, 1.8).subarray(0, out.length), 0, 0.022);
      iceGroans(out, rng, [6.5, 13.1], 0.12);
      return finishLoop(out, 0.42);
    },
  },
  {
    id: 'amb-ruined-night',
    category: 'Ambience',
    title: 'Ruined world, night',
    desc: 'Stage 0 at night. Lower, colder wind and a faint dark drone. Lonely rather than scary.',
    loop: true,
    make: () => {
      const T = 14;
      const out = wind(T, 21, { lo: 140, hi: 520, gust: 1, rumble: 0.7, hiss: 0.1 });
      const drone = D.gen(
        T,
        (t) =>
          (Math.sin(TAU * 55 * t) + 0.7 * Math.sin(TAU * 82.4 * t + 1) + 0.4 * Math.sin(TAU * 110.3 * t)) *
          (0.6 + 0.4 * sinLfo(t, 0.09)),
      );
      D.mixInto(out, D.lp(drone, 300), 0, 0.12);
      return finishLoop(out, 0.45);
    },
  },
  {
    id: 'amb-dust-storm',
    category: 'Ambience',
    title: 'Dust storm (hazard)',
    desc: 'Heavy gusts, hissing sand, rattling debris. Good for a weather event that forces you indoors.',
    loop: true,
    make: () => {
      const T = 12;
      const out = wind(T, 31, { lo: 350, hi: 2400, q: 0.8, gust: 2.2, rumble: 0.9, hiss: 1.2 });
      const rng = new Rng(8);
      for (let i = 0; i < 60; i++)
        D.mixInto(
          out,
          D.bp(
            D.mul(D.white(0.03, rng), (t) => Math.exp(-t / 0.006)),
            rng.range(900, 2600),
            3,
          ),
          rng.range(0, T - 0.1),
          rng.range(0.05, 0.25),
        );
      return finishLoop(out, 0.6);
    },
  },
  {
    id: 'amb-recovering-day',
    category: 'Ambience',
    title: 'Recovering, day',
    desc: 'Stage 2-3. A calm, sparse bed: soft breeze, a faint distant stream and one or two gentle bird calls. Deliberately quiet and uncluttered.',
    loop: true,
    make: () => {
      const T = 18;
      const rng = new Rng(41);
      const out = wind(T, 41, { lo: 350, hi: 1100, gust: 0.5, rumble: 0.2 });
      D.scale(out, 0.55);
      // faint stream: smooth band-passed noise that swells slowly (no individual blips)
      const stream = D.mul(
        D.bp(D.pink(T, new Rng(43)), (t) => 1100 + 250 * sinLfo(t, 0.15), 0.6),
        (t) => 0.1 * (0.6 + 0.4 * sinLfo(t, 0.11)),
      );
      D.mixInto(out, stream, 0, 1);
      // two soft, unhurried bird calls
      for (const [kind, at] of [
        [1, 5.5],
        [3, 13],
      ])
        D.mixInto(out, D.lp(D.hp(bird(kind, rng), 400), 3500), at, 0.05);
      return finishLoop(out, 0.38);
    },
  },
  {
    id: 'amb-restored-day',
    category: 'Ambience',
    title: 'Restored, day',
    desc: 'Stage 5. Soft breeze through leaves, plenty of birdsong, insect shimmer. The payoff soundscape.',
    loop: true,
    make: () => {
      const T = 16;
      const rng = new Rng(51);
      const out = wind(T, 51, { lo: 500, hi: 1700, gust: 0.5, rumble: 0.1 });
      D.scale(out, 0.55);
      // leaf rustle: gated high noise
      const leaves = D.mul(
        D.hp(D.white(T, new Rng(52)), 2500),
        (t) =>
          0.025 *
          Math.pow(0.5 + 0.5 * sinLfo(t, 0.18) * sinLfo(t, 0.43, 1), 2) *
          (0.6 + 0.4 * sinLfo(t, 7.3)),
      );
      D.mixInto(out, leaves, 0, 3);
      D.mixInto(out, D.bp(D.white(T, new Rng(53)), 5200, 2), 0, 0.012);
      scatterBirds(out, rng, 16, 0.13);
      return finishLoop(out, 0.45);
    },
  },
  {
    id: 'amb-restored-dusk',
    category: 'Ambience',
    title: 'Restored, dusk',
    desc: 'Golden hour: fewer birds, first crickets, a warm low breeze. Pairs with the sunset lighting.',
    loop: true,
    make: () => {
      const T = 16;
      const rng = new Rng(61);
      const out = wind(T, 61, { lo: 300, hi: 1100, gust: 0.5, rumble: 0.2 });
      D.scale(out, 0.55);
      D.mixInto(out, crickets(T, rng, 4, 0.035), 0, 1);
      scatterBirds(out, rng, 4, 0.1, [1, 3]);
      return finishLoop(out, 0.42);
    },
  },
  {
    id: 'amb-restored-night',
    category: 'Ambience',
    title: 'Restored, night',
    desc: 'Cricket chorus, a low frog now and then, one owl, soft wind. Calm and safe, with a little mystery.',
    loop: true,
    make: () => {
      const T = 18;
      const rng = new Rng(71);
      const out = wind(T, 71, { lo: 180, hi: 700, gust: 0.4, rumble: 0.15 });
      D.scale(out, 0.4);
      D.mixInto(out, crickets(T, rng, 7, 0.05), 0, 1);
      for (const at of [4.3, 11.1, 15.2]) {
        const frog = D.mul(
          D.chirp(210, 150, 0.32, (t) => Math.sin((Math.PI * t) / 0.32), 0.25, 26),
          (t) => 0.6 + 0.4 * sinLfo(t, 28),
        );
        D.mixInto(out, D.lp(frog, 900), at, 0.12);
      }
      const hoot = D.buf(1.6);
      D.mixInto(
        hoot,
        D.tone(390, 0.45, [1, 0.25], (t) => Math.sin((Math.PI * t) / 0.45) ** 2, 0.01, 6),
        0,
        1,
      );
      D.mixInto(
        hoot,
        D.chirp(400, 330, 0.8, (t) => Math.sin((Math.PI * t) / 0.8) ** 2, 0.01, 6),
        0.6,
        1,
      );
      D.mixInto(out, D.lp(hoot, 1200), 8.2, 0.1);
      return finishLoop(out, 0.42);
    },
  },
  {
    id: 'amb-underdeep',
    category: 'Ambience',
    title: 'Underdeep cave',
    desc: 'Zone ambience: water drips with big reverb over a low beating drone. Cold and enclosed.',
    loop: true,
    make: () => {
      const T = 16;
      const rng = new Rng(81);
      const dr = D.mono(D.reverb(drips(T, rng, 1.4), 0.65, 0.9, 0.4, 2));
      const out = D.buf(T);
      D.mixInto(out, dr.subarray(0, out.length), 0, 0.5);
      const drone = D.gen(
        T,
        (t) =>
          Math.sin(TAU * 41 * t) +
          0.8 * Math.sin(TAU * 41.7 * t) +
          0.5 * Math.sin(TAU * 61.5 * t + sinLfo(t, 0.05)),
      );
      D.mixInto(out, D.lp(drone, 200), 0, 0.13);
      D.mixInto(
        out,
        D.mul(D.bp(D.white(T, new Rng(82)), 1800, 2), (t) => 0.01 * (0.5 + 0.5 * sinLfo(t, 0.11))),
        0,
        1,
      );
      return finishLoop(out, 0.4);
    },
  },
  {
    id: 'amb-rain',
    category: 'Ambience',
    title: 'Rain (new weather from healing)',
    desc: 'Steady rain with individual drops. Restoration creates weather, so this is part of the reward loop.',
    loop: true,
    make: () => {
      const T = 12;
      const rng = new Rng(91);
      const bed = D.bp(D.white(T, rng), 3400, 0.5);
      const out = D.scale(
        D.mul(bed, (t) => 0.35 + 0.1 * sinLfo(t, 0.2)),
        1,
      );
      D.mixInto(out, D.hp(D.white(T, new Rng(92)), 7000), 0, 0.05);
      for (let i = 0; i < 260; i++) {
        const f = rng.range(1800, 5000);
        D.mixInto(
          out,
          D.chirp(f, f * 0.6, 0.012, (t) => Math.exp(-t / 0.003)),
          rng.range(0, T - 0.05),
          rng.range(0.05, 0.2),
        );
      }
      D.mixInto(out, D.lp(D.brown(T, new Rng(93)), 250), 0, 0.15);
      return finishLoop(out, 0.45);
    },
  },
  {
    id: 'amb-lake',
    category: 'Ambience',
    title: 'Lake shore',
    desc: 'Gentle lapping waves with small splashes. Plays near the water that appears as the world heals.',
    loop: true,
    make: () => {
      const T = 14;
      const rng = new Rng(101);
      const lap = D.mul(
        D.lp(D.pink(T, rng), 900),
        (t) => 0.2 + 0.8 * Math.pow(0.5 + 0.5 * sinLfo(t, 0.2), 2.2),
      );
      D.mixInto(
        lap,
        D.mul(
          D.bp(D.white(T, new Rng(102)), 2200, 0.9),
          (t) => 0.1 * Math.pow(0.5 + 0.5 * sinLfo(t, 0.2, 0.9), 3),
        ),
        0,
        1,
      );
      for (let i = 0; i < 8; i++) {
        const f = rng.range(500, 1100);
        D.mixInto(
          lap,
          D.chirp(f, f * 2.2, 0.07, (t) => Math.sin((Math.PI * t) / 0.07)),
          rng.range(0, T - 0.2),
          0.12,
        );
      }
      return finishLoop(lap, 0.42);
    },
  },
  {
    id: 'amb-habitat',
    category: 'Ambience',
    title: 'Habitat interior room tone',
    desc: 'Inside your base: soft mains hum, air handling, tiny ticks. Should feel safe and make the outside feel further away.',
    loop: true,
    make: () => {
      const T = 12;
      const rng = new Rng(111);
      const hum = D.gen(
        T,
        (t) =>
          0.6 * Math.sin(TAU * 60 * t) +
          0.25 * Math.sin(TAU * 120 * t + 1) +
          0.1 * Math.sin(TAU * 180 * t + 2) +
          0.05 * Math.sin(TAU * 240 * t),
      );
      const out = D.scale(D.lp(hum, 700), 0.2);
      D.mixInto(out, D.lp(D.pink(T, rng), 700), 0, 0.12);
      D.mixInto(
        out,
        D.mul(D.bp(D.white(T, new Rng(112)), 1400, 0.8), (t) => 0.025 * (0.5 + 0.5 * sinLfo(t, 0.16))),
        0,
        1,
      );
      for (let i = 0; i < 5; i++)
        D.mixInto(
          out,
          D.hp(
            D.mul(D.white(0.004, rng), (t) => Math.exp(-t / 0.001)),
            2000,
          ),
          rng.range(0, T - 0.1),
          0.05,
        );
      return finishLoop(out, 0.35);
    },
  },
];

// ---------------------------------------------------------------------------------------------
// interaction
// ---------------------------------------------------------------------------------------------
const click = (rng: Rng, hpf = 2500, tau = 0.002, len = 0.02) =>
  D.hp(
    D.mul(D.white(len, rng), (t) => Math.exp(-t / tau)),
    hpf,
  );
const thump = (f: number, len: number, tau: number, drop = 0.5) =>
  D.chirp(f, f * drop, len, (t) => Math.exp(-t / tau));

// ---- exploration caches: digging, prying, opening. Soft, warm, low-passed (nothing above ~4.5 kHz carries weight). ----
/** One shovel stroke into dust: soft scrape, low thud, sandy hiss, a lighter drag and a little spill of sand. */
function digStroke(len: number, seed: number): Buf {
  const rng = new Rng(seed);
  const out = D.buf(len);
  const swell = (a: number, tau: number) => (t: number) => D.smooth(0, a, t) * Math.exp(-t / tau);
  // blade bites in: band-limited scrape that slows down as it loads
  D.mixInto(
    out,
    D.lp(
      D.bp(D.mul(D.pink(0.45, rng), swell(0.05, 0.13)), (t) => 1500 - 800 * Math.min(1, t / 0.4), 0.8),
      2600,
    ),
    0,
    1.6,
  );
  // sandy hiss riding on it
  D.mixInto(out, D.lp(D.hp(D.mul(D.white(0.5, rng), swell(0.06, 0.17)), 1500), 3000), 0.01, 0.42);
  // weight of the blade settling into the ground
  D.mixInto(out, thump(88, 0.22, 0.07, 0.6), 0.1, 0.75);
  D.mixInto(
    out,
    D.lp(
      D.mul(D.white(0.12, rng), (t) => Math.exp(-t / 0.025)),
      520,
    ),
    0.1,
    0.3,
  );
  // levering the load: lighter, lower drag
  D.mixInto(out, D.lp(D.bp(D.mul(D.pink(0.4, rng), swell(0.08, 0.12)), 900, 0.7), 1800), 0.27, 0.5);
  // sand sliding off the blade
  for (let i = 0; i < 46; i++) {
    const at = 0.31 + Math.pow(rng.next(), 1.6) * 0.5;
    D.mixInto(
      out,
      D.bp(
        D.mul(D.white(0.02, rng), (t) => Math.exp(-t / 0.004)),
        rng.range(1100, 2600),
        1.6,
      ),
      at,
      rng.range(0.1, 0.5) * 0.2,
    );
  }
  return D.lp(out, 3800);
}
// ---- physical models for the caches (Matt, 2026-12-17: "more realistic"). Metal boxes ring at a few resonant
// modes; friction (latches, hinges) is stick-slip: a train of tiny irregular impacts exciting those modes.
type Mode = [freq: number, q: number, gain: number];
/** Rings an excitation through a bank of resonant band-pass modes. */
function resonate(x: Buf, modes: Mode[]): Buf {
  const out = new Float32Array(x.length);
  for (const [f, q, g] of modes) D.mixInto(out, D.bp(x, f, q), 0, g);
  return out;
}
/** A short impact (noise burst of `ms` milliseconds) placed at `at` seconds in a buffer of `len` seconds. */
function impact(len: number, at: number, ms: number, rng: Rng, amp = 1): Buf {
  const out = D.buf(len);
  D.mixInto(
    out,
    D.mul(D.white(ms / 1000 + 0.004, rng), (t) => Math.exp(-t / (ms / 1000 / 3))),
    at,
    amp,
  );
  return out;
}
/**
 * Stick-slip friction: impulses whose rate follows rate(t) (Hz) with random jitter and strength, shaped by env(t).
 * Through resonant modes this is what a creaking hinge or a grinding latch really is.
 */
function stickSlip(
  len: number,
  rate: (t: number) => number,
  env: (t: number) => number,
  rng: Rng,
  jitter = 0.35,
): Buf {
  const out = D.buf(len);
  let next = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / D.SR;
    if (t >= next) {
      const e = env(t);
      if (e > 0.001) out[i] += e * (0.45 + 0.55 * rng.next()) * (rng.next() < 0.5 ? -1 : 1);
      next = t + (1 / Math.max(1, rate(t))) * (1 + (rng.next() - 0.5) * 2 * jitter);
    }
  }
  return out;
}
/** Hollow sheet-metal crate body: low panel modes. */
const BOX_MODES: Mode[] = [
  [142, 18, 1],
  [231, 22, 0.8],
  [377, 26, 0.6],
  [598, 30, 0.42],
  [913, 34, 0.25],
];
/** Steel latch / hasp: small, bright, long-ringing modes. */
const LATCH_MODES: Mode[] = [
  [1840, 60, 1],
  [2930, 70, 0.7],
  [4210, 80, 0.45],
  [5600, 90, 0.25],
];
/** A dry hinge pin in its knuckle. */
const HINGE_MODES: Mode[] = [
  [610, 14, 1],
  [1240, 18, 0.7],
  [1980, 22, 0.45],
  [3100, 26, 0.2],
];

/** Scales a layer so its peak is `p` (layers are balanced by peak level, not by raw filter gain). */
const lvl = (x: Buf, p: number): Buf => D.normalize([x], p)[0];
/** Gentle tape-style saturation: tames the sharp peaks so the creaks and grinding between them carry. */
function glue(x: Buf, drive = 2.6): Buf {
  const n = D.normalize([x], 1)[0];
  const k = Math.tanh(drive);
  return n.map((v) => Math.tanh(v * drive) / k);
}

/**
 * Working a stuck latch loose: the bar grinds against rust in short pulls (stick-slip), the crate body groans under
 * the lever, flakes of rust tick off, and the hasp snaps free with a bright ring and a knock through the box.
 */
function pryLatch(): Buf {
  const rng = new Rng(81);
  const len = 1.2;
  const out = D.buf(len);
  // three pulls on the lever, each a burst of grinding that speeds up as it gives
  const pulls = [
    [0.0, 0.26],
    [0.3, 0.24],
    [0.58, 0.28],
  ];
  const pullEnv = (t: number) => {
    let e = 0;
    for (const [s0, d] of pulls)
      if (t >= s0 && t < s0 + d) e = Math.max(e, Math.sin((Math.PI * (t - s0)) / d) ** 0.7);
    return e;
  };
  const grind = stickSlip(len, (t) => 28 + 70 * D.smooth(0, 0.86, t), pullEnv, rng, 0.5);
  D.mixInto(out, lvl(resonate(grind, LATCH_MODES), 0.22), 0, 1);
  D.mixInto(out, lvl(resonate(grind, BOX_MODES), 0.3), 0, 1);
  // gritty scrape of metal on metal riding on the pulls
  D.mixInto(out, lvl(D.mul(D.bp(D.white(len, rng), 2400, 1.4), pullEnv), 0.06), 0, 1);
  // the hasp snaps free
  const at = 0.9;
  const snap = impact(len, at, 1.2, rng);
  D.mixInto(out, lvl(resonate(snap, LATCH_MODES), 0.85), 0, 1);
  D.mixInto(out, lvl(D.lp(snap, 5000), 0.3), 0, 1);
  D.mixInto(out, lvl(resonate(impact(len, at + 0.004, 6, rng), BOX_MODES), 0.6), 0, 1);
  D.mixInto(out, lvl(thump(110, 0.14, 0.04, 0.7), 0.22), at, 1);
  // rust flakes falling on the lid
  for (let i = 0; i < 6; i++)
    D.mixInto(
      out,
      lvl(
        resonate(impact(len, at + 0.05 + rng.range(0, 0.22), 0.6, rng), LATCH_MODES),
        rng.range(0.04, 0.12),
      ),
      0,
      1,
    );
  return glue(D.lp(out, 7500));
}

/**
 * The Destroyer shredding what is in it (Matt, 2026-12-23), about 2.2 s: its motor winds up, the toothed rollers bite
 * and grind (stick-slip through the hopper's sheet metal), things crunch and snap between the teeth, a low rumble runs
 * under it, and the motor winds back down. Warm and heavy, low-passed like the other machine sounds.
 */
/**
 * The Kitchen cooks a dish: food drops into a hot pan and sizzles (dense crackle over hissing oil that settles),
 * the pot beside it bubbles with soft low blips, and the lid rattles twice on its rim before it all quietens.
 */
function kitchenSizzle(): Buf {
  const rng = new Rng(311);
  const len = 2.6;
  const out = D.buf(len);
  const heat = (t: number) =>
    D.smooth(0.02, 0.12, t) * (0.55 + 0.45 * Math.exp(-t / 0.7)) * (1 - D.smooth(2.0, 2.55, t));
  // hissing oil: bright band-limited noise, wobbling a little as the food moves
  const hiss = D.mul(
    D.hp(D.lp(D.white(len, rng), 7200), 2400),
    (t) => heat(t) * (0.8 + 0.2 * Math.sin(t * 31)),
  );
  D.mixInto(out, lvl(hiss, 0.22), 0, 1);
  // spits and pops: tiny bright impacts, densest just after the food goes in
  for (let i = 0; i < 140; i++) {
    const at = 0.05 + Math.pow(rng.next(), 1.6) * 2.2;
    const pop = impact(len, at, rng.range(0.4, 1.6), rng);
    D.mixInto(out, lvl(D.hp(pop, 2600), rng.range(0.05, 0.22) * heat(at)), 0, 1);
  }
  // the pot bubbling: soft low blips as each bubble breaks
  for (let i = 0; i < 16; i++) {
    const at = 0.2 + rng.next() * 2.0;
    const f = rng.range(180, 320);
    const b = D.tone(f, 0.07, [1, 0.25], (t) => D.smooth(0, 0.004, t) * Math.exp(-t / 0.022));
    D.mixInto(out, lvl(b, rng.range(0.04, 0.09)), at, 1);
  }
  // the lid rattles on the rim twice
  for (const at of [0.62, 0.71, 1.38, 1.45, 1.5]) {
    const hit = impact(len, at, rng.range(1.5, 3), rng);
    D.mixInto(out, lvl(resonate(hit, LATCH_MODES), rng.range(0.06, 0.11)), 0, 1);
    D.mixInto(out, lvl(resonate(hit, HINGE_MODES), rng.range(0.04, 0.07)), 0, 1);
  }
  return D.lp(out, 9000);
}

/** A dune hopper's call: two or three quick, soft rising squeaks with a little flutter, like a small desert rodent. */
function hopperChirp(): Buf {
  const rng = new Rng(523);
  const out = D.buf(0.45);
  const n = 3;
  for (let i = 0; i < n; i++) {
    const f = rng.range(2300, 2800) * (1 - i * 0.04);
    const len = rng.range(0.05, 0.075);
    const env = (t: number) => Math.pow(Math.sin(Math.PI * Math.min(1, t / len)), 1.4);
    const sq = D.chirp(f * 0.82, f * 1.18, len, env, 0.06, 70);
    D.mixInto(out, sq, 0.02 + i * rng.range(0.085, 0.11), i === 0 ? 1 : 0.75);
    // a breathy edge under each squeak
    D.mixInto(
      out,
      D.mul(D.hp(D.lp(D.white(len, rng), 5200), 1800), (t) => 0.06 * env(t)),
      0.02 + i * 0.095,
      1,
    );
  }
  return D.lp(out, 6000);
}
/** One soft, rounded note of Glimmer's voice, sliding from `f0` to `f1`. */
function glimmerNote(f0: number, f1: number, len: number, trill = 0): Buf {
  const env = (t: number) => Math.pow(Math.sin(Math.PI * Math.min(1, t / len)), 1.2);
  const out = D.buf(len);
  D.mixInto(out, D.chirp(f0, f1, len, env, trill, 24), 0, 1);
  D.mixInto(out, D.chirp(f0 * 2, f1 * 2, len, env, trill, 24), 0, 0.18);
  return out;
}
/** Two soft rising yips: hello, or "look what I found". */
function glimmerYip(): Buf {
  const out = D.buf(0.5);
  D.mixInto(out, glimmerNote(420, 690, 0.1), 0.01, 0.9);
  D.mixInto(out, glimmerNote(520, 880, 0.13), 0.17, 1);
  return D.lp(out, 3800);
}
/** Busy little sniffs with its nose to the ground. */
function glimmerSnuffle(): Buf {
  const rng = new Rng(733);
  const out = D.buf(0.75);
  for (let i = 0; i < 6; i++) {
    const len = rng.range(0.04, 0.07);
    const puff = D.mul(D.bp(D.white(len, rng), rng.range(900, 1700), 1.1), (t) =>
      Math.sin(Math.PI * Math.min(1, t / len)),
    );
    D.mixInto(out, puff, 0.02 + i * 0.11 + rng.range(0, 0.02), i % 3 === 2 ? 1 : 0.6);
  }
  return D.lp(out, 4200);
}
/** A happy warble, up and down and up. */
function glimmerWarble(): Buf {
  const out = D.buf(0.75);
  D.mixInto(out, glimmerNote(480, 720, 0.18, 0.05), 0.01, 0.8);
  D.mixInto(out, glimmerNote(720, 560, 0.16, 0.05), 0.18, 0.75);
  D.mixInto(out, glimmerNote(580, 940, 0.3, 0.07), 0.34, 1);
  return D.lp(out, 3600);
}
/** A low, sleepy hum on two breaths. */
function glimmerHum(): Buf {
  const out = D.buf(1.9);
  D.mixInto(out, glimmerNote(190, 214, 0.8, 0.012), 0.02, 0.9);
  D.mixInto(out, glimmerNote(206, 172, 0.95, 0.012), 0.9, 0.8);
  return D.lp(out, 1200);
}
/** A padded paw on the ground. */
function glimmerStep(): Buf {
  const rng = new Rng(747);
  const out = D.buf(0.12);
  D.mixInto(out, thump(170, 0.06, 0.012, 0.6), 0, 0.7);
  D.mixInto(
    out,
    D.mul(D.bp(D.pink(0.1, rng), 1800, 0.9), (t) => Math.exp(-t / 0.022) * 0.3),
    0.003,
    1,
  );
  return out;
}
/** Your own two-note whistle for it. */
function glimmerWhistle(): Buf {
  const rng = new Rng(751);
  const out = D.buf(0.75);
  for (const [f0, f1, len, at] of [
    [1500, 1850, 0.16, 0.02],
    [1650, 2350, 0.34, 0.24],
  ]) {
    const env = (t: number) => Math.pow(Math.sin(Math.PI * Math.min(1, t / len)), 0.7);
    D.mixInto(out, D.chirp(f0, f1, len, env, 0.008, 12), at, 1);
    D.mixInto(
      out,
      D.mul(D.bp(D.white(len, rng), (f0 + f1) / 2, 6), (t) => 0.12 * env(t)),
      at,
      1,
    );
  }
  return D.lp(out, 5000);
}
/** A dune hopper landing a bound: a light double paw thump on sand with a short sandy brush. */
function hopperHop(): Buf {
  const rng = new Rng(611);
  const out = D.buf(0.22);
  D.mixInto(out, thump(150, 0.08, 0.018, 0.6), 0, 0.9);
  D.mixInto(out, thump(120, 0.08, 0.02, 0.6), 0.028, 0.7);
  D.mixInto(
    out,
    D.mul(D.bp(D.pink(0.16, rng), 1400, 0.9), (t) => Math.exp(-t / 0.035) * 0.35),
    0.005,
    1,
  );
  return D.lp(out, 3500);
}

/** A hen's cluck: a few short throaty "buk" notes falling in pitch, then a longer rising "b-gawk". */
function henCluck(): Buf {
  const rng = new Rng(733);
  const out = D.buf(0.95);
  const note = (at: number, len: number, f0: number, f1: number, amp: number) => {
    let ph = 0;
    const src = D.gen(len, (t) => {
      const u = t / len;
      const f = f0 + (f1 - f0) * u + 18 * Math.sin(TAU * 31 * t);
      ph += f / D.SR;
      // a buzzy glottal pulse: a saw with its top rolled off
      const saw = 2 * (ph % 1) - 1;
      return saw * Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.15)), 0.6);
    });
    // throat and beak formants
    const v = D.buf(len);
    D.mixInto(v, D.bp(src, 900 + rng.range(-60, 60), 2.2), 0, 1);
    D.mixInto(v, D.bp(src, 1900 + rng.range(-120, 120), 3), 0, 0.55);
    D.mixInto(v, D.bp(src, 3100, 4), 0, 0.18);
    D.mixInto(out, v, at, amp);
  };
  let t = 0.01;
  for (let i = 0; i < 3; i++) {
    const len = rng.range(0.06, 0.08);
    note(t, len, rng.range(430, 470) * (1 - i * 0.05), rng.range(330, 360), i === 0 ? 0.9 : 0.75);
    t += len + rng.range(0.07, 0.1);
  }
  note(t + 0.03, 0.07, 400, 520, 0.8);
  note(t + 0.12, 0.26, 560, 470, 1);
  return D.lp(out, 5500);
}
/** Puffram's voice: a low, round "hoo" that closes into a hum through its nose. */
function puffHoo(f0: number, f1: number, len: number, close: number): Buf {
  let ph = 0;
  const tone = D.gen(len, (t) => {
    const u = t / len;
    const f = f0 + (f1 - f0) * u + 2.2 * Math.sin(TAU * 4.6 * t) * u;
    ph += (TAU * f) / D.SR;
    // open "oo" at first, then the mouth shuts and only the bottom of the note is left
    const open = 1 - D.smooth(close - 0.12, close + 0.12, t);
    const s =
      Math.sin(ph) +
      (0.2 + 0.42 * open) * Math.sin(ph * 2) +
      (0.06 + 0.24 * open) * Math.sin(ph * 3) +
      0.1 * open * Math.sin(ph * 4);
    return s * D.smooth(0, 0.07, t) * (1 - D.smooth(len - 0.24, len, t)) * (0.62 + 0.38 * open);
  });
  return D.lp(tone, 900);
}

/** A puff of breath through a soft nose. */
function puffBreath(len: number, f: number, seed: number, peak = 0.05): Buf {
  const rng = new Rng(seed);
  return D.mul(
    D.lp(D.bp(D.pink(len, rng), f, 0.7), 2600),
    (t) => D.smooth(0, peak, t) * Math.exp(-Math.max(0, t - peak) / (len * 0.28)),
  );
}

function pufframHum(): Buf {
  const out = D.buf(1.35);
  D.mixInto(out, puffHoo(138, 118, 1.25, 0.42), 0.02, 0.9);
  D.mixInto(out, lvl(puffBreath(0.4, 700, 511), 0.06), 0, 1);
  return out;
}

/** Letting itself down again after a fright. */
function pufframHuff(): Buf {
  const out = D.buf(0.95);
  D.mixInto(out, lvl(puffBreath(0.8, 620, 512, 0.09), 0.7), 0, 1);
  D.mixInto(out, puffHoo(112, 84, 0.5, 0.2), 0.08, 0.35);
  return out;
}

/** Wool springing out, or a lock coming away: a muffled pop. */
function pufframPop(): Buf {
  const out = D.buf(0.24);
  D.mixInto(
    out,
    D.chirp(210, 96, 0.12, (t) => Math.min(1, t / 0.003) * Math.exp(-t / 0.035)),
    0.004,
    0.9,
  );
  D.mixInto(out, lvl(puffBreath(0.16, 1100, 513, 0.008), 0.24), 0, 1);
  return D.lp(out, 1800);
}

/** Tearing off a mouthful and grinding it. */
function pufframMunch(): Buf {
  const rng = new Rng(514);
  const out = D.buf(0.95);
  for (let k = 0; k < 3; k++) {
    const len = 0.16;
    const crunch = D.mul(
      D.white(len, rng),
      (t) => Math.exp(-t / 0.045) * (0.4 + 0.6 * Math.abs(Math.sin(TAU * 34 * t))),
    );
    D.mixInto(out, lvl(D.lp(D.bp(crunch, 1500 - k * 180, 0.8), 3200), 0.34 - k * 0.05), 0.02 + k * 0.29, 1);
    D.mixInto(out, lvl(thump(88, 0.1, 0.03, 0.4), 0.12), 0.02 + k * 0.29, 1);
  }
  return out;
}

/** A breath in, held, and a small wet sneeze. */
function pufframSneeze(): Buf {
  const rng = new Rng(515);
  const out = D.buf(1.35);
  const breathIn = D.mul(
    D.bp(D.pink(0.62, rng), 1300, 1.1),
    (t) => D.smooth(0, 0.55, t) * (1 - D.smooth(0.56, 0.61, t)),
  );
  D.mixInto(out, lvl(breathIn, 0.16), 0, 1);
  const burst = D.mul(
    D.lp(D.bp(D.white(0.42, rng), 1900, 0.6), 5200),
    (t) => Math.min(1, t / 0.006) * Math.exp(-t / 0.075),
  );
  D.mixInto(out, lvl(burst, 0.6), 0.74, 1);
  D.mixInto(
    out,
    D.chirp(420, 190, 0.18, (t) => Math.min(1, t / 0.006) * Math.exp(-t / 0.06)),
    0.735,
    0.5,
  );
  return out;
}

/** One bite of the hand shears: two blades sliding past each other through wool. */
function pufframSnip(): Buf {
  const rng = new Rng(516);
  const out = D.buf(0.34);
  const slide = D.mul(
    D.hp(D.bp(D.white(0.2, rng), 4300, 1.4), 2200),
    (t) => D.smooth(0, 0.05, t) * (1 - D.smooth(0.12, 0.16, t)),
  );
  D.mixInto(out, lvl(slide, 0.22), 0, 1);
  D.mixInto(out, lvl(resonate(impact(0.3, 0.13, 0.8, rng), LATCH_MODES), 0.3), 0, 1);
  D.mixInto(out, lvl(puffBreath(0.2, 900, 517, 0.03), 0.2), 0.02, 1);
  return D.lp(out, 7500);
}

/** One seal's "arf": a buzzy throat through an open mouth, falling. */
function skerryArf(f: number, len: number, seed: number): Buf {
  let ph = 0;
  const env = (t: number) => D.smooth(0, 0.018, t) * (1 - D.smooth(len * 0.55, len, t));
  const throat = D.gen(len, (t) => {
    ph += (TAU * f * (1.12 - 0.3 * (t / len) + 0.03 * Math.sin(TAU * 31 * t))) / D.SR;
    let s = 0;
    for (let k = 1; k <= 9; k++) s += Math.sin(ph * k) / k;
    return s * env(t);
  });
  const mouth = D.buf(len);
  D.mixInto(mouth, D.bp(throat, 640, 2.2), 0, 1);
  D.mixInto(mouth, D.bp(throat, 1350, 3), 0, 0.55);
  const rng = new Rng(seed);
  D.mixInto(mouth, D.mul(D.bp(D.pink(len, rng), 900, 1), env), 0, 0.3);
  return mouth;
}
function skerryBark(): Buf {
  const out = D.buf(0.75);
  D.mixInto(out, lvl(skerryArf(235, 0.19, 811), 0.8), 0.01, 1);
  D.mixInto(out, lvl(skerryArf(265, 0.22, 812), 1), 0.3, 1);
  return D.lp(out, 3200);
}
/** A low contented grumble when stroked. */
function skerryCoo(): Buf {
  const out = D.buf(1.1);
  D.mixInto(
    out,
    D.mul(puffHoo(176, 128, 1.0, 0.6), (t) => 0.75 + 0.25 * Math.sin(TAU * 19 * t)),
    0.02,
    0.9,
  );
  D.mixInto(out, lvl(puffBreath(0.3, 640, 813), 0.08), 0, 1);
  return D.lp(out, 1700);
}
/** Its tail smacked flat on the water: a crack, a thud and the spray falling back. */
function skerrySlap(): Buf {
  const rng = new Rng(814);
  const out = D.buf(0.9);
  const crack = D.mul(
    D.bp(D.white(0.16, rng), 1500, 0.6),
    (t) => Math.min(1, t / 0.002) * Math.exp(-t / 0.028),
  );
  D.mixInto(out, lvl(crack, 0.85), 0.005, 1);
  D.mixInto(out, thump(95, 0.22, 0.05, 0.7), 0.008, 0.8);
  const spray = D.mul(
    D.hp(D.bp(D.white(0.75, rng), 3400, 0.5), 1400),
    (t) => D.smooth(0, 0.07, t) * Math.exp(-t / 0.17),
  );
  D.mixInto(out, lvl(spray, 0.24), 0.05, 1);
  return D.lp(out, 8000);
}
/** Going under, or coming up: a soft plunge with a few bubbles. */
function skerrySplash(): Buf {
  const rng = new Rng(815);
  const out = D.buf(0.8);
  const wash = D.mul(D.bp(D.pink(0.6, rng), 1100, 0.5), (t) => D.smooth(0, 0.03, t) * Math.exp(-t / 0.13));
  D.mixInto(out, lvl(wash, 0.6), 0, 1);
  for (let i = 0; i < 7; i++) {
    const f = rng.range(380, 900);
    D.mixInto(
      out,
      D.chirp(f, f * 1.7, 0.05, (t) => Math.sin(Math.PI * Math.min(1, t / 0.05))),
      0.08 + i * 0.07 + rng.range(0, 0.03),
      0.12,
    );
  }
  return D.lp(out, 5000);
}
/** The Skimsail's "tk-tk-twee". */
function skimsailChirp(): Buf {
  const out = D.buf(0.55);
  for (const [f0, f1, len, at, g] of [
    [2100, 1800, 0.035, 0.01, 0.5],
    [2200, 1900, 0.035, 0.08, 0.6],
    [1700, 2900, 0.16, 0.17, 1],
  ]) {
    const env = (t: number) => Math.sin(Math.PI * Math.min(1, t / len));
    D.mixInto(out, D.chirp(f0, f1, len, env, 0.02, 40), at, g);
    D.mixInto(out, D.chirp(f0 * 2, f1 * 2, len, env, 0.02, 40), at, g * 0.12);
  }
  return D.lp(out, 6500);
}
/** A rolling little purr. */
function skimsailCoo(): Buf {
  const out = D.buf(0.95);
  const env = (t: number) => Math.sin(Math.PI * Math.min(1, t / 0.85)) * (0.6 + 0.4 * Math.sin(TAU * 23 * t));
  D.mixInto(out, D.chirp(620, 760, 0.45, env, 0.03, 23), 0.02, 0.9);
  D.mixInto(out, D.chirp(760, 540, 0.42, env, 0.03, 23), 0.45, 0.8);
  return D.lp(out, 2600);
}
/** Its sails snapping open and beating: soft leathery flaps. */
function skimsailFlutter(): Buf {
  const rng = new Rng(816);
  const out = D.buf(0.9);
  for (let i = 0; i < 6; i++) {
    const len = 0.09;
    const w = D.mul(
      D.bp(D.pink(len, rng), rng.range(380, 700), 0.9),
      (t) => Math.sin(Math.PI * Math.min(1, t / len)) ** 2,
    );
    D.mixInto(out, lvl(w, 0.8 - i * 0.09), 0.01 + i * 0.125, 1);
  }
  return D.lp(out, 2400);
}

/** A hen flapping off in a fluster: a quick run of wingbeats, feathery and dusty. */
function henFlap(): Buf {
  const rng = new Rng(761);
  const out = D.buf(0.75);
  const beats = 9;
  for (let i = 0; i < beats; i++) {
    const at = 0.01 + i * rng.range(0.062, 0.074);
    const len = 0.07;
    const w = D.mul(
      D.bp(D.pink(len, rng), rng.range(700, 1100), 0.8),
      (t) => Math.pow(Math.sin(Math.PI * Math.min(1, t / len)), 2) * (1 - i / (beats + 2)),
    );
    D.mixInto(out, w, at, 1);
    D.mixInto(
      out,
      D.mul(D.hp(D.white(len * 0.6, rng), 3000), (t) => 0.12 * Math.exp(-t / 0.015)),
      at,
      1,
    );
  }
  return D.lp(out, 7000);
}

function destroyerShred(): Buf {
  const rng = new Rng(117);
  const len = 2.3;
  const out = D.buf(len);
  // motor: a geared drone that winds up, holds under load, then spins down
  const spin = (t: number) => D.smooth(0, 0.28, t) * (1 - D.smooth(1.65, 2.25, t));
  const freq = (t: number) => 48 + 52 * spin(t) - 6 * D.smooth(0.35, 0.6, t) * (1 - D.smooth(1.5, 1.7, t));
  const motor = D.buf(len);
  let ph = 0;
  for (let i = 0; i < motor.length; i++) {
    const t = i / D.SR;
    ph += (2 * Math.PI * freq(t)) / D.SR;
    // gear whine (8 teeth per turn) over the shaft hum, wobbling a little under load
    const s =
      Math.sin(ph) +
      0.55 * Math.sin(ph * 2) +
      0.3 * Math.sin(ph * 3) +
      0.12 * Math.sin(ph * 8 + Math.sin(ph));
    motor[i] = s * (0.15 + 0.85 * spin(t)) * Math.min(1, t / 0.04) * Math.min(1, (len - t) / 0.08);
  }
  D.mixInto(out, lvl(D.lp(motor, 1400), 0.32), 0, 1);
  // the load: grinding while the teeth chew, in uneven surges
  const chew = (t: number) =>
    D.smooth(0.3, 0.45, t) *
    (1 - D.smooth(1.45, 1.75, t)) *
    (0.65 + 0.35 * Math.sin(t * 23) * Math.sin(t * 7.3));
  const grind = stickSlip(len, (t) => 70 + 60 * chew(t), chew, rng, 0.6);
  D.mixInto(out, lvl(resonate(grind, BOX_MODES), 0.5), 0, 1);
  D.mixInto(out, lvl(resonate(grind, HINGE_MODES), 0.14), 0, 1);
  // gritty shred noise
  D.mixInto(out, lvl(D.mul(D.lp(D.bp(D.white(len, rng), 1300, 0.8), 3200), chew), 0.14), 0, 1);
  // crunches and snaps as pieces break between the teeth
  for (let i = 0; i < 11; i++) {
    const at = 0.36 + Math.pow(rng.next(), 0.9) * 1.2;
    const hit = impact(len, at, rng.range(2, 6), rng);
    D.mixInto(out, lvl(resonate(hit, BOX_MODES), rng.range(0.35, 0.7)), 0, 1);
    if (rng.next() < 0.45) D.mixInto(out, lvl(resonate(hit, LATCH_MODES), rng.range(0.05, 0.12)), 0, 1);
    D.mixInto(out, lvl(thump(rng.range(70, 110), 0.12, 0.03, 0.6), rng.range(0.15, 0.3)), at, 1);
  }
  // low rumble of the whole machine under load
  D.mixInto(
    out,
    lvl(
      D.mul(D.lp(D.brown(len, rng), 220), (t) => chew(t) * 0.8 + spin(t) * 0.2),
      0.3,
    ),
    0,
    1,
  );
  return glue(D.lp(out, 4200), 2.2);
}

/**
 * The lid opening, kept short (Matt, 2026-12-17): the two latches clack, a quick hinge creak as the lid swings up, the
 * lid knocks against its stop with one small bounce, and a pinch of grit slides off. About half a second.
 */
function cacheOpen(): Buf {
  const rng = new Rng(93);
  const len = 0.62;
  const out = D.buf(len);
  // latches
  for (const [at, g] of [
    [0.0, 1],
    [0.045, 0.8],
  ]) {
    D.mixInto(out, lvl(resonate(impact(len, at, 1, rng), LATCH_MODES), 0.7 * g), 0, 1);
    D.mixInto(out, lvl(resonate(impact(len, at + 0.002, 4, rng), BOX_MODES), 0.42 * g), 0, 1);
  }
  // a quick hinge creak while the lid swings (the same stick-slip, sped up)
  const swingEnv = (t: number) => D.smooth(0.06, 0.1, t) * (1 - D.smooth(0.2, 0.25, t));
  const creak = stickSlip(len, (t) => 70 + 220 * D.smooth(0.07, 0.24, t), swingEnv, rng, 0.25);
  D.mixInto(out, lvl(resonate(creak, HINGE_MODES), 0.36), 0, 1);
  D.mixInto(out, lvl(resonate(creak, BOX_MODES), 0.12), 0, 1);
  // lid edge sliding off the rim
  D.mixInto(out, lvl(D.mul(D.bp(D.pink(len, rng), 1500, 0.9), swingEnv), 0.06), 0, 1);
  // lid hits its stop, then one small bounce
  for (const [at, g, ms] of [
    [0.25, 1, 7],
    [0.315, 0.3, 4],
  ]) {
    D.mixInto(out, lvl(resonate(impact(len, at, ms, rng), BOX_MODES), 0.85 * g), 0, 1);
    D.mixInto(out, lvl(resonate(impact(len, at, 1, rng), LATCH_MODES), 0.22 * g), 0, 1);
    D.mixInto(out, lvl(thump(92, 0.14, 0.04, 0.7), 0.28 * g), at, 1);
  }
  // a little dust and grit off the lid
  D.mixInto(
    out,
    lvl(
      D.mul(D.lp(D.hp(D.pink(0.3, rng), 700), 3500), (t) => D.smooth(0, 0.03, t) * Math.exp(-t / 0.08)),
      0.08,
    ),
    0.26,
    1,
  );
  for (let i = 0; i < 6; i++)
    D.mixInto(
      out,
      lvl(
        D.bp(
          D.mul(D.white(0.01, rng), (t) => Math.exp(-t / 0.002)),
          rng.range(1800, 4200),
          2,
        ),
        rng.range(0.02, 0.06),
      ),
      0.27 + Math.pow(rng.next(), 1.5) * 0.2,
      1,
    );
  return glue(D.lp(out, 8000));
}

/**
 * Reclaimer beam: a soft electric buzz (Matt, 2026-12-17). Two slightly detuned band-limited saw voices at ~140 Hz
 * (a gentle 0.5 Hz beat), rolled off above ~1.4 kHz so it never fizzes, with a slow swell and a faint airy hiss.
 * Every rate is a whole number of cycles in the 2 s loop, so it loops without a seam.
 */
/**
 * A few bees around a Hive: each a buzzy wing tone near 220-260 Hz that drifts in pitch and swells as it passes,
 * band-limited so it stays soft. Every LFO runs a whole number of cycles per loop, so the loop has no seam.
 */
function beeBuzz(): Buf {
  const len = 8;
  const span = len * 2;
  const out = D.buf(span);
  const bees = [
    { f: 232, a: 0.9, p: 0.0, swell: 1 / len, drift: 2 / len },
    { f: 247, a: 0.7, p: 1.7, swell: 2 / len, drift: 3 / len },
    { f: 219, a: 0.6, p: 3.1, swell: 3 / len, drift: 1 / len },
    { f: 262, a: 0.45, p: 4.4, swell: 1 / len, drift: 4 / len },
    { f: 241, a: 0.5, p: 5.3, swell: 4 / len, drift: 2 / len },
  ];
  for (const b of bees) {
    let ph = b.p;
    const v = D.gen(span, (t) => {
      // pitch wanders and rises a touch while the bee is near (louder), like a fly-by
      const near = 0.5 + 0.5 * Math.sin(TAU * b.swell * t + b.p);
      const f = b.f * (1 + 0.025 * Math.sin(TAU * b.drift * t + b.p * 2) + 0.02 * (near - 0.5));
      ph += (TAU * f) / D.SR;
      let s = 0;
      for (let h = 1; h <= 10; h++) s += Math.sin(ph * h) / (h * 0.9);
      // wing-beat flutter
      const flutter = 0.8 + 0.2 * Math.sin(((TAU * (len * 3.5)) / len) * t + b.p);
      return s * flutter * (0.15 + 0.85 * near * near) * b.a;
    });
    D.mixInto(out, v, 0, 1);
  }
  const tone = D.hp(D.lp(D.lp(out, 1900, 0.6), 2600, 0.6), 160);
  const n = Math.round(len * D.SR);
  return D.dcBlock(tone).slice(n, 2 * n);
}

/**
 * A Drone Dock dragonfly in flight: two motors a few hertz apart, chopped by the wingbeat, with a thin servo whine on
 * top. Every rate is a whole number of cycles in the 2 s loop.
 */
function droneWhirr(): Buf {
  const len = 2;
  const out = D.gen(len * 2, (t) => {
    let s = 0;
    for (let h = 1; h <= 9; h++)
      s += (Math.sin(TAU * 148 * h * t) + Math.sin(TAU * 151.5 * h * t + h)) / (h * 2);
    const beat = 0.5 + 0.5 * Math.sin(TAU * 22 * t);
    const whine = 0.07 * Math.sin(TAU * 884 * t + 1.5 * Math.sin(TAU * 3 * t));
    return s * (0.3 + 0.7 * beat * beat) + whine * (0.8 + 0.2 * Math.sin(TAU * t));
  });
  const tone = D.hp(D.lp(D.lp(out, 1700, 0.7), 2600, 0.6), 110);
  const n = Math.round(len * D.SR);
  return D.dcBlock(tone).slice(n, 2 * n);
}

function reclaimBuzz(): Buf {
  const len = 2;
  // everything is rendered over two loop lengths and the second one is kept, so the filters are settled at both ends
  const span = len * 2;
  const voice = (f: number, ph0: number) =>
    D.gen(span, (t) => {
      // slight vibrato, 3 cycles per loop
      const ph = TAU * f * t + 0.35 * Math.sin(TAU * 1.5 * t) + ph0;
      let s = 0;
      for (let h = 1; h <= 14; h++) s += (Math.sin(ph * h) / h) * (h % 2 ? 1 : 0.7);
      return s;
    });
  const out = D.buf(span);
  D.mixInto(out, voice(140, 0), 0, 0.6);
  D.mixInto(out, voice(140.5, 1.3), 0, 0.45);
  D.mixInto(out, voice(280, 0.4), 0, 0.12); // octave shimmer, quiet
  const tone = D.hp(D.lp(D.lp(out, 1400, 0.6), 2200, 0.6), 90);
  // slow swell (one breath per loop, plus a lighter 2 Hz flutter)
  D.mul(tone, (t) => 0.85 + 0.1 * Math.sin(TAU * 0.5 * t) + 0.05 * Math.sin(TAU * 2 * t));
  // faint airy hiss of the pull: crossfaded into a loop, then laid twice
  const hissLoop = D.makeLoop(D.bp(D.pink(len + 0.4, new Rng(76)), 1300, 1.2), 0.4);
  const hiss = D.buf(span);
  D.mixInto(hiss, hissLoop, 0, 1);
  D.mixInto(hiss, hissLoop, len, 1);
  const mix = D.buf(span);
  D.mixInto(mix, lvl(tone, 0.9), 0, 1);
  D.mixInto(mix, lvl(hiss, 0.12), 0, 1);
  const n = Math.round(len * D.SR);
  return D.dcBlock(mix).slice(n, 2 * n);
}

const interaction: SoundDef[] = [
  {
    id: 'pickup-small',
    category: 'Interaction',
    title: 'Pick up (small item)',
    desc: 'Soft rising "pop" with a tiny sparkle. Plays dozens of times, so it is short and friendly.',
    make: () => {
      const out = D.buf(0.3);
      D.mixInto(
        out,
        D.chirp(520, 900, 0.09, (t) => Math.exp(-t / 0.04) * Math.min(1, t / 0.004)),
        0,
        1,
      );
      D.mixInto(out, D.bell(1760, 0.22, 0.25, [1, 2.7], [1, 0.4]), 0.03, 1);
      D.mixInto(out, click(new Rng(1), 3000), 0, 0.2);
      return finishShot(out, 0.7);
    },
  },
  {
    id: 'pickup-heavy',
    category: 'Interaction',
    title: 'Pick up (heavy resource)',
    desc: 'Lower thud with a bit of rattle for ore, scrap or logs. Gives weight without being loud.',
    make: () => {
      const out = D.buf(0.4);
      D.mixInto(out, thump(140, 0.2, 0.06), 0, 1);
      D.mixInto(
        out,
        D.bp(
          D.mul(D.white(0.15, new Rng(2)), (t) => Math.exp(-t / 0.03)),
          1400,
          1.4,
        ),
        0.01,
        0.5,
      );
      D.mixInto(
        out,
        D.chirp(380, 620, 0.1, (t) => Math.exp(-t / 0.05)),
        0.02,
        0.35,
      );
      return finishShot(out, 0.75);
    },
  },
  {
    id: 'place-item',
    category: 'Interaction',
    title: 'Place item',
    desc: 'Dull "thunk" plus a light contact click. The counterpart to picking up.',
    make: () => {
      const out = D.buf(0.3);
      D.mixInto(out, thump(110, 0.16, 0.05, 0.55), 0, 1);
      D.mixInto(
        out,
        D.lp(
          D.mul(D.white(0.08, new Rng(3)), (t) => Math.exp(-t / 0.02)),
          1500,
        ),
        0,
        0.6,
      );
      D.mixInto(out, click(new Rng(4), 2200), 0.0, 0.25);
      return finishShot(out, 0.75);
    },
  },
  {
    id: 'build-snap',
    category: 'Interaction',
    title: 'Building piece snaps into place',
    desc: 'Servo whirr, metallic clunk, latch click. The key sound for modular base building, so it should feel satisfying.',
    make: () => {
      const out = D.buf(0.9);
      const servo = D.gen(0.28, (t) => {
        const f = 160 + 120 * (t / 0.28);
        return (Math.sin(TAU * f * t) + 0.5 * Math.sin(TAU * f * 2 * t)) * Math.sin((Math.PI * t) / 0.28);
      });
      D.mixInto(out, D.lp(servo, 1600), 0, 0.25);
      D.mixInto(out, D.bell(190, 0.5, 0.9, [1, 2.32, 3.9, 6.1], [1, 0.5, 0.3, 0.15]), 0.27, 0.6);
      D.mixInto(out, thump(85, 0.2, 0.06), 0.27, 0.9);
      D.mixInto(out, click(new Rng(5), 3500), 0.27, 0.4);
      D.mixInto(out, click(new Rng(6), 2800), 0.38, 0.25);
      return finishShot(out, 0.8, 0.05);
    },
  },
  {
    id: 'build-remove',
    category: 'Interaction',
    title: 'Deconstruct piece',
    desc: 'Descending zip then a soft crumble of panels. Reads as "taking it apart", not as an error.',
    make: () => {
      const out = D.buf(0.8);
      D.mixInto(
        out,
        D.bp(D.white(0.4, new Rng(7)), (t) => 3800 - 3000 * (t / 0.4), 1.2),
        0,
        0.8,
      );
      D.mixInto(
        out,
        D.chirp(500, 140, 0.35, (t) => Math.exp(-t / 0.15)),
        0.1,
        0.35,
      );
      const rng = new Rng(8);
      for (let i = 0; i < 9; i++)
        D.mixInto(
          out,
          D.bp(
            D.mul(D.white(0.04, rng), (t) => Math.exp(-t / 0.01)),
            rng.range(600, 2400),
            2,
          ),
          0.35 + rng.range(0, 0.35),
          rng.range(0.2, 0.5),
        );
      return finishShot(out, 0.75, 0.08);
    },
  },
  // ---- the Seed Ark's flight --------------------------------------------------------------------
  {
    id: 'ark-hum',
    category: 'Vehicles',
    title: 'Seed Ark engines',
    desc: 'Four ducted fans and the drive under them: a warm, even hum with a slow beat.',
    loop: true,
    make: () => {
      const n = 5;
      const drone = D.gen(n, (t) => {
        const beat = 1 + 0.12 * sinLfo(t, 0.8) + 0.07 * sinLfo(t, 2.4, 1);
        return (
          beat *
          (Math.sin(TAU * 48 * t) * 0.6 + Math.sin(TAU * 96.4 * t) * 0.3 + Math.sin(TAU * 144.2 * t) * 0.12)
        );
      });
      D.mixInto(drone, D.lp(D.pink(n, new Rng(71)), 420), 0, 0.55);
      D.mixInto(drone, D.bp(D.white(n, new Rng(72)), 1100, 1.4), 0, 0.05);
      return finishLoop(drone, 0.5);
    },
  },
  {
    id: 'ark-wind',
    category: 'Vehicles',
    title: 'Wind past the hull',
    desc: 'High, cold wind buffeting the Ark above the clouds; it rises over the crossing.',
    loop: true,
    make: () =>
      finishLoop(wind(8, 73, { lo: 260, hi: 1500, q: 0.9, gust: 0.9, rumble: 0.5, hiss: 0.6 }), 0.5),
  },
  {
    id: 'ark-liftoff',
    category: 'Vehicles',
    title: 'Seed Ark lifting off',
    desc: 'The fans spool up under load into a deep rush of air.',
    make: () => {
      const n = 5.5;
      const env = (t: number) => Math.min(1, t / 2.2) * Math.min(1, (n - t) / 2);
      const out = D.gen(n, (t) => {
        const f = 40 + 46 * Math.min(1, t / 3.5);
        return env(t) * (Math.sin(TAU * f * t) * 0.5 + Math.sin(TAU * f * 2.01 * t) * 0.25);
      });
      const rush = D.bp(D.pink(n, new Rng(74)), (t) => 200 + 900 * Math.min(1, t / 3), 0.8);
      D.mul(rush, env);
      D.mixInto(out, rush, 0, 1.4);
      D.mixInto(out, D.mul(D.lp(D.brown(n, new Rng(75)), 120), env), 0, 0.8);
      return finishShot(out, 0.75, 0.6);
    },
  },
  {
    id: 'ark-land',
    category: 'Vehicles',
    title: 'Seed Ark touching down',
    desc: 'A heavy thud on the deck, legs taking the weight, and a sigh of hydraulics.',
    make: () => {
      const out = D.buf(2.2);
      D.mixInto(out, thump(46, 0.6, 0.2), 0, 1);
      D.mixInto(out, thump(38, 0.5, 0.18), 0.11, 0.7);
      D.mixInto(out, D.bell(92, 1.2, 0.7, [1, 2.3, 3.9], [1, 0.45, 0.2]), 0.02, 0.35);
      const hiss = D.bp(D.white(1.4, new Rng(76)), 2600, 0.6);
      D.mul(hiss, (t) => Math.min(1, t / 0.08) * Math.exp(-t * 2.6));
      D.mixInto(out, hiss, 0.28, 0.35);
      D.mixInto(
        out,
        D.mul(D.lp(D.brown(1.5, new Rng(77)), 260), (t) => Math.exp(-t * 3)),
        0,
        0.9,
      );
      return finishShot(out, 0.85, 0.3);
    },
  },
  {
    id: 'ark-ramp',
    category: 'Vehicles',
    title: 'Seed Ark ramp',
    desc: 'Hydraulic ramp: a smooth servo whine, then a solid seat.',
    make: () => {
      const out = D.buf(2);
      const servo = D.gen(1.5, (t) => {
        const e = Math.min(1, t / 0.15) * Math.min(1, (1.5 - t) / 0.2);
        const f = 150 + 30 * Math.sin((Math.PI * t) / 1.5);
        return e * (Math.sin(TAU * f * t) + 0.35 * Math.sin(TAU * f * 3.02 * t));
      });
      D.mixInto(out, D.lp(servo, 1100), 0, 0.25);
      const air = D.bp(D.white(1.5, new Rng(78)), 3400, 0.8);
      D.mul(air, (t) => Math.min(1, t / 0.1) * Math.min(1, (1.5 - t) / 0.5) * 0.6);
      D.mixInto(out, air, 0, 0.14);
      D.mixInto(out, thump(64, 0.3, 0.1), 1.52, 1);
      D.mixInto(out, D.bell(170, 0.4, 0.4, [1, 2.6], [1, 0.35]), 1.52, 0.3);
      return finishShot(out, 0.7, 0.05);
    },
  },
  {
    id: 'ark-creak',
    category: 'Vehicles',
    title: 'Ice on the hull',
    desc: 'The frame creaking and rime ticking as the cold takes hold.',
    make: () => {
      const out = D.buf(2.4);
      const rng = new Rng(79);
      const groan = D.gen(1.1, (t) => {
        const e = Math.pow(Math.sin((Math.PI * t) / 1.1), 2);
        const grain = 0.5 + 0.5 * Math.sign(Math.sin(TAU * (23 + 9 * t) * t));
        return e * grain * Math.sin(TAU * (170 - 40 * t) * t);
      });
      D.mixInto(out, D.bp(groan, 420, 1.6), 0.1, 0.8);
      for (let i = 0; i < 14; i++)
        D.mixInto(
          out,
          D.bell(rng.range(2200, 5200), 0.09, 0.05, [1, 1.7], [1, 0.3]),
          rng.range(0.2, 2.2),
          0.14,
        );
      return finishShot(out, 0.5, 0.2);
    },
  },
  {
    id: 'ark-rain',
    category: 'Vehicles',
    title: 'Rain on the hull',
    desc: 'Steady rain on the envelope and cabin glass, with single fat drops ticking off the plating.',
    loop: true,
    make: () => {
      const n = 6;
      const rng = new Rng(81);
      const out = D.bp(D.white(n, new Rng(82)), 3200, 0.5);
      D.mul(out, (t) => 0.55 + 0.08 * sinLfo(t, 0.5) + 0.05 * sinLfo(t, 1.7, 2));
      D.mixInto(out, D.lp(D.pink(n, new Rng(83)), 700), 0, 0.5);
      for (let i = 0; i < 90; i++)
        D.mixInto(
          out,
          D.bell(rng.range(900, 2600), 0.05, 0.03, [1, 2.2], [1, 0.3]),
          rng.range(0, n - 0.1),
          rng.range(0.04, 0.16),
        );
      return finishLoop(out, 0.4);
    },
  },
  {
    id: 'ark-splash',
    category: 'Vehicles',
    title: 'Spray off a wet deck',
    desc: 'The fans flinging standing water off the deck as the Ark sets down.',
    make: () => {
      const n = 2;
      const out = D.bp(D.white(n, new Rng(84)), (t) => 3000 - 1100 * Math.min(1, t), 0.6);
      D.mul(out, (t) => Math.min(1, t / 0.05) * Math.exp(-t * 2.4));
      D.mixInto(
        out,
        D.mul(D.lp(D.pink(n, new Rng(85)), 900), (t) => Math.min(1, t / 0.1) * Math.exp(-t * 3)),
        0,
        0.7,
      );
      const rng = new Rng(86);
      for (let i = 0; i < 40; i++)
        D.mixInto(
          out,
          D.bell(rng.range(1200, 4200), 0.04, 0.025, [1], [1]),
          rng.range(0.25, 1.6),
          rng.range(0.03, 0.12),
        );
      return finishShot(out, 0.65, 0.3);
    },
  },
  {
    id: 'radio-call',
    category: 'UI & feedback',
    title: 'Radio recording',
    desc: 'A squelch click and a breath of static: an old recording starting to play.',
    make: () => {
      const out = D.buf(1.1);
      const st = D.bp(D.white(1, new Rng(80)), 1800, 0.9);
      D.mul(st, (t) => (t < 0.06 ? 1 : 0.18) * Math.min(1, (1 - t) / 0.2) * (0.7 + 0.3 * sinLfo(t, 13)));
      D.mixInto(out, st, 0, 0.6);
      D.mixInto(
        out,
        D.chirp(900, 900, 0.09, (t) => Math.sin((Math.PI * t) / 0.09)),
        0.08,
        0.3,
      );
      D.mixInto(
        out,
        D.chirp(1350, 1350, 0.09, (t) => Math.sin((Math.PI * t) / 0.09)),
        0.2,
        0.25,
      );
      return finishShot(out, 0.45, 0.1);
    },
  },
  {
    id: 'hatch',
    category: 'Interaction',
    title: 'Hatch / airlock door',
    desc: 'Pneumatic hiss, servo and a solid clunk. Sells the airlock and the sense of sealed space.',
    make: () => {
      const out = D.buf(1.3);
      D.mixInto(out, D.bp(D.white(0.6, new Rng(9)), 4200, 0.7), 0, 0.28);
      D.mul(out, (t) => Math.min(1, t / 0.02) * (t < 0.6 ? 1 : 1));
      const servo = D.gen(
        0.6,
        (t) => Math.sin(TAU * (120 + 60 * Math.sin((Math.PI * t) / 0.6)) * t) * Math.sin((Math.PI * t) / 0.6),
      );
      D.mixInto(out, D.lp(servo, 900), 0.1, 0.22);
      D.mixInto(out, thump(70, 0.3, 0.09), 0.78, 1);
      D.mixInto(out, D.bell(150, 0.5, 0.5, [1, 2.4, 3.7], [1, 0.4, 0.2]), 0.78, 0.4);
      return finishShot(out, 0.75, 0.1);
    },
  },
  {
    id: 'dig',
    category: 'Interaction',
    title: 'Dig (shovel in dust, loop)',
    desc: 'Repeated digs while the shovel is held on a mound: soft scrape, low thud, sandy hiss. One 0.55 s cycle that loops without a seam.',
    loop: true,
    make: () => {
      const P = 0.55;
      const stroke = D.dcBlock(digStroke(0.95, 71));
      const loop = D.buf(P);
      for (let i = 0; i < stroke.length; i++) loop[i % loop.length] += stroke[i];
      return D.normalize([loop], 0.6);
    },
  },
  {
    id: 'dig-stroke',
    category: 'Interaction',
    title: 'Dig stroke (single)',
    desc: 'One shovel stroke into dust with its natural tail: scrape, thud, sandy hiss, a little sand sliding off. For the first or last dig of a series.',
    make: () => finishShot(digStroke(0.95, 72), 0.62, 0.12),
  },
  {
    id: 'pry',
    category: 'Interaction',
    title: 'Pry a rusty latch',
    desc: 'Three pulls on a stuck latch: metal grinding against rust (stick-slip through the latch and the crate body), then the hasp snaps free with a bright ring and a knock, and a few rust flakes tick off.',
    make: () => finishShot(D.mono(D.reverb(pryLatch(), 0.06, 0.6, 0.5, 0.15)), 0.55, 0.12),
  },
  {
    id: 'cache-open',
    category: 'Interaction',
    title: 'Cache opens',
    desc: 'About half a second: two latches clack, a quick hinge creak, the lid knocks against its stop with one small bounce, and a little grit slides off. Plays for crates, lockers, the cold box and the strongbox.',
    make: () => finishShot(D.mono(D.reverb(cacheOpen(), 0.07, 0.6, 0.5, 0.15)), 0.7, 0.12),
  },
  {
    id: 'destroyer-shred',
    category: 'Interaction',
    title: 'Destroyer shreds its load',
    desc: 'About two seconds: the motor winds up, the toothed rollers bite and grind through the load with crunches and snaps, a heavy rumble runs under it, and the motor winds down. Plays when the Destroyer button is pressed or it empties itself when full.',
    make: () => finishShot(D.mono(D.reverb(destroyerShred(), 0.08, 0.65, 0.5, 0.3)), 0.75, 0.15),
  },
  {
    id: 'kitchen-sizzle',
    category: 'Interaction',
    title: 'Kitchen cooks a dish',
    desc: 'About two and a half seconds: food hits a hot pan and sizzles with a dense crackle over hissing oil that settles, the pot beside it bubbles softly, and its lid rattles twice on the rim. Plays when a honey food is cooked at the Kitchen.',
    make: () => finishShot(D.mono(D.reverb(kitchenSizzle(), 0.06, 0.6, 0.5, 0.2)), 0.6, 0.15),
  },
  {
    id: 'hopper-chirp',
    category: 'Regrowth moments',
    title: 'Dune hopper chirp',
    desc: 'Two or three quick, soft rising squeaks around 2.3-2.8 kHz with a slight flutter and a breathy edge, about a third of a second: a small desert hopper calling, looking up at you or startled. Plays when you are close.',
    make: () => finishShot(D.mono(D.reverb(hopperChirp(), 0.05, 0.5, 0.45, 0.12)), 0.5, 0.06),
  },
  {
    id: 'hopper-hop',
    category: 'Regrowth moments',
    title: 'Dune hopper landing',
    desc: 'A light double paw thump on sand around 120-150 Hz with a short sandy brush, a fifth of a second. Plays on each landing of a nearby hopper.',
    make: () => finishShot(hopperHop(), 0.45, 0.04),
  },
  {
    id: 'hen-cluck',
    category: 'Regrowth moments',
    title: 'Hen cluck',
    desc: 'Three short throaty "buk" notes around 350-450 Hz with throat and beak formants, falling a little, then a longer rising "b-gawk": a Hen Coop hen talking to herself as she pecks about, under a second. Plays when you are close.',
    make: () => finishShot(D.mono(D.reverb(henCluck(), 0.05, 0.5, 0.45, 0.15)), 0.5, 0.08),
  },
  {
    id: 'hen-flap',
    category: 'Regrowth moments',
    title: 'Hen flaps away',
    desc: 'A quick, fading run of nine feathery wingbeats with a dusty edge, about three quarters of a second: a hen startled into a flapping run when you rush at her.',
    make: () => finishShot(henFlap(), 0.45, 0.06),
  },
  {
    id: 'skerry-bark',
    category: 'Regrowth moments',
    title: 'Skerry barks',
    desc: 'Two throaty seal barks: you whistled, or the tide has turned to come in.',
    make: () => finishShot(D.mono(D.reverb(skerryBark(), 0.08, 0.6, 0.45, 0.25)), 0.55, 0.1),
  },
  {
    id: 'skerry-coo',
    category: 'Regrowth moments',
    title: 'Skerry grumbles',
    desc: 'A low contented grumble as it leans into your hand.',
    make: () => finishShot(skerryCoo(), 0.45, 0.1),
  },
  {
    id: 'skerry-slap',
    category: 'Regrowth moments',
    title: 'Skerry slaps the water',
    desc: 'Its tail smacked flat on the surface, and the spray falling back: something is sunk here.',
    make: () => finishShot(D.mono(D.reverb(skerrySlap(), 0.07, 0.6, 0.4, 0.3)), 0.65, 0.1),
  },
  {
    id: 'skerry-splash',
    category: 'Regrowth moments',
    title: 'Skerry dives',
    desc: 'A soft plunge and a few bubbles, going under or coming up.',
    make: () => finishShot(skerrySplash(), 0.45, 0.1),
  },
  {
    id: 'skimsail-chirp',
    category: 'Regrowth moments',
    title: 'Skimsail chirps',
    desc: 'Two quick clicks and a rising chirp: hello.',
    make: () => finishShot(D.mono(D.reverb(skimsailChirp(), 0.06, 0.5, 0.4, 0.18)), 0.45, 0.06),
  },
  {
    id: 'skimsail-coo',
    category: 'Regrowth moments',
    title: 'Skimsail purrs',
    desc: 'A rolling little purr while you stroke it.',
    make: () => finishShot(skimsailCoo(), 0.4, 0.08),
  },
  {
    id: 'skimsail-flutter',
    category: 'Regrowth moments',
    title: 'Skimsail takes off or lands',
    desc: 'Six soft leathery beats of its sails.',
    make: () => finishShot(skimsailFlutter(), 0.4, 0.08),
  },
  {
    id: 'puffram-hum',
    category: 'Regrowth moments',
    title: 'Puffram hums',
    desc: 'A low, round "hoo-mm" through the nose: content, being stroked, or asleep with one eye open.',
    make: () => finishShot(pufframHum(), 0.45, 0.12),
  },
  {
    id: 'puffram-huff',
    category: 'Regrowth moments',
    title: 'Puffram huffs',
    desc: 'A long soft breath out as it lets itself down again after puffing up at a fright.',
    make: () => finishShot(pufframHuff(), 0.42, 0.08),
  },
  {
    id: 'puffram-pop',
    category: 'Regrowth moments',
    title: 'Puffram wool pops',
    desc: 'A muffled pop: the wool springing out when it puffs up, and each lock coming away under the shears.',
    make: () => finishShot(pufframPop(), 0.45, 0.03),
  },
  {
    id: 'puffram-munch',
    category: 'Regrowth moments',
    title: 'Puffram munches',
    desc: 'Three soft crunches: a mouthful of grass torn off and ground from side to side.',
    make: () => finishShot(pufframMunch(), 0.35, 0.05),
  },
  {
    id: 'puffram-sneeze',
    category: 'Regrowth moments',
    title: 'Puffram sneezes',
    desc: 'A breath in, a pause, and a small sneeze that shakes a tuft loose.',
    make: () => finishShot(pufframSneeze(), 0.45, 0.08),
  },
  {
    id: 'puffram-snip',
    category: 'Regrowth moments',
    title: 'Hand shears',
    desc: 'One bite of the hand shears through a fleece.',
    make: () => finishShot(pufframSnip(), 0.4, 0.04),
  },
  {
    id: 'glimmer-yip',
    category: 'Regrowth moments',
    title: 'Glimmer yips',
    desc: 'Two soft, rounded rising notes, about half a second: your pet saying hello, or that it has brought something home.',
    make: () => finishShot(D.mono(D.reverb(glimmerYip(), 0.05, 0.5, 0.45, 0.14)), 0.5, 0.06),
  },
  {
    id: 'glimmer-snuffle',
    category: 'Regrowth moments',
    title: 'Glimmer snuffles',
    desc: 'Six quick breathy sniffs: your pet with its nose to the ground, searching.',
    make: () => finishShot(glimmerSnuffle(), 0.4, 0.04),
  },
  {
    id: 'glimmer-warble',
    category: 'Regrowth moments',
    title: 'Glimmer warbles',
    desc: 'A three-part happy warble, up, down and up: being stroked, rolling over, or spinning with joy.',
    make: () => finishShot(D.mono(D.reverb(glimmerWarble(), 0.05, 0.5, 0.45, 0.14)), 0.5, 0.06),
  },
  {
    id: 'glimmer-hum',
    category: 'Regrowth moments',
    title: 'Glimmer hums',
    desc: 'A low, soft hum on two breaths: asleep in its nest, or leaning into your hand.',
    make: () => finishShot(glimmerHum(), 0.35, 0.2),
  },
  {
    id: 'glimmer-step',
    category: 'Regrowth moments',
    title: 'Glimmer paw step',
    desc: 'One padded paw on the ground, quiet.',
    make: () => finishShot(glimmerStep(), 0.35, 0.02),
  },
  {
    id: 'glimmer-whistle',
    category: 'Regrowth moments',
    title: 'Whistle for Glimmer',
    desc: 'Your own two-note whistle, the second note rising: press V to call your pet.',
    make: () => finishShot(D.mono(D.reverb(glimmerWhistle(), 0.08, 0.6, 0.45, 0.2)), 0.45, 0.08),
  },
  {
    id: 'bee-buzz',
    category: 'Regrowth moments',
    title: 'Pollinator Hive bees (loop)',
    desc: 'A handful of bees working the flowers near a Hive: soft, buzzy wing tones around 220-260 Hz that drift in pitch and swell as one passes close, nothing harsh above about 2 kHz. Loops without a seam; fades in within about 11 m of a Hive with bees out.',
    loop: true,
    make: () => D.normalize([beeBuzz()], 0.45),
  },
  {
    id: 'drone-whirr',
    category: 'Regrowth moments',
    title: 'Drone in flight (loop)',
    desc: 'A small mechanical dragonfly passing: a soft twin-motor whirr chopped by its wingbeat with a thin servo whine. Loops without a seam; fades in within about 14 m of a flying drone.',
    loop: true,
    make: () => D.normalize([droneWhirr()], 0.4),
  },
  {
    id: 'reclaim-beam',
    category: 'Interaction',
    title: 'Reclaimer beam (loop)',
    desc: 'A soft, warm electric buzz around 140 Hz with a gentle beat and swell, nothing sharp above about 1.4 kHz. Loops without a seam while the trigger is held and rises a touch in pitch as the pull completes.',
    loop: true,
    make: () => D.normalize([reclaimBuzz()], 0.5),
  },
  {
    id: 'torch-click',
    category: 'Interaction',
    title: 'Reclaimer flashlight switch',
    desc: 'A small, solid thumb switch: a light tick as it is pressed, then a firmer low clack as it latches, with a faint body knock. Short and dry, quiet enough to toggle often.',
    make: () => {
      const out = D.buf(0.16);
      D.mixInto(out, click(new Rng(41), 3200, 0.0012, 0.012), 0, 0.5);
      D.mixInto(out, D.lp(click(new Rng(42), 900, 0.003, 0.03), 4200), 0.028, 0.9);
      D.mixInto(
        out,
        D.tone(2300, 0.03, [1, 0.4], (t) => Math.exp(-t / 0.005) * Math.min(1, t / 0.0005)),
        0.028,
        0.18,
      );
      D.mixInto(out, thump(180, 0.06, 0.012, 0.7), 0.028, 0.45);
      // warm, like the other tool sounds: nothing much above ~3.5 kHz
      return finishShot(D.lp(out, 3400, 0.6), 0.6, 0.03);
    },
  },
  {
    id: 'craft-complete',
    category: 'Interaction',
    title: 'Craft complete',
    desc: 'Three warm bell tones rising, with a little room. A small, earned reward.',
    make: () => {
      const out = D.buf(2.2);
      [note('C5'), note('E5'), note('G5'), note('C6')].forEach((f, i) =>
        D.mixInto(out, D.bell(f, 1.4, 0.7, [1, 2.0, 3.0, 4.2], [1, 0.5, 0.3, 0.15]), i * 0.09, 1),
      );
      const r = D.mono(D.reverb(out, 0.3, 0.8, 0.5, 1.2));
      return D.normalize([D.fade(r, 0.002, 0.4)], 0.7);
    },
  },
];
function note(n: string) {
  return D.note(n);
}

// ---------------------------------------------------------------------------------------------
// grapple
// ---------------------------------------------------------------------------------------------
const grapple: SoundDef[] = [
  {
    id: 'grapple-fire',
    category: 'Grapple',
    title: 'Grapple fire',
    desc: 'A compressed-air launcher: a firm thump, a short gas release, and the cable hissing out and fading into the distance. No synthy chirp.',
    make: () => {
      const out = D.buf(1.2);
      // trigger click, then launcher thump
      D.mixInto(out, click(new Rng(18), 2500, 0.0012), 0, 0.3);
      D.mixInto(out, thump(95, 0.22, 0.07, 0.5), 0.015, 1);
      D.mixInto(
        out,
        D.lp(
          D.mul(D.white(0.1, new Rng(19)), (t) => Math.exp(-t / 0.025)),
          1400,
        ),
        0.015,
        0.6,
      );
      // gas release
      D.mixInto(
        out,
        D.bp(
          D.mul(D.pink(0.4, new Rng(20)), (t) => Math.exp(-t / 0.09) * Math.min(1, t / 0.008)),
          2600,
          0.7,
        ),
        0.02,
        0.5,
      );
      // cable running out: thin airy hiss that darkens and fades as it flies away
      const cable = D.bp(D.white(0.7, new Rng(21)), (t) => 3800 - 2400 * (t / 0.7), 1.4);
      D.mul(cable, (t) => 0.5 * Math.pow(1 - t / 0.7, 1.6) * Math.min(1, t / 0.03));
      D.mixInto(out, cable, 0.06, 0.45);
      const dry = D.fade(D.dcBlock(out), 0.001, 0.15);
      return D.normalize([D.mono(D.reverb(dry, 0.16, 0.7, 0.6, 0.6))], 0.8);
    },
  },
  {
    id: 'grapple-hit',
    category: 'Grapple',
    title: 'Grapple attaches',
    desc: 'A crisp metal "tchk" and a short ring as the hook bites into the surface.',
    make: () => {
      const out = D.buf(0.6);
      D.mixInto(out, D.bell(540, 0.5, 0.8, [1, 2.4, 4.1, 6.3], [1, 0.5, 0.3, 0.2]), 0, 0.7);
      D.mixInto(out, thump(100, 0.1, 0.03), 0, 0.8);
      D.mixInto(out, click(new Rng(13), 3500, 0.0015), 0, 0.6);
      return finishShot(out, 0.8, 0.08);
    },
  },
  {
    id: 'grapple-reel',
    category: 'Grapple',
    title: 'Grapple reeling (loop)',
    desc: 'Ratcheting winch clicks over a rising cable whine and low motor. Loop it while the player is pulled.',
    loop: true,
    make: () => {
      const T = 3;
      const out = D.buf(T);
      const rng = new Rng(14);
      const rate = 22;
      for (let i = 0; i < T * rate; i++)
        D.mixInto(
          out,
          D.bp(
            D.mul(D.white(0.006, rng), (t) => Math.exp(-t / 0.0012)),
            2400,
            1.5,
          ),
          i / rate,
          0.5,
        );
      D.mixInto(
        out,
        D.gen(T, (t) => Math.sin(TAU * (620 + 40 * sinLfo(t, 2)) * t) * (0.6 + 0.4 * sinLfo(t, rate))),
        0,
        0.06,
      );
      D.mixInto(
        out,
        D.lp(
          D.gen(T, (t) => Math.sin(TAU * 110 * t) + 0.5 * Math.sin(TAU * 220 * t)),
          500,
        ),
        0,
        0.12,
      );
      D.mixInto(out, D.bp(D.white(T, new Rng(15)), 3000, 1), 0, 0.03);
      return finishLoop(
        D.buf(T + 1.5).map((_, i) => (i < out.length ? out[i] : out[i - out.length])),
        0.55,
      );
    },
  },
  {
    id: 'grapple-release',
    category: 'Grapple',
    title: 'Grapple release',
    desc: 'Spring "boing" and the rope slithering back. Marks the end of the swing.',
    make: () => {
      const out = D.buf(0.8);
      D.mixInto(
        out,
        D.gen(
          0.5,
          (t) =>
            Math.sin(TAU * 320 * t + 3 * Math.sin(TAU * 18 * t) * Math.exp(-t / 0.15)) * Math.exp(-t / 0.12),
        ),
        0,
        0.5,
      );
      D.mixInto(
        out,
        D.bp(
          D.mul(D.white(0.3, new Rng(16)), (t) => Math.sin((Math.PI * t) / 0.3)),
          (t) => 3000 - 2000 * (t / 0.3),
          1.2,
        ),
        0.05,
        0.35,
      );
      D.mixInto(out, click(new Rng(17), 3000), 0, 0.3);
      return finishShot(out, 0.7, 0.06);
    },
  },
];

// ---------------------------------------------------------------------------------------------
// vehicles
// ---------------------------------------------------------------------------------------------

// ---------------------------------------------------------------------------------------------
// ui & feedback
// ---------------------------------------------------------------------------------------------
/** A clear electronic beep: sine plus a little second and third harmonic, soft edges so it never clicks. */
const beep = (f: number, d: number) =>
  D.tone(f, d, [1, 0.18, 0.06], (t) => D.smooth(0, 0.006, t) * (1 - D.smooth(d - 0.02, d, t)));
const ui: SoundDef[] = [
  {
    id: 'alert-low',
    category: 'UI & feedback',
    title: 'Vital low (20%)',
    desc: 'Two short mid beeps: water, air or health has dropped to 20%. Noticeable, not alarming.',
    make: () => {
      const out = D.buf(0.5);
      D.mixInto(out, beep(880, 0.11), 0, 1);
      D.mixInto(out, beep(880, 0.11), 0.19, 1);
      return finishShot(out, 0.5, 0.02);
    },
  },
  {
    id: 'alert-critical',
    category: 'UI & feedback',
    title: 'Vital critical (10%)',
    desc: 'Three quicker, slightly higher beeps: water, air or health is down to 10%. More urgent than the 20% beep.',
    make: () => {
      const out = D.buf(0.62);
      for (let k = 0; k < 3; k++) D.mixInto(out, beep(1046, 0.09), k * 0.15, 1);
      D.mixInto(out, beep(1318, 0.12), 0.45, 0.8);
      return finishShot(out, 0.56, 0.02);
    },
  },
  {
    id: 'ui-click',
    category: 'UI & feedback',
    title: 'Menu click and hover',
    desc: 'A soft click followed (0.4 s later) by the quieter hover tick. Organic, not beepy.',
    make: () => {
      const out = D.buf(0.8);
      D.mixInto(
        out,
        D.tone(1250, 0.07, [1, 0.3], (t) => Math.exp(-t / 0.018) * Math.min(1, t / 0.002)),
        0,
        0.8,
      );
      D.mixInto(out, click(new Rng(31), 4000, 0.0015), 0, 0.2);
      D.mixInto(
        out,
        D.tone(900, 0.05, [1], (t) => Math.exp(-t / 0.012) * Math.min(1, t / 0.002)),
        0.4,
        0.4,
      );
      return finishShot(out, 0.6);
    },
  },
  {
    id: 'ui-notify',
    category: 'UI & feedback',
    title: 'Notification / objective update',
    desc: 'Two soft mallet notes, rising. Non-urgent information.',
    make: () => {
      const out = D.buf(1.6);
      D.mixInto(out, D.pluck(D.note('E5'), 0.9, 0.7, 0.3), 0, 1);
      D.mixInto(out, D.pluck(D.note('B5'), 1.1, 0.7, 0.3), 0.14, 1);
      return finishShot(D.mono(D.reverb(out, 0.2, 0.75, 0.5, 1)), 0.7, 0.3);
    },
  },
  {
    id: 'warn-low-air',
    category: 'UI & feedback',
    title: 'Low oxygen / energy warning',
    desc: 'Two gentle falling pulses, repeated. Informative without nagging, for the survival pressure that should stay mild.',
    make: () => {
      const out = D.buf(2.4);
      for (let k = 0; k < 2; k++) {
        const at = k * 1.1;
        D.mixInto(
          out,
          D.tone(520, 0.3, [1, 0.2], (t) => Math.sin((Math.PI * t) / 0.3) ** 2),
          at,
          1,
        );
        D.mixInto(
          out,
          D.tone(440, 0.4, [1, 0.2], (t) => Math.sin((Math.PI * t) / 0.4) ** 2),
          at + 0.32,
          1,
        );
      }
      return finishShot(D.lp(out, 2000), 0.55, 0.1);
    },
  },
];

// ---------------------------------------------------------------------------------------------
// regrowth moments (the emotional payoff sounds)
// ---------------------------------------------------------------------------------------------
const moments: SoundDef[] = [
  {
    id: 'seed-plant',
    category: 'Regrowth moments',
    title: 'Plant a seed',
    desc: 'Soft earth thump then a small upward sparkle. Hope in a tiny package.',
    make: () => {
      const out = D.buf(1.4);
      D.mixInto(out, thump(95, 0.15, 0.05), 0, 0.8);
      D.mixInto(
        out,
        D.lp(
          D.mul(D.white(0.1, new Rng(41)), (t) => Math.exp(-t / 0.03)),
          900,
        ),
        0,
        0.5,
      );
      [D.note('G5'), D.note('D6'), D.note('G6')].forEach((f, i) =>
        D.mixInto(out, D.bell(f, 0.8, 0.3, [1, 2.0, 4.0], [1, 0.4, 0.2]), 0.18 + i * 0.07, 1),
      );
      return finishShot(D.mono(D.reverb(out, 0.25, 0.8, 0.5, 1)), 0.7, 0.2);
    },
  },
  {
    id: 'bloom-growth',
    category: 'Regrowth moments',
    title: 'Life spreads (area turns green)',
    desc: 'A breathing swell, rising bell glissando and shimmer as vegetation grows in around you. The signature "it worked" moment.',
    make: () => {
      const T = 5;
      const out = D.buf(T);
      D.mixInto(
        out,
        D.mul(D.bp(D.pink(T, new Rng(42)), 900, 0.8), (t) => Math.sin((Math.PI * t) / T) ** 2),
        0,
        0.5,
      );
      const scale = ['D5', 'E5', 'F#5', 'A5', 'B5', 'D6', 'E6', 'F#6', 'A6'];
      scale.forEach((n, i) =>
        D.mixInto(
          out,
          D.bell(D.note(n), 2, 0.35, [1, 2.0, 3.0, 4.1], [1, 0.4, 0.25, 0.15]),
          0.4 + i * 0.28,
          1,
        ),
      );
      [D.note('D3'), D.note('A3'), D.note('F#4')].forEach((f) =>
        D.mixInto(out, D.pad(f, 3, 1.4, 1), 0.2, 0.14),
      );
      const rng = new Rng(43);
      for (let i = 0; i < 18; i++)
        D.mixInto(out, D.bell(rng.range(2200, 5200), 0.5, 0.15, [1, 2.6], [1, 0.3]), rng.range(1, 4), 1);
      return finishShot(D.mono(D.reverb(out, 0.4, 0.86, 0.4, 2.5)), 0.75, 0.5);
    },
  },
  {
    id: 'stage-up',
    category: 'Regrowth moments',
    title: 'Restoration stage reached',
    desc: 'Heroic sting: string swell, brass chord, timpani and cymbal bloom. Plays when a global stage is cleared.',
    make: () => {
      const T = 6.5;
      const out = D.buf(T + 2);
      const chord = ['G3', 'D4', 'G4', 'B4'];
      chord.forEach((n) => D.mixInto(out, D.pad(D.note(n), 3.5, 1.1, 1.8, 0.8), 0, 0.28));
      ['G4', 'D5', 'G5', 'B5'].forEach((n) => D.mixInto(out, D.brass(D.note(n), 1.8, 0.09, 1.1), 1.3, 0.3));
      D.mixInto(out, D.brass(D.note('D6'), 2.2, 0.1, 1.4), 2.3, 0.28);
      D.mixInto(out, D.timpani(98, 1.6, 1), 1.3, 0.9);
      D.mixInto(out, D.timpani(73, 1.6, 1), 1.9, 0.6);
      D.mixInto(
        out,
        D.mul(
          D.hp(D.white(3, new Rng(44)), 5500),
          (t) => Math.pow(D.smooth(0, 1.3, t), 2) * Math.exp(-Math.max(0, t - 1.3) / 0.9),
        ),
        0.1,
        0.07,
      );
      ['D6', 'G6', 'B6', 'D7'].forEach((n, i) =>
        D.mixInto(out, D.bell(D.note(n), 2, 0.25, [1, 2.0, 3.0], [1, 0.4, 0.2]), 2.2 + i * 0.1, 1),
      );
      const st = D.reverb(out, 0.35, 0.87, 0.4, 2.5);
      return D.normalize([D.fade(st[0], 0.002, 0.6), D.fade(st[1], 0.002, 0.6)], 0.75);
    },
  },
];

// ---------------------------------------------------------------------------------------------
// Frost Spine: wind, heaters and the Deep Cold surge
// ---------------------------------------------------------------------------------------------
/** Sharp little ice ticks scattered over a bed. */
function iceTicks(out: Buf, T: number, seed: number, n: number, level: number) {
  const rng = new Rng(seed);
  for (let i = 0; i < n; i++)
    D.mixInto(
      out,
      D.bp(
        D.mul(D.white(0.02, rng), (t) => Math.exp(-t / 0.003)),
        rng.range(2600, 6200),
        6,
      ),
      rng.range(0, T - 0.1),
      level * rng.range(0.3, 1),
    );
}
const frostSounds: SoundDef[] = [
  {
    id: 'amb-frost-day',
    category: 'Ambience',
    title: 'Frost Spine, day',
    desc: 'A thin, high wind over snow with a low push under it, and now and then the sea ice creaking. Loops.',
    loop: true,
    make: () => {
      const T = 14;
      const out = wind(T, 61, { lo: 420, hi: 1500, q: 1.6, gust: 1.3, rumble: 0.35, hiss: 0.5 });
      iceTicks(out, T, 62, 26, 0.12);
      // the ice settling: two slow, low groans
      for (const [at, f] of [
        [3.2, 92],
        [9.6, 71],
      ])
        D.mixInto(
          out,
          D.lp(
            D.gen(1.6, (t) => Math.sin(TAU * (f - 14 * t) * t) * Math.pow(Math.sin((Math.PI * t) / 1.6), 2)),
            300,
          ),
          at,
          0.1,
        );
      return finishLoop(out, 0.42);
    },
  },
  {
    id: 'amb-frost-night',
    category: 'Ambience',
    title: 'Frost Spine, night',
    desc: 'A lower, emptier wind with a faint moan in it. Loops.',
    loop: true,
    make: () => {
      const T = 14;
      const out = wind(T, 67, { lo: 240, hi: 900, q: 2.2, gust: 1.1, rumble: 0.55, hiss: 0.2 });
      D.mixInto(
        out,
        D.gen(T, (t) => Math.sin(TAU * (330 + 24 * sinLfo(t, 0.09)) * t) * Math.pow(sinLfo(t, 0.071), 4)),
        0,
        0.02,
      );
      iceTicks(out, T, 68, 12, 0.08);
      return finishLoop(out, 0.4);
    },
  },
  {
    id: 'heater-stove',
    category: 'Interaction',
    title: 'Ember Stove (loop)',
    desc: 'A small fire behind a door: a soft low breathing roar with dry crackles and the odd pop. Loops; heard within a few metres of a stove.',
    loop: true,
    make: () => {
      const T = 5;
      const out = D.buf(T);
      const rng = new Rng(71);
      D.mixInto(
        out,
        D.mul(D.lp(D.brown(T, new Rng(72)), 420), (t) => 0.7 + 0.3 * sinLfo(t, 0.6) * sinLfo(t, 1.7)),
        0,
        0.5,
      );
      for (let i = 0; i < 70; i++)
        D.mixInto(
          out,
          D.bp(
            D.mul(D.white(0.03, rng), (t) => Math.exp(-t / rng.range(0.001, 0.006))),
            rng.range(900, 4200),
            2,
          ),
          rng.range(0, T - 0.1),
          rng.range(0.08, i % 9 === 0 ? 0.7 : 0.3),
        );
      return finishLoop(out, 0.42);
    },
  },
  {
    id: 'heater-hum',
    category: 'Interaction',
    title: 'Electric heater hum (loop)',
    desc: 'A warm mains hum with a gentle fan of air over hot coils. Loops; heard near a powered heater.',
    loop: true,
    make: () => {
      const T = 4;
      const out = D.buf(T);
      D.mixInto(
        out,
        D.gen(
          T,
          (t) => Math.sin(TAU * 96 * t) + 0.5 * Math.sin(TAU * 192 * t) + 0.18 * Math.sin(TAU * 288 * t),
        ),
        0,
        0.16,
      );
      D.mixInto(
        out,
        D.mul(D.bp(D.pink(T, new Rng(73)), 720, 0.7), (t) => 0.8 + 0.2 * sinLfo(t, 0.5)),
        0,
        0.5,
      );
      return finishLoop(out, 0.36);
    },
  },
  {
    id: 'surge-warning',
    category: 'Regrowth moments',
    title: 'Deep Cold surge warning',
    desc: 'Three long, low horn calls from the old engines far off, each sagging at the end. Plays a minute before a surge.',
    make: () => {
      const out = D.buf(6);
      for (let i = 0; i < 3; i++) {
        const horn = D.gen(1.5, (t) => {
          const f = 138 * (1 - 0.07 * D.smooth(0.9, 1.5, t));
          return (
            (Math.sin(TAU * f * t) + 0.6 * Math.sin(TAU * f * 1.5 * t) + 0.3 * Math.sin(TAU * f * 3 * t)) *
            D.smooth(0, 0.18, t) *
            (1 - D.smooth(1.05, 1.5, t))
          );
        });
        D.mixInto(out, D.lp(horn, 900), i * 1.8, 0.4);
      }
      const st = D.reverb(out, 0.45, 0.88, 0.45, 2);
      return D.normalize([D.fade(st[0], 0.01, 0.8), D.fade(st[1], 0.01, 0.8)], 0.6);
    },
  },
  {
    id: 'surge-hit',
    category: 'Regrowth moments',
    title: 'Deep Cold surge arrives',
    desc: 'A heavy pulse under the ground, then a rising rush of freezing wind with ice cracking.',
    make: () => {
      const T = 5;
      const out = D.buf(T);
      D.mixInto(
        out,
        D.gen(2.2, (t) => Math.sin(TAU * (62 - 14 * t) * t) * Math.exp(-t / 0.7)),
        0,
        0.9,
      );
      D.mixInto(
        out,
        D.mul(
          D.bp(D.pink(4.6, new Rng(74)), (t) => 300 + 420 * t, 0.9),
          (t) => D.smooth(0, 1.6, t) * (1 - D.smooth(2.8, 4.6, t)),
        ),
        0.2,
        1.2,
      );
      iceTicks(out, 3.5, 75, 40, 0.5);
      const st = D.reverb(out, 0.3, 0.85, 0.4, 1.5);
      return D.normalize([D.fade(st[0], 0.002, 0.6), D.fade(st[1], 0.002, 0.6)], 0.7);
    },
  },
  {
    id: 'shiver',
    category: 'Interaction',
    title: 'Teeth chatter',
    desc: 'A short, breathy shudder with a few quick tooth clicks. Plays now and then when the cold meter is high.',
    make: () => {
      const out = D.buf(1.1);
      const rng = new Rng(76);
      D.mixInto(
        out,
        D.mul(
          D.bp(D.pink(1.1, new Rng(77)), 850, 1.4),
          (t) => Math.sin((Math.PI * t) / 1.1) * (0.6 + 0.4 * sinLfo(t, 9)),
        ),
        0,
        0.5,
      );
      for (let i = 0; i < 11; i++)
        D.mixInto(
          out,
          D.bp(
            D.mul(D.white(0.015, rng), (t) => Math.exp(-t / 0.002)),
            rng.range(2100, 3100),
            5,
          ),
          0.18 + i * 0.062 + rng.range(-0.008, 0.008),
          0.35,
        );
      return finishShot(out, 0.4, 0.08);
    },
  },
];

export const LIBRARY: SoundDef[] = [
  ...frostSounds,
  ...ambience,
  ...interaction,
  ...footstepSounds,
  ...grapple,
  ...vehicleSounds,
  ...waterSounds,
  ...ui,
  ...moments,
  ...music,
];
export const CATEGORIES: Category[] = [
  'Ambience',
  'Interaction',
  'Footsteps',
  'Grapple',
  'Vehicles',
  'UI & feedback',
  'Regrowth moments',
  'Music',
];
