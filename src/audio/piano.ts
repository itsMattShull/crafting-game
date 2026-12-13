import { SR, buf, type Buf } from './dsp';

/**
 * Sampled grand piano (Salamander Grand Piano by Alexander Holm, CC BY 3.0).
 * Samples are decoded elsewhere (tools/piano-loader.ts in Node) and registered with loadPianoSamples.
 */
interface Sample {
  midi: number;
  data: Float32Array; // mono at SR
}
let bank: Sample[] = [];

export function loadPianoSamples(samples: Sample[]) {
  bank = [...samples].sort((a, b) => a.midi - b.midi);
}
export const pianoLoaded = () => bank.length > 0;

/**
 * One piano note. `vel` 0..1: quieter notes are also darker. The note sustains for `seconds`
 * and then rings out gently (as if with the pedal), so adjacent notes blend.
 */
export function samplePiano(freq: number, seconds: number, vel = 0.6): Buf {
  if (!bank.length) throw new Error('piano samples not loaded');
  const midi = 69 + 12 * Math.log2(freq / 440);
  let best = bank[0];
  for (const s of bank) if (Math.abs(s.midi - midi) < Math.abs(best.midi - midi)) best = s;
  const ratio = Math.pow(2, (midi - best.midi) / 12);
  const total = Math.min(Math.round((seconds + 1.2) * SR), Math.floor(best.data.length / ratio) - 2);
  const out = buf(total / SR);
  const gain = Math.pow(vel, 1.2) * 1.1;
  // darker when soft: one-pole low-pass, cutoff 1.6 kHz .. 7 kHz
  const fc = 1600 + 5400 * vel;
  const a = 1 - Math.exp((-2 * Math.PI * fc) / SR);
  let y = 0;
  const holdEnd = seconds * SR;
  const relLen = 1.2 * SR;
  for (let i = 0; i < out.length; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const f = pos - i0;
    const d = best.data;
    const x = d[i0] * (1 - f) + d[i0 + 1] * f;
    y += a * (x - y);
    const rel = i > holdEnd ? Math.max(0, 1 - (i - holdEnd) / relLen) : 1;
    out[i] = y * gain * rel * rel;
  }
  return out;
}
