"use client";

import Link from "next/link";
import { useState } from "react";
import {
  CheckCircle,
  ClockCountdown,
  GitBranch,
  ShieldWarning,
  SlidersHorizontal,
} from "@phosphor-icons/react";
import { AuditOutboxPanel } from "@/components/shared/AuditOutboxPanel";
import { HitlBadge } from "@/components/shared/HitlBadge";
import type { AllocationStrategy } from "@/lib/domain/types";
import { useWorkspace } from "@/lib/storage/store";

const STRATEGY_OPTIONS: Array<{
  id: AllocationStrategy;
  shortLabel: string;
  title: string;
}> = [
  {
    id: "LOWEST_COST",
    shortLabel: "Single-Source Lowest Cost",
    title: "Single-Source",
  },
  {
    id: "RESILIENT_SPLIT",
    shortLabel: "Resilient Split 70/30",
    title: "Split 70/30",
  },
  {
    id: "FASTEST_ON_TIME",
    shortLabel: "Fastest Guaranteed SLA",
    title: "Fastest SLA",
  },
];

export default function CommandCenterPage() {
  const { workspace, summary, normalizedLines, setStrategy, confirmQuoteLine } =
    useWorkspace();
  const [selectedExwSku, setSelectedExwSku] = useState<string>("");

  const comparisons = summary.exwVsDdpComparisons;
  const headline =
    comparisons.find((c) => c.sku === selectedExwSku) ?? summary.exwVsDdpHeadline;
  const unverifiedLines = normalizedLines.filter(
    (l) => l.hasUnverifiedAnchors && !l.buyerConfirmed
  );
  const lateAllocations = summary.allocations.filter((a) => a.worstDaysLate > 0);
  const splitDeltaEur = summary.resilientSplitSpendEur - summary.lowestCostSpendEur;
  const splitDeltaPct =
    summary.lowestCostSpendEur > 0
      ? (splitDeltaEur / summary.lowestCostSpendEur) * 100
      : 0;

  return (
    <div className="space-y-5">
      {/* Direct Top Workbench Bar: EXW vs. DDP Delta Bar + Single-Source vs. Split 70/30 Switcher */}
      <section
        aria-label="EXW versus DDP landed-cost delta and allocation strategy switcher"
        className="grid grid-cols-1 gap-4 lg:grid-cols-12"
      >
        {/* EXW vs DDP Delta Bar */}
        <div className="border border-[#CBD5E1] bg-white p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CBD5E1] pb-2.5">
            <h1 className="font-heading text-lg font-bold text-slate-900">
              EXW vs. DDP Landed-Cost Delta
            </h1>
            {headline && (
              <div className="flex flex-wrap items-center gap-1.5">
                {comparisons.length > 1 ? (
                  <select
                    aria-label="Compare EXW vs DDP SKU"
                    value={headline.sku}
                    onChange={(e) => setSelectedExwSku(e.target.value)}
                    className="border border-[#64748B] bg-white px-2 py-0.5 font-mono-num text-xs font-semibold text-slate-900"
                  >
                    {comparisons.map((c) => (
                      <option key={c.sku} value={c.sku}>
                        {c.sku}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="btn-nowrap border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 font-mono-num text-xs font-semibold text-slate-900">
                    {headline.sku}
                  </span>
                )}
                <span className="btn-nowrap border border-[#EA580C] bg-[#FFEDD5] px-2 py-0.5 font-mono-num text-xs font-semibold text-[#9A3412]">
                  +{headline.exwLogisticsDutyPct.toFixed(1)}% EXW freight/duty
                </span>
                {headline.exwMoqCarryEur > 0 && (
                  <span className="btn-nowrap border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 font-mono-num text-xs font-semibold text-slate-800">
                    +EUR {headline.exwMoqCarryEur.toFixed(2)} MOQ carry
                  </span>
                )}
              </div>
            )}
          </div>

          {headline ? (
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm text-slate-700">
                  <span className="font-semibold text-slate-900">{headline.name}</span>:{" "}
                  <span className="font-mono-num">
                    {headline.exwVendor} EXW face EUR{" "}
                    {headline.exwFaceUnitEur.toFixed(2)}
                  </span>{" "}
                  vs.{" "}
                  <span className="font-mono-num">
                    {headline.ddpVendor} DDP EUR{" "}
                    {headline.ddpLandedUnitEur.toFixed(2)}
                  </span>
                </p>
                <span className="font-mono-num text-sm font-bold text-[#C2410C]">
                  {headline.deltaEurPerUnit >= 0 ? "+" : ""}
                  EUR {headline.deltaEurPerUnit.toFixed(2)}/unit (
                  {headline.deltaPct >= 0 ? "+" : ""}
                  {headline.deltaPct.toFixed(1)}% vs DDP)
                </span>
              </div>

              {/* Comparative Horizontal Bars */}
              <div className="space-y-2">
                <div>
                  <div className="mb-1 flex items-center justify-between font-mono-num text-xs">
                    <span className="text-slate-700">
                      EXW Quoted Face vs. True Landed ({headline.exwVendor})
                    </span>
                    <span className="font-semibold text-[#C2410C]">
                      EUR {headline.exwFaceUnitEur.toFixed(2)} quoted -&gt; EUR{" "}
                      {headline.exwLandedUnitEur.toFixed(2)} landed
                    </span>
                  </div>
                  <div className="flex h-3 w-full overflow-hidden border border-[#CBD5E1] bg-slate-100">
                    <div
                      style={{
                        width: `${Math.min(
                          100,
                          (headline.exwFaceUnitEur /
                            Math.max(headline.exwLandedUnitEur, headline.ddpLandedUnitEur)) *
                            100
                        )}%`,
                      }}
                      className="bg-slate-800"
                      title={`Quoted Face: EUR ${headline.exwFaceUnitEur.toFixed(2)}`}
                    />
                    <div
                      style={{
                        width: `${Math.max(
                          0,
                          (headline.exwLogisticsDutyEur /
                            Math.max(headline.exwLandedUnitEur, headline.ddpLandedUnitEur)) *
                            100
                        )}%`,
                      }}
                      className="bg-[#EA580C]"
                      title={`EXW Freight & Duty: +EUR ${headline.exwLogisticsDutyEur.toFixed(2)}`}
                    />
                    {headline.exwMoqCarryEur > 0 && (
                      <div
                        style={{
                          width: `${Math.max(
                            0,
                            (headline.exwMoqCarryEur /
                              Math.max(headline.exwLandedUnitEur, headline.ddpLandedUnitEur)) *
                              100
                          )}%`,
                        }}
                        className="bg-amber-600"
                        title={`MOQ Carry: +EUR ${headline.exwMoqCarryEur.toFixed(2)}`}
                      />
                    )}
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between font-mono-num text-xs">
                    <span className="text-slate-700">
                      DDP All-In Dock Price ({headline.ddpVendor})
                    </span>
                    <span className="font-semibold text-[#0369A1]">
                      EUR {headline.ddpLandedUnitEur.toFixed(2)} landed
                    </span>
                  </div>
                  <div className="flex h-3 w-full overflow-hidden border border-[#CBD5E1] bg-slate-100">
                    <div
                      style={{
                        width: `${Math.min(
                          100,
                          (headline.ddpLandedUnitEur /
                            Math.max(headline.exwLandedUnitEur, headline.ddpLandedUnitEur)) *
                            100
                        )}%`,
                      }}
                      className="bg-[#0284C7]"
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <p className="mt-3 text-sm text-slate-600">
              Add at least one EXW and one DDP quote for the same SKU in{" "}
              <Link href="/rfq" className="font-semibold text-[#0369A1] underline">
                RFQ Matrix
              </Link>{" "}
              to compute the Incoterms delta.
            </p>
          )}
        </div>

        {/* Single-Source vs Split 70/30 Strategy Switcher */}
        <div className="flex flex-col justify-between border border-[#CBD5E1] bg-white p-4 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-2 border-b border-[#CBD5E1] pb-2.5">
              <h2 className="font-heading text-base font-bold text-slate-900">
                Award Strategy Switcher
              </h2>
              <span className="btn-nowrap border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 font-mono-num text-xs text-slate-700">
                Cap +{workspace.premiumCapPct}%
              </span>
            </div>

            <div
              role="group"
              aria-label="Allocation strategy selector"
              className="mt-3 flex flex-wrap gap-2"
            >
              {STRATEGY_OPTIONS.map((opt) => {
                const active = workspace.activeStrategy === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setStrategy(opt.id)}
                    className={`btn-nowrap btn-tactile border px-3 py-1.5 text-xs font-semibold ${
                      active
                        ? "border-[#0369A1] bg-[#0369A1] text-white"
                        : "border-[#CBD5E1] bg-[#F8FAFC] text-slate-800 hover:border-[#0284C7] hover:text-[#0369A1]"
                    }`}
                  >
                    {opt.title}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#CBD5E1] pt-3">
            <div className="font-mono-num text-xs text-slate-700">
              Split 70/30 premium vs Single-Source:{" "}
              <span className="font-semibold text-slate-900">
                +EUR {splitDeltaEur.toFixed(0)} ({splitDeltaPct.toFixed(2)}%)
              </span>
            </div>
            <Link
              href="/optimizer"
              className="btn-nowrap btn-tactile inline-flex items-center gap-1.5 border border-[#0369A1] bg-white px-3 py-1.5 text-xs font-semibold text-[#0369A1] hover:bg-[#E0F2FE]"
            >
              <SlidersHorizontal size={14} weight="bold" />
              <span>Tune Split & Sign Off</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Procurement KPI Strip (varied numeric emphasis, non-cookie-cutter) */}
      <section
        aria-label="Procurement metrics"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        <div className="border border-[#CBD5E1] bg-white p-4">
          <p className="text-xs font-medium text-slate-600">
            Total Landed BOM Spend ({workspace.activeStrategy === "RESILIENT_SPLIT" ? "Split 70/30" : workspace.activeStrategy === "FASTEST_ON_TIME" ? "Fastest SLA" : "Lowest Cost"})
          </p>
          <p className="mt-1 font-mono-num text-2xl font-bold text-slate-900">
            EUR {summary.totalLandedSpendEur.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <p className="mt-1 font-mono-num text-xs text-slate-600">
            Quoted face floor: EUR {summary.faceValueTotalEur.toLocaleString("en-US", { maximumFractionDigits: 0 })}
          </p>
        </div>

        <div className="border border-[#CBD5E1] bg-white p-4">
          <p className="text-xs font-medium text-slate-600">
            Hidden Freight, Duty & MOQ Adders
          </p>
          <p className="mt-1 font-mono-num text-2xl font-bold text-[#C2410C]">
            +EUR {summary.hiddenLogisticsDutyEur.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <p className="mt-1 font-mono-num text-xs text-slate-600">
            Across {workspace.quotes.length} active vendor quotes
          </p>
        </div>

        <div className="border border-[#CBD5E1] bg-white p-4">
          <p className="text-xs font-medium text-slate-600">
            Late-SLA SKU Alerts
          </p>
          <p className="mt-1 font-mono-num text-2xl font-bold text-slate-900">
            {summary.lateRiskSkuCount} / {workspace.bomItems.length} SKUs
          </p>
          <p className="mt-1 font-mono-num text-xs text-slate-600">
            Need-by dock date: {workspace.needByDate}
          </p>
        </div>

        <div className="border border-[#CBD5E1] bg-white p-4">
          <p className="text-xs font-medium text-slate-600">
            Tier-A Single-Source Risk
          </p>
          <p className="mt-1 font-mono-num text-2xl font-bold text-[#0369A1]">
            {summary.singleSourceRiskPct.toFixed(0)}%
          </p>
          <p className="mt-1 font-mono-num text-xs text-slate-600">
            {summary.singleSourceCriticalCount} of {summary.totalCriticalCount} critical SKUs single-sourced
          </p>
        </div>
      </section>

      {/* Autopilot vs. Human Verification Matrix */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="border border-[#CBD5E1] bg-white p-4 lg:col-span-6">
          <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#CBD5E1] pb-2.5">
            <h2 className="font-heading text-base font-bold text-slate-900">
              Autopilot Deterministic Checks
            </h2>
            <Link
              href="/rfq"
              className="btn-nowrap text-xs font-semibold text-[#0369A1] hover:underline"
            >
              Open RFQ Matrix
            </Link>
          </div>

          <div className="divide-y divide-[#CBD5E1] text-sm">
            <div className="flex items-center justify-between gap-3 py-2.5">
              <div className="flex items-center gap-2">
                <CheckCircle size={16} weight="bold" className="shrink-0 text-[#0369A1]" />
                <span className="text-slate-800">
                  UOM & Packaging Normalization (pcs, case-24, pallet-480, 25kg drum)
                </span>
              </div>
              <span className="btn-nowrap font-mono-num text-xs font-semibold text-[#0369A1]">
                {normalizedLines.filter((l) => l.uomOk).length}/{normalizedLines.length} OK
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 py-2.5">
              <div className="flex items-center gap-2">
                <GitBranch size={16} weight="bold" className="shrink-0 text-[#0369A1]" />
                <span className="text-slate-800">
                  Tier-A Dual-Source Split Solver (70/30 cap +{workspace.premiumCapPct}%)
                </span>
              </div>
              <span className="btn-nowrap font-mono-num text-xs font-semibold text-slate-900">
                {summary.totalCriticalCount - summary.singleSourceCriticalCount}/
                {summary.totalCriticalCount} Split
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 py-2.5">
              <div className="flex items-center gap-2">
                <ClockCountdown
                  size={16}
                  weight="bold"
                  className={`shrink-0 ${
                    lateAllocations.length > 0 ? "text-[#EA580C]" : "text-[#0369A1]"
                  }`}
                />
                <span className="text-slate-800">
                  Lead-Time SLA Check ({workspace.orderDate} -&gt; {workspace.needByDate})
                </span>
              </div>
              <span
                className={`btn-nowrap font-mono-num text-xs font-semibold ${
                  lateAllocations.length > 0 ? "text-[#C2410C]" : "text-[#0369A1]"
                }`}
              >
                {lateAllocations.length > 0
                  ? `${lateAllocations.length} Late Risk`
                  : "All On Time"}
              </span>
            </div>
          </div>
        </div>

        <div className="border border-[#CBD5E1] bg-white p-4 lg:col-span-6">
          <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#CBD5E1] pb-2.5">
            <h2 className="font-heading text-base font-bold text-slate-900">
              Human Verification Gate
            </h2>
            <HitlBadge
              verified={unverifiedLines.length === 0}
              label={
                unverifiedLines.length === 0
                  ? "All Anchors Verified"
                  : `${unverifiedLines.length} Pending`
              }
            />
          </div>

          {unverifiedLines.length === 0 ? (
            <div className="border border-[#CBD5E1] bg-[#F8FAFC] p-3 text-sm text-slate-700">
              All supplier price, MOQ, Incoterm, and lead-time anchors are verified.
              Ready for{" "}
              <Link href="/optimizer" className="font-semibold text-[#0369A1] underline">
                Buyer Award Sign-Off
              </Link>
              .
            </div>
          ) : (
            <div className="space-y-2">
              {unverifiedLines.slice(0, 3).map((line) => (
                <div
                  key={line.lineId}
                  className="flex flex-wrap items-center justify-between gap-2 border border-[#EA580C] bg-[#FFF7ED] p-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <ShieldWarning
                        size={16}
                        weight="bold"
                        className="shrink-0 text-[#C2410C]"
                      />
                      <span className="font-mono-num text-xs font-bold text-slate-900">
                        {line.sku} · {line.vendorName}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-700">
                      {line.line.notes ??
                        "Missing verbatim anchor or unconfirmed Incoterm defaulted to EXW."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => confirmQuoteLine(line.quoteId, line.lineId, line.incoterm)}
                    className="btn-nowrap btn-tactile border border-[#0369A1] bg-[#0369A1] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#075985]"
                  >
                    Confirm {line.incoterm}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <AuditOutboxPanel />
    </div>
  );
}
