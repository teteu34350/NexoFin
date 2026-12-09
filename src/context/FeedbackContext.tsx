import { AlertTriangle, Check, X } from 'lucide-react';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { Sheet } from '../components/ui/Sheet';

type ToastKind = 'success' | 'error' | 'info';
interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
  action?: { label: string; onClick: () => void };
}

interface ConfirmOptions {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface Feedback {
  toast: (message: string, kind?: ToastKind, action?: ToastItem['action']) => void;
  error: (err: unknown) => void;
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
}

const Ctx = createContext<Feedback | null>(null);

export function errorMessage(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === 'QuotaExceededError' || /quota/i.test(err.message)) return 'Sem espaço de armazenamento no aparelho. Libere espaço e tente novamente.';
    return err.message;
  }
  return 'Algo deu errado. Tente novamente.';
}

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const toast = useCallback<Feedback['toast']>(
    (message, kind = 'success', action) => {
      const id = ++seq.current;
      setToasts((t) => [...t.slice(-2), { id, kind, message, action }]);
      setTimeout(() => dismiss(id), action ? 6000 : kind === 'error' ? 5000 : 2800);
    },
    [dismiss],
  );

  const error = useCallback((err: unknown) => toast(errorMessage(err), 'error'), [toast]);

  const confirm = useCallback((opts: ConfirmOptions) => new Promise<boolean>((resolve) => setConfirmState({ ...opts, resolve })), []);

  const close = (v: boolean) => {
    confirmState?.resolve(v);
    setConfirmState(null);
  };

  const value = useMemo(() => ({ toast, error, confirm }), [toast, error, confirm]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind === 'error' ? 'error' : ''}`}>
            {t.kind === 'error' ? <AlertTriangle size={18} /> : <Check size={18} />}
            <span>{t.message}</span>
            {t.action ? (
              <button
                onClick={() => {
                  t.action!.onClick();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            ) : (
              <button aria-label="Fechar" onClick={() => dismiss(t.id)}>
                <X size={16} />
              </button>
            )}
          </div>
        ))}
      </div>
      {confirmState && (
        <Sheet
          title={confirmState.title}
          onClose={() => close(false)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => close(false)}>
                {confirmState.cancelLabel ?? 'Cancelar'}
              </button>
              <button className={`btn ${confirmState.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => close(true)} autoFocus>
                {confirmState.confirmLabel ?? 'Confirmar'}
              </button>
            </>
          }
        >
          {confirmState.message && <div className="muted">{confirmState.message}</div>}
        </Sheet>
      )}
    </Ctx.Provider>
  );
}

export function useFeedback(): Feedback {
  const v = useContext(Ctx);
  if (!v) throw new Error('useFeedback fora do FeedbackProvider');
  return v;
}
