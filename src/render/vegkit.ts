import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { injectGrow } from './grow';
import type { TerraformUniform } from './terrain';

/**
 * The Dust Basin vegetation kit (art/export/terr_veg.glb, made by art/tools/terr_veg.py): dead trees, broadleaf and
 * pine trees (leaf-card canopies on textured bark), shrubs, a log and sapling stages. Each variant has an opaque bark
 * part and an alpha-cut leaf part. `loadVegKit()` must resolve before any chunk builds its props; if it fails the
 * renderer falls back to the old procedural plants.
 */
export type VegKind = 'dead' | 'broad' | 'pine' | 'shrub' | 'log' | 'sapling_broad' | 'sapling_pine';
export interface VegPart {
  geometry: THREE.BufferGeometry;
  leaf: boolean;
}
export interface VegVariant {
  kind: VegKind;
  parts: VegPart[];
}

let kit: VegVariant[] | null = null;
let barkTex: { map: THREE.Texture | null; normalMap: THREE.Texture | null } = { map: null, normalMap: null };
let leafMap: THREE.Texture | null = null;

export async function loadVegKit(url = `${import.meta.env.BASE_URL}models/terr_veg.glb`): Promise<void> {
  if (kit) return;
  try {
    const gltf = await new GLTFLoader().loadAsync(url);
    const byName = new Map<string, VegVariant>();
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const base = o.name.replace(/(_\d+|\.\d+)$/, '').replace(/^terr_/, '');
      const kind =
        /^(dead|broad|pine|shrub|log)_/.exec(base)?.[1] ??
        (/^sapling_(broad|pine)$/.test(base) ? base : undefined);
      if (!kind) return;
      const mat = m.material as THREE.MeshStandardMaterial;
      const leaf = /leaf/i.test(mat.name);
      if (leaf) leafMap = mat.map;
      else if (mat.map) barkTex = { map: mat.map, normalMap: mat.normalMap };
      // the kit is laid out on a sheet; only the local geometry matters
      const g = m.geometry.clone();
      g.computeBoundingSphere();
      let v = byName.get(base);
      if (!v) {
        v = { kind: kind as VegKind, parts: [] };
        byName.set(base, v);
      }
      v.parts.push({ geometry: g, leaf });
    });
    // The leaf atlas is hot-swappable: if public/terrain/veg/leaf_atlas.png exists it replaces the GLB's baked copy
    // (same 2x2 layout), so foliage art can improve without rebuilding the model.
    try {
      const tex = await new THREE.TextureLoader().loadAsync(
        `${import.meta.env.BASE_URL}terrain/veg/leaf_atlas.png`,
      );
      tex.flipY = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      tex.needsUpdate = true;
      leafMap = tex;
    } catch {
      /* keep the baked atlas */
    }
    kit = [...byName.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v);
  } catch (err) {
    console.warn('vegetation kit failed to load', err);
    kit = [];
  }
}

export function vegVariants(kind: VegKind): VegVariant[] {
  return kit ? kit.filter((v) => v.kind === kind) : [];
}
export const hasVegKit = () => !!kit && kit.length > 0;

const mats = new Map<string, THREE.MeshStandardMaterial>();
export function vegMaterial(leaf: boolean, terraform: TerraformUniform): THREE.MeshStandardMaterial {
  const id = leaf ? 'leaf' : 'bark';
  let m = mats.get(id);
  if (m) return m;
  m = leaf
    ? new THREE.MeshStandardMaterial({
        map: leafMap,
        vertexColors: true,
        roughness: 0.78,
        side: THREE.DoubleSide,
        alphaTest: 0.5,
      })
    : new THREE.MeshStandardMaterial({
        map: barkTex.map,
        normalMap: barkTex.normalMap,
        vertexColors: true,
        roughness: 0.95,
      });
  m.onBeforeCompile = (shader) => injectGrow(shader, terraform);
  m.customProgramCacheKey = () => `veg-kit-${id}`;
  mats.set(id, m);
  return m;
}
