/** Shared inventory slot rendering (backpack, containers): item pictures, counts and hover tooltips. */
import { itemIcon } from '../render/icons';
import { itemMeta, type ItemMeta } from './itemmeta';
import { TOOL_SVG } from './toolicons';

function svgIcon(m: ItemMeta): string {
  const c = m.color;
  if (m.kind === 'upgrade')
    // a tool head with an arrow up: fitted to the tool, not carried
    return `<svg viewBox="0 0 32 32"><path d="M4 28 15 17" stroke="#a8875a" stroke-width="3.4" stroke-linecap="round"/><path d="M14 9l9 9-4.6 4.6-9-9z" fill="${c}" stroke="#10181c" stroke-width="1"/><path d="M25 14V5M21 8.6 25 4.4l4 4.2" fill="none" stroke="#9fe0b0" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  if (m.kind === 'gear')
    return `<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="9" fill="none" stroke="${c}" stroke-width="5" stroke-dasharray="5 3.2"/><circle cx="16" cy="16" r="5.2" fill="${c}"/><circle cx="16" cy="16" r="2" fill="#10181c"/></svg>`;
  if (m.kind === 'consumable')
    return `<svg viewBox="0 0 32 32"><circle cx="16" cy="17" r="10" fill="${c}"/><circle cx="12.5" cy="13.5" r="3" fill="#fff" opacity=".3"/><path d="M16 7c0-3 2-4.5 4.5-4.5" stroke="#6d8f3b" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>`;
  return `<svg viewBox="0 0 32 32"><polygon points="16,3 28,10 25,25 12,29 4,18 7,8" fill="${c}"/><polygon points="16,3 28,10 16,15 7,8" fill="#fff" opacity=".28"/><polygon points="16,15 28,10 25,25 12,29" fill="#000" opacity=".22"/></svg>`;
}

/** The picture for an item: a render of its 3D model when it has one, else a drawn glyph. */
export function iconHtml(id: string): string {
  if (id in TOOL_SVG) return TOOL_SVG[id as keyof typeof TOOL_SVG];
  let url: string | null;
  try {
    url = itemIcon(id);
  } catch {
    url = null;
  }
  // a drawn stand-in until the model picture is ready (food loads in the background); it is swapped in place then
  return url ? imgHtml(url) : svgIcon(itemMeta(id)).replace('<svg ', `<svg data-icon="${id}" `);
}
const imgHtml = (url: string) => `<img class="ic" src="${url}" alt="" draggable="false"/>`;
if (typeof window !== 'undefined')
  window.addEventListener('item-icon', (e) => {
    const id = (e as CustomEvent<string>).detail;
    const url = itemIcon(id);
    if (!url) return;
    for (const el of document.querySelectorAll(`svg[data-icon="${id}"]`)) el.outerHTML = imgHtml(url);
  });

export interface Tip {
  show(el: HTMLElement, id: string, extra: string): void;
  /** The same card with its own content (a recipe, a log). */
  html(el: HTMLElement, content: string): void;
  hide(): void;
}

/** A tooltip living inside `frame` (positioned relative to it). */
export function makeTip(frame: HTMLElement): Tip {
  const tip = document.createElement('div');
  tip.className = 'bp-tip';
  tip.hidden = true;
  frame.appendChild(tip);
  const show = (el: HTMLElement, content: string) => {
    tip.innerHTML = content;
    tip.hidden = false;
    const fr = frame.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const w = 280;
    let x = r.left - fr.left + r.width * 0.6;
    if (x + w > fr.width - 8) x = r.left - fr.left - w + r.width * 0.4;
    tip.style.left = `${Math.max(8, x)}px`;
    // under the thing, or above it when that would run off the bottom of the screen
    const below = r.bottom - 6;
    const top = below + tip.offsetHeight > innerHeight - 8 ? r.top + 6 - tip.offsetHeight : below;
    tip.style.top = `${top - fr.top}px`;
  };
  return {
    show(el, id, extra) {
      const m = itemMeta(id);
      show(el, `<h3>${m.label}</h3><p>${m.desc}</p>${extra ? `<p class="act">${extra}</p>` : ''}`);
    },
    html: show,
    hide() {
      tip.hidden = true;
    },
  };
}

export function slotEl(
  tip: Tip,
  id: string | null,
  n: number,
  extra: string,
  onClick?: () => void,
): HTMLElement {
  const el = document.createElement('div');
  el.className = 'bp-slot' + (id ? ' full' : '');
  if (id) {
    el.innerHTML = `${iconHtml(id)}${n > 1 ? `<b>${n}</b>` : ''}`;
    el.addEventListener('mouseenter', () => tip.show(el, id, extra));
    el.addEventListener('mouseleave', () => tip.hide());
    if (onClick)
      el.addEventListener('click', () => {
        tip.hide();
        onClick();
      });
  }
  return el;
}
