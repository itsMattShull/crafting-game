import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildDoor, buildPiece, buildWindow } from './buildings';
import { loadMachineTemplate } from './machines';
import { MACHINE_DATA } from '../sim/machine-defs';
import type { StructureType } from '../sim/build';
import { hasItemModel, itemModelIds, itemObject } from './itemmodels';
import { loadCropModel } from './crops';
import { loadCacheModel } from './caches';
import type { CacheKind } from '../sim/caches';

/**
 * Renders small icon pictures of pieces and machines for the build menu, from the real models, on a private
 * little canvas. Icons are made on demand and cached as data URLs.
 */
const SIZE = 128;
let gl: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene;
let cam: THREE.PerspectiveCamera;
const cache = new Map<string, string>();

function setup() {
  if (gl) return;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  gl = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  gl.setPixelRatio(1);
  gl.setSize(SIZE, SIZE, false);
  gl.setClearColor(0x000000, 0);
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.1;
  scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(gl).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new THREE.HemisphereLight(0xdfeeff, 0x6a5a48, 0.8));
  const sun = new THREE.DirectionalLight(0xfff0dc, 3);
  sun.position.set(-3, 5, 4);
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x9fd8ff, 1.2);
  rim.position.set(4, 2, -4);
  scene.add(rim);
  cam = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
}

/** The view icons are taken from; food is looked down on a little more, like a dish on a table. */
const VIEW = new THREE.Vector3(0.75, 0.55, 1).normalize();
const FOOD_VIEW = new THREE.Vector3(0.7, 1.05, 1).normalize();

function snap(obj: THREE.Object3D, dir = VIEW, fill = 1.02): string {
  setup();
  const holder = new THREE.Group();
  holder.add(obj);
  scene.add(holder);
  // frame what is drawn: hidden parts (a lamp's glow halos) would shrink the model to a speck
  const box = new THREE.Box3();
  holder.updateMatrixWorld(true);
  holder.traverseVisible((o) => {
    if ((o as THREE.Mesh).isMesh) box.expandByObject(o);
  });
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const dist = (sphere.radius / Math.sin(THREE.MathUtils.degToRad(15))) * fill;
  cam.position.copy(sphere.center).addScaledVector(dir, dist);
  cam.near = dist * 0.05;
  cam.far = dist * 4;
  cam.updateProjectionMatrix();
  cam.lookAt(sphere.center);
  gl!.render(scene, cam);
  const url = gl!.domElement.toDataURL('image/png');
  scene.remove(holder);
  return url;
}

/** Icon for a recipe, as a data URL. */
export async function recipeIcon(kind: 'piece' | 'machine', type: string): Promise<string> {
  const key = `${kind}:${type}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const obj =
    kind === 'machine'
      ? (await loadMachineTemplate(MACHINE_DATA[type].glb)).root.clone(true)
      : type === 'door'
        ? buildDoor().group
        : type === 'window'
          ? buildWindow()
          : buildPiece(type as StructureType);
  // the shaders are built in the background first, so the picture itself is quick to draw
  setup();
  await compile(obj);
  const url = snap(obj);
  cache.set(key, url);
  return url;
}

/** Picture of a cache, as a data URL (the Terra Scanner's list). */
const cachePictures = new Map<CacheKind, Promise<string>>();
export function cacheIcon(kind: CacheKind): Promise<string> {
  let p = cachePictures.get(kind);
  if (!p) {
    p = loadCacheModel(kind).then(async (obj) => {
      setup();
      await compile(obj);
      return snap(obj);
    });
    cachePictures.set(kind, p);
  }
  return p;
}

/** Fetches the models the build menu pictures, all at once, so they can then be drawn one after another. */
export async function loadRecipeModels(recipes: { kind: 'piece' | 'machine'; type: string }[]) {
  await Promise.allSettled(
    recipes.filter((r) => r.kind === 'machine').map((r) => loadMachineTemplate(MACHINE_DATA[r.type].glb)),
  );
}

/**
 * Food and honey are pictured from their real 3D models (the same ones the Grow Cell tray shows), so each one is easy
 * to tell apart in the pack (Matt, 2026-12-24). They load in the background; until then the drawn icon stands in.
 */
const FOOD_GLB: Record<string, string> = {
  berry: 'food_berry',
  potato: 'food_potato',
  gourd: 'food_gourd',
  honey: 'food_honey',
  honey_tart: 'food_honey_tart',
  roast_potatoes: 'food_roast_potatoes',
  stuffed_gourd: 'food_stuffed_gourd',
  fried_eggs: 'food_fried_eggs',
  egg_hash: 'food_egg_hash',
  egg_custard: 'food_egg_custard',
  // Hen Coop products
  egg: 'item_egg',
  feather: 'item_feather',
  wool: 'item_wool',
  // Science Bench products, pictured the same way (Matt, 2026-12-24)
  bacteria: 'item_bacteria',
  fertilizer: 'item_fertilizer',
};
const foodLoading = new Map<string, Promise<void>>();
function loadFoodIcon(id: string): Promise<void> {
  let p = foodLoading.get(id);
  if (!p) {
    p = loadCropModel(FOOD_GLB[id])
      .then((scene) => {
        cache.set(`item:${id}`, snap(scene.clone(true), FOOD_VIEW, 0.82));
        // screens already open show a drawn stand-in: let them swap the picture in (ui/slots.ts)
        window.dispatchEvent(new CustomEvent('item-icon', { detail: id }));
      })
      .catch(() => {});
    foodLoading.set(id, p);
  }
  return p;
}
/**
 * Draws every item and food picture while the game is loading, one a frame. The first picture builds this little
 * renderer's shaders, which used to freeze the game when the backpack first opened; here they are compiled in the
 * background first. Resolves once they are all ready.
 */
export async function warmIcons(): Promise<void> {
  setup();
  const nextFrame = () => new Promise(requestAnimationFrame);
  const food = Object.entries(FOOD_GLB).map(async ([id, file]) => {
    const model = await loadCropModel(file).catch(() => null);
    if (!model) return;
    const obj = model.clone(true);
    await compile(obj);
    await loadFoodIcon(id);
    await nextFrame();
  });
  for (const id of itemModelIds()) {
    await compile(itemObject(id, 1));
    itemIcon(id);
    await nextFrame();
  }
  await Promise.all(food);
}

/** Builds the shaders `obj` needs without holding anything up. */
async function compile(obj: THREE.Object3D): Promise<void> {
  const holder = new THREE.Group();
  holder.add(obj);
  scene.add(holder);
  const done = gl!.compileAsync(scene, cam).catch(() => {});
  scene.remove(holder); // compile() has read it already; only the driver is still at work
  await done;
}

/**
 * Picture of a carried item (resources, flasks, filters, food) from its model, as a data URL; null for items without
 * one (gear), which keep their drawn icons, and for food whose model has not loaded yet.
 */
export function itemIcon(id: string): string | null {
  const key = `item:${id}`;
  const hit = cache.get(key);
  if (hit) return hit;
  if (FOOD_GLB[id]) {
    void loadFoodIcon(id);
    return null;
  }
  if (!hasItemModel(id)) return null;
  const url = snap(itemObject(id, 1));
  cache.set(key, url);
  return url;
}
