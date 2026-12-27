/**
 * The Drowned City's tide clock as the player sees it: nothing while the water is low, then a small chip counting
 * down while it rises and while it stands high. main.ts plays the flood horn on the change to rising.
 */
import { tidePhase, type TidePhase } from '../sim/drowned-water';
import { showFaintly } from './prepaint';

export interface TideChip {
  prepaint(): () => void;
  /** Call every frame. Returns the new phase on the frame it changes (never for the first call). */
  update(clock: number, stopped: boolean): TidePhase | null;
}

const mmss = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function createTideChip(parent: HTMLElement): TideChip {
  const el = document.createElement('div');
  el.id = 'tide-chip';
  el.hidden = true;
  parent.appendChild(el);
  let last: TidePhase | null = null;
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
      el.textContent = 'Tide rising · high water in 1:59';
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
      set(
        t.phase === 'rising'
          ? `Tide rising · high water in ${mmss(left)}`
          : t.phase === 'high'
            ? `High water · falls in ${mmss(left)}`
            : t.phase === 'falling'
              ? 'Tide falling'
              : '',
      );
      const changed = last !== null && last !== t.phase ? t.phase : null;
      last = t.phase;
      return changed;
    },
  };
}
