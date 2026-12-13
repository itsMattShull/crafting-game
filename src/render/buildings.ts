import * as THREE from 'three';
import {
  HATCH_H,
  HATCH_W,
  PIECES,
  localPort,
  pieceBoxes,
  type PieceType,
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
  color: 0x9fc8c0,
  roughness: 0.08,
  metalness: 0.2,
  transparent: true,
  opacity: 0.28,
  depthWrite: false,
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

export function buildPiece(type: PieceType): THREE.Group {
  const def = PIECES[type];
  const g = new THREE.Group();
  const isGlass = type === 'greenhouse';
  for (const b of pieceBoxes(type)) {
    const mat =
      b.kind === 'floor' ? floorMat : isGlass && (b.kind === 'wall' || b.kind === 'roof') ? glass : hull;
    box(g, mat, b.cx, b.cy, b.cz, b.hx * 2, b.hy * 2, b.hz * 2, !(isGlass && mat === glass));
    if (b.kind === 'wall' && !isGlass && type !== 'airlock' && b.hy > 1 && Math.max(b.hx, b.hz) > 0.9) {
      // recessed window slit on the outside face of larger wall segments
      const alongX = b.hx > b.hz;
      const side = alongX ? Math.sign(b.cz) : Math.sign(b.cx);
      const len = Math.max(b.hx, b.hz) * 2 * 0.55;
      const off = 0.16;
      if (alongX) box(g, windowMat, b.cx, 1.7, b.cz + side * off, len, 0.45, 0.04, false);
      else box(g, windowMat, b.cx + side * off, 1.7, b.cz, 0.04, 0.45, len, false);
    }
  }
  if (isGlass) {
    // frame ribs + planter beds
    for (const ix of [-def.w / 2 + 0.1, 0, def.w / 2 - 0.1])
      box(g, hullDark, ix, def.h / 2, 0, 0.12, def.h, def.d, false);
    box(g, hullDark, 0, def.h - 0.05, 0, def.w, 0.1, 0.12, false);
    for (const sx of [-1, 1]) {
      box(g, soil, sx * 2.2, 0.25, -1.4, 1.2, 0.5, 4.2);
      for (let i = 0; i < 5; i++) {
        const l = new THREE.Mesh(new THREE.IcosahedronGeometry(0.35, 0), leaf);
        l.position.set(sx * 2.2, 0.8 + (i % 2) * 0.15, -3 + i * 0.9);
        l.castShadow = true;
        g.add(l);
      }
    }
  }
  // door frames at every port
  for (const side of def.ports) {
    const p = localPort(def, side);
    const along = p.dx !== 0 ? 'z' : 'x';
    const ox = p.x - p.dx * 0.15;
    const oz = p.z - p.dz * 0.15;
    const fw = 0.14;
    const thick = 0.42;
    const sx = along === 'z' ? thick : fw;
    const sz = along === 'z' ? fw : thick;
    const hz = HATCH_W / 2;
    const dz = along === 'z' ? hz : 0;
    const dx = along === 'x' ? hz : 0;
    box(g, accent, ox + dx, HATCH_H / 2, oz + dz, sx, HATCH_H, sz, false);
    box(g, accent, ox - dx, HATCH_H / 2, oz - dz, sx, HATCH_H, sz, false);
    box(
      g,
      accent,
      ox,
      HATCH_H + 0.07,
      oz,
      along === 'z' ? thick : HATCH_W + fw * 2,
      0.14,
      along === 'z' ? HATCH_W + fw * 2 : thick,
      false,
    );
  }
  if (!isGlass) {
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        box(
          g,
          hullDark,
          (sx * (def.w - 0.34)) / 2,
          def.h / 2,
          (sz * (def.d - 0.34)) / 2,
          0.42,
          def.h + 0.3,
          0.42,
        );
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
  box(g, lampMaterial, 0, def.h - 0.03, 0, long ? def.w * 0.6 : 0.25, 0.05, long ? 0.25 : def.d * 0.6, false);
  if (type === 'dome') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(3.05, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), hull);
    cap.position.y = def.h + 0.3;
    cap.scale.y = 0.6;
    cap.castShadow = true;
    g.add(cap);
    for (let i = 0; i < 4; i++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(3.07, 0.05, 6, 24, Math.PI), hullDark);
      rib.position.y = def.h + 0.3;
      rib.rotation.y = (i * Math.PI) / 4;
      rib.scale.y = 0.6;
      g.add(rib);
    }
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.1, 2.4, 8), hullDark);
    mast.position.y = def.h + 0.3 + 1.8 + 0.3;
    g.add(mast);
  }
  if (type === 'airlock') box(g, accent, def.w / 2 - 0.1, 1.2, 0, 0.1, 2.2, 1.8, false);
  // buried skirt so pieces never float on slopes
  box(g, hullDark, 0, -3.3, 0, def.w - 0.2, 6, def.d - 0.2, false);
  return g;
}

const ghostMat = (color: number) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.38, depthWrite: false });

export class BuildingRenderer {
  readonly group = new THREE.Group();
  private byId = new Map<number, THREE.Group>();
  private templates = new Map<PieceType, THREE.Group>();
  private ghost: THREE.Group | null = null;
  private ghostType: PieceType | null = null;
  private ok = ghostMat(0x59ff9a);
  private bad = ghostMat(0xff5959);

  private template(type: PieceType) {
    let t = this.templates.get(type);
    if (!t) this.templates.set(type, (t = buildPiece(type)));
    return t;
  }

  sync(structures: Structure[]) {
    const live = new Set(structures.map((s) => s.id));
    for (const [id, g] of this.byId)
      if (!live.has(id)) {
        this.group.remove(g);
        this.byId.delete(id);
      }
    for (const s of structures) {
      if (this.byId.has(s.id)) continue;
      const g = this.template(s.type).clone();
      g.position.set(s.x, s.y, s.z);
      g.rotation.y = (s.rot * Math.PI) / 2;
      this.byId.set(s.id, g);
      this.group.add(g);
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
      for (const b of pieceBoxes(p.type)) {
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
    this.ghost.rotation.y = (p.rot * Math.PI) / 2;
    const mat = p.valid ? this.ok : this.bad;
    this.ghost.children.forEach((c) => ((c as THREE.Mesh).material = mat));
  }
}
