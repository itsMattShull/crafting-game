import * as THREE from 'three';
import { activeZone } from '../sim/zone';
import { hazeAt, stormFog } from './heightfog';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const C = (hex: number) => new THREE.Color(hex);
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Daytime look at the two ends of restoration. Everything is lerped by the 0..1 restoration value. */
const RUINED = {
  zenith: C(0x5a4a42),
  horizon: C(0xc79a6c),
  sunColor: C(0xffb070),
  sunIntensity: 3.2,
  hemiSky: C(0x9a7e66),
  hemiGround: C(0x3a2c24),
  hemiIntensity: 0.55,
  fogDensity: 0.0125,
  exposure: 0.95,
  bloom: 0.3,
  sat: 0.74,
  nightZenith: C(0x07060a),
  nightHorizon: C(0x1c1518),
  twilight: C(0xff5a22),
  stars: 0.4,
};
const GREEN = {
  zenith: C(0x2f6fb5),
  horizon: C(0xbcd6e8),
  sunColor: C(0xfff0d0),
  sunIntensity: 3.6,
  hemiSky: C(0xa8cdee),
  hemiGround: C(0x4a5a33),
  hemiIntensity: 0.85,
  fogDensity: 0.0042,
  exposure: 1.0,
  bloom: 0.18,
  sat: 1.12,
  nightZenith: C(0x040a1c),
  nightHorizon: C(0x0d1a33),
  twilight: C(0xff8a3a),
  stars: 1,
};
const MOON = C(0x9db8ff);
/** A surge's snow storm: its colour by day and night, and its fog (shapes are lost past about 15 m, gusts move it). */
const STORM_DAY = C(0xbcc8d6);
const STORM_NIGHT = C(0x202b3e);
const STORM_DENSITY = 0.09;

/** Frost Spine: a hard, colourless cold while frozen; a crisp northern summer once thawed. The sun rides lower. */
const FROZEN: typeof RUINED = {
  zenith: C(0x42566e),
  horizon: C(0xaebccb),
  sunColor: C(0xfff0e0),
  sunIntensity: 2.3,
  hemiSky: C(0x9fb4d0),
  hemiGround: C(0x6b7484),
  hemiIntensity: 0.8,
  fogDensity: 0.0038,
  exposure: 0.84,
  bloom: 0.2,
  sat: 0.86,
  nightZenith: C(0x030812),
  nightHorizon: C(0x101c2e),
  twilight: C(0xff7a4a),
  stars: 0.8,
};
const THAWED: typeof GREEN = {
  zenith: C(0x2a6cb8),
  horizon: C(0xc4dcea),
  sunColor: C(0xffedc8),
  sunIntensity: 3.0,
  hemiSky: C(0xa4c8ee),
  hemiGround: C(0x55603f),
  hemiIntensity: 0.85,
  fogDensity: 0.0026,
  exposure: 0.95,
  bloom: 0.16,
  sat: 1.08,
  nightZenith: C(0x030a1a),
  nightHorizon: C(0x0c1c2e),
  twilight: C(0xff9a52),
  stars: 1,
};

/** Drowned City: a low, wet, grey-green overcast over the flood; a bright, blowy coast once restored. */
const MURKY: typeof RUINED = {
  zenith: C(0x4c5a5a),
  horizon: C(0x9ca89c),
  sunColor: C(0xf2ddb8),
  sunIntensity: 2.4,
  hemiSky: C(0x9fb0a8),
  hemiGround: C(0x3c3a2e),
  hemiIntensity: 0.8,
  fogDensity: 0.0036,
  exposure: 0.92,
  bloom: 0.22,
  sat: 0.84,
  nightZenith: C(0x040809),
  nightHorizon: C(0x121b1c),
  twilight: C(0xe8793a),
  stars: 0.5,
};
const COAST: typeof GREEN = {
  zenith: C(0x2673b8),
  horizon: C(0xc3e0e6),
  sunColor: C(0xfff0cc),
  sunIntensity: 3.4,
  hemiSky: C(0xa6d0ee),
  hemiGround: C(0x56603c),
  hemiIntensity: 0.9,
  fogDensity: 0.0017,
  exposure: 0.98,
  bloom: 0.17,
  sat: 1.12,
  nightZenith: C(0x031022),
  nightHorizon: C(0x0c2030),
  twilight: C(0xff9448),
  stars: 1,
};

export interface Environment {
  sun: THREE.DirectionalLight;
  grade: { sat: number; bloom: number; exposure: number };
  /** 0 = full day, 1 = deep night; drives artificial lighting. */
  night: number;
  sunDir: THREE.Vector3;
  horizon: THREE.Color;
  zenith: THREE.Color;
  sunColor: THREE.Color;
  fog: THREE.FogExp2;
  /**
   * `storm` 0..1: a Frost Spine surge's whiteout, which hides the sky, the sun and all but the nearest ground.
   * `shelter` 0..1: under a roof, where the storm's haze is much thinner.
   */
  apply(terraform: number, hour: number, focus: THREE.Vector3, storm?: number, shelter?: number): void;
  /** Quality hooks: shadow map size (0 = shadows off) and sky-reflection cost. */
  setShadowMap(size: number): void;
  setReflections(size: number, intervalMs: number): void;
}

export function createEnvironment(scene: THREE.Scene, renderer: THREE.WebGLRenderer): Environment {
  // one zone per page load (sim/zone.ts)
  const frost = activeZone() === 'frost';
  const drowned = activeZone() === 'drowned';
  const ruined = frost ? FROZEN : drowned ? MURKY : RUINED;
  const green = frost ? THAWED : drowned ? COAST : GREEN;
  const sunHeight = frost ? 0.6 : 0.85;
  // the flood's overcast is heavy and soft, not the thin dust streaks of the basin
  const streaks = drowned ? 0.3 : 1;
  const fog = new THREE.FogExp2(0xffffff, 0.01);
  scene.fog = fog;

  const sunDir = new THREE.Vector3(0, 1, 0);
  const moonDir = new THREE.Vector3(0, -1, 0);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uSunDir: { value: sunDir },
      uMoonDir: { value: moonDir },
      uSunColor: { value: new THREE.Color() },
      uHaze: { value: 0 },
      uNight: { value: 0 },
      uStars: { value: 1 },
      uTime: { value: 0 },
      uCloud: { value: 0.5 },
      uAurora: { value: 0 },
      uStorm: { value: 0 },
      uStormColor: { value: new THREE.Color() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith, uHorizon, uSunDir, uMoonDir, uSunColor;
      uniform float uHaze, uNight, uStars, uTime, uCloud, uAurora, uStorm;
      uniform vec3 uStormColor;
      varying vec3 vDir;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      float vh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(vh(i), vh(i + vec2(1, 0)), f.x), mix(vh(i + vec2(0, 1)), vh(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float a = 0.5, s = 0.0;
        for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + 17.0; a *= 0.5; }
        return s;
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);
        float g = pow(1.0 - h, 3.0 + uHaze * 2.0);
        vec3 col = mix(uZenith, uHorizon, g);
        float s = max(dot(d, uSunDir), 0.0);
        col += uSunColor * (pow(s, 6.0) * 0.18 + pow(s, 64.0) * 0.45 + pow(s, 1800.0) * 14.0);
        // cloud layer: a flat deck projected from above, thin and streaky when ruined, billowy when restored
        if (d.y > 0.02) {
          vec2 cp = d.xz / (d.y + 0.18) * 1.6 + vec2(uTime * 0.004, uTime * 0.0015);
          float dens = fbm(cp * vec2(1.0, 1.0 + uHaze * 0.45));
          float cov = mix(0.5, 0.62, uCloud);
          float c = smoothstep(cov, cov + 0.22, dens);
          c *= smoothstep(0.02, 0.28, d.y);
          // light from the sun side: cheap self-shadow by sampling toward the sun
          float dens2 = fbm(cp + uSunDir.xz * 0.12);
          float lit = clamp(0.55 + (dens - dens2) * 4.0, 0.0, 1.0);
          float sun = max(dot(d, uSunDir), 0.0);
          vec3 cLit = uSunColor * (0.55 + lit * 0.9) + uHorizon * 0.35;
          vec3 cDark = mix(uZenith, uHorizon, 0.5) * 0.7;
          vec3 cc = mix(cDark, cLit, lit) + uSunColor * pow(sun, 8.0) * 0.5 * (1.0 - dens);
          cc *= mix(1.0, 0.22, uNight);
          col = mix(col, cc, c * mix(0.75, 0.55, uHaze * 0.5));
        }
        // stars
        vec3 sp = d * 260.0;
        vec3 id = floor(sp);
        float r = hash(id);
        float star = step(0.9955, r) * smoothstep(0.55, 0.0, length(fract(sp) - 0.5)) * (0.5 + 1.5 * hash(id + 7.0));
        col += vec3(0.85, 0.9, 1.0) * star * uNight * uStars * smoothstep(0.02, 0.25, d.y) * 1.3;
        // northern lights: two slow curtains, green at the foot fading to violet, only over the frost zone
        if (uAurora > 0.001 && d.y > 0.03) {
          vec3 au = vec3(0.0);
          float az = atan(d.x, -d.z);
          for (int i = 0; i < 2; i++) {
            float fi = float(i);
            float wave = fbm(vec2(az * (1.6 + fi) + uTime * 0.012 * (1.0 + fi), fi * 7.3 + uTime * 0.006));
            float base = 0.14 + fi * 0.16 + (wave - 0.5) * 0.3;
            float up = d.y - base;
            float curtain = smoothstep(-0.015, 0.015, up) * exp(-max(up, 0.0) * (7.0 - fi * 2.0));
            float rays = 0.35 + 0.65 * smoothstep(0.35, 0.75, vn(vec2(az * 38.0 + wave * 9.0 - uTime * 0.11, fi * 3.0 + uTime * 0.05)));
            float patchy = smoothstep(0.3, 0.62, fbm(vec2(az * 2.3 - uTime * 0.008, 4.0 + fi * 11.0)));
            au += mix(vec3(0.1, 0.95, 0.5), vec3(0.4, 0.25, 0.85), smoothstep(0.02, 0.28, up)) * curtain * rays * patchy;
          }
          col += au * uAurora * uNight * 0.62;
        }
        // moon + halo
        float m = max(dot(d, uMoonDir), 0.0);
        // a small, soft moon: bright enough to read as the moon, not so bright that bloom turns it into a sun
        col += vec3(0.75, 0.85, 1.0) * (smoothstep(0.99955, 0.9998, m) * 1.15 + pow(m, 400.0) * 0.05) * uNight;
        col = mix(col, uHorizon, smoothstep(0.0, -0.15, d.y));
        col = mix(col, uStormColor, uStorm);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat);
  sky.frustumCulled = false;
  // after every other opaque object: the depth test then skips the sky's clouds and stars wherever the ground,
  // hills or trees already cover it (drawn first, it was shaded across the whole screen every frame)
  sky.renderOrder = 1;
  scene.add(sky);

  // Image-based lighting: bake the procedural sky into a PMREM so PBR/metal surfaces have something to reflect.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const iblScene = new THREE.Scene();
  iblScene.add(new THREE.Mesh(sky.geometry, skyMat));
  // The first bake waits for the sky's shader to compile in the background: asking for it at once held up the GPU
  // (and the flight's crossing with it) for as long as the compile took.
  let skyReady = false;
  {
    const half = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }); // as PMREM draws: no tone mapping
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(half);
    void renderer
      .compileAsync(iblScene, new THREE.PerspectiveCamera())
      .catch(() => {})
      .then(() => {
        skyReady = true;
        half.dispose();
      });
    renderer.setRenderTarget(before);
  }
  let iblTarget: THREE.WebGLRenderTarget | null = null;
  let iblKey = '';
  let iblAt = -1;
  let iblSize = 256;
  let iblInterval = 400;

  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -70;
  sc.right = sc.top = 70;
  sc.near = 1;
  sc.far = 500;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);

  const tmp = new THREE.Color();
  const lightDir = new THREE.Vector3();
  const WORLD_UP = new THREE.Vector3(0, 1, 0);
  const snapR = new THREE.Vector3();
  const snapU = new THREE.Vector3();
  const snapped = new THREE.Vector3();
  const shadowDir = new THREE.Vector3();
  const orange = new THREE.Color();
  const day = new THREE.Color();
  const night = new THREE.Color();

  const env: Environment = {
    sun,
    grade: { sat: 1, bloom: 0.3, exposure: 1 },
    night: 0,
    sunDir,
    horizon: skyMat.uniforms.uHorizon.value,
    zenith: skyMat.uniforms.uZenith.value,
    sunColor: skyMat.uniforms.uSunColor.value,
    fog,
    setShadowMap(size) {
      sun.castShadow = size > 0;
      if (size > 0 && sun.shadow.mapSize.x !== size) {
        sun.shadow.mapSize.set(size, size);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
      }
    },
    setReflections(size, intervalMs) {
      iblSize = size;
      iblInterval = intervalMs;
      iblKey = ''; // re-bake at the new size on the next frame
    },
    apply(t, hour, focus, storm = 0, shelter = 0) {
      // the reflections below are baked from a clear sky: a storm comes and goes too fast to re-bake them
      skyMat.uniforms.uStorm.value = 0;
      const e = t * t * (3 - 2 * t);
      // sun path: rises at 6, sets at 18, slightly tilted so shadows are never straight down
      const ang = ((hour - 6) / 24) * Math.PI * 2;
      sunDir.set(Math.cos(ang), Math.sin(ang) * sunHeight, 0.42).normalize();
      moonDir.copy(sunDir).negate();
      const sy = sunDir.y;
      const dayF = smooth(-0.12, 0.25, sy);
      const twi = Math.exp(-Math.pow(sy / 0.2, 2));
      const nightF = 1 - dayF;
      env.night = nightF;

      // sky colours: day palette -> night palette, warm tint near the horizon at dawn/dusk
      day.copy(ruined.zenith).lerp(green.zenith, e);
      night.copy(ruined.nightZenith).lerp(green.nightZenith, e);
      env.zenith.copy(night).lerp(day, dayF);
      day.copy(ruined.horizon).lerp(green.horizon, e);
      night.copy(ruined.nightHorizon).lerp(green.nightHorizon, e);
      env.horizon.copy(night).lerp(day, dayF);
      orange.copy(ruined.twilight).lerp(green.twilight, e);
      env.horizon.lerp(orange, twi * 0.65);
      env.zenith.lerp(tmp.copy(orange).multiplyScalar(0.25), twi * 0.2);
      fog.color.copy(env.horizon).multiplyScalar(0.96);
      fog.density = lerp(ruined.fogDensity, green.fogDensity, e) * (1 + nightF * 0.25);
      skyMat.uniforms.uHaze.value = (1 - e) * streaks;
      skyMat.uniforms.uNight.value = nightF;
      skyMat.uniforms.uStars.value = lerp(ruined.stars, green.stars, e);
      skyMat.uniforms.uTime.value = performance.now() / 1000;
      skyMat.uniforms.uCloud.value = e;
      skyMat.uniforms.uAurora.value = frost ? lerp(0.55, 1, e) : 0;

      env.sunColor
        .copy(ruined.sunColor)
        .lerp(green.sunColor, e)
        .lerp(orange, twi * 0.7);
      // one directional light: the sun by day, the moon by night
      // after sunset a low warm "afterglow" keeps raking the ground (light dir clamped just above the horizon)
      // (Matt, 2026-12-17: the afterglow lit the ground like day well into the night; it now fades within the hour)
      const useSun = sy > -0.12;
      const sunBase = lerp(ruined.sunIntensity, green.sunIntensity, e);
      const sunI = sunBase * Math.max(smooth(-0.04, 0.09, sy), 0.18 * smooth(-0.12, -0.03, sy));
      const moonI = 0.32 * smooth(-0.12, -0.3, sy);
      sun.color.copy(useSun ? env.sunColor : MOON);
      sun.intensity = useSun ? sunI : moonI;
      if (useSun) {
        lightDir.set(sunDir.x, Math.max(sunDir.y, 0.1), sunDir.z).normalize();
      } else lightDir.copy(moonDir);
      // stable shadows: move the shadow camera only in whole shadow-map texels across the light's view, so
      // shadow edges do not crawl and shimmer as the player walks
      // the light direction itself also only steps (0.25 degree at a time) so slow sun motion does not crawl either
      if (shadowDir.lengthSq() === 0 || shadowDir.angleTo(lightDir) > 0.0044) shadowDir.copy(lightDir);
      lightDir.copy(shadowDir);
      const texel = (sc.right - sc.left) / sun.shadow.mapSize.x;
      snapR.crossVectors(WORLD_UP, lightDir);
      if (snapR.lengthSq() < 1e-6) snapR.set(1, 0, 0);
      snapR.normalize();
      snapU.crossVectors(lightDir, snapR).normalize();
      const r = focus.dot(snapR);
      const u = focus.dot(snapU);
      snapped
        .copy(focus)
        .addScaledVector(snapR, Math.round(r / texel) * texel - r)
        .addScaledVector(snapU, Math.round(u / texel) * texel - u);
      sun.position.copy(snapped).addScaledVector(lightDir, 200);
      sun.target.position.copy(snapped);

      hemi.color
        .copy(ruined.hemiSky)
        .lerp(green.hemiSky, e)
        .lerp(tmp.set(0x2a3f78), nightF * 0.85)
        .lerp(tmp.set(0x6477b0), twi * 0.4 * (1 - nightF)); // cool sky fill so dusk shadows are not one flat red
      hemi.groundColor
        .copy(ruined.hemiGround)
        .lerp(green.hemiGround, e)
        .multiplyScalar(lerp(0.4, 1, dayF))
        .lerp(tmp.copy(orange).multiplyScalar(0.55), twi * 0.7); // warm dusk bounce off the ground
      hemi.intensity =
        lerp(ruined.hemiIntensity, green.hemiIntensity, e) * lerp(0.3, 0.6, dayF) * (1 + twi * 1.7);

      sky.position.copy(focus);
      // re-bake reflections when the sky has changed enough (throttled)
      const key = `${t.toFixed(2)}|${hour.toFixed(1)}`;
      const nowMs = performance.now();
      if (skyReady && key !== iblKey && nowMs - iblAt > iblInterval) {
        iblKey = key;
        iblAt = nowMs;
        const next = pmrem.fromScene(iblScene, 0.02, 0.1, 100, { size: iblSize });
        scene.environment = next.texture;
        iblTarget?.dispose();
        iblTarget = next;
      }
      scene.environmentIntensity = (lerp(0.55, 0.95, dayF) + twi * 0.35) * lerp(0.75, 1, e);
      env.grade.sat = lerp(ruined.sat, green.sat, e) * lerp(0.85, 1, dayF);
      env.grade.bloom = lerp(ruined.bloom, green.bloom, e) + nightF * 0.04;
      env.grade.exposure = lerp(ruined.exposure, green.exposure, e) * lerp(1.12, 1, dayF) * (1 + twi * 0.3);

      stormFog.value = storm;
      if (storm > 0) {
        const white = skyMat.uniforms.uStormColor.value as THREE.Color;
        white.copy(STORM_NIGHT).lerp(STORM_DAY, dayF);
        fog.color.lerp(white, storm);
        skyMat.uniforms.uStormColor.value.copy(fog.color);
        skyMat.uniforms.uStorm.value = storm;
        // the height haze would thin the storm out on high ground: keep it as thick wherever the player stands
        const s = performance.now() / 1000;
        const gust = 1 + 0.22 * Math.sin(s * 0.9) * Math.sin(s * 0.31 + 2);
        const thick = STORM_DENSITY * gust * (1 - 0.55 * shelter);
        fog.density = lerp(fog.density, thick / hazeAt(focus.y), storm);
        // flat light, no hard shadows
        sun.intensity *= 1 - 0.75 * storm;
      }
    },
  };
  return env;
}
