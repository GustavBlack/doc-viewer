import { Check, GearSix } from '@phosphor-icons/react';
import { useEffect } from 'react';

import { selectActivePane, useAppStore } from '../store/appStore';
import { ThemeSwatches } from './ui/FileIcon';

interface ThemePopoverProps {
  open: boolean;
  onClose: () => void;
}

export default function ThemePopover({ open, onClose }: ThemePopoverProps) {
  const themes = useAppStore((state) => state.themes);
  const activePane = useAppStore(selectActivePane);
  const defaultThemeId = useAppStore((state) => state.settings.defaultThemeId);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const currentId = activePane?.themeId ?? defaultThemeId;
  const dark = themes.filter((theme) => theme.meta.appearance === 'dark');
  const light = themes.filter((theme) => theme.meta.appearance === 'light');

  const applyTheme = (themeId: string) => {
    const state = useAppStore.getState();
    if (activePane) {
      state.setPaneTheme(activePane.id, themeId);
    } else {
      state.setDefaultTheme(themeId);
    }
    onClose();
  };

  return (
    <div className="theme-popover" role="dialog" aria-label="Theme picker">
      <div className="theme-popover-head">
        <span className="theme-popover-kicker">Reading theme</span>
        <span className="theme-popover-note">
          {activePane ? `Applies to ${activePane.file.name}` : 'Default for new documents'}
        </span>
      </div>

      {dark.length > 0 && (
        <div className="theme-popover-section">
          <div className="theme-popover-label">Dark</div>
          <div className="theme-popover-grid">
            {dark.map((theme) => (
              <button
                type="button"
                key={theme.meta.id}
                className={`theme-mini ${currentId === theme.meta.id ? 'is-active' : ''}`}
                onClick={() => applyTheme(theme.meta.id)}
                title={theme.meta.description}
              >
                <span
                  className="theme-mini-preview"
                  style={{
                    background: theme.vars['--dv-bg'],
                    borderColor: theme.vars['--dv-border'],
                    color: theme.vars['--dv-text'],
                  }}
                >
                  <span
                    className="theme-mini-line theme-mini-line-strong"
                    style={{ background: theme.vars['--dv-text'] }}
                  />
                  <span
                    className="theme-mini-line"
                    style={{ background: theme.vars['--dv-text-secondary'] }}
                  />
                  <span
                    className="theme-mini-dot"
                    style={{ background: theme.vars['--dv-accent'] }}
                  />
                </span>
                <span className="theme-mini-copy">
                  <span className="theme-mini-name">{theme.meta.name}</span>
                  <ThemeSwatches theme={theme} size={7} />
                </span>
                {currentId === theme.meta.id && (
                  <Check size={13} className="theme-mini-check" />
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {light.length > 0 && (
        <div className="theme-popover-section">
          <div className="theme-popover-label">Light</div>
          <div className="theme-popover-grid">
            {light.map((theme) => (
              <button
                type="button"
                key={theme.meta.id}
                className={`theme-mini ${currentId === theme.meta.id ? 'is-active' : ''}`}
                onClick={() => applyTheme(theme.meta.id)}
                title={theme.meta.description}
              >
                <span
                  className="theme-mini-preview"
                  style={{
                    background: theme.vars['--dv-bg'],
                    borderColor: theme.vars['--dv-border'],
                    color: theme.vars['--dv-text'],
                  }}
                >
                  <span
                    className="theme-mini-line theme-mini-line-strong"
                    style={{ background: theme.vars['--dv-text'] }}
                  />
                  <span
                    className="theme-mini-line"
                    style={{ background: theme.vars['--dv-text-secondary'] }}
                  />
                  <span
                    className="theme-mini-dot"
                    style={{ background: theme.vars['--dv-accent'] }}
                  />
                </span>
                <span className="theme-mini-copy">
                  <span className="theme-mini-name">{theme.meta.name}</span>
                  <ThemeSwatches theme={theme} size={7} />
                </span>
                {currentId === theme.meta.id && (
                  <Check size={13} className="theme-mini-check" />
                )}
              </button>
            ))}
          </div>
        </div>
      )}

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
