import * as THREE from 'three';

/**
 * Algae Towers (sim/production.ts): a damp green-teal crust on the ground and rock tops around each working tower,
 * thinner dust haze inside its radius, the lake tinted with algae mats where it reaches the radius, and pale spores
 * drifting up off the crust.
 *
 * Every shader reads the same uniform, `uAlgae[ALGAE_SPOTS]`: one vec4 per tower nearest the camera, (x, z, reach,
 * strength), where reach is how far the crust has spread (metres) and strength fades it in. A zero reach is unused.
 * The values live in one Float32Array: three deep-copies arrays of vectors when it clones a material's uniforms,
 * but keeps a typed array by reference, so every material that got the uniform from ShaderLib (all built-in
 * materials, see heightfog.ts) reads the same values.
 */
export const ALGAE_SPOTS = 6;
export const algaeSpots: { value: Float32Array } = { value: new Float32Array(ALGAE_SPOTS * 4) };
const setSpot = (i: number, x: number, z: number, reach: number, strength: number) => {
  const a = algaeSpots.value;
  a[i * 4] = x;
  a[i * 4 + 1] = z;
  a[i * 4 + 2] = reach;
  a[i * 4 + 3] = strength;
};

/**
 * GLSL helpers (needs `uAlgae` declared). `algaeCover(p)` is the crust cover at world xz (0..1, soft at the
 * spreading edge); `algaeClear(o, p)` is the share of the camera-to-point path (in xz) that lies inside the towers'
 * clear air, weighted by strength.
 */
export const ALGAE_GLSL = /* glsl */ `
float algaeCover(vec2 p) {
  float c = 0.0;
  for (int i = 0; i < ${ALGAE_SPOTS}; i++) {
    vec4 s = uAlgae[i];
    if (s.z <= 0.0) continue;
    float d = distance(p, s.xy);
    c = max(c, s.w * clamp((s.z - d) / 2.5, 0.0, 1.0));
  }
  return c;
}
// metres inside the nearest tower's crust (negative outside); a fading tower shrinks back to its centre
float algaeInside(vec2 p) {
  float best = -100.0;
  for (int i = 0; i < ${ALGAE_SPOTS}; i++) {
    vec4 s = uAlgae[i];
    if (s.z <= 0.0) continue;
    best = max(best, s.z * s.w - distance(p, s.xy));
  }
  return best;
}
float algaeClear(vec2 o, vec2 p) {
  vec2 dv = p - o;
  float len = length(dv);
  if (len < 0.5) return 0.0;
  vec2 dir = dv / len;
  float f = 0.0;
  for (int i = 0; i < ${ALGAE_SPOTS}; i++) {
    vec4 s = uAlgae[i];
    if (s.z <= 0.0) continue;
    // the air clears a few metres past the crust's edge
    float R = s.z + 3.0;
    vec2 oc = o - s.xy;
    float b = dot(oc, dir);
    float disc = b * b - (dot(oc, oc) - R * R);
    if (disc <= 0.0) continue;
    float q = sqrt(disc);
    float seg = clamp(-b + q, 0.0, len) - clamp(-b - q, 0.0, len);
    f += s.w * seg / len;
  }
  return min(f, 1.0);
}
`;

export interface AlgaeView {
  id: number;
  x: number;
  y: number;
  z: number;
  /** 0..1, how far the crust has spread */
  crust: number;
  working: boolean;
}

const SPORES = 36; // per tower
const MAX_RADIUS = 14;

interface Spore {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
}
interface Tower {
  strength: number;
  spores: Spore[];
  seen: boolean;
}

function sporeTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class AlgaeFx {
  readonly group = new THREE.Group();
  private readonly towers = new Map<number, Tower>();
  private readonly points: THREE.Points;
  private readonly pos: Float32Array;
  private readonly alpha: Float32Array;
  private capacity = 0;
  private rand = 1;

  constructor(
    private readonly groundAt: (x: number, z: number) => number,
    private readonly radius = MAX_RADIUS,
  ) {
    const max = SPORES * 8;
    this.pos = new Float32Array(max * 3);
    this.alpha = new Float32Array(max);
    this.capacity = max;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    const mat = new THREE.PointsMaterial({
      size: 0.075,
      map: sporeTexture(),
      color: new THREE.Color(0.86, 0.95, 0.7),
      transparent: true,
      depthWrite: false,
      sizeAttenuation: true,
    });
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aAlpha;\nvarying float vSporeA;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSporeA = aAlpha;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vSporeA;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vSporeA;');
    };
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    this.group.add(this.points);
  }

  private rnd() {
    this.rand = (this.rand * 16807) % 2147483647;
    return this.rand / 2147483647;
  }

  private spawn(v: AlgaeView, s: Spore, reach: number) {
    const a = this.rnd() * Math.PI * 2;
    const r = Math.sqrt(this.rnd()) * Math.max(1.5, reach - 0.5);
    s.x = v.x + Math.cos(a) * r;
    s.z = v.z + Math.sin(a) * r;
    s.y = this.groundAt(s.x, s.z) + 0.05;
    s.vx = (this.rnd() - 0.5) * 0.12;
    s.vz = (this.rnd() - 0.5) * 0.12;
    s.vy = 0.08 + this.rnd() * 0.14;
    s.age = 0;
    s.life = 6 + this.rnd() * 7;
  }

  /** Per frame: the towers in view (sim state), the camera position (nearest towers win the shader slots). */
  update(views: AlgaeView[], camera: THREE.Vector3, dt: number, windX = 0.15, windZ = 0.05) {
    for (const t of this.towers.values()) t.seen = false;
    const ranked = views
      .map((v) => ({ v, d: Math.hypot(v.x - camera.x, v.z - camera.z) }))
      .sort((a, b) => a.d - b.d);
    let n = 0;
    let used = 0;
    for (const { v, d } of ranked) {
      let t = this.towers.get(v.id);
      if (!t) {
        t = { strength: 0, spores: [], seen: true };
        this.towers.set(v.id, t);
      }
      t.seen = true;
      // fades in over a few seconds once there is crust, so a fresh tower doesn't pop
      const target = v.crust > 0 ? 1 : 0;
      t.strength += (target - t.strength) * Math.min(1, dt * 0.8);
      if (t.strength < 0.001 && target === 0) t.strength = 0;
      const reach = v.crust * this.radius;
      if (n < ALGAE_SPOTS) setSpot(n++, v.x, v.z, t.strength > 0 ? reach : 0, t.strength);
      // spores: only near the camera, and only while the tower works
      const near = d < 70;
      const want = near && v.working && reach > 1.5 ? Math.round(SPORES * Math.min(1, v.crust * 1.5)) : 0;
      while (t.spores.length < want) {
        const s: Spore = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1 };
        this.spawn(v, s, reach);
        s.age = this.rnd() * s.life; // stagger the first batch
        t.spores.push(s);
      }
      if (t.spores.length > want) t.spores.length = want;
      for (const s of t.spores) {
        if (used >= this.capacity) break;
        s.age += dt;
        if (s.age >= s.life) this.spawn(v, s, reach);
        const k = s.age / s.life;
        s.vx += (windX - s.vx) * dt * 0.2 + Math.sin(s.age * 1.7 + s.life) * 0.02 * dt;
        s.vz += (windZ - s.vz) * dt * 0.2 + Math.cos(s.age * 1.3 + s.life) * 0.02 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt * (1 - k * 0.6);
        s.z += s.vz * dt;
        this.pos[used * 3] = s.x;
        this.pos[used * 3 + 1] = s.y;
        this.pos[used * 3 + 2] = s.z;
        // fade in, hang, fade out
        this.alpha[used] = Math.min(1, k * 6) * (1 - k) * (1 - k) * 0.85 * t.strength;
        used++;
      }
    }
    for (; n < ALGAE_SPOTS; n++) setSpot(n, 0, 0, 0, 0);
    for (const [id, t] of this.towers) if (!t.seen) this.towers.delete(id);
    const geo = this.points.geometry;
    geo.setDrawRange(0, used);
    if (used) {
      (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (geo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
    }
    this.points.visible = used > 0;
  }
}
