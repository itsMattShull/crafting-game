import * as THREE from 'three';
import { CHUNK_SIZE, buildChunkMesh, chunkOrigin, heightAt, type HeightFn } from '../sim/terrain';
import { makeDetailTexture, loadDustBasinTextures } from './textures';
import { Vegetation } from './vegetation';
import type { PropSolid } from './rocks';

export interface TerraformUniform {
  value: number;
}
/** Current water surface height; the terrain darkens to wet sand around it. */
export const waterLevel: TerraformUniform = { value: -100 };
/** Seconds, for shoreline foam and lake-bed caustics (set by the water each frame). */
export const waterTime: TerraformUniform = { value: 0 };

function makeTerrainMaterial(terraform: TerraformUniform): THREE.MeshStandardMaterial {
  const detail = makeDetailTexture();
  const pbr = loadDustBasinTextures();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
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
        varying vec3 vWPos; varying vec3 vWNrm;`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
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

        vec3 pAlb = vec3(0.0); vec3 pNrm = vec3(0.0); vec2 pRH = vec2(0.0);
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
        albedo = mix(albedo, ground, 0.9);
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
        `,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        {
          // procedural micro-relief: sand ripples when dead, soil clumps when healed
          float e = 0.06;
          float h0 = texture2D(tDetail, vWPos.xz * 0.37).r * 0.6 + texture2D(tDetail, vWPos.xz * 1.9).r * 0.4;
          float hx = texture2D(tDetail, (vWPos.xz + vec2(e, 0.0)) * 0.37).r * 0.6 + texture2D(tDetail, (vWPos.xz + vec2(e, 0.0)) * 1.9).r * 0.4;
          float hz = texture2D(tDetail, (vWPos.xz + vec2(0.0, e)) * 0.37).r * 0.6 + texture2D(tDetail, (vWPos.xz + vec2(0.0, e)) * 1.9).r * 0.4;
          float k = mix(0.9, 0.45, uTerraform);
          vec3 pn = normalize(vWNrm + vec3(-(hx - h0), 0.0, -(hz - h0)) * (k / e) * 0.04 + pNrm * 0.9);
          normal = normalize(normal + (mat3(viewMatrix) * (pn - normalize(vWNrm))) * 1.0);
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = clamp(pRH.x, 0.5, 1.0);',
      );
  };
  return mat;
}

interface Chunk {
  mesh: THREE.Mesh;
  veg: Vegetation | null;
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
    this.material = makeTerrainMaterial(this.terraform);
    this.field = (x, z) => heightAt(x, z, seed);
  }

  private fill(g: THREE.BufferGeometry, cx: number, cz: number) {
    const data = buildChunkMesh(cx, cz, this.seed, undefined, this.field);
    g.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    g.setIndex(new THREE.BufferAttribute(data.indices, 1));
  }

  /** Re-level loaded chunks overlapping the rectangle after the building pads changed. */
  reshapeRect(x0: number, z0: number, x1: number, z1: number) {
    for (const [k, c] of this.chunks) {
      const [cx, cz] = k.split(',').map(Number);
      const ox = cx * CHUNK_SIZE;
      const oz = cz * CHUNK_SIZE;
      if (x1 > ox && x0 < ox + CHUNK_SIZE && z1 > oz && z0 < oz + CHUNK_SIZE) {
        c.mesh.geometry.dispose();
        c.mesh.geometry = new THREE.BufferGeometry();
        this.fill(c.mesh.geometry, cx, cz);
        c.mesh.geometry.boundingSphere = new THREE.Sphere(
          new THREE.Vector3(CHUNK_SIZE / 2, 0, CHUNK_SIZE / 2),
          CHUNK_SIZE * 1.2,
        );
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

  /** Called when a chunk's props appear (solids) or go away (null), so physics can mirror them. */
  onProps: (key: string, solids: PropSolid[] | null) => void = () => {};

  private dropVeg(c: Chunk) {
    if (!c.veg) return;
    for (const [k, v] of this.chunks) if (v === c) this.onProps(k, null);
    this.group.remove(c.veg.group);
    c.veg.dispose();
    c.veg = null;
  }

  private load(cx: number, cz: number) {
    const g = new THREE.BufferGeometry();
    this.fill(g, cx, cz);
    g.boundingSphere = new THREE.Sphere(
      new THREE.Vector3(CHUNK_SIZE / 2, 0, CHUNK_SIZE / 2),
      CHUNK_SIZE * 1.2,
    );
    const mesh = new THREE.Mesh(g, this.material);
    const [ox, oz] = chunkOrigin(cx, cz);
    mesh.position.set(ox, 0, oz);
    mesh.receiveShadow = true;
    this.group.add(mesh);
    this.chunks.set(this.key(cx, cz), { mesh, veg: null });
  }

  /** Streams chunks around the focus point. `budget` limits new chunks per call to avoid hitches. */
  update(x: number, z: number, budget = 2) {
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
        c.veg = new Vegetation(cx, cz, this.seed, this.terraform, this.blocked, this.field, this.vegDensity);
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
    for (let i = 0; i < Math.min(budget, wanted.length); i++) this.load(wanted[i][1], wanted[i][2]);
  }

  get loadedChunks() {
    return this.chunks.size;
  }
}
