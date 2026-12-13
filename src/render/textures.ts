import * as THREE from 'three';
import { valueNoise } from '../sim/noise';

/** Tileable-ish grayscale detail noise generated at startup (no image assets needed). */
export function makeDetailTexture(size = 256): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Wrap by blending opposite edges to hide seams.
      const f = 16 / size;
      const w = (v: number, ox: number, oy: number) => valueNoise(x * f * v + ox, y * f * v + oy, 3);
      const tx = x / size;
      const ty = y / size;
      const tile = (v: number) => {
        const a = w(v, 0, 0);
        const b = valueNoise((x - size) * f * v, y * f * v, 3);
        const c = valueNoise(x * f * v, (y - size) * f * v, 3);
        const d = valueNoise((x - size) * f * v, (y - size) * f * v, 3);
        return a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + d * tx * ty;
      };
      const v = tile(1) * 0.5 + tile(2.3) * 0.3 + tile(5.1) * 0.2;
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = Math.round(v * 255);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}
