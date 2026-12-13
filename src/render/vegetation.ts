import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { scatterChunk, type Scatter } from '../sim/terrain';
import { hash2 } from '../sim/rng';
import type { TerraformUniform } from './terrain';

type Mode = 'grow' | 'wither' | 'static';

function colorize(g: THREE.BufferGeometry, hex: number, jitter = 0.08): THREE.BufferGeometry {
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    // vertical gradient: slightly lighter toward the top
    const y = g.attributes.position.getY(i);
    const k = 1 + jitter * Math.sin(y * 3 + i);
    arr[i * 3] = c.r * k;
    arr[i * 3 + 1] = c.g * k;
    arr[i * 3 + 2] = c.b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g.index ? g.toNonIndexed() : g;
}

function cone(r: number, h: number, y: number, hex: number, seg = 7) {
  const g = new THREE.ConeGeometry(r, h, seg, 1);
  g.translate(0, y + h / 2, 0);
  return colorize(g, hex);
}

function cyl(r0: number, r1: number, h: number, y: number, hex: number) {
  const g = new THREE.CylinderGeometry(r1, r0, h, 6, 1);
  g.translate(0, y + h / 2, 0);
  return colorize(g, hex);
}

function buildGeometries() {
  const living = mergeGeometries([
    cyl(0.28, 0.16, 3.2, 0, 0x4a3322),
    cone(2.0, 3.2, 1.6, 0x2f6a2a),
    cone(1.55, 2.8, 3.1, 0x3d8434),
    cone(1.0, 2.4, 4.5, 0x55a042),
  ])!;
  const dead = mergeGeometries([
    cyl(0.3, 0.12, 5.2, 0, 0x4a4540),
    (() => {
      const b = cyl(0.12, 0.04, 2.0, 0, 0x4a4540);
      b.rotateZ(0.9);
      b.translate(0, 2.6, 0);
      return b;
    })(),
    (() => {
      const b = cyl(0.1, 0.03, 1.6, 0, 0x4a4540);
      b.rotateZ(-1.0);
      b.rotateY(1.3);
      b.translate(0, 3.6, 0);
      return b;
    })(),
  ])!;
  // grass tuft: three crossed blades
  const blades: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const p = new THREE.PlaneGeometry(0.2, 1.1, 1, 2);
    p.translate(0, 0.55, 0);
    const pos = p.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const y = pos.getY(v);
      pos.setX(v, pos.getX(v) * (1 - (y / 1.1) * 0.95));
      pos.setZ(v, y * y * 0.25);
    }
    p.rotateY((i * Math.PI) / 3);
    const nn = p.attributes.normal;
    for (let v = 0; v < nn.count; v++) nn.setXYZ(v, 0, 1, 0); // soft, top-lit shading
    const cg = colorize(p, 0x7fb544, 0.2);
    const col = cg.attributes.color;
    for (let v = 0; v < col.count; v++) {
      const k = 0.45 + cg.attributes.position.getY(v) * 0.75; // dark roots, bright tips
      col.setXYZ(v, col.getX(v) * k, col.getY(v) * k, col.getZ(v) * k);
    }
    blades.push(cg);
  }
  const grass = mergeGeometries(blades)!;
  const rockG = new THREE.IcosahedronGeometry(1, 1);
  const rp = rockG.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const k =
      0.75 + hash2(Math.round(rp.getX(i) * 40), Math.round(rp.getZ(i) * 40 + rp.getY(i) * 17), 9) * 0.5;
    rp.setXYZ(i, rp.getX(i) * k * 1.2, rp.getY(i) * k * 0.7, rp.getZ(i) * k);
  }
  const rock = colorize(rockG, 0x6a6258, 0.12);
  rock.computeVertexNormals();
  return { living, dead, grass, rock };
}

let shared: ReturnType<typeof buildGeometries> | null = null;
const materials = new Map<string, THREE.MeshStandardMaterial>();

function material(
  kind: string,
  mode: Mode,
  terraform: TerraformUniform,
  opts: { double?: boolean; flat?: boolean; rough?: number },
) {
  const id = kind + mode;
  let m = materials.get(id);
  if (m) return m;
  m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: opts.rough ?? 0.9,
    side: opts.double ? THREE.DoubleSide : THREE.FrontSide,
    flatShading: opts.flat ?? false,
  });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTerraform = terraform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aThr; uniform float uTerraform;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float g = ${
          mode === 'grow'
            ? 'smoothstep(aThr * 0.85, aThr * 0.85 + 0.15, uTerraform)'
            : mode === 'wither'
              ? '1.0 - smoothstep(aThr * 0.85, aThr * 0.85 + 0.15, uTerraform)'
              : '1.0'
        };
        transformed *= g;`,
      );
  };
  m.customProgramCacheKey = () => `veg-${mode}`; // the three modes share onBeforeCompile source
  materials.set(id, m);
  return m;
}

export class Vegetation {
  readonly group = new THREE.Group();
  private meshes: THREE.InstancedMesh[] = [];

  constructor(cx: number, cz: number, seed: number, terraform: TerraformUniform) {
    shared ??= buildGeometries();
    const rng = (a: number, b: number, i: number, salt: number) =>
      hash2(a * 7919 + i, b * 104729 + salt, seed);
    const trees = scatterChunk(cx, cz, seed, 1, 26, rng, 0.82);
    const grass = scatterChunk(cx, cz, seed, 2, 900, rng, 0.8);
    const rocks = scatterChunk(cx, cz, seed, 3, 7, rng, 0.0);

    this.add(shared.living, material('tree', 'grow', terraform, { rough: 0.85 }), trees, 1.15, true);
    this.add(shared.dead, material('dead', 'wither', terraform, { rough: 1 }), trees, 1.0, true);
    this.add(
      shared.grass,
      material('grass', 'grow', terraform, { double: true, rough: 0.8 }),
      grass,
      1.0,
      false,
    );
    this.add(shared.rock, material('rock', 'static', terraform, { flat: true, rough: 1 }), rocks, 1.6, true);
    this.group.frustumCulled = true;
  }

  private add(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    items: Scatter[],
    sizeMul: number,
    cast: boolean,
  ) {
    if (!items.length) return;
    const g = geo.clone();
    const thr = new Float32Array(items.length);
    const mesh = new THREE.InstancedMesh(g, mat, items.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    items.forEach((s, i) => {
      q.setFromAxisAngle(up, s.rot);
      const sc = s.scale * sizeMul;
      m.compose(
        new THREE.Vector3(s.x, s.y - 0.05, s.z),
        q,
        new THREE.Vector3(sc, sc * (0.9 + s.threshold * 0.3), sc),
      );
      mesh.setMatrixAt(i, m);
      thr[i] = s.threshold;
    });
    g.setAttribute('aThr', new THREE.InstancedBufferAttribute(thr, 1));
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    mesh.instanceMatrix.needsUpdate = true;
    this.meshes.push(mesh);
    this.group.add(mesh);
  }

  dispose() {
    for (const m of this.meshes) {
      m.geometry.dispose();
      m.dispose();
    }
  }
}
