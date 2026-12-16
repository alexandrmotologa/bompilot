"use client";

import { CheckCircle, ShieldWarning } from "@phosphor-icons/react";

export function HitlBadge({
  verified,
  label,
}: {
  verified: boolean;
  label?: string;
}) {
  if (verified) {
    return (
      <span className="btn-nowrap inline-flex items-center gap-1 border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 font-mono-num text-xs font-medium text-slate-700">
        <CheckCircle size={13} weight="bold" className="text-[#0369A1]" />
        <span>{label ?? "Verified"}</span>
      </span>
    );
  }

  return (
    <span className="btn-nowrap inline-flex items-center gap-1 border border-[#EA580C] bg-[#FFEDD5] px-2 py-0.5 font-mono-num text-xs font-semibold text-[#9A3412]">
      <ShieldWarning size={13} weight="bold" className="text-[#C2410C]" />
      <span>{label ?? "Verify Quote"}</span>
    </span>
  );
}
