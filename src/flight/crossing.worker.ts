/**
 * The middle of a flight: the Seed Ark above the clouds, drawn on a worker so it keeps moving while the main thread
 * builds the zone being flown to. It loops for as long as that takes. The sky, weather, rime, chart and radio blend
 * from the zone being left to the one ahead (looks.ts).
 */
import * as THREE from 'three';
import { ArkModel } from '../render/ark';
import { FLIGHT_LOOKS, type ZoneLook } from './looks';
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
        uniform vec3 uHorizon, uSun, uSunDir, uLit, uShade; uniform float uTime; varying vec3 vP; varying float vH;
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
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.position.y = -34;
  mesh.frustumCulled = false;
  return mesh;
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
  const u = { uFrost: { value: 0 }, uWhite: { value: 1 }, uAspect: { value: 1.6 } };
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: u,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uFrost, uWhite, uAspect; varying vec2 vUv;
        ${NOISE}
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
  tex.colorSpace = THREE.SRGBColorSpace;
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
      fragmentShader: /* glsl */ `uniform sampler2D uMap; varying vec2 vUv; void main(){ gl_FragColor = texture2D(uMap, vUv); }`,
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
  scene.add(skyMesh(), cloudSea());
  const sunLight = new THREE.DirectionalLight(0xffffff, 3);
  sunLight.position.copy(sunDir).multiplyScalar(50);
  // a soft fill from the camera side, so the shaded flank never goes black
  const fill = new THREE.DirectionalLight(0xbcd2f0, 0.8);
  fill.position.set(-20, 12, 30);
  const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x8a7a70, 1.1);
  scene.add(sunLight, fill, hemi);
  const snow = snowField();
  scene.add(snow);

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
  const loop = () => {
    if (stopped) return;
    requestAnimationFrame(loop);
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
  loop();
}

scope.onmessage = (e: MessageEvent<CrossingIn>) => {
  if (e.data.type === 'start') void start(e.data).catch((err) => send({ type: 'failed', why: String(err) }));
};
