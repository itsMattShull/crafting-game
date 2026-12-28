import * as THREE from 'three';
import { activeZone, type ZoneId } from '../sim/zone';

/**
 * The faint ripple a Terra Scanner leaves over a buried cache it has found: rings spreading through the ground, laid on
 * the ground around the mound until the Shovel digs it up. One shared material, one small mesh per find in view.
 */
const RADIUS = 5;
const RINGS = 12;
const SEGS = 36;

const material = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -2,
  uniforms: {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uCrest: { value: new THREE.Vector3(1.0, 0.86, 0.6) },
    uDip: { value: new THREE.Vector3(0.23, 0.13, 0.06) },
  },
  vertexShader: /* glsl */ `
    attribute float aR;
    varying float vR;
    varying float vDist;
    void main() {
      vR = aR;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vDist = -mv.z;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    varying float vR;
    varying float vDist;
    uniform float uTime;
    uniform float uNight;
    uniform vec3 uCrest;
    uniform vec3 uDip;
    void main() {
      // three rings moving outward, bright on the crest with a soft shadow behind it, so it reads as moving sand
      float w = sin((vR * 3.0 - uTime * 0.55) * 6.28318);
      float crest = smoothstep(0.55, 1.0, w);
      float dip = smoothstep(0.55, 1.0, -w) * 0.45;
      float fade = smoothstep(1.0, 0.55, vR) * smoothstep(0.1, 0.3, vR);
      vec3 col = mix(uDip, uCrest, step(dip, crest));
      // a little stronger further off, where it would otherwise be lost in the sand
      float a = max(crest * 0.62, dip) * fade * (0.75 + 0.25 * smoothstep(8.0, 45.0, vDist));
      gl_FragColor = vec4(col * mix(1.0, 0.35, uNight), a);
      #include <colorspace_fragment>
    }`,
});

export function updateRipples(dt: number, night: number): void {
  material.uniforms.uTime.value += dt;
  material.uniforms.uNight.value = night;
}

/** Crest and shadow colours where sand's would be lost: blue on snow, pale on dark silt. */
const COLOURS: Partial<Record<ZoneId, [number[], number[]]>> = {
  frost: [
    [0.35, 0.75, 1.0],
    [0.05, 0.14, 0.26],
  ],
  drowned: [
    [0.72, 0.76, 0.6],
    [0.06, 0.08, 0.05],
  ],
};

/** A ripple centred on (x, z), following the ground given by `height`. */
export function makeRipple(x: number, z: number, height: (x: number, z: number) => number): THREE.Mesh {
  // one zone for the page's whole life, so the shared material can take its colours
  const look = COLOURS[activeZone()];
  if (look) {
    material.uniforms.uCrest.value.fromArray(look[0]);
    material.uniforms.uDip.value.fromArray(look[1]);
  }
  const pos: number[] = [x, height(x, z) + 0.05, z];
  const rs: number[] = [0];
  const idx: number[] = [];
  for (let j = 1; j <= RINGS; j++) {
    const r = (RADIUS * j) / RINGS;
    for (let i = 0; i < SEGS; i++) {
      const a = (i / SEGS) * Math.PI * 2;
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      pos.push(px, height(px, pz) + 0.05, pz);
      rs.push(j / RINGS);
    }
  }
  for (let i = 0; i < SEGS; i++) idx.push(0, 1 + ((i + 1) % SEGS), 1 + i);
  for (let j = 1; j < RINGS; j++) {
    const a = 1 + (j - 1) * SEGS;
    const b = 1 + j * SEGS;
    for (let i = 0; i < SEGS; i++) {
      const k = (i + 1) % SEGS;
      idx.push(a + i, a + k, b + i, a + k, b + k, b + i);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aR', new THREE.Float32BufferAttribute(rs, 1));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, material);
  mesh.renderOrder = 3;
  mesh.userData.noAO = true;
  return mesh;
}
