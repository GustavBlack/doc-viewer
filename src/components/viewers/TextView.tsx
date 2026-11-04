import hljs from 'highlight.js';
import { useEffect, useMemo, useRef, useState } from 'react';

import { useScrollRatio } from '../../hooks/useScrollRatio';
import { useSmoothWheel } from '../../hooks/useSmoothWheel';
import { createDomAdapter } from '../../lib/anchors';
import { getDocAdapter, registerDocAdapter } from '../../lib/docRegistry';
import * as platform from '../../lib/platform';
import { useAppStore } from '../../store/appStore';
import ViewerSkeleton from './ViewerSkeleton';
import type { ViewerProps } from './viewerTypes';

const MAX_HIGHLIGHT_CHARS = 1_500_000;

const LANGUAGE_BY_EXT: Record<string, string> = {
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  rs: 'rust',
  go: 'go',
  java: 'java',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  hpp: 'cpp',
  cc: 'cpp',
  cs: 'csharp',
  css: 'css',
  scss: 'scss',
  less: 'less',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  bat: 'dos',
  cmd: 'dos',
  ps1: 'powershell',
  sql: 'sql',
  rb: 'ruby',
  php: 'php',
  swift: 'swift',
  kt: 'kotlin',
  lua: 'lua',
  r: 'r',
  dart: 'dart',
  json: 'json',
  jsonc: 'json',
  yaml: 'yaml',
  yml: 'yaml',
  toml: 'ini',
  ini: 'ini',
  cfg: 'ini',
  conf: 'ini',
  xml: 'xml',
  svg: 'xml',
  html: 'xml',
  htm: 'xml',
  graphql: 'graphql',
  gql: 'graphql',
};

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export default function TextView({
  pane,
  onOutline,
  onStats,
  onLoaded,
  onError,
  onScrollRatio,
}: ViewerProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const [text, setText] = useState('');
  const smoothScroll = useAppStore((state) => state.settings.smoothScroll);

  const callbacks = useRef({ onOutline, onStats, onLoaded, onError, onScrollRatio });
  callbacks.current = { onOutline, onStats, onLoaded, onError, onScrollRatio };

  useScrollRatio(scrollRef, (ratio) => callbacks.current.onScrollRatio?.(ratio), text !== '');
  useSmoothWheel(scrollRef, smoothScroll, text !== '');

  useEffect(() => {
    let cancelled = false;
    setText('');

    void platform
      .readDocumentText(pane.file)
      .then((contents) => {
        if (cancelled) return;
        setText(contents);
        const words = contents.trim().length > 0 ? contents.trim().split(/\s+/).length : 0;
        callbacks.current.onStats({ words, minutes: words / 220 });
        callbacks.current.onOutline([]);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          callbacks.current.onError(
            error instanceof Error ? error.message : 'The file could not be read.',
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pane.file.key, pane.reloadNonce]);

  const highlighted = useMemo(() => {
    if (pane.file.kind !== 'code') return '';
    if (text.length > MAX_HIGHLIGHT_CHARS) return escapeHtml(text);
    const language = LANGUAGE_BY_EXT[pane.file.ext.toLowerCase()];
    if (!language || !hljs.getLanguage(language)) return escapeHtml(text);
    try {
      return hljs.highlight(text, { language, ignoreIllegals: true }).value;
    } catch {
      return escapeHtml(text);
    }
  }, [pane.file.ext, pane.file.kind, text]);

  useEffect(() => {
    const root = preRef.current;
    const scroll = scrollRef.current;
    if (!root || !scroll || text === '') return;

    const adapter = createDomAdapter(root, scroll);
    const unregister = registerDocAdapter(pane.id, adapter);
    adapter.applyHighlights(pane.highlights);
    requestAnimationFrame(() => adapter.setScrollRatio(pane.scrollRatio));
    callbacks.current.onLoaded();

    return unregister;
  }, [text, pane.id]);

  useEffect(() => {
    getDocAdapter(pane.id)?.applyHighlights(pane.highlights);
  }, [pane.highlights, pane.id]);

  if (text === '') return <ViewerSkeleton kind={pane.file.kind} />;

  return (
    <div className="viewer-scroll text-scroll" ref={scrollRef}>
      {pane.file.kind === 'code' ? (
        <pre className="text-body code-body" ref={preRef}>
          <code
            className="hljs"
            dangerouslySetInnerHTML={{ __html: highlighted }}
          />
        </pre>
      ) : (
        <pre className="text-body" ref={preRef}>
          {text}
        </pre>
      )}
    </div>
  );
}
