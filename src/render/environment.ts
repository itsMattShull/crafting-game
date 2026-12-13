import * as THREE from 'three';

/** Everything that changes as the world heals, keyed off one 0..1 value. Later: derived from the 4 meters. */
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const C = (hex: number) => new THREE.Color(hex);

const RUINED = {
  fog: C(0x9a7a5c),
  zenith: C(0x5a4a42),
  horizon: C(0xc79a6c),
  sunColor: C(0xffb070),
  sunIntensity: 3.2,
  sunElevation: 17,
  hemiSky: C(0x9a7e66),
  hemiGround: C(0x3a2c24),
  hemiIntensity: 0.55,
  fogDensity: 0.0125,
  exposure: 0.95,
  bloom: 0.38,
  sat: 0.72,
};
const GREEN = {
  fog: C(0xa9c4d8),
  zenith: C(0x2f6fb5),
  horizon: C(0xbcd6e8),
  sunColor: C(0xfff0d0),
  sunIntensity: 3.6,
  sunElevation: 40,
  hemiSky: C(0xa8cdee),
  hemiGround: C(0x4a5a33),
  hemiIntensity: 0.85,
  fogDensity: 0.0042,
  exposure: 1.0,
  bloom: 0.22,
  sat: 1.12,
};

export interface Environment {
  sun: THREE.DirectionalLight;
  grade: { sat: number; bloom: number; exposure: number };
  apply(terraform: number, focus: THREE.Vector3): void;
}

export function createEnvironment(scene: THREE.Scene): Environment {
  const fog = new THREE.FogExp2(0xffffff, 0.01);
  scene.fog = fog;

  const sunDir = new THREE.Vector3();
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uSunDir: { value: sunDir },
      uSunColor: { value: new THREE.Color() },
      uHaze: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith, uHorizon, uSunDir, uSunColor;
      uniform float uHaze;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);
        float g = pow(1.0 - h, 3.0 + uHaze * 2.0);
        vec3 col = mix(uZenith, uHorizon, g);
        float s = max(dot(d, uSunDir), 0.0);
        col += uSunColor * (pow(s, 6.0) * 0.18 + pow(s, 64.0) * 0.45 + pow(s, 1800.0) * 14.0);
        // below the horizon: fade to horizon colour so the fog line is seamless
        col = mix(col, uHorizon, smoothstep(0.0, -0.15, d.y));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -70;
  sc.right = sc.top = 70;
  sc.near = 1;
  sc.far = 400;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);

  const grade = { sat: 1, bloom: 0.3, exposure: 1 };
  const tmp = new THREE.Color();
  const azimuth = THREE.MathUtils.degToRad(215);

  return {
    sun,
    grade,
    apply(t, focus) {
      const e = t * t * (3 - 2 * t);
      fog.color.copy(RUINED.fog).lerp(GREEN.fog, e);
      fog.density = lerp(RUINED.fogDensity, GREEN.fogDensity, e);
      scene.background = null;

      skyMat.uniforms.uZenith.value.copy(RUINED.zenith).lerp(GREEN.zenith, e);
      tmp.copy(RUINED.horizon).lerp(GREEN.horizon, e);
      skyMat.uniforms.uHorizon.value.copy(tmp);
      fog.color.copy(tmp).multiplyScalar(0.96); // fog matches the horizon
      skyMat.uniforms.uHaze.value = 1 - e;

      const elev = THREE.MathUtils.degToRad(lerp(RUINED.sunElevation, GREEN.sunElevation, e));
      sunDir.set(Math.cos(elev) * Math.sin(azimuth), Math.sin(elev), Math.cos(elev) * Math.cos(azimuth));
      skyMat.uniforms.uSunColor.value.copy(RUINED.sunColor).lerp(GREEN.sunColor, e);

      sun.color.copy(RUINED.sunColor).lerp(GREEN.sunColor, e);
      sun.intensity = lerp(RUINED.sunIntensity, GREEN.sunIntensity, e);
      sun.position.copy(focus).addScaledVector(sunDir, 200);
      sun.target.position.copy(focus);
      hemi.color.copy(RUINED.hemiSky).lerp(GREEN.hemiSky, e);
      hemi.groundColor.copy(RUINED.hemiGround).lerp(GREEN.hemiGround, e);
      hemi.intensity = lerp(RUINED.hemiIntensity, GREEN.hemiIntensity, e);

      sky.position.copy(focus);
      grade.sat = lerp(RUINED.sat, GREEN.sat, e);
      grade.bloom = lerp(RUINED.bloom, GREEN.bloom, e);
      grade.exposure = lerp(RUINED.exposure, GREEN.exposure, e);
    },
  };
}
