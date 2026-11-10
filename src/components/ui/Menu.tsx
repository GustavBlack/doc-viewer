import type { IconProps } from '@phosphor-icons/react';
import { useEffect, useRef, type ComponentType, type KeyboardEvent as ReactKeyboardEvent } from 'react';

export interface MenuItem {
  label?: string;
  shortcut?: string;
  icon?: ComponentType<IconProps>;
  onSelect?: () => void;
  disabled?: boolean;
  checked?: boolean;
  separator?: boolean;
  danger?: boolean;
  hint?: string;
}

interface MenuProps {
  id: string;
  label: string;
  items: MenuItem[];
  open: boolean;
  anyOpen: boolean;
  align?: 'left' | 'right';
  onOpen: (id: string) => void;
  onClose: () => void;
  onNeighbour: (id: string, direction: -1 | 1) => void;
}

/** Arrow, Home and End navigation shared by every menu-like list (U1). */
export function menuKeyNavigation(event: ReactKeyboardEvent<HTMLElement>): void {
  const items = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>(
      '[role="menuitem"]:not(:disabled), [role="menuitemradio"]:not(:disabled), [role="menuitemcheckbox"]:not(:disabled)',
    ),
  );
  if (items.length === 0) return;
  const index = items.indexOf(document.activeElement as HTMLElement);
  const move = (next: number) => {
    event.preventDefault();
    items[(next + items.length) % items.length]?.focus();
  };
  if (event.key === 'ArrowDown') move(index + 1);
  else if (event.key === 'ArrowUp') move(index < 0 ? items.length - 1 : index - 1);
  else if (event.key === 'Home') move(0);
  else if (event.key === 'End') move(items.length - 1);
}

export default function Menu({
  id,
  label,
  items,
  open,
  anyOpen,
  align = 'left',
  onOpen,
  onClose,
  onNeighbour,
}: MenuProps) {
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    dropdownRef.current
      ?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')
      ?.focus({ preventScroll: true });
  }, [open]);

  return (
    <div className="menu-root">
      <button
        type="button"
        className={`menu-trigger ${open ? 'is-open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        data-menu-id={id}
        onClick={() => (open ? onClose() : onOpen(id))}
        onPointerEnter={() => {
          if (anyOpen && !open) onOpen(id);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            onOpen(id);
          }
        }}
      >
        {label}
      </button>

      {open && (
        <div
          ref={dropdownRef}
          className={`menu-dropdown menu-align-${align}`}
          role="menu"
          aria-label={label}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
              event.preventDefault();
              onNeighbour(id, event.key === 'ArrowLeft' ? -1 : 1);
              return;
            }
            menuKeyNavigation(event);
          }}
        >
          {items.map((item, index) =>
            item.separator ? (
              <div className="menu-separator" role="separator" key={`separator-${index}`} />
            ) : (
              <button
                type="button"
                role="menuitem"
                key={`${item.label}-${index}`}
                className={`menu-item ${item.danger ? 'is-danger' : ''} ${item.checked ? 'is-checked' : ''}`}
                disabled={item.disabled}
                aria-checked={item.checked === undefined ? undefined : item.checked}
                onClick={() => {
                  onClose();
                  item.onSelect?.();
                }}
              >
                <span className="menu-item-icon">
                  {item.icon ? <item.icon size={15} /> : item.checked ? <span className="menu-check">✓</span> : null}
                </span>
                <span className="menu-item-label">{item.label}</span>
                {item.hint && <span className="menu-item-hint">{item.hint}</span>}
                {item.shortcut && <span className="menu-item-shortcut">{item.shortcut}</span>}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
