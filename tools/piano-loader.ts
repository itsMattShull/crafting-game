// Node-only: decodes the Salamander piano mp3 samples with ffmpeg and registers them.
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { loadPianoSamples } from '../src/audio/piano';
import { SR } from '../src/audio/dsp';

const NAMES: Record<string, number> = { C: 0, Ds: 3, Fs: 6, A: 9 };
export function loadSalamander(dir = 'assets/samples/salamander') {
  const samples = readdirSync(dir)
    .filter((f) => f.endsWith('.mp3'))
    .map((f) => {
      const m = /^(C|Ds|Fs|A)(\d)\.mp3$/.exec(f)!;
      const midi = NAMES[m[1]] + (parseInt(m[2]) + 1) * 12;
      const raw = execFileSync(
        'ffmpeg',
        ['-v', 'error', '-i', `${dir}/${f}`, '-f', 'f32le', '-ac', '1', '-ar', String(SR), '-'],
        {
          maxBuffer: 1 << 28,
        },
      );
      const data = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
      return { midi, data };
    });
  loadPianoSamples(samples);
}
