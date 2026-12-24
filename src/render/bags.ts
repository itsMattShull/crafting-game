import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { Bag } from '../sim/world';
import { makeBeacon } from './caches';

/**
 * Bags the player dropped on dying (public/models/caches/cache_dropbag.glb, made by art/tools/cache_dropbag.py).
 * Each lies where the player fell with an amber light column over it that stays readable from across the basin, and
 * its tag lamp pulses. A bag is removed once the sim drops it (emptied).
 */
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
/** Amber, so a dropped bag never reads as the starter locker's cyan waypoint. */
const BEACON = ['255,110,15', '255,150,50', '255,222,170'] as const;

interface Live {
  bag: Bag;
  root: THREE.Object3D;
  beacon: THREE.Group;
  lamp: THREE.MeshStandardMaterial | null;
  point: THREE.Vector3;
}

export class BagRenderer {
  readonly group = new THREE.Group();
  private template: THREE.Object3D | null = null;
  private live = new Map<number, Live>();
  private t = 0;

  async load() {
    try {
      const g = await loader.loadAsync(`${import.meta.env.BASE_URL}models/caches/cache_dropbag.glb`);
      this.template = g.scene;
    } catch (e) {
      console.warn('dropped bag model failed', e);
    }
  }

  private spawn(bag: Bag): Live {
    const root = this.template ? this.template.clone(true) : fallbackBag();
    root.position.set(bag.x, bag.y, bag.z);
    // each bag lands at its own angle
    root.rotation.y = ((bag.id * 2.399) % (Math.PI * 2)) - Math.PI;
    let lamp: THREE.MeshStandardMaterial | null = null;
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.receiveShadow = true;
      if (o.name.startsWith('dropbag_light') || o.parent?.name === 'dropbag_light') {
        // own material per bag so each lamp can pulse
        lamp = (m.material as THREE.MeshStandardMaterial).clone();
        lamp.emissive.setRGB(1, 0.42, 0.08);
        m.material = lamp;
      }
    });
    const ip = (root.children[0]?.userData?.interact_point as number[] | undefined) ?? [0, 0.17, 0];
    const beacon = makeBeacon(...BEACON);
    beacon.position.set(bag.x, bag.y + 0.1, bag.z);
    this.group.add(root, beacon);
    const l: Live = { bag, root, beacon, lamp, point: new THREE.Vector3(ip[0], ip[1], ip[2]) };
    this.live.set(bag.id, l);
    return l;
  }

  update(dt: number, px: number, pz: number, bags: readonly Bag[]) {
    this.t += dt;
    const ids = new Set(bags.map((b) => b.id));
    for (const [id, l] of this.live)
      if (!ids.has(id)) {
        this.group.remove(l.root, l.beacon);
        this.live.delete(id);
      }
    for (const b of bags) {
      const l = this.live.get(b.id) ?? this.spawn(b);
      const d = Math.hypot(b.x - px, b.z - pz);
      // the column grows with distance so it still shows from across the basin, and fades as the player walks up
      const far = Math.max(1, d / 45);
      const beam = l.beacon.getObjectByName('beam') as THREE.Sprite;
      // far away the column also thickens and brightens a little, so it reads through the basin's haze
      beam.scale.set(0.9 * far * (1 + Math.min(1, (far - 1) * 0.25)), 9 * far, 1);
      const fade = Math.min(1, Math.max(0.2, (d - 2) / 6));
      (beam.material as THREE.SpriteMaterial).opacity = Math.min(0.95, 0.75 + (far - 1) * 0.05) * fade;
      const dia = l.beacon.getObjectByName('diamond') as THREE.Sprite;
      dia.position.y = (2.9 + Math.sin(this.t * 2.2 + b.id) * 0.12) * Math.max(1, far * 0.8);
      dia.scale.setScalar(1.1 * far);
      (dia.material as THREE.SpriteMaterial).opacity =
        (0.75 + 0.25 * Math.sin(this.t * 3)) * Math.max(0.35, fade);
      if (l.lamp) l.lamp.emissiveIntensity = 1.2 + 1.6 * (0.5 + 0.5 * Math.sin(this.t * 4.2));
    }
  }

  /** The bag the ray points at, within `reach` metres of the eye. */
  aim(origin: THREE.Vector3, dir: THREE.Vector3, reach = 3.6): Bag | null {
    let best: Bag | null = null;
    let bestD = reach;
    const p = new THREE.Vector3();
    for (const l of this.live.values()) {
      l.root.updateMatrixWorld();
      p.copy(l.point).applyMatrix4(l.root.matrixWorld);
      const to = p.clone().sub(origin);
      const along = to.dot(dir);
      if (along < 0.2 || along > reach) continue;
      const off = to.sub(dir.clone().multiplyScalar(along)).length();
      if (off < 0.6 && along < bestD) {
        best = l.bag;
        bestD = along;
      }
    }
    return best;
  }
}

/** Stand-in while the model loads (or if it fails): a rounded bone-canvas lump with an ochre strap. */
function fallbackBag(): THREE.Object3D {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(0.25, 16, 10),
    new THREE.MeshStandardMaterial({ color: 0x9c8e70, roughness: 0.95 }),
  );
  body.scale.set(0.8, 0.45, 1.1);
  body.position.y = 0.11;
  g.add(body);
  return g;
}
