import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/**
 * The Warden's right arm, drawn in its own pass on top of the world (art/docs/fp_viewmodel_standard.md): camera
 * space, vertical FOV 60, near 0.1. Tools attach to the hand's grip socket (`ar_grip_R`) through their own
 * `grip` node. The arm has idle, hold and dig clips; the world's lighting is mimicked with two lights.
 */
export type HeldTool = 'hand' | 'shovel' | 'reclaimer' | 'grapple';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const base = `${import.meta.env.BASE_URL}models/gear/`;

export class Viewmodel {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.05, 4);
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private pivot = new THREE.Group();
  private hemi = new THREE.HemisphereLight(0xdfe6ff, 0x4a3a2c, 1.4);
  private sun = new THREE.DirectionalLight(0xfff0d8, 2.2);
  private shovel: THREE.Object3D | null = null;
  private reclaimer: THREE.Object3D | null = null;
  private grapple: THREE.Object3D | null = null;
  private grappleMixer: THREE.AnimationMixer | null = null;
  private grappleActions = new Map<string, THREE.AnimationAction>();
  private toolMixer: THREE.AnimationMixer | null = null;
  private toolActions = new Map<string, THREE.AnimationAction>();
  private beaming = false;
  private tool: HeldTool = 'hand';
  private digUntil = 0;
  private bob = 0;
  private speed = 0;
  private breath = 0;
  ready = false;
  visible = true;

  constructor() {
    this.scene.add(this.hemi, this.sun, this.pivot);
    this.sun.position.set(-1.5, 2.5, 1);
  }

  async load() {
    const [arm, shovel, reclaimer] = await Promise.all([
      loader.loadAsync(`${base}gear_fp_arm.glb`),
      loader.loadAsync(`${base}gear_shovel.glb`),
      loader.loadAsync(`${base}gear_fp_reclaimer.glb`).catch(() => null),
    ]);
    // the Grapple is only for the Frost Spine: it loads behind the rest
    void loader
      .loadAsync(`${base}gear_fp_grapple.glb`)
      .then((g) => {
        this.grapple = attach(g.scene) ?? null;
        // a bulky winch: a touch smaller about the grip, so it does not crowd the view
        this.grapple?.matrix.premultiply(new THREE.Matrix4().makeScale(0.86, 0.86, 0.86));
        if (this.grapple) this.grapple.visible = this.tool === 'grapple';
        this.grappleMixer = new THREE.AnimationMixer(g.scene);
        for (const c of g.animations) this.grappleActions.set(c.name, this.grappleMixer.clipAction(c));
      })
      .catch((e) => console.warn('grapple model failed', e));
    arm.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.frustumCulled = false;
    });
    this.pivot.add(arm.scene);
    this.mixer = new THREE.AnimationMixer(arm.scene);
    for (const c of arm.animations) this.actions.set(c.name, this.mixer.clipAction(c));
    // tools: put each tool's `grip` node on the hand's grip socket (fp_viewmodel_standard.md section 4)
    const socket = arm.scene.getObjectByName('ar_grip_R');
    function attach(root: THREE.Object3D) {
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.frustumCulled = false;
      });
      const grip = root.getObjectByName('grip');
      if (!socket || !grip) return;
      root.updateMatrixWorld(true);
      const holder = new THREE.Group();
      holder.matrixAutoUpdate = false;
      holder.matrix.copy(grip.matrixWorld.clone().invert());
      holder.add(root);
      socket.add(holder);
      holder.visible = false;
      return holder;
    }
    this.shovel = attach(shovel.scene) ?? null;
    if (reclaimer) {
      this.reclaimer = attach(reclaimer.scene) ?? null;
      this.toolMixer = new THREE.AnimationMixer(reclaimer.scene);
      for (const c of reclaimer.animations) this.toolActions.set(c.name, this.toolMixer.clipAction(c));
      reclaimer.scene.traverse((o) => {
        if (/^(beam|pulse\d)$/.test(o.name)) o.visible = false;
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (o.name === 'emitter' && m?.isMeshStandardMaterial) {
          // its own copy, so brightening it does not light up other glowing parts that share the material
          const c = m.clone();
          c.userData.baseEmissive = c.emissiveIntensity;
          (o as THREE.Mesh).material = c;
          this.emitterMats.push(c);
        }
      });
      this.setBeam(false);
      // flashlight: a soft glow on the nose while it is on (the light itself is a spot light in the world pass)
      const aim = reclaimer.scene.getObjectByName('aim');
      if (aim) {
        this.torchGlow.visible = false;
        this.torchGlow.renderOrder = 2;
        aim.add(this.torchGlow);
        aim.updateWorldMatrix(true, false);
        const s = new THREE.Vector3();
        aim.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), s);
        this.torchGlow.scale.setScalar(0.07 / (s.x || 1));
      }
    }
    this.play('arm_rest');
    this.ready = true;
  }

  /**
   * Reclaimer working or not: spins the focus ring and brightens the emitter. The beam itself is drawn in the world
   * pass from the muzzle to the target (render/resources.ts), so it always lines up with what is being pulled; any
   * beam baked into an older tool glb stays hidden.
   */
  setBeam(on: boolean) {
    if (!this.toolMixer) return;
    if (on === this.beaming) return;
    this.beaming = on;
    for (const n of ['reclaimer_ring_spin']) {
      const a = this.toolActions.get(n);
      if (!a) continue;
      if (on) {
        a.reset();
        a.setLoop(THREE.LoopRepeat, Infinity);
        a.play();
      } else a.stop();
    }
    this.glow();
    this.toolMixer.update(0);
  }

  /** The flashlight is on (F): the emitter glows, without the ring spinning. The light itself is in the world. */
  setTorch(on: boolean) {
    if (on === this.torch) return;
    this.torch = on;
    this.glow();
  }
  private torch = false;
  private torchGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture(),
      color: 0xfff0d6,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0.9,
    }),
  );

  private glow() {
    const k = this.beaming ? 2.6 : this.torch ? 2.2 : 1;
    for (const m of this.emitterMats) m.emissiveIntensity = m.userData.baseEmissive * k;
    this.torchGlow.visible = this.torch;
  }
  private emitterMats: THREE.MeshStandardMaterial[] = [];

  /** World-ish point of the tool muzzle in viewmodel camera space (for effects drawn in the world pass). */
  get muzzleNdc(): THREE.Vector3 {
    const out = new THREE.Vector3(0.55, -0.45, 0.5);
    const held = this.tool === 'grapple' ? this.grapple : this.reclaimer;
    const aim = held?.getObjectByName('aim');
    if (aim && held?.visible) {
      aim.getWorldPosition(out);
      out.project(this.camera);
    }
    return out;
  }

  private play(name: string, fade = 0.25, loop = true) {
    const a = this.actions.get(name);
    if (!a || a === this.current) return;
    a.reset();
    a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    a.clampWhenFinished = !loop;
    // The idle holds bake a breathing loop at 30 fps with stepped channels, which reads as jerky: hold their
    // first frame still and breathe procedurally in update() instead (smooth and subtle).
    const idle = /^arm_(rest|hold_)/.test(name);
    a.timeScale = idle ? 0 : 1;
    a.time = 0;
    a.fadeIn(fade).play();
    this.current?.fadeOut(fade);
    this.current = a;
  }

  /** Fire the Grapple: the trigger pulls and the hook leaves the muzzle until `stowGrapple`. */
  fireGrapple() {
    const t = this.grappleActions.get('grapple_trigger');
    t?.reset().setLoop(THREE.LoopOnce, 1).play();
    this.showHook(false);
  }

  /** The line is wound back in: the hook sits in the muzzle again. */
  stowGrapple() {
    this.showHook(true);
  }

  private showHook(on: boolean) {
    for (const n of ['hook', 'line']) {
      const o = this.grapple?.getObjectByName(n);
      if (o) o.visible = on;
    }
  }

  get held(): HeldTool {
    return this.tool;
  }

  equip(tool: HeldTool) {
    if (tool === this.tool) return;
    this.tool = tool;
    if (this.shovel) this.shovel.visible = tool === 'shovel';
    if (this.reclaimer) this.reclaimer.visible = tool === 'reclaimer';
    if (this.grapple) this.grapple.visible = tool === 'grapple';
    if (tool !== 'reclaimer') this.setBeam(false);
    this.play(this.holdClip());
  }

  private holdClip() {
    return this.tool === 'shovel'
      ? 'arm_hold_shovel'
      : this.tool === 'reclaimer'
        ? 'arm_hold_reclaimer'
        : this.tool === 'grapple'
          ? 'arm_hold_grapple'
          : 'arm_rest';
  }

  /** Swing the shovel for `seconds` (digging a mound). */
  dig(seconds: number, now: number) {
    if (this.tool !== 'shovel') return;
    this.digUntil = now + seconds;
    this.play('arm_dig_shovel');
  }

  update(
    dt: number,
    now: number,
    speed: number,
    env: { sunColor: THREE.Color; sunDir: THREE.Vector3; night: number },
    aspect: number,
    moving = true,
  ) {
    if (!this.ready) return;
    if (this.digUntil && now > this.digUntil) {
      this.digUntil = 0;
      this.play(this.holdClip());
    }
    this.mixer!.update(dt);
    this.toolMixer?.update(dt);
    this.grappleMixer?.update(dt);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    // walk bob only while the player is walking, from a smoothed speed: the raw per-step speed jitters when the
    // character controller settles or slides on uneven ground, which shook the arm while standing
    const target = moving ? Math.min(speed, 8) : 0;
    this.speed += (target - this.speed) * Math.min(1, dt * 6);
    if (this.speed < 0.05) this.speed = 0;
    this.bob = (this.bob + dt * this.speed * 1.7) % (Math.PI * 2);
    const k = Math.min(1, this.speed);
    // breathing: one slow, smooth rise and fall (~4.5 s), a millimetre or two, fading out while walking
    this.breath = (this.breath + dt * ((Math.PI * 2) / 4.6)) % (Math.PI * 2);
    const b = Math.sin(this.breath) * (1 - 0.7 * k);
    this.pivot.position.set(
      Math.sin(this.bob) * 0.004 * k,
      Math.abs(Math.sin(this.bob)) * -0.006 * k + b * 0.0016,
      b * 0.0006,
    );
    this.pivot.rotation.x = b * 0.0035;
    const day = 1 - env.night;
    this.hemi.intensity = 0.5 + day * 1.1;
    this.sun.intensity = 0.3 + day * 2;
    this.sun.color.copy(env.sunColor);
  }
}

/** A small radial gradient for the flashlight's glow on the Reclaimer's nose. */
function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.18, 'rgba(255,244,220,0.85)');
  r.addColorStop(0.5, 'rgba(255,226,180,0.22)');
  r.addColorStop(1, 'rgba(255,220,170,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
