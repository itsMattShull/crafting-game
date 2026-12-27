/**
 * The Drowned City's shells and plank bridges (laid out in sim/drowned-city.ts), built from one small kit: window
 * bays with real reveals, sills and frames, plinths and cornices, parapets and pitched roofs, and what was left on
 * the roofs. The city is split into blocks of `CELL` metres. Every block is drawn all the time in a cheap form (flat
 * walls with painted windows); near the player it is swapped for the detailed one, built a building at a time so
 * walking never hitches, and given colliders so the roofs can be stood on.
 */
import * as THREE from 'three';
import { drownedCity, PLANK_W, STOREY, type Plank, type Shell } from '../sim/drowned-city';
import { hash2 } from '../sim/rng';
import { FACE, Frame, MAT, Mesher, Solid, cityMaterial, type Vec } from './drowned-kit';
import type { TerraformUniform } from './terrain';

const C = (hex: number) => new THREE.Color(hex);

const BRICKS = [0x8a4632, 0x9c5836, 0x743628, 0xa9743c, 0x70544a, 0x93603f].map(C);
const PLASTERS = [0x3f7e80, 0xc4963c, 0xb65c46, 0xd3c8aa, 0x7b9872, 0x587ca2, 0xc07888, 0x6e5f8a].map(C);
const CONCRETES = [0x8e8c84, 0x9d9588, 0x7b7f81, 0xa8a294].map(C);
const CURTAINS = [0x4e606a, 0x3f5a58, 0x6a6258, 0x55606e].map(C);
const DECOS = [0xa4744e, 0xb59a72, 0x86584a, 0x9a8a78].map(C);
const CLOTH = [0xb8463a, 0x2f7f86, 0xd2a63a, 0x4a6ea8, 0xd8d2c0, 0x6c8a4a].map(C);
const TRIM = C(0xc9c0aa);
const PLINTH = C(0x6e6b62);
const TAR = C(0x45423d);
const TILES = [0x8c4a36, 0x4c5863, 0x7a5a44, 0x9a5a34].map(C);
const METAL = C(0x8a8580);
const RED_STEEL = C(0x9c3b2a);
const BRASS = C(0xa4844a);
const WOOD = C(0x7a5c40);
const DARK = C(0x14120f);
const GLASS = C(0x1c2a30);
const DOORS = [0x3d5c4c, 0x5e3028, 0x2e4660, 0x6a5232].map(C);
const FRAMES = [0xd8d2c2, 0x35322c, 0x5a7a72, 0x7a3a2e].map(C);

interface WinStyle {
  bay: number;
  w: number;
  h: number;
  sill: number;
  depth: number;
  lintel: boolean;
  /** frame bars: 0 none, 1 cross */
  bars: number;
}
/** Window styles, in the order of the far facade shader (render/drowned-kit.ts). */
const WINDOWS: WinStyle[] = [
  { bay: 2.6, w: 1.1, h: 1.7, sill: 0.9, depth: 0.28, lintel: true, bars: 1 }, // brick
  { bay: 2.8, w: 1.2, h: 1.5, sill: 0.96, depth: 0.22, lintel: false, bars: 1 }, // plaster
  { bay: 3.0, w: 2.6, h: 1.32, sill: 1.08, depth: 0.2, lintel: false, bars: 1 }, // concrete ribbon
  { bay: 1.8, w: 1.66, h: 2.86, sill: 0.16, depth: 0.1, lintel: false, bars: 0 }, // glass curtain
  { bay: 3.2, w: 2.2, h: 1.98, sill: 0.7, depth: 0.45, lintel: false, bars: 1 }, // concrete frame
  { bay: 2.4, w: 1.2, h: 1.98, sill: 0.62, depth: 0.3, lintel: true, bars: 1 }, // brick tower
];

interface Face {
  /** origin and direction of the wall (local x, z), its outward normal and length */
  ox: number;
  oz: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  len: number;
  /** the box face turned to the wall, never seen */
  inner: number;
}
const facesOf = (w: number, d: number): Face[] => [
  { ox: -w / 2, oz: d / 2, tx: 1, tz: 0, nx: 0, nz: 1, len: w, inner: FACE.nz },
  { ox: w / 2, oz: d / 2, tx: 0, tz: -1, nx: 1, nz: 0, len: d, inner: FACE.nx },
  { ox: w / 2, oz: -d / 2, tx: -1, tz: 0, nx: 0, nz: -1, len: w, inner: FACE.pz },
  { ox: -w / 2, oz: -d / 2, tx: 0, tz: 1, nx: -1, nz: 0, len: d, inner: FACE.px },
];

/** What one shell looks like, worked out once so the near and far forms agree. */
function plan(s: Shell, seed: number) {
  let n = 0;
  const rnd = () => hash2(s.id, n++, seed + 911);
  const style = s.tower
    ? s.style < 0.4
      ? 3
      : s.style < 0.72
        ? 4
        : 5
    : s.style < 0.45
      ? 0
      : s.style < 0.8
        ? 1
        : 2;
  const palette = [BRICKS, PLASTERS, CONCRETES, CURTAINS, CONCRETES, DECOS][style];
  const wall = palette[Math.floor(s.tint * palette.length) % palette.length];
  const trim = style === 3 ? METAL : style === 2 || style === 4 ? CONCRETES[3] : TRIM;
  const frame = FRAMES[Math.floor(rnd() * FRAMES.length)];
  const tile = TILES[Math.floor(rnd() * TILES.length)];
  const flat = s.roof === 'flat';
  const ax = s.w / 2 - 2.2;
  const az = s.d / 2 - 2.2;
  const room = flat && ax > 0.4 && az > 0.4;
  const sx = rnd() < 0.5 ? -1 : 1;
  const sz = rnd() < 0.5 ? -1 : 1;
  const hut = room && rnd() < 0.8 ? { x: sx * ax * 0.72, z: sz * az * 0.72 } : null;
  const tank =
    room && s.w > 8 && rnd() < (s.district === 'lowmarket' ? 0.45 : 0.28)
      ? { x: -sx * ax * 0.7, z: -sz * az * 0.7, wood: rnd() < 0.6 }
      : null;
  const setback =
    s.tower && style === 5 && s.clutter < 0.75
      ? { w: s.w * 0.62, d: s.d * 0.62, h: STOREY * (2 + Math.floor(rnd() * 3)) }
      : null;
  const mast = s.tower && !setback && rnd() < 0.3 ? 6 + rnd() * 9 : 0;
  return { style, wall, trim, frame, tile, rnd, hut, tank, setback, mast, ax, az, room };
}
type Plan = ReturnType<typeof plan>;

/** Gable height over a span. */
const pitch = (span: number) => Math.min(2.8, span * 0.24);

/** Drawing helpers bound to one shell's wall face. */
function onFace(m: Mesher, f: Frame, face: Face, uOff: number) {
  const at = (u: number, y: number, out = 0): Vec =>
    f.at(face.ox + face.tx * u + face.nx * out, y, face.oz + face.tz * u + face.nz * out);
  return {
    at,
    /** a panel parallel to the wall */
    panel(u0: number, u1: number, y0: number, y1: number, col: THREE.Color, mat: number, out = 0) {
      m.quad(
        at(u0, y0, out),
        at(u1, y0, out),
        at(u1, y1, out),
        at(u0, y1, out),
        col,
        mat,
        uOff + u0,
        y0,
        uOff + u1,
        y1,
      );
    },
    /** a solid strip standing off the wall: centre along it, height and distance out, with half sizes */
    block(
      u: number,
      y: number,
      out: number,
      hu: number,
      hy: number,
      ho: number,
      col: THREE.Color,
      mat: number,
    ) {
      const along = face.tx !== 0;
      m.box(
        f,
        face.ox + face.tx * u + face.nx * out,
        y,
        face.oz + face.tz * u + face.nz * out,
        along ? hu : ho,
        hy,
        along ? ho : hu,
        col,
        mat,
        face.inner,
      );
    },
  };
}
type FaceTools = ReturnType<typeof onFace>;

/** The four sides of an opening, from the wall face back to `depth`. */
function reveals(
  m: Mesher,
  w: FaceTools,
  u0: number,
  u1: number,
  y0: number,
  y1: number,
  depth: number,
  col: THREE.Color,
  mat: number,
) {
  const a = w.at;
  const b = -depth;
  m.quad(a(u0, y0), a(u0, y0, b), a(u0, y1, b), a(u0, y1), col, mat, 0, y0, depth, y1);
  m.quad(a(u1, y0, b), a(u1, y0), a(u1, y1), a(u1, y1, b), col, mat, 0, y0, depth, y1);
  m.quad(a(u0, y0), a(u1, y0), a(u1, y0, b), a(u0, y0, b), col, mat, u0, 0, u1, depth);
  m.quad(a(u0, y1, b), a(u1, y1, b), a(u1, y1), a(u0, y1), col, mat, u0, 0, u1, depth);
}

/** What stands in an opening: glass with its bars, boards, or a black hole where the pane is gone. */
function pane(
  w: FaceTools,
  p: Plan,
  st: WinStyle,
  u0: number,
  u1: number,
  y0: number,
  y1: number,
  detail: boolean,
) {
  const back = -st.depth;
  const roll = p.rnd();
  const boarded = st !== WINDOWS[3] && roll < 0.1;
  const broken = !boarded && roll < 0.26;
  if (boarded) {
    w.panel(u0, u1, y0, y1, DARK, MAT.flat, back);
    const n = 3;
    for (let i = 0; i < n; i++) {
      const yy = y0 + ((i + 0.5) / n) * (y1 - y0) + (p.rnd() - 0.5) * 0.12;
      w.block((u0 + u1) / 2, yy, back + 0.05, (u1 - u0) / 2, 0.11, 0.025, WOOD, MAT.wood);
    }
    return;
  }
  w.panel(u0, u1, y0, y1, broken ? DARK : GLASS, broken ? MAT.flat : MAT.glass, back);
  if (!detail) return;
  const f = st === WINDOWS[3] ? METAL : p.frame;
  const fm = st === WINDOWS[3] ? MAT.metal : MAT.wood;
  const t = 0.07;
  const o = back + 0.035;
  w.panel(u0, u1, y0, y0 + t, f, fm, o);
  w.panel(u0, u1, y1 - t, y1, f, fm, o);
  w.panel(u0, u0 + t, y0 + t, y1 - t, f, fm, o);
  w.panel(u1 - t, u1, y0 + t, y1 - t, f, fm, o);
  if (!st.bars) return;
  const mid = (u0 + u1) / 2;
  w.panel(mid - t / 2, mid + t / 2, y0 + t, y1 - t, f, fm, o);
  if (!broken) {
    const ty = y0 + (y1 - y0) * 0.66;
    w.panel(u0 + t, mid - t / 2, ty, ty + t * 0.8, f, fm, o);
    w.panel(mid + t / 2, u1 - t, ty, ty + t * 0.8, f, fm, o);
  }
}

/** One storey of one bay: the wall round the opening, and the opening. */
function bay(
  m: Mesher,
  w: FaceTools,
  p: Plan,
  st: WinStyle,
  b0: number,
  b1: number,
  floor: number,
  o: { u0: number; u1: number; y0: number; y1: number; depth: number },
  wallMat: number,
) {
  const { u0, u1, y0, y1 } = o;
  const top = floor + STOREY;
  if (y0 > floor) w.panel(b0, b1, floor, y0, p.wall, wallMat);
  if (y1 < top) w.panel(b0, b1, y1, top, p.wall, wallMat);
  if (u0 > b0) w.panel(b0, u0, y0, y1, p.wall, wallMat);
  if (u1 < b1) w.panel(u1, b1, y0, y1, p.wall, wallMat);
  reveals(
    m,
    w,
    u0,
    u1,
    y0,
    y1,
    o.depth,
    st === WINDOWS[0] || st === WINDOWS[5] ? p.wall : p.trim,
    st === WINDOWS[0] || st === WINDOWS[5] ? MAT.brick : MAT.stone,
  );
}

/** The curtain-wall styles are frames and glass; the rest are masonry with holes. */
const wallMatOf = (style: number) =>
  [MAT.brick, MAT.plaster, MAT.concrete, MAT.metal, MAT.concrete, MAT.brick][style];

/** The detailed form of one shell. */
function nearShell(s: Shell, seed: number, m: Mesher) {
  const p = plan(s, seed);
  const f = new Frame(s.x, s.z, s.rot, s.base, s.leanX, s.leanZ);
  const st = WINDOWS[p.style];
  const wallMat = wallMatOf(p.style);
  const faces = facesOf(s.w, s.d);
  const doorFace = Math.floor(p.rnd() * 4);
  const shops = !s.tower && s.district === 'lowmarket' && p.rnd() < 0.55;
  const balconies = p.style === 1 || (p.style === 0 && p.rnd() < 0.3);
  const margin = p.style === 3 ? 0.25 : 0.55;

  faces.forEach((face, fi) => {
    const w = onFace(m, f, face, fi * 97);
    const usable = face.len - margin * 2;
    const bays = Math.max(1, Math.floor(usable / st.bay));
    const bw = usable / bays;
    const doorBay = fi === doorFace ? Math.floor(p.rnd() * bays) : -1;
    // the plinth, down into the ground
    w.panel(0, face.len, s.base - 4, s.base + 0.4, PLINTH, MAT.concrete, 0.07);
    m.quad(
      w.at(0, s.base + 0.4, 0.07),
      w.at(face.len, s.base + 0.4, 0.07),
      w.at(face.len, s.base + 0.4),
      w.at(0, s.base + 0.4),
      PLINTH,
      MAT.stone,
      0,
      0,
      face.len,
      0.07,
    );
    // solid corners
    w.panel(0, margin, s.base, s.roofY, p.wall, wallMat);
    w.panel(face.len - margin, face.len, s.base, s.roofY, p.wall, wallMat);
    for (let k = 0; k < s.storeys; k++) {
      const floor = s.base + k * STOREY;
      const detail = k < 9;
      for (let i = 0; i < bays; i++) {
        const b0 = margin + i * bw;
        const b1 = b0 + bw;
        const uc = (b0 + b1) / 2;
        const ww = Math.min(st.w, bw - 0.14);
        if (k === 0 && i === doorBay) {
          // the way in, long since shut
          const o = { u0: uc - 0.65, u1: uc + 0.65, y0: floor + 0.4, y1: floor + 2.75, depth: 0.4 };
          bay(m, w, p, st, b0, b1, floor, o, wallMat);
          w.panel(o.u0, o.u1, o.y0, o.y1, DOORS[Math.floor(p.rnd() * DOORS.length)], MAT.wood, -o.depth);
          w.block(uc + 0.4, floor + 1.45, -o.depth + 0.06, 0.04, 0.04, 0.04, BRASS, MAT.metal);
          w.block(uc, o.y1 + 0.12, 0.1, 0.85, 0.08, 0.12, p.trim, MAT.stone);
          continue;
        }
        if (k === 0 && shops) {
          const o = { u0: b0 + 0.18, u1: b1 - 0.18, y0: floor + 0.4, y1: floor + 2.55, depth: 0.45 };
          bay(m, w, p, st, b0, b1, floor, o, wallMat);
          pane(w, p, st, o.u0, o.u1, o.y0, o.y1, true);
          if (p.rnd() < 0.45) {
            const cloth = CLOTH[Math.floor(p.rnd() * CLOTH.length)];
            const a = w.at(o.u0 - 0.1, floor + 2.55, 0.95);
            const b = w.at(o.u1 + 0.1, floor + 2.55, 0.95);
            const c = w.at(o.u1 + 0.1, floor + 2.95, 0.02);
            const d = w.at(o.u0 - 0.1, floor + 2.95, 0.02);
            m.quad(a, b, c, d, cloth, MAT.flat);
            m.quad(b, a, d, c, cloth, MAT.flat);
          } else w.block(uc, floor + 2.82, 0.07, bw / 2 - 0.2, 0.17, 0.05, p.frame, MAT.wood);
          continue;
        }
        const o = {
          u0: uc - ww / 2,
          u1: uc + ww / 2,
          y0: floor + st.sill,
          y1: floor + st.sill + st.h,
          depth: st.depth,
        };
        bay(m, w, p, st, b0, b1, floor, o, wallMat);
        pane(w, p, st, o.u0, o.u1, o.y0, o.y1, detail);
        if (!detail || p.style === 3) continue;
        const balcony = balconies && k > 0 && k < 6 && (fi & 1) === 0 && p.rnd() < 0.14;
        if (balcony) {
          const hu = ww / 2 + 0.35;
          w.block(uc, o.y0 - 0.55, 0.45, hu, 0.07, 0.45, PLINTH, MAT.concrete);
          w.block(uc, o.y0 + 0.42, 0.86, hu, 0.025, 0.025, RED_STEEL, MAT.metal);
          for (let r = 0; r <= 6; r++)
            w.block(uc - hu + (r / 6) * hu * 2, o.y0 - 0.06, 0.86, 0.018, 0.48, 0.018, RED_STEEL, MAT.metal);
          if (p.rnd() < 0.5) w.block(uc - hu * 0.5, o.y0 - 0.28, 0.55, 0.22, 0.2, 0.2, CLOTH[1], MAT.flat);
          continue;
        }
        w.block(uc, o.y0 - 0.06, 0.05, ww / 2 + 0.12, 0.06, 0.09, p.trim, MAT.stone);
        if (st.lintel) w.block(uc, o.y1 + 0.1, 0.03, ww / 2 + 0.14, 0.1, 0.04, p.trim, MAT.stone);
      }
    }
    // the floor bands of a tower, or the ledge over a ground floor
    if (p.style === 3 || p.style === 4) {
      for (let k = 1; k < s.storeys; k += p.style === 3 ? 1 : 4)
        w.block(
          face.len / 2,
          s.base + k * STOREY,
          0.03,
          face.len / 2,
          0.07,
          0.06,
          p.trim,
          p.style === 3 ? MAT.metal : MAT.concrete,
        );
      // piers running the height of the frame
      for (let i = 0; i <= bays; i += p.style === 3 ? 3 : 1) {
        const u = margin + i * bw;
        const hu = p.style === 3 ? 0.05 : 0.2;
        w.block(
          Math.min(face.len - hu, Math.max(hu, u)),
          (s.base + s.roofY) / 2,
          0.06,
          hu,
          (s.roofY - s.base) / 2,
          0.12,
          p.trim,
          p.style === 3 ? MAT.metal : MAT.concrete,
        );
      }
    } else {
      w.block(face.len / 2, s.base + STOREY + 0.02, 0.05, face.len / 2, 0.09, 0.07, p.trim, MAT.stone);
      if (p.style === 5)
        for (const u of [0.28, face.len - 0.28])
          w.block(u, (s.base + s.roofY) / 2, 0.08, 0.28, (s.roofY - s.base) / 2, 0.1, p.wall, MAT.brick);
    }
    // cornice, and a downpipe on one corner
    w.block(
      face.len / 2,
      s.roofY - 0.14,
      0.1,
      face.len / 2 + (fi & 1 ? 0 : 0.2),
      0.12,
      0.12,
      p.trim,
      MAT.stone,
    );
    if (!s.tower && fi === (doorFace + 1) % 4)
      w.block(
        face.len - 0.18,
        (s.base + s.roofY) / 2,
        0.12,
        0.06,
        (s.roofY - s.base) / 2,
        0.06,
        METAL,
        MAT.metal,
      );
  });

  roof(s, p, f, m, true);
}

/** Roof surface, parapet or gable, and what stands on it. `detail` false leaves out the small things. */
function roof(s: Shell, p: Plan, f: Frame, m: Mesher, detail: boolean) {
  const y = s.roofY;
  const hw = s.w / 2;
  const hd = s.d / 2;
  if (s.roof === 'gable') {
    gable(s, p, m, detail);
    return;
  }
  m.quad(
    f.at(-hw, y, hd),
    f.at(hw, y, hd),
    f.at(hw, y, -hd),
    f.at(-hw, y, -hd),
    TAR,
    MAT.tar,
    -hw,
    -hd,
    hw,
    hd,
  );
  if (detail) {
    facesOf(s.w, s.d).forEach((face, fi) => {
      const w = onFace(m, f, face, fi * 97);
      const half = face.len / 2 - (fi & 1 ? 0.3 : 0);
      w.block(face.len / 2, y + 0.1, -0.14, half, 0.1, 0.14, p.wall, wallMatOf(p.style));
      // the coping has fallen away here and there
      if (p.rnd() < 0.82) w.block(face.len / 2, y + 0.23, -0.12, half + 0.05, 0.035, 0.2, p.trim, MAT.stone);
      // the back of a parapet faces the roof
      w.panel(face.len - 0.02, 0.02, y, y + 0.2, p.wall, wallMatOf(p.style), -0.28);
    });
  } else {
    // only the parapet's line, so far roofs keep their edge
    facesOf(s.w, s.d).forEach((face, fi) => {
      onFace(m, f, face, fi * 97).panel(0, face.len, y, y + 0.27, p.trim, MAT.stone);
    });
  }
  if (p.hut) {
    const { x, z } = p.hut;
    m.box(f, x, y + 1.15, z, 1.25, 1.15, 1.25, p.wall, wallMatOf(p.style === 3 ? 4 : p.style), FACE.ny);
    m.box(f, x, y + 2.37, z, 1.4, 0.07, 1.4, TAR, MAT.tar, FACE.ny);
    if (detail) {
      const dz = x > 0 ? -1 : 1;
      m.box(f, x + dz * 1.27, y + 0.95, z, 0.03, 0.95, 0.45, DOORS[1], MAT.wood);
    }
  }
  if (p.tank) {
    const { x, z, wood } = p.tank;
    for (const [ox, oz] of [
      [-0.7, -0.7],
      [0.7, -0.7],
      [-0.7, 0.7],
      [0.7, 0.7],
    ])
      m.box(f, x + ox, y + 0.6, z + oz, 0.08, 0.6, 0.08, METAL, MAT.metal, FACE.ny);
    m.drum(f, x, y + 1.2, z, 1.1, 1.7, wood ? WOOD : RED_STEEL, wood ? MAT.wood : MAT.metal, detail ? 12 : 6);
    m.drum(f, x, y + 2.9, z, 1.2, 0.55, METAL, MAT.metal, detail ? 12 : 6, 0.1);
    if (detail) for (const h of [1.45, 2.55]) m.drum(f, x, y + h, z, 1.13, 0.08, METAL, MAT.metal, 12);
  }
  if (p.setback) {
    const { w, d, h } = p.setback;
    for (const [fi, face] of facesOf(w, d).entries()) {
      const bays = Math.max(1, Math.round(face.len / 2.4));
      const t = onFace(m, f, face, 0);
      m.quad(
        t.at(0, y),
        t.at(face.len, y),
        t.at(face.len, y + h),
        t.at(0, y + h),
        p.wall,
        MAT.facade + 5,
        0,
        0,
        bays,
        h / STOREY,
      );
      if (detail)
        t.block(
          face.len / 2,
          y + h - 0.12,
          0.08,
          face.len / 2 + (fi & 1 ? 0 : 0.16),
          0.12,
          0.1,
          p.trim,
          MAT.stone,
        );
    }
    m.quad(
      f.at(-w / 2, y + h, d / 2),
      f.at(w / 2, y + h, d / 2),
      f.at(w / 2, y + h, -d / 2),
      f.at(-w / 2, y + h, -d / 2),
      TAR,
      MAT.tar,
    );
    // a brass-capped spire
    m.drum(f, 0, y + h, 0, Math.min(w, d) * 0.22, 3.2, BRASS, MAT.metal, 8, 0.15);
    m.box(f, 0, y + h + 6, 0, 0.09, 3, 0.09, METAL, MAT.metal);
  }
  if (p.mast) {
    m.box(f, 0, y + p.mast / 2, 0, 0.14, p.mast / 2, 0.14, RED_STEEL, MAT.metal);
    for (let k = 1; k <= 3; k++)
      m.box(f, 0, y + (p.mast * k) / 3.4, 0, 1.3 - k * 0.3, 0.035, 0.035, METAL, MAT.metal);
  }
  if (!detail || !p.room) return;
  const { ax, az, rnd } = p;
  const spot = (): [number, number] => [(rnd() * 2 - 1) * ax, (rnd() * 2 - 1) * az];
  const clear = (x: number, z: number) =>
    (!p.hut || Math.hypot(x - p.hut.x, z - p.hut.z) > 2.2) &&
    (!p.tank || Math.hypot(x - p.tank.x, z - p.tank.z) > 1.8);
  const chimneys = s.tower ? 0 : Math.floor(rnd() * 3);
  for (let i = 0; i < chimneys; i++) {
    const [x, z] = spot();
    if (!clear(x, z)) continue;
    m.box(f, x, y + 0.75, z, 0.34, 0.75, 0.52, BRICKS[2], MAT.brick, FACE.ny);
    m.box(f, x, y + 1.55, z, 0.44, 0.07, 0.62, TRIM, MAT.stone);
    for (const o of [-0.24, 0.24]) m.drum(f, x, y + 1.62, z + o, 0.13, 0.32, BRICKS[1], MAT.tile, 7);
  }
  const vents = Math.floor(rnd() * 4) + (s.tower ? 3 : 0);
  for (let i = 0; i < vents; i++) {
    const [x, z] = spot();
    if (!clear(x, z)) continue;
    if (rnd() < 0.5) {
      m.box(f, x, y + 0.38, z, 0.65, 0.36, 0.46, METAL, MAT.metal, FACE.ny);
      m.drum(f, x, y + 0.74, z, 0.28, 0.08, DARK, MAT.flat, 9);
    } else {
      m.drum(f, x, y, z, 0.14, 0.7, METAL, MAT.metal, 7);
      m.drum(f, x, y + 0.7, z, 0.28, 0.16, METAL, MAT.metal, 7, 0.06);
    }
  }
  if (rnd() < 0.3) {
    const [x, z] = spot();
    m.box(f, x, y + 1.6, z, 0.035, 1.6, 0.035, METAL, MAT.metal);
    for (let k = 0; k < 4; k++)
      m.box(f, x, y + 2.2 + k * 0.3, z, 0.45 - k * 0.07, 0.018, 0.018, METAL, MAT.metal);
  }
  // washing still out on the line
  if (s.district === 'lowmarket' && rnd() < 0.5 && ax > 1.5) {
    const z = (rnd() * 2 - 1) * az * 0.5;
    for (const x of [-ax, ax]) m.box(f, x, y + 1, z, 0.05, 1, 0.05, WOOD, MAT.wood);
    m.box(f, 0, y + 1.92, z, ax, 0.012, 0.012, DARK, MAT.flat);
    let x = -ax + 0.4;
    while (x < ax - 0.9) {
      const wide = 0.45 + rnd() * 0.6;
      const drop = 0.5 + rnd() * 0.65;
      const sway = (rnd() - 0.5) * 0.3;
      const cloth = CLOTH[Math.floor(rnd() * CLOTH.length)];
      const a = f.at(x, y + 1.9 - drop, z + sway);
      const b = f.at(x + wide, y + 1.9 - drop, z + sway * 0.6);
      const c = f.at(x + wide, y + 1.9, z);
      const d = f.at(x, y + 1.9, z);
      m.quad(a, b, c, d, cloth, MAT.flat);
      m.quad(b, a, d, c, cloth, MAT.flat);
      x += wide + 0.25 + rnd() * 0.7;
    }
  }
}

/** The frame a gable is drawn in: ridge along local x, `w` long, `d` across. */
function gableFrame(s: Shell) {
  const swap = s.d > s.w;
  return {
    f: new Frame(s.x, s.z, s.rot + (swap ? Math.PI / 2 : 0), s.base),
    w: swap ? s.d : s.w,
    d: swap ? s.w : s.d,
  };
}

function gable(s: Shell, p: Plan, m: Mesher, detail: boolean) {
  const { f, w, d } = gableFrame(s);
  const y = s.roofY;
  const h = pitch(d);
  const o = 0.4;
  const hw = w / 2;
  const hd = d / 2;
  const slant = Math.hypot(hd + o, h);
  // the slates are gone from one stretch of some roofs
  const hole = p.rnd() < 0.28 ? Math.floor(p.rnd() * 6) : -1;
  const cuts = [0, 0.32, 0.68, 1];
  for (let side = 0; side < 2; side++) {
    const sg = side ? -1 : 1;
    for (let i = 0; i < 3; i++) {
      const x0 = sg * (-hw - o + cuts[i] * (w + o * 2));
      const x1 = sg * (-hw - o + cuts[i + 1] * (w + o * 2));
      const eave = y - (h * o) / hd;
      const a = f.at(x0, eave, sg * (hd + o));
      const b = f.at(x1, eave, sg * (hd + o));
      const c = f.at(x1, y + h, 0);
      const e = f.at(x0, y + h, 0);
      if (hole === side * 3 + i) {
        if (!detail) m.quad(a, b, c, e, DARK, MAT.flat);
        else
          for (let r = 0; r <= 4; r++) {
            const x = x0 + ((x1 - x0) * r) / 4;
            const p0 = f.at(x - 0.07, eave, sg * (hd + o));
            const p1 = f.at(x + 0.07, eave, sg * (hd + o));
            const p2 = f.at(x + 0.07, y + h, 0);
            const p3 = f.at(x - 0.07, y + h, 0);
            if (sg > 0) m.quad(p0, p1, p2, p3, WOOD, MAT.wood);
            else m.quad(p1, p0, p3, p2, WOOD, MAT.wood);
            m.quad(p3, p2, p1, p0, WOOD, MAT.wood);
          }
        continue;
      }
      m.quad(a, b, c, e, p.tile, MAT.tile, x0, 0, x1, slant);
      // the underside, seen through a hole
      if (detail && hole >= 0) m.quad(b, a, e, c, WOOD, MAT.wood, x1, 0, x0, slant);
    }
  }
  const wm = wallMatOf(p.style);
  for (const sg of [1, -1]) {
    m.tri(f.at(sg * hw, y, sg * hd), f.at(sg * hw, y, -sg * hd), f.at(sg * hw, y + h, 0), p.wall, wm, [
      0,
      y,
      d,
      y,
      d / 2,
      y + h,
    ]);
  }
  // the floor of the loft, seen through a hole
  if (detail && hole >= 0)
    m.quad(
      f.at(-hw, y, hd),
      f.at(hw, y, hd),
      f.at(hw, y, -hd),
      f.at(-hw, y, -hd),
      WOOD,
      MAT.wood,
      -hw,
      -hd,
      hw,
      hd,
    );
  if (!detail) return;
  m.box(f, 0, y + h + 0.04, 0, hw + o, 0.07, 0.14, p.tile, MAT.tile);
  const n = Math.floor(p.rnd() * 3);
  for (let i = 0; i < n; i++) {
    const x = (p.rnd() * 2 - 1) * (hw - 1);
    m.box(f, x, y + h, 0, 0.3, 0.85, 0.45, BRICKS[2], MAT.brick, FACE.ny);
    m.box(f, x, y + h + 0.9, 0, 0.4, 0.07, 0.55, TRIM, MAT.stone);
  }
}

/** The cheap form: flat walls with painted windows, and the roof's outline. */
function farShell(s: Shell, seed: number, m: Mesher) {
  const p = plan(s, seed);
  const f = new Frame(s.x, s.z, s.rot, s.base, s.leanX, s.leanZ);
  const st = WINDOWS[p.style];
  const margin = p.style === 3 ? 0.25 : 0.55;
  const top = s.storeys;
  facesOf(s.w, s.d).forEach((face, fi) => {
    const w = onFace(m, f, face, fi * 97);
    const bays = Math.max(1, Math.floor((face.len - margin * 2) / st.bay));
    w.panel(0, face.len, s.base - 4, s.base, PLINTH, MAT.concrete);
    w.panel(0, margin, s.base, s.roofY, p.wall, wallMatOf(p.style));
    w.panel(face.len - margin, face.len, s.base, s.roofY, p.wall, wallMatOf(p.style));
    m.quad(
      w.at(margin, s.base),
      w.at(face.len - margin, s.base),
      w.at(face.len - margin, s.roofY),
      w.at(margin, s.roofY),
      p.wall,
      MAT.facade + p.style,
      0,
      0,
      bays,
      top,
    );
  });
  roof(s, p, f, m, false);
}

/** Walls, roof and what can be bumped into on it. */
function shellSolid(s: Shell, seed: number, solid: Solid) {
  const p = plan(s, seed);
  const f = new Frame(s.x, s.z, s.rot, s.base, s.leanX, s.leanZ);
  const y = s.roofY;
  const hw = s.w / 2;
  const hd = s.d / 2;
  for (const face of facesOf(s.w, s.d)) {
    const at = (u: number, yy: number) => f.at(face.ox + face.tx * u, yy, face.oz + face.tz * u);
    solid.quad(at(0, s.base - 4), at(face.len, s.base - 4), at(face.len, y), at(0, y));
  }
  const top = (x0: number, x1: number, z0: number, z1: number, h: number) =>
    solid.quad(f.at(x0, h, z1), f.at(x1, h, z1), f.at(x1, h, z0), f.at(x0, h, z0));
  const block = (x: number, z: number, hx: number, hz: number, h: number) => {
    const c = [
      [x - hx, z + hz],
      [x + hx, z + hz],
      [x + hx, z - hz],
      [x - hx, z - hz],
    ];
    for (let i = 0; i < 4; i++) {
      const [ax, az] = c[i];
      const [bx, bz] = c[(i + 1) % 4];
      solid.quad(f.at(ax, y, az), f.at(bx, y, bz), f.at(bx, y + h, bz), f.at(ax, y + h, az));
    }
    top(x - hx, x + hx, z - hz, z + hz, y + h);
  };
  if (s.roof === 'gable') {
    const g = gableFrame(s);
    const h = pitch(g.d);
    for (const sg of [1, -1]) {
      solid.quad(
        g.f.at(sg * (-g.w / 2), y, (sg * g.d) / 2),
        g.f.at(sg * (g.w / 2), y, (sg * g.d) / 2),
        g.f.at(sg * (g.w / 2), y + h, 0),
        g.f.at(sg * (-g.w / 2), y + h, 0),
      );
      solid.quad(
        g.f.at((sg * g.w) / 2, y, (sg * g.d) / 2),
        g.f.at((sg * g.w) / 2, y, (-sg * g.d) / 2),
        g.f.at((sg * g.w) / 2, y + h, 0),
        g.f.at((sg * g.w) / 2, y + h, 0),
      );
    }
    return;
  }
  top(-hw, hw, -hd, hd, y);
  // a parapet low enough to step over
  block(0, hd - 0.14, hw, 0.14, 0.26);
  block(0, -hd + 0.14, hw, 0.14, 0.26);
  block(hw - 0.14, 0, 0.14, hd - 0.28, 0.26);
  block(-hw + 0.14, 0, 0.14, hd - 0.28, 0.26);
  if (p.hut) block(p.hut.x, p.hut.z, 1.25, 1.25, 2.44);
  if (p.tank) block(p.tank.x, p.tank.z, 0.95, 0.95, 2.9);
  if (p.setback) block(0, 0, p.setback.w / 2, p.setback.d / 2, p.setback.h);
}

/** How high a plank's deck rides above the roofs it rests on: over the parapet. */
const PLANK_LIFT = 0.31;

function plankParts(k: Plank) {
  const dx = k.bx - k.ax;
  const dz = k.bz - k.az;
  const len = Math.hypot(dx, dz);
  const tx = dx / len;
  const tz = dz / len;
  // a little past each end, so the boards lie on the roof
  const at = (s: number, side: number, lift: number): Vec => {
    const t = s / len;
    return [
      k.ax + tx * s - tz * side,
      k.ay + (k.by - k.ay) * t + PLANK_LIFT + lift,
      k.az + tz * s + tx * side,
    ];
  };
  return { len, at };
}

function plankMesh(k: Plank, m: Mesher) {
  const { len, at } = plankParts(k);
  const half = PLANK_W / 2;
  const boards = 4;
  for (let i = 0; i < boards; i++) {
    const s0 = -half + (i / boards) * PLANK_W + 0.012;
    const s1 = -half + ((i + 1) / boards) * PLANK_W - 0.012;
    const e0 = -0.2 - hash2(i, Math.round(k.ax * 7), 41) * 0.3;
    const e1 = len + 0.2 + hash2(i, Math.round(k.bz * 7), 43) * 0.3;
    m.quad(at(e0, s0, 0), at(e0, s1, 0), at(e1, s1, 0), at(e1, s0, 0), WOOD, MAT.wood, s0, e0, s1, e1);
    m.quad(
      at(e0, s1, -0.07),
      at(e0, s0, -0.07),
      at(e1, s0, -0.07),
      at(e1, s1, -0.07),
      WOOD,
      MAT.wood,
      s1,
      e0,
      s0,
      e1,
    );
    m.quad(
      at(e0, s0, -0.07),
      at(e0, s0, 0),
      at(e1, s0, 0),
      at(e1, s0, -0.07),
      WOOD,
      MAT.wood,
      0,
      e0,
      0.07,
      e1,
    );
    m.quad(
      at(e0, s1, 0),
      at(e0, s1, -0.07),
      at(e1, s1, -0.07),
      at(e1, s1, 0),
      WOOD,
      MAT.wood,
      0,
      e0,
      0.07,
      e1,
    );
  }
  // battens nailed across underneath
  for (const s of [0.4, len - 0.4])
    m.quad(
      at(s - 0.08, -half, 0.012),
      at(s - 0.08, half, 0.012),
      at(s + 0.08, half, 0.012),
      at(s + 0.08, -half, 0.012),
      WOOD,
      MAT.wood,
      0,
      0,
      PLANK_W,
      0.16,
    );
}

function plankSolid(k: Plank, solid: Solid) {
  const { len, at } = plankParts(k);
  const half = PLANK_W / 2;
  solid.quad(at(-0.3, -half, 0), at(-0.3, half, 0), at(len + 0.3, half, 0), at(len + 0.3, -half, 0));
}

// ---- blocks of the city and their detail --------------------------------------------------------
const CELL = 112;

interface Cell {
  key: string;
  shells: Shell[];
  planks: Plank[];
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  far: THREE.Mesh;
  near: THREE.Group | null;
  solid: boolean;
}

/** What the city needs from the physics world. */
export interface CityPhysics {
  setSolids(key: string, solids: { positions: Float32Array; indices: Uint32Array }[]): void;
  clearSolids(key: string): void;
}

export class DrownedCity {
  readonly group = new THREE.Group();
  private readonly cells: Cell[] = [];
  private readonly material: THREE.MeshStandardMaterial;
  private job: { cell: Cell; steps: Generator<void, THREE.Group> } | null = null;
  /** metres from a block's edge within which it is drawn in detail */
  nearRadius = 80;

  constructor(
    private readonly seed: number,
    terraform: TerraformUniform,
    private readonly physics: CityPhysics,
  ) {
    this.group.name = 'drowned-city';
    this.material = cityMaterial(terraform);
    const city = drownedCity(seed);
    const by = new Map<string, { shells: Shell[]; planks: Plank[] }>();
    const slot = (x: number, z: number) => {
      const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
      let c = by.get(key);
      if (!c) by.set(key, (c = { shells: [], planks: [] }));
      return c;
    };
    for (const s of city.shells) slot(s.x, s.z).shells.push(s);
    for (const k of city.planks) slot((k.ax + k.bx) / 2, (k.az + k.bz) / 2).planks.push(k);
    for (const [key, c] of by) {
      const mesher = new Mesher();
      for (const s of c.shells) farShell(s, seed, mesher);
      for (const k of c.planks) plankMesh(k, mesher);
      const far = this.mesh(mesher, false);
      this.group.add(far);
      let x0 = Infinity;
      let x1 = -Infinity;
      let z0 = Infinity;
      let z1 = -Infinity;
      for (const s of c.shells) {
        const r = Math.hypot(s.w, s.d) / 2;
        x0 = Math.min(x0, s.x - r);
        x1 = Math.max(x1, s.x + r);
        z0 = Math.min(z0, s.z - r);
        z1 = Math.max(z1, s.z + r);
      }
      for (const k of c.planks) {
        x0 = Math.min(x0, k.ax, k.bx);
        x1 = Math.max(x1, k.ax, k.bx);
        z0 = Math.min(z0, k.az, k.bz);
        z1 = Math.max(z1, k.az, k.bz);
      }
      this.cells.push({ key: `city:${key}`, ...c, x0, x1, z0, z1, far, near: null, solid: false });
    }
  }

  private mesh(mesher: Mesher, near: boolean): THREE.Mesh {
    const mesh = new THREE.Mesh(mesher.geometry(), this.material);
    mesh.castShadow = near;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    return mesh;
  }

  /** A block in detail: several meshes, so that no one step (nor its upload to the GPU) is long. */
  private *buildNear(cell: Cell): Generator<void, THREE.Group> {
    const near = new THREE.Group();
    let mesher = new Mesher();
    const flush = () => {
      if (!mesher.empty) near.add(this.mesh(mesher, true));
      mesher = new Mesher();
    };
    for (const s of cell.shells) {
      nearShell(s, this.seed, mesher);
      yield;
      if (mesher.triangles > 24_000) {
        flush();
        yield;
      }
    }
    for (const k of cell.planks) plankMesh(k, mesher);
    flush();
    return near;
  }

  private swap(cell: Cell, near: THREE.Group) {
    this.group.add(near);
    cell.near = near;
    cell.far.visible = false;
  }

  /** Streams detail and colliders round (x, z); `sliceMs` bounds the building done in one call. */
  update(x: number, z: number, sliceMs = 3) {
    let next: Cell | null = null;
    let nextD = Infinity;
    for (const c of this.cells) {
      const d = Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.z0 - z, 0, z - c.z1));
      if (d < 30) {
        if (!c.solid) this.addSolid(c);
      } else if (c.solid && d > 50) {
        this.physics.clearSolids(c.key);
        c.solid = false;
      }
      if (c.near && d > this.nearRadius + 30) {
        this.group.remove(c.near);
        for (const m of c.near.children as THREE.Mesh[]) m.geometry.dispose();
        c.near = null;
        c.far.visible = true;
      } else if (!c.near && d < this.nearRadius && d < nextD) {
        next = c;
        nextD = d;
      }
    }
    if (this.job && this.job.cell.near) this.job = null;
    // right beside the player there is no time to lose
    if (next && nextD < 8) {
      const steps = this.job?.cell === next ? this.job.steps : this.buildNear(next);
      let r = steps.next();
      while (!r.done) r = steps.next();
      this.swap(next, r.value);
      if (this.job?.cell === next) this.job = null;
      return;
    }
    if (!this.job) {
      if (!next) return;
      this.job = { cell: next, steps: this.buildNear(next) };
    }
    const until = performance.now() + sliceMs;
    do {
      const r = this.job.steps.next();
      if (!r.done) continue;
      this.swap(this.job.cell, r.value);
      this.job = null;
      return;
    } while (performance.now() < until);
  }

  /** Everything round (x, z) at once, for a start, a respawn or a jump (nobody is watching it build). */
  settle(x: number, z: number) {
    this.job = null;
    for (let i = 0; i < this.cells.length; i++) this.update(x, z, 1e9);
  }

  private addSolid(c: Cell) {
    const solid = new Solid();
    for (const s of c.shells) shellSolid(s, this.seed, solid);
    for (const k of c.planks) plankSolid(k, solid);
    this.physics.setSolids(c.key, [solid.data()]);
    c.solid = true;
  }
}
