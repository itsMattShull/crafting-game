import { describe, expect, it } from 'vitest';
import { wheelStepper } from '../src/ui/wheel';

const down = { deltaX: 0, deltaY: 100 };
const up = { deltaX: 0, deltaY: -100 };

describe('wheel tool steps', () => {
  it('steps once for each notch, either way', () => {
    const step = wheelStepper();
    expect([step(down, 0, true), step(down, 400, true), step(up, 800, true)]).toEqual([1, 1, -1]);
  });

  it('ignores sideways and empty events', () => {
    const step = wheelStepper();
    expect(step({ deltaX: 100, deltaY: 0 }, 0, true)).toBe(0);
    expect(step({ deltaX: 0, deltaY: 0 }, 400, true)).toBe(0);
    expect(step({ deltaX: 100, deltaY: 3 }, 800, true)).toBe(0);
  });

  it('does not flicker on a wheel that bounces back and forth', () => {
    const step = wheelStepper();
    const got = Array.from({ length: 40 }, (_, i) => step(i % 2 ? down : up, i * 20, true));
    expect(got.filter((s) => s !== 0)).toEqual([-1]);
  });

  it('takes one notch sent as several small events as one step', () => {
    const step = wheelStepper();
    const got = [0, 16, 32, 48].map((t) => step({ deltaX: 0, deltaY: 25 }, t, true));
    expect(got).toEqual([1, 0, 0, 0]);
  });

  it('drops the rest of a scroll that began in a menu, until the wheel stops', () => {
    const step = wheelStepper();
    expect(step(down, 0, false)).toBe(0);
    // the menu closes and the wheel is still spinning
    for (let t = 50; t <= 1000; t += 50) expect(step(down, t, true)).toBe(0);
    expect(step(down, 1300, true)).toBe(1);
  });
});
