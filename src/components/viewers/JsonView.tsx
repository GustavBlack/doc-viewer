import { CaretDown, CaretRight, Copy } from '../ui/icons';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useScrollRatio } from '../../hooks/useScrollRatio';
import { createDomAdapter } from '../../lib/anchors';
import { registerDocAdapter } from '../../lib/docRegistry';
import { childPath, jsonType, parseJsonDocument } from '../../lib/json';
import * as platform from '../../lib/platform';
import type { DocAdapter, FindOptions } from '../../lib/types';
import { useAppStore } from '../../store/appStore';
import ViewerSkeleton from './ViewerSkeleton';
import type { ViewerProps } from './viewerTypes';

const PAGE = 500;

interface NodeProps {
  name: string | number | null;
  value: unknown;
  path: string;
  depth: number;
  open: Set<string>;
  toggle: (path: string) => void;
  limits: Map<string, number>;
  more: (path: string) => void;
}

function preview(value: unknown): string {
  const type = jsonType(value);
  if (type === 'array') return `[${(value as unknown[]).length}]`;
  if (type === 'object') return `{${Object.keys(value as object).length}}`;
  if (type === 'string') return JSON.stringify(value);
  return String(value);
}

function copy(text: string, what: string) {
  void navigator.clipboard.writeText(text).then(
    () => useAppStore.getState().toast(`${what} copied.`, 'success'),
    () => useAppStore.getState().toast('Could not copy to the clipboard.', 'error'),
  );
}

function JsonNode({ name, value, path, depth, open, toggle, limits, more }: NodeProps) {
  const type = jsonType(value);
  const container = type === 'array' || type === 'object';
  const isOpen = open.has(path);
  const entries = container
    ? type === 'array'
      ? (value as unknown[]).map((item, index) => [index, item] as const)
      : Object.entries(value as Record<string, unknown>)
    : [];
  const limit = limits.get(path) ?? PAGE;

  return (
    <div className="json-node" data-path={path}>
      <div className="json-row" style={{ paddingLeft: depth * 16 }}>
        {container ? (
          <button type="button" className="json-caret" onClick={() => toggle(path)} aria-expanded={isOpen} aria-label={isOpen ? 'Collapse' : 'Expand'}>
            {isOpen ? <CaretDown size={12} /> : <CaretRight size={12} />}
          </button>
        ) : (
          <span className="xml-caret-spacer" />
        )}
        {name !== null && <span className="json-key">{typeof name === 'number' ? name : JSON.stringify(name)}</span>}
        {name !== null && <span className="xml-bracket">: </span>}
        <span className={`json-value json-${type}`}>{container && isOpen ? (type === 'array' ? '[' : '{') : preview(value)}</span>
        <span className="json-actions" data-dv-skip>
          <button type="button" className="json-action" title="Copy path" onClick={() => copy(path, 'Path')}>
            {path}
          </button>
          <button type="button" className="json-action" title="Copy value" aria-label="Copy value" onClick={() => copy(JSON.stringify(value, null, 2), 'Value')}>
            <Copy size={11} />
          </button>
        </span>
      </div>
      {container && isOpen && (
        <>
          {entries.slice(0, limit).map(([key, child]) => (
            <JsonNode
              key={String(key)}
              name={key}
              value={child}
              path={childPath(path, key)}
              depth={depth + 1}
              open={open}
              toggle={toggle}
              limits={limits}
              more={more}
            />
          ))}
          {entries.length > limit && (
            <button type="button" className="xml-note json-more" style={{ marginLeft: (depth + 1) * 16 }} onClick={() => more(path)}>
              Show {Math.min(PAGE, entries.length - limit).toLocaleString()} more of {entries.length.toLocaleString()}
            </button>
          )}
          <div className="json-row" style={{ paddingLeft: depth * 16 }}>
            <span className="xml-caret-spacer" />
            <span className="json-value">{type === 'array' ? ']' : '}'}</span>
          </div>
        </>
      )}
    </div>
  );
}

/** Paths of every node whose key or scalar value matches the query. */
function searchJson(value: unknown, query: string, options: FindOptions): string[] {
  const results: string[] = [];
  const flags = options.caseSensitive ? '' : 'i';
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(options.wholeWord ? `\\b${escaped}\\b` : escaped, flags);
  const walk = (node: unknown, path: string, key: string | number | null) => {
    if (results.length > 5000) return;
    const type = jsonType(node);
    if (key !== null && pattern.test(String(key))) results.push(path);
    else if (type !== 'array' && type !== 'object' && pattern.test(String(node))) results.push(path);
    if (type === 'array') (node as unknown[]).forEach((item, index) => walk(item, childPath(path, index), index));
    if (type === 'object') Object.entries(node as Record<string, unknown>).forEach(([name, item]) => walk(item, childPath(path, name), name));
  };
  walk(value, '$', null);
  return results;
}

function byPath(tree: HTMLElement, path: string): HTMLElement | null {
  return Array.from(tree.querySelectorAll<HTMLElement>('[data-path]')).find((element) => element.dataset.path === path) ?? null;
}

function ancestors(path: string): string[] {
  const result: string[] = [];
  const pattern = /(\.[A-Za-z_$][\w$]*|\[[^\]]+\])/g;
  let current = '$';
  result.push(current);
  for (const match of path.slice(1).matchAll(pattern)) {
    current += match[0];
    result.push(current);
  }
  result.pop();
  return result;
}

export default function JsonView(props: ViewerProps) {
  const { pane } = props;
  const scrollRef = useRef<HTMLDivElement>(null);
  const treeRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{ value: unknown } | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set(['$']));
  const [limits, setLimits] = useState<Map<string, number>>(new Map());
  const callbacks = useRef(props);
  callbacks.current = props;

  useScrollRatio(scrollRef, (ratio) => callbacks.current.onScrollRatio?.(ratio), state !== null);

  useEffect(() => {
    let cancelled = false;
    setState(null);
    const load =
      pane.draft !== null
        ? Promise.resolve({ text: pane.draft, encoding: pane.encoding ?? pane.detectedEncoding ?? 'utf-8' })
        : platform.readDocumentText(pane.file, pane.encoding);
    void load
      .then(({ text, encoding }) => {
        if (cancelled) return;
        callbacks.current.onEncoding?.(encoding);
        const parsed = parseJsonDocument(text, pane.file.ext);
        if (parsed.error) {
          callbacks.current.onError(`This file is not valid JSON (${parsed.error}). Switch to Source to read it as text.`);
          return;
        }
        const top = parsed.value;
        const initial = new Set(['$']);
        if (jsonType(top) === 'object') {
          for (const key of Object.keys(top as object).slice(0, 50)) initial.add(childPath('$', key));
        }
        setOpen(initial);
        setState({ value: top });
        const count = jsonType(top) === 'array' ? (top as unknown[]).length : Object.keys((top as object) ?? {}).length;
        callbacks.current.onStats({ nodes: count });
        callbacks.current.onOutline(
          jsonType(top) === 'object'
            ? Object.keys(top as object).slice(0, 300).map((key) => ({ id: childPath('$', key), text: key, level: 1 }))
            : [],
        );
      })
      .catch((error: unknown) => {
        if (!cancelled) callbacks.current.onError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      cancelled = true;
    };
  }, [pane.file, pane.reloadNonce, pane.encoding, pane.draft, pane.detectedEncoding]);

  const toggle = useCallback((path: string) => {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }, []);
  const more = useCallback((path: string) => {
    setLimits((current) => new Map(current).set(path, (current.get(path) ?? PAGE) + PAGE));
  }, []);

  const valueRef = useRef<unknown>(null);
  valueRef.current = state?.value;

  useEffect(() => {
    const tree = treeRef.current;
    const scroller = scrollRef.current;
    if (!tree || !scroller || !state) return;
    const base = createDomAdapter(tree, scroller, { owner: pane.id });
    const adapter: DocAdapter = {
      ...base,
      supportsHighlights: false,
      find(query, options = {}) {
        const paths = query.trim() ? searchJson(valueRef.current, query.trim(), options) : [];
        let index = -1;
        let mark: Element | null = null;
        const reveal = (next: number) => {
          if (paths.length === 0) return;
          index = (next + paths.length) % paths.length;
          const path = paths[index];
          setOpen((current) => new Set([...current, ...ancestors(path)]));
          requestAnimationFrame(() => {
            mark?.classList.remove('is-found');
            mark = byPath(tree, path);
            mark?.classList.add('is-found');
            mark?.scrollIntoView({ block: 'center' });
          });
        };
        if (paths.length) reveal(0);
        return {
          get count() {
            return paths.length;
          },
          get index() {
            return index;
          },
          pending: false,
          next: () => reveal(index + 1),
          prev: () => reveal(index - 1),
          clear: () => mark?.classList.remove('is-found'),
          subscribe: () => () => {},
        };
      },
      goTo(item) {
        byPath(tree, item.id)?.scrollIntoView({ block: 'start' });
      },
    };
    const unregister = registerDocAdapter(pane.id, adapter);
    requestAnimationFrame(() => {
      adapter.setScrollRatio(pane.scrollRatio);
      callbacks.current.onLoaded();
    });
    return unregister;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, pane.id]);

  const tree = useMemo(
    () =>
      state ? <JsonNode name={null} value={state.value} path="$" depth={0} open={open} toggle={toggle} limits={limits} more={more} /> : null,
    [state, open, toggle, limits, more],
  );

  if (!state) return <ViewerSkeleton kind="code" />;

  return (
    <div className="viewer-scroll xml-scroll" ref={scrollRef} tabIndex={0} aria-label={`${pane.file.name}, JSON tree`}>
      <div className="xml-toolbar" data-dv-skip>
        <button type="button" className="sheet-tool" onClick={() => setOpen(new Set(['$']))}>
          Collapse all
        </button>
      </div>
      <div className="xml-tree json-tree" ref={treeRef}>
        {tree}
      </div>
    </div>
  );
}
