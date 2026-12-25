/**
 * Replaces one named mesh in a shipped GLB with the mesh of the same name from another GLB, so one part of a
 * landmark can be rebuilt without re-baking the rest. The result is meshopt-compressed.
 *
 *   npm i --no-save @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4 meshoptimizer
 *   node tools/splice_node.mjs target.glb source.glb node_name
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { copyToDocument, prune, unpartition } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const [targetFile, sourceFile, name] = process.argv.slice(2);
const target = await io.read(targetFile);
const source = await io.read(sourceFile);
const find = (doc) => {
  const node = doc
    .getRoot()
    .listNodes()
    .find((n) => n.getName() === name);
  if (!node?.getMesh()) throw new Error(`no mesh called ${name}`);
  return node;
};
const into = find(target);
const from = find(source);
const old = into.getMesh();
const mesh = copyToDocument(target, source, [from.getMesh()]).get(from.getMesh());
into.setMesh(mesh);
into.setTranslation(from.getTranslation()).setRotation(from.getRotation()).setScale(from.getScale());
old.dispose();
await target.transform(prune(), unpartition());
target
  .createExtension(EXTMeshoptCompression)
  .setRequired(true)
  .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(targetFile, target);
console.log('spliced', name, 'into', targetFile);
