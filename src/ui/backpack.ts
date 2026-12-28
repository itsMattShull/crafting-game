/** Tab backpack: inventory grid on the left, gear slots beside the Warden on the right, hover tooltip. */
import { BASE_INVENTORY_SLOTS, GEAR, GEAR_SLOTS, isGear, sameGroupSlot } from '../data/gear';
import { inventorySlots, isConsumable, type PlayerState } from '../sim/survival';
import { GEAR_RECIPES, MAX_STACK, TOOLS, TOOL_RECIPES, type ToolId } from '../sim/items';
import { itemMeta } from './itemmeta';
import { iconHtml, makeTip, slotEl } from './slots';
import { costHtml } from './recipetile';
import { slotDrag, tagSlot, type DragRef } from './drag';
import type { Slot } from '../sim/layout';
import { closeMenu, openMenu } from './uistate';
import {
  DROWNED_ARRIVAL_NOTE,
  FROST_ARRIVAL_NOTE,
  LOG_COUNT,
  foundIn,
  logsOf,
  type LogId,
} from '../sim/lore';
import { ZONE_IDS, activeZone } from '../sim/zone';

import { showFaintly } from './prepaint';

export const STACK = MAX_STACK;

const LOG_ART =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6z" fill="#e9d6aa" fill-opacity=".25" stroke="#e9d6aa" stroke-width="1.6" stroke-linejoin="round"/><path d="M9 11h7M9 14.5h7M9 18h4" stroke="#e9d6aa" stroke-width="1.5" stroke-linecap="round"/></svg>';
const NOTE_ART =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h18v12H3z" fill="#e9d6aa" fill-opacity=".25" stroke="#e9d6aa" stroke-width="1.6" stroke-linejoin="round"/><path d="m3 7 9 7 9-7" fill="none" stroke="#e9d6aa" stroke-width="1.6"/></svg>';
const KEY_ART =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="7" cy="12" r="4" fill="none" stroke="#f0c27a" stroke-width="2.2"/><path d="M11 12h10M17 12v4M21 12v3" stroke="#f0c27a" stroke-width="2.2" stroke-linecap="round"/></svg>';

export interface BackpackHooks {
  items(): Record<string, number>;
  /** The pack grid as the player sorted it. */
  grid(): Slot[];
  /** Drag and drop inside the pack: move slot `from` to slot `to`, swapping with what is there. */
  move(from: number, to: number): boolean;
  player(): PlayerState;
  /** Run a command through the world; the backpack re-renders afterwards. */
  equip(id: string): void;
  unequip(slot: number): void;
  use(id: string): void;
  /** Hand tools the player owns, and crafting one from the pack. */
  tools(): readonly string[];
  /** 'hide' for a tool that cannot matter yet, a reason while its pattern is missing, else null. */
  toolLock(tool: ToolId): string | null;
  craft(tool: ToolId): boolean;
  /** Craft a piece of gear (the Breather). */
  craftGear(id: string): boolean;
  /** Warden logs found and key items held (the Warden Key); clicking a found log reads it. */
  logs(): readonly string[];
  keys(): readonly string[];
  readLog(id: LogId): void;
  /** Frost Spine's heater-crate note, once the crate has been opened. */
  hasCrateNote(): boolean;
  readCrateNote(): void;
  /** Called after the backpack closes so the game can re-grab the mouse. */
  onClose(): void;
  onOpen(): void;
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
  /** Paint it unseen during loading (ui/prepaint.ts). */
  prepaint(): () => void;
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
      <section class="bp-inv"><h2>Inventory</h2><div class="bp-grid"></div><div class="bp-count"></div><div class="bp-logs"></div></section>
      <section class="bp-gear"><h2>Gear</h2>
        <div class="bp-figure">${WARDEN}<div class="bp-gear-grid"></div>
          <div class="bp-craft"><h3>Craft</h3><div class="bp-craft-list"></div></div>
        </div>
      </section>
      <div class="bp-hint">Click an item to use or equip it · Drag items to sort them, or onto your gear to equip · Click gear to unequip · Tab or right-click to close</div>
    </div>`;
  parent.appendChild(root);
  const grid = root.querySelector<HTMLElement>('.bp-grid')!;
  const gearGrid = root.querySelector<HTMLElement>('.bp-gear-grid')!;
  const count = root.querySelector<HTMLElement>('.bp-count')!;
  let isOpen = false;

  const tip = makeTip(root.querySelector<HTMLElement>('.bp-frame')!);
  const craftList = root.querySelector<HTMLElement>('.bp-craft-list')!;
  const logList = root.querySelector<HTMLElement>('.bp-logs')!;
  /** A Warden log, the crate note or the Warden Key, as a small picture named on hover. */
  function logTile(cls: string, art: string, title: string, about: string, read?: () => void) {
    const b = document.createElement(read ? 'button' : 'span');
    b.className = `bp-log${cls}`;
    b.innerHTML = art;
    b.setAttribute('aria-label', title);
    hover(b, `<h3>${title}</h3><p>${about}</p>`);
    if (read)
      b.addEventListener('click', () => {
        tip.hide();
        api.close();
        read();
      });
    logList.appendChild(b);
  }
  function renderLogs() {
    const found = hooks.logs();
    const zone = activeZone();
    const here = logsOf(zone);
    // logs carried from other zones can still be read
    const elsewhere = ZONE_IDS.filter((z) => z !== zone)
      .flatMap(logsOf)
      .filter((l) => found.includes(l.id));
    logList.innerHTML = `<span class="bp-logs-h">Warden logs <b>${foundIn(found, zone)} / ${LOG_COUNT}</b></span>`;
    if (hooks.hasCrateNote()) {
      const title = zone === 'drowned' ? DROWNED_ARRIVAL_NOTE.title : FROST_ARRIVAL_NOTE.title;
      logTile(' note', NOTE_ART, title, 'The note from the arrival crate. Click to read', () =>
        hooks.readCrateNote(),
      );
    }
    for (const l of [...here, ...elsewhere]) {
      if (found.includes(l.id))
        logTile('', LOG_ART, l.title, `${l.author}, found at ${l.place}. Click to read`, () =>
          hooks.readLog(l.id),
        );
      else logTile(' missing', '?', 'Warden log', 'Not found yet');
    }
    if (hooks.keys().includes('warden_key'))
      logTile(' key', KEY_ART, 'Warden Key', 'Opens the Vault Annex blast door');
  }
  const slot = (id: string | null, n: number, extra: string, onClick?: () => void) =>
    slotEl(tip, id, n, extra, onClick);

  /** A hover card on `el` with its own content. */
  function hover(el: HTMLElement, content: string) {
    el.addEventListener('mouseenter', () => tip.html(el, content));
    el.addEventListener('mouseleave', () => tip.hide());
  }

  /** One craftable thing as a picture with what it takes under it; the rest is on its hover card. */
  function recipeCard(
    id: string,
    label: string,
    desc: string,
    cost: Record<string, number>,
    state: 'ok' | 'short' | 'owned',
    status: string,
    onClick: () => void,
  ) {
    const items = hooks.items();
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `bp-recipe ${state}`;
    card.dataset.id = id;
    card.setAttribute('aria-label', label);
    card.innerHTML = `<span class="out">${iconHtml(id)}${state === 'owned' ? '<em>✓</em>' : ''}</span>${costHtml(
      cost,
      (k, n) => ((items[k] ?? 0) >= n ? '' : 'lack'),
    )}`;
    const need = Object.entries(cost).map(
      ([k, n]) =>
        `<li class="${(items[k] ?? 0) >= n ? '' : 'lack'}">${iconHtml(k)}<span>${itemMeta(k).label}</span><b>${items[k] ?? 0} / ${n}</b></li>`,
    );
    hover(
      card,
      `<h3>${label}</h3><p>${desc}</p><ul class="rt-need">${need.join('')}</ul><p class="act">${status}</p>`,
    );
    card.addEventListener('click', onClick);
    craftList.appendChild(card);
  }

  function renderCraft() {
    const items = hooks.items();
    craftList.innerHTML = '';
    for (const [tool, cost] of Object.entries(TOOL_RECIPES) as [ToolId, Record<string, number>][]) {
      const owned = hooks.tools().includes(tool);
      const lock = owned ? null : hooks.toolLock(tool);
      if (lock === 'hide') continue;
      const ok = !owned && !lock && Object.entries(cost).every(([k, n]) => (items[k] ?? 0) >= n);
      recipeCard(
        tool,
        TOOLS[tool].label,
        TOOLS[tool].desc,
        cost,
        owned ? 'owned' : ok ? 'ok' : 'short',
        owned ? 'Crafted · on your hotbar' : (lock ?? (ok ? 'Click to craft' : 'Missing materials')),
        () => {
          if (ok && hooks.craft(tool)) render();
        },
      );
    }
    const p = hooks.player();
    for (const [id, cost] of Object.entries(GEAR_RECIPES)) {
      const def = GEAR[id];
      if (!def) continue;
      // a worn better tier (Breather Mk2) counts as having this one
      const wornAt = sameGroupSlot(p.gear, id);
      const worn = wornAt >= 0 && GEAR[p.gear[wornAt]!].tier >= def.tier;
      const owned = worn || (items[id] ?? 0) > 0;
      const ok = !owned && Object.entries(cost).every(([k, n]) => (items[k] ?? 0) >= n);
      const status = owned
        ? worn
          ? p.gear[wornAt] === id
            ? 'Crafted · equipped'
            : `Upgraded · ${GEAR[p.gear[wornAt]!].label} worn`
          : 'Crafted · in your pack'
        : ok
          ? 'Click to craft'
          : 'Missing materials';
      recipeCard(id, def.label, def.desc, cost, owned ? 'owned' : ok ? 'ok' : 'short', status, () => {
        if (ok && hooks.craftGear(id)) render();
      });
    }
  }

  /** Drag and drop: sort the pack, drag gear onto the Warden to equip it, or a gear slot back into the pack. */
  function dropped(from: DragRef, to: DragRef) {
    if (from.inv === 'pack' && to.inv === 'pack') hooks.move(from.slot, to.slot);
    else if (from.inv === 'pack' && to.inv === 'gear' && from.item && isGear(from.item))
      hooks.equip(from.item);
    else if (from.inv === 'gear' && to.inv === 'pack') {
      // it comes off into the first empty slot; then on to the one it was dropped on, if that one is free
      const free = hooks.grid().findIndex((c) => c === null);
      hooks.unequip(from.slot);
      if (free >= 0 && !to.item && free !== to.slot && hooks.grid()[free]) hooks.move(free, to.slot);
    }
    tip.hide();
    render();
  }
  const drag = slotDrag(root, dropped, () => tip.hide());

  function render() {
    const p = hooks.player();
    const total = inventorySlots(p);
    grid.innerHTML = '';
    let used = 0;
    hooks.grid().forEach((c, i) => {
      if (!c) return grid.appendChild(tagSlot(slot(null, 0, ''), 'pack', i));
      used++;
      const id = c.id;
      const swap = isGear(id) ? sameGroupSlot(p.gear, id) : -1;
      const extra = isGear(id)
        ? swap >= 0 && p.gear[swap] !== id
          ? `Click to wear instead of your ${GEAR[p.gear[swap]!].label} · drag to sort`
          : 'Click to equip · drag to sort'
        : isConsumable(id)
          ? 'Click to use · drag to sort'
          : 'Drag to sort';
      grid.appendChild(
        tagSlot(
          slot(id, c.n, extra, () => {
            if (isGear(id)) hooks.equip(id);
            else if (isConsumable(id)) hooks.use(id);
            render();
          }),
          'pack',
          i,
          id,
        ),
      );
    });
    count.textContent = `${used} / ${total} slots` + (total > BASE_INVENTORY_SLOTS ? ' (pack bonus)' : '');
    renderCraft();
    renderLogs();
    gearGrid.innerHTML = '';
    for (let i = 0; i < GEAR_SLOTS; i++) {
      const id = p.gear[i] ?? null;
      gearGrid.appendChild(
        tagSlot(
          slot(id, 1, 'Click to unequip · drag into your pack', () => {
            hooks.unequip(i);
            tip.hide();
            render();
          }),
          'gear',
          i,
          id,
        ),
      );
    }
  }

  const api: Backpack = {
    get isOpen() {
      return isOpen;
    },
    prepaint() {
      if (isOpen) return () => {};
      render();
      return showFaintly(root);
    },
    open() {
      if (isOpen) return;
      isOpen = true;
      root.hidden = false;
      tip.hide();
      render();
      openMenu('backpack');
      hooks.onOpen();
    },
    close() {
      if (!isOpen) return;
      drag.cancel();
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
      if (isOpen && !drag.active) render();
    },
  };
  root.querySelector('.bp-close')!.addEventListener('click', () => api.close());
  return api;
}
