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
