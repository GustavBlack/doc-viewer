import {
  ArrowClockwise,
  BookOpen,
  Check,
  DownloadSimple,
  FileText,
  FolderOpen,
  GearSix,
  Palette,
  Trash,
  UploadSimple,
  X,
} from '@phosphor-icons/react';
import { useEffect, useState } from 'react';

import { DEFAULT_READING_PREFS, KIND_LABELS } from '../lib/defaults';
import { formatBytes } from '../lib/files';
import { effectivePrefs } from '../lib/prefs';
import * as platform from '../lib/platform';
import { findTheme, resolveReadingVars } from '../lib/themes';
import type { DocKind, FontChoice, ThemeDef } from '../lib/types';
import { clamp } from '../lib/utils';
import {
  selectActivePane,
  selectThemeForPane,
  useAppStore,
} from '../store/appStore';
import { ThemeSwatches } from './ui/FileIcon';
import Select from './ui/Select';
import Slider from './ui/Slider';
import Toggle from './ui/Toggle';

type Tab = 'reading' | 'themes' | 'file-types' | 'data';

const TABS: { id: Tab; label: string; icon: typeof BookOpen }[] = [
  { id: 'reading', label: 'Reading', icon: BookOpen },
  { id: 'themes', label: 'Themes', icon: Palette },
  { id: 'file-types', label: 'File Types', icon: FileText },
  { id: 'data', label: 'Data', icon: GearSix },
];

const FONT_OPTIONS: { value: FontChoice; label: string }[] = [
  { value: 'theme', label: 'Theme default' },
  { value: 'sans', label: 'Sans serif' },
  { value: 'serif', label: 'Serif' },
  { value: 'mono', label: 'Monospace' },
];

const GROUP_EXTENSIONS: Record<string, string> = {
  markdown: 'MD · MARKDOWN · MDX',
  docx: 'DOCX',
  spreadsheet: 'XLSX · XLS · ODS · CSV · TSV',
  pdf: 'PDF',
  html: 'HTML · HTM',
  xml: 'XML · XSD · XSL · SVG',
  text: 'TXT · LOG',
  code: 'JS · TS · PY · RS · GO · JSON · YAML · and more',
};

const GROUPS = Object.keys(GROUP_EXTENSIONS);

export default function PreferencesDialog() {
  const dialog = useAppStore((state) => state.dialog);
  const dialogTab = useAppStore((state) => state.dialogTab);
  const themes = useAppStore((state) => state.themes);
  const settings = useAppStore((state) => state.settings);
  const storage = useAppStore((state) => state.storage);
  const themeWarnings = useAppStore((state) => state.themeWarnings);
  const activePane = useAppStore(selectActivePane);

  const [editThemeId, setEditThemeId] = useState(settings.defaultThemeId);
  const [selectedThemeId, setSelectedThemeId] = useState(settings.defaultThemeId);
  const [clearArmed, setClearArmed] = useState(false);

  const open = dialog === 'preferences';
  const tab = (dialogTab as Tab | null) ?? 'reading';

  useEffect(() => {
    if (!open) return;
    const activeTheme = activePane ? selectThemeForPane(useAppStore.getState(), activePane) : null;
    const initial = activeTheme?.meta.id ?? settings.defaultThemeId;
    setEditThemeId(initial);
    setSelectedThemeId(initial);
    setClearArmed(false);
  }, [open, activePane?.id, settings.defaultThemeId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') useAppStore.getState().closeDialog();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    if (open && tab === 'data') {
      void useAppStore.getState().refreshStorage();
    }
  }, [open, tab]);

  if (!open) return null;

  const close = () => useAppStore.getState().closeDialog();
  const theme = findTheme(themes, editThemeId);
  const prefs = effectivePrefs(theme, settings.prefsByTheme[theme.meta.id]);
  const selectedTheme = findTheme(themes, selectedThemeId);
  const themeOptions = themes.map((item) => ({ value: item.meta.id, label: item.meta.name }));

  const exportTheme = (target: ThemeDef) => {
    void platform
      .saveTextFile(`${target.meta.id}.css`, target.rawCss, [
        { name: 'Doc Viewer theme', extensions: ['css'] },
      ])
      .then((path) => {
        if (path) useAppStore.getState().toast(`Exported ${target.meta.name}.`, 'success');
      })
      .catch((error: unknown) => {
        useAppStore.getState().toast((error as Error).message, 'error');
      });
  };

  const importTheme = () => {
    void platform
      .pickTextImportFile()
      .then((file) => {
        if (file) return useAppStore.getState().importTheme(file.contents);
        return undefined;
      })
      .catch((error: unknown) => {
        useAppStore.getState().toast((error as Error).message, 'error');
      });
  };

  const renderReading = () => (
    <div className="prefs-pane">
      <section className="prefs-section">
        <div className="prefs-section-head">
          <h2>Reading surface</h2>
          <p>Adjust the type for the selected theme. Each theme remembers its own settings.</p>
        </div>

        <Select
          label="Theme to adjust"
          value={theme.meta.id}
          options={themeOptions}
          onChange={setEditThemeId}
        />

        <div className="prefs-grid">
          <Select
            label="Typeface"
            value={prefs.fontFamily}
            options={FONT_OPTIONS}
            onChange={(value) =>
              useAppStore.getState().setPrefs(theme.meta.id, {
                fontFamily: value as FontChoice,
              })
            }
          />
          <Slider
            label="Text size"
            value={prefs.fontScale}
            min={0.8}
            max={1.8}
            step={0.01}
            format={(value) => `${Math.round(value * 100)}%`}
            onChange={(value) =>
              useAppStore.getState().setPrefs(theme.meta.id, { fontScale: value })
            }
          />
          <Slider
            label="Line height"
            value={prefs.lineHeight}
            min={1.3}
            max={2.2}
            step={0.01}
            format={(value) => value.toFixed(2)}
            onChange={(value) =>
              useAppStore.getState().setPrefs(theme.meta.id, { lineHeight: value })
            }
          />
          <Slider
            label="Letter spacing"
            value={prefs.letterSpacing}
            min={-0.02}
            max={0.08}
            step={0.005}
            format={(value) => `${value.toFixed(3)} em`}
            onChange={(value) =>
              useAppStore.getState().setPrefs(theme.meta.id, { letterSpacing: value })
            }
          />
          <Slider
            label="Reading width"
            value={prefs.measure}
            min={40}
            max={100}
            step={1}
            format={(value) => `${value} characters`}
            onChange={(value) =>
              useAppStore.getState().setPrefs(theme.meta.id, { measure: value })
            }
          />
          <Slider
            label="Paragraph spacing"
            value={prefs.paragraphSpacing}
            min={0}
            max={2}
            step={0.05}
            format={(value) => `${value.toFixed(2)} em`}
            onChange={(value) =>
              useAppStore.getState().setPrefs(theme.meta.id, { paragraphSpacing: value })
            }
          />
        </div>

        <div className="prefs-toggles">
          <Toggle
            label="Justify text"
            description="Align both edges of the reading column."
            checked={prefs.justify}
            onChange={(checked) =>
              useAppStore.getState().setPrefs(theme.meta.id, { justify: checked })
            }
          />
          <Toggle
            label="Hyphenate long words"
            description="Soften ragged edges on narrow panes."
            checked={prefs.hyphenate}
            onChange={(checked) =>
              useAppStore.getState().setPrefs(theme.meta.id, { hyphenate: checked })
            }
          />
        </div>

        <div className="prefs-inline-actions">
          <button
            type="button"
            className="button"
            onClick={() => useAppStore.getState().resetPrefs(theme.meta.id)}
          >
            <ArrowClockwise size={14} />
            Reset {theme.meta.name}
          </button>
          <span className="prefs-hint">
            Defaults: {Math.round(DEFAULT_READING_PREFS.fontScale * 100)}% ·{' '}
            {DEFAULT_READING_PREFS.lineHeight} line height
          </span>
        </div>
      </section>

      <section className="prefs-preview-wrap">
        <div className="prefs-preview-label">Live preview</div>
        <div className="prefs-preview" style={resolveReadingVars(theme, prefs)}>
          <p className="prefs-preview-kicker">A reading room</p>
          <h3>The quiet art of reading</h3>
          <p>
            A good reader disappears. The page should feel like paper, the type
            should feel familiar, and the light should be kind to your eyes.
          </p>
          <p>
            This preview uses the exact same theme variables as the document
            viewer, so what you see here is what you will read.
          </p>
          <blockquote>“Reading is a conversation. All books talk.”</blockquote>
        </div>
      </section>
    </div>
  );

  const renderThemes = () => (
    <div className="prefs-pane">
      <section className="prefs-section">
        <div className="prefs-section-head">
          <h2>Themes</h2>
          <p>
            Built-in themes cover warm darks, cool darks, and calm light papers.
            Custom themes are plain CSS and can be shared with a colleague.
          </p>
        </div>

        <div className="theme-manager-grid">
          {themes.map((item) => (
            <button
              type="button"
              key={item.meta.id}
              className={`theme-manager-card ${selectedThemeId === item.meta.id ? 'is-selected' : ''}`}
              onClick={() => setSelectedThemeId(item.meta.id)}
            >
              <span
                className="theme-manager-preview"
                style={{ background: item.vars['--dv-bg'], borderColor: item.vars['--dv-border'] }}
              >
                <span
                  className="theme-manager-line theme-manager-line-title"
                  style={{ background: item.vars['--dv-text'] }}
                />
                <span
                  className="theme-manager-line"
                  style={{ background: item.vars['--dv-text-secondary'] }}
                />
                <span
                  className="theme-manager-line theme-manager-line-short"
                  style={{ background: item.vars['--dv-text-tertiary'] }}
                />
                <span
                  className="theme-manager-accent"
                  style={{ background: item.vars['--dv-accent'] }}
                />
              </span>
              <span className="theme-manager-meta">
                <span className="theme-manager-name">{item.meta.name}</span>
                <span className="theme-manager-sub">
                  {item.meta.appearance === 'dark' ? 'Dark' : 'Light'} ·{' '}
                  {item.meta.builtin ? 'Built-in' : 'Custom'}
                </span>
                <ThemeSwatches theme={item} size={8} />
              </span>
              {settings.defaultThemeId === item.meta.id && (
                <span className="theme-default-badge">
                  <Check size={11} />
                  Default
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="theme-manager-actions">
          <button
            type="button"
            className="button button-primary"
            onClick={() => {
              useAppStore.getState().setDefaultTheme(selectedTheme.meta.id);
              if (activePane) {
                useAppStore.getState().setPaneTheme(activePane.id, selectedTheme.meta.id);
              }
              useAppStore.getState().toast(`${selectedTheme.meta.name} is now the default.`, 'success');
            }}
          >
            Use as default
          </button>
          <button
            type="button"
            className="button"
            disabled={!activePane}
            onClick={() => {
              if (!activePane) return;
              useAppStore.getState().setPaneTheme(activePane.id, selectedTheme.meta.id);
            }}
          >
            Apply to open document
          </button>
          <button type="button" className="button" onClick={() => exportTheme(selectedTheme)}>
            <DownloadSimple size={14} />
            Export CSS
          </button>
          <button type="button" className="button" onClick={importTheme}>
            <UploadSimple size={14} />
            Import theme
          </button>
          {!selectedTheme.meta.builtin && (
            <button
              type="button"
              className="button button-danger"
              onClick={() => {
                void useAppStore.getState().deleteTheme(selectedTheme.meta.id);
                setSelectedThemeId(settings.defaultThemeId);
              }}
            >
              <Trash size={14} />
              Delete custom theme
            </button>
          )}
        </div>

        {themeWarnings.length > 0 && (
          <div className="theme-warnings">
            <strong>Theme notices</strong>
            {themeWarnings.map((warning) => (
              <p key={warning}>{warning}</p>
            ))}
          </div>
        )}
      </section>
    </div>
  );

  const renderFileTypes = () => (
    <div className="prefs-pane">
      <section className="prefs-section">
        <div className="prefs-section-head">
          <h2>File type defaults</h2>
          <p>
            Give each kind of document its own opening theme. A spreadsheet can
            feel different from a novel without changing the default reading room.
          </p>
        </div>

        <div className="filetype-list">
          {GROUPS.map((group) => (
            <div className="filetype-row" key={group}>
              <div className="filetype-copy">
                <strong>{KIND_LABELS[group as DocKind] ?? group}</strong>
                <span>{GROUP_EXTENSIONS[group]}</span>
              </div>
              <Select
                value={settings.extensionThemes[group] ?? settings.defaultThemeId}
                options={themeOptions}
                onChange={(value) => useAppStore.getState().setExtensionTheme(group, value)}
              />
            </div>
          ))}
        </div>

        <div className="prefs-toggles">
          <Toggle
            label="Remember a theme per file type"
            description="New documents start in the theme assigned to their format."
            checked={settings.rememberThemePerType}
            onChange={(checked) => useAppStore.getState().setSettings({ rememberThemePerType: checked })}
          />
        </div>
      </section>
    </div>
  );

  const renderData = () => (
    <div className="prefs-pane">
      <section className="prefs-section">
        <div className="prefs-section-head">
          <h2>Behavior</h2>
          <p>Small choices about how Doc Viewer feels while you read.</p>
        </div>

        <div className="prefs-toggles">
          <Toggle
            label="Restore the last session"
            description="Reopen the documents and reading positions from your last visit."
            checked={settings.restoreSession}
            onChange={(checked) => useAppStore.getState().setSettings({ restoreSession: checked })}
          />
          <Toggle
            label="Gentle smooth scrolling"
            description="Ease the wheel for a calmer reading motion."
            checked={settings.smoothScroll}
            onChange={(checked) => useAppStore.getState().setSettings({ smoothScroll: checked })}
          />
          <Toggle
            label="Interface animations"
            description="Allow small transitions in panels and dialogs."
            checked={settings.animations}
            onChange={(checked) => useAppStore.getState().setSettings({ animations: checked })}
          />
          <Toggle
            label="Show the status bar"
            description="Words, pages, theme, and zoom at the bottom of each pane."
            checked={settings.showStatusBar}
            onChange={(checked) => useAppStore.getState().setSettings({ showStatusBar: checked })}
          />
        </div>

        <div className="prefs-grid">
          <Slider
            label="Recent documents remembered"
            value={settings.recentLimit}
            min={5}
            max={50}
            step={1}
            format={(value) => `${Math.round(value)} files`}
            onChange={(value) => useAppStore.getState().setSettings({ recentLimit: clamp(value, 5, 50) })}
          />
          <Slider
            label="Outline width"
            value={settings.outlineWidth}
            min={180}
            max={400}
            step={10}
            format={(value) => `${Math.round(value)} px`}
            onChange={(value) => useAppStore.getState().setSettings({ outlineWidth: clamp(value, 180, 400) })}
          />
        </div>
      </section>

      <section className="prefs-section">
        <div className="prefs-section-head">
          <h2>Your data</h2>
          <p>
            Settings, reading positions, and highlights live in a local folder on
            this computer. Nothing is uploaded.
          </p>
        </div>

        <div className="storage-card">
          <div className="storage-row">
            <span>Data folder</span>
            <code>{storage?.data_dir ?? 'Loading…'}</code>
          </div>
          <div className="storage-row">
            <span>Remembered documents</span>
            <strong>{storage?.history_count ?? 0}</strong>
          </div>
          <div className="storage-row">
            <span>Custom themes</span>
            <strong>{storage?.theme_count ?? 0}</strong>
          </div>
          <div className="storage-row">
            <span>Total size</span>
            <strong>{formatBytes(storage?.bytes ?? 0)}</strong>
          </div>
          <div className="storage-actions">
            <button
              type="button"
              className="button"
              onClick={() => void useAppStore.getState().refreshStorage()}
            >
              <ArrowClockwise size={14} />
              Refresh
            </button>
            <button
              type="button"
              className="button"
              disabled={!storage?.data_dir || !platform.IS_TAURI}
              onClick={() => {
                if (storage?.data_dir) void platform.openFolder(storage.data_dir);
              }}
            >
              <FolderOpen size={14} />
              Open folder
            </button>
          </div>
        </div>
      </section>

      <section className="prefs-section">
        <div className="prefs-section-head">
          <h2>Snapshots</h2>
          <p>
            Move your reading room to another computer. A snapshot carries your
            settings, themes, recent files, and highlights. It never includes the
            documents themselves.
          </p>
        </div>

        <div className="snapshot-actions">
          <button
            type="button"
            className="button"
            onClick={() => void useAppStore.getState().exportSnapshot('json')}
          >
            <DownloadSimple size={14} />
            Export snapshot
          </button>
          <button
            type="button"
            className="button"
            onClick={() => void useAppStore.getState().exportSnapshot('zip')}
          >
            <DownloadSimple size={14} />
            Export bundle
          </button>
          <button
            type="button"
            className="button"
            onClick={() => void useAppStore.getState().importSnapshot()}
          >
            <UploadSimple size={14} />
            Import snapshot
          </button>
          <button
            type="button"
            className={`button ${clearArmed ? 'button-danger' : ''}`}
            onClick={() => {
              if (!clearArmed) {
                setClearArmed(true);
                return;
              }
              void useAppStore.getState().clearHistory();
              setClearArmed(false);
            }}
          >
            <Trash size={14} />
            {clearArmed ? 'Click again to clear history' : 'Clear reading history'}
          </button>
        </div>
      </section>
    </div>
  );

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="modal preferences-modal" role="dialog" aria-modal="true" aria-label="Preferences">
        <header className="modal-head">
          <div>
            <span className="modal-kicker">Doc Viewer</span>
            <h1>Preferences</h1>
          </div>
          <button type="button" className="icon-button icon-button-ghost" onClick={close} aria-label="Close preferences">
            <X size={18} />
          </button>
        </header>

        <nav className="prefs-tabs" aria-label="Preference sections">
          {TABS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                type="button"
                key={item.id}
                className={`prefs-tab ${tab === item.id ? 'is-active' : ''}`}
                onClick={() => useAppStore.getState().openDialog('preferences', item.id)}
              >
                <Icon size={15} />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="prefs-body">
          {tab === 'reading' && renderReading()}
          {tab === 'themes' && renderThemes()}
          {tab === 'file-types' && renderFileTypes()}
          {tab === 'data' && renderData()}
        </div>
      </div>
    </div>
  );
}
