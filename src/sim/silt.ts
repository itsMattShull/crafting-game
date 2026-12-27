/**
 * Newly drained streets are deep silt that slows you until a Grass Spreader covers it (the approved water, boats and
 * gear plan): ground that started under water, now out of it, and not yet under grass.
 */
import { TIDE_RANGE } from './drowned-water';
import type { Machine } from './machines';
import { GRASS_RADIUS } from './production';
import { MACHINE_DATA } from './machine-defs';
import { heightAt } from './terrain';

export const SILT_SPEED = 0.6;

export function inSilt(
  x: number,
  feetY: number,
  z: number,
  level: number,
  seed: number,
  machines: readonly Machine[],
): boolean {
  const ground = heightAt(x, z, seed);
  // only ground that lay under even the lowest tide at the start, is bare now, and is what you are walking on
  if (ground > -TIDE_RANGE - 0.1 || ground < level + 0.02 || Math.abs(feetY - ground) > 0.35) return false;
  return !machines.some((m) => {
    const d = MACHINE_DATA[m.type];
    return d.family === 'grass' && Math.hypot(m.x - x, m.z - z) < GRASS_RADIUS[Math.max(1, d.level) - 1];
  });
}
