import * as THREE from 'three';
import { stormFog } from './heightfog';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { activeZone } from '../sim/zone';
import { frostTextures, FROST_SNOW_GLSL } from './frost-ground';
import { LANDMARK_BY_ID, landmarksOf, type LandmarkDef, type LandmarkId } from '../sim/landmark-data';
import { landmarkFloor, localToWorld, worldToLocal } from '../sim/terrain';

/**
 * Dust Basin landmarks (Vault + Annex, Lantern, Pumphouse, Bone Orchard, Launch Platform): the approved Blender
 * exports in public/models/landmarks (textures shrunk by tools/shrink_glb_textures.py). Each is loaded once,
 * placed on its levelled pad, and exposes solid triangle data for Rapier and the Vault's sliding airlock door.
 */

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const url = (glb: string) => `${import.meta.env.BASE_URL}models/landmarks/${glb}.glb`;

/** How much of the scene fog landmarks keep: they are big beacons the player is meant to see from afar. */
const FOG_SCALE: Partial<Record<LandmarkId, number>> = {
  lantern: 0.08,
  pumphouse: 0.35,
  bone_orchard: 0.35,
  launch_platform: 0.3,
  mast_station: 0.5,
  lock_works: 0.3,
  sea_barrier: 0.5,
  icebreaker: 0.5,
  high_camp: 0.3,
  ferry_terminal: 0.6,
  glasshouse: 0.4,
  exchange: 0.45,
  central_station: 0.45,
  twin_towers: 0.45,
  gatehouse: 0.4,
  signal_tower: 0.1,
};

/** The Drowned City's buildings are many and detailed: past this they are lost in the haze and not drawn. */
const CITY_SIGHT = 650;

export interface SolidMesh {
  positions: Float32Array;
  indices: Uint32Array;
}

export interface LandmarkInstance {
  def: LandmarkDef;
  group: THREE.Group;
  floorY: number;
  /** world-space triangle data for collision (everything solid except glass, lights, screens and moving doors) */
  solids: SolidMesh[];
  loaded: boolean;
  /** bounding radius around (def.x, def.z), for loading/collision streaming */
  radius: number;
  /** Frost Spine: how far the snow has gone from this place, 0 frozen .. 1 thawed */
  melt: number;
}

/** A part of a Frost Spine model that settles away with the thaw (snow lying on things, drifts, icicles). */
interface Melting {
  node: THREE.Object3D;
  y: number;
  /** metres it sinks by the time it is gone */
  drop: number;
  /** hidden from this much melt on */
  gone: number;
}

/**
 * How much of the snow has gone at a site this high, for this zone progress: the low coast thaws first and the
 * summit last, matching the ground (render/frost-ground.ts).
 */
export function meltAt(floorY: number, thaw: number): number {
  const hold = 0.34 + THREE.MathUtils.smoothstep(floorY, 5, 60) * 0.78 - thaw * 1.12;
  return 1 - THREE.MathUtils.smoothstep(hold, -0.05, 0.25);
}

/** Placeholder dressing replaced by the shared rock kit. */
const DROP_MATERIALS = /^lm_concrete_dark_sur$/;
const NOT_SOLID =
  /glass|lights|screen|treads|^snow|^adoor|^airlock_door|^annex_door|^lantern_door|^ph_door|lens|rime_plug_rock|bo_char|warden_key|beacon/i;
/** Snow drifts in the Frost Spine models: solid while they lie, gone (and walkable through) once thawed. */
const DRIFT = /^drift_/i;
/** Door leaves in the Frost Spine models, hinged at their node origin: 'l' or 'r' as seen from outside. */
const LEAF = /^adoor_([lr])_/i;
/** Collision-only meshes in a model (the smooth ramp under the Lantern's stair, its rails): solid but never drawn. */
const COLLISION_ONLY = /^col_/i;

/**
 * Doors of the far landmarks open on their own when the player walks up (Matt, 2026-12-17): the Lantern's blast
 * door sinks into the floor; the Pumphouse's double doors swing inward on their hinges.
 */
interface AutoDoor {
  landmark: LandmarkId;
  /** world (x, z) the distance is measured from */
  at: [number, number, number];
  open: number;
  target: number;
  seconds: number;
  apply(open: number): void;
}
const AUTO_DOOR_RADIUS = 4.5;
/** Centre of the Vault Annex doorway in vault-model (x, z): the hall's north wall. */
export const ANNEX_DOOR: [number, number] = [-2.2, -4.7];
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Warm lamps inside landmarks, at model-local (x, y, z) beside the lamp fittings in the models (lm_lantern.py,
 * lm_pumphouse.py). The game lends them lights from its small pool when the player is close.
 */
export const INTERIOR_LAMPS: { landmark: LandmarkId; at: [number, number, number]; intensity: number }[] = [
  // Vault hall and airlock
  { landmark: 'vault', at: [0, 2.5, -2.2], intensity: 45 },
  { landmark: 'vault', at: [0.6, 2.5, 1.6], intensity: 45 },
  { landmark: 'vault', at: [0, 2.4, 6], intensity: 45 },
  // Lantern: ground floor hall, up the stair, both landings and the lamp room
  { landmark: 'lantern', at: [0, 6.4, -2.4], intensity: 32 },
  { landmark: 'lantern', at: [0, 5.8, 2.2], intensity: 32 },
  { landmark: 'lantern', at: [-2.0, 12.2, -0.4], intensity: 22 },
  { landmark: 'lantern', at: [-0.1, 15.0, -2.3], intensity: 18 },
  { landmark: 'lantern', at: [0, 22.3, 1.9], intensity: 22 },
  { landmark: 'lantern', at: [-1.6, 25.0, 0.9], intensity: 18 },
  { landmark: 'lantern', at: [-1.6, 29.6, 0.3], intensity: 22 },
  { landmark: 'lantern', at: [0, 33.0, 1.7], intensity: 6 },
  // Pumphouse pump room
  { landmark: 'pumphouse', at: [7.24, 3.45, 5.15], intensity: 30 },
  { landmark: 'pumphouse', at: [7.74, 3.45, 3.21], intensity: 26 },
  { landmark: 'pumphouse', at: [3.7, 3.25, 5.68], intensity: 26 },
  // Launch Platform control booth
  { landmark: 'launch_platform', at: [-12.0, 2.45, 2.0], intensity: 9 },
  // Frost Spine (positions printed by art/tools/fs_*.py): the crate lamp, then the Mast Station hut
  { landmark: 'mast_station', at: [8.45, 2.6, 1.6], intensity: 16 },
  { landmark: 'mast_station', at: [16.4, 2.5, -15.3], intensity: 34 },
  { landmark: 'mast_station', at: [22.3, 2.5, -15.0], intensity: 30 },
  // Lock and Engine Works: the engine hall and the gatehouse
  { landmark: 'lock_works', at: [-3.0, 4.6, 12.4], intensity: 70 },
  { landmark: 'lock_works', at: [7.0, 4.6, 12.4], intensity: 70 },
  { landmark: 'lock_works', at: [-9.5, 3.6, 7.5], intensity: 40 },
  { landmark: 'lock_works', at: [-20.5, 2.8, 9.0], intensity: 30 },
  { landmark: 'sea_barrier', at: [92.35, 3.9, 300.87], intensity: 22 },
  // icebreaker: mess, bridge, hold and engine room
  { landmark: 'icebreaker', at: [-8.2, 5.9, -0.6], intensity: 30 },
  { landmark: 'icebreaker', at: [-2.8, 5.9, -0.2], intensity: 22 },
  { landmark: 'icebreaker', at: [-4.1, 8.98, -0.3], intensity: 26 },
  { landmark: 'icebreaker', at: [4.5, 2.6, -0.2], intensity: 26 },
  { landmark: 'icebreaker', at: [12.5, 2.6, -0.6], intensity: 20 },
  { landmark: 'icebreaker', at: [-10.5, 2.8, -0.6], intensity: 26 },
  { landmark: 'icebreaker', at: [-16.5, 2.6, 1.0], intensity: 22 },
  { landmark: 'icebreaker', at: [-12.0, 2.6, 3.4], intensity: 20 },
  // Saltfall: the four houses, the cannery and the snow tunnel
  { landmark: 'saltfall', at: [-26.6, 2.35, -11.0], intensity: 22 },
  { landmark: 'saltfall', at: [-12.6, 2.35, 11.0], intensity: 22 },
  { landmark: 'saltfall', at: [-9.4, 2.3, 11.0], intensity: 18 },
  { landmark: 'saltfall', at: [-2.6, 2.35, -12.5], intensity: 22 },
  { landmark: 'saltfall', at: [-31.6, 2.35, 12.0], intensity: 22 },
  { landmark: 'saltfall', at: [17.0, 3.6, 1.6], intensity: 45 },
  { landmark: 'saltfall', at: [24.0, 3.6, 1.6], intensity: 45 },
  { landmark: 'saltfall', at: [30.0, 3.0, 3.0], intensity: 30 },
  { landmark: 'saltfall', at: [-2.0, 1.8, -6.5], intensity: 8 },
  // Glacier Camp domes and ice-cave lab
  { landmark: 'glacier_camp', at: [-9.0, 2.4, 3.0], intensity: 24 },
  { landmark: 'glacier_camp', at: [1.5, 2.4, 7.0], intensity: 24 },
  { landmark: 'glacier_camp', at: [9.5, 2.4, -0.5], intensity: 24 },
  { landmark: 'glacier_camp', at: [-1.6, 2.6, -12.9], intensity: 30 },
  { landmark: 'glacier_camp', at: [-0.5, 2.4, -10.0], intensity: 14 },
  // High Camp tents and chart box
  { landmark: 'high_camp', at: [-6.0, 1.75, 4.0], intensity: 14 },
  { landmark: 'high_camp', at: [5.5, 1.6, 5.5], intensity: 14 },
  { landmark: 'high_camp', at: [8.0, 1.45, -3.5], intensity: 14 },
  { landmark: 'high_camp', at: [-2.65, 1.4, -5.5], intensity: 8 },
  // Drowned City (positions printed by art/tools/dc_*.py): the ferry hall and its office first
  { landmark: 'ferry_terminal', at: [36, 5.2, -32], intensity: 60 },
  { landmark: 'ferry_terminal', at: [48, 5.2, -32], intensity: 60 },
  { landmark: 'ferry_terminal', at: [56, 5.2, -32], intensity: 60 },
  { landmark: 'ferry_terminal', at: [63.6, 3.4, -39], intensity: 22 },
  { landmark: 'lowmarket', at: [-23.2, 5.55, -14], intensity: 20 },
  { landmark: 'lowmarket', at: [-5.2, 5.55, -16], intensity: 20 },
  { landmark: 'lowmarket', at: [15.8, 5.55, -14], intensity: 20 },
  { landmark: 'lowmarket', at: [-21.2, 5.55, 16], intensity: 20 },
  { landmark: 'lowmarket', at: [21.8, 5.55, 14], intensity: 20 },
  { landmark: 'lowmarket', at: [-2.6, 3.3, 12], intensity: 26 },
  { landmark: 'lowmarket', at: [4.8, 3.3, 12], intensity: 26 },
  { landmark: 'glasshouse', at: [-19, 3.3, 0], intensity: 30 },
  { landmark: 'glasshouse', at: [-1, 3.3, 0], intensity: 30 },
  { landmark: 'glasshouse', at: [26, 2.4, -4], intensity: 20 },
  { landmark: 'exchange', at: [-13, 13.8, 1], intensity: 90 },
  { landmark: 'exchange', at: [13, 13.8, 1], intensity: 90 },
  { landmark: 'exchange', at: [0, 13.8, -8], intensity: 90 },
  { landmark: 'exchange', at: [-9, 20.9, 1], intensity: 70 },
  { landmark: 'exchange', at: [9, 20.9, 1], intensity: 70 },
  { landmark: 'exchange', at: [0, 20.9, -12], intensity: 70 },
  { landmark: 'exchange', at: [0, 4, -7], intensity: 40 },
  { landmark: 'exchange', at: [0, 3.6, -12], intensity: 24 },
  { landmark: 'exchange', at: [-12, 4.4, 8], intensity: 30 },
  { landmark: 'central_station', at: [-28, 4.6, 7], intensity: 70 },
  { landmark: 'central_station', at: [28, 4.6, -7], intensity: 70 },
  { landmark: 'central_station', at: [-8, 4.6, 15], intensity: 40 },
  { landmark: 'central_station', at: [-30, 9.6, 16], intensity: 50 },
  { landmark: 'central_station', at: [30, 9.6, 16], intensity: 50 },
  { landmark: 'central_station', at: [0, 8.4, 12], intensity: 60 },
  { landmark: 'twin_towers', at: [-14, 10, 0], intensity: 45 },
  { landmark: 'twin_towers', at: [-14, 16.6, 0], intensity: 45 },
  { landmark: 'twin_towers', at: [16, 15, 6], intensity: 45 },
  { landmark: 'twin_towers', at: [16, 22, 6], intensity: 45 },
  { landmark: 'gatehouse', at: [-7, 13, 4], intensity: 45 },
  { landmark: 'gatehouse', at: [3, 13, -1], intensity: 35 },
  { landmark: 'gatehouse', at: [-12, 17.5, 0], intensity: 30 },
  { landmark: 'gatehouse', at: [-4, 17.5, 0], intensity: 30 },
  { landmark: 'signal_tower', at: [-4.04, 3.6, -3.7], intensity: 40 },
  { landmark: 'signal_tower', at: [3.05, 19.6, -3.84], intensity: 40 },
  { landmark: 'signal_tower', at: [-4.26, 37.6, 0], intensity: 40 },
  { landmark: 'signal_tower', at: [3.62, 55.6, 0], intensity: 40 },
  { landmark: 'signal_tower', at: [0, 72.4, 0], intensity: 45 },
];

/** A soft round glow for a lamp seen from far off: a bright heart fading out ("r,g,b" colours). */
function glowTexture(heart: string, rim: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, `rgba(${heart},1)`);
  grd.addColorStop(0.25, `rgba(${rim},0.55)`);
  grd.addColorStop(1, `rgba(${rim},0)`);
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function patchFog(mat: THREE.Material, scale: number) {
  const m = mat as THREE.MeshStandardMaterial;
  if (!('onBeforeCompile' in m) || m.userData.fogged) return;
  m.userData.fogged = true;
  const u = { value: scale * scale };
  const before = m.userData.snowShaded ? m.onBeforeCompile : null;
  m.onBeforeCompile = (s, renderer) => {
    before?.call(m, s, renderer);
    s.uniforms.uFogScale = u;
    s.uniforms.uStorm = stormFog;
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <fog_pars_fragment>',
        '#include <fog_pars_fragment>\nuniform float uFogScale;\nuniform float uStorm;',
      )
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
          float fogFactor = 1.0 - exp(-mix(uFogScale, 1.0, uStorm) * fogDensity * fogDensity * vFogDepth * vFogDepth);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
        #endif`,
      );
  };
  m.customProgramCacheKey = () => `lmfog${scale}${before ? '-snow' : ''}`;
}

/**
 * Lying snow on the Frost Spine models (roof blankets and drifts) takes the ground's own snow colour, ripples and
 * sheen by world position, like the drifts in render/frost-props.ts, so it does not read as smooth white blobs.
 */
function shadeSnow(m: THREE.MeshStandardMaterial) {
  if (m.userData.snowShaded) return;
  m.userData.snowShaded = true;
  m.color.setRGB(1, 1, 1);
  const { detail, pbr } = frostTextures();
  m.customProgramCacheKey = () => 'frost-model-snow';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.tDetail = { value: detail };
    shader.uniforms.tAlb = { value: pbr.albedo };
    shader.uniforms.tNrm = { value: pbr.normal };
    shader.uniforms.tOrm = { value: pbr.orm };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSnowW;\nvarying vec3 vSnowN;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vSnowW = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vSnowN = mat3(modelMatrix) * objectNormal;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vSnowW; varying vec3 vSnowN;
        uniform sampler2D tDetail;
        uniform highp sampler2DArray tAlb; uniform highp sampler2DArray tNrm; uniform highp sampler2DArray tOrm;
        ${FROST_SNOW_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 a2 = texture(tAlb, vec3(mat2(0.82, -0.57, 0.57, 0.82) * vSnowW.xz * 0.13 * 0.19 + 0.3, 0.0)).rgb;
        vec3 lying = texture(tAlb, vec3(vSnowW.xz * 0.13, 0.0)).rgb * clamp(0.45 + 0.55 * dot(a2, vec3(0.333)) / 0.62, 0.7, 1.3);
        // the ground map is laid from above: steep flanks take it from the side, so it does not smear into streaks
        float flatness = smoothstep(0.45, 0.85, normalize(vSnowN).y);
        vec3 flank = texture(tAlb, vec3(vec2(vSnowW.x + vSnowW.z, vSnowW.y) * 0.13, 0.0)).rgb;
        diffuseColor.rgb *= mix(flank, lying, flatness) * snowTint(vSnowW.xz) * (0.9 + 0.2 * texture2D(tDetail, vSnowW.xz * 0.0045).r);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec3 tn = texture(tNrm, vec3(vSnowW.xz * 0.13, 0.0)).xyz * 2.0 - 1.0;
          float up = smoothstep(0.45, 0.85, normalize(vSnowN).y);
          normal = normalize(normal + mat3(viewMatrix) * (snowRipple(vSnowW.xz) + vec3(tn.x, 0.0, -tn.y) * 0.72) * up);
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = texture(tOrm, vec3(vSnowW.xz * 0.13, 0.0)).y;',
      );
  };
}

function solidsOf(root: THREE.Object3D, skip?: RegExp): SolidMesh[] {
  root.updateMatrixWorld(true);
  const out: SolidMesh[] = [];
  const v = new THREE.Vector3();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    // a node counts as non-solid when it or any ancestor below the root has a non-solid name
    for (let p: THREE.Object3D | null = mesh; p && p !== root; p = p.parent)
      if (NOT_SOLID.test(p.name) || skip?.test(p.name)) return;
    const mat = mesh.material as THREE.Material;
    if (mat.transparent) return;
    const pos = mesh.geometry.getAttribute('position');
    const positions = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      positions[i * 3] = v.x;
      positions[i * 3 + 1] = v.y;
      positions[i * 3 + 2] = v.z;
    }
    const idx = mesh.geometry.index;
    const indices = new Uint32Array(idx ? idx.count : pos.count);
    if (idx) for (let i = 0; i < idx.count; i++) indices[i] = idx.getX(i);
    else for (let i = 0; i < pos.count; i++) indices[i] = i;
    out.push({ positions, indices });
  });
  return out;
}

export class Landmarks {
  readonly group = new THREE.Group();
  readonly items = new Map<LandmarkId, LandmarkInstance>();
  /** 0 closed .. 1 open */
  airlockOpen = 0;
  /** Called when the airlock door starts opening (true) or closing (false). */
  onDoor: ((open: boolean) => void) | null = null;
  private airlockTarget = 0;
  private airlockDoor: THREE.Object3D | null = null;
  private airlockBase = new THREE.Vector3();
  private glow: THREE.Sprite | null = null;
  private autoDoors: AutoDoor[] = [];
  /** Called when a Lantern or Pumphouse door starts opening (true) or closing (false). */
  onAutoDoor: ((open: boolean, at: [number, number, number]) => void) | null = null;
  /** The Vault Annex blast door: sealed until the Warden Key unlocks it, then it swings open when the player is near. */
  private annexDoor: THREE.Object3D | null = null;
  private annexBaseQ = new THREE.Quaternion();
  private annexOpen = 0;
  private annexTarget = 0;
  /** Set by the game once the Annex is unsealed (world.annexOpen). */
  annexUnlocked = false;
  /** Called when the Annex door starts opening (true) or closing (false). */
  onAnnexDoor: ((open: boolean) => void) | null = null;
  private wardenKey: THREE.Object3D | null = null;
  private keyTaken = false;
  private melting = new Map<LandmarkId, { parts: Melting[]; solid: SolidMesh[]; drifts: SolidMesh[] }>();
  private thaw = 0;
  /** Called when a landmark's collision changes (its drifts went, or came back). */
  onSolids: ((id: LandmarkId) => void) | null = null;
  private lens: THREE.Object3D | null = null;
  private lensMat: THREE.MeshStandardMaterial | null = null;
  private signal: { sprite: THREE.Sprite; mat: THREE.MeshStandardMaterial } | null = null;
  private readonly city = activeZone() === 'drowned';

  constructor(seed: number) {
    for (const def of landmarksOf(activeZone())) {
      const group = new THREE.Group();
      group.name = def.id;
      const floorY = landmarkFloor(def.id, seed);
      group.position.set(def.x, floorY + 0.02, def.z);
      group.rotation.y = def.rot;
      group.visible = false;
      this.group.add(group);
      let radius = 0;
      for (const [fx, fz] of [
        [def.foot.x0, def.foot.z0],
        [def.foot.x1, def.foot.z1],
      ])
        radius = Math.max(radius, Math.hypot(fx, fz));
      this.items.set(def.id, {
        def,
        group,
        floorY,
        solids: [],
        loaded: false,
        radius: def.reach ?? radius + 4,
        melt: 0,
      });
    }
  }

  /** Loads one landmark (and its dressing). Resolves once it is in the scene. */
  async load(id: LandmarkId): Promise<LandmarkInstance> {
    const inst = this.items.get(id)!;
    if (inst.loaded) return inst;
    const files = [inst.def.glb, ...(inst.def.extra ?? [])].filter(Boolean);
    const gltfs = await Promise.all(files.map((f) => loader.loadAsync(url(f))));
    const fogScale = FOG_SCALE[id] ?? 1;
    gltfs.forEach((g, i) => {
      // the Lantern dressing's dark icosphere "rocks" look nothing like the basin's rock kit: drop them
      // (Matt, 2026-12-16); the normal rock scatter fills in around the pad
      const drop: THREE.Object3D[] = [];
      g.scene.traverse((o) => {
        const mm = (o as THREE.Mesh).material as THREE.Material | undefined;
        if ((o as THREE.Mesh).isMesh && mm && !Array.isArray(mm) && DROP_MATERIALS.test(mm.name))
          drop.push(o);
      });
      drop.forEach((o) => o.removeFromParent());
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const mat = m.material as THREE.MeshStandardMaterial;
        if (COLLISION_ONLY.test(m.name)) {
          m.visible = false;
          return;
        }
        m.castShadow = !mat.transparent && i === 0;
        m.receiveShadow = !mat.transparent;
        m.frustumCulled = true;
        if (mat.name === 'fs_snow') shadeSnow(mat);
        if (fogScale < 1) patchFog(mat, fogScale);
        if (mat.map) mat.map.anisotropy = 4;
      });
      inst.group.add(g.scene);
    });
    // solids for collision, built from the main model and any dressing rocks
    inst.group.visible = true;
    inst.group.updateMatrixWorld(true);
    inst.solids = solidsOf(inst.group);
    this.setupMelt(id, inst);
    if (id === 'vault') {
      this.airlockDoor = inst.group.getObjectByName('airlock_door') ?? null;
      if (this.airlockDoor) this.airlockBase.copy(this.airlockDoor.position);
      // its node origin is the hinge (east edge): turning it about y swings the slab north into the Annex
      this.annexDoor = inst.group.getObjectByName('annex_door') ?? null;
      if (this.annexDoor) this.annexBaseQ.copy(this.annexDoor.quaternion);
    }
    if (id === 'bone_orchard') {
      this.wardenKey = inst.group.getObjectByName('warden_key') ?? null;
      if (this.wardenKey) this.wardenKey.visible = !this.keyTaken;
    }
    if (id === 'lantern') this.setupLantern(inst);
    if (id === 'signal_tower') this.setupSignal(inst);
    this.setupDoors(id, inst);
    inst.loaded = true;
    return inst;
  }

  /** Snow, icicles and drifts that the thaw takes away (only Frost Spine models have any). */
  private setupMelt(id: LandmarkId, inst: LandmarkInstance) {
    const parts: Melting[] = [];
    const drifts: SolidMesh[] = [];
    const nodes: THREE.Object3D[] = [];
    inst.group.traverse((o) => {
      if (/^(snow|drift)_/i.test(o.name) && !/^(snow|drift)_/i.test(o.parent?.name ?? '')) nodes.push(o);
    });
    if (!nodes.length) return;
    const box = new THREE.Box3();
    for (const node of nodes) {
      if (DRIFT.test(node.name)) {
        drifts.push(...solidsOf(node));
        box.setFromObject(node);
        parts.push({ node, y: node.position.y, drop: box.max.y - inst.floorY + 0.2, gone: 0.97 });
        continue;
      }
      // snow is a thin blanket: it sinks into whatever it lies on; icicles hang, so they just go
      parts.push({ node, y: node.position.y, drop: 0.45, gone: 0.97 });
      node.traverse((o) => {
        const mat = (o as THREE.Mesh).material as THREE.Material | undefined;
        if (mat && !Array.isArray(mat) && /ice/i.test(mat.name))
          parts.push({ node: o, y: o.position.y, drop: 0, gone: 0.4 });
      });
    }
    const solid = solidsOf(inst.group, DRIFT);
    this.melting.set(id, { parts, solid, drifts });
    inst.melt = -1;
    this.melt(id, inst);
  }

  private melt(id: LandmarkId, inst: LandmarkInstance) {
    const m = this.melting.get(id);
    if (!m) return;
    const next = meltAt(inst.floorY, this.thaw);
    if (Math.abs(next - inst.melt) < 0.004) return;
    const was = inst.melt > 0.5;
    const first = inst.melt < 0;
    inst.melt = next;
    for (const p of m.parts) {
      p.node.position.y = p.y - p.drop * next;
      p.node.visible = next < p.gone;
    }
    const gone = next > 0.5;
    if (first || gone !== was) {
      inst.solids = gone ? m.solid : [...m.solid, ...m.drifts];
      if (!first) this.onSolids?.(id);
    }
  }

  private setupDoors(id: LandmarkId, inst: LandmarkInstance) {
    const wp = new THREE.Vector3();
    this.setupLeaves(id, inst);
    if (id === 'lantern') {
      const door = inst.group.getObjectByName('lantern_door');
      if (!door) return;
      const base = door.position.clone();
      door.getWorldPosition(wp);
      this.autoDoors.push({
        landmark: id,
        at: [wp.x, wp.y + 1.5, wp.z],
        open: 0,
        target: 0,
        seconds: 0.9,
        // the slab is 4.3 m tall: sink it fully into the stair landing
        apply: (o) => (door.position.y = base.y - 4.4 * o),
      });
    }
    if (id === 'pumphouse') {
      const leaves: { pivot: THREE.Object3D; q: THREE.Quaternion; sign: number }[] = [];
      for (const [name, sign] of [
        ['ph_door_l', 1],
        ['ph_door_r', -1],
      ] as const) {
        const door = inst.group.getObjectByName(name);
        if (!door?.parent) continue;
        // the leaves' geometry sits 6.55 m along the node's z: hinge there, at the leaf's outer edge (x = 0)
        const pivot = new THREE.Object3D();
        pivot.position.copy(
          new THREE.Vector3(0, 0, 6.55).applyQuaternion(door.quaternion).add(door.position),
        );
        pivot.quaternion.copy(door.quaternion);
        door.parent.add(pivot);
        pivot.updateMatrixWorld(true);
        pivot.attach(door);
        leaves.push({ pivot, q: pivot.quaternion.clone(), sign });
      }
      if (!leaves.length) return;
      const mid = new THREE.Vector3();
      for (const l of leaves) mid.add(l.pivot.getWorldPosition(wp));
      mid.divideScalar(leaves.length);
      const turn = new THREE.Quaternion();
      const up = new THREE.Vector3(0, 1, 0);
      this.autoDoors.push({
        landmark: id,
        at: [mid.x, mid.y + 1.4, mid.z],
        open: 0,
        target: 0,
        seconds: 0.8,
        apply: (o) => {
          for (const l of leaves)
            l.pivot.quaternion.copy(l.q).multiply(turn.setFromAxisAngle(up, l.sign * o * Math.PI * 0.5));
        },
      });
    }
  }

  /** Frost Spine doors: each leaf swings inward on the hinge at its origin when the player walks up. */
  private setupLeaves(id: LandmarkId, inst: LandmarkInstance) {
    const found: THREE.Object3D[] = [];
    inst.group.traverse((o) => {
      if (LEAF.test(o.name) && !LEAF.test(o.parent?.name ?? '')) found.push(o);
    });
    const box = new THREE.Box3();
    const hinge = new THREE.Vector3();
    for (const door of found) {
      const sign = LEAF.exec(door.name)![1].toLowerCase() === 'l' ? 1 : -1;
      const at = box.setFromObject(door).getCenter(new THREE.Vector3());
      door.getWorldPosition(hinge);
      const q = door.quaternion.clone();
      const turn = new THREE.Quaternion();
      this.autoDoors.push({
        landmark: id,
        at: [at.x, hinge.y + 1.4, at.z],
        open: 0,
        target: 0,
        seconds: 0.8,
        apply: (o) =>
          door.quaternion.copy(q).premultiply(turn.setFromAxisAngle(UP, sign * o * Math.PI * 0.53)),
      });
    }
  }

  private setupLantern(inst: LandmarkInstance) {
    const lens = inst.group.getObjectByName('lantern_lens');
    if (!lens) return;
    this.lens = lens;
    const mesh = lens as THREE.Mesh;
    const mat = (
      Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    ) as THREE.MeshStandardMaterial;
    this.lensMat = mat ?? null;
    const tex = glowTexture('255,214,140', '255,170,70');
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex,
        fog: false,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const wp = new THREE.Vector3();
    lens.getWorldPosition(wp);
    sprite.position.copy(wp);
    sprite.scale.setScalar(26);
    this.group.add(sprite);
    this.glow = sprite;
  }

  /** The Signal Tower's lamp: a cold light, seen across the whole city, beating like the pulse it answers. */
  private setupSignal(inst: LandmarkInstance) {
    let lens: THREE.Mesh | null = null;
    inst.group.traverse((o) => {
      if (!lens && /beacon/i.test(o.name) && (o as THREE.Mesh).isMesh) lens = o as THREE.Mesh;
    });
    if (!lens) return;
    const mesh = lens as THREE.Mesh;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture('200,240,255', '120,200,255'),
        fog: false,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    mesh.geometry.computeBoundingBox();
    mesh.geometry.boundingBox!.getCenter(sprite.position);
    mesh.localToWorld(sprite.position);
    this.group.add(sprite);
    this.signal = { sprite, mat };
  }

  /** Loads everything in the order a player meets it: Vault first (awaited by the caller), the rest in the background. */
  loadRest(): Promise<unknown> {
    return Promise.all(
      [...this.items.keys()].map((id) =>
        this.load(id).catch((e) => console.warn(`landmark ${id} failed`, e)),
      ),
    );
  }

  /** Which landmark's solids should exist for a player at (x, z): those within `reach` metres. */
  nearby(x: number, z: number, reach: number): LandmarkInstance[] {
    return [...this.items.values()].filter(
      (l) => l.loaded && Math.hypot(l.def.x - x, l.def.z - z) < l.radius + reach,
    );
  }

  /** Player position in the vault's model space (for air zones and the door). */
  vaultLocal(x: number, z: number): [number, number] {
    return worldToLocal(LANDMARK_BY_ID.vault, x, z);
  }

  update(dt: number, px: number, pz: number, time: number, night: number, thaw = 0) {
    this.thaw = thaw;
    for (const [id] of this.melting) this.melt(id, this.items.get(id)!);
    // the Vault airlock door slides open when the player is close
    if (this.airlockDoor) {
      const [lx, lz] = worldToLocal(LANDMARK_BY_ID.vault, px, pz);
      const near = Math.hypot(lx, lz - 4.75) < 2.6;
      if (near !== (this.airlockTarget === 1)) this.onDoor?.(near);
      this.airlockTarget = near ? 1 : 0;
      const speed = dt / 0.8;
      this.airlockOpen += Math.max(-speed, Math.min(speed, this.airlockTarget - this.airlockOpen));
      this.airlockDoor.position.x = this.airlockBase.x + 2.6 * this.airlockOpen;
    }
    if (this.annexDoor) {
      const [lx, lz] = worldToLocal(LANDMARK_BY_ID.vault, px, pz);
      const near = this.annexUnlocked && Math.hypot(lx - ANNEX_DOOR[0], lz - ANNEX_DOOR[1]) < 3.2;
      if (near !== (this.annexTarget === 1)) this.onAnnexDoor?.(near);
      this.annexTarget = near ? 1 : 0;
      const speed = dt / 1.6;
      const next = this.annexOpen + Math.max(-speed, Math.min(speed, this.annexTarget - this.annexOpen));
      if (next !== this.annexOpen) {
        this.annexOpen = next;
        const e = next * next * (3 - 2 * next);
        this.annexDoor.quaternion
          .copy(this.annexBaseQ)
          .multiply(new THREE.Quaternion().setFromAxisAngle(UP, THREE.MathUtils.degToRad(-100) * e));
      }
    }
    for (const d of this.autoDoors) {
      const near = Math.hypot(d.at[0] - px, d.at[2] - pz) < AUTO_DOOR_RADIUS;
      if (near !== (d.target === 1)) this.onAutoDoor?.(near, d.at);
      d.target = near ? 1 : 0;
      const speed = dt / d.seconds;
      const next = d.open + Math.max(-speed, Math.min(speed, d.target - d.open));
      if (next !== d.open) {
        d.open = next;
        // ease so the door starts and stops softly
        d.apply(next * next * (3 - 2 * next));
      }
    }
    if (this.glow) {
      const pulse = 0.75 + 0.25 * Math.sin(time * 1.1);
      // kept soft (Matt, 2026-12-17: the old 90 m glow and hot lens bloomed into odd rays at night)
      // the glow is for seeing the lamp from far off: it fades away as the player climbs up to it
      const g = this.glow.position;
      const away = THREE.MathUtils.smoothstep(Math.hypot(g.x - px, g.z - pz), 8, 30);
      (this.glow.material as THREE.SpriteMaterial).opacity = (0.25 + night * 0.3) * pulse * away;
      if (this.lensMat)
        this.lensMat.emissiveIntensity = (1.4 + night * 1.2 + pulse * 0.4) * (0.2 + 0.8 * away);
    }
    void this.lens;
    if (this.signal) {
      const { sprite, mat } = this.signal;
      // two beats close together, then dark
      const beat = time % 7;
      const flash = Math.max(
        Math.exp(-(((beat - 0.4) / 0.22) ** 2)),
        Math.exp(-(((beat - 1.2) / 0.22) ** 2)),
      );
      const d = Math.hypot(sprite.position.x - px, sprite.position.z - pz);
      const away = THREE.MathUtils.smoothstep(d, 10, 60);
      sprite.material.opacity = (0.2 + night * 0.25 + flash * 0.55) * away;
      sprite.scale.setScalar(10 + THREE.MathUtils.clamp(d * 0.05, 0, 40));
      mat.emissiveIntensity = 0.5 + flash * 2.5;
    }
    if (this.city)
      for (const [id, l] of this.items) {
        if (!l.loaded || id === 'signal_tower') continue;
        l.group.visible = Math.hypot(l.def.x - px, l.def.z - pz) < l.radius + CITY_SIGHT;
      }
  }

  /** The doorway is blocked until the door is mostly open. */
  get airlockBlocked(): boolean {
    return this.airlockOpen < 0.6;
  }
  /** The Annex doorway is blocked until its door has swung mostly open; then the open slab blocks instead. */
  get annexBlocked(): boolean {
    return this.annexOpen < 0.6;
  }
  /** Hide Warden 3's key at the Bone Orchard camp once the player has it. */
  setKeyTaken(taken: boolean) {
    this.keyTaken = taken;
    if (this.wardenKey) this.wardenKey.visible = !taken;
  }

  /** World position of a point in a landmark's model space. */
  point(id: LandmarkId, lx: number, ly: number, lz: number): [number, number, number] {
    const l = this.items.get(id)!;
    const [wx, wz] = localToWorld(l.def, lx, lz);
    return [wx, l.floorY + 0.02 + ly, wz];
  }

  /** World position of a vault-local point. */
  vaultPoint(lx: number, ly: number, lz: number): [number, number, number] {
    return this.point('vault', lx, ly, lz);
  }
}
