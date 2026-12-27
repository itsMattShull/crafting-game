/**
 * The Drowned City's tide clock as the player sees it: nothing while the water is low, then a small chip counting
 * down from 2 minutes before it rises, while it rises and while it stands high. main.ts sounds the flood horn on
 * the warning.
 */
import { tidePhase, type TidePhase } from '../sim/drowned-water';
import { showFaintly } from './prepaint';

/** Seconds of warning before the water starts to rise. */
export const TIDE_WARNING = 120;

export interface TideChip {
  prepaint(): () => void;
  /** Call every frame. Returns what has just begun, on the frame it does (never for the first call). */
  update(clock: number, stopped: boolean): TidePhase | 'warning' | null;
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function createTideChip(parent: HTMLElement): TideChip {
  const el = document.createElement('div');
  el.id = 'tide-chip';
  el.hidden = true;
  parent.appendChild(el);
  let last: TidePhase | 'warning' | null = null;
  let text = '';
  const set = (t: string) => {
    if (t === text) return;
    text = t;
    el.hidden = !t;
    el.textContent = t;
  };
  return {
    prepaint() {
      if (!el.hidden) return () => {};
      el.textContent = 'High water · falls in 7:59';
      el.hidden = false;
      const away = showFaintly(el);
      return () => {
        away();
        el.hidden = !text;
        el.textContent = text;
      };
    },
    update(clock, stopped) {
      if (stopped) {
        set('');
        return null;
      }
      const t = tidePhase(clock);
      const left = Math.ceil(t.left);
      const now = t.phase === 'low' && t.left <= TIDE_WARNING ? 'warning' : t.phase;
      set(
        now === 'warning'
          ? `Tide rises in ${mmss(left)}`
          : t.phase === 'rising'
            ? `Tide rising · high water in ${mmss(left)}`
            : t.phase === 'high'
              ? `High water · falls in ${mmss(left)}`
              : t.phase === 'falling'
                ? 'Tide falling'
                : '',
      );
      const changed = last !== null && last !== now ? now : null;
      last = now;
      return changed;
    },
  };
}
