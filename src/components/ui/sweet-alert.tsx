"use client";

import React, { useEffect, useState, useCallback, Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Check, X, AlertTriangle, Info, Loader2 } from "lucide-react";

export type SweetAlertIcon = "success" | "error" | "warning" | "info" | "loading";

export interface SweetAlertOptions {
  icon?: SweetAlertIcon;
  title: string;
  text?: string;
  confirmText?: string;
  cancelText?: string;
  showCancel?: boolean;
  danger?: boolean;
  /** Auto-dismiss in ms (e.g. 2400). Ignored when showCancel is true or icon is loading. */
  timer?: number;
}

interface ActiveAlert extends SweetAlertOptions {
  id: number;
  resolve?: (confirmed: boolean) => void;
}

type Listener = (alert: ActiveAlert | null) => void;

let currentId = 1;
const listeners = new Set<Listener>();

function emit(alert: ActiveAlert | null) {
  listeners.forEach((fn) => fn(alert));
}

export const swal = {
  /**
   * Displays a SweetAlert2-style animated modal dialog. Resolves `true` on confirm, `false` on cancel/dismiss.
   */
  fire(options: SweetAlertOptions): Promise<boolean> {
    return new Promise((resolve) => {
      emit({
        icon: "info",
        confirmText: "OK",
        cancelText: "Cancel",
        ...options,
        id: currentId++,
        resolve,
      });
    });
  },

  success(title: string, text?: string, timer = 2600): Promise<boolean> {
    return swal.fire({ icon: "success", title, text, timer });
  },

  error(title: string, text?: string): Promise<boolean> {
    return swal.fire({ icon: "error", title, text });
  },

  warning(title: string, text?: string): Promise<boolean> {
    return swal.fire({ icon: "warning", title, text });
  },

  confirm(options: {
    title: string;
    text?: string;
    confirmText?: string;
    cancelText?: string;
    danger?: boolean;
  }): Promise<boolean> {
    return swal.fire({
      icon: "warning",
      title: options.title,
      text: options.text,
      confirmText: options.confirmText || "Yes, Continue",
      cancelText: options.cancelText || "Cancel",
      showCancel: true,
      danger: options.danger ?? true,
    });
  },

  close() {
    emit(null);
  },
};

/**
 * Helper to detect Next.js internal redirect exceptions thrown by Server Actions.
 */
export function isNextRedirectError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const digest = (err as { digest?: unknown }).digest;
  return typeof digest === "string" && digest.startsWith("NEXT_REDIRECT");
}

function readAndClearFlashCookie(): {
  icon?: SweetAlertIcon;
  title?: string;
  text?: string;
} | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split("; ")
    .find((row) => row.startsWith("sf_flash="));
  if (!match) return null;

  const rawValue = match.slice("sf_flash=".length);
  // Clear cookie immediately so it never fires twice
  document.cookie = "sf_flash=; path=/; max-age=0; SameSite=Lax";

  try {
    const decoded = decodeURIComponent(rawValue);
    return JSON.parse(decoded);
  } catch {
    try {
      return JSON.parse(rawValue);
    } catch {
      return null;
    }
  }
}

function UrlFlashWatcher() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    const flash = readAndClearFlashCookie();
    if (flash?.title) {
      const icon = flash.icon || "success";
      swal.fire({
        icon,
        title: flash.title,
        text: flash.text,
        timer: icon === "error" ? undefined : 2600,
      });
      return;
    }

    const upgraded = searchParams.get("upgraded");
    const err = searchParams.get("error");
    if (upgraded) {
      swal.success("Plan Activated!", `Your store is now subscribed to the ${upgraded} plan.`);
    } else if (err) {
      swal.error("Something Went Wrong", err);
    }
  }, [pathname, searchParams]);

  return null;
}

export function SweetAlertProvider({ children }: { children: React.ReactNode }) {
  const [alert, setAlert] = useState<ActiveAlert | null>(null);
  const [visible, setVisible] = useState(false);

  const closeAlert = useCallback(
    (confirmed: boolean) => {
      setVisible(false);
      const resolver = alert?.resolve;
      setTimeout(() => {
        setAlert((prev) => {
          if (prev?.id === alert?.id) return null;
          return prev;
        });
        resolver?.(confirmed);
      }, 160);
    },
    [alert],
  );

  useEffect(() => {
    const listener: Listener = (incoming) => {
      setAlert(incoming);
      if (incoming) {
        requestAnimationFrame(() => setVisible(true));
      } else {
        setVisible(false);
      }
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  // Auto-close timer
  useEffect(() => {
    if (!alert || !alert.timer || alert.showCancel || alert.icon === "loading") return;
    const t = setTimeout(() => {
      closeAlert(true);
    }, alert.timer);
    return () => clearTimeout(t);
  }, [alert, closeAlert]);

  // Escape key dismissal
  useEffect(() => {
    if (!alert || alert.icon === "loading") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeAlert(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [alert, closeAlert]);

  const renderIcon = (icon?: SweetAlertIcon) => {
    switch (icon) {
      case "success":
        return (
          <div className="mx-auto w-20 h-20 rounded-full bg-emerald-50 border-4 border-emerald-200 flex items-center justify-center text-emerald-600 shadow-inner animate-bounce">
            <Check className="w-10 h-10 stroke-[2.75]" />
          </div>
        );
      case "error":
        return (
          <div className="mx-auto w-20 h-20 rounded-full bg-rose-50 border-4 border-rose-200 flex items-center justify-center text-rose-600 shadow-inner">
            <X className="w-10 h-10 stroke-[2.75]" />
          </div>
        );
      case "warning":
        return (
          <div className="mx-auto w-20 h-20 rounded-full bg-amber-50 border-4 border-amber-200 flex items-center justify-center text-amber-600 shadow-inner">
            <AlertTriangle className="w-10 h-10 stroke-[2.25]" />
          </div>
        );
      case "loading":
        return (
          <div className="mx-auto w-20 h-20 rounded-full bg-indigo-50 border-4 border-indigo-100 flex items-center justify-center text-indigo-600">
            <Loader2 className="w-10 h-10 animate-spin" />
          </div>
        );
      default:
        return (
          <div className="mx-auto w-20 h-20 rounded-full bg-indigo-50 border-4 border-indigo-200 flex items-center justify-center text-indigo-600 shadow-inner">
            <Info className="w-10 h-10 stroke-[2.25]" />
          </div>
        );
    }
  };

  return (
    <>
      {children}
      <Suspense fallback={null}>
        <UrlFlashWatcher />
      </Suspense>

      {alert && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="swal-title"
          className={`fixed inset-0 z-[100] flex items-center justify-center p-4 transition-opacity duration-150 ${
            visible ? "opacity-100" : "opacity-0"
          }`}
        >
          {/* Backdrop */}
          <div
            onClick={() => {
              if (alert.icon !== "loading") closeAlert(false);
            }}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
          />

          {/* SweetAlert Modal Card */}
          <div
            className={`relative z-10 w-full max-w-md rounded-3xl bg-white p-7 sm:p-8 text-center shadow-2xl border border-slate-100 overflow-hidden transition-all duration-200 ${
              visible ? "scale-100 translate-y-0" : "scale-90 translate-y-3"
            }`}
          >
            {renderIcon(alert.icon)}

            <h3
              id="swal-title"
              className="mt-5 text-2xl font-extrabold text-slate-900 tracking-tight"
            >
              {alert.title}
            </h3>

            {alert.text && (
              <p className="mt-2.5 text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                {alert.text}
              </p>
            )}

            {alert.icon !== "loading" && (
              <div className="mt-7 flex items-center justify-center gap-3">
                {alert.showCancel && (
                  <button
                    type="button"
                    onClick={() => closeAlert(false)}
                    className="px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-sm transition-colors cursor-pointer"
                  >
                    {alert.cancelText || "Cancel"}
                  </button>
                )}

                <button
                  type="button"
                  autoFocus
                  onClick={() => closeAlert(true)}
                  className={`px-7 py-2.5 rounded-xl text-white font-bold text-sm shadow-lg transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-offset-2 ${
                    alert.danger || alert.icon === "error"
                      ? "bg-rose-600 hover:bg-rose-500 shadow-rose-600/25 focus:ring-rose-500"
                      : alert.icon === "success"
                        ? "bg-emerald-600 hover:bg-emerald-500 shadow-emerald-600/25 focus:ring-emerald-500"
                        : "bg-indigo-600 hover:bg-indigo-500 shadow-indigo-600/25 focus:ring-indigo-500"
                  }`}
                >
                  {alert.confirmText || "OK"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
