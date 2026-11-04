import { CaretDown, CaretRight } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';

import { useScrollRatio } from '../../hooks/useScrollRatio';
import { useSmoothWheel } from '../../hooks/useSmoothWheel';
import { createDomAdapter } from '../../lib/anchors';
import { getDocAdapter, registerDocAdapter } from '../../lib/docRegistry';
import * as platform from '../../lib/platform';
import type { OutlineItem, XmlDoc, XmlNode } from '../../lib/types';
import { useAppStore } from '../../store/appStore';
import ViewerSkeleton from './ViewerSkeleton';
import type { ViewerProps } from './viewerTypes';

const MAX_ROOT_CHILDREN = 1200;

function convertElement(element: Element): { node: XmlNode; count: number } {
  let count = 1;
  const children: XmlNode[] = [];
  for (const child of Array.from(element.children)) {
    const converted = convertElement(child);
    children.push(converted.node);
    count += converted.count;
  }

  const text = Array.from(element.childNodes)
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent ?? '')
    .join('')
    .trim();

  return {
    node: {
      name: element.nodeName,
      kind: 'element',
      attributes: Array.from(element.attributes).map((attribute) => ({
        name: attribute.name,
        value: attribute.value,
      })),
      text,
      children,
    },
    count,
  };
}

function parseXmlText(text: string): XmlDoc {
  const parsed = new DOMParser().parseFromString(text, 'application/xml');
  if (parsed.querySelector('parsererror')) {
    throw new Error('This XML file is not well-formed and cannot be displayed as a tree.');
  }
  const root = parsed.documentElement;
  if (!root) throw new Error('This XML file has no root element.');
  const converted = convertElement(root);
  return { root: converted.node, node_count: converted.count, truncated: false };
}

function XmlTreeNode({
  node,
  path,
  depth,
  defaultOpen,
}: {
  node: XmlNode;
  path: string;
  depth: number;
  defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const hasContent = node.children.length > 0 || node.text.length > 0;
  const id = `xml-${path}`;
  const shownChildren = node.children.slice(0, MAX_ROOT_CHILDREN);
  const hidden = node.children.length - shownChildren.length;

  if (node.kind === 'comment') {
    return (
      <div className="xml-node" id={id}>
        <div className="xml-row" style={{ paddingLeft: depth * 14 }}>
          <span className="xml-caret-spacer" />
          <span className="xml-comment">&lt;!-- {node.text} --&gt;</span>
        </div>
      </div>
    );
  }

  return (
    <div className="xml-node" id={id}>
      <button
        type="button"
        className="xml-row xml-row-button"
        style={{ paddingLeft: depth * 14 }}
        onClick={() => hasContent && setOpen((value) => !value)}
      >
        {hasContent ? (
          open ? <CaretDown size={12} /> : <CaretRight size={12} />
        ) : (
          <span className="xml-caret-spacer" />
        )}
        <span className="xml-bracket">&lt;</span>
        <span className="xml-tag">{node.name}</span>
        {node.attributes.map((attribute) => (
          <span className="xml-attr" key={attribute.name}>
            <span className="xml-attr-name">{attribute.name}</span>
            <span className="xml-bracket">=</span>
            <span className="xml-attr-value">&quot;{attribute.value}&quot;</span>
          </span>
        ))}
        <span className="xml-bracket">{hasContent ? '>' : ' />'}</span>
      </button>

      {open && hasContent && (
        <>
          {node.text && (
            <div className="xml-text" style={{ paddingLeft: (depth + 1) * 14 }}>
              {node.text}
            </div>
          )}
          {shownChildren.map((child, index) => (
            <XmlTreeNode
              key={`${path}-${index}`}
              node={child}
              path={`${path}-${index}`}
              depth={depth + 1}
              defaultOpen={false}
            />
          ))}
          {hidden > 0 && (
            <div className="xml-note" style={{ paddingLeft: (depth + 1) * 14 }}>
              {hidden.toLocaleString()} more nodes are hidden for performance.
            </div>
          )}
          <div className="xml-row xml-row-close" style={{ paddingLeft: depth * 14 }}>
            <span className="xml-caret-spacer" />
            <span className="xml-bracket">&lt;/</span>
            <span className="xml-tag">{node.name}</span>
            <span className="xml-bracket">&gt;</span>
          </div>
        </>
      )}
    </div>
  );
}

export default function XmlView({
  pane,
  onOutline,
  onStats,
  onLoaded,
  onError,
  onScrollRatio,
}: ViewerProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const treeRef = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<XmlDoc | null>(null);
  const smoothScroll = useAppStore((state) => state.settings.smoothScroll);

  const callbacks = useRef({ onOutline, onStats, onLoaded, onError, onScrollRatio });
  callbacks.current = { onOutline, onStats, onLoaded, onError, onScrollRatio };

  useScrollRatio(scrollRef, (ratio) => callbacks.current.onScrollRatio?.(ratio), Boolean(doc));
  useSmoothWheel(scrollRef, smoothScroll, Boolean(doc));

  useEffect(() => {
    let cancelled = false;
    setDoc(null);

    const load = platform.IS_TAURI
      ? platform.getXml(pane.file.path)
      : platform.readDocumentText(pane.file).then(parseXmlText);

    void load
      .then((xml) => {
        if (cancelled) return;
        setDoc(xml);
        callbacks.current.onStats({ nodes: xml.node_count });
        const outline: OutlineItem[] = xml.root.children
          .slice(0, 200)
          .map((child, index) => ({
            id: `xml-0-${index}`,
            text: child.name,
            level: 1,
          }));
        callbacks.current.onOutline(outline);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          callbacks.current.onError(
            error instanceof Error ? error.message : 'The XML file could not be read.',
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pane.file.key, pane.reloadNonce]);

  useEffect(() => {
    const scroll = scrollRef.current;
    const tree = treeRef.current;
    if (!scroll || !tree || !doc) return;

    const adapter = createDomAdapter(tree, scroll);
    const unregister = registerDocAdapter(pane.id, adapter);
    adapter.applyHighlights(pane.highlights);
    requestAnimationFrame(() => adapter.setScrollRatio(pane.scrollRatio));
    callbacks.current.onLoaded();

    return unregister;
  }, [doc, pane.id]);

  useEffect(() => {
    getDocAdapter(pane.id)?.applyHighlights(pane.highlights);
  }, [pane.highlights, pane.id]);

  if (!doc) return <ViewerSkeleton kind="xml" />;

  return (
    <div className="viewer-scroll xml-scroll" ref={scrollRef}>
      <div className="xml-tree" ref={treeRef}>
        <XmlTreeNode node={doc.root} path="0" depth={0} defaultOpen />
        {doc.truncated && (
          <div className="xml-note">
            This XML tree was truncated by the parser for performance.
          </div>
        )}
      </div>
    </div>
  );
}
