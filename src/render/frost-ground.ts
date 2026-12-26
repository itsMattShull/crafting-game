/**
 * Frost Spine's ground material: wind-packed snow over frozen gravel, sea and river ice, glacier ice and dark
 * rock. As the zone thaws (`terraform`), the snow draws back from the low coast first, the bare ground turns wet and
 * then green with tundra, the leads between the floes open and melt pools form; the heights keep their snow.
 * Vertex attribute `aSurf` (see sim/frost-terrain.ts `frostSurface`): sea ice, lead, river, glacier ice.
 */
import * as THREE from 'three';
import { FROST_LAYERS, loadTerrainTextures, makeDetailTexture } from './textures';
import { HAZE_MIN, HAZE_TOP_HIGH, HAZE_TOP_LOW } from './heightfog';
import type { TerraformUniform } from './terrain';

let shared: { detail: THREE.Texture; pbr: ReturnType<typeof loadTerrainTextures> } | null = null;

/** The zone's ground maps (and the detail noise), loaded once and shared with the props. */
export function frostTextures() {
  return (shared ??= { detail: makeDetailTexture(), pbr: loadTerrainTextures('frost-spine', FROST_LAYERS) });
}

/**
 * The colour and wind ripples of lying snow by world position, shared with the drift mounds (render/frost-props.ts)
 * so their feathered edges disappear into the ground. Needs `uniform sampler2D tDetail`.
 */
export const FROST_SNOW_GLSL = /* glsl */ `
  // cool blue in the broad hollows, a little warmer on the crests, with faint darker wind streaks
  vec3 snowTint(vec2 p) {
    float mid = texture2D(tDetail, p * 0.031 + 0.37).r;
    float wind = texture2D(tDetail, vec2(p.x * 0.011, p.y * 0.052) + 0.13).r;
    vec3 tint = mix(vec3(0.84, 0.91, 1.02), vec3(1.02, 1.01, 0.99), smoothstep(0.3, 0.7, mid * 0.6 + wind * 0.4));
    return tint * (0.93 + 0.14 * smoothstep(0.35, 0.65, texture2D(tDetail, vec2(p.x * 0.05, p.y * 0.33)).r));
  }
  // slope of the sastrugi across the wind
  vec3 snowRipple(vec2 p) {
    float e = 0.09;
    #define RIP(q) texture2D(tDetail, vec2((q).x * 0.045 + (q).y * 0.012, (q).y * 0.27)).r
    float h0 = RIP(p);
    return vec3(-(RIP(p + vec2(e, 0.0)) - h0), 0.0, -(RIP(p + vec2(0.0, e)) - h0)) * (0.11 / e);
  }`;

/** `nearRect` makes the far-terrain variant, which skips the square where the detailed chunks are loaded. */
export function makeFrostMaterial(
  terraform: TerraformUniform,
  nearRect?: THREE.Vector4,
): THREE.MeshStandardMaterial {
  const { detail, pbr } = frostTextures();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0 });
  mat.defines = nearRect ? { FAR_TERRAIN: '' } : {};
  mat.customProgramCacheKey = () => (nearRect ? 'frost-far' : 'frost-ground');
  mat.onBeforeCompile = (shader) => {
    if (nearRect) shader.uniforms.uNear = { value: nearRect };
    shader.uniforms.uTerraform = terraform;
    shader.uniforms.tDetail = { value: detail };
    shader.uniforms.tAlb = { value: pbr.albedo };
    shader.uniforms.tNrm = { value: pbr.normal };
    shader.uniforms.tOrm = { value: pbr.orm };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec4 aSurf;\nvarying vec4 vSurf;\nvarying vec3 vWPos;\nvarying vec3 vWNrm;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvWNrm = normal;\nvSurf = aSurf;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTerraform; uniform sampler2D tDetail;
        uniform highp sampler2DArray tAlb; uniform highp sampler2DArray tNrm; uniform highp sampler2DArray tOrm;
        varying vec3 vWPos; varying vec3 vWNrm; varying vec4 vSurf;
        ${FROST_SNOW_GLSL}
        #ifdef FAR_TERRAIN
        uniform vec4 uNear;
        #endif`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #ifdef FAR_TERRAIN
        if (vWPos.x > uNear.x && vWPos.x < uNear.z && vWPos.z > uNear.y && vWPos.z < uNear.w) discard;
        #endif
        vec3 pNrm = vec3(0.0); float fRough = 0.75; float fSnow = 0.0;
        bool hazed = false;
        #if defined(USE_FOG) && defined(FOG_EXP2)
        {
          float hzD = fogDensity * mix(1.0, ${HAZE_MIN.toFixed(3)}, smoothstep(${HAZE_TOP_LOW.toFixed(1)}, ${HAZE_TOP_HIGH.toFixed(1)}, vWPos.y));
          float hzZ = distance(vWPos, cameraPosition);
          hazed = hzD * hzD * hzZ * hzZ > 5.3;
        }
        #endif
        if (hazed) {
          diffuseColor.rgb *= vec3(0.6, 0.66, 0.74);
        } else {
        vec3 wn = normalize(vWNrm);
        float slope = 1.0 - wn.y;
        float big  = texture2D(tDetail, vWPos.xz * 0.0045).r;
        float mid  = texture2D(tDetail, vWPos.xz * 0.031 + 0.37).r;
        float fine = texture2D(tDetail, vWPos.xz * 0.37).r;
        float fine2 = texture2D(tDetail, vWPos.xz * 1.9 + 0.5).r;
        // wind blows east: features stretched along x
        float wind = texture2D(tDetail, vec2(vWPos.x * 0.011, vWPos.z * 0.052) + 0.13).r;
        float t = uTerraform;
        float sea = vSurf.x, lead = vSurf.y, river = vSurf.z, glac = vSurf.w;

        // ---- where the snow lies ----
        float high = smoothstep(5.0, 60.0, vWPos.y);
        // > 0: snow holds here. Low, shore-side ground loses it first; the heights keep it
        float hold = 0.34 + high * 0.78 + (big - 0.5) * 0.55 + (mid - 0.5) * 0.5 + (fine - 0.5) * 0.08 - t * 1.12;
        float snow = smoothstep(-0.035, 0.045, hold);
        // wind-scoured patches of bare frozen ground on the flats
        float scour = smoothstep(0.57, 0.68, mid * 0.55 + big * 0.3 + wind * 0.15) * (1.0 - high * 0.8);
        snow *= 1.0 - scour * 0.8 * (1.0 - smoothstep(0.02, 0.1, slope));
        // drifts that outlast the thaw, lying in long streaks
        float linger = smoothstep(0.6, 0.66, texture2D(tDetail, vec2(vWPos.x * 0.008, vWPos.z * 0.019) + 0.55).r + (fine - 0.5) * 0.1);
        snow = max(snow, linger * smoothstep(0.35, 0.7, t) * (0.9 - 0.35 * smoothstep(0.75, 1.0, t)));
        // steep faces shed it (distant mountains keep more in their gullies)
        float shed = 0.17 + high * 0.1 + (fine - 0.5) * 0.12 + (mid - 0.5) * 0.14;
        snow *= 1.0 - smoothstep(shed, shed + 0.14, slope);

        // glacier: bare blue ice with drifts lying over it
        float gSnow = smoothstep(0.45, 0.6, wind * 0.55 + big * 0.45 + (mid - 0.5) * 0.3 - t * 0.12);
        snow = mix(snow, gSnow * (1.0 - smoothstep(0.1, 0.24, slope)), glac);
        // sea ice: snow blown into long tongues; none in the leads
        float thawSea = smoothstep(0.25, 0.75, t);
        float seaSnow = smoothstep(0.5, 0.6, wind * 0.7 + mid * 0.3 - t * 0.28) * (1.0 - smoothstep(0.08, 0.35, lead));
        float ridge = sea * smoothstep(0.25, 1.4, vWPos.y);
        snow = mix(snow, seaSnow, sea * (1.0 - ridge));
        float riverThaw = smoothstep(0.3, 0.45, t);
        snow = mix(snow, smoothstep(0.55, 0.66, wind * 0.7 + mid * 0.3) * (1.0 - riverThaw), river);
        fSnow = snow;

        // ---- what shows where it does not ----
        float steep = smoothstep(0.17, 0.34, slope);
        float ledgeIce = max(glac, ridge);
        float wFace = steep * (1.0 - sea * (1.0 - ridge));
        float flatW = 1.0 - wFace;
        float iceAmt = max(max(sea, glac), river * (1.0 - riverThaw));
        float patchN = big * 0.55 + mid * 0.45;
        float heal = smoothstep(0.0, 1.0, (t * 1.6 - patchN * 0.7 - 0.42) * 2.4);
        // bare stone keeps breaking through the green
        heal *= 1.0 - 0.85 * smoothstep(0.55, 0.64, texture2D(tDetail, vWPos.xz * 0.043 + 0.47).r + (fine - 0.5) * 0.12);
        heal *= (1.0 - smoothstep(0.2, 0.36, slope)) * (1.0 - smoothstep(30.0, 70.0, vWPos.y) * 0.8) * (1.0 - river);
        float wSnow = snow * flatW;
        float wIce = (1.0 - snow) * flatW * iceAmt;
        float ground = (1.0 - snow) * flatW * (1.0 - iceAmt);
        float wTundra = ground * heal;
        float wGravel = ground * (1.0 - heal);

        vec3 alb = vec3(0.0); vec2 rh = vec2(0.0);
        vec2 uvT = vWPos.xz;
        // two scales of each map break up the tiling
        #define PLANAR(W, L, SC, NK) if (W > 0.004) { vec3 uvw = vec3(uvT * SC, float(L)); \
          vec3 a1 = texture(tAlb, uvw).rgb; vec3 a2 = texture(tAlb, vec3(mat2(0.82,-0.57,0.57,0.82) * uvT * SC * 0.19 + 0.3, float(L))).rgb; \
          c = a1 * clamp(0.45 + 0.55 * dot(a2, vec3(0.333)) / max(mean, 0.02), 0.7, 1.3); \
          vec3 tn = texture(tNrm, uvw).xyz * 2.0 - 1.0; pNrm += W * NK * vec3(tn.x, 0.0, -tn.y); \
          vec3 o = texture(tOrm, uvw).xyz; rh += W * vec2(o.y, o.z); }
        vec3 c = vec3(0.0); float mean = 0.62;
        PLANAR(wSnow, 0, 0.13, 0.8)
        alb += wSnow * c * snowTint(vWPos.xz);
        c = vec3(0.0); mean = 0.3;
        PLANAR(wIce, 1, 0.085, 0.6)
        vec3 iceC = c;
        // old glacier ice is paler and greener than the sea's
        iceC = mix(iceC, iceC * vec3(1.2, 1.32, 1.3) + 0.03, glac);
        c = vec3(0.0); mean = 0.08;
        PLANAR(wTundra, 3, 0.3, 1.0)
        // tundra is a patchwork: sedge gone to straw, lichen crusts, peat hollows and ribs of bare stone
        float straw = smoothstep(0.45, 0.62, texture2D(tDetail, vWPos.xz * 0.017 + 0.19).r);
        float peat = smoothstep(0.55, 0.66, texture2D(tDetail, vWPos.xz * 0.027 + 0.83).r);
        vec3 tun = c * 1.15;
        tun = mix(tun, vec3(dot(tun, vec3(0.333))) * vec3(1.9, 1.45, 0.72), straw * 0.75);
        tun = mix(tun, tun * vec3(0.55, 0.5, 0.45), peat);
        tun = mix(tun, vec3(0.19, 0.2, 0.13) * (0.7 + fine2), smoothstep(0.6, 0.72, texture2D(tDetail, vWPos.xz * 0.11 + 0.31).r) * 0.7);
        alb += wTundra * tun;
        c = vec3(0.0); mean = 0.14;
        PLANAR(wGravel, 4, 0.24, 1.0)
        vec3 gravC = c;
        // ---- thaw detail ----
        // just-bared ground is dark and wet; drier and browner further from the snow's edge
        float wet = smoothstep(-0.3, -0.02, hold) * (1.0 - snow) * smoothstep(0.02, 0.12, t);
        gravC = mix(gravC, gravC * vec3(1.05, 0.86, 0.68), smoothstep(0.1, 0.5, t));
        gravC *= 1.0 - wet * 0.45;
        alb += wGravel * gravC;
        // rimed frozen ground before the thaw
        alb += wGravel * (1.0 - smoothstep(0.0, 0.25, t)) * vec3(0.05, 0.065, 0.085) * smoothstep(0.4, 0.75, fine2);

        // leads: black new ice between the floes, open dark water once they thaw
        float leadK = smoothstep(0.2, 0.75, lead) * sea;
        iceC = mix(iceC, mix(vec3(0.012, 0.045, 0.07), vec3(0.008, 0.03, 0.045), thawSea) * (0.8 + 0.4 * mid), leadK);
        // melt pools standing on the floes, and dirty rot along their edges
        float pool = smoothstep(0.6, 0.66, texture2D(tDetail, vWPos.xz * 0.045 + 0.6).r + (mid - 0.5) * 0.25) * sea * thawSea * (1.0 - leadK);
        iceC = mix(iceC, vec3(0.03, 0.17, 0.2), pool * 0.85);
        alb += wIce * iceC;

        // ---- steep faces: rock, or blue ice on the glacier, the ice cliffs and the pressure ridge ----
        if (wFace > 0.004) {
          vec3 bw = pow(abs(wn), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
          float L = ledgeIce > 0.5 ? 1.0 : 2.0; // texture layer: ice or rock
          #ifdef FAR_TERRAIN
          vec3 pr = vWPos * 0.0085;
          #else
          vec3 pr = vWPos * (L < 1.5 ? 0.075 : 0.11);
          #endif
          vec3 aX = texture(tAlb, vec3(pr.zy, L)).rgb, aY = texture(tAlb, vec3(pr.xz, L)).rgb, aZ = texture(tAlb, vec3(pr.xy, L)).rgb;
          vec3 face = aX * bw.x + aY * bw.y + aZ * bw.z;
          // beds of older and younger ice, or strata in the rock
          float band = texture2D(tDetail, vec2((vWPos.x + vWPos.z) * 0.006, vWPos.y * 0.09)).r;
          float drip = texture2D(tDetail, vec2((vWPos.x - vWPos.z) * 0.21, vWPos.y * 0.012)).r;
          if (L < 1.5) {
            face = face * (0.75 + 0.7 * band) * vec3(0.95, 1.1, 1.14) + 0.02;
            face = mix(face, vec3(0.55, 0.68, 0.76), smoothstep(0.55, 0.75, drip) * 0.55);
          } else {
            face *= 0.62 + 0.8 * band;
          }
          #ifdef FAR_TERRAIN
          // gullies and buttresses on the ranges
          float gully = texture2D(tDetail, vec2((vWPos.x - vWPos.z) * 0.009, vWPos.y * 0.0022)).r;
          face *= 0.6 + 0.85 * gully;
          face = mix(face, vec3(0.62, 0.69, 0.78), smoothstep(0.56, 0.66, gully + (mid - 0.5) * 0.3) * (1.0 - t * 0.7));
          #endif
          // snow caught on ledges: short broken shelves, tilted and warped so they never rule lines across a face
          vec2 shelf = vec2((vWPos.x + vWPos.z) * 0.052, vWPos.y * 0.13 + (vWPos.x - vWPos.z) * 0.016 + mid * 1.1);
          float ledge = smoothstep(0.57, 0.7, texture2D(tDetail, shelf + 0.4).r + (fine - 0.5) * 0.3);
          ledge *= smoothstep(0.02, 0.16, hold + 0.2) * (1.0 - smoothstep(0.55, 0.75, slope));
          face = mix(face, vec3(0.66, 0.72, 0.8), ledge);
          alb += wFace * face;
          vec3 nX = texture(tNrm, vec3(pr.zy, L)).xyz * 2.0 - 1.0, nY = texture(tNrm, vec3(pr.xz, L)).xyz * 2.0 - 1.0, nZ = texture(tNrm, vec3(pr.xy, L)).xyz * 2.0 - 1.0;
          pNrm += wFace * (vec3(0.0, nX.y, nX.x) * bw.x + vec3(nY.x, 0.0, -nY.y) * bw.y + vec3(nZ.x, nZ.y, 0.0) * bw.z);
          rh += wFace * vec2(L < 1.5 ? 0.35 : 0.85, 0.5);
        }
        float wsum = max(wSnow + wIce + wTundra + wGravel + wFace, 0.001);
        alb /= wsum; rh /= wsum;
        fRough = rh.x;
        fRough = mix(fRough, 0.06, max(leadK * (wIce / wsum), pool * (wIce / wsum)));
        fRough = mix(fRough, 0.35, wet * (wGravel / wsum));
        // glints in the snow, only near enough to resolve
        float spark = step(0.982, fract(sin(dot(floor(vWPos.xz * 22.0), vec2(12.9898, 78.233))) * 43758.5453));
        spark *= 1.0 - smoothstep(6.0, 26.0, distance(vWPos, cameraPosition));
        alb += vec3(0.5, 0.55, 0.62) * spark * fSnow;
        // broad light and shade so far ground does not read as one flat tone
        alb *= 0.9 + 0.2 * big;
        diffuseColor.rgb *= alb;
        }
        `,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        #ifndef FAR_TERRAIN
        if (!hazed) {
          // wind ripples (sastrugi) across the snow
          vec3 pn = normalize(vWNrm + snowRipple(vWPos.xz) * fSnow + pNrm * 0.9);
          normal = normalize(normal + (mat3(viewMatrix) * (pn - normalize(vWNrm))));
        }
        #endif`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = clamp(fRough, 0.06, 1.0);',
      );
  };
  return mat;
}
