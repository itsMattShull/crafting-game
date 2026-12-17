/**
 * Low-vitals warnings: when water, air or health drops to 20% and again at 10%, a beep plays and a small message
 * fades in and out in the middle of the screen for about 4 seconds. Each warning fires once on the way down and
 * re-arms after the meter has climbed back above it.
 */
import type { Vitals } from '../sim/survival';

type Key = 'water' | 'air' | 'health';
const WATCH: { key: Key; label: string; color: string }[] = [
  { key: 'health', label: 'Health', color: '#ff8a7a' },
  { key: 'water', label: 'Water', color: '#6fc8f5' },
  { key: 'air', label: 'Air', color: '#a9e4ff' },
];
export const ALERT_LEVELS = [20, 10] as const;
/** Climb this far back above a level before it can warn again. */
const REARM = 3;

export interface VitalAlerts {
  update(v: Vitals): void;
  /** Forget what has fired (after a respawn, everything is full again). */
  reset(): void;
}

export function createVitalAlerts(play: (id: 'alert-low' | 'alert-critical') => void): VitalAlerts {
  const el = document.createElement('div');
  el.id = 'vital-alert';
  document.body.appendChild(el);
  // 0 = fine, 1 = below 20, 2 = below 10
  const stage: Record<Key, number> = { water: 0, air: 0, health: 0 };
  let hideT = 0;
  let firstFrame = true;

  const show = (label: string, color: string, level: number) => {
    el.innerHTML = `<span class="dot" style="background:${color}"></span><b style="color:${color}">${label} ${level === 10 ? 'critical' : 'low'}</b><span class="pct">${level}%</span>`;
    el.classList.remove('on');
    void el.offsetWidth; // restart the fade-in
    el.classList.add('on');
    clearTimeout(hideT);
    // 0.5 s in, 3 s held, 0.5 s out
    hideT = window.setTimeout(() => el.classList.remove('on'), 3500);
  };

  return {
    update(v) {
      for (const w of WATCH) {
        const val = v[w.key];
        let s = stage[w.key];
        // re-arm once the meter climbs back up
        if (s === 2 && val > ALERT_LEVELS[1] + REARM) s = 1;
        if (s >= 1 && val > ALERT_LEVELS[0] + REARM) s = 0;
        const now = val <= ALERT_LEVELS[1] ? 2 : val <= ALERT_LEVELS[0] ? 1 : 0;
        if (now > s) {
          s = now;
          // a game loaded already low just sets the state; no beep on the very first frame
          if (!firstFrame) {
            show(w.label, w.color, ALERT_LEVELS[now - 1]);
            play(now === 2 ? 'alert-critical' : 'alert-low');
          }
        }
        stage[w.key] = s;
      }
      firstFrame = false;
    },
    reset() {
      stage.water = stage.air = stage.health = 0;
    },
  };
}
