import * as D from './dsp';
import { Rng, type Buf } from './dsp';
import type { Category, SoundDef } from './library';

/**
 * Footsteps built as a heel strike plus a softer forefoot roll, each made of a low "body" thump and a
 * surface texture of many tiny grains (grit, stems, droplets). Every step differs in level, pitch and
 * timing, and the walk cadence is slightly irregular, so it sounds like a person and not a loop.
 */
export type Surface = 'dust' | 'grass' | 'rock' | 'metal' | 'water' | 'snow' | 'ice';

const burst = (rng: Rng, len: number, tau: number, lo: number, hi: number, q = 1.2) =>
  D.bp(
    D.mul(D.white(len, rng), (t) => Math.exp(-t / tau)),
    rng.range(lo, hi),
    q,
  );
const body = (f: number, len: number, tau: number) =>
  D.chirp(f * 1.35, f, len, (t) => Math.exp(-t / tau) * Math.min(1, t / 0.003));

/** A cloud of tiny impacts over `span` seconds with decaying density (particles shifting). */
function grains(
  out: Buf,
  rng: Rng,
  at: number,
  count: number,
  span: number,
  lo: number,
  hi: number,
  level: number,
  tau = 0.004,
) {
  for (let i = 0; i < count; i++) {
    const t = at + Math.pow(rng.next(), 1.8) * span;
    D.mixInto(out, burst(rng, 0.02, tau, lo, hi, 1.6), t, level * rng.range(0.2, 1));
  }
}

/** One contact (heel or forefoot). `w` is weight 0..1. */
function contact(surface: Surface, rng: Rng, out: Buf, at: number, w: number, v: number) {
  switch (surface) {
    case 'dust':
      D.mixInto(out, body(78 * v, 0.14, 0.035), at, 0.9 * w);
      D.mixInto(
        out,
        D.lp(
          D.mul(D.white(0.18, rng), (t) => Math.exp(-t / 0.05) * Math.min(1, t / 0.004)),
          650 * v,
        ),
        at,
        0.7 * w,
      );
      grains(out, rng, at + 0.004, 38, 0.13, 1400, 4200, 0.28 * w);
      break;
    case 'grass':
      D.mixInto(out, body(70 * v, 0.12, 0.03), at, 0.55 * w);
      D.mixInto(
        out,
        D.bp(
          D.mul(
            D.pink(0.28, rng),
            (t) => Math.sin((Math.PI * Math.min(1, t / 0.28)) ** 0.7) * Math.exp(-t / 0.12),
          ),
          3200 * v,
          0.55,
        ),
        at + 0.003,
        0.8 * w,
      );
      grains(out, rng, at + 0.01, 10, 0.18, 2500, 6500, 0.18 * w, 0.002);
      break;
    case 'rock':
      D.mixInto(out, body(95 * v, 0.1, 0.025), at, 0.8 * w);
      grains(out, rng, at, 55, 0.1, 1600, 5200, 0.42 * w, 0.003);
      for (let i = 0; i < 2; i++)
        D.mixInto(
          out,
          D.bell(rng.range(1800, 3400), 0.08, 0.35 * w, [1, 2.4], [1, 0.3]),
          at + rng.range(0.005, 0.07),
          0.5,
        );
      break;
    case 'metal':
      D.mixInto(out, body(110 * v, 0.12, 0.04), at, 0.7 * w);
      D.mixInto(
        out,
        D.hp(
          D.mul(D.white(0.015, rng), (t) => Math.exp(-t / 0.0018)),
          1800,
        ),
        at,
        0.55 * w,
      );
      D.mixInto(
        out,
        D.bell(rng.range(190, 250) * v, 0.45, 0.6 * w, [1, 1.9, 2.74, 4.2], [1, 0.55, 0.3, 0.15]),
        at,
        0.45,
      );
      D.mixInto(
        out,
        D.lp(
          D.mul(D.white(0.12, rng), (t) => Math.exp(-t / 0.03)),
          900,
        ),
        at,
        0.25 * w,
      );
      break;
    case 'snow':
      // a muffled press, the squeak of packing snow and a crisp fringe of crust breaking
      D.mixInto(out, body(68 * v, 0.14, 0.04), at, 0.6 * w);
      D.mixInto(
        out,
        D.bp(
          D.mul(D.pink(0.2, rng), (t) => Math.sin((Math.PI * t) / 0.2) ** 1.5),
          (t) => (1100 + 2600 * t) * v,
          2.6,
        ),
        at + 0.008,
        1.1 * w,
      );
      grains(out, rng, at + 0.006, 46, 0.15, 900, 3200, 0.3 * w, 0.0035);
      break;
    case 'ice':
      // a hard, dry contact on solid ice with a short glassy ring and a knock from underneath
      D.mixInto(out, body(120 * v, 0.1, 0.025), at, 0.8 * w);
      D.mixInto(
        out,
        D.hp(
          D.mul(D.white(0.012, rng), (t) => Math.exp(-t / 0.0015)),
          2400,
        ),
        at,
        0.6 * w,
      );
      D.mixInto(
        out,
        D.bell(rng.range(1100, 1700) * v, 0.16, 0.25 * w, [1, 2.3, 3.9], [1, 0.45, 0.2]),
        at,
        0.6,
      );
      grains(out, rng, at + 0.006, 9, 0.09, 3000, 7000, 0.16 * w, 0.0018);
      break;
    case 'water':
      D.mixInto(out, body(65 * v, 0.14, 0.04), at, 0.5 * w);
      D.mixInto(
        out,
        D.bp(
          D.mul(D.pink(0.3, rng), (t) => Math.exp(-t / 0.075) * Math.min(1, t / 0.006)),
          1300 * v,
          0.5,
        ),
        at,
        0.9 * w,
      );
      for (let i = 0; i < 8; i++) {
        const f = rng.range(700, 2600);
        const len = rng.range(0.015, 0.04);
        D.mixInto(
          out,
          D.chirp(f, f * rng.range(1.6, 2.4), len, (t) => Math.sin((Math.PI * t) / len)),
          at + rng.range(0.01, 0.28),
          rng.range(0.1, 0.4) * w,
        );
      }
      break;
  }
}

/** One full step: heel strike, forefoot roll ~110 ms later, and a faint cloth/gear rustle. */
function step(surface: Surface, seed: number, weight = 1, pace = 1): Buf {
  const rng = new Rng(seed);
  const out = D.buf(0.65);
  const v = rng.range(0.9, 1.1);
  contact(surface, rng, out, 0.005, weight * rng.range(0.85, 1.1), v);
  contact(
    surface,
    rng,
    out,
    (0.1 + rng.range(-0.015, 0.02)) / pace,
    weight * 0.5 * rng.range(0.8, 1.1),
    v * 1.05,
  );
  D.mixInto(
    out,
    D.bp(
      D.mul(D.pink(0.35, rng), (t) => Math.sin((Math.PI * t) / 0.35) ** 2),
      rng.range(500, 1200),
      0.7,
    ),
    0,
    0.05 * weight,
  );
  return out;
}

function walk(surface: Surface, seed: number, steps = 8, interval = 0.56, weight = 1): Buf[] {
  const rng = new Rng(seed);
  const out = D.buf(steps * interval + 0.8);
  let t = 0.1;
  for (let i = 0; i < steps; i++) {
    const foot = i % 2;
    const s = step(surface, seed * 31 + i * 17, weight * (foot ? 0.88 : 1), 0.56 / interval);
    D.mixInto(out, s, t, foot ? 0.9 : 1);
    t += interval * rng.range(0.94, 1.07);
  }
  return D.normalize([D.fade(D.dcBlock(out), 0.002, 0.25)], 0.3);
}

const INFO: [Surface, string, string][] = [
  [
    'dust',
    'Dust and dry soil',
    'Ruined stages. A dull heel thud, a puff of dry earth and a spray of tiny grit grains.',
  ],
  ['grass', 'Grass and moss', 'Restored ground. A soft pressing thud with a swish of stems underfoot.'],
  [
    'rock',
    'Rock and gravel',
    'Shifting stones: many small crunches and the odd sharper click over a firm thud.',
  ],
  [
    'metal',
    'Habitat floor',
    'Boots on a hollow metal deck: a crisp contact and a short boomy ring of the panel beneath.',
  ],
  ['water', 'Shallow water', 'Wet slaps and scattered droplet bubbles for lake edges and flooded areas.'],
  ['snow', 'Packed snow', 'Frost Spine. A soft press, the squeak of snow packing and a crisp crust.'],
  ['ice', 'Ice', 'Sea, river and glacier ice. A hard dry contact with a short glassy ring.'],
];

/** How many single-step takes each surface has; the game picks one at random per footfall. */
export const STEP_TAKES = 4;
const single = (surface: Surface, seed: number, weight: number, pace: number, peak: number): Buf[] => [
  D.normalize([D.fade(D.dcBlock(step(surface, seed, weight, pace)), 0.001, 0.08)], peak)[0],
];

/** One footfall per sound: the game plays one per stride, so nothing keeps sounding once the player stops. */
const singleSteps: SoundDef[] = [
  ...INFO.flatMap(([s, title], k) =>
    Array.from({ length: STEP_TAKES }, (_, i) => ({
      id: `foot-${s}-${i}`,
      category: 'Footsteps' as Category,
      title: `Single step ${i + 1}: ${title}`,
      desc: 'One footfall, as played in game for each stride.',
      make: () => single(s, 5000 + k * 100 + i * 7, i % 2 ? 0.88 : 1, 1, 0.3),
    })),
  ),
  ...Array.from({ length: STEP_TAKES }, (_, i) => ({
    id: `foot-dust-run-${i}`,
    category: 'Footsteps' as Category,
    title: `Single running step ${i + 1}: Dust and dry soil`,
    desc: 'One footfall at a sprint, as played in game for each stride.',
    make: () => single('dust', 6000 + i * 7, 1.35 * (i % 2 ? 0.9 : 1), 0.56 / 0.34, 0.34),
  })),
];

export const footstepSounds: SoundDef[] = [
  ...singleSteps,
  ...INFO.map(([s, title, desc], k) => ({
    id: `step-${s}`,
    category: 'Footsteps' as Category,
    title: `Walking: ${title}`,
    desc: `${desc} Eight steps at a relaxed pace; each step is different in level, pitch and timing. Quiet on purpose.`,
    make: () => walk(s, 1000 + k * 100),
  })),
  {
    id: 'step-dust-run',
    category: 'Footsteps' as Category,
    title: 'Running: Dust and dry soil',
    desc: 'The same surface at a sprint: faster cadence, firmer heel strikes, shorter forefoot roll.',
    make: () => walk('dust', 2024, 10, 0.34, 1.35),
  },
  {
    id: 'land',
    category: 'Footsteps' as Category,
    title: 'Jump landing',
    desc: 'Both feet landing on dust: a heavy thud with a bigger puff of grit.',
    make: () => {
      const rng = new Rng(77);
      const out = D.buf(0.8);
      contact('dust', rng, out, 0.005, 1.6, 0.9);
      contact('dust', rng, out, 0.03, 1.2, 0.95);
      D.mixInto(
        out,
        D.chirp(55, 38, 0.25, (t) => Math.exp(-t / 0.08)),
        0,
        0.7,
      );
      return D.normalize([D.fade(D.dcBlock(out), 0.002, 0.2)], 0.4);
    },
  },
];
