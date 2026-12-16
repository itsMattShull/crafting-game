/** Resource items the player carries and spends. Pure data. */
export type ItemId =
  'scrap' | 'alloy' | 'silica' | 'clay' | 'fiber' | 'cell' | 'circuit' | 'polymer' | 'seed';

export interface ItemDef {
  label: string;
  /** hex colour used for icons and bars */
  color: string;
  /** one-letter glyph drawn in the icon */
  glyph: string;
}

export const ITEMS: Record<ItemId, ItemDef> = {
  scrap: { label: 'Scrap Metal', color: '#9aa3ab', glyph: 'Fe' },
  alloy: { label: 'Salvaged Alloy', color: '#d6a35c', glyph: 'Al' },
  silica: { label: 'Dust Silica', color: '#d9c7a0', glyph: 'Si' },
  clay: { label: 'Clay', color: '#c0694a', glyph: 'Cl' },
  fiber: { label: 'Plant Fiber', color: '#79b85a', glyph: 'Fb' },
  cell: { label: 'Power Cell', color: '#5ad1e6', glyph: 'Pc' },
  circuit: { label: 'Circuit Board', color: '#3fa56a', glyph: 'Cb' },
  polymer: { label: 'Polymer', color: '#c98bd6', glyph: 'Po' },
  seed: { label: 'Seeds', color: '#e3c35b', glyph: 'Sd' },
};
export const ITEM_ORDER = Object.keys(ITEMS) as ItemId[];

export type Items = Record<string, number>;

/** What the player starts with, found in the vault's supply lockers. */
export function starterItems(): Items {
  return { scrap: 90, alloy: 24, silica: 40, clay: 24, fiber: 24, cell: 8, circuit: 8, polymer: 12, seed: 6 };
}
