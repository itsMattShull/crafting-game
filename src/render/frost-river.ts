/**
 * Frost Spine's river once it thaws: a ribbon of running water laid in the valley along the sim's river line
 * (sim/frost-terrain.ts). While frozen it is hidden and the ground shader shows the ice.
 */
import * as THREE from 'three';
import { RIVER } from '../sim/frost-terrain';
import { heightAt } from '../sim/terrain';
import { makeDetailTexture } from './textures';

/** Restoration at which the ice breaks and water starts to show. */
export const RIVER_THAW = 0.38;
const HALF = 11;
const DEPTH = 0.75;
/** Where the water comes from: a point inside the glacier's foot, past the head of the sim's river line. */
const SOURCE = [44, -353] as const;

export function createFrostRiver(seed: number) {
  // centre points every few metres, the water level taken from the bed and never rising downstream
  const pts: { x: number; z: number; dx: number; dz: number; s: number; y: number }[] = [];
  let run = 0;
  let level = 1e9;
  for (let i = 0; i < RIVER.length - 1; i++) {
    const [ax, az] = RIVER[i];
    const [bx, bz] = RIVER[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.ceil(len / 6);
    for (let k = i ? 1 : 0; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n;
      const z = az + ((bz - az) * k) / n;
      level = Math.min(level, heightAt(x, z, seed) + DEPTH);
      pts.push({ x, z, dx: (bx - ax) / len, dz: (bz - az) / len, s: run + (len * k) / n, y: level });
    }
    run += len;
  }
  // carry it level on into the glacier, so the rising ice covers its end and no square edge shows
  const head = pts[0];
  const reach = Math.hypot(SOURCE[0] - head.x, SOURCE[1] - head.z);
  for (let k = 1; k <= 4; k++) {
    const t = k / 4;
    const x = head.x + (SOURCE[0] - head.x) * t;
    const z = head.z + (SOURCE[1] - head.z) * t;
    pts.unshift({ ...head, x, z, s: -reach * t });
  }
  const pos = new Float32Array(pts.length * 2 * 3);
  const uv = new Float32Array(pts.length * 2 * 2);
  const idx: number[] = [];
  pts.forEach((p, i) => {
    // mitre at the bends: average the neighbouring directions
    const q = pts[Math.min(pts.length - 1, i + 1)];
    const o = pts[Math.max(0, i - 1)];
    let tx = q.x - o.x;
    let tz = q.z - o.z;
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    for (let side = 0; side < 2; side++) {
      const w = (side ? 1 : -1) * HALF;
      pos.set([p.x - tz * w, p.y, p.z + tx * w], (i * 2 + side) * 3);
      uv.set([p.s, w], (i * 2 + side) * 2);
    }
    if (i < pts.length - 1) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();

  const time = { value: 0 };
  const detail = makeDetailTexture();
  const mat = new THREE.MeshStandardMaterial({
    color: 0x0e3440,
    roughness: 0.07,
    metalness: 0,
    transparent: true,
    opacity: 0.86,
    side: THREE.DoubleSide,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.uniforms.tDetail = { value: detail };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRiv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRiv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime; uniform sampler2D tDetail; varying vec2 vRiv;
        float rivH(vec2 p) {
          return texture2D(tDetail, p * vec2(0.055, 0.13) - vec2(uTime * 0.07, 0.0)).r * 0.65 +
            texture2D(tDetail, p * vec2(0.17, 0.29) - vec2(uTime * 0.19, uTime * 0.012)).r * 0.35;
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float bank = smoothstep(5.5, 9.5, abs(vRiv.y));
        float churn = rivH(vRiv * 2.3);
        // white water along the banks and in riffles, broken floes drifting down
        // and boiling where it comes out from under the glacier
        float head = 1.0 - smoothstep(-12.0, 24.0, vRiv.x);
        float foam = smoothstep(0.55, 0.7, churn) * (bank * 0.9 + 0.12) + head * 0.45 * smoothstep(0.42, 0.66, churn);
        float floe = smoothstep(0.68, 0.7, texture2D(tDetail, vRiv * vec2(0.021, 0.06) - vec2(uTime * 0.026, 0.0) + 0.4).r) * (1.0 - bank);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.65, 0.74, 0.8), clamp(foam + floe, 0.0, 1.0));
        diffuseColor.a = mix(diffuseColor.a, 1.0, clamp(foam + floe, 0.0, 1.0));`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          float e = 0.35;
          float h0 = rivH(vRiv), hx = rivH(vRiv + vec2(e, 0.0)), hz = rivH(vRiv + vec2(0.0, e));
          normal = normalize(normal + mat3(viewMatrix) * vec3(-(hx - h0), 0.0, -(hz - h0)) * 1.1);
        }`,
      );
  };
  const mesh = new THREE.Mesh(g, mat);
  mesh.renderOrder = 2;
  mesh.userData.noAO = true;
  mesh.visible = false;
  return {
    mesh,
    /** Each frame: shown once thawed, the water flowing on `clock` (seconds). */
    update(terraform: number, clock: number) {
      mesh.visible = terraform > RIVER_THAW;
      time.value = clock;
    },
  };
}
