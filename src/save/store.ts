/**
 * World saves: 5 slots, exactly one save per world, kept in IndexedDB. The payload is plain JSON so the same
 * shape can later move to a cloud store (see the "main menu and saving" design doc).
 */
import type { WorldState } from '../sim/world';
import { liftSave } from '../sim/ground-migrate';
import { zoneOf, type ZoneId } from '../sim/zone';

export const SLOT_COUNT = 5;
const DB = 'regrowth';
const STORE = 'worlds';

export interface SaveData {
  /** Schema version, bumped when the shape changes; add a migration in `migrate`. */
  v: 1;
  name: string;
  slot: number;
  createdAt: number;
  savedAt: number;
  /** Seconds played. */
  playSeconds: number;
  world: WorldState;
  player: { x: number; y: number; z: number; yaw: number; pitch: number };
  /** Anything other systems want kept (inventory, meters, tech, ...), keyed by system. See `registerSaveExtra`. */
  extras: Record<string, unknown>;
}

export interface SaveSummary {
  slot: number;
  name: string;
  savedAt: number;
  playSeconds: number;
  /** the zone the player is in */
  zone: ZoneId;
  /** how restored each zone is (0..1); a zone never visited is left out */
  zones: Partial<Record<ZoneId, number>>;
}

/** How restored each zone of a saved world is: the zone the player is in, plus the ones left behind. */
export function zoneProgress(
  w: Partial<Pick<WorldState, 'zone' | 'terraform' | 'away'>> | undefined,
): Partial<Record<ZoneId, number>> {
  if (!w) return {};
  const out: Partial<Record<ZoneId, number>> = { [zoneOf(w)]: w.terraform ?? 0 };
  for (const [id, z] of Object.entries(w.away ?? {})) out[id as ZoneId] = z.terraform ?? 0;
  return out;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'slot' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = run(t.objectStore(STORE));
    t.oncomplete = () => {
      db.close();
      resolve(r.result);
    };
    t.onabort = t.onerror = () => {
      db.close();
      reject(t.error);
    };
  });
}

function migrate(d: SaveData): SaveData {
  // only v1 exists so far; the ground has since been reshaped under it
  liftSave(d);
  return d;
}

export async function loadSave(slot: number): Promise<SaveData | null> {
  const d = await tx<SaveData | undefined>('readonly', (s) => s.get(slot));
  return d ? migrate(d) : null;
}

/** Atomic: a single IndexedDB put replaces the world's one save or fails without touching it. */
export async function writeSave(data: SaveData): Promise<void> {
  await tx('readwrite', (s) => s.put(data));
}

export async function deleteSave(slot: number): Promise<void> {
  await tx('readwrite', (s) => s.delete(slot));
}

export async function listSaves(): Promise<(SaveSummary | null)[]> {
  const out: (SaveSummary | null)[] = Array(SLOT_COUNT).fill(null);
  try {
    const all = await tx<SaveData[]>('readonly', (s) => s.getAll());
    for (const d of all)
      if (d.slot >= 0 && d.slot < SLOT_COUNT)
        out[d.slot] = {
          slot: d.slot,
          name: d.name,
          savedAt: d.savedAt,
          playSeconds: d.playSeconds,
          zone: zoneOf(d.world ?? {}),
          zones: zoneProgress(d.world),
        };
  } catch {
    /* storage unavailable: show empty slots */
  }
  return out;
}

// ---- extras: other systems register what they need saved ---------------------------------------
const extras = new Map<string, { get: () => unknown; set: (v: unknown) => void }>();
/** Register a system's own state (backpack, meters, tech ...). `get` runs on save, `set` on load (if present). */
export function registerSaveExtra(key: string, get: () => unknown, set: (v: unknown) => void): void {
  extras.set(key, { get, set });
}
export function collectExtras(): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  extras.forEach((e, k) => (o[k] = e.get()));
  return o;
}
export function restoreExtras(data: Record<string, unknown> | undefined): void {
  if (!data) return;
  for (const [k, v] of Object.entries(data)) extras.get(k)?.set(v);
}
