/**
 * "New blueprint unlocked" card: when the basin's Vi passes an unlock threshold, a card slides in at the right of
 * the screen naming each blueprint that just became buildable (picture, name, level, build-menu group) and how to
 * open the build menu. It stays about 8 seconds and fades out. Its clock stops while a menu or the pause screen
 * is up (the card is hidden then), so it is never missed. A second threshold passed while it shows adds its
 * blueprints to the same card and restarts the clock.
 */
import { recipeIcon } from '../render/icons';
import { formatVi } from '../sim/vitality';
import type { Recipe } from '../sim/recipes';

/** Seconds the card stays fully on screen. */
export const UNLOCK_SHOW_S = 8;
/** At most this many rows; the rest are summed up on one line. */
const MAX_ROWS = 6;

export interface UnlockPopup {
  /** Announce blueprints unlocked on reaching `vi`. */
  show(recipes: Recipe[], vi: number): void;
  /** Advance the card's clock; `hold` (a menu or pause is open) stops it. */
  update(dt: number, hold: boolean): void;
  readonly isShowing: boolean;
}

export function createUnlockPopup(): UnlockPopup {
  const el = document.createElement('div');
  el.id = 'unlock-pop';
  el.innerHTML = `<div class="up-head"><span class="up-spark"></span><span class="up-title"></span></div>
    <div class="up-vi"></div><ul class="up-list"></ul><div class="up-foot">Press <kbd>Q</kbd> to open the build menu</div>`;
  document.body.appendChild(el);
  const title = el.querySelector('.up-title') as HTMLElement;
  const viEl = el.querySelector('.up-vi') as HTMLElement;
  const list = el.querySelector('.up-list') as HTMLElement;

  let shown: Recipe[] = [];
  let left = 0;

  const render = (vi: number) => {
    title.textContent =
      shown.length === 1 ? 'New blueprint unlocked' : `${shown.length} new blueprints unlocked`;
    viEl.textContent = `The basin reached ${formatVi(vi)}`;
    list.replaceChildren();
    for (const r of shown.slice(0, MAX_ROWS)) {
      const li = document.createElement('li');
      const img = document.createElement('img');
      img.alt = '';
      img.draggable = false;
      recipeIcon(r.kind, r.type)
        .then((url) => (img.src = url))
        .catch(() => img.remove());
      const txt = document.createElement('div');
      txt.className = 'up-txt';
      const nm = document.createElement('b');
      nm.textContent = r.label;
      const sub = document.createElement('span');
      sub.textContent = r.levels > 1 ? `Level ${r.level} · ${r.group}` : r.group;
      txt.append(nm, sub);
      li.append(img, txt);
      list.appendChild(li);
    }
    if (shown.length > MAX_ROWS) {
      const more = document.createElement('li');
      more.className = 'up-more';
      more.textContent = `and ${shown.length - MAX_ROWS} more in the build menu`;
      list.appendChild(more);
    }
  };

  return {
    show(recipes, vi) {
      if (!recipes.length) return;
      const fresh = recipes.filter((r) => !shown.some((s) => s.key === r.key));
      shown = left > 0 ? [...shown, ...fresh] : recipes.slice();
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
      }
    },
    get isShowing() {
      return left > 0;
    },
  };
}
