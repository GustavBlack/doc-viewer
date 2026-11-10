import hljs from 'highlight.js/lib/core';
import type { LanguageFn } from 'highlight.js';

import { languageForExtension } from './formats';

/**
 * Syntax highlighting with highlight.js core and on-demand grammars. Each
 * grammar is its own small chunk, loaded the first time a document needs it.
 */
const LOADERS: Record<string, () => Promise<{ default: LanguageFn }>> = {
  javascript: () => import('highlight.js/lib/languages/javascript'),
  typescript: () => import('highlight.js/lib/languages/typescript'),
  python: () => import('highlight.js/lib/languages/python'),
  rust: () => import('highlight.js/lib/languages/rust'),
  go: () => import('highlight.js/lib/languages/go'),
  java: () => import('highlight.js/lib/languages/java'),
  c: () => import('highlight.js/lib/languages/c'),
  cpp: () => import('highlight.js/lib/languages/cpp'),
  csharp: () => import('highlight.js/lib/languages/csharp'),
  css: () => import('highlight.js/lib/languages/css'),
  scss: () => import('highlight.js/lib/languages/scss'),
  less: () => import('highlight.js/lib/languages/less'),
  bash: () => import('highlight.js/lib/languages/bash'),
  dos: () => import('highlight.js/lib/languages/dos'),
  powershell: () => import('highlight.js/lib/languages/powershell'),
  sql: () => import('highlight.js/lib/languages/sql'),
  ruby: () => import('highlight.js/lib/languages/ruby'),
  php: () => import('highlight.js/lib/languages/php'),
  swift: () => import('highlight.js/lib/languages/swift'),
  kotlin: () => import('highlight.js/lib/languages/kotlin'),
  lua: () => import('highlight.js/lib/languages/lua'),
  r: () => import('highlight.js/lib/languages/r'),
  dart: () => import('highlight.js/lib/languages/dart'),
  json: () => import('highlight.js/lib/languages/json'),
  yaml: () => import('highlight.js/lib/languages/yaml'),
  ini: () => import('highlight.js/lib/languages/ini'),
  properties: () => import('highlight.js/lib/languages/properties'),
  diff: () => import('highlight.js/lib/languages/diff'),
  latex: () => import('highlight.js/lib/languages/latex'),
  protobuf: () => import('highlight.js/lib/languages/protobuf'),
  gradle: () => import('highlight.js/lib/languages/gradle'),
  cmake: () => import('highlight.js/lib/languages/cmake'),
  nix: () => import('highlight.js/lib/languages/nix'),
  perl: () => import('highlight.js/lib/languages/perl'),
  elixir: () => import('highlight.js/lib/languages/elixir'),
  haskell: () => import('highlight.js/lib/languages/haskell'),
  scala: () => import('highlight.js/lib/languages/scala'),
  clojure: () => import('highlight.js/lib/languages/clojure'),
  fsharp: () => import('highlight.js/lib/languages/fsharp'),
  vbnet: () => import('highlight.js/lib/languages/vbnet'),
  objectivec: () => import('highlight.js/lib/languages/objectivec'),
  x86asm: () => import('highlight.js/lib/languages/x86asm'),
  xml: () => import('highlight.js/lib/languages/xml'),
  graphql: () => import('highlight.js/lib/languages/graphql'),
  markdown: () => import('highlight.js/lib/languages/markdown'),
  makefile: () => import('highlight.js/lib/languages/makefile'),
  dockerfile: () => import('highlight.js/lib/languages/dockerfile'),
};

const ALIASES: Record<string, string> = {
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript', node: 'javascript',
  ts: 'typescript', tsx: 'typescript', py: 'python', python3: 'python', rs: 'rust',
  sh: 'bash', shell: 'bash', zsh: 'bash', console: 'bash', yml: 'yaml', html: 'xml', htm: 'xml',
  svg: 'xml', vue: 'xml', svelte: 'xml', xhtml: 'xml', 'c++': 'cpp', cc: 'cpp', hpp: 'cpp',
  h: 'c', cs: 'csharp', 'c#': 'csharp', toml: 'ini', cfg: 'ini', conf: 'ini', jsonc: 'json',
  json5: 'json', md: 'markdown', ps: 'powershell', ps1: 'powershell', pwsh: 'powershell',
  rb: 'ruby', kt: 'kotlin', tex: 'latex', proto: 'protobuf', golang: 'go', bat: 'dos',
  cmd: 'dos', patch: 'diff', docker: 'dockerfile', make: 'makefile', mk: 'makefile',
  objc: 'objectivec', 'objective-c': 'objectivec', vb: 'vbnet', asm: 'x86asm', gql: 'graphql',
  fs: 'fsharp', ex: 'elixir', exs: 'elixir', hs: 'haskell', clj: 'clojure', pl: 'perl',
};

const pending = new Map<string, Promise<boolean>>();

export function resolveLanguage(name: string | null | undefined): string | null {
  if (!name) return null;
  const key = name.toLowerCase();
  const resolved = ALIASES[key] ?? key;
  return resolved in LOADERS ? resolved : null;
}

export function languageForFile(ext: string, name = ''): string | null {
  const byName = name.toLowerCase();
  const fromName = byName === 'dockerfile' ? 'dockerfile' : byName === 'makefile' ? 'makefile' : null;
  return resolveLanguage(languageForExtension(ext) ?? fromName);
}

export function ensureLanguage(language: string): Promise<boolean> {
  if (hljs.getLanguage(language)) return Promise.resolve(true);
  let task = pending.get(language);
  if (!task) {
    const load = LOADERS[language];
    if (!load) return Promise.resolve(false);
    task = load().then(
      (module) => {
        hljs.registerLanguage(language, module.default);
        return true;
      },
      () => false,
    );
    pending.set(language, task);
  }
  return task;
}

/** Highlighted HTML. highlight.js escapes its input, so the markup is safe. */
export function highlightCode(code: string, language: string): string {
  return hljs.highlight(code, { language, ignoreIllegals: true }).value;
}

/**
 * Split highlighted markup into lines, closing open spans at each newline and
 * reopening them on the next line, so lines can be rendered independently.
 */
export function splitHighlightedLines(html: string): string[] {
  const lines: string[] = [];
  const open: string[] = [];
  let current = '';
  const pattern = /<span[^>]*>|<\/span>|\n|[^<\n]+|</g;
  for (const match of html.matchAll(pattern)) {
    const token = match[0];
    if (token === '\n') {
      lines.push(current + '</span>'.repeat(open.length));
      current = open.join('');
    } else if (token.startsWith('<span')) {
      open.push(token);
      current += token;
    } else if (token === '</span>') {
      open.pop();
      current += token;
    } else {
      current += token;
    }
  }
  lines.push(current + '</span>'.repeat(open.length));
  return lines;
}
