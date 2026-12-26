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
