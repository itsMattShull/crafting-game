/**
 * The Terra Scanner (Matt, 2026-12-24): a machine whose sweep spreads out from where it stands. Buried caches (dust
 * mounds) stay hidden until a sweep passes over them; then a ripple marks the spot in the sand and the Shovel can
 * dig them up. Its screen also lists unopened lockers and seed boxes, by direction and distance band only, never the
 * exact spot. Warden caches and salvage crates are never listed: those are for finding on foot or from the notes.
 *
 * What was found is kept in `world.scanned`, so it stays found when the Scanner is moved on.
 * Pure data and maths: no DOM, no three.js.
 */
import { cacheSites, STARTER_ID, type CacheKind, type CacheSite } from './caches';
import type { Machine } from './machines';
import { family } from './production';

/** Metres a Scanner finds each kind of cache within. Kinds not listed are never found. */
export const SCAN_RANGE: Partial<Record<CacheKind, number>> = {
  dust_mound: 150,
  field_locker: 250,
  seed_box: 250,
};
export const SCAN_MAX = 250;
/** Seconds one sweep takes to reach SCAN_MAX. */
export const SCAN_SECONDS = 45;
/** Outer edges of the distance bands on the screen, metres. */
export const SCAN_BANDS = [50, 100, 150, 250] as const;
export const DIRECTIONS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

export const isScanner = (m: Pick<Machine, 'type'>) => family(m) === 'terra_scanner';

interface ScanWorld {
  seed: number;
  machines: Machine[];
  collected: number[];
  scanned?: number[];
}

/** Can the player see (and dig) this cache? Buried ones only once scanned; opened ones stay in view. */
export const cacheRevealed = (
  w: Pick<ScanWorld, 'collected' | 'scanned'>,
  site: Pick<CacheSite, 'id' | 'kind'>,
): boolean =>
  site.kind !== 'dust_mound' || (w.scanned ?? []).includes(site.id) || w.collected.includes(site.id);

/** How far out this Scanner's sweep has got, metres. */
export const sweepRadius = (m: Pick<Machine, 'progress'>): number =>
  Math.min(1, (m.progress ?? 0) / SCAN_SECONDS) * SCAN_MAX;
export const sweepDone = (m: Pick<Machine, 'progress'>): boolean => (m.progress ?? 0) >= SCAN_SECONDS;

const inReach = (m: Pick<Machine, 'x' | 'z'>, s: CacheSite, out: number): boolean =>
  s.id !== STARTER_ID && Math.hypot(s.x - m.x, s.z - m.z) <= Math.min(out, SCAN_RANGE[s.kind] ?? 0);

/** Advance every working Scanner's sweep by `dt` seconds, marking what it passes over as found. */
export function stepScanners(w: ScanWorld, dt: number): void {
  for (const m of w.machines) {
    if (!isScanner(m) || !m.working) continue;
    // a finished sweep keeps marking, so a Scanner already standing finds caches a later update buried nearby
    m.progress = Math.min(SCAN_SECONDS, (m.progress ?? 0) + dt);
    const out = sweepRadius(m);
    for (const s of cacheSites(w.seed)) {
      if (!inReach(m, s, out) || w.collected.includes(s.id)) continue;
      const found = (w.scanned ??= []);
      if (!found.includes(s.id)) found.push(s.id);
    }
  }
}

export interface ScanHit {
  kind: 'dust_mound' | 'field_locker' | 'seed_box';
  /** index into DIRECTIONS */
  dir: number;
  /** index into SCAN_BANDS */
  band: number;
}

/** What this Scanner's screen shows: found, still unopened caches in its range, nearest band first. */
export function scanReport(w: ScanWorld, m: Machine): ScanHit[] {
  const found = new Set(w.scanned ?? []);
  const out: ScanHit[] = [];
  for (const s of cacheSites(w.seed)) {
    if (!found.has(s.id) || w.collected.includes(s.id) || !inReach(m, s, SCAN_MAX)) continue;
    const dx = s.x - m.x;
    const dz = s.z - m.z;
    // clockwise from north; north is -z, east is +x (sim/beacons.ts headingDeg)
    const deg = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
    const d = Math.hypot(dx, dz);
    out.push({
      kind: s.kind as ScanHit['kind'],
      dir: Math.round(deg / 45) % 8,
      band: SCAN_BANDS.findIndex((b) => d <= b),
    });
  }
  return out.sort((a, b) => a.band - b.band || a.dir - b.dir);
}

/** "0 to 50 m" for a band index. */
export const bandLabel = (i: number): string => `${i ? SCAN_BANDS[i - 1] : 0} to ${SCAN_BANDS[i]} m`;
