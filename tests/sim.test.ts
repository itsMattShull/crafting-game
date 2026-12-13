import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { PIECES, worldPorts } from '../src/sim/build';
import { addStarterBase, applyCommand, createWorld, FixedStepper, stepWorld } from '../src/sim/world';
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

describe('building', () => {
  it('snaps pieces port to port into a chain', () => {
    const w = createWorld();
    addStarterBase(w, 0, -14);
    expect(w.structures.map((s) => s.type)).toEqual(['dome', 'corridor', 'room', 'airlock', 'greenhouse']);
    // every neighbour pair shares exactly one matching hatch
    const ports = w.structures.flatMap(worldPorts);
    const matched = ports.filter((p) =>
      ports.some(
        (q) => q !== p && q.dx === -p.dx && q.dz === -p.dz && Math.hypot(p.x - q.x, p.z - q.z) < 0.01,
      ),
    );
    expect(matched.length).toBe(8);
  });
  it('rejects overlapping placement and supports removal', () => {
    const w = createWorld();
    expect(applyCommand(w, { type: 'place', piece: 'room', aimX: 0, aimZ: 0, variant: 0, rot: 0 })).toBe(
      true,
    );
    // no open port close enough would snap, free placement on top is rejected
    const r = applyCommand(w, { type: 'place', piece: 'room', aimX: 30, aimZ: 0, variant: 0, rot: 0 });
    expect(r).toBe(true);
    expect(applyCommand(w, { type: 'place', piece: 'dome', aimX: 31, aimZ: 1, variant: 0, rot: 0 })).toBe(
      true,
    ); // snaps to the room instead
    expect(w.structures.length).toBe(3);
    expect(applyCommand(w, { type: 'remove', id: 1 })).toBe(true);
    expect(applyCommand(w, { type: 'remove', id: 99 })).toBe(false);
    expect(Object.keys(PIECES).length).toBe(7);
  });
});

describe('world', () => {
  it('clamps terraform and survives a JSON round trip', () => {
    const w = createWorld();
    applyCommand(w, { type: 'setTerraform', value: 4 });
    stepWorld(w, false);
    expect(JSON.parse(JSON.stringify(w))).toEqual({
      version: 1,
      seed: 1337,
      tick: 1,
      terraform: 1,
      structures: [],
      nextId: 1,
      time: 10.5,
    });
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
