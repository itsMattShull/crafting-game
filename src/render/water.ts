import * as THREE from 'three';
import { waterLevel, waterTime } from './terrain';
import { ALGAE_GLSL, ALGAE_SPOTS, algaeSpots } from './algae';

/** Metres past an Algae Tower's crust that its algae spreads over the lake (at full spread). */
const WATER_REACH = 12;

/** Seven announced water levels (metres, world Y). Step 0 is the starting lake; each later step is announced, then rises. */
export const WATER_STEPS = Array.from({ length: 7 }, (_, k) => {
  const u = k / 6;
  return -26 + 22 * u * u * (3 - 2 * u);
});
export const WARN_SECONDS = 120;
export const RISE_SECONDS = 60;
export type WaterPhase = 'idle' | 'warning' | 'rising';
export interface WaterEvent {
  phase: 'warning' | 'rising' | 'risen';
  step: number;
}

/** Which step the restoration level has reached: step k unlocks at terraform 0.12 + 0.88 * k / 6. */
export function waterStepFor(terraform: number): number {
  if (terraform < 0.1) return -1;
  return Math.min(6, Math.max(0, Math.floor(((terraform - 0.12) / 0.88) * 6 + 1e-6)));
}

/** Large animated water plane that follows the camera. Level and visibility are driven by restoration. */
export function createWater(scene: THREE.Scene) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uHorizon: { value: new THREE.Color() },
      uZenith: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color() },
      uFogColor: { value: new THREE.Color() },
      uFogDensity: { value: 0.005 },
      uClean: { value: 0 },
      uDay: { value: 1 },
      uAlpha: { value: 0 },
      uAlgae: algaeSpots,
      uMurk: { value: new THREE.Color(0.12, 0.1, 0.06) },
      uDeep: { value: new THREE.Color(0.02, 0.11, 0.14) },
      // how rough the surface is: 1 open lake, less for flood water lying between buildings
      uChop: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWP;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWP = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uFogDensity, uClean, uDay, uAlpha, uChop;
      uniform vec3 uHorizon, uZenith, uSunDir, uSunColor, uFogColor, uMurk, uDeep;
      varying vec3 vWP;
      uniform vec4 uAlgae[${ALGAE_SPOTS}];
      ${ALGAE_GLSL}
      float aHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float aNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(aHash(i), aHash(i + vec2(1.0, 0.0)), f.x), mix(aHash(i + vec2(0.0, 1.0)), aHash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float wave(vec2 p, vec2 d, float f, float s) { return sin(dot(p, d) * f + uTime * s); }
      void main() {
        vec2 p = vWP.xz;
        // warp the wave domain so the sinusoids never line up into a visible grid
        p += vec2(sin(p.y * 0.21 + uTime * 0.35), cos(p.x * 0.17 - uTime * 0.3)) * 2.2 + vec2(sin(p.y * 0.83 - uTime * 0.6), cos(p.x * 0.71 + uTime * 0.5)) * 0.35;
        // layered travelling waves, plus fine ripples that only matter up close
        float dist = length(cameraPosition - vWP);
        // the fine ripples alias into stripes at range (worst when the sun is low), so they fade out with distance
        float fineK = 1.0 - smoothstep(18.0, 70.0, dist);
        float dx = wave(p, vec2(1.0, 0.2), 0.9, 1.3) * 0.07 + wave(p, vec2(0.3, 1.0), 2.1, 1.9) * 0.045 + wave(p, vec2(-0.7, 0.6), 4.3, 2.7) * 0.03
                 + (wave(p, vec2(0.8, -0.6), 8.7, 3.4) * 0.02 + wave(p, vec2(-0.2, -0.9), 13.1, 4.1) * 0.012) * fineK;
        float dz = wave(p, vec2(0.1, 1.0), 1.1, 1.1) * 0.07 + wave(p, vec2(1.0, -0.4), 2.7, 2.3) * 0.045 + wave(p, vec2(0.5, 0.8), 5.1, 3.1) * 0.03
                 + (wave(p, vec2(-0.9, 0.3), 9.3, 3.7) * 0.02 + wave(p, vec2(0.6, 0.7), 14.7, 4.5) * 0.012) * fineK;
        dx *= uChop;
        dz *= uChop;
        float calm = 1.0 / (1.0 + dist * 0.02);
        vec3 n = normalize(vec3(dx * calm, 1.0, dz * calm));
        vec3 V = normalize(cameraPosition - vWP);
        float fres = 0.06 + 0.94 * pow(1.0 - max(dot(n, V), 0.0), 4.0);
        vec3 R = reflect(-V, n);
        vec3 refl = mix(uHorizon, uZenith, clamp(R.y * 1.4, 0.0, 1.0));
        float sp = pow(max(dot(R, uSunDir), 0.0), 350.0);
        vec3 body = mix(uMurk, uDeep, uClean) * (0.25 + 0.75 * uDay);
        // seen from underneath: the sky shows through a bright window overhead, the rest mirrors the murk
        if (cameraPosition.y < vWP.y) {
          float up = dot(-V, normalize(vec3(dx * 2.2, 1.0, dz * 2.2)));
          float window = smoothstep(0.6, 0.76, up);
          vec3 sky = mix(uHorizon, uZenith, clamp(up, 0.0, 1.0)) * mix(vec3(0.5, 0.62, 0.34), vec3(0.45, 0.8, 0.85), uClean);
          vec3 under = mix(uFogColor * 1.5, sky + uSunColor * pow(max(dot(-V, uSunDir), 0.0), 60.0) * uDay * 0.5, window);
          float ud = length(cameraPosition - vWP);
          under = mix(under, uFogColor, 1.0 - exp(-uFogDensity * uFogDensity * ud * ud * 0.35));
          gl_FragColor = vec4(under, 0.97);
          return;
        }
        // algae near an Algae Tower: green-teal water with floating mats that drift slowly
        // the algae runs further out over open water than over land: up to WATER_REACH past the crust's edge
        float alg = 0.0;
        for (int i = 0; i < ${ALGAE_SPOTS}; i++) {
          vec4 s = uAlgae[i];
          if (s.z <= 0.0) continue;
          float reach = s.z * (1.0 + ${WATER_REACH.toFixed(1)} / 14.0);
          alg = max(alg, s.w * clamp((reach - distance(vWP.xz, s.xy)) / 5.0, 0.0, 1.0));
        }
        float mats = 0.0;
        if (alg > 0.0) {
          vec2 q = vWP.xz * 0.9 + vec2(uTime * 0.04, uTime * 0.025);
          float mn = aNoise(q) * 0.55 + aNoise(q * 2.7 + 3.1) * 0.3 + aNoise(q * 7.3) * 0.15;
          mats = alg * smoothstep(0.56, 0.64, mn);
          body = mix(body, vec3(0.03, 0.13, 0.08) * (0.25 + 0.75 * uDay), alg * 0.8);
        }
        vec3 col = mix(body, refl, fres * (1.0 - mats * 0.85)) + uSunColor * sp * 7.0 * uDay * (1.0 - mats);
        col = mix(col, mix(vec3(0.1, 0.21, 0.06), vec3(0.2, 0.3, 0.1), aNoise(vWP.xz * 3.0)) * (0.3 + 0.7 * uDay), mats * 0.9);
        float d = length(cameraPosition - vWP);
        float dA = d * (1.0 - 0.85 * algaeClear(cameraPosition.xz, vWP.xz));
        col = mix(col, uFogColor, 1.0 - exp(-uFogDensity * uFogDensity * dA * dA));
        // looking steeply down the water is clearer, so the sandy lake bed and caustics show through
        float a = uAlpha * mix(0.5, 1.0, clamp(fres * 1.6, 0.0, 1.0));
        a = mix(a, uAlpha, smoothstep(30.0, 140.0, d));
        // sun glitter on the small ripples and a hint of whitecap on steep crests
        float glint = pow(max(dot(reflect(-V, normalize(vec3(dx * 3.0 * calm, 1.0, dz * 3.0 * calm))), uSunDir), 0.0), 900.0);
        col += uSunColor * glint * 4.0 * uDay * (1.0 - mats);
        float crest = smoothstep(0.16, 0.26, abs(dx) + abs(dz)) * calm;
        col = mix(col, vec3(0.85, 0.9, 0.92) * (0.4 + 0.6 * uDay), crest * 0.2);
        gl_FragColor = vec4(col, max(a, mats * 0.95));
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), mat);
  // only the Drowned City lets the player under the surface, and sets the material to show both sides
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  scene.add(mesh);
  // stepped rise: when restoration reaches a new step the player gets a warning, then the lake climbs over a minute
  let level = WATER_STEPS[0];
  let step = -1;
  let from = level;
  let phase: WaterPhase = 'idle';
  let clock = 0;
  let initialised = false;
  const listeners: ((e: WaterEvent) => void)[] = [];
  return {
    mesh,
    /**
     * Set the surface to a given height this frame (the Drowned City, whose tide and drain the sim owns, sim/
     * drowned-water.ts). `clean` 0..1 is how far the foul water has cleared.
     */
    hold(height: number, clean: number, camera: THREE.Camera) {
      waterLevel.value = height;
      mesh.visible = true;
      mesh.position.set(
        Math.round(camera.position.x / 50) * 50,
        height,
        Math.round(camera.position.z / 50) * 50,
      );
      waterTime.value = mat.uniforms.uTime.value;
      mat.uniforms.uAlpha.value = 0.95;
      mat.uniforms.uClean.value = clean;
    },
    onEvent(fn: (e: WaterEvent) => void) {
      listeners.push(fn);
    },
    /** Time until the next rise lands, for HUD use; 0 when nothing is pending. */
    get secondsToRise() {
      return phase === 'warning'
        ? WARN_SECONDS - clock + RISE_SECONDS
        : phase === 'rising'
          ? RISE_SECONDS - clock
          : 0;
    },
    update(terraform: number, camera: THREE.Camera, dt = 0) {
      const t = terraform;
      const target = waterStepFor(t);
      if (!initialised) {
        initialised = true;
        step = Math.max(target, 0);
        level = WATER_STEPS[step];
      } else if (target > step && phase === 'idle') {
        phase = 'warning';
        clock = 0;
        listeners.forEach((f) => f({ phase: 'warning', step: step + 1 }));
      } else if (target < step) {
        // restoration slid back (debug slider): follow instantly, no drama
        step = Math.max(target, 0);
        level = WATER_STEPS[step];
        phase = 'idle';
      }
      if (phase !== 'idle') {
        clock += dt;
        if (phase === 'warning' && clock >= WARN_SECONDS) {
          phase = 'rising';
          clock = 0;
          from = level;
          listeners.forEach((f) => f({ phase: 'rising', step: step + 1 }));
        }
        if (phase === 'rising') {
          const k = Math.min(1, clock / RISE_SECONDS);
          level = from + (WATER_STEPS[step + 1] - from) * (k * k * (3 - 2 * k));
          if (k >= 1) {
            step += 1;
            phase = 'idle';
            listeners.forEach((f) => f({ phase: 'risen', step }));
          }
        }
      }
      waterLevel.value = t < 0.1 ? -100 : level;
      mesh.visible = t >= 0.1;
      mesh.position.set(
        Math.round(camera.position.x / 50) * 50,
        level,
        Math.round(camera.position.z / 50) * 50,
      );
      waterTime.value = mat.uniforms.uTime.value;
      mat.uniforms.uAlpha.value = Math.min(1, (t - 0.1) * 6) * 0.94;
      mat.uniforms.uClean.value = Math.min(1, Math.max(0, (t - 0.3) / 0.5));
    },
    material: mat,
  };
}
