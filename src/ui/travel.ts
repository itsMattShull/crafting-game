/**
 * The Seed Ark's flight chart (destination screen) and the Frost Spine landing platform's delivery panel.
 * The chart shows where you are, where the Ark can go, what still stands in the way, and opens the cargo hold.
 */
import type { Items } from '../sim/items';
import type { LaunchCheck } from '../sim/travel';
import { ZONES, type ZoneId } from '../sim/zone';
import { itemMeta } from './itemmeta';
import { iconHtml } from './slots';
import { esc, overlay } from './lore';

import { showFaintly } from './prepaint';

export interface PartRow {
  id: string;
  need: number;
  got: number;
  /** what the pack (and, for a refit, the Ark's hold) can give */
  have: number;
}

export interface ChartView {
  here: ZoneId;
  dest: ZoneId;
  checks: LaunchCheck[];
  /** refit parts still being collected, or null when none is needed */
  refit: PartRow[] | null;
  holdUsed: number;
  holdSlots: number;
  /** the hold can only be opened beside the Ark */
  arkHere: boolean;
}

export interface PlatformView {
  rows: PartRow[];
}

export interface TravelScreen {
  /** Paint the flight chart unseen during loading (ui/prepaint.ts). */
  prepaint(): () => void;
  openChart(): void;
  openPlatform(): void;
  close(): void;
  readonly isOpen: boolean;
}

const PLACES: { id: string; name: string; x: number; y: number }[] = [
  { id: 'basin', name: 'Dust Basin', x: 118, y: 206 },
  { id: 'frost', name: 'Frost Spine', x: 270, y: 92 },
  { id: 'drowned', name: 'Drowned City', x: 420, y: 66 },
  { id: 'glass', name: 'Glass Flats', x: 500, y: 168 },
  { id: 'rot', name: 'The Rot', x: 396, y: 214 },
  { id: 'under', name: 'Underdeep', x: 270, y: 232 },
  { id: 'scar', name: 'The Scar', x: 570, y: 86 },
];

/** The course chart: a drawn map with the zones, the open course and the Ark where it stands. */
function chartSvg(here: ZoneId, dest: ZoneId): string {
  const at = (id: string) => PLACES.find((p) => p.id === id)!;
  const a = at(here);
  const b = at(dest);
  const mx = (a.x + b.x) / 2 - 34;
  const my = Math.min(a.y, b.y) - 8;
  const marks = PLACES.map((p) => {
    const open = p.id === 'basin' || p.id === 'frost';
    const cls = p.id === here ? 'here' : p.id === dest ? 'dest' : open ? '' : 'locked';
    const soon = p.id === 'drowned' && here === 'frost';
    const sub =
      p.id === here
        ? 'You are here'
        : p.id === dest
          ? 'Course set'
          : soon
            ? 'Coming soon'
            : open
              ? ''
              : 'Uncharted';
    return `<g class="tc-place ${cls}" transform="translate(${p.x} ${p.y})">
      <circle r="${open ? 9 : 6}"/>${p.id === here ? '<circle class="ring" r="15"/>' : ''}
      <text class="nm" y="${open ? 30 : 22}">${p.name}</text>${sub ? `<text class="sub" y="${open ? 45 : 36}">${sub}</text>` : ''}
    </g>`;
  }).join('');
  return `<svg class="tc-map" viewBox="0 0 640 290" role="img" aria-label="Flight chart">
    <defs><linearGradient id="tc-sea" x1="0" y1="1" x2="0.8" y2="0"><stop offset="0" stop-color="#3a2a1c"/><stop offset="1" stop-color="#14304a"/></linearGradient></defs>
    <rect width="640" height="290" fill="url(#tc-sea)"/>
    <g class="tc-land">
      <path d="M0 290V168q40-30 92-22t74 40q14 34-6 62t-40 42z"/>
      <path d="M196 0h150q18 44-12 78t-44 62q-26 14-58-4t-30-52q-2-40-6-84z"/>
      <path d="M360 30q50-28 96-6t12 58q-34 18-70 12t-38-64z"/>
      <path d="M356 190q44-34 108-42t92 18q30 30 0 66t-92 40q-74 8-108-20t0-62z"/>
      <path d="M214 214q40-22 92-6t30 48q-34 30-86 22t-36-64z"/>
      <path d="M536 40l60 12 24 46-36 36-50-20-12-44z"/>
    </g>
    <g class="tc-grid">${[80, 160, 240, 320, 400, 480, 560].map((x) => `<path d="M${x} 0V290"/>`).join('')}${[58, 116, 174, 232].map((y) => `<path d="M0 ${y}H640"/>`).join('')}</g>
    <path class="tc-course" d="M${a.x} ${a.y}Q${mx} ${my} ${b.x} ${b.y}"/>
    ${marks}
  </svg>`;
}

const partRows = (rows: PartRow[]) =>
  `<div class="ark-mats">${rows
    .map(
      (r) =>
        `<div class="ark-mat ${r.got >= r.need ? 'full' : ''}"><span class="ic">${iconHtml(r.id)}</span><span class="nm">${esc(itemMeta(r.id).label)}</span><span class="n">${r.got} / ${r.need}</span><span class="pk">${r.got >= r.need ? 'done' : r.have ? `${r.have} ready` : ''}</span></div>`,
    )
    .join('')}</div>`;

export const rowsOf = (cost: Items, delivered: Items, have: (id: string) => number): PartRow[] =>
  Object.entries(cost).map(([id, need]) => ({
    id,
    need,
    got: Math.min(need, delivered[id] ?? 0),
    have: have(id),
  }));

export function createTravelScreen(hooks: {
  chart(): ChartView;
  platform(): PlatformView;
  refit(): boolean;
  deliverPlatform(): void;
  openHold(): void;
  launch(to: ZoneId): void;
  onOpen(): void;
  onClose(): void;
}): TravelScreen {
  let mode: 'chart' | 'platform' = 'chart';
  const o = overlay('travel-screen', 'travel', hooks.onOpen, hooks.onClose);
  const on = (act: string, fn: () => void) =>
    o.body.querySelector<HTMLButtonElement>(`[data-act="${act}"]`)?.addEventListener('click', fn);

  function renderChart(v = hooks.chart()) {
    const ready = v.checks.every((c) => c.ok);
    const toFrost = v.dest === 'frost';
    const checks = v.checks
      .filter((c) => c.id !== 'built' && c.id !== 'here')
      .map(
        (c) =>
          `<div class="tc-check"><span class="ark-tick ${c.ok ? 'ok' : ''}">${c.ok ? '✓' : ''}</span><span>${esc(c.label)}</span></div>`,
      )
      .join('');
    const canGive = v.refit?.some((r) => r.got < r.need && r.have > 0);
    const refit = v.refit
      ? `<h3>Refit before leaving</h3>${partRows(v.refit)}<button class="ark-btn ${canGive ? 'go' : ''}" data-act="refit" ${canGive ? '' : 'disabled'}>Fit parts from your pack and the hold</button>`
      : '';
    o.body.innerHTML = `<div class="lore-found">Seed Ark</div><h2>Flight chart</h2>
      ${chartSvg(v.here, v.dest)}
      <div class="tc-dest"><b>${ZONES[v.dest].name}</b><span>${toFrost ? 'The old coast, frozen' : 'Home: your base and machines'}</span></div>
      ${toFrost ? `<div class="tc-warn">Extreme cold, indoors too. You will need a heater at once.</div>` : ''}
      ${checks}${refit}
      <div class="tc-actions">
        <button class="ark-btn" data-act="hold" ${v.arkHere ? '' : 'disabled'}>Cargo hold · ${v.holdUsed} / ${v.holdSlots}</button>
        <button class="ark-btn ${ready ? 'go' : ''}" data-act="launch" ${ready ? '' : 'disabled'}>Launch to the ${ZONES[v.dest].name}</button>
      </div>
      <div class="lore-hint">What you carry and what is in the hold flies with you. The game saves when you launch. Tab or E to close</div>`;
    on('refit', () => {
      hooks.refit();
      renderChart();
    });
    on('hold', () => {
      o.close();
      hooks.openHold();
    });
    on('launch', () => {
      o.close();
      hooks.launch(v.dest);
    });
  }

  function renderPlatform() {
    const v = hooks.platform();
    const canGive = v.rows.some((r) => r.got < r.need && r.have > 0);
    o.body.innerHTML = `<div class="lore-found">Seed Ark</div><h2>Landing platform</h2>
      <p>The Ark cannot take on lift from the old deck. It needs a platform here before it can fly home.</p>
      ${partRows(v.rows)}
      <div class="ark-action"><button class="ark-btn ${canGive ? 'go' : ''}" data-act="deliver" ${canGive ? '' : 'disabled'}>Deliver materials from your pack</button></div>
      <p class="ark-note">${canGive ? 'Everything in your pack that the platform still needs is handed over.' : 'Deliveries are kept, so it can take several trips.'}</p>
      <div class="lore-hint">Tab or E to close</div>`;
    on('deliver', () => {
      hooks.deliverPlatform();
      if (o.isOpen) renderPlatform();
    });
  }

  return {
    get isOpen() {
      return o.isOpen;
    },
    prepaint() {
      if (o.isOpen) return () => {};
      // as it looks ready to fly: ticked checks and lit buttons are what take longest to paint the first time
      const v = hooks.chart();
      renderChart({ ...v, arkHere: true, checks: v.checks.map((c) => ({ ...c, ok: true })) });
      return showFaintly(o.root);
    },
    openChart() {
      mode = 'chart';
      renderChart();
      o.open();
    },
    openPlatform() {
      mode = 'platform';
      renderPlatform();
      o.open();
    },
    close: () => {
      if (mode) o.close();
    },
  };
}
