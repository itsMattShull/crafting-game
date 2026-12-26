/** What the furry animals share (render/glimmer.ts, render/puffram.ts): fur shells, glow after dark, shade underneath. */
import * as THREE from 'three';

/**
 * A soft patch of shade under it, so it stands and sits on the ground at every quality: Low has no sun shadows, and the
 * others' are too coarse for something this small.
 */
export function shadeMesh(): THREE.Mesh {
  const N = 32;
  const px = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const r = Math.min(1, Math.hypot(x - (N - 1) / 2, y - (N - 1) / 2) / (N / 2 - 1));
      px[(y * N + x) * 4 + 3] = 255 * (1 - r * r) ** 2;
    }
  const map = new THREE.DataTexture(px, N, N);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: 0x2c1004,
      fog: false,
      map,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }),
  );
  mesh.rotation.order = 'YXZ';
  return mesh;
}

/** A little of its own light in the coat, so it never turns into a black shape after dark. */
export const coatGlow = { value: 0 };
export function addCoatGlow(shader: { uniforms: Record<string, THREE.IUniform>; fragmentShader: string }) {
  shader.uniforms.uCoatGlow = coatGlow;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float uCoatGlow;')
    .replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uCoatGlow;',
    );
}

/** The skin drawn over again `count` times as one instanced mesh, on the same bones: the material spaces the shells out. */
export function furShells(
  skin: THREE.SkinnedMesh,
  material: THREE.Material,
  count: number,
): THREE.SkinnedMesh {
  const g = new THREE.InstancedBufferGeometry();
  g.index = skin.geometry.index;
  for (const [name, a] of Object.entries(skin.geometry.attributes)) g.setAttribute(name, a);
  g.instanceCount = count;
  const shell = new THREE.SkinnedMesh(g, material);
  shell.bind(skin.skeleton, skin.bindMatrix);
  shell.position.copy(skin.position);
  shell.quaternion.copy(skin.quaternion);
  shell.scale.copy(skin.scale);
  shell.receiveShadow = true;
  shell.frustumCulled = false;
  skin.parent!.add(shell);
  return shell;
}
