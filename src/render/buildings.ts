import * as THREE from 'three';
import {
  HATCH_H,
  HATCH_W,
  PIECES,
  WIN_SILL,
  WIN_TOP,
  WIN_W,
  isWindow,
  cutsFor,
  cutsKey,
  pieceBoxes,
  type Cuts,
  type Door,
  type PieceType,
  type Side,
  type StructureType,
  type Structure,
} from '../sim/build';

const hull = new THREE.MeshStandardMaterial({ color: 0xd2d6da, roughness: 0.38, metalness: 0.55 });
const hullDark = new THREE.MeshStandardMaterial({ color: 0x353a40, roughness: 0.55, metalness: 0.65 });
const floorMat = new THREE.MeshStandardMaterial({ color: 0x6a6f75, roughness: 0.65, metalness: 0.3 });
const accent = new THREE.MeshStandardMaterial({ color: 0xc9772b, roughness: 0.5, metalness: 0.5 });
// Soft warm light strips; kept near the bloom threshold so they glow without blowing out.
export const lampMaterial = new THREE.MeshStandardMaterial({
  color: 0x222018,
  emissive: 0xffd9a0,
  emissiveIntensity: 0.9,
});
const windowMat = new THREE.MeshStandardMaterial({
  color: 0x0c1a24,
  roughness: 0.1,
  metalness: 0.9,
  emissive: 0x5a86a8,
  emissiveIntensity: 0.35,
});
const glass = new THREE.MeshStandardMaterial({
  color: 0xb9dcd6,
  roughness: 0.04,
  metalness: 0.1,
  transparent: true,
  opacity: 0.16,
  depthWrite: false,
  side: THREE.DoubleSide,
  envMapIntensity: 1.6,
});
const steel = new THREE.MeshStandardMaterial({ color: 0xe4e6e2, roughness: 0.45, metalness: 0.6 });
const wood = new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.8 });
const concrete = new THREE.MeshStandardMaterial({ color: 0x8f918c, roughness: 0.9 });
const fruit = new THREE.MeshStandardMaterial({ color: 0xd2452e, roughness: 0.5 });
const leaf2 = new THREE.MeshStandardMaterial({ color: 0x2f7a2c, roughness: 0.8 });
const growLight = new THREE.MeshStandardMaterial({
  color: 0x201028,
  emissive: 0xe08cff,
  emissiveIntensity: 1.1,
});
const soil = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 1 });
const leaf = new THREE.MeshStandardMaterial({ color: 0x4f9a3a, roughness: 0.8 });

const boxGeo = new THREE.BoxGeometry(1, 1, 1);

/** Painted-metal panel texture (seams, rivets, scuffs), generated at startup. */
function makePanelTexture(): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#d8dbde';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(${90 + Math.random() * 60},${90 + Math.random() * 60},${90 + Math.random() * 60},${Math.random() * 0.07})`;
    g.fillRect(Math.random() * S, Math.random() * S, 1 + Math.random() * 14, 1 + Math.random() * 3);
  }
  g.strokeStyle = 'rgba(40,44,50,0.85)';
  g.lineWidth = 3;
  g.strokeRect(1.5, 1.5, S - 3, S - 3);
  g.strokeStyle = 'rgba(40,44,50,0.5)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(S / 2, 0);
  g.lineTo(S / 2, S);
  g.moveTo(0, S / 2);
  g.lineTo(S, S / 2);
  g.stroke();
  g.fillStyle = 'rgba(40,44,50,0.7)';
  for (const [x, y] of [
    [10, 10],
    [S - 10, 10],
    [10, S - 10],
    [S - 10, S - 10],
    [S / 2, 10],
    [S / 2, S - 10],
  ]) {
    g.beginPath();
    g.arc(x, y, 3, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const panelTex = makePanelTexture();
hull.map = panelTex;
floorMat.map = panelTex;
hullDark.map = panelTex;

const geoCache = new Map<string, THREE.BoxGeometry>();
/** Box geometry whose UVs are scaled so the panel texture keeps a constant ~2 m tile on every face. */
function panelBox(sx: number, sy: number, sz: number): THREE.BoxGeometry {
  const key = `${sx.toFixed(3)},${sy.toFixed(3)},${sz.toFixed(3)}`;
  let g = geoCache.get(key);
  if (g) return g;
  g = new THREE.BoxGeometry(sx, sy, sz);
  const uv = g.attributes.uv;
  const tile = 2;
  // face order: +x -x +y -y +z -z, 4 verts each
  const dims: [number, number][] = [
    [sz, sy],
    [sz, sy],
    [sx, sz],
    [sx, sz],
    [sx, sy],
    [sx, sy],
  ];
  for (let f = 0; f < 6; f++)
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / tile, (uv.getY(i) * dims[f][1]) / tile);
    }
  geoCache.set(key, g);
  return g;
}

function box(
  g: THREE.Group,
  m: THREE.Material,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  shadow = true,
) {
  const textured = !!(m as THREE.MeshStandardMaterial).map;
  const mesh = new THREE.Mesh(textured ? panelBox(sx, sy, sz) : boxGeo, m);
  mesh.position.set(x, y, z);
  if (!textured) mesh.scale.set(sx, sy, sz);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}

/** A potted crop: a cluster of leaves round a stem, with a few ripe fruit. */
function plant(g: THREE.Group, x: number, y: number, z: number, seed: number) {
  const r = (n: number) => Math.abs(Math.sin(seed * 12.9898 + n * 78.233));
  const leaves = 7;
  for (let i = 0; i < leaves; i++) {
    const a = (i / leaves) * Math.PI * 2 + r(i) * 0.5;
    const len = 0.38 + r(i + 3) * 0.2;
    const l = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), i % 3 ? leaf : leaf2);
    l.scale.set(0.07, len * 0.5, 0.2 + r(i + 5) * 0.08);
    l.position.set(x + Math.cos(a) * len * 0.45, y + 0.25 + r(i + 9) * 0.25, z + Math.sin(a) * len * 0.45);
    l.rotation.set(0, -a, Math.PI / 2 - 0.9 - r(i) * 0.4);
    l.rotation.order = 'YZX';
    l.castShadow = true;
    g.add(l);
  }
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.035, 0.5, 5), leaf2);
  stem.position.set(x, y + 0.22, z);
  g.add(stem);
  for (let i = 0; i < 2; i++) {
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), fruit);
    const a = r(i + 20) * 6.28;
    f.position.set(x + Math.cos(a) * 0.17, y + 0.3 + r(i + 21) * 0.2, z + Math.sin(a) * 0.17);
    g.add(f);
  }
}

/**
 * Glasshouse: a concrete plinth and knee wall, slim steel mullions and clear panes, a gabled glass roof on
 * trusses, grow-light bars along the ridge and raised planter beds. Collision still uses pieceBoxes().
 */
function buildGreenhouse(g: THREE.Group, def: (typeof PIECES)[PieceType], cuts: Cuts) {
  const { w, d, h } = def;
  const KNEE = 0.85;
  const RISE = 1.5;
  // floor slab and a plinth skirt
  box(g, floorMat, 0, -0.15, 0, w, 0.3, d);
  const pane = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) => {
    const m = new THREE.Mesh(boxGeo, glass);
    m.position.set(cx, cy, cz);
    m.scale.set(sx, sy, sz);
    m.renderOrder = 2;
    g.add(m);
  };
  for (const b of pieceBoxes('greenhouse', cuts)) {
    if (b.kind === 'floor' || b.kind === 'roof') continue;
    const bx = b.hx * 2;
    const by = b.hy * 2;
    const bz = b.hz * 2;
    const alongX = b.hx > b.hz;
    const len = alongX ? bx : bz;
    const y0 = b.cy - b.hy;
    if (b.kind === 'lintel') {
      // above a doorway: a steel header with glass over it
      box(g, steel, b.cx, y0 + 0.1, b.cz, alongX ? bx : 0.16, 0.2, alongX ? 0.16 : bz, true);
      pane(b.cx, y0 + 0.2 + (by - 0.2) / 2, b.cz, alongX ? bx : 0.03, by - 0.2, alongX ? 0.03 : bz);
      continue;
    }
    // knee wall + glass + top rail
    box(
      g,
      concrete,
      b.cx,
      KNEE / 2,
      b.cz,
      alongX ? bx : bz > 0 ? 0.34 : 0.34,
      KNEE,
      alongX ? 0.34 : bz,
      true,
    );
    pane(b.cx, KNEE + (h - KNEE) / 2, b.cz, alongX ? bx : 0.03, h - KNEE, alongX ? 0.03 : bz);
    box(g, steel, b.cx, h - 0.05, b.cz, alongX ? bx : 0.12, 0.1, alongX ? 0.12 : bz, false);
    box(g, steel, b.cx, KNEE + 0.03, b.cz, alongX ? bx : 0.12, 0.06, alongX ? 0.12 : bz, false);
    // mullions every ~1.3 m along the segment
    const n = Math.max(1, Math.round(len / 1.3));
    for (let i = 0; i <= n; i++) {
      const t = -len / 2 + (len * i) / n;
      box(
        g,
        steel,
        alongX ? b.cx + t : b.cx,
        (KNEE + h) / 2,
        alongX ? b.cz : b.cz + t,
        alongX ? 0.07 : 0.12,
        h - KNEE,
        alongX ? 0.12 : 0.07,
        false,
      );
    }
  }
  // gabled roof along x: ridge at z = 0
  const slopeLen = Math.hypot(d / 2, RISE);
  const ang = Math.atan2(RISE, d / 2);
  for (const sz of [-1, 1]) {
    const m = new THREE.Mesh(boxGeo, glass);
    m.scale.set(w, 0.03, slopeLen);
    m.position.set(0, h + RISE / 2, (sz * d) / 4);
    m.rotation.x = sz * ang;
    m.renderOrder = 2;
    g.add(m);
  }
  // gable end glass (triangles), ridge beam, eave beams, trusses
  for (const sx of [-1, 1]) {
    const tri = new THREE.Shape();
    tri.moveTo(-d / 2, 0);
    tri.lineTo(d / 2, 0);
    tri.lineTo(0, RISE);
    const m = new THREE.Mesh(new THREE.ShapeGeometry(tri), glass);
    m.rotation.y = Math.PI / 2;
    m.position.set((sx * (w - 0.1)) / 2, h, 0);
    m.renderOrder = 2;
    g.add(m);
  }
  box(g, steel, 0, h + RISE + 0.02, 0, w + 0.1, 0.14, 0.14, false);
  for (const sz of [-1, 1]) box(g, steel, 0, h + 0.03, (sz * d) / 2, w + 0.1, 0.12, 0.12, false);
  const nT = 4;
  for (let i = 0; i <= nT; i++) {
    const x = -w / 2 + (w * i) / nT;
    for (const sz of [-1, 1]) {
      const r = new THREE.Mesh(boxGeo, steel);
      r.scale.set(0.07, 0.09, slopeLen);
      r.position.set(x, h + RISE / 2 + 0.04, (sz * d) / 4);
      r.rotation.x = sz * ang;
      g.add(r);
    }
    // tie beam + king post inside, so the roof reads as a structure
    box(g, steel, x, h - 0.15, 0, 0.07, 0.07, d, false);
    box(g, steel, x, h + RISE / 2 - 0.05, 0, 0.06, RISE - 0.3, 0.06, false);
  }
  // purlins running along the roof slopes
  for (const sz of [-1, 1])
    for (const t of [0.33, 0.66]) {
      box(g, steel, 0, h + RISE * t + 0.04, sz * (d / 2) * (1 - t), w, 0.05, 0.05, false);
    }
  // grow-light bars hanging under the ridge
  for (const sz of [-1, 1]) box(g, growLight, 0, h + RISE * 0.55, sz * 0.6, w * 0.7, 0.07, 0.14, false);
  // raised planter beds either side of a central walkway
  let k = 0;
  for (const sx of [-1, 1]) {
    const bx = sx * 2.45;
    box(g, wood, bx, 0.3, 0, 1.5, 0.6, d - 1.6, true);
    box(g, soil, bx, 0.62, 0, 1.3, 0.06, d - 1.8, false);
    for (let i = 0; i < 4; i++) for (const j of [-0.32, 0.32]) plant(g, bx + j, 0.65, -2.4 + i * 1.6, ++k);
  }
  // walkway runner
  box(g, concrete, 0, 0.012, 0, 2.2, 0.025, d - 0.5, false);
}

export function buildPiece(type: StructureType, cuts: Cuts = {}): THREE.Group {
  const def = PIECES[type];
  const g = new THREE.Group();
  const isGlass = type === 'greenhouse';
  // walls with a real window get no painted window slits
  const glazed = new Set((Object.keys(cuts) as Side[]).filter((k) => cuts[k]!.some((c) => c.window)));
  if (isGlass) buildGreenhouse(g, def, cuts);
  else
    for (const b of pieceBoxes(type, cuts)) {
      box(g, b.kind === 'floor' ? floorMat : hull, b.cx, b.cy, b.cz, b.hx * 2, b.hy * 2, b.hz * 2, true);
      const alongX = b.hx > b.hz;
      const wallSide: Side = alongX ? (b.cz > 0 ? 'S' : 'N') : b.cx > 0 ? 'E' : 'W';
      if (
        b.kind === 'wall' &&
        type !== 'airlock' &&
        b.hy > 1 &&
        Math.max(b.hx, b.hz) > 0.9 &&
        !glazed.has(wallSide)
      ) {
        // recessed window slit on the outside face of larger wall segments
        const side = alongX ? Math.sign(b.cz) : Math.sign(b.cx);
        const len = Math.max(b.hx, b.hz) * 2 * 0.55;
        const off = 0.16;
        if (alongX) box(g, windowMat, b.cx, 1.7, b.cz + side * off, len, 0.45, 0.04, false);
        else box(g, windowMat, b.cx + side * off, 1.7, b.cz, 0.04, 0.45, len, false);
      }
    }
  if (!isGlass) {
    // Corner posts stand 4 cm proud of the walls. Where a joined opening runs into a corner, the neighbour has
    // a post in the same spot: two proud posts would overlap there with coplanar faces that z-fight (the
    // flicker round joined doorways), so on that axis the post is slimmed to stay 2 cm inside the joint.
    const joinedAt = (side: Side, end: number) =>
      (cuts[side] ?? []).some((c) => c.full && (end > 0 ? c.a1 >= end - 0.05 : c.a0 <= end + 0.05));
    const span = (len: number, sgn: number, joined: boolean): [number, number] =>
      joined ? [sgn * (len / 2 - 0.19), 0.34] : [(sgn * (len - 0.34)) / 2, 0.42];
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const [px, wx] = span(def.w, sx, joinedAt(sx > 0 ? 'E' : 'W', (sz * def.d) / 2));
        const [pz, wz] = span(def.d, sz, joinedAt(sz > 0 ? 'S' : 'N', (sx * def.w) / 2));
        box(g, hullDark, px, def.h / 2, pz, wx, def.h + 0.3, wz);
      }
    // roof gear
    box(g, hullDark, def.w * 0.22, def.h + 0.55, def.d * 0.2, 0.9, 0.5, 0.7);
    box(g, hull, -def.w * 0.2, def.h + 0.45, -def.d * 0.18, 0.5, 0.3, 1.1);
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, def.w * 0.5, 8), hullDark);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(0, def.h + 0.4, def.d * 0.3);
    pipe.castShadow = true;
    g.add(pipe);
  }
  // ceiling lamp strips
  const long = def.w >= def.d;
  if (!isGlass)
    box(
      g,
      lampMaterial,
      0,
      def.h - 0.03,
      0,
      long ? def.w * 0.6 : 0.25,
      0.05,
      long ? 0.25 : def.d * 0.6,
      false,
    );
  if (type === 'dome') {
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(def.w / 2 + 0.05, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      hull,
    );
    cap.position.y = def.h + 0.3;
    cap.scale.y = 0.6;
    cap.castShadow = true;
    g.add(cap);
    for (let i = 0; i < 4; i++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(def.w / 2 + 0.07, 0.05, 6, 24, Math.PI), hullDark);
      rib.position.y = def.h + 0.3;
      rib.rotation.y = (i * Math.PI) / 4;
      rib.scale.y = 0.6;
      g.add(rib);
    }
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.1, 2.4, 8), hullDark);
    mast.position.y = def.h + 0.3 + 1.8 + 0.3;
    g.add(mast);
  }
  if (type === 'airlock') box(g, accent, 0, 0.06, 0, def.w - 0.6, 0.02, def.d - 0.6, false);
  // buried skirt so pieces never float on slopes
  const skirt = new THREE.Group();
  skirt.name = 'skirt';
  box(skirt, hullDark, 0, -3.3, 0, def.w - 0.2, 6, def.d - 0.2, false);
  g.add(skirt);
  return g;
}

/**
 * A door: accent frame spanning both wall thicknesses and a leaf that slides sideways into the wall.
 * The frame reaches DOOR_INSET into the opening so its faces never lie in the same plane as the cut wall's end
 * faces or the lintel's underside (coplanar faces z-fight and flicker as the camera moves).
 */
const DOOR_INSET = 0.04;
const DOOR_LEAF_W = HATCH_W - DOOR_INSET * 2 - 0.04;
export function buildDoor(): { group: THREE.Group; leaf: THREE.Mesh } {
  const g = new THREE.Group();
  const fw = 0.14 + DOOR_INSET;
  const thick = PIECES.door.d + 0.02;
  const iw = HATCH_W - DOOR_INSET * 2; // clear width inside the frame
  const ih = HATCH_H - DOOR_INSET; // clear height under the header
  for (const sx of [-1, 1]) box(g, accent, sx * (iw / 2 + fw / 2), ih / 2, 0, fw, ih, thick, false);
  box(g, accent, 0, ih + fw / 2, 0, iw + fw * 2, fw, thick, false);
  box(g, hullDark, 0, 0.03, 0, iw, 0.06, thick, false); // threshold
  const leaf = box(g, hull, 0, ih / 2, 0, DOOR_LEAF_W, ih - 0.04, 0.12);
  box(g, lampMaterial, 0, HATCH_H - 0.2, 0.07, 0.5, 0.05, 0.02, false);
  return { group: g, leaf };
}

/**
 * A window: a graphite frame inset into the opening (same rule as the door frame: no face coplanar with the cut
 * wall), a deep sill ledge with an ochre lip, a centre mullion and two panes of faintly tinted glass.
 */
export function buildWindow(): THREE.Group {
  const g = new THREE.Group();
  const fw = 0.12 + DOOR_INSET;
  const thick = PIECES.window.d + 0.02;
  const iw = WIN_W - DOOR_INSET * 2;
  const y0 = WIN_SILL + DOOR_INSET;
  const y1 = WIN_TOP - DOOR_INSET;
  const ih = y1 - y0;
  for (const sx of [-1, 1])
    box(g, hullDark, sx * (iw / 2 + fw / 2), (y0 + y1) / 2, 0, fw, ih + fw * 2, thick, false);
  box(g, hullDark, 0, y1 + fw / 2, 0, iw, fw, thick, false);
  box(g, hullDark, 0, y0 - fw / 2, 0, iw, fw, thick, false);
  // sill ledge, proud of the frame inside and out, with an ochre lip
  box(g, hull, 0, y0 + 0.02, 0, iw - 0.01, 0.04, thick + 0.16, false);
  box(g, accent, 0, y0 + 0.02, (thick + 0.16) / 2 + 0.012, iw - 0.01, 0.045, 0.024, false);
  box(g, accent, 0, y0 + 0.02, -(thick + 0.16) / 2 - 0.012, iw - 0.01, 0.045, 0.024, false);
  // centre mullion and a slim transom
  box(g, hullDark, 0, (y0 + y1) / 2, 0, 0.06, ih, 0.1, false);
  box(g, hullDark, 0, y1 - 0.34, 0, iw, 0.05, 0.1, false);
  const pane = new THREE.Mesh(boxGeo, windowGlass);
  pane.scale.set(iw, ih, 0.02);
  pane.position.set(0, (y0 + y1) / 2, 0);
  pane.renderOrder = 2;
  g.add(pane);
  return g;
}
/** Window glass: clearer than the greenhouse's, with a faint blue-green cast so it reads as glass. */
const windowGlass = new THREE.MeshStandardMaterial({
  color: 0xa9d2d8,
  roughness: 0.05,
  metalness: 0.2,
  transparent: true,
  opacity: 0.22,
  depthWrite: false,
  side: THREE.DoubleSide,
  envMapIntensity: 1.8,
});

const ghostMat = (color: number) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.38, depthWrite: false });

interface PieceView {
  g: THREE.Group;
  key: string;
}
interface DoorView {
  g: THREE.Group;
  /** null for windows */
  leaf: THREE.Mesh | null;
  t: number;
}

export class BuildingRenderer {
  readonly group = new THREE.Group();
  private byId = new Map<number, PieceView>();
  private doorById = new Map<number, DoorView>();
  private templates = new Map<string, THREE.Group>();
  private ghost: THREE.Group | null = null;
  private ghostType: PieceType | null = null;
  private ok = ghostMat(0x59ff9a);
  private bad = ghostMat(0xff5959);

  /** One of every building piece, door, window and ghost, for the loading warm-up. */
  standIns(): THREE.Object3D[] {
    const out: THREE.Object3D[] = (Object.keys(PIECES) as PieceType[])
      .filter((t) => t !== 'door' && t !== 'window')
      .map((t) => this.template(t, {}, '').clone());
    out.push(buildWindow(), buildDoor().group);
    for (const material of [this.ok, this.bad]) out.push(new THREE.Mesh(boxGeo, material));
    return out;
  }

  private template(type: StructureType, cuts: Cuts, key: string) {
    const k = `${type}|${key}`;
    let t = this.templates.get(k);
    if (!t) this.templates.set(k, (t = buildPiece(type, cuts)));
    return t;
  }

  sync(structures: Structure[], doors: Door[] = []) {
    const live = new Set(structures.map((s) => s.id));
    for (const [id, v] of this.byId)
      if (!live.has(id)) {
        this.group.remove(v.g);
        this.byId.delete(id);
      }
    const ctx = { structures, doors };
    for (const s of structures) {
      const key = cutsKey(s, ctx);
      const cur = this.byId.get(s.id);
      if (cur && cur.key === key) continue;
      if (cur) this.group.remove(cur.g);
      const g = this.template(s.type, cutsFor(s, ctx), key).clone();
      g.position.set(s.x, s.y, s.z);
      // a room on a Float Deck has nothing under its floor to hide
      if (s.deck !== undefined) g.getObjectByName('skirt')?.removeFromParent();
      g.rotation.y = (s.rot * Math.PI) / 2;
      this.byId.set(s.id, { g, key });
      this.group.add(g);
    }
    const liveDoors = new Set(doors.map((d) => d.id));
    for (const [id, v] of this.doorById)
      if (!liveDoors.has(id)) {
        this.group.remove(v.g);
        this.doorById.delete(id);
      }
    for (const d of doors) {
      let v = this.doorById.get(d.id);
      if (!v) {
        const m = isWindow(d) ? { group: buildWindow(), leaf: null } : buildDoor();
        m.group.position.set(d.x, d.y, d.z);
        m.group.rotation.y = d.rot === 1 ? Math.PI / 2 : 0;
        v = { g: m.group, leaf: m.leaf, t: d.open ? 1 : 0 };
        this.doorById.set(d.id, v);
        this.group.add(m.group);
      }
      if (v.leaf) v.leaf.userData.open = d.open;
    }
  }

  /** Rooms on Float Decks ride the tide. */
  float(structures: readonly Structure[], doors: readonly Door[] = []) {
    for (const s of structures) {
      if (s.deck === undefined) continue;
      const v = this.byId.get(s.id);
      if (v) v.g.position.y = s.y;
    }
    for (const d of doors) {
      if (d.deck === undefined) continue;
      const v = this.doorById.get(d.id);
      if (v) v.g.position.y = d.y;
    }
  }

  /** Slide door leaves toward their open/closed state. */
  animate(dt: number) {
    for (const v of this.doorById.values()) {
      if (!v.leaf) continue;
      const target = v.leaf.userData.open ? 1 : 0;
      v.t += Math.sign(target - v.t) * Math.min(Math.abs(target - v.t), dt * 2.2);
      const e = v.t * v.t * (3 - 2 * v.t);
      // the leaf retracts toward one jamb (shrinks instead of sliding out past the wall)
      v.leaf.scale.x = Math.max(0.001, 1 - e);
      v.leaf.position.x = (-e * DOOR_LEAF_W) / 2;
    }
  }

  showGhost(p: { type: PieceType; x: number; y: number; z: number; rot: number; valid: boolean } | null) {
    if (!p) {
      if (this.ghost) this.ghost.visible = false;
      return;
    }
    if (!this.ghost || this.ghostType !== p.type) {
      if (this.ghost) this.group.remove(this.ghost);
      const g = new THREE.Group();
      const boxes =
        p.type === 'door'
          ? [
              {
                cx: 0,
                cy: HATCH_H / 2,
                cz: 0,
                hx: HATCH_W / 2 + 0.1,
                hy: HATCH_H / 2 + 0.1,
                hz: PIECES.door.d / 2,
              },
            ]
          : p.type === 'window'
            ? [
                {
                  cx: 0,
                  cy: (WIN_SILL + WIN_TOP) / 2,
                  cz: 0,
                  hx: WIN_W / 2 + 0.1,
                  hy: (WIN_TOP - WIN_SILL) / 2 + 0.1,
                  hz: PIECES.window.d / 2,
                },
              ]
            : pieceBoxes(p.type);
      for (const b of boxes) {
        const m = new THREE.Mesh(boxGeo, this.ok);
        m.position.set(b.cx, b.cy, b.cz);
        m.scale.set(b.hx * 2, b.hy * 2, b.hz * 2);
        g.add(m);
      }
      this.ghost = g;
      this.ghostType = p.type;
      this.group.add(g);
    }
    this.ghost.visible = true;
    this.ghost.position.set(p.x, p.y, p.z);
    this.ghost.rotation.y =
      p.type === 'door' || p.type === 'window' ? (p.rot === 1 ? Math.PI / 2 : 0) : (p.rot * Math.PI) / 2;
    const mat = p.valid ? this.ok : this.bad;
    this.ghost.children.forEach((c) => ((c as THREE.Mesh).material = mat));
  }
}
