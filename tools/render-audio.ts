// Renders every sound in the library to WAV files: npx tsx tools/render-audio.ts [outDir]
import { mkdirSync, writeFileSync } from 'node:fs';
import { LIBRARY } from '../src/audio/library';
import { peak, toWav } from '../src/audio/dsp';

const out = process.argv[2] ?? 'dist-audio';
mkdirSync(out, { recursive: true });
for (const s of LIBRARY) {
  const t0 = Date.now();
  const chs = s.make();
  const p = Math.max(...chs.map(peak));
  writeFileSync(`${out}/${s.id}.wav`, toWav(chs));
  console.log(
    `${s.id.padEnd(22)} ${(chs[0].length / 44100).toFixed(1).padStart(5)}s ch=${chs.length} peak=${p.toFixed(2)} ${Date.now() - t0}ms`,
  );
}
