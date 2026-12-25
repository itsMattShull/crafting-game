import * as THREE from 'three';

/**
 * The material every merged model shares (machines from GLB, and the procedural base extras): base colour comes
 * from vertex colours, metalness/roughness and emissive from the aPbr / aEmit vertex attributes, so a whole model is
 * one mesh with one material. Split out of machines.ts so render/decor.ts can use it without an import cycle.
 */

/** Shared emissive multiplier (lamps glow more at night); main.ts drives it with the sun. */
export const machineGlow = { value: 1 };

export function patchedMaterial(ao: THREE.Texture | null): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    aoMap: ao,
    aoMapIntensity: 1,
    side: THREE.DoubleSide,
  });
  m.onBeforeCompile = (s) => {
    s.uniforms.uGlow = machineGlow;
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 aPbr;\nattribute vec3 aEmit;\nvarying vec3 vPbr;\nvarying vec3 vEmit;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPbr = aPbr;\nvEmit = aEmit;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vPbr;\nvarying vec3 vEmit;\nuniform float uGlow;',
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vPbr.y;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPbr.x;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vEmit * uGlow;');
  };
  m.customProgramCacheKey = () => 'machine-merged';
  return m;
}

export function blendMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    roughness: 0.15,
    metalness: 0,
    side: THREE.DoubleSide,
  });
}

/** Merge the primitives of one node into an opaque and a blended geometry (attributes described above). */
export function mergeNode(node: THREE.Object3D) {
  const meshes: THREE.Mesh[] = [];
  if ((node as THREE.Mesh).isMesh) meshes.push(node as THREE.Mesh);
  else node.traverse((c) => c !== node && (c as THREE.Mesh).isMesh && meshes.push(c as THREE.Mesh));
  const opaque: THREE.BufferGeometry[] = [];
  const blend: THREE.BufferGeometry[] = [];
  let ao: THREE.Texture | null = null;
  for (const mesh of meshes) {
    const mat = mesh.material as THREE.MeshStandardMaterial;
    const g = new THREE.BufferGeometry();
    const pos = mesh.geometry.getAttribute('position');
    const n = pos.count;
    g.setAttribute('position', pos);
    g.setAttribute('normal', mesh.geometry.getAttribute('normal'));
    g.setAttribute(
      'uv',
      mesh.geometry.getAttribute('uv') ?? new THREE.BufferAttribute(new Float32Array(n * 2), 2),
    );
    g.setIndex(mesh.geometry.getIndex());
    const transparent = mat.transparent || mat.opacity < 1;
    const col = new Float32Array(n * (transparent ? 4 : 3));
    const pbr = new Float32Array(n * 3);
    const emit = new Float32Array(n * 3);
    const em = mat.emissive.clone().multiplyScalar(mat.emissiveIntensity);
    for (let i = 0; i < n; i++) {
      if (transparent) col.set([mat.color.r, mat.color.g, mat.color.b, mat.opacity], i * 4);
      else col.set([mat.color.r, mat.color.g, mat.color.b], i * 3);
      pbr.set([mat.metalness, mat.roughness, 0], i * 3);
      emit.set([em.r, em.g, em.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, transparent ? 4 : 3));
    g.setAttribute('aPbr', new THREE.BufferAttribute(pbr, 3));
    g.setAttribute('aEmit', new THREE.BufferAttribute(emit, 3));
    if (mat.aoMap && !ao) ao = mat.aoMap;
    (transparent ? blend : opaque).push(g);
  }
  return { opaque, blend, ao };
}
