/**
 * Zone energy budget (Matt, 2026-12-17). Power is never stored or carried along cables: every generator placed in
 * a zone raises that zone's budget, and every working machine costs part of it. If the machines together cost more
 * than the budget, ALL of them stop until the player builds more generators or takes machines away.
 * Benches, storage, screens and building pieces cost nothing.
 */
import { MACHINE_DATA } from './machine-defs';
import type { Machine } from './machines';

/**
 * Generator ladder: level 1..7 over the whole game. Only the first two can be built in the Dust Basin; the rest
 * unlock in later zones.
 */
export const GENERATORS: { type: string; kw: number }[] = [
  { type: 'solar_panel', kw: 10 },
  { type: 'solar_cell_array', kw: 32 },
  { type: 'wind_turbine', kw: 80 },
  { type: 'biomass_burner', kw: 180 },
  { type: 'hydro_wheel', kw: 400 },
  { type: 'geothermal_plant', kw: 850 },
  { type: 'fuel_cell_stack', kw: 1800 },
];
/** Generator levels that can be built in the Dust Basin. */
export const BASIN_GENERATOR_LEVELS = 2;
export const GENERATOR_LEVEL: Record<string, number> = Object.fromEntries(
  GENERATORS.map((g, i) => [g.type, i + 1]),
);
/** Old power-network pieces: no longer built (no storage, no cables), kept only so older saves still load. */
export const RETIRED_MACHINES: ReadonlySet<string> = new Set(['battery', 'lithium_battery', 'pylon']);

/** kW each machine type costs while it runs, by family and level (index = level - 1). */
const FAMILY_KW: Record<string, number[]> = {
  grass: [2, 4, 7, 12, 19],
  flower: [3, 6, 10, 16, 25],
  drain_pump: [6, 9],
  extractor: [3, 5, 8],
  water_condenser: [3],
  destroyer: [2],
  well_pump: [6],
  assembler: [6],
  drone_dock: [8, 12],
  compost_bin: [1, 2],
  grow_cell: [2],
  grow_cell_mk2: [3],
  farm_plot: [4],
  algae_tower: [5, 8],
  fungal_bed: [4],
  sapling_nursery: [6],
  pollinator_hive: [5],
  animal_habitat: [5, 5, 0, 5, 0, 0],
  breather: [4],
  mineral_spreader: [7],
  cloud_seeder: [14],
  weather_engine: [30],
  terra_scanner: [5],
  // Frost Spine (Matt, 2026-12-25): the Ember Stove burns Emberstone and needs none; an overload takes the other
  // heaters down with everything else
  radiant_heater: [4],
  thermal_tower: [10],
  thaw_engine: [20],
  core_drill: [5],
  melt_tower: [4],
  // lamps (Matt, 2026-12-24); a lamp switched off with E draws nothing
  wall_lamp: [1],
  floor_lamp: [1],
  light_post: [2],
};

/** kW a generator adds to the budget (0 for anything else). */
export function energyMade(type: string): number {
  // the Tide Wheel is the Hydro Wheel's equal (the Drowned City)
  const l = GENERATOR_LEVEL[type === 'tide_wheel' ? 'hydro_wheel' : type];
  return l ? GENERATORS[l - 1].kw : 0;
}
/** kW a machine costs while running (0 for generators, benches, storage and screens). */
export function energyCost(type: string): number {
  const d = MACHINE_DATA[type];
  if (!d) return 0;
  const list = FAMILY_KW[d.family];
  if (!list) return 0;
  return list[Math.min(list.length, Math.max(1, d.level || 1)) - 1];
}
export const usesEnergy = (type: string) => energyCost(type) > 0;

export interface PowerState {
  /** kW from every generator in the zone */
  budget: number;
  /** kW the zone's machines would draw */
  use: number;
  /** false when use exceeds budget: then every machine is off */
  ok: boolean;
}

export function powerState(machines: readonly Machine[]): PowerState {
  let budget = 0;
  let use = 0;
  for (const m of machines) {
    budget += energyMade(m.type);
    if (!m.off) use += energyCost(m.type);
  }
  return { budget, use, ok: use <= budget + 1e-9 };
}

/** Switch every energy-using machine on or off to match the budget. Returns the power state. */
export function applyPower(machines: Machine[]): PowerState {
  const p = powerState(machines);
  for (const m of machines) m.working = usesEnergy(m.type) ? p.ok && !m.off : true;
  return p;
}

/** "12 kW" style label. */
export const formatKw = (kw: number) => `${Math.round(kw * 10) / 10} kW`;
