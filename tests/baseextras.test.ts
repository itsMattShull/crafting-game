import { describe, expect, it } from 'vitest';
import {
  SIM_DT,
  DAY_SECONDS,
  NIGHT_FROM,
  NIGHT_TO,
  applyCommand,
  clockRate,
  createWorld,
  stepWorld,
} from '../src/sim/world';
import { WIN_SILL, WIN_TOP, doorLeafBox, footprint, worldBoxes } from '../src/sim/build';
import { MACHINE_DATA, PLANT_POT_GROW, machineBox } from '../src/sim/machines';
import { RECIPES, pieceCost } from '../src/sim/recipes';
import { powerState } from '../src/sim/energy';
import { bedSpawn, currentBed } from '../src/sim/bed';

/** A room (8 m along x, 6 m along z) at (40, 0), built for free. */
function roomWorld() {
  const w = createWorld();
  w.free = true;
  applyCommand(w, { type: 'place', piece: 'room', aimX: 40, aimZ: 0, variant: 0, rot: 0 });
  return { w, room: w.structures[0] };
}
const window = (w: ReturnType<typeof createWorld>, x: number, z: number) =>
  applyCommand(w, { type: 'place', piece: 'window', aimX: x, aimZ: z, variant: 0, rot: 0 });
/** No two openings on the same wall overlap (frames included). */
function noOverlaps(w: ReturnType<typeof createWorld>) {
  for (const a of w.doors)
    for (const b of w.doors) {
      if (a === b || a.rot !== b.rot) continue;
      const across = a.rot === 1 ? a.x - b.x : a.z - b.z;
      const along = a.rot === 1 ? a.z - b.z : a.x - b.x;
      if (Math.abs(across) > 0.5) continue;
      const half = (d: typeof a) => (d.kind === 'window' ? 0.7 : 1);
      expect(Math.abs(along)).toBeGreaterThan(half(a) + half(b) + 0.4);
    }
}
const put = (w: ReturnType<typeof createWorld>, machine: string, x: number, z: number, rot = 0) =>
  applyCommand(w, { type: 'placeMachine', machine, aimX: x, aimZ: z, rot });

describe('night length', () => {
  const run = (from: number, until: (h: number) => boolean) => {
    let h = from;
    let t = 0;
    do {
      h = (h + (SIM_DT * 24 * clockRate(h)) / DAY_SECONDS) % 24;
      t += SIM_DT;
    } while (!until(h));
    return t;
  };
  it('runs the deep night in about 5 real minutes', () => {
    const t = run(NIGHT_FROM, (h) => h >= NIGHT_TO && h < NIGHT_TO + 1);
    expect(t).toBeGreaterThan(285);
    expect(t).toBeLessThan(315);
  });
  it('keeps the daytime pace from dawn to dusk', () => {
    expect(clockRate(12)).toBe(1);
    expect(clockRate(7)).toBe(1);
    expect(clockRate(17.5)).toBe(1);
    expect(clockRate(0)).toBeGreaterThan(1.8);
    // 6:00 to 18:00 takes as long as it always did (half of DAY_SECONDS)
    expect(run(6, (h) => h >= 18)).toBeCloseTo(DAY_SECONDS / 2, -1);
  });
  it('eases in and out instead of jumping', () => {
    expect(clockRate(NIGHT_FROM + 0.25)).toBeGreaterThan(1);
    expect(clockRate(NIGHT_FROM + 0.25)).toBeLessThan(clockRate(23));
    expect(clockRate(NIGHT_TO - 0.25)).toBeLessThan(clockRate(2));
  });
});

describe('windows', () => {
  it('cuts a glazed opening between a sill and a header', () => {
    const { w, room } = roomWorld();
    expect(window(w, 44, 0)).toBe(true);
    expect(w.doors[0].kind).toBe('window');
    const boxes = worldBoxes(room, w);
    const sill = boxes.find((b) => b.kind === 'sill')!;
    expect(sill.cy + sill.hy).toBeCloseTo(room.y + WIN_SILL, 5);
    const lintel = boxes.find((b) => b.kind === 'lintel')!;
    expect(lintel.cy - lintel.hy).toBeCloseTo(room.y + WIN_TOP, 5);
    // the glass always blocks
    const glass = doorLeafBox(w.doors[0]);
    expect(glass.cy - glass.hy).toBeCloseTo(room.y + WIN_SILL, 5);
    expect(applyCommand(w, { type: 'toggleDoor', id: w.doors[0].id })).toBe(false);
    expect(w.doors[0].open).toBe(false);
  });
  it('fits up to three on a long wall and two either side on a short one', () => {
    const { w } = roomWorld();
    // the 8 m north wall at z = -3
    expect(window(w, 40, -3.5)).toBe(true);
    expect(window(w, 37.6, -3.5)).toBe(true);
    expect(window(w, 42.4, -3.5)).toBe(true);
    const north = w.doors.filter((d) => d.rot === 0 && Math.abs(d.z + 3) < 0.01).map((d) => d.x);
    expect(north.sort((a, b) => a - b)).toEqual([37.6, 40, 42.4]);
    // the 6 m east wall at x = 44: the two side spots, then the centre is taken
    expect(window(w, 44.5, 1.6)).toBe(true);
    expect(window(w, 44.5, -1.6)).toBe(true);
    window(w, 44.5, 0);
    const east = w.doors.filter((d) => d.rot === 1 && Math.abs(d.x - 44) < 0.01).map((d) => d.z);
    expect(east.sort((a, b) => a - b)).toEqual([-1.6, 1.6]);
    noOverlaps(w);
  });
  it('shares walls with doors without overlapping them', () => {
    const { w } = roomWorld();
    applyCommand(w, { type: 'place', piece: 'door', aimX: 40, aimZ: 3.5, variant: 0, rot: 0 });
    expect(w.doors.length).toBe(1);
    expect(window(w, 42.4, 3.5)).toBe(true);
    expect(w.doors[1].x).toBeCloseTo(42.4, 5);
    for (let i = 0; i < 8; i++) window(w, 40, 3.5);
    noOverlaps(w);
  });
  it('is never put in a greenhouse, and gives back its own cost', () => {
    const w = createWorld();
    w.free = true;
    applyCommand(w, { type: 'place', piece: 'greenhouse', aimX: 40, aimZ: 0, variant: 0, rot: 0 });
    expect(window(w, 44, 0)).toBe(false);
    const { w: w2 } = roomWorld();
    w2.free = false;
    w2.items = { ...pieceCost('window') };
    expect(window(w2, 44, 0)).toBe(true);
    expect(Object.keys(w2.items).length).toBe(0);
    expect(applyCommand(w2, { type: 'removeDoor', id: w2.doors[0].id })).toBe(true);
    expect(w2.items).toEqual(pieceCost('window'));
  });
});

describe('furnishing', () => {
  it('has its own build menu group', () => {
    const list = RECIPES.filter((r) => r.group === 'Furnishing').map((r) => r.type);
    for (const t of ['bed', 'wall_lamp', 'floor_lamp', 'light_post', 'table', 'chair', 'shelf', 'rug'])
      expect(list).toContain(t);
    expect(list).toContain('plant_pot');
    expect(list).toContain('banner');
    expect(list).toContain('log_frame');
  });
  it('keeps beds, rugs and wall things indoors and the light post outdoors', () => {
    const { w, room } = roomWorld();
    for (const t of ['bed', 'rug', 'wall_lamp', 'banner', 'shelf', 'log_frame'])
      expect(put(w, t, 10, 10)).toBe(false);
    expect(put(w, 'table', 10, 10)).toBe(true);
    expect(put(w, 'light_post', 14, 10)).toBe(true);
    expect(put(w, 'light_post', room.x + 2, room.z)).toBe(false);
    expect(put(w, 'bed', room.x - 2, room.z)).toBe(true);
  });
  it('hangs wall things flat on the nearest inside wall, facing into the room', () => {
    const { w, room } = roomWorld();
    const f = footprint(room);
    expect(put(w, 'wall_lamp', room.x - 1, f.z0 + 0.6, 2)).toBe(true);
    const lamp = w.machines[0];
    expect(lamp.rot).toBe(0);
    expect(machineBox(lamp).cz - machineBox(lamp).hz).toBeCloseTo(f.z0 + 0.3, 3);
    expect(put(w, 'banner', f.x1 - 0.5, room.z + 1)).toBe(true);
    const banner = w.machines[1];
    expect(banner.rot).toBe(3);
    expect(machineBox(banner).cx + machineBox(banner).hx).toBeCloseTo(f.x1 - 0.3, 3);
    // slid clear of the corner posts
    expect(put(w, 'log_frame', f.x0 + 0.3, f.z1 - 0.4)).toBe(true);
    const frame = w.machines[2];
    expect(frame.rot).toBe(1);
    expect(machineBox(frame).cz + machineBox(frame).hz).toBeLessThan(f.z1 - 0.45);
  });
  it('keeps wall things off a doorway', () => {
    const { w, room } = roomWorld();
    applyCommand(w, { type: 'place', piece: 'door', aimX: room.x, aimZ: room.z + 3.5, variant: 0, rot: 0 });
    expect(put(w, 'banner', room.x, room.z + 2.7)).toBe(false);
    expect(put(w, 'banner', room.x + 2.5, room.z + 2.7)).toBe(true);
  });
  it('switches lamps on and off, and an off lamp draws no power', () => {
    const { w, room } = roomWorld();
    put(w, 'solar_panel', 20, 20);
    put(w, 'floor_lamp', room.x + 2, room.z);
    const lamp = w.machines[1];
    stepWorld(w);
    expect(lamp.working).toBe(true);
    expect(powerState(w.machines).use).toBe(1);
    expect(applyCommand(w, { type: 'toggleLamp', id: lamp.id })).toBe(true);
    expect(lamp.off).toBe(true);
    stepWorld(w);
    expect(lamp.working).toBe(false);
    expect(powerState(w.machines).use).toBe(0);
    applyCommand(w, { type: 'toggleLamp', id: lamp.id });
    stepWorld(w);
    expect(lamp.working).toBe(true);
    // only lamps switch
    expect(applyCommand(w, { type: 'toggleLamp', id: w.machines[0].id })).toBe(false);
  });
  it('lets the player walk over rugs and under wall lamps', () => {
    expect(MACHINE_DATA.rug.solid).toBe(false);
    expect(MACHINE_DATA.wall_lamp.solid).toBe(false);
    expect(MACHINE_DATA.table.solid).not.toBe(false);
  });
  it('grows the Plant Pot plant over a few minutes', () => {
    const { w, room } = roomWorld();
    put(w, 'plant_pot', room.x + 2, room.z);
    const pot = w.machines[0];
    for (let i = 0; i < 60 / SIM_DT; i++) stepWorld(w);
    expect(pot.growth).toBeCloseTo(60, 0);
    for (let i = 0; i < PLANT_POT_GROW / SIM_DT; i++) stepWorld(w);
    expect(pot.growth).toBe(PLANT_POT_GROW);
  });
});

describe('bed', () => {
  it('becomes where the player wakes when it is the first one built', () => {
    const { w, room } = roomWorld();
    expect(currentBed(w)).toBeNull();
    put(w, 'bed', room.x - 2, room.z);
    const first = w.machines[0];
    expect(w.bed).toBe(first.id);
    put(w, 'bed', room.x + 2, room.z);
    const second = w.machines[1];
    expect(w.bed).toBe(first.id);
    expect(applyCommand(w, { type: 'setBed', id: second.id })).toBe(true);
    expect(currentBed(w)?.id).toBe(second.id);
    applyCommand(w, { type: 'removeMachine', id: second.id });
    expect(w.bed).toBeUndefined();
    expect(currentBed(w)).toBeNull();
  });
  it('wakes the player on the floor beside the bed, clear of walls and furniture', () => {
    const { w, room } = roomWorld();
    put(w, 'bed', room.x - 2, room.z);
    const bed = w.machines[0];
    const at = bedSpawn(w, bed)!;
    expect(at).not.toBeNull();
    expect(at.y).toBeCloseTo(room.y, 5);
    const f = footprint(room);
    expect(at.x).toBeGreaterThan(f.x0 + 0.6);
    expect(at.x).toBeLessThan(f.x1 - 0.6);
    const b = machineBox(bed);
    expect(Math.abs(at.x - b.cx) > b.hx || Math.abs(at.z - b.cz) > b.hz).toBe(true);
    // a table on that side moves the wake-up spot
    expect(put(w, 'table', at.x + 0.3, at.z, 1)).toBe(true);
    const moved = bedSpawn(w, bed)!;
    expect(Math.hypot(moved.x - at.x, moved.z - at.z)).toBeGreaterThan(0.5);
    // it faces the bed: the camera looks along (-sin yaw, -cos yaw)
    const fx = -Math.sin(moved.yaw);
    const fz = -Math.cos(moved.yaw);
    expect(fx * (b.cx - moved.x) + fz * (b.cz - moved.z)).toBeGreaterThan(0);
  });
  it('is kept by a death (the bag drops, the bed stays)', () => {
    const { w, room } = roomWorld();
    put(w, 'bed', room.x - 2, room.z);
    w.free = false;
    w.items = { scrap: 2 };
    expect(applyCommand(w, { type: 'die', x: 0, y: 0, z: 0 })).toBe(true);
    expect(currentBed(w)).not.toBeNull();
  });
});

describe('windows and furniture', () => {
  it('lets furniture stand under a window but keeps wall things off the glass', () => {
    const { w, room } = roomWorld();
    expect(window(w, room.x - 2.4, room.z - 3.5)).toBe(true);
    expect(put(w, 'bed', room.x - 2.4, room.z - 1.5)).toBe(true);
    expect(put(w, 'banner', room.x - 2.4, room.z - 2.7)).toBe(false);
  });
});

describe('saves', () => {
  it('keeps windows, lamp switches, plant growth and the chosen bed through a save', () => {
    const { w, room } = roomWorld();
    window(w, room.x, room.z - 3.5);
    put(w, 'bed', room.x - 2.4, room.z - 1.45);
    put(w, 'floor_lamp', room.x + 3.2, room.z - 2.2);
    put(w, 'plant_pot', room.x - 1.5, room.z + 2.1);
    const lamp = w.machines.find((m) => m.type === 'floor_lamp')!;
    applyCommand(w, { type: 'toggleLamp', id: lamp.id });
    w.machines.find((m) => m.type === 'plant_pot')!.growth = 120;
    const back = JSON.parse(JSON.stringify(w)) as typeof w;
    expect(back.doors[0].kind).toBe('window');
    expect(back.machines.find((m) => m.type === 'floor_lamp')!.off).toBe(true);
    expect(back.machines.find((m) => m.type === 'plant_pot')!.growth).toBe(120);
    expect(currentBed(back)?.type).toBe('bed');
    expect(bedSpawn(back, currentBed(back)!)).not.toBeNull();
  });
});
