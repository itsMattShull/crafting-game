/**
 * Drag and drop for slot grids (backpack, caches, lockers, machines). Press on a full slot and move a few pixels to
 * pick it up: a copy of the slot follows the mouse and the slot under it lights up; let go over a slot to drop it
 * there. A press that does not move stays a click, so click-to-move keeps working. Slots say where they are with
 * `data-inv` (PACK, a container key, `near` or `gear`) and `data-slot` (index; `data-item` for nearby tiles).
 */

export interface DragRef {
  inv: string;
  slot: number;
  /** the item in the slot (always set for the source) */
  item: string | null;
}

export interface SlotDrag {
  /** Drop any drag in progress (the screen is closing). */
  cancel(): void;
  /** True while an item is being dragged: a screen should hold its refresh so the grid does not jump. */
  readonly active: boolean;
}

const PICK_UP_PX = 5;

const refOf = (el: HTMLElement): DragRef => ({
  inv: el.dataset.inv!,
  slot: Number(el.dataset.slot ?? -1),
  item: el.dataset.item ?? null,
});

/**
 * Wires dragging for every `.bp-slot[data-inv]` inside `root`. `drop` runs when a dragged item is let go over another
 * slot (never over its own); `start` lets the screen hide its tooltip.
 */
export function slotDrag(
  root: HTMLElement,
  drop: (from: DragRef, to: DragRef) => void,
  start?: () => void,
): SlotDrag {
  let press: { el: HTMLElement; ref: DragRef; x: number; y: number } | null = null;
  let ghost: HTMLElement | null = null;
  let over: HTMLElement | null = null;
  let swallowClick = false;

  const slotAt = (x: number, y: number): HTMLElement | null => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const s = el?.closest<HTMLElement>('.bp-slot[data-inv]') ?? null;
    // nearby storage tiles are a sum over several lockers: things can be dragged out of them, not into them
    return s && root.contains(s) && s.dataset.inv !== 'near' ? s : null;
  };
  const hover = (el: HTMLElement | null) => {
    if (el === over) return;
    over?.classList.remove('drop-over');
    over = el && el !== press?.el ? el : null;
    over?.classList.add('drop-over');
  };
  function end() {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', end);
    press?.el.classList.remove('dragging');
    hover(null);
    ghost?.remove();
    ghost = null;
    press = null;
    document.body.classList.remove('slot-dragging');
  }
  function onMove(e: PointerEvent) {
    if (!press) return;
    if (!ghost) {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < PICK_UP_PX) return;
      start?.();
      const r = press.el.getBoundingClientRect();
      ghost = press.el.cloneNode(true) as HTMLElement;
      ghost.classList.add('slot-ghost');
      ghost.classList.remove('dragging', 'drop-over');
      ghost.style.width = `${r.width}px`;
      ghost.style.height = `${r.height}px`;
      document.body.appendChild(ghost);
      press.el.classList.add('dragging');
      document.body.classList.add('slot-dragging');
    }
    ghost.style.transform = `translate(${e.clientX - ghost.offsetWidth / 2}px, ${e.clientY - ghost.offsetHeight / 2}px)`;
    hover(slotAt(e.clientX, e.clientY));
  }
  function onUp(e: PointerEvent) {
    const p = press;
    const dragged = !!ghost;
    const target = dragged ? slotAt(e.clientX, e.clientY) : null;
    end();
    if (!p || !dragged) return;
    // the click that follows this pointerup is the end of the drag, not a click on a slot
    swallowClick = true;
    setTimeout(() => (swallowClick = false), 0);
    if (target && target !== p.el) drop(p.ref, refOf(target));
  }

  root.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>('.bp-slot.full[data-inv]');
    if (!el || !root.contains(el)) return;
    e.preventDefault();
    end();
    press = { el, ref: refOf(el), x: e.clientX, y: e.clientY };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', end);
  });
  root.addEventListener(
    'click',
    (e) => {
      if (!swallowClick) return;
      swallowClick = false;
      e.stopPropagation();
      e.preventDefault();
    },
    true,
  );
  return {
    cancel: end,
    get active() {
      return !!press;
    },
  };
}

/** Marks a slot element with where it sits, for slotDrag. */
export function tagSlot(el: HTMLElement, inv: string, slot: number, item?: string | null): HTMLElement {
  el.dataset.inv = inv;
  el.dataset.slot = String(slot);
  if (item) el.dataset.item = item;
  return el;
}
