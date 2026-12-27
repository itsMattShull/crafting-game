/**
 * The Drowned City's building kit: a small mesher (quads, boxes, cylinders in a building's own frame) and the one
 * material every built thing in the city shares. Brick, plaster, concrete, glass and the rest are told apart by a
 * per-vertex id, so a whole block of the city draws in one call. The material also carries what the water has done to
 * the walls (the algae line, the wet band at the tide, depth below it) and what restoration brings back (moss and
 * ivy).
 */
import * as THREE from 'three';
import { drownedTextures } from './drowned-ground';
import { HAZE_MIN, HAZE_TOP_HIGH, HAZE_TOP_LOW } from './heightfog';
import { waterLevel, type TerraformUniform } from './terrain';

export const MAT = {
  brick: 0,
  plaster: 1,
  concrete: 2,
  tar: 3,
  metal: 4,
  glass: 5,
  wood: 6,
  stone: 7,
  tile: 8,
  flat: 9,
  /** a painted-on window grid for the far copy of a building: 10 + window style */
  facade: 10,
} as const;

export type Vec = [number, number, number];

/** Collision triangles. */
export class Solid {
  readonly pos: number[] = [];
  readonly idx: number[] = [];

  quad(a: Vec, b: Vec, c: Vec, d: Vec) {
    const k = this.pos.length / 3;
    this.pos.push(...a, ...b, ...c, ...d);
    this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }

  data() {
    return { positions: new Float32Array(this.pos), indices: new Uint32Array(this.idx) };
  }
}

/** Where a building (or a length of viaduct) stands: its centre, yaw and lean. Turns local points into world ones. */
export class Frame {
  private readonly c: number;
  private readonly s: number;
  constructor(
    readonly x: number,
    readonly z: number,
    rot: number,
    private readonly base = 0,
    /** sideways drift per metre of height, along local x and z (a leaning tower) */
    private readonly leanX = 0,
    private readonly leanZ = 0,
  ) {
    this.c = Math.cos(rot);
    this.s = Math.sin(rot);
  }

  at(lx: number, y: number, lz: number): Vec {
    const h = y - this.base;
    const px = lx + h * this.leanX;
    const pz = lz + h * this.leanZ;
    return [this.x + px * this.c + pz * this.s, y, this.z - px * this.s + pz * this.c];
  }
}

/** Faces of a box, for `box`'s `skip`. */
export const FACE = { px: 1, nx: 2, py: 4, ny: 8, pz: 16, nz: 32 } as const;

/** Grows one merged mesh. */
export class Mesher {
  private pos: number[] = [];
  private nrm: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private mat: number[] = [];
  private idx: number[] = [];

  get empty() {
    return !this.idx.length;
  }

  get triangles() {
    return this.idx.length / 3;
  }

  private vert(p: Vec, n: Vec, u: number, v: number, color: THREE.Color, mat: number) {
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(n[0], n[1], n[2]);
    this.uv.push(u, v);
    this.col.push(color.r, color.g, color.b);
    this.mat.push(mat);
  }

  /** a, b, c, d counter-clockwise seen from the front. UVs are in metres (bays and storeys for a far facade). */
  quad(
    a: Vec,
    b: Vec,
    c: Vec,
    d: Vec,
    color: THREE.Color,
    mat: number,
    u0 = 0,
    v0 = 0,
    u1 = 1,
    v1 = 1,
    solid?: Solid,
  ) {
    const k = this.pos.length / 3;
    const n = normalOf(a, b, d);
    this.vert(a, n, u0, v0, color, mat);
    this.vert(b, n, u1, v0, color, mat);
    this.vert(c, n, u1, v1, color, mat);
    this.vert(d, n, u0, v1, color, mat);
    this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    solid?.quad(a, b, c, d);
  }

  tri(a: Vec, b: Vec, c: Vec, color: THREE.Color, mat: number, uvs: number[], solid?: Solid) {
    const k = this.pos.length / 3;
    const n = normalOf(a, b, c);
    this.vert(a, n, uvs[0], uvs[1], color, mat);
    this.vert(b, n, uvs[2], uvs[3], color, mat);
    this.vert(c, n, uvs[4], uvs[5], color, mat);
    this.idx.push(k, k + 1, k + 2);
    solid?.quad(a, b, c, c);
  }

  /** A box in a frame: centre (lx, y, lz), half sizes, faces to leave out. */
  box(
    f: Frame,
    lx: number,
    y: number,
    lz: number,
    hx: number,
    hy: number,
    hz: number,
    color: THREE.Color,
    mat: number,
    skip = 0,
    solid?: Solid,
  ) {
    const x0 = lx - hx;
    const x1 = lx + hx;
    const y0 = y - hy;
    const y1 = y + hy;
    const z0 = lz - hz;
    const z1 = lz + hz;
    const p = (i: number, j: number, k: number) => f.at(i ? x1 : x0, j ? y1 : y0, k ? z1 : z0);
    if (!(skip & FACE.pz))
      this.quad(p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1), color, mat, x0, y0, x1, y1, solid);
    if (!(skip & FACE.nz))
      this.quad(p(1, 0, 0), p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), color, mat, x1, y0, x0, y1, solid);
    if (!(skip & FACE.px))
      this.quad(p(1, 0, 1), p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), color, mat, z1, y0, z0, y1, solid);
    if (!(skip & FACE.nx))
      this.quad(p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0), color, mat, z0, y0, z1, y1, solid);
    if (!(skip & FACE.py))
      this.quad(p(0, 1, 1), p(1, 1, 1), p(1, 1, 0), p(0, 1, 0), color, mat, x0, z1, x1, z0, solid);
    if (!(skip & FACE.ny))
      this.quad(p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1), color, mat, x0, z0, x1, z1, solid);
  }

  /** An upright drum in a frame, capped on top. */
  drum(
    f: Frame,
    lx: number,
    y0: number,
    lz: number,
    r: number,
    h: number,
    color: THREE.Color,
    mat: number,
    seg = 10,
    r1 = r,
  ) {
    const y1 = y0 + h;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2;
      const a1 = ((i + 1) / seg) * Math.PI * 2;
      const p = (a: number, y: number, rad: number) =>
        f.at(lx + Math.cos(a) * rad, y, lz - Math.sin(a) * rad);
      this.quad(p(a0, y0, r), p(a1, y0, r), p(a1, y1, r1), p(a0, y1, r1), color, mat, a0 * r, y0, a1 * r, y1);
      this.tri(f.at(lx, y1, lz), p(a0, y1, r1), p(a1, y1, r1), color, mat, [0, 0, r1, 0, 0, r1]);
    }
  }

  /** Any three.js geometry, placed by `at`, in one colour and material. */
  add(g: THREE.BufferGeometry, at: THREE.Matrix4, color: THREE.Color, mat: number) {
    const src = g.index ? g.toNonIndexed() : g.clone();
    src.applyMatrix4(at);
    if (!src.attributes.normal) src.computeVertexNormals();
    const p = src.attributes.position;
    const n = src.attributes.normal;
    const uv = src.attributes.uv;
    const k = this.pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      this.vert(
        [p.getX(i), p.getY(i), p.getZ(i)],
        [n.getX(i), n.getY(i), n.getZ(i)],
        uv ? uv.getX(i) : 0,
        uv ? uv.getY(i) : 0,
        color,
        mat,
      );
      this.idx.push(k + i);
    }
    src.dispose();
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.mat, 1));
    g.setIndex(
      this.pos.length / 3 > 65535
        ? new THREE.Uint32BufferAttribute(this.idx, 1)
        : new THREE.Uint16BufferAttribute(this.idx, 1),
    );
    g.computeBoundingSphere();
    return g;
  }
}

function normalOf(a: Vec, b: Vec, d: Vec): Vec {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = d[0] - a[0];
  const vy = d[1] - a[1];
  const vz = d[2] - a[2];
  const x = uy * vz - uz * vy;
  const y = uz * vx - ux * vz;
  const z = ux * vy - uy * vx;
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

let material: THREE.MeshStandardMaterial | null = null;

/** The one material of the city's built things. */
export function cityMaterial(terraform: TerraformUniform): THREE.MeshStandardMaterial {
  if (material) return material;
  const { detail, pbr } = drownedTextures();
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  m.customProgramCacheKey = () => 'drowned-city';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTerraform = terraform;
    shader.uniforms.uWaterY = waterLevel;
    shader.uniforms.tDetail = { value: detail };
    shader.uniforms.tAlb = { value: pbr.albedo };
    shader.uniforms.tNrm = { value: pbr.normal };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float aMat;\nvarying float vMat;\nvarying vec3 vWPos;\nvarying vec3 vWNrm;\nvarying vec2 vMUv;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvWNrm = mat3(modelMatrix) * normal;\nvMat = aMat;\nvMUv = uv;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTerraform; uniform float uWaterY; uniform sampler2D tDetail;
        uniform highp sampler2DArray tAlb; uniform highp sampler2DArray tNrm;
        varying float vMat; varying vec3 vWPos; varying vec3 vWNrm; varying vec2 vMUv;
        float mh(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        float mRough = 0.85, mMetal = 0.0;
        vec3 mNrm = vec3(0.0); // a world-space tilt of the surface
        bool hazed = false;
        #if defined(USE_FOG) && defined(FOG_EXP2)
        {
          float hzD = fogDensity * mix(1.0, ${HAZE_MIN.toFixed(3)}, smoothstep(${HAZE_TOP_LOW.toFixed(1)}, ${HAZE_TOP_HIGH.toFixed(1)}, vWPos.y));
          float hzZ = distance(vWPos, cameraPosition);
          hazed = hzD * hzD * hzZ * hzZ > 5.3;
        }
        #endif
        if (!hazed) {
        int mt = int(vMat + 0.5);
        vec3 wn = normalize(vWNrm);
        bool up = abs(wn.y) > 0.6;
        vec3 tang = up ? vec3(1.0, 0.0, 0.0) : normalize(vec3(wn.z, 0.0, -wn.x));
        vec3 bitan = up ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0);
        vec2 uvm = vMUv;
        vec2 wuv = up ? vWPos.xz : vec2(dot(vWPos, tang), vWPos.y);
        float big = texture2D(tDetail, wuv * 0.021).r;
        float mid = texture2D(tDetail, wuv * 0.13 + 0.31).r;
        float fine = texture2D(tDetail, wuv * 0.9 + 0.7).r;
        float t = uTerraform;
        float glassK = 0.0;
        // grain from one of the ground's maps, laid flat on whichever way the face looks
        #define GRAIN(L, SC, NK) { vec3 uvw = vec3(wuv * SC, L); vec3 a1 = texture(tAlb, uvw).rgb; \
          diffuseColor.rgb *= clamp(dot(a1, vec3(0.333)) / 0.2, 0.62, 1.45); \
          vec3 tn = texture(tNrm, uvw).xyz * 2.0 - 1.0; mNrm += (tang * tn.x + bitan * tn.y) * NK; }

        if (mt == 0) { // brick
          vec2 bq = vec2(uvm.x / 0.42, uvm.y / 0.15);
          bq.x += 0.5 * mod(floor(bq.y), 2.0);
          vec2 f = fract(bq), aa = fwidth(bq);
          float near = 1.0 - smoothstep(0.18, 0.5, max(aa.x, aa.y));
          float joint = max(1.0 - smoothstep(0.04, 0.04 + aa.x, min(f.x, 1.0 - f.x)), 1.0 - smoothstep(0.11, 0.11 + aa.y, min(f.y, 1.0 - f.y))) * near;
          float each = mh(floor(bq));
          diffuseColor.rgb *= 1.0 + (each - 0.5) * 0.55 * near;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.27, 0.22), joint * 0.8);
          diffuseColor.rgb *= 0.82 + 0.36 * mid;
          mNrm += bitan * (step(0.5, f.y) * 2.0 - 1.0) * joint * 0.35;
          mRough = 0.86;
        } else if (mt == 1) { // painted plaster, peeling to the brick beneath
          float peel = smoothstep(0.66, 0.69, big * 0.6 + mid * 0.3 + fine * 0.1);
          diffuseColor.rgb *= 0.86 + 0.28 * mid;
          GRAIN(1.0, 0.33, 0.25)
          vec2 bq = vec2(uvm.x / 0.42 + 0.5 * mod(floor(uvm.y / 0.15), 2.0), uvm.y / 0.15);
          float course = smoothstep(0.1, 0.16, min(fract(bq.y), 1.0 - fract(bq.y)));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.085, 0.055) * mix(1.6, 0.8 + 0.4 * mh(floor(bq)), course), peel);
          mRough = 0.82;
        } else if (mt == 2) { // concrete
          GRAIN(1.0, 0.23, 0.7)
          diffuseColor.rgb *= 0.82 + 0.36 * big;
          mRough = 0.9;
        } else if (mt == 3) { // tarred roof, gravel and patches
          GRAIN(0.0, 0.55, 0.5)
          diffuseColor.rgb *= 0.75 + 0.55 * big;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.55, smoothstep(0.6, 0.64, mid));
          mRough = 0.93;
        } else if (mt == 4) { // metal, rusting
          float rust = smoothstep(0.48, 0.66, mid * 0.65 + fine * 0.35);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.062, 0.025) * (0.7 + 0.8 * fine), rust * (1.0 - 0.3 * t));
          mRough = mix(0.42, 0.85, rust);
          mMetal = mix(0.55, 0.15, rust);
        } else if (mt == 5) { // window glass: dark, holding the sky
          glassK = 1.0;
          diffuseColor.rgb *= 0.8 + 0.5 * big;
          mRough = 0.07 + smoothstep(0.55, 0.75, mid) * 0.35;
          mMetal = 0.55;
          // old panes are never flat
          mNrm += (tang * (fine - 0.5) + bitan * (mid - 0.5)) * 0.08;
        } else if (mt == 6) { // boards
          float board = floor(uvm.x / 0.22);
          float g = texture2D(tDetail, vec2(uvm.x * 2.2 + mh(vec2(board)), uvm.y * 0.09)).r;
          diffuseColor.rgb *= 0.62 + 0.75 * g + (mh(vec2(board, 3.0)) - 0.5) * 0.3;
          diffuseColor.rgb *= 1.0 - 0.55 * (1.0 - smoothstep(0.02, 0.06, min(fract(uvm.x / 0.22), 1.0 - fract(uvm.x / 0.22))));
          mRough = 0.8;
        } else if (mt == 7) { // dressed stone
          GRAIN(4.0, 0.7, 0.35)
          diffuseColor.rgb *= 0.86 + 0.28 * mid;
          mRough = 0.8;
        } else if (mt == 8) { // roof tiles in courses
          vec2 tq = vec2(uvm.x / 0.32 + 0.5 * mod(floor(uvm.y / 0.34), 2.0), uvm.y / 0.34);
          float near = 1.0 - smoothstep(0.2, 0.5, max(fwidth(tq).x, fwidth(tq).y));
          float lap = fract(tq.y);
          diffuseColor.rgb *= (1.0 + (mh(floor(tq)) - 0.5) * 0.5 * near) * (1.0 - 0.45 * smoothstep(0.72, 1.0, lap) * near);
          diffuseColor.rgb *= 0.8 + 0.4 * big;
          mRough = 0.75;
        } else if (mt >= 10) { // the far copy of a facade: the same windows, painted on
          int ws = mt - 10;
          vec2 wf = ws == 0 ? vec2(0.42, 0.53) : ws == 1 ? vec2(0.43, 0.47) : ws == 2 ? vec2(0.87, 0.41)
            : ws == 3 ? vec2(0.92, 0.89) : ws == 4 ? vec2(0.69, 0.62) : vec2(0.5, 0.62);
          float sill = ws == 0 ? 0.28 : ws == 1 ? 0.3 : ws == 2 ? 0.34 : ws == 3 ? 0.05 : ws == 4 ? 0.22 : 0.19;
          vec2 cell = floor(uvm), f = fract(uvm), aa = fwidth(uvm);
          float inW = smoothstep(wf.x * 0.5 + aa.x, wf.x * 0.5 - aa.x, abs(f.x - 0.5)) *
            smoothstep(sill - aa.y, sill + aa.y, f.y) * smoothstep(sill + wf.y + aa.y, sill + wf.y - aa.y, f.y);
          float blend = smoothstep(0.3, 0.8, max(aa.x, aa.y));
          float win = mix(inW, wf.x * wf.y, blend) * step(0.0, uvm.y);
          float pane = mh(cell);
          vec3 glass = ws == 3 ? vec3(0.055, 0.11, 0.13) : vec3(0.028, 0.038, 0.042);
          glass *= 0.6 + 0.9 * mix(pane, 0.5, blend);
          diffuseColor.rgb *= 0.84 + 0.32 * big;
          // the floor slabs and sills catch the light between the rows
          diffuseColor.rgb *= 1.0 - 0.18 * smoothstep(0.92, 1.0, f.y) * (1.0 - blend);
          diffuseColor.rgb = mix(diffuseColor.rgb, glass, win);
          mRough = mix(0.85, 0.2, win);
          mMetal = 0.45 * win;
          glassK = win;
        }

        // ---- weather: rain streaks, the algae line, the tide ----
        float walls = up ? 0.0 : 1.0 - glassK;
        float streak = texture2D(tDetail, vec2(wuv.x * 0.55, wuv.y * 0.035)).r;
        diffuseColor.rgb *= 1.0 - walls * 0.34 * smoothstep(0.5, 0.72, streak);
        float stain = smoothstep(0.9, -0.5, vWPos.y + (mid - 0.5) * 1.3) * (1.0 - smoothstep(0.35, 0.85, t));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.062, 0.022) * (0.6 + 0.9 * fine) + diffuseColor.rgb * 0.18, stain * 0.82);
        // a pale scum line right at the old high water
        float scum = smoothstep(0.22, 0.0, abs(vWPos.y - 0.75 + (mid - 0.5) * 0.35)) * (1.0 - smoothstep(0.3, 0.8, t));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.26, 0.24, 0.16), scum * walls * 0.55);
        float dW = vWPos.y - uWaterY;
        float wet = smoothstep(0.8, 0.05, dW) * step(0.0, dW);
        diffuseColor.rgb *= 1.0 - wet * 0.4;
        mRough = mix(mRough, 0.22, wet);
        float under = smoothstep(0.05, -0.3, dW);
        float dep = max(-dW, 0.0);
        diffuseColor.rgb *= mix(vec3(1.0), exp(-dep * vec3(0.3, 0.13, 0.11)), under);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.028, 0.05, 0.028), vec3(0.01, 0.08, 0.1), t), under * smoothstep(2.5, 14.0, dep) * 0.85);

        // ---- what comes back: moss on anything that faces up, ivy climbing from the ground ----
        if (t > 0.02 && glassK < 0.5) {
          float grow = smoothstep(0.0, 1.0, (t * 1.5 - big * 0.7 - 0.25) * 2.5) * smoothstep(0.2, 0.9, dW);
          vec3 leaf = texture(tAlb, vec3(wuv * 0.45, 3.0)).rgb;
          leaf *= 0.75 + 0.7 * fine;
          if (up && wn.y > 0.0) {
            float patchy = smoothstep(0.52, 0.64, mid * 0.6 + big * 0.4 + (fine - 0.5) * 0.3);
            diffuseColor.rgb = mix(diffuseColor.rgb, leaf, grow * patchy);
            mRough = mix(mRough, 0.9, grow * patchy);
          } else if (!up) {
            float vine = texture2D(tDetail, vec2(wuv.x * 0.11, wuv.y * 0.045) + 0.13).r * 0.62 + mid * 0.38 + (fine - 0.5) * 0.34;
            float reach = smoothstep(17.0, -1.0, vWPos.y);
            float ivy = smoothstep(0.66, 0.7, vine + reach * 0.2 - 0.07) * grow * step(0.01, reach);
            diffuseColor.rgb = mix(diffuseColor.rgb, leaf * 0.9, ivy);
            mRough = mix(mRough, 0.8, ivy);
            mMetal *= 1.0 - ivy;
            mNrm += (tang * (fine - 0.5) + bitan * (mid - 0.5)) * ivy * 1.4;
          }
        }
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mRough;',
      )
      .replace(
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\nmetalnessFactor = mMetal;',
      )
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\nnormal = normalize(normal + mat3(viewMatrix) * mNrm);',
      );
  };
  material = m;
  return m;
}
