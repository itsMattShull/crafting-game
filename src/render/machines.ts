import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MACHINE_DATA, machineBox, type Machine, type MachineType } from '../sim/machines';
import { buildScreenModel, type ScreenKind } from './screens';
import { buildBeaconModel } from './beacons';

/**
 * Machine models (public/models/machines, built by tools/build-machines.mjs). Each GLB has one material per
 * primitive, which would cost ~12 draw calls per machine per pass, so at load every top-level node is merged into
 * ONE opaque mesh (plus one for the blended mist/water parts). Base colour, metalness, roughness and emissive
 * ride along as vertex attributes into a single patched standard material per model; the baked AO map is the only
 * texture. Animated nodes (anim_*) stay separate groups so their clip still drives them.
 */

/** Shared emissive multiplier (lamps glow more at night); main.ts drives it with the sun. */
export const machineGlow = { value: 1 };

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

export interface MachineTemplate {
  root: THREE.Group;
  clip: THREE.AnimationClip | null;
  tris: number;
  /** y-up bounding sphere in model space, for culling */
  center: THREE.Vector3;
  radius: number;
}

function patchedMaterial(ao: THREE.Texture | null): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    aoMap: ao,
    aoMapIntensity: 1,
    side: THREE.DoubleSide,
  });
  m.onBeforeCompile = (s) => {
    s.uniforms.uGlow = machineGlow;
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 aPbr;\nattribute vec3 aEmit;\nvarying vec3 vPbr;\nvarying vec3 vEmit;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPbr = aPbr;\nvEmit = aEmit;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vPbr;\nvarying vec3 vEmit;\nuniform float uGlow;',
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vPbr.y;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPbr.x;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vEmit * uGlow;');
  };
  m.customProgramCacheKey = () => 'machine-merged';
  return m;
}

function blendMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    roughness: 0.15,
    metalness: 0,
    side: THREE.DoubleSide,
  });
}

/** Merge the primitives of one node into an opaque and a blended geometry (attributes described above). */
function mergeNode(node: THREE.Object3D) {
  const meshes: THREE.Mesh[] = [];
  if ((node as THREE.Mesh).isMesh) meshes.push(node as THREE.Mesh);
  else node.traverse((c) => c !== node && (c as THREE.Mesh).isMesh && meshes.push(c as THREE.Mesh));
  const opaque: THREE.BufferGeometry[] = [];
  const blend: THREE.BufferGeometry[] = [];
  let ao: THREE.Texture | null = null;
  for (const mesh of meshes) {
    const mat = mesh.material as THREE.MeshStandardMaterial;
    const g = new THREE.BufferGeometry();
    const pos = mesh.geometry.getAttribute('position');
    const n = pos.count;
    g.setAttribute('position', pos);
    g.setAttribute('normal', mesh.geometry.getAttribute('normal'));
    g.setAttribute(
      'uv',
      mesh.geometry.getAttribute('uv') ?? new THREE.BufferAttribute(new Float32Array(n * 2), 2),
    );
    g.setIndex(mesh.geometry.getIndex());
    const transparent = mat.transparent || mat.opacity < 1;
    const col = new Float32Array(n * (transparent ? 4 : 3));
    const pbr = new Float32Array(n * 3);
    const emit = new Float32Array(n * 3);
    const em = mat.emissive.clone().multiplyScalar(mat.emissiveIntensity);
    for (let i = 0; i < n; i++) {
      if (transparent) col.set([mat.color.r, mat.color.g, mat.color.b, mat.opacity], i * 4);
      else col.set([mat.color.r, mat.color.g, mat.color.b], i * 3);
      pbr.set([mat.metalness, mat.roughness, 0], i * 3);
      emit.set([em.r, em.g, em.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, transparent ? 4 : 3));
    g.setAttribute('aPbr', new THREE.BufferAttribute(pbr, 3));
    g.setAttribute('aEmit', new THREE.BufferAttribute(emit, 3));
    if (mat.aoMap && !ao) ao = mat.aoMap;
    (transparent ? blend : opaque).push(g);
  }
  return { opaque, blend, ao };
}

const templates = new Map<string, Promise<MachineTemplate>>();

function proceduralTemplate(kind: ScreenKind | 'beacon'): MachineTemplate {
  const root = kind === 'beacon' ? buildBeaconModel() : buildScreenModel(kind);
  const sphere = new THREE.Box3().setFromObject(root).getBoundingSphere(new THREE.Sphere());
  return { root, clip: null, tris: 220, center: sphere.center, radius: sphere.radius };
}

export function loadMachineTemplate(glb: string): Promise<MachineTemplate> {
  let p = templates.get(glb);
  if (!p && glb.startsWith('proc_')) {
    p = Promise.resolve(proceduralTemplate(glb.slice(5) as ScreenKind | 'beacon'));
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
const IDLE_SPEED: Record<string, number> = { destroyer: 0.25, menders_bench: 0 };
/** Clip speed during a burst. The Mender's Bench only welds when something is made at it. */
const BURST_SPEED: Record<string, number> = { menders_bench: 1.5 };
const BURST_DEFAULT = 7;

/** Does its clip play: powered, and for an Assembler only while it is making something. */
const runs = (m: Machine) => m.working && (MACHINE_DATA[m.type].family !== 'assembler' || !!m.busy);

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
