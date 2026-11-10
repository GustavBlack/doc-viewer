import {
  ArrowClockwise,
  BookOpen,
  Check,
  DownloadSimple,
  FileText,
  FolderOpen,
  GearSix,
  Palette,
  Sliders,
  Trash,
  UploadSimple,
} from './ui/icons';
import { useEffect, useState, type KeyboardEvent } from 'react';

import { AUTO_SCROLL_SPEEDS, DEFAULT_READING_PREFS, FONT_CHOICES, KIND_LABELS } from '../lib/defaults';
import { extensionsForKind, KIND_ORDER } from '../lib/formats';
import * as platform from '../lib/platform';
import { effectivePrefs } from '../lib/prefs';
import { findTheme, resolveReadingVars } from '../lib/themes';
import type {
  AppearanceMode,
  AutoScrollSpeed,
  FontChoice,
  ReadingPrefs,
  ShellThemeMode,
  ThemeDef,
  UiDensity,
} from '../lib/types';
import { clamp, formatBytes } from '../lib/utils';
import { selectActivePane, selectThemeForPane, useAppStore } from '../store/appStore';
import { ThemeSwatches } from './ui/FileIcon';
import Modal from './ui/Modal';
import Select from './ui/Select';
import Slider from './ui/Slider';
import Toggle from './ui/Toggle';

type Tab = 'general' | 'reading' | 'themes' | 'file-types' | 'data';

const TABS: { id: Tab; label: string; icon: typeof BookOpen }[] = [
  { id: 'general', label: 'General', icon: Sliders },
  { id: 'reading', label: 'Reading', icon: BookOpen },
  { id: 'themes', label: 'Themes', icon: Palette },
  { id: 'file-types', label: 'File Types', icon: FileText },
  { id: 'data', label: 'Data', icon: GearSix },
];

const SCOPE_ALL = '__all__';

function capital(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function extensionSummary(kind: (typeof KIND_ORDER)[number]): string {
  const list = extensionsForKind(kind).map((ext) => ext.toUpperCase());
  return list.length > 8 ? `${list.slice(0, 8).join(' · ')} · and more` : list.join(' · ');
}

export default function PreferencesDialog() {
  const dialogTab = useAppStore((state) => state.dialogTab);
  const themes = useAppStore((state) => state.themes);
  const settings = useAppStore((state) => state.settings);
  const storage = useAppStore((state) => state.storage);
  const themeWarnings = useAppStore((state) => state.themeWarnings);
  const activePane = useAppStore(selectActivePane);

  const initialTheme = activePane ? selectThemeForPane(useAppStore.getState(), activePane).meta.id : settings.defaultThemeId;
  const [editThemeId, setEditThemeId] = useState(initialTheme);
  const [selectedThemeId, setSelectedThemeId] = useState(initialTheme);
  const [clearArmed, setClearArmed] = useState(false);

  const tab: Tab = (TABS.some((item) => item.id === dialogTab) ? dialogTab : 'reading') as Tab;
  const setTab = (next: Tab) => useAppStore.getState().openDialog('preferences', next);

  useEffect(() => {
    if (tab === 'data') void useAppStore.getState().refreshStorage();
  }, [tab]);

  const store = useAppStore.getState;
  const close = () => store().closeDialog();
  const editingAll = editThemeId === SCOPE_ALL;
  const theme = findTheme(themes, editingAll ? settings.defaultThemeId : editThemeId);
  const prefs = effectivePrefs(
    theme,
    editingAll ? undefined : settings.prefsByTheme[theme.meta.id],
    settings.globalPrefs,
  );
  const selectedTheme = findTheme(themes, selectedThemeId);
  const themeOptions = themes.map((item) => ({ value: item.meta.id, label: item.meta.name }));

  const changePrefs = (patch: Partial<ReadingPrefs>) => {
    if (editingAll) store().setGlobalPrefs(patch);
    else store().setPrefs(theme.meta.id, patch);
  };

  const exportTheme = (target: ThemeDef) => {
    void platform
      .exportText('theme', `${target.meta.id}.css`, target.rawCss)
      .then((path) => {
        if (path) store().toast(`Exported ${target.meta.name}.`, 'success');
      })
      .catch((error: unknown) => store().toast((error as Error).message ?? String(error), 'error'));
  };

  const importTheme = () => {
    void platform
      .importText('theme')
      .then((file) => (file ? store().importTheme(file.contents) : undefined))
      .catch((error: unknown) => store().toast((error as Error).message ?? String(error), 'error'));
  };

  const onTabKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const index = TABS.findIndex((item) => item.id === tab);
    const next = TABS[(index + (event.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length];
    setTab(next.id);
    document.getElementById(`prefs-tab-${next.id}`)?.focus();
  };

  const renderGeneral = () => (
    <div className="prefs-pane">
      <section className="prefs-section">
        <div className="prefs-section-head">
          <h2>Window and appearance</h2>
          <p>How the window frame looks and which theme new documents start in.</p>
        </div>
        <div className="prefs-grid">
          <Select
            label="Interface size"
            value={settings.uiDensity}
            options={[
              { value: 'compact', label: 'Compact' },
              { value: 'standard', label: 'Standard' },
              { value: 'large', label: 'Large' },
            ]}
            onChange={(value) => store().setSettings({ uiDensity: value as UiDensity })}
          />
          <Select
            label="Window frame theme"
            value={settings.shellTheme}
            options={[
              { value: 'default', label: 'Default theme' },
              { value: 'active-document', label: 'Follow the active document' },
            ]}
            onChange={(value) => store().setSettings({ shellTheme: value as ShellThemeMode })}
          />
          <Select
            label="Default theme"
            value={settings.appearanceMode}
            options={[
              { value: 'manual', label: 'One theme' },
              { value: 'system', label: 'Follow Windows light and dark' },
            ]}
            onChange={(value) => store().setSettings({ appearanceMode: value as AppearanceMode })}
          />
          {settings.appearanceMode === 'manual' ? (
            <Select label="Theme" value={settings.defaultThemeId} options={themeOptions} onChange={(value) => store().setDefaultTheme(value)} />
          ) : (
            <>
              <Select
                label="Light theme"
                value={settings.lightThemeId}
                options={themes.filter((item) => item.meta.appearance === 'light').map((item) => ({ value: item.meta.id, label: item.meta.name }))}
                onChange={(value) => store().setSettings({ lightThemeId: value })}
              />
              <Select
                label="Dark theme"
                value={settings.darkThemeId}
                options={themes.filter((item) => item.meta.appearance === 'dark').map((item) => ({ value: item.meta.id, label: item.meta.name }))}
                onChange={(value) => store().setSettings({ darkThemeId: value })}
              />
            </>
          )}
        </div>
      </section>

      <section className="prefs-section">
        <div className="prefs-section-head">
          <h2>Behavior</h2>
          <p>Small choices about how Doc Viewer feels while you read.</p>
        </div>
        <div className="prefs-toggles">
          <Toggle
            label="Gentle smooth scrolling"
            description="Ease the mouse wheel. Touchpads keep their own smooth scrolling."
            checked={settings.smoothScroll}
            onChange={(checked) => store().setSettings({ smoothScroll: checked })}
          />
          <Toggle
            label="Interface animations"
            description="Transitions in menus, panels, and dialogs, and the glide of outline jumps."
            checked={settings.animations}
            onChange={(checked) => store().setSettings({ animations: checked })}
          />
          <Toggle
            label="Show the status bar"
            description="Words, pages, encoding, theme, and zoom at the bottom of each pane."
            checked={settings.showStatusBar}
            onChange={(checked) => store().setSettings({ showStatusBar: checked })}
          />
          <Toggle
            label="Reload changed documents automatically"
            description="When a file changes on disk, reload it and keep your place. Logs follow new lines."
            checked={settings.autoReload}
            onChange={(checked) => store().setSettings({ autoReload: checked })}
          />
        </div>
        <div className="prefs-grid">
          <Select
            label="Auto-scrolling speed (longest jump)"
            value={settings.autoScrollSpeed}
            options={AUTO_SCROLL_SPEEDS.map((speed) => ({ value: speed, label: capital(speed) }))}
            onChange={(value) => store().setSettings({ autoScrollSpeed: value as AutoScrollSpeed })}
          />
          <Slider
            label="Recent documents remembered"
            value={settings.recentLimit}
            min={5}
            max={50}
            step={1}
            format={(value) => `${Math.round(value)} files`}
            onChange={(value) => store().setSettings({ recentLimit: clamp(value, 5, 50) })}
          />
          <Slider
            label="Outline width"
            value={settings.outlineWidth}
            min={180}
            max={400}
            step={10}
            format={(value) => `${Math.round(value)} px`}
            onChange={(value) => store().setSettings({ outlineWidth: clamp(value, 180, 400) })}
          />
        </div>
      </section>
    </div>
  );

  const renderReading = () => (
    <div className="prefs-pane prefs-pane-reading">
      <section className="prefs-section">
        <div className="prefs-section-head">
          <h2>Reading surface</h2>
          <p>Each theme remembers its own settings. Choose “All themes” to set values every theme shares.</p>
        </div>

        <Select
          label="Settings for"
          value={editThemeId}
          options={[{ value: SCOPE_ALL, label: 'All themes' }, ...themeOptions]}
          onChange={setEditThemeId}
        />

        <div className="prefs-grid">
          <Select
            label="Typeface"
            value={prefs.fontFamily}
            options={FONT_CHOICES}
            onChange={(value) => changePrefs({ fontFamily: value as FontChoice })}
          />
          <Slider label="Text size" value={prefs.fontScale} min={0.8} max={1.8} step={0.01} format={(value) => `${Math.round(value * 100)}%`} onChange={(value) => changePrefs({ fontScale: value })} />
          <Slider label="Line height" value={prefs.lineHeight} min={1.3} max={2.2} step={0.01} format={(value) => value.toFixed(2)} onChange={(value) => changePrefs({ lineHeight: value })} />
          <Slider label="Letter spacing" value={prefs.letterSpacing} min={-0.02} max={0.08} step={0.005} format={(value) => `${value.toFixed(3)} em`} onChange={(value) => changePrefs({ letterSpacing: value })} />
          <Slider label="Reading width" value={prefs.measure} min={40} max={100} step={1} format={(value) => `${value} characters`} onChange={(value) => changePrefs({ measure: value })} />
          <Slider label="Paragraph spacing" value={prefs.paragraphSpacing} min={0} max={2} step={0.05} format={(value) => `${value.toFixed(2)} em`} onChange={(value) => changePrefs({ paragraphSpacing: value })} />
        </div>

        <div className="prefs-toggles">
          <Toggle label="Justify text" description="Align both edges of the reading column." checked={prefs.justify} onChange={(checked) => changePrefs({ justify: checked })} />
          <Toggle
            label="Hyphenate long words"
            description="Used when the document declares its language."
            checked={prefs.hyphenate}
            onChange={(checked) => changePrefs({ hyphenate: checked })}
          />
        </div>

        <div className="prefs-inline-actions">
          {editingAll ? (
            <button type="button" className="button" onClick={() => store().setSettings({ globalPrefs: {} })}>
              <ArrowClockwise size={14} />
              Clear shared settings
            </button>
          ) : (
            <>
              <button type="button" className="button" onClick={() => store().resetPrefs(theme.meta.id)}>
                <ArrowClockwise size={14} />
                Reset {theme.meta.name}
              </button>
              <button type="button" className="button" onClick={() => store().applyPrefsToAllThemes(theme.meta.id)}>
                <Check size={14} />
                Apply to all themes
              </button>
            </>
          )}
          <span className="prefs-hint">
            Defaults: {Math.round(DEFAULT_READING_PREFS.fontScale * 100)}% · {DEFAULT_READING_PREFS.lineHeight} line height
          </span>
        </div>
      </section>

      <section className="prefs-preview-wrap">
        <div className="prefs-preview-label">Live preview · {theme.meta.name}</div>
        <div className="prefs-preview" style={resolveReadingVars(theme, prefs)}>
          <p className="prefs-preview-kicker">A reading room</p>
          <h3>The quiet art of reading</h3>
          <p>
            A good reader disappears. The page should feel like paper, the type should feel familiar, and the light
            should be kind to your eyes.
          </p>
          <p>This preview uses the same theme variables as the document viewer, so what you see here is what you will read.</p>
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
          <p>Built-in themes cover warm darks, cool darks, and calm light papers. Custom themes are plain CSS and can be shared with a colleague.</p>
        </div>

        <div className="theme-manager-grid">
          {themes.map((item) => (
            <button
              type="button"
              key={item.meta.id}
              className={`theme-manager-card ${selectedThemeId === item.meta.id ? 'is-selected' : ''}`}
              aria-pressed={selectedThemeId === item.meta.id}
              onClick={() => setSelectedThemeId(item.meta.id)}
            >
              <span className="theme-manager-preview" style={{ background: item.vars['--dv-bg'], borderColor: item.vars['--dv-border'] }}>
                <span className="theme-manager-line theme-manager-line-title" style={{ background: item.vars['--dv-text'] }} />
                <span className="theme-manager-line" style={{ background: item.vars['--dv-text-secondary'] }} />
                <span className="theme-manager-line theme-manager-line-short" style={{ background: item.vars['--dv-text-tertiary'] }} />
                <span className="theme-manager-accent" style={{ background: item.vars['--dv-accent'] }} />
              </span>
              <span className="theme-manager-meta">
                <span className="theme-manager-name">{item.meta.name}</span>
                <span className="theme-manager-sub">
                  {item.meta.appearance === 'dark' ? 'Dark' : 'Light'} · {item.meta.builtin ? 'Built-in' : 'Custom'}
                  {item.meta.branch ? ` · ${capital(item.meta.branch)} branch` : ''}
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
              store().setDefaultTheme(selectedTheme.meta.id);
              store().toast(`${selectedTheme.meta.name} is now the default.`, 'success');
            }}
          >
            Use as default
          </button>
          <button type="button" className="button" disabled={!activePane} onClick={() => activePane && store().setPaneTheme(activePane.id, selectedTheme.meta.id)}>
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
                void store().deleteTheme(selectedTheme.meta.id);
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
          <h2>File type themes</h2>
          <p>Every format opens in the default theme unless you give it its own. A spreadsheet can feel different from a novel without changing the default reading room.</p>
        </div>

        <div className="filetype-list">
          {KIND_ORDER.map((group) => (
            <div className="filetype-row" key={group}>
              <div className="filetype-copy">
                <strong>{KIND_LABELS[group]}</strong>
                <span>{extensionSummary(group)}</span>
              </div>
              <Select
                value={settings.extensionThemes[group] ?? ''}
                options={[{ value: '', label: 'Default theme' }, ...themeOptions]}
                onChange={(value) => store().setExtensionTheme(group, value || null)}
              />
            </div>
          ))}
        </div>

        <div className="prefs-inline-actions">
          <button type="button" className="button" onClick={() => store().applySuggestedPairings()}>
            <Palette size={14} />
            Use suggested pairings
          </button>
          <button type="button" className="button" onClick={() => store().setSettings({ extensionThemes: {} })}>
            <ArrowClockwise size={14} />
            Use the default theme for all
          </button>
        </div>

        <div className="prefs-toggles">
          <Toggle
            label="Remember a theme per file type"
            description="When you change a document's theme, new files of that type use it too."
            checked={settings.rememberThemePerType}
            onChange={(checked) => store().setSettings({ rememberThemePerType: checked })}
          />
        </div>
      </section>
    </div>
  );

  const renderData = () => (
    <div className="prefs-pane">
      <section className="prefs-section">
        <div className="prefs-section-head">
          <h2>Your data</h2>
          <p>Settings, reading positions, and highlights live in a local folder on this computer. Nothing is uploaded.</p>
        </div>

        <div className="storage-card">
          <div className="storage-row">
            <span>Data folder</span>
            <code title={storage?.data_dir}>{storage?.data_dir ?? 'Loading…'}</code>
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
            <button type="button" className="button" onClick={() => void store().refreshStorage()}>
              <ArrowClockwise size={14} />
              Refresh
            </button>
            <button
              type="button"
              className="button"
              disabled={!platform.IS_TAURI}
              onClick={() => void platform.openDataFolder().catch((error: unknown) => store().toast(String(error), 'error'))}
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
          <p>Move your reading room to another computer. A snapshot carries your settings, themes, recent files, and highlights. It never includes the documents themselves.</p>
        </div>

        <div className="snapshot-actions">
          <button type="button" className="button" onClick={() => void store().exportSnapshot('json')}>
            <DownloadSimple size={14} />
            Export snapshot
          </button>
          <button type="button" className="button" onClick={() => void store().exportSnapshot('zip')}>
            <DownloadSimple size={14} />
            Export bundle
          </button>
          <button
            type="button"
            className="button"
            onClick={() => void store().importSnapshot().catch((error: unknown) => store().toast((error as Error).message, 'error'))}
          >
            <UploadSimple size={14} />
            Import snapshot
          </button>
          <button type="button" className="button" onClick={() => store().clearRecent()}>
            <Trash size={14} />
            Clear recent list
          </button>
          <button
            type="button"
            className={`button ${clearArmed ? 'button-danger' : ''}`}
            onClick={() => {
              if (!clearArmed) {
                setClearArmed(true);
                return;
              }
              void store().clearHistory();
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
    <Modal title="Preferences" kicker="Doc Viewer" className="preferences-modal" closeLabel="Close preferences" onClose={close}>
      <div className="prefs-tabs" role="tablist" aria-label="Preference sections" onKeyDown={onTabKey}>
        {TABS.map((item) => {
          const Icon = item.icon;
          const selected = tab === item.id;
          return (
            <button
              type="button"
              key={item.id}
              id={`prefs-tab-${item.id}`}
              role="tab"
              aria-selected={selected}
              aria-controls={`prefs-panel-${item.id}`}
              tabIndex={selected ? 0 : -1}
              className={`prefs-tab ${selected ? 'is-active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              <Icon size={15} />
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="prefs-body modal-body" role="tabpanel" id={`prefs-panel-${tab}`} aria-labelledby={`prefs-tab-${tab}`}>
        {tab === 'general' && renderGeneral()}
        {tab === 'reading' && renderReading()}
        {tab === 'themes' && renderThemes()}
        {tab === 'file-types' && renderFileTypes()}
        {tab === 'data' && renderData()}
      </div>
    </Modal>
  );
}
