import * as THREE from 'three';
import { CHUNK_SIZE, buildChunkMesh, chunkOrigin, heightAt, type HeightFn } from '../sim/terrain';
import { makeDetailTexture } from './textures';
import { Vegetation } from './vegetation';

export interface TerraformUniform {
  value: number;
}
/** Current water surface height; the terrain darkens to wet sand around it. */
export const waterLevel: TerraformUniform = { value: -100 };

function makeTerrainMaterial(terraform: TerraformUniform): THREE.MeshStandardMaterial {
  const detail = makeDetailTexture();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTerraform = terraform;
    shader.uniforms.tDetail = { value: detail };
    shader.uniforms.uWaterY = waterLevel;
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
        uniform float uTerraform; uniform sampler2D tDetail; uniform float uWaterY;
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
        // wet sand / mud shoreline and a pale sandy lake bed
        float shore = smoothstep(uWaterY + 1.4, uWaterY + 0.1, vWPos.y);
        albedo = mix(albedo, vec3(0.2, 0.17, 0.12) * (0.8 + 0.4 * fine), shore * 0.85);
        albedo = mix(albedo, vec3(0.28, 0.25, 0.18), smoothstep(uWaterY, uWaterY - 0.5, vWPos.y) * 0.8);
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
          vec3 pn = normalize(vWNrm + vec3(-(hx - h0), 0.0, -(hz - h0)) * (k / e) * 0.12);
          normal = normalize(normal + (mat3(viewMatrix) * (pn - normalize(vWNrm))) * 1.0);
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.97, 0.88, heal);',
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
  private chunks = new Map<string, Chunk>();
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

  private dropVeg(c: Chunk) {
    if (!c.veg) return;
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
        vegBudget--;
      }
    }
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
