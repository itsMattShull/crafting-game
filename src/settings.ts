/**
 * Player settings (volume, frame rate cap, full screen). Stored in localStorage, shared by every system.
 * Audio code should read `getSettings()` and subscribe with `onSettingsChange` to follow the sliders.
 * Quality lives in render/quality.ts; the pause menu drives it through `setQualityHandler`.
 */
import type { FpsCap } from './render/framecap';

export interface Settings {
  /** 0..1 volumes. Effective music level = master * music; effective effects level = master * sfx. */
  master: number;
  music: number;
  sfx: number;
  /**
   * Play in full screen with the keyboard locked. Browsers always take the mouse back on Esc in a window; in
   * full screen with the keyboard lock, Esc reaches the game, so closing a menu keeps the mouse captured.
   * Off by default (Matt, 2026-12-24: starting to play must not go full screen); an opt-in in Settings.
   */
  fullscreen: boolean;
  /** Most frames drawn a second; 0 = uncapped. */
  fpsCap: FpsCap;
}

const KEY = 'regrowth.settings.v2';
/** v1 stored full screen on for everyone (the old default); v2 keeps its volumes but starts full screen off. */
const OLD_KEY = 'regrowth.settings.v1';
const DEFAULTS: Settings = { master: 0.8, music: 0.7, sfx: 0.9, fullscreen: false, fpsCap: 0 };
const listeners = new Set<(s: Settings) => void>();

function load(): Settings {
  try {
    const saved = localStorage.getItem(KEY);
    const raw = JSON.parse(saved ?? localStorage.getItem(OLD_KEY) ?? '{}') as Partial<Settings>;
    if (saved === null) delete raw.fullscreen;
    const num = (v: unknown, d: number) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : d);
    return {
      master: num(raw.master, DEFAULTS.master),
      music: num(raw.music, DEFAULTS.music),
      sfx: num(raw.sfx, DEFAULTS.sfx),
      fullscreen: typeof raw.fullscreen === 'boolean' ? raw.fullscreen : DEFAULTS.fullscreen,
      fpsCap: raw.fpsCap === 30 || raw.fpsCap === 60 ? raw.fpsCap : DEFAULTS.fpsCap,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

let current = load();

export const getSettings = (): Settings => current;

export function setSettings(patch: Partial<Settings>): void {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* storage may be blocked */
  }
  listeners.forEach((fn) => fn(current));
}

export function onSettingsChange(fn: (s: Settings) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
