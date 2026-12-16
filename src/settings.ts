/**
 * Player settings (volume, graphics quality). Stored in localStorage, shared by every system.
 * Audio code should read `getSettings()` and subscribe with `onSettingsChange` to follow the sliders.
 * Quality lives in render/quality.ts; the pause menu drives it through `setQualityHandler`.
 */
export interface Settings {
  /** 0..1 volumes. Effective music level = master * music; effective effects level = master * sfx. */
  master: number;
  music: number;
  sfx: number;
  /**
   * Play in full screen with the keyboard locked. Browsers always take the mouse back on Esc in a window; in
   * full screen with the keyboard lock, Esc reaches the game, so closing a menu keeps the mouse captured.
   */
  fullscreen: boolean;
}

const KEY = 'regrowth.settings.v1';
const DEFAULTS: Settings = { master: 0.8, music: 0.7, sfx: 0.9, fullscreen: true };
const listeners = new Set<(s: Settings) => void>();

function load(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    const num = (v: unknown, d: number) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : d);
    return {
      master: num(raw.master, DEFAULTS.master),
      music: num(raw.music, DEFAULTS.music),
      sfx: num(raw.sfx, DEFAULTS.sfx),
      fullscreen: typeof raw.fullscreen === 'boolean' ? raw.fullscreen : DEFAULTS.fullscreen,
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
