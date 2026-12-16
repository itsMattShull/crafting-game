/**
 * Shared UI/pause state. Any overlay (backpack, build menu, pause menu, start menu) registers itself here so
 * the HUD can hide, player input can be ignored, and the simulation can pause.
 *
 *   openMenu('backpack') / closeMenu('backpack')   register an open overlay by id
 *   ui.menuOpen                                    true while ANY overlay is open (read-only convenience flag)
 *   isMenuOpen('pause')                            is that particular overlay open
 *   ui.paused / setPaused(bool)                    the simulation is frozen (pause menu, start menu)
 *   onMenuChange(cb)                               notified whenever the open set or paused flag changes
 */
export const ui = { menuOpen: false, paused: false };

const open = new Set<string>();
const listeners: (() => void)[] = [];

function changed() {
  ui.menuOpen = open.size > 0;
  for (const cb of listeners) cb();
}

export function openMenu(id: string): void {
  if (open.has(id)) return;
  open.add(id);
  changed();
}
export function closeMenu(id: string): void {
  if (open.delete(id)) changed();
}
export function isMenuOpen(id?: string): boolean {
  return id === undefined ? open.size > 0 : open.has(id);
}
export function setPaused(p: boolean): void {
  if (ui.paused === p) return;
  ui.paused = p;
  changed();
}
export function isPaused(): boolean {
  return ui.paused;
}
export function onMenuChange(cb: () => void): void {
  listeners.push(cb);
}
