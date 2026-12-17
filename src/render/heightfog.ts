import * as THREE from 'three';

/**
 * Height-aware haze. The Dust Basin's dust hangs low: the basin floor fades into it within a couple of hundred
 * metres, but anything that stands high (the mountain rim, the ridge's crest) rises out of it and stays readable
 * from far away. Patches three's shared fog chunks once, before any material compiles, so terrain, rocks and trees
 * on a slope all fade the same way. Only exponential fog (FogExp2, what the game uses) is changed.
 */
export const HAZE_TOP_LOW = 14; // metres above sea level where the haze starts to thin
export const HAZE_TOP_HIGH = 170; // ...and where it is at its thinnest
export const HAZE_MIN = 0.075; // fog density multiplier high up

let done = false;
export function installHeightFog(): void {
  if (done) return;
  done = true;
  const C = THREE.ShaderChunk as unknown as Record<string, string>;
  C.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth;
  varying float vFogWorldY;
#endif
`;
  // world height from the view-space position: the view matrix is a rigid transform, so its inverse is the transpose
  C.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorldY = dot( viewMatrix[ 1 ].xyz, mvPosition.xyz - viewMatrix[ 3 ].xyz );
#endif
`;
  C.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying float vFogWorldY;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif
`;
  C.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogD = fogDensity * mix( 1.0, ${HAZE_MIN.toFixed(3)}, smoothstep( ${HAZE_TOP_LOW.toFixed(1)}, ${HAZE_TOP_HIGH.toFixed(1)}, vFogWorldY ) );
    float fogFactor = 1.0 - exp( - fogD * fogD * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif
`;
}
