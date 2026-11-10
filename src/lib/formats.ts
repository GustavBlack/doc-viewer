import registry from '../shared/formats.json';
import type { DocKind } from './types';

/**
 * The single source of truth for supported formats. The same JSON file is
 * compiled into the Rust backend, so both sides always agree.
 */
interface KindEntry {
  label: string;
  group: string;
  extensions: string[];
}

const kinds = registry.kinds as Record<DocKind, KindEntry>;

export const KIND_ORDER = Object.keys(kinds) as DocKind[];

const EXTENSION_KIND = new Map<string, DocKind>();
for (const kind of KIND_ORDER) {
  for (const extension of kinds[kind].extensions) EXTENSION_KIND.set(extension, kind);
}

const NAME_KIND = new Map<string, DocKind>(
  Object.entries(registry.names as Record<string, DocKind>),
);

const LANGUAGES = registry.languages as Record<string, string>;

export const SUPPORTED_EXTENSIONS: string[] = [...EXTENSION_KIND.keys()];

export const ASSOCIATED_EXTENSIONS: string[] = registry.associate;

export function kindLabel(kind: DocKind): string {
  return kinds[kind]?.label ?? kind;
}

export function extensionsForKind(kind: DocKind): string[] {
  return kinds[kind]?.extensions ?? [];
}

export function kindForExtension(ext: string): DocKind | null {
  return EXTENSION_KIND.get(ext.toLowerCase()) ?? null;
}

export function kindForFileName(name: string): DocKind | null {
  return NAME_KIND.get(name.toLowerCase()) ?? null;
}

export function languageForExtension(ext: string): string | null {
  return LANGUAGES[ext.toLowerCase()] ?? null;
}
