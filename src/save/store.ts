/**
 * World saves: 5 slots, exactly one save per world, kept in IndexedDB. The payload is plain JSON so the same
 * shape can later move to a cloud store (see the "main menu and saving" design doc).
 */
import type { WorldState } from '../sim/world';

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
  restoration: number;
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
  return d; // only v1 exists so far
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
          restoration: d.world?.terraform ?? 0,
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
