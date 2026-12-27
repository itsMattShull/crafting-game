/**
 * The rusted roof bridges (sim/rusty.ts): red-brown iron sheet with yellow and black bands at both ends, so they can
 * be told from the sound wooden ones at a glance. Each is its own model and collider, so it can shake and fall.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PLANK_W, type Plank } from '../sim/drowned-city';
import { CREAK_SECONDS, PLANK_LIFT, REBUILD_SECONDS, onPlank, rustyPlanks } from '../sim/rusty';
import { hash2 } from '../sim/rng';
import type { CityPhysics } from './drowned-city';

interface Bridge {
  k: Plank;
  key: string;
  len: number;
  mid: THREE.Vector3;
  mesh: THREE.Mesh | null;
  solid: boolean;
  state: 'up' | 'creaking' | 'gone';
  t: number;
  speed: number;
}

export interface BridgeEvent {
  kind: 'creak' | 'fall';
  at: [number, number, number];
}

const RUST = [0x8a3b1d, 0xa4501f, 0x74301b];
const YELLOW = 0xf0b524;
const BLACK = 0x231d18;

export class RustyPlanks {
  readonly group = new THREE.Group();
  private readonly bridges: Bridge[];
  private readonly material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.62,
    metalness: 0.45,
  });

  constructor(
    seed: number,
    private readonly physics: CityPhysics,
  ) {
    this.group.name = 'rusty-planks';
    this.bridges = rustyPlanks(seed).map((k, i) => ({
      k,
      key: `rusty:${i}`,
      len: Math.hypot(k.bx - k.ax, k.bz - k.az),
      mid: new THREE.Vector3((k.ax + k.bx) / 2, (k.ay + k.by) / 2 + PLANK_LIFT, (k.az + k.bz) / 2),
      mesh: null,
      solid: false,
      state: 'up' as const,
      t: 0,
      speed: 0,
    }));
  }

  /** A sample for the loading warm-up. */
  standIns(): THREE.Object3D[] {
    const b = this.bridges[0];
    return b ? [this.build(b)] : [];
  }

  /** The bridge's model, in its own frame: x along it from the middle, boards' top at y = 0. */
  private build(b: Bridge): THREE.Mesh {
    const parts: THREE.BufferGeometry[] = [];
    const color = new THREE.Color();
    const add = (sx: number, sy: number, sz: number, x: number, y: number, z: number, hex: number) => {
      const g = new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);
      color.setHex(hex);
      const n = g.getAttribute('position').count;
      const c = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) color.toArray(c, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      parts.push(g);
    };
    const full = b.len + 0.6;
    // buckled sheets of rusted iron, edge rails, and a warning band at each end
    const sheets = Math.max(3, Math.round(full / 1.1));
    for (let i = 0; i < sheets; i++) {
      const w = full / sheets;
      const h = hash2(i, b.len * 100, 7);
      add(
        w - 0.04,
        0.035,
        PLANK_W - 0.1,
        -full / 2 + w * (i + 0.5),
        -0.02 - h * 0.012,
        0,
        RUST[Math.floor(h * 3)],
      );
    }
    // flaked and eaten patches, and rivets down both edges
    for (let i = 0; i < full * 5; i++) {
      const rnd = (n: number) => hash2(i, n + Math.round(b.len * 31), 13);
      add(
        0.08 + rnd(1) * 0.22,
        0.004,
        0.06 + rnd(2) * 0.2,
        (rnd(3) - 0.5) * (full - 0.4),
        -0.001,
        (rnd(4) - 0.5) * (PLANK_W - 0.45),
        rnd(5) < 0.5 ? 0x4a2114 : rnd(5) < 0.8 ? 0xc06a2c : 0x241812,
      );
    }
    for (let x = -full / 2 + 0.2; x < full / 2; x += 0.34)
      for (const side of [-1, 1]) add(0.035, 0.02, 0.035, x, 0.018, side * (PLANK_W / 2 - 0.035), 0x2c1a12);
    for (const side of [-1, 1]) add(full, 0.09, 0.07, 0, -0.03, side * (PLANK_W / 2 - 0.035), 0x55291a);
    for (const end of [-1, 1])
      for (let i = 0; i < 6; i++)
        add(
          0.34,
          0.012,
          PLANK_W / 6 - 0.005,
          end * (b.len / 2 - 0.55),
          0.002,
          -PLANK_W / 2 + (PLANK_W / 6) * (i + 0.5),
          i % 2 ? BLACK : YELLOW,
        );
    const mesh = new THREE.Mesh(mergeGeometries(parts)!, this.material);
    mesh.receiveShadow = mesh.castShadow = true;
    return mesh;
  }

  private place(b: Bridge, mesh: THREE.Mesh) {
    mesh.position.copy(b.mid);
    mesh.rotation.set(
      0,
      -Math.atan2(b.k.bz - b.k.az, b.k.bx - b.k.ax),
      Math.atan2(b.k.by - b.k.ay, b.len),
      'YXZ',
    );
  }

  private collide(b: Bridge, on: boolean) {
    if (on === b.solid) return;
    b.solid = on;
    if (!on) return this.physics.clearSolids(b.key);
    const { k, len } = b;
    const tx = (k.bx - k.ax) / len;
    const tz = (k.bz - k.az) / len;
    const corner = (s: number, side: number) => [
      k.ax + tx * s - tz * side,
      k.ay + ((k.by - k.ay) * s) / len + PLANK_LIFT,
      k.az + tz * s + tx * side,
    ];
    const half = PLANK_W / 2;
    this.physics.setSolids(b.key, [
      {
        positions: new Float32Array(
          [corner(-0.3, -half), corner(-0.3, half), corner(len + 0.3, half), corner(len + 0.3, -half)].flat(),
        ),
        indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
      },
    ]);
  }

  /** One sim step with the player's feet at (x, y, z). Returns what just happened, for sound. */
  step(dt: number, x: number, y: number, z: number, level: number): BridgeEvent | null {
    let event: BridgeEvent | null = null;
    for (const b of this.bridges) {
      const d = Math.hypot(b.mid.x - x, b.mid.z - z);
      if (d > 120) {
        if (b.mesh) {
          this.group.remove(b.mesh);
          b.mesh.geometry.dispose();
          b.mesh = null;
          this.collide(b, false);
        }
        if (b.state === 'creaking') b.state = 'up';
        continue;
      }
      if (!b.mesh) {
        b.mesh = this.build(b);
        this.place(b, b.mesh);
        this.group.add(b.mesh);
      }
      if (b.state === 'gone') {
        b.t += dt;
        if (b.mesh.visible) {
          b.speed += 9 * dt;
          b.mesh.position.y -= b.speed * dt;
          b.mesh.rotation.x += dt * 1.1;
          b.mesh.rotation.z += dt * 0.35;
          if (b.mesh.position.y < level - 2.5) b.mesh.visible = false;
        }
        if (b.t > REBUILD_SECONDS && d > 18) {
          b.state = 'up';
          b.mesh.visible = true;
          this.place(b, b.mesh);
        }
        continue;
      }
      this.collide(b, d < 40);
      if (b.state === 'up') {
        if (!onPlank(b.k, x, y, z)) continue;
        b.state = 'creaking';
        b.t = 0;
        event = { kind: 'creak', at: [x, y, z] };
      } else {
        // once it starts it goes, whether or not you step off
        b.t += dt;
        const shake = 0.012 + 0.03 * (b.t / CREAK_SECONDS);
        this.place(b, b.mesh);
        b.mesh.position.y += Math.sin(b.t * 47) * shake - 0.06 * (b.t / CREAK_SECONDS);
        b.mesh.rotation.x += Math.sin(b.t * 31) * shake;
        if (b.t < CREAK_SECONDS) continue;
        b.state = 'gone';
        b.t = 0;
        b.speed = 0;
        this.collide(b, false);
        event = { kind: 'fall', at: [b.mid.x, b.mid.y, b.mid.z] };
      }
    }
    return event;
  }
}
