/**
 * The Seed Ark's flight chart (destination screen) and the landing platform's delivery panel.
 * The chart shows where you are, where the Ark can go, what still stands in the way, and opens the cargo hold.
 * A course is set by picking a place on the map or one of the buttons under it.
 */
import type { Items } from '../sim/items';
import type { BringRow, LaunchCheck } from '../sim/travel';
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
  /** every zone a course can be set for from here */
  courses: ZoneId[];
  checks: LaunchCheck[];
  /** refit parts still being collected, or null when none is needed */
  refit: PartRow[] | null;
  /** what to take for the destination, or null where the Ark needs no platform */
  recommended: { platform: BringRow[]; back: BringRow[] } | null;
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

// north up: the thaw river runs from the Frost Spine north-west into the Drowned City, and the Glass Flats lie
// north-west again (the Drowned City's story)
const PLACES: { id: string; name: string; x: number; y: number }[] = [
  { id: 'basin', name: 'Dust Basin', x: 150, y: 206 },
  { id: 'frost', name: 'Frost Spine', x: 414, y: 154 },
  { id: 'drowned', name: 'Drowned City', x: 266, y: 82 },
  { id: 'glass', name: 'Glass Flats', x: 118, y: 46 },
  { id: 'rot', name: 'The Rot', x: 478, y: 226 },
  { id: 'under', name: 'Underdeep', x: 292, y: 232 },
  { id: 'scar', name: 'The Scar', x: 558, y: 74 },
];

const isCourse = (v: ChartView, id: string): id is ZoneId => (v.courses as string[]).includes(id);

/** The course chart: a drawn map with the zones, the open courses and the Ark where it stands. */
function chartSvg(v: ChartView): string {
  const at = (id: string) => PLACES.find((p) => p.id === id)!;
  const a = at(v.here);
  const b = at(v.dest);
  // the course bows up, unless both places are high on the chart already
  const mx = (a.x + b.x) / 2 - 12;
  const my = Math.max(40, Math.min(a.y, b.y) - 18);
  const marks = PLACES.map((p) => {
    const here = p.id === v.here;
    const dest = p.id === v.dest;
    const open = here || isCourse(v, p.id);
    const cls = here ? 'here' : dest ? 'dest' : open ? 'open' : 'locked';
    const sub = here
      ? 'You are here'
      : dest
        ? 'Course set'
        : open
          ? ''
          : p.id === 'drowned'
            ? 'Restore Frost Spine'
            : p.id === 'glass' && v.here === 'drowned'
              ? 'Coming soon'
              : 'Uncharted';
    const pick = isCourse(v, p.id) ? ` data-course="${p.id}"` : '';
    return `<g class="tc-place ${cls}" transform="translate(${p.x} ${p.y})"${pick}>
      ${pick ? '<circle class="hit" r="30"/>' : ''}<circle r="${open ? 9 : 6}"/>${here ? '<circle class="ring" r="15"/>' : ''}
      <text class="nm" y="${open ? 30 : 22}">${p.name}</text>${sub ? `<text class="sub" y="${open ? 45 : 36}">${sub}</text>` : ''}
    </g>`;
  }).join('');
  return `<svg class="tc-map" viewBox="0 0 640 290" role="img" aria-label="Flight chart">
    <defs><linearGradient id="tc-sea" x1="1" y1="1" x2="0" y2="0.2"><stop offset="0" stop-color="#3a2a1c"/><stop offset="1" stop-color="#14304a"/></linearGradient></defs>
    <rect width="640" height="290" fill="url(#tc-sea)"/>
    <g class="tc-land">
      <path d="M60 290V190q34-34 92-30t80 34q18 30-4 58t-40 38z"/>
      <path d="M368 112q40-34 96-18t44 62q-22 40-70 34t-72-34q-14-22 2-44z"/>
      <path d="M208 46q46-30 108-12t30 66q-30 34-88 22t-56-32q-8-28 6-44z"/>
      <path d="M62 20q44-22 92-6t26 48q-30 30-78 20T62 20z"/>
      <path d="M440 210q36-24 78-8t18 46q-30 26-70 18t-26-56z"/>
      <path d="M238 214q34-22 82-10t26 40q-32 28-78 20t-30-50z"/>
      <path d="M528 36l52 10 26 42-34 36-48-18-12-44z"/>
    </g>
    <path class="tc-river" d="M404 146q-16-6-30-22t-34-14q-24 0-30-12t-42-14"/>
    <g class="tc-grid">${[80, 160, 240, 320, 400, 480, 560].map((x) => `<path d="M${x} 0V290"/>`).join('')}${[58, 116, 174, 232].map((y) => `<path d="M0 ${y}H640"/>`).join('')}</g>
    <path class="tc-course" d="M${a.x} ${a.y}Q${mx} ${my} ${b.x} ${b.y}"/>
    ${marks}
  </svg>`;
}

/** What the chart says about a destination, and what to be ready for there. */
const DEST_NOTES: Record<ZoneId, { sub: string; warn?: string }> = {
  basin: { sub: 'Home: your base and machines' },
  frost: { sub: 'The old coast, frozen', warn: 'Extreme cold, indoors too. You will need a heater at once.' },
  drowned: {
    sub: 'The sunken city behind the sea wall',
    warn: 'The streets are under foul water. The landing yard stays dry: start there.',
  },
};

const partRows = (rows: PartRow[]) =>
  `<div class="ark-mats">${rows
    .map(
      (r) =>
        `<div class="ark-mat ${r.got >= r.need ? 'full' : ''}" title="${esc(itemMeta(r.id).label)}"><span class="ic">${iconHtml(r.id)}</span><span class="n">${r.got} / ${r.need}</span><span class="pk">${r.got >= r.need ? 'done' : r.have ? `${r.have} ready` : ''}</span></div>`,
    )
    .join('')}</div>`;

const bringGroup = (title: string, rows: BringRow[]) =>
  rows.length
    ? `<div class="tc-group"><h4>${title}</h4><div class="ark-mats">${rows
        .map(
          (r) =>
            `<div class="ark-mat ${r.have >= r.need ? 'full' : ''}" title="${esc(itemMeta(r.id).label)}"><span class="ic">${iconHtml(r.id)}</span><span class="n">${r.need}</span><span class="pk">${r.have >= r.need ? '✓ ready' : `have ${r.have}`}</span></div>`,
        )
        .join('')}</div></div>`
    : '';

const recommendedHtml = (r: ChartView['recommended']) =>
  r
    ? `<h3>Recommended Resources</h3><div class="tc-bring">${bringGroup('Landing platform', r.platform)}${bringGroup('Flight back', r.back)}</div>`
    : '';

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
  /** set the course for another zone */
  choose(to: ZoneId): void;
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
    const note = DEST_NOTES[v.dest];
    const courses =
      v.courses.length > 1
        ? `<div class="tc-courses" role="group" aria-label="Set course">${v.courses
            .map(
              (z) =>
                `<button class="tc-pick" data-course="${z}" aria-pressed="${z === v.dest}">${ZONES[z].name}</button>`,
            )
            .join('')}</div>`
        : '';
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
      ${chartSvg(v)}
      ${courses}
      <div class="tc-dest"><b>${ZONES[v.dest].name}</b><span>${note.sub}</span></div>
      ${note.warn ? `<div class="tc-warn">${note.warn}</div>` : ''}
      ${checks}${refit}${recommendedHtml(v.recommended)}
      <div class="tc-actions">
        <button class="ark-btn" data-act="hold" ${v.arkHere ? '' : 'disabled'}>Cargo hold · ${v.holdUsed} / ${v.holdSlots}</button>
        <button class="ark-btn ${ready ? 'go' : ''}" data-act="launch" ${ready ? '' : 'disabled'}>Launch to the ${ZONES[v.dest].name}</button>
      </div>
      <div class="lore-hint">What you carry and what is in the hold flies with you. The game saves when you launch. Tab or E to close</div>`;
    o.body.querySelectorAll<HTMLElement>('[data-course]').forEach((el) =>
      el.addEventListener('click', () => {
        hooks.choose(el.dataset.course as ZoneId);
        renderChart();
      }),
    );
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
      <p>The Ark cannot take on lift from where it landed. It needs a platform here before it can leave.</p>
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
