/**
 * Warden logs and the Seed Ark: the log reader (opens when a log is found, or from the backpack), and the Seed
 * Ark console at the Launch Platform (requirements, material deliveries, building it, boarding it).
 */
import { ARK_COST, ARK_VI_GATE, LOG_BY_ID, LOG_COUNT, type LogId } from '../sim/lore';
import { formatVi } from '../sim/vitality';
import type { Items } from '../sim/items';
import { itemMeta } from './itemmeta';
import { iconHtml } from './slots';
import { closeMenu, escClosesMenus, openMenu } from './uistate';

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

interface Overlay {
  root: HTMLElement;
  body: HTMLElement;
  isOpen: boolean;
  open(): void;
  close(): void;
}

/** A centred panel with a close button; Esc, Tab or E close it. */
function overlay(id: string, cls: string, onOpen: () => void, onClose: () => void): Overlay {
  const root = document.createElement('div');
  root.id = id;
  root.className = `lore-overlay ${cls}`;
  root.hidden = true;
  root.innerHTML = `<div class="lore-panel"><button class="lore-close" aria-label="Close" title="Close (Tab or E)">×</button><div class="lore-body"></div></div>`;
  document.body.appendChild(root);
  const o: Overlay = {
    root,
    body: root.querySelector<HTMLElement>('.lore-body')!,
    isOpen: false,
    open() {
      if (o.isOpen) return;
      o.isOpen = true;
      root.hidden = false;
      openMenu(id);
      onOpen();
    },
    close() {
      if (!o.isOpen) return;
      o.isOpen = false;
      root.hidden = true;
      closeMenu(id);
      onClose();
    },
  };
  root.querySelector('.lore-close')!.addEventListener('click', () => o.close());
  addEventListener(
    'keydown',
    (e) => {
      if (!o.isOpen) return;
      if ((e.code === 'Escape' && escClosesMenus()) || e.code === 'Tab' || e.code === 'KeyE') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) o.close();
      }
    },
    true,
  );
  return o;
}

export interface LogReader {
  /** Show a log. `found` marks a fresh discovery ("Warden log 2 of 3 found"). */
  show(id: LogId, found?: { count: number; key?: boolean }): void;
  readonly isOpen: boolean;
  /** Called once the reader closes (after the game has re-grabbed the mouse). */
  onClosed: (() => void) | null;
}

export function createLogReader(hooks: { onOpen(): void; onClose(): void }): LogReader {
  const o = overlay('log-reader', 'lore-log', hooks.onOpen, () => {
    hooks.onClose();
    const after = api.onClosed;
    api.onClosed = null;
    after?.();
  });
  const api: LogReader = {
    onClosed: null,
    get isOpen() {
      return o.isOpen;
    },
    show(id, found) {
      const log = LOG_BY_ID[id];
      if (!log) return;
      const head = found
        ? `<div class="lore-found">Warden log ${found.count} of ${LOG_COUNT} found</div>`
        : `<div class="lore-found">Warden log</div>`;
      const key = found?.key
        ? `<div class="lore-key"><b>Warden Key</b> taken from the lockbox. It opens the Vault Annex.</div>`
        : '';
      o.body.innerHTML = `${head}<h2>${esc(log.title)}</h2><div class="lore-by">${esc(log.author)} · ${esc(log.place)}</div>${log.body
        .map((p) => `<p>${esc(p)}</p>`)
        .join(
          '',
        )}${key}<div class="lore-hint">Read it again any time in your backpack (Tab) · Tab or E to close</div>`;
      o.open();
    },
  };
  return api;
}

export interface ArkView {
  logs: number;
  vi: number;
  unlocked: boolean;
  delivered: Items;
  /** what the pack holds of each Ark material */
  pack: Items;
  built: boolean;
}

export interface ArkConsole {
  open(): void;
  close(): void;
  refresh(): void;
  readonly isOpen: boolean;
}

export function createArkConsole(hooks: {
  view(): ArkView;
  deliver(): boolean;
  build(): boolean;
  board(): void;
  onOpen(): void;
  onClose(): void;
}): ArkConsole {
  const o = overlay('ark-console', 'lore-ark', hooks.onOpen, hooks.onClose);
  function render() {
    const v = hooks.view();
    const logsOk = v.logs >= LOG_COUNT;
    const viOk = v.vi >= ARK_VI_GATE;
    const tick = (ok: boolean) => `<span class="ark-tick ${ok ? 'ok' : ''}">${ok ? '✓' : ''}</span>`;
    let anyToGive = false;
    let complete = true;
    const rows = Object.entries(ARK_COST)
      .map(([k, need]) => {
        const got = Math.min(need, v.delivered[k] ?? 0);
        const have = v.pack[k] ?? 0;
        if (got < need) complete = false;
        if (got < need && have > 0) anyToGive = true;
        return `<div class="ark-mat ${got >= need ? 'full' : ''}"><span class="ic">${iconHtml(k)}</span><span class="nm">${esc(itemMeta(k).label)}</span><span class="n">${got} / ${need}</span><span class="pk">${got >= need ? 'done' : have ? `${have} in pack` : ''}</span></div>`;
      })
      .join('');
    let action: string;
    if (v.built)
      action = `<p class="ark-note">The Seed Ark stands ready on the deck.</p><button class="ark-btn go" data-act="board">Board the Seed Ark</button>`;
    else if (!v.unlocked)
      action = `<p class="ark-note">The platform will not start work on the Ark until every Warden log is found and the basin reaches ${formatVi(ARK_VI_GATE)}.</p>`;
    else if (complete) action = `<button class="ark-btn go" data-act="build">Build the Seed Ark</button>`;
    else
      action = `<button class="ark-btn ${anyToGive ? 'go' : ''}" data-act="deliver" ${anyToGive ? '' : 'disabled'}>Deliver materials from your pack</button><p class="ark-note">${anyToGive ? 'Everything in your pack that the Ark still needs goes onto the platform.' : 'Bring more of the materials above. Deliveries are kept, so it can take several trips.'}</p>`;
    o.body.innerHTML = `<h2>Seed Ark</h2><div class="lore-by">Launch Platform console</div>
      <div class="ark-req">
        <div>${tick(logsOk)}<span>Warden logs found</span><b>${Math.min(v.logs, LOG_COUNT)} / ${LOG_COUNT}</b></div>
        <div>${tick(viOk)}<span>Vitality Index</span><b>${formatVi(v.vi)} / ${formatVi(ARK_VI_GATE)}</b></div>
      </div>
      <h3>Materials</h3><div class="ark-mats">${rows}</div>
      <div class="ark-action">${action}</div>`;
    o.body.querySelector<HTMLButtonElement>('[data-act]')?.addEventListener('click', (e) => {
      const act = (e.currentTarget as HTMLElement).dataset.act;
      if (act === 'deliver') hooks.deliver();
      else if (act === 'build') hooks.build();
      else if (act === 'board') {
        o.close();
        hooks.board();
        return;
      }
      render();
    });
  }
  return {
    get isOpen() {
      return o.isOpen;
    },
    open() {
      render();
      o.open();
    },
    close: () => o.close(),
    refresh() {
      if (o.isOpen) render();
    },
  };
}

/** "Coming soon" card shown when the player boards the Seed Ark: the next zone is not built yet. */
export function createComingSoon(hooks: { onOpen(): void; onClose(): void }): { show(): void } {
  const o = overlay('ark-soon', 'lore-soon', hooks.onOpen, hooks.onClose);
  return {
    show() {
      o.body.innerHTML = `<div class="lore-found">Seed Ark</div><h2>The next zone is coming soon</h2>
        <p>The Ark's engines hum, but the course past the rim isn't charted yet. The next zone is still being built.</p>
        <p>Your basin keeps growing while you wait, so keep restoring it.</p>
        <div class="lore-hint">Tab or E to close</div>`;
      o.open();
    },
  };
}
