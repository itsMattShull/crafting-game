import type * as THREE from 'three';
import { waterLevel, type TerraformUniform } from './terrain';

/**
 * Vegetation "growth" shader hook shared by the visible materials and the AO normal pass, so hidden
 * (not-yet-grown) plants leave no ghost shadows. Per-instance attribute aThr encodes the mode:
 *   0..1  grows in once terraform passes the threshold
 *  -1..0  withers away once terraform passes |threshold|
 *   >1.5  always present
 */
export function injectGrow(
  shader: { uniforms: Record<string, THREE.IUniform>; vertexShader: string },
  terraform: TerraformUniform,
) {
  shader.uniforms.uTerraform = terraform;
  shader.uniforms.uWaterY = waterLevel;
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
      #ifdef USE_INSTANCING
      attribute float aThr;
      attribute float aSwap;
      #endif
      uniform float uTerraform;
      uniform float uWaterY;`,
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
      {
        float th = abs(aThr) * 0.85;
        float up = smoothstep(th, th + 0.15, uTerraform);
        float gv = aThr > 1.5 ? 1.0 : (aThr < 0.0 ? 1.0 - up : up);
        // sapling stages: aSwap > 0 fades the instance out once terraform passes it (the mature tree takes over)
        if (aSwap > 0.0) gv *= 1.0 - smoothstep(aSwap, aSwap + 0.1, uTerraform);
        // plants and props below the water surface disappear (the lake rises with restoration)
        gv *= step(uWaterY + 0.15, instanceMatrix[3][1]);
        transformed *= gv;
      }
      #endif`,
    );
}
