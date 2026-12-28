/**
 * The Vitality Index (Vi): how alive a zone is. Each zone has its own, counted from 0 (Matt, 2026-12-25). Vi is the sum of four factors, air, water, soil and life,
 * and each grows only from working machines (Matt, 2026-12-17: progress comes from what the player builds, not
 * from time). A full zone restore takes about 9 hours with a machine built every 9 minutes (rates doubled twice,
 * Matt, 2026-12-27): early machines add a few Vi per second, the biggest terraformers over a hundred.
 */
import { MACHINE_DATA } from './machine-defs';
import type { Machine } from './machines';
import { ZONES, activeZone } from './zone';

export type Factor = 'air' | 'water' | 'soil' | 'life';
export const FACTORS: readonly Factor[] = ['air', 'water', 'soil', 'life'];
export const FACTOR_LABEL: Record<Factor, string> = {
  air: 'Air',
  water: 'Water',
  soil: 'Soil',
  life: 'Life',
};
export type Factors = Record<Factor, number>;
export const zeroFactors = (): Factors => ({ air: 0, water: 0, soil: 0, life: 0 });

/** Vi when the Dust Basin is fully restored. */
export const BASIN_VI = 25_000_000;
/** Visual restoration curve: terraform = (Vi / BASIN_VI) ^ VISUAL_POWER, so the first gains show early. */
export const VISUAL_POWER = 0.4;

type Rates = Partial<Factors>;
/** Vi per second a working machine adds to each factor, by family and level (index = level - 1). */
const FAMILY_RATES: Record<string, Rates[]> = {
  grass: [{ soil: 2 }, { soil: 4.4 }, { soil: 8.8 }, { soil: 16 }, { soil: 24 }],
  flower: [{ life: 3.6 }, { life: 8 }, { life: 15.2 }, { life: 26 }, { life: 40 }],
  // the Drowned City: pumping the flood away
  drain_pump: [
    { water: 9.6, soil: 4.8 },
    { water: 14.4, soil: 7.2 },
  ],
  // turning the ground over as it digs
  extractor: [{ soil: 1.2 }, { soil: 2.4 }, { soil: 4.8 }],
  breather: [{ air: 3.2 }],
  water_condenser: [{ water: 2.4 }],
  well_pump: [{ water: 7.2 }],
  // Frost Spine: melts the snow beside a heater
  melt_tower: [{ water: 16 }],
  compost_bin: [{ soil: 0.8 }],
  grow_cell: [{ life: 1.2 }],
  grow_cell_mk2: [{ life: 3.2 }],
  farm_plot: [{ life: 6.4 }],
  algae_tower: [{ air: 9.6 }, { air: 14.4 }],
  fungal_bed: [{ soil: 7.2, life: 2.4 }],
  sapling_nursery: [{ life: 9.6, air: 6.4 }],
  pollinator_hive: [{ life: 20 }],
  animal_habitat: [{ life: 12 }, { life: 20 }, { life: 16 }, { life: 28 }, { life: 24 }, { life: 24 }],
  mineral_spreader: [{ soil: 12.8 }],
  cloud_seeder: [{ water: 36 }],
  weather_engine: [{ water: 64, air: 64 }],
};

/** What one working machine of this type adds per second. Empty for machines that do not restore anything. */
export function machineRates(type: string): Rates {
  const d = MACHINE_DATA[type];
  const list = d && FAMILY_RATES[d.family];
  if (!list) return {};
  return list[Math.min(list.length, Math.max(1, d.level || 1)) - 1];
}

/** Total Vi per second per factor from the working machines. */
export function factorRates(machines: readonly Machine[]): Factors {
  const out = zeroFactors();
  for (const m of machines) {
    if (!m.working) continue;
    const r = machineRates(m.type);
    for (const k of FACTORS) out[k] += r[k] ?? 0;
  }
  return out;
}

export const viTotal = (f: Factors): number => f.air + f.water + f.soil + f.life;

/** Vi gained per second right now (0 once the basin is fully restored). */
export function viPerSecond(machines: readonly Machine[], vi = 0): number {
  if (vi >= zoneFullVi()) return 0;
  return viTotal(factorRates(machines));
}

/** Vi at which the zone the player is in is fully restored. */
export const zoneFullVi = (): number => ZONES[activeZone()].fullVi;
export const terraformFromVi = (vi: number): number =>
  Math.min(1, Math.pow(Math.max(0, vi) / zoneFullVi(), VISUAL_POWER));
export const viFromTerraform = (t: number): number =>
  zoneFullVi() * Math.pow(Math.min(1, Math.max(0, t)), 1 / VISUAL_POWER);
/** Factors for a given restoration (dev slider, older saves): split evenly. */
export function factorsForTerraform(t: number): Factors {
  const each = viFromTerraform(t) / 4;
  return { air: each, water: each, soil: each, life: each };
}

const TIERS = ['Vi', 'kVi', 'MVi', 'GVi', 'TVi', 'PVi'];
/**
 * Up to three digits, a dot and two decimals, then the next unit: 999.99 Vi, then 1.00 kVi ... 999.99 kVi, 1.00 MVi.
 */
export function formatVi(v: number): string {
  let x = Math.max(0, v);
  let t = 0;
  // round first so 999.996 shows as 1.00 kVi, not 1000.00 Vi
  while (t < TIERS.length - 1 && Math.round(x * 100) / 100 >= 1000) {
    x /= 1000;
    t++;
  }
  return `${x.toFixed(2)} ${TIERS[t]}`;
}
