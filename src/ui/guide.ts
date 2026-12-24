/**
 * Top-left HUD: the Vitality Index (total and rate) and, under it, the opening to-do list (the next three
 * steps). Finished steps tick, fade and drop off, and the next one moves up; when the list is empty it goes away.
 */
import { formatVi } from '../sim/vitality';
import { formatKw, powerState } from '../sim/energy';
import { OBJECTIVES, openObjectives, type Objective } from '../sim/objectives';
import { worldVi, type WorldState } from '../sim/world';

/** How many to-do steps are listed at once. */
export const MAX_TODO = 3;
const OBJ_BY_ID = new Map(OBJECTIVES.map((o) => [o.id, o]));
const LEAF =
  '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M5 19 13 11" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const ARROW =
  '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 1.5 13.5 13 8 10.2 2.5 13z" fill="currentColor"/></svg>';

export interface GuideView {
  /** px, pz: player position; yaw: camera yaw in radians (three.js: 0 looks down -z). */
  update(w: WorldState, viRate: number, px: number, pz: number, yaw: number): void;
  /** Called with each step as it is completed (for a sound). */
  onDone: (o: Objective) => void;
}

export function createGuide(parent: HTMLElement): GuideView {
  const root = document.createElement('div');
  root.id = 'guide';
  root.innerHTML = `
    <div class="vi">
      <div class="vi-head">${LEAF}<span>Vitality Index</span></div>
      <div class="vi-val">0.00 Vi</div>
      <div class="vi-rate">+0.00 Vi/s</div>
      <div class="vi-energy"></div>
    </div>
    <div class="todo">
      <div class="todo-head">To do</div>
      <ul></ul>
    </div>`;
  parent.appendChild(root);
  const valEl = root.querySelector<HTMLElement>('.vi-val')!;
  const rateEl = root.querySelector<HTMLElement>('.vi-rate')!;
  const energyEl = root.querySelector<HTMLElement>('.vi-energy')!;
  let lastEnergy = '';
  const todo = root.querySelector<HTMLElement>('.todo')!;
  const list = root.querySelector<HTMLElement>('ul')!;
  const rows = new Map<string, { li: HTMLElement; extra: HTMLElement; arrow: HTMLElement | null }>();
  let shown: string[] | null = null;
  let lastVal = '';
  let lastRate = '';
  const view: GuideView = {
    onDone: () => {},
    update(w, viRate, px, pz, yaw) {
      const v = formatVi(worldVi(w));
      if (v !== lastVal) valEl.textContent = lastVal = v;
      const r = `+${formatVi(viRate)}/s`;
      if (r !== lastRate) {
        rateEl.textContent = lastRate = r;
        rateEl.classList.toggle('idle', viRate <= 0);
      }
      // the zone's energy: what the machines draw against what the generators give
      const p = powerState(w.machines);
      const e =
        p.budget || p.use
          ? `Energy ${formatKw(p.use)} / ${formatKw(p.budget)}${p.ok ? '' : ' · machines off'}`
          : '';
      if (e !== lastEnergy) {
        energyEl.textContent = lastEnergy = e;
        energyEl.classList.toggle('over', !p.ok);
      }

      // only the first few open steps are listed; the rest move up as these are done
      const all = openObjectives(w);
      const allIds = all.map((o) => o.id);
      const open = all.slice(0, MAX_TODO);
      const ids = open.map((o) => o.id);
      if (shown === null) {
        // first frame (or a loaded save): build the rows without celebrating anything
        shown = ids;
        for (const o of open) addRow(o);
      } else if (ids.join() !== shown.join()) {
        for (const id of shown)
          if (!ids.includes(id)) {
            const row = rows.get(id);
            rows.delete(id);
            if (allIds.includes(id)) {
              // still to do, just pushed down the list by an earlier step that opened up
              row?.li.remove();
              continue;
            }
            if (row) {
              row.li.classList.add('done');
              setTimeout(() => row.li.classList.add('gone'), 900);
              setTimeout(() => row.li.remove(), 1700);
            }
            const o = OBJ_BY_ID.get(id);
            if (o) view.onDone(o);
          }
        for (const o of open) if (!rows.has(o.id)) addRow(o);
        // keep the rows in to-do order (a step that opens later can belong above the others)
        for (const o of open) list.appendChild(rows.get(o.id)!.li);
        shown = ids;
      }
      todo.classList.toggle('empty', open.length === 0);

      // live bits: progress counts, distance and direction to places
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      for (const o of open) {
        const row = rows.get(o.id)!;
        let extra = o.progress ? o.progress(w) : '';
        const at = o.target ? o.target(w) : o.goal && o.goal.landmark !== 'vault' ? o.goal : null;
        if (at) {
          const dx = at.x - px;
          const dz = at.z - pz;
          const d = Math.hypot(dx, dz);
          extra = `${d >= 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d / 5) * 5 + ' m'}`;
          if (row.arrow) {
            // right of the view is (-fz, fx) in x/z
            const rel = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
            row.arrow.style.transform = `rotate(${rel.toFixed(3)}rad)`;
          }
        }
        if (row.extra.textContent !== extra) row.extra.textContent = extra;
      }

      function addRow(o: Objective) {
        const li = document.createElement('li');
        const nav = !!o.target || (!!o.goal && o.goal.landmark !== 'vault');
        li.innerHTML = `<span class="box"></span><span class="t"></span>${nav ? `<span class="arrow">${ARROW}</span>` : ''}<span class="x"></span>`;
        li.querySelector('.t')!.textContent = o.text;
        list.appendChild(li);
        rows.set(o.id, {
          li,
          extra: li.querySelector<HTMLElement>('.x')!,
          arrow: li.querySelector<HTMLElement>('.arrow'),
        });
      }
    },
  };
  return view;
}
