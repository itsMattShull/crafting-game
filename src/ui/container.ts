/**
 * Two-panel transfer screen for caches and storage: the backpack on the left, the container on the right.
 * Clicking an item moves one of it to the other side. Esc, Tab or E closes it and play resumes.
 */
import { MAX_STACK } from '../sim/items';
import { slotsUsed } from '../sim/inventory';
import { NEAR_SECTION, nearPanel, type NearInfo } from './nearpanel';
import { makeTip, slotEl } from './slots';
import { closeMenu, openMenu } from './uistate';

export interface ContainerHooks {
  pack(): Record<string, number>;
  packSlots(): number;
  box(key: string): Record<string, number>;
  boxSlots(key: string): number;
  /** container -> pack; false if refused (pack full) */
  take(key: string, id: string): boolean;
  /** pack -> container; false if refused (container full) */
  put(key: string, id: string): boolean;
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
  choices?: { id: string; label: string; on: boolean }[];
  actions?: { id: string; label: string; disabled?: boolean; danger?: boolean }[];
  toggles?: { id: string; label: string; on: boolean }[];
}

export function createContainerUI(parent: HTMLElement, hooks: ContainerHooks) {
  const root = document.createElement('div');
  root.id = 'container-ui';
  root.hidden = true;
  root.innerHTML = `
    <div class="bp-frame">
      <section class="bp-inv pack"><h2>Backpack<small>Click to store</small></h2><div class="bp-grid"></div><div class="bp-count"></div><div class="bp-full"></div></section>
      <div class="bp-move">⇄</div>
      ${NEAR_SECTION}
      <section class="bp-inv box"><h2><span class="title">Container</span><small>Click to take</small></h2><div class="bp-machine"><div class="bp-status"></div><div class="bp-choices"></div><div class="bp-actions"></div></div><div class="bp-grid"></div><div class="bp-count"></div><div class="bp-full"></div></section>
      <div class="bp-hint">Click an item to move it · Esc, Tab or E to close</div>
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
  const near = nearPanel(root, tip);
  let key: string | null = null;
  let flash = 0;

  function fill(
    s: ReturnType<typeof side>,
    items: Record<string, number>,
    slots: number,
    extra: string,
    move: (id: string) => void,
  ) {
    s.grid.innerHTML = '';
    const cells: HTMLElement[] = [];
    for (const [id, qty] of Object.entries(items))
      for (let left = qty; left > 0; left -= MAX_STACK)
        cells.push(slotEl(tip, id, Math.min(MAX_STACK, left), extra, () => move(id)));
    const shown = Math.max(slots, cells.length);
    for (let i = 0; i < shown; i++) s.grid.appendChild(cells[i] ?? slotEl(tip, null, 0, ''));
    s.count.textContent = `${slotsUsed(items)} / ${slots} slots`;
  }

  function say(s: ReturnType<typeof side>, text: string) {
    s.full.textContent = text;
    clearTimeout(flash);
    flash = window.setTimeout(() => {
      packSide.full.textContent = '';
      boxSide.full.textContent = '';
    }, 1800);
  }

  let lastSig = '';
  /** Redraw; the slot grids only when their contents changed, so a click is never lost to a rebuild. */
  function render() {
    if (!key) return;
    const k = key;
    const pack = hooks.pack();
    const box = hooks.box(k);
    const nearInfo = hooks.nearby?.(k) ?? null;
    const sig = JSON.stringify([k, pack, hooks.packSlots(), box, hooks.boxSlots(k), nearInfo]);
    if (sig !== lastSig) {
      lastSig = sig;
      fill(packSide, pack, hooks.packSlots(), 'Click to store it', (id) => {
        const no = hooks.refusePut?.(k, id);
        if (no) say(boxSide, no);
        else if (!hooks.put(k, id)) say(boxSide, 'This container is full');
        render();
      });
      frame.classList.toggle('three', !!nearInfo);
      nearSec.hidden = !nearInfo;
      if (nearInfo)
        near.render(nearInfo, 'Stored next to this machine · click to put one in', (id) => {
          const no = hooks.refusePut?.(k, id);
          if (no) say(boxSide, no);
          else if (!hooks.putNear?.(k, id)) say(boxSide, 'This container is full');
          render();
        });
      fill(boxSide, box, hooks.boxSlots(k), 'Click to take it', (id) => {
        if (!hooks.take(k, id))
          say(
            packSide,
            nearInfo?.lockers.length
              ? 'Your backpack and the storage next to it are full'
              : 'Your backpack is full',
          );
        render();
      });
    }
    const info = hooks.machineInfo?.(k) ?? null;
    machineEl.hidden = !info;
    if (info) {
      statusEl.textContent = info.status;
      const sig = (info.choices ?? []).map((c) => `${c.id}${c.on ? '*' : ''}`).join(',');
      if (choicesEl.dataset.sig !== sig) {
        choicesEl.dataset.sig = sig;
        choicesEl.innerHTML = '';
        for (const c of info.choices ?? []) {
          const b = document.createElement('button');
          b.textContent = c.label;
          b.className = c.on ? 'on' : '';
          b.addEventListener('click', () => {
            hooks.choose?.(k, c.id);
            render();
          });
          choicesEl.appendChild(b);
        }
      }
      const asig = JSON.stringify([info.actions ?? [], info.toggles ?? []]);
      if (actionsEl.dataset.sig !== asig) {
        actionsEl.dataset.sig = asig;
        actionsEl.innerHTML = '';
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
