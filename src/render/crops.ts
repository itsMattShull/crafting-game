import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { CROP_MODELS, CROP_TRIS } from '../sim/machine-data.gen';
import { cropStage, type CropKind, type Machine } from '../sim/machines';
import type { MachineInstance } from './machines';

/**
 * What grows inside a Grow Cell. The cell's own model ships with three stock seedlings (anim_plants); once a crop is
 * planted those are hidden and the crop's current growth-stage model (1..3) is stood in the soil bed instead, with
 * a few food items on the tray in front when it is ripe. Crop models are small (500 to 2.6k triangles) and each
 * cell shows at most 3, so no LOD is needed here; cells far from the camera skip this work entirely.
 */
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<THREE.Object3D>>();
/** A crop or food model (textured, as exported), loaded once; the item pictures use the food ones too. */
export const loadCropModel = (name: string) => {
  let p = cache.get(name);
  if (!p) {
    p = loader.loadAsync(`${import.meta.env.BASE_URL}models/machines/${name}.glb`).then((g) => {
      g.scene.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      return g.scene;
    });
    cache.set(name, p);
  }
  return p;
};

/** Soil-bed layout in Grow Cell model space (metres): top of the soil and where the plants stand. */
const BED_Y = 0.67;
const SLOTS: Record<CropKind, [number, number][]> = {
  berry: [
    [-0.4, -0.05],
    [0.02, -0.05],
    [0.44, -0.05],
  ],
  potato: [
    [-0.4, -0.05],
    [0.02, -0.05],
    [0.44, -0.05],
  ],
  gourd: [
    [-0.3, -0.05],
    [0.32, -0.05],
  ],
};
/** Widest a single plant may be in the bed. */
const MAX_WIDTH: Record<CropKind, number> = { berry: 0.42, potato: 0.42, gourd: 0.6 };
/** Food sits on the tray in front of the plants. */
const TRAY: [number, number, number][] = [
  [-0.42, 0.3, 0.3],
  [-0.14, 0.3, 0.33],
  [0.14, 0.3, 0.3],
  [0.42, 0.3, 0.33],
];
const FOOD_SCALE = 1.6;

interface Shown {
  key: string;
  group: THREE.Group;
  plants: THREE.Object3D[];
}

export class CropVisuals {
  private shown = new Map<number, Shown>();
  private building = new Set<number>();

  /** range: metres from the camera inside which cells are kept up to date. */
  update(
    machines: readonly Machine[],
    instances: ReadonlyMap<number, MachineInstance>,
    camera: THREE.Camera,
    time: number,
    range = 45,
  ) {
    const live = new Set<number>();
    for (const m of machines) {
      if (m.type !== 'grow_cell') continue;
      const inst = instances.get(m.id);
      if (!inst) continue;
      live.add(m.id);
      const stock = inst.group.getObjectByName('anim_plants');
      if (stock) stock.visible = !m.crop;
      const near = inst.visible && inst.center.distanceTo(camera.position) < range;
      const st = m.crop ? cropStage(m.crop.growth) : null;
      const key = m.crop ? `${m.crop.kind}:${st!.stage}:${st!.ripe ? 1 : 0}` : 'none';
      const cur = this.shown.get(m.id);
      if (
        near &&
        (!cur || cur.key !== key || cur.group.parent !== inst.group.children[0]) &&
        !this.building.has(m.id)
      )
        this.build(m, inst, key);
      // gentle sway so the bed reads as alive while the cell is working
      if (cur && m.working && near)
        cur.plants.forEach((p, i) => {
          p.rotation.z = Math.sin(time * 1.3 + i * 1.7 + m.id) * 0.035;
          p.rotation.x = Math.cos(time * 1.1 + i * 2.3) * 0.025;
        });
    }
    for (const id of [...this.shown.keys()])
      if (!live.has(id)) {
        this.shown.get(id)!.group.removeFromParent();
        this.shown.delete(id);
      }
  }

  private build(m: Machine, inst: MachineInstance, key: string) {
    this.building.add(m.id);
    const crop = m.crop;
    const done = (group: THREE.Group, plants: THREE.Object3D[]) => {
      this.building.delete(m.id);
      this.shown.get(m.id)?.group.removeFromParent();
      const model = inst.group.children[0];
      if (!model) return;
      model.add(group);
      this.shown.set(m.id, { key, group, plants });
    };
    if (!crop) return done(new THREE.Group(), []);
    const { stage, ripe } = cropStage(crop.growth);
    const models = CROP_MODELS[crop.kind];
    const names = [models.stages[stage - 1], ...(ripe ? [models.food] : [])];
    void Promise.all(names.map(loadCropModel)).then(([plantSrc, foodSrc]) => {
      const group = new THREE.Group();
      group.name = 'crops';
      const plants: THREE.Object3D[] = [];
      const w = CROP_TRIS[models.stages[stage - 1]]?.w ?? 0.4;
      const scale = Math.min(1.15, MAX_WIDTH[crop.kind] / w);
      SLOTS[crop.kind].forEach(([x, z], i) => {
        const p = plantSrc.clone(true);
        p.position.set(x, BED_Y, z);
        p.rotation.y = i * 2.1;
        p.scale.setScalar(scale);
        group.add(p);
        plants.push(p);
      });
      if (ripe && foodSrc)
        TRAY.forEach(([x, y, z], i) => {
          const f = foodSrc.clone(true);
          f.position.set(x, y + BED_Y - 0.3, z);
          f.rotation.y = i * 1.3;
          f.scale.setScalar(FOOD_SCALE);
          group.add(f);
        });
      done(group, plants);
    });
  }
}
