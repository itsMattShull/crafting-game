/**
 * The Compass strip (top centre, only while the Compass gear is worn) and the beacon name tags.
 *
 * The strip spans SPAN degrees around where the player looks: ticks, N/NE/E... letters and the heading in degrees,
 * plus a marker per place from sim/beacons.ts compassMarkers (home, visited landmarks, beacons, dropped bags).
 * Every marker shows its shape and distance. Names stay out of the way (Matt, 2026-12-24): a beacon's name fades in
 * once the player is within NAME_RADIUS, both on the strip and as a tag over the beacon itself, and any marker's
 * name shows while the player looks straight at it. Markers outside the strip sit dimmed at its edge.
 */
import * as THREE from 'three';
import {
  NAME_RADIUS,
  formatDist,
  headingDeg,
  relBearing,
  type Marker,
  type MarkerKind,
} from '../sim/beacons';

/** Degrees of view the strip covers, edge to edge. */
const SPAN = 150;
/** Within this many degrees of straight ahead, any marker's name shows. */
const LOOK_DEG = 4;
/** Markers outside the strip park this many degrees in from its ends (the ends fade out). */
const EDGE = SPAN / 2 - 7;
/** Pixels between two markers' distance labels before the farther one hides its label. */
const LABEL_GAP = 44;
const LETTERS: Record<number, string> = {
  0: 'N',
  45: 'NE',
  90: 'E',
  135: 'SE',
  180: 'S',
  225: 'SW',
  270: 'W',
  315: 'NW',
};

const SHAPES: Record<MarkerKind, string> = {
  // a little house: home is the Vault
  home: '<svg viewBox="0 0 20 20"><path d="M10 2.5 18 9.5h-2.4V17H4.4V9.5H2z" fill="currentColor" stroke="#0009" stroke-width="1.2" stroke-linejoin="round"/></svg>',
  // an open diamond for places
  landmark:
    '<svg viewBox="0 0 20 20"><path d="M10 2.5 17.5 10 10 17.5 2.5 10z" fill="#0006" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><circle cx="10" cy="10" r="2.2" fill="currentColor"/></svg>',
  // a solid diamond in the beacon's colour
  beacon:
    '<svg viewBox="0 0 20 20"><path d="M10 1.8 17.8 10 10 18.2 2.2 10z" fill="currentColor" stroke="#000a" stroke-width="1.2" stroke-linejoin="round"/><path d="M10 5.2 14.6 10 10 14.8 5.4 10z" fill="#fff6"/></svg>',
  // a pack with a handle
  bag: '<svg viewBox="0 0 20 20"><path d="M7 6V4.6A3 3 0 0 1 13 4.6V6" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="3.5" y="6" width="13" height="11" rx="3" fill="currentColor" stroke="#000a" stroke-width="1.2"/><rect x="7" y="9.5" width="6" height="2" rx="1" fill="#0007"/></svg>',
};

export interface CompassView {
  /**
   * Per frame. `on`: the Compass is worn and the HUD is showing. `yaw`: camera yaw (three.js: 0 looks down -z).
   * `camera` places the beacon name tags.
   */
  update(
    on: boolean,
    markers: Marker[],
    px: number,
    py: number,
    pz: number,
    yaw: number,
    camera: THREE.Camera,
  ): void;
}

interface Row {
  el: HTMLElement;
  name: HTMLElement;
  dist: HTMLElement;
  kind: MarkerKind;
  color: string;
  label: string;
  tag: HTMLElement | null;
}

export function createCompass(parent: HTMLElement): CompassView {
  const root = document.createElement('div');
  root.id = 'compass';
  root.hidden = true;
  root.innerHTML = `<div class="cp-band"><div class="cp-ticks"></div></div><div class="cp-caret"></div><div class="cp-deg">0°</div><div class="cp-marks"></div>`;
  parent.appendChild(root);
  const band = root.querySelector<HTMLElement>('.cp-band')!;
  const ticksEl = root.querySelector<HTMLElement>('.cp-ticks')!;
  const marksEl = root.querySelector<HTMLElement>('.cp-marks')!;
  const degEl = root.querySelector<HTMLElement>('.cp-deg')!;
  const tags = document.createElement('div');
  tags.id = 'beacon-tags';
  parent.appendChild(tags);

  // one tick every 15 degrees round the full circle; only the ones in view are shown
  const ticks: { el: HTMLElement; deg: number }[] = [];
  for (let d = 0; d < 360; d += 15) {
    const el = document.createElement('div');
    const letter = LETTERS[d];
    el.className = `cp-tick${letter ? (d % 90 === 0 ? ' card' : ' ord') : ''}`;
    el.innerHTML = letter ? `<span>${letter}</span>` : '';
    ticksEl.appendChild(el);
    ticks.push({ el, deg: d });
  }

  const rows = new Map<string, Row>();
  let lastDeg = '';
  const v = new THREE.Vector3();

  function rowFor(m: Marker): Row {
    let r = rows.get(m.key);
    if (r && r.kind === m.kind && r.color === m.color) {
      if (r.label !== m.label) {
        r.label = m.label;
        r.name.textContent = m.label;
        if (r.tag) r.tag.querySelector('b')!.textContent = m.label;
      }
      return r;
    }
    r?.el.remove();
    r?.tag?.remove();
    const el = document.createElement('div');
    el.className = `cp-mark k-${m.kind}`;
    el.style.color = m.color;
    el.innerHTML = `<div class="cp-shape">${SHAPES[m.kind]}</div><div class="cp-name"></div><div class="cp-dist"></div>`;
    marksEl.appendChild(el);
    let tag: HTMLElement | null = null;
    if (m.kind === 'beacon') {
      tag = document.createElement('div');
      tag.className = 'beacon-tag';
      tag.style.setProperty('--c', m.color);
      tag.innerHTML = '<b></b><span></span>';
      tag.querySelector('b')!.textContent = m.label;
      tags.appendChild(tag);
    }
    r = {
      el,
      name: el.querySelector<HTMLElement>('.cp-name')!,
      dist: el.querySelector<HTMLElement>('.cp-dist')!,
      kind: m.kind,
      color: m.color,
      label: m.label,
      tag,
    };
    r.name.textContent = m.label;
    rows.set(m.key, r);
    return r;
  }

  return {
    update(on, markers, px, py, pz, yaw, camera) {
      root.hidden = !on;
      tags.hidden = !on;
      if (!on) return;
      const width = band.clientWidth || 600;
      const pxPerDeg = width / SPAN;
      const head = headingDeg(yaw);
      const deg = `${Math.round(head) % 360}°`;
      if (deg !== lastDeg) degEl.textContent = lastDeg = deg;
      for (const t of ticks) {
        const rel = ((t.deg - head + 540) % 360) - 180;
        const show = Math.abs(rel) <= SPAN / 2;
        t.el.style.display = show ? '' : 'none';
        if (show) t.el.style.transform = `translateX(${(width / 2 + rel * pxPerDeg).toFixed(1)}px)`;
      }

      const seen = new Set<string>();
      const w = innerWidth;
      const h = innerHeight;
      // nearest first: when markers bunch up, the nearest one keeps its distance and name, the others just the shape
      const sorted = markers.map((m) => ({ m, d: Math.hypot(m.x - px, m.z - pz) })).sort((a, b) => a.d - b.d);
      const labelled: number[] = [];
      sorted.forEach(({ m, d }, i) => {
        seen.add(m.key);
        const r = rowFor(m);
        r.el.style.zIndex = String(sorted.length - i);
        const relDeg = (relBearing(px, pz, yaw, m.x, m.z) * 180) / Math.PI;
        const off = Math.abs(relDeg) > SPAN / 2;
        // behind or off to the side: parked just inside the strip's end, dimmed
        const x = width / 2 + Math.max(-EDGE, Math.min(EDGE, relDeg)) * pxPerDeg;
        r.el.style.transform = `translateX(${x.toFixed(1)}px)`;
        r.el.classList.toggle('off', off);
        const crowded = labelled.some((lx) => Math.abs(lx - x) < LABEL_GAP);
        if (!off && !crowded) labelled.push(x);
        r.el.classList.toggle('quiet', crowded);
        const close = m.kind === 'beacon' && d < NAME_RADIUS;
        const looking = !off && Math.abs(relDeg) < LOOK_DEG;
        r.el.classList.toggle('named', !crowded && (close || looking));
        const ds = formatDist(d);
        if (r.dist.textContent !== ds) r.dist.textContent = ds;

        // the tag over the beacon itself, fading in over the last part of the approach
        if (r.tag) {
          const fade = Math.min(1, Math.max(0, (NAME_RADIUS - d) / 15));
          v.set(m.x, (m.y ?? py) + 2.75, m.z).project(camera);
          const visible = fade > 0 && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
          r.tag.style.display = visible ? '' : 'none';
          if (visible) {
            r.tag.style.opacity = fade.toFixed(2);
            r.tag.style.transform = `translate(${((v.x * 0.5 + 0.5) * w).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * h).toFixed(1)}px) translate(-50%, -100%)`;
            const span = r.tag.querySelector('span')!;
            if (span.textContent !== ds) span.textContent = ds;
          }
        }
      });
      for (const [k, r] of rows)
        if (!seen.has(k)) {
          r.el.remove();
          r.tag?.remove();
          rows.delete(k);
        }
    },
  };
}
