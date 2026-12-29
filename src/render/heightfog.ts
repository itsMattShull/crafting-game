import * as THREE from 'three';
import { ALGAE_GLSL, ALGAE_SPOTS, algaeSpots } from './algae';

/**
 * Height-aware haze. The Dust Basin's dust hangs low: the basin floor fades into it within a couple of hundred
 * metres, but anything that stands high (the mountain rim, the ridge's crest) rises out of it and stays readable
 * from far away. Patches three's shared fog chunks once, before any material compiles, so terrain, rocks and trees
 * on a slope all fade the same way. Only exponential fog (FogExp2, what the game uses) is changed.
 */
export const HAZE_TOP_LOW = 14; // metres above sea level where the haze starts to thin
export const HAZE_TOP_HIGH = 170; // ...and where it is at its thinnest
export const HAZE_MIN = 0.075; // fog density multiplier high up

/** A Frost Spine surge's snow storm, 0..1: far things that normally show through the haze are lost in it too. */
export const stormFog = { value: 0 };
/** The height part of the fog at world height y (as the shader works it out). */
export function hazeAt(y: number): number {
  const k = Math.min(1, Math.max(0, (y - HAZE_TOP_LOW) / (HAZE_TOP_HIGH - HAZE_TOP_LOW)));
  return 1 + (HAZE_MIN - 1) * k * k * (3 - 2 * k);
}

/** How much of the haze an Algae Tower's clear air removes along the part of a view ray inside it. */
const ALGAE_CLEAR = 0.85;

let done = false;
export function installHeightFog(): void {
  if (done) return;
  done = true;
  // Algae Towers' clear air (render/algae.ts): every built-in material gets the shared tower list
  for (const lib of Object.values(THREE.ShaderLib)) lib.uniforms.uAlgae = algaeSpots;
  const C = THREE.ShaderChunk as unknown as Record<string, string>;
  C.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth;
  varying float vFogWorldY;
  varying vec2 vFogWorldXZ;
#endif
`;
  // world height from the view-space position: the view matrix is a rigid transform, so its inverse is the transpose
  C.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorldY = dot( viewMatrix[ 1 ].xyz, mvPosition.xyz - viewMatrix[ 3 ].xyz );
  vFogWorldXZ = vec2( dot( viewMatrix[ 0 ].xyz, mvPosition.xyz - viewMatrix[ 3 ].xyz ), dot( viewMatrix[ 2 ].xyz, mvPosition.xyz - viewMatrix[ 3 ].xyz ) );
#endif
`;
  // uAlgae and its helpers are declared for every material, fogged or not, so the ground and rock shaders can use them
  C.fog_pars_fragment = /* glsl */ `
uniform vec4 uAlgae[ ${ALGAE_SPOTS} ];
${ALGAE_GLSL}
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying float vFogWorldY;
  varying vec2 vFogWorldXZ;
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
    // clear air around Algae Towers: the part of the ray inside a tower's radius carries far less dust
    vec2 fogCamXZ = vec2( - dot( viewMatrix[ 0 ].xyz, viewMatrix[ 3 ].xyz ), - dot( viewMatrix[ 2 ].xyz, viewMatrix[ 3 ].xyz ) );
    float fogDepthA = vFogDepth * ( 1.0 - ${ALGAE_CLEAR.toFixed(2)} * algaeClear( fogCamXZ, vFogWorldXZ ) );
    float fogFactor = 1.0 - exp( - fogD * fogD * fogDepthA * fogDepthA );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif
`;
}
