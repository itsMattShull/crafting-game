/**
 * A picture that stands for what a machine is set to (what an Extractor digs, what an Assembler makes, what drones
 * keep in a locker). Clicking it opens a small menu of pictures; picking one closes the menu and shows that picture.
 * Names appear only for the one under the pointer.
 */
import { ANY_STOCK } from '../sim/drones';
import { costHtml } from './recipetile';
import { iconHtml } from './slots';

export interface PickOption {
  /** an item id, or "none" / ANY_STOCK */
  id: string;
  label: string;
  /** what one takes, shown under its picture (the Assembler) */
  cost?: Record<string, number>;
}

const NONE =
  '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="10" fill="none" stroke="#9aa5a0" stroke-width="2.6"/><path d="M9 23 23 9" stroke="#9aa5a0" stroke-width="2.6"/></svg>';
const ANY =
  '<svg viewBox="0 0 32 32" fill="none" stroke="#cfe9d6" stroke-width="2.4" stroke-linejoin="round"><path d="M16 4 28 10 16 16 4 10z"/><path d="M4 16l12 6 12-6M4 22l12 6 12-6"/></svg>';
const EMPTY =
  '<svg viewBox="0 0 32 32"><path d="M16 8v16M8 16h16" stroke="#cfe9d6" stroke-width="3" stroke-linecap="round"/></svg>';
const art = (id: string) => (id === 'none' ? NONE : id === ANY_STOCK ? ANY : iconHtml(id));

export interface PickerOptions {
  caption: string;
  value: string | null;
  options: PickOption[];
  /** start with the menu open (it was open when the screen redrew) */
  open?: boolean;
  onPick(id: string): void;
}

export function createPicker(o: PickerOptions): HTMLElement {
  const root = document.createElement('div');
  root.className = 'pk';
  const current = o.options.find((x) => x.id === o.value);
  const tile = document.createElement('button');
  tile.type = 'button';
  tile.className = 'pk-tile';
  tile.dataset.value = o.value ?? '';
  tile.title = current ? `${o.caption}: ${current.label}. Click to change` : 'Click to choose';
  tile.innerHTML = `${o.value ? art(o.value) : EMPTY}<span class="pk-caret">▾</span>`;
  const caption = document.createElement('span');
  caption.className = 'pk-cap';
  caption.textContent = o.caption;
  const menu = document.createElement('div');
  menu.className = 'pk-menu';
  menu.hidden = true;
  const grid = document.createElement('div');
  grid.className = 'pk-grid';
  const name = document.createElement('div');
  name.className = 'pk-name';
  const rest = current?.label ?? '';
  name.textContent = rest;
  menu.append(grid, name);

  const outside = (e: Event) => {
    if (!root.isConnected || !root.contains(e.target as Node)) show(false);
  };
  function show(on: boolean) {
    menu.hidden = !on;
    tile.setAttribute('aria-expanded', String(on));
    if (on) document.addEventListener('pointerdown', outside, true);
    else document.removeEventListener('pointerdown', outside, true);
  }
  tile.addEventListener('click', () => show(!!menu.hidden));

  for (const opt of o.options) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `pk-opt${opt.id === o.value ? ' on' : ''}${opt.cost ? ' recipe' : ''}`;
    b.dataset.id = opt.id;
    b.setAttribute('aria-label', opt.label);
    b.innerHTML = `<span class="pic">${art(opt.id)}</span>${opt.cost ? costHtml(opt.cost) : ''}`;
    b.addEventListener('mouseenter', () => (name.textContent = opt.label));
    b.addEventListener('mouseleave', () => (name.textContent = rest));
    b.addEventListener('click', () => {
      show(false);
      o.onPick(opt.id);
    });
    grid.appendChild(b);
  }
  root.append(tile, caption, menu);
  if (o.open) show(true);
  return root;
}
