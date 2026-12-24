/**
 * The beacon panel (E on a beacon): type a name, pick one of the eight colours. Changes apply as you go. Esc,
 * Enter or Done close it; E and Tab only close it when the name box is not being typed in.
 */
import { BEACON_COLORS, BEACON_NAME_MAX } from '../sim/beacons';
import { closeMenu, escClosesMenus, openMenu } from './uistate';

export interface BeaconPanel {
  readonly isOpen: boolean;
  open(id: number, name: string, color: number): void;
  close(): void;
}

export function createBeaconPanel(hooks: {
  /** name: the typed name ('' = default); color: index into BEACON_COLORS */
  change(id: number, name: string | undefined, color: number | undefined): void;
  onOpen(): void;
  onClose(): void;
}): BeaconPanel {
  const root = document.createElement('div');
  root.id = 'beacon-panel';
  root.className = 'lore-overlay beacon-panel';
  root.hidden = true;
  root.innerHTML = `<div class="lore-panel"><button class="lore-close" aria-label="Close" title="Close (Enter)">×</button>
    <div class="lore-found">Beacon</div><h2>Name and colour</h2>
    <label class="lore-by" for="beacon-name">Name</label>
    <input id="beacon-name" type="text" maxlength="${BEACON_NAME_MAX}" autocomplete="off" spellcheck="false" />
    <div class="lore-by">Colour</div>
    <div class="bc-colors">${BEACON_COLORS.map((c, i) => `<button data-c="${i}" style="--c:${c.hex}" title="${c.name}" aria-label="${c.name}"></button>`).join('')}</div>
    <button class="bc-done">Done</button>
    <div class="lore-hint">Wear a Compass to see your beacons on its strip. Their names show once you are close.</div></div>`;
  document.body.appendChild(root);
  const input = root.querySelector<HTMLInputElement>('input')!;
  const swatches = [...root.querySelectorAll<HTMLButtonElement>('.bc-colors button')];
  let id = -1;
  let isOpen = false;

  const pick = (c: number) => swatches.forEach((b, i) => b.classList.toggle('on', i === c));
  const panel: BeaconPanel = {
    get isOpen() {
      return isOpen;
    },
    open(bid, name, color) {
      id = bid;
      input.value = name;
      pick(color);
      if (!isOpen) {
        isOpen = true;
        root.hidden = false;
        openMenu('beacon');
        hooks.onOpen();
      }
      setTimeout(() => {
        input.focus();
        input.select();
      }, 0);
    },
    close() {
      if (!isOpen) return;
      hooks.change(id, input.value, undefined);
      isOpen = false;
      root.hidden = true;
      input.blur();
      closeMenu('beacon');
      hooks.onClose();
    },
  };
  input.addEventListener('input', () => hooks.change(id, input.value, undefined));
  swatches.forEach((b, i) =>
    b.addEventListener('click', () => {
      pick(i);
      hooks.change(id, undefined, i);
    }),
  );
  root.querySelector('.lore-close')!.addEventListener('click', () => panel.close());
  root.querySelector('.bc-done')!.addEventListener('click', () => panel.close());
  addEventListener(
    'keydown',
    (e) => {
      if (!isOpen) return;
      const typing = document.activeElement === input;
      if (
        (e.code === 'Escape' && escClosesMenus()) ||
        e.code === 'Enter' ||
        e.code === 'NumpadEnter' ||
        (!typing && (e.code === 'KeyE' || e.code === 'Tab'))
      ) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) panel.close();
        return;
      }
      // typing a name must not walk, build or open menus
      e.stopImmediatePropagation();
    },
    true,
  );
  return panel;
}
