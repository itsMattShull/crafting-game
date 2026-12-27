/**
 * Beacons and the Compass (Matt, 2026-12-24). A beacon is a cheap post the player builds, names and colours; it needs
 * no power. Worn, the Compass gear shows a heading strip at the top of the view with markers for home (the Vault),
 * landmarks the player has already reached, their beacons and any bag they dropped. Unvisited places, caches and
 * Warden log sites are never marked: finding those stays the Scanner's and the notes' job.
 *
 * Pure data and maths: the HUD (ui/compass.ts) and the light columns (render/beacons.ts) read from here.
 */
import { LANDMARKS, landmarksOf, type LandmarkId } from './landmark-data';
import { activeZone } from './zone';
import type { Machine } from './machines';

export const BEACON_TYPE = 'beacon';
export const isBeacon = (m: Pick<Machine, 'type'>): boolean => m.type === BEACON_TYPE;

/** The eight beacon colours, in picker order. */
export const BEACON_COLORS: readonly { name: string; hex: string }[] = [
  { name: 'Amber', hex: '#ffb347' },
  { name: 'Red', hex: '#ff5f57' },
  { name: 'Pink', hex: '#ff7fd0' },
  { name: 'Violet', hex: '#a98bff' },
  { name: 'Blue', hex: '#5aa8ff' },
  { name: 'Cyan', hex: '#4fe3e0' },
  { name: 'Green', hex: '#7fe36a' },
  { name: 'White', hex: '#f4f1e8' },
];
export const BEACON_NAME_MAX = 24;

/** A beacon's colour index, valid even for an older or odd save. */
export function beaconColor(m: Pick<Machine, 'color'>): number {
  const c = m.color ?? 0;
  return Number.isInteger(c) && c >= 0 && c < BEACON_COLORS.length ? c : 0;
}

/** A beacon's name ("Beacon 3" until the player names it). */
export function beaconName(m: Pick<Machine, 'id' | 'label'>, machines?: readonly Machine[]): string {
  if (m.label) return m.label;
  const n = machines ? machines.filter(isBeacon).findIndex((x) => x.id === m.id) + 1 : 0;
  return n > 0 ? `Beacon ${n}` : 'Beacon';
}

/** Trim, collapse spaces and cut a typed name to size; empty means "use the default name". */
export function cleanBeaconName(s: string): string {
  const printable = [...s.replace(/\s+/g, ' ')]
    .filter((c) => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127)
    .join('');
  return printable.trim().slice(0, BEACON_NAME_MAX).trim();
}

/** Colour for a newly built beacon: the first one not used yet, so a few beacons come out different. */
export function nextBeaconColor(machines: readonly Machine[]): number {
  const used = new Set(machines.filter(isBeacon).map(beaconColor));
  for (let i = 0; i < BEACON_COLORS.length; i++) if (!used.has(i)) return i;
  return machines.filter(isBeacon).length % BEACON_COLORS.length;
}

/** Beacon names show once the player is this close (metres); further off only the coloured shape does. */
export const NAME_RADIUS = 60;

export type MarkerKind = 'home' | 'landmark' | 'beacon' | 'bag';

export interface Marker {
  kind: MarkerKind;
  /** stable key for the HUD (`home`, `lm:lantern`, `beacon:12`, `bag:3`) */
  key: string;
  x: number;
  y?: number;
  z: number;
  label: string;
  /** css colour */
  color: string;
}

export const LANDMARK_LABELS: Record<LandmarkId, string> = {
  vault: 'Vault Nine',
  annex: 'Vault Annex',
  lantern: 'The Lantern',
  pumphouse: 'The Pumphouse',
  bone_orchard: 'The Bone Orchard',
  launch_platform: 'The Launch Platform',
  mast_station: 'Mast Station',
  lock_works: 'The Lock and Engine Works',
  sea_barrier: 'The Sea Barrier',
  icebreaker: 'The Icebreaker',
  saltfall: 'Saltfall',
  road_bridge: 'The Road Bridge',
  glacier_camp: 'The Glacier Camp',
  high_camp: 'High Camp',
  ferry_terminal: 'The Ferry Terminal',
  lowmarket: 'Lowmarket',
  glasshouse: 'Glasshouse Hill',
  exchange: 'The Exchange',
  central_station: 'Central Station',
  twin_towers: 'The Twin Towers',
  gatehouse: 'The Gatehouse at the Locks',
  signal_tower: 'The Signal Tower',
};

/** Dust Basin landmarks that count as places to reach (the Annex is part of the Vault). */
export const REACHABLE_LANDMARKS = LANDMARKS.filter((l) => l.id !== 'vault' && !l.sameAs);
/** The same for the zone the player is in. */
export const reachableLandmarks = () => {
  const zone = activeZone();
  return zone === 'basin' ? REACHABLE_LANDMARKS : landmarksOf(zone).filter((l) => !l.sameAs && !l.minor);
};

/** What the compass strip marks for a world (the caller checks that the Compass is worn). */
export function compassMarkers(w: {
  machines: readonly Machine[];
  visited?: readonly string[];
  bags?: readonly { id: number; x: number; y?: number; z: number }[];
}): Marker[] {
  const home = activeZone() === 'basin' ? 'Home: Vault Nine' : 'Home: the Seed Ark';
  const out: Marker[] = [{ kind: 'home', key: 'home', x: 0, z: 0, label: home, color: '#f3d98b' }];
  for (const l of reachableLandmarks())
    if ((w.visited ?? []).includes(l.id))
      out.push({
        kind: 'landmark',
        key: `lm:${l.id}`,
        x: l.mark?.[0] ?? l.x,
        z: l.mark?.[1] ?? l.z,
        label: LANDMARK_LABELS[l.id],
        color: '#d9e6e2',
      });
  for (const m of w.machines)
    if (isBeacon(m))
      out.push({
        kind: 'beacon',
        key: `beacon:${m.id}`,
        x: m.x,
        y: m.y,
        z: m.z,
        label: beaconName(m, w.machines),
        color: BEACON_COLORS[beaconColor(m)].hex,
      });
  for (const b of w.bags ?? [])
    out.push({
      kind: 'bag',
      key: `bag:${b.id}`,
      x: b.x,
      y: b.y,
      z: b.z,
      label: 'Your dropped bag',
      color: '#ffa83a',
    });
  return out;
}

/**
 * Bearing of (x, z) from the player relative to where they look, in radians: 0 straight ahead, positive to the
 * right. `yaw` is the camera yaw (three.js: 0 looks down -z).
 */
export function relBearing(px: number, pz: number, yaw: number, x: number, z: number): number {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const dx = x - px;
  const dz = z - pz;
  return Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
}

/** Compass heading the camera faces, degrees 0..360 clockwise from north (north is -z, east is +x). */
export function headingDeg(yaw: number): number {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const h = (Math.atan2(fx, -fz) * 180) / Math.PI;
  return (h + 360) % 360;
}

/** "45 m", "1.2 km". */
export function formatDist(d: number): string {
  return d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.max(1, Math.round(d))} m`;
}
