/** The hand tools' pictures: the hotbar, and the backpack's crafting tiles. */
import type { ToolId } from '../sim/items';

export const TOOL_SVG: Record<ToolId, string> = {
  reclaimer:
    '<svg viewBox="0 0 28 28"><rect x="3" y="9" width="17" height="8" rx="2" fill="#d6d9db"/><rect x="18" y="10.5" width="7" height="5" rx="1" fill="#5ad1e6"/><path d="M7 17l-2 8h5l2-8z" fill="#3b3f44"/><circle cx="11" cy="13" r="2" fill="#5ad1e6"/></svg>',
  shovel:
    '<svg viewBox="0 0 28 28"><path d="M6 22l12-12" stroke="#a8875a" stroke-width="3" stroke-linecap="round"/><path d="M17 5l6 6-4 4-6-6z" fill="#9aa3ab"/><path d="M4 20l4 4" stroke="#3b3f44" stroke-width="3" stroke-linecap="round"/></svg>',
  grapple:
    '<svg viewBox="0 0 28 28"><rect x="3" y="11" width="14" height="7" rx="2" fill="#d6d9db"/><path d="M6 18l-2 8h5l2-8z" fill="#3b3f44"/><circle cx="9" cy="14.5" r="2" fill="#ff9a3c"/><path d="M17 14.5h4" stroke="#8b929a" stroke-width="2"/><path d="M26 9q-5 1-5 5.500t5 5.500" fill="none" stroke="#c8ccd2" stroke-width="2.200" stroke-linecap="round"/></svg>',
};
