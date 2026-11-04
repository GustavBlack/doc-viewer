import type { ButtonHTMLAttributes, ComponentType } from 'react';
import type { IconProps } from '@phosphor-icons/react';

export type IconComponent = ComponentType<IconProps>;

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconComponent;
  label: string;
  size?: number;
  active?: boolean;
  variant?: 'ghost' | 'solid';
  badge?: number;
}

export default function IconButton({
  icon: Icon,
  label,
  size = 16,
  active = false,
  variant = 'ghost',
  badge,
  className = '',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type="button"
      className={`icon-button icon-button-${variant} ${active ? 'is-active' : ''} ${className}`}
      aria-label={label}
      title={label}
      {...rest}
    >
      <Icon size={size} weight={active ? 'fill' : 'regular'} />
      {typeof badge === 'number' && badge > 0 && (
        <span className="icon-button-badge">{badge > 99 ? '99+' : badge}</span>
      )}
    </button>
  );
}
