import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import {
  CROP_STAGE_SECONDS,
  MACHINE_DATA,
  MACHINE_FAMILIES,
  cropStage,
  machineBox,
  nearMachine,
} from '../src/sim/machines';
import { CROP_MODELS } from '../src/sim/machine-data.gen';
import { SIM_DT, addStarterBase, applyCommand, createWorld, stepWorld } from '../src/sim/world';

const place = (w: ReturnType<typeof createWorld>, machine: string, x: number, z: number, rot = 0) =>
  applyCommand(w, { type: 'placeMachine', machine, aimX: x, aimZ: z, rot });

describe('machine data', () => {
  it('ships every model it lists', () => {
    for (const d of Object.values(MACHINE_DATA))
      if (!d.procedural) expect(existsSync(`public/models/machines/${d.glb}.glb`)).toBe(true);
    for (const c of Object.values(CROP_MODELS))
      for (const g of [...c.stages, c.food]) expect(existsSync(`public/models/machines/${g}.glb`)).toBe(true);
  });
  it('has four outdoor levels of grass and flower machines, and a Drowned City fifth, with nozzle points', () => {
    for (const fam of ['grass', 'flower']) {
      const types = MACHINE_FAMILIES.find((f) => f.family === fam)!.types;
      expect(types).toHaveLength(5);
      expect(MACHINE_DATA[types[4]].zoneOnly).toBe('drowned');
      for (const t of types) {
        expect(MACHINE_DATA[t].clips).toContain('anim_head');
        expect(MACHINE_DATA[t].emitters.length).toBeGreaterThan(0);
      }
    }
  });
  it('keeps Storage, Battery and Solar Cell Array static', () => {
    for (const [id, d] of Object.entries(MACHINE_DATA))
      if (['storage', 'battery', 'solar_cell_array'].includes(d.family))
        expect(MACHINE_DATA[id].clips).toEqual([]);
  });
  it('animates the other machines that exported a clip', () => {
    expect(MACHINE_DATA.wind_turbine.clips).toContain('anim_rotor');
    expect(MACHINE_DATA.grow_cell.clips).toContain('anim_plants');
  });
});

describe('machine placement', () => {
  it('places on level ground and derives a rotated footprint', () => {
    const w = createWorld(7);
    w.free = true;
    expect(place(w, 'assembler', 2, 2)).toBe(true);
    const m = w.machines[0];
    const b0 = machineBox(m);
    expect(b0.hx * 2).toBeCloseTo(MACHINE_DATA.assembler.w, 2);
    expect(b0.cx).toBeCloseTo(2, 2); // the footprint centre follows the aim point
    expect(place(w, 'assembler', 20, 2, 1)).toBe(true);
    const b1 = machineBox(w.machines[1]);
    expect(b1.hx * 2).toBeCloseTo(MACHINE_DATA.assembler.d, 2); // a quarter turn swaps the footprint
    expect(b1.hz * 2).toBeCloseTo(MACHINE_DATA.assembler.w, 2);
  });
  it('rejects overlaps with machines and with buildings', () => {
    const w = createWorld(7);
    w.free = true;
    expect(place(w, 'workbench', 3, 3)).toBe(true);
    expect(place(w, 'workbench', 3.5, 3)).toBe(false);
    expect(place(w, 'workbench', 6, 3)).toBe(true);
    addStarterBase(w, 0, -14);
    const hub = w.structures[0];
    expect(place(w, 'battery', hub.x, hub.z)).toBe(false);
  });
  it('keeps props out from under machines', () => {
    const w = createWorld(7);
    w.free = true;
    place(w, 'solar_cell_array', 0, 0);
    expect(nearMachine(w.machines, 0, 0, 1)).toBe(true);
    expect(nearMachine(w.machines, 30, 30, 1)).toBe(false);
  });
  it('removes and levels machines', () => {
    const w = createWorld(7);
    w.free = true;
    place(w, 'grass_1', 0, 0);
    const id = w.machines[0].id;
    expect(applyCommand(w, { type: 'levelMachine', id, delta: 1 })).toBe(true);
    expect(w.machines[0].type).toBe('grass_2');
    for (let i = 0; i < 5; i++) applyCommand(w, { type: 'levelMachine', id, delta: 1 });
    expect(w.machines[0].type).toBe('grass_4');
    expect(applyCommand(w, { type: 'levelMachine', id, delta: 1 })).toBe(false);
    expect(applyCommand(w, { type: 'removeMachine', id })).toBe(true);
    expect(w.machines).toHaveLength(0);
  });
});

describe('grow cell', () => {
  it('walks a crop through its three stages and harvests it when ripe', () => {
    const w = createWorld(7);
    w.free = true;
    place(w, 'grow_cell', 0, 0);
    place(w, 'battery', 10, 0);
    place(w, 'solar_panel', -10, 0); // the Grow Cell needs energy
    const [cell, other] = w.machines;
    expect(applyCommand(w, { type: 'plantCrop', id: other.id, crop: 'berry' })).toBe(false); // only a Grow Cell
    expect(applyCommand(w, { type: 'plantCrop', id: cell.id, crop: 'berry' })).toBe(true);
    expect(applyCommand(w, { type: 'plantCrop', id: cell.id, crop: 'gourd' })).toBe(false); // bed is taken
    expect(applyCommand(w, { type: 'harvest', id: cell.id })).toBe(false); // not ripe yet
    expect(cropStage(cell.crop!.growth)).toEqual({ stage: 1, ripe: false });
    const run = (s: number) => {
      for (let i = 0; i < s / SIM_DT; i++) stepWorld(w, false);
    };
    run(CROP_STAGE_SECONDS + 1);
    expect(cropStage(cell.crop!.growth).stage).toBe(2);
    run(CROP_STAGE_SECONDS);
    expect(cropStage(cell.crop!.growth)).toEqual({ stage: 3, ripe: false });
    run(CROP_STAGE_SECONDS);
    expect(cropStage(cell.crop!.growth).ripe).toBe(true);
    expect(applyCommand(w, { type: 'harvest', id: cell.id })).toBe(true);
    expect(w.inventory.berry).toBe(1);
    expect(cell.crop).toBeUndefined(); // the bed empties: replant with a new seed
  });
  it('does not grow without energy', () => {
    const w = createWorld(7);
    w.free = true;
    place(w, 'grow_cell', 0, 0);
    const cell = w.machines[0];
    applyCommand(w, { type: 'plantCrop', id: cell.id, crop: 'potato' });
    for (let i = 0; i < 600; i++) stepWorld(w, false);
    expect(cell.working).toBe(false);
    expect(cell.crop!.growth).toBe(0);
  });
  it('needs a seed and a compost to plant', () => {
    const w = createWorld(7);
    w.free = true;
    place(w, 'grow_cell', 0, 0);
    w.free = false;
    const cell = w.machines[0];
    expect(applyCommand(w, { type: 'plantCrop', id: cell.id, crop: 'berry' })).toBe(false);
    w.items = { seed: 1, compost: 1 };
    expect(applyCommand(w, { type: 'plantCrop', id: cell.id, crop: 'berry' })).toBe(true);
    expect(w.items).toEqual({});
  });
});
