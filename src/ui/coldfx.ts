/**
 * How the Frost Spine's cold looks on screen (Matt, 2026-12-25): frost creeping in from the edges as the meter
 * fills, breath fog, shivering, and the Deep Cold surge banner. No extra render passes: a canvas drawn once, a few
 * CSS puffs, and a small camera tremble.
 */
import type { Surge } from '../sim/cold';
import { makeRng } from '../sim/rng';
import { showFaintly } from './prepaint';

export interface ColdState {
  dt: number;
  /** the hazard meter, 0..100 */
  cold: number;
  /** a heat source reaches the player */
  warm: boolean;
  surge: Surge;
}

export interface ColdFx {
  /** Paint the frost, the breath fog and the surge banner unseen during loading (ui/prepaint.ts). */
  prepaint(): () => void;
  update(s: ColdState): void;
  /** Camera tremble for this frame (radians): zero until the player is properly cold. */
  readonly shiver: { x: number; y: number };
}

/** Feathery ice growing in from the edges, drawn once. */
function frostCanvas(): HTMLCanvasElement {
  const W = 960;
  const H = 540;
  const c = document.createElement('canvas');
  c.id = 'cold-frost';
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const rand = makeRng(97);
  const range = (a: number, b: number) => a + (b - a) * rand();
  // a milky rim
  const rim = g.createRadialGradient(W / 2, H / 2, H * 0.34, W / 2, H / 2, W * 0.62);
  rim.addColorStop(0, 'rgba(200,230,255,0)');
  rim.addColorStop(0.65, 'rgba(200,230,255,0.22)');
  rim.addColorStop(1, 'rgba(232,246,255,0.85)');
  g.fillStyle = rim;
  g.fillRect(0, 0, W, H);
  g.lineCap = 'round';
  const fern = (x: number, y: number, a: number, len: number, depth: number) => {
    const x1 = x + Math.cos(a) * len;
    const y1 = y + Math.sin(a) * len;
    g.strokeStyle = `rgba(240,250,255,${0.18 + 0.14 * depth})`;
    g.lineWidth = 0.5 + depth * 0.55;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x1, y1);
    g.stroke();
    if (depth <= 0) return;
    for (let i = 1; i <= 3; i++) {
      const t = i / 3.6;
      const bx = x + (x1 - x) * t;
      const by = y + (y1 - y) * t;
      const side = i % 2 ? 1 : -1;
      fern(bx, by, a + side * range(0.6, 1.1), len * range(0.28, 0.45), depth - 1);
      fern(bx, by, a - side * range(0.6, 1.1), len * range(0.18, 0.3), depth - 1);
    }
    fern(x1, y1, a + range(-0.35, 0.35), len * 0.55, depth - 1);
  };
  for (let i = 0; i < 90; i++) {
    const side = i % 4;
    const t = range(0, 1);
    const x = side === 0 ? 0 : side === 1 ? W : t * W;
    const y = side === 2 ? 0 : side === 3 ? H : t * H;
    const corner = 1 + 1.1 * Math.pow(Math.abs(t - 0.5) * 2, 3);
    const a = Math.atan2(H / 2 - y, W / 2 - x) + range(-0.7, 0.7);
    fern(x, y, a, range(18, 52) * corner, 2);
  }
  return c;
}

export function createColdFx(parent: HTMLElement, surgeSound: (phase: 'warning' | 'surge') => void): ColdFx {
  const frost = frostCanvas();
  const breath = document.createElement('div');
  breath.id = 'cold-breath';
  breath.innerHTML = '<i></i>';
  const puff = breath.firstElementChild as HTMLElement;
  const banner = document.createElement('div');
  banner.id = 'cold-surge';
  banner.hidden = true;
  parent.append(frost, breath, banner);

  let shown = -1;
  let breathT = 2;
  let t = 0;
  let phase: Surge['phase'] = 'calm';
  let text = '';
  const shiver = { x: 0, y: 0 };
  return {
    shiver,
    prepaint() {
      const display = frost.style.display;
      const label = banner.textContent;
      frost.style.display = 'block';
      puff.classList.add('puff');
      banner.textContent = 'Deep Cold surge: stay by heat · 0:00';
      const away = [showFaintly(frost), showFaintly(breath), showFaintly(banner)];
      return () => {
        for (const a of away) a();
        frost.style.display = display;
        puff.classList.remove('puff');
        banner.textContent = label;
      };
    },
    update(s) {
      t += s.dt;
      // frost: none below 25, full by 100; it melts back as the meter empties
      const k = Math.max(0, Math.min(1, (s.cold - 25) / 75));
      const o = Math.round(Math.pow(k, 1.3) * 100) / 100;
      if (o !== shown) {
        shown = o;
        frost.style.opacity = String(o);
        frost.style.display = o ? 'block' : 'none';
      }
      // breath fog every few seconds in the open air, quicker the colder you are
      if (!s.warm) breathT -= s.dt;
      if (breathT <= 0) {
        breathT = 4.6 - 2 * (s.cold / 100);
        puff.classList.remove('puff');
        void puff.offsetWidth;
        puff.classList.add('puff');
      }
      // shivering comes in bursts above 60
      const q = Math.max(0, (s.cold - 60) / 40);
      const burst = q * Math.max(0, Math.sin(t * 1.7) * Math.sin(t * 0.63 + 1));
      shiver.x = Math.sin(t * 71) * 0.0022 * burst;
      shiver.y = Math.sin(t * 83 + 2) * 0.0026 * burst;

      const { surge } = s;
      if (surge.phase !== phase) {
        phase = surge.phase;
        banner.hidden = phase === 'calm';
        banner.classList.toggle('now', phase === 'surge');
        if (phase !== 'calm' && s.dt > 0) surgeSound(phase);
      }
      if (phase !== 'calm') {
        const left = Math.ceil(surge.left);
        const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
        const next =
          phase === 'warning' ? `Deep Cold surge in ${clock}` : `Deep Cold surge: stay by heat · ${clock}`;
        if (next !== text) banner.textContent = text = next;
      }
    },
  };
}
