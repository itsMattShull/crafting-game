/** What something takes, in pictures: used by the recipe tiles, the pickers and their hover cards. */
import { itemMeta } from './itemmeta';
import { iconHtml } from './slots';

/** One small picture per material with the number needed. `mark` adds a class, e.g. "lack" when short of it. */
export function costHtml(cost: Record<string, number>, mark?: (id: string, n: number) => string): string {
  const parts = Object.entries(cost).map(
    ([id, n]) =>
      `<span class="${mark?.(id, n) ?? ''}" title="${itemMeta(id).label}">${iconHtml(id)}<i>${n}</i></span>`,
  );
  return `<span class="cost">${parts.join('')}</span>`;
}

export const LOCK_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>';
