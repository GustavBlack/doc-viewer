import { ArrowDown, ArrowUp, MagnifyingGlass, X } from './ui/icons';
import { useEffect, useReducer, useRef, useState } from 'react';

import { getDocAdapter } from '../lib/docRegistry';
import { onPaneCommand } from '../lib/paneCommands';
import type { FindController, FindOptions } from '../lib/types';

interface FindBarProps {
  paneId: string;
  nonce: number;
  seed: string;
  onClose: () => void;
}

export default function FindBar({ paneId, nonce, seed, onClose }: FindBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const controllerRef = useRef<FindController | null>(null);
  const [query, setQuery] = useState(seed);
  const [options, setOptions] = useState<FindOptions>({});
  const [, refresh] = useReducer((value: number) => value + 1, 0);

  const supported = Boolean(getDocAdapter(paneId)?.supportsFind);

  // Every Ctrl+F refocuses and reselects, and takes a fresh selection (U2).
  useEffect(() => {
    if (seed) setQuery(seed);
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [nonce, seed]);

  useEffect(() => {
    if (!supported) return;
    let unsubscribe: (() => void) | undefined;
    const timer = window.setTimeout(() => {
      controllerRef.current?.clear();
      const adapter = getDocAdapter(paneId);
      if (!adapter || !query.trim()) {
        controllerRef.current = null;
        refresh();
        return;
      }
      const controller = adapter.find(query, options);
      controllerRef.current = controller;
      unsubscribe = controller.subscribe(refresh);
      refresh();
    }, 140);
    return () => {
      window.clearTimeout(timer);
      unsubscribe?.();
    };
  }, [paneId, query, options, supported]);

  useEffect(() => () => controllerRef.current?.clear(), []);

  const step = (direction: 1 | -1) => {
    const controller = controllerRef.current;
    if (!controller || controller.count === 0) return;
    if (direction > 0) controller.next();
    else controller.prev();
    refresh();
  };

  useEffect(
    () =>
      onPaneCommand(paneId, (command) => {
        if (command === 'find-next') step(1);
        if (command === 'find-prev') step(-1);
      }),
    [paneId],
  );

  const close = () => {
    controllerRef.current?.clear();
    controllerRef.current = null;
    onClose();
  };

  const controller = controllerRef.current;
  const count = controller?.count ?? 0;
  const status = !supported
    ? 'Not available'
    : !query.trim()
      ? 'Type to search'
      : controller?.pending && count === 0
        ? 'Searching…'
        : count === 0
          ? 'No matches'
          : `${Math.max(1, (controller?.index ?? 0) + 1)} / ${count.toLocaleString()}${controller?.pending ? '…' : ''}`;

  const toggle = (key: keyof FindOptions) => setOptions((current) => ({ ...current, [key]: !current[key] }));

  return (
    <div
      className="find-bar"
      role="search"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          close();
        }
      }}
    >
      <MagnifyingGlass size={15} className="find-icon" aria-hidden="true" />
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            step(event.shiftKey ? -1 : 1);
          }
        }}
        placeholder={supported ? 'Find in document' : 'Find is unavailable for this view'}
        disabled={!supported}
        aria-label="Find in document"
        spellCheck={false}
      />
      {query && (
        <button type="button" className="icon-button icon-button-ghost find-clear" onClick={() => setQuery('')} aria-label="Clear search">
          <X size={12} />
        </button>
      )}
      <button
        type="button"
        className={`find-option ${options.caseSensitive ? 'is-active' : ''}`}
        aria-pressed={Boolean(options.caseSensitive)}
        title="Match case"
        onClick={() => toggle('caseSensitive')}
      >
        Aa
      </button>
      <button
        type="button"
        className={`find-option ${options.wholeWord ? 'is-active' : ''}`}
        aria-pressed={Boolean(options.wholeWord)}
        title="Whole words"
        onClick={() => toggle('wholeWord')}
      >
        ab
      </button>
      <span className="find-count" aria-live="polite">
        {status}
      </span>
      <button type="button" className="icon-button icon-button-ghost" onClick={() => step(-1)} disabled={count === 0} aria-label="Previous match" title="Previous match (Shift+Enter, Shift+F3)">
        <ArrowUp size={14} />
      </button>
      <button type="button" className="icon-button icon-button-ghost" onClick={() => step(1)} disabled={count === 0} aria-label="Next match" title="Next match (Enter, F3)">
        <ArrowDown size={14} />
      </button>
      <button type="button" className="icon-button icon-button-ghost" onClick={close} aria-label="Close find" title="Close find (Esc)">
        <X size={14} />
      </button>
    </div>
  );
}
