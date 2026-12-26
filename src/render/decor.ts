import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MACHINE_DATA, type DecorKind } from '../sim/machine-defs';
import { PLANT_POT_GROW, type Machine } from '../sim/machines';
import { LOG_COUNT, foundIn, logsOf } from '../sim/lore';
import { activeZone } from '../sim/zone';
import type { MachineInstance } from './machines';
import { patchedMaterial } from './merged';

/**
 * Base extras (Matt, 2026-12-24): bed, lamps, light post, table, chair, shelf, rug, plant pot, banner and log
 * frame, all built in code like the Beacon and the wall screens. Every model faces +z with its origin on the floor
 * at the footprint centre; wall-mounted ones have their back flat at -z (sim/machines.ts pushes them onto the wall).
 *
 * Parts are merged into ONE mesh per model (colour, metalness, roughness and glow ride along as vertex attributes
 * into the material the machines share, render/merged.ts), plus one for see-through parts. The parts DecorRenderer changes live
 * stay separate and are found by name: lamp bulbs and shades (on/off), glow halos (night), the Plant Pot's plant
 * (growth) and the Log Frame's screen. Glow meshes end in `_blend` so the machine renderer keeps them out of the
 * shadow pass.
 */

// ---- materials -------------------------------------------------------------------------------------------------
const std = (
  color: number,
  roughness: number,
  metalness = 0,
  extra: THREE.MeshStandardMaterialParameters = {},
) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
const M = {
  satin: std(0xc4ccd0, 0.28, 0.85),
  graphite: std(0x2a2f34, 0.38, 0.7),
  ochre: std(0xd08a2e, 0.45, 0.35),
  canvas: std(0xd9d0bf, 0.92),
  pillow: std(0xefe8da, 0.95),
  teal: std(0x2c7d86, 0.86),
  tealDeep: std(0x1d5560, 0.88),
  composite: std(0x9a7652, 0.55, 0.05),
  panel: std(0xdfe2df, 0.5, 0.25),
  concrete: std(0x8f918c, 0.9),
  glaze: std(0x3b8476, 0.3, 0.05),
  soil: std(0x3a2a1c, 1),
  leaf: std(0x4f9a3a, 0.75, 0, { side: THREE.DoubleSide }),
  leafDark: std(0x2f7a2c, 0.8, 0, { side: THREE.DoubleSide }),
  leafLight: std(0x86c04e, 0.7, 0, { side: THREE.DoubleSide }),
  jar: std(0xbfd8d2, 0.15, 0.1, { transparent: true, opacity: 0.55 }),
  rust: std(0xa4532f, 0.7, 0.2),
  book1: std(0x6d2f2a, 0.8),
  book2: std(0x2d4a6b, 0.8),
  book3: std(0xc9b48a, 0.85),
  // the merged material multiplies glow by machineGlow (up to 1.6 at night), so strips start dim
  strip: std(0x222018, 0.5, 0, { emissive: 0xffd9a0, emissiveIntensity: 0.5 }),
};
/** A lamp's bulb or lens: glowing while the lamp has power and is switched on, frosted glass otherwise. */
const BULB_ON = new THREE.MeshStandardMaterial({
  color: 0x1a1712,
  emissive: 0xffd6a0,
  emissiveIntensity: 1.6,
  roughness: 0.3,
  toneMapped: false,
});
const BULB_OFF = std(0x8c867a, 0.35, 0);
/** The light post's lens is a wide panel: dimmer per square metre, or the bloom turns it into a glare ball. */
const LENS_ON = new THREE.MeshStandardMaterial({
  color: 0x1a1712,
  emissive: 0xfff0d8,
  emissiveIntensity: 0.75,
  roughness: 0.3,
  toneMapped: false,
});
/** The floor lamp's fabric shade glows warm from inside when lit. */
const SHADE_ON = std(0xe8dcc4, 0.9, 0, {
  side: THREE.DoubleSide,
  emissive: 0xffc27a,
  emissiveIntensity: 0.55,
});
const SHADE_OFF = std(0xd9d0bf, 0.9, 0, { side: THREE.DoubleSide });

let haloTex: THREE.Texture | null = null;
/** A soft round glow, bright in the middle and gone at the edge. */
function haloTexture(): THREE.Texture {
  if (haloTex) return haloTex;
  const n = 128;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  r.addColorStop(0.6, 'rgba(255,255,255,0.14)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, n, n);
  haloTex = new THREE.CanvasTexture(c);
  haloTex.colorSpace = THREE.SRGBColorSpace;
  return haloTex;
}
let coneTex: THREE.Texture | null = null;
/** The light post's beam: strong under the lamp, fading out towards the ground and the cone's edge. */
function coneTexture(): THREE.Texture {
  if (coneTex) return coneTex;
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 128;
  const g = c.getContext('2d')!;
  const v = g.createLinearGradient(0, 0, 0, 128);
  v.addColorStop(0, 'rgba(255,255,255,1)');
  v.addColorStop(0.5, 'rgba(255,255,255,0.35)');
  v.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = v;
  g.fillRect(0, 0, 4, 128);
  coneTex = new THREE.CanvasTexture(c);
  coneTex.colorSpace = THREE.SRGBColorSpace;
  return coneTex;
}
const glow = (map: THREE.Texture, color: number) =>
  new THREE.MeshBasicMaterial({
    map,
    color,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    side: THREE.DoubleSide,
    fog: false,
  });
/** Halos: their opacity follows the night (see DecorRenderer.update). `base` is the full-night opacity. */
const HALOS = {
  wall: { mat: null as THREE.MeshBasicMaterial | null, base: 0.55, day: 0.18 },
  floor: { mat: null as THREE.MeshBasicMaterial | null, base: 0.4, day: 0.12 },
  cone: { mat: null as THREE.MeshBasicMaterial | null, base: 0.16, day: 0 },
};
function haloMat(kind: keyof typeof HALOS): THREE.MeshBasicMaterial {
  const h = HALOS[kind];
  if (!h.mat) h.mat = kind === 'cone' ? glow(coneTexture(), 0xffe6c4) : glow(haloTexture(), 0xffc98a);
  return h.mat;
}

// ---- canvases: rug pattern, banner cloth, log frame screen -------------------------------------------------------
function canvasTexture(
  w: number,
  h: number,
  paint: (g: CanvasRenderingContext2D) => void,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** The Warden sprout: two leaves on a stem inside a ring. */
function sprout(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  g.save();
  g.translate(cx, cy);
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineWidth = r * 0.09;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = r * 0.08;
  g.beginPath();
  g.moveTo(0, r * 0.62);
  g.quadraticCurveTo(r * 0.04, 0, 0, -r * 0.2);
  g.stroke();
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(0, -r * 0.05 + s * 0);
    g.quadraticCurveTo(s * r * 0.62, -r * 0.05, s * r * 0.55, -r * 0.55);
    g.quadraticCurveTo(s * r * 0.12, -r * 0.5, 0, -r * 0.05);
    g.fill();
  }
  g.restore();
}

let rugTex: THREE.Texture | null = null;
function rugTexture(): THREE.Texture {
  return (rugTex ??= canvasTexture(512, 360, (g) => {
    const W = 512;
    const H = 360;
    g.fillStyle = '#d7cdb8';
    g.fillRect(0, 0, W, H);
    // woven grain
    for (let y = 0; y < H; y += 3) {
      g.fillStyle = `rgba(80,60,30,${0.03 + ((y * 7) % 5) * 0.008})`;
      g.fillRect(0, y, W, 1);
    }
    const band = (inset: number, width: number, color: string) => {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
    };
    band(14, 16, '#1f5a63');
    band(34, 8, '#d08a2e');
    // diamond chain inside the border
    g.fillStyle = '#2c7d86';
    for (let x = 60; x < W - 50; x += 26)
      for (const y of [56, H - 56]) {
        g.beginPath();
        g.moveTo(x, y - 7);
        g.lineTo(x + 7, y);
        g.lineTo(x, y + 7);
        g.lineTo(x - 7, y);
        g.fill();
      }
    // central medallion
    g.fillStyle = '#c47e2a';
    g.beginPath();
    g.ellipse(W / 2, H / 2, 92, 74, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#e6dcc6';
    g.beginPath();
    g.ellipse(W / 2, H / 2, 78, 60, 0, 0, Math.PI * 2);
    g.fill();
    sprout(g, W / 2, H / 2 + 4, 44, '#1f5a63');
  }));
}

let bannerTex: THREE.Texture | null = null;
function bannerTexture(): THREE.Texture {
  return (bannerTex ??= canvasTexture(256, 560, (g) => {
    const W = 256;
    const H = 560;
    g.clearRect(0, 0, W, H);
    // swallowtail cloth shape
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(W, 0);
    g.lineTo(W, H);
    g.lineTo(W / 2, H - 70);
    g.lineTo(0, H);
    g.closePath();
    g.fillStyle = '#c77f28';
    g.fill();
    g.save();
    g.clip();
    for (let y = 0; y < H; y += 3) {
      g.fillStyle = `rgba(60,30,0,${0.04 + ((y * 13) % 7) * 0.006})`;
      g.fillRect(0, y, W, 1);
    }
    g.fillStyle = '#e6dcc6';
    g.fillRect(14, 0, 10, H);
    g.fillRect(W - 24, 0, 10, H);
    g.fillStyle = '#1f5a63';
    g.fillRect(0, 22, W, 16);
    sprout(g, W / 2, 190, 74, '#1f5a63');
    g.fillStyle = '#1f5a63';
    g.font = '700 30px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText('WARDENS', W / 2, 320);
    g.font = '500 17px system-ui, sans-serif';
    g.fillText('OF THE BASIN', W / 2, 348);
    g.restore();
  }));
}

const LOGS_W = 512;
const LOGS_H = 352;
let logs: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; key: string } | null = null;
function logsSurface() {
  if (!logs) {
    const canvas = document.createElement('canvas');
    canvas.width = LOGS_W;
    canvas.height = LOGS_H;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    logs = { canvas, tex, key: '' };
    paintLogs([]);
  }
  return logs;
}
/** The Log Frame's screen: every Warden log, its title once found. */
function paintLogs(found: readonly string[]) {
  const s = logsSurface();
  const key = found.join(',');
  if (s.key === key && key !== '') return;
  s.key = key;
  const g = s.canvas.getContext('2d')!;
  g.fillStyle = '#0d1517';
  g.fillRect(0, 0, LOGS_W, LOGS_H);
  g.fillStyle = 'rgba(255,255,255,0.025)';
  for (let y = 0; y < LOGS_H; y += 4) g.fillRect(0, y, LOGS_W, 1);
  sprout(g, 50, 46, 22, '#d08a2e');
  g.fillStyle = '#f0c27a';
  g.font = '700 30px system-ui, sans-serif';
  g.textBaseline = 'middle';
  g.fillText('WARDEN LOGS', 88, 46);
  const n = foundIn(found, activeZone());
  g.fillStyle = '#7f9a94';
  g.font = '500 20px system-ui, sans-serif';
  g.textAlign = 'right';
  g.fillText(`${n} / ${LOG_COUNT} found`, LOGS_W - 28, 48);
  g.textAlign = 'left';
  g.fillStyle = '#d08a2e';
  g.fillRect(28, 82, LOGS_W - 56, 2);
  logsOf(activeZone()).forEach((l, i) => {
    const y = 132 + i * 72;
    const got = found.includes(l.id);
    g.fillStyle = got ? '#9fe3b0' : '#33484a';
    g.beginPath();
    g.arc(46, y, 13, 0, Math.PI * 2);
    g.fill();
    if (got) {
      g.strokeStyle = '#0d1517';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(39, y);
      g.lineTo(45, y + 6);
      g.lineTo(54, y - 6);
      g.stroke();
    }
    g.fillStyle = got ? '#e8f1ec' : '#4f6466';
    g.font = `${got ? 600 : 500} 26px system-ui, sans-serif`;
    g.fillText(got ? l.title : 'Not found yet', 76, y);
  });
  s.tex.needsUpdate = true;
}

// ---- model building --------------------------------------------------------------------------------------------
class Parts {
  readonly root = new THREE.Group();
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private one = new THREE.Vector3(1, 1, 1);

  /** Add `geo` (consumed) at a position/rotation, merged into its material's mesh. */
  add(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    this.m.compose(new THREE.Vector3(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz)), this.one);
    geo.applyMatrix4(this.m);
    const flat = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(flat.attributes))
      if (k !== 'position' && k !== 'normal' && k !== 'uv') flat.deleteAttribute(k);
    if (!flat.getAttribute('uv'))
      flat.setAttribute(
        'uv',
        new THREE.BufferAttribute(new Float32Array(flat.getAttribute('position').count * 2), 2),
      );
    (this.parts.get(mat) ?? this.parts.set(mat, []).get(mat)!).push(flat);
  }
  box(
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    this.add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, rx, ry, rz);
  }
  rbox(
    w: number,
    h: number,
    d: number,
    r: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
  ) {
    this.add(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2) * 0.999), mat, x, y, z, rx);
  }
  cyl(
    rt: number,
    rb: number,
    h: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    rz = 0,
    seg = 16,
  ) {
    this.add(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z, rx, 0, rz);
  }
  /** A separate named mesh (not merged): for parts that change at run time. */
  named(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, shadow = true) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    this.root.add(mesh);
    return mesh;
  }
  /** A glow halo (hidden until DecorRenderer lights it). */
  halo(kind: keyof typeof HALOS, geo: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0) {
    const mesh = this.named(`decor_halo_${kind}_blend`, geo, haloMat(kind), x, y, z, false);
    mesh.rotation.x = rx;
    mesh.renderOrder = 3;
    mesh.visible = false;
    mesh.userData.noAO = true;
    return mesh;
  }
  done(): THREE.Group {
    const opaque: THREE.BufferGeometry[] = [];
    const clear: THREE.BufferGeometry[] = [];
    for (const [m, list] of this.parts) {
      const mat = m as THREE.MeshStandardMaterial;
      const see = mat.transparent;
      const em = mat.emissive.clone().multiplyScalar(mat.emissiveIntensity);
      for (const g of list) {
        const n = g.getAttribute('position').count;
        const col = new Float32Array(n * (see ? 4 : 3));
        const pbr = new Float32Array(n * 3);
        const emit = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          if (see) col.set([mat.color.r, mat.color.g, mat.color.b, mat.opacity], i * 4);
          else col.set([mat.color.r, mat.color.g, mat.color.b], i * 3);
          pbr.set([mat.metalness, mat.roughness, 0], i * 3);
          emit.set([em.r, em.g, em.b], i * 3);
        }
        g.setAttribute('color', new THREE.BufferAttribute(col, see ? 4 : 3));
        g.setAttribute('aPbr', new THREE.BufferAttribute(pbr, 3));
        g.setAttribute('aEmit', new THREE.BufferAttribute(emit, 3));
        (see ? clear : opaque).push(g);
      }
    }
    if (opaque.length) {
      const mesh = new THREE.Mesh(mergeGeometries(opaque)!, merged());
      mesh.castShadow = mesh.receiveShadow = true;
      this.root.add(mesh);
    }
    if (clear.length) {
      const mesh = new THREE.Mesh(mergeGeometries(clear)!, CLEAR);
      mesh.name = 'decor_clear_blend';
      mesh.renderOrder = 2;
      this.root.add(mesh);
    }
    return this.root;
  }
}

let mergedMat: THREE.MeshStandardMaterial | null = null;
/** The one material every base extra's merged mesh uses (shared with the machines' program). */
const merged = () => (mergedMat ??= patchedMaterial(null));
/** Jars and other see-through bits, merged per model. */
const CLEAR = new THREE.MeshStandardMaterial({
  vertexColors: true,
  transparent: true,
  depthWrite: false,
  roughness: 0.15,
  metalness: 0.1,
});

/** Deterministic 0..1 noise for scattering leaves and shelf clutter. */
const rnd = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

function bed(p: Parts) {
  const L = 2.15;
  // legs, base and rails
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) p.cyl(0.035, 0.03, 0.14, M.graphite, sx * 0.48, 0.07, sz * 0.98);
  p.rbox(1.06, 0.09, L - 0.08, 0.02, M.graphite, 0, 0.185, 0);
  for (const sx of [-1, 1]) p.rbox(0.05, 0.12, L - 0.14, 0.015, M.satin, sx * 0.53, 0.24, 0.02);
  // mattress, pillow and a teal blanket folded back at the top
  p.rbox(1.0, 0.2, L - 0.2, 0.06, M.canvas, 0, 0.33, 0.04);
  p.rbox(0.62, 0.12, 0.36, 0.05, M.pillow, 0, 0.485, -0.74);
  p.rbox(1.08, 0.05, 1.32, 0.02, M.teal, 0, 0.445, 0.36);
  p.rbox(1.09, 0.075, 0.18, 0.03, M.tealDeep, 0, 0.47, -0.32);
  for (const sx of [-1, 1]) p.rbox(0.03, 0.2, 1.32, 0.012, M.teal, sx * 0.54, 0.35, 0.36);
  p.rbox(1.08, 0.2, 0.03, 0.012, M.teal, 0, 0.35, 1.02);
  // headboard with an ochre Warden stripe and a reading light, low footboard
  p.rbox(1.12, 0.66, 0.07, 0.025, M.graphite, 0, 0.62, -L / 2 + 0.035);
  p.box(1.0, 0.05, 0.02, M.ochre, 0, 0.84, -L / 2 + 0.075);
  p.box(0.34, 0.025, 0.02, M.strip, 0, 0.91, -L / 2 + 0.075);
  p.rbox(1.12, 0.2, 0.05, 0.02, M.graphite, 0, 0.27, L / 2 - 0.025);
}

function wallLamp(p: Parts, light: { y: number; z: number }) {
  const back = -MACHINE_DATA.wall_lamp.d / 2;
  const y = light.y;
  p.rbox(0.15, 0.3, 0.03, 0.012, M.graphite, 0, y + 0.02, back + 0.015);
  p.box(0.12, 0.02, 0.031, M.ochre, 0, y - 0.09, back + 0.016);
  p.cyl(0.014, 0.014, 0.2, M.satin, 0, y + 0.07, back + 0.11, Math.PI / 2);
  // open cone shade pointing down, bulb inside, a cap on top
  p.add(new THREE.CylinderGeometry(0.06, 0.13, 0.15, 28, 1, true), M.satin, 0, y, light.z);
  p.cyl(0.062, 0.062, 0.02, M.graphite, 0, y + 0.08, light.z, 0, 0, 24);
  p.cyl(0.02, 0.02, 0.05, M.graphite, 0, y + 0.095, light.z - 0.06, Math.PI / 2.6);
  p.named('decor_bulb', new THREE.SphereGeometry(0.045, 16, 12), BULB_ON, 0, y - 0.025, light.z, false);
  // a warm wash on the wall and a pool on the floor below it
  p.halo('wall', new THREE.PlaneGeometry(1.5, 1.7), 0, y - 0.25, back + 0.004);
  p.halo('floor', new THREE.CircleGeometry(1.1, 32), 0, 0.012, light.z + 0.5, -Math.PI / 2);
}

function floorLamp(p: Parts, light: { y: number }) {
  p.cyl(0.17, 0.19, 0.04, M.graphite, 0, 0.02, 0, 0, 0, 32);
  p.cyl(0.05, 0.08, 0.05, M.satin, 0, 0.065, 0, 0, 0, 20);
  p.cyl(0.015, 0.015, 1.3, M.satin, 0, 0.73, 0);
  p.cyl(0.026, 0.026, 0.07, M.ochre, 0, 0.95, 0);
  // drum shade of warm fabric, wire spokes, bulb inside
  const shade = p.named(
    'decor_shade',
    new THREE.CylinderGeometry(0.17, 0.21, 0.3, 32, 1, true),
    SHADE_ON,
    0,
    light.y,
    0,
  );
  shade.receiveShadow = false;
  p.add(new THREE.TorusGeometry(0.21, 0.006, 6, 40), M.graphite, 0, light.y - 0.15, 0, Math.PI / 2);
  p.add(new THREE.TorusGeometry(0.17, 0.006, 6, 40), M.graphite, 0, light.y + 0.15, 0, Math.PI / 2);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    p.box(0.17, 0.006, 0.006, M.graphite, Math.cos(a) * 0.085, light.y + 0.1, Math.sin(a) * 0.085, 0, -a);
  }
  p.named('decor_bulb', new THREE.SphereGeometry(0.05, 16, 12), BULB_ON, 0, light.y + 0.02, 0, false);
  p.halo('floor', new THREE.CircleGeometry(1.5, 40), 0, 0.012, 0, -Math.PI / 2);
}

function lightPost(p: Parts, light: { y: number; z: number }) {
  p.rbox(0.5, 0.22, 0.5, 0.04, M.concrete, 0, 0.06, 0);
  p.cyl(0.1, 0.13, 0.08, M.graphite, 0, 0.2, 0, 0, 0, 8);
  p.cyl(0.055, 0.08, 2.62, M.graphite, 0, 1.5, 0, 0, 0, 8);
  p.cyl(0.085, 0.085, 0.14, M.ochre, 0, 1.05, 0, 0, 0, 8);
  p.cyl(0.07, 0.06, 0.08, M.satin, 0, 2.84, 0, 0, 0, 8);
  // arm out over the path with a brace, and the lamp head
  p.box(0.07, 0.06, light.z + 0.05, M.graphite, 0, light.y + 0.1, light.z / 2 - 0.02);
  p.box(0.04, 0.04, 0.46, M.graphite, 0, light.y - 0.07, 0.2, -0.62);
  p.rbox(0.28, 0.09, 0.38, 0.03, M.graphite, 0, light.y + 0.06, light.z);
  p.box(0.2, 0.03, 0.3, M.satin, 0, light.y + 0.12, light.z);
  p.named('decor_lens', new THREE.BoxGeometry(0.22, 0.02, 0.3), LENS_ON, 0, light.y + 0.01, light.z, false);
  // a faint beam in the dusty air at night
  const h = light.y - 0.02;
  p.halo('cone', new THREE.CylinderGeometry(0.12, 1.7, h, 32, 1, true), 0, h / 2, light.z);
}

function table(p: Parts) {
  p.rbox(1.4, 0.05, 0.8, 0.018, M.composite, 0, 0.735, 0);
  p.rbox(1.36, 0.03, 0.76, 0.01, M.graphite, 0, 0.697, 0);
  for (const sx of [-1, 1]) {
    // trestle ends: two legs, a foot bar with ochre caps and a top rail
    for (const sz of [-1, 1]) p.box(0.05, 0.66, 0.05, M.satin, sx * 0.6, 0.35, sz * 0.27);
    p.rbox(0.07, 0.05, 0.74, 0.015, M.graphite, sx * 0.6, 0.025, 0);
    for (const sz of [-1, 1]) p.box(0.08, 0.03, 0.04, M.ochre, sx * 0.6, 0.015, sz * 0.385);
    p.box(0.05, 0.04, 0.6, M.graphite, sx * 0.6, 0.66, 0);
  }
  p.box(1.15, 0.05, 0.04, M.graphite, 0, 0.24, 0);
  // a mug and a data slate left on top
  p.cyl(0.04, 0.036, 0.09, M.ochre, 0.42, 0.805, 0.12, 0, 0, 20);
  p.add(
    new THREE.TorusGeometry(0.024, 0.007, 6, 14, Math.PI),
    M.ochre,
    0.462,
    0.81,
    0.12,
    0,
    0,
    -Math.PI / 2,
  );
  p.rbox(0.26, 0.012, 0.18, 0.004, M.graphite, -0.25, 0.767, -0.08);
  p.box(0.22, 0.002, 0.14, M.strip, -0.25, 0.774, -0.08);
}

function chair(p: Parts) {
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) p.cyl(0.016, 0.014, 0.42, M.satin, sx * 0.2, 0.21, sz * 0.19);
  p.rbox(0.46, 0.03, 0.44, 0.01, M.graphite, 0, 0.425, 0);
  p.rbox(0.46, 0.07, 0.44, 0.03, M.teal, 0, 0.475, 0.005);
  for (const sx of [-1, 1]) p.cyl(0.014, 0.014, 0.48, M.satin, sx * 0.2, 0.68, -0.2, -0.12);
  p.rbox(0.44, 0.24, 0.05, 0.022, M.teal, 0, 0.74, -0.225, -0.12);
  p.box(0.4, 0.03, 0.02, M.ochre, 0, 0.88, -0.24, -0.12);
}

function shelf(p: Parts) {
  const d = MACHINE_DATA.shelf.d;
  for (const sx of [-1, 1]) p.rbox(0.04, 1.85, d - 0.02, 0.01, M.graphite, sx * 0.58, 0.925, 0);
  p.box(1.12, 1.8, 0.012, M.panel, 0, 0.92, -d / 2 + 0.012);
  const levels = [0.08, 0.5, 0.92, 1.34, 1.76];
  for (const y of levels) {
    p.box(1.13, 0.025, d - 0.04, M.satin, 0, y, 0);
    p.box(1.13, 0.03, 0.012, M.ochre, 0, y, d / 2 - 0.026);
  }
  // clutter, the same on every shelf unit
  let k = 1;
  for (let li = 0; li < 4; li++) {
    const y = levels[li] + 0.0125;
    let x = -0.5;
    while (x < 0.48) {
      const r = rnd(k++);
      if (r < 0.3) {
        const w = 0.16 + rnd(k++) * 0.1;
        const h = 0.12 + rnd(k++) * 0.12;
        p.rbox(w, h, 0.22, 0.012, rnd(k++) < 0.5 ? M.ochre : M.tealDeep, x + w / 2, y + h / 2, -0.02);
        x += w + 0.04;
      } else if (r < 0.55) {
        const h = 0.12 + rnd(k++) * 0.1;
        p.cyl(0.045, 0.045, h, M.jar, x + 0.05, y + h / 2, 0.02, 0, 0, 14);
        p.cyl(0.047, 0.047, 0.02, M.graphite, x + 0.05, y + h + 0.01, 0.02, 0, 0, 14);
        x += 0.13;
      } else if (r < 0.8) {
        const n = 3 + Math.floor(rnd(k++) * 4);
        for (let b = 0; b < n && x < 0.5; b++) {
          const h = 0.2 + rnd(k++) * 0.08;
          const books = [M.book1, M.book2, M.book3];
          p.box(0.035, h, 0.22, books[Math.floor(rnd(k++) * 3)], x + 0.02, y + h / 2, -0.02);
          x += 0.04;
        }
        x += 0.05;
      } else {
        p.cyl(0.06, 0.07, 0.18, M.rust, x + 0.07, y + 0.09, 0, 0, 0, 16);
        x += 0.17;
      }
    }
  }
  // a small fern on the top shelf
  pottedSprig(p, 0.32, levels[4] + 0.0125, 0, 0.5);
}

/** A small potted plant (for the shelf), merged into the model. */
function pottedSprig(p: Parts, x: number, y: number, z: number, s: number) {
  p.cyl(0.1 * s, 0.075 * s, 0.16 * s, M.glaze, x, y + 0.08 * s, z, 0, 0, 18);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    p.add(leafGeometry(0.4 * s, 0.07 * s, 0.6), i % 2 ? M.leaf : M.leafDark, x, y + 0.15 * s, z, 0, a, 0);
  }
}

/** One arching leaf: a tapered strip bent outward and down, base at the origin, reaching along +x. */
function leafGeometry(len: number, width: number, droop: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(len, width, 8, 1);
  g.translate(len / 2, 0, 0);
  g.rotateX(-Math.PI / 2);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getX(i) / len;
    // taper to a point at the tip and a little at the stem, then arch up and over
    const taper = Math.sin(Math.min(1, t * 1.05) * Math.PI) * 0.85 + 0.15 * (1 - t);
    pos.setZ(i, pos.getZ(i) * taper);
    pos.setY(i, len * (0.55 * t - droop * t * t));
    // a slight fold along the midrib
    pos.setY(i, pos.getY(i) - Math.abs(pos.getZ(i)) * 0.35);
  }
  g.computeVertexNormals();
  return g;
}

function rug(p: Parts) {
  const { w, d } = MACHINE_DATA.rug;
  p.rbox(w - 0.02, 0.014, d - 0.02, 0.006, M.tealDeep, 0, 0.008, 0);
  const top = p.named(
    'decor_rug',
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshStandardMaterial({ map: rugTexture(), roughness: 1, metalness: 0 }),
    0,
    0.0165,
    0,
    false,
  );
  top.rotation.x = -Math.PI / 2;
}

/** A sheepskin-soft rug of Puffram wool: a lumpy pile with a wavering edge, rose in the middle and cream round it. */
function fleeceRug(p: Parts) {
  const { w, d } = MACHINE_DATA.fleece_rug;
  const NX = 84;
  const NZ = 58;
  const g = new THREE.PlaneGeometry(w, d, NX, NZ).rotateX(-Math.PI / 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const wave = (x: number, z: number) =>
    Math.abs(Math.sin(x * 31 + Math.sin(z * 23) * 1.4) * Math.cos(z * 34 + Math.sin(x * 19) * 1.3));
  for (let i = 0; i < pos.count; i++) {
    const [ix, iz] = [i % (NX + 1), Math.floor(i / (NX + 1))];
    let [x, z] = [pos.getX(i), pos.getZ(i)];
    // from the middle out: 0 .. 1 at the edge, along a rounded, wavering outline
    const [u, v] = [(x / w) * 2, (z / d) * 2];
    const a = Math.atan2(v, u);
    const square = Math.max(Math.abs(u), Math.abs(v));
    const round = Math.pow(Math.abs(u) ** 4 + Math.abs(v) ** 4, 0.25) || 1;
    const pull = (square / round) * (0.955 + 0.022 * Math.sin(a * 9) + 0.018 * Math.sin(a * 23 + 1));
    [x, z] = [x * pull, z * pull];
    const edge = Math.min(1, (1 - square) * 7);
    const jitter = (rnd(ix * 3 + iz * 131) - 0.5) * 0.006;
    pos.setXYZ(i, x + jitter, 0.004 + edge ** 0.5 * (0.026 + 0.02 * wave(x, z) + jitter), z + jitter);
  }
  g.computeVertexNormals();
  p.named(
    'decor_fleece_rug',
    g,
    new THREE.MeshStandardMaterial({ map: fleeceTexture(), roughness: 1, metalness: 0 }),
    0,
    0,
    0,
    false,
  );
}

let fleeceTex: THREE.Texture | null = null;
/** Curls of wool, cream round the edge and pale rose within. */
export function fleeceTexture(): THREE.Texture {
  return (fleeceTex ??= canvasTexture(768, 526, (g) => {
    const [W, H] = [768, 526];
    g.fillStyle = '#cbb8ac';
    g.fillRect(0, 0, W, H);
    g.lineCap = 'round';
    // thousands of little curls, dark at the roots first and pale at the tips last
    for (let i = 0; i < 15000; i++) {
      const x = rnd(i) * W;
      const y = rnd(i + 0.37) * H;
      const [u, v] = [(x / W) * 2 - 1, (y / H) * 2 - 1];
      const rose = Math.max(0, Math.min(1, (1.02 - Math.hypot(u, v) + (rnd(i + 0.71) - 0.5) * 0.5) * 1.5));
      const tip = i / 15000;
      const mix = (cream: number, pink: number) =>
        Math.round((cream + (pink - cream) * rose) * (0.72 + 0.3 * tip + (rnd(i + 0.13) - 0.5) * 0.1));
      g.strokeStyle = `rgb(${mix(238, 226)},${mix(224, 178)},${mix(208, 172)})`;
      g.lineWidth = 1.2 + rnd(i + 0.9) * 1.2;
      const a = rnd(i + 0.53) * Math.PI * 2;
      g.beginPath();
      g.arc(x, y, 2.5 + rnd(i + 0.29) * 4, a, a + 2.4 + rnd(i + 0.6) * 2);
      g.stroke();
    }
  }));
}

function plantPot(p: Parts) {
  // a glazed pot turned on a lathe, with a bone rim
  const prof = [
    [0.0, 0.0],
    [0.15, 0.0],
    [0.16, 0.02],
    [0.2, 0.2],
    [0.235, 0.38],
    [0.245, 0.4],
    [0.245, 0.43],
    [0.215, 0.43],
    [0.21, 0.4],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  p.add(new THREE.LatheGeometry(prof, 36), M.glaze);
  p.add(new THREE.TorusGeometry(0.236, 0.016, 8, 40), M.canvas, 0, 0.415, 0, Math.PI / 2);
  p.cyl(0.212, 0.212, 0.02, M.soil, 0, 0.395, 0, 0, 0, 32);
  // the plant grows from the soil (scaled by DecorRenderer)
  const plant = new Parts();
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * Math.PI * 2 + rnd(i) * 0.6;
    const len = 0.32 + rnd(i + 20) * 0.26;
    const mat = [M.leaf, M.leafDark, M.leafLight][i % 3];
    plant.add(
      leafGeometry(len, 0.08 + rnd(i + 40) * 0.04, 0.35 + rnd(i + 60) * 0.4),
      mat,
      0,
      rnd(i + 80) * 0.06,
      0,
      0,
      a,
      0,
    );
  }
  // a few upright young leaves in the middle
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.4;
    const g = leafGeometry(0.34, 0.07, 0.05);
    g.rotateZ(0.9);
    plant.add(g, M.leafLight, 0, 0.02, 0, 0, a, 0);
  }
  plant.cyl(0.012, 0.018, 0.18, M.leafDark, 0, 0.09, 0, 0, 0, 6);
  const g = plant.done();
  g.name = 'decor_plant';
  g.position.y = 0.4;
  p.root.add(g);
}

function banner(p: Parts) {
  const back = -MACHINE_DATA.banner.d / 2;
  const top = 2.45;
  for (const sx of [-1, 1]) {
    p.box(0.03, 0.08, 0.08, M.graphite, sx * 0.36, top + 0.02, back + 0.04);
  }
  p.cyl(0.014, 0.014, 0.86, M.satin, 0, top, back + 0.075, 0, Math.PI / 2);
  for (const sx of [-1, 1])
    p.add(new THREE.SphereGeometry(0.025, 12, 8), M.ochre, sx * 0.44, top, back + 0.075);
  // the cloth hangs from the rod with a gentle ripple
  const w = 0.7;
  const h = 1.54;
  const geo = new THREE.PlaneGeometry(w, h, 10, 16);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const yy = pos.getY(i);
    const fall = (h / 2 - yy) / h;
    pos.setZ(i, Math.sin((x / w) * Math.PI * 2.2) * 0.012 * (0.3 + fall) + fall * 0.01);
  }
  geo.computeVertexNormals();
  const cloth = p.named(
    'decor_cloth',
    geo,
    new THREE.MeshStandardMaterial({
      map: bannerTexture(),
      roughness: 0.95,
      side: THREE.DoubleSide,
      alphaTest: 0.5,
    }),
    0,
    top - 0.015 - h / 2,
    back + 0.07,
  );
  cloth.castShadow = true;
}

function logFrame(p: Parts) {
  const back = -MACHINE_DATA.log_frame.d / 2;
  const y = 1.55;
  p.rbox(0.86, 0.62, 0.05, 0.02, M.graphite, 0, y, back + 0.025);
  p.box(0.86, 0.03, 0.052, M.ochre, 0, y - 0.29, back + 0.026);
  p.box(0.2, 0.025, 0.02, M.strip, 0, y + 0.285, back + 0.05);
  const scr = p.named(
    'decor_logs',
    new THREE.PlaneGeometry(0.78, 0.536),
    new THREE.MeshBasicMaterial({ map: logsSurface().tex, toneMapped: false }),
    0,
    y + 0.005,
    back + 0.0515,
    false,
  );
  scr.receiveShadow = false;
}

/** The model for one kind of base extra (shared by every instance; machines.ts clones it). */
export function buildDecorModel(kind: DecorKind): THREE.Group {
  const p = new Parts();
  const def = MACHINE_DATA[kind];
  switch (kind) {
    case 'bed':
      bed(p);
      break;
    case 'wall_lamp':
      wallLamp(p, def.light!);
      break;
    case 'floor_lamp':
      floorLamp(p, def.light!);
      break;
    case 'light_post':
      lightPost(p, def.light!);
      break;
    case 'table':
      table(p);
      break;
    case 'chair':
      chair(p);
      break;
    case 'shelf':
      shelf(p);
      break;
    case 'fleece_rug':
      fleeceRug(p);
      break;
    case 'rug':
      rug(p);
      break;
    case 'plant_pot':
      plantPot(p);
      break;
    case 'banner':
      banner(p);
      break;
    case 'log_frame':
      logFrame(p);
      break;
  }
  const root = p.done();
  root.name = `proc_decor_${kind}`;
  return root;
}

// ---- live state: lamps on/off, glow at night, plants growing, the logs screen ----------------------------------
interface Live {
  bulbs: THREE.Mesh[];
  lenses: THREE.Mesh[];
  shades: THREE.Mesh[];
  halos: THREE.Mesh[];
  plant: THREE.Object3D | null;
  lit: boolean | null;
}

export class DecorRenderer {
  private live = new WeakMap<MachineInstance, Live>();

  private parts(inst: MachineInstance): Live {
    let l = this.live.get(inst);
    if (!l) {
      l = { bulbs: [], lenses: [], shades: [], halos: [], plant: null, lit: null };
      inst.group.traverse((o) => {
        if (o.name === 'decor_bulb') l!.bulbs.push(o as THREE.Mesh);
        else if (o.name === 'decor_lens') l!.lenses.push(o as THREE.Mesh);
        else if (o.name === 'decor_shade') l!.shades.push(o as THREE.Mesh);
        else if (o.name.startsWith('decor_halo')) l!.halos.push(o as THREE.Mesh);
        else if (o.name === 'decor_plant') l!.plant = o;
      });
      this.live.set(inst, l);
    }
    return l;
  }

  /** Per frame (cheap): light or darken lamps, set halo strength for the time of day, grow plants. */
  update(
    machines: readonly Machine[],
    instances: ReadonlyMap<number, MachineInstance>,
    night: number,
    logsFound: readonly string[],
  ) {
    for (const k of Object.keys(HALOS) as (keyof typeof HALOS)[]) {
      const h = HALOS[k];
      if (h.mat) h.mat.opacity = h.day + (h.base - h.day) * night;
    }
    let frames = false;
    for (const m of machines) {
      const d = MACHINE_DATA[m.type];
      if (d?.procedural !== 'decor') continue;
      if (d.family === 'log_frame') frames = true;
      const inst = instances.get(m.id);
      if (!inst) continue;
      const l = this.parts(inst);
      if (d.light) {
        const lit = m.working;
        if (lit !== l.lit) {
          l.lit = lit;
          for (const b of l.bulbs) b.material = lit ? BULB_ON : BULB_OFF;
          for (const b of l.lenses) b.material = lit ? LENS_ON : BULB_OFF;
          for (const s of l.shades) s.material = lit ? SHADE_ON : SHADE_OFF;
          for (const h of l.halos) h.visible = lit;
        }
      }
      if (l.plant) {
        const t = Math.min(1, (m.growth ?? 0) / PLANT_POT_GROW);
        const e = t * t * (3 - 2 * t);
        l.plant.scale.setScalar(0.18 + 0.82 * e);
      }
    }
    if (frames) paintLogs(logsFound);
  }
}

/** World position of a lamp's light (for the real point lights main.ts hands out), or null for non-lamps. */
export function lampPosition(m: Machine): [number, number, number] | null {
  const l = MACHINE_DATA[m.type]?.light;
  if (!l) return null;
  // rotate the model-space offset (0, y, z) by the machine's quarter turns (three.js rotation.y)
  const a = (m.rot * Math.PI) / 2;
  return [m.x + Math.sin(a) * l.z, m.y + l.y - 0.05, m.z + Math.cos(a) * l.z];
}
