import * as THREE from 'three';
import { waterLevel } from './terrain';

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
    },
    vertexShader: /* glsl */ `
      varying vec3 vWP;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWP = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uFogDensity, uClean, uDay, uAlpha;
      uniform vec3 uHorizon, uZenith, uSunDir, uSunColor, uFogColor;
      varying vec3 vWP;
      float wave(vec2 p, vec2 d, float f, float s) { return sin(dot(p, d) * f + uTime * s); }
      void main() {
        vec2 p = vWP.xz;
        float dx = wave(p, vec2(1.0, 0.2), 0.9, 1.3) * 0.05 + wave(p, vec2(0.3, 1.0), 2.1, 1.9) * 0.03 + wave(p, vec2(-0.7, 0.6), 4.3, 2.7) * 0.015;
        float dz = wave(p, vec2(0.1, 1.0), 1.1, 1.1) * 0.05 + wave(p, vec2(1.0, -0.4), 2.7, 2.3) * 0.03 + wave(p, vec2(0.5, 0.8), 5.1, 3.1) * 0.015;
        float dist = length(cameraPosition - vWP);
        float calm = 1.0 / (1.0 + dist * 0.025);
        vec3 n = normalize(vec3(dx * calm, 1.0, dz * calm));
        vec3 V = normalize(cameraPosition - vWP);
        float fres = 0.06 + 0.94 * pow(1.0 - max(dot(n, V), 0.0), 4.0);
        vec3 R = reflect(-V, n);
        vec3 refl = mix(uHorizon, uZenith, clamp(R.y * 1.4, 0.0, 1.0));
        float sp = pow(max(dot(R, uSunDir), 0.0), 350.0);
        vec3 deepClean = vec3(0.02, 0.11, 0.14);
        vec3 deepMurk = vec3(0.12, 0.1, 0.06);
        vec3 body = mix(deepMurk, deepClean, uClean) * (0.25 + 0.75 * uDay);
        vec3 col = mix(body, refl, fres) + uSunColor * sp * 7.0 * uDay;
        float d = length(cameraPosition - vWP);
        col = mix(col, uFogColor, 1.0 - exp(-uFogDensity * uFogDensity * d * d));
        gl_FragColor = vec4(col, uAlpha);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return {
    mesh,
    update(terraform: number, camera: THREE.Camera) {
      const t = terraform;
      const rise = Math.min(1, Math.max(0, (t - 0.12) / 0.88));
      const level = -26 + 22 * rise * rise * (3 - 2 * rise);
      waterLevel.value = t < 0.1 ? -100 : level;
      mesh.visible = t >= 0.1;
      mesh.position.set(
        Math.round(camera.position.x / 50) * 50,
        level,
        Math.round(camera.position.z / 50) * 50,
      );
      mat.uniforms.uAlpha.value = Math.min(1, (t - 0.1) * 6) * 0.94;
      mat.uniforms.uClean.value = Math.min(1, Math.max(0, (t - 0.3) / 0.5));
    },
    material: mat,
  };
}
