/**
 * The first time the browser paints a new kind of panel (blur, gradients, shadows, a pulsing glow) it builds the GPU
 * pipelines for it, and the game froze for up to half a second as the backpack, the flight chart or a warning first
 * came up. So each is painted once during loading, so faint it cannot be seen, and put away again.
 */
export interface Prepaintable {
  /** Show as it will first look; returns how to put it away. Must change nothing but the page. */
  prepaint(): () => void;
}

/** Shows an element (hidden or not) as good as invisibly (ui.css .rg-prepaint). */
export function showFaintly(el: HTMLElement): () => void {
  const hidden = el.hidden;
  el.classList.add('rg-prepaint');
  el.hidden = false;
  return () => {
    el.classList.remove('rg-prepaint');
    el.hidden = hidden;
  };
}

export async function prepaint(items: Prepaintable[]): Promise<void> {
  const nextFrame = () => new Promise(requestAnimationFrame);
  for (const item of items) {
    const away = item.prepaint();
    // one frame to lay out and paint, two for the GPU to draw it
    for (let i = 0; i < 3; i++) await nextFrame();
    away();
  }
}

/**
 * The play HUD, for a load that ends a flight: the cinematic and menu rules hide it until the player walks out, so
 * all of it was being painted for the first time right then.
 */
export const playHud: Prepaintable = {
  prepaint() {
    const body = document.body;
    const els = [...body.children].filter(
      (el): el is HTMLElement =>
        el instanceof HTMLElement &&
        !el.matches('script, #game, #crossing, #flight-veil, #approach-skip, .rg-screen, .rg-prepaint'),
    );
    // what each would be with no menu up (the flight counts as one), read with nothing painted in between
    const modal = ['ui-modal', 'paused'].filter((c) => body.classList.contains(c));
    body.classList.remove(...modal);
    const shown = els.map((el) => getComputedStyle(el).display);
    body.classList.add(...modal);
    const undo = els.flatMap((el, i) => {
      if (shown[i] === 'none') return [];
      const display = el.style.display;
      el.style.display = shown[i];
      const set = el.style.display;
      el.classList.add('rg-prepaint');
      return () => {
        el.classList.remove('rg-prepaint');
        // left alone if the game has changed it meanwhile
        if (el.style.display === set) el.style.display = display;
      };
    });
    return () => undo.forEach((f) => f());
  },
};
