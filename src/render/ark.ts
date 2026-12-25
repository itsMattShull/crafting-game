import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RAMP } from '../sim/travel';
import { blendMaterial, mergeNode, patchedMaterial } from './merged';

/**
 * The Seed Ark (art/tools/lm_seed_ark.py): a hull with a walk-in cabin, a two-part boarding ramp, four folding
 * crawler legs and four tilting ducted fans. This class loads it, poses the moving parts and pulses its lights; where
 * it stands and flies is the caller's business. It runs on the main thread and in the flight's worker.
 */
export interface ArkPose {
  /** 0 = closed against the hatch, 1 = down to the deck */
  ramp: number;
  /** 0 = standing, 1 = folded away */
  legs: number;
  /** 0 = fans facing forward (cruise), 1 = facing up (lift) */
  tilt: number;
  /** fan speed, radians a second */
  spin: number;
}

export const LANDED: ArkPose = { ramp: 1, legs: 0, tilt: 0, spin: 0 };

const LEGS = ['leg_fp', 'leg_fn', 'leg_bp', 'leg_bn'];
const FANS = ['fp', 'fn', 'bp', 'bn'];

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};

export class ArkModel {
  readonly group = new THREE.Group();
  /** the model itself, for the gentle bob while moored or flying */
  readonly body = new THREE.Group();
  readonly pose: ArkPose = { ...LANDED };
  loaded = false;
  private nodes = new Map<string, THREE.Object3D>();
  private blink: THREE.MeshStandardMaterial[] = [];
  private loading: Promise<void> | null = null;

  constructor(private base: string) {
    this.group.add(this.body);
  }

  load(): Promise<void> {
    this.loading ??= Promise.all([
      new GLTFLoader()
        .setMeshoptDecoder(MeshoptDecoder)
        .loadAsync(`${this.base}models/landmarks/seed_ark.glb`),
      loadAo(`${this.base}models/landmarks/seed_ark_ao.webp`),
    ]).then(([gltf, ao]) => this.build(gltf.scene, ao));
    return this.loading;
  }

  private build(scene: THREE.Group, ao: THREE.Texture | null) {
    const root = scene.getObjectByName('seed_ark') ?? scene;
    const merged: THREE.Object3D[] = [];
    root.traverse((o) => {
      if (o !== root && !(o as THREE.Mesh).isMesh) merged.push(o);
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m && ao) m.aoMap = ao;
    });
    for (const node of merged) {
      this.nodes.set(node.name, node);
      // only this node's own meshes: the ramp's lower half and the rotors are separate nodes under it
      const own = node.children.filter((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh[];
      if (!own.length) continue;
      if (node.name === 'blink') {
        for (const mesh of own) {
          const mat = mesh.material as THREE.MeshStandardMaterial;
          this.blink.push(mat);
        }
        continue;
      }
      const bag = new THREE.Group();
      for (const m of own) bag.add(m);
      const { opaque, blend } = mergeNode(bag);
      if (opaque.length) {
        const mesh = new THREE.Mesh(mergeGeometries(opaque, false)!, patchedMaterial(ao));
        mesh.name = `${node.name}_opaque`;
        mesh.castShadow = mesh.receiveShadow = node.name !== 'cabin';
        if (node.name === 'cabin') mesh.receiveShadow = true;
        node.add(mesh);
      }
      if (blend.length) {
        const mesh = new THREE.Mesh(mergeGeometries(blend, false)!, blendMaterial());
        mesh.name = `${node.name}_blend`;
        mesh.renderOrder = 2;
        node.add(mesh);
      }
    }
    this.body.add(root);
    this.loaded = true;
    this.apply();
  }

  /** Rime and icicles on the hull (the frost zone, and the crossing). */
  setIce(on: boolean) {
    this.ice = on;
    const n = this.nodes.get('icicles');
    if (n) n.visible = on;
  }
  private ice = false;

  /** The cabin's furniture is only drawn close up. */
  setCabinVisible(on: boolean) {
    const n = this.nodes.get('cabin');
    if (n) n.visible = on;
  }

  private apply() {
    if (!this.loaded) return;
    const p = this.pose;
    // closing: the outer half folds under first, then both swing up against the hatch
    const open = clamp01(p.ramp);
    const lift = smooth((0.75 - open) / 0.75);
    const fold = smooth((1 - open) / 0.55);
    const a = this.nodes.get('ramp_a');
    const b = this.nodes.get('ramp_b');
    if (a) a.rotation.x = RAMP.angle * (1 - lift) - (Math.PI / 2) * lift;
    if (b) b.rotation.x = Math.PI * fold;
    const legs = smooth(p.legs);
    for (const name of LEGS) {
      const n = this.nodes.get(name);
      if (n) n.rotation.z = (name[4] === 'f' ? 1 : -1) * 1.26 * legs;
    }
    for (const k of FANS) {
      const n = this.nodes.get(`fan_${k}`);
      if (n) n.rotation.z = (Math.PI / 2) * smooth(p.tilt);
    }
    const ice = this.nodes.get('icicles');
    if (ice) ice.visible = this.ice;
  }

  /** Call every frame: applies the pose, turns the fans and pulses the lights. */
  update(t: number, dt: number, night: number) {
    if (!this.loaded) return;
    this.apply();
    for (const k of FANS) {
      const r = this.nodes.get(`rotor_${k}`);
      if (r) r.rotation.x += this.pose.spin * dt * (k.endsWith('p') ? 1 : -1);
    }
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.4);
    for (const m of this.blink) m.emissiveIntensity = 1.2 + night * 2.5 + pulse * 2.5;
  }
}

/** The baked ambient occlusion atlas (works in a worker too, where there is no Image element). */
async function loadAo(url: string): Promise<THREE.Texture | null> {
  try {
    const blob = await (await fetch(url)).blob();
    const bitmap = await createImageBitmap(blob);
    const tex = new THREE.Texture(bitmap);
    tex.flipY = false;
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.anisotropy = 4;
    tex.channel = 0;
    tex.needsUpdate = true;
    return tex;
  } catch (e) {
    console.warn('seed ark ao failed', e);
    return null;
  }
}

// ---- collision ----------------------------------------------------------------------------------
type Box = [cx: number, cy: number, cz: number, hx: number, hy: number, hz: number];

/** Walls, floor and furniture of the landed Ark, in its own frame (lm_seed_ark.py). */
const HULL: Box[] = [
  [0.05, 1.65, 0.18, 2.35, 0.1, 1.55], // floor, carried out through the hatch to the ramp hinge
  [0.05, 3.97, 0, 2.45, 0.15, 1.5], // ceiling
  [-2.32, 2.8, 0, 0.12, 1.05, 1.45], // aft bulkhead
  [2.47, 2.8, 0, 0.12, 1.05, 1.45], // forward bulkhead
  [0.05, 2.8, -1.36, 2.4, 1.05, 0.12], // wall
  [-1.3, 2.8, 1.36, 1.06, 1.05, 0.12], // hatch wall, aft of the door
  [1.76, 2.8, 1.36, 0.68, 1.05, 0.12], // hatch wall, forward of the door
  [-0.3, 2.7, 1.46, 0.09, 0.95, 0.27], // jambs
  [1.1, 2.7, 1.46, 0.09, 0.95, 0.27],
  [-0.55, 2.28, -0.98, 0.74, 0.53, 0.18], // hold lockers
  [-1.79, 2.0, 0, 0.42, 0.26, 0.98], // bunk
  [2.08, 2.2, -0.12, 0.27, 0.45, 0.72], // chart console
  [0.9, 2.12, -1.04, 0.3, 0.37, 0.13], // heater
  [2.62, 0.3, -2.24, 0.8, 0.3, 0.24], // crawler tracks
  [2.62, 0.3, 2.24, 0.8, 0.3, 0.24],
  [-2.62, 0.3, -2.24, 0.8, 0.3, 0.24],
  [-2.62, 0.3, 2.24, 0.8, 0.3, 0.24],
  [2.5, 1.2, -2.05, 0.2, 0.7, 0.2], // legs
  [2.5, 1.2, 2.05, 0.2, 0.7, 0.2],
  [-2.5, 1.2, -2.05, 0.2, 0.7, 0.2],
  [-2.5, 1.2, 2.05, 0.2, 0.7, 0.2],
];
const CLOSED_DOOR: Box = [0.4, 2.7, 1.76, 0.66, 0.95, 0.07];

/** Triangle soup for the physics world: the Ark standing at `at`, its ramp down or shut. */
export function arkSolids(at: { x: number; y: number; z: number }, rampOpen: boolean) {
  const positions: number[] = [];
  const indices: number[] = [];
  const hexa = (corners: [number, number, number][]) => {
    const n = positions.length / 3;
    for (const [x, y, z] of corners) positions.push(at.x + x, at.y + y, at.z + z);
    // corners come as two quads (first face, then the opposite one) wound the same way round
    for (const [a, b, c, d] of [
      [0, 1, 2, 3],
      [7, 6, 5, 4],
      [0, 4, 5, 1],
      [1, 5, 6, 2],
      [2, 6, 7, 3],
      [3, 7, 4, 0],
    ])
      indices.push(n + a, n + b, n + c, n + a, n + c, n + d);
  };
  const box = ([cx, cy, cz, hx, hy, hz]: Box) =>
    hexa([
      [cx - hx, cy - hy, cz - hz],
      [cx + hx, cy - hy, cz - hz],
      [cx + hx, cy + hy, cz - hz],
      [cx - hx, cy + hy, cz - hz],
      [cx - hx, cy - hy, cz + hz],
      [cx + hx, cy - hy, cz + hz],
      [cx + hx, cy + hy, cz + hz],
      [cx - hx, cy + hy, cz + hz],
    ]);
  for (const b of HULL) box(b);
  if (rampOpen) {
    // the ramp's walking surface, a thin slab from the sill down to the deck
    const { x0, x1, hingeZ, endZ } = RAMP;
    const top = 1.75;
    const foot = 0.03;
    hexa([
      [x0, top, hingeZ],
      [x1, top, hingeZ],
      [x1, foot, endZ],
      [x0, foot, endZ],
      [x0, top - 0.12, hingeZ],
      [x1, top - 0.12, hingeZ],
      [x1, foot - 0.12, endZ],
      [x0, foot - 0.12, endZ],
    ]);
  } else box(CLOSED_DOOR);
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) };
}
