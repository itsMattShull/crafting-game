/**
 * The Drone Docks' dragonflies (sim/drones.ts), all of them in a handful of instanced draws: body, two pairs of
 * beating wings, the cargo case and its indicator strip in the colour of what is inside. Parked ones sit on the
 * dock's six pads and any more wait out of sight inside; every one in the air is drawn. The model comes from
 * art/tools/mach_drones.py and is fetched when the first dock is built.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  DOCK_PADS,
  droneCount,
  flightPoint,
  isDroneDock,
  legEnd,
  padPoint,
  type DroneJob,
} from '../sim/drones';
import { ITEMS, type ItemId } from '../sim/items';
import type { Structure } from '../sim/build';
import type { Machine } from '../sim/machines';
import { blendMaterial, mergeNode, patchedMaterial } from './merged';

/** Most drones drawn at once. */
const MAX = 300;
/** Beyond this they are too small to see. */
const FAR = 220;
/** Past this the lighter model is drawn, and casts no shadow. */
const NEAR = 18;
/** Most drones drawn in full detail at once; a swarm beyond that uses the lighter model. */
const DETAILED = 16;
/** Where the wings hinge on the body (front pair, rear pair), mirrored left and right. */
const HINGES = [
  { x: 0.118, y: 0.108, z: 0.085, sweep: -0.12, beat: 0 },
  { x: 0.118, y: 0.108, z: -0.045, sweep: 0.22, beat: 2.2 },
];
/** Wingbeats a second: slow enough to read as beating at 60 fps. */
const BEAT_HZ = 11;

interface Part {
  mesh: THREE.InstancedMesh;
  n: number;
}

export interface DroneSound {
  /** metres to the nearest drone in the air, Infinity when none is */
  near: number;
  flying: number;
}

export class DroneRenderer {
  readonly group = new THREE.Group();
  private parts: Record<
    'body' | 'wingR' | 'wingL' | 'load' | 'tag' | 'bodyLo' | 'wingRLo' | 'wingLLo',
    Part[]
  > | null = null;
  private loading = false;
  private base = new THREE.Matrix4();
  private local = new THREE.Matrix4();
  private out = new THREE.Matrix4();
  private pos = new THREE.Vector3();
  private quat = new THREE.Quaternion();
  private euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private one = new THREE.Vector3(1, 1, 1);
  private color = new THREE.Color();
  private sound: DroneSound = { near: Infinity, flying: 0 };
  private detailed = 0;

  private load(): void {
    if (this.loading) return;
    this.loading = true;
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    void loader.loadAsync(`${import.meta.env.BASE_URL}models/machines/drone.glb`).then((gltf) => {
      const node = (name: string) => gltf.scene.children.find((c) => c.name === name)!;
      const make = (name: string, copies: number): Part[] => {
        const { opaque, blend, ao } = mergeNode(node(name));
        if (ao) ao.channel = 0;
        const out: Part[] = [];
        const add = (geo: THREE.BufferGeometry, mat: THREE.Material, solid: boolean) => {
          const mesh = new THREE.InstancedMesh(geo, mat, MAX * copies);
          mesh.frustumCulled = false;
          mesh.count = 0;
          mesh.castShadow = solid && !name.endsWith('_lo');
          mesh.receiveShadow = solid;
          if (!solid) mesh.renderOrder = 2;
          this.group.add(mesh);
          out.push({ mesh, n: 0 });
        };
        if (name === 'tag') {
          // an indicator lamp: its colour is the item's, lit or not
          add(mergeGeometries(opaque, false)!, new THREE.MeshBasicMaterial(), false);
          return out;
        }
        if (opaque.length) add(mergeGeometries(opaque, false)!, patchedMaterial(ao), true);
        if (blend.length) add(mergeGeometries(blend, false)!, blendMaterial(), false);
        return out;
      };
      this.parts = {
        body: make('body', 1),
        wingR: make('wing_r', 2),
        wingL: make('wing_l', 2),
        load: make('load', 1),
        tag: make('tag', 1),
        bodyLo: make('body_lo', 1),
        wingRLo: make('wing_r_lo', 2),
        wingLLo: make('wing_l_lo', 2),
      };
    });
  }

  private put(parts: Part[], m: THREE.Matrix4, color?: THREE.Color): void {
    for (const p of parts) {
      if (p.n >= p.mesh.instanceMatrix.count) continue;
      p.mesh.setMatrixAt(p.n, m);
      if (color) p.mesh.setColorAt(p.n, color);
      p.n++;
    }
  }

  /** One drone at `this.pos` facing `yaw`. `beat` is the wingbeat's phase, or null with its wings at rest. */
  private drone(yaw: number, pitch: number, beat: number | null, load: DroneJob | null, far: boolean): void {
    const parts = this.parts!;
    if (!far && ++this.detailed > DETAILED) far = true;
    this.base.compose(this.pos, this.quat.setFromEuler(this.euler.set(pitch, yaw, 0)), this.one);
    this.put(far ? parts.bodyLo : parts.body, this.base);
    for (const h of HINGES)
      for (const side of [1, -1]) {
        const lift = beat === null ? 0.06 : 0.14 + 0.42 * Math.sin(beat + h.beat);
        this.local.makeRotationFromEuler(this.euler.set(0, h.sweep * side, lift * side));
        this.local.setPosition(h.x * side, h.y, h.z);
        this.out.multiplyMatrices(this.base, this.local);
        const wing = side > 0 ? (far ? parts.wingRLo : parts.wingR) : far ? parts.wingLLo : parts.wingL;
        this.put(wing, this.out);
      }
    if (load && load.n > 0) {
      this.put(parts.load, this.base);
      this.color.set(ITEMS[load.item as ItemId]?.color ?? '#cccccc');
      this.put(parts.tag, this.base, this.color);
    }
  }

  /** Per frame. `ahead` is the time since the last sim step, so flights stay smooth on fast screens. */
  update(
    machines: readonly Machine[],
    structures: readonly Structure[],
    camera: THREE.Camera,
    time: number,
    ahead: number,
  ): DroneSound {
    const sound = this.sound;
    sound.near = Infinity;
    sound.flying = 0;
    const docks = machines.filter(isDroneDock);
    if (docks.length) this.load();
    const parts = this.parts;
    if (!parts) return sound;
    const all = Object.values(parts).flat();
    for (const p of all) p.n = 0;
    this.detailed = 0;
    let byId: Map<number, Machine> | null = null;
    const find = (id: number) => (byId ??= new Map(machines.map((m) => [m.id, m]))).get(id);
    const cam = camera.position;
    for (const dock of docks) {
      const jobs = dock.jobs ?? [];
      let index = 0;
      for (const j of jobs) {
        index++;
        if (j.phase === 'hold') continue;
        const t = j.t + ahead;
        const u = Math.min(1, t / j.dur);
        const end = legEnd(dock, j, find, structures);
        const at = flightPoint(j, end, j.top, u);
        const far = Math.hypot(at.x - cam.x, at.y - cam.y, at.z - cam.z);
        sound.flying++;
        sound.near = Math.min(sound.near, far);
        if (far > FAR) continue;
        const phase = dock.id * 7 + index * 1.7;
        this.pos.set(at.x, at.y + Math.sin(time * 3 + phase) * 0.025 * Math.sin(Math.PI * u), at.z);
        const going = Math.hypot(end.x - j.x, end.z - j.z) > 0.05;
        const yaw = going ? Math.atan2(end.x - j.x, end.z - j.z) : 0;
        const loaded = j.phase !== 'out' ? j : null;
        const beat = time * Math.PI * 2 * BEAT_HZ + phase;
        this.drone(yaw, 0.2 * Math.sin(Math.PI * u), beat, loaded, far > NEAR);
      }
      const dockFar = Math.hypot(dock.x - cam.x, dock.z - cam.z);
      if (dockFar > FAR) continue;
      // parked: those waiting with a load first, then the free ones; six show
      const holding = jobs.filter((j) => j.phase === 'hold');
      const parked = Math.min(DOCK_PADS.length, droneCount(dock) - (jobs.length - holding.length));
      for (let i = 0; i < parked; i++) {
        const p = padPoint(dock, i);
        this.pos.set(p.x, p.y, p.z);
        const yaw = Math.atan2(p.x - dock.x, p.z - dock.z);
        this.drone(yaw, 0, null, holding[i] ?? null, dockFar > NEAR);
      }
    }
    for (const p of all) {
      p.mesh.count = p.n;
      p.mesh.visible = p.n > 0;
      if (!p.n) continue;
      p.mesh.instanceMatrix.needsUpdate = true;
      if (p.mesh.instanceColor) p.mesh.instanceColor.needsUpdate = true;
    }
    return sound;
  }
}

/** Instanced stand-ins with the drones' kinds of material, for the loading warm-up. */
export function droneStandIns(): THREE.Object3D[] {
  const g = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  const n = g.getAttribute('position').count;
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aPbr', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aEmit', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const ao = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  ao.needsUpdate = true;
  const solid = new THREE.InstancedMesh(g, patchedMaterial(ao), 1);
  solid.castShadow = solid.receiveShadow = true;
  solid.setMatrixAt(0, new THREE.Matrix4());
  const lamp = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial(), 1);
  lamp.setMatrixAt(0, new THREE.Matrix4());
  lamp.setColorAt(0, new THREE.Color(1, 1, 1));
  return [solid, lamp];
}
