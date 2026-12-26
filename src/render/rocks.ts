import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { normalAt, scatterChunk, type HeightFn, type Scatter } from '../sim/terrain';
import { hash2 } from '../sim/rng';

/**
 * The Dust Basin rock kit (art/export/terr_rocks.glb): eight flat-shaded, vertex-coloured variants with flat
 * bottoms. `loadRockKit()` must resolve before any chunk builds its props.
 */
export type RockKind = 'boulder' | 'slab' | 'spire' | 'chunk';
/** A cylinder the player cannot walk through: base centre (x, y, z), radius and height. */
export interface PropSolid {
  x: number;
  y: number;
  z: number;
  r: number;
  h: number;
}
export interface RockVariant {
  kind: RockKind;
  geometry: THREE.BufferGeometry;
}

let kit: RockVariant[] | null = null;
let material: THREE.MeshStandardMaterial | null = null;

export async function loadRockKit(url = `${import.meta.env.BASE_URL}models/terr_rocks.glb`): Promise<void> {
  if (kit) return;
  try {
    const gltf = await new GLTFLoader().loadAsync(url);
    const out: RockVariant[] = [];
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      const kind = /terr_rock_(boulder|slab|spire|chunk)_/.exec(o.name)?.[1] as RockKind | undefined;
      if (!m.isMesh || !kind) return;
      // the kit is laid out on a sheet: keep only the lift that puts the flat bottom on y = 0
      const g = m.geometry.clone();
      g.translate(0, m.position.y, 0);
      g.computeBoundingSphere();
      out.push({ kind, geometry: g });
    });
    out.sort((a, b) => a.kind.localeCompare(b.kind));
    kit = out;
  } catch (err) {
    console.warn('rock kit failed to load', err);
    kit = [];
  }
}

/** The loaded variants (empty until `loadRockKit` resolves). */
export const rockKit = (): readonly RockVariant[] => kit ?? [];

function rockMaterial() {
  if (material) return material;
  material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  // Algae Tower crust (render/algae.ts) on the tops of rocks inside a tower's radius
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRockW;\nvarying float vRockUp;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          mat4 rw = modelMatrix;
          #ifdef USE_INSTANCING
          rw = modelMatrix * instanceMatrix;
          #endif
          vRockW = (rw * vec4(position, 1.0)).xyz;
          vRockUp = normalize(mat3(rw) * normal).y;
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRockW;\nvarying float vRockUp;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float rockAlg = algaeCover(vRockW.xz) * smoothstep(0.35, 0.8, vRockUp);
        if (rockAlg > 0.0) {
          float h = fract(sin(dot(floor(vRockW * 2.3), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          float h2 = fract(sin(dot(floor(vRockW * 6.1), vec3(39.35, 11.13, 73.1))) * 24634.6345);
          rockAlg *= smoothstep(0.2, 0.55, h * 0.6 + h2 * 0.4 + 0.15);
          vec3 c = mix(vec3(0.05, 0.13, 0.09), vec3(0.11, 0.23, 0.15), h2);
          diffuseColor.rgb = mix(diffuseColor.rgb, c * (0.8 + 0.6 * dot(diffuseColor.rgb, vec3(0.333))), rockAlg * 0.9);
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.55, rockAlg * 0.8);',
      );
  };
  return material;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

type RockItem = { s: Scatter; scale: number; sink: number };
export interface RockPlan {
  byKind: Record<RockKind, RockItem[]>;
  /** horizontal discs (x, z, r) covered by rocks, so other props are not planted inside them */
  discs: [number, number, number][];
}

/** Where a chunk's rocks go. Pure placement (no meshes), so neighbouring chunks can check against it too. */
export function planRocks(
  cx: number,
  cz: number,
  seed: number,
  density: number,
  blocked: (x: number, z: number) => boolean,
  hf: HeightFn | undefined,
  rng: (a: number, b: number, i: number, salt: number) => number,
): RockPlan {
  const byKind: Record<RockKind, RockItem[]> = { boulder: [], slab: [], spire: [], chunk: [] };
  const discs: [number, number, number][] = [];
  if (!kit || !kit.length) return { byKind, discs };
  const n = [0, 1, 0] as [number, number, number];
  const slopeOf = (s: Scatter) => 1 - normalAt(s.x, s.z, seed, n, hf)[1];
  const free = (s: Scatter) => !blocked(s.x, s.z);
  const radiusOf = (kind: RockKind) =>
    Math.max(0.3, ...kit!.filter((v) => v.kind === kind).map((v) => v.geometry.boundingSphere?.radius ?? 1));
  const push = (kind: RockKind, s: Scatter, lo: number, hi: number, salt: number) => {
    const t = hash2(Math.round(s.x * 13), Math.round(s.z * 13), seed + salt);
    const scale = lerp(lo, hi, t);
    byKind[kind].push({ s, scale, sink: lerp(0.1, 0.2, s.threshold) });
    discs.push([s.x, s.z, radiusOf(kind) * scale * 0.85]);
  };

  for (const s of scatterChunk(cx, cz, seed, 3, Math.round(9 * density), rng, 0).filter(free)) {
    push('chunk', s, 0.6, 1.8, 1);
    // occasional cluster: 1-3 more small chunks around it
    if (s.threshold > 0.8) {
      const extra = 1 + Math.floor(hash2(Math.round(s.x), Math.round(s.z), seed + 5) * 3);
      for (let k = 0; k < extra; k++) {
        const a = hash2(k, Math.round(s.x * 3), seed + 6) * Math.PI * 2;
        const d = 0.9 + hash2(k, Math.round(s.z * 3), seed + 7) * 1.4;
        const x = s.x + Math.cos(a) * d;
        const z = s.z + Math.sin(a) * d;
        if (blocked(x, z)) continue;
        const c = { ...s, x, z, y: (hf ?? (() => s.y))(x, z), rot: a * 3.1 };
        push('chunk', c, 0.5, 1.2, 8 + k);
      }
    }
  }
  for (const s of scatterChunk(cx, cz, seed, 5, Math.round(2 * density), rng, 0).filter(free)) {
    push('boulder', s, 0.6, 2.2, 2);
    if (s.threshold > 0.6) {
      const x = s.x + 2.2 * Math.cos(s.rot);
      const z = s.z + 2.2 * Math.sin(s.rot);
      if (!blocked(x, z))
        push('chunk', { ...s, x, z, y: (hf ?? (() => s.y))(x, z), rot: s.rot + 1.7 }, 0.7, 1.4, 3);
    }
  }
  // slabs and spires favour slopes and ridge flanks
  for (const s of scatterChunk(cx, cz, seed, 6, Math.round(14 * density), rng, 0).filter(free)) {
    if (slopeOf(s) * 5 + 0.12 > s.threshold) push('slab', s, 0.6, 2.2, 4);
  }
  for (const s of scatterChunk(cx, cz, seed, 7, Math.round(10 * density), rng, 0).filter(free)) {
    if (slopeOf(s) * 6 > s.threshold) push('spire', s, 0.8, 1.6, 5);
  }
  return { byKind, discs };
}

/** True when (x, z) with clearance `pad` falls inside one of the rock discs. */
export function inRocks(
  discs: readonly [number, number, number][],
  x: number,
  z: number,
  pad: number,
): boolean {
  for (const [rx, rz, r] of discs) {
    const d = r + pad;
    if ((x - rx) * (x - rx) + (z - rz) * (z - rz) < d * d) return true;
  }
  return false;
}

/** Instanced rocks for one chunk: one InstancedMesh per kit variant. */
export function buildRocks(plan: RockPlan, solids?: PropSolid[]): THREE.InstancedMesh[] {
  if (!kit || !kit.length) return [];
  type Item = RockItem;
  const { byKind } = plan;
  const out: THREE.InstancedMesh[] = [];
  const mat = rockMaterial();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const pos = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const col = new THREE.Color();
  for (const kind of ['boulder', 'slab', 'spire', 'chunk'] as RockKind[]) {
    const variants = kit.filter((v) => v.kind === kind);
    if (!variants.length) continue;
    const per = variants.map(() => [] as Item[]);
    byKind[kind].forEach((it, i) => per[(i + Math.floor(it.s.threshold * 7)) % variants.length].push(it));
    variants.forEach((v, vi) => {
      const items = per[vi];
      if (!items.length) return;
      const mesh = new THREE.InstancedMesh(v.geometry, mat, items.length);
      items.forEach(({ s, scale, sink }, i) => {
        // sunk 10-20% of the rock's height into the ground; slight tilt so it settles on slopes
        const h = (v.geometry.boundingSphere?.radius ?? 1) * scale;
        e.set((s.threshold - 0.5) * 0.12, s.rot, (s.scale - 1.1) * 0.12);
        q.setFromEuler(e);
        pos.set(s.x, s.y - h * sink, s.z);
        // collision: tight cylinder (the kit is flat-bottomed and roughly round)
        const rr = (v.geometry.boundingSphere?.radius ?? 1) * scale;
        if (rr > 0.45)
          solids?.push({
            x: s.x,
            y: s.y - h * sink,
            z: s.z,
            r: rr * 0.72,
            h: rr * (kind === 'spire' ? 1.8 : 1.1),
          });
        sc.set(scale, scale * (0.9 + s.threshold * 0.2), scale);
        m.compose(pos, q, sc);
        mesh.setMatrixAt(i, m);
        const k = 0.9 + s.threshold * 0.3;
        mesh.setColorAt(i, col.setRGB(k, k, k * 0.98));
      });
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      mesh.instanceMatrix.needsUpdate = true;
      out.push(mesh);
    });
  }
  return out;
}
