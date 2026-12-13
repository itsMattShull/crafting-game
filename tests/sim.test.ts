import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { applyCommand, createWorld, FixedStepper, stepWorld } from '../src/sim/world';
import { buildChunkMesh, heightAt } from '../src/sim/terrain';

describe('terrain', () => {
  it('is deterministic per seed', () => {
    expect(heightAt(12.5, -40.2, 1)).toBe(heightAt(12.5, -40.2, 1));
    expect(heightAt(12.5, -40.2, 1)).not.toBe(heightAt(12.5, -40.2, 2));
  });
  it('chunk edges line up', () => {
    const a = buildChunkMesh(0, 0, 5);
    const b = buildChunkMesh(1, 0, 5);
    const n = 65;
    for (let j = 0; j < n; j++) {
      expect(a.positions[(j * n + 64) * 3 + 1]).toBeCloseTo(b.positions[j * n * 3 + 1], 4);
    }
  });
});

describe('world', () => {
  it('clamps terraform and survives a JSON round trip', () => {
    const w = createWorld();
    applyCommand(w, { type: 'setTerraform', value: 4 });
    stepWorld(w);
    expect(JSON.parse(JSON.stringify(w))).toEqual({ version: 1, seed: 1337, tick: 1, terraform: 1 });
  });
  it('fixed stepper steps at a constant dt', () => {
    const s = new FixedStepper(1 / 60);
    let steps = 0;
    s.advance(0.0834, () => steps++);
    expect(steps).toBe(5);
  });
  it('src/sim never imports rendering code', () => {
    for (const f of readdirSync('src/sim')) {
      expect(readFileSync(`src/sim/${f}`, 'utf8')).not.toMatch(/from 'three|\/render\/|\/physics\//);
    }
  });
});
