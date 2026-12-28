/**
 * The middle of a flight: the Seed Ark above the clouds, drawn on a worker so it keeps moving while the main thread
 * builds the zone being flown to. It loops for as long as that takes. The sky, weather, rime, chart and radio blend
 * from the zone being left to the one ahead (looks.ts).
 */
import * as THREE from 'three';
import { ArkModel } from '../render/ark';
import { FLIGHT_LOOKS, type ZoneLook } from './looks';
import { frameLimiter } from '../render/framecap';
import type { CrossingIn, CrossingOut } from './protocol';

/** The dedicated worker's global, typed by the bits used (the project compiles against the DOM lib). */
const scope = self as unknown as {
  postMessage(m: CrossingOut): void;
  onmessage: ((e: MessageEvent<CrossingIn>) => void) | null;
  close(): void;
};
const send = (m: CrossingOut) => scope.postMessage(m);

const NOISE = /* glsl */ `
  float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
`;

const C = (hex: number) => new THREE.Color(hex);
const lerp = THREE.MathUtils.lerp;
const smooth = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);

const skyColors = (look: ZoneLook) => ({
  zenith: C(look.sky.zenith),
  horizon: C(look.sky.horizon),
  sun: C(look.sky.sun),
  cloudLit: C(look.sky.cloudLit),
  cloudShade: C(look.sky.cloudShade),
});

const sunDir = new THREE.Vector3(0.55, 0.16, -0.82).normalize();
const sky = {
  uZenith: { value: new THREE.Color() },
  uHorizon: { value: new THREE.Color() },
  uSun: { value: new THREE.Color() },
  uLit: { value: new THREE.Color() },
  uShade: { value: new THREE.Color() },
  uSunDir: { value: sunDir },
  uTime: { value: 0 },
  /** 0..1: the cloud sea breaks up and shows what is below */
  uBreak: { value: 0 },
};

function skyMesh() {
  return new THREE.Mesh(
    new THREE.SphereGeometry(900, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: sky,
      vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenith, uHorizon, uSun, uSunDir; uniform float uTime; varying vec3 vDir;
        ${NOISE}
        void main(){
          vec3 d = normalize(vDir);
          float up = max(d.y, 0.0);
          vec3 col = mix(uHorizon, uZenith, pow(up, 0.55));
          float s = max(dot(d, uSunDir), 0.0);
          col += uSun * (pow(s, 8.0) * 0.22 + pow(s, 90.0) * 0.5 + pow(s, 2400.0) * 9.0);
          // high thin cloud streaks
          if (d.y > 0.01) {
            vec2 p = d.xz / (d.y + 0.12) * vec2(0.8, 2.4) + vec2(uTime * 0.012, 0.0);
            float c = smoothstep(0.55, 0.85, fbm(p)) * smoothstep(0.02, 0.2, d.y) * (1.0 - smoothstep(0.35, 0.7, d.y));
            col = mix(col, mix(uHorizon, uSun, 0.6), c * 0.45);
          }
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
}

/** A sea of cloud below the Ark, rolling past. */
function cloudSea() {
  const geo = new THREE.PlaneGeometry(1500, 1500, 260, 260);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({
      uniforms: sky,
      vertexShader: /* glsl */ `
        uniform float uTime; varying vec3 vP; varying float vH;
        ${NOISE}
        float puff(vec2 p){ return fbm(p * 0.022) * 0.75 + fbm(p * 0.075 + 9.0) * 0.25; }
        void main(){
          vec3 p = position;
          vec2 w = p.xz + vec2(uTime * 9.0, 0.0);
          float h = puff(w);
          vH = h;
          p.y += smoothstep(0.25, 0.8, h) * 17.0;
          vP = p;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uHorizon, uSun, uSunDir, uLit, uShade; uniform float uTime, uBreak; varying vec3 vP; varying float vH;
        ${NOISE}
        float puff(vec2 p){ return fbm(p * 0.022) * 0.75 + fbm(p * 0.075 + 9.0) * 0.25; }
        void main(){
          vec2 w = vP.xz + vec2(uTime * 9.0, 0.0);
          // light the billows from the sun side
          float h = puff(w);
          float toward = puff(w + uSunDir.xz * 5.0);
          float lit = clamp(0.55 + (h - toward) * 4.5, 0.0, 1.0);
          float fine = fbm(w * 0.19);
          vec3 col = mix(uShade, uLit, lit * 0.85 + fine * 0.2);
          col = mix(uShade * 0.9, col, smoothstep(0.22, 0.6, h + fine * 0.15));
          float dist = length(vP.xz - cameraPosition.xz);
          col = mix(col, uHorizon, smoothstep(120.0, 640.0, dist));
          float s = max(dot(normalize(vP - cameraPosition), uSunDir), 0.0);
          col += uSun * pow(s, 24.0) * 0.18;
          // over water the deck thins into ragged holes, closing again toward the horizon
          float open = uBreak * (1.0 - smoothstep(200.0, 520.0, dist));
          float body = smoothstep(0.43, 0.66, h + (fine - 0.5) * 0.2);
          gl_FragColor = vec4(col, mix(1.0, body, open));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.position.y = -34;
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * The country far below, seen through the breaks on a flight to or from the Drowned City: the thaw river winding
 * down from the north-west Frost Spine's snow into flooded streets, with the roofs standing out of them.
 */
function countryBelow() {
  const u = {
    uTime: sky.uTime,
    uHorizon: sky.uHorizon,
    uLand: { value: new THREE.Color() },
    /** 0: open country and the river. 1: the flooded city. */
    uCity: { value: 0 },
  };
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: /* glsl */ `varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position,1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP,1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLand, uHorizon; uniform float uTime, uCity; varying vec3 vP;
        ${NOISE}
        void main(){
          vec2 w = vP.xz + vec2(uTime * 9.0, 0.0);
          float n = fbm(w * 0.021), fine = fbm(w * 0.16);
          vec3 col = uLand * (0.6 + n * 0.75 + fine * 0.25);
          vec3 water = vec3(0.012, 0.085, 0.1) * (0.7 + fbm(w * 0.06 + 5.0) * 0.7);
          // the river, with its banks
          float course = sin(w.x * 0.017) * 46.0 + sin(w.x * 0.047 + 2.0) * 15.0 + 30.0;
          float d = abs(vP.z - course) + (fine - 0.5) * 7.0;
          float wide = 9.0 + uCity * 30.0;
          col = mix(col, uLand * 1.35, (1.0 - smoothstep(wide + 1.0, wide + 6.0, d)) * 0.6);
          float wet = 1.0 - smoothstep(wide - 1.5, wide + 1.5, d);
          // the flood: everything low is under, the streets as paler lines beneath the surface
          float flood = smoothstep(0.62 - uCity * 0.42, 0.7 - uCity * 0.42, 1.0 - n) * uCity;
          wet = max(wet, flood);
          col = mix(col, water, wet);
          // streets run at an angle to the course, and bend; some blocks are open water, some bigger halls
          vec2 sw = mat2(0.88, -0.47, 0.47, 0.88) * w + vec2(fbm(w * 0.012) * 26.0, fbm(w * 0.012 + 7.0) * 26.0);
          vec2 g = sw / vec2(15.0, 11.0);
          g.x += h21(vec2(floor(g.y), 2.0));
          vec2 cell = floor(g), f = fract(g);
          float street = max(step(f.x, 0.1), step(f.y, 0.13));
          col += vec3(0.008, 0.035, 0.03) * street * flood;
          // roofs stand out of the water, each with a shadow on it
          float built = step(0.3 + fbm(cell * 0.23) * 0.9, h21(cell + 3.7) + 0.28) * flood;
          vec2 size = vec2(0.3 + h21(cell + 1.3) * 0.56, 0.3 + h21(cell + 9.1) * 0.5);
          vec2 mid = vec2(0.55) + (vec2(h21(cell + 2.2), h21(cell + 6.4)) - 0.5) * (0.85 - size);
          vec2 q = abs(f - mid) - size * 0.5;
          float roof = step(max(q.x, q.y), 0.0) * built;
          vec2 qs = abs(f - mid - vec2(0.13, 0.15)) - size * 0.5;
          float shade = step(max(qs.x, qs.y), 0.0) * built * (1.0 - roof);
          col *= 1.0 - shade * 0.6;
          vec3 roofCol = mix(vec3(0.24, 0.085, 0.05), vec3(0.27, 0.26, 0.22), h21(cell + 5.5));
          roofCol = mix(roofCol, vec3(0.06, 0.15, 0.07), step(0.76, h21(cell + 8.8)));
          // a ridge or a raised middle, and weathering
          float lit = f.y < mid.y ? 1.25 : 0.8;
          col = mix(col, roofCol * lit * (0.75 + fine * 0.5), roof);
          // distance haze, so it reads as a long way down
          float dist = length(vP - cameraPosition);
          col = mix(col, uHorizon, clamp(smoothstep(170.0, 760.0, dist) * 0.92 + 0.07, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.position.y = -115;
  mesh.frustumCulled = false;
  return { mesh, u };
}

const RAIN = 1400;
/** Rain driving past: short streaks laid back along the Ark's way. */
function rainField() {
  const pos = new Float32Array(RAIN * 6);
  const seed = new Float32Array(RAIN * 3);
  for (let i = 0; i < RAIN; i++)
    seed.set(
      [(Math.random() - 0.5) * BOX.x, (Math.random() - 0.5) * BOX.y, (Math.random() - 0.5) * BOX.z],
      i * 3,
    );
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const lines = new THREE.LineSegments(
    geo,
    new THREE.LineBasicMaterial({ color: 0xbfd8dc, transparent: true, depthWrite: false, opacity: 0 }),
  );
  lines.frustumCulled = false;
  lines.visible = false;
  const step = (dt: number) => {
    for (let i = 0; i < RAIN; i++) {
      const j = i * 3;
      seed[j] -= (17 + (i % 5)) * dt;
      seed[j + 1] -= (24 + (i % 7) * 1.5) * dt;
      if (seed[j] < -BOX.x / 2) seed[j] += BOX.x;
      if (seed[j + 1] < -BOX.y / 2) seed[j + 1] += BOX.y;
      const [x, y, z] = [seed[j], seed[j + 1], seed[j + 2]];
      pos.set([x, y, z, x + 0.42, y + 0.62, z], i * 6);
    }
    geo.getAttribute('position').needsUpdate = true;
  };
  return { lines, step };
}

function flakeTexture() {
  const c = new OffscreenCanvas(32, 32);
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(16, 16, 0, 16, 16, 15);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.45, 'rgba(235,244,255,0.75)');
  r.addColorStop(1, 'rgba(235,244,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

const SNOW = 2600;
const BOX = new THREE.Vector3(70, 40, 60);
function snowField() {
  const pos = new Float32Array(SNOW * 3);
  for (let i = 0; i < SNOW; i++)
    pos.set(
      [(Math.random() - 0.5) * BOX.x, (Math.random() - 0.5) * BOX.y, (Math.random() - 0.5) * BOX.z],
      i * 3,
    );
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      map: flakeTexture(),
      size: 0.22,
      transparent: true,
      depthWrite: false,
      opacity: 0,
    }),
  );
  pts.frustumCulled = false;
  return pts;
}

/** Rime that grows over the hull from the top down (uniform shared by all the Ark's materials). */
const frostU = { value: 0 };
function frostMaterial(m: THREE.Material) {
  const inner = m.onBeforeCompile.bind(m);
  const key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (s, r) => {
    inner(s, r);
    s.uniforms.uFrost = frostU;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFrostP;\nvarying vec3 vFrostN;')
      .replace(
        '#include <fog_vertex>',
        '#include <fog_vertex>\nvFrostP = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvFrostN = normalize(mat3(modelMatrix) * objectNormal);',
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform float uFrost;\nvarying vec3 vFrostP;\nvarying vec3 vFrostN;\n${NOISE}`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `// fine feathery grain, clumped a little, with a soft edge
         float frostN = fbm(vFrostP.xz * 5.0 + vFrostP.y * 4.0) * 0.55 + vn(vFrostP.xy * 26.0 + vFrostP.z * 19.0) * 0.25
           + fbm(vFrostP.xz * 1.1 + vFrostP.y) * 0.2;
         float frostAmt = smoothstep(1.02 - uFrost * 0.95, 1.36 - uFrost * 0.95, frostN + vFrostN.y * 0.38 + 0.12);
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.7, 0.8, 0.93), frostAmt * 0.78);
         roughnessFactor = mix(roughnessFactor, 0.75, frostAmt);
         metalnessFactor = mix(metalnessFactor, 0.0, frostAmt);
         #include <lights_physical_fragment>`,
      );
  };
  m.customProgramCacheKey = () => `${key()}|frost`;
  m.needsUpdate = true;
}

/** Full-screen layer: frost ferns creeping in from the edges, and the white of cloud at both ends. */
function screenLayer() {
  const u = {
    uFrost: { value: 0 },
    uWhite: { value: 1 },
    uAspect: { value: 1.6 },
    uRain: { value: 0 },
    uTime: sky.uTime,
  };
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: u,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uFrost, uWhite, uAspect, uRain, uTime; varying vec2 vUv;
        ${NOISE}
        // beads of water on the glass: each cell holds one for a while, most sitting, a few running down
        vec4 beads(vec2 p, float scale, float share){
          vec2 g = p * scale;
          float col = floor(g.x);
          float runs = step(0.86, h21(vec2(col, 41.0)));
          g.y += runs * uTime * (0.5 + h21(vec2(col, 7.0))) ;
          vec2 i = floor(g), f = fract(g) - 0.5;
          float life = fract(h21(i) + uTime * (0.07 + h21(i + 2.0) * 0.05));
          float there = step(1.0 - share, h21(i + 9.0));
          vec2 d = f - (vec2(h21(i + 4.0), h21(i + 6.0)) - 0.5) * 0.45;
          d.y *= 0.86;
          float r = (0.06 + h21(i + 5.0) * h21(i + 8.0) * 0.34) * smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.75, 1.0, life));
          float body = (1.0 - smoothstep(r * 0.8, r, length(d))) * there;
          float rim = smoothstep(r * 0.45, r * 0.95, length(d)) * body;
          float glint = (1.0 - smoothstep(r * 0.12, r * 0.34, length(d - vec2(-0.3, 0.34) * r))) * body;
          float below = smoothstep(0.0, 1.0, -d.y / max(r, 0.001)) * body;
          vec3 c = mix(vec3(0.16, 0.24, 0.26), vec3(0.85, 0.93, 0.92), clamp(below * 0.8 + glint, 0.0, 1.0));
          float a = clamp(body * 0.14 + rim * 0.26 + below * 0.2 + glint * 0.75, 0.0, 1.0);
          return vec4(c, a);
        }
        // distance to the nearest crystal seed, and how far along its spine
        float crystals(vec2 p){
          vec2 i = floor(p), f = fract(p); float best = 1.0;
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 g = vec2(float(x), float(y));
            vec2 o = vec2(h21(i + g), h21(i + g + 7.3));
            vec2 d = g + o - f;
            float a = atan(d.y, d.x) * 3.0 + h21(i + g + 3.1) * 6.28;
            float spine = abs(sin(a)) * length(d);
            best = min(best, spine + length(d) * 0.18);
          }
          return best;
        }
        void main(){
          vec2 c = vUv - 0.5;
          float edge = max(abs(c.x) * 2.0, abs(c.y) * 2.0);
          float round_ = length(c * vec2(1.0, 1.0)) * 1.5;
          float e = mix(edge, round_, 0.5);
          vec2 p = vUv * vec2(uAspect, 1.0);
          float n = fbm(p * 5.0);
          float reach = smoothstep(1.16 - uFrost * 0.42, 1.34 - uFrost * 0.34, e + (n - 0.5) * 0.45);
          float fern = 1.0 - smoothstep(0.02, 0.16, crystals(p * 11.0 + n * 0.8));
          float fern2 = 1.0 - smoothstep(0.02, 0.14, crystals(p * 27.0));
          float ice = reach * clamp(0.3 + fern * 0.75 + fern2 * 0.4 + n * 0.2, 0.0, 1.0) * step(0.001, uFrost);
          vec3 col = mix(vec3(0.72, 0.83, 0.95), vec3(0.97, 0.99, 1.0), fern);
          float a = ice * 0.92;
          if (uRain > 0.001) {
            // thickest toward the edges, clear enough over the Ark
            float out_ = 0.12 + smoothstep(0.35, 1.05, e) * 0.88;
            vec4 b1 = beads(p, 9.0, 0.16), b2 = beads(p + 3.3, 23.0, 0.22);
            vec4 b = b1.a > b2.a ? b1 : b2;
            float ba = b.a * uRain * out_;
            col = mix(col, b.rgb, ba / max(ba + a * (1.0 - ba), 0.001));
            a = ba + a * (1.0 - ba);
          }
          col = mix(col, vec3(1.0), uWhite);
          a = max(a, uWhite);
          gl_FragColor = vec4(col, a);
        }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  return { mesh, u };
}

// ---- chart and radio, drawn in 2D and laid over the view ----------------------------------------
function makeHud() {
  const canvas = new OffscreenCanvas(16, 16);
  const tex = new THREE.CanvasTexture(canvas);
  // uploaded as the bytes the canvas holds and decoded in the shader: copying into an sRGB texture cost the GPU a
  // frame every time the overlay was redrawn
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: { uMap: { value: tex } },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `uniform sampler2D uMap; varying vec2 vUv; void main(){
        vec4 c = texture2D(uMap, vUv);
        c.rgb = mix(pow(c.rgb * 0.9478672986 + 0.0521327014, vec3(2.4)), c.rgb * 0.0773993808, vec3(lessThanEqual(c.rgb, vec3(0.04045))));
        gl_FragColor = c;
      }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 11;
  return { canvas, tex, mesh };
}

interface HudState {
  from: ZoneLook;
  to: ZoneLook;
  t: number;
  progress: number;
  skippable: boolean;
  skipHeld: number;
  alpha: number;
}

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

function drawHud(canvas: OffscreenCanvas, w: number, h: number, s: HudState) {
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const g = canvas.getContext('2d')!;
  g.clearRect(0, 0, w, h);
  if (s.alpha <= 0.01) return;
  g.globalAlpha = s.alpha;
  const k = h / 900; // lay out for a 900 px tall view
  g.textBaseline = 'alphabetic';
  // title, top centre
  g.textAlign = 'center';
  g.shadowColor = 'rgba(8,18,36,.65)';
  g.shadowBlur = 14 * k;
  g.fillStyle = '#ffffff';
  g.font = `600 ${30 * k}px ${FONT}`;
  g.fillText(s.to.heading, w / 2, 74 * k);
  g.shadowBlur = 0;

  // chart panel, bottom left
  const px = 36 * k;
  const pw = 360 * k;
  const ph = 190 * k;
  const py = h - ph - 36 * k;
  g.fillStyle = 'rgba(10,24,44,.62)';
  g.strokeStyle = 'rgba(190,225,255,.35)';
  g.lineWidth = 1.5 * k;
  g.beginPath();
  g.roundRect(px, py, pw, ph, 14 * k);
  g.fill();
  g.stroke();
  // grid
  g.strokeStyle = 'rgba(190,225,255,.1)';
  g.lineWidth = k;
  g.beginPath();
  for (let i = 1; i < 6; i++) {
    g.moveTo(px + (pw / 6) * i, py + 8 * k);
    g.lineTo(px + (pw / 6) * i, py + ph - 8 * k);
  }
  for (let i = 1; i < 3; i++) {
    g.moveTo(px + 8 * k, py + (ph / 3) * i);
    g.lineTo(px + pw - 8 * k, py + (ph / 3) * i);
  }
  g.stroke();
  const from = [px + s.from.chart.x * k, py + s.from.chart.y * k];
  const to = [px + s.to.chart.x * k, py + s.to.chart.y * k];
  // the course bows up over the two places
  const mid = [(from[0] + to[0]) / 2 - 27 * k, Math.min(from[1], to[1]) - 16 * k];
  const at = (t: number) => {
    const a = (1 - t) * (1 - t);
    const b = 2 * (1 - t) * t;
    const c = t * t;
    return [a * from[0] + b * mid[0] + c * to[0], a * from[1] + b * mid[1] + c * to[1]];
  };
  const curve = (t0: number, t1: number) => {
    g.beginPath();
    for (let i = 0; i <= 48; i++) {
      const [x, y] = at(t0 + ((t1 - t0) * i) / 48);
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.stroke();
  };
  g.strokeStyle = 'rgba(200,230,255,.5)';
  g.lineWidth = 2 * k;
  g.setLineDash([5 * k, 6 * k]);
  curve(0, 1);
  g.setLineDash([]);
  g.strokeStyle = '#8ff0d8';
  g.lineWidth = 2.6 * k;
  curve(0, s.progress);
  const node = (p: number[], color: string, label: string, dy: number) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(p[0], p[1], 7 * k, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(235,246,255,.92)';
    g.font = `600 ${15 * k}px ${FONT}`;
    g.textAlign = 'center';
    g.fillText(label, p[0], p[1] + dy);
  };
  // the higher place is named above its dot, the lower one below
  for (const [p, z, other] of [
    [from, s.from, to],
    [to, s.to, from],
  ] as const)
    node(p, z.chart.color, z.name, p[1] < other[1] ? -16 * k : 30 * k);
  // the Ark, a small teardrop along the course
  const [ax, ay] = at(s.progress);
  const [bx, by] = at(Math.min(1, s.progress + 0.01));
  g.save();
  g.translate(ax, ay);
  g.rotate(Math.atan2(by - ay, bx - ax) || 0);
  g.fillStyle = '#ffffff';
  g.shadowColor = '#8ff0d8';
  g.shadowBlur = 12 * k;
  g.beginPath();
  g.ellipse(0, 0, 13 * k, 6 * k, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#1f9e8f';
  g.fillRect(-15 * k, -7 * k, 6 * k, 14 * k);
  g.restore();

  // the radio call, bottom centre-right, typed out
  const rt = s.t - 3.5;
  if (rt > 0) {
    const call = s.to.call.text;
    const shown = call.slice(0, Math.floor(rt * 26));
    const rx = px + pw + 34 * k;
    const rw = Math.max(200 * k, Math.min(640 * k, w - rx - 36 * k));
    g.textAlign = 'left';
    g.font = `500 ${21 * k}px ${FONT}`;
    const lines: string[] = [''];
    for (const word of shown.split(' ')) {
      const next = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
      if (g.measureText(next).width > rw - 40 * k && lines[lines.length - 1]) lines.push(word);
      else lines[lines.length - 1] = next;
    }
    const lh = 30 * k;
    const bh = 52 * k + lines.length * lh;
    const ry = h - bh - 36 * k;
    g.fillStyle = 'rgba(10,24,44,.62)';
    g.beginPath();
    g.roundRect(rx, ry, rw, bh, 14 * k);
    g.fill();
    // a live signal mark
    const beat = 0.5 + 0.5 * Math.sin(s.t * 7);
    g.fillStyle = '#ffb45c';
    for (let i = 0; i < 5; i++) {
      const bar =
        (6 + Math.abs(Math.sin(s.t * 9 + i * 1.7)) * 12 * (rt * 26 < call.length ? 1 : 0.15 + beat * 0.1)) *
        k;
      g.fillRect(rx + (20 + i * 6) * k, ry + 24 * k - bar / 2, 3 * k, bar);
    }
    g.font = `600 ${13 * k}px ${FONT}`;
    g.fillStyle = '#ffcf94';
    g.fillText(s.to.call.from, rx + 60 * k, ry + 29 * k);
    g.font = `500 ${21 * k}px ${FONT}`;
    g.fillStyle = '#f2f8ff';
    lines.forEach((l, i) => g.fillText(l, rx + 20 * k, ry + 60 * k + i * lh));
  }

  if (s.skippable) {
    g.textAlign = 'right';
    g.font = `600 ${16 * k}px ${FONT}`;
    g.fillStyle = '#ffffff';
    g.shadowColor = 'rgba(8,18,36,.8)';
    g.shadowBlur = 8 * k;
    g.fillText('Hold Space to skip', w - 36 * k, 44 * k);
    g.shadowBlur = 0;
    g.fillStyle = 'rgba(255,255,255,.3)';
    g.fillRect(w - 190 * k, 54 * k, 154 * k, 4 * k);
    g.fillStyle = '#8ff0d8';
    g.fillRect(w - 190 * k, 54 * k, 154 * k * s.skipHeld, 4 * k);
  }
  g.globalAlpha = 1;
}

// ---- the scene ----------------------------------------------------------------------------------
async function start(m: Extract<CrossingIn, { type: 'start' }>) {
  const from = FLIGHT_LOOKS[m.from];
  const to = FLIGHT_LOOKS[m.to];
  const renderer = new THREE.WebGLRenderer({
    canvas: m.canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.setPixelRatio(1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(44, 1.6, 0.5, 2000);
  let width = 0;
  let height = 0;
  const hud = makeHud();
  const layer = screenLayer();
  const resize = (w: number, h: number, dpr: number) => {
    const s = Math.min(dpr, 1.5, 2560 / Math.max(1, w));
    width = Math.max(2, Math.round(w * s));
    height = Math.max(2, Math.round(h * s));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // keep the whole Ark in frame on tall windows too
    camera.fov = camera.aspect < 1.4 ? 44 * Math.min(1.6, 1.4 / camera.aspect) : 44;
    camera.updateProjectionMatrix();
    layer.u.uAspect.value = width / height;
  };
  resize(m.width, m.height, m.dpr);

  let finishAt = -1;
  let skipDown = 0;
  let skippable = false;
  let whiteSent = false;
  let stopped = false;
  scope.onmessage = (e: MessageEvent<CrossingIn>) => {
    const d = e.data;
    if (d.type === 'resize') resize(d.width, d.height, d.dpr);
    else if (d.type === 'finish') finishAt = t;
    else if (d.type === 'skippable') skippable = true;
    else if (d.type === 'skip') skipDown = d.down ? performance.now() : 0;
    else if (d.type === 'stop') {
      stopped = true;
      renderer.dispose();
      scope.close();
    }
  };

  // sky first, so there is something to show while the Ark loads
  const deck = cloudSea();
  scene.add(skyMesh(), deck);
  const sunLight = new THREE.DirectionalLight(0xffffff, 3);
  sunLight.position.copy(sunDir).multiplyScalar(50);
  // a soft fill from the camera side, so the shaded flank never goes black
  const fill = new THREE.DirectionalLight(0xbcd2f0, 0.8);
  fill.position.set(-20, 12, 30);
  const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x8a7a70, 1.1);
  scene.add(sunLight, fill, hemi);
  const snow = snowField();
  scene.add(snow);
  const rain = rainField();
  scene.add(rain.lines);
  // flights to and from the Drowned City follow the thaw river, seen through breaks in the cloud
  const overWater = from.rain > 0 || to.rain > 0;
  const country = overWater ? countryBelow() : null;
  if (country) {
    scene.add(country.mesh);
    (deck.material as THREE.ShaderMaterial).transparent = true;
    deck.renderOrder = -1;
  }
  const landEnds = [C(from.land), C(to.land)];

  // reflections baked from the two skies, swapped half way
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(skyMesh());
  const ends = [skyColors(from), skyColors(to)];
  const mix = (p: number) => {
    for (const [u, k] of [
      ['uZenith', 'zenith'],
      ['uHorizon', 'horizon'],
      ['uSun', 'sun'],
      ['uLit', 'cloudLit'],
      ['uShade', 'cloudShade'],
    ] as const)
      sky[u].value.copy(ends[0][k]).lerp(ends[1][k], p);
  };
  mix(0);
  const envFrom = pmrem.fromScene(envScene, 0.04, 1, 1500).texture;
  mix(1);
  const envTo = pmrem.fromScene(envScene, 0.04, 1, 1500).texture;

  const ark = new ArkModel(m.base);
  Object.assign(ark.pose, { ramp: 0, legs: 1, tilt: 0, spin: 16 });
  ark.body.visible = false;
  scene.add(ark.group);
  ark
    .load()
    .then(async () => {
      ark.setCabinVisible(false);
      ark.group.traverse((o) => {
        const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (mat && !mat.transparent && mat.isMeshStandardMaterial) frostMaterial(mat);
      });
      // its shaders are built in the background first: built as it was first drawn, the picture hitched
      scene.environment ??= envFrom;
      await renderer.compileAsync(ark.group, camera, scene).catch(() => {});
      ark.body.visible = true;
    })
    .catch((e) => console.warn('crossing: ark failed to load', e));

  let t = 0;
  let last = performance.now();
  let frames = 0;
  let hudClock = 1;
  let progress = 0;
  const look = new THREE.Vector3();
  const due = frameLimiter();
  const loop = (frameTime: number) => {
    if (stopped) return;
    requestAnimationFrame(loop);
    if (!due(frameTime, m.fpsCap)) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    t += dt;
    // how far from one zone's weather to the other's
    const p = smooth(1.5, 12, t);
    mix(p);
    sky.uTime.value = t;
    scene.environment = p > 0.5 ? envTo : envFrom;
    const light = (k: keyof ZoneLook['light']) => lerp(from.light[k], to.light[k], p);
    scene.environmentIntensity = light('environment');
    sunLight.color.copy(sky.uSun.value);
    sunLight.intensity = light('sun');
    hemi.intensity = light('hemisphere');
    renderer.toneMappingExposure = light('exposure');
    // rime builds up going somewhere colder and melts off going somewhere warmer. On the hull it is rime, not a snow
    // coat: the Ark's colours stay readable through it
    const warming = to.rime < from.rime;
    frostU.value = lerp(from.rime, to.rime, warming ? smooth(2, 12, t) : smooth(4, 14, t)) * 0.55;
    ark.setIce(lerp(from.rime, to.rime, p) > 0.6);
    layer.u.uFrost.value = lerp(from.rime, to.rime, warming ? smooth(1, 10, t) : smooth(6, 15, t)) * 0.9;
    const snowing = lerp(from.snow, to.snow, p);
    const mat = snow.material as THREE.PointsMaterial;
    mat.opacity = smooth(0.25, 0.8, snowing) * 0.95;
    const sp = snow.geometry.getAttribute('position') as THREE.BufferAttribute;
    const a = sp.array as Float32Array;
    for (let i = 0; i < SNOW; i++) {
      const j = i * 3;
      a[j] -= (13 + (i % 7)) * dt;
      a[j + 1] -= (1.1 + (i % 5) * 0.25) * dt;
      a[j + 2] += Math.sin(t * 2 + i) * 0.5 * dt;
      if (a[j] < -BOX.x / 2) a[j] += BOX.x;
      if (a[j + 1] < -BOX.y / 2) a[j + 1] += BOX.y;
    }
    sp.needsUpdate = true;

    const raining = lerp(from.rain, to.rain, smooth(3, 11, t));
    rain.lines.visible = raining > 0.02;
    if (rain.lines.visible) {
      (rain.lines.material as THREE.LineBasicMaterial).opacity = raining * 0.34;
      rain.step(dt);
    }
    layer.u.uRain.value = raining * smooth(1.6, 4, t);
    if (country) {
      // opening as the Ark comes down toward the city, or closing again as it climbs away from it
      const going = to.rain > from.rain;
      sky.uBreak.value = going ? smooth(2, 9, t) * 0.95 : (1 - smooth(6, 13, t)) * 0.95;
      country.u.uCity.value = lerp(from.rain, to.rain, smooth(4, 13, t));
      country.u.uLand.value.copy(landEnds[0]).lerp(landEnds[1], p);
    }

    // the Ark rides the air: a slow heave, a little roll and pitch
    ark.group.position.set(0, -4.6 + Math.sin(t * 0.7) * 0.35, 0);
    ark.group.rotation.set(Math.sin(t * 0.53) * 0.02, 0, Math.sin(t * 0.41) * 0.015);
    ark.update(t, dt, lerp(from.rime, to.rime, p) * 0.4);

    // one long unhurried move: behind and above, round the sunny flank, to ahead of the bow
    const s = 1 - Math.exp(-t / 11);
    const ang = lerp(2.55, 0.62, s);
    const dist = lerp(27, 23, s) + Math.sin(t * 0.17) * 1.2;
    camera.position.set(
      Math.cos(ang) * dist,
      lerp(7.5, 0.6, s) + Math.sin(t * 0.29) * 0.5,
      Math.sin(ang) * dist,
    );
    look.set(0, Math.sin(t * 0.37) * 0.15, 0);
    camera.lookAt(look);

    // cloud white at the start, and again as the landing begins
    let white = 1 - smooth(0, 1.6, t);
    if (skipDown && skippable && finishAt < 0 && now - skipDown > 700) {
      finishAt = t;
    }
    if (finishAt >= 0) white = Math.max(white, smooth(0, 1.1, t - finishAt));
    layer.u.uWhite.value = white;

    const target = finishAt >= 0 ? 1 : Math.min(0.93, t / (m.seconds * 1.08));
    progress += (target - progress) * Math.min(1, dt * (finishAt >= 0 ? 4 : 1.5));
    hudClock += dt;
    if (hudClock > 1 / 30) {
      hudClock = 0;
      drawHud(hud.canvas, width, height, {
        from,
        to,
        t,
        progress,
        skippable: skippable && finishAt < 0,
        skipHeld: skipDown ? Math.min(1, (now - skipDown) / 700) : 0,
        alpha: smooth(0.8, 2.2, t) * (finishAt >= 0 ? 1 - smooth(0, 0.6, t - finishAt) : 1),
      });
      hud.tex.needsUpdate = true;
    }

    renderer.autoClear = true;
    renderer.render(scene, camera);
    renderer.autoClear = false;
    renderer.render(layer.mesh, camera);
    renderer.render(hud.mesh, camera);
    if (++frames === 2) send({ type: 'shown' });
    if (finishAt >= 0 && !whiteSent && t - finishAt > 1.15) {
      whiteSent = true;
      send({ type: 'white' });
    }
  };
  requestAnimationFrame(loop);
}

scope.onmessage = (e: MessageEvent<CrossingIn>) => {
  if (e.data.type === 'start') void start(e.data).catch((err) => send({ type: 'failed', why: String(err) }));
};
