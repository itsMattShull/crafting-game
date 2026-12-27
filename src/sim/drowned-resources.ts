/**
 * The Drowned City's own ground finds (Float Foam, Copper Cable, Latex, Memory Core), owned by the water, boats and
 * gear work. `resourceNodes` calls this for every chunk of the zone, after the basic scrap, clay, alloy, silica and
 * water crystals (which lie only on dry ground). Roofs: `drownedCity(seed).shells` (sim/drowned-city.ts).
 */
import type { ResourceNode } from './resources';

export function drownedExtraNodes(cx: number, cz: number, seed: number): ResourceNode[] {
  void [cx, cz, seed];
  return [];
}
