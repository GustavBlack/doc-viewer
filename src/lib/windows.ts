export type OpenTarget = 'current-window' | 'new-window';

/**
 * A document opened through Windows (a second instance) goes to a new window
 * when the window that receives the event already has a document. An empty
 * window is reused, so the app never leaves a blank window behind.
 */
export function openTargetFor(paneCount: number): OpenTarget {
  return paneCount > 0 ? 'new-window' : 'current-window';
}
