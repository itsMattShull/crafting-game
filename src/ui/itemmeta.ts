/** Display info (name, description, colour, kind) for anything that can sit in the backpack. */
import { GEAR } from '../data/gear';
import { ITEMS, TOOL_UPGRADES, type ItemId } from '../sim/items';
import { CONSUMABLES } from '../sim/survival';

export type ItemKind = 'upgrade' | 'gear' | 'consumable' | 'resource';
export interface ItemMeta {
  id: string;
  label: string;
  desc: string;
  color: string;
  kind: ItemKind;
}

const KNOWN: Record<string, { label: string; desc: string; color: string }> = {
  water_flask: {
    label: 'Water Flask',
    desc: 'Clean drinking water, from a Water Condenser or melted down from water crystals at a Workbench. Use it to restore 40 water.',
    color: '#5fb7e5',
  },
  berry: {
    label: 'Berries',
    desc: 'Sweet, tart and hardy. Restores 15 health and a little water.',
    color: '#b0396b',
  },
  potato: { label: 'Potatoes', desc: 'Dense and filling. Restores 30 health.', color: '#c9a35e' },
  gourd: { label: 'Gourds', desc: 'Juicy flesh. Restores 20 health and 15 water.', color: '#d98f2b' },
  honey_tart: {
    label: 'Honey Berry Tart',
    desc: 'A crisp tart of berries glazed with honey, cooked at the Kitchen. Restores 45 health and 10 water, and leaves you Well Fed: health drains half as fast for 10 minutes.',
    color: '#c2415f',
  },
  roast_potatoes: {
    label: 'Honey-Roast Potatoes',
    desc: 'Golden potatoes roasted in honey, cooked at the Kitchen. Restores 70 health and leaves you Well Fed: health drains half as fast for 10 minutes.',
    color: '#d9a441',
  },
  stuffed_gourd: {
    label: 'Stuffed Gourd',
    desc: 'A baked gourd filled with honeyed potato, cooked at the Kitchen. Restores 60 health and 30 water, and leaves you Well Fed: health drains half as fast for 10 minutes.',
    color: '#e0782a',
  },
  fried_eggs: {
    label: 'Fried Eggs',
    desc: 'Two eggs fried crisp at the edges in a cast-iron pan, cooked at the Kitchen. Restores 50 health.',
    color: '#e8b53c',
  },
  egg_hash: {
    label: 'Potato & Egg Hash',
    desc: 'Crisp potato cubes with a fried egg on top, cooked at the Kitchen. Restores 85 health and a little water.',
    color: '#c7782e',
  },
  egg_custard: {
    label: 'Honey Egg Custard',
    desc: 'A baked custard of egg and honey topped with berries, cooked at the Kitchen. Restores 55 health and 15 water, and leaves you Well Fed: health drains half as fast for 10 minutes.',
    color: '#e9cf7a',
  },
  lichen_broth: {
    label: 'Lichen Broth',
    desc: 'A steaming broth of frost lichen from the Kitchen. Takes 50 off the hazard meter (the cold, in Frost Spine) and restores 20 health and 15 water.',
    color: '#6fc1a8',
  },
  rinse_tonic: {
    label: 'Rinse Tonic',
    desc: 'An algae rinse from a Science Bench. Washes the floodwater off: takes 50 off the hazard meter and restores 20 health.',
    color: '#3fc6b4',
  },
  oxygen_canister: {
    label: 'Oxygen Canister',
    desc: 'A sealed canister of breathable air. Use it to restore 60 air.',
    color: '#8cd3f0',
  },
  medkit: {
    label: 'Med Kit',
    desc: 'Restores 50 health and flushes some contamination.',
    color: '#d9534f',
  },
};

const ITEM_DESC: Record<string, string> = {
  emberstone:
    'A warm orange crystal that glows through the snow. Every heater is built round it. Common on the shore and round the harbour of Frost Spine.',
  frost_lichen:
    'Teal and silver growth that clings to rocks in the cold. On the shore and round Saltfall, the old fishing town.',
  ice_core:
    'A clear blue cylinder of old glacier ice, pulled by a Core Drill on the glacier. The bigger heaters need it; use one to drink it (50 water).',
  float_foam:
    'Blocks of old closed-cell float foam: what keeps a Raft, a Float Deck and a Drain Pump up. On the Lowmarket roofs and round the Ferry Terminal.',
  copper_cable:
    'Heavy copper cable in a green jacket. Washes out in the Lowmarket streets when the tide is low. The Skiff and the power and drain machines need it.',
  latex:
    'Soft cream lumps tapped by the old rubber trees on Glasshouse Hill. Dive gear, dry suits and the Air Bell are made with it.',
  memory_core:
    'A small block of the old city’s memory, still glowing blue-violet. Found deep downtown, on the Central Station platforms and in the Exchange vault.',
  titanium:
    'Bright silver-violet ore, found only round High Camp. The top heaters and the Thermal Lining Mk2 need it.',
  alloy:
    'A light, strong metal. Found now and then on the ground, or made at a Workbench from dust silica and scrap metal.',
  drone: 'A spare mechanical dragonfly. Open a Drone Dock and add it: a dock holds up to 25.',
  fiber: 'Tough plant fiber, cut from Grass Spreader grass with the Shovel. Feeds the Compost Bin.',
  seed: 'Grows Berries: with compost in a Grow Cell, with Fertilizer in a Grow Cell Mk2, or on its own in a Farm Plot. The most common seed to find in caches and cut grass.',
  potato_seed:
    'Grows Potatoes: with compost in a Grow Cell, with Fertilizer in a Grow Cell Mk2, or on its own in a Farm Plot. Harder to find than Berry Seeds.',
  gourd_seed:
    'Grows Gourds: with compost in a Grow Cell, with Fertilizer in a Grow Cell Mk2, or on its own in a Farm Plot. The rarest seed.',
  compost:
    'Rich soil from the Compost Bin. A Grow Cell needs one with every seed, and the Science Bench mixes it into Fertilizer.',
  algae:
    'Wet, green-teal algae grown by an Algae Tower. Take it out of the tower; a Science Bench cultures it into Bacteria.',
  bacteria:
    'A living culture grown from Algae and clean water at a Science Bench. Mix it with plant fiber and compost into Fertilizer.',
  fertilizer:
    'Rich, living Fertilizer from a Science Bench. The Grow Cell Mk2 needs one with every seed instead of compost, and building a Farm Plot takes four.',
  honey:
    'A jar of wildflower honey from a Pollinator Hive. Cook it with berries, potatoes or gourds at a Kitchen for food that fills you up more.',
  egg: 'Fresh eggs from the hens of a Hen Coop. Cook them at a Kitchen: Fried Eggs, Potato & Egg Hash or Honey Egg Custard.',
  feather:
    'A russet hen feather from a Hen Coop. Light and warm: with Wool they make the warmest Thermal Lining.',
  wool: 'Soft, warm wool sheared from a Puffram at a Shearing Shed. Makes a Fleece Rug and the warmest Thermal Lining.',
  sea_glass:
    'Frosted glass worn smooth by a sea that dried up long ago. Found only around the Lantern, or dug by an Extractor standing near it. The Water Condenser and later machines need it.',
  cobalt:
    'Blue-black ore the old pumps drew up from deep under the dam, left frozen into the ground around the Pumphouse. Found only there, or dug by an Extractor standing near it. The Destroyer and later machines need it.',
};

const prettify = (id: string) =>
  id
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();

function hashColor(id: string): string {
  let h = 0;
  for (const c of id) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
  return `hsl(${Math.abs(h) % 360} 38% 58%)`;
}

export function itemMeta(id: string): ItemMeta {
  const g = GEAR[id];
  if (g) return { id, label: g.label, desc: g.desc, color: g.color, kind: 'gear' };
  const up = TOOL_UPGRADES[id];
  if (up) return { id, label: up.label, desc: up.desc, color: up.color, kind: 'upgrade' };
  const it = ITEMS[id as ItemId];
  if (it)
    return {
      id,
      label: it.label,
      desc: ITEM_DESC[id] ?? 'A raw material. Used for building and crafting.',
      color: it.color,
      kind: 'resource',
    };
  const k = KNOWN[id];
  const kind: ItemKind = id in CONSUMABLES ? 'consumable' : 'resource';
  if (k) return { id, ...k, kind };
  return {
    id,
    label: prettify(id),
    desc: 'A raw material. Used for building and crafting.',
    color: hashColor(id),
    kind,
  };
}
