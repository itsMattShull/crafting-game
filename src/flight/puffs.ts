/** The ring of dust (or snow) the Ark's fans throw off a deck as it lifts or sets down, and the spray off a wet one. */
import * as THREE from 'three';

const COUNT = 420;

export interface PuffStyle {
  /** metres a second squared: 0 for dust that hangs, more for water that falls back */
  gravity: number;
  /** upward speed thrown with each puff, up to this much more than the least */
  lift: number;
  /** metres across at birth, and how much it grows */
  size: number;
  grow: number;
  alpha: number;
  /** multiplies how long each lasts */
  life: number;
}
const DUST: PuffStyle = { gravity: 0, lift: 1.5, size: 0.7, grow: 3.2, alpha: 0.42, life: 1 };

export class Puffs {
  readonly points: THREE.Points;
  private vel = new Float32Array(COUNT * 3);
  private age = new Float32Array(COUNT).fill(99);
  private life = new Float32Array(COUNT).fill(1);
  private next = 0;
  private uniforms = { uColor: { value: new THREE.Color() }, uScale: { value: 800 } };
  private carry = 0;

  constructor(private style: PuffStyle = DUST) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(COUNT), 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(COUNT), 1));
    this.points = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
          attribute float aSize; attribute float aAlpha; uniform float uScale; varying float vA;
          void main(){
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = min(512.0, aSize * uScale / max(1.0, -mv.z));
            vA = aAlpha * smoothstep(0.6, 3.0, -mv.z);
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; varying float vA;
          void main(){
            vec2 p = gl_PointCoord - 0.5;
            float d = length(p) * 2.0;
            float a = (1.0 - smoothstep(0.2, 1.0, d)) * vA;
            if (a < 0.004) discard;
            gl_FragColor = vec4(uColor * (1.08 - (p.y + 0.5) * 0.35), a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    this.points.visible = false;
  }

  setColor(hex: number) {
    this.uniforms.uColor.value.set(hex);
  }

  /** Throw `n` puffs outward from a ring of radius `r` round (x, y, z). */
  burst(x: number, y: number, z: number, r: number, n: number, speed: number) {
    const pos = this.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < n; i++) {
      const k = this.next;
      this.next = (this.next + 1) % COUNT;
      const a = Math.random() * Math.PI * 2;
      const rr = r * (0.5 + Math.random() * 0.6);
      pos.setXYZ(k, x + Math.cos(a) * rr, y + Math.random() * 0.5, z + Math.sin(a) * rr);
      const s = speed * (0.4 + Math.random() * 0.8);
      this.vel.set([Math.cos(a) * s, 0.3 + Math.random() * this.style.lift, Math.sin(a) * s], k * 3);
      this.age[k] = 0;
      this.life[k] = (1.6 + Math.random() * 1.8) * this.style.life;
    }
    this.points.visible = true;
  }

  /** A steady stream: `rate` puffs a second. */
  stream(dt: number, rate: number, x: number, y: number, z: number, r: number, speed: number) {
    this.carry += dt * rate;
    const n = Math.floor(this.carry);
    this.carry -= n;
    if (n) this.burst(x, y, z, r, n, speed);
  }

  update(dt: number, viewHeight: number, fov: number) {
    if (!this.points.visible) return;
    this.uniforms.uScale.value = viewHeight / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2));
    const g = this.points.geometry;
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const size = g.getAttribute('aSize') as THREE.BufferAttribute;
    const alpha = g.getAttribute('aAlpha') as THREE.BufferAttribute;
    let live = 0;
    for (let i = 0; i < COUNT; i++) {
      this.age[i] += dt;
      const f = this.age[i] / this.life[i];
      if (f >= 1) {
        alpha.setX(i, 0);
        continue;
      }
      live++;
      const j = i * 3;
      const drag = Math.exp(-dt * 1.3);
      this.vel[j] *= drag;
      this.vel[j + 2] *= drag;
      this.vel[j + 1] -= this.style.gravity * dt;
      pos.setXYZ(
        i,
        pos.getX(i) + this.vel[j] * dt,
        pos.getY(i) + this.vel[j + 1] * dt,
        pos.getZ(i) + this.vel[j + 2] * dt,
      );
      size.setX(i, this.style.size + Math.sqrt(f) * this.style.grow);
      alpha.setX(i, this.style.alpha * Math.min(1, f * 8) * (1 - f) * (1 - f));
    }
    pos.needsUpdate = size.needsUpdate = alpha.needsUpdate = true;
    if (!live) this.points.visible = false;
  }
}
