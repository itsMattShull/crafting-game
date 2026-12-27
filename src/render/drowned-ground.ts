/**
 * The Drowned City's ground material: cobbled streets, the concrete ferry yard with its faded car lanes, silt and
 * dead weed over everything the water has covered, salt-bleached earth on the hills and pale sandstone on their
 * faces. As the zone is restored (`terraform`) the dry ground greens by itself: moss takes the silt and the earth and
 * creeps into the joints of the paving (grass tufts and flowers still come only from machines). Under the water the
 * floor is darkened by depth and lit by caustics.
 * Vertex attribute `aSurf` (sim/drowned-terrain.ts `drownedSurface`): street, paving, water bed, once flooded.
 */
import * as THREE from 'three';
import { DROWNED_LAYERS, loadTerrainTextures, makeDetailTexture } from './textures';
import { HAZE_MIN, HAZE_TOP_HIGH, HAZE_TOP_LOW } from './heightfog';
import { waterLevel, waterTime, type TerraformUniform } from './terrain';

let shared: { detail: THREE.Texture; pbr: ReturnType<typeof loadTerrainTextures> } | null = null;

/** The zone's ground maps (and the detail noise), loaded once. */
export function drownedTextures() {
  return (shared ??= {
    detail: makeDetailTexture(),
    pbr: loadTerrainTextures('drowned-city', DROWNED_LAYERS),
  });
}

/** `nearRect` makes the far-terrain variant, which skips the square where the detailed chunks are loaded. */
export function makeDrownedMaterial(
  terraform: TerraformUniform,
  nearRect?: THREE.Vector4,
): THREE.MeshStandardMaterial {
  const { detail, pbr } = drownedTextures();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
  mat.defines = nearRect ? { FAR_TERRAIN: '' } : {};
  mat.customProgramCacheKey = () => (nearRect ? 'drowned-far' : 'drowned-ground');
  mat.onBeforeCompile = (shader) => {
    if (nearRect) shader.uniforms.uNear = { value: nearRect };
    shader.uniforms.uTerraform = terraform;
    shader.uniforms.tDetail = { value: detail };
    shader.uniforms.tAlb = { value: pbr.albedo };
    shader.uniforms.tNrm = { value: pbr.normal };
    shader.uniforms.tOrm = { value: pbr.orm };
    shader.uniforms.uWaterY = waterLevel;
    shader.uniforms.uTime = waterTime;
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
        uniform float uTerraform; uniform sampler2D tDetail; uniform float uWaterY; uniform float uTime;
        uniform highp sampler2DArray tAlb; uniform highp sampler2DArray tNrm; uniform highp sampler2DArray tOrm;
        varying vec3 vWPos; varying vec3 vWNrm; varying vec4 vSurf;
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
        vec3 pNrm = vec3(0.0); float dRough = 0.9;
        bool hazed = false;
        #if defined(USE_FOG) && defined(FOG_EXP2)
        {
          float hzD = fogDensity * mix(1.0, ${HAZE_MIN.toFixed(3)}, smoothstep(${HAZE_TOP_LOW.toFixed(1)}, ${HAZE_TOP_HIGH.toFixed(1)}, vWPos.y));
          float hzZ = distance(vWPos, cameraPosition);
          hazed = hzD * hzD * hzZ * hzZ > 5.3;
        }
        #endif
        if (hazed) {
          diffuseColor.rgb *= vec3(0.3, 0.33, 0.27);
        } else {
        vec3 wn = normalize(vWNrm);
        float slope = 1.0 - wn.y;
        float big  = texture2D(tDetail, vWPos.xz * 0.0045).r;
        float mid  = texture2D(tDetail, vWPos.xz * 0.031 + 0.37).r;
        float fine = texture2D(tDetail, vWPos.xz * 0.37).r;
        float fine2 = texture2D(tDetail, vWPos.xz * 1.9 + 0.5).r;
        float t = uTerraform;
        float street = vSurf.x, paved = vSurf.y, bed = vSurf.z, flooded = vSurf.w;
        float dW = vWPos.y - uWaterY; // above the water now

        float wRock = smoothstep(0.12, 0.3, slope) * (1.0 - paved * 0.8);
        float flatW = 1.0 - wRock;
        float wPave = flatW * paved;
        float wStreet = flatW * (1.0 - paved) * street;
        float open = flatW * (1.0 - paved) * (1.0 - street);
        float wSilt = open * clamp(max(flooded, bed), 0.0, 1.0);
        float wEarth = open - wSilt;

        // healing spreads in patches, onto ground that is out of the water
        float patchN = big * 0.55 + mid * 0.45;
        float dry = smoothstep(0.05, 0.7, dW) * (1.0 - bed);
        float heal = smoothstep(0.0, 1.0, (t * 1.6 - patchN * 0.7 - 0.2) * 2.4) * dry;

        vec3 alb = vec3(0.0); vec2 rh = vec2(0.0);
        float gap = 0.0; // the paving's joints, where moss takes hold first
        vec2 uvT = vWPos.xz;
        vec3 c = vec3(0.0); float hgt = 0.0;
        #define PLANAR(W, L, SC, NK) c = vec3(0.0); hgt = 0.5; if (W > 0.004) { vec3 uvw = vec3(uvT * SC, float(L)); \
          vec3 a1 = texture(tAlb, uvw).rgb; vec3 a2 = texture(tAlb, vec3(mat2(0.82,-0.57,0.57,0.82) * uvT * SC * 0.21 + 0.3, float(L))).rgb; \
          c = a1 * clamp(0.62 + 0.38 * dot(a2, vec3(0.333)) / 0.2, 0.75, 1.25); \
          vec3 tn = texture(tNrm, uvw).xyz * 2.0 - 1.0; pNrm += W * NK * vec3(tn.x, 0.0, -tn.y); \
          vec3 o = texture(tOrm, uvw).xyz; rh += W * vec2(o.y, o.z); hgt = o.z; }
        PLANAR(wStreet, 0, 0.27, 0.9)
        vec3 cob = c; float cobH = hgt;
        PLANAR(wPave, 1, 0.16, 0.6)
        vec3 con = c; float conH = hgt;
        PLANAR(wSilt, 2, 0.21, 1.0)
        vec3 silt = c;
        PLANAR(wEarth, 5, 0.23, 1.0)
        vec3 earth = c;
        float mossW = clamp(wSilt + wEarth, 0.0, 1.0) * heal + (wStreet + wPave) * heal * 0.6;
        vec3 moss = vec3(0.0);
        if (mossW > 0.004) {
          vec3 uvw = vec3(uvT * 0.29, 3.0);
          moss = texture(tAlb, uvw).rgb;
          vec3 a2 = texture(tAlb, vec3(mat2(0.82,-0.57,0.57,0.82) * uvT * 0.05 + 0.3, 3.0)).rgb;
          moss *= clamp(0.6 + 2.2 * dot(a2, vec3(0.333)), 0.7, 1.35);
          // broad differences in the green: darker clover mats, straw-pale sedge
          float tone = texture2D(tDetail, vWPos.xz * 0.019 + 0.63).r;
          moss = mix(moss, moss * vec3(0.6, 0.78, 0.62), smoothstep(0.5, 0.65, tone));
          moss = mix(moss, vec3(dot(moss, vec3(0.333))) * vec3(1.9, 1.7, 0.8), smoothstep(0.62, 0.74, mid) * 0.5);
        }

        // ---- paving: joints green first, then moss laps over the edges of the stones ----
        float jointS = smoothstep(0.34, 0.18, cobH);
        float mossS = heal * clamp(jointS * 1.3 + smoothstep(0.62, 0.78, mid * 0.6 + fine * 0.4) * 0.75, 0.0, 1.0);
        // silt still lying in newly drained streets, thinning as the zone heals
        float siltOn = flooded * smoothstep(0.75, 0.15, t) * smoothstep(0.42, 0.62, mid * 0.7 + fine * 0.45);
        cob = mix(cob, vec3(0.16, 0.14, 0.095) * (0.75 + 0.5 * fine), siltOn * 0.85);
        cob = mix(cob, moss, mossS);
        alb += wStreet * cob;

        // the ferry yard's faded lane lines, west of the landing
        float lane = 0.0;
        #ifndef FAR_TERRAIN
        if (vWPos.x > -100.0 && vWPos.x < -14.0 && vWPos.z < 37.0 && vWPos.z > -41.0) {
          float zz = abs(fract((vWPos.z + 36.0) / 9.5 + 0.5) - 0.5) * 9.5;
          float dash = step(fract(vWPos.x / 7.0), 0.56);
          lane = smoothstep(0.26, 0.17, zz) * dash * (0.45 + 0.55 * smoothstep(0.3, 0.55, mid + fine2 * 0.3));
        }
        #endif
        con = mix(con, vec3(0.55, 0.43, 0.13), lane * 0.85);
        // a weathered kerb band along the quay edges and dark runoff stains
        con *= 0.85 + 0.3 * big;
        float jointC = smoothstep(0.19, 0.13, conH);
        con = mix(con, moss, heal * clamp(jointC + smoothstep(0.54, 0.68, mid * 0.45 + big * 0.3 + fine * 0.25) * 0.85, 0.0, 1.0));
        alb += wPave * con;

        // ---- silt and earth ----
        float weedy = smoothstep(0.58, 0.7, texture2D(tDetail, vWPos.xz * 0.047 + 0.21).r + (fine - 0.5) * 0.2);
        silt = mix(silt, silt * vec3(0.45, 0.6, 0.42), weedy * (1.0 - t * 0.6));
        silt *= 0.8 + 0.4 * big;
        silt = mix(silt, moss, heal);
        alb += wSilt * silt;
        earth *= 0.85 + 0.3 * big;
        earth = mix(earth, earth * vec3(0.7, 0.62, 0.55), smoothstep(0.55, 0.68, mid) * (1.0 - t));
        earth = mix(earth, moss, heal);
        alb += wEarth * earth;

        // ---- rock faces (triplanar) ----
        if (wRock > 0.004) {
          vec3 bw = pow(abs(wn), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
          #ifdef FAR_TERRAIN
          vec3 pr = vWPos * 0.012;
          #else
          vec3 pr = vWPos * 0.12;
          #endif
          vec3 face = texture(tAlb, vec3(pr.zy, 4.0)).rgb * bw.x + texture(tAlb, vec3(pr.xz, 4.0)).rgb * bw.y + texture(tAlb, vec3(pr.xy, 4.0)).rgb * bw.z;
          float band = texture2D(tDetail, vec2((vWPos.x + vWPos.z) * 0.005, vWPos.y * 0.07)).r;
          face *= 0.65 + 0.75 * band;
          face = mix(face, moss * 0.8 + face * 0.2, heal * smoothstep(0.45, 0.6, mid + (0.3 - slope)) * 0.7);
          alb += wRock * face;
          vec3 nX = texture(tNrm, vec3(pr.zy, 4.0)).xyz * 2.0 - 1.0, nY = texture(tNrm, vec3(pr.xz, 4.0)).xyz * 2.0 - 1.0, nZ = texture(tNrm, vec3(pr.xy, 4.0)).xyz * 2.0 - 1.0;
          pNrm += wRock * (vec3(0.0, nX.y, nX.x) * bw.x + vec3(nY.x, 0.0, -nY.y) * bw.y + vec3(nZ.x, nZ.y, 0.0) * bw.z);
          rh += wRock * vec2(0.85, 0.5);
        }
        dRough = clamp(rh.x, 0.45, 1.0);

        // ---- what the water has left ----
        // green-brown algae stain below the old high-water mark, fading as the zone heals
        float stain = smoothstep(0.8, -0.6, vWPos.y + (mid - 0.5) * 1.2) * (1.0 - smoothstep(0.35, 0.85, t));
        alb = mix(alb, alb * vec3(0.7, 0.8, 0.55), stain * 0.6);
        // wet ground just above the water
        float wet = smoothstep(0.9, 0.05, dW) * step(0.0, dW);
        alb *= 1.0 - wet * 0.38;
        dRough = mix(dRough, 0.3, wet);
        // under water: red light goes first, then the deep swallows it; caustics dance on the shallow floor
        float under = smoothstep(0.05, -0.3, dW);
        float dep = max(-dW, 0.0);
        alb *= mix(vec3(1.0), exp(-dep * vec3(0.32, 0.14, 0.12)), under);
        alb = mix(alb, mix(vec3(0.03, 0.055, 0.03), vec3(0.01, 0.09, 0.11), t), under * smoothstep(2.5, 14.0, dep) * 0.85);
        float c1 = texture2D(tDetail, vWPos.xz * 0.11 + vec2(uTime * 0.03, uTime * 0.02)).r;
        float c2 = texture2D(tDetail, vWPos.xz * 0.17 - vec2(uTime * 0.025, -uTime * 0.035)).r;
        float caus = pow(clamp(1.0 - abs(c1 + c2 - 1.0) * 2.4, 0.0, 1.0), 5.0);
        alb += vec3(0.4, 0.55, 0.45) * caus * under * exp(-dep * 0.4) * 0.28 * (0.5 + 0.5 * t);
        // a lapping line of scum and foam where the water meets the ground
        float lap = sin(uTime * 0.8 + big * 9.0) * 0.06 + 0.08;
        float foam = smoothstep(0.1, 0.0, abs(dW - lap)) * smoothstep(0.3, 0.7, texture2D(tDetail, vWPos.xz * 0.9 + vec2(uTime * 0.05, 0.0)).r + 0.2);
        alb = mix(alb, mix(vec3(0.5, 0.52, 0.4), vec3(0.85, 0.9, 0.92), t), foam * 0.7);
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
          vec3 pn = normalize(vWNrm + pNrm * 0.9);
          normal = normalize(normal + (mat3(viewMatrix) * (pn - normalize(vWNrm))));
        }
        #endif`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = clamp(dRough, 0.2, 1.0);',
      );
  };
  return mat;
}
