/**
 * The name box for Glimmer: it comes up the first time you meet (and from its nest). Enter or Done keeps the name.
 */
import { PET_NAME_MAX } from '../sim/pet';
import { showFaintly, type Prepaintable } from './prepaint';
import { closeMenu, escClosesMenus, openMenu } from './uistate';

export interface PetNamePanel extends Prepaintable {
  readonly isOpen: boolean;
  open(name: string): void;
  close(): void;
}

export function createPetNamePanel(hooks: {
  /** the typed name ('' = keep the one it has) */
  done(name: string): void;
  onOpen(): void;
  onClose(): void;
}): PetNamePanel {
  const root = document.createElement('div');
  root.id = 'pet-panel';
  root.className = 'lore-overlay beacon-panel';
  root.hidden = true;
  root.innerHTML = `<div class="lore-panel"><button class="lore-close" aria-label="Close" title="Close (Enter)">×</button>
    <div class="lore-found">A new friend</div><h2>What will you call it?</h2>
    <label class="lore-by" for="pet-name">Name</label>
    <input id="pet-name" type="text" maxlength="${PET_NAME_MAX}" autocomplete="off" spellcheck="false" />
    <button class="bc-done">Done</button>
    <div class="lore-hint">E to stroke it · V to whistle for it · its finds wait in the nest.</div></div>`;
  document.body.appendChild(root);
  const input = root.querySelector<HTMLInputElement>('input')!;
  let isOpen = false;

  const panel: PetNamePanel = {
    get isOpen() {
      return isOpen;
    },
    prepaint: () => showFaintly(root),
    open(name) {
      input.value = name;
      if (!isOpen) {
        isOpen = true;
        root.hidden = false;
        openMenu('pet');
        hooks.onOpen();
      }
      setTimeout(() => {
        input.focus();
        input.select();
      }, 0);
    },
    close() {
      if (!isOpen) return;
      hooks.done(input.value);
      isOpen = false;
      root.hidden = true;
      input.blur();
      closeMenu('pet');
      hooks.onClose();
    },
  };
  root.querySelector('.lore-close')!.addEventListener('click', () => panel.close());
  root.querySelector('.bc-done')!.addEventListener('click', () => panel.close());
  addEventListener(
    'keydown',
    (e) => {
      if (!isOpen) return;
      if ((e.code === 'Escape' && escClosesMenus()) || e.code === 'Enter' || e.code === 'NumpadEnter') {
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
