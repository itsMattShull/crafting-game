import * as THREE from 'three';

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

/** Ruined-end atmosphere per zone: overrides merged over RUINED. Dust Basin is the base. */
const ZONE_RUINED: Record<string, Partial<typeof RUINED>> = {
  'drowned-city': {
    zenith: C(0x3c4a4c),
    horizon: C(0x9aa8a0),
    sunColor: C(0xdfe6dc),
    hemiSky: C(0x7e9090),
    hemiGround: C(0x2a302c),
    fogDensity: 0.014,
    sat: 0.7,
    twilight: C(0xd8884a),
  },
  'glass-flats': {
    zenith: C(0x4f78a8),
    horizon: C(0xdfe6ea),
    sunColor: C(0xffffff),
    sunIntensity: 2.2,
    hemiSky: C(0xb8c8d8),
    hemiGround: C(0x8a8a84),
    fogDensity: 0.006,
    sat: 0.85,
    exposure: 0.5,
    twilight: C(0xffa060),
  },
  'the-rot': {
    zenith: C(0x3e4a2a),
    horizon: C(0x9aa05a),
    sunColor: C(0xe6d890),
    hemiSky: C(0x7e8a58),
    hemiGround: C(0x2a2c1a),
    fogDensity: 0.02,
    sat: 0.8,
    twilight: C(0xb8c040),
  },
  'frost-spine': {
    zenith: C(0x2a4a78),
    horizon: C(0xb4c8e0),
    sunColor: C(0xe8f0ff),
    hemiSky: C(0x9ab4d8),
    hemiGround: C(0x6a7a90),
    fogDensity: 0.01,
    sunIntensity: 2.4,
    exposure: 0.55,
    sat: 0.7,
    twilight: C(0xff9ab0),
  },
  underdeep: {
    zenith: C(0x0c1014),
    horizon: C(0x1a2a2c),
    sunColor: C(0x80ffe0),
    sunIntensity: 0.6,
    hemiSky: C(0x2a4a48),
    hemiGround: C(0x10201e),
    hemiIntensity: 0.9,
    fogDensity: 0.03,
    exposure: 1.5,
    stars: 0,
    twilight: C(0x30c0a0),
  },
  'the-scar': {
    zenith: C(0x1c1010),
    horizon: C(0x7a2a14),
    sunColor: C(0xff8a5a),
    exposure: 1.25,
    hemiSky: C(0x5a2a20),
    hemiGround: C(0x1a0c08),
    fogDensity: 0.016,
    sat: 0.8,
    twilight: C(0xff3a10),
  },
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
  apply(terraform: number, hour: number, focus: THREE.Vector3): void;
  /** Quality hooks: shadow map size (0 = shadows off) and sky-reflection cost. */
  setShadowMap(size: number): void;
  setReflections(size: number, intervalMs: number): void;
}

export function createEnvironment(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  zone: string | null = null,
): Environment {
  // each zone overrides the ruined-end look (restored end stays shared until the zones get their own greens)
  const ruined = { ...RUINED, ...(zone ? ZONE_RUINED[zone] : undefined) };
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
      uniform float uHaze, uNight, uStars, uTime, uCloud;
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
          float dens = fbm(cp * vec2(1.0, 1.0 + uHaze * 1.4));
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
        // moon + halo
        float m = max(dot(d, uMoonDir), 0.0);
        col += vec3(0.75, 0.85, 1.0) * (smoothstep(0.99935, 0.9997, m) * 3.0 + pow(m, 90.0) * 0.12) * uNight;
        col = mix(col, uHorizon, smoothstep(0.0, -0.15, d.y));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);

  // Image-based lighting: bake the procedural sky into a PMREM so PBR/metal surfaces have something to reflect.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const iblScene = new THREE.Scene();
  iblScene.add(new THREE.Mesh(sky.geometry, skyMat));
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
    apply(t, hour, focus) {
      const e = t * t * (3 - 2 * t);
      // sun path: rises at 6, sets at 18, slightly tilted so shadows are never straight down
      const ang = ((hour - 6) / 24) * Math.PI * 2;
      sunDir.set(Math.cos(ang), Math.sin(ang) * 0.85, 0.42).normalize();
      moonDir.copy(sunDir).negate();
      const sy = sunDir.y;
      const dayF = smooth(-0.12, 0.25, sy);
      const twi = Math.exp(-Math.pow(sy / 0.2, 2));
      const nightF = 1 - dayF;
      env.night = nightF;

      // sky colours: day palette -> night palette, warm tint near the horizon at dawn/dusk
      day.copy(ruined.zenith).lerp(GREEN.zenith, e);
      night.copy(ruined.nightZenith).lerp(GREEN.nightZenith, e);
      env.zenith.copy(night).lerp(day, dayF);
      day.copy(ruined.horizon).lerp(GREEN.horizon, e);
      night.copy(ruined.nightHorizon).lerp(GREEN.nightHorizon, e);
      env.horizon.copy(night).lerp(day, dayF);
      orange.copy(ruined.twilight).lerp(GREEN.twilight, e);
      env.horizon.lerp(orange, twi * 0.65);
      env.zenith.lerp(tmp.copy(orange).multiplyScalar(0.25), twi * 0.2);
      fog.color.copy(env.horizon).multiplyScalar(0.96);
      fog.density = lerp(ruined.fogDensity, GREEN.fogDensity, e) * (1 + nightF * 0.25);
      skyMat.uniforms.uHaze.value = 1 - e;
      skyMat.uniforms.uNight.value = nightF;
      skyMat.uniforms.uStars.value = lerp(ruined.stars, GREEN.stars, e);
      skyMat.uniforms.uTime.value = performance.now() / 1000;
      skyMat.uniforms.uCloud.value = e;

      env.sunColor
        .copy(ruined.sunColor)
        .lerp(GREEN.sunColor, e)
        .lerp(orange, twi * 0.7);
      // one directional light: the sun by day, the moon by night
      // after sunset a low warm "afterglow" keeps raking the ground (light dir clamped just above the horizon)
      const useSun = sy > -0.22;
      const sunBase = lerp(ruined.sunIntensity, GREEN.sunIntensity, e);
      const sunI = sunBase * Math.max(smooth(-0.04, 0.09, sy), 0.5 * smooth(-0.22, -0.03, sy));
      const moonI = 0.55 * smooth(-0.22, -0.36, sy);
      sun.color.copy(useSun ? env.sunColor : MOON);
      sun.intensity = useSun ? sunI : moonI;
      if (useSun) {
        lightDir.set(sunDir.x, Math.max(sunDir.y, 0.1), sunDir.z).normalize();
      } else lightDir.copy(moonDir);
      sun.position.copy(focus).addScaledVector(lightDir, 200);
      sun.target.position.copy(focus);

      hemi.color
        .copy(ruined.hemiSky)
        .lerp(GREEN.hemiSky, e)
        .lerp(tmp.set(0x2a3f78), nightF * 0.85)
        .lerp(tmp.set(0x6477b0), twi * 0.4 * (1 - nightF)); // cool sky fill so dusk shadows are not one flat red
      hemi.groundColor
        .copy(ruined.hemiGround)
        .lerp(GREEN.hemiGround, e)
        .multiplyScalar(lerp(0.4, 1, dayF))
        .lerp(tmp.copy(orange).multiplyScalar(0.55), twi * 0.7); // warm dusk bounce off the ground
      hemi.intensity =
        lerp(ruined.hemiIntensity, GREEN.hemiIntensity, e) * lerp(0.3, 0.6, dayF) * (1 + twi * 1.7);

      sky.position.copy(focus);
      // re-bake reflections when the sky has changed enough (throttled)
      const key = `${t.toFixed(2)}|${hour.toFixed(1)}`;
      const nowMs = performance.now();
      if (key !== iblKey && nowMs - iblAt > iblInterval) {
        iblKey = key;
        iblAt = nowMs;
        const next = pmrem.fromScene(iblScene, 0.02, 0.1, 100, { size: iblSize });
        scene.environment = next.texture;
        iblTarget?.dispose();
        iblTarget = next;
      }
      scene.environmentIntensity = (lerp(0.55, 0.95, dayF) + twi * 0.35) * lerp(0.75, 1, e);
      env.grade.sat = lerp(ruined.sat, GREEN.sat, e) * lerp(0.85, 1, dayF);
      env.grade.bloom = lerp(ruined.bloom, GREEN.bloom, e) + nightF * 0.22;
      env.grade.exposure = lerp(ruined.exposure, GREEN.exposure, e) * lerp(1.35, 1, dayF) * (1 + twi * 0.3);
    },
  };
  return env;
}
