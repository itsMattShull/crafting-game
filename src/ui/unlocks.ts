/**
 * "New blueprint unlocked" card: when the basin's Vi passes an unlock threshold, a card slides in at the right of
 * the screen naming each blueprint that just became buildable (picture, name, level, build-menu group) and how to
 * open the build menu. It stays about 8 seconds and fades out. Its clock stops while a menu or the pause screen
 * is up (the card is hidden then), so it is never missed. A second threshold passed while it shows adds its
 * blueprints to the same card and restarts the clock.
 */
import { itemIcon, recipeIcon } from '../render/icons';
import { TOOL_UPGRADES, type CraftRecipe } from '../sim/items';
import { itemMeta } from './itemmeta';
import { formatVi } from '../sim/vitality';
import type { Recipe } from '../sim/recipes';
import { ZONES, activeZone, isBasin } from '../sim/zone';

/** Seconds the card stays fully on screen. */
export const UNLOCK_SHOW_S = 8;
/** At most this many rows; the rest are summed up on one line. */
const MAX_ROWS = 6;

const STATION_NAME: Record<CraftRecipe['station'], string> = {
  workbench: 'Workbench',
  menders_bench: "Mender's Bench",
  kitchen: 'Kitchen',
  science_bench: 'Science Bench',
};
const station = (c: CraftRecipe) => STATION_NAME[c.station];

export interface UnlockPopup {
  /** Announce blueprints (and bench recipes, such as gear and tool upgrades) unlocked on reaching `vi`. */
  show(recipes: Recipe[], vi: number, crafts?: CraftRecipe[]): void;
  /** Advance the card's clock; `hold` (a menu or pause is open) stops it. */
  update(dt: number, hold: boolean): void;
  readonly isShowing: boolean;
}

export function createUnlockPopup(): UnlockPopup {
  const el = document.createElement('div');
  el.id = 'unlock-pop';
  el.innerHTML = `<div class="up-head"><span class="up-spark"></span><span class="up-title"></span></div>
    <div class="up-vi"></div><ul class="up-list"></ul><div class="up-foot"></div>`;
  document.body.appendChild(el);
  const title = el.querySelector('.up-title') as HTMLElement;
  const viEl = el.querySelector('.up-vi') as HTMLElement;
  const list = el.querySelector('.up-list') as HTMLElement;
  const foot = el.querySelector('.up-foot') as HTMLElement;

  let shown: Recipe[] = [];
  let crafted: CraftRecipe[] = [];
  let left = 0;

  const row = (label: string, sub: string, icon: Promise<string> | string | null) => {
    const li = document.createElement('li');
    const img = document.createElement('img');
    img.alt = '';
    img.draggable = false;
    if (typeof icon === 'string') img.src = icon;
    else if (icon) icon.then((url) => (img.src = url)).catch(() => img.remove());
    else img.style.visibility = 'hidden';
    const txt = document.createElement('div');
    txt.className = 'up-txt';
    const nm = document.createElement('b');
    nm.textContent = label;
    const s = document.createElement('span');
    s.textContent = sub;
    txt.append(nm, s);
    li.append(img, txt);
    return li;
  };

  const render = (vi: number) => {
    const n = shown.length + crafted.length;
    title.textContent = n === 1 ? 'New blueprint unlocked' : `${n} new blueprints unlocked`;
    viEl.textContent = `${isBasin() ? 'The basin' : ZONES[activeZone()].name} reached ${formatVi(vi)}`;
    list.replaceChildren();
    let rows = 0;
    for (const r of shown) {
      if (rows++ >= MAX_ROWS) break;
      list.appendChild(
        row(r.label, r.levels > 1 ? `Level ${r.level} · ${r.group}` : r.group, recipeIcon(r.kind, r.type)),
      );
    }
    for (const c of crafted) {
      if (rows++ >= MAX_ROWS) break;
      let icon: string | null;
      try {
        icon = itemIcon(c.id);
      } catch {
        icon = null;
      }
      list.appendChild(
        row(
          itemMeta(c.id).label,
          `${TOOL_UPGRADES[c.id] ? 'Tool upgrade' : 'Gear'} · make it at a ${station(c)}`,
          icon,
        ),
      );
    }
    if (n > MAX_ROWS) {
      const more = document.createElement('li');
      more.className = 'up-more';
      more.textContent = `and ${n - MAX_ROWS} more in the build menu`;
      list.appendChild(more);
    }
    foot.innerHTML = shown.length
      ? 'Press <kbd>Q</kbd> to open the build menu'
      : `Make it at a ${station(crafted[0])} (left click one)`;
  };

  return {
    show(recipes, vi, crafts = []) {
      if (!recipes.length && !crafts.length) return;
      const fresh = recipes.filter((r) => !shown.some((s) => s.key === r.key));
      shown = left > 0 ? [...shown, ...fresh] : recipes.slice();
      const freshCrafts = crafts.filter((c) => !crafted.some((s) => s.id === c.id));
      crafted = left > 0 ? [...crafted, ...freshCrafts] : crafts.slice();
      render(vi);
      left = UNLOCK_SHOW_S;
      el.classList.remove('on');
      void el.offsetWidth; // replay the slide-in
      el.classList.add('on');
    },
    update(dt, hold) {
      el.classList.toggle('held', hold);
      if (left <= 0 || hold) return;
      left -= dt;
      if (left <= 0) {
        el.classList.remove('on');
        shown = [];
        crafted = [];
      }
    },
    get isShowing() {
      return left > 0;
    },
  };
}
