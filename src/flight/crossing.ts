/**
 * The page side of the crossing: a canvas over the game, drawn by crossing.worker.ts, plus the plain colour veil that
 * covers cuts. Neither needs the main thread once started, so both hold while the next zone is being built.
 */
import type { ZoneId } from '../sim/zone';
import type { CrossingIn, CrossingOut } from './protocol';
import { getSettings } from '../settings';

/** The shortest a crossing plays, the first time and after. */
export const CROSS_SECONDS = 14;

export interface Veil {
  /** fade to `alpha` of `color` over `seconds` */
  set(alpha: number, color?: 'white' | 'black', seconds?: number): void;
}

export function createVeil(): Veil {
  const el = document.createElement('div');
  el.id = 'flight-veil';
  el.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:41;opacity:0;background:#fff';
  document.body.appendChild(el);
  return {
    set(alpha, color, seconds = 0) {
      el.style.transition = seconds ? `opacity ${seconds}s linear` : 'none';
      if (color) el.style.background = color === 'white' ? '#fff' : '#05080c';
      if (!seconds) void el.offsetWidth;
      el.style.opacity = String(alpha);
    },
  };
}

export interface Crossing {
  /** what has happened so far (the game polls these each frame) */
  readonly state: { white: boolean; failed: boolean };
  /** fade to white; `state.white` follows */
  finish(): void;
  /** from now on holding Space skips */
  allowSkip(): void;
  dispose(): void;
}

/**
 * Start the crossing over a white `veil`, which lifts once the worker's picture is up. Returns null where a worker
 * cannot draw (the veil then stays until the landing).
 */
export function startCrossing(from: ZoneId, to: ZoneId, veil: Veil): Crossing | null {
  const canvas = document.createElement('canvas');
  canvas.id = 'crossing';
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:40;display:block';
  if (!('transferControlToOffscreen' in canvas)) return null;
  let worker: Worker;
  try {
    worker = new Worker(new URL('./crossing.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return null;
  }
  document.body.appendChild(canvas);
  const post = (m: CrossingIn, transfer: Transferable[] = []) => worker.postMessage(m, transfer);
  const size = () => ({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio });
  const onResize = () => post({ type: 'resize', ...size() });
  const onKey = (e: KeyboardEvent) => {
    if (e.code !== 'Space' || e.repeat) return;
    e.preventDefault();
    post({ type: 'skip', down: e.type === 'keydown' });
  };
  let done = false;
  const dispose = () => {
    if (done) return;
    done = true;
    removeEventListener('resize', onResize);
    removeEventListener('keydown', onKey, true);
    removeEventListener('keyup', onKey, true);
    post({ type: 'stop' });
    // the worker closes itself; this is the backstop
    setTimeout(() => worker.terminate(), 500);
    canvas.remove();
  };
  const state = { white: false, failed: false };
  const fail = (why: string) => {
    console.warn('crossing failed:', why);
    state.failed = true;
    veil.set(1, 'white');
    dispose();
  };
  worker.onmessage = (e: MessageEvent<CrossingOut>) => {
    if (done) return;
    if (e.data.type === 'shown') veil.set(0, 'white', 0.3);
    else if (e.data.type === 'white') state.white = true;
    else fail(e.data.why);
  };
  worker.onerror = (e) => {
    if (!done) fail(e.message);
  };
  const offscreen = canvas.transferControlToOffscreen();
  post(
    {
      type: 'start',
      canvas: offscreen,
      base: new URL(import.meta.env.BASE_URL, location.href).href,
      from,
      to,
      seconds: CROSS_SECONDS,
      fpsCap: getSettings().fpsCap,
      ...size(),
    },
    [offscreen],
  );
  addEventListener('resize', onResize);
  addEventListener('keydown', onKey, true);
  addEventListener('keyup', onKey, true);
  return {
    state,
    finish: () => post({ type: 'finish' }),
    allowSkip: () => post({ type: 'skippable' }),
    dispose,
  };
}
