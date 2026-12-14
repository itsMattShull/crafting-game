import * as THREE from 'three';
import { MACHINE_DATA } from '../sim/machines';
import type { MachineInstance } from './machines';

/**
 * Mist and spray from the nozzle points exported with the Grass Spreader and Flower Bloomer (they ride on the
 * spinning head node, so the spray sweeps round with it). One shared Points pool for the whole world: particles
 * are CPU-simulated, drawn in a single call, and only emitted for working machines near the camera.
 */
const MAX = 2400;
const GRAVITY = -3.2;

const material = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: { uScale: { value: 400 }, uTint: { value: new THREE.Color(0.82, 0.93, 1) } },
  vertexShader: /* glsl */ `
    attribute float aSize;
    attribute float aAlpha;
    varying float vAlpha;
    uniform float uScale;
    void main() {
      vAlpha = aAlpha;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = aSize * uScale / max(0.5, -mv.z);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    varying float vAlpha;
    uniform vec3 uTint;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float a = smoothstep(1.0, 0.1, d) * vAlpha;
      if (a < 0.01) discard;
      gl_FragColor = vec4(uTint, a);
    }`,
});

export class Mist {
  readonly points: THREE.Points;
  private pos = new Float32Array(MAX * 3);
  private size = new Float32Array(MAX);
  private alpha = new Float32Array(MAX);
  private vel = new Float32Array(MAX * 3);
  private age = new Float32Array(MAX);
  private life = new Float32Array(MAX).fill(0);
  private cursor = 0;
  private acc = new Map<string, number>();
  /** 0..1 multiplier on the emission rate (quality setting) */
  density = 1;
  private v = new THREE.Vector3();
  private d = new THREE.Vector3();
  private q = new THREE.Quaternion();

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(g, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
  }

  private spawn(p: THREE.Vector3, dir: THREE.Vector3, speed: number) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX;
    const r = () => Math.random() - 0.5;
    this.pos.set([p.x, p.y, p.z], i * 3);
    this.vel.set([dir.x * speed + r() * 0.5, dir.y * speed + r() * 0.5, dir.z * speed + r() * 0.5], i * 3);
    this.age[i] = 0;
    this.life[i] = 0.9 + Math.random() * 0.8;
    this.size[i] = 0.05 + Math.random() * 0.05;
  }

  /** Emit from every nozzle of the working machines in `near`, then advance all particles. */
  update(dt: number, camera: THREE.Camera, near: Iterable<MachineInstance>, viewportHeight: number) {
    material.uniforms.uScale.value =
      (viewportHeight * 0.5) / Math.tan((((camera as THREE.PerspectiveCamera).fov ?? 60) * Math.PI) / 360);
    for (const inst of near) {
      const e = MACHINE_DATA[inst.type].emitters;
      if (!e.length || !inst.working) continue;
      const rate = 22 * this.density; // particles per second per nozzle
      for (let k = 0; k < inst.emitters.length; k++) {
        const em = inst.emitters[k];
        const key = `${inst.id}:${k}`;
        let a = (this.acc.get(key) ?? Math.random()) + rate * dt;
        em.obj.updateWorldMatrix(true, false);
        this.v.setFromMatrixPosition(em.obj.matrixWorld);
        em.obj.getWorldQuaternion(this.q);
        this.d.copy(em.dir).applyQuaternion(this.q);
        while (a >= 1) {
          a -= 1;
          this.spawn(this.v, this.d, 1.6 + Math.random() * 0.8);
        }
        this.acc.set(key, a);
      }
    }
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      this.age[i] += dt;
      const t = this.age[i] / this.life[i];
      if (t >= 1) {
        this.life[i] = 0;
        this.alpha[i] = 0;
        continue;
      }
      const j = i * 3;
      this.vel[j + 1] += GRAVITY * dt;
      this.vel[j] *= 1 - 0.9 * dt;
      this.vel[j + 2] *= 1 - 0.9 * dt;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      this.alpha[i] = 0.42 * Math.sin(Math.PI * Math.min(1, t * 1.4)) * (1 - t * 0.5);
      this.size[i] += dt * 0.12; // the cloud puffs out as it falls
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.aSize.needsUpdate = true;
    g.attributes.aAlpha.needsUpdate = true;
    // drop accumulators of machines that are gone
    if (this.acc.size > 4000) this.acc.clear();
  }
}
