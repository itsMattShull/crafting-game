import { describe, expect, it } from 'vitest';
import { zoneProgress } from '../src/save/store';
import { applyCommand, createWorld } from '../src/sim/world';
import { ZONE_IDS } from '../src/sim/zone';
import { GLOBE_ZONES, zoneDirection } from '../src/ui/globe-zones';

describe('zone progress on the menu planet', () => {
  it('gives every built zone a part of the planet', () => {
    const ids = GLOBE_ZONES.map((z) => z.id);
    for (const id of ZONE_IDS) expect(ids).toContain(id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps the zones well apart', () => {
    for (const a of GLOBE_ZONES)
      for (const b of GLOBE_ZONES) {
        if (a === b) continue;
        const [p, q] = [zoneDirection(a), zoneDirection(b)];
        const angle = Math.acos(p[0] * q[0] + p[1] * q[1] + p[2] * q[2]);
        expect(angle).toBeGreaterThan(0.8);
      }
  });

  it('reads each zone from the save, leaving out the ones never visited', () => {
    const w = createWorld(1337);
    w.terraform = 0.4;
    expect(zoneProgress(w)).toEqual({ basin: 0.4 });
    applyCommand(w, { type: 'travel', zone: 'frost' });
    w.terraform = 0.1;
    expect(zoneProgress(w)).toEqual({ basin: 0.4, frost: 0.1 });
    applyCommand(w, { type: 'travel', zone: 'basin' });
    expect(zoneProgress(w)).toEqual({ basin: 0.4, frost: 0.1 });
  });
});
