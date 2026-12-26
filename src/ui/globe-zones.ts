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

/** Unit vector of a zone's centre on the unturned planet (y up, +z toward the camera). */
export function zoneDirection(z: GlobeZone): [number, number, number] {
  const lat = (z.lat * Math.PI) / 180;
  const lon = (z.lon * Math.PI) / 180;
  return [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
}
