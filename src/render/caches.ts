import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { cacheSites, type CacheKind, type CacheSite } from '../sim/caches';

/** Scavenge cache models (public/models/caches): spawned near the player, opened with their own clips. */
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const KINDS: CacheKind[] = [
  'salvage_crate_a',
  'salvage_crate_b',
  'salvage_crate_c',
  'field_locker',
  'seed_box',
  'dust_mound',
  'warden_cache',
];
const SHOW_RADIUS = 110;
/** The starter supply locker (cache id 1) gets a waypoint until it has been opened, so a new player finds it. */
const STARTER_ID = 1;

function spriteTex(draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * A soft light column with a floating diamond over it (additive, unlit, drawn through dust). `rgb` is the glow
 * colour ("r,g,b"); the default is the starter locker's cyan.
 */
export function makeBeacon(rgb = '120,230,255', mid = '160,240,255', core = '225,250,255'): THREE.Group {
  const g = new THREE.Group();
  const beamTex = spriteTex(
    (c, w, h) => {
      const gx = c.createLinearGradient(0, 0, w, 0);
      gx.addColorStop(0, `rgba(${rgb},0)`);
      gx.addColorStop(0.5, `rgba(${mid},1)`);
      gx.addColorStop(1, `rgba(${rgb},0)`);
      c.fillStyle = gx;
      c.fillRect(0, 0, w, h);
      c.globalCompositeOperation = 'destination-in';
      const gy = c.createLinearGradient(0, 0, 0, h);
      gy.addColorStop(0, 'rgba(0,0,0,0)');
      gy.addColorStop(0.7, 'rgba(0,0,0,0.55)');
      gy.addColorStop(1, 'rgba(0,0,0,0.9)');
      c.fillStyle = gy;
      c.fillRect(0, 0, w, h);
    },
    32,
    256,
  );
  const mat = (map: THREE.Texture, opacity: number) =>
    new THREE.SpriteMaterial({
      map,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      opacity,
    });
  const beam = new THREE.Sprite(mat(beamTex, 0.55));
  beam.center.set(0.5, 0);
  beam.scale.set(0.9, 9, 1);
  beam.name = 'beam';
  const diaTex = spriteTex(
    (c, w, h) => {
      const glow = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      glow.addColorStop(0, `rgba(${mid},0.55)`);
      glow.addColorStop(1, `rgba(${mid},0)`);
      c.fillStyle = glow;
      c.fillRect(0, 0, w, h);
      c.beginPath();
      c.moveTo(w / 2, h * 0.2);
      c.lineTo(w * 0.72, h / 2);
      c.lineTo(w / 2, h * 0.8);
      c.lineTo(w * 0.28, h / 2);
      c.closePath();
      c.fillStyle = `rgba(${core},1)`;
      c.fill();
    },
    128,
    128,
  );
  const dia = new THREE.Sprite(mat(diaTex, 1));
  dia.scale.setScalar(1.1);
  dia.name = 'diamond';
  g.add(beam, dia);
  g.userData.noAO = true;
  return g;
}

interface Live {
  site: CacheSite;
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  clips: Map<string, THREE.AnimationClip>;
  point: THREE.Vector3;
  open: boolean;
}

export class CacheRenderer {
  readonly group = new THREE.Group();
  private templates = new Map<CacheKind, GLTF>();
  private live = new Map<number, Live>();
  readonly sites: CacheSite[];
  ready = false;
  private beacon = makeBeacon();
  private beaconT = 0;

  constructor(seed: number) {
    this.sites = cacheSites(seed);
    this.beacon.visible = false;
    this.group.add(this.beacon);
  }

  async load() {
    await Promise.all(
      KINDS.map(async (k) => {
        try {
          this.templates.set(
            k,
            await loader.loadAsync(`${import.meta.env.BASE_URL}models/caches/cache_${k}.glb`),
          );
        } catch (e) {
          console.warn('cache model failed', k, e);
        }
      }),
    );
    this.ready = true;
  }

  private spawn(site: CacheSite, opened: boolean) {
    const t = this.templates.get(site.kind);
    if (!t) return;
    const root = t.scene.clone(true);
    root.position.set(site.x, site.y, site.z);
    root.rotation.y = site.rot;
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    const mixer = new THREE.AnimationMixer(root);
    const clips = new Map(t.animations.map((c) => [c.name, c]));
    const ip = (t.scene.children[0]?.userData?.interact_point as number[] | undefined) ?? [0, 0.4, 0.3];
    const point = new THREE.Vector3(ip[0], ip[1], ip[2]);
    const live: Live = { site, root, mixer, clips, point, open: opened };
    // the models' rest pose is open: unopened caches must be posed shut
    this.pose(live, opened ? 'pose_open' : 'pose_closed');
    this.group.add(root);
    this.live.set(site.id, live);
  }

  private pose(l: Live, name: string) {
    const c = l.clips.get(name);
    if (!c) return;
    l.mixer.stopAllAction();
    const a = l.mixer.clipAction(c);
    a.setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = true;
    a.play();
    l.mixer.update(0.001);
  }

  update(dt: number, px: number, pz: number, collected: readonly number[]) {
    if (!this.ready) return;
    const got = new Set(collected);
    for (const s of this.sites) {
      const near = Math.hypot(s.x - px, s.z - pz) < SHOW_RADIUS;
      const l = this.live.get(s.id);
      if (near && !l) this.spawn(s, got.has(s.id));
      else if (!near && l) {
        this.group.remove(l.root);
        l.mixer.stopAllAction();
        this.live.delete(s.id);
      }
    }
    for (const l of this.live.values()) l.mixer.update(dt);
    // waypoint over the starter locker until it is opened
    const st = this.sites.find((s) => s.id === STARTER_ID);
    const show = !!st && !got.has(STARTER_ID) && !this.live.get(STARTER_ID)?.open;
    this.beacon.visible = show;
    if (show && st) {
      this.beaconT += dt;
      const d = Math.hypot(st.x - px, st.z - pz);
      this.beacon.position.set(st.x, st.y + 0.1, st.z);
      const dia = this.beacon.getObjectByName('diamond')!;
      dia.position.y = 2.9 + Math.sin(this.beaconT * 2.2) * 0.12;
      // fades out as the player walks right up to it, so it never sits in their face
      const fade = Math.min(1, Math.max(0.25, (d - 2) / 6));
      ((this.beacon.getObjectByName('beam') as THREE.Sprite).material as THREE.SpriteMaterial).opacity =
        0.5 * fade;
      ((dia as THREE.Sprite).material as THREE.SpriteMaterial).opacity =
        0.75 + 0.25 * Math.sin(this.beaconT * 3);
    }
  }

  /** The cache (opened or not) the ray points at, within `reach` metres of the eye. */
  aim(origin: THREE.Vector3, dir: THREE.Vector3, reach = 3.6): CacheSite | null {
    let best: CacheSite | null = null;
    let bestD = reach;
    const p = new THREE.Vector3();
    for (const l of this.live.values()) {
      p.copy(l.point).applyMatrix4(l.root.matrixWorld);
      const to = p.clone().sub(origin);
      const along = to.dot(dir);
      if (along < 0.2 || along > reach) continue;
      const off = to.sub(dir.clone().multiplyScalar(along)).length();
      if (off < 0.7 && along < bestD) {
        best = l.site;
        bestD = along;
      }
    }
    return best;
  }

  isOpen(id: number): boolean {
    return !!this.live.get(id)?.open;
  }

  /** Plays the dig (mounds) and open clips; returns the seconds until the lid is up. */
  open(id: number): number {
    const l = this.live.get(id);
    if (!l || l.open) return 0;
    l.open = true;
    l.mixer.stopAllAction();
    const play = (name: string, delay = 0) => {
      const c = l.clips.get(name);
      if (!c) return 0;
      const a = l.mixer.clipAction(c);
      a.reset();
      a.setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = true;
      a.startAt(l.mixer.time + delay).play();
      return c.duration;
    };
    const dig = l.site.kind === 'dust_mound' ? play('dig') : 0;
    return dig + play('open', dig);
  }
}
