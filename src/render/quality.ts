/**
 * Quality presets. Each preset scales the effects that cost the most GPU/CPU time, so a slower machine can
 * trade looks for frame rate. Pure data here; `applyQuality` in main.ts pushes it into the renderer.
 */
export type QualityName = 'low' | 'medium' | 'high';

export interface QualitySettings {
  label: string;
  /** Multiplier on devicePixelRatio, and the cap applied to it. 1 = one render pixel per CSS pixel. */
  resolutionScale: number;
  maxPixelRatio: number;
  /** Sun shadow map size in pixels; 0 turns shadows off. */
  shadowMap: 0 | 1024 | 2048;
  /** GTAO ambient occlusion: 0 = off, otherwise sample count. */
  aoSamples: 0 | 6 | 12;
  bloom: boolean;
  smaa: boolean;
  /** Sky reflection (PMREM) cube size and the minimum gap between re-bakes while the sky changes. */
  reflectionSize: 64 | 128 | 256;
  reflectionIntervalMs: number;
  /** 0..1 multiplier on grass, flowers, trees and rocks. */
  vegDensity: number;
  /** Chunks of terrain kept loaded in each direction, and how far out props are drawn. */
  terrainRadius: number;
  vegRadius: number;
  /** Real point lights near the camera (each one adds work to every lit pixel). */
  lamps: number;
  /** Machines: draw distance and animation distance in metres, and mist particle density (0 = off). */
  machineDraw: number;
  machineAnim: number;
  mist: number;
}

export const QUALITY: Record<QualityName, QualitySettings> = {
  low: {
    label: 'Low',
    resolutionScale: 0.75,
    maxPixelRatio: 1,
    shadowMap: 0,
    aoSamples: 0,
    bloom: false,
    smaa: false,
    reflectionSize: 64,
    reflectionIntervalMs: 3000,
    vegDensity: 0.3,
    terrainRadius: 2,
    vegRadius: 1,
    lamps: 1,
    machineDraw: 70,
    machineAnim: 25,
    mist: 0,
  },
  medium: {
    label: 'Medium',
    resolutionScale: 1,
    maxPixelRatio: 1.25,
    shadowMap: 1024,
    aoSamples: 6,
    bloom: true,
    smaa: true,
    reflectionSize: 128,
    reflectionIntervalMs: 1000,
    vegDensity: 0.65,
    terrainRadius: 3,
    vegRadius: 2,
    lamps: 2,
    machineDraw: 110,
    machineAnim: 45,
    mist: 0.6,
  },
  high: {
    label: 'High',
    resolutionScale: 1,
    maxPixelRatio: 2,
    shadowMap: 2048,
    aoSamples: 12,
    bloom: true,
    smaa: true,
    reflectionSize: 256,
    reflectionIntervalMs: 400,
    vegDensity: 1,
    terrainRadius: 3,
    vegRadius: 2,
    lamps: 4,
    machineDraw: 160,
    machineAnim: 70,
    mist: 1,
  },
};
export const QUALITY_ORDER: QualityName[] = ['low', 'medium', 'high'];

const KEY = 'regrowth.quality';

export function initialQuality(urlValue: string | null): QualityName {
  const pick = (v: string | null): QualityName | null =>
    v && (QUALITY_ORDER as string[]).includes(v) ? (v as QualityName) : null;
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(KEY);
  } catch {
    /* storage may be blocked */
  }
  return pick(urlValue) ?? pick(stored) ?? 'medium';
}

export function saveQuality(q: QualityName) {
  try {
    localStorage.setItem(KEY, q);
  } catch {
    /* ignore */
  }
}
