/**
 * Stops machine models flickering where the Blender kit put two differently coloured faces at exactly the same depth
 * (soil level with the bed rim, a stripe level with the top it is painted on). Nudges the face that should win a few
 * millimetres outwards in the shipped GLB. Safe to run twice; build-machines.mjs runs it after copying new exports.
 *
 *   npm i --no-save @gltf-transform/core@4 @gltf-transform/extensions@4 meshoptimizer
 *   node tools/fix_coplanar.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/models/machines');

const UP = [0, 1, 0];
/**
 * `at` is where the flickering face sits (node space, measured along `along`); a model that is no longer there has
 * already been fixed and is left alone.
 */
const FIXES = [
  { glb: 'mach_farm_plot', material: 'mach_soil', along: UP, at: 0.46, by: 0.01 },
  { glb: 'mach_grow_cell', material: 'hab_rust', along: UP, at: 0.67, by: 0.01 }, // the Grow Cell's soil
  { glb: 'mach_grow_cell_mk2', material: 'mach_soil', along: UP, at: 0.67, by: 0.01 },
  { glb: 'mach_lithium_battery', material: 'hab_hazard', along: UP, at: 0.12, by: 0.005 },
  {
    glb: 'mach_terra_scanner',
    node: 'anim_dish',
    material: 'mach_cream',
    along: [0, -0.92, 0.39],
    at: 0.312,
    by: 0.005,
  },
];

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

for (const { glb, node, material, along, at, by } of FIXES) {
  const file = path.join(dir, `${glb}.glb`);
  const doc = await io.read(file);
  const positions = doc
    .getRoot()
    .listNodes()
    .filter((n) => !node || n.getName() === node)
    .flatMap((n) => n.getMesh()?.listPrimitives() ?? [])
    .filter((p) => p.getMaterial()?.getName() === material)
    .map((p) => p.getAttribute('POSITION'));
  if (!positions.length) throw new Error(`${glb}: no ${material}`);

  let top = -Infinity;
  for (const pos of positions)
    for (let i = 0; i < pos.getCount(); i++) top = Math.max(top, dot(pos.getElement(i, []), along));
  if (Math.abs(top - at) > 0.002) {
    console.log(`${glb}: ${material} at ${top.toFixed(3)}, nothing to do`);
    continue;
  }
  for (const pos of positions)
    for (let i = 0; i < pos.getCount(); i++) {
      const v = pos.getElement(i, []);
      pos.setElement(
        i,
        v.map((c, k) => c + along[k] * by),
      );
    }
  await io.write(file, doc);
  console.log(`${glb}: moved ${material} out ${by * 1000} mm`);
}
