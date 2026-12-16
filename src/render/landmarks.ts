import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { LANDMARKS, LANDMARK_BY_ID, type LandmarkDef, type LandmarkId } from '../sim/landmark-data';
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
};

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
}

/** Placeholder dressing replaced by the shared rock kit. */
const DROP_MATERIALS = /^lm_concrete_dark_sur$/;
const NOT_SOLID = /glass|lights|screen|^airlock_door|lens|rime_plug_rock|bo_char|warden_key|beacons/i;

function patchFog(mat: THREE.Material, scale: number) {
  const m = mat as THREE.MeshStandardMaterial;
  if (!('onBeforeCompile' in m)) return;
  const u = { value: scale * scale };
  m.onBeforeCompile = (s) => {
    s.uniforms.uFogScale = u;
    s.fragmentShader = s.fragmentShader
      .replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\nuniform float uFogScale;')
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
          float fogFactor = 1.0 - exp(-uFogScale * fogDensity * fogDensity * vFogDepth * vFogDepth);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
        #endif`,
      );
  };
  m.customProgramCacheKey = () => `lmfog${scale}`;
}

function solidsOf(root: THREE.Object3D): SolidMesh[] {
  root.updateMatrixWorld(true);
  const out: SolidMesh[] = [];
  const v = new THREE.Vector3();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    // a node counts as non-solid when it or any ancestor below the root has a non-solid name
    for (let p: THREE.Object3D | null = mesh; p && p !== root; p = p.parent)
      if (NOT_SOLID.test(p.name)) return;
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
  private lens: THREE.Object3D | null = null;
  private lensMat: THREE.MeshStandardMaterial | null = null;

  constructor(seed: number) {
    for (const def of LANDMARKS) {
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
      this.items.set(def.id, { def, group, floorY, solids: [], loaded: false, radius: radius + 4 });
    }
  }

  /** Loads one landmark (and its dressing). Resolves once it is in the scene. */
  async load(id: LandmarkId): Promise<LandmarkInstance> {
    const inst = this.items.get(id)!;
    if (inst.loaded) return inst;
    const files = [inst.def.glb, ...(inst.def.extra ?? [])];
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
        m.castShadow = !mat.transparent && i === 0;
        m.receiveShadow = !mat.transparent;
        m.frustumCulled = true;
        if (fogScale < 1) patchFog(mat, fogScale);
        if (mat.map) mat.map.anisotropy = 4;
      });
      inst.group.add(g.scene);
    });
    // solids for collision, built from the main model and any dressing rocks
    inst.group.visible = true;
    inst.group.updateMatrixWorld(true);
    inst.solids = solidsOf(inst.group);
    if (id === 'vault') {
      this.airlockDoor = inst.group.getObjectByName('airlock_door') ?? null;
      if (this.airlockDoor) this.airlockBase.copy(this.airlockDoor.position);
    }
    if (id === 'lantern') this.setupLantern(inst);
    inst.loaded = true;
    return inst;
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
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,214,140,1)');
    grd.addColorStop(0.25, 'rgba(255,170,70,0.55)');
    grd.addColorStop(1, 'rgba(255,140,40,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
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
    sprite.scale.setScalar(90);
    this.group.add(sprite);
    this.glow = sprite;
  }

  /** Loads everything in the order a player meets it: Vault first (awaited by the caller), the rest in the background. */
  loadRest(): Promise<unknown> {
    return Promise.all(
      (['annex', 'lantern', 'pumphouse', 'bone_orchard', 'launch_platform'] as LandmarkId[]).map((id) =>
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

  update(dt: number, px: number, pz: number, time: number, night: number) {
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
    if (this.glow) {
      const pulse = 0.75 + 0.25 * Math.sin(time * 1.1);
      (this.glow.material as THREE.SpriteMaterial).opacity = (0.55 + night * 0.45) * pulse;
      if (this.lensMat) this.lensMat.emissiveIntensity = 2.5 + night * 3 + pulse;
    }
    void this.lens;
  }

  /** The doorway is blocked until the door is mostly open. */
  get airlockBlocked(): boolean {
    return this.airlockOpen < 0.6;
  }

  /** World position of a vault-local point. */
  vaultPoint(lx: number, ly: number, lz: number): [number, number, number] {
    const v = this.items.get('vault')!;
    const [wx, wz] = localToWorld(v.def, lx, lz);
    return [wx, v.floorY + 0.02 + ly, wz];
  }
}
