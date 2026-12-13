import * as D from './dsp';
import { Rng, SR, type Buf } from './dsp';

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
    desc: 'Stage 2-3. Lighter breeze, first trickle of water, a few insects and one or two hesitant birds.',
    loop: true,
    make: () => {
      const T = 14;
      const rng = new Rng(41);
      const out = wind(T, 41, { lo: 380, hi: 1500, gust: 0.7, rumble: 0.25 });
      D.scale(out, 0.7);
      // trickle: random rising blips
      let t = 0.2;
      while (t < T - 0.2) {
        const f = rng.range(900, 2600);
        D.mixInto(
          out,
          D.chirp(f, f * rng.range(1.3, 1.8), 0.03, (x) => Math.sin((Math.PI * x) / 0.03)),
          t,
          rng.range(0.03, 0.09),
        );
        t += rng.range(0.02, 0.12);
      }
      D.mixInto(out, crickets(T, rng, 2, 0.02), 0, 1);
      scatterBirds(out, rng, 3, 0.09, [0, 1]);
      return finishLoop(out, 0.45);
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
// footsteps (quiet by design: peak ~0.3 so they sit under everything)
// ---------------------------------------------------------------------------------------------
type Surface = 'dust' | 'grass' | 'rock' | 'metal' | 'water';
function step(surface: Surface, seed: number, weight = 1): Buf {
  const rng = new Rng(seed);
  const out = D.buf(0.4);
  const v = rng.range(0.85, 1.15);
  switch (surface) {
    case 'dust':
      D.mixInto(
        out,
        D.lp(
          D.mul(D.white(0.2, rng), (t) => Math.exp(-t / 0.035) * Math.min(1, t / 0.006)),
          1000 * v,
        ),
        0,
        1,
      );
      D.mixInto(out, thump(75 * v, 0.1, 0.03), 0, 0.5 * weight);
      D.mixInto(
        out,
        D.hp(
          D.mul(D.white(0.15, rng), (t) => Math.exp(-t / 0.05)),
          3000,
        ),
        0.01,
        0.06,
      );
      break;
    case 'grass':
      D.mixInto(
        out,
        D.bp(
          D.mul(D.white(0.25, rng), (t) => Math.exp(-t / 0.07) * Math.min(1, t / 0.012)),
          2400 * v,
          0.7,
        ),
        0,
        0.9,
      );
      D.mixInto(
        out,
        D.lp(
          D.mul(D.white(0.1, rng), (t) => Math.exp(-t / 0.03)),
          600,
        ),
        0,
        0.5,
      );
      break;
    case 'rock':
      for (let i = 0; i < 4; i++)
        D.mixInto(
          out,
          D.bp(
            D.mul(D.white(0.03, rng), (t) => Math.exp(-t / 0.007)),
            rng.range(1200, 3200),
            1.5,
          ),
          rng.range(0, 0.07),
          rng.range(0.4, 1),
        );
      D.mixInto(out, thump(95 * v, 0.1, 0.03), 0, 0.5 * weight);
      break;
    case 'metal':
      D.mixInto(out, thump(120 * v, 0.1, 0.03), 0, 0.8 * weight);
      D.mixInto(out, D.bell(rng.range(300, 420), 0.35, 0.22, [1, 2.3, 3.9, 5.7], [1, 0.4, 0.25, 0.1]), 0, 1);
      D.mixInto(out, click(rng, 3000, 0.002), 0, 0.2);
      break;
    case 'water':
      D.mixInto(
        out,
        D.bp(
          D.mul(D.white(0.3, rng), (t) => Math.exp(-t / 0.08) * Math.min(1, t / 0.01)),
          900 * v,
          0.6,
        ),
        0,
        0.8,
      );
      for (let i = 0; i < 3; i++) {
        const f = rng.range(400, 800);
        D.mixInto(
          out,
          D.chirp(f, f * 2.2, 0.04, (t) => Math.sin((Math.PI * t) / 0.04)),
          rng.range(0.02, 0.18),
          0.35,
        );
      }
      break;
  }
  return out;
}
function walk(surface: Surface, seed: number): Buf[] {
  const out = D.buf(3.6);
  for (let i = 0; i < 7; i++)
    D.mixInto(
      out,
      step(surface, seed + i * 17, i % 2 ? 0.85 : 1),
      0.12 + i * 0.5 + (i % 2 ? 0.01 : 0),
      i % 2 ? 0.85 : 1,
    );
  return D.normalize([D.fade(D.dcBlock(out), 0.002, 0.2)], 0.3);
}
const footsteps: SoundDef[] = (
  [
    [
      'dust',
      'Dust and dry soil',
      'Ruined stages. Soft and low with a little grit, designed to fade into the background.',
    ],
    ['grass', 'Grass and moss', 'Restored ground. A gentle brush, no hard attack.'],
    ['rock', 'Rock and gravel', 'Scattered grit and a light knock. Used on cliffs and the Frost Spine.'],
    [
      'metal',
      'Habitat floor',
      'Muffled boot on a metal deck. Light ring so it is clearly different from outdoors.',
    ],
    ['water', 'Shallow water', 'Soft splash with a couple of bubbles for lake edges and flooded areas.'],
  ] as [Surface, string, string][]
).map(([s, title, desc], k) => ({
  id: `step-${s}`,
  category: 'Footsteps' as Category,
  title: `Walking: ${title}`,
  desc: `${desc} Seven steps at a calm walking pace; each step is a different variation. Quiet on purpose.`,
  make: () => walk(s, 1000 + k * 100),
}));
footsteps.push({
  id: 'land',
  category: 'Footsteps',
  title: 'Jump landing',
  desc: 'A slightly heavier version of the dust step for landing.',
  make: () => {
    const out = D.buf(0.4);
    D.mixInto(out, step('dust', 77, 1.8), 0, 1);
    D.mixInto(out, thump(60, 0.15, 0.05), 0, 0.7);
    return D.normalize([D.fade(D.dcBlock(out), 0.002, 0.05)], 0.38);
  },
});

// ---------------------------------------------------------------------------------------------
// grapple
// ---------------------------------------------------------------------------------------------
const grapple: SoundDef[] = [
  {
    id: 'grapple-fire',
    category: 'Grapple',
    title: 'Grapple fire',
    desc: 'Pneumatic launch "thwip", a rising air rush and a low string twang as the line pays out.',
    make: () => {
      const out = D.buf(0.9);
      D.mixInto(
        out,
        D.bp(D.white(0.35, new Rng(12)), (t) => 500 + 5500 * (t / 0.35), 0.8),
        0,
        0.5,
      );
      D.mul(out, (t) => (t < 0.35 ? Math.sin((Math.PI * t) / 0.35) ** 0.7 : 0));
      D.mixInto(
        out,
        D.chirp(1800, 380, 0.14, (t) => Math.exp(-t / 0.05)),
        0,
        0.4,
      );
      D.mixInto(out, D.lp(D.ks(165, 0.7, 0.5), 2500), 0.02, 0.6);
      D.mixInto(out, thump(95, 0.15, 0.04), 0, 0.5);
      return finishShot(out, 0.8, 0.08);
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
const vehicles: SoundDef[] = [
  {
    id: 'rover-idle',
    category: 'Vehicles',
    title: 'Rover idle (loop)',
    desc: 'Electric rover standing still: low motor hum, a thin whine, soft suspension thumps.',
    loop: true,
    make: () => {
      const T = 5;
      const rng = new Rng(21);
      const motor = D.gen(T, (t) => {
        let s = 0;
        const ph = TAU * 52 * t;
        for (let h = 1; h <= 9; h++) s += Math.sin(ph * h + h) / h;
        return s * (1 + 0.04 * sinLfo(t, 3));
      });
      const out = D.lp(motor, 900);
      D.scale(out, 0.35);
      D.mixInto(
        out,
        D.gen(T, (t) => Math.sin(TAU * 820 * (1 + 0.006 * sinLfo(t, 2)) * t)),
        0,
        0.03,
      );
      D.mixInto(out, D.lp(D.pink(T, rng), 400), 0, 0.12);
      for (let i = 0; i < 10; i++)
        D.mixInto(out, thump(80, 0.1, 0.03), rng.range(0, T - 0.2), rng.range(0.05, 0.12));
      return finishLoop(
        D.buf(T + 1.5).map((_, i) => (i < out.length ? out[i] : out[i - out.length])),
        0.5,
      );
    },
  },
  {
    id: 'rover-drive',
    category: 'Vehicles',
    title: 'Rover driving (loop)',
    desc: 'Higher motor pitch, a rising whine, tyre rumble and gravel crunch. Pitch-shift in game to match speed.',
    loop: true,
    make: () => {
      const T = 5;
      const rng = new Rng(22);
      const motor = D.gen(T, (t) => {
        let s = 0;
        const ph = TAU * (96 + 3 * sinLfo(t, 0.6)) * t;
        for (let h = 1; h <= 11; h++) s += Math.sin(ph * h + h * 2) / h;
        return s;
      });
      const out = D.lp(motor, 2200);
      D.scale(out, 0.3);
      D.mixInto(
        out,
        D.gen(T, (t) => Math.sin(TAU * 1500 * (1 + 0.01 * sinLfo(t, 0.6)) * t)),
        0,
        0.045,
      );
      D.mixInto(out, D.lp(D.brown(T, new Rng(23)), 260), 0, 0.5);
      const gravel = D.mul(
        D.hp(D.white(T, new Rng(24)), 2200),
        (t) => 0.05 * (0.5 + 0.5 * sinLfo(t, 11) * sinLfo(t, 4.3)),
      );
      D.mixInto(out, gravel, 0, 1);
      for (let i = 0; i < 6; i++)
        D.mixInto(out, thump(70, 0.12, 0.04), rng.range(0, T - 0.2), rng.range(0.1, 0.25));
      return finishLoop(
        D.buf(T + 1.5).map((_, i) => (i < out.length ? out[i] : out[i - out.length])),
        0.55,
      );
    },
  },
  {
    id: 'rover-start',
    category: 'Vehicles',
    title: 'Rover power-up',
    desc: 'Relay click, then the motor spools up to idle. Plays when you enter the vehicle.',
    make: () => {
      const T = 2;
      const out = D.buf(T);
      let ph = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / SR;
        const f = 18 + 34 * D.smooth(0.2, 1.6, t);
        ph += (TAU * f) / SR;
        let s = 0;
        for (let h = 1; h <= 9; h++) s += Math.sin(ph * h + h) / h;
        out[i] = s * D.smooth(0.15, 0.9, t) * 0.4;
      }
      const sig = D.lp(out, 900);
      D.mixInto(
        sig,
        D.gen(T, (t) => Math.sin(TAU * (300 + 520 * D.smooth(0.2, 1.7, t)) * t)),
        0,
        0.03,
      );
      D.mixInto(sig, click(new Rng(25), 2500, 0.003), 0.05, 0.6);
      D.mixInto(sig, thump(90, 0.1, 0.03), 0.05, 0.5);
      return finishShot(sig, 0.7, 0.15);
    },
  },
  {
    id: 'hover-drone',
    category: 'Vehicles',
    title: 'Hover drone / lift (loop)',
    desc: 'Airy rotor flutter over a steady tone. An alternative flyer or jetpack texture.',
    loop: true,
    make: () => {
      const T = 4;
      const rng = new Rng(26);
      const flutter = D.mul(
        D.bp(D.white(T, rng), 900, 0.7),
        (t) => 0.45 + 0.55 * Math.pow(0.5 + 0.5 * sinLfo(t, 38), 1.5),
      );
      const out = D.scale(flutter, 0.5);
      D.mixInto(
        out,
        D.gen(T, (t) => Math.sin(TAU * 190 * t) + 0.5 * Math.sin(TAU * 380.8 * t)),
        0,
        0.08,
      );
      D.mixInto(out, D.lp(D.brown(T, new Rng(27)), 180), 0, 0.4);
      D.mixInto(out, D.hp(D.white(T, new Rng(28)), 5000), 0, 0.02);
      return finishLoop(
        D.buf(T + 1.5).map((_, i) => (i < out.length ? out[i] : out[i - out.length])),
        0.5,
      );
    },
  },
];

// ---------------------------------------------------------------------------------------------
// ui & feedback
// ---------------------------------------------------------------------------------------------
const ui: SoundDef[] = [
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
// music: three moods
// ---------------------------------------------------------------------------------------------
function finishMusic(mix: Buf, wet: number, decay: number, level = 0.7): Buf[] {
  const st = D.reverb(mix, wet, decay, 0.4, 4);
  return D.normalize([D.fade(D.dcBlock(st[0]), 0.3, 2.5), D.fade(D.dcBlock(st[1]), 0.3, 2.5)], level);
}

const music: SoundDef[] = [
  {
    id: 'music-wonder',
    category: 'Music',
    title: 'Music: Wonder (exploration)',
    desc: 'Slow evolving pads in D Lydian with sparse bell figures and a deep sub. For discovering a new zone or a vista. About 34 s.',
    make: () => {
      const rng = new Rng(201);
      const T = 32;
      const mix = D.buf(T + 4);
      const chords: string[][] = [
        ['D3', 'A3', 'C#4', 'F#4'],
        ['G3', 'D4', 'F#4', 'B4'],
        ['E3', 'B3', 'D4', 'G#4'],
        ['B2', 'F#3', 'A3', 'D4'],
      ];
      chords.forEach((c, k) => {
        c.forEach((n) => D.mixInto(mix, D.pad(D.note(n), 8.5, 2.6, 3, 0.55), k * 8, 0.22));
      });
      ['D1', 'G1', 'E1', 'B0'].forEach((n, k) =>
        D.mixInto(mix, D.pad(D.note(n), 8.5, 2.5, 3, 0.1), k * 8, 0.35),
      );
      const scale = ['D5', 'E5', 'F#5', 'G#5', 'A5', 'B5', 'C#6', 'D6', 'E6', 'F#6'];
      for (let t = 4; t < T - 2; t += 0.75) {
        if (rng.next() < 0.5)
          D.mixInto(
            mix,
            D.bell(D.note(rng.pick(scale)), 3.5, 0.5, [1, 2.0, 3.0, 4.2], [1, 0.5, 0.3, 0.15]),
            t,
            rng.range(0.4, 0.9) * 0.45,
          );
      }
      D.mixInto(
        mix,
        D.mul(D.hp(D.white(T + 4, new Rng(202)), 3000), (t) => 0.004 * (0.5 + 0.5 * sinLfo(t, 0.07))),
        0,
        1,
      );
      return finishMusic(mix, 0.42, 0.9, 0.7);
    },
  },
  {
    id: 'music-hope',
    category: 'Music',
    title: 'Music: Hope (rebuilding)',
    desc: 'Warm piano-like melody over broken chords and a soft string bed in C major. For quiet building moments. About 30 s.',
    make: () => {
      const bpm = 72;
      const beat = 60 / bpm;
      const mix = D.buf(8 * 4 * beat + 4);
      const progression: [string, string[]][] = [
        ['C', ['C3', 'G3', 'E4']],
        ['G', ['B2', 'D3', 'G3', 'D4']],
        ['Am', ['A2', 'E3', 'C4']],
        ['F', ['F2', 'C3', 'A3']],
        ['C', ['C3', 'G3', 'E4']],
        ['G', ['G2', 'D3', 'B3']],
        ['F', ['F2', 'C3', 'A3']],
        ['C', ['C3', 'G3', 'E4']],
      ];
      progression.forEach(([, ns], bar) => {
        const t0 = bar * 4 * beat;
        ns.forEach((n) => D.mixInto(mix, D.pad(D.note(n), 4 * beat, 1.2, 1.6, 0.4), t0, 0.18));
        // broken chord in eighths
        for (let e = 0; e < 8; e++) {
          const n = ns[e % ns.length];
          const up = D.note(n) * (e % ns.length === 0 ? 1 : 2);
          D.mixInto(mix, D.pluck(up, 1.6, 0.4, 0.7), t0 + e * beat * 0.5, e % 2 ? 0.1 : 0.15);
        }
      });
      const mel: [string, number, number][][] = [
        [
          ['E5', 0, 1.5],
          ['G5', 1.5, 0.5],
          ['A5', 2, 1],
          ['G5', 3, 1],
        ],
        [
          ['D5', 0, 1.5],
          ['G5', 1.5, 0.5],
          ['B5', 2, 2],
        ],
        [
          ['E5', 0, 1],
          ['A5', 1, 1.5],
          ['C6', 2.5, 0.5],
          ['B5', 3, 1],
        ],
        [
          ['A5', 0, 1.5],
          ['G5', 1.5, 0.5],
          ['F5', 2, 2],
        ],
        [
          ['E5', 0, 1],
          ['G5', 1, 1],
          ['C6', 2, 2],
        ],
        [
          ['B5', 0, 1.5],
          ['A5', 1.5, 0.5],
          ['G5', 2, 2],
        ],
        [
          ['A5', 0, 1],
          ['C6', 1, 1],
          ['A5', 2, 1],
          ['F5', 3, 1],
        ],
        [
          ['E5', 0, 3],
          ['G5', 3, 1],
        ],
      ];
      mel.forEach((bar, b) =>
        bar.forEach(([n, at, len]) =>
          D.mixInto(
            mix,
            D.pluck(D.note(n), Math.max(1.4, len * beat * 1.4 + 0.8), 0.7, 0.9),
            b * 4 * beat + at * beat,
            0.5,
          ),
        ),
      );
      return finishMusic(mix, 0.3, 0.84, 0.7);
    },
  },
  {
    id: 'music-heroic',
    category: 'Music',
    title: 'Music: Heroic (triumph)',
    desc: 'Rising brass theme in G major with timpani, strings and a cymbal bloom. For big milestones and boss-like environmental events. About 26 s.',
    make: () => {
      const bpm = 100;
      const beat = 60 / bpm;
      const bars = 8;
      const mix = D.buf(bars * 4 * beat + 5);
      const prog: [string[], string, number][] = [
        [['G3', 'B3', 'D4'], 'G2', 98],
        [['F#3', 'A3', 'D4'], 'D2', 73],
        [['E3', 'G3', 'B3'], 'E2', 82],
        [['E3', 'G3', 'C4'], 'C2', 65],
        [['G3', 'B3', 'D4'], 'G2', 98],
        [['F#3', 'A3', 'D4'], 'D2', 73],
        [['E3', 'G3', 'C4'], 'C2', 65],
        [['G3', 'B3', 'D4'], 'G2', 98],
      ];
      prog.forEach(([ns, bass, timp], bar) => {
        const t0 = bar * 4 * beat;
        ns.forEach((n) => D.mixInto(mix, D.pad(D.note(n), 4 * beat, 0.5, 0.6, 0.9), t0, 0.3));
        D.mixInto(mix, D.brass(D.note(bass), 4 * beat, 0.08, 0.3), t0, 0.28);
        D.mixInto(mix, D.timpani(timp, 1.3, 1), t0, 0.7);
        D.mixInto(mix, D.timpani(timp, 1.3, 1), t0 + 2 * beat, 0.45);
        if (bar >= 4) D.mixInto(mix, D.timpani(timp * 1.5, 0.9, 1), t0 + 3 * beat, 0.35);
      });
      const mel: [string, number, number][][] = [
        [
          ['D5', 0, 1],
          ['G5', 1, 1],
          ['B5', 2, 2],
        ],
        [
          ['D5', 0, 1.5],
          ['E5', 1.5, 0.5],
          ['F#5', 2, 2],
        ],
        [
          ['G5', 0, 1],
          ['B5', 1, 1],
          ['E6', 2, 2],
        ],
        [
          ['D6', 0, 1.5],
          ['C6', 1.5, 0.5],
          ['G5', 2, 2],
        ],
        [
          ['D5', 0, 1],
          ['G5', 1, 1],
          ['B5', 2, 1],
          ['D6', 3, 1],
        ],
        [
          ['E6', 0, 1.5],
          ['D6', 1.5, 0.5],
          ['A5', 2, 2],
        ],
        [
          ['C6', 0, 1],
          ['E6', 1, 1],
          ['G6', 2, 2],
        ],
        [['G6', 0, 4]],
      ];
      mel.forEach((bar, b) =>
        bar.forEach(([n, at, len]) => {
          const t = b * 4 * beat + at * beat;
          D.mixInto(mix, D.brass(D.note(n), len * beat * 0.95, 0.1, 0.35), t, 0.38);
          D.mixInto(mix, D.brass(D.note(n) / 2, len * beat * 0.95, 0.12, 0.35), t, 0.16);
        }),
      );
      const end = bars * 4 * beat;
      D.mixInto(
        mix,
        D.mul(
          D.hp(D.white(4, new Rng(301)), 5500),
          (t) => Math.pow(D.smooth(0, 1.2, t), 2) * Math.exp(-Math.max(0, t - 1.2) / 1.2),
        ),
        end - 1.2,
        0.05,
      );
      D.mixInto(mix, D.timpani(98, 2, 1), end, 0.9);
      return finishMusic(mix, 0.3, 0.85, 0.72);
    },
  },
];

export const LIBRARY: SoundDef[] = [
  ...ambience,
  ...interaction,
  ...footsteps,
  ...grapple,
  ...vehicles,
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
