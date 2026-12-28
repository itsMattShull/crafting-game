/**
 * Start menu, Esc pause menu, settings and credits. Plain DOM, no dependencies.
 * The game wires the pause menu to its own save/quit logic through the callbacks.
 */
import './menus.css';
import { SLOT_COUNT, deleteSave, listSaves, loadSave, type SaveData, type SaveSummary } from '../save/store';
import { getSettings, setSettings } from '../settings';
import { FPS_CAPS, type FpsCap } from '../render/framecap';
import { QUALITY, QUALITY_ORDER, initialQuality, saveQuality, type QualityName } from '../render/quality';
import { closeMenu, isMenuOpen, isPaused, onMenuChange, openMenu } from './state';
import { createGlobe, type Globe, type GlobeWorld } from './globe';
import { GLOBE_ZONES } from './globe-zones';
import { LATEST_UPDATES } from './updates';

export type StartChoice = { mode: 'new'; name: string; slot: number } | { mode: 'load'; save: SaveData };

// body classes for CSS: ui-modal while any menu is open (HUD meters hide), paused while the Esc menu is open
onMenuChange(() => {
  document.body.classList.toggle('ui-modal', isMenuOpen());
  document.body.classList.toggle('paused', isPaused());
});

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, html?: string) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function btn(label: string, onClick: () => void, cls = '') {
  const b = el('button', `rg-btn ${cls}`.trim(), label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

function fmtPlay(s: number) {
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}
/** "Dust Basin 48% · Frost Spine 3%": every zone the world has been to. */
function fmtZones(s: SaveSummary) {
  return GLOBE_ZONES.flatMap((z) => {
    const t = (s.zones as Partial<Record<string, number>>)[z.id];
    return t === undefined ? [] : [`${z.name} ${Math.round(t * 100)}%`];
  }).join(' · ');
}
const globeWorld = (s: SaveSummary | null): GlobeWorld => ({
  // with no save yet: a fresh world, about to start in the Dust Basin
  zones: s?.zones ?? { basin: 0 },
  caption: s?.name ?? '',
});
function fmtDate(t: number) {
  return new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

/** Volume sliders and the graphics quality and frame rate dropdowns. `onQuality` lets the running game apply it live. */
function settingsPanel(onBack: () => void, onQuality?: (q: QualityName) => void, devPanel?: HTMLElement) {
  const card = el('div', 'rg-card');
  card.append(el('h2', '', 'Settings'));
  const s = getSettings();
  const slider = (label: string, key: 'master' | 'music' | 'sfx') => {
    const row = el('div', 'rg-row');
    const lab = el('label', '', label);
    const input = el('input');
    input.type = 'range';
    input.min = '0';
    input.max = '100';
    input.value = String(Math.round(s[key] * 100));
    const val = el('span', 'rg-val', `${input.value}%`);
    input.addEventListener('input', () => {
      val.textContent = `${input.value}%`;
      setSettings({ [key]: Number(input.value) / 100 });
    });
    row.append(lab, input, val);
    card.append(row);
  };
  slider('Master volume', 'master');
  slider('Music', 'music');
  slider('Effects', 'sfx');
  const row = el('div', 'rg-row');
  row.append(el('label', '', 'Visual quality'));
  const sel = el('select');
  sel.innerHTML = QUALITY_ORDER.map((n) => `<option value="${n}">${QUALITY[n].label}</option>`).join('');
  sel.value = initialQuality(null);
  sel.addEventListener('change', () => {
    const q = sel.value as QualityName;
    saveQuality(q);
    onQuality?.(q);
  });
  row.append(sel);
  card.append(row);
  const capRow = el('div', 'rg-row');
  capRow.title = 'A lower cap makes the computer work less, so it runs cooler and quieter.';
  capRow.append(el('label', '', 'Frame rate cap'));
  const cap = el('select');
  cap.innerHTML = FPS_CAPS.map((c) => `<option value="${c.cap}">${c.label}</option>`).join('');
  cap.value = String(s.fpsCap);
  cap.addEventListener('change', () => setSettings({ fpsCap: Number(cap.value) as FpsCap }));
  capRow.append(cap);
  card.append(capRow);
  // full screen with the keyboard lock is what lets Esc close a menu without the browser taking the mouse
  const fsRow = el('div', 'rg-row');
  fsRow.title = 'In a window, browsers take the mouse back whenever you press Esc. Full screen keeps it.';
  fsRow.append(el('label', '', 'Full screen (keeps the mouse on Esc)'));
  const fs = el('input');
  fs.type = 'checkbox';
  fs.className = 'rg-check';
  fs.checked = s.fullscreen;
  fs.addEventListener('change', () => setSettings({ fullscreen: fs.checked }));
  fsRow.append(fs);
  card.append(fsRow);
  if (devPanel) {
    // collapsed "Developer" section holding the world-restoration and time-of-day sliders
    const det = el('details', 'rg-dev');
    det.append(el('summary', '', 'Developer'));
    det.append(devPanel);
    card.append(det);
  }
  card.append(
    btn('Back', () => {
      devPanel?.remove();
      onBack();
    }),
  );
  return card;
}

function creditsPanel(onBack: () => void) {
  const card = el('div', 'rg-card');
  card.append(el('h2', '', 'Credits'));
  const body = el('div', 'rg-credits');
  body.innerHTML = `
    <h3>Game</h3><p>Regrowth: built with three.js and Rapier physics.</p>
    <h3>Music</h3>
    <p>Piano sounds: <b>Salamander Grand Piano</b> by Alexander Holm, licensed
    <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a>.
    The samples were edited (pitch-shifted, trimmed and processed) for this game.</p>
    <h3>Sound effects</h3><p>Synthesized in-house.</p>
    <h3>Art</h3><p>All models, textures and terrain were made in-house.</p>`;
  card.append(body, btn('Back', onBack));
  return card;
}

/** Shows the start menu and resolves once the player picks a world. The screen stays up as a loading screen. */
export function runStartMenu(): Promise<StartChoice> {
  return new Promise((resolve) => {
    openMenu('start');
    const screen = el('div', 'rg-screen start');
    document.body.append(screen);
    // swap the card, keep the globe canvas, its zone labels and its caption
    const show = (...nodes: HTMLElement[]) => {
      for (const c of [...screen.children]) if (!c.className.startsWith('rg-globe')) c.remove();
      screen.append(...nodes);
    };
    let saves: (SaveSummary | null)[] = Array(SLOT_COUNT).fill(null);
    // the planet as the player last left it, turning behind the menu
    let globe: Globe | null = null;
    const latest = () =>
      saves.reduce<SaveSummary | null>((a, s) => (s && (!a || s.savedAt > a.savedAt) ? s : a), null);
    const showLatest = () => globe?.setWorld(globeWorld(latest()));

    const finish = (choice: StartChoice) => {
      globe?.dispose();
      globe = null;
      const loading = el('div', 'rg-loading', choice.mode === 'new' ? 'Creating world…' : 'Loading world…');
      document.body.append(loading);
      screen.remove();
      closeMenu('start');
      // the loading cover goes away when the game calls hideLoading()
      (window as unknown as { __rgLoading?: HTMLElement }).__rgLoading = loading;
      resolve(choice);
    };

    const home = () => {
      const card = el('div', 'rg-card');
      card.append(el('div', 'rg-title', 'REGROWTH'), el('p', 'rg-sub', 'Bring the world back to life'));
      const cont = btn('Continue', continueList);
      cont.disabled = !saves.some(Boolean);
      card.append(
        cont,
        btn('New World', newWorld),
        btn('Settings', () => show(settingsPanel(home))),
        btn('Credits', () => show(creditsPanel(home))),
      );
      if (LATEST_UPDATES.length) {
        const news = el('div', 'rg-news');
        news.append(el('h3', '', "What's new"));
        const list = el('ul');
        for (const u of LATEST_UPDATES) list.append(el('li', '', esc(u)));
        news.append(list);
        card.append(news);
      }
      show(card);
    };

    const continueList = () => {
      const card = el('div', 'rg-card');
      card.append(el('h2', '', 'Continue'));
      saves.forEach((s, i) => {
        if (!s) return;
        const row = el('div', 'rg-slot');
        row.addEventListener('mouseenter', () => globe?.setWorld(globeWorld(s)));
        row.addEventListener('mouseleave', showLatest);
        const info = el(
          'div',
          '',
          `<b>${esc(s.name)}</b><small>${fmtZones(s)}</small><small>${fmtPlay(s.playSeconds)} played · ${fmtDate(s.savedAt)}</small>`,
        );
        const play = btn(
          'Play',
          async () => {
            const save = await loadSave(i);
            if (save) finish({ mode: 'load', save });
          },
          'small',
        );
        const del = btn(
          'Delete',
          async () => {
            if (!confirm(`Delete the world "${s.name}"? This cannot be undone.`)) return;
            await deleteSave(i);
            saves = await listSaves();
            if (saves.some(Boolean)) continueList();
            else home();
          },
          'small danger',
        );
        const actions = el('div', '');
        actions.append(play, del);
        row.append(info, actions);
        card.append(row);
      });
      card.append(btn('Back', home));
      show(card);
    };

    const newWorld = () => {
      const card = el('div', 'rg-card');
      card.append(el('h2', '', 'New World'), el('label', '', 'Name your world'));
      const input = el('input');
      input.type = 'text';
      input.maxLength = 32;
      input.value = 'Dust Basin';
      card.append(input);
      const free = saves.findIndex((s) => !s);
      let target = free;
      let replaceSel: HTMLSelectElement | null = null;
      if (free < 0) {
        card.append(el('p', 'rg-note', `All ${SLOT_COUNT} world slots are full. Choose one to replace:`));
        replaceSel = el('select');
        replaceSel.innerHTML = saves.map((s, i) => `<option value="${i}">${esc(s!.name)}</option>`).join('');
        card.append(replaceSel);
      }
      const go = btn('Start', () => {
        const name = input.value.trim() || 'My World';
        if (replaceSel) {
          target = Number(replaceSel.value);
          if (!confirm(`Replace the world "${saves[target]!.name}"? Its save will be lost.`)) return;
        }
        finish({ mode: 'new', name, slot: target });
      });
      card.append(go, btn('Back', home));
      show(card);
      input.focus();
      input.select();
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') go.click();
      });
    };

    void listSaves().then((s) => {
      saves = s;
      const l = latest();
      globe = createGlobe(screen, globeWorld(l), l?.zone);
      home();
    });
  });
}

/** A loading cover without the start menu (arriving from another zone). `hideLoading()` removes it. */
export function showLoading(text: string) {
  const loading = el('div', 'rg-loading', text);
  document.body.append(loading);
  (window as unknown as { __rgLoading?: HTMLElement }).__rgLoading = loading;
}

export function hideLoading() {
  const w = window as unknown as { __rgLoading?: HTMLElement };
  w.__rgLoading?.remove();
  w.__rgLoading = undefined;
}

export interface PauseHooks {
  resume: () => void;
  save: () => Promise<void>;
  quit: () => Promise<void>;
  setQuality: (q: QualityName) => void;
  /** The debug sliders panel, shown under Settings > Developer. */
  devPanel?: HTMLElement;
}

/** The Esc menu. `open()` / `close()` only manage the overlay; pause state is handled by the caller. */
export function createPauseMenu(hooks: PauseHooks) {
  let screen: HTMLElement | null = null;
  const toast = el('div', 'rg-toast');
  document.body.append(toast);
  let toastTimer = 0;
  const say = (msg: string) => {
    toast.textContent = msg;
    toast.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('on'), 2200);
  };

  const pauseCard = () => {
    const card = el('div', 'rg-card');
    card.append(el('h2', '', 'Paused'));
    const save = btn('Save', async () => {
      save.disabled = true;
      try {
        await hooks.save();
        say('World saved');
      } catch {
        say('Could not save: storage is unavailable');
      }
      save.disabled = false;
    });
    const quit = btn('Save & Quit to Menu', async () => {
      quit.disabled = true;
      quit.textContent = 'Saving…';
      try {
        await hooks.quit();
      } catch {
        quit.disabled = false;
        quit.textContent = 'Save & Quit to Menu';
        say('Could not save: storage is unavailable');
      }
    });
    card.append(
      btn('Resume', hooks.resume),
      btn('Settings', () => screen!.replaceChildren(settingsPanel(main, hooks.setQuality, hooks.devPanel))),
      save,
      quit,
    );
    return card;
  };
  const main = () => screen!.replaceChildren(pauseCard());

  return {
    open() {
      if (screen) return;
      screen = el('div', 'rg-screen pause');
      document.body.append(screen);
      main();
    },
    close() {
      screen?.remove();
      screen = null;
    },
    isOpen: () => !!screen,
    say,
    /** Paint it unseen during loading (ui/prepaint.ts). */
    prepaint() {
      const faint = el('div', 'rg-screen pause rg-prepaint');
      faint.append(pauseCard());
      document.body.append(faint);
      return () => faint.remove();
    },
  };
}
