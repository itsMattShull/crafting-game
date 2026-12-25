/**
 * Meshopt-compresses GLBs in place, for exports from a Blender whose exporter has no meshopt (the bpy module).
 * Positions are not quantised. Textures are left alone: see tools/shrink_glb_textures.py.
 *
 *   npm i --no-save @gltf-transform/core@4 @gltf-transform/extensions@4 meshoptimizer
 *   node tools/pack_glb.mjs file.glb [more.glb ...]
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
for (const file of process.argv.slice(2)) {
  const doc = await io.read(file);
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(file, doc);
  console.log('packed', file);
}
