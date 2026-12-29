/**
 * Frost Spine's weather: snow drifting down on the east wind and spindrift streaming low over the ground. Both are
 * point sprites wrapped in a box that travels with the camera, moved entirely in the vertex shader, and they die
 * away as the zone thaws.
 */
import * as THREE from 'three';

interface Layer {
  count: number;
  box: THREE.Vector3;
  wind: THREE.Vector3;
  /** metres; how tall the sprite is relative to its width (below 1 = a streak along the ground) */
  size: number;
  squash: number;
  opacity: number;
}
/** Sprites are never drawn wider than this, in pixels. */
const MAX_PX = 24;

function makeLayer(o: Layer, time: { value: number }, amount: { value: number }, light: { value: number }) {
  const pos = new Float32Array(o.count * 3);
  let s = 12345;
  const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < pos.length; i++) pos[i] = rnd();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: time,
      uAmount: amount,
      uLight: light,
      uBox: { value: o.box },
      uWind: { value: o.wind },
      uCentre: { value: new THREE.Vector3() },
      uSize: { value: o.size },
      uSquash: { value: o.squash },
      uOpacity: { value: o.opacity },
      uScale: { value: 720 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime, uSize, uScale, uAmount;
      uniform vec3 uBox, uWind, uCentre;
      varying float vA;
      void main() {
        float k = fract(position.x * 37.0 + position.z * 11.0);
        vec3 p = position * uBox + uWind * uTime * (0.75 + 0.5 * k);
        p.y += sin(uTime * (0.6 + k) + k * 40.0) * 0.18;
        p.x += sin(uTime * 0.7 + position.z * 60.0) * 0.25;
        // wrap into the box round the camera
        p = mod(p - uCentre + uBox * 0.5, uBox) - uBox * 0.5;
        vec3 edge = 1.0 - smoothstep(vec3(0.35), vec3(0.5), abs(p / uBox));
        vec4 mv = viewMatrix * vec4(p + uCentre, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uSize * (0.6 + 0.8 * k) * uScale / -mv.z, 1.0, ${MAX_PX.toFixed(1)});
        // fewer flakes as the zone thaws, and none right against the lens
        vA = edge.x * edge.y * edge.z * step(k, uAmount) * smoothstep(0.4, 1.4, -mv.z);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity, uSquash, uLight;
      varying float vA;
      void main() {
        vec2 q = (gl_PointCoord - 0.5) * vec2(1.0, 1.0 / uSquash);
        float a = smoothstep(0.5, 0.1, length(q)) * vA * uOpacity;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vec3(0.82, 0.87, 0.95) * uLight, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(g, mat);
  points.frustumCulled = false;
  points.userData.noAO = true;
  points.renderOrder = 3;
  return { points, mat };
}

export function createSnowfall() {
  const time = { value: 0 };
  const snowing = { value: 1 };
  const blowing = { value: 1 };
  const light = { value: 1 };
  const flakes = makeLayer(
    {
      count: 2600,
      box: new THREE.Vector3(36, 18, 36),
      wind: new THREE.Vector3(1.6, -0.9, 0.35),
      size: 0.035,
      squash: 1,
      opacity: 0.85,
    },
    time,
    snowing,
    light,
  );
  const drift = makeLayer(
    {
      count: 1400,
      box: new THREE.Vector3(34, 0.9, 34),
      wind: new THREE.Vector3(6.5, 0, 0.8),
      size: 0.22,
      squash: 0.14,
      opacity: 0.34,
    },
    time,
    blowing,
    light,
  );
  // a Deep Cold surge's blizzard: many more flakes, close round the player and driven hard sideways
  const storm = { value: 0 };
  const blizzard = makeLayer(
    {
      count: 14000,
      box: new THREE.Vector3(22, 13, 22),
      wind: new THREE.Vector3(9.5, -2.6, 2.1),
      size: 0.075,
      squash: 0.75,
      opacity: 0.9,
    },
    time,
    storm,
    light,
  );
  const group = new THREE.Group();
  group.add(flakes.points, drift.points, blizzard.points);
  return {
    group,
    /**
     * `feet` is the ground level under the camera, `terraform` 0..1, `night` 0..1, `clock` in seconds and `screen`
     * the drawing buffer's height in pixels (sprite sizes follow it). `surge` 0..1 is a Deep Cold surge's storm, which
     * snows however thawed the zone is. Hidden indoors.
     */
    update(
      camera: THREE.Camera,
      feet: number,
      terraform: number,
      night: number,
      clock: number,
      screen: number,
      indoors: boolean,
      surge = 0,
    ) {
      group.visible = !indoors && (terraform < 0.75 || surge > 0);
      if (!group.visible) return;
      time.value = clock % 3600;
      snowing.value = 0.55 * (1 - THREE.MathUtils.smoothstep(terraform, 0.3, 0.75));
      // the wind comes in gusts
      const gust = 0.6 + 0.4 * Math.sin(clock * 0.21) * Math.sin(clock * 0.047 + 2);
      blowing.value = gust * (1 - THREE.MathUtils.smoothstep(terraform, 0.15, 0.5));
      light.value = 1 - night * 0.82;
      storm.value = surge;
      blizzard.points.visible = surge > 0;
      // the everyday snow and spindrift thicken with it
      snowing.value = Math.max(snowing.value, surge);
      blowing.value = Math.max(blowing.value, surge * 1.6);
      blizzard.mat.uniforms.uCentre.value.copy(camera.position);
      blizzard.mat.uniforms.uScale.value = screen * 0.8;
      flakes.mat.uniforms.uCentre.value.copy(camera.position);
      flakes.mat.uniforms.uScale.value = screen * 0.8;
      drift.mat.uniforms.uCentre.value.set(camera.position.x, feet + 0.4, camera.position.z);
      drift.mat.uniforms.uScale.value = screen * 0.8;
    },
  };
}
