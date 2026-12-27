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

/** Dust Basin PBR material layers, in texture-array layer order. */
export const DUST_BASIN_LAYERS = ['dust', 'clay', 'rock', 'grass', 'soil'] as const;
/** Frost Spine's, in the order render/frost-ground.ts reads them. */
export const FROST_LAYERS = ['snow', 'ice', 'rock', 'tundra', 'gravel'] as const;

/** The Drowned City's, in the order render/drowned-ground.ts reads them. */
export const DROWNED_LAYERS = ['cobble', 'concrete', 'silt', 'moss', 'rock', 'earth'] as const;

export interface TerrainTextureSet {
  albedo: THREE.DataArrayTexture;
  normal: THREE.DataArrayTexture;
  orm: THREE.DataArrayTexture;
}

async function decode(url: string, size: number): Promise<Uint8ClampedArray> {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none' });
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2d context unavailable');
  ctx.drawImage(bmp, 0, 0, size, size);
  return ctx.getImageData(0, 0, size, size).data;
}

/**
 * Loads a zone's tileable PBR sets from public/terrain/<zone> (generated offline by the art scripts)
 * into three texture arrays: albedo (sRGB),
 * tangent normal (OpenGL), and ORM (R = AO, G = roughness, B = height).
 * The arrays exist immediately (neutral grey) and fill in when the images arrive.
 */
export function loadTerrainTextures(
  zone: 'dust-basin' | 'frost-spine' | 'drowned-city',
  names: readonly string[],
  size = 512,
): TerrainTextureSet {
  const base = `${import.meta.env.BASE_URL}terrain/${zone}/`;
  const layers = names.length;
  const make = (fill: [number, number, number], srgb: boolean) => {
    const data = new Uint8Array(size * size * 4 * layers);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = fill[0];
      data[i + 1] = fill[1];
      data[i + 2] = fill[2];
      data[i + 3] = 255;
    }
    const t = new THREE.DataArrayTexture(data, size, size, layers);
    t.format = THREE.RGBAFormat;
    t.type = THREE.UnsignedByteType;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  const set: TerrainTextureSet = {
    albedo: make([120, 100, 80], true),
    normal: make([128, 128, 255], false),
    orm: make([255, 235, 128], false),
  };
  const kinds: [keyof TerrainTextureSet, string][] = [
    ['albedo', 'albedo'],
    ['normal', 'normal'],
    ['orm', 'orm'],
  ];
  for (const [key, suffix] of kinds) {
    void Promise.all(names.map((n) => decode(`${base}${n}_${suffix}.png`, size)))
      .then((imgs) => {
        const tex = set[key];
        const buf = tex.image.data as Uint8Array;
        imgs.forEach((d, i) => buf.set(d, i * size * size * 4));
        tex.needsUpdate = true;
      })
      .catch((e) => console.warn(`terrain texture ${suffix} failed`, e));
  }
  return set;
}
