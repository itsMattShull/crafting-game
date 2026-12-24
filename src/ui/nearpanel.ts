/**
 * The "Nearby storage" column of a machine screen: everything in the Storage lockers standing next to the machine,
 * added up by item (one tile per item with its count), and a line per linked locker. With no locker linked it says
 * how to link one. See sim/nearby.ts for the one-locker-wide rule.
 */
import { tagSlot } from './drag';
import { slotEl, type Tip } from './slots';

export interface NearInfo {
  /** what the column is about, for the empty message: "this Workbench" */
  machine: string;
  items: Record<string, number>;
  lockers: { label: string; used: number; slots: number }[];
}

export const NEAR_SECTION = `<section class="bp-inv near"><h2>Nearby storage<small class="sub"></small></h2><div class="nr-grid bp-grid"></div><div class="nr-empty"></div><ul class="nr-lockers"></ul></section>`;

export function nearPanel(root: HTMLElement, tip: Tip) {
  const sec = root.querySelector<HTMLElement>('.near')!;
  const sub = sec.querySelector<HTMLElement>('.sub')!;
  const grid = sec.querySelector<HTMLElement>('.nr-grid')!;
  const empty = sec.querySelector<HTMLElement>('.nr-empty')!;
  const list = sec.querySelector<HTMLElement>('.nr-lockers')!;
  return {
    render(info: NearInfo, extra: string, onClick?: (id: string) => void) {
      const n = info.lockers.length;
      sub.textContent = n
        ? `${n} Storage locker${n > 1 ? 's' : ''} next to ${info.machine}`
        : `No Storage locker next to ${info.machine}`;
      grid.innerHTML = '';
      const ids = Object.keys(info.items).filter((k) => info.items[k] > 0);
      // with a click action the tiles can also be dragged into the machine (as inv 'near', by item)
      ids.forEach((id, i) => {
        const el = slotEl(tip, id, info.items[id], extra, onClick ? () => onClick(id) : () => {});
        grid.appendChild(onClick ? tagSlot(el, 'near', i, id) : el);
      });
      grid.hidden = ids.length === 0;
      empty.textContent = !n
        ? `Place a Storage locker within one locker's width of ${info.machine} and it can use what is inside. Both have to be indoors, or both outdoors.`
        : ids.length
          ? ''
          : 'The lockers next to it are empty.';
      list.innerHTML = info.lockers
        .map((l) => `<li><span>${l.label}</span><i>${l.used} / ${l.slots} slots</i></li>`)
        .join('');
    },
  };
}
