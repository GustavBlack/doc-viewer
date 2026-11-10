import { en, type MessageKey } from './en';

/** Look up an interface string and fill {placeholders}. */
export function t(key: MessageKey, values: Record<string, string | number> = {}): string {
  const template: string = en[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? `{${name}}`));
}

export type { MessageKey };
