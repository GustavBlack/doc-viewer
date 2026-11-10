import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

import { ZOOM_MAX, ZOOM_MIN } from '../../app/actions';
import { registerDocAdapter } from '../../lib/docRegistry';
import { mimeFor } from '../../lib/domPost';
import * as platform from '../../lib/platform';
import type { DocAdapter } from '../../lib/types';
import { clamp } from '../../lib/utils';
import { useAppStore } from '../../store/appStore';
import ViewerSkeleton from './ViewerSkeleton';
import type { ViewerProps } from './viewerTypes';

type Backdrop = 'theme' | 'light' | 'dark' | 'checker';

/**
 * Images and SVG drawings (C11, C16). SVG is shown through <img> with a blob
 * URL, so scripts and external references inside it cannot run.
 */
export default function ImageView(props: ViewerProps) {
  const { pane } = props;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const [fit, setFit] = useState(true);
  const [backdrop, setBackdrop] = useState<Backdrop>(pane.file.ext === 'svg' ? 'light' : 'theme');
  const callbacks = useRef(props);
  callbacks.current = props;

  useEffect(() => {
    let cancelled = false;
    let created: string | null = null;
    setUrl(null);
    void platform
      .readDocumentBytes(pane.file)
      .then((bytes) => {
        if (cancelled) return;
        created = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mimeFor(pane.file.name) }));
        setUrl(created);
      })
      .catch((error: unknown) => {
        if (!cancelled) callbacks.current.onError(error instanceof Error ? error.message : 'The image could not be read.');
      });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [pane.file, pane.reloadNonce]);

  useEffect(() => {
    const root = scrollRef.current;
    if (!root || !url) return;
    const adapter: DocAdapter = {
      supportsHighlights: false,
      supportsFind: false,
      getRoot: () => root,
      getScrollElement: () => root,
      applyHighlights: () => ({ applied: 0, orphanedIds: [] }),
      createHighlight: () => null,
      scrollToHighlight() {},
      find: () => ({ count: 0, index: -1, pending: false, next() {}, prev() {}, clear() {}, subscribe: () => () => {} }),
      goTo() {},
      getScrollRatio: () => 0,
      setScrollRatio() {},
    };
    callbacks.current.onOutline([]);
    return registerDocAdapter(pane.id, adapter);
  }, [url, pane.id]);

  // A zoom change from the keyboard leaves fit mode.
  const zoom = clamp(pane.zoom || 1, ZOOM_MIN, ZOOM_MAX);
  const lastZoom = useRef(zoom);
  useEffect(() => {
    if (lastZoom.current !== zoom) setFit(false);
    lastZoom.current = zoom;
  }, [zoom]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element || !url) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      const live = useAppStore.getState().panes.find((item) => item.id === pane.id);
      const next = clamp((live?.zoom ?? 1) * Math.exp(-event.deltaY * 0.0015), ZOOM_MIN, ZOOM_MAX);
      useAppStore.getState().updatePane(pane.id, { zoom: next, zoomMode: 'custom' });
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [url, pane.id]);

  const pan = (event: ReactPointerEvent<HTMLDivElement>) => {
    const element = scrollRef.current;
    if (!element || event.button !== 0 || fit) return;
    const start = { x: event.clientX, y: event.clientY, left: element.scrollLeft, top: element.scrollTop };
    element.setPointerCapture(event.pointerId);
    const move = (moveEvent: PointerEvent) => {
      element.scrollLeft = start.left - (moveEvent.clientX - start.x);
      element.scrollTop = start.top - (moveEvent.clientY - start.y);
    };
    const up = () => {
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', up);
    };
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up);
  };

  if (!url) return <ViewerSkeleton kind="image" />;

  const width = natural ? natural.width * zoom : undefined;

  return (
    <div className="image-view">
      <div className="pdf-toolbar" data-dv-skip>
        <button type="button" className={`sheet-tool ${fit ? 'is-active' : ''}`} aria-pressed={fit} onClick={() => setFit(true)}>
          Fit
        </button>
        <button
          type="button"
          className={`sheet-tool ${!fit && zoom === 1 ? 'is-active' : ''}`}
          onClick={() => {
            setFit(false);
            useAppStore.getState().updatePane(pane.id, { zoom: 1, zoomMode: 'custom' });
          }}
        >
          100%
        </button>
        {!fit && <span className="pdf-zoom-value">{Math.round(zoom * 100)}%</span>}
        <span className="status-spacer" />
        <span className="text-note">Background</span>
        {(['theme', 'light', 'dark', 'checker'] as Backdrop[]).map((option) => (
          <button
            key={option}
            type="button"
            className={`sheet-tool ${backdrop === option ? 'is-active' : ''}`}
            aria-pressed={backdrop === option}
            onClick={() => setBackdrop(option)}
          >
            {option === 'checker' ? 'Checkerboard' : option.charAt(0).toUpperCase() + option.slice(1)}
          </button>
        ))}
      </div>
      <div
        className={`viewer-scroll image-scroll backdrop-${backdrop} ${fit ? 'is-fit' : 'is-pannable'}`}
        ref={scrollRef}
        tabIndex={0}
        onPointerDown={pan}
        aria-label={`${pane.file.name}, image`}
      >
        <img
          src={url}
          alt={pane.file.name}
          draggable={false}
          style={fit ? undefined : { width, maxWidth: 'none', maxHeight: 'none' }}
          onLoad={(event) => {
            const image = event.currentTarget;
            setNatural({ width: image.naturalWidth || 300, height: image.naturalHeight || 150 });
            callbacks.current.onStats({ width: image.naturalWidth, height: image.naturalHeight });
            callbacks.current.onLoaded();
          }}
          onError={() => callbacks.current.onError('This image could not be decoded.')}
        />
      </div>
    </div>
  );
}
