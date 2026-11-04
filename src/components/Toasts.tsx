import { Check, Info, Warning, X } from '@phosphor-icons/react';

import { useAppStore } from '../store/appStore';

const TONE_ICON = {
  info: Info,
  success: Check,
  error: Warning,
};

export default function Toasts() {
  const toasts = useAppStore((state) => state.toasts);
  const dismiss = useAppStore((state) => state.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((toast) => {
        const Icon = TONE_ICON[toast.tone];
        return (
          <div className={`toast toast-${toast.tone}`} key={toast.id}>
            <Icon size={16} className="toast-icon" />
            <span className="toast-message">{toast.message}</span>
            <button
              type="button"
              className="toast-close"
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss message"
            >
              <X size={13} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
