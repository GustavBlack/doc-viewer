import { Check, Info, Warning, X } from './ui/icons';

import type { ToastMessage } from '../lib/types';
import { useAppStore } from '../store/appStore';

const TONE_ICON = {
  info: Info,
  success: Check,
  error: Warning,
};

function Toast({ toast }: { toast: ToastMessage }) {
  const dismiss = useAppStore((state) => state.dismissToast);
  const Icon = TONE_ICON[toast.tone];
  return (
    <div className={`toast toast-${toast.tone}`}>
      <Icon size={16} className="toast-icon" aria-hidden="true" />
      <span className="toast-message">{toast.message}</span>
      {toast.action && (
        <button
          type="button"
          className="toast-action"
          onClick={() => {
            toast.action?.run();
            dismiss(toast.id);
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button type="button" className="toast-close" onClick={() => dismiss(toast.id)} aria-label="Dismiss message">
        <X size={13} />
      </button>
    </div>
  );
}

/**
 * Both live regions stay mounted, so screen readers announce the first toast
 * too. Errors use the assertive alert region (U11).
 */
export default function Toasts() {
  const toasts = useAppStore((state) => state.toasts);
  const errors = toasts.filter((toast) => toast.tone === 'error');
  const others = toasts.filter((toast) => toast.tone !== 'error');

  return (
    <div className="toast-stack">
      <div role="alert" aria-live="assertive" className="toast-region">
        {errors.map((toast) => (
          <Toast key={toast.id} toast={toast} />
        ))}
      </div>
      <div role="status" aria-live="polite" className="toast-region">
        {others.map((toast) => (
          <Toast key={toast.id} toast={toast} />
        ))}
      </div>
    </div>
  );
}
