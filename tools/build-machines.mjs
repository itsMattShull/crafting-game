/**
 * Machine asset pipeline. Reads the Blender exports (art/export, made by art/tools/kit_machines.py and
 * kit_plants.py), copies the game-ready GLBs to public/models/machines and writes src/sim/machine-data.gen.ts
 * (footprints, animation clips, mist nozzle points). Re-run it whenever the art changes:
 *
 *   node tools/build-machines.mjs [path/to/art/export]
 *
 * The GLBs are already Meshopt-compressed by the exporter, so they are copied byte for byte.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.resolve(process.argv[2] ?? path.join(root, '..', '..', 'art', 'export'));
const dst = path.join(root, 'public', 'models', 'machines');
fs.mkdirSync(dst, { recursive: true });

/** [id, glb, family, level, label, category] */
const MACHINES = [];
const add = (id, label, category, family = id, level = 0, glb = `mach_${id}`) =>
  MACHINES.push({ id, glb, family, level, label, category });
for (let l = 1; l <= 4; l++) add(`grass_${l}`, 'Grass Spreader', 'terraform', 'grass', l);
for (let l = 1; l <= 4; l++) add(`flower_${l}`, 'Flower Bloomer', 'terraform', 'flower', l);
// Storage level III is built by art/tools/mach_storage.py and defined in src/sim/machine-defs.ts
for (let l = 1; l <= 2; l++) add(`storage_${l}`, 'Storage', 'logistics', 'storage', l);
add('solar_panel', 'Solar Panel', 'power');
add('solar_cell_array', 'Solar Cell Array', 'power');
add('wind_turbine', 'Wind Turbine', 'power');
add('hydro_wheel', 'Hydro Wheel', 'power');
add('geothermal_plant', 'Geothermal Plant', 'power');
add('biomass_burner', 'Biomass Burner', 'power');
add('fuel_cell_stack', 'Fuel Cell Stack', 'power');
add('battery', 'Battery', 'power');
add('lithium_battery', 'Lithium Battery', 'power');
add('pylon', 'Pylon', 'power');
add('well_pump', 'Well Pump', 'water');
add('water_condenser', 'Water Condenser', 'water');
add('extractor', 'Extractor', 'industry');
add('assembler', 'Assembler', 'industry');
add('workbench', 'Workbench', 'industry');
add('menders_bench', "Mender's Bench", 'industry');
add('destroyer', 'Destroyer', 'industry');
add('kitchen', 'Kitchen', 'life');
add('science_bench', 'Science Bench', 'industry');
add('compost_bin', 'Compost Bin', 'life');
add('grow_cell', 'Grow Cell', 'life');
add('grow_cell_mk2', 'Grow Cell Mk2', 'life');
add('farm_plot', 'Farm Plot', 'life');
add('algae_tower', 'Algae Tower', 'life');
add('fungal_bed', 'Fungal Bed', 'life');
add('sapling_nursery', 'Sapling Nursery', 'life');
add('pollinator_hive', 'Pollinator Hive', 'life');
add('animal_habitat', 'Animal Habitat', 'life', 'animal_habitat', 1);
add('animal_habitat_2', 'Hen Coop', 'life', 'animal_habitat', 2);
add('breather', 'Breather', 'terraform');
add('mineral_spreader', 'Mineral Spreader', 'terraform');
add('cloud_seeder', 'Cloud Seeder', 'terraform');
add('weather_engine', 'Weather Engine', 'terraform');
add('terra_scanner', 'Terra Scanner', 'terraform');
// Frost Spine (art/tools/mach_frost.py)
add('ember_stove', 'Ember Stove', 'terraform');
add('radiant_heater', 'Radiant Heater', 'terraform');
add('thermal_tower', 'Thermal Tower', 'terraform');
add('thaw_engine', 'Thaw Engine', 'terraform');
add('core_drill', 'Core Drill', 'industry');
add('melt_tower', 'Melt Tower', 'water');

/** Deliberately static (no work animation) even if a clip were ever exported. */
const STATIC_FAMILIES = new Set(['storage', 'battery', 'solar_cell_array']);

const CROPS = ['berry', 'potato', 'gourd'];
// The Grow Cell crop models for potato are still exported under their old "tuber" name; use them until renamed.
const hasGlb = (g) => fs.existsSync(path.join(src, `${g}.glb`));
const cropModel = (c, s) =>
  hasGlb(`mach_crop_${c}_${s}`) ? `mach_crop_${c}_${s}` : `mach_crop_${c === 'potato' ? 'tuber' : c}_${s}`;
const EXTRA_GLBS = [
  ...CROPS.flatMap((c) => [1, 2, 3].flatMap((s) => [cropModel(c, s), `plant_${c}_${s}`])),
  ...CROPS.map((c) => `food_${c}`),
];

function readGlb(file) {
  const b = fs.readFileSync(file);
  const len = b.readUInt32LE(12);
  return JSON.parse(b.subarray(20, 20 + len).toString());
}

function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k];
  return o;
}
function local(n) {
  if (n.matrix) return n.matrix;
  const t = n.translation ?? [0, 0, 0];
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
  const s = n.scale ?? [1, 1, 1];
  return [
    (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ]; // prettier-ignore
}

function info(file) {
  const j = readGlb(file);
  const mn = [1e9, 1e9, 1e9];
  const mx = [-1e9, -1e9, -1e9];
  const walk = (i, pm) => {
    const n = j.nodes[i];
    const m = mul(pm, local(n));
    if (n.mesh != null)
      for (const p of j.meshes[n.mesh].primitives) {
        const a = j.accessors[p.attributes.POSITION];
        for (let c = 0; c < 8; c++) {
          const v = [c & 1 ? a.max[0] : a.min[0], c & 2 ? a.max[1] : a.min[1], c & 4 ? a.max[2] : a.min[2]];
          for (let r = 0; r < 3; r++) {
            const w = m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r];
            mn[r] = Math.min(mn[r], w);
            mx[r] = Math.max(mx[r], w);
          }
        }
      }
    (n.children ?? []).forEach((c) => walk(c, m));
  };
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  j.scenes[0].nodes.forEach((n) => walk(n, I));
  const animated = new Set();
  for (const a of j.animations ?? []) for (const c of a.channels) animated.add(j.nodes[c.target.node].name);
  let tris = 0;
  for (const m of j.meshes) for (const p of m.primitives) tris += j.accessors[p.indices].count / 3;
  return { mn, mx, clips: [...animated], tris };
}

const r2 = (v) => Math.round(v * 1000) / 1000;
/** Blender (x, y, z-up) to glTF (x, z, -y). */
const yUp = (v) => [r2(v[0]), r2(v[2]), r2(-v[1])];

function emittersFor(m) {
  const f = path.join(src, `${m.glb}.emitters.json`);
  if (fs.existsSync(f)) {
    const e = JSON.parse(fs.readFileSync(f, 'utf8')).emitters;
    return e.map((x) => ({ node: 'anim_head', pos: yUp(x.pos), dir: yUp(x.dir) }));
  }
  if (m.family === 'grass') {
    // the grass exporter did not write nozzle points; these mirror _grass_machine() in kit_machines.py
    // (n = level + 1 arms at radius 0.35 + 0.14 * level, nozzle tips 0.25 m under the head pivot)
    const n = m.level + 1;
    const L = 0.35 + 0.14 * m.level;
    return Array.from({ length: n }, (_, i) => {
      const a = (i * 2 * Math.PI) / n;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      return { node: 'anim_head', pos: yUp([ca * L, sa * L, -0.25]), dir: yUp([ca * 0.35, sa * 0.35, -1]) };
    });
  }
  return [];
}

const out = {};
const copy = (glb) => fs.copyFileSync(path.join(src, `${glb}.glb`), path.join(dst, `${glb}.glb`));
for (const m of MACHINES) {
  const i = info(path.join(src, `${m.glb}.glb`));
  copy(m.glb);
  const clips = STATIC_FAMILIES.has(m.family) ? [] : i.clips;
  out[m.id] = {
    glb: m.glb,
    family: m.family,
    level: m.level,
    label: m.label,
    category: m.category,
    // footprint = the model's bounding box on the ground; (cx, cz) is its centre in model space
    w: r2(i.mx[0] - i.mn[0]),
    d: r2(i.mx[2] - i.mn[2]),
    h: r2(i.mx[1]),
    cx: r2((i.mx[0] + i.mn[0]) / 2),
    cz: r2((i.mx[2] + i.mn[2]) / 2),
    tris: Math.round(i.tris),
    clips,
    emitters: emittersFor(m),
  };
}
const extra = {};
for (const g of EXTRA_GLBS) {
  const i = info(path.join(src, `${g}.glb`));
  copy(g);
  extra[g] = {
    tris: Math.round(i.tris),
    h: r2(i.mx[1]),
    w: r2(Math.max(i.mx[0] - i.mn[0], i.mx[2] - i.mn[2])),
  };
}
const cropModels = Object.fromEntries(
  CROPS.map((c) => [c, { stages: [1, 2, 3].map((s) => cropModel(c, s)), food: `food_${c}` }]),
);

const ts = `// GENERATED by tools/build-machines.mjs from art/export. Do not edit by hand.
export interface MachineEmitter {
  /** animated node the nozzle rides on (the spinning head) */
  node: string;
  /** position relative to that node's pivot, glTF axes (y up) */
  pos: [number, number, number];
  dir: [number, number, number];
}
export interface MachineData {
  glb: string;
  family: string;
  level: number;
  label: string;
  category: 'power' | 'water' | 'industry' | 'life' | 'terraform' | 'logistics';
  w: number;
  d: number;
  h: number;
  cx: number;
  cz: number;
  tris: number;
  clips: string[];
  emitters: MachineEmitter[];
}
export const MACHINE_DATA: Record<string, MachineData> = ${JSON.stringify(out, null, 2)} as Record<string, MachineData>;

export const CROP_TRIS: Record<string, { tris: number; h: number; w: number }> = ${JSON.stringify(extra, null, 2)};

/** Grow Cell crop model per [crop][stage 1..3], and the harvested food model per crop. */
export const CROP_MODELS: Record<string, { stages: string[]; food: string }> = ${JSON.stringify(cropModels, null, 2)};
`;
fs.writeFileSync(path.join(root, 'src', 'sim', 'machine-data.gen.ts'), ts);
// the exporter embeds 2048 px PNG ambient-occlusion maps; shrink them (geometry bytes are untouched)
const glbs = fs
  .readdirSync(dst)
  .filter((f) => f.endsWith('.glb'))
  .map((f) => path.join(dst, f));
execFileSync('python', [path.join(root, 'tools', 'shrink_glb_textures.py'), ...glbs], { stdio: 'inherit' });
// faces the kit left at the same depth flicker in game (needs the --no-save packages in its header)
execFileSync(process.execPath, [path.join(root, 'tools', 'fix_coplanar.mjs')], { stdio: 'inherit' });
const total = fs.readdirSync(dst).reduce((s, f) => s + fs.statSync(path.join(dst, f)).size, 0);
console.log(
  `${MACHINES.length} machines, ${EXTRA_GLBS.length} crop/food models, ${(total / 1048576).toFixed(1)} MB`,
);
