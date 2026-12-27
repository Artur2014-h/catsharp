import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { useI18n } from "../i18n";
import { useTooltip } from "./Tooltip";

function ToastCloseButton({
  ariaLabel,
  tooltipText,
  onClick,
}: {
  ariaLabel: string;
  tooltipText: string;
  onClick: () => void;
}) {
  const tooltip = useTooltip<HTMLButtonElement>(tooltipText);
  return (
    <button
      {...tooltip.triggerProps}
      ref={tooltip.ref}
      type="button"
      className="toast__close"
      aria-label={ariaLabel}
      title={tooltip.title}
      onClick={onClick}
    >
      ×
    </button>
  );
}

export type ToastKind = "success" | "error" | "warning" | "info";

type ToastItem = {
  id: number;
  kind: ToastKind;
  message: string;
};

type ToastContextValue = {
  show: (kind: ToastKind, message: string) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  warning: (message: string) => void;
  info: (message: string) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);
const TOAST_DURATION_MS = 5000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  useEffect(() => {
    const activeTimers = timers.current;
    return () => {
      for (const timer of activeTimers.values()) clearTimeout(timer);
      activeTimers.clear();
    };
  }, []);

  const show = useCallback(
    (kind: ToastKind, message: string) => {
      const id = nextId.current++;
      setToasts((current) => [...current, { id, kind, message }]);
      const timer = setTimeout(() => {
        timers.current.delete(id);
        setToasts((current) => current.filter((toast) => toast.id !== id));
      }, TOAST_DURATION_MS);
      timers.current.set(id, timer);
    },
    [],
  );

  const value = useMemo<ToastContextValue>(
    () => ({
      show,
      success: (message) => show("success", message),
      error: (message) => show("error", message),
      warning: (message) => show("warning", message),
      info: (message) => show("info", message),
    }),
    [show],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {typeof document !== "undefined"
        ? createPortal(
            <div className="toast-viewport" aria-live="polite" aria-label={t("toast.region")}>
              {toasts.map((toast) => (
                <div
                  key={toast.id}
                  className={`toast toast--${toast.kind}`}
                  role={toast.kind === "error" ? "alert" : "status"}
                  data-toast-kind={toast.kind}
                >
                  <span className="toast__indicator" aria-hidden="true" />
                  <span className="toast__message">{toast.message}</span>
                  <ToastCloseButton
                    ariaLabel={t("toast.dismiss")}
                    tooltipText={t("common.dismiss")}
                    onClick={() => dismiss(toast.id)}
                  />
                </div>
              ))}
            </div>,
            document.body,
          )
        : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within ToastProvider");
  }
  return context;
}
