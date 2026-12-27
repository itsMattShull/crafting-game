import * as THREE from 'three';
import {
  CHUNK_SIZE,
  buildChunkMesh,
  chunkMeshSteps,
  chunkOrigin,
  heightAt,
  surfaceWriter,
  type ChunkMeshData,
  type HeightFn,
} from '../sim/terrain';
import { DUST_BASIN_LAYERS, makeDetailTexture, loadTerrainTextures } from './textures';
import { makeFrostMaterial } from './frost-ground';
import { activeZone } from '../sim/zone';
import { makeDrownedMaterial } from './drowned-ground';
import { HAZE_MIN, HAZE_TOP_HIGH, HAZE_TOP_LOW } from './heightfog';
import { Vegetation } from './vegetation';
import { FrostProps } from './frost-props';
import { DrownedProps } from './drowned-props';
import type { PropSolid } from './rocks';

export interface TerraformUniform {
  value: number;
}
/** Current water surface height; the terrain darkens to wet sand around it. */
export const waterLevel: TerraformUniform = { value: -100 };
/** Seconds, for shoreline foam and lake-bed caustics (set by the water each frame). */
export const waterTime: TerraformUniform = { value: 0 };

let shared: { detail: THREE.Texture; pbr: ReturnType<typeof loadTerrainTextures> } | null = null;
/**
 * The ground material. `nearRect` (x0, z0, x1, z1) makes the far-terrain variant: it skips the square where the
 * detailed chunks are loaded.
 */
function makeTerrainMaterial(
  terraform: TerraformUniform,
  nearRect?: THREE.Vector4,
): THREE.MeshStandardMaterial {
  shared ??= { detail: makeDetailTexture(), pbr: loadTerrainTextures('dust-basin', DUST_BASIN_LAYERS) };
  const { detail, pbr } = shared;
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  if (nearRect) {
    mat.defines = { FAR_TERRAIN: '' };
    mat.customProgramCacheKey = () => 'far-terrain';
  }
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
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvWNrm = normal;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTerraform; uniform sampler2D tDetail; uniform float uWaterY; uniform float uTime;
        uniform highp sampler2DArray tAlb; uniform highp sampler2DArray tNrm; uniform highp sampler2DArray tOrm;
        varying vec3 vWPos; varying vec3 vWNrm;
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
        vec3 pNrm = vec3(0.0); vec2 pRH = vec2(0.92, 0.0); float algA = 0.0;
        // ground lost in the haze (same height-aware fog as heightfog.ts) skips the texture work: it shows as fog
        bool hazed = false;
        #if defined(USE_FOG) && defined(FOG_EXP2)
        {
          float hzD = fogDensity * mix(1.0, ${HAZE_MIN.toFixed(3)}, smoothstep(${HAZE_TOP_LOW.toFixed(1)}, ${HAZE_TOP_HIGH.toFixed(1)}, vWPos.y));
          float hzZ = distance(vWPos, cameraPosition);
          hazed = hzD * hzD * hzZ * hzZ > 5.3; // fog above 99.5%
        }
        #endif
        if (hazed) {
          diffuseColor.rgb *= vec3(0.45, 0.33, 0.22);
        } else {
        vec3 wn = normalize(vWNrm);
        float slope = 1.0 - wn.y;
        float big  = texture2D(tDetail, vWPos.xz * 0.0045).r;
        float mid  = texture2D(tDetail, vWPos.xz * 0.031 + 0.37).r;
        float fine = texture2D(tDetail, vWPos.xz * 0.37).r;
        float fine2 = texture2D(tDetail, vWPos.xz * 1.9 + 0.5).r;

        // ruined: pale dust, cracked clay, charcoal rock
        vec3 dust  = mix(vec3(0.46, 0.34, 0.24), vec3(0.62, 0.50, 0.37), mid);
        vec3 clay  = vec3(0.30, 0.21, 0.16);
        vec3 rockC = mix(vec3(0.21, 0.19, 0.18), vec3(0.36, 0.32, 0.29), fine);
        vec3 ruined = mix(dust, clay, smoothstep(0.35, 0.8, big) * 0.6);
        ruined *= 0.82 + 0.36 * fine2;
        ruined = mix(ruined, rockC, smoothstep(0.16, 0.36, slope));

        // restored: moss, lush grass, dark soil on slopes, rock on cliffs
        vec3 grassA = vec3(0.13, 0.30, 0.07);
        vec3 grassB = vec3(0.30, 0.45, 0.12);
        vec3 grass  = mix(grassA, grassB, mid) * (0.8 + 0.4 * fine2);
        vec3 soil   = vec3(0.19, 0.14, 0.09);
        vec3 green = mix(grass, soil, smoothstep(0.2, 0.34, slope));
        green = mix(green, rockC * 1.1, smoothstep(0.38, 0.55, slope));

        // healing spreads in patches: low-noise areas green first
        float patchN = big * 0.55 + mid * 0.45;
        float heal = smoothstep(0.0, 1.0, (uTerraform * 1.5 - patchN * 0.6 - 0.15) * 2.2);
        heal *= 1.0 - smoothstep(0.30, 0.5, slope);
        vec3 albedo = mix(ruined, green, heal);

        // ---- PBR layers (dust, clay, rock, grass, soil) ----
        // layer weights: ruined = dust/clay by low-frequency noise, rock on slopes;
        // restored = grass/soil, rock on cliffs. Healing fades dust/clay into grass/soil.
        float wRock = smoothstep(0.14, 0.34, slope);
        float flatW = 1.0 - wRock;
        float clayAmt = smoothstep(0.35, 0.75, big);
        float soilAmt = smoothstep(0.12, 0.3, slope) * 0.8 + smoothstep(0.55, 0.85, 1.0 - mid) * 0.35;
        float wDust  = flatW * (1.0 - heal) * (1.0 - clayAmt);
        float wClay  = flatW * (1.0 - heal) * clayAmt;
        float wGrass = flatW * heal * (1.0 - soilAmt);
        float wSoil  = flatW * heal * soilAmt;
        float wsum = wDust + wClay + wGrass + wSoil + wRock + 1e-4;
        wDust /= wsum; wClay /= wsum; wGrass /= wsum; wSoil /= wsum; wRock /= wsum;

        vec3 pAlb = vec3(0.0); pNrm = vec3(0.0); pRH = vec2(0.0);
        vec2 uvT = vWPos.xz;
        // planar layers (top-down projection)
        #define PLANAR(W, L, SC) if (W > 0.004) { vec3 uvw = vec3(uvT * SC, float(L)); \
          vec3 a1 = texture(tAlb, uvw).rgb; vec3 a2 = texture(tAlb, vec3(mat2(0.82,-0.57,0.57,0.82) * uvT * SC * 0.17 + 0.3, float(L))).rgb; \
          pAlb += W * a1 * (0.55 + 0.9 * dot(a2, vec3(0.33))); \
          vec3 tn = texture(tNrm, uvw).xyz * 2.0 - 1.0; pNrm += W * vec3(tn.x, 0.0, -tn.y); \
          vec3 o = texture(tOrm, uvw).xyz; pRH += W * vec2(o.y, o.z); }
        PLANAR(wDust, 0, 0.21)
        PLANAR(wClay, 1, 0.17)
        PLANAR(wGrass, 3, 0.31)
        PLANAR(wSoil, 4, 0.25)
        // triplanar rock (cliffs)
        if (wRock > 0.004) {
          vec3 bw = pow(abs(wn), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
          vec3 pr = vWPos * 0.13;
          vec3 aX = texture(tAlb, vec3(pr.zy, 2.0)).rgb, aY = texture(tAlb, vec3(pr.xz, 2.0)).rgb, aZ = texture(tAlb, vec3(pr.xy, 2.0)).rgb;
          pAlb += wRock * (aX * bw.x + aY * bw.y + aZ * bw.z);
          vec3 nX = texture(tNrm, vec3(pr.zy, 2.0)).xyz * 2.0 - 1.0, nY = texture(tNrm, vec3(pr.xz, 2.0)).xyz * 2.0 - 1.0, nZ = texture(tNrm, vec3(pr.xy, 2.0)).xyz * 2.0 - 1.0;
          pNrm += wRock * (vec3(0.0, nX.y, nX.x) * bw.x + vec3(nY.x, 0.0, -nY.y) * bw.y + vec3(nZ.x, nZ.y, 0.0) * bw.z);
          vec3 oX = texture(tOrm, vec3(pr.zy, 2.0)).xyz, oY = texture(tOrm, vec3(pr.xz, 2.0)).xyz, oZ = texture(tOrm, vec3(pr.xy, 2.0)).xyz;
          vec3 oM = oX * bw.x + oY * bw.y + oZ * bw.z;
          pRH += wRock * vec2(oM.y, oM.z);
        }
        // macro variation (breaks tiling) and colour grading toward the existing palette
        float macro = 0.7 + 0.6 * mix(big, mid, 0.5);
        // pebbles, wind streaks and pale/dark patches so the ground reads at mid distance
        float peb = smoothstep(0.80, 0.9, fine2) * (1.0 - heal);
        float streak = texture2D(tDetail, vec2(vWPos.x * 0.0035, vWPos.z * 0.06)).r;
        float patchV = texture2D(tDetail, vWPos.xz * 0.011 + 0.71).r;
        vec3 ground = pAlb * macro * 2.4;
        ground *= 0.6 + 0.8 * patchV;
        ground = mix(ground, ground * vec3(1.45, 1.2, 0.92), smoothstep(0.5, 0.8, streak) * (1.0 - heal) * flatW);
        ground = mix(ground, vec3(0.085, 0.07, 0.06) + fine * 0.07, peb * 0.75);
        // brighter, warmer sand on the dead basin floor (Matt, 2026-12-17): same pattern, golden-orange instead of
        // dull red-brown; the rock on slopes and the healed ground keep their colours
        ground *= mix(vec3(1.0), vec3(1.58, 1.6, 0.72), (wDust + wClay) * (1.0 - heal));
        albedo = mix(albedo, ground, 0.9);
        // Algae Tower crust (render/algae.ts): a damp, dark green-teal film. Its edge is ragged (noise-warped), it
        // breaks into islands near the edge and fills in towards the tower, and the ground's grain shows through.
        {
          vec2 warp = (vec2(mid, texture2D(tDetail, vWPos.xz * 0.05 + 0.21).r) - 0.5) * 7.0;
          float inside = algaeInside(vWPos.xz + warp);
          if (inside > -1.0) {
            float n = mid * 0.4 + fine * 0.4 + fine2 * 0.2;
            float deep = smoothstep(-1.0, 7.0, inside);
            float crust = smoothstep(0.66 - deep * 0.28, 0.72 - deep * 0.28, n);
            crust *= 1.0 - smoothstep(0.4, 0.7, slope) * 0.7;
            crust *= smoothstep(uWaterY + 0.05, uWaterY + 0.5, vWPos.y);
            float lum = dot(albedo, vec3(0.333));
            float tone = texture2D(tDetail, vWPos.xz * 0.21 + 0.6).r;
            float wet = texture2D(tDetail, vWPos.xz * 0.09 + 0.33).r;
            vec3 crustC = mix(vec3(0.03, 0.075, 0.05), vec3(0.075, 0.17, 0.09), tone);
            crustC = mix(crustC, vec3(0.035, 0.14, 0.13), smoothstep(0.5, 0.8, big) * 0.7);
            crustC = mix(crustC, vec3(0.19, 0.23, 0.08), smoothstep(0.8, 0.94, fine2) * 0.5);
            // darker, wetter blotches where the film is thickest
            crustC *= mix(1.0, 0.5, smoothstep(0.45, 0.75, wet) * deep);
            crustC *= 0.85 + 0.3 * mid;
            crustC *= 0.8 + 0.4 * clamp(lum * 1.8, 0.0, 1.0);
            // thin, half-dry film where it is just arriving
            float a = crust * mix(0.7, 0.95, deep);
            albedo = mix(albedo, crustC, a);
            algA = a;
            pRH.x = mix(pRH.x, 0.45, a * 0.85);
          }
        }
        // wet sand / mud shoreline and a pale sandy lake bed
        float shore = smoothstep(uWaterY + 1.4, uWaterY + 0.1, vWPos.y);
        albedo = mix(albedo, vec3(0.2, 0.17, 0.12) * (0.8 + 0.4 * fine), shore * 0.85);
        albedo = mix(albedo, vec3(0.28, 0.25, 0.18), smoothstep(uWaterY, uWaterY - 0.5, vWPos.y) * 0.8);
        if (uWaterY > -50.0) {
          float dW = vWPos.y - uWaterY; // > 0 above the surface
          float under = smoothstep(0.05, -0.3, dW);
          // caustics on the lake bed: two drifting noise layers, bright where they cross
          float c1 = texture2D(tDetail, vWPos.xz * 0.11 + vec2(uTime * 0.03, uTime * 0.02)).r;
          float c2 = texture2D(tDetail, vWPos.xz * 0.17 - vec2(uTime * 0.025, -uTime * 0.035)).r;
          float caus = pow(clamp(1.0 - abs(c1 + c2 - 1.0) * 2.4, 0.0, 1.0), 5.0);
          albedo += vec3(0.55, 0.75, 0.7) * caus * under * exp(-max(-dW, 0.0) * 0.5) * 0.45;
          // depth shading: pale warm sand in the shallows, red light absorbed first, deep teal-blue in the middle
          float dep = max(-dW, 0.0);
          albedo *= mix(vec3(1.0), exp(-dep * vec3(0.5, 0.16, 0.1)), under);
          albedo = mix(albedo, vec3(0.01, 0.1, 0.14), under * smoothstep(1.8, 9.0, dep) * 0.85);
          albedo = mix(albedo, vec3(0.6, 0.55, 0.4), under * smoothstep(0.9, 0.0, dep) * 0.45);
          // shoreline foam: a lapping line plus a thinner trail, broken up by noise
          float lap = sin(uTime * 0.8 + big * 9.0) * 0.1 + 0.1;
          float fn = texture2D(tDetail, vWPos.xz * 0.9 + vec2(uTime * 0.05, 0.0)).r;
          float line = smoothstep(0.14, 0.0, abs(dW - lap)) + 0.5 * smoothstep(0.22, 0.0, abs(dW + 0.25 - lap));
          float foam = clamp(line * smoothstep(0.35, 0.7, fn + 0.25), 0.0, 1.0);
          albedo = mix(albedo, vec3(0.92, 0.95, 0.96), foam * 0.85);
        }
        diffuseColor.rgb *= albedo;
        }
        `,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        #ifndef FAR_TERRAIN
        {
          // procedural micro-relief: sand ripples when dead, soil clumps when healed
          float e = 0.06;
          float h0 = texture2D(tDetail, vWPos.xz * 0.37).r * 0.6 + texture2D(tDetail, vWPos.xz * 1.9).r * 0.4;
          float hx = texture2D(tDetail, (vWPos.xz + vec2(e, 0.0)) * 0.37).r * 0.6 + texture2D(tDetail, (vWPos.xz + vec2(e, 0.0)) * 1.9).r * 0.4;
          float hz = texture2D(tDetail, (vWPos.xz + vec2(0.0, e)) * 0.37).r * 0.6 + texture2D(tDetail, (vWPos.xz + vec2(0.0, e)) * 1.9).r * 0.4;
          // the algae film fills in the sand ripples, so it reads smooth and wet
          float k = mix(0.9, 0.45, uTerraform) * (1.0 - algA * 0.75);
          vec3 pn = normalize(vWNrm + vec3(-(hx - h0), 0.0, -(hz - h0)) * (k / e) * 0.04 + pNrm * 0.9 * (1.0 - algA * 0.6));
          normal = normalize(normal + (mat3(viewMatrix) * (pn - normalize(vWNrm))) * 1.0);
        }
        #endif`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = clamp(pRH.x, 0.5, 1.0);',
      );
  };
  return mat;
}

/** The current zone's ground material (`nearRect` for the far-terrain variant). */
function groundMaterial(terraform: TerraformUniform, nearRect?: THREE.Vector4): THREE.MeshStandardMaterial {
  const zone = activeZone();
  if (zone === 'frost') return makeFrostMaterial(terraform, nearRect);
  if (zone === 'drowned') return makeDrownedMaterial(terraform, nearRect);
  return makeTerrainMaterial(terraform, nearRect);
}

/**
 * Low-detail terrain over the whole basin and its mountain rim, drawn beyond the streamed chunks so the ranges
 * stand on the skyline from anywhere in the basin. One mesh, no shadows, no AO; it skips the loaded square.
 */
export class FarTerrain {
  readonly mesh: THREE.Mesh;
  private readonly nearRect = new THREE.Vector4(1e9, 1e9, -1e9, -1e9);

  constructor(
    seed: number,
    terraform: TerraformUniform,
    centre: { x: number; z: number },
    half = 2700,
    cells = 168,
  ) {
    const n = cells + 1;
    const step = (half * 2) / cells;
    const hs = new Float32Array(n * n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++)
        // sit a touch low so the detailed ground and the landmarks always win where the two overlap
        hs[j * n + i] = heightAt(centre.x - half + i * step, centre.z - half + j * step, seed) - 1.5;
    const pos = new Float32Array(n * n * 3);
    const nrm = new Float32Array(n * n * 3);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        pos[k * 3] = centre.x - half + i * step;
        pos[k * 3 + 1] = hs[k];
        pos[k * 3 + 2] = centre.z - half + j * step;
        const hl = hs[j * n + Math.max(0, i - 1)];
        const hr = hs[j * n + Math.min(n - 1, i + 1)];
        const hd = hs[Math.max(0, j - 1) * n + i];
        const hu = hs[Math.min(n - 1, j + 1) * n + i];
        const v = new THREE.Vector3(hl - hr, 2 * step, hd - hu).normalize();
        nrm[k * 3] = v.x;
        nrm[k * 3 + 1] = v.y;
        nrm[k * 3 + 2] = v.z;
      }
    const idx = new Uint32Array(cells * cells * 6);
    let p = 0;
    for (let j = 0; j < cells; j++)
      for (let i = 0; i < cells; i++) {
        const a = j * n + i;
        idx[p++] = a;
        idx[p++] = a + n;
        idx[p++] = a + 1;
        idx[p++] = a + 1;
        idx[p++] = a + n;
        idx[p++] = a + n + 1;
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    if (activeZone() !== 'basin') {
      const surf = new Uint8Array(n * n * 4);
      const paint = surfaceWriter(surf, seed);
      for (let k = 0; k < n * n; k++) paint(k, pos[k * 3], pos[k * 3 + 1] + 1.5, pos[k * 3 + 2]);
      g.setAttribute('aSurf', new THREE.BufferAttribute(surf, 4, true));
    }
    this.mesh = new THREE.Mesh(g, groundMaterial(terraform, this.nearRect));
    this.mesh.name = 'far-terrain';
    // after everything nearer (and before the sky): hills, buildings and near ground then hide it before it is shaded
    this.mesh.renderOrder = 0.5;
    this.mesh.userData.noAO = true;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
  }

  /** Hide the far mesh over the square of loaded detailed chunks round chunk (pcx, pcz), `r` chunks each way. */
  update(pcx: number, pcz: number, r: number) {
    if (r < 0) {
      this.nearRect.set(1e9, 1e9, -1e9, -1e9);
      return;
    }
    this.nearRect.set(
      (pcx - r) * CHUNK_SIZE + 0.5,
      (pcz - r) * CHUNK_SIZE + 0.5,
      (pcx + r + 1) * CHUNK_SIZE - 0.5,
      (pcz + r + 1) * CHUNK_SIZE - 0.5,
    );
  }
}

interface Chunk {
  mesh: THREE.Mesh;
  veg: Vegetation | FrostProps | DrownedProps | null;
  /** what the mesh was built from, shared with the physics collider */
  data: ChunkMeshData;
}

/** A chunk being built a few rows at a time. */
interface Job {
  cx: number;
  cz: number;
  steps: Generator<void, ChunkMeshData, void>;
}

export class TerrainRenderer {
  readonly group = new THREE.Group();
  readonly terraform: TerraformUniform = { value: 0 };
  chunks = new Map<string, Chunk>();
  private material: THREE.MeshStandardMaterial;

  constructor(
    private seed: number,
    public radius = 3,
  ) {
    this.material = groundMaterial(this.terraform);
    this.field = (x, z) => heightAt(x, z, seed);
  }

  private job: Job | null = null;

  private fill(g: THREE.BufferGeometry, data: ChunkMeshData) {
    if (data.surf) g.setAttribute('aSurf', new THREE.BufferAttribute(data.surf, 4, true));
    g.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    g.setIndex(new THREE.BufferAttribute(data.indices, 1));
  }

  /** Re-level loaded chunks overlapping the rectangle after the building pads changed. */
  reshapeRect(x0: number, z0: number, x1: number, z1: number) {
    this.job = null; // half built on the old ground: start it again
    for (const [k, c] of this.chunks) {
      const [cx, cz] = k.split(',').map(Number);
      const ox = cx * CHUNK_SIZE;
      const oz = cz * CHUNK_SIZE;
      if (x1 > ox && x0 < ox + CHUNK_SIZE && z1 > oz && z0 < oz + CHUNK_SIZE) {
        c.mesh.geometry.dispose();
        c.mesh.geometry = new THREE.BufferGeometry();
        c.data = this.build(cx, cz);
        this.fill(c.mesh.geometry, c.data);
        c.mesh.geometry.computeBoundingSphere();
        this.dropVeg(c);
      }
    }
  }

  /** Drop all props so they regenerate (after a quality change). */
  resetVegetation() {
    for (const c of this.chunks.values()) this.dropVeg(c);
  }

  private key = (cx: number, cz: number) => `${cx},${cz}`;
  vegRadius = 2;
  /** Terrain height including levelled building pads; set by the game when structures change. */
  field: HeightFn;
  /** Prop density 0..1 (quality preset). Applies to chunks built after it changes. */
  vegDensity = 1;
  /** Set by the game: true where props must not spawn (inside or next to buildings). */
  blocked: (x: number, z: number) => boolean = () => false;

  /** Rebuild props for chunks overlapping the rectangle (after buildings change). */
  invalidateRect(x0: number, z0: number, x1: number, z1: number) {
    for (const [k, c] of this.chunks) {
      const [cx, cz] = k.split(',').map(Number);
      const ox = cx * CHUNK_SIZE;
      const oz = cz * CHUNK_SIZE;
      if (x1 > ox && x0 < ox + CHUNK_SIZE && z1 > oz && z0 < oz + CHUNK_SIZE) this.dropVeg(c);
    }
  }

  /** True if (x, z) is within `pad` m of a rock, dead tree, log or pillar of a loaded chunk (Nursery trees keep out). */
  propAt(x: number, z: number, pad = 0.8): boolean {
    const pcx = Math.floor(x / CHUNK_SIZE);
    const pcz = Math.floor(z / CHUNK_SIZE);
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        const veg = this.chunks.get(this.key(pcx + dx, pcz + dz))?.veg;
        if (!veg) continue;
        for (const [ox, oz, r] of veg.obstacles) {
          const d = r + pad;
          if ((x - ox) * (x - ox) + (z - oz) * (z - oz) < d * d) return true;
        }
      }
    return false;
  }

  /** Called when a chunk's props appear (solids) or go away (null), so physics can mirror them. */
  onProps: (key: string, solids: PropSolid[] | null) => void = () => {};

  private dropVeg(c: Chunk) {
    if (!c.veg) return;
    for (const [k, v] of this.chunks) if (v === c) this.onProps(k, null);
    this.group.remove(c.veg.group);
    c.veg.dispose();
    c.veg = null;
  }

  private build(cx: number, cz: number) {
    return buildChunkMesh(cx, cz, this.seed, undefined, this.field, true);
  }

  private load(cx: number, cz: number, data = this.build(cx, cz)) {
    const g = new THREE.BufferGeometry();
    this.fill(g, data);
    g.computeBoundingSphere(); // from the mesh: the Spine's high ground is far above y = 0
    const mesh = new THREE.Mesh(g, this.material);
    const [ox, oz] = chunkOrigin(cx, cz);
    mesh.position.set(ox, 0, oz);
    mesh.receiveShadow = true;
    mesh.userData.drawLast = true; // see the opaque sort in main.ts
    this.group.add(mesh);
    this.chunks.set(this.key(cx, cz), { mesh, veg: null, data });
  }

  /** The loaded chunk's mesh data, for the physics collider to use instead of building its own. */
  dataOf(cx: number, cz: number): ChunkMeshData | undefined {
    return this.chunks.get(this.key(cx, cz))?.data;
  }

  /**
   * Streams chunks around the focus point. `budget` limits new chunks per call to avoid hitches. With `sliceMs`, a
   * chunk that is not next to the player is instead built a few rows per call, spending about that long.
   */
  update(x: number, z: number, budget = 2, sliceMs?: number) {
    const pcx = Math.floor(x / CHUNK_SIZE);
    const pcz = Math.floor(z / CHUNK_SIZE);
    const R = this.radius;
    for (const [k, c] of this.chunks) {
      const [cx, cz] = k.split(',').map(Number);
      if (Math.abs(cx - pcx) > R + 1 || Math.abs(cz - pcz) > R + 1) {
        this.group.remove(c.mesh);
        c.mesh.geometry.dispose();
        this.dropVeg(c);
        this.chunks.delete(k);
      } else if (
        c.veg &&
        (Math.abs(cx - pcx) > this.vegRadius + 1 || Math.abs(cz - pcz) > this.vegRadius + 1)
      ) {
        this.dropVeg(c);
      }
    }
    // props only near the player (cuts draw calls); terrain streams further out
    let vegBudget = budget;
    for (const [k, c] of this.chunks) {
      if (c.veg || vegBudget <= 0) continue;
      const [cx, cz] = k.split(',').map(Number);
      if (Math.abs(cx - pcx) <= this.vegRadius && Math.abs(cz - pcz) <= this.vegRadius) {
        const zone = activeZone();
        const Props = zone === 'frost' ? FrostProps : zone === 'drowned' ? DrownedProps : Vegetation;
        c.veg = new Props(cx, cz, this.seed, this.terraform, this.blocked, this.field, this.vegDensity);
        this.group.add(c.veg.group);
        this.onProps(k, c.veg.solids);
        vegBudget--;
      }
    }
    for (const c of this.chunks.values()) c.veg?.updateLod(x, z);
    const wanted: [number, number, number][] = [];
    for (let dz = -R; dz <= R; dz++)
      for (let dx = -R; dx <= R; dx++)
        if (!this.chunks.has(this.key(pcx + dx, pcz + dz)))
          wanted.push([dx * dx + dz * dz, pcx + dx, pcz + dz]);
    wanted.sort((a, b) => a[0] - b[0]);
    // next to the player (after a jump to somewhere new) there is no time to lose: one whole chunk a call
    if (sliceMs === undefined || (wanted.length && wanted[0][0] <= 2)) {
      for (let i = 0; i < Math.min(budget, wanted.length); i++) this.load(wanted[i][1], wanted[i][2]);
      return;
    }
    let job = this.job;
    if (job && !wanted.some(([, cx, cz]) => cx === job!.cx && cz === job!.cz)) job = null;
    if (!job) {
      if (!wanted.length) return void (this.job = null);
      const [, cx, cz] = wanted[0];
      job = { cx, cz, steps: chunkMeshSteps(cx, cz, this.seed, undefined, this.field, true) };
    }
    this.job = job;
    // a whole new area takes bigger bites, so it is not left bare for long
    const until = performance.now() + (wanted.length > 10 ? sliceMs * 4 : sliceMs);
    do {
      const step = job.steps.next();
      if (!step.done) continue;
      this.load(job.cx, job.cz, step.value);
      this.job = null;
      return;
    } while (performance.now() < until);
  }

  /** The player's chunk and how many chunks each way around it are all loaded (-1: not even its own). */
  completeSquare(x: number, z: number): [number, number, number] {
    const pcx = Math.floor(x / CHUNK_SIZE);
    const pcz = Math.floor(z / CHUNK_SIZE);
    let k = -1;
    for (let r = 0; r <= this.radius; r++) {
      let all = true;
      for (let dz = -r; dz <= r && all; dz++)
        for (let dx = -r; dx <= r; dx++)
          if ((Math.abs(dx) === r || Math.abs(dz) === r) && !this.chunks.has(this.key(pcx + dx, pcz + dz))) {
            all = false;
            break;
          }
      if (!all) break;
      k = r;
    }
    return [pcx, pcz, k];
  }

  get loadedChunks() {
    return this.chunks.size;
  }
}
