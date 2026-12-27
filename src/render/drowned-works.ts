/**
 * The Drowned City's built landscape, apart from its buildings: the ferry yard's quay walls, slipway, stranded cars
 * and lamps, the viaduct to Lowmarket, the stone causeway up to Glasshouse Hill, and the sea wall with its great
 * gates standing open. All of it is made once at load, with its colliders.
 */
import * as THREE from 'three';
import { drownedCity, pointAlong } from '../sim/drowned-city';
import {
  CAUSEWAY,
  CAUSEWAY_W,
  DROWNED_AREAS,
  GATE,
  PLANK_STRIP,
  SLIP,
  VIADUCT,
  VIADUCT_W,
  VIADUCT_Y,
  WALL,
  WALL_TOP,
  YARD,
  causewayY,
  drownedHeight,
  slipY,
} from '../sim/drowned-terrain';
import { DROWNED_LANDMARKS } from '../sim/landmark-data';
import { hash2 } from '../sim/rng';
import { FACE, Frame, MAT, Mesher, Solid, cityMaterial, type Vec } from './drowned-kit';
import type { CityPhysics } from './drowned-city';
import type { TerraformUniform } from './terrain';

const C = (hex: number) => new THREE.Color(hex);
const CONCRETE = C(0x96938a);
const CONCRETE_DARK = C(0x6f6d66);
const ASPHALT = C(0x55534e);
const STONE = C(0xa89e88);
const STONE_DARK = C(0x7d7565);
const RED_STEEL = C(0x9c3b2a);
const RUST = C(0x6e452f);
const STEEL = C(0x7c807e);
const BRASS = C(0xb08d4a);
const BLACK = C(0x171614);
const GLASS = C(0x1c2a30);
const PAINT = [0xc0453a, 0x2f7180, 0xd8b040, 0xd6d0bf, 0x4d6a44, 0x41537e, 0x8a8f92].map(C);

type Line = readonly (readonly [number, number])[];

const lengthOf = (line: Line) =>
  line.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0);

/** A point beside a line: `s` along it and `side` metres to its left. Corners are mitred. */
function beside(line: Line, s: number, side: number): [number, number] {
  let run = 0;
  const dir = (i: number): [number, number] => {
    const dx = line[i + 1][0] - line[i][0];
    const dz = line[i + 1][1] - line[i][1];
    const l = Math.hypot(dx, dz);
    return [dx / l, dz / l];
  };
  for (let i = 0; i < line.length - 1; i++) {
    const len = Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
    if (s <= run + len || i === line.length - 2) {
      const t = s - run;
      const [dx, dz] = dir(i);
      // at a joint the two edges meet along the bisector
      let nx = -dz;
      let nz = dx;
      const joint = t < 0.01 && i > 0 ? i - 1 : t > len - 0.01 && i < line.length - 2 ? i + 1 : -1;
      if (joint >= 0) {
        const [ex, ez] = dir(joint);
        const mx = -dz - ez;
        const mz = dx + ex;
        const k = mx * -dz + mz * dx;
        nx = mx / k;
        nz = mz / k;
      }
      return [line[i][0] + dx * t + nx * side, line[i][1] + dz * t + nz * side];
    }
    run += len;
  }
  return [line[0][0], line[0][1]];
}

/** Distances along a line at most `step` apart, its joints included. */
function stations(line: Line, step: number): number[] {
  const out = [0];
  let run = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const len = Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = 1; k <= n; k++) out.push(run + (len * k) / n);
    run += len;
  }
  return out;
}

/**
 * A strip of constant cross-section swept along a line: from `left` to `right` metres off it, between two heights,
 * with its top, sides and (when `under`) underside.
 */
function sweep(
  m: Mesher,
  line: Line,
  s0: number,
  s1: number,
  left: number,
  right: number,
  lo: (s: number) => number,
  hi: (s: number) => number,
  col: THREE.Color,
  mat: number,
  solid?: Solid,
  step = 8,
  under = false,
) {
  const at = [s0, ...stations(line, step).filter((s) => s > s0 + 0.05 && s < s1 - 0.05), s1];
  const p = (s: number, side: number, y: number): Vec => {
    const [x, z] = beside(line, s, side);
    return [x, y, z];
  };
  for (let i = 0; i < at.length - 1; i++) {
    const a = at[i];
    const b = at[i + 1];
    // `left` is the larger offset; positive offsets lie to the right of travel
    m.quad(
      p(a, left, hi(a)),
      p(b, left, hi(b)),
      p(b, right, hi(b)),
      p(a, right, hi(a)),
      col,
      mat,
      left,
      a,
      right,
      b,
      solid,
    );
    m.quad(
      p(a, left, lo(a)),
      p(b, left, lo(b)),
      p(b, left, hi(b)),
      p(a, left, hi(a)),
      col,
      mat,
      a,
      lo(a),
      b,
      hi(b),
      solid,
    );
    m.quad(
      p(b, right, lo(b)),
      p(a, right, lo(a)),
      p(a, right, hi(a)),
      p(b, right, hi(b)),
      col,
      mat,
      b,
      lo(b),
      a,
      hi(a),
      solid,
    );
    if (under)
      m.quad(
        p(a, left, lo(a)),
        p(a, right, lo(a)),
        p(b, right, lo(b)),
        p(b, left, lo(b)),
        col,
        mat,
        left,
        a,
        right,
        b,
      );
  }
  // the two ends
  m.quad(
    p(s0, right, lo(s0)),
    p(s0, left, lo(s0)),
    p(s0, left, hi(s0)),
    p(s0, right, hi(s0)),
    col,
    mat,
    right,
    lo(s0),
    left,
    hi(s0),
    solid,
  );
  m.quad(
    p(s1, left, lo(s1)),
    p(s1, right, lo(s1)),
    p(s1, right, hi(s1)),
    p(s1, left, hi(s1)),
    col,
    mat,
    left,
    lo(s1),
    right,
    hi(s1),
    solid,
  );
}

/** A frame standing on a line, its local x running along it. */
function frameOn(line: Line, s: number, side = 0): Frame {
  const [ax, az] = beside(line, Math.max(0, s - 0.3), 0);
  const [bx, bz] = beside(line, s + 0.3, 0);
  const [x, z] = beside(line, s, side);
  return new Frame(x, z, Math.atan2(-(bz - az), bx - ax));
}

/** A box with its own upright collider walls and lid. */
function solidBox(
  m: Mesher,
  solid: Solid,
  f: Frame,
  lx: number,
  y: number,
  lz: number,
  hx: number,
  hy: number,
  hz: number,
  col: THREE.Color,
  mat: number,
) {
  m.box(f, lx, y, lz, hx, hy, hz, col, mat, FACE.ny, solid);
}

// ---- the ferry yard -----------------------------------------------------------------------------
/** Where the yard's edge is open: the slipway, the viaduct's foot and the causeway's. */
function yardGap(x: number, z: number): boolean {
  if (x > SLIP.x0 - 0.5 && x < SLIP.x1 + 0.5 && z > YARD.z1) return true;
  if (x < YARD.x0 && Math.abs(z - VIADUCT[0][1]) < VIADUCT_W / 2 + 0.5) return true;
  return Math.hypot(x - CAUSEWAY[0][0], z - CAUSEWAY[0][1]) < CAUSEWAY_W + 1;
}

function quays(m: Mesher, solid: Solid, seed: number) {
  const e = 1.35;
  const y = YARD.y;
  // clockwise seen from above, so each wall faces out
  const corners: [number, number][] = [
    [YARD.x0 - e, YARD.z1 + e],
    [YARD.x1 + e, YARD.z1 + e],
    [YARD.x1 + e, YARD.z0 - e],
    [YARD.x0 - e, YARD.z0 - e],
  ];
  for (let i = 0; i < 4; i++) {
    const [ax, az] = corners[i];
    const [bx, bz] = corners[(i + 1) % 4];
    const len = Math.hypot(bx - ax, bz - az);
    const tx = (bx - ax) / len;
    const tz = (bz - az) / len;
    const nx = -tz;
    const nz = tx;
    const bays = Math.ceil(len / 4);
    for (let k = 0; k < bays; k++) {
      const u0 = (k / bays) * len;
      const u1 = ((k + 1) / bays) * len;
      const p = (u: number, yy: number, out: number): Vec => [
        ax + tx * u + nx * out,
        yy,
        az + tz * u + nz * out,
      ];
      const mx = ax + (tx * (u0 + u1)) / 2;
      const mz = az + (tz * (u0 + u1)) / 2;
      if (yardGap(mx, mz)) continue;
      const foot = Math.min(drownedHeight(mx + nx * 2, mz + nz * 2, seed), -4) - 1;
      m.quad(
        p(u0, foot, 0),
        p(u1, foot, 0),
        p(u1, y - 0.05, 0),
        p(u0, y - 0.05, 0),
        STONE_DARK,
        MAT.concrete,
        u0,
        foot,
        u1,
        y,
        solid,
      );
      // the coping covers the lip of the ground
      const lift = y + 0.14;
      m.quad(
        p(u0, lift, 0.25),
        p(u1, lift, 0.25),
        p(u1, lift, -1.6),
        p(u0, lift, -1.6),
        STONE,
        MAT.stone,
        u0,
        0,
        u1,
        1.85,
        solid,
      );
      m.quad(
        p(u0, y - 0.3, 0.25),
        p(u1, y - 0.3, 0.25),
        p(u1, lift, 0.25),
        p(u0, lift, 0.25),
        STONE,
        MAT.stone,
        u0,
        0,
        u1,
        0.44,
        solid,
      );
      m.quad(
        p(u0, lift, -1.6),
        p(u1, lift, -1.6),
        p(u1, y - 0.1, -1.6),
        p(u0, y - 0.1, -1.6),
        STONE,
        MAT.stone,
      );
      // a buttress and, on the water side, an old tyre fender
      const f = new Frame(mx, mz, Math.atan2(-tz, tx));
      if (k % 3 === 0)
        m.box(
          f,
          0,
          (foot + y - 0.6) / 2,
          0.35,
          0.6,
          (y - 0.6 - foot) / 2,
          0.35,
          STONE_DARK,
          MAT.concrete,
          FACE.nz,
        );
      if (k % 3 === 1) {
        const at = new THREE.Matrix4().compose(
          new THREE.Vector3(mx + nx * 0.2, 0.4, mz + nz * 0.2),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(nx, nz)),
          new THREE.Vector3(1, 1, 1),
        );
        m.add(new THREE.TorusGeometry(0.55, 0.22, 8, 14), at, BLACK, MAT.flat);
      }
      // mooring bollards
      if (k % 4 === 2) bollard(m, solid, mx - nx * 0.75, lift, mz - nz * 0.75);
    }
  }
}

function bollard(m: Mesher, solid: Solid, x: number, y: number, z: number) {
  const f = new Frame(x, z, 0);
  m.drum(f, 0, y, 0, 0.24, 0.55, BLACK, MAT.metal, 10, 0.18);
  m.drum(f, 0, y + 0.55, 0, 0.3, 0.14, BLACK, MAT.metal, 10, 0.24);
  solidPost(solid, x, y, z, 0.24, 0.69);
}

function solidPost(solid: Solid, x: number, y: number, z: number, r: number, h: number) {
  const f = new Frame(x, z, 0);
  const c: [number, number][] = [
    [-r, r],
    [r, r],
    [r, -r],
    [-r, -r],
  ];
  for (let i = 0; i < 4; i++) {
    const [ax, az] = c[i];
    const [bx, bz] = c[(i + 1) % 4];
    solid.quad(f.at(ax, y, az), f.at(bx, y, bz), f.at(bx, y + h, bz), f.at(ax, y + h, az));
  }
}

function slipway(m: Mesher, solid: Solid) {
  const x0 = SLIP.x0;
  const x1 = SLIP.x1;
  const rise = 0.06;
  const n = 31;
  for (let i = 0; i < n; i++) {
    const za = SLIP.z0 + ((SLIP.z1 - SLIP.z0) * i) / n;
    const zb = SLIP.z0 + ((SLIP.z1 - SLIP.z0) * (i + 1)) / n;
    const ya = slipY(za) + rise;
    const yb = slipY(zb) + rise;
    m.quad(
      [x0, ya, za],
      [x0, yb, zb],
      [x1, yb, zb],
      [x1, ya, za],
      CONCRETE,
      MAT.concrete,
      x0,
      za,
      x1,
      zb,
      solid,
    );
    // ribs that give wheels (and boots) a grip
    const mz = za + 0.9;
    const my = slipY(mz) + rise;
    m.quad(
      [x0 + 0.5, my + 0.07, mz],
      [x0 + 0.5, slipY(mz + 0.3) + rise + 0.07, mz + 0.3],
      [x1 - 0.5, slipY(mz + 0.3) + rise + 0.07, mz + 0.3],
      [x1 - 0.5, my + 0.07, mz],
      CONCRETE_DARK,
      MAT.concrete,
    );
    for (const [x, s] of [
      [x0 - 0.35, 1],
      [x1 + 0.35, -1],
    ]) {
      // raised kerb walls down both sides
      const f = (z: number, y: number, o: number): Vec => [x + o, y, z];
      const top = 0.4;
      m.quad(
        f(za, ya + top, -0.35),
        f(zb, yb + top, -0.35),
        f(zb, yb + top, 0.35),
        f(za, ya + top, 0.35),
        STONE,
        MAT.stone,
        0,
        za,
        0.7,
        zb,
        solid,
      );
      m.quad(
        f(za, ya - 0.1, 0.35 * s),
        f(za, ya + top, 0.35 * s),
        f(zb, yb + top, 0.35 * s),
        f(zb, yb - 0.1, 0.35 * s),
        STONE,
        MAT.stone,
        za,
        0,
        zb,
        top,
      );
      m.quad(
        f(za, ya - 0.1, 0.35 * s),
        f(zb, yb - 0.1, 0.35 * s),
        f(zb, yb + top, 0.35 * s),
        f(za, ya + top, 0.35 * s),
        STONE,
        MAT.stone,
        za,
        0,
        zb,
        top,
        solid,
      );
      m.quad(
        f(za, ya - 3, -0.35 * s),
        f(za, ya + top, -0.35 * s),
        f(zb, yb + top, -0.35 * s),
        f(zb, yb - 3, -0.35 * s),
        STONE_DARK,
        MAT.concrete,
        za,
        -3,
        zb,
        top,
      );
      m.quad(
        f(za, ya - 3, -0.35 * s),
        f(zb, yb - 3, -0.35 * s),
        f(zb, yb + top, -0.35 * s),
        f(za, ya + top, -0.35 * s),
        STONE_DARK,
        MAT.concrete,
        za,
        -3,
        zb,
        top,
      );
    }
  }
}

/** A stranded car: a rounded shell from its side view, glasshouse, wheels and lamps. */
function car(
  m: Mesher,
  solid: Solid,
  x: number,
  y: number,
  z: number,
  yaw: number,
  paint: THREE.Color,
  flat: boolean,
) {
  const drop = flat ? 0.12 : 0;
  const place = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y - drop, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(flat ? 0.035 : 0, yaw, 0, 'YXZ')),
    new THREE.Vector3(1, 1, 1),
  );
  const extrude = (pts: [number, number][], width: number, bevel: number) => {
    const shape = new THREE.Shape(pts.map(([px, py]) => new THREE.Vector2(px, py)));
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: width - bevel * 2,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 3,
    });
    g.translate(0, 0, -(width - bevel * 2) / 2);
    return g;
  };
  // the lower body
  m.add(
    extrude(
      [
        [-2.05, 0.46],
        [-2.0, 0.92],
        [-1.45, 1.0],
        [0.85, 1.0],
        [1.95, 0.8],
        [2.08, 0.46],
        [1.6, 0.38],
        [-1.6, 0.38],
      ],
      1.8,
      0.09,
    ),
    place,
    paint,
    MAT.metal,
  );
  // the cabin: glass under a painted roof
  m.add(
    extrude(
      [
        [-1.45, 1.0],
        [-1.05, 1.52],
        [0.3, 1.54],
        [0.98, 1.0],
      ],
      1.6,
      0.06,
    ),
    place,
    GLASS,
    MAT.glass,
  );
  m.add(
    extrude(
      [
        [-1.14, 1.5],
        [-1.0, 1.6],
        [0.24, 1.62],
        [0.42, 1.5],
      ],
      1.66,
      0.05,
    ),
    place,
    paint,
    MAT.metal,
  );
  const local = (
    g: THREE.BufferGeometry,
    lx: number,
    ly: number,
    lz: number,
    col: THREE.Color,
    mat: number,
  ) => m.add(g.translate(lx, ly, lz), place, col, mat);
  // pillars
  for (const side of [-0.79, 0.79])
    local(new THREE.BoxGeometry(0.1, 0.52, 0.04), -0.3, 1.26, side, paint, MAT.metal);
  for (const lx of [-1.32, 1.36])
    for (const lz of [-0.82, 0.82]) {
      local(
        new THREE.CylinderGeometry(0.37, 0.37, 0.24, 16).rotateX(Math.PI / 2),
        lx,
        0.37,
        lz,
        BLACK,
        MAT.flat,
      );
      local(
        new THREE.CylinderGeometry(0.2, 0.2, 0.26, 10).rotateX(Math.PI / 2),
        lx,
        0.37,
        lz,
        STEEL,
        MAT.metal,
      );
    }
  for (const lz of [-0.6, 0.6]) {
    local(new THREE.BoxGeometry(0.08, 0.14, 0.32), 2.09, 0.68, lz, C(0xd8d2b8), MAT.glass);
    local(new THREE.BoxGeometry(0.08, 0.14, 0.28), -2.06, 0.76, lz, C(0x6a1812), MAT.glass);
  }
  local(new THREE.BoxGeometry(0.14, 0.14, 1.72), 2.1, 0.46, 0, BLACK, MAT.flat);
  local(new THREE.BoxGeometry(0.14, 0.14, 1.72), -2.06, 0.5, 0, BLACK, MAT.flat);
  const f = new Frame(x, z, yaw);
  const c: [number, number][] = [
    [-2.1, 0.92],
    [2.1, 0.92],
    [2.1, -0.92],
    [-2.1, -0.92],
  ];
  for (let i = 0; i < 4; i++) {
    const [ax, az] = c[i];
    const [bx, bz] = c[(i + 1) % 4];
    solid.quad(f.at(ax, y - 0.1, az), f.at(bx, y - 0.1, bz), f.at(bx, y + 1.0, bz), f.at(ax, y + 1.0, az));
  }
  solid.quad(
    f.at(-2.1, y + 1, 0.92),
    f.at(2.1, y + 1, 0.92),
    f.at(2.1, y + 1, -0.92),
    f.at(-2.1, y + 1, -0.92),
  );
}

/** A tall yard lamp; returns where its glass is, for a glow. */
function lamp(m: Mesher, solid: Solid, x: number, y: number, z: number, yaw: number, h: number): Vec {
  const f = new Frame(x, z, yaw);
  m.drum(f, 0, y, 0, 0.26, 0.35, CONCRETE_DARK, MAT.concrete, 10, 0.2);
  m.drum(f, 0, y + 0.35, 0, 0.11, h - 0.35, STEEL, MAT.metal, 8, 0.07);
  m.box(f, 0.45, y + h, 0, 0.5, 0.045, 0.045, STEEL, MAT.metal);
  m.drum(f, 0.9, y + h - 0.2, 0, 0.26, 0.2, BLACK, MAT.metal, 10, 0.1);
  solidPost(solid, x, y, z, 0.16, h);
  return f.at(0.9, y + h - 0.25, 0);
}

const CARS: [number, number, number, number, boolean][] = [
  [-94, 10.5, 0.04, 0, false],
  [-88, 20, -0.1, 1, true],
  [-96, 29.5, 3.2, 3, false],
  [-83, 39, 0.5, 2, true],
  [-97, -46, 1.62, 5, false],
  [-22, 34, -1.75, 6, true],
  [-13, 26.5, 0.12, 4, false],
  [27, 38, 2.9, 0, false],
  [56, 24, 1.2, 1, true],
];

function yard(m: Mesher, solid: Solid, seed: number, glows: Vec[], lit: Vec[]) {
  const y = YARD.y;
  quays(m, solid, seed);
  slipway(m, solid);
  for (const [x, z, yaw, paint, flat] of CARS) car(m, solid, x, y, z, yaw, PAINT[paint], flat);
  // the crate's lamp is the one still burning
  lit.push(lamp(m, solid, DROWNED_AREAS.crate.x + 2.6, y, DROWNED_AREAS.crate.z - 2.2, -2.45, 4.4));
  for (const [x, z, yaw] of [
    [-99, -20, 0],
    [-99, 44, -0.6],
    [-20, 46, -1.57],
    [30, 46, -1.57],
    [72, 4, 3.14],
    [70, 44, -2.4],
  ])
    glows.push(lamp(m, solid, x, y, z, yaw, 6.5));
  // the ferry company's sign over the way to the boats
  const f = new Frame(SLIP.x0 + 10, SLIP.z0 - 2.5, 0);
  for (const x of [-11, 11]) solidBox(m, solid, f, x, y + 2.4, 0, 0.18, 2.4, 0.18, RED_STEEL, MAT.metal);
  m.box(f, 0, y + 4.9, 0, 11.4, 0.14, 0.14, RED_STEEL, MAT.metal);
  m.box(f, 0, y + 4.25, 0, 6.5, 0.48, 0.06, C(0x1f4c58), MAT.flat);
  for (let i = 0; i < 11; i++)
    for (const z of [-0.075, 0.075])
      m.box(f, -5.5 + i * 1.1, y + 4.25, z, 0.28 + (i % 3) * 0.06, 0.2, 0.01, C(0xd8d2b8), MAT.flat);
}

// ---- the viaduct --------------------------------------------------------------------------------
function viaduct(m: Mesher, solid: Solid, seed: number) {
  const len = lengthOf(VIADUCT);
  const half = VIADUCT_W / 2;
  const deck = () => VIADUCT_Y;
  const under = () => VIADUCT_Y - 0.55;
  sweep(m, VIADUCT, 0, len, half, -half, under, deck, ASPHALT, MAT.concrete, solid, 8, true);
  // deep girders under each edge
  for (const side of [half - 0.55, -half + 0.55])
    sweep(
      m,
      VIADUCT,
      0,
      len,
      side + 0.18,
      side - 0.18,
      () => VIADUCT_Y - 1.7,
      under,
      RUST,
      MAT.metal,
      undefined,
      8,
      true,
    );
  // where planks or the walk to the market leave the deck, the rail is down
  const gaps = drownedCity(seed)
    .planks.filter((p) => p.ay === VIADUCT_Y)
    .map((p) => [p.ax, p.az]);
  gaps.push([(PLANK_STRIP.x0 + PLANK_STRIP.x1) / 2, PLANK_STRIP.z1]);
  for (const side of [1, -1]) {
    const off = side * (half - 0.2);
    // kerbs, painted edge lines
    sweep(
      m,
      VIADUCT,
      0,
      len,
      off + 0.16,
      off - 0.16,
      deck,
      () => VIADUCT_Y + 0.14,
      CONCRETE,
      MAT.concrete,
      undefined,
      8,
    );
    const bays = Math.floor(len / 2.6);
    for (let k = 0; k < bays; k++) {
      const s0 = (k / bays) * len;
      const s1 = ((k + 1) / bays) * len;
      const [mx, mz] = beside(VIADUCT, (s0 + s1) / 2, off);
      if (gaps.some(([x, z]) => Math.hypot(x - mx, z - mz) < 2.6)) continue;
      // a few lengths are long gone
      if (s0 > 30 && hash2(k, side, seed + 41) < 0.09) continue;
      const f = frameOn(VIADUCT, (s0 + s1) / 2, off);
      const h = (s1 - s0) / 2;
      for (const x of [-h + 0.05, 0])
        m.box(f, x, VIADUCT_Y + 0.6, 0, 0.045, 0.47, 0.045, RED_STEEL, MAT.metal);
      m.box(f, 0, VIADUCT_Y + 1.1, 0, h, 0.05, 0.06, RED_STEEL, MAT.metal);
      m.box(f, 0, VIADUCT_Y + 0.65, 0, h, 0.025, 0.025, RED_STEEL, MAT.metal);
      solid.quad(
        f.at(-h, VIADUCT_Y, 0),
        f.at(h, VIADUCT_Y, 0),
        f.at(h, VIADUCT_Y + 1.12, 0),
        f.at(-h, VIADUCT_Y + 1.12, 0),
      );
    }
  }
  // dashed centre line
  for (let s = 6; s < len - 4; s += 7) {
    const f = frameOn(VIADUCT, s);
    m.box(f, 0, VIADUCT_Y + 0.012, 0, 1.4, 0.006, 0.09, C(0xb9a45a), MAT.flat, FACE.ny);
  }
  // piers and lamp stumps
  for (let s = 16; s < len; s += 22) {
    const [x, z] = pointAlong(VIADUCT, s);
    const foot = drownedHeight(x, z, seed) - 1;
    const f = frameOn(VIADUCT, s);
    const top = VIADUCT_Y - 1.7;
    for (const side of [-2.6, 2.6]) {
      m.box(
        f,
        0,
        (foot + top) / 2,
        side,
        0.75,
        (top - foot) / 2,
        0.75,
        CONCRETE,
        MAT.concrete,
        FACE.ny,
        solid,
      );
      m.box(f, 0, foot + 1.6, side, 1.0, 0.7, 1.0, CONCRETE_DARK, MAT.concrete, FACE.ny, solid);
    }
    m.box(f, 0, top - 0.35, 0, 0.9, 0.35, half - 0.3, CONCRETE, MAT.concrete);
  }
  for (let s = 24; s < len; s += 44) {
    const [x, z] = beside(VIADUCT, s, half - 0.4);
    lamp(m, solid, x, VIADUCT_Y, z, frameYaw(VIADUCT, s) + Math.PI / 2, 4.5);
  }
}

function frameYaw(line: Line, s: number) {
  const [ax, az] = beside(line, Math.max(0, s - 0.3), 0);
  const [bx, bz] = beside(line, s + 0.3, 0);
  return Math.atan2(-(bz - az), bx - ax);
}

// ---- the causeway -------------------------------------------------------------------------------
function causeway(m: Mesher, solid: Solid, seed: number) {
  const len = lengthOf(CAUSEWAY);
  const half = CAUSEWAY_W * 0.55;
  const ground = (s: number, side: number) => {
    const [x, z] = beside(CAUSEWAY, s, side);
    return drownedHeight(x, z, seed);
  };
  for (const side of [half, -half]) {
    const bays = Math.floor(len / 4);
    for (let k = 1; k < bays; k++) {
      const s = ((k + 0.5) / bays) * len;
      const s0 = (k / bays) * len;
      const s1 = ((k + 1) / bays) * len;
      const y0 = Math.max(causewayY(s0), ground(s0, side * 0.9));
      const y1 = Math.max(causewayY(s1), ground(s1, side * 0.9));
      // the revetment holding the embankment
      const [ax, az] = beside(CAUSEWAY, s0, side);
      const [bx, bz] = beside(CAUSEWAY, s1, side);
      const [ox, oz] = beside(CAUSEWAY, s0, side * 1.45);
      const [qx, qz] = beside(CAUSEWAY, s1, side * 1.45);
      const low0 = Math.min(ground(s0, side * 1.5) - 0.5, y0 - 0.5);
      const low1 = Math.min(ground(s1, side * 1.5) - 0.5, y1 - 0.5);
      const a: Vec = [ox, low0, oz];
      const b: Vec = [qx, low1, qz];
      const c: Vec = [bx, y1 + 0.05, bz];
      const d: Vec = [ax, y0 + 0.05, az];
      if (side > 0) m.quad(a, b, c, d, STONE_DARK, MAT.stone, s0, 0, s1, 4, solid);
      else m.quad(b, a, d, c, STONE_DARK, MAT.stone, s1, 0, s0, 4, solid);
      // a low wall, breached here and there
      if (hash2(k, side > 0 ? 1 : 2, seed + 53) < 0.14) continue;
      const f = frameOn(CAUSEWAY, s, side);
      const hy = (y0 + y1) / 2;
      const hl = (s1 - s0) / 2;
      const tilt = (y1 - y0) / 2;
      const top = (x: number, z: number, up: number) => {
        const p = f.at(x, 0, z);
        return [p[0], hy + (x / hl) * tilt + up, p[2]] as Vec;
      };
      const t = 0.22;
      const h = 0.62;
      m.quad(
        top(-hl, t, -0.3),
        top(hl, t, -0.3),
        top(hl, t, h),
        top(-hl, t, h),
        STONE,
        MAT.stone,
        s0,
        0,
        s1,
        h,
        solid,
      );
      m.quad(
        top(hl, -t, -0.3),
        top(-hl, -t, -0.3),
        top(-hl, -t, h),
        top(hl, -t, h),
        STONE,
        MAT.stone,
        s1,
        0,
        s0,
        h,
        solid,
      );
      m.quad(
        top(-hl, t + 0.08, h),
        top(hl, t + 0.08, h),
        top(hl, -t - 0.08, h),
        top(-hl, -t - 0.08, h),
        STONE,
        MAT.stone,
        s0,
        0,
        s1,
        0.6,
        solid,
      );
      m.quad(top(hl, t, -0.3), top(hl, -t, -0.3), top(hl, -t, h), top(hl, t, h), STONE, MAT.stone);
      m.quad(top(-hl, -t, -0.3), top(-hl, t, -0.3), top(-hl, t, h), top(-hl, -t, h), STONE, MAT.stone);
    }
    // gate posts with brass caps
    for (let s = 12; s < len; s += 34) {
      const [x, z] = beside(CAUSEWAY, s, side);
      const y = Math.max(causewayY(s), ground(s, side * 0.9));
      const f = new Frame(x, z, frameYaw(CAUSEWAY, s));
      m.box(f, 0, y + 0.4, 0, 0.42, 1.0, 0.42, STONE, MAT.stone, FACE.ny, solid);
      m.box(f, 0, y + 1.48, 0, 0.52, 0.08, 0.52, STONE, MAT.stone);
      m.drum(f, 0, y + 1.56, 0, 0.26, 0.34, BRASS, MAT.metal, 8, 0.05);
    }
  }
}

// ---- the sea wall and its gates -----------------------------------------------------------------
const WALL_W = 7;

function seaWall(m: Mesher, solid: Solid, seed: number) {
  // the wall runs south to north; its distance along is found from z
  const line = WALL;
  const len = lengthOf(line);
  const sAtZ = (z: number) => {
    let lo = 0;
    let hi = len;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (pointAlong(line, mid)[1] > z) lo = mid;
      else hi = mid;
    }
    return lo;
  };
  const gateS0 = sAtZ(GATE.z1);
  const gateS1 = sAtZ(GATE.z0);
  const hw = WALL_W / 2;
  // the city rail stops where the Gatehouse's footbridge lands on the walkway
  const bridgeZ = DROWNED_LANDMARKS.find((l) => l.id === 'gatehouse')!.z;
  const gapS0 = sAtZ(bridgeZ + 1.6);
  const gapS1 = sAtZ(bridgeZ - 1.6);
  for (const [s0, s1] of [
    [0, gateS0],
    [gateS1, len],
  ]) {
    sweep(
      m,
      line,
      s0,
      s1,
      hw,
      -hw,
      () => -26,
      () => WALL_TOP,
      CONCRETE,
      MAT.concrete,
      solid,
      14,
    );
    // a batter course at the foot, a ledge under the walkway
    for (const side of [hw, -hw]) {
      const o = Math.sign(side);
      sweep(
        m,
        line,
        s0,
        s1,
        side + 0.5,
        side - 0.5,
        () => WALL_TOP - 1.3,
        () => WALL_TOP - 0.9,
        STONE,
        MAT.stone,
        undefined,
        14,
      );
      sweep(
        m,
        line,
        s0,
        s1,
        side + 0.9 * (o > 0 ? 1 : 0),
        side - 0.9 * (o < 0 ? 1 : 0),
        () => -26,
        () => -6,
        CONCRETE_DARK,
        MAT.concrete,
        solid,
        14,
      );
    }
    // the walkway's stone paving edge; sea parapet and city rail (the sea is west: left of travel going north)
    const sea = -hw + 0.35;
    const inner = hw - 0.35;
    for (let s = s0 + 0.5; s < s1 - 2; s += 2.6) {
      const k = Math.round(s / 2.6);
      const f = frameOn(line, s + 1, sea);
      if (hash2(k, 1, seed + 61) > 0.07)
        m.box(f, 0, WALL_TOP + 0.55, 0, 0.95, 0.55, 0.3, STONE, MAT.stone, FACE.ny);
      m.box(f, 1.3, WALL_TOP + 0.3, 0, 0.35, 0.3, 0.3, STONE, MAT.stone, FACE.ny);
      if (s + 2.3 > gapS0 && s - 0.3 < gapS1) continue;
      const g = frameOn(line, s + 1, inner);
      m.box(g, -1.2, WALL_TOP + 0.55, 0, 0.05, 0.55, 0.05, STEEL, MAT.metal);
      m.box(g, 0, WALL_TOP + 1.05, 0, 1.3, 0.04, 0.05, STEEL, MAT.metal);
    }
    sweep(
      m,
      line,
      s0,
      s1,
      sea + 0.3,
      sea - 0.3,
      () => WALL_TOP,
      () => WALL_TOP + 0.3,
      STONE_DARK,
      MAT.stone,
      solid,
      14,
    );
    const railAt = stations(line, 14).filter((s) => s > s0 && s < s1);
    const wallRail = (from: number, to: number) => {
      if (to - from < 0.05) return;
      const [ax, az] = beside(line, from, inner);
      const [bx, bz] = beside(line, to, inner);
      solid.quad([ax, WALL_TOP, az], [bx, WALL_TOP, bz], [bx, WALL_TOP + 1.1, bz], [ax, WALL_TOP + 1.1, az]);
    };
    for (let i = 0; i < railAt.length - 1; i++) {
      wallRail(railAt[i], Math.min(railAt[i + 1], gapS0));
      wallRail(Math.max(railAt[i], gapS1), railAt[i + 1]);
      const [cx, cz] = beside(line, railAt[i], sea);
      const [dx, dz] = beside(line, railAt[i + 1], sea);
      solid.quad([cx, WALL_TOP, cz], [dx, WALL_TOP, dz], [dx, WALL_TOP + 1.1, dz], [cx, WALL_TOP + 1.1, cz]);
    }
    // buttresses on the city side
    for (let s = s0 + 14; s < s1 - 8; s += 26) {
      const f = frameOn(line, s, hw);
      for (const [h, deep] of [
        [4.2, 0.9],
        [-2, 1.9],
        [-9, 3.0],
      ])
        m.box(
          f,
          0,
          (h - 26) / 2,
          -deep / 2,
          1.3,
          (h + 26) / 2,
          deep / 2,
          CONCRETE,
          MAT.concrete,
          FACE.ny,
          solid,
        );
    }
  }
  // the gate towers, and the two leaves swung half out to sea and left there
  for (const [s, into] of [
    [gateS0, 1],
    [gateS1, -1],
  ]) {
    const at = s - into * 7;
    const f = frameOn(line, at);
    m.box(f, 0, -6, 0, 7, 20, 7.5, STONE_DARK, MAT.concrete, FACE.ny, solid);
    // the tower itself, hollow to walk through along the wall
    for (const z of [-6, 6]) m.box(f, 0, 18.5, z, 6.4, 4.5, 1.2, STONE, MAT.brick, FACE.ny, solid);
    m.box(f, 0, 23.6, 0, 7.2, 0.6, 7.8, STONE, MAT.stone, 0);
    for (const x of [-6.6, 6.6])
      for (const z of [-7.2, 7.2]) m.box(f, x, 25.2, z, 0.6, 1.0, 0.6, STONE, MAT.stone, FACE.ny);
    for (const x of [-4, 0, 4])
      for (const z of [-7.25, 7.25]) m.box(f, x, 18.5, z, 0.9, 1.9, 0.05, BLACK, MAT.glass);
    m.drum(f, 0, 24.2, 0, 4.2, 3.6, RED_STEEL, MAT.metal, 8, 0.4);
    m.drum(f, 0, 27.6, 0, 0.5, 2.4, BRASS, MAT.metal, 8, 0.08);
    // the leaf: hinged at the gate's side, open toward the sea
    const [hx, hz] = beside(line, s, -hw);
    const open = Math.PI - into * 0.6;
    const leaf = new Frame(hx, hz, open);
    const span = (gateS1 - gateS0) / 2;
    const mid = span / 2;
    m.box(leaf, mid, -5, 0, span / 2, 15, 0.7, RED_STEEL, MAT.metal, FACE.ny, solid);
    for (let k = 0; k <= 4; k++)
      m.box(leaf, mid, -16 + k * 6.4, 0, span / 2 + 0.2, 0.45, 1.05, RUST, MAT.metal);
    for (let k = 0; k <= 5; k++) m.box(leaf, (k / 5) * span, -5, 0, 0.4, 15, 0.95, RUST, MAT.metal);
    m.box(leaf, mid, 10.3, 0, span / 2, 0.16, 1.1, STEEL, MAT.metal);
    m.drum(leaf, 0, -20, 0, 1.3, 31, STEEL, MAT.metal, 12);
  }
}

/** Everything built that is not a house. Adds itself to the physics world once. */
export function buildDrownedWorks(
  seed: number,
  terraform: TerraformUniform,
  physics: CityPhysics,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'drowned-works';
  const material = cityMaterial(terraform);
  const glows: Vec[] = [];
  const lit: Vec[] = [];
  const part = (name: string, shadows: boolean, fill: (m: Mesher, s: Solid) => void) => {
    const m = new Mesher();
    const s = new Solid();
    fill(m, s);
    const mesh = new THREE.Mesh(m.geometry(), material);
    mesh.name = name;
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    physics.setSolids(`works:${name}`, [s.data()]);
  };
  part('yard', true, (m, s) => yard(m, s, seed, glows, lit));
  part('viaduct', true, (m, s) => viaduct(m, s, seed));
  part('causeway', true, (m, s) => causeway(m, s, seed));
  part('seawall', false, (m, s) => seaWall(m, s, seed));

  // the lamp glass: dead ones dull, the crate's still lit
  const glass = (at: Vec[], mat: THREE.Material) => {
    const geo = new THREE.SphereGeometry(0.16, 10, 8);
    for (const p of at) {
      const bulb = new THREE.Mesh(geo, mat);
      bulb.position.set(p[0], p[1], p[2]);
      group.add(bulb);
    }
  };
  glass(glows, new THREE.MeshStandardMaterial({ color: 0x3a4648, roughness: 0.15, metalness: 0.4 }));
  glass(lit, new THREE.MeshStandardMaterial({ color: 0x2a1a08, emissive: 0xffc56a, emissiveIntensity: 3.2 }));
  // and it lights the crate, so the landing can be found at night
  for (const p of lit) {
    const light = new THREE.PointLight(0xffb45a, 40, 22, 2);
    light.position.set(p[0], p[1] - 0.25, p[2]);
    group.add(light);
  }
  return group;
}
