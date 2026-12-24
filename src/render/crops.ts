import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { CROP_MODELS, CROP_TRIS } from '../sim/machine-data.gen';
import { MACHINE_DATA } from '../sim/machine-defs';
import { bedsOf, cropStage, growerOf, type Crop, type CropKind, type Machine } from '../sim/machines';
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

/**
 * Where each grower's beds are, in its model space: soil height, bed centres (x, z) and how much the Grow Cell's plant
 * layout is scaled to fit one bed (mach_science.py builds the Grow Cell Mk2 and the Farm Plot to these numbers).
 */
const LAYOUT: Record<string, { y: number; beds: [number, number][]; scale: number }> = {
  grow_cell: { y: BED_Y, beds: [[0, 0]], scale: 1 },
  grow_cell_mk2: {
    y: BED_Y,
    beds: [
      [-0.66, 0],
      [0.66, 0],
    ],
    scale: 0.82,
  },
  farm_plot: {
    y: 0.44,
    beds: [
      [-0.82, 0.68],
      [0.82, 0.68],
      [-0.82, -0.68],
      [0.82, -0.68],
    ],
    scale: 0.95,
  },
};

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
      if (!growerOf(m.type)) continue;
      const inst = instances.get(m.id);
      if (!inst) continue;
      live.add(m.id);
      const beds = bedsOf(m);
      const stock = inst.group.getObjectByName('anim_plants');
      if (stock) stock.visible = beds.every((c) => !c);
      const near = inst.visible && inst.center.distanceTo(camera.position) < range;
      const key = beds
        .map((c) => {
          if (!c) return 'none';
          const st = cropStage(c.growth);
          return `${c.kind}:${st.stage}:${st.ripe ? 1 : 0}`;
        })
        .join('|');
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
    const done = (group: THREE.Group, plants: THREE.Object3D[]) => {
      this.building.delete(m.id);
      this.shown.get(m.id)?.group.removeFromParent();
      const model = inst.group.children[0];
      if (!model) return;
      model.add(group);
      this.shown.set(m.id, { key, group, plants });
    };
    const lay = LAYOUT[MACHINE_DATA[m.type].family] ?? LAYOUT.grow_cell;
    const beds = bedsOf(m);
    const group = new THREE.Group();
    group.name = 'crops';
    const plants: THREE.Object3D[] = [];
    void Promise.all(
      beds.map((c, b) => (c ? this.bed(c, lay.beds[b], lay.y, lay.scale, group, plants) : Promise.resolve())),
    ).then(() => done(group, plants));
  }

  /** One bed's plants (and its harvest on the bed's front edge when ripe), added to `group`. */
  private async bed(
    crop: Crop,
    [bx, bz]: [number, number],
    y: number,
    s: number,
    group: THREE.Group,
    plants: THREE.Object3D[],
  ): Promise<void> {
    const { stage, ripe } = cropStage(crop.growth);
    const models = CROP_MODELS[crop.kind];
    const names = [models.stages[stage - 1], ...(ripe ? [models.food] : [])];
    const [plantSrc, foodSrc] = await Promise.all(names.map(loadCropModel));
    const w = CROP_TRIS[models.stages[stage - 1]]?.w ?? 0.4;
    const scale = Math.min(1.15, MAX_WIDTH[crop.kind] / w) * s;
    SLOTS[crop.kind].forEach(([x, z], i) => {
      const p = plantSrc.clone(true);
      p.position.set(bx + x * s, y, bz + z * s);
      p.rotation.y = i * 2.1 + bx;
      p.scale.setScalar(scale);
      group.add(p);
      plants.push(p);
    });
    if (ripe && foodSrc)
      TRAY.forEach(([x, ty, z], i) => {
        const f = foodSrc.clone(true);
        f.position.set(bx + x * s, ty + y - 0.3, bz + z * s);
        f.rotation.y = i * 1.3;
        f.scale.setScalar(FOOD_SCALE * Math.max(0.85, s));
        group.add(f);
      });
  }
}
