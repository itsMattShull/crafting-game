/** Bottom-left survival meters in the hex-icon-plus-bar style. Hidden (via CSS) while any menu is open. */
import type { Vitals } from '../sim/survival';

import { showFaintly } from './prepaint';

type Key = keyof Vitals;
const METERS: { key: Key; label: string; icon: string; cls: string; invert?: boolean }[] = [
  {
    key: 'health',
    label: 'Health',
    cls: 'health',
    icon: '<path d="M12 20.5 4.2 12.7a4.6 4.6 0 0 1 6.5-6.5l1.3 1.3 1.3-1.3a4.6 4.6 0 0 1 6.5 6.5z" fill="currentColor"/>',
  },
  {
    key: 'water',
    label: 'Water',
    cls: 'water',
    icon: '<path d="M12 3.5c3.2 4.1 5.2 6.9 5.2 9.7a5.2 5.2 0 0 1-10.4 0c0-2.8 2-5.6 5.2-9.7z" fill="currentColor"/>',
  },
  {
    key: 'air',
    label: 'Air',
    cls: 'air',
    icon: '<text x="12" y="15.5" text-anchor="middle" font-size="10.5" font-weight="700" fill="currentColor" font-family="system-ui">O<tspan font-size="6" dy="-3.5">2</tspan></text>',
  },
  {
    key: 'hazard',
    label: 'Hazard',
    cls: 'hazard',
    invert: true,
    icon: '<path d="M12 3.2 21.4 19.6H2.6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><rect x="11" y="9.5" width="2" height="5" fill="currentColor"/><rect x="11" y="16" width="2" height="2" fill="currentColor"/>',
  },
];

const HEX =
  '<polygon points="12,1.2 22.4,7 22.4,19 12,24.8 1.6,19 1.6,7" fill="#0b1316" fill-opacity=".82" stroke="currentColor" stroke-width="1.4"/>';

export interface Hud {
  /** Paint the low-meter warning glow unseen during loading (ui/prepaint.ts). */
  prepaint(): () => void;
  /**
   * `wellFed`: seconds left of Well Fed from a honey food (0 or missing: not shown). `warm`: a heat source
   * reaches the player (Frost Spine).
   */
  update(v: Vitals, wellFed?: number, warm?: boolean): void;
}

/** In the Frost Spine the hazard meter is the cold. */
const COLD_METER = {
  label: 'Cold',
  cls: 'cold',
  icon: '<g stroke="currentColor" stroke-width="1.7" stroke-linecap="round" fill="none"><path d="M12 4.5v15M5.5 8.2l13 7.6M5.5 15.8l13-7.6"/><path d="M9.8 5.2 12 7.2l2.2-2M9.8 18.8l2.2-2 2.2 2"/></g>',
};

/** In the Drowned City it is the foul water. */
const FOUL_METER = {
  label: 'Foul water',
  cls: 'foul',
  icon: '<path d="M12 3.5c3.4 4.3 6 7.6 6 10.8a6 6 0 0 1-12 0c0-3.2 2.6-6.5 6-10.8z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><circle cx="10.2" cy="14.6" r="1.4" fill="currentColor"/><circle cx="14" cy="11.8" r="1" fill="currentColor"/>',
};

/** What the zone's hazard meter shows. */
export type HazardKind = 'dust' | 'cold' | 'foul';

export function createHud(parent: HTMLElement, kind: HazardKind = 'dust'): Hud {
  const cold = kind === 'cold';
  const skin = kind === 'cold' ? COLD_METER : kind === 'foul' ? FOUL_METER : null;
  const meters = METERS.map((m) => (skin && m.key === 'hazard' ? { ...m, ...skin } : m));
  const root = document.createElement('div');
  root.id = 'vitals';
  root.innerHTML = meters
    .map(
      (m) => `<div class="vital ${m.cls}" data-k="${m.key}" title="${m.label}">
      <svg class="hex" viewBox="0 0 24 26" width="40" height="43">${HEX}<g transform="translate(0 .5)">${m.icon}</g></svg>
      <div class="bar"><div class="fill"></div><span class="num"></span></div>
    </div>`,
    )
    .join('');
  parent.appendChild(root);
  const els = new Map<Key, { row: HTMLElement; fill: HTMLElement; num: HTMLElement }>();
  for (const m of METERS) {
    const row = root.querySelector<HTMLElement>(`[data-k="${m.key}"]`)!;
    els.set(m.key, { row, fill: row.querySelector('.fill')!, num: row.querySelector('.num')! });
  }
  // Well Fed from a honey food: a small honey-coloured tag beside the health bar with the time left
  const fed = document.createElement('span');
  fed.className = 'fed';
  fed.hidden = true;
  els.get('health')!.row.appendChild(fed);
  const warmTag = document.createElement('span');
  warmTag.className = 'warm';
  warmTag.textContent = 'Warm';
  warmTag.hidden = true;
  if (cold) els.get('hazard')!.row.appendChild(warmTag);
  let lastFed = '';
  const last: Partial<Record<Key, number>> = {};
  return {
    prepaint() {
      const rows = [...els.values()].map((e) => e.row).filter((r) => !r.classList.contains('low'));
      for (const r of rows) r.classList.add('low');
      // the "Warm" and "Well Fed" tags too
      const was = { warm: warmTag.hidden, fed: fed.hidden, text: fed.textContent };
      warmTag.hidden = fed.hidden = false;
      fed.textContent ||= 'Well Fed 0:00';
      const away = showFaintly(root);
      return () => {
        away();
        warmTag.hidden = was.warm;
        fed.hidden = was.fed;
        fed.textContent = was.text;
        for (const r of rows) r.classList.remove('low');
      };
    },
    update(v, wellFed = 0, warm = false) {
      if (warmTag.hidden === warm) warmTag.hidden = !warm;
      const s = Math.ceil(wellFed);
      const txt = s > 0 ? `Well Fed ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '';
      if (txt !== lastFed) {
        lastFed = txt;
        fed.hidden = !txt;
        fed.textContent = txt;
      }
      for (const m of METERS) {
        const val = Math.round(v[m.key]);
        if (last[m.key] === val) continue;
        last[m.key] = val;
        const e = els.get(m.key)!;
        e.fill.style.width = `${val}%`;
        e.num.textContent = String(val);
        const bad = m.invert ? val >= 75 : val <= 25;
        e.row.classList.toggle('low', bad);
      }
    },
  };
}
