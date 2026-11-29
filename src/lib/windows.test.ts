import { describe, expect, it } from 'vitest';

import { openTargetFor } from './windows';

describe('second-instance file opens', () => {
  it('uses a new window when the receiving window already has a document', () => {
    expect(openTargetFor(1)).toBe('new-window');
    expect(openTargetFor(8)).toBe('new-window');
  });

  it('reuses an empty window', () => {
    expect(openTargetFor(0)).toBe('current-window');
  });
});
