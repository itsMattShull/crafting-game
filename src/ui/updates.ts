/**
 * "What's new" on the start menu: one or two plain sentences per update, newest first. The menu shows the latest
 * three. Every change the player can notice adds its line at the top of this list in the same pull request
 * (Matt, 2026-12-23).
 */
export const UPDATES: string[] = [
  'The Water Condenser now fills Water Flasks you can take out. Building it, the Vi and Energy screens, or later machines takes Sea Glass, found only around the Lantern.',
  'Press F with Reclaimer to toggle flashlight.',
  'The Workbench, Compost Bin and Grow Cell now use Storage lockers standing right next to them.',
  'The Workbench makes Salvaged Alloy from 3 scrap metal and 1 dust silica.',
];

export const LATEST_UPDATES = UPDATES.slice(0, 3);
