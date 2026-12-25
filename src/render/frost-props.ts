/**
 * Frost Spine's per-chunk props, standing in for render/vegetation.ts there: snow-capped grey rocks with drifts in
 * their lee (the wind blows east), ice blocks along the pressure ridge, the leads, the glacier and the foot of the
 * ice cliffs, dry shrubs and a few dead snags that green over with the thaw, and driftwood on the shore. All
 * instanced, built from the same kits the basin uses. No grass or flowers: those are machine-grown.
 */
import * as THREE from 'three';
import { CHUNK_SIZE, normalAt, scatterChunk, type HeightFn, type Scatter } from '../sim/terrain';
import { coastZ, frostSurface, ridgeZ, type FrostSurface } from '../sim/frost-terrain';
import { hash2 } from '../sim/rng';
import { healStart } from './healing';
import { buildRocks, inRocks, planRocks, rockKit, type PropSolid } from './rocks';
import { leafLod, tuftMaterial, vegMaterial, vegVariants, type VegKind, type VegPart } from './vegkit';
import { frostTextures, FROST_SNOW_GLSL } from './frost-ground';
import type { TerraformUniform } from './terrain';

const materials = new Map<string, THREE.MeshStandardMaterial>();

/**
 * Stone or ice with snow lying on whatever faces up. The snow draws back as the zone thaws, the low ground first,
 * matching the ground shader (render/frost-ground.ts).
 */
function snowCapped(kind: 'rock' | 'ice' | 'drift', terraform: TerraformUniform): THREE.MeshStandardMaterial {
  let m = materials.get(kind);
  if (m) return m;
  m = new THREE.MeshStandardMaterial(
    kind === 'rock'
      ? { vertexColors: true, roughness: 0.9 }
      : kind === 'ice'
        ? { color: 0x8fb6cc, roughness: 0.12, emissive: 0x0e2a3c, flatShading: true }
        : { color: 0xffffff, roughness: 0.66 },
  );
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTerraform = terraform;
    const { detail, pbr } = frostTextures();
    shader.uniforms.tDetail = { value: detail };
    shader.uniforms.tOrm = { value: pbr.orm };
    shader.uniforms.tAlb = { value: pbr.albedo };
    shader.uniforms.tNrm = { value: pbr.normal };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTerraform;
        varying vec3 vFrostW; varying vec3 vFrostN; varying float vFrostHold;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          mat4 fw = modelMatrix;
          #ifdef USE_INSTANCING
          fw = modelMatrix * instanceMatrix;
          #endif
          vec3 base = fw[3].xyz;
          float hold = 0.34 + smoothstep(5.0, 60.0, base.y) * 0.78 +
            (fract(sin(dot(floor(base.xz * 0.07), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.4 - uTerraform * 1.12;
          vFrostHold = smoothstep(-0.12, 0.12, hold);
          ${kind === 'drift' ? '// thawed drifts shrink away entirely (no flat white scraps left behind)\n          transformed *= vFrostHold;' : ''}
          vFrostW = (fw * vec4(transformed, 1.0)).xyz;
          vFrostN = normalize(mat3(fw) * normal);
        }`,
      );
    if (kind === 'drift') {
      snowDrift(shader);
      return;
    }
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vFrostW; varying vec3 vFrostN; varying float vFrostHold;
        uniform sampler2D tDetail;
        uniform highp sampler2DArray tAlb; uniform highp sampler2DArray tNrm;
        ${FROST_SNOW_GLSL}
        // the zone's rock or ice map wrapped round the stone from three sides
        vec3 frostBlend() {
          vec3 w = pow(abs(normalize(vFrostN)), vec3(4.0));
          return w / (w.x + w.y + w.z);
        }
        vec3 frostMap(vec3 p, vec3 w) {
          return texture(tAlb, vec3(p.zy, LAYER)).rgb * w.x + texture(tAlb, vec3(p.xz, LAYER)).rgb * w.y +
            texture(tAlb, vec3(p.xy, LAYER)).rgb * w.z;
        }
        float frostHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        float frostNoise(vec3 p) {
          vec3 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(frostHash(i), frostHash(i + vec3(1, 0, 0)), f.x), mix(frostHash(i + vec3(0, 1, 0)), frostHash(i + vec3(1, 1, 0)), f.x), f.y),
            mix(mix(frostHash(i + vec3(0, 0, 1)), frostHash(i + vec3(1, 0, 1)), f.x), mix(frostHash(i + vec3(0, 1, 1)), frostHash(i + vec3(1, 1, 1)), f.x), f.y),
            f.z);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float fn = frostNoise(vFrostW * 2.1), fn2 = frostNoise(vFrostW * 7.3);
        vec3 fw3 = frostBlend();
        vec3 fmap = frostMap(vFrostW * ${kind === 'rock' ? '0.42' : '0.3'}, fw3);
        ${
          kind === 'rock'
            ? `// the kit's rusty stone read as cold grey gneiss
        float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        diffuseColor.rgb = fmap * (0.7 + 1.1 * clamp(lum * 2.4, 0.0, 1.0)) * (0.85 + 0.3 * fn);`
            : `diffuseColor.rgb = mix(diffuseColor.rgb, fmap * 1.5 + 0.04, 0.6) * (0.8 + 0.4 * frostNoise(vFrostW * vec3(1.1, 3.4, 1.1)));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.7, 0.8, 0.86), smoothstep(0.62, 0.8, fn) * 0.55);`
        }
        float cap = smoothstep(0.45, 0.72, normalize(vFrostN).y + (fn - 0.5) * 0.5 + (fn2 - 0.5) * 0.22) * vFrostHold;
        // the snow on top is the ground's own, so a flat stone top does not read as white paper
        vec3 capSnow = texture(tAlb, vec3(vFrostW.xz * 0.13, 0.0)).rgb * snowTint(vFrostW.xz);
        // wind strips it in patches, so the stone breaks through a wide top
        cap *= 1.0 - 0.9 * smoothstep(0.55, 0.68, frostNoise(vFrostW * 1.1 + 7.0) * 0.72 + fn2 * 0.28);
        diffuseColor.rgb = mix(diffuseColor.rgb, capSnow * (0.93 + 0.14 * fn2), cap);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          // cracks and grain from the map, so the flat facets do not read as flat up close
          vec3 p = vFrostW * ${kind === 'rock' ? '0.42' : '0.3'};
          vec3 nx = texture(tNrm, vec3(p.zy, LAYER)).xyz * 2.0 - 1.0;
          vec3 ny = texture(tNrm, vec3(p.xz, LAYER)).xyz * 2.0 - 1.0;
          vec3 nz = texture(tNrm, vec3(p.xy, LAYER)).xyz * 2.0 - 1.0;
          vec3 pn = vec3(0.0, nx.y, nx.x) * fw3.x + vec3(ny.x, 0.0, -ny.y) * fw3.y + vec3(nz.x, nz.y, 0.0) * fw3.z;
          // lying snow rounds off the facets under it
          normal = normalize(mix(normal, mat3(viewMatrix) * vec3(0.0, 1.0, 0.0), cap * 0.7));
          normal = normalize(normal + mat3(viewMatrix) * (pn * (1.3 - cap) + snowRipple(vFrostW.xz) * cap));
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.7, cap);',
      );
    // texture layers in FROST_LAYERS order: 1 ice, 2 rock
    shader.fragmentShader = shader.fragmentShader.replaceAll('LAYER', kind === 'rock' ? '2.0' : '1.0');
  };
  m.customProgramCacheKey = () => `frost-${kind}`;
  materials.set(kind, m);
  return m;
}

/** Shades a drift mound like the snow it lies on (render/frost-ground.ts), so it has no outline. */
function snowDrift(shader: THREE.WebGLProgramParametersWithUniforms) {
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      varying vec3 vFrostW; varying vec3 vFrostN; varying float vFrostHold;
      uniform sampler2D tDetail;
      uniform highp sampler2DArray tAlb; uniform highp sampler2DArray tNrm; uniform highp sampler2DArray tOrm;
      ${FROST_SNOW_GLSL}`,
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec3 uvw = vec3(vFrostW.xz * 0.13, 0.0);
      vec3 a2 = texture(tAlb, vec3(mat2(0.82, -0.57, 0.57, 0.82) * vFrostW.xz * 0.13 * 0.19 + 0.3, 0.0)).rgb;
      vec3 snow = texture(tAlb, uvw).rgb * clamp(0.45 + 0.55 * dot(a2, vec3(0.333)) / 0.62, 0.7, 1.3);
      float big = texture2D(tDetail, vFrostW.xz * 0.0045).r;
      float spark = step(0.982, fract(sin(dot(floor(vFrostW.xz * 22.0), vec2(12.9898, 78.233))) * 43758.5453));
      spark *= 1.0 - smoothstep(6.0, 26.0, distance(vFrostW, cameraPosition));
      diffuseColor.rgb *= (snow * snowTint(vFrostW.xz) + vec3(0.5, 0.55, 0.62) * spark) * (0.9 + 0.2 * big);`,
    )
    .replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      {
        vec3 tn = texture(tNrm, vec3(vFrostW.xz * 0.13, 0.0)).xyz * 2.0 - 1.0;
        vec3 bump = snowRipple(vFrostW.xz) + vec3(tn.x, 0.0, -tn.y) * 0.72;
        normal = normalize(normal + mat3(viewMatrix) * bump);
      }`,
    )
    .replace(
      '#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\nroughnessFactor = texture(tOrm, vec3(vFrostW.xz * 0.13, 0.0)).y;',
    );
}

/** A low wind-packed mound, longer downwind: blunt to the west, tailing off east. Unit size. */
let driftGeo: THREE.BufferGeometry | null = null;
function driftGeometry() {
  if (driftGeo) return driftGeo;
  const g = new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const tail = x > 0 ? 1 + x * 0.9 : 1;
    const wob = 1 + 0.1 * Math.sin(x * 7 + z * 5) + 0.07 * Math.sin(z * 11 - x * 3);
    // no slope at the rim, so the mound feathers into the ground
    p.setXYZ(i, x * tail * wob, y * y * y * wob * (x > 0 ? 1 - x * 0.5 : 1) - 0.03, z * wob);
  }
  g.computeVertexNormals();
  return (driftGeo = g);
}

interface Placed {
  s: Scatter;
  sx: number;
  sy: number;
  sz: number;
  tilt?: number;
  yaw?: number;
  lift?: number;
  /** ground normal to lie flat against */
  up?: [number, number, number];
}

export class FrostProps {
  readonly group = new THREE.Group();
  private meshes: THREE.InstancedMesh[] = [];
  private rockMeshes: THREE.InstancedMesh[] = [];
  private lodMeshes: THREE.InstancedMesh[][] = [[], [], []];
  private level = 0;
  private shadows = true;
  readonly solids: PropSolid[] = [];
  readonly obstacles: [number, number, number][] = [];
  private readonly centreX: number;
  private readonly centreZ: number;

  constructor(
    cx: number,
    cz: number,
    seed: number,
    private terraform: TerraformUniform,
    blocked: (x: number, z: number) => boolean,
    hf?: HeightFn,
    density = 1,
  ) {
    this.centreX = (cx + 0.5) * CHUNK_SIZE;
    this.centreZ = (cz + 0.5) * CHUNK_SIZE;
    const rng = (a: number, b: number, i: number, salt: number) =>
      hash2(a * 7919 + i, b * 104729 + salt, seed);
    const at: FrostSurface = { sea: 0, lead: 0, river: 0, glacier: 0 };
    const on = (x: number, z: number) => frostSurface(x, z, seed, at);
    const offLand = (x: number, z: number) => {
      const s = on(x, z);
      return blocked(x, z) || s.sea > 0.2 || s.river > 0.2 || s.glacier > 0.4;
    };

    // ---- rocks, and the drift in the lee of each ----
    const plan = planRocks(cx, cz, seed, density * 0.85, offLand, hf, rng);
    for (const r of buildRocks(plan, this.solids)) {
      r.material = snowCapped('rock', terraform);
      this.rockMeshes.push(r);
      this.group.add(r);
    }
    const drifts: Placed[] = [];
    for (const [x, z, r] of plan.discs) {
      this.obstacles.push([x, z, r]);
      if (r < 0.55 || offLand(x + r, z)) continue;
      const y = hf ? hf(x + r * 0.9, z) : 0;
      drifts.push({
        s: { x: x + r * 0.9, z, y, threshold: 0.5, scale: 1, rot: 0 },
        sx: r * 1.25,
        sy: Math.min(1.1, r * 0.5),
        sz: r * 0.95,
        yaw: 0,
      });
    }
    const scatter = (kind: number, count: number, slope: number) =>
      scatterChunk(cx, cz, seed, kind, Math.round(count * density), rng, slope, hf).filter(
        (s) => !blocked(s.x, s.z) && !inRocks(plan.discs, s.x, s.z, 0.5),
      );
    // loose drifts on the open flats
    for (const s of scatter(21, 14, 0.93)) {
      if (offLand(s.x, s.z)) continue;
      const k = 0.9 + s.threshold * 2.2;
      drifts.push({
        s,
        sx: k * 1.5,
        sy: 0.14 + s.threshold * 0.22,
        sz: k * 0.8,
        yaw: (s.rot - Math.PI) * 0.08,
      });
    }
    for (const d of drifts) d.up = normalAt(d.s.x, d.s.z, seed, [0, 1, 0], hf);
    this.place(driftGeometry(), snowCapped('drift', terraform), drifts, false);

    // ---- ice blocks ----
    const ice: Placed[] = [];
    const block = (s: Scatter, size: number) => {
      const k = size * (0.55 + s.threshold * 0.9);
      ice.push({
        s,
        sx: k,
        sy: k * (0.7 + ((s.rot * 3.1) % 1) * 0.9),
        sz: k,
        tilt: ((s.rot * 7.7) % 1) - 0.5,
      });
      if (k > 0.8) this.solids.push({ x: s.x, y: s.y - k * 0.2, z: s.z, r: k * 0.6, h: k * 1.2 });
      this.obstacles.push([s.x, s.z, k * 0.7]);
    };
    for (const s of scatter(22, 150, 0.2)) {
      const sf = on(s.x, s.z);
      const ridge = Math.abs(s.z - ridgeZ(s.x));
      const inland = coastZ(s.x, seed) - s.z;
      if (inland < 0 && ridge < 11) block(s, 1.15);
      else if (sf.lead > 0.04 && sf.lead < 0.3 && s.threshold > 0.62) block(s, 0.36);
      else if (inland > -2 && inland < 5 && s.threshold > 0.75)
        block(s, 0.45); // shore ice heaved up
      else if (sf.glacier > 0.15 && sf.glacier < 0.85 && s.threshold > 0.6) block(s, 0.8);
      else if (s.z < -340 && sf.glacier > 0.85 && s.threshold > 0.88) {
        // fallen blocks on flat ice below a face
        if (normalAt(s.x, s.z, seed, undefined, hf)[1] > 0.93) block(s, 0.6);
      }
    }
    this.placeKit(ice, snowCapped('ice', terraform));

    // ---- plants that wake with the thaw ----
    const inlandOnly = (s: Scatter) => !offLand(s.x, s.z) && coastZ(s.x, seed) - s.z > 4 && s.y < 45;
    this.addKit(
      'shrub',
      scatter(8, 20, 0.82)
        .filter(inlandOnly)
        .map((s) => ({ ...s, scale: s.scale * 0.75 })),
      (s, part) => (part.leaf ? healStart.shrub(s.threshold) : 0),
    );
    const snags = scatter(23, 2, 0.86).filter(inlandOnly);
    this.addKit(
      'dead',
      snags.map((s) => ({ ...s, scale: s.scale * 0.62 })),
      (s, part) =>
        part.tuft ? healStart.deadTufts(s.threshold) : part.leaf ? 0 : healStart.deadBark(s.threshold),
    );
    for (const t of snags) {
      this.obstacles.push([t.x, t.z, 1.2 * t.scale]);
      this.solids.push({ x: t.x, y: t.y, z: t.z, r: 0.24 * t.scale, h: 3 });
    }
    // driftwood along the old tide line
    const wood = scatter(24, 26, 0.85).filter((s) => {
      const d = coastZ(s.x, seed) - s.z;
      return d > 1 && d < 9;
    });
    this.addKit('log', wood, (s, part) =>
      part.tuft ? healStart.logTufts(s.threshold) : part.leaf ? 0 : healStart.logBark(s.threshold),
    );
  }

  private place(geo: THREE.BufferGeometry, mat: THREE.Material, items: Placed[], cast: boolean) {
    if (!items.length) return;
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const lean = new THREE.Quaternion();
    items.forEach((it, i) => {
      e.set(it.tilt ?? 0, it.yaw ?? it.s.rot, (it.tilt ?? 0) * 0.6);
      q.setFromEuler(e);
      if (it.up) q.premultiply(lean.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, p.set(...it.up)));
      p.set(it.s.x, it.s.y + (it.lift ?? 0), it.s.z);
      m.compose(p, q, sc.set(it.sx, it.sy, it.sz));
      mesh.setMatrixAt(i, m);
    });
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    // the shared geometry is not the chunk's to dispose
    this.rockMeshes.push(mesh);
    this.group.add(mesh);
  }

  /** Ice blocks reuse the rock kit's chunk and boulder shapes. */
  private placeKit(items: Placed[], mat: THREE.Material) {
    const shapes = rockKit().filter((v) => v.kind === 'chunk' || v.kind === 'slab');
    if (!shapes.length) return;
    shapes.forEach((v, vi) => {
      const mine = items.filter((_, i) => i % shapes.length === vi);
      const r = v.geometry.boundingSphere?.radius ?? 1;
      this.place(
        v.geometry,
        mat,
        mine.map((it) => ({ ...it, sx: it.sx / r, sy: it.sy / r, sz: it.sz / r, lift: -it.sy * 0.2 })),
        true,
      );
    });
  }

  private addKit(kind: VegKind, items: Scatter[], heal: (s: Scatter, part: VegPart) => number) {
    const variants = vegVariants(kind);
    if (!variants.length || !items.length) return;
    variants.forEach((v, vi) => {
      const mine = items.filter((s) => Math.floor(s.rot * 997) % variants.length === vi);
      if (!mine.length) return;
      for (const part of v.parts) {
        const levels = part.leaf || kind === 'dead' ? 3 : 1;
        for (let lv = 0; lv < levels; lv++) {
          const g = leafLod(part, lv).clone();
          const mesh = new THREE.InstancedMesh(
            g,
            part.tuft ? tuftMaterial(this.terraform) : vegMaterial(part.leaf, this.terraform),
            mine.length,
          );
          const healAt = new Float32Array(mine.length);
          const m = new THREE.Matrix4();
          const q = new THREE.Quaternion();
          const p = new THREE.Vector3();
          const sc = new THREE.Vector3();
          mine.forEach((s, i) => {
            q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, s.rot);
            m.compose(p.set(s.x, s.y - 0.08, s.z), q, sc.setScalar(s.scale));
            mesh.setMatrixAt(i, m);
            healAt[i] = heal(s, part);
          });
          g.setAttribute(
            'aThr',
            new THREE.InstancedBufferAttribute(new Float32Array(mine.length).fill(2), 1),
          );
          g.setAttribute('aSwap', new THREE.InstancedBufferAttribute(new Float32Array(mine.length), 1));
          g.setAttribute('aHeal', new THREE.InstancedBufferAttribute(healAt, 1));
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          if (part.leaf) mesh.userData.noAO = true;
          if (part.tuft) mesh.userData.from = Math.min(...healAt);
          mesh.computeBoundingSphere();
          if (levels > 1) {
            mesh.visible = lv === 0;
            mesh.userData.lod = lv + 1;
            this.lodMeshes[lv].push(mesh);
          }
          this.meshes.push(mesh);
          this.group.add(mesh);
        }
      }
    });
    this.showLevel();
  }

  private showLevel() {
    const t = this.terraform.value;
    for (const m of this.meshes) {
      const lod = m.userData.lod as number | undefined;
      const sprouted = m.userData.from === undefined || t >= (m.userData.from as number);
      m.visible = sprouted && (!lod || lod === this.level + 1);
    }
  }

  private tKey = -1;
  /** Distance detail, as render/vegetation.ts does it. */
  updateLod(x: number, z: number) {
    const d = Math.hypot(x - this.centreX, z - this.centreZ);
    let lv = this.level;
    if (lv === 0 && d > 108) lv = 1;
    else if (lv === 1 && d < 92) lv = 0;
    else if (lv === 1 && d > 193) lv = 2;
    else if (lv === 2 && d < 177) lv = 1;
    const tKey = Math.round(this.terraform.value * 200);
    if (lv !== this.level || tKey !== this.tKey) {
      this.level = lv;
      this.tKey = tKey;
      this.showLevel();
      const frac = [1, 0.6, 0.35][lv];
      for (const m of this.rockMeshes) {
        m.userData.full ??= m.count;
        m.count = Math.max(1, Math.ceil((m.userData.full as number) * frac));
      }
    }
    const shadows = this.shadows ? d < 138 : d < 122;
    if (shadows !== this.shadows) {
      this.shadows = shadows;
      for (const m of this.meshes) m.castShadow = shadows;
      for (const m of this.rockMeshes) m.castShadow = shadows;
    }
  }

  dispose() {
    for (const m of this.rockMeshes) m.dispose();
    for (const m of this.meshes) {
      m.geometry.dispose();
      m.dispose();
    }
  }
}
