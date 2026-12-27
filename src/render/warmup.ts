import * as THREE from 'three';

/**
 * Gets the GPU ready while something else covers the screen (the loading cover or the crossing): every shader is
 * compiled (main and shadow passes), every texture uploaded and every object drawn once into a tiny off-screen target,
 * a little each frame. Without this the first real frame did all of it at once and froze for seconds, and shadow
 * shaders were compiled the first time each kind of object cast a shadow.
 */

export interface WarmView {
  scene: THREE.Scene;
  camera: THREE.Camera;
  /** drawn straight to the screen in play (else into a buffer): tone mapping is part of the shader */
  toScreen: boolean;
}

export interface WarmOptions {
  renderer: THREE.WebGLRenderer;
  views: WarmView[];
  /** materials of the full-screen post passes */
  passes: { material: THREE.Material; toScreen: boolean }[];
  /** stand-ins for things not in the world yet (machines, ghosts, animals); put in views[0] for the warm-up only */
  proxies: THREE.Object3D[];
  /** ms of work to aim for between two animation frames */
  budget: number;
}

type Drawable = THREE.Object3D & {
  material?: THREE.Material | THREE.Material[];
  geometry?: THREE.BufferGeometry;
  isInstancedMesh?: boolean;
  isSkinnedMesh?: boolean;
  instanceColor?: unknown;
  count?: number;
  customDepthMaterial?: THREE.Material;
  customDistanceMaterial?: THREE.Material;
};

/** Drawn in place of a shape that has no vertices yet (the ground rings, until first shown). */
const placeholder = new THREE.BufferGeometry().setAttribute(
  'position',
  new THREE.Float32BufferAttribute(new Float32Array(9), 3),
);

/** A layer nothing else uses, to draw a handful of objects with the scene's own lights. */
const LAYER = 30;

/** Releasing a material drops its shader, so stand-ins and shadow copies are kept for good. */
const keep: unknown[] = [];

const nextFrame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));

/** Waits (frame by frame) until the GPU has finished what it was given, so work never piles up on it. */
async function gpuIdle(renderer: THREE.WebGLRenderer): Promise<void> {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  do await nextFrame();
  while (sync && !gl.isContextLost() && gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED);
  if (sync) gl.deleteSync(sync);
}

/** Runs `work` on each item, giving the screen a frame whenever the budget is used up. */
async function sliced<T>(renderer: THREE.WebGLRenderer, budget: number, items: T[], work: (item: T) => void) {
  let t0 = performance.now();
  for (const item of items) {
    work(item);
    if (performance.now() - t0 < budget) continue;
    await gpuIdle(renderer);
    t0 = performance.now();
  }
}

const chunks = <T>(list: T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
};

const materialsOf = (o: Drawable): THREE.Material[] =>
  !o.material ? [] : Array.isArray(o.material) ? o.material : [o.material];

function drawables(root: THREE.Object3D): Drawable[] {
  const out: Drawable[] = [];
  root.traverse((o: Drawable) => {
    if (!o.geometry || !materialsOf(o).some((m) => m.visible)) return;
    if (o.geometry.getAttribute('position')?.count === 0) return;
    out.push(o);
  });
  return out;
}

/** Starts compiling the materials of `objects`; `lights` supplies the scene's lights, fog and environment. */
function compile(
  renderer: THREE.WebGLRenderer,
  objects: THREE.Object3D[],
  camera: THREE.Camera,
  lights: THREE.Scene,
  target: THREE.WebGLRenderTarget | null,
): Promise<unknown> {
  // compile() walks its first argument for materials and the third for lights: a stand-in root hands it just these
  const batch = new THREE.Object3D();
  batch.traverse = (cb) => objects.forEach(cb);
  batch.traverseVisible = () => {};
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  const done = renderer.compileAsync(batch, camera, lights).catch(() => {});
  renderer.setRenderTarget(before);
  return done;
}

/** Makes `objects` drawable for one synchronous render, then puts everything back. */
function exposed(objects: Drawable[], layer: number | null, draw: () => void): void {
  const undo: (() => void)[] = [];
  for (const o of objects) {
    for (let p: THREE.Object3D | null = o; p; p = p.parent) {
      if (p.visible) continue;
      const q = p;
      q.visible = true;
      undo.push(() => (q.visible = false));
    }
    if (o.frustumCulled) {
      o.frustumCulled = false;
      undo.push(() => (o.frustumCulled = true));
    }
    if (o.isInstancedMesh && o.count === 0) {
      o.count = 1;
      undo.push(() => (o.count = 0));
    }
    // a draw of nothing is skipped, and its shader would then be finished on first sight
    const geometry = o.geometry!;
    if (!geometry.getAttribute('position')) {
      o.geometry = placeholder;
      undo.push(() => (o.geometry = geometry));
    } else if (geometry.drawRange.count === 0) {
      geometry.drawRange.count = Infinity;
      undo.push(() => (geometry.drawRange.count = 0));
    }
    if (layer !== null) {
      o.layers.enable(layer);
      undo.push(() => o.layers.disable(layer));
    }
  }
  try {
    draw();
  } finally {
    for (let i = undo.length - 1; i >= 0; i--) undo[i]();
  }
}

/**
 * The shadow pass draws with its own depth materials, one shader for each kind of caster, and compileAsync knows
 * nothing about them. A dry render (nothing is drawn) catches what the shadow pass would use; those are then compiled
 * in the background like any other.
 */
function shadowStandIns(
  renderer: THREE.WebGLRenderer,
  view: WarmView,
  objects: Drawable[],
  target: THREE.WebGLRenderTarget,
): THREE.Object3D[] {
  const found = new Map<string, THREE.Object3D>();
  const real = renderer.renderBufferDirect;
  const before = renderer.getRenderTarget();
  renderer.renderBufferDirect = (_camera, scene, geometry, material, object) => {
    if (scene !== null) return; // only the shadow pass passes no scene
    const o = object as Drawable;
    const m = material as THREE.MeshDepthMaterial;
    const custom = o.customDepthMaterial === material || o.customDistanceMaterial === material;
    const key = [
      custom ? m.uuid : m.type,
      m.side,
      !!m.map,
      !!m.alphaMap,
      m.alphaTest > 0,
      !!o.isInstancedMesh,
      !!o.instanceColor,
      !!o.isSkinnedMesh,
      Object.keys(geometry.attributes).sort().join('+'),
      Object.keys(geometry.morphAttributes).join('+'),
    ].join('|');
    if (found.has(key)) return;
    // the shared depth material is re-set for every draw, so each kind needs a copy of its state
    let copy: THREE.Material = m;
    if (!custom) {
      copy = m.clone();
      copy.side = m.side;
    }
    const standIn = Object.create(o) as Drawable;
    standIn.material = copy;
    found.set(key, standIn);
  };
  try {
    exposed(objects, null, () => {
      renderer.shadowMap.needsUpdate = true;
      renderer.setRenderTarget(target);
      renderer.render(view.scene, view.camera);
    });
  } finally {
    renderer.renderBufferDirect = real;
    renderer.setRenderTarget(before);
    renderer.shadowMap.needsUpdate = true;
  }
  return [...found.values()];
}

const TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'alphaMap',
  'bumpMap',
  'lightMap',
] as const;

/** Every texture the materials sample, including ones patched in through their own uniforms. */
function texturesOf(renderer: THREE.WebGLRenderer, materials: Iterable<THREE.Material>): THREE.Texture[] {
  const found = new Set<THREE.Texture>();
  const add = (v: unknown) => {
    const t = v as THREE.Texture | undefined;
    const data = t as unknown as { isRenderTargetTexture?: boolean; isDepthTexture?: boolean } | undefined;
    if (t?.isTexture && t.image && t.version > 0 && !data?.isRenderTargetTexture && !data?.isDepthTexture)
      found.add(t);
  };
  for (const m of materials) {
    for (const k of TEXTURE_SLOTS) add((m as unknown as Record<string, unknown>)[k]);
    const uniforms = (renderer.properties.get(m) as { uniforms?: Record<string, { value: unknown }> })
      .uniforms;
    for (const u of Object.values(uniforms ?? {})) {
      if (Array.isArray(u.value)) u.value.forEach(add);
      else add(u.value);
    }
  }
  return [...found];
}

export async function warmEverything({
  renderer,
  views,
  passes,
  proxies,
  budget,
}: WarmOptions): Promise<void> {
  // drawn into instead of the screen buffer: same pixel format, so the same shader variants, at next to no cost
  const tiny = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType });
  const stand = new THREE.Group();
  stand.name = 'warm-stand-ins';
  stand.visible = false; // only the warm-up's own draws show them
  stand.add(...proxies);
  // a lamp among the stand-ins would change the light count the shaders are compiled for
  const lamps: THREE.Object3D[] = [];
  stand.traverse((o) => (o as THREE.Light).isLight && lamps.push(o));
  for (const l of lamps) l.removeFromParent();
  views[0].scene.add(stand);
  keep.push(stand);
  try {
    const all = views.map((view) => drawables(view.scene));
    const targetOf = (v: WarmView) => (v.toScreen ? null : tiny);
    let pending: Promise<unknown>[] = [];

    // 1. main shaders, a few materials at a time (each hands its source to the driver's compile threads)
    for (const [i, view] of views.entries())
      await sliced(renderer, budget, chunks(all[i], 4), (batch) => {
        pending.push(compile(renderer, batch, view.camera, view.scene, targetOf(view)));
      });
    // 2. the post passes (their own empty scene: no lights)
    const post = new THREE.Scene();
    const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const triangle = new THREE.BufferGeometry();
    triangle.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
    triangle.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
    await sliced(renderer, budget, passes, (p) => {
      const mesh = new THREE.Mesh(triangle, p.material);
      pending.push(compile(renderer, [mesh], flat, post, p.toScreen ? null : tiny));
    });
    await Promise.all(pending);
    pending = [];
    // 3. shadow shaders
    for (const [i, view] of views.entries()) {
      await gpuIdle(renderer);
      const standIns = shadowStandIns(renderer, view, all[i], tiny);
      keep.push(...standIns);
      const lights = new THREE.Scene();
      lights.traverseVisible = (cb) => view.scene.traverseVisible(cb);
      await sliced(renderer, budget, chunks(standIns, 2), (batch) => {
        pending.push(compile(renderer, batch, view.camera, lights, tiny));
      });
    }
    await Promise.all(pending);

    // 4. textures
    const materials = new Set<THREE.Material>();
    for (const list of all) for (const o of list) for (const m of materialsOf(o)) materials.add(m);
    await sliced(renderer, budget, texturesOf(renderer, materials), (t) => renderer.initTexture(t));

    // 5. draw everything once: uploads the geometry and builds whatever the driver leaves until first use
    for (const [i, view] of views.entries()) {
      const lit: THREE.Object3D[] = [];
      view.scene.traverseVisible((o) => {
        if ((o as THREE.Light).isLight) lit.push(o);
      });
      for (const l of lit) l.layers.enable(LAYER);
      const camera = view.camera.clone();
      camera.layers.set(LAYER);
      await sliced(renderer, budget, chunks(all[i], 3), (batch) => {
        const before = renderer.getRenderTarget();
        exposed(batch, LAYER, () => {
          renderer.setRenderTarget(targetOf(view));
          if (view.toScreen) {
            renderer.setScissorTest(true);
            renderer.setScissor(0, 0, 1, 1);
          }
          renderer.shadowMap.needsUpdate = true;
          renderer.render(view.scene, camera);
          renderer.setScissorTest(false);
          renderer.setRenderTarget(before);
        });
      });
      for (const l of lit) l.layers.disable(LAYER);
    }
    await gpuIdle(renderer);
  } finally {
    views[0].scene.remove(stand);
    renderer.shadowMap.needsUpdate = true;
    tiny.dispose();
  }
}
