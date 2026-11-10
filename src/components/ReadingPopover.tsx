import { GearSix } from './ui/icons';
import { useEffect, useRef } from 'react';

import { AUTO_SCROLL_SPEEDS, FONT_CHOICES, FONT_STACKS } from '../lib/defaults';
import type { ReadingPrefs, ThemeDef } from '../lib/types';
import { clamp } from '../lib/utils';
import { useAppStore } from '../store/appStore';
import { menuKeyNavigation } from './ui/Menu';

interface ReadingPopoverProps {
  theme: ThemeDef;
  prefs: ReadingPrefs;
  onClose: () => void;
}

function Stepper({ label, value, onStep }: { label: string; value: string; onStep: (direction: -1 | 1) => void }) {
  return (
    <div className="context-stepper">
      <span className="context-stepper-label">{label}</span>
      <button type="button" onClick={() => onStep(-1)} aria-label={`Decrease ${label.toLowerCase()}`}>
        −
      </button>
      <span className="context-stepper-value">{value}</span>
      <button type="button" onClick={() => onStep(1)} aria-label={`Increase ${label.toLowerCase()}`}>
        +
      </button>
    </div>
  );
}

/**
 * Typeface and spacing for the reading surface, next to the document so the
 * page updates behind it (D7). Settings are remembered per theme.
 */
export default function ReadingPopover({ theme, prefs, onClose }: ReadingPopoverProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const speed = useAppStore((state) => state.settings.autoScrollSpeed);
  const set = (patch: Partial<ReadingPrefs>) => useAppStore.getState().setPrefs(theme.meta.id, patch);

  useEffect(() => {
    rootRef.current?.querySelector<HTMLElement>('[role="menuitemradio"][aria-checked="true"]')?.focus({ preventScroll: true });
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element;
      if (!rootRef.current?.contains(target) && !target.closest?.('.reading-button')) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [onClose]);

  const speedIndex = Math.max(0, AUTO_SCROLL_SPEEDS.indexOf(speed));

  return (
    <div className="reading-popover" ref={rootRef} role="dialog" aria-label={`Reading settings for ${theme.meta.name}`}>
      <div className="context-heading">Typeface · {theme.meta.name}</div>
      <div className="context-typeface-list" role="menu" onKeyDown={menuKeyNavigation}>
        {FONT_CHOICES.map((choice) => {
          const active = prefs.fontFamily === choice.value;
          const sample = choice.value === 'theme' ? theme.vars['--dv-font-body'] : FONT_STACKS[choice.value];
          return (
            <button
              type="button"
              key={choice.value}
              className={`context-face${active ? ' is-active' : ''}`}
              role="menuitemradio"
              aria-checked={active}
              onClick={() => set({ fontFamily: choice.value })}
            >
              <span className="context-face-check">{active ? '✓' : ''}</span>
              <span className="context-face-copy">
                <span className="context-face-name">{choice.label}</span>
                <span className="context-face-note">{choice.note}</span>
              </span>
              <span className="context-face-sample" style={{ fontFamily: sample }}>
                Aa
              </span>
            </button>
          );
        })}
      </div>
      <div className="context-separator" />
      <Stepper label="Text size" value={`${Math.round(prefs.fontScale * 100)}%`} onStep={(direction) => set({ fontScale: clamp(prefs.fontScale + direction * 0.05, 0.8, 1.8) })} />
      <Stepper label="Line height" value={prefs.lineHeight.toFixed(1)} onStep={(direction) => set({ lineHeight: clamp(prefs.lineHeight + direction * 0.1, 1.3, 2.2) })} />
      <Stepper label="Letter spacing" value={prefs.letterSpacing.toFixed(3)} onStep={(direction) => set({ letterSpacing: clamp(prefs.letterSpacing + direction * 0.005, -0.02, 0.08) })} />
      <Stepper label="Reading width" value={`${prefs.measure} ch`} onStep={(direction) => set({ measure: clamp(prefs.measure + direction * 4, 40, 100) })} />
      <Stepper label="Paragraph gap" value={prefs.paragraphSpacing.toFixed(2)} onStep={(direction) => set({ paragraphSpacing: clamp(prefs.paragraphSpacing + direction * 0.1, 0, 2) })} />
      <Stepper
        label="Auto-scroll"
        value={speed.charAt(0).toUpperCase() + speed.slice(1)}
        onStep={(direction) =>
          useAppStore.getState().setSettings({ autoScrollSpeed: AUTO_SCROLL_SPEEDS[clamp(speedIndex + direction, 0, AUTO_SCROLL_SPEEDS.length - 1)] })
        }
      />
      <div className="context-separator" />
      <button
        type="button"
        className="context-item"
        onClick={() => {
          useAppStore.getState().openDialog('preferences', 'reading');
          onClose();
        }}
      >
        <GearSix size={15} />
        More in Preferences
      </button>
    </div>
  );
}
