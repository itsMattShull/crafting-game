import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CHUNK_SIZE, scatterChunk, type HeightFn, type Scatter } from '../sim/terrain';
import { hash2 } from '../sim/rng';
import { injectGrow } from './grow';
import type { TerraformUniform } from './terrain';
import { buildRocks, inRocks, planRocks, type PropSolid } from './rocks';
import {
  hasVegKit,
  leafLod,
  tuftMaterial,
  vegMaterial,
  vegVariants,
  type VegKind,
  type VegPart,
} from './vegkit';
import { healStart } from './healing';

/** Off by design: grass and flowers are machine-grown, not world-scattered. */
const NATURAL_GROUND_COVER = false;

function colorize(g: THREE.BufferGeometry, hex: number, jitter = 0.08): THREE.BufferGeometry {
  const c = new THREE.Color(hex);
  const src = g.index ? g.toNonIndexed() : g;
  const n = src.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const y = src.attributes.position.getY(i);
    const k = 1 + jitter * Math.sin(y * 3 + i * 0.7);
    arr[i * 3] = c.r * k;
    arr[i * 3 + 1] = c.g * k;
    arr[i * 3 + 2] = c.b * k;
  }
  src.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return src;
}

function stripUv<T extends THREE.BufferGeometry>(g: T): T {
  g.deleteAttribute('uv');
  return g;
}

/** Jittered, faceted blob used for canopies and boulders. */
function blob(r: number, detail: number, seed: number, hex: number, squash = 1) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k =
      0.78 + hash2(Math.round(p.getX(i) * 31), Math.round(p.getY(i) * 29 + p.getZ(i) * 17), seed) * 0.44;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * squash, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return colorize(stripUv(g), hex, 0.12);
}

function cone(r: number, h: number, y: number, hex: number, seg = 9) {
  const g = new THREE.ConeGeometry(r, h, seg, 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const wob = 1 + 0.12 * Math.sin(i * 12.9898) * (p.getY(i) < h / 2 - 0.01 ? 1 : 0);
    p.setX(i, p.getX(i) * wob);
    p.setZ(i, p.getZ(i) * wob);
  }
  g.translate(0, y + h / 2, 0);
  g.computeVertexNormals();
  return colorize(stripUv(g), hex);
}

function cyl(r0: number, r1: number, h: number, y: number, hex: number, seg = 7) {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1);
  g.translate(0, y + h / 2, 0);
  return colorize(stripUv(g), hex);
}

function buildGeometries() {
  const pine = mergeGeometries([
    cyl(0.3, 0.14, 3.4, 0, 0x4a3322),
    cone(2.1, 3.0, 1.5, 0x2c6428),
    cone(1.7, 2.7, 2.8, 0x37772f),
    cone(1.25, 2.4, 4.1, 0x438a38),
    cone(0.8, 2.0, 5.3, 0x56a044),
  ])!;
  const broad = mergeGeometries([
    cyl(0.34, 0.2, 3.0, 0, 0x5a4330),
    (() => {
      const b = cyl(0.14, 0.06, 1.8, 0, 0x5a4330);
      b.rotateZ(0.7);
      b.translate(0.1, 2.3, 0);
      return b;
    })(),
    (() => {
      const b = cyl(0.14, 0.06, 1.6, 0, 0x5a4330);
      b.rotateZ(-0.8);
      b.rotateY(2.0);
      b.translate(-0.1, 2.5, 0);
      return b;
    })(),
    (() => {
      const b = blob(2.0, 1, 3, 0x4d9a3a, 0.8);
      b.translate(0, 4.1, 0);
      return b;
    })(),
    (() => {
      const b = blob(1.5, 1, 5, 0x5fae44, 0.8);
      b.translate(1.5, 3.6, 0.3);
      return b;
    })(),
    (() => {
      const b = blob(1.4, 1, 8, 0x43883a, 0.8);
      b.translate(-1.4, 3.5, -0.4);
      return b;
    })(),
    (() => {
      const b = blob(1.2, 1, 9, 0x6bb84c, 0.8);
      b.translate(0.2, 5.0, 0.4);
      return b;
    })(),
  ])!;
  const branch = (len: number, rz: number, ry: number, y: number) => {
    const b = cyl(0.12, 0.03, len, 0, 0x4d4640, 5);
    b.rotateZ(rz);
    b.rotateY(ry);
    b.translate(0, y, 0);
    return b;
  };
  const dead = mergeGeometries([
    cyl(0.34, 0.1, 5.4, 0, 0x4d4640),
    branch(2.2, 0.9, 0, 2.6),
    branch(1.8, -1.0, 1.3, 3.5),
    branch(1.5, 0.8, 3.0, 4.2),
    branch(1.1, -0.7, 4.4, 4.8),
  ])!;
  // grass tuft: a fan of tapered, bent blades of varied height, width and colour (dark roots to bright tips)
  const blades: THREE.BufferGeometry[] = [];
  const bladeCount = 11;
  for (let i = 0; i < bladeCount; i++) {
    const r1 = Math.abs(Math.sin(i * 12.9898 + 1.3));
    const r2 = Math.abs(Math.sin(i * 78.233 + 4.1));
    const r3 = Math.abs(Math.sin(i * 37.719 + 2.7));
    const h = 0.55 + r1 * 0.75;
    const w = 0.07 + r2 * 0.06;
    const p = new THREE.PlaneGeometry(w, h, 1, 5);
    p.translate(0, h / 2, 0);
    const pos = p.attributes.position;
    const lean = 0.25 + r3 * 0.55;
    for (let v = 0; v < pos.count; v++) {
      const y = pos.getY(v) / h;
      pos.setX(v, pos.getX(v) * (1 - y * y * 0.97)); // wide at the root, needle tip
      pos.setZ(v, y * y * lean * h); // arc outward
    }
    p.rotateY(i * 2.399 + r2 * 0.6); // golden-angle fan
    p.translate(Math.sin(i * 5.1) * 0.07, 0, Math.cos(i * 3.7) * 0.07);
    const nn = p.attributes.normal;
    for (let v = 0; v < nn.count; v++) nn.setXYZ(v, 0, 1, 0);
    const cg = colorize(stripUv(p), 0xffffff, 0);
    const col = cg.attributes.color;
    const base = new THREE.Color().setHSL(0.2 + r2 * 0.07, 0.5 + r1 * 0.15, 0.5 + r3 * 0.12);
    for (let v = 0; v < col.count; v++) {
      const k = 0.32 + (cg.attributes.position.getY(v) / h) * 0.95;
      col.setXYZ(v, base.r * k, base.g * k, base.b * k);
    }
    blades.push(cg);
  }
  const grass = mergeGeometries(blades)!;
  // flower: thin stem (grass-tinted) and a separate head (flower-tinted): five petals round a dark eye
  const stem = new THREE.CylinderGeometry(0.012, 0.02, 0.45, 4, 2);
  stem.translate(0, 0.225, 0);
  const stemG = colorize(stripUv(stem), 0x6e9a40, 0.1);
  const petals: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const pt = new THREE.PlaneGeometry(0.075, 0.13, 1, 2);
    pt.translate(0, 0.075, 0);
    const pp = pt.attributes.position;
    for (let v = 0; v < pp.count; v++) {
      const y = pp.getY(v) / 0.14;
      pp.setX(v, pp.getX(v) * (1 - y * 0.35));
      pp.setZ(v, y * y * 0.03);
    }
    pt.rotateX(-1.15); // open like a cup
    pt.rotateY((i / 6) * Math.PI * 2);
    const nn = pt.attributes.normal;
    for (let v = 0; v < nn.count; v++) nn.setXYZ(v, 0, 1, 0);
    petals.push(colorize(stripUv(pt), 0xffffff, 0.06));
  }
  const eye = colorize(stripUv(new THREE.IcosahedronGeometry(0.035, 0)), 0x3a2a10, 0);
  eye.translate(0, 0.012, 0);
  const flower = mergeGeometries([...petals, eye])!;
  flower.translate(0, 0.45, 0);
  const flowerStem = stemG;
  const pillar = mergeGeometries([
    colorize(stripUv(new THREE.BoxGeometry(0.7, 3.4, 0.7)), 0x8a8780, 0.15).translate(0, 1.7, 0),
    cyl(0.04, 0.04, 1.1, 3.3, 0x6a3b25, 4),
    colorize(stripUv(new THREE.BoxGeometry(0.5, 0.5, 0.5)), 0x8a8780, 0.1).translate(0.5, 0.25, 0.3),
  ])!;
  return { pine, broad, dead, grass, flower, flowerStem, pillar };
}

let shared: ReturnType<typeof buildGeometries> | null = null;
const materials = new Map<string, THREE.MeshStandardMaterial>();

function material(
  id: string,
  terraform: TerraformUniform,
  opts: { double?: boolean; flat?: boolean; rough?: number },
) {
  let m = materials.get(id);
  if (m) return m;
  m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: opts.rough ?? 0.9,
    side: opts.double ? THREE.DoubleSide : THREE.FrontSide,
    flatShading: opts.flat ?? false,
  });
  m.onBeforeCompile = (shader) => injectGrow(shader, terraform);
  m.customProgramCacheKey = () => 'veg';
  materials.set(id, m);
  return m;
}

/** Grass and flower geometry plus the shared material, for machine-spread ground cover (see groundcover.ts). */
export function groundCoverKit(terraform: TerraformUniform) {
  const g = buildGeometries();
  return {
    grass: g.grass,
    stem: g.flowerStem,
    flower: g.flower,
    material: material('veg-grass', terraform, { double: true, rough: 0.8 }),
  };
}

/** ?lod=0 pins full detail everywhere, for before/after comparison. */
const NO_LOD = new URLSearchParams(location.search).get('lod') === '0';

export class Vegetation {
  readonly group = new THREE.Group();
  private meshes: THREE.InstancedMesh[] = [];
  /** Rocks share the kit's geometry, so only the instance buffers are released. */
  private rockMeshes: THREE.InstancedMesh[] = [];
  private terraform: TerraformUniform | null = null;
  /** Foliage meshes by level of detail (0 = full). Only one level per chunk is visible at a time. */
  private lodMeshes: THREE.InstancedMesh[][] = [[], [], []];
  private level = 0;
  /** Cylinders (trunks, rocks, pillars) that physics turns into colliders. */
  readonly solids: PropSolid[] = [];
  /** Discs (x, z, radius) that Nursery trees keep out of: rocks, the dead trees and the logs. */
  readonly obstacles: [number, number, number][] = [];
  private tKey = -1;
  private shadows = true;
  private readonly centreX: number;
  private readonly centreZ: number;

  constructor(
    cx: number,
    cz: number,
    seed: number,
    terraform: TerraformUniform,
    blocked: (x: number, z: number) => boolean,
    hf?: HeightFn,
    /** 0..1 multiplier on how many props are scattered (quality preset). */
    density = 1,
  ) {
    this.terraform = terraform;
    this.centreX = (cx + 0.5) * CHUNK_SIZE;
    this.centreZ = (cz + 0.5) * CHUNK_SIZE;
    shared ??= buildGeometries();
    const g = shared;
    const rng = (a: number, b: number, i: number, salt: number) =>
      hash2(a * 7919 + i, b * 104729 + salt, seed);
    // rocks first: trees, shrubs, logs and pillars never grow out of a rock (this chunk's or a neighbour's)
    const rockPlan = planRocks(cx, cz, seed, density, blocked, hf, rng);
    const discs = [...rockPlan.discs];
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++)
        if (dx || dz) discs.push(...planRocks(cx + dx, cz + dz, seed, density, blocked, hf, rng).discs);
    const keep = (l: Scatter[], pad = 0.6) =>
      l.filter((s) => !blocked(s.x, s.z) && !inRocks(discs, s.x, s.z, pad));
    const trees = keep(scatterChunk(cx, cz, seed, 1, Math.round(30 * density), rng, 0.84, hf));
    const grass = NATURAL_GROUND_COVER
      ? keep(scatterChunk(cx, cz, seed, 2, Math.round(1000 * density), rng, 0.8, hf))
      : [];
    const flowers = NATURAL_GROUND_COVER
      ? keep(scatterChunk(cx, cz, seed, 4, Math.round(170 * density), rng, 0.85, hf))
      : [];
    const pillars = keep(scatterChunk(cx, cz, seed, 7, Math.round(3 * density), rng, 0.9, hf));

    const grassTint = (s: Scatter) =>
      new THREE.Color().setHSL(0.22 + (s.threshold - 0.5) * 0.12, 0.55, 0.52).multiplyScalar(1.1);
    const flowerPalette = [0xffffff, 0xffe066, 0xff8fb8, 0xb892ff, 0xff7a59];
    const flowerTint = (s: Scatter) =>
      new THREE.Color(flowerPalette[Math.floor(s.rot * 10) % 5]).multiplyScalar(1.4);

    const dry = material('veg-dead', terraform, { rough: 1 });
    const solid = material('veg-solid', terraform, { rough: 1, flat: true });
    const leafy = material('veg-grass', terraform, { double: true, rough: 0.8 });

    // mode is encoded in the sign/size of aThr (see grow.ts)
    if (hasVegKit()) {
      // Living trees come only from Sapling Nurseries (Matt, 2026-12-24; render/grove.ts). The basin's dead trees,
      // shrubs and logs stay for good and green over as it heals (render/healing.ts): moss climbs the bark, dead
      // branches bud and leaf out, dry shrubs turn green, ferns sprout on logs.
      this.addKit('dead', trees, 1.0, 0, (s, part) =>
        part.tuft ? healStart.deadTufts(s.threshold) : part.leaf ? 0 : healStart.deadBark(s.threshold),
      );
      const shrubs = keep(scatterChunk(cx, cz, seed, 8, Math.round(45 * density), rng, 0.8, hf));
      this.addKit('shrub', shrubs, 1.0, 0, (s, part) => (part.leaf ? healStart.shrub(s.threshold) : 0));
      const logs = keep(scatterChunk(cx, cz, seed, 9, Math.round(2 * density), rng, 0.9, hf), 1.8);
      this.addKit('log', logs, 1.0, 0, (s, part) =>
        part.tuft ? healStart.logTufts(s.threshold) : part.leaf ? 0 : healStart.logBark(s.threshold),
      );
      for (const t of trees) this.obstacles.push([t.x, t.z, 1.8 * t.scale]);
      for (const l of logs) this.obstacles.push([l.x, l.z, 2.2]);
    } else {
      this.add(g.dead, dry, trees, 1.0, true, 0);
    }
    // Grass and flowers only exist where the player grows them (Grass / Flower machines, flowers need seeds),
    // so the world no longer scatters them on its own. The ground still turns green via the terrain shader.
    if (NATURAL_GROUND_COVER) {
      this.add(g.grass, leafy, grass, 1.0, false, +1, grassTint);
      this.add(g.flowerStem, leafy, flowers, 1.0, false, +1, grassTint, 0.55);
      this.add(g.flower, leafy, flowers, 1.0, false, +1, flowerTint, 0.55);
    }
    for (const t of trees) this.solids.push({ x: t.x, y: t.y, z: t.z, r: 0.32 * t.scale * 1.1, h: 4 });
    for (const p of pillars) this.solids.push({ x: p.x, y: p.y, z: p.z, r: 0.45, h: 3.4 });
    for (const p of pillars) this.obstacles.push([p.x, p.z, 1.2]);
    for (const [x, z, r] of rockPlan.discs) this.obstacles.push([x, z, r]);
    for (const r of buildRocks(rockPlan, this.solids)) {
      this.rockMeshes.push(r);
      this.group.add(r);
    }
    this.add(g.pillar, solid, pillars, 1.0, true, 0, undefined, 0, 0.12);
  }

  private add(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    items: Scatter[],
    sizeMul: number,
    cast: boolean,
    mode: -1 | 0 | 1,
    tint?: (s: Scatter) => THREE.Color,
    threshold = -1,
    tilt = 0,
    opts: {
      swap?: (s: Scatter) => number;
      leaf?: boolean;
      thr?: (s: Scatter) => number;
      /** restoration level at which this plant starts to heal (render/healing.ts); 0 or absent = never */
      heal?: (s: Scatter) => number;
      /** leaf sprigs that only unfold once healing starts: the mesh is hidden until then */
      tuft?: boolean;
    } = {},
  ): THREE.InstancedMesh | undefined {
    if (!items.length) return undefined;
    const g = geo.clone();
    const thr = new Float32Array(items.length);
    const swp = new Float32Array(items.length);
    const heal = new Float32Array(items.length);
    const mesh = new THREE.InstancedMesh(g, mat, items.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const pos = new THREE.Vector3();
    const sc = new THREE.Vector3();
    items.forEach((s, i) => {
      e.set(tilt ? (s.threshold - 0.5) * tilt * 2 : 0, s.rot, tilt ? (s.scale - 1.1) * tilt * 2 : 0);
      q.setFromEuler(e);
      const k = s.scale * sizeMul;
      pos.set(s.x, s.y - 0.05 + (tilt ? 0.1 : 0), s.z);
      sc.set(k, k * (0.9 + s.threshold * 0.3), k);
      m.compose(pos, q, sc);
      mesh.setMatrixAt(i, m);
      if (tint) mesh.setColorAt(i, tint(s));
      const t = threshold >= 0 ? threshold : (opts.thr?.(s) ?? s.threshold);
      swp[i] = opts.swap ? opts.swap(s) : 0;
      heal[i] = opts.heal ? opts.heal(s) : 0;
      thr[i] = mode === 0 ? 2 : mode < 0 ? -(t + 0.001) : t;
    });
    g.setAttribute('aThr', new THREE.InstancedBufferAttribute(thr, 1));
    g.setAttribute('aSwap', new THREE.InstancedBufferAttribute(swp, 1));
    g.setAttribute('aHeal', new THREE.InstancedBufferAttribute(heal, 1));
    if (opts.tuft) mesh.userData.visRange = [Math.min(...heal), 9];
    if (opts.leaf) mesh.userData.noAO = true;
    // terraform range in which any instance has a non-zero scale (mirrors injectGrow); outside it the whole mesh is hidden
    if (mode !== 0) {
      let lo = 9;
      let hi = -9;
      let sw = 0;
      for (let i = 0; i < thr.length; i++) {
        const th = Math.abs(thr[i]) * 0.85;
        lo = Math.min(lo, th);
        hi = Math.max(hi, th + 0.15);
        sw = Math.max(sw, swp[i] > 0 ? swp[i] + 0.1 : 9);
      }
      mesh.userData.visRange = mode < 0 ? [-1, hi] : [lo, sw >= 9 ? 9 : sw];
    }
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    mesh.instanceMatrix.needsUpdate = true;
    this.meshes.push(mesh);
    this.group.add(mesh);
    return mesh;
  }

  /** Place instances of a kit plant: items are spread over the kit's variants, one InstancedMesh per variant part. */
  private addKit(
    kind: VegKind,
    items: Scatter[],
    sizeMul: number,
    mode: -1 | 0 | 1,
    heal?: (s: Scatter, part: VegPart) => number,
    swap?: (s: Scatter) => number,
    thr?: (s: Scatter) => number,
  ) {
    const variants = vegVariants(kind);
    if (!variants.length || !this.terraform) return;
    const groups = variants.map(() => [] as Scatter[]);
    for (const s of items) groups[Math.floor(s.rot * 997) % variants.length].push(s);
    variants.forEach((v, vi) => {
      for (const part of v.parts) {
        const tint = part.leaf
          ? (s: Scatter) => new THREE.Color().setScalar(0.82 + 0.36 * ((s.threshold * 7.31 + s.scale) % 1))
          : undefined;
        const levels = part.leaf || kind === 'dead' || kind === 'broad' || kind === 'pine' ? 3 : 1;
        for (let lv = 0; lv < levels; lv++) {
          const mesh = this.add(
            leafLod(part, lv),
            part.tuft ? tuftMaterial(this.terraform!) : vegMaterial(part.leaf, this.terraform!),
            groups[vi],
            sizeMul,
            true,
            mode,
            tint,
            -1,
            0,
            { swap, leaf: part.leaf, thr, heal: heal && ((s) => heal(s, part)), tuft: part.tuft },
          );
          if (mesh && levels > 1) {
            mesh.visible = lv === 0;
            mesh.userData.lod = lv + 1;
            this.lodMeshes[lv].push(mesh);
          }
        }
      }
    });
  }

  /**
   * Distance LOD, called every frame with the camera position: nearby chunks use full foliage, further ones use
   * cards-thinned copies (same silhouette), and only close chunks cast shadows (the shadow box is ~70 m anyway).
   * Thresholds have a little hysteresis so a chunk on a boundary does not flicker.
   */
  updateLod(x: number, z: number) {
    const d = NO_LOD ? 0 : Math.hypot(x - this.centreX, z - this.centreZ);
    const h = 8;
    let lv = this.level;
    if (lv === 0 && d > 100 + h) lv = 1;
    else if (lv === 1 && d < 100 - h) lv = 0;
    else if (lv === 1 && d > 185 + h) lv = 2;
    else if (lv === 2 && d < 185 - h) lv = 1;
    const t = this.terraform?.value ?? 1;
    const tKey = Math.round(t * 200);
    if (lv !== this.level || tKey !== this.tKey) {
      this.level = lv;
      this.tKey = tKey;
      // hide meshes whose instances are all still zero-scale (unsprouted or fully withered): they would only cost triangles
      this.lodMeshes.forEach((list, i) => list.forEach((m) => (m.visible = i === lv && this.inRange(m, t))));
      for (const m of this.meshes) if (!m.userData.lod && m.userData.visRange) m.visible = this.inRange(m, t);
      // distant rocks: thin the (randomly ordered) instances instead of drawing every small stone
      const frac = [1, 0.55, 0.3][lv];
      for (const m of this.rockMeshes) {
        m.userData.full ??= m.count;
        m.count = Math.max(1, Math.ceil((m.userData.full as number) * frac));
      }
    }
    const shadows = this.shadows ? d < 130 + h : d < 130 - h;
    if (shadows !== this.shadows) {
      this.shadows = shadows;
      for (const m of this.meshes) m.castShadow = shadows;
      for (const m of this.rockMeshes) m.castShadow = shadows;
    }
  }

  private inRange(m: THREE.Object3D, t: number) {
    const r = m.userData.visRange as [number, number] | undefined;
    return !r || (t >= r[0] && t <= r[1]);
  }

  dispose() {
    for (const m of this.rockMeshes) m.dispose();
    for (const m of this.meshes) {
      m.geometry.dispose();
      m.dispose();
    }
  }
}
