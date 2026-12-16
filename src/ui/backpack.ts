/** Tab backpack: inventory grid on the left, gear slots beside the Warden on the right, hover tooltip. */
import { BASE_INVENTORY_SLOTS, GEAR_SLOTS, isGear } from '../data/gear';
import { inventorySlots, isConsumable, type PlayerState } from '../sim/survival';
import { itemMeta, type ItemMeta } from './itemmeta';
import { closeMenu, openMenu } from './uistate';

export const STACK = 20;

export interface BackpackHooks {
  items(): Record<string, number>;
  player(): PlayerState;
  /** Run a command through the world; the backpack re-renders afterwards. */
  equip(id: string): void;
  unequip(slot: number): void;
  use(id: string): void;
  /** Called after the backpack closes so the game can re-grab the mouse. */
  onClose(): void;
  onOpen(): void;
}

function icon(m: ItemMeta): string {
  const c = m.color;
  if (m.kind === 'gear')
    return `<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="9" fill="none" stroke="${c}" stroke-width="5" stroke-dasharray="5 3.2"/><circle cx="16" cy="16" r="5.2" fill="${c}"/><circle cx="16" cy="16" r="2" fill="#10181c"/></svg>`;
  if (m.id === 'water_flask' || m.id === 'oxygen_canister')
    return `<svg viewBox="0 0 32 32"><rect x="11" y="3.5" width="10" height="5" rx="1.5" fill="#cfd6d8"/><rect x="9" y="8" width="14" height="21" rx="5" fill="${c}"/><rect x="12" y="11" width="3" height="14" rx="1.5" fill="#fff" opacity=".35"/></svg>`;
  if (m.kind === 'consumable')
    return `<svg viewBox="0 0 32 32"><circle cx="16" cy="17" r="10" fill="${c}"/><circle cx="12.5" cy="13.5" r="3" fill="#fff" opacity=".3"/><path d="M16 7c0-3 2-4.5 4.5-4.5" stroke="#6d8f3b" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>`;
  return `<svg viewBox="0 0 32 32"><polygon points="16,3 28,10 25,25 12,29 4,18 7,8" fill="${c}"/><polygon points="16,3 28,10 16,15 7,8" fill="#fff" opacity=".28"/><polygon points="16,15 28,10 25,25 12,29" fill="#000" opacity=".22"/></svg>`;
}

const WARDEN = `<svg class="warden" viewBox="0 0 220 360" aria-hidden="true">
  <g fill="#cdbf9f" stroke="#2a2118" stroke-width="2" stroke-linejoin="round">
    <ellipse cx="110" cy="46" rx="27" ry="31"/>
    <path d="M86 36c8-11 40-11 48 0v13H86z" fill="#2b2b30" stroke="none"/>
    <path d="M82 84h56l12 6 56 12-3 22-54-10v62l10 92h-30l-9-80-9 80H81l10-92v-62l-54 10-3-22 56-12z" fill="#c9923a"/>
    <path d="M110 84v58" stroke="#8a5e1c" stroke-width="3"/>
    <rect x="76" y="226" width="68" height="10" fill="#7a5a2a" stroke="none"/>
    <rect x="22" y="104" width="26" height="22" rx="6" fill="#4a3b2a"/>
    <rect x="172" y="104" width="26" height="22" rx="6" fill="#4a3b2a"/>
    <rect x="84" y="318" width="22" height="26" rx="5" fill="#3b2f22"/>
    <rect x="114" y="318" width="22" height="26" rx="5" fill="#3b2f22"/>
  </g>
</svg>`;

export interface Backpack {
  open(): void;
  close(): void;
  toggle(): void;
  readonly isOpen: boolean;
  /** Re-render if open (call after anything changed the inventory). */
  refresh(): void;
}

export function createBackpack(parent: HTMLElement, hooks: BackpackHooks): Backpack {
  const root = document.createElement('div');
  root.id = 'backpack';
  root.hidden = true;
  root.innerHTML = `
    <div class="bp-frame">
      <button class="bp-close" aria-label="Close" title="Close (Tab)">
        <svg viewBox="0 0 24 26" width="64" height="68"><polygon points="12,1.2 22.4,7 22.4,19 12,24.8 1.6,19 1.6,7" fill="#0b1316" fill-opacity=".7" stroke="#e9f2f0" stroke-width="1.2"/><path d="M8 9l8 8M16 9l-8 8" stroke="#e9f2f0" stroke-width="1.8" stroke-linecap="round"/></svg>
      </button>
      <section class="bp-inv"><h2>Inventory</h2><div class="bp-grid"></div><div class="bp-count"></div></section>
      <section class="bp-gear"><h2>Gear</h2>
        <div class="bp-figure">${WARDEN}<div class="bp-gear-grid"></div></div>
      </section>
      <div class="bp-tip" hidden></div>
      <div class="bp-hint">Click an item to use or equip it · Click gear to unequip · Tab or Esc to close</div>
    </div>`;
  parent.appendChild(root);
  const grid = root.querySelector<HTMLElement>('.bp-grid')!;
  const gearGrid = root.querySelector<HTMLElement>('.bp-gear-grid')!;
  const count = root.querySelector<HTMLElement>('.bp-count')!;
  const tip = root.querySelector<HTMLElement>('.bp-tip')!;
  let isOpen = false;

  function showTip(el: HTMLElement, id: string, extra: string) {
    const m = itemMeta(id);
    tip.innerHTML = `<h3>${m.label}</h3><p>${m.desc}</p>${extra ? `<p class="act">${extra}</p>` : ''}`;
    tip.hidden = false;
    const fr = root.querySelector('.bp-frame')!.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const w = 280;
    let x = r.left - fr.left + r.width * 0.6;
    if (x + w > fr.width - 8) x = r.left - fr.left - w + r.width * 0.4;
    tip.style.left = `${Math.max(8, x)}px`;
    tip.style.top = `${r.bottom - fr.top - 6}px`;
  }

  function slot(id: string | null, n: number, extra: string, onClick?: () => void): HTMLElement {
    const el = document.createElement('div');
    el.className = 'bp-slot' + (id ? ' full' : '');
    if (id) {
      const m = itemMeta(id);
      el.innerHTML = `${icon(m)}${n > 1 ? `<b>${n}</b>` : ''}`;
      el.addEventListener('mouseenter', () => showTip(el, id, extra));
      el.addEventListener('mouseleave', () => (tip.hidden = true));
      if (onClick) el.addEventListener('click', onClick);
    }
    return el;
  }

  function render() {
    const items = hooks.items();
    const p = hooks.player();
    const total = inventorySlots(p);
    grid.innerHTML = '';
    let used = 0;
    const cells: HTMLElement[] = [];
    for (const [id, qty] of Object.entries(items)) {
      if (!(qty > 0)) continue;
      const kind = itemMeta(id).kind;
      const extra = isGear(id)
        ? 'Click to equip'
        : isConsumable(id)
          ? 'Click to use'
          : kind === 'resource'
            ? ''
            : '';
      for (let left = qty; left > 0; left -= STACK) {
        used++;
        cells.push(
          slot(id, Math.min(STACK, left), extra, () => {
            if (isGear(id)) hooks.equip(id);
            else if (isConsumable(id)) hooks.use(id);
            render();
          }),
        );
      }
    }
    const shown = Math.max(total, cells.length);
    for (let i = 0; i < shown; i++) grid.appendChild(cells[i] ?? slot(null, 0, ''));
    count.textContent = `${used} / ${total} slots` + (total > BASE_INVENTORY_SLOTS ? ' (pack bonus)' : '');
    gearGrid.innerHTML = '';
    for (let i = 0; i < GEAR_SLOTS; i++) {
      const id = p.gear[i] ?? null;
      gearGrid.appendChild(
        slot(id, 1, 'Click to unequip', () => {
          hooks.unequip(i);
          tip.hidden = true;
          render();
        }),
      );
    }
  }

  const api: Backpack = {
    get isOpen() {
      return isOpen;
    },
    open() {
      if (isOpen) return;
      isOpen = true;
      root.hidden = false;
      tip.hidden = true;
      render();
      openMenu('backpack');
      hooks.onOpen();
    },
    close() {
      if (!isOpen) return;
      isOpen = false;
      root.hidden = true;
      closeMenu('backpack');
      hooks.onClose();
    },
    toggle() {
      if (isOpen) api.close();
      else api.open();
    },
    refresh() {
      if (isOpen) render();
    },
  };
  root.querySelector('.bp-close')!.addEventListener('click', () => api.close());
  return api;
}
