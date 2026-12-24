import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { injectGrow } from './grow';
import { injectHeal } from './healing';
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
  /**
   * Leaf sprigs added in the engine to dead trees (buds and leaf tufts along the branches) and logs (fern clumps):
   * each card grows in place from its attachment point as the basin heals (attribute aCard, see tuftMaterial).
   */
  tuft?: boolean;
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
    // dead trees and logs green over as the basin heals (Matt, 2026-12-24): give them sprigs that grow in later
    kit.forEach((v, i) => {
      if (v.kind !== 'dead' && v.kind !== 'log') return;
      const bark = v.parts.find((p) => !p.leaf);
      if (bark)
        v.parts.push({ geometry: buildTufts(bark.geometry, v.kind, 977 + i * 131), leaf: true, tuft: true });
    });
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
/**
 * Bark and leaf materials of the kit. Both apply the grow-in scale (grow.ts) and the basin's healing (healing.ts):
 * per-instance attribute aHeal > 0 is the restoration level at which that plant starts to recover. Moss then climbs
 * its bark from the roots, and dry leaves turn green and fill out.
 */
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
  m.onBeforeCompile = (shader) => {
    injectGrow(shader, terraform);
    injectHeal(shader, leaf ? 'leaf' : 'bark');
  };
  m.customProgramCacheKey = () => `veg-kit-${id}`;
  mats.set(id, m);
  return m;
}

/** Leaf material for tufts (buds on dead trees, ferns on logs): each card unfolds from where it is attached. */
export function tuftMaterial(terraform: TerraformUniform): THREE.MeshStandardMaterial {
  let m = mats.get('tuft');
  if (m) return m;
  m = new THREE.MeshStandardMaterial({
    map: leafMap,
    vertexColors: true,
    roughness: 0.8,
    side: THREE.DoubleSide,
    alphaTest: 0.5,
  });
  m.onBeforeCompile = (shader) => {
    injectGrow(shader, terraform);
    injectHeal(shader, 'tuft');
  };
  m.customProgramCacheKey = () => 'veg-kit-tuft';
  mats.set('tuft', m);
  return m;
}

/** Atlas cells in three.js uv space (flipY off: v = 0 is the top of the image), as [u0, vTip, u1, vBase]. */
const CELL = {
  broad: [0, 0, 0.5, 0.5],
  small: [0.5, 0, 1, 0.5],
  pine: [0, 0.5, 0.5, 1],
} as const;

function mulberry(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Sprigs for a dead tree (leaf tufts along the outer branches) or a log (a few fern clumps on top), built from the
 * bark mesh. Each card carries aCard = (attachment point, stage 0..1): later stages unfold later, so buds come first
 * and the crown fills in over time.
 */
export function buildTufts(
  bark: THREE.BufferGeometry,
  kind: 'dead' | 'log',
  seed: number,
): THREE.BufferGeometry {
  const rnd = mulberry(seed);
  const pos = bark.attributes.position;
  const nor = bark.attributes.normal;
  let maxY = 0;
  for (let i = 0; i < pos.count; i++) maxY = Math.max(maxY, pos.getY(i));
  // candidate attachment points: outer branches of a tree, the upper face of a log
  const cand: THREE.Vector3[] = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (kind === 'dead' ? y > maxY * 0.32 && Math.hypot(x, z) > 0.55 : nor && nor.getY(i) > 0.75)
      cand.push(new THREE.Vector3(x, y, z));
  }
  for (let i = cand.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [cand[i], cand[j]] = [cand[j], cand[i]];
  }
  const want = kind === 'dead' ? 110 : 6;
  const space = kind === 'dead' ? 0.42 : 0.7;
  const picks: THREE.Vector3[] = [];
  for (const c of cand) {
    if (picks.length >= want) break;
    if (picks.every((p) => p.distanceToSquared(c) > space * space)) picks.push(c);
  }
  const P: number[] = [];
  const N: number[] = [];
  const U: number[] = [];
  const C: number[] = [];
  const A: number[] = [];
  const I: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const lo = new THREE.Color(0.5, 0.66, 0.36);
  const hi = new THREE.Color(1.02, 1.12, 0.7);
  const card = (
    b: THREE.Vector3,
    d: THREE.Vector3,
    side: THREE.Vector3,
    w: number,
    h: number,
    cell: readonly [number, number, number, number],
    n: THREE.Vector3,
    bend: number,
    stage: number,
  ) => {
    const base = P.length / 3;
    const rows = 3;
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1);
      const c = b
        .clone()
        .addScaledVector(d, h * t)
        .addScaledVector(up, -bend * h * t * t);
      for (const sgn of [-1, 1]) {
        const p = c.clone().addScaledVector(side, (sgn * w) / 2);
        P.push(p.x, p.y, p.z);
        N.push(n.x, n.y, n.z);
        U.push(sgn < 0 ? cell[0] : cell[2], cell[3] + (cell[1] - cell[3]) * t);
        const k = 0.35 + t * 0.65;
        C.push(lo.r + (hi.r - lo.r) * k, lo.g + (hi.g - lo.g) * k, lo.b + (hi.b - lo.b) * k);
        A.push(b.x, b.y, b.z, stage);
      }
    }
    for (let r = 0; r < rows - 1; r++) {
      const a = base + r * 2;
      I.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  };
  for (const p of picks) {
    const stage = rnd();
    if (kind === 'dead') {
      const out = new THREE.Vector3(p.x, 0, p.z).normalize();
      const d = out
        .clone()
        .multiplyScalar(0.75)
        .add(new THREE.Vector3((rnd() - 0.5) * 0.6, 0.55 + rnd() * 0.5, (rnd() - 0.5) * 0.6))
        .normalize();
      const n = out.clone().addScaledVector(up, 0.6).normalize();
      const h = 0.8 + rnd() * 0.7;
      const cell = rnd() < 0.65 ? CELL.small : CELL.broad;
      // two crossed cards so the sprig reads from any side
      for (let k = 0; k < 2; k++) {
        const side = d
          .clone()
          .cross(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).add(k ? out : up))
          .normalize();
        card(p, d, side, h * 0.9, h, cell, n, 0.18, stage);
      }
    } else {
      // a fern clump: fronds arching out from one point on top of the log
      const fronds = 4;
      const a0 = rnd() * Math.PI * 2;
      for (let k = 0; k < fronds; k++) {
        const a = a0 + (k / fronds) * Math.PI * 2 + (rnd() - 0.5) * 0.4;
        const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
        const d = out.clone().multiplyScalar(0.55).addScaledVector(up, 0.85).normalize();
        const side = new THREE.Vector3(-out.z, 0, out.x);
        const h = 0.55 + rnd() * 0.35;
        card(
          p,
          d,
          side,
          h * 0.42,
          h,
          CELL.pine,
          out.clone().addScaledVector(up, 1).normalize(),
          0.35,
          stage * 0.6,
        );
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setAttribute('aCard', new THREE.Float32BufferAttribute(A, 4));
  g.setIndex(I);
  g.computeBoundingSphere();
  return g;
}
