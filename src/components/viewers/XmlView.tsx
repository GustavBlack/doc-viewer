import { CaretDown, CaretRight, Warning } from '../ui/icons';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useScrollRatio } from '../../hooks/useScrollRatio';
import { searchOffsets } from '../../lib/anchors';
import { registerDocAdapter } from '../../lib/docRegistry';
import * as platform from '../../lib/platform';
import type { DocAdapter, OutlineItem, XmlDoc, XmlNode } from '../../lib/types';
import { useAppStore } from '../../store/appStore';
import ViewerSkeleton from './ViewerSkeleton';
import type { ViewerProps } from './viewerTypes';

const PAGE = 1000;
const EXPAND_ALL_LIMIT = 5000;

/* Browser fallback ------------------------------------------------------ */

function convert(node: Node, counter: { count: number }): XmlNode | null {
  counter.count += 1;
  if (node.nodeType === Node.COMMENT_NODE) {
    return { name: '#comment', kind: 'comment', attributes: [], text: (node.textContent ?? '').trim(), children: [] };
  }
  if (node.nodeType === Node.PROCESSING_INSTRUCTION_NODE) {
    const pi = node as ProcessingInstruction;
    return { name: pi.target, kind: 'pi', attributes: [], text: pi.data, children: [] };
  }
  if (node.nodeType === Node.CDATA_SECTION_NODE) {
    return { name: '#cdata', kind: 'cdata', attributes: [], text: node.textContent ?? '', children: [] };
  }
  if (node.nodeType === Node.TEXT_NODE) {
    const text = (node.textContent ?? '').trim();
    return text ? { name: '#text', kind: 'text', attributes: [], text, children: [] } : null;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  const element = node as Element;
  const childNodes = Array.from(element.childNodes);
  const hasElements = childNodes.some((child) => child.nodeType === Node.ELEMENT_NODE);
  const children = hasElements
    ? childNodes.map((child) => convert(child, counter)).filter((child): child is XmlNode => Boolean(child))
    : childNodes.filter((child) => child.nodeType === Node.COMMENT_NODE).map((child) => convert(child, counter)!);
  return {
    name: element.nodeName,
    kind: 'element',
    attributes: Array.from(element.attributes).map((attribute) => ({ name: attribute.name, value: attribute.value })),
    text: hasElements ? '' : (element.textContent ?? '').trim(),
    children,
  };
}

export function parseXmlText(text: string): XmlDoc {
  const parsed = new DOMParser().parseFromString(text, 'application/xml');
  const error = parsed.querySelector('parsererror');
  if (error || !parsed.documentElement) {
    return {
      root: { name: 'document', kind: 'element', attributes: [], text: '', children: [] },
      node_count: 0,
      truncated: false,
      error: (error?.textContent ?? 'This XML file is not well-formed.').split('\n')[0],
    };
  }
  const counter = { count: 0 };
  return { root: convert(parsed.documentElement, counter)!, node_count: counter.count, truncated: false, error: null };
}

/* Labels ---------------------------------------------------------------- */

const LABEL_ATTRIBUTES = ['id', 'name', 'key', 'title', 'type', 'ref'];

export function nodeLabel(node: XmlNode): string {
  for (const attribute of LABEL_ATTRIBUTES) {
    const hit = node.attributes.find((item) => item.name === attribute || item.name.endsWith(`:${attribute}`));
    if (hit?.value) return `${node.name} (${hit.value})`;
  }
  if (node.text && node.text.length <= 40) return `${node.name}: ${node.text}`;
  return node.name;
}

function QName({ name, className }: { name: string; className: string }) {
  const colon = name.indexOf(':');
  if (colon <= 0) return <span className={className}>{name}</span>;
  return (
    <span className={className}>
      <span className="xml-prefix">{name.slice(0, colon + 1)}</span>
      {name.slice(colon + 1)}
    </span>
  );
}

/* Tree ------------------------------------------------------------------ */

interface NodeProps {
  node: XmlNode;
  path: string;
  depth: number;
  open: Set<string>;
  toggle: (path: string) => void;
  limits: Map<string, number>;
  more: (path: string) => void;
  found: string | null;
}

const XmlTreeNode = memo(function XmlTreeNode({ node, path, depth, open, toggle, limits, more, found }: NodeProps) {
  const indent = { paddingLeft: depth * 14 };
  const isFound = found === path;
  const id = `xml-${path}`;

  if (node.kind === 'comment') {
    return (
      <div className={`xml-node${isFound ? ' is-found' : ''}`} id={id}>
        <div className="xml-row" style={indent}>
          <span className="xml-caret-spacer" />
          <span className="xml-comment">&lt;!-- {node.text} --&gt;</span>
        </div>
      </div>
    );
  }
  if (node.kind === 'text' || node.kind === 'cdata') {
    return (
      <div className={`xml-node${isFound ? ' is-found' : ''}`} id={id}>
        <div className="xml-text" style={{ paddingLeft: depth * 14 + 15 }}>
          {node.kind === 'cdata' ? <span className="xml-bracket">&lt;![CDATA[</span> : null}
          {node.text}
          {node.kind === 'cdata' ? <span className="xml-bracket">]]&gt;</span> : null}
        </div>
      </div>
    );
  }
  if (node.kind === 'pi' || node.kind === 'doctype') {
    return (
      <div className={`xml-node${isFound ? ' is-found' : ''}`} id={id}>
        <div className="xml-row" style={indent}>
          <span className="xml-caret-spacer" />
          <span className="xml-meta">
            {node.kind === 'pi' ? `<?${node.name} ${node.text}?>` : `<${node.name} ${node.text}>`}
          </span>
        </div>
      </div>
    );
  }

  const hasContent = node.children.length > 0 || node.text.length > 0;
  const isOpen = open.has(path);
  const limit = limits.get(path) ?? PAGE;
  const shown = node.children.slice(0, limit);

  return (
    <div className={`xml-node${isFound ? ' is-found' : ''}`} id={id}>
      <button
        type="button"
        className="xml-row xml-row-button"
        style={indent}
        aria-expanded={hasContent ? isOpen : undefined}
        onClick={() => hasContent && toggle(path)}
      >
        {hasContent ? isOpen ? <CaretDown size={12} /> : <CaretRight size={12} /> : <span className="xml-caret-spacer" />}
        <span className="xml-bracket">&lt;</span>
        <QName name={node.name} className="xml-tag" />
        {node.attributes.map((attribute) => (
          <span className="xml-attr" key={attribute.name}>
            {' '}
            <QName name={attribute.name} className="xml-attr-name" />
            <span className="xml-bracket">=</span>
            <span className="xml-attr-value">&quot;{attribute.value}&quot;</span>
          </span>
        ))}
        <span className="xml-bracket">{hasContent ? '>' : ' />'}</span>
        {!isOpen && hasContent && node.text && <span className="xml-inline-text">{node.text.slice(0, 80)}</span>}
      </button>

      {isOpen && hasContent && (
        <>
          {node.text && (
            <div className="xml-text" style={{ paddingLeft: (depth + 1) * 14 + 15 }}>
              {node.text}
            </div>
          )}
          {shown.map((child, index) => (
            <XmlTreeNode
              key={index}
              node={child}
              path={`${path}-${index}`}
              depth={depth + 1}
              open={open}
              toggle={toggle}
              limits={limits}
              more={more}
              found={found && found.startsWith(`${path}-${index}`) ? found : null}
            />
          ))}
          {node.children.length > limit && (
            <button type="button" className="xml-note json-more" style={{ marginLeft: (depth + 1) * 14 }} onClick={() => more(path)}>
              Show {Math.min(PAGE, node.children.length - limit).toLocaleString()} more of {node.children.length.toLocaleString()} nodes
            </button>
          )}
          <div className="xml-row xml-row-close" style={indent}>
            <span className="xml-caret-spacer" />
            <span className="xml-bracket">&lt;/</span>
            <QName name={node.name} className="xml-tag" />
            <span className="xml-bracket">&gt;</span>
          </div>
        </>
      )}
    </div>
  );
});

function collectPaths(node: XmlNode, path: string, depth: number, maxDepth: number, out: string[]): void {
  if (node.kind !== 'element' || out.length > EXPAND_ALL_LIMIT) return;
  if (node.children.length > 0 || node.text) out.push(path);
  if (depth >= maxDepth) return;
  node.children.forEach((child, index) => collectPaths(child, `${path}-${index}`, depth + 1, maxDepth, out));
}

function nodeAt(root: XmlNode, path: string): XmlNode | null {
  let node: XmlNode | undefined = root;
  for (const part of path.split('-').slice(1)) node = node?.children[Number(part)];
  return node ?? null;
}

export default function XmlView(props: ViewerProps) {
  const { pane } = props;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<XmlDoc | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set(['0']));
  const [limits, setLimits] = useState<Map<string, number>>(new Map());
  const [found, setFound] = useState<string | null>(null);
  const callbacks = useRef(props);
  callbacks.current = props;

  useScrollRatio(scrollRef, (ratio) => callbacks.current.onScrollRatio?.(ratio), Boolean(doc));

  useEffect(() => {
    let cancelled = false;
    setDoc(null);
    const load =
      platform.IS_TAURI && !pane.file.webFile
        ? platform.getXml(pane.file.path)
        : platform.readDocumentText(pane.file, pane.encoding).then(({ text }) => parseXmlText(text));

    void load
      .then((xml) => {
        if (cancelled) return;
        setDoc(xml);
        const initial = new Set(['0']);
        xml.root.children.slice(0, 20).forEach((child, index) => {
          if (child.children.length <= 50) initial.add(`0-${index}`);
        });
        setOpen(initial);
        callbacks.current.onStats({ nodes: xml.node_count });
        const outline: OutlineItem[] = xml.root.children
          .map((child, index) => ({ child, index }))
          .filter(({ child }) => child.kind === 'element')
          .slice(0, 300)
          .map(({ child, index }) => ({ id: `0-${index}`, text: nodeLabel(child), level: 1 }));
        callbacks.current.onOutline(outline);
      })
      .catch((error: unknown) => {
        if (!cancelled) callbacks.current.onError(error instanceof Error ? error.message : 'The XML file could not be read.');
      });
    return () => {
      cancelled = true;
    };
  }, [pane.file, pane.reloadNonce, pane.encoding]);

  const toggle = useCallback((path: string) => {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }, []);
  const more = useCallback((path: string) => setLimits((current) => new Map(current).set(path, (current.get(path) ?? PAGE) + PAGE)), []);

  const reveal = useCallback((path: string) => {
    const parts = path.split('-');
    const ancestors = parts.slice(0, -1).map((_, index) => parts.slice(0, index + 1).join('-'));
    setOpen((current) => new Set([...current, ...ancestors]));
    setFound(path);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const element = scrollRef.current?.querySelector(`#xml-${CSS.escape(path)}`);
        element?.scrollIntoView({ block: 'center' });
      }),
    );
  }, []);

  const docRef = useRef(doc);
  docRef.current = doc;
  useEffect(() => {
    const root = scrollRef.current;
    if (!root || !doc) return;

    const adapter: DocAdapter = {
      supportsHighlights: false,
      supportsFind: true,
      getRoot: () => root,
      getScrollElement: () => root,
      applyHighlights: () => ({ applied: 0, orphanedIds: [] }),
      createHighlight: () => null,
      scrollToHighlight() {},
      find(query, options) {
        // Search the node model, so collapsed nodes are found too (U6).
        const matches: string[] = [];
        const walk = (node: XmlNode, path: string) => {
          if (matches.length > 5000) return;
          const haystack = [node.kind === 'element' ? node.name : '', node.text, ...node.attributes.flatMap((item) => [item.name, item.value])].join(' ');
          if (query.trim() && searchOffsets(haystack, query, options).length > 0) matches.push(path);
          node.children.forEach((child, index) => walk(child, `${path}-${index}`));
        };
        if (docRef.current) walk(docRef.current.root, '0');
        let active = -1;
        const step = (next: number) => {
          if (matches.length === 0) return;
          active = (next + matches.length) % matches.length;
          reveal(matches[active]);
        };
        if (matches.length) step(0);
        return {
          get count() {
            return matches.length;
          },
          get index() {
            return active;
          },
          pending: false,
          next: () => step(active + 1),
          prev: () => step(active - 1),
          clear: () => setFound(null),
          subscribe: () => () => {},
        };
      },
      goTo(item) {
        reveal(item.id);
      },
      getScrollRatio() {
        const max = root.scrollHeight - root.clientHeight;
        return max > 0 ? root.scrollTop / max : 0;
      },
      setScrollRatio(ratio) {
        const max = root.scrollHeight - root.clientHeight;
        root.scrollTop = max > 0 ? max * ratio : 0;
      },
    };
    const unregister = registerDocAdapter(pane.id, adapter);
    requestAnimationFrame(() => {
      adapter.setScrollRatio(useAppStore.getState().panes.find((item) => item.id === pane.id)?.scrollRatio ?? 0);
      callbacks.current.onLoaded();
    });
    return unregister;
  }, [doc, pane.id, reveal]);

  const expand = (maxDepth: number) => {
    if (!doc) return;
    const paths: string[] = [];
    collectPaths(doc.root, '0', 0, maxDepth, paths);
    if (paths.length > EXPAND_ALL_LIMIT) {
      useAppStore.getState().toast('This document is too large to expand completely. Expanding the first levels.', 'info');
    }
    setOpen(new Set(paths.slice(0, EXPAND_ALL_LIMIT)));
  };

  const tree = useMemo(
    () => (doc ? <XmlTreeNode node={doc.root} path="0" depth={0} open={open} toggle={toggle} limits={limits} more={more} found={found} /> : null),
    [doc, open, toggle, limits, more, found],
  );

  if (!doc) return <ViewerSkeleton kind="xml" />;

  return (
    <div className="viewer-scroll xml-scroll" ref={scrollRef} tabIndex={0} aria-label={`${pane.file.name}, XML tree`}>
      {doc.error && (
        <div className="viewer-banner" role="alert">
          <Warning size={15} />
          <span>
            This file is not well-formed ({doc.error}). Showing the part that could be read. Switch to Source to see the full text.
          </span>
        </div>
      )}
      <div className="xml-toolbar" data-dv-skip>
        <button type="button" className="sheet-tool" onClick={() => expand(Number.POSITIVE_INFINITY)}>
          Expand all
        </button>
        <button type="button" className="sheet-tool" onClick={() => expand(2)}>
          Expand to level 2
        </button>
        <button type="button" className="sheet-tool" onClick={() => setOpen(new Set(['0']))}>
          Collapse all
        </button>
        {nodeAt(doc.root, '0') && <span className="text-note">{doc.node_count.toLocaleString()} nodes</span>}
      </div>
      <div className="xml-tree">
        {tree}
        {doc.truncated && <div className="xml-note">This XML tree was truncated for performance (node or depth limit).</div>}
      </div>
    </div>
  );
}
