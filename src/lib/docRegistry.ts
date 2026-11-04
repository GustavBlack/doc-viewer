import type { DocAdapter } from './types';

const registry = new Map<string, DocAdapter>();

export function registerDocAdapter(paneId: string, adapter: DocAdapter): () => void {
  registry.set(paneId, adapter);
  return () => {
    if (registry.get(paneId) === adapter) {
      registry.delete(paneId);
    }
  };
}

export function getDocAdapter(paneId: string): DocAdapter | null {
  return registry.get(paneId) ?? null;
}
