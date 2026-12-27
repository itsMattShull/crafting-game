import * as THREE from 'three';
import { ITEM_VARIANTS, itemParts, itemObject } from './itemmodels';
import { resourceNodes, type ResourceNode } from '../sim/resources';
import { CHUNK_SIZE } from '../sim/terrain';
import type { Drop } from '../sim/world';

/**
 * Loose resources and dropped items on the ground, drawn as instanced item models (a few draw calls per item
 * kind), plus the Reclaimer's pull effect. Rebuilt only when the nearby set changes.
 */
const SHOW = 110;
const RAY_SEG = 24;

export type GroundTarget =
  | { kind: 'node'; node: ResourceNode; x: number; y: number; z: number; item: string }
  | { kind: 'drop'; drop: Drop; x: number; y: number; z: number; item: string };

interface Placed {
  t: GroundTarget;
  /** world matrix of the model */
  m: THREE.Matrix4;
  r: number;
}

export class GroundItems {
  readonly group = new THREE.Group();
  private meshes: THREE.InstancedMesh[] = [];
  private placed: Placed[] = [];
  private key = '';
  private fx: { obj: THREE.Object3D; from: THREE.Vector3; t: number }[] = [];
  private glow: THREE.Sprite;
  private beamPts: THREE.Points;
  private beamT = 0;
  /** the beam itself: a camera-facing ribbon from the tool's muzzle to the target, rebuilt every frame */
  private ray: THREE.Mesh;
  private rayMat: THREE.ShaderMaterial;
  private rayFade = 0;
  /** ground height including building pads */
  height: (x: number, z: number) => number = () => 0;
  /** where a dropped item rests (a building's floor, else the ground) */
  dropHeight: (d: Drop) => number = (d) => this.height(d.x, d.z);

  constructor(private seed: number) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(160,240,255,1)');
    grd.addColorStop(0.35, 'rgba(90,200,240,0.45)');
    grd.addColorStop(1, 'rgba(60,160,220,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    this.glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: new THREE.CanvasTexture(c),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    );
    this.glow.visible = false;
    this.glow.renderOrder = 4;
    this.group.add(this.glow);
    const n = 40;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.beamPts = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color: 0x8fe8ff,
        size: 0.05,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.beamPts.frustumCulled = false;
    this.beamPts.visible = false;
    this.group.add(this.beamPts);
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array((RAY_SEG + 1) * 2 * 3), 3));
    const uv = new Float32Array((RAY_SEG + 1) * 2 * 2);
    const idx: number[] = [];
    for (let i = 0; i <= RAY_SEG; i++) {
      uv.set([i / RAY_SEG, 0, i / RAY_SEG, 1], i * 4);
      if (i < RAY_SEG) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    rg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    rg.setIndex(idx);
    this.rayMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uLen: { value: 1 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      // u: 0 at the muzzle, 1 at the target. A bright thin core in a soft sheath, with pulses running back to the tool.
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform float uAlpha; uniform float uLen;
        varying vec2 vUv;
        void main() {
          float x = abs(vUv.y - 0.5) * 2.0;
          float core = exp(-x * x * 40.0);
          float sheath = exp(-x * x * 5.0) * 0.35;
          float p = fract(vUv.x * uLen * 1.6 + uTime * 2.2);
          float pulse = smoothstep(0.0, 0.25, p) * (1.0 - smoothstep(0.25, 0.55, p));
          float ends = smoothstep(0.0, 0.04, vUv.x) * (1.0 - smoothstep(0.9, 1.0, vUv.x) * 0.5);
          float a = (core + sheath * (0.6 + 0.8 * pulse)) * ends * uAlpha;
          vec3 c = mix(vec3(0.35, 0.85, 1.0), vec3(0.85, 1.0, 1.0), core);
          gl_FragColor = vec4(c * a, a);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.ray = new THREE.Mesh(rg, this.rayMat);
    this.ray.frustumCulled = false;
    this.ray.visible = false;
    this.ray.renderOrder = 5;
    this.group.add(this.ray);
  }

  /** Rebuild when the player crosses into new ground or the gathered/drop lists change. */
  update(px: number, pz: number, gathered: readonly string[], drops: readonly Drop[], structuresKey: string) {
    const cx = Math.floor(px / 32);
    const cz = Math.floor(pz / 32);
    const key = `${cx},${cz}|${gathered.length}|${drops.map((d) => d.id).join(',')}|${structuresKey}`;
    if (key === this.key) return;
    this.key = key;
    const got = new Set(gathered);
    const list: Placed[] = [];
    const c0x = Math.floor((px - SHOW) / CHUNK_SIZE);
    const c1x = Math.floor((px + SHOW) / CHUNK_SIZE);
    const c0z = Math.floor((pz - SHOW) / CHUNK_SIZE);
    const c1z = Math.floor((pz + SHOW) / CHUNK_SIZE);
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const place = (t: GroundTarget, rot: number, v: number) => {
      const s = 0.9 + v * 0.35;
      e.set(0, rot, 0);
      q.setFromEuler(e);
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(t.x, t.y - 0.02, t.z),
        q,
        new THREE.Vector3(s, s, s),
      );
      list.push({ t, m, r: 0.32 * s });
    };
    for (let x = c0x; x <= c1x; x++)
      for (let z = c0z; z <= c1z; z++)
        for (const n of resourceNodes(x, z, this.seed)) {
          if (got.has(n.key) || Math.hypot(n.x - px, n.z - pz) > SHOW) continue;
          place(
            { kind: 'node', node: n, x: n.x, y: n.y ?? this.height(n.x, n.z), z: n.z, item: n.item },
            n.rot,
            n.v,
          );
        }
    for (const d of drops) {
      if (Math.hypot(d.x - px, d.z - pz) > SHOW) continue;
      place({ kind: 'drop', drop: d, x: d.x, y: this.dropHeight(d), z: d.z, item: d.item }, d.id * 1.7, 0.3);
    }
    this.placed = list;
    this.rebuild();
  }

  private rebuild() {
    for (const m of this.meshes) {
      this.group.remove(m);
      m.dispose();
    }
    this.meshes = [];
    const by = new Map<string, Placed[]>();
    for (const p of this.placed) {
      const v = p.t.kind === 'node' ? Math.floor(p.t.node.v * ITEM_VARIANTS) % ITEM_VARIANTS : 1;
      const k = `${p.t.item}:${v}`;
      (by.get(k) ?? by.set(k, []).get(k)!).push(p);
    }
    for (const [k, list] of by) {
      const [item, v] = k.split(':');
      for (const part of itemParts(item, Number(v))) {
        const mesh = new THREE.InstancedMesh(part.geometry, part.material, list.length);
        list.forEach((p, i) => mesh.setMatrixAt(i, p.m));
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        this.meshes.push(mesh);
        this.group.add(mesh);
      }
    }
  }

  /** The ground item the ray points at, within `reach` metres. */
  aim(origin: THREE.Vector3, dir: THREE.Vector3, reach: number): GroundTarget | null {
    let best: GroundTarget | null = null;
    let bestD = reach;
    const to = new THREE.Vector3();
    for (const p of this.placed) {
      to.set(p.t.x - origin.x, p.t.y + 0.12 - origin.y, p.t.z - origin.z);
      const along = to.dot(dir);
      if (along < 0.3 || along > bestD) continue;
      const off = to.addScaledVector(dir, -along).length();
      if (off < p.r + 0.12 + along * 0.015) {
        best = p.t;
        bestD = along;
      }
    }
    return best;
  }

  /**
   * Reclaimer beam. `on`: the trigger is held. `t`: the resource being pulled (null while searching, then the beam
   * runs to `aim` and nothing glows). `hand`: the tool's muzzle in the world (on screen exactly where the
   * first-person tool's muzzle is), `eye`: the camera, so the ribbon always faces the player. One ray, from the
   * muzzle to what is being pulled, so the beam, the pulses and the motes can never drift apart.
   */
  beam(
    on: boolean,
    t: GroundTarget | null,
    hand: THREE.Vector3,
    aim: THREE.Vector3,
    eye: THREE.Vector3,
    dt: number,
  ) {
    this.glow.visible = on && !!t;
    this.beamPts.visible = on && !!t;
    this.rayFade = on ? Math.min(1, this.rayFade + dt / 0.08) : Math.max(0, this.rayFade - dt / 0.12);
    this.ray.visible = this.rayFade > 0;
    if (!this.ray.visible) return;
    this.beamT += dt;
    const end = this.rayEnd;
    if (t) end.set(t.x, t.y + 0.15, t.z);
    else if (on) end.copy(aim);
    this.layRay(hand, end, eye, t ? 1 : 0.45);
    if (!t || !on) return;
    const k = 0.55 + Math.sin(this.beamT * 14) * 0.12;
    this.glow.position.copy(end);
    this.glow.scale.setScalar(k);
    const pos = this.beamPts.geometry.attributes.position as THREE.BufferAttribute;
    const side = this.raySide;
    for (let i = 0; i < pos.count; i++) {
      const f = (i / pos.count + this.beamT * 1.6) % 1;
      // a little swirl around the ray that tightens as the motes reach the tool
      const w = Math.sin(i * 12.9 + this.beamT * 9) * 0.05 * (1 - f);
      const u = Math.cos(i * 7.1 + this.beamT * 5) * 0.04 * (1 - f);
      pos.setXYZ(
        i,
        end.x + (hand.x - end.x) * f + side.x * w,
        end.y + (hand.y - end.y) * f + side.y * w + u,
        end.z + (hand.z - end.z) * f + side.z * w,
      );
    }
    pos.needsUpdate = true;
  }

  private rayEnd = new THREE.Vector3();
  private raySide = new THREE.Vector3();
  private layRay(a: THREE.Vector3, b: THREE.Vector3, eye: THREE.Vector3, strength: number) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 1e-4) return;
    dir.multiplyScalar(1 / len);
    const pos = this.ray.geometry.attributes.position as THREE.BufferAttribute;
    const p = new THREE.Vector3();
    const toEye = new THREE.Vector3();
    for (let i = 0; i <= RAY_SEG; i++) {
      const f = i / RAY_SEG;
      p.lerpVectors(a, b, f);
      // width faces the camera at every point along the ray (a long ray crosses the view at changing angles)
      toEye.subVectors(eye, p);
      const side = this.raySide.crossVectors(dir, toEye).normalize();
      // thin at the muzzle, a little wider at the target
      const w = 0.011 + 0.04 * f;
      pos.setXYZ(i * 2, p.x - side.x * w, p.y - side.y * w, p.z - side.z * w);
      pos.setXYZ(i * 2 + 1, p.x + side.x * w, p.y + side.y * w, p.z + side.z * w);
    }
    pos.needsUpdate = true;
    this.raySide.crossVectors(dir, toEye.subVectors(eye, a)).normalize();
    this.rayMat.uniforms.uTime.value = this.beamT;
    this.rayMat.uniforms.uLen.value = len;
    this.rayMat.uniforms.uAlpha.value = this.rayFade * strength;
  }

  /** The reclaimed item shrinks and flies into the tool. */
  collect(t: GroundTarget) {
    const obj = itemObject(t.item, 1);
    obj.position.set(t.x, t.y, t.z);
    this.group.add(obj);
    this.fx.push({ obj, from: obj.position.clone(), t: 0 });
  }

  animate(dt: number, hand: THREE.Vector3) {
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.t += dt / 0.35;
      const k = Math.min(1, f.t);
      f.obj.position.lerpVectors(f.from, hand, k * k);
      f.obj.scale.setScalar(Math.max(0.01, 1 - k * 0.9));
      if (f.t >= 1) {
        this.group.remove(f.obj);
        this.fx.splice(i, 1);
      }
    }
  }
}
