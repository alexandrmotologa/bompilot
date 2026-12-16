"use client";

import Link from "next/link";
import { useState } from "react";
import {
  CheckCircle,
  DownloadSimple,
  FileText,
  Printer,
  ShieldWarning,
} from "@phosphor-icons/react";
import { HitlBadge } from "@/components/shared/HitlBadge";
import type { AllocationStrategy } from "@/lib/domain/types";
import { useWorkspace } from "@/lib/storage/store";
import {
  buildAwardBriefMarkdown,
  buildVendorSplitPoCsv,
  downloadTextFile,
} from "@/lib/utils/download";

const STRATEGIES: Array<{ id: AllocationStrategy; label: string; spendKey: "lowestCostSpendEur" | "fastestSpendEur" | "resilientSplitSpendEur" }> = [
  { id: "LOWEST_COST", label: "Lowest Total Cost", spendKey: "lowestCostSpendEur" },
  { id: "FASTEST_ON_TIME", label: "Fastest On-Time", spendKey: "fastestSpendEur" },
  { id: "RESILIENT_SPLIT", label: "Resilient 70/30 Split", spendKey: "resilientSplitSpendEur" },
];

export default function OptimizerPage() {
  const {
    workspace,
    summary,
    normalizedLines,
    setStrategy,
    setPremiumCapPct,
    setIncludeSurplusCredit,
    signOffAward,
  } = useWorkspace();

  const [buyerName, setBuyerName] = useState("Alexandr Motologa");
  const [awardNotes, setAwardNotes] = useState(
    "Approved split PO allocation for Actuator Telemetry Gen-4 run."
  );

  const awardedLineIds = new Set(
    summary.allocations.flatMap((a) => a.slices.map((s) => s.lineId))
  );
  const unverifiedAwarded = normalizedLines.filter(
    (l) => awardedLineIds.has(l.lineId) && l.hasUnverifiedAnchors && !l.buyerConfirmed
  );

  function handleExportPoCsv() {
    const csv = buildVendorSplitPoCsv(workspace, summary);
    downloadTextFile("bompilot-vendor-split-po.csv", csv, "text/csv;charset=utf-8");
  }

  function handleExportBriefMd() {
    const md = buildAwardBriefMarkdown(workspace, summary);
    downloadTextFile("bompilot-award-brief.md", md, "text/markdown;charset=utf-8");
  }

  function handleSignOff(e: React.FormEvent) {
    e.preventDefault();
    signOffAward(buyerName, awardNotes);
  }

  return (
    <div className="space-y-5">
      {/* Controls Bar */}
      <section className="no-print border border-[#CBD5E1] bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#CBD5E1] pb-3">
          <div>
            <h1 className="font-heading text-xl font-bold text-slate-900">
              Split-Award Strategy & Buyer Sign-Off
            </h1>
            <p className="mt-0.5 text-sm text-slate-600">
              Balance landed spend, lead-time SLA compliance, and Tier-A dual-source resilience.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportPoCsv}
              className="btn-nowrap btn-tactile inline-flex items-center gap-1.5 border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-slate-800 hover:border-[#0284C7] hover:text-[#0369A1]"
            >
              <DownloadSimple size={14} weight="bold" />
              <span>Export PO CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportBriefMd}
              className="btn-nowrap btn-tactile inline-flex items-center gap-1.5 border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-slate-800 hover:border-[#0284C7] hover:text-[#0369A1]"
            >
              <FileText size={14} weight="bold" />
              <span>Export Brief (.md)</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="btn-nowrap btn-tactile inline-flex items-center gap-1.5 border border-[#0369A1] bg-[#0369A1] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#075985]"
            >
              <Printer size={14} weight="bold" />
              <span>Print A4 Brief</span>
            </button>
          </div>
        </div>

        {/* Strategy Tabs + Premium Cap Slider */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:col-span-7">
            {STRATEGIES.map((st) => {
              const active = workspace.activeStrategy === st.id;
              const spend = summary[st.spendKey];
              return (
                <button
                  key={st.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStrategy(st.id)}
                  className={`btn-tactile flex flex-col items-start border p-3 text-left ${
                    active
                      ? "border-[#0369A1] bg-[#E0F2FE]/60"
                      : "border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#0284C7]"
                  }`}
                >
                  <span className="btn-nowrap text-xs font-bold text-slate-900">
                    {st.label}
                  </span>
                  <span className="mt-1 font-mono-num text-sm font-bold text-[#0369A1]">
                    EUR {spend.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col justify-between gap-3 border border-[#CBD5E1] bg-[#F8FAFC] p-3 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="premium-cap-slider"
                  className="text-xs font-semibold text-slate-800"
                >
                  Secondary-Source Premium Cap
                </label>
                <span className="font-mono-num text-xs font-bold text-[#0369A1]">
                  +{workspace.premiumCapPct}%
                </span>
              </div>
              <input
                id="premium-cap-slider"
                type="range"
                min={0}
                max={25}
                step={1}
                value={workspace.premiumCapPct}
                onChange={(e) => setPremiumCapPct(Number(e.target.value))}
                className="mt-2 w-full accent-[#0284C7]"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-800">
              <input
                type="checkbox"
                checked={workspace.includeSurplusCredit}
                onChange={(e) => setIncludeSurplusCredit(e.target.checked)}
                className="h-4 w-4 accent-[#0284C7]"
              />
              <span>Credit MOQ surplus stock toward future runs</span>
            </label>
          </div>
        </div>
      </section>

      {/* Print A4 Header */}
      <div className="hidden border border-[#CBD5E1] bg-white p-4 print-only-block">
        <h1 className="font-heading text-xl font-bold text-slate-900">
          Procurement Award Brief: {workspace.projectName}
        </h1>
        <p className="mt-1 font-mono-num text-xs text-slate-700">
          Strategy: {summary.strategy} · Order Date: {workspace.orderDate} · Need-By:{" "}
          {workspace.needByDate} · Total Landed Spend: EUR{" "}
          {summary.totalLandedSpendEur.toFixed(2)}
        </p>
      </div>

      {/* Allocation Table (Desktop) */}
      <section className="hidden overflow-x-auto border border-[#CBD5E1] bg-white lg:block">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#CBD5E1] bg-[#F8FAFC] text-slate-700">
              <th className="px-3 py-2.5 font-semibold">SKU & Tier</th>
              <th className="px-3 py-2.5 font-semibold">Demand</th>
              <th className="px-3 py-2.5 font-semibold">Vendor Split Allocation</th>
              <th className="px-3 py-2.5 font-semibold">Effective Unit (EUR)</th>
              <th className="px-3 py-2.5 font-semibold">SKU Spend</th>
              <th className="px-3 py-2.5 font-semibold">SLA & Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#CBD5E1]">
            {summary.allocations.map((alloc) => (
              <tr key={alloc.sku} className="align-top hover:bg-slate-50/70">
                <td className="px-3 py-3">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono-num font-bold text-slate-900">
                      {alloc.sku}
                    </span>
                    <span
                      className={`btn-nowrap border px-1.5 py-0.5 font-mono-num text-[10px] font-semibold ${
                        alloc.tier === "A"
                          ? "border-[#0284C7] bg-[#E0F2FE] text-[#0369A1]"
                          : "border-[#CBD5E1] bg-[#F8FAFC] text-slate-700"
                      }`}
                    >
                      Tier {alloc.tier}
                    </span>
                  </div>
                  <p className="mt-0.5 text-slate-600">{alloc.name}</p>
                </td>

                <td className="px-3 py-3 font-mono-num text-slate-900">
                  {alloc.requiredQty} {alloc.baseUnit}
                </td>

                <td className="min-w-[280px] px-3 py-3">
                  <div className="flex h-2.5 w-full overflow-hidden border border-[#CBD5E1] bg-slate-100">
                    {alloc.slices.map((s, idx) => (
                      <div
                        key={s.lineId}
                        style={{ width: `${s.sharePct}%` }}
                        className={idx === 0 ? "bg-[#0284C7]" : "bg-slate-700"}
                      />
                    ))}
                  </div>
                  <div className="mt-1.5 space-y-1">
                    {alloc.slices.map((s) => (
                      <div
                        key={s.lineId}
                        className="flex items-center justify-between gap-2 font-mono-num text-[11px]"
                      >
                        <span className="text-slate-800">
                          {s.sharePct}% {s.vendorName} ({s.incoterm})
                        </span>
                        <span className="text-slate-600">
                          {s.orderedQty} {alloc.baseUnit} @ EUR {s.landedUnitCostEur.toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                </td>

                <td className="px-3 py-3 font-mono-num font-semibold text-slate-900">
                  <p>EUR {alloc.blendedLandedUnitEur.toFixed(2)}</p>
                  {alloc.slices.some((s) => s.surplusUnits > 0) && (
                    <p className="mt-0.5 text-[11px] font-normal text-[#C2410C]">
                      Incl. MOQ surplus (+
                      {alloc.slices.reduce((acc, s) => acc + s.surplusUnits, 0)}{" "}
                      {alloc.baseUnit})
                    </p>
                  )}
                </td>

                <td className="px-3 py-3 font-mono-num font-bold text-slate-900">
                  EUR {alloc.totalSkuSpendEur.toFixed(2)}
                </td>

                <td className="px-3 py-3 font-mono-num">
                  <div className="flex flex-col items-start gap-1">
                    <span
                      className={`btn-nowrap border px-2 py-0.5 text-[11px] font-semibold ${
                        alloc.worstDaysLate > 0
                          ? "border-[#EA580C] bg-[#FFEDD5] text-[#9A3412]"
                          : "border-[#0284C7] bg-[#E0F2FE] text-[#0369A1]"
                      }`}
                    >
                      {alloc.worstDaysLate > 0
                        ? `LATE +${alloc.worstDaysLate}d`
                        : "ON TIME"}
                    </span>
                    {alloc.diagnostic !== "NONE" && (
                      <span className="btn-nowrap border border-[#EA580C] bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#C2410C]">
                        {alloc.diagnostic === "SINGLE_SOURCE_EXCEPTION"
                          ? "Single-Source Risk"
                          : alloc.diagnostic === "PREMIUM_CAP_EXCEEDED"
                            ? "Cap Exceeded"
                            : alloc.diagnostic}
                      </span>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Mobile & Tablet Cards (< 1024px) */}
      <section className="space-y-3 lg:hidden">
        {summary.allocations.map((alloc) => (
          <div key={alloc.sku} className="border border-[#CBD5E1] bg-white p-3.5 text-xs">
            <div className="flex items-start justify-between gap-2 border-b border-[#CBD5E1] pb-2">
              <div>
                <p className="font-mono-num font-bold text-slate-900">
                  {alloc.sku} · Tier {alloc.tier}
                </p>
                <p className="text-slate-600">{alloc.name}</p>
              </div>
              <div className="shrink-0 whitespace-nowrap text-right font-mono-num">
                <p className="font-bold text-slate-900">
                  EUR {alloc.totalSkuSpendEur.toFixed(2)}
                </p>
                <p className="text-[11px] text-slate-600">
                  EUR {alloc.blendedLandedUnitEur.toFixed(2)}/{alloc.baseUnit}
                </p>
                {alloc.slices.some((s) => s.surplusUnits > 0) && (
                  <p className="text-[10px] text-[#C2410C]">
                    +MOQ surplus ({alloc.slices.reduce((acc, s) => acc + s.surplusUnits, 0)}{" "}
                    {alloc.baseUnit})
                  </p>
                )}
              </div>
            </div>

            <div className="mt-2 space-y-1 font-mono-num">
              {alloc.slices.map((s) => (
                <p key={s.lineId} className="text-[11px] text-slate-700">
                  {s.sharePct}% {s.vendorName} ({s.incoterm}) · {s.orderedQty} {alloc.baseUnit}
                </p>
              ))}
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[#CBD5E1] pt-2 font-mono-num">
              <span
                className={`btn-nowrap border px-2 py-0.5 text-[11px] font-semibold ${
                  alloc.worstDaysLate > 0
                    ? "border-[#EA580C] bg-[#FFEDD5] text-[#9A3412]"
                    : "border-[#0284C7] bg-[#E0F2FE] text-[#0369A1]"
                }`}
              >
                {alloc.worstDaysLate > 0 ? `LATE +${alloc.worstDaysLate}d` : "ON TIME"}
              </span>
              {alloc.diagnostic !== "NONE" && (
                <span className="btn-nowrap border border-[#EA580C] bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#C2410C]">
                  {alloc.diagnostic === "SINGLE_SOURCE_EXCEPTION"
                    ? "Single-Source Risk"
                    : alloc.diagnostic === "PREMIUM_CAP_EXCEEDED"
                      ? "Cap Exceeded"
                      : alloc.diagnostic}
                </span>
              )}
            </div>
          </div>
        ))}
      </section>

      {/* Buyer Award Sign-Off Gate */}
      <section className="no-print border border-[#CBD5E1] bg-white p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#CBD5E1] pb-2.5">
          <h2 className="font-heading text-base font-bold text-slate-900">
            Buyer Award Sign-Off Gate
          </h2>
          <HitlBadge
            verified={unverifiedAwarded.length === 0}
            label={
              unverifiedAwarded.length === 0
                ? "Award Anchors Verified"
                : `${unverifiedAwarded.length} Unverified Awarded Line`
            }
          />
        </div>

        {unverifiedAwarded.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border border-[#EA580C] bg-[#FFEDD5] p-3 text-xs text-[#9A3412]">
            <div className="flex items-center gap-2">
              <ShieldWarning size={16} weight="bold" className="shrink-0" />
              <span>
                Final PO sign-off requires confirming {unverifiedAwarded.length} unverified
                quote line(s) ({unverifiedAwarded.map((u) => u.sku).join(", ")}).
              </span>
            </div>
            <Link
              href="/rfq"
              className="btn-nowrap border border-[#9A3412] bg-white px-2.5 py-1 font-semibold text-[#9A3412]"
            >
              Review in RFQ Matrix
            </Link>
          </div>
        )}

        {workspace.awardSignoff ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border border-[#0284C7] bg-[#E0F2FE]/50 p-3.5 text-sm">
            <div className="flex items-center gap-2.5">
              <CheckCircle size={18} weight="bold" className="text-[#0369A1]" />
              <div>
                <p className="font-semibold text-slate-900">
                  Signed by {workspace.awardSignoff.signedBy} ·{" "}
                  {workspace.awardSignoff.poCount} vendor POs totaling EUR{" "}
                  {workspace.awardSignoff.totalAwardSpendEur.toFixed(2)}
                </p>
                <p className="font-mono-num text-xs text-slate-700">
                  {new Date(workspace.awardSignoff.signedAt).toLocaleString("en-GB", {
                    dateStyle: "short",
                    timeStyle: "short",
                    timeZone: "UTC",
                  })}{" "}
                  UTC · {workspace.awardSignoff.notes}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSignOff} className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="space-y-1 sm:col-span-4">
              <label htmlFor="buyer-name" className="block text-xs font-semibold text-slate-800">
                Approving Buyer Name
              </label>
              <input
                id="buyer-name"
                type="text"
                required
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                className="w-full border border-[#64748B] bg-white px-3 py-1.5 text-sm text-slate-900"
              />
            </div>

            <div className="space-y-1 sm:col-span-5">
              <label htmlFor="award-notes" className="block text-xs font-semibold text-slate-800">
                PO Award Notes
              </label>
              <input
                id="award-notes"
                type="text"
                value={awardNotes}
                onChange={(e) => setAwardNotes(e.target.value)}
                className="w-full border border-[#64748B] bg-white px-3 py-1.5 text-sm text-slate-900"
              />
            </div>

            <div className="flex items-end sm:col-span-3">
              <button
                type="submit"
                className="btn-nowrap btn-tactile w-full border border-[#0369A1] bg-[#0369A1] px-4 py-2 text-xs font-semibold text-white hover:bg-[#075985]"
              >
                Sign Off & Queue POs
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
