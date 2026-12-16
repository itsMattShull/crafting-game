// Renders sounds to WAV files.
//   npx tsx tools/render-audio.ts [outDir]              every sound as WAV
//   npx tsx tools/render-audio.ts outDir --only dig,pry  just those ids
//   npx tsx tools/render-audio.ts public/audio/music --music-mp3   only the music, encoded to MP3 (needs ffmpeg)
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { LIBRARY } from '../src/audio/library';
import { peak, toWav } from '../src/audio/dsp';
import { loadSalamander } from './piano-loader';

loadSalamander();
const out = process.argv[2] ?? 'dist-audio';
const musicMp3 = process.argv.includes('--music-mp3');
const onlyArg = process.argv.indexOf('--only');
const only = onlyArg >= 0 ? new Set(process.argv[onlyArg + 1].split(',')) : null;
mkdirSync(out, { recursive: true });
for (const s of LIBRARY.filter((d) => (!musicMp3 || d.category === 'Music') && (!only || only.has(d.id)))) {
  const t0 = Date.now();
  const chs = s.make();
  const p = Math.max(...chs.map(peak));
  const wav = `${out}/${s.id}.wav`;
  writeFileSync(wav, toWav(chs));
  if (musicMp3) {
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-i',
      wav,
      '-codec:a',
      'libmp3lame',
      '-b:a',
      '160k',
      `${out}/${s.id}.mp3`,
    ]);
    rmSync(wav);
  }
  console.log(
    `${s.id.padEnd(22)} ${(chs[0].length / 44100).toFixed(1).padStart(5)}s ch=${chs.length} peak=${p.toFixed(2)} ${Date.now() - t0}ms`,
  );
}
