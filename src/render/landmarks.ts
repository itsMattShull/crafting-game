import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { activeZone } from '../sim/zone';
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
const NOT_SOLID =
  /glass|lights|screen|treads|^airlock_door|^annex_door|^lantern_door|^ph_door|lens|rime_plug_rock|bo_char|warden_key|beacons/i;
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
];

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
  private lens: THREE.Object3D | null = null;
  private lensMat: THREE.MeshStandardMaterial | null = null;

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
      this.items.set(def.id, { def, group, floorY, solids: [], loaded: false, radius: radius + 4 });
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
      // its node origin is the hinge (east edge): turning it about y swings the slab north into the Annex
      this.annexDoor = inst.group.getObjectByName('annex_door') ?? null;
      if (this.annexDoor) this.annexBaseQ.copy(this.annexDoor.quaternion);
    }
    if (id === 'bone_orchard') {
      this.wardenKey = inst.group.getObjectByName('warden_key') ?? null;
      if (this.wardenKey) this.wardenKey.visible = !this.keyTaken;
    }
    if (id === 'lantern') this.setupLantern(inst);
    this.setupDoors(id, inst);
    inst.loaded = true;
    return inst;
  }

  private setupDoors(id: LandmarkId, inst: LandmarkInstance) {
    const wp = new THREE.Vector3();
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
    sprite.scale.setScalar(26);
    this.group.add(sprite);
    this.glow = sprite;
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
