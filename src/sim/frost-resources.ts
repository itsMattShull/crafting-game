/**
 * Frost Spine's own ground finds (Emberstone, Frost Lichen, Ice Core, Titanium Ore), owned by the cold and
 * materials work. `resourceNodes` calls this for every chunk of the zone, after the basic scrap, clay, alloy,
 * silica and water crystals. Keys must end `<prefix><cx>_<cz>_<i>` with a letter prefix other than `r` and `s`
 * (for example `e3_-2_0`), so `findResource` can find the chunk again.
 */
import type { ResourceNode } from './resources';

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- a stub until the frost materials exist
export function frostExtraNodes(_cx: number, _cz: number, _seed: number): ResourceNode[] {
  return [];
}
