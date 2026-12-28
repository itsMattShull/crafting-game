/**
 * Two-panel transfer screen for caches and storage: the backpack on the left, the container on the right.
 * Clicking an item moves one of it to the other side; dragging puts it in the slot it is dropped on, swapping with
 * what is there (ui/drag.ts, sim moveItem). Tab, E or a right click closes it (Esc too in full screen) and play resumes.
 */
import { slotsUsed } from '../sim/inventory';
import type { Slot } from '../sim/layout';
import { slotDrag, tagSlot, type DragRef } from './drag';
import { NEAR_SECTION, nearPanel, type NearInfo } from './nearpanel';
import { itemMeta } from './itemmeta';
import { createPicker, type PickOption } from './picker';
import { iconHtml, makeTip, slotEl } from './slots';
import { closeMenu, openMenu } from './uistate';

/** The layout key of the backpack grid (sim/world.ts PACK). */
export const PACK_INV = 'pack';

export interface ContainerHooks {
  pack(): Record<string, number>;
  packSlots(): number;
  box(key: string): Record<string, number>;
  boxSlots(key: string): number;
  /** A grid as sorted by the player: PACK_INV or a container key. */
  grid(inv: string): Slot[];
  /** Move slot `from` to slot `to` (swapping with what is there); false if refused. */
  move(from: { inv: string; slot: number }, to: { inv: string; slot: number }): boolean;
  /** container -> pack; false if refused (pack full) */
  take(key: string, id: string): boolean;
  /** pack -> container; false if refused (container full) */
  put(key: string, id: string): boolean;
  /** Everything the container holds -> pack (as far as it fits); how many items moved. */
  takeAll(key: string): number;
  onOpen(): void;
  onClose(): void;
  /** Why `id` cannot go into this container (a machine that only takes its input), or null. */
  refusePut?(key: string, id: string): string | null;
  /**
   * A status line and, for a level 3 Extractor, the resources to choose from; for the Destroyer, its button and its
   * on/off settings.
   */
  machineInfo?(key: string): MachineInfo | null;
  choose?(key: string, id: string): void;
  /** A machine button was pressed (the Destroyer's Destroy). */
  act?(key: string, id: string): void;
  /** A machine setting was switched (the Destroyer's "Destroy when full"). */
  toggle?(key: string, id: string, on: boolean): void;
  /** For a machine that uses nearby storage (the Compost Bin): what the lockers next to it hold. */
  nearby?(key: string): NearInfo | null;
  /** nearby locker -> container; false if refused */
  putNear?(key: string, id: string): boolean;
}

export interface MachineInfo {
  status: string;
  /** things the status is about, shown in pictures after it (what an Assembler is short of) */
  chips?: { label?: string; items: Record<string, number> }[];
  /** what it can be set to, picked from a menu of pictures; `pick` is the word under the current one */
  choices?: PickOption[];
  choice?: string | null;
  pick?: string;
  actions?: { id: string; label: string; disabled?: boolean; danger?: boolean }[];
  toggles?: { id: string; label: string; on: boolean }[];
  /** one choice from a long list (what drones keep in a locker): picking one calls `choose` */
  select?: { label: string; value: string; options: { id: string; label: string }[] };
}

export function createContainerUI(parent: HTMLElement, hooks: ContainerHooks) {
  const root = document.createElement('div');
  root.id = 'container-ui';
  root.hidden = true;
  root.innerHTML = `
    <div class="bp-frame">
      <section class="bp-inv pack"><h2>Backpack<small>Click to store · drag to sort</small></h2><div class="bp-grid"></div><div class="bp-count"></div><div class="bp-full"></div></section>
      <div class="bp-move">⇄</div>
      ${NEAR_SECTION}
      <section class="bp-inv box"><h2><button type="button" class="take-all" title="Move everything here into your backpack">Take all</button><span class="title">Container</span><small>Click to take · drag to sort</small></h2><div class="bp-machine"><div class="bp-status"></div><div class="bp-choices"></div><div class="bp-actions"></div></div><div class="bp-grid"></div><div class="bp-count"></div><div class="bp-full"></div></section>
      <div class="bp-hint">Click an item to move it · Drag it onto another item to swap, or onto an empty slot to put it last · Tab, E or right-click to close</div>
    </div>`;
  parent.appendChild(root);
  const frame = root.querySelector<HTMLElement>('.bp-frame')!;
  const tip = makeTip(frame);
  const side = (cls: string) => ({
    grid: root.querySelector<HTMLElement>(`.${cls} .bp-grid`)!,
    count: root.querySelector<HTMLElement>(`.${cls} .bp-count`)!,
    full: root.querySelector<HTMLElement>(`.${cls} .bp-full`)!,
  });
  const packSide = side('pack');
  const boxSide = side('box');
  const title = root.querySelector<HTMLElement>('.title')!;
  const machineEl = root.querySelector<HTMLElement>('.bp-machine')!;
  const statusEl = root.querySelector<HTMLElement>('.bp-status')!;
  const choicesEl = root.querySelector<HTMLElement>('.bp-choices')!;
  const actionsEl = root.querySelector<HTMLElement>('.bp-actions')!;
  const nearSec = root.querySelector<HTMLElement>('.near')!;
  const takeAllBtn = root.querySelector<HTMLButtonElement>('.take-all')!;
  takeAllBtn.addEventListener('click', () => {
    const k = key;
    if (!k) return;
    const before = slotsUsed(hooks.box(k));
    const moved = hooks.takeAll(k);
    const left = key === k ? slotsUsed(hooks.box(k)) : 0;
    if (moved === 0 && before > 0) say(packSide, 'Your backpack is full');
    else if (left > 0) say(packSide, `Your backpack is full · ${left} left here`);
    render();
  });
  const near = nearPanel(root, tip);
  let key: string | null = null;
  let flash = 0;

  function fill(
    s: ReturnType<typeof side>,
    inv: string,
    grid: Slot[],
    items: Record<string, number>,
    slots: number,
    extra: string,
    move: (id: string, slot: number) => void,
  ) {
    s.grid.innerHTML = '';
    grid.forEach((c, i) =>
      s.grid.appendChild(
        tagSlot(
          c ? slotEl(tip, c.id, c.n, extra, () => move(c.id, i)) : slotEl(tip, null, 0, ''),
          inv,
          i,
          c?.id,
        ),
      ),
    );
    s.count.textContent = `${slotsUsed(items)} / ${slots} slots`;
  }
  /** Click to move: into the first empty slot on the other side, keeping the sorting; else the plain transfer. */
  function clickMove(from: string, slot: number, to: string, fallback: () => void) {
    const j = hooks.grid(to).findIndex((c) => c === null);
    if (j < 0 || !hooks.move({ inv: from, slot }, { inv: to, slot: j })) fallback();
  }

  /** An item was dragged from one slot and let go over another. */
  function dropped(from: DragRef, to: DragRef) {
    const k = key;
    if (!k || to.inv === 'near') return;
    if (from.inv === 'near') {
      // from the lockers next to the machine into a slot of it: put one in, then into the slot it was dropped on
      if (to.inv !== k || !from.item) return;
      const no = hooks.refusePut?.(k, from.item);
      if (no) return say(boxSide, no);
      const j = hooks.grid(k).findIndex((c) => c === null);
      if (!hooks.putNear?.(k, from.item)) return say(boxSide, 'This container is full');
      if (j >= 0 && j !== to.slot && !to.item) hooks.move({ inv: k, slot: j }, { inv: k, slot: to.slot });
      return render();
    }
    if (!hooks.move(from, to) && from.inv !== to.inv) {
      if (to.inv === k)
        say(boxSide, (from.item && hooks.refusePut?.(k, from.item)) || 'This container is full');
      else if (to.item !== from.item) say(packSide, 'Your backpack is full');
    }
    render();
  }
  const drag = slotDrag(root, dropped, () => tip.hide());

  function say(s: ReturnType<typeof side>, text: string) {
    s.full.textContent = text;
    clearTimeout(flash);
    flash = window.setTimeout(() => {
      packSide.full.textContent = '';
      boxSide.full.textContent = '';
    }, 1800);
  }

  const menuOpen = (el: HTMLElement) => !!el.querySelector<HTMLElement>('.pk-menu:not([hidden])');

  let lastSig = '';
  /** Redraw; the slot grids only when their contents changed, so a click is never lost to a rebuild. */
  function render() {
    if (!key) return;
    const k = key;
    const pack = hooks.pack();
    const box = hooks.box(k);
    const nearInfo = hooks.nearby?.(k) ?? null;
    const packGrid = hooks.grid(PACK_INV);
    const boxGrid = hooks.grid(k);
    const sig = JSON.stringify([
      k,
      pack,
      hooks.packSlots(),
      box,
      hooks.boxSlots(k),
      nearInfo,
      packGrid,
      boxGrid,
    ]);
    // a rebuild under a held item would drop it: wait until it is let go
    if (sig !== lastSig && !drag.active) {
      lastSig = sig;
      fill(
        packSide,
        PACK_INV,
        packGrid,
        pack,
        hooks.packSlots(),
        'Click to store it · drag to sort',
        (id, slot) => {
          const no = hooks.refusePut?.(k, id);
          if (no) say(boxSide, no);
          else
            clickMove(PACK_INV, slot, k, () => {
              if (!hooks.put(k, id)) say(boxSide, 'This container is full');
            });
          render();
        },
      );
      frame.classList.toggle('three', !!nearInfo);
      nearSec.hidden = !nearInfo;
      if (nearInfo)
        near.render(nearInfo, 'Stored next to this machine · click or drag to put one in', (id) => {
          const no = hooks.refusePut?.(k, id);
          if (no) say(boxSide, no);
          else if (!hooks.putNear?.(k, id)) say(boxSide, 'This container is full');
          render();
        });
      fill(boxSide, k, boxGrid, box, hooks.boxSlots(k), 'Click to take it · drag to sort', (id, slot) => {
        clickMove(k, slot, PACK_INV, () => {
          if (!hooks.take(k, id))
            say(
              packSide,
              nearInfo?.lockers.length
                ? 'Your backpack and the storage next to it are full'
                : 'Your backpack is full',
            );
        });
        render();
      });
    }
    takeAllBtn.disabled = slotsUsed(box) === 0;
    // a Drone Dock has a screen but no slots of its own
    boxSide.grid.closest('section')!.classList.toggle('noslots', hooks.boxSlots(k) === 0);
    const info = hooks.machineInfo?.(k) ?? null;
    machineEl.hidden = !info;
    if (info) {
      statusEl.textContent = info.status;
      for (const c of info.chips ?? []) {
        const span = document.createElement('span');
        span.className = 'bp-chips';
        span.innerHTML = `${c.label ?? ''}${Object.entries(c.items)
          .map(([id, n]) => `<span title="${itemMeta(id).label}">${iconHtml(id)}<i>${n}</i></span>`)
          .join('')}`;
        statusEl.appendChild(span);
      }
      const sig = JSON.stringify([k, info.choices ?? [], info.choice ?? null]);
      if (choicesEl.dataset.sig !== sig) {
        choicesEl.dataset.sig = sig;
        const open = menuOpen(choicesEl);
        choicesEl.innerHTML = '';
        if (info.choices)
          choicesEl.appendChild(
            createPicker({
              caption: info.pick ?? '',
              value: info.choice ?? null,
              options: info.choices,
              open,
              onPick: (id) => {
                hooks.choose?.(k, id);
                render();
              },
            }),
          );
      }
      const asig = JSON.stringify([k, info.actions ?? [], info.toggles ?? [], info.select ?? null]);
      if (actionsEl.dataset.sig !== asig) {
        actionsEl.dataset.sig = asig;
        const open = menuOpen(actionsEl);
        actionsEl.innerHTML = '';
        if (info.select)
          actionsEl.appendChild(
            createPicker({
              caption: info.select.label,
              value: info.select.value,
              options: info.select.options,
              open,
              onPick: (id) => {
                hooks.choose?.(k, id);
                render();
              },
            }),
          );
        for (const a of info.actions ?? []) {
          const b = document.createElement('button');
          b.textContent = a.label;
          b.className = `act${a.danger ? ' danger' : ''}`;
          b.dataset.id = a.id;
          b.disabled = !!a.disabled;
          b.addEventListener('click', () => {
            hooks.act?.(k, a.id);
            render();
          });
          actionsEl.appendChild(b);
        }
        for (const t of info.toggles ?? []) {
          const l = document.createElement('label');
          l.className = 'toggle';
          const box = document.createElement('input');
          box.type = 'checkbox';
          box.checked = t.on;
          box.dataset.id = t.id;
          box.addEventListener('change', () => {
            hooks.toggle?.(k, t.id, box.checked);
            render();
          });
          const knob = document.createElement('span');
          knob.className = 'switch';
          l.append(box, knob, document.createTextNode(t.label));
          actionsEl.appendChild(l);
        }
      }
    }
  }

  const api = {
    get isOpen() {
      return key !== null;
    },
    get key() {
      return key;
    },
    open(k: string, name: string) {
      key = k;
      lastSig = '';
      choicesEl.innerHTML = actionsEl.innerHTML = '';
      choicesEl.dataset.sig = actionsEl.dataset.sig = '';
      title.textContent = name;
      root.hidden = false;
      tip.hide();
      packSide.full.textContent = boxSide.full.textContent = '';
      render();
      openMenu('container');
      hooks.onOpen();
    },
    close() {
      if (key === null) return;
      drag.cancel();
      key = null;
      root.hidden = true;
      tip.hide();
      closeMenu('container');
      hooks.onClose();
    },
    refresh: render,
  };
  return api;
}
