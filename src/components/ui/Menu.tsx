import type { ComponentType } from 'react';
import type { IconProps } from '@phosphor-icons/react';

export interface MenuItem {
  label?: string;
  shortcut?: string;
  icon?: ComponentType<IconProps>;
  onSelect?: () => void;
  disabled?: boolean;
  checked?: boolean;
  separator?: boolean;
  danger?: boolean;
  swatch?: string;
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
}: MenuProps) {
  return (
    <div className="menu-root">
      <button
        type="button"
        className={`menu-trigger ${open ? 'is-open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? onClose() : onOpen(id))}
        onPointerEnter={() => {
          if (anyOpen) onOpen(id);
        }}
      >
        {label}
      </button>

      {open && (
        <div
          className={`menu-dropdown menu-align-${align}`}
          role="menu"
          onKeyDown={(event) => {
            if (event.key === 'Escape') onClose();
          }}
        >
          {items.map((item, index) =>
            item.separator ? (
              <div className="menu-separator" key={`separator-${index}`} />
            ) : (
              <button
                type="button"
                role="menuitem"
                key={`${item.label}-${index}`}
                className={`menu-item ${item.danger ? 'is-danger' : ''} ${item.checked ? 'is-checked' : ''}`}
                disabled={item.disabled}
                onClick={() => {
                  item.onSelect?.();
                  onClose();
                }}
              >
                <span className="menu-item-icon">
                  {item.icon ? <item.icon size={15} /> : item.swatch ? (
                    <span className="menu-swatch" style={{ background: item.swatch }} />
                  ) : item.checked ? (
                    <span className="menu-check">✓</span>
                  ) : null}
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
