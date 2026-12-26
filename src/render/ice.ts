/**
 * The ice that seals Frost Spine's buildings until the zone is restored (sim/ice.ts): rounded, clouded masses with
 * fluted flanks and snow lying on top, solid until their Vi is reached, then slumping away. One mesh per place.
 */
import * as THREE from 'three';
import type { Physics } from '../physics/physics';
import { ICE_SEALS, iceMelted, type IceBlock, type IceSeal } from '../sim/ice';
import { LANDMARK_BY_ID } from '../sim/landmark-data';
import { landmarkFloor, localToWorld } from '../sim/terrain';
import { frostTextures, FROST_SNOW_GLSL } from './frost-ground';

/** seconds the melt takes on screen */
const MELT_SECONDS = 7;
/** points round a block: enough that a long one still looks rounded */
const segmentsFor = (b: IceBlock) => Math.min(150, Math.max(56, Math.round((b.hx + b.hz) * 4)));
/** rings up the dome above the foot */
const RINGS = 14;

/** Smooth value noise, 0..1. */
function noise(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fade = (t: number) => t * t * (3 - 2 * t);
  const fx = fade(x - ix);
  const fy = fade(y - iy);
  const fz = fade(z - iz);
  const at = (a: number, b: number, c: number) => {
    const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const lerp = THREE.MathUtils.lerp;
  const plane = (c: number) =>
    lerp(lerp(at(ix, iy, c), at(ix + 1, iy, c), fx), lerp(at(ix, iy + 1, c), at(ix + 1, iy + 1, c), fx), fy);
  return lerp(plane(iz), plane(iz + 1), fz);
}

/** Distance from the block's centre to its rounded-box outline along angle `a`. */
const outline = (b: IceBlock, a: number) =>
  Math.pow(Math.pow(Math.abs(Math.cos(a)) / b.hx, 4) + Math.pow(Math.abs(Math.sin(a)) / b.hz, 4), -0.25);

/**
 * What stops the player: an upright wall round the block's outline, taller than the ice. The lumpy surface itself has
 * ledges that could be jumped up one after another.
 */
function addWall(b: IceBlock, pos: number[], index: number[]) {
  const base = pos.length / 3;
  const segments = segmentsFor(b);
  for (const y of [-1.2, b.h + 2])
    for (let s = 0; s < segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      const r = outline(b, a) + 0.65;
      pos.push(b.lx + Math.cos(a) * r, y, b.lz + Math.sin(a) * r);
    }
  for (let s = 0; s < segments; s++) {
    const p = base + s;
    const q = base + ((s + 1) % segments);
    index.push(p, p + segments, q, q, p + segments, q + segments);
  }
}

/**
 * One block as positions about (0, floor, 0) of its landmark: a rounded-box plan with near-vertical flanks and a low
 * domed top. Noise only ever pushes outwards, so the doors inside stay covered.
 */
function addBlock(b: IceBlock, seed: number, pos: number[], index: number[]) {
  const base = pos.length / 3;
  const segments = segmentsFor(b);
  // foot below the ground, then the dome
  const rows: [scale: number, y: number][] = [
    [1.03, -1.2],
    [1.05, 0],
  ];
  for (let i = 1; i < RINGS; i++) {
    const a = (i / RINGS) * (Math.PI / 2);
    rows.push([Math.sqrt(Math.cos(a)), b.h * Math.sqrt(Math.sin(a))]);
  }
  for (const [scale, y] of rows)
    for (let s = 0; s < segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      const c = Math.cos(a);
      const n = Math.sin(a);
      const r = outline(b, a);
      const x = c * r * scale;
      const z = n * r * scale;
      const lump =
        noise(x * 0.42 + seed, y * 0.3, z * 0.42) * 0.55 + noise(x * 1.3, y * 0.9, z * 1.3 + seed) * 0.2;
      // upright runnels down the flanks, where meltwater froze again
      const flute =
        Math.pow(Math.abs(Math.sin(a * Math.round((b.hx + b.hz) * 2.2) + lump * 7)), 3) * 0.22 * scale;
      const out = lump + flute;
      const top = (noise(x * 0.6, seed, z * 0.6) - 0.35) * 0.7 * (1 - scale);
      pos.push(b.lx + x + c * out, y < 0 ? y : Math.max(0, y + top), b.lz + z + n * out);
    }
  const apex = pos.length / 3;
  pos.push(b.lx, b.h + 0.2, b.lz);
  for (let j = 0; j < rows.length - 1; j++)
    for (let s = 0; s < segments; s++) {
      const p = base + j * segments + s;
      const q = base + j * segments + ((s + 1) % segments);
      index.push(p, p + segments, q, q, p + segments, q + segments);
    }
  const last = base + (rows.length - 1) * segments;
  for (let s = 0; s < segments; s++) index.push(last + s, apex, last + ((s + 1) % segments));
}

function iceMaterial(opacity: { value: number }) {
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.14,
    metalness: 0,
    emissive: 0x06202e,
    transparent: true,
    depthWrite: true,
  });
  const { detail, pbr } = frostTextures();
  m.customProgramCacheKey = () => 'frost-ice-seal';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uOpacity = opacity;
    shader.uniforms.tDetail = { value: detail };
    shader.uniforms.tAlb = { value: pbr.albedo };
    shader.uniforms.tNrm = { value: pbr.normal };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vIceW;\nvarying vec3 vIceN;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vIceW = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vIceN = mat3(modelMatrix) * objectNormal;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vIceW; varying vec3 vIceN;
        uniform float uOpacity; uniform sampler2D tDetail;
        uniform highp sampler2DArray tAlb; uniform highp sampler2DArray tNrm;
        ${FROST_SNOW_GLSL}
        vec3 iceBlend() {
          vec3 w = pow(abs(normalize(vIceN)), vec3(4.0));
          return w / (w.x + w.y + w.z);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 iw = iceBlend();
        vec3 q = vIceW * 0.16;
        vec3 ice = texture(tAlb, vec3(q.zy, 1.0)).rgb * iw.x + texture(tAlb, vec3(q.xz, 1.0)).rgb * iw.y
          + texture(tAlb, vec3(q.xy, 1.0)).rgb * iw.z;
        // clouded blue depths with paler frozen runs
        float run = texture2D(tDetail, vec2((vIceW.x + vIceW.z) * 0.14, vIceW.y * 0.025)).r;
        ice *= mix(vec3(0.62, 0.92, 1.14), vec3(1.15, 1.25, 1.3), smoothstep(0.42, 0.68, run));
        float grain = texture2D(tDetail, vIceW.xz * 0.23).r;
        float cap = smoothstep(0.62, 0.86, normalize(vIceN).y + (grain - 0.5) * 0.45);
        vec3 lying = texture(tAlb, vec3(vIceW.xz * 0.13, 0.0)).rgb * snowTint(vIceW.xz);
        diffuseColor.rgb = mix(ice, lying, cap);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.7, cap);',
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec3 nx = texture(tNrm, vec3(q.zy, 1.0)).xyz * 2.0 - 1.0;
          vec3 ny = texture(tNrm, vec3(q.xz, 1.0)).xyz * 2.0 - 1.0;
          vec3 nz = texture(tNrm, vec3(q.xy, 1.0)).xyz * 2.0 - 1.0;
          vec3 bump = vec3(0.0, nx.y, nx.x) * iw.x + vec3(ny.x, 0.0, -ny.y) * iw.y + vec3(nz.x, nz.y, 0.0) * iw.z;
          normal = normalize(normal + mat3(viewMatrix) * (bump * (1.0 - cap) + snowRipple(vIceW.xz) * cap));
        }`,
      )
      .replace(
        '#include <opaque_fragment>',
        `// clear face on, milky at the edges; the snow on top is solid
        float rim = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 2.0);
        outgoingLight += vec3(0.1, 0.25, 0.34) * rim * (1.0 - cap);
        diffuseColor.a = mix(clamp(uOpacity + rim * 0.35, 0.0, 1.0), min(1.0, uOpacity * 1.6), cap);
        #include <opaque_fragment>`,
      );
  };
  return m;
}

interface Seal {
  def: IceSeal;
  mesh: THREE.Mesh;
  opacity: { value: number };
  solid: { positions: Float32Array; indices: Uint32Array };
  floorY: number;
  /** 0 frozen, 0..1 slumping, 1 gone */
  melt: number;
  solidNow: boolean;
}

export class IceSeals {
  readonly group = new THREE.Group();
  private readonly seals: Seal[] = [];
  private started = false;

  constructor(
    seed: number,
    private readonly physics: Physics,
  ) {
    for (const def of ICE_SEALS) {
      const at = LANDMARK_BY_ID[def.id];
      const floorY = landmarkFloor(def.id, seed);
      const pos: number[] = [];
      const index: number[] = [];
      def.blocks.forEach((b, i) => addBlock(b, i * 7.3 + at.x * 0.01, pos, index));
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(index);
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      const opacity = { value: 0.7 };
      const mesh = new THREE.Mesh(geo, iceMaterial(opacity));
      mesh.name = `ice-${def.id}`;
      mesh.position.set(at.x, floorY, at.z);
      mesh.rotation.y = at.rot;
      mesh.receiveShadow = true;
      mesh.userData.noAO = true;
      this.group.add(mesh);
      const wall: number[] = [];
      const faces: number[] = [];
      for (const b of def.blocks) addWall(b, wall, faces);
      const world = new Float32Array(wall.length);
      for (let i = 0; i < wall.length; i += 3) {
        const [x, z] = localToWorld(at, wall[i], wall[i + 2]);
        world.set([x, floorY + wall[i + 1], z], i);
      }
      const solid = { positions: world, indices: new Uint32Array(faces) };
      this.seals.push({ def, mesh, opacity, solid, floorY, melt: 0, solidNow: false });
    }
  }

  /**
   * Follows the zone's Vi: thins the ice as its threshold nears, and melts it once reached. Returns the places whose
   * ice has just started to go (nothing on the first call, so a loaded game announces nothing).
   */
  update(dt: number, vi: number): IceSeal[] {
    const gone: IceSeal[] = [];
    for (const s of this.seals) {
      const melted = iceMelted(s.def, vi);
      if (melted && s.melt === 0 && this.started) gone.push(s.def);
      if (melted) s.melt = this.started ? Math.min(1, s.melt + Math.max(1e-6, dt) / MELT_SECONDS) : 1;
      else s.melt = 0;
      if (s.solidNow === melted) {
        s.solidNow = !melted;
        if (melted) this.physics.clearSolids(`ice:${s.def.id}`);
        else this.physics.setSolids(`ice:${s.def.id}`, [s.solid]);
      }
      s.mesh.visible = s.melt < 1;
      s.mesh.scale.y = 1 - 0.97 * s.melt * s.melt;
      // it clears a little as the thaw works into it
      s.opacity.value = (0.7 - 0.22 * Math.min(1, vi / s.def.vi)) * (1 - s.melt);
    }
    this.started = true;
    return gone;
  }
}
