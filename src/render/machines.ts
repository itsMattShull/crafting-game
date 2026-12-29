import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MACHINE_DATA, machineBox, type Machine, type MachineType } from '../sim/machines';
import { buildScreenModel, type ScreenKind } from './screens';
import { buildBeaconModel } from './beacons';
import { buildDecorModel } from './decor';
import { blendMaterial, machineGlow, mergeNode, patchedMaterial } from './merged';
import type { DecorKind } from '../sim/machine-defs';

/**
 * Machine models (public/models/machines, built by tools/build-machines.mjs). Each GLB has one material per
 * primitive, which would cost ~12 draw calls per machine per pass, so at load every top-level node is merged into
 * ONE opaque mesh (plus one for the blended mist/water parts). Base colour, metalness, roughness and emissive
 * ride along as vertex attributes into a single patched standard material per model; the baked AO map is the only
 * texture. Animated nodes (anim_*) stay separate groups so their clip still drives them.
 */

export { machineGlow };

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

export interface MachineTemplate {
  root: THREE.Group;
  clip: THREE.AnimationClip | null;
  tris: number;
  /** y-up bounding sphere in model space, for culling */
  center: THREE.Vector3;
  radius: number;
}

const templates = new Map<string, Promise<MachineTemplate>>();

function proceduralTemplate(kind: string): MachineTemplate {
  const root =
    kind === 'beacon'
      ? buildBeaconModel()
      : kind.startsWith('decor_')
        ? buildDecorModel(kind.slice(6) as DecorKind)
        : buildScreenModel(kind as ScreenKind);
  // halos and glow cones are not part of the solid model: leave them out of the culling sphere
  const box = new THREE.Box3();
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !o.name.startsWith('decor_halo')) box.expandByObject(o);
  });
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  let tris = 0;
  root.traverse((o) => {
    const g = (o as THREE.Mesh).geometry;
    if (g) tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
  });
  return { root, clip: null, tris: Math.round(tris), center: sphere.center, radius: sphere.radius };
}

export function loadMachineTemplate(glb: string): Promise<MachineTemplate> {
  let p = templates.get(glb);
  if (!p && glb.startsWith('proc_')) {
    p = Promise.resolve(proceduralTemplate(glb.slice(5)));
    templates.set(glb, p);
  }
  if (!p) {
    p = loader.loadAsync(`${import.meta.env.BASE_URL}models/machines/${glb}.glb`).then((gltf) => {
      const root = new THREE.Group();
      root.name = glb;
      const aoTex: THREE.Texture[] = [];
      let tris = 0;
      for (const node of [...gltf.scene.children]) {
        const { opaque, blend, ao } = mergeNode(node);
        if (ao) {
          ao.channel = 0;
          aoTex.push(ao);
        }
        const g = new THREE.Group();
        g.name = node.name;
        g.position.copy(node.position);
        g.quaternion.copy(node.quaternion);
        g.scale.copy(node.scale);
        if (opaque.length) {
          const geo = mergeGeometries(opaque, false)!;
          const mesh = new THREE.Mesh(geo, patchedMaterial(ao));
          mesh.castShadow = mesh.receiveShadow = true;
          mesh.name = `${node.name}_opaque`;
          g.add(mesh);
          tris += geo.getIndex()!.count / 3;
        }
        if (blend.length) {
          const geo = mergeGeometries(blend, false)!;
          const mesh = new THREE.Mesh(geo, blendMaterial());
          mesh.renderOrder = 2;
          mesh.name = `${node.name}_blend`;
          g.add(mesh);
        }
        root.add(g);
      }
      const box = new THREE.Box3().setFromObject(root);
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      return {
        root,
        clip: gltf.animations[0] ?? null,
        tris,
        center: sphere.center,
        radius: sphere.radius,
      };
    });
    templates.set(glb, p);
  }
  return p;
}

/** A small box carrying the attributes of a merged model, so it draws with exactly the same shaders. */
function mergedStandIn(colorSize: 3 | 4, material: THREE.Material): THREE.Mesh {
  const g = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  const n = g.getAttribute('position').count;
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * colorSize), colorSize));
  g.setAttribute('aPbr', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aEmit', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const mesh = new THREE.Mesh(g, material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/**
 * Stand-ins for every kind of material a machine can bring, for the loading warm-up: the built-in-code models
 * themselves, and boxes dressed like the GLB ones (their model files are still only fetched when one is placed).
 */
export async function machineStandIns(): Promise<THREE.Object3D[]> {
  const ao = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  ao.needsUpdate = true;
  const blend = mergedStandIn(4, blendMaterial());
  blend.castShadow = blend.receiveShadow = false;
  const out: THREE.Object3D[] = [
    mergedStandIn(3, patchedMaterial(ao)),
    mergedStandIn(3, patchedMaterial(null)),
    blend,
  ];
  const coded = new Set(Object.values(MACHINE_DATA).map((d) => d.glb));
  for (const glb of coded)
    if (glb.startsWith('proc_')) out.push((await loadMachineTemplate(glb)).root.clone(true));
  return out;
}

export interface MachineInstance {
  id: number;
  type: MachineType;
  group: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  action: THREE.AnimationAction | null;
  /** nozzle points riding on animated nodes (mist) */
  emitters: { obj: THREE.Object3D; dir: THREE.Vector3 }[];
  center: THREE.Vector3; // world-space culling sphere
  radius: number;
  working: boolean;
  visible: boolean;
  /** seconds left of a burst of hard work (the Destroyer shredding): its clip runs fast and the body shudders */
  burst: number;
  /** where the model sits when it is not shuddering */
  home: THREE.Vector3;
}

/** Clip speed while a machine just idles along; the Destroyer's rollers turn slowly until it shreds something. */
const IDLE_SPEED: Record<string, number> = {
  destroyer: 0.25,
  menders_bench: 0,
  kitchen: 0.3,
  science_bench: 0.35,
};
/**
 * Clip speed during a burst. The Mender's Bench only welds when something is made at it; the Kitchen simmers along
 * slowly and boils up (lid jumping, hood fan racing) while a dish cooks.
 */
const BURST_SPEED: Record<string, number> = { menders_bench: 1.5, kitchen: 2.2, science_bench: 2 };
const BURST_DEFAULT = 7;

/** Does its clip play: powered, and for an Assembler or Compost Bin only while it is making something. */
const runs = (m: Machine) =>
  m.working && (!['assembler', 'compost_bin'].includes(MACHINE_DATA[m.type].family) || !!m.busy);

export interface MachineRenderOptions {
  /** metres: beyond this a machine is not drawn at all */
  drawRadius: number;
  /** metres: beyond this its animation is frozen */
  animRadius: number;
}

const ghostMat = (color: number) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.4, depthWrite: false });

export class MachineRenderer {
  readonly group = new THREE.Group();
  options: MachineRenderOptions = { drawRadius: 140, animRadius: 60 };
  private instances = new Map<number, MachineInstance>();
  private pending = new Set<number>();
  private ghost: THREE.Group | null = null;
  private ghostType: string | null = null;
  private ghostLoading = false;
  private ok = ghostMat(0x59ff9a);
  private bad = ghostMat(0xff5959);
  private frustum = new THREE.Frustum();
  private pv = new THREE.Matrix4();
  private sphere = new THREE.Sphere();
  /** called when an instance appears or changes (crops, ground cover hang off it) */
  onInstance: (inst: MachineInstance, m: Machine) => void = () => undefined;

  get all(): ReadonlyMap<number, MachineInstance> {
    return this.instances;
  }

  /** The placement ghost's two materials, for the loading warm-up. */
  ghostStandIns(): THREE.Object3D[] {
    return [mergedStandIn(3, this.ok), mergedStandIn(3, this.bad)];
  }

  /** Total triangles of machines currently drawn (for the perf readout). */
  drawnTriangles = 0;

  /** Add, remove and re-model instances to match the sim list. */
  sync(machines: readonly Machine[]) {
    const live = new Map(machines.map((m) => [m.id, m]));
    for (const [id, inst] of this.instances) {
      const m = live.get(id);
      if (!m || m.type !== inst.type) {
        this.group.remove(inst.group);
        inst.mixer?.stopAllAction();
        this.instances.delete(id);
      }
    }
    for (const m of machines) {
      const have = this.instances.get(m.id);
      if (have) {
        have.working = runs(m);
        continue;
      }
      if (this.pending.has(m.id)) continue;
      this.pending.add(m.id);
      void loadMachineTemplate(MACHINE_DATA[m.type].glb).then((t) => {
        this.pending.delete(m.id);
        const now = this.latest?.find((x) => x.id === m.id);
        if (!now || now.type !== m.type) return; // removed or changed while loading
        const inst = this.instantiate(now, t);
        this.instances.set(m.id, inst);
        this.group.add(inst.group);
        this.onInstance(inst, now);
      });
    }
    this.latest = machines;
  }
  private latest: readonly Machine[] | undefined;

  private instantiate(m: Machine, t: MachineTemplate): MachineInstance {
    const group = new THREE.Group();
    const model = t.root.clone(true);
    const scale = MACHINE_DATA[m.type].scale ?? 1;
    model.scale.setScalar(scale);
    group.add(model);
    group.position.set(m.x, m.y, m.z);
    group.rotation.y = (m.rot * Math.PI) / 2;
    group.updateMatrixWorld(true);
    const data = MACHINE_DATA[m.type];
    let mixer: THREE.AnimationMixer | null = null;
    let action: THREE.AnimationAction | null = null;
    if (t.clip && data.clips.length) {
      mixer = new THREE.AnimationMixer(model);
      action = mixer.clipAction(t.clip);
      action.play();
      action.time = (m.id * 0.37) % t.clip.duration; // so identical machines do not spin in lockstep
      mixer.update(0);
    }
    const emitters = data.emitters.flatMap((e) => {
      const parent = model.getObjectByName(e.node);
      if (!parent) return [];
      const obj = new THREE.Object3D();
      obj.position.fromArray(e.pos);
      parent.add(obj);
      return [{ obj, dir: new THREE.Vector3().fromArray(e.dir).normalize() }];
    });
    const center = t.center.clone().multiplyScalar(scale).applyMatrix4(group.matrixWorld);
    return {
      id: m.id,
      type: m.type,
      group,
      mixer,
      action,
      emitters,
      center,
      radius: t.radius * scale,
      working: runs(m),
      visible: true,
      burst: 0,
      home: group.position.clone(),
    };
  }

  /** Boats, decks and what stands on them move: put their models where the sim has them now. */
  move(things: readonly Machine[]) {
    for (const m of things) {
      const inst = this.instances.get(m.id);
      if (!inst) continue;
      const rot = (m.rot * Math.PI) / 2;
      const h = inst.home;
      if (h.x === m.x && h.y === m.y && h.z === m.z && inst.group.rotation.y === rot) continue;
      // the culling sphere keeps its place in the model
      this.offset.copy(inst.center).sub(h);
      this.offset.applyAxisAngle(this.up, rot - inst.group.rotation.y);
      h.set(m.x, m.y, m.z);
      inst.group.position.copy(h);
      inst.group.rotation.y = rot;
      inst.center.copy(h).add(this.offset);
    }
  }
  private offset = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);

  /** Per-frame: cull far machines, advance animations of the working ones near the camera. */
  update(dt: number, camera: THREE.Camera, shadows: boolean) {
    camera.updateMatrixWorld();
    this.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.pv);
    const cp = camera.position;
    let tris = 0;
    for (const inst of this.instances.values()) {
      const d = Math.hypot(inst.center.x - cp.x, inst.center.y - cp.y, inst.center.z - cp.z);
      const inRange = d - inst.radius < this.options.drawRadius;
      inst.visible = inRange;
      inst.group.visible = inRange;
      if (!inRange) continue;
      this.sphere.set(inst.center, inst.radius);
      const seen = this.frustum.intersectsSphere(this.sphere);
      if (seen) tris += MACHINE_DATA[inst.type].tris;
      if (inst.burst > 0) {
        inst.burst = Math.max(0, inst.burst - dt);
        const k = BURST_SPEED[MACHINE_DATA[inst.type].family] ? 0 : Math.min(1, inst.burst / 0.5) * 0.012;
        inst.group.position.set(
          inst.home.x + (Math.random() - 0.5) * k,
          inst.home.y + (Math.random() - 0.5) * k * 0.5,
          inst.home.z + (Math.random() - 0.5) * k,
        );
        if (inst.burst === 0) inst.group.position.copy(inst.home);
      }
      if (inst.action) {
        inst.action.paused = !inst.working;
        const fam = MACHINE_DATA[inst.type].family;
        inst.action.timeScale = inst.burst > 0 ? (BURST_SPEED[fam] ?? BURST_DEFAULT) : (IDLE_SPEED[fam] ?? 1);
        if (inst.working && d - inst.radius < this.options.animRadius && seen) inst.mixer!.update(dt);
      }
      // shadows only pay off up close; far machines drop out of the shadow pass
      const cast = shadows && d - inst.radius < 70;
      inst.group.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && o.castShadow !== cast && !o.name.endsWith('_blend'))
          o.castShadow = cast;
      });
    }
    this.drawnTriangles = tris;
  }

  /** Make machine `id` work hard for `seconds` (fast clip, a shudder): the Destroyer shredding its slots. */
  burst(id: number, seconds: number) {
    const inst = this.instances.get(id);
    if (inst) inst.burst = seconds;
  }

  /** Is this instance worth emitting particles for right now? */
  isNear(inst: MachineInstance, camera: THREE.Camera, range: number) {
    return inst.visible && inst.working && inst.center.distanceTo(camera.position) - inst.radius < range;
  }

  showGhost(p: { type: MachineType; x: number; y: number; z: number; rot: number; valid: boolean } | null) {
    if (!p) {
      if (this.ghost) this.ghost.visible = false;
      return;
    }
    if (this.ghostType !== p.type) {
      this.ghostType = p.type;
      if (this.ghost) {
        this.group.remove(this.ghost);
        this.ghost = null;
      }
      if (!this.ghostLoading) {
        this.ghostLoading = true;
        void loadMachineTemplate(MACHINE_DATA[p.type].glb).then((t) => {
          this.ghostLoading = false;
          if (this.ghostType !== p.type) return;
          const g = t.root.clone(true);
          g.scale.setScalar(MACHINE_DATA[p.type].scale ?? 1);
          g.traverse((o) => {
            if ((o as THREE.Mesh).isMesh) {
              (o as THREE.Mesh).material = this.ok;
              o.castShadow = false;
            }
          });
          const wrap = new THREE.Group();
          wrap.add(g);
          this.ghost = wrap;
          this.group.add(wrap);
        });
      }
    }
    if (!this.ghost) return;
    this.ghost.visible = true;
    this.ghost.position.set(p.x, p.y, p.z);
    this.ghost.rotation.y = (p.rot * Math.PI) / 2;
    const mat = p.valid ? this.ok : this.bad;
    this.ghost.traverse((o) => (o as THREE.Mesh).isMesh && ((o as THREE.Mesh).material = mat));
  }
}

export { machineBox };
