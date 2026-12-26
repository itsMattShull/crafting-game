import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BEACON_COLORS, beaconColor, isBeacon } from '../sim/beacons';
import type { Machine } from '../sim/machines';
import type { MachineInstance } from './machines';

/**
 * Beacons: the post itself (built in code, a machine template like the wall screens) and, per beacon, its coloured
 * lamp and a light column that shows through the haze (brighter at night) so the player can find it by eye even
 * without the Compass. The column is drawn apart from the machine models, so it is still seen far past the
 * machines' draw distance.
 */

const LAMP = 'beacon_lamp';
/** Height of the lamp's top above the ground: the column starts there. */
const TOP = 2.22;

/** The model: a three-footed base, a slim satin post with an ochre band, a small solar fin and a caged lamp. */
export function buildBeaconModel(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'proc_beacon';
  const graphite = new THREE.MeshStandardMaterial({ color: 0x2a2f34, metalness: 0.7, roughness: 0.35 });
  const satin = new THREE.MeshStandardMaterial({ color: 0xc4ccd0, metalness: 0.85, roughness: 0.28 });
  const ochre = new THREE.MeshStandardMaterial({ color: 0xd08a2e, metalness: 0.35, roughness: 0.45 });
  const solar = new THREE.MeshStandardMaterial({ color: 0x1b2d52, metalness: 0.4, roughness: 0.18 });
  // parts are gathered per material and merged at the end: a handful of draw calls per beacon, not twenty
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    g.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
        new THREE.Vector3(1, 1, 1),
      ),
    );
    const flat = g.index ? g.toNonIndexed() : g;
    flat.deleteAttribute('uv');
    (parts.get(m) ?? parts.set(m, []).get(m)!).push(flat);
  };
  // base: a low rounded hub with three splayed feet
  add(new THREE.CylinderGeometry(0.13, 0.2, 0.14, 24), graphite, 0, 0.07, 0);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.3;
    add(
      new THREE.BoxGeometry(0.05, 0.035, 0.26),
      graphite,
      Math.sin(a) * 0.16,
      0.03,
      Math.cos(a) * 0.16,
      -0.18,
      a,
      0,
    );
    add(new THREE.SphereGeometry(0.03, 10, 8), satin, Math.sin(a) * 0.27, 0.02, Math.cos(a) * 0.27);
  }
  // post with an ochre Warden band
  add(new THREE.CylinderGeometry(0.038, 0.048, 1.72, 16), satin, 0, 0.96, 0);
  add(new THREE.CylinderGeometry(0.055, 0.055, 0.12, 16), ochre, 0, 0.92, 0);
  add(new THREE.TorusGeometry(0.05, 0.012, 8, 20), graphite, 0, 1.82, 0, Math.PI / 2);
  // a small solar fin that keeps it lit without power
  add(new THREE.BoxGeometry(0.012, 0.2, 0.26), graphite, 0.05, 1.4, 0, 0, 0, -0.5);
  add(new THREE.BoxGeometry(0.004, 0.18, 0.24), solar, 0.058, 1.404, 0, 0, 0, -0.5);
  // the lamp: a glowing core in a slim cage with a domed cap
  const lamp = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.16, 6, 16), lampMaterial(0));
  lamp.position.y = 2.02;
  lamp.name = LAMP;
  root.add(lamp);
  add(new THREE.CylinderGeometry(0.1, 0.085, 0.05, 20), graphite, 0, 1.87, 0);
  add(new THREE.CylinderGeometry(0.06, 0.1, 0.06, 20), graphite, 0, 2.19, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    add(
      new THREE.CylinderGeometry(0.008, 0.008, 0.3, 6),
      satin,
      Math.sin(a) * 0.095,
      2.03,
      Math.cos(a) * 0.095,
    );
  }
  for (const [m, list] of parts) {
    const mesh = new THREE.Mesh(mergeGeometries(list)!, m);
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
  }
  return root;
}

const lampMats = new Map<number, THREE.MeshStandardMaterial>();
/** Shared glowing lamp material per colour (its glow follows the night, see setNight). */
function lampMaterial(c: number): THREE.MeshStandardMaterial {
  let m = lampMats.get(c);
  if (!m) {
    const col = new THREE.Color(BEACON_COLORS[c].hex);
    // a dark body so the glow alone gives the colour (lit colour on top of it washes out to white)
    m = new THREE.MeshStandardMaterial({
      color: 0x101010,
      emissive: col,
      emissiveIntensity: 1,
      roughness: 0.3,
      metalness: 0,
      toneMapped: false,
    });
    lampMats.set(c, m);
  }
  return m;
}

let beamTex: THREE.Texture | null = null;
/** A soft vertical band: bright core, soft edges, fading out towards the top. */
function beamTexture(): THREE.Texture {
  if (beamTex) return beamTex;
  const w = 64;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const gx = g.createLinearGradient(0, 0, w, 0);
  gx.addColorStop(0, 'rgba(255,255,255,0)');
  gx.addColorStop(0.3, 'rgba(255,255,255,0.45)');
  gx.addColorStop(0.5, 'rgba(255,255,255,1)');
  gx.addColorStop(0.7, 'rgba(255,255,255,0.45)');
  gx.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gx;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'destination-in';
  const gy = g.createLinearGradient(0, 0, 0, h);
  gy.addColorStop(0, 'rgba(0,0,0,0)');
  gy.addColorStop(0.55, 'rgba(0,0,0,0.5)');
  gy.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = gy;
  g.fillRect(0, 0, w, h);
  beamTex = new THREE.CanvasTexture(c);
  beamTex.colorSpace = THREE.SRGBColorSpace;
  return beamTex;
}

/** A colour pushed away from its grey by `k`, so a grade that pulls saturation down by 1/k gives it back. */
function boosted(hex: string, k: number): THREE.Color {
  const c = new THREE.Color(hex);
  const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const f = (v: number) => Math.min(1, Math.max(0, l + (v - l) * k));
  return c.setRGB(f(c.r), f(c.g), f(c.b));
}

interface Column {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  color: number;
}

const beamMaterial = () =>
  new THREE.MeshBasicMaterial({
    map: beamTexture(),
    transparent: true,
    depthWrite: false,
    // normal blending, not additive: an additive glow all but vanishes against the bright daytime haze
    blending: THREE.NormalBlending,
    fog: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

export class BeaconRenderer {
  readonly group = new THREE.Group();
  private columns = new Map<number, Column>();
  private geo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  private t = 0;

  /** A light beam, for the loading warm-up. */
  standIns(): THREE.Object3D[] {
    return [new THREE.Mesh(this.geo, beamMaterial())];
  }

  /** Per frame: columns match the beacons, face the camera, widen with distance; lamps take each beacon's colour. */
  update(
    dt: number,
    machines: readonly Machine[],
    instances: ReadonlyMap<number, MachineInstance>,
    camera: THREE.Camera,
    night: number,
    /** the colour grade's saturation (render/post.ts): beacon colours are pre-boosted so they still read true */
    sat = 1,
  ) {
    this.t += dt;
    const boost = 1 / Math.max(0.35, sat);
    const tint = BEACON_COLORS.map((c) => boosted(c.hex, boost));
    const live = new Set<number>();
    const cp = camera.position;
    for (const m of machines) {
      if (!isBeacon(m)) continue;
      live.add(m.id);
      const c = beaconColor(m);
      let col = this.columns.get(m.id);
      if (!col) {
        const mesh = new THREE.Mesh(this.geo, beamMaterial());
        mesh.frustumCulled = false;
        mesh.renderOrder = 3;
        mesh.userData.noAO = true;
        this.group.add(mesh);
        col = { mesh, color: -1 };
        this.columns.set(m.id, col);
      }
      col.color = c;
      col.mesh.material.color.copy(tint[c]);
      const d = Math.hypot(m.x - cp.x, m.z - cp.z);
      // a few pixels wide however far away, and tall enough to rise over the haze and the low hills
      const w = 0.3 + d * 0.009;
      const h = 34 + d * 0.07;
      col.mesh.position.set(m.x, m.y + TOP, m.z);
      col.mesh.scale.set(w, h, 1);
      col.mesh.rotation.set(0, Math.atan2(cp.x - m.x, cp.z - m.z), 0);
      // never in the player's face up close; stronger at night, with a slow breath
      const near = Math.min(1, Math.max(0.15, (d - 3) / 12));
      const pulse = 0.92 + 0.08 * Math.sin(this.t * 1.7 + m.id);
      col.mesh.material.opacity = Math.min(1, (0.72 + 0.2 * night) * near * pulse);
      // the post's lamp in this beacon's colour
      const inst = instances.get(m.id);
      const lamp = inst?.group.getObjectByName(LAMP) as THREE.Mesh | undefined;
      if (lamp && lamp.material !== lampMaterial(c)) lamp.material = lampMaterial(c);
    }
    for (const [id, col] of this.columns)
      if (!live.has(id)) {
        this.group.remove(col.mesh);
        col.mesh.material.dispose();
        this.columns.delete(id);
      }
    // enough to read as the beacon's colour by day without blooming to white, a real glow at night
    for (const [c, m] of lampMats) {
      m.emissive.copy(tint[c]);
      m.emissiveIntensity = 0.8 + night * 0.35;
    }
  }
}
