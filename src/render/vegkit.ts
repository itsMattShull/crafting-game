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
  /** Lazily built cheaper copies of a leaf part for distant chunks (see leafLod). */
  lods?: THREE.BufferGeometry[];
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

/**
 * Cheaper foliage for distance: the leaf geometry is a set of separate cards (connected strips). Keep every
 * `keepEvery`-th card and grow it about its own centre so the canopy keeps the same coverage and silhouette.
 * Level 0 is the full model; 1 keeps half the cards, 2 a quarter.
 */
const LOD_RULES = [
  { keepEvery: 1, grow: 1 },
  { keepEvery: 2, grow: 1.38 },
  { keepEvery: 4, grow: 1.85 },
];
export function leafLod(part: VegPart, level: number): THREE.BufferGeometry {
  if (level <= 0 || !part.geometry.index) return part.geometry;
  part.lods ??= [];
  if (part.lods[level]) return part.lods[level];
  const g = part.geometry;
  const idx = g.index!.array;
  const pos = g.attributes.position;
  const n = pos.count;
  // union-find over triangle corners -> one component per card
  const parent = new Int32Array(n).map((_, i) => i);
  const find = (a: number): number => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]];
    return a;
  };
  for (let i = 0; i < idx.length; i += 3) {
    parent[find(idx[i + 1])] = find(idx[i]);
    parent[find(idx[i + 2])] = find(idx[i]);
  }
  const order = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    if (!order.has(r)) order.set(r, order.size);
  }
  const { keepEvery, grow: leafGrow } = LOD_RULES[Math.min(level, LOD_RULES.length - 1)];
  let keep = (v: number) => order.get(find(v))! % keepEvery === 0;
  let grow = leafGrow;
  if (!part.leaf) {
    // bark (trunk + branches): keep the biggest pieces, drop the finest twigs; no regrowth needed
    grow = 1;
    const ext = new Map<number, number>();
    const box = new Map<number, THREE.Box3>();
    for (let i = 0; i < n; i++) {
      const r = find(i);
      const b = box.get(r) ?? new THREE.Box3();
      b.expandByPoint(new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)));
      box.set(r, b);
    }
    for (const [r, b] of box) ext.set(r, b.getSize(new THREE.Vector3()).length());
    const ranked = [...ext.entries()].sort((a, b) => b[1] - a[1]);
    const take = Math.max(1, Math.ceil(ranked.length / keepEvery));
    const kept = new Set(ranked.slice(0, take).map(([r]) => r));
    keep = (v: number) => kept.has(find(v));
  }
  const remap = new Int32Array(n).fill(-1);
  let count = 0;
  for (let i = 0; i < n; i++) if (keep(i)) remap[i] = count++;
  const centre = new Map<number, THREE.Vector3>();
  const cnt = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    if (remap[i] < 0) continue;
    const r = find(i);
    const c = centre.get(r) ?? new THREE.Vector3();
    c.x += pos.getX(i);
    c.y += pos.getY(i);
    c.z += pos.getZ(i);
    centre.set(r, c);
    cnt.set(r, (cnt.get(r) ?? 0) + 1);
  }
  for (const [r, c] of centre) c.multiplyScalar(1 / cnt.get(r)!);
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(g.attributes)) {
    const a = g.attributes[name] as THREE.BufferAttribute;
    const arr = new (a.array.constructor as new (n: number) => ArrayLike<number> & { [i: number]: number })(
      count * a.itemSize,
    );
    for (let i = 0; i < n; i++) {
      if (remap[i] < 0) continue;
      for (let k = 0; k < a.itemSize; k++) arr[remap[i] * a.itemSize + k] = a.array[i * a.itemSize + k];
      if (name === 'position') {
        const c = centre.get(find(i))!;
        for (let k = 0; k < 3; k++) {
          const v = a.array[i * 3 + k];
          arr[remap[i] * 3 + k] = c.getComponent(k) + (v - c.getComponent(k)) * grow;
        }
      }
    }
    out.setAttribute(
      name,
      new THREE.BufferAttribute(arr as unknown as ArrayLike<number> as never, a.itemSize, a.normalized),
    );
  }
  const ni: number[] = [];
  for (let i = 0; i < idx.length; i += 3) {
    if (remap[idx[i]] >= 0) ni.push(remap[idx[i]], remap[idx[i + 1]], remap[idx[i + 2]]);
  }
  out.setIndex(ni);
  out.computeBoundingSphere();
  part.lods[level] = out;
  return out;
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
