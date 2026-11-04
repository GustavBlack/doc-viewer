import { ArrowDown, ArrowUp, MagnifyingGlass, X } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';

import { getDocAdapter } from '../lib/docRegistry';
import type { FindController } from '../lib/types';

interface FindBarProps {
  paneId: string;
  onClose: () => void;
}

export default function FindBar({ paneId, onClose }: FindBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const controllerRef = useRef<FindController | null>(null);
  const [query, setQuery] = useState('');
  const [count, setCount] = useState(0);
  const [index, setIndex] = useState(-1);

  const adapter = getDocAdapter(paneId);
  const supported = Boolean(adapter?.supportsFind);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  useEffect(() => {
    if (!supported) return;

    const timer = window.setTimeout(() => {
      const current = getDocAdapter(paneId);
      if (!current) return;
      const controller = current.find(query);
      controllerRef.current = controller;
      setCount(controller.count);
      setIndex(controller.index);
    }, 120);

    return () => window.clearTimeout(timer);
  }, [paneId, query, supported]);

  useEffect(() => {
    return () => {
      controllerRef.current?.clear();
    };
  }, []);

  const close = () => {
    controllerRef.current?.clear();
    controllerRef.current = null;
    onClose();
  };

  const step = (direction: 1 | -1) => {
    const controller = controllerRef.current;
    if (!controller || controller.count === 0) return;
    if (direction > 0) controller.next();
    else controller.prev();
    setIndex(controller.index);
  };

  return (
    <div className="find-bar" role="search" onKeyDown={(event) => {
      if (event.key === 'Escape') close();
    }}>
      <MagnifyingGlass size={15} className="find-icon" />
      <input
        ref={inputRef}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            step(event.shiftKey ? -1 : 1);
          }
        }}
        placeholder={supported ? 'Find in document' : 'Find is unavailable for this file type'}
        disabled={!supported}
        aria-label="Find in document"
        spellCheck={false}
      />
      <span className="find-count">
        {!supported
          ? '—'
          : query.trim().length === 0
            ? 'Type to search'
            : count === 0
              ? 'No matches'
              : `${index + 1} / ${count}`}
      </span>
      <button
        type="button"
        className="icon-button icon-button-ghost"
        onClick={() => step(-1)}
        disabled={!supported || count === 0}
        aria-label="Previous match"
        title="Previous match (Shift+Enter)"
      >
        <ArrowUp size={14} />
      </button>
      <button
        type="button"
        className="icon-button icon-button-ghost"
        onClick={() => step(1)}
        disabled={!supported || count === 0}
        aria-label="Next match"
        title="Next match (Enter)"
      >
        <ArrowDown size={14} />
      </button>
      <button
        type="button"
        className="icon-button icon-button-ghost"
        onClick={close}
        aria-label="Close find"
        title="Close find (Esc)"
      >
        <X size={14} />
      </button>
    </div>
  );
}
