/**
 * The "Nearby storage" column of a machine screen: everything in the Storage lockers standing next to the machine,
 * added up by item (one tile per item with its count), and a line per linked locker. With no locker linked it says
 * how to link one. See sim/nearby.ts for how far each machine reaches.
 */
import { recipeIcon } from '../render/icons';
import { tagSlot } from './drag';
import { slotEl, type Tip } from './slots';

export interface NearInfo {
  /** what the column is about, for the empty message: "this Workbench" */
  machine: string;
  /** it also draws on Extractors next to it (the Assembler): they are listed with the lockers */
  extractors?: boolean;
  items: Record<string, number>;
  lockers: { type: string; label: string; used: number; slots: number }[];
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
      // the Assembler reaches further than "next to"
      const beside = info.extractors ? 'near' : 'next to';
      const where = info.extractors ? 'Extractor or Storage locker' : 'Storage locker';
      sub.textContent = n
        ? info.extractors
          ? `Drawn from ${n} machine${n > 1 ? 's' : ''} ${beside} ${info.machine}`
          : `${n} Storage locker${n > 1 ? 's' : ''} next to ${info.machine}`
        : `No ${where} ${beside} ${info.machine}`;
      grid.innerHTML = '';
      const ids = Object.keys(info.items).filter((k) => info.items[k] > 0);
      // with a click action the tiles can also be dragged into the machine (as inv 'near', by item)
      ids.forEach((id, i) => {
        const el = slotEl(tip, id, info.items[id], extra, onClick ? () => onClick(id) : () => {});
        grid.appendChild(onClick ? tagSlot(el, 'near', i, id) : el);
      });
      grid.hidden = ids.length === 0;
      empty.textContent = !n
        ? info.extractors
          ? `Place a Storage locker or an Extractor within 3 m of ${info.machine} and it takes what it needs from it. Lockers have to be on the same side of any wall; an Extractor can stand right outside.`
          : `Place a Storage locker within one locker's width of ${info.machine} and it can use what is inside. Both have to be indoors, or both outdoors.`
        : ids.length
          ? ''
          : `The ${info.extractors ? 'machines' : 'lockers'} ${beside} it are empty.`;
      list.innerHTML = '';
      for (const l of info.lockers) {
        const li = document.createElement('li');
        li.title = `${l.label}: ${l.used} of ${l.slots} slots used`;
        const img = document.createElement('img');
        img.alt = l.label;
        img.draggable = false;
        recipeIcon('machine', l.type)
          .then((url) => (img.src = url))
          .catch(() => {});
        const n = document.createElement('i');
        n.textContent = `${l.used}/${l.slots}`;
        li.append(img, n);
        list.appendChild(li);
      }
    },
  };
}
