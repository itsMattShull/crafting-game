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
  /** it also draws on machines and grass that make materials (the Assembler): they are listed with the lockers */
  producers?: boolean;
  /** how far it reaches in metres, when further than one locker's width */
  reach?: number;
  items: Record<string, number>;
  /** `unit` says what used/slots count, when it is not slots */
  lockers: { type: string; label: string; used: number; slots: number; unit?: string }[];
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
      const beside = info.producers || info.reach ? 'near' : 'next to';
      const none = info.producers ? 'Nothing to draw from' : 'No Storage locker';
      sub.textContent = n
        ? info.producers
          ? `Drawn from ${n} machine${n > 1 ? 's' : ''} ${beside} ${info.machine}`
          : `${n} Storage locker${n > 1 ? 's' : ''} ${beside} ${info.machine}`
        : `${none} ${beside} ${info.machine}`;
      grid.innerHTML = '';
      const ids = Object.keys(info.items).filter((k) => info.items[k] > 0);
      // with a click action the tiles can also be dragged into the machine (as inv 'near', by item)
      ids.forEach((id, i) => {
        const el = slotEl(tip, id, info.items[id], extra, onClick ? () => onClick(id) : () => {});
        grid.appendChild(onClick ? tagSlot(el, 'near', i, id) : el);
      });
      grid.hidden = ids.length === 0;
      empty.textContent = !n
        ? info.producers
          ? `Place a Storage locker, Extractor, Water Condenser, Algae Tower, Compost Bin or another Assembler within 3 m of ${info.machine}, or a Grass Spreader whose grass comes that close, and it takes what it needs. Only lockers have to be on the same side of any wall.`
          : `Place a Storage locker within ${info.reach ? `${info.reach} m` : "one locker's width"} of ${info.machine} and it can use what is inside. Both have to be indoors, or both outdoors.`
        : ids.length
          ? ''
          : `The ${info.producers ? 'machines' : 'lockers'} ${beside} it are empty.`;
      list.innerHTML = '';
      for (const l of info.lockers) {
        const li = document.createElement('li');
        li.title = `${l.label}: ${l.used} of ${l.slots} ${l.unit ?? 'slots used'}`;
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
