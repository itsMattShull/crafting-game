/**
 * The Terra Scanner's screen (left click or E): a dial seen from above, north up, with the Scanner in the middle. A
 * find lights up its whole patch of the dial (an eighth of the circle, one distance band deep), so it says which way
 * to walk and roughly how far, never the exact spot. The list beside it pictures each find with its direction and distance.
 */
import {
  DIRECTIONS,
  SCAN_BANDS,
  SCAN_MAX,
  SCAN_RANGE,
  bandLabel,
  scanReport,
  sweepDone,
  sweepRadius,
  type ScanHit,
} from '../sim/scanner';
import type { Machine } from '../sim/machines';
import { activeZone, type ZoneId } from '../sim/zone';
import { cacheIcon } from '../render/icons';
import type { WorldState } from '../sim/world';
import { closeMenu, escClosesMenus, openMenu } from './uistate';

const KINDS: Record<ScanHit['kind'], { label: string; many: string; color: string }> = {
  dust_mound: { label: 'Buried cache', many: 'buried caches', color: '#ffc46b' },
  field_locker: { label: 'Supply locker', many: 'supply lockers', color: '#7fd6ff' },
  seed_box: { label: 'Seed box', many: 'seed boxes', color: '#9be88a' },
};
const GROUND: Record<ZoneId, string> = { basin: 'the sand', frost: 'the snow', drowned: 'the silt' };
const ORDER: ScanHit['kind'][] = ['dust_mound', 'field_locker', 'seed_box'];

/** "3 buried caches and 1 seed box", or "" when there is nothing. */
export function scanSummary(hits: readonly ScanHit[]): string {
  const parts = ORDER.flatMap((k) => {
    const n = hits.filter((h) => h.kind === k).length;
    return n ? [`${n} ${n === 1 ? KINDS[k].label.toLowerCase() : KINDS[k].many}`] : [];
  });
  return parts.length > 1
    ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
    : (parts[0] ?? '');
}

const R = 150;
/** Dial radius of band edge i: evenly spaced, so the near bands stay readable. */
const ring = (i: number) => 18 + ((R - 18) * i) / SCAN_BANDS.length;
/** Dial radius for a distance in metres. */
function dialR(d: number): number {
  let a = 0;
  for (let i = 0; i < SCAN_BANDS.length; i++) {
    if (d <= SCAN_BANDS[i]) return ring(i) + ((d - a) / (SCAN_BANDS[i] - a)) * (ring(i + 1) - ring(i));
    a = SCAN_BANDS[i];
  }
  return R;
}
const at = (r: number, deg: number) => {
  const t = (deg * Math.PI) / 180;
  return `${(Math.sin(t) * r).toFixed(1)} ${(-Math.cos(t) * r).toFixed(1)}`;
};
function patch(dir: number, band: number): string {
  const a = dir * 45 - 21.5;
  const b = dir * 45 + 21.5;
  const r0 = ring(band) + 2;
  const r1 = ring(band + 1) - 2;
  return `M${at(r0, a)}L${at(r1, a)}A${r1} ${r1} 0 0 1 ${at(r1, b)}L${at(r0, b)}A${r0} ${r0} 0 0 0 ${at(r0, a)}Z`;
}

export interface ScannerPanel {
  readonly isOpen: boolean;
  open(id: number): void;
  close(): void;
  refresh(): void;
}

export function createScannerPanel(hooks: {
  world(): WorldState;
  onOpen(): void;
  onClose(): void;
}): ScannerPanel {
  const root = document.createElement('div');
  root.id = 'scanner-panel';
  root.className = 'lore-overlay';
  root.hidden = true;
  root.innerHTML = `<div class="lore-panel"><button class="lore-close" aria-label="Close" title="Close (Tab or E)">×</button>
    <div class="lore-found">Terra Scanner</div><h2 class="sc-title"></h2>
    <div class="sc-body"><svg class="sc-dial" viewBox="-172 -172 344 344" role="img" aria-label="Finds by direction and distance"></svg>
    <div class="sc-side"><ul class="sc-list"></ul><p class="sc-note"></p></div></div>
    <div class="lore-hint">Buried caches show as a ripple in ${GROUND[activeZone()]}: dig there with the Shovel. Move the Scanner to search somewhere new.</div></div>`;
  document.body.appendChild(root);
  const title = root.querySelector<HTMLElement>('.sc-title')!;
  const dial = root.querySelector<SVGElement>('.sc-dial')!;
  const list = root.querySelector<HTMLElement>('.sc-list')!;
  const note = root.querySelector<HTMLElement>('.sc-note')!;
  let id: number | null = null;

  function render(m: Machine, hits: ScanHit[]) {
    const done = sweepDone(m);
    const found = scanSummary(hits);
    title.textContent = !m.working
      ? 'No power'
      : done
        ? found
          ? 'Sweep complete'
          : 'Nothing left to find here'
        : `Sweeping · ${Math.round((sweepRadius(m) / SCAN_MAX) * 100)}%`;
    const cells = new Map<string, ScanHit[]>();
    for (const h of hits) {
      const k = `${h.dir},${h.band}`;
      cells.set(k, [...(cells.get(k) ?? []), h]);
    }
    let s = SCAN_BANDS.map(
      (b, i) =>
        `<circle r="${ring(i + 1)}" class="ring"/><text x="0" y="${-ring(i + 1) + 11}" class="m">${b}</text>`,
    ).join('');
    for (let i = 0; i < 8; i++) {
      s += `<path d="M${at(18, i * 45 + 22.5)}L${at(R, i * 45 + 22.5)}" class="spoke"/>`;
      s += `<text x="${at(162, i * 45).replace(' ', '" y="')}" class="dir${i % 2 ? '' : ' card'}">${DIRECTIONS[i]}</text>`;
    }
    for (const hs of cells.values()) {
      const { dir, band } = hs[0];
      const kinds = ORDER.filter((k) => hs.some((h) => h.kind === k));
      s += `<path d="${patch(dir, band)}" fill="${KINDS[kinds[0]].color}" class="hit"/>`;
      // one dot per find, side by side in the middle of the patch
      const r = (ring(band) + ring(band + 1)) / 2;
      const [cx, cy] = at(r, dir * 45)
        .split(' ')
        .map(Number);
      const all = ORDER.flatMap((k) => hs.filter((h) => h.kind === k));
      all.forEach((h, i) => {
        s += `<circle cx="${(cx + (i - (all.length - 1) / 2) * 9).toFixed(1)}" cy="${cy}" r="3.6" fill="${KINDS[h.kind].color}" class="dot"/>`;
      });
    }
    if (m.working && !done) s += `<circle r="${dialR(sweepRadius(m)).toFixed(1)}" class="sweep"/>`;
    s += '<circle r="5" class="me"/>';
    dial.innerHTML = s;
    // one picture per find, ringed in its colour on the dial; its name on hover. Redrawn only when the finds
    // change, so the pictures do not blink as the sweep goes round.
    const sig = JSON.stringify(hits);
    if (list.dataset.sig === sig) return explain(m, hits, done);
    list.dataset.sig = sig;
    list.innerHTML = hits
      .map(
        (h) =>
          `<li title="${KINDS[h.kind].label}" style="border-color:${KINDS[h.kind].color}"><img data-kind="${h.kind}" alt="${KINDS[h.kind].label}" draggable="false"/><b>${DIRECTIONS[h.dir]}</b><span>${bandLabel(h.band)}</span></li>`,
      )
      .join('');
    for (const img of list.querySelectorAll<HTMLImageElement>('img'))
      cacheIcon(img.dataset.kind as ScanHit['kind'])
        .then((url) => (img.src = url))
        .catch(() => {});
    explain(m, hits, done);
  }

  /** The line under the list. */
  function explain(m: Machine, hits: ScanHit[], done: boolean) {
    note.textContent = !m.working
      ? "The zone's machines need more energy than its generators make."
      : hits.length
        ? ''
        : done
          ? `Every buried cache within ${SCAN_RANGE.dust_mound} m and every locker and seed box within ${SCAN_MAX} m of here has been opened, or there were none.`
          : 'Nothing found yet.';
  }

  const panel: ScannerPanel = {
    get isOpen() {
      return id !== null;
    },
    open(mid) {
      const first = id === null;
      id = mid;
      root.hidden = false;
      panel.refresh();
      if (first) {
        openMenu('scanner');
        hooks.onOpen();
      }
    },
    close() {
      if (id === null) return;
      id = null;
      root.hidden = true;
      closeMenu('scanner');
      hooks.onClose();
    },
    refresh() {
      if (id === null) return;
      const w = hooks.world();
      const m = w.machines.find((x) => x.id === id);
      if (!m) return panel.close();
      render(m, scanReport(w, m));
    },
  };
  root.querySelector('.lore-close')!.addEventListener('click', () => panel.close());
  addEventListener(
    'keydown',
    (e) => {
      if (id === null) return;
      e.stopImmediatePropagation();
      if (e.code !== 'KeyE' && e.code !== 'Tab' && !(e.code === 'Escape' && escClosesMenus())) return;
      e.preventDefault();
      if (!e.repeat) panel.close();
    },
    true,
  );
  return panel;
}
