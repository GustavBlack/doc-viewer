/**
 * A tiny command bus from the shell (shortcuts, menus) to the active pane's
 * components (find bar, viewers, status bar). Commands are fire-and-forget.
 */
export type PaneCommand =
  | 'focus'
  | 'find-next'
  | 'find-prev'
  | 'go-to'
  | 'highlight-selection'
  | 'reading-popover';

const EVENT = 'dv:pane-command';

interface PaneCommandDetail {
  paneId: string;
  command: PaneCommand;
}

export function sendPaneCommand(paneId: string, command: PaneCommand): void {
  window.dispatchEvent(new CustomEvent<PaneCommandDetail>(EVENT, { detail: { paneId, command } }));
}

export function onPaneCommand(
  paneId: string,
  handler: (command: PaneCommand) => void,
): () => void {
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<PaneCommandDetail>).detail;
    if (detail?.paneId === paneId) handler(detail.command);
  };
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
