/**
 * The Drowned City's per-chunk props, standing in for render/vegetation.ts there: rubble and fallen masonry in the
 * streets and along the walls, the dead weed that covers whatever the water has had, and the drowned trees and
 * shrubs on dry ground, which green over as the zone heals. No grass or flowers: those are machine-grown.
 */
import * as THREE from 'three';
import { normalAt, scatterChunk, type HeightFn, type Scatter } from '../sim/terrain';
import { insideShell } from '../sim/drowned-city';
import {
  CAUSEWAY,
  CAUSEWAY_W,
  VIADUCT,
  VIADUCT_W,
  YARD,
  alongLine,
  drownedSurface,
  nearSite,
  wallX,
  type DrownedSurface,
} from '../sim/drowned-terrain';
import { hash2 } from '../sim/rng';
import { ChunkProps, type Placed } from './chunk-props';
import { healStart } from './healing';
import { buildRocks, inRocks, planRocks, rockKit } from './rocks';
import { tuftMaterial, vegMaterial, vegVariants } from './vegkit';
import type { TerraformUniform } from './terrain';

const materials = new Map<string, THREE.MeshStandardMaterial>();
const material = (key: string, make: () => THREE.MeshStandardMaterial) => {
  let m = materials.get(key);
  if (!m) materials.set(key, (m = make()));
  return m;
};

/** Grey stone and broken masonry, mossing over from the top as the city heals. */
function mossed(key: string, color: number, terraform: TerraformUniform) {
  return material(key, () => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.92 });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uMoss = terraform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMossW; varying float vMossUp;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          #ifdef USE_INSTANCING
          vMossW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
          vMossUp = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal).y;
          #else
          vMossW = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vMossUp = normalize(mat3(modelMatrix) * normal).y;
          #endif`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uMoss; varying vec3 vMossW; varying float vMossUp;
          float mossHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
          float mossNoise(vec3 p) {
            vec3 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(mix(mossHash(i), mossHash(i + vec3(1, 0, 0)), f.x), mix(mossHash(i + vec3(0, 1, 0)), mossHash(i + vec3(1, 1, 0)), f.x), f.y),
              mix(mix(mossHash(i + vec3(0, 0, 1)), mossHash(i + vec3(1, 0, 1)), f.x), mix(mossHash(i + vec3(0, 1, 1)), mossHash(i + vec3(1, 1, 1)), f.x), f.y),
              f.z);
          }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float mn = mossNoise(vMossW * 2.4), mf = mossNoise(vMossW * 11.0);
          diffuseColor.rgb *= 0.72 + 0.42 * mn + 0.2 * mf;
          float grow = smoothstep(0.0, 0.6, uMoss * 1.5 - 0.2 - mn * 0.35);
          float top = smoothstep(0.35, 0.75, vMossUp + (mf - 0.5) * 0.6);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.105, 0.022) * (0.7 + 0.9 * mf), grow * top);`,
        );
    };
    m.customProgramCacheKey = () => 'drowned-mossed';
    return m;
  });
}

/** A clump of long flat blades, bent over as if the water had just left them. */
let weedGeo: THREE.BufferGeometry | null = null;
function weedGeometry() {
  if (weedGeo) return weedGeo;
  const pos: number[] = [];
  const col: number[] = [];
  const base = new THREE.Color(0x1f2a14);
  const tip = new THREE.Color(0x5f6a2c);
  const blades = 11;
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI * 2 + hash2(b, 1, 5) * 0.8;
    const len = 0.55 + hash2(b, 2, 5) * 0.75;
    const lean = 0.35 + hash2(b, 3, 5) * 0.6;
    const wide = 0.05 + hash2(b, 4, 5) * 0.045;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const segs = 4;
    const at = (i: number, side: number) => {
      const t = i / segs;
      const out = t * t * lean * len + 0.04;
      const w = wide * (1 - t * 0.85) * side;
      const wave = Math.sin(t * 7 + b) * 0.05 * t;
      return [
        dx * out - dz * (w + wave),
        Math.sin(t * Math.PI * 0.62) * len * (1.05 - lean * 0.5),
        dz * out + dx * (w + wave),
      ];
    };
    for (let i = 0; i < segs; i++) {
      const quad = [at(i, -1), at(i, 1), at(i + 1, 1), at(i, -1), at(i + 1, 1), at(i + 1, -1)];
      const ts = [i, i, i + 1, i, i + 1, i + 1];
      quad.forEach((p, k) => {
        pos.push(p[0], p[1], p[2]);
        const c = base.clone().lerp(tip, ts[k] / segs);
        col.push(c.r, c.g, c.b);
      });
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return (weedGeo = g);
}

const weedMaterial = () =>
  material(
    'weed',
    () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }),
  );

let brickGeo: THREE.BufferGeometry | null = null;
const brickGeometry = () => (brickGeo ??= new THREE.BoxGeometry(1, 1, 1));

/**
 * One of each material the props use, for the warm-up (render/warmup.ts): the ferry yard at the landing is bare, so
 * none of them is on screen at load and the first street would freeze while they compile.
 */
export function drownedPropStandIns(terraform: TerraformUniform): THREE.Object3D[] {
  const one = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const mesh = new THREE.InstancedMesh(g, m, 1);
    // casting too, or the warm-up misses the shadow shader and the first weeds nearby freeze the game
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  };
  const out: THREE.Object3D[] = [
    one(brickGeometry(), mossed('brick', 0x8c5440, terraform)),
    one(weedGeometry(), weedMaterial()),
  ];
  // the stones carry a colour each, which is a shader of its own
  const rock = one(rockKit()[0]?.geometry ?? brickGeometry(), mossed('rock', 0x8b877a, terraform));
  (rock as THREE.InstancedMesh).setColorAt(0, new THREE.Color(1, 1, 1));
  out.push(rock);
  for (const kind of ['shrub', 'dead', 'log'] as const)
    for (const part of vegVariants(kind)[0]?.parts ?? []) {
      const g = part.geometry.clone();
      g.setAttribute('aThr', new THREE.InstancedBufferAttribute(new Float32Array(1).fill(2), 1));
      g.setAttribute('aSwap', new THREE.InstancedBufferAttribute(new Float32Array(1), 1));
      g.setAttribute('aHeal', new THREE.InstancedBufferAttribute(new Float32Array(1), 1));
      out.push(one(g, part.tuft ? tuftMaterial(terraform) : vegMaterial(part.leaf, terraform)));
    }
  return out;
}

export class DrownedProps extends ChunkProps {
  constructor(
    cx: number,
    cz: number,
    seed: number,
    terraform: TerraformUniform,
    blocked: (x: number, z: number) => boolean,
    hf?: HeightFn,
    density = 1,
  ) {
    super(cx, cz, terraform);
    const rng = (a: number, b: number, i: number, salt: number) =>
      hash2(a * 7919 + i, b * 104729 + salt, seed);
    const at: DrownedSurface = { street: 0, paved: 0, bed: 0, flooded: 0 };
    const yard = (x: number, z: number, pad: number) =>
      x > YARD.x0 - pad && x < YARD.x1 + pad && z > YARD.z0 - pad && z < YARD.z1 + pad;
    // nothing grows or lies on what was built: the yard, the viaduct, the causeway, inside walls
    const off = (x: number, z: number) =>
      blocked(x, z) ||
      yard(x, z, 3) ||
      x < wallX(z) + 8 ||
      nearSite(x, z, 2) ||
      insideShell(x, z, seed, 0.4) ||
      alongLine(VIADUCT, x, z).d < VIADUCT_W / 2 + 1.5 ||
      alongLine(CAUSEWAY, x, z).d < CAUSEWAY_W * 0.75;
    const scatter = (kind: number, count: number, slope: number) =>
      scatterChunk(cx, cz, seed, kind, Math.round(count * density), rng, slope, hf).filter(
        (s) => !off(s.x, s.z),
      );
    const surface = (s: Scatter) => drownedSurface(s.x, s.z, s.y, at);

    // ---- stones on the hills and the river banks ----
    const plan = planRocks(cx, cz, seed, density * 0.45, off, hf, rng);
    for (const r of buildRocks(plan, this.solids)) {
      r.material = mossed('rock', 0x8b877a, terraform);
      this.rockMeshes.push(r);
      this.group.add(r);
    }
    for (const [x, z, r] of plan.discs) this.obstacles.push([x, z, r]);

    // ---- fallen masonry: slabs of wall and heaps of brick, thickest near the buildings ----
    const slabs: Placed[] = [];
    const bricks: Placed[] = [];
    for (const s of scatter(31, 90, 0.8)) {
      if (inRocks(plan.discs, s.x, s.z, 0.6) || surface(s).bed > 0.3) continue;
      const atWall = insideShell(s.x, s.z, seed, 4);
      if (!atWall && s.threshold > 0.24) continue;
      const big = atWall && s.threshold > 0.86;
      const n = atWall ? 7 + Math.floor(s.threshold * 9) : 4;
      for (let i = 0; i < n; i++) {
        const a = hash2(i, Math.round(s.x * 9), seed + 71) * Math.PI * 2;
        const d = hash2(i, Math.round(s.z * 9), seed + 72) ** 2 * 1.9;
        const x = s.x + Math.cos(a) * d;
        const z = s.z + Math.sin(a) * d;
        if (insideShell(x, z, seed, 0.1)) continue;
        const y = hf ? hf(x, z) : s.y;
        const k = 0.6 + hash2(i, 3, seed + Math.round(s.x)) * 0.8;
        bricks.push({
          s: { x, y, z, threshold: s.threshold, scale: 1, rot: a * 3 },
          sx: 0.34 * k,
          sy: 0.13 * k,
          sz: 0.17 * k,
          tilt: (hash2(i, 5, seed) - 0.5) * 0.9,
          lift: 0.04,
        });
      }
      if (big)
        slabs.push({
          s,
          sx: 1.4 + s.rot * 0.2,
          sy: 0.24,
          sz: 0.9 + s.threshold * 0.5,
          tilt: (s.rot % 1) * 0.5 - 0.1,
          lift: 0.2,
        });
    }
    this.place(brickGeometry(), mossed('brick', 0x8c5440, terraform), bricks, false);
    this.place(brickGeometry(), mossed('slab', 0x8f8c83, terraform), slabs, true);
    for (const s of slabs)
      this.solids.push({ x: s.s.x, y: s.s.y - 0.2, z: s.s.z, r: Math.min(s.sx, s.sz) * 0.45, h: 0.6 });

    // ---- weed on everything the water has had ----
    const weeds: Placed[] = [];
    for (const s of scatter(32, 230, 0.75)) {
      if (s.y > -1.2 || surface(s).flooded < 0.5) continue;
      // in clumps, thinner in the middle of the paving
      const clump = hash2(Math.floor(s.x / 7), Math.floor(s.z / 7), seed + 73);
      if (clump < 0.5 || (at.street > 0.5 && s.threshold > 0.25)) continue;
      const k = 0.55 + s.threshold * 1.1;
      weeds.push({ s, sx: k, sy: k * (0.7 + ((s.rot * 3.7) % 1) * 0.9), sz: k, lift: -0.04 });
    }
    for (const w of weeds) w.up = normalAt(w.s.x, w.s.z, seed, [0, 1, 0], hf);
    this.place(weedGeometry(), weedMaterial(), weeds, false);

    // ---- the drowned trees and shrubs on dry ground ----
    const dry = (s: Scatter) => s.y > 1;
    this.addKit(
      'shrub',
      scatter(8, 34, 0.82)
        .filter(dry)
        .map((s) => ({ ...s, scale: s.scale * 0.85 })),
      (s, part) => (part.leaf ? healStart.shrub(s.threshold) : 0),
    );
    const trees = scatter(33, 9, 0.84).filter(dry);
    this.addKit('dead', trees, (s, part) =>
      part.tuft ? healStart.deadTufts(s.threshold) : part.leaf ? 0 : healStart.deadBark(s.threshold),
    );
    for (const t of trees) {
      this.obstacles.push([t.x, t.z, 1.2 * t.scale]);
      this.solids.push({ x: t.x, y: t.y, z: t.z, r: 0.3 * t.scale, h: 3 });
    }
    // timber left on the tide line
    this.addKit(
      'log',
      scatter(34, 8, 0.85).filter((s) => s.y > -20),
      (s, part) =>
        part.tuft ? healStart.logTufts(s.threshold) : part.leaf ? 0 : healStart.logBark(s.threshold),
    );
  }
}
