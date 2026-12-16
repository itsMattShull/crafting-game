import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/**
 * The Warden's right arm, drawn in its own pass on top of the world (art/docs/fp_viewmodel_standard.md): camera
 * space, vertical FOV 60, near 0.1. Tools attach to the hand's grip socket (`ar_grip_R`) through their own
 * `grip` node. The arm has idle, hold and dig clips; the world's lighting is mimicked with two lights.
 */
export type HeldTool = 'hand' | 'shovel';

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
  private tool: HeldTool = 'hand';
  private digUntil = 0;
  private bob = 0;
  ready = false;
  visible = true;

  constructor() {
    this.scene.add(this.hemi, this.sun, this.pivot);
    this.sun.position.set(-1.5, 2.5, 1);
  }

  async load() {
    const [arm, shovel] = await Promise.all([
      loader.loadAsync(`${base}gear_fp_arm.glb`),
      loader.loadAsync(`${base}gear_shovel.glb`),
    ]);
    arm.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.frustumCulled = false;
    });
    this.pivot.add(arm.scene);
    this.mixer = new THREE.AnimationMixer(arm.scene);
    for (const c of arm.animations) this.actions.set(c.name, this.mixer.clipAction(c));
    // shovel: put its `grip` node on the hand's grip socket
    const socket = arm.scene.getObjectByName('ar_grip_R');
    shovel.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.frustumCulled = false;
    });
    const grip = shovel.scene.getObjectByName('grip');
    if (socket && grip) {
      shovel.scene.updateMatrixWorld(true);
      const inv = grip.matrixWorld.clone().invert();
      shovel.scene.matrixAutoUpdate = false;
      shovel.scene.matrix.copy(inv);
      socket.add(shovel.scene);
      shovel.scene.visible = false;
    }
    this.shovel = shovel.scene;
    this.play('arm_rest');
    this.ready = true;
  }

  private play(name: string, fade = 0.25, loop = true) {
    const a = this.actions.get(name);
    if (!a || a === this.current) return;
    a.reset();
    a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    a.clampWhenFinished = !loop;
    a.fadeIn(fade).play();
    this.current?.fadeOut(fade);
    this.current = a;
  }

  get held(): HeldTool {
    return this.tool;
  }

  equip(tool: HeldTool) {
    if (tool === this.tool) return;
    this.tool = tool;
    if (this.shovel) this.shovel.visible = tool === 'shovel';
    this.play(tool === 'shovel' ? 'arm_hold_shovel' : 'arm_rest');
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
  ) {
    if (!this.ready) return;
    if (this.digUntil && now > this.digUntil) {
      this.digUntil = 0;
      this.play(this.tool === 'shovel' ? 'arm_hold_shovel' : 'arm_rest');
    }
    this.mixer!.update(dt);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.bob += dt * speed * 1.7;
    this.pivot.position.set(
      Math.sin(this.bob) * 0.004 * Math.min(1, speed),
      Math.abs(Math.sin(this.bob)) * -0.006 * Math.min(1, speed),
      0,
    );
    const day = 1 - env.night;
    this.hemi.intensity = 0.5 + day * 1.1;
    this.sun.intensity = 0.3 + day * 2;
    this.sun.color.copy(env.sunColor);
  }
}
