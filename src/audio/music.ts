import * as D from './dsp';
import { samplePiano } from './piano';
import type { Buf } from './dsp';
import type { SoundDef } from './library';

/** "beat:note:length[:vel]" events, positions in beats from the start of the bar. */
type Ev = string;
function play(
  mix: Buf,
  bar: number,
  evs: Ev,
  beat: number,
  vel = 0.6,
  octave = 0,
  humanize = 0.015,
  rng = new D.Rng(bar + 1),
) {
  for (const e of evs.split(/\s+/).filter(Boolean)) {
    const [b, n, l, v] = e.split(':');
    const m = /^([A-G][#b]?)(-?\d)$/.exec(n)!;
    const f = D.note(m[1] + (parseInt(m[2]) + octave)) * 1;
    const len = parseFloat(l) * beat + 1.8;
    const at = bar * 4 * beat + parseFloat(b) * beat + rng.range(0, humanize);
    D.mixInto(mix, samplePiano(f, len, v ? parseFloat(v) : vel), at, 1);
  }
}
/** Rolled chord: notes struck a hair apart, like a pianist's left hand. */
function chord(mix: Buf, bar: number, notes: string[], beat: number, vel: number, len = 4, at = 0) {
  notes.forEach((n, i) => play(mix, bar, `${at + i * 0.12}:${n}:${len}:${vel}`, beat, vel));
}
/** Soft sustained pad under a chord: slow attack, heavily low-passed so it never sounds like a synth. */
function warm(mix: Buf, bar: number, notes: string[], beat: number, level = 0.1, bars = 1) {
  const len = 4 * beat * bars;
  for (const n of notes) {
    const f = D.note(n);
    const p = D.lp(D.lp(D.pad(f, len, 1.6, 2.2, 0.15, 0.0015), 900, 0.5), 1100, 0.5);
    D.mixInto(mix, p, bar * 4 * beat, level / notes.length ** 0.5);
  }
}
/** Very gentle flute-like sine voice doubling a melody (same event format as play). */
function flute(mix: Buf, bar: number, evs: Ev, beat: number, level = 0.1) {
  for (const e of evs.split(/\s+/).filter(Boolean)) {
    const [b, n, l] = e.split(':');
    const f = D.note(n);
    const len = parseFloat(l) * beat + 0.4;
    const at = bar * 4 * beat + parseFloat(b) * beat + 0.03;
    const t = D.tone(
      f,
      len,
      [1, 0.14, 0.03],
      (x) => Math.min(1, x / 0.35) * Math.exp(-Math.max(0, x - (len - 0.6)) / 0.25) * 0.9,
      0.0025,
      4.8,
    );
    D.mixInto(mix, D.lp(t, 2200, 0.5), at, level);
  }
}
function finish(mix: Buf, wet: number, level = 0.55): Buf[] {
  const soft = D.lp(mix, 3400, 0.6);
  const st = D.reverb(soft, wet, 0.86, 0.55, 4);
  return D.normalize([D.fade(D.dcBlock(st[0]), 0.4, 3), D.fade(D.dcBlock(st[1]), 0.4, 3)], level);
}

export const music: SoundDef[] = [
  {
    id: 'music-wonder',
    category: 'Music',
    title: 'Music: Wonder (exploration)',
    desc: 'Soft piano with a warm pad and a gentle flute-like voice, D major, slow and sparse, like a calm walk. About 50 s.',
    make: () => {
      const beat = 60 / 52;
      const mix = D.buf(11 * 4 * beat + 6);
      const lh: string[][] = [
        ['D2', 'A2', 'F#3', 'C#4'],
        ['B1', 'F#2', 'D3', 'A3'],
        ['G2', 'D3', 'B3', 'F#4'],
        ['A1', 'E2', 'A2', 'C#4'],
        ['D2', 'A2', 'F#3', 'C#4'],
        ['F#2', 'C#3', 'A3', 'E4'],
        ['G2', 'D3', 'B3', 'F#4'],
        ['A1', 'E2', 'C#3', 'G3'],
        ['D2', 'A2', 'D3', 'F#3'],
      ];
      lh.forEach((c, i) => chord(mix, i, c, beat, 0.32));
      const mel = [
        '0.5:F#5:1.5 2.5:A5:1.5',
        '0:B5:1.5 2:A5:1 3:F#5:1',
        '0.5:D5:1.5 2.5:E5:1.5',
        '0:C#5:1.5 2:E5:1 3:A4:1',
        '0.5:F#5:1 2:A5:1 3:B5:1',
        '0:C#6:2.5 3:B5:1',
        '0.5:A5:1.5 2.5:F#5:0.5 3:D5:1',
        '0:E5:2 2.5:G#5:1.5',
        '0.5:F#5:1.5 2.5:D5:3',
      ];
      mel.forEach((m, i) => play(mix, i, m, beat, 0.5));
      lh.forEach((c, i) => warm(mix, i, c.slice(1), beat, 0.12));
      mel.forEach((m, i) => flute(mix, i, m, beat, 0.07));
      play(mix, 4, '3.5:D6:1:0.22', beat);
      play(mix, 8, '3:A6:1:0.2', beat);
      return finish(mix, 0.38);
    },
  },
  {
    id: 'music-hope',
    category: 'Music',
    title: 'Music: Hope (rebuilding)',
    desc: 'Gentle piano arpeggios with a soft pad and flute-like tune in C major, a little warmer and more flowing. About 52 s.',
    make: () => {
      const beat = 60 / 64;
      const bars = 12;
      const mix = D.buf(bars * 4 * beat + 6);
      const prog: string[][] = [
        ['C2', 'G2', 'E3'],
        ['B1', 'F#2', 'D3'],
        ['A1', 'E2', 'C3'],
        ['E2', 'B2', 'G3'],
        ['F1', 'C2', 'A2'],
        ['E2', 'B2', 'G3'],
        ['D2', 'A2', 'F3'],
        ['G1', 'D2', 'B2'],
        ['C2', 'G2', 'E3'],
        ['A1', 'E2', 'C3'],
        ['F1', 'C2', 'A2'],
        ['G1', 'D2', 'B2'],
      ];
      prog.forEach((c, i) => {
        // gentle broken chord in eighths: root, fifth, third, fifth...
        const [r, f, t] = c;
        const up = (n: string) => n.replace(/(\d)$/, (d) => String(Number(d) + 1));
        const pat = [r, f, up(t), f, up(r), f, up(t), f];
        pat.forEach((n, k) => play(mix, i, `${k * 0.5}:${n}:1.2:${k === 0 ? 0.42 : 0.26}`, beat, 0.3));
      });
      const mel = [
        '0:E5:1.5 1.5:G5:0.5 2:A5:1 3:G5:1',
        '0:D5:1.5 1.5:G5:0.5 2:B5:2',
        '0:E5:1 1:A5:1.5 2.5:C6:0.5 3:B5:1',
        '0:G5:2 2:B5:1 3:G5:1',
        '0:A5:1.5 1.5:G5:0.5 2:F5:2',
        '0:G5:1 1:E5:1 2:G5:2',
        '0:F5:1 1:A5:1 2:D5:2',
        '0:D5:1.5 1.5:G5:0.5 2:B5:2',
        '0:C6:2 2:G5:1 3:E5:1',
        '0:E5:1 1:A5:1.5 2.5:C6:0.5 3:A5:1',
        '0:A5:1 1:C6:1 2:A5:1 3:F5:1',
        '0:G5:2 2:D5:1 3:B4:1',
      ];
      mel.forEach((m, i) => play(mix, i, m, beat, 0.52));
      prog.forEach((c, i) => warm(mix, i, c, beat, 0.12));
      mel.forEach((m, i) => flute(mix, i, m, beat, 0.07));
      play(mix, 11, '3.5:C5:4:0.3', beat);
      return finish(mix, 0.34);
    },
  },
  {
    id: 'music-heroic',
    category: 'Music',
    title: 'Music: Courage (triumph, soft)',
    desc: 'Warm piano with octave bass, a soft pad and a gentle flute-like line, uplifting but gentle. Replaces the brass version. About 45 s.',
    make: () => {
      const beat = 60 / 68;
      const bars = 10;
      const mix = D.buf(bars * 4 * beat + 7);
      const prog: [string, string[], string[]][] = [
        ['G', ['G1', 'G2'], ['B3', 'D4', 'G4']],
        ['D', ['D2', 'D3'], ['A3', 'D4', 'F#4']],
        ['Em', ['E2', 'E3'], ['G3', 'B3', 'E4']],
        ['C', ['C2', 'C3'], ['G3', 'C4', 'E4']],
        ['G', ['G1', 'G2'], ['B3', 'D4', 'G4']],
        ['D', ['D2', 'D3'], ['A3', 'D4', 'F#4']],
        ['C', ['C2', 'C3'], ['G3', 'C4', 'E4']],
        ['Am', ['A1', 'A2'], ['C4', 'E4', 'A4']],
        ['D', ['D2', 'D3'], ['A3', 'D4', 'F#4']],
        ['G', ['G1', 'G2'], ['B3', 'D4', 'G4']],
      ];
      prog.forEach(([, bass, up], i) => {
        const strum = (n: string, at: number, v: number, len: number) =>
          play(mix, i, `${at}:${n}:${len}:${v}`, beat, v);
        bass.forEach((n) => strum(n, 0, 0.5, 4));
        up.forEach((n, k) => {
          strum(n, 1 + k * 0.1, 0.3, 1);
          strum(n, 2.5 + k * 0.1, 0.28, 1);
        });
      });
      const mel = [
        '0:D5:1 1:G5:1 2:B5:2',
        '0:A5:1.5 1.5:F#5:0.5 2:D5:2',
        '0:G5:1 1:B5:1 2:E6:2',
        '0:D6:1.5 1.5:C6:0.5 2:G5:2',
        '0:D5:1 1:G5:1 2:B5:1 3:D6:1',
        '0:E6:1.5 1.5:D6:0.5 2:A5:2',
        '0:E6:1 1:C6:1 2:G5:2',
        '0:A5:1 1:C6:1 2:E6:2',
        '0:F#6:1.5 1.5:E6:0.5 2:D6:2',
        '0:B5:1 1:D6:1 2:G6:4',
      ];
      mel.forEach((m, i) => play(mix, i, m, beat, 0.6));
      prog.forEach(([, bass, up], i) => warm(mix, i, [...bass, ...up], beat, 0.14));
      mel.forEach((m, i) => flute(mix, i, m, beat, 0.08));
      return finish(mix, 0.4, 0.58);
    },
  },
];
