import './buildmenu.css';
import { itemIcon, loadRecipeModels, recipeIcon } from '../render/icons';
import { ITEMS, ITEM_ORDER } from '../sim/items';
import { GROUPS, RECIPES, canAfford, inBuildMenu, lockReason, type Recipe } from '../sim/recipes';
import { worldVi, type WorldState } from '../sim/world';
import { energyCost, energyMade, formatKw } from '../sim/energy';
import { FACTORS, FACTOR_LABEL, machineRates } from '../sim/vitality';
import { MACHINE_DATA } from '../sim/machine-defs';
import { showFaintly } from './prepaint';
import { closeMenu, openMenu } from './state';

export interface BuildMenuOptions {
  world: WorldState;
  /** the player picked something to build; the game switches to build mode with it */
  onSelect: (r: Recipe) => void;
  /** ask for pointer lock again when the menu closes */
  relock: () => void;
  /** debug: everything unlocked */
  unlockAll?: boolean;
}

/** The item's rendered picture (from its 3D model), on a dark hex. */
const hex = (id: string, size = 34) => {
  const url = itemIcon(id);
  const d = ITEMS[id as keyof typeof ITEMS];
  return url
    ? `<div class="bm-hex pic" style="width:${size}px;height:${size}px"><img src="${url}" alt="" draggable="false"/></div>`
    : `<div class="bm-hex" style="background:${d?.color ?? '#888'};width:${size}px;height:${size}px">${d?.glyph ?? '?'}</div>`;
};

/** The Q construction menu: every buildable by group, with a hover panel showing what it costs. */
export function createBuildMenu(opts: BuildMenuOptions) {
  const { world } = opts;
  const root = document.createElement('div');
  root.id = 'buildmenu';
  root.innerHTML = `<h1>CONSTRUCTION</h1><div class="bm-sub">Choose something to build</div>
    <div class="bm-scroll"></div><div id="bm-panel"></div>
    <div id="bm-foot"><div id="bm-bar"></div>
    <div id="bm-hint">Click to build · F to take things apart · Q or right-click to close</div></div>`;
  document.body.appendChild(root);
  const toast = document.createElement('div');
  toast.id = 'bm-toast';
  document.body.appendChild(toast);
  const scroll = root.querySelector('.bm-scroll') as HTMLElement;
  const panel = root.querySelector('#bm-panel') as HTMLElement;
  const bar = root.querySelector('#bm-bar') as HTMLElement;

  let selectedKey = '';
  let isOpen = false;
  const slots = new Map<string, HTMLElement>();
  const built = () => new Set(world.machines.map((m) => MACHINE_DATA[m.type]?.family));
  const why = (r: Recipe) =>
    lockReason(r, worldVi(world), built(), opts.unlockAll || !!world.free, world.blueprints);
  const unlocked = (r: Recipe) => why(r) === null;
  const affordable = (r: Recipe) => !!world.free || canAfford(world.items, r.cost);
  // fixed for the page's life: travelling to another zone reloads it
  const listed = RECIPES.filter((r) => inBuildMenu(r, world.blueprints, opts.unlockAll || !!world.free));

  for (const g of GROUPS) {
    const list = listed.filter((r) => r.group === g);
    if (!list.length) continue;
    const h = document.createElement('h2');
    h.textContent = g === 'Base Building' ? 'Base Building' : g;
    scroll.appendChild(h);
    const grid = document.createElement('div');
    grid.className = 'bm-grid';
    scroll.appendChild(grid);
    for (const r of list) {
      const el = document.createElement('div');
      el.className = 'bm-slot';
      el.dataset.key = r.key;
      el.innerHTML = `<div class="in"></div><img alt="${r.label}" draggable="false"/>${r.levels > 1 ? `<span class="lv">${'I'.repeat(r.level)}</span>` : ''}`;
      el.addEventListener('mouseenter', () => showPanel(r));
      el.addEventListener('click', () => choose(r));
      grid.appendChild(el);
      slots.set(r.key, el);
    }
  }

  function showPanel(r: Recipe) {
    const lock = !unlocked(r);
    const ok = affordable(r);
    const rows = Object.entries(r.cost)
      .map(([id, n]) => {
        const have = world.items[id] ?? 0;
        const name = ITEMS[id as keyof typeof ITEMS]?.label ?? id;
        return `<div class="bm-cost${have < n && !world.free ? ' lack' : ''}" aria-label="${name}">${hex(id, 46)}<span class="ct">${n}<small> / ${have}</small></span></div>`;
      })
      .join('');
    // energy: generators add to the zone's budget, machines draw from it; restorers add Vi per second
    let stats = '';
    if (r.kind === 'machine') {
      const made = energyMade(r.type);
      const cost = energyCost(r.type);
      if (made) stats += `<div class="bm-stat gen"><span>Energy</span><b>+${formatKw(made)}</b></div>`;
      else
        stats += `<div class="bm-stat${cost ? ' use' : ''}"><span>Energy</span><b>${cost ? `−${formatKw(cost)}` : 'none'}</b></div>`;
      const rates = machineRates(r.type);
      for (const k of FACTORS)
        if (rates[k])
          stats += `<div class="bm-stat vi"><span>${FACTOR_LABEL[k]}</span><b>+${rates[k]} Vi/s</b></div>`;
    }
    panel.innerHTML = `<h3>${r.label}</h3>
      ${r.levels > 1 ? `<div class="lvl">LEVEL ${r.level} OF ${r.levels}</div>` : ''}
      <div class="desc">${r.description}</div>${stats ? `<div class="bm-stats">${stats}</div>` : ''}<div class="bm-costs">${rows}</div>
      <div class="status ${lock ? 'lock' : ok ? 'ok' : 'no'}">${
        lock ? `Locked · ${why(r)}` : ok ? 'Click to build' : 'Not enough resources'
      }</div>`;
    panel.style.display = 'block';
  }
  root.addEventListener('mouseleave', () => (panel.style.display = 'none'));
  scroll.addEventListener('mouseleave', () => (panel.style.display = 'none'));

  let toastT = 0;
  function say(text: string) {
    toast.textContent = text;
    toast.style.opacity = '1';
    clearTimeout(toastT);
    toastT = window.setTimeout(() => (toast.style.opacity = '0'), 1800);
  }

  function choose(r: Recipe) {
    const reason = why(r);
    if (reason) return say(`${r.label}: ${reason}`);
    if (!affordable(r)) return say('Not enough resources');
    selectedKey = r.key;
    opts.onSelect(r);
    close();
  }

  function refresh() {
    for (const r of RECIPES) {
      const el = slots.get(r.key);
      if (!el) continue;
      const lock = !unlocked(r);
      el.classList.toggle('locked', lock);
      el.classList.toggle('short', !lock && !affordable(r));
      el.classList.toggle('on', r.key === selectedKey);
      const lockEl = el.querySelector('.lock');
      if (lock && !lockEl) el.insertAdjacentHTML('beforeend', '<span class="lock">🔒</span>');
      if (!lock && lockEl) lockEl.remove();
    }
    // only what you carry, as pictures with counts: names on hover
    bar.innerHTML = ITEM_ORDER.filter((id) => (world.items[id] ?? 0) > 0)
      .map((id) => {
        const url = itemIcon(id);
        const art = url
          ? `<img class="dot pic" src="${url}" alt="${ITEMS[id].label}" draggable="false"/>`
          : `<span class="dot" style="background:${ITEMS[id].color}"></span>`;
        return `<span title="${ITEMS[id].label}">${art}<b>${world.items[id]}</b></span>`;
      })
      .join('');
  }

  // icons are drawn a few at a time so opening the menu never stalls a frame
  const iconQueue: Recipe[] = [...listed];
  let iconTimer = 0;
  let iconBusy = 0;
  function pumpIcons() {
    iconTimer = 0;
    const r = iconQueue.shift();
    if (!r) return;
    iconBusy++;
    if (iconBusy < 3 && iconQueue.length) iconTimer = window.setTimeout(pumpIcons, 0);
    recipeIcon(r.kind, r.type)
      .then((url) => setIcon(r, url))
      .catch((e) => console.warn('icon failed', r.key, e))
      .finally(() => {
        iconBusy--;
        if (iconQueue.length && !iconTimer) iconTimer = window.setTimeout(pumpIcons, 0);
      });
  }

  const setIcon = (r: Recipe, url: string) =>
    ((slots.get(r.key)!.querySelector('img') as HTMLImageElement).src = url);

  /**
   * Draws every icon while the game is loading: fetching and drawing them all as the menu first opened froze it for
   * up to a second.
   */
  async function warm() {
    await loadRecipeModels(iconQueue);
    for (let r = iconQueue.shift(); r; r = iconQueue.shift()) {
      try {
        setIcon(r, await recipeIcon(r.kind, r.type));
      } catch (e) {
        console.warn('icon failed', r.key, e);
      }
      await new Promise(requestAnimationFrame);
    }
  }

  function open() {
    if (isOpen) return;
    isOpen = true;
    openMenu('build');
    document.body.classList.add('build-open');
    if (document.pointerLockElement) document.exitPointerLock();
    refresh();
    panel.style.display = 'none';
    if (iconQueue.length && !iconTimer) iconTimer = window.setTimeout(pumpIcons, 0);
  }
  function close() {
    if (!isOpen) return;
    isOpen = false;
    closeMenu('build');
    document.body.classList.remove('build-open');
    opts.relock();
  }
  const toggle = () => (isOpen ? close() : open());

  return {
    open,
    close,
    toggle,
    isOpen: () => isOpen,
    warm,
    /** Paint it unseen during loading (ui/prepaint.ts). */
    prepaint() {
      if (isOpen) return () => {};
      refresh();
      // hidden by a stylesheet rule, not the hidden attribute
      root.style.display = 'flex';
      const away = showFaintly(root);
      return () => {
        away();
        root.style.display = '';
      };
    },
    /** warn the player that a build was refused for lack of resources */
    say,
    refresh,
    /** debug: wait until every icon has been drawn */
    iconsPending: () => iconQueue.length + iconBusy,
  };
}
