/**
 * Workbench screen (left click a Workbench): the backpack on the left, what the bench can make on the right.
 * Clicking a recipe makes one; Esc, Tab, E or a click on the bench again closes it and play resumes.
 */
import { MAX_STACK, WORKBENCH_RECIPES } from '../sim/items';
import { slotsUsed } from '../sim/inventory';
import { itemMeta } from './itemmeta';
import { iconHtml, makeTip, slotEl } from './slots';
import { closeMenu, openMenu } from './uistate';

export interface CrafterHooks {
  pack(): Record<string, number>;
  packSlots(): number;
  /** make one `id` at bench `machine`; false if refused (missing materials or a full pack) */
  craft(machine: number, id: string): boolean;
  /** room left in the pack for one more item */
  room(id: string): number;
  onOpen(): void;
  onClose(): void;
}

export function createCrafterUI(parent: HTMLElement, hooks: CrafterHooks) {
  const root = document.createElement('div');
  root.id = 'crafter-ui';
  root.hidden = true;
  root.innerHTML = `
    <div class="bp-frame">
      <section class="bp-inv pack"><h2>Backpack<small>What you are carrying</small></h2><div class="bp-grid"></div><div class="bp-count"></div></section>
      <section class="bp-inv bench"><h2><span class="title">Workbench</span><small>Click a recipe to make one</small></h2><div class="cr-list"></div><div class="bp-full"></div></section>
      <div class="bp-hint">Esc, Tab or E to close</div>
    </div>`;
  parent.appendChild(root);
  const frame = root.querySelector<HTMLElement>('.bp-frame')!;
  const tip = makeTip(frame);
  const grid = root.querySelector<HTMLElement>('.pack .bp-grid')!;
  const count = root.querySelector<HTMLElement>('.pack .bp-count')!;
  const list = root.querySelector<HTMLElement>('.cr-list')!;
  const full = root.querySelector<HTMLElement>('.bench .bp-full')!;
  let bench: number | null = null;
  let flash = 0;

  function say(text: string) {
    full.textContent = text;
    clearTimeout(flash);
    flash = window.setTimeout(() => (full.textContent = ''), 1800);
  }

  function render() {
    if (bench === null) return;
    const items = hooks.pack();
    grid.innerHTML = '';
    const cells: HTMLElement[] = [];
    for (const [id, qty] of Object.entries(items))
      for (let left = qty; left > 0; left -= MAX_STACK)
        cells.push(slotEl(tip, id, Math.min(MAX_STACK, left), '', () => {}));
    const slots = hooks.packSlots();
    for (let i = 0; i < Math.max(slots, cells.length); i++)
      grid.appendChild(cells[i] ?? slotEl(tip, null, 0, ''));
    count.textContent = `${slotsUsed(items)} / ${slots} slots`;
    list.innerHTML = '';
    for (const r of WORKBENCH_RECIPES) {
      const ok = Object.entries(r.cost).every(([k, n]) => (items[k] ?? 0) >= n);
      const meta = itemMeta(r.id);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'cr-recipe' + (ok ? ' ok' : ' short');
      card.innerHTML = `<div class="out">${iconHtml(r.id)}</div><div class="body"><div class="nm">${meta.label}<small>${
        items[r.id] ? ` · ${items[r.id]} carried` : ''
      }</small></div><div class="cost">${Object.entries(r.cost)
        .map(
          ([k, n]) =>
            `<span class="${(items[k] ?? 0) >= n ? '' : 'lack'}" title="${itemMeta(k).label}">${iconHtml(k)}<i>${n}</i></span>`,
        )
        .join('')}</div></div><div class="st">${ok ? 'Make' : 'Missing'}</div>`;
      card.title = meta.desc ?? '';
      card.addEventListener('click', () => {
        if (!ok) return say('You are missing materials for that');
        if (!hooks.craft(bench!, r.id))
          say(hooks.room(r.id) < 1 ? 'Your backpack is full' : 'Could not make that');
        render();
      });
      list.appendChild(card);
    }
  }

  return {
    get isOpen() {
      return bench !== null;
    },
    open(machine: number, name = 'Workbench') {
      bench = machine;
      root.querySelector<HTMLElement>('.title')!.textContent = name;
      root.hidden = false;
      tip.hide();
      full.textContent = '';
      render();
      openMenu('crafter');
      hooks.onOpen();
    },
    close() {
      if (bench === null) return;
      bench = null;
      root.hidden = true;
      tip.hide();
      closeMenu('crafter');
      hooks.onClose();
    },
    refresh: render,
  };
}
