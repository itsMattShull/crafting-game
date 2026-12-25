/**
 * Moving between zones in the browser. A zone is built once per page load, so travel saves the world (already swapped
 * to the destination by the `travel` command) and reloads straight into that save; the flight's loading overlay covers
 * the reload. The flight UI calls `travelTo` (on `window.__zones` or through the hooks main.ts passes it), reads
 * `arrival` to know it has just flown in, and waits with `whenZoneReady` before lifting its overlay.
 */
import type { ZoneId } from './sim/zone';

const KEY = 'regrowth-travel';

export interface Arrival {
  from: ZoneId;
}
interface Pending extends Arrival {
  slot: number;
}

/** Remember, across the reload, which save to open and where the player came from. */
export function stashTravel(slot: number, from: ZoneId): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ slot, from } satisfies Pending));
  } catch {
    /* no storage: the start menu shows instead, and the save is already in the new zone */
  }
}

/** The travel in progress, if this page load is its arrival. Read once. */
export function takeTravel(): Pending | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    const p = raw ? (JSON.parse(raw) as Pending) : null;
    return p && Number.isInteger(p.slot) ? p : null;
  } catch {
    return null;
  }
}

/** Set when this page load is the end of a flight (read it at boot to keep the flight's overlay up). */
export let arrival: Arrival | null = null;
export function setArrival(a: Arrival | null): void {
  arrival = a;
}

let ready = false;
const waiting: (() => void)[] = [];
/** Runs `fn` once the zone around the player is drawn (at once if it already is). */
export function whenZoneReady(fn: () => void): void {
  if (ready) fn();
  else waiting.push(fn);
}
export function markZoneReady(): void {
  if (ready) return;
  ready = true;
  for (const fn of waiting.splice(0)) fn();
}
