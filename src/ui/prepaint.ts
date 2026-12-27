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

/**
 * Things only drawn once the player is out of the Ark, for a load that ends a flight: the round puff of breath, and
 * the to-do list's arrow as it first swings round when the player walks.
 */
export const walkOut: Prepaintable = {
  prepaint() {
    const ARROW =
      '<span>To do</span> <span style="display:inline-flex"><svg viewBox="0 0 16 16" width="14" height="14">' +
      '<path d="M8 1.5 13.5 13 8 10.2 2.5 13z" fill="currentColor"/></svg></span>';
    const make = (css: string, html: string) => {
      const el = document.createElement('div');
      el.style.cssText = 'position:fixed;left:40px;color:#ffd27a;font:500 14px system-ui;' + css;
      el.innerHTML = html;
      document.body.appendChild(el);
      return el;
    };
    // The puff must be inside a faint group, not the faint element itself, or a different shader is built; and well
    // away from the arrows, or it is drawn in their smoothed pass, which is a different shader again.
    const puff = make(
      'top:40px;left:auto;right:40px;width:420px;height:300px',
      '<div style="width:400px;height:260px;border-radius:50%;background:radial-gradient(closest-side,' +
        'rgba(235,245,255,.34),rgba(235,245,255,0))"></div><span>Breath</span>',
    );
    puff.classList.add('rg-prepaint');
    const faint = make('top:40px;width:260px;height:80px', ARROW);
    faint.classList.add('rg-prepaint');
    // Not faint but underneath the crossing: what stalled was a repaint over a tile that keeps its pixels, and a
    // see-through group is drawn into a buffer of its own.
    const under = make('top:360px;width:260px;height:80px;z-index:39', ARROW);
    under.style.setProperty('visibility', 'visible', 'important');
    const arrows = [faint, under].map((el) => el.lastElementChild as HTMLElement);
    let turns = 0;
    const turn = () => {
      for (const a of arrows) a.style.transform = `rotate(${0.6 + 0.5 * turns}rad)`;
      if (++turns < 3 && under.isConnected) requestAnimationFrame(turn);
    };
    turn();
    return () => {
      puff.remove();
      faint.remove();
      under.remove();
    };
  },
};
