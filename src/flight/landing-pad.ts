/**
 * The landing platform of a zone that needs one (Frost Spine, Drowned City): markers where it will go, the built
 * platform (art/tools/lm_frost_pad.py, lm_drowned_pad.py) with its walkable slope, and the console post beside it that
 * materials are delivered to. The Drowned City's model also carries the old touchdown mark the Ark first sets down on.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mergeNode, patchedMaterial } from '../render/merged';
import { DECK_TOP, platformOf, travelOf, type PlatformSite, type TravelWorld } from '../sim/travel';
import { zoneOf } from '../sim/zone';

type Solids = { positions: Float32Array; indices: Uint32Array }[];

/** The platform as a trimesh: a flat deck and a ring of walkable slope. */
function padSolid(x: number, y: number, z: number): Solids[number] {
  const seg = 40;
  const positions: number[] = [x, y + DECK_TOP, z];
  const indices: number[] = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    positions.push(x + Math.cos(a) * 9, y + DECK_TOP, z + Math.sin(a) * 9);
    positions.push(x + Math.cos(a) * 10.25, y - 0.02, z + Math.sin(a) * 10.25);
  }
  for (let i = 0; i < seg; i++) {
    const a = 1 + i * 2;
    const b = 1 + ((i + 1) % seg) * 2;
    indices.push(0, b, a); // deck (facing up)
    indices.push(a, b, a + 1, b, b + 1, a + 1); // slope
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) };
}

export class LandingPad {
  readonly group = new THREE.Group();
  private nodes = new Map<string, THREE.Object3D>();
  private built: boolean | null = null;
  private groundY: number;

  constructor(
    base: string,
    world: TravelWorld,
    private site: PlatformSite,
    ground: (x: number, z: number) => number,
    private physics: { setSolids(key: string, s: Solids): void; clearSolids(key: string): void },
  ) {
    const at = site.console;
    const model = `${zoneOf(world)}_pad`;
    this.groundY = ground(site.x, site.z) + 0.02;
    const consoleY = ground(at.x, at.z);
    // the console post is solid: a slim box as a trimesh
    const b = new THREE.BoxGeometry(0.5, 1.3, 0.66);
    b.translate(at.x, consoleY + 0.65, at.z);
    physics.setSolids('pad-console', [
      {
        positions: new Float32Array(b.getAttribute('position').array),
        indices: new Uint32Array(b.index!.array),
      },
    ]);
    b.dispose();
    void Promise.all([
      new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${base}models/landmarks/${model}.glb`),
      new THREE.TextureLoader().loadAsync(`${base}models/landmarks/${model}_ao.webp`),
    ])
      .then(([gltf, ao]) => {
        ao.flipY = false;
        const root = gltf.scene.getObjectByName(model) ?? gltf.scene;
        for (const name of ['platform', 'stakes', 'console', 'mark']) {
          const node = root.getObjectByName(name);
          if (!node) continue;
          const bag = new THREE.Group();
          for (const c of [...node.children]) {
            const m = c as THREE.Mesh;
            if (!m.isMesh) continue;
            (m.material as THREE.MeshStandardMaterial).aoMap = ao;
            bag.add(m);
          }
          const { opaque } = mergeNode(bag);
          const mesh = new THREE.Mesh(mergeGeometries(opaque, false)!, patchedMaterial(ao));
          mesh.castShadow = name === 'stakes' || name === 'console';
          mesh.receiveShadow = true;
          const holder = new THREE.Group();
          holder.add(mesh);
          if (name === 'console') holder.position.set(at.x, consoleY, at.z);
          else if (name === 'mark') holder.position.set(0, ground(0, 0), 0);
          else holder.position.set(site.x, this.groundY, site.z);
          this.nodes.set(name, holder);
          this.group.add(holder);
        }
        this.built = null; // apply visibility to what just arrived
        this.update(world, 99);
      })
      .catch((e) => console.warn('landing platform failed to load', e));
  }

  /** `hopTime` is the time since the platform was finished, while it is still rising into place. */
  update(world: TravelWorld, hopTime: number) {
    const built = platformOf(travelOf(world), zoneOf(world)).built;
    const pad = this.nodes.get('platform');
    if (pad) {
      pad.visible = built;
      // newly built: it rises out of the snow before the Ark comes across
      const k = Math.min(1, hopTime / 1.6);
      pad.position.y = this.groundY - (1 - k * k * (3 - 2 * k)) * 0.75;
    }
    if (built === this.built) return;
    this.built = built;
    const stakes = this.nodes.get('stakes');
    if (stakes) stakes.visible = !built;
    if (built) this.physics.setSolids('pad', [padSolid(this.site.x, this.groundY, this.site.z)]);
    else this.physics.clearSolids('pad');
  }
}
