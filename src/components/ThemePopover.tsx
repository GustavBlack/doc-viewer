import { Check, GearSix } from './ui/icons';
import { useEffect } from 'react';

import { KIND_LABELS } from '../lib/defaults';
import type { ThemeDef } from '../lib/types';
import { selectActivePane, selectDefaultTheme, useAppStore } from '../store/appStore';
import { ThemeSwatches } from './ui/FileIcon';

interface ThemePopoverProps {
  open: boolean;
  onClose: () => void;
}

function ThemeGrid({
  label,
  themes,
  currentId,
  onPick,
}: {
  label: string;
  themes: ThemeDef[];
  currentId: string;
  onPick: (id: string) => void;
}) {
  if (themes.length === 0) return null;
  return (
    <div className="theme-popover-section">
      <div className="theme-popover-label">{label}</div>
      <div className="theme-popover-grid">
        {themes.map((theme) => (
          <button
            type="button"
            key={theme.meta.id}
            className={`theme-mini ${currentId === theme.meta.id ? 'is-active' : ''}`}
            onClick={() => onPick(theme.meta.id)}
            title={theme.meta.description}
            aria-pressed={currentId === theme.meta.id}
          >
            <span
              className="theme-mini-preview"
              style={{
                background: theme.vars['--dv-bg'],
                borderColor: theme.vars['--dv-border'],
                color: theme.vars['--dv-text'],
              }}
            >
              <span className="theme-mini-line theme-mini-line-strong" style={{ background: theme.vars['--dv-text'] }} />
              <span className="theme-mini-line" style={{ background: theme.vars['--dv-text-secondary'] }} />
              <span className="theme-mini-dot" style={{ background: theme.vars['--dv-accent'] }} />
            </span>
            <span className="theme-mini-copy">
              <span className="theme-mini-name">{theme.meta.name}</span>
              <ThemeSwatches theme={theme} size={7} />
            </span>
            {currentId === theme.meta.id && <Check size={13} className="theme-mini-check" />}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function ThemePopover({ open, onClose }: ThemePopoverProps) {
  const themes = useAppStore((state) => state.themes);
  const activePane = useAppStore(selectActivePane);
  const defaultTheme = useAppStore(selectDefaultTheme);
  const rememberPerType = useAppStore((state) => state.settings.rememberThemePerType);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const currentId = activePane?.themeId ?? defaultTheme.meta.id;
  const applyTheme = (themeId: string) => {
    const state = useAppStore.getState();
    if (activePane) state.setPaneTheme(activePane.id, themeId);
    else state.setDefaultTheme(themeId);
    onClose();
  };

  const note = activePane
    ? `Applies to this pane${rememberPerType ? ` · new ${KIND_LABELS[activePane.file.kind]} files will use it` : ''}`
    : 'Default for new documents';

  return (
    <div className="theme-popover" role="dialog" aria-label="Theme picker">
      <div className="theme-popover-head">
        <span className="theme-popover-kicker">Reading theme</span>
        <span className="theme-popover-note" title={note}>{note}</span>
      </div>

      <ThemeGrid label="Dark" themes={themes.filter((theme) => theme.meta.appearance === 'dark')} currentId={currentId} onPick={applyTheme} />
      <ThemeGrid label="Light" themes={themes.filter((theme) => theme.meta.appearance === 'light')} currentId={currentId} onPick={applyTheme} />

      <button
        type="button"
        className="theme-popover-manage"
        onClick={() => {
          useAppStore.getState().openDialog('preferences', 'themes');
          onClose();
        }}
      >
        <GearSix size={14} />
        Manage themes
      </button>
    </div>
  );
}
