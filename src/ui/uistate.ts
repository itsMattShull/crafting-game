/**
 * Shared UI state. Every overlay (start menu, pause menu, backpack, build menu) registers here so other
 * systems can ask "is a menu open?" without knowing about each menu.
 *
 *  - `openMenu(id)` / `closeMenu(id)`: a menu is open. Sets `body.ui-modal` (CSS hides HUD meters with it).
 *  - `setPaused(true)`: the Esc menu is open; simulation, physics, timers and audio must freeze.
 *    Sets `body.paused`. Subscribe with `onPauseChange` (audio suspends there).
 */
const menus = new Set<string>();
let paused = false;
const menuListeners = new Set<() => void>();
const pauseListeners = new Set<(p: boolean) => void>();

function sync() {
  document.body.classList.toggle('ui-modal', menus.size > 0);
  document.body.classList.toggle('paused', paused);
}

export function openMenu(id: string): void {
  if (menus.has(id)) return;
  menus.add(id);
  sync();
  menuListeners.forEach((fn) => fn());
}
export function closeMenu(id: string): void {
  if (!menus.delete(id)) return;
  sync();
  menuListeners.forEach((fn) => fn());
}
export const isMenuOpen = (id?: string): boolean => (id ? menus.has(id) : menus.size > 0);
export function onMenuChange(cb: () => void): () => void {
  menuListeners.add(cb);
  return () => menuListeners.delete(cb);
}

export const isPaused = (): boolean => paused;
export function setPaused(p: boolean): void {
  if (p === paused) return;
  paused = p;
  sync();
  pauseListeners.forEach((fn) => fn(p));
}
export function onPauseChange(cb: (p: boolean) => void): () => void {
  pauseListeners.add(cb);
  return () => pauseListeners.delete(cb);
}
