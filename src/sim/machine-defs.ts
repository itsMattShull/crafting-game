/**
 * Every placeable machine: the generated art data (machine-data.gen.ts, never edited by hand) plus machines that
 * reuse or replace a model in code:
 * - Extractor levels 2 and 3 reuse the Extractor model, scaled up.
 * - The Vitality and Energy screens are built procedurally (render/screens.ts) and draw live readouts.
 * Import MACHINE_DATA from here (or from machines.ts), not from the generated file.
 */
import { MACHINE_DATA as GEN, type MachineData } from './machine-data.gen';

export interface MachineDef extends MachineData {
  /** uniform scale applied to the model (and already folded into w/d/h/cx/cz) */
  scale?: number;
  /** built in code instead of loaded from a GLB */
  procedural?: 'vi_screen' | 'energy_screen' | 'beacon';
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

export const MACHINE_DATA: Record<string, MachineDef> = out;
export type { MachineData };
