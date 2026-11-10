/**
 * Shared registry for the CSS Custom Highlight API. `::highlight(name)`
 * selectors are static, so every pane contributes ranges to a fixed set of
 * names and the registry rebuilds the combined Highlight for each name.
 *
 * Painting a range this way never touches the DOM: no split text nodes, no
 * <mark> wrappers, no invalidated anchors.
 */

const groups = new Map<string, Map<string, Range[]>>();

export const cssHighlightsSupported: boolean =
  typeof CSS !== 'undefined' &&
  'highlights' in CSS &&
  typeof (globalThis as { Highlight?: unknown }).Highlight === 'function';

export function setRanges(name: string, owner: string, ranges: Range[], priority = 0): void {
  if (!cssHighlightsSupported) return;
  let group = groups.get(name);
  if (!group) {
    group = new Map();
    groups.set(name, group);
  }
  if (ranges.length > 0) group.set(owner, ranges);
  else group.delete(owner);

  if (group.size === 0) {
    CSS.highlights.delete(name);
    return;
  }

  const highlight = new Highlight();
  highlight.priority = priority;
  for (const list of group.values()) {
    for (const range of list) highlight.add(range);
  }
  CSS.highlights.set(name, highlight);
}

export function clearOwner(owner: string, prefix = ''): void {
  for (const name of [...groups.keys()]) {
    if (name.startsWith(prefix)) setRanges(name, owner, []);
  }
}
