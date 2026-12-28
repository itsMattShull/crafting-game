/**
 * Machine screen for machines you make things at (left click or E): the Workbench's recipes, the Mender's
 * Bench's upgrades and a Grow Cell's crops.
 * Three columns: the backpack, the Storage lockers next to the machine (sim/nearby.ts), and what the machine can
 * make. Costs come from the pack first, then the nearby lockers; what is made goes in the pack, or a nearby locker
 * when the pack is full. Tab, E, a right click or a click on the machine again closes it and play resumes.
 */
import { slotsUsed } from '../sim/inventory';
import type { Slot } from '../sim/layout';
import { slotDrag, tagSlot } from './drag';
import { itemMeta } from './itemmeta';
import { NEAR_SECTION, nearPanel, type NearInfo } from './nearpanel';
import { LOCK_SVG, costHtml } from './recipetile';
import { iconHtml, makeTip, slotEl } from './slots';
import { closeMenu, openMenu } from './uistate';

export interface CrafterOption {
  /** passed back to `act` */
  id: string;
  /** item shown as the result */
  out: string;
  label: string;
  cost: Record<string, number>;
  /** counts towards `cost` though it is in neither the pack nor storage: the worn gear an upgrade is built out of */
  worn?: Record<string, number>;
  /** button word: Make, Plant, Harvest */
  verb: string;
  /** why it cannot be done right now apart from missing materials (e.g. the bed is already growing) */
  blocked?: string;
  /** not unlocked yet: shown on the card instead of the button word, e.g. "Unlocks at 2.00 kVi" */
  locked?: string;
}

export interface CrafterView {
  /** a status line under the title (a Grow Cell's crop), or nothing */
  status?: string;
  hint: string;
  options: CrafterOption[];
}

export interface CrafterHooks {
  pack(): Record<string, number>;
  packSlots(): number;
  /** The pack grid as the player sorted it, and moving one of its slots onto another (drag to sort). */
  packGrid(): Slot[];
  movePack(from: number, to: number): boolean;
  near(machine: number): NearInfo;
  view(machine: number): CrafterView;
  /** do option `id` at `machine`; returns an error to show, or null when it worked */
  act(machine: number, id: string): string | null;
  onOpen(): void;
  onClose(): void;
}

export function createCrafterUI(parent: HTMLElement, hooks: CrafterHooks) {
  const root = document.createElement('div');
  root.id = 'crafter-ui';
  root.hidden = true;
  root.innerHTML = `
    <div class="bp-frame three">
      <section class="bp-inv pack"><h2>Backpack<small>What you are carrying · drag to sort</small></h2><div class="bp-grid"></div><div class="bp-count"></div></section>
      ${NEAR_SECTION}
      <section class="bp-inv bench"><h2><span class="title">Workbench</span><small class="hint"></small></h2><div class="cr-status"></div><div class="cr-list"></div><div class="bp-full"></div></section>
      <div class="bp-hint">Materials come from your backpack first, then the storage next to the machine · Tab, E or right-click to close</div>
    </div>`;
  parent.appendChild(root);
  const frame = root.querySelector<HTMLElement>('.bp-frame')!;
  const tip = makeTip(frame);
  const grid = root.querySelector<HTMLElement>('.pack .bp-grid')!;
  const count = root.querySelector<HTMLElement>('.pack .bp-count')!;
  const list = root.querySelector<HTMLElement>('.cr-list')!;
  const statusEl = root.querySelector<HTMLElement>('.cr-status')!;
  const hintEl = root.querySelector<HTMLElement>('.bench .hint')!;
  const full = root.querySelector<HTMLElement>('.bench .bp-full')!;
  const near = nearPanel(root, tip);
  let bench: number | null = null;
  let flash = 0;
  const drag = slotDrag(
    root,
    (from, to) => {
      if (from.inv === 'pack' && to.inv === 'pack') hooks.movePack(from.slot, to.slot);
      render();
    },
    () => tip.hide(),
  );

  function say(text: string) {
    full.textContent = text;
    clearTimeout(flash);
    flash = window.setTimeout(() => (full.textContent = ''), 1800);
  }

  let lastSig = '';
  /** Redraw; the grids and recipe cards only when something in them changed, so a click is never lost to a rebuild. */
  function render() {
    if (bench === null) return;
    const items = hooks.pack();
    const nearInfo = hooks.near(bench);
    const view = hooks.view(bench);
    statusEl.textContent = view.status ?? '';
    statusEl.hidden = !view.status;
    const packGrid = hooks.packGrid();
    const sig = JSON.stringify([
      bench,
      items,
      hooks.packSlots(),
      nearInfo,
      view.hint,
      view.options,
      packGrid,
    ]);
    // a rebuild under a held item would drop it: wait until it is let go
    if (sig === lastSig || drag.active) return;
    lastSig = sig;
    tip.hide();
    grid.innerHTML = '';
    const slots = hooks.packSlots();
    packGrid.forEach((c, i) =>
      grid.appendChild(
        tagSlot(
          c ? slotEl(tip, c.id, c.n, 'Drag to sort', () => {}) : slotEl(tip, null, 0, ''),
          'pack',
          i,
          c?.id,
        ),
      ),
    );
    count.textContent = `${slotsUsed(items)} / ${slots} slots`;
    near.render(nearInfo, 'Stored next to this machine: it uses this when your backpack runs short');
    const stored = nearInfo.items;
    hintEl.textContent = view.hint;
    list.innerHTML = '';
    for (const r of view.options) {
      const have = (k: string) => (items[k] ?? 0) + (stored[k] ?? 0) + (r.worn?.[k] ?? 0);
      const enough = Object.entries(r.cost).every(([k, n]) => have(k) >= n);
      const blocked = r.locked ?? r.blocked;
      const ok = enough && !blocked;
      const meta = itemMeta(r.out);
      const carried = items[r.out] ?? 0;
      const stock = stored[r.out] ?? 0;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'cr-recipe' + (ok ? ' ok' : ' short') + (r.locked ? ' locked' : '');
      card.dataset.id = r.id;
      card.setAttribute('aria-label', r.label);
      const mark = (k: string, n: number) => {
        const p = (items[k] ?? 0) + (r.worn?.[k] ?? 0);
        return p >= n ? '' : p + (stored[k] ?? 0) >= n ? 'near' : 'lack';
      };
      card.innerHTML = `<span class="out">${iconHtml(r.out)}${carried ? `<b>${carried}</b>` : ''}${
        r.locked ? `<em>${LOCK_SVG}</em>` : ''
      }</span>${costHtml(r.cost, mark)}`;
      const need = Object.entries(r.cost).map(
        ([k, n]) =>
          `<li class="${mark(k, n)}">${iconHtml(k)}<span>${itemMeta(k).label}</span><b>${(items[k] ?? 0) + (r.worn?.[k] ?? 0)}${
            stored[k] ? ` + ${stored[k]}` : ''
          } / ${n}</b></li>`,
      );
      const counts = [carried ? `${carried} carried` : '', stock ? `${stock} stored` : ''].filter(Boolean);
      const state =
        r.locked ?? r.blocked ?? (enough ? `Click to ${r.verb.toLowerCase()}` : 'Missing materials');
      const content = `<h3>${r.label}</h3><p>${meta.desc ?? ''}</p><ul class="rt-need">${need.join('')}</ul>${
        counts.length ? `<p class="act">${counts.join(' · ')}</p>` : ''
      }<p class="act ${ok ? 'ok' : 'no'}">${state}</p>`;
      card.addEventListener('mouseenter', () => tip.html(card, content));
      card.addEventListener('mouseleave', () => tip.hide());
      card.addEventListener('click', () => {
        if (blocked) return say(blocked);
        if (!enough) return say('You are missing materials for that');
        const err = hooks.act(bench!, r.id);
        if (err) say(err);
        render();
      });
      list.appendChild(card);
    }
  }

  return {
    get isOpen() {
      return bench !== null;
    },
    get machine() {
      return bench;
    },
    open(machine: number, name = 'Workbench') {
      bench = machine;
      lastSig = '';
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
      drag.cancel();
      bench = null;
      root.hidden = true;
      tip.hide();
      closeMenu('crafter');
      hooks.onClose();
    },
    refresh: render,
  };
}
