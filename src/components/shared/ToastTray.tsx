"use client";

import { CheckCircle, Info, Warning, X, XCircle } from "@phosphor-icons/react";
import { useWorkspace } from "@/lib/storage/store";

export function ToastTray() {
  const { toasts, dismissToast } = useWorkspace();
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="no-print fixed right-4 bottom-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2"
    >
      {toasts.map((toast) => {
        const borderClass =
          toast.tone === "error"
            ? "border-[#EA580C] bg-[#FFF7ED]"
            : toast.tone === "warning"
              ? "border-[#EA580C] bg-white"
              : toast.tone === "success"
                ? "border-[#0284C7] bg-white"
                : "border-[#CBD5E1] bg-white";

        return (
          <div
            key={toast.id}
            role={toast.tone === "error" ? "alert" : "status"}
            className={`flex items-start justify-between gap-3 border p-3 shadow-sm ${borderClass}`}
          >
            <div className="flex items-start gap-2.5">
              {toast.tone === "success" && (
                <CheckCircle size={18} weight="bold" className="mt-0.5 shrink-0 text-[#0284C7]" />
              )}
              {toast.tone === "warning" && (
                <Warning size={18} weight="bold" className="mt-0.5 shrink-0 text-[#EA580C]" />
              )}
              {toast.tone === "error" && (
                <XCircle size={18} weight="bold" className="mt-0.5 shrink-0 text-[#EA580C]" />
              )}
              {toast.tone === "info" && (
                <Info size={18} weight="bold" className="mt-0.5 shrink-0 text-slate-600" />
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">{toast.title}</p>
                {toast.detail && (
                  <p className="mt-0.5 text-xs text-slate-600">{toast.detail}</p>
                )}
              </div>
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismissToast(toast.id)}
              className="btn-nowrap p-1 text-slate-500 hover:text-slate-900"
            >
              <X size={15} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
