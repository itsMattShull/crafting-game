import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { LANDMARK_BY_ID } from '../sim/landmark-data';
import { landmarkFloor, localToWorld } from '../sim/terrain';

/** Top of the Launch Platform deck above the landmark floor (lm_launchpad.py: deck top z = 0.6). */
const DECK_TOP = 0.6;

/**
 * The Seed Ark on the Launch Platform deck: hidden until the player builds it, then moored beside the gantry
 * tower, gently bobbing on its lift envelope with the running lights pulsing.
 */
export class SeedArk {
  readonly group = new THREE.Group();
  private model: THREE.Object3D | null = null;
  private lights: THREE.MeshStandardMaterial[] = [];
  private baseY: number;
  private loading = false;

  constructor(seed: number) {
    const lp = LANDMARK_BY_ID.launch_platform;
    // on the landing ring at the deck's centre, the gantry's swing arm reaching for its flank
    const [x, z] = localToWorld(lp, 0, 0);
    this.baseY = landmarkFloor('launch_platform', seed) + 0.02 + DECK_TOP;
    this.group.position.set(x, this.baseY, z);
    this.group.rotation.y = lp.rot;
    this.group.visible = false;
  }

  /** Show or hide it; the model loads the first time it is shown. */
  setBuilt(built: boolean) {
    this.group.visible = built;
    if (built && !this.model && !this.loading) {
      this.loading = true;
      new GLTFLoader()
        .setMeshoptDecoder(MeshoptDecoder)
        .loadAsync(`${import.meta.env.BASE_URL}models/landmarks/seed_ark.glb`)
        .then((g) => {
          g.scene.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            const mat = m.material as THREE.MeshStandardMaterial;
            m.castShadow = !mat.transparent;
            m.receiveShadow = !mat.transparent;
            if (mat.emissive && mat.emissiveIntensity > 0 && /light|beacon|lamp/i.test(mat.name))
              this.lights.push(mat);
          });
          this.model = g.scene;
          this.group.add(g.scene);
        })
        .catch((e) => console.warn('seed ark model failed', e));
    }
  }

  update(t: number, night: number) {
    if (!this.group.visible) return;
    if (this.model) this.model.position.y = Math.sin(t * 0.6) * 0.05;
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.4);
    for (const m of this.lights) m.emissiveIntensity = 1.5 + night * 2 + pulse * 1.5;
  }
}
