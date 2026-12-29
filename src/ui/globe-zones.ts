/**
 * Where each zone sits on the start menu's planet (ui/globe.ts). Ids match the Seed Ark's chart (ui/travel.ts), so
 * a zone added to `ZoneId` under its chart id picks up its progress from the save with no change here. Zones that
 * are not built yet show as untouched dust.
 */
export interface GlobeZone {
  id: string;
  name: string;
  /** degrees; longitude 0 faces the camera when the planet has not turned */
  lat: number;
  lon: number;
}

export const GLOBE_ZONES: readonly GlobeZone[] = [
  { id: 'basin', name: 'Dust Basin', lat: 6, lon: 0 },
  { id: 'frost', name: 'Frost Spine', lat: 48, lon: 58 },
  { id: 'drowned', name: 'Drowned City', lat: 28, lon: 132 },
  { id: 'glass', name: 'Glass Flats', lat: -10, lon: 190 },
  { id: 'rot', name: 'The Rot', lat: -40, lon: 120 },
  { id: 'under', name: 'Underdeep', lat: -38, lon: 46 },
  { id: 'scar', name: 'The Scar', lat: 4, lon: 270 },
];

/**
 * How terraformed the whole planet is, as a whole percentage: every zone on it counts the same, including the ones
 * not built yet, so the number never drops when a zone is added. 0 and 100 are kept for exactly none and all.
 */
export function worldPercent(zones: Partial<Record<string, number>>): number {
  const sum = GLOBE_ZONES.reduce((n, z) => n + Math.min(1, Math.max(0, zones[z.id] ?? 0)), 0);
  if (sum <= 0) return 0;
  return Math.max(1, Math.floor((sum / GLOBE_ZONES.length) * 100));
}

/** Unit vector of a zone's centre on the unturned planet (y up, +z toward the camera). */
export function zoneDirection(z: GlobeZone): [number, number, number] {
  const lat = (z.lat * Math.PI) / 180;
  const lon = (z.lon * Math.PI) / 180;
  return [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
}
