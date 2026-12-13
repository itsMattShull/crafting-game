/**
 * Tiny offline DSP toolkit. Everything renders to Float32Array at SR so the same code produces
 * WAV files in Node and AudioBuffers in the browser. No assets: all game audio is synthesized.
 */
export const SR = 44100;
export type Buf = Float32Array;
const TAU = Math.PI * 2;

export class Rng {
  private a: number;
  constructor(seed: number) {
    this.a = seed >>> 0;
  }
  next(): number {
    this.a = (this.a + 0x6d2b79f5) >>> 0;
    let t = this.a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) {
    return a + (b - a) * this.next();
  }
  pick<T>(arr: T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }
}

export const buf = (seconds: number): Buf => new Float32Array(Math.max(1, Math.round(seconds * SR)));
export const dur = (b: Buf) => b.length / SR;
export const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
const NOTES: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
};
/** note('F#4') -> Hz */
export function note(name: string): number {
  const m = /^([A-G][#b]?)(-?\d)$/.exec(name)!;
  return midi(NOTES[m[1]] + (parseInt(m[2]) + 1) * 12);
}

// ---- noise -----------------------------------------------------------------------------------
export function white(seconds: number, rng: Rng): Buf {
  const b = buf(seconds);
  for (let i = 0; i < b.length; i++) b[i] = rng.next() * 2 - 1;
  return b;
}
export function pink(seconds: number, rng: Rng): Buf {
  const b = buf(seconds);
  let b0 = 0,
    b1 = 0,
    b2 = 0,
    b3 = 0,
    b4 = 0,
    b5 = 0,
    b6 = 0;
  for (let i = 0; i < b.length; i++) {
    const w = rng.next() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    b[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
    b6 = w * 0.115926;
  }
  return b;
}
export function brown(seconds: number, rng: Rng): Buf {
  const b = buf(seconds);
  let last = 0;
  for (let i = 0; i < b.length; i++) {
    last = (last + 0.02 * (rng.next() * 2 - 1)) / 1.02;
    b[i] = last * 3.5;
  }
  return b;
}

// ---- filters ---------------------------------------------------------------------------------
export type FilterType = 'lp' | 'hp' | 'bp' | 'notch' | 'peak';
/** Cutoff may be a number or a function of time in seconds (recomputed every 16 samples). */
export function biquad(
  x: Buf,
  type: FilterType,
  fc: number | ((t: number) => number),
  q = 0.7,
  gainDb = 0,
): Buf {
  const y = new Float32Array(x.length);
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  let b0 = 0,
    b1 = 0,
    b2 = 0,
    a1 = 0,
    a2 = 0;
  const A = Math.pow(10, gainDb / 40);
  for (let i = 0; i < x.length; i++) {
    if ((i & 15) === 0) {
      const f = Math.min(SR * 0.45, Math.max(10, typeof fc === 'number' ? fc : fc(i / SR)));
      const w = (TAU * f) / SR;
      const cs = Math.cos(w);
      const al = Math.sin(w) / (2 * q);
      let a0 = 1 + al;
      switch (type) {
        case 'lp':
          b0 = (1 - cs) / 2;
          b1 = 1 - cs;
          b2 = b0;
          break;
        case 'hp':
          b0 = (1 + cs) / 2;
          b1 = -(1 + cs);
          b2 = b0;
          break;
        case 'bp':
          b0 = al;
          b1 = 0;
          b2 = -al;
          break;
        case 'notch':
          b0 = 1;
          b1 = -2 * cs;
          b2 = 1;
          break;
        case 'peak':
          b0 = 1 + al * A;
          b1 = -2 * cs;
          b2 = 1 - al * A;
          a0 = 1 + al / A;
          break;
      }
      const a1n = type === 'peak' ? -2 * cs : -2 * cs;
      const a2n = type === 'peak' ? 1 - al / A : 1 - al;
      b0 /= a0;
      b1 /= a0;
      b2 /= a0;
      a1 = a1n / a0;
      a2 = a2n / a0;
    }
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}
export const lp = (x: Buf, f: number | ((t: number) => number), q = 0.7) => biquad(x, 'lp', f, q);
export const hp = (x: Buf, f: number | ((t: number) => number), q = 0.7) => biquad(x, 'hp', f, q);
export const bp = (x: Buf, f: number | ((t: number) => number), q = 1) => biquad(x, 'bp', f, q);

// ---- envelopes, mixing, shaping ---------------------------------------------------------------
export const expDecay = (t: number, tau: number) => Math.exp(-t / tau);
export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Attack/release (linear attack, exponential-ish release) envelope value at time t for a note of length d. */
export function adsr(t: number, d: number, a: number, r: number): number {
  if (t < 0) return 0;
  const att = a > 0 ? Math.min(1, t / a) : 1;
  const rel = t > d ? Math.max(0, 1 - (t - d) / r) : 1;
  return att * rel * rel;
}
/** Add src into dst at `at` seconds, scaled by gain. Grows nothing; clips at dst end. */
export function mixInto(dst: Buf, src: Buf, at: number, gain = 1) {
  const o = Math.round(at * SR);
  for (let i = 0; i < src.length; i++) {
    const j = o + i;
    if (j >= 0 && j < dst.length) dst[j] += src[i] * gain;
  }
}
export function scale(x: Buf, g: number): Buf {
  for (let i = 0; i < x.length; i++) x[i] *= g;
  return x;
}
export function mul(x: Buf, fn: (t: number, i: number) => number): Buf {
  for (let i = 0; i < x.length; i++) x[i] *= fn(i / SR, i);
  return x;
}
export function gen(seconds: number, fn: (t: number, i: number) => number): Buf {
  const b = buf(seconds);
  for (let i = 0; i < b.length; i++) b[i] = fn(i / SR, i);
  return b;
}
export const softclip = (x: Buf, drive = 1): Buf => {
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * drive);
  return x;
};
export function fade(x: Buf, inSec: number, outSec: number): Buf {
  const a = Math.round(inSec * SR);
  const b = Math.round(outSec * SR);
  for (let i = 0; i < a && i < x.length; i++) x[i] *= i / a;
  for (let i = 0; i < b && i < x.length; i++) x[x.length - 1 - i] *= i / b;
  return x;
}
export function peak(x: Buf): number {
  let p = 0;
  for (let i = 0; i < x.length; i++) p = Math.max(p, Math.abs(x[i]));
  return p;
}
export function normalize(chs: Buf[], target = 0.7): Buf[] {
  const p = Math.max(...chs.map(peak), 1e-9);
  const g = target / p;
  chs.forEach((c) => scale(c, g));
  return chs;
}
/** Remove DC and subsonic rumble. */
export const dcBlock = (x: Buf) => hp(x, 20, 0.7);

/** Make a seamless loop: crossfade the last `xf` seconds into the first `xf` seconds, then trim. */
export function makeLoop(x: Buf, xf = 1.5): Buf {
  const n = Math.round(xf * SR);
  const len = x.length - n;
  const out = new Float32Array(len);
  out.set(x.subarray(0, len));
  for (let i = 0; i < n; i++) {
    const t = i / n;
    // equal-power crossfade of the tail (fading out) over the head (fading in)
    out[i] = x[i] * Math.sin((t * Math.PI) / 2) + x[len + i] * Math.cos((t * Math.PI) / 2);
  }
  // remove any remaining step at the wrap point by bending the last few ms toward the first sample
  const m = Math.min(Math.round(0.015 * SR), len >> 1);
  const d = out[0] - out[len - 1];
  for (let i = 0; i < m; i++) out[len - m + i] += (d * (i + 1)) / m;
  return out;
}

// ---- reverb / delay ---------------------------------------------------------------------------
/** Schroeder-style stereo reverb. wet 0..1, decay ~0.7 (short room) to 0.93 (cathedral). */
export function reverb(x: Buf, wet = 0.3, decay = 0.84, damp = 0.35, tailSec = 3): [Buf, Buf] {
  const len = x.length + Math.round(tailSec * SR);
  const outs: Buf[] = [new Float32Array(len), new Float32Array(len)];
  const combD = [1557, 1617, 1491, 1422, 1277, 1356];
  const apD = [556, 441, 341];
  for (let ch = 0; ch < 2; ch++) {
    const spread = ch * 23;
    const combs = combD.map((d) => ({ b: new Float32Array(d + spread), i: 0, s: 0 }));
    const aps = apD.map((d) => ({ b: new Float32Array(d + spread), i: 0 }));
    const out = outs[ch];
    for (let n = 0; n < len; n++) {
      const inp = n < x.length ? x[n] * 0.15 : 0;
      let acc = 0;
      for (const c of combs) {
        const y = c.b[c.i];
        c.s = y * (1 - damp) + c.s * damp;
        c.b[c.i] = inp + c.s * decay;
        c.i = (c.i + 1) % c.b.length;
        acc += y;
      }
      for (const a of aps) {
        const y = a.b[a.i];
        const v = acc + y * 0.5;
        a.b[a.i] = v;
        acc = y - v * 0.5;
        a.i = (a.i + 1) % a.b.length;
      }
      out[n] = acc;
    }
  }
  for (let ch = 0; ch < 2; ch++) {
    const o = outs[ch];
    for (let n = 0; n < len; n++) o[n] = o[n] * wet + (n < x.length ? x[n] * (1 - wet) : 0);
  }
  return outs as [Buf, Buf];
}
export function echo(x: Buf, delaySec: number, feedback: number, mix: number, tailSec = 1): Buf {
  const d = Math.round(delaySec * SR);
  const out = new Float32Array(x.length + Math.round(tailSec * SR));
  out.set(x);
  for (let i = d; i < out.length; i++) out[i] += out[i - d] * feedback;
  for (let i = 0; i < out.length; i++) out[i] = (i < x.length ? x[i] : 0) * (1 - mix) + out[i] * mix;
  return out;
}
export const mono = (c: [Buf, Buf]): Buf => {
  const o = new Float32Array(c[0].length);
  for (let i = 0; i < o.length; i++) o[i] = (c[0][i] + c[1][i]) / 2;
  return o;
};

// ---- voices (reused by many sounds) -------------------------------------------------------------
/** Additive tone with optional vibrato; amplitude shape given by env(t). */
export function tone(
  freq: number,
  seconds: number,
  harmonics: number[],
  env: (t: number) => number,
  vib = 0,
  vibHz = 5.5,
): Buf {
  const b = buf(seconds);
  let ph = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    const f = freq * (1 + vib * Math.sin(TAU * vibHz * t));
    ph += (TAU * f) / SR;
    let s = 0;
    for (let h = 0; h < harmonics.length; h++) s += harmonics[h] * Math.sin(ph * (h + 1));
    b[i] = s * env(t);
  }
  return b;
}
/** Inharmonic struck-metal/bell/glass voice. */
export function bell(
  freq: number,
  seconds: number,
  amp = 1,
  ratios = [1, 2.76, 5.4, 8.93],
  decays = [1, 0.6, 0.35, 0.2],
): Buf {
  const b = buf(seconds);
  for (let k = 0; k < ratios.length; k++) {
    const f = freq * ratios[k];
    if (f > SR * 0.45) continue;
    const tau = (seconds / 3) * decays[k];
    const a = (amp / (k + 1)) * 0.8;
    for (let i = 0; i < b.length; i++) {
      const t = i / SR;
      b[i] += a * Math.sin(TAU * f * t) * Math.exp(-t / tau) * Math.min(1, t / 0.002);
    }
  }
  return b;
}
/** Piano-ish plucked string: harmonics decay faster the higher they are. */
export function pluck(freq: number, seconds: number, amp = 1, bright = 1): Buf {
  const b = buf(seconds);
  const H = Math.min(14, Math.floor((SR * 0.45) / freq));
  for (let h = 1; h <= H; h++) {
    const f = freq * h * (1 + 0.0004 * h * h);
    const a = (amp / Math.pow(h, 1.1)) * (h === 1 ? 1 : bright);
    const tau = seconds / 2.2 / (1 + h * 0.55);
    for (let i = 0; i < b.length; i++) {
      const t = i / SR;
      b[i] += a * Math.sin(TAU * f * t) * Math.exp(-t / tau);
    }
  }
  for (let i = 0; i < Math.min(b.length, 200); i++) b[i] *= i / 200;
  return b;
}
/** Warm pad / string section: detuned additive voices with slow attack. */
export function pad(
  freq: number,
  seconds: number,
  attack = 1.6,
  release = 2,
  brightness = 0.6,
  vib = 0.002,
): Buf {
  const b = buf(seconds + release);
  const detunes = [-0.0045, 0, 0.0045];
  for (const d of detunes) {
    let ph = (d + 1) * 1.7;
    for (let i = 0; i < b.length; i++) {
      const t = i / SR;
      const env = adsr(t, seconds, attack, release);
      ph += (TAU * freq * (1 + d + vib * Math.sin(TAU * 4.7 * t + d * 900))) / SR;
      let s = 0;
      const H = Math.min(9, Math.floor((SR * 0.45) / freq));
      for (let h = 1; h <= H; h++) s += Math.sin(ph * h) / Math.pow(h, 1.2 - brightness * 0.6);
      b[i] += (s * env) / 3;
    }
  }
  return b;
}
/** Brass-like swell: brightness grows with the attack. */
export function brass(freq: number, seconds: number, attack = 0.12, release = 0.35, amp = 1): Buf {
  const b = buf(seconds + release);
  const H = Math.min(14, Math.floor((SR * 0.45) / freq));
  let ph = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    const env = adsr(t, seconds, attack, release);
    const open = smooth(0, attack * 2.5 + 0.05, t) * 0.8 + 0.2;
    ph += (TAU * freq * (1 + 0.004 * Math.sin(TAU * 5.2 * t) * smooth(0.2, 0.6, t))) / SR;
    let s = 0;
    for (let h = 1; h <= H; h++) s += (Math.sin(ph * h) * Math.pow(open, h * 0.6)) / Math.pow(h, 0.85);
    b[i] = s * env * amp * 0.5;
  }
  return b;
}
export function timpani(freq: number, seconds = 1.2, amp = 1): Buf {
  const b = buf(seconds);
  let ph = 0;
  const rng = new Rng(7);
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    const f = freq * (1 + 0.35 * Math.exp(-t / 0.03));
    ph += (TAU * f) / SR;
    b[i] =
      (Math.sin(ph) * Math.exp(-t / 0.45) +
        0.4 * Math.sin(ph * 1.5) * Math.exp(-t / 0.2) +
        (rng.next() * 2 - 1) * Math.exp(-t / 0.012) * 0.5) *
      amp;
  }
  return lp(b, 900, 0.7);
}
/** Frequency-gliding sine chirp (birds, zips, pops). */
export function chirp(
  f0: number,
  f1: number,
  seconds: number,
  env: (t: number) => number,
  fm = 0,
  fmHz = 40,
): Buf {
  const b = buf(seconds);
  let ph = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    const k = t / seconds;
    const f = f0 * Math.pow(f1 / f0, k) * (1 + fm * Math.sin(TAU * fmHz * t));
    ph += (TAU * f) / SR;
    b[i] = Math.sin(ph) * env(t);
  }
  return b;
}
/** Karplus-Strong pluck (wire/rope twang). */
export function ks(freq: number, seconds: number, damp = 0.5, rng = new Rng(3)): Buf {
  const b = buf(seconds);
  const n = Math.max(2, Math.round(SR / freq));
  const line = new Float32Array(n);
  for (let i = 0; i < n; i++) line[i] = rng.next() * 2 - 1;
  let p = 0;
  for (let i = 0; i < b.length; i++) {
    const a = line[p];
    const nxt = line[(p + 1) % n];
    line[p] = (a + nxt) * 0.5 * (0.996 - damp * 0.004);
    b[i] = a;
    p = (p + 1) % n;
  }
  return b;
}

// ---- WAV export ---------------------------------------------------------------------------------
export function toWav(chs: Buf[], sr = SR): Uint8Array {
  const n = chs[0].length;
  const ch = chs.length;
  const out = new Uint8Array(44 + n * ch * 2);
  const v = new DataView(out.buffer);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF');
  v.setUint32(4, 36 + n * ch * 2, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, ch, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * ch * 2, true);
  v.setUint16(32, ch * 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, n * ch * 2, true);
  let o = 44;
  for (let i = 0; i < n; i++)
    for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, chs[c][i]));
      v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      o += 2;
    }
  return out;
}
