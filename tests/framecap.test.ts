import { describe, expect, it } from 'vitest';
import { frameLimiter, type FpsCap } from '../src/render/framecap';
import { initialQuality } from '../src/render/quality';

/** Frames run in ten seconds on a screen refreshing at `hz`, with a little timestamp wobble. */
function fps(hz: number, cap: FpsCap) {
  const due = frameLimiter();
  let n = 0;
  for (let i = 0; i < hz * 10; i++) if (due(1000 + (i * 1000) / hz + (i % 3) * 0.3, cap)) n++;
  return n / 10;
}

describe('frame rate cap', () => {
  it('holds the cap on common screens', () => {
    for (const hz of [60, 100, 120, 144, 165, 240])
      for (const cap of [30, 60] as const) expect(Math.abs(fps(hz, cap) - cap)).toBeLessThan(0.5);
  });
  it('leaves a screen slower than the cap alone', () => {
    expect(fps(50, 60)).toBe(50);
    expect(fps(30, 60)).toBe(30);
  });
  it('runs every refresh when uncapped', () => {
    expect(fps(120, 0)).toBe(120);
  });
  it('does not burst to catch up after a stall', () => {
    const due = frameLimiter();
    due(0, 60);
    const after = [500, 508.3, 516.7, 525, 533.3].filter((t) => due(t, 60));
    expect(after.length).toBeLessThanOrEqual(4);
  });
});

describe('graphics quality for a new player', () => {
  it('starts on Medium', () => {
    expect(initialQuality(null)).toBe('medium');
  });
});
