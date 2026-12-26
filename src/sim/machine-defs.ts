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
// The level 3 Animal Habitat (Matt, 2026-12-26): Glimmer's woven nest, indoors or out, walked over. Its model is
// art/tools/creature_glimmer.py; the pet itself is sim/pet.ts and render/glimmer.ts.
out.animal_habitat_3 = {
  glb: 'mach_animal_habitat_3',
  family: 'animal_habitat',
  level: 3,
  label: 'Glimmer Nest',
  category: 'life',
  w: 0.8,
  d: 0.8,
  h: 0.22,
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

export const MACHINE_DATA: Record<string, MachineDef> = out;
export const isDecor = (type: string) => MACHINE_DATA[type]?.procedural === 'decor';
export type { MachineData };
