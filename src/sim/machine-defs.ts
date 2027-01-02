/**
 * Every placeable machine: the generated art data (machine-data.gen.ts, never edited by hand) plus machines that
 * reuse or replace a model in code:
 * - Extractor levels 2 and 3 reuse the Extractor model, scaled up.
 * - The Vitality and Energy screens are built procedurally (render/screens.ts) and draw live readouts.
 * Import MACHINE_DATA from here (or from machines.ts), not from the generated file.
 */
import { MACHINE_DATA as GEN, type MachineData } from './machine-data.gen';

export interface MachineDef extends Omit<MachineData, 'category'> {
  /** menu group; 'decor' is the base's furniture, lights and decorations */
  category: MachineData['category'] | 'decor';
  /** uniform scale applied to the model (and already folded into w/d/h/cx/cz) */
  scale?: number;
  /** built in code instead of loaded from a GLB */
  procedural?: 'vi_screen' | 'energy_screen' | 'beacon' | 'decor';
  /** false: the player walks through it (a rug, things hung high on a wall); default true */
  solid?: boolean;
  /**
   * The parts the player bumps into, [x, z, w, d, h] in metres from the model's middle, for something they can walk
   * into the open side of; default one box round the whole footprint.
   */
  walls?: [number, number, number, number, number][];
  /** where it may stand: 'indoor' only on a building floor; default as INDOOR_FAMILIES says (sim/machines.ts) */
  place?: 'indoor';
  /** hung on an inside wall: placement turns it to face into the room and pushes it flat against the wall */
  wallMount?: boolean;
  /** built in the Drowned City only: a level can't be raised to it anywhere else */
  zoneOnly?: 'drowned';
  /** a lamp: where its light comes from (model space, metres) and its colour; drawn by render/decor.ts */
  light?: { y: number; z: number; color: number };
}

/** Furniture, lights and decorations for the base (Matt, 2026-12-24), built in code by render/decor.ts. */
export type DecorKind =
  | 'bed'
  | 'wall_lamp'
  | 'floor_lamp'
  | 'light_post'
  | 'table'
  | 'chair'
  | 'shelf'
  | 'rug'
  | 'fleece_rug'
  | 'plant_pot'
  | 'banner'
  | 'log_frame';

function decor(
  kind: DecorKind,
  label: string,
  w: number,
  d: number,
  h: number,
  extra: Partial<MachineDef> = {},
): MachineDef {
  return {
    glb: `proc_decor_${kind}`,
    family: kind,
    level: 0,
    label,
    category: 'decor',
    w,
    d,
    h,
    cx: 0,
    cz: 0,
    tris: 600,
    clips: [],
    emitters: [],
    procedural: 'decor',
    ...extra,
  };
}

function scaled(base: MachineData, level: number, s: number): MachineDef {
  return {
    ...base,
    level,
    scale: s,
    w: base.w * s,
    d: base.d * s,
    h: base.h * s,
    cx: base.cx * s,
    cz: base.cz * s,
    emitters: [],
  };
}

function screen(kind: 'vi_screen' | 'energy_screen', label: string): MachineDef {
  return {
    glb: `proc_${kind}`,
    family: kind,
    level: 0,
    label,
    category: 'logistics',
    w: 1.3,
    d: 0.32,
    h: 2.05,
    cx: 0,
    cz: 0,
    tris: 220,
    clips: [],
    emitters: [],
    procedural: kind,
  };
}

const out: Record<string, MachineDef> = {};
for (const [id, d] of Object.entries(GEN)) {
  if (id === 'extractor') {
    out.extractor = { ...d, level: 1 };
    out.extractor_2 = scaled(d, 2, 1.14);
    out.extractor_3 = scaled(d, 3, 1.28);
  } else out[id] = d;
}
/** Glimmer and its nest are this much bigger than their models (Matt, 2027-01-01: a big dog next to the hens). */
export const GLIMMER_SIZE = 2;
// The level 3 Animal Habitat (Matt, 2026-12-26): Glimmer's woven nest, indoors or out, walked over. Its model is
// art/tools/creature_glimmer.py; the pet itself is sim/pet.ts and render/glimmer.ts.
out.animal_habitat_3 = {
  glb: 'mach_animal_habitat_3',
  family: 'animal_habitat',
  level: 3,
  label: 'Glimmer Nest',
  category: 'life',
  scale: GLIMMER_SIZE,
  w: 0.7 * GLIMMER_SIZE,
  d: 0.7 * GLIMMER_SIZE,
  h: 0.22 * GLIMMER_SIZE,
  cx: 0,
  cz: 0,
  tris: 2500,
  clips: [],
  emitters: [],
  solid: false,
};
// the Shearing Shed: open at the front (+z), its rubbing post at the front left and a trough at the front right
out.animal_habitat_4 = {
  glb: 'mach_animal_habitat_4',
  family: 'animal_habitat',
  level: 4,
  label: 'Shearing Shed',
  category: 'life',
  w: 3.05,
  d: 2.4,
  h: 1.55,
  cx: 0,
  cz: -0.1,
  tris: 24000,
  clips: [],
  emitters: [],
  walls: [
    [0, -0.5, 2.74, 1.34, 1.45],
    [-1.42, 0.55, 0.14, 0.95, 0.86],
    [1.02, 0.86, 0.76, 0.26, 0.25],
  ],
};
// the Skerry's haul-out: a low deck of salvaged timber with its floats, mooring post and salvage crate, walked onto
out.animal_habitat_5 = {
  glb: 'mach_animal_habitat_5',
  family: 'animal_habitat',
  level: 5,
  label: 'Skerry Haul-out',
  category: 'life',
  w: 2.32,
  d: 1.8,
  h: 0.67,
  cx: -0.02,
  cz: 0.01,
  tris: 12400,
  clips: [],
  emitters: [],
  zoneOnly: 'drowned',
  walls: [
    [0, 0, 2.14, 1.7, 0.1],
    [-0.98, -0.72, 0.3, 0.3, 0.36],
    [0.98, -0.72, 0.3, 0.3, 0.36],
    [-0.96, 0.66, 0.14, 0.14, 0.6],
    [0.78, 0.46, 0.48, 0.42, 0.28],
  ],
};
// the Skimsail's roost: a mast with a perch on top, a nest box under it and the drop basket at its foot
out.animal_habitat_6 = {
  glb: 'mach_animal_habitat_6',
  family: 'animal_habitat',
  level: 6,
  label: 'Skimsail Roost',
  category: 'life',
  w: 1.06,
  d: 1.02,
  h: 1.9,
  cx: 0.12,
  cz: 0,
  tris: 7600,
  clips: [],
  emitters: [],
  zoneOnly: 'drowned',
  walls: [
    [0, -0.06, 0.16, 0.16, 1.2],
    [0.44, 0.3, 0.38, 0.38, 0.22],
  ],
};
out.vi_screen = screen('vi_screen', 'Vitality Screen');
out.energy_screen = screen('energy_screen', 'Energy Screen');
// a slim post with a coloured lamp, built in code (render/beacons.ts); outdoor only, needs no power
out.beacon = {
  glb: 'proc_beacon',
  family: 'beacon',
  level: 0,
  label: 'Beacon',
  category: 'logistics',
  w: 0.56,
  d: 0.56,
  h: 2.3,
  cx: 0,
  cz: 0,
  tris: 900,
  clips: [],
  emitters: [],
  procedural: 'beacon',
};

// Base extras. Front faces +z; wall-mounted ones have their back on the wall at -z.
out.bed = decor('bed', 'Bed', 1.1, 2.15, 0.95, { place: 'indoor' });
out.wall_lamp = decor('wall_lamp', 'Wall Lamp', 0.5, 0.3, 2.4, {
  place: 'indoor',
  wallMount: true,
  solid: false,
  light: { y: 2.12, z: 0.1, color: 0xffd6a0 },
});
out.floor_lamp = decor('floor_lamp', 'Floor Lamp', 0.5, 0.5, 1.72, {
  light: { y: 1.45, z: 0, color: 0xffd09a },
});
out.light_post = decor('light_post', 'Light Post', 0.56, 0.56, 3.05, {
  light: { y: 2.78, z: 0.55, color: 0xfff0d8 },
});
out.table = decor('table', 'Table', 1.4, 0.8, 0.76);
out.chair = decor('chair', 'Chair', 0.5, 0.52, 0.92);
out.shelf = decor('shelf', 'Shelf', 1.2, 0.4, 1.85, { place: 'indoor', wallMount: true });
out.rug = decor('rug', 'Rug', 2.0, 1.4, 0.03, { place: 'indoor', solid: false });
out.fleece_rug = decor('fleece_rug', 'Fleece Rug', 1.9, 1.3, 0.06, { place: 'indoor', solid: false });
out.plant_pot = decor('plant_pot', 'Plant Pot', 0.56, 0.56, 1.0);
out.banner = decor('banner', 'Warden Banner', 0.8, 0.26, 2.6, {
  place: 'indoor',
  wallMount: true,
  solid: false,
});
out.log_frame = decor('log_frame', 'Log Frame', 0.9, 0.26, 1.95, {
  place: 'indoor',
  wallMount: true,
  solid: false,
});

/** A machine that is not in the generated art data, with its footprint measured from its GLB. */
function built(
  glb: string,
  family: string,
  level: number,
  label: string,
  category: MachineDef['category'],
  [w, d, h, cx, cz]: [number, number, number, number, number],
  clips: string[],
  extra: Partial<MachineDef> = {},
): MachineDef {
  return { glb, family, level, label, category, w, d, h, cx, cz, tris: 20000, clips, emitters: [], ...extra };
}

// Storage level III: a slim column, much smaller on the floor than level II (Matt, 2026-12-28): art/tools/mach_storage.py
out.storage_3 = built('mach_storage_3', 'storage', 3, 'Storage', 'logistics', [0.8, 0.66, 1.878, 0, 0], []);

// the Compost Bin Mk2, which cuts spreader grass for itself (Matt, 2026-12-29): art/tools/mach_compost.py
out.compost_bin_2 = built(
  'mach_compost_bin_2',
  'compost_bin',
  2,
  'Compost Bin Mk2',
  'life',
  [1.08, 1.18, 1.685, 0, -0.09],
  ['anim_drum', 'anim_fan'],
);

// ---- the Drowned City (Matt approved the plan, 2026-12-26): art/tools/mach_drowned.py ----
// the Tide Wheel is the Hydro Wheel already modelled, floating
out.tide_wheel = { ...out.hydro_wheel, family: 'tide_wheel', label: 'Tide Wheel', level: 0 };
out.drain_pump = built(
  'mach_drain_pump',
  'drain_pump',
  1,
  'Drain Pump',
  'water',
  [1.25, 1.91, 1.51, 0, 0.22],
  ['anim_flywheel'],
);
out.drain_pump_2 = built(
  'mach_drain_pump_2',
  'drain_pump',
  2,
  'Drain Pump Mk2',
  'water',
  [1.27, 1.91, 1.94, 0, 0.22],
  ['anim_flywheel', 'anim_flywheel2', 'anim_governor'],
);
out.air_bell = built(
  'mach_air_bell',
  'air_bell',
  0,
  'Air Bell',
  'life',
  [1.83, 1.84, 2.51, 0, -0.11],
  ['anim_valve'],
);
// boats and decks float: they are kept in world.boats and world.decks, and collide by their own parts
out.raft = built('mach_raft', 'raft', 0, 'Raft', 'water', [2.67, 4.18, 1.18, 0, -0.25], ['anim_paddle'], {
  solid: false,
});
out.skiff = built('mach_skiff', 'skiff', 0, 'Skiff', 'water', [2.11, 5.15, 1.05, 0, -0.24], ['anim_prop'], {
  solid: false,
});
out.float_deck = built(
  'mach_float_deck',
  'float_deck',
  0,
  'Float Deck',
  'water',
  [4.1, 4.1, 0.11, 0, 0],
  [],
  {
    solid: false,
  },
);
// ---- higher levels (Matt, 2026-12-27): far more restoration, earned afresh in every zone ----
out.grass_5 = built(
  'mach_grass_5',
  'grass',
  5,
  'Grass Spreader',
  'terraform',
  [3.35, 3.21, 4.69, 0.02, -0.14],
  ['anim_head'],
);
// the nozzles of the fifth level's six arms, as the model kit lays them out
out.grass_5.emitters = Array.from({ length: 6 }, (_, i) => {
  const a = (i * Math.PI) / 3;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return { node: 'anim_head', pos: [c * 1.05, -0.25, -s * 1.05], dir: [c * 0.35, -1, -s * 0.35] };
});
out.flower_5 = built(
  'mach_flower_5',
  'flower',
  5,
  'Flower Bloomer',
  'terraform',
  [3.32, 3.34, 3.38, 0.05, -0.03],
  ['anim_head', 'anim_head2', 'anim_mist', 'anim_piston'],
);
// seven misting nozzles round the crown
out.flower_5.emitters = Array.from({ length: 7 }, (_, i) => {
  const a = (i * Math.PI * 2) / 7;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return { node: 'anim_head', pos: [c * 0.82, -0.08, -s * 0.82], dir: [c, -0.2, -s] };
});
out.algae_tower_2 = built(
  'mach_algae_tower_2',
  'algae_tower',
  2,
  'Algae Tower Mk2',
  'life',
  [2.1, 1.37, 3.04, 0, 0.06],
  ['anim_bubbles', 'anim_lamp'],
);

// the Drone Dock and its Mk2 (Matt, 2026-12-27): art/tools/mach_drones.py
out.drone_dock = built(
  'mach_drone_dock',
  'drone_dock',
  1,
  'Drone Dock',
  'logistics',
  [2.3, 2.54, 1.9, 0, 0],
  ['anim_scan'],
);
out.drone_dock_2 = built(
  'mach_drone_dock_2',
  'drone_dock',
  2,
  'Drone Dock Mk2',
  'logistics',
  [2.3, 2.54, 2.05, 0, 0],
  ['anim_scan'],
);

for (const id of [
  'grass_5',
  'flower_5',
  'algae_tower_2',
  'drone_dock_2',
  'drain_pump',
  'drain_pump_2',
  'air_bell',
  'tide_wheel',
])
  out[id] = { ...out[id], zoneOnly: 'drowned' };
for (const id of ['raft', 'skiff', 'float_deck']) out[id] = { ...out[id], zoneOnly: 'drowned' };

/** The menu lists machines in this order: each new level straight after the one below it. */
function after(base: string, id: string): void {
  const entries = Object.entries(out).filter(([k]) => k !== id);
  const at = entries.findIndex(([k]) => k === base);
  entries.splice(at + 1, 0, [id, out[id]]);
  for (const k of Object.keys(out)) delete out[k];
  Object.assign(out, Object.fromEntries(entries));
}
after('storage_2', 'storage_3');
after('grass_4', 'grass_5');
after('compost_bin', 'compost_bin_2');
after('flower_4', 'flower_5');
after('algae_tower', 'algae_tower_2');

export const MACHINE_DATA: Record<string, MachineDef> = out;
export const isDecor = (type: string) => MACHINE_DATA[type]?.procedural === 'decor';
export type { MachineData };
