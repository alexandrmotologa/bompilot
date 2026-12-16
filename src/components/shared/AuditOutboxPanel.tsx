"use client";

import { useState } from "react";
import { PaperPlaneTilt } from "@phosphor-icons/react";
import { useWorkspace } from "@/lib/storage/store";

export function AuditOutboxPanel() {
  const { workspace, dispatchOutboxWebhook } = useWorkspace();
  const [sending, setSending] = useState(false);

  async function handleDispatch() {
    setSending(true);
    try {
      await dispatchOutboxWebhook("AWARD_MATRIX_PUBLISHED");
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="border border-[#CBD5E1] bg-white p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#CBD5E1] pb-2.5">
          <h2 className="font-heading text-base font-bold text-slate-900">
            Outbox (#supply-chain-awards)
          </h2>
          <button
            type="button"
            disabled={sending}
            onClick={handleDispatch}
            className="btn-nowrap btn-tactile inline-flex items-center gap-1.5 border border-[#0369A1] bg-[#0369A1] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#075985] disabled:opacity-60"
          >
            <PaperPlaneTilt size={14} weight="bold" />
            <span>{sending ? "Sending..." : "Dispatch Award Notice"}</span>
          </button>
        </div>

        <div className="divide-y divide-[#CBD5E1]">
          {workspace.outbox.slice(0, 5).map((entry) => (
            <div key={entry.id} className="py-2.5 first:pt-0 last:pb-0">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-num text-xs font-semibold text-slate-900">
                  {String(entry.payload.event ?? entry.channel)}
                </span>
                <span
                  className={`btn-nowrap border px-2 py-0.5 font-mono-num text-[11px] font-semibold ${
                    entry.status === "SENT"
                      ? "border-[#0284C7] bg-[#E0F2FE] text-[#0369A1]"
                      : entry.status === "FAILED"
                        ? "border-[#EA580C] bg-[#FFEDD5] text-[#9A3412]"
                        : "border-[#CBD5E1] bg-[#F8FAFC] text-slate-700"
                  }`}
                >
                  {entry.status}
                </span>
              </div>
              <p className="mt-1 font-mono-num text-xs text-slate-600">
                {entry.recipient} ·{" "}
                {new Date(entry.createdAt).toLocaleString("en-GB", {
                  dateStyle: "short",
                  timeStyle: "short",
                  timeZone: "UTC",
                })}{" "}
                UTC
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="border border-[#CBD5E1] bg-white p-4">
        <div className="mb-3 border-b border-[#CBD5E1] pb-2.5">
          <h2 className="font-heading text-base font-bold text-slate-900">
            Audit Trail
          </h2>
        </div>

        <div className="divide-y divide-[#CBD5E1]">
          {workspace.auditLog.slice(0, 5).map((item) => (
            <div key={item.id} className="py-2.5 first:pt-0 last:pb-0">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-num text-xs font-semibold text-[#0369A1]">
                  {item.action}
                </span>
                <span className="font-mono-num text-[11px] text-slate-500">
                  {item.actor}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-700">{item.summary}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
