"use client";

import { useState } from "react";
import { DownloadSimple, FloppyDisk } from "@phosphor-icons/react";
import type { CurrencyCode, IncotermCode, RulesConfig } from "@/lib/domain/types";
import { useWorkspace } from "@/lib/storage/store";
import { buildComparisonMatrixCsv, downloadTextFile } from "@/lib/utils/download";

const INCOTERM_CODES: IncotermCode[] = ["EXW", "FOB", "CIF", "DDP"];
const CURRENCY_CODES: CurrencyCode[] = ["USD", "GBP", "CNY", "TRY", "PLN"];

export default function RulesPage() {
  const { workspace, normalizedLines, updateRulesAndDates, pushToast } =
    useWorkspace();

  return (
    <RulesForm
      key={workspace.updatedAt}
      initialRules={workspace.rules}
      initialOrderDate={workspace.orderDate}
      initialNeedByDate={workspace.needByDate}
      bomItems={workspace.bomItems}
      normalizedLines={normalizedLines}
      updateRulesAndDates={updateRulesAndDates}
      pushToast={pushToast}
    />
  );
}

function RulesForm({
  initialRules,
  initialOrderDate,
  initialNeedByDate,
  bomItems,
  normalizedLines,
  updateRulesAndDates,
  pushToast,
}: {
  initialRules: RulesConfig;
  initialOrderDate: string;
  initialNeedByDate: string;
  bomItems: ReturnType<typeof useWorkspace>["workspace"]["bomItems"];
  normalizedLines: ReturnType<typeof useWorkspace>["normalizedLines"];
  updateRulesAndDates: ReturnType<typeof useWorkspace>["updateRulesAndDates"];
  pushToast: ReturnType<typeof useWorkspace>["pushToast"];
}) {
  const [draftRules, setDraftRules] = useState<RulesConfig>(() =>
    structuredClone(initialRules)
  );
  const [orderDate, setOrderDate] = useState(initialOrderDate);
  const [needByDate, setNeedByDate] = useState(initialNeedByDate);

  function handleSaveRules(e: React.FormEvent) {
    e.preventDefault();
    if (!orderDate || !needByDate || needByDate < orderDate) {
      pushToast({
        tone: "error",
        title: "Invalid SLA date window",
        detail: "Target Need-By Date must be on or after the PO Issue Date.",
      });
      return;
    }
    for (const curr of CURRENCY_CODES) {
      if (!Number.isFinite(draftRules.fxToEur[curr]) || draftRules.fxToEur[curr] <= 0) {
        pushToast({
          tone: "error",
          title: "Invalid FX multiplier",
          detail: `${curr} to EUR rate must be greater than 0.`,
        });
        return;
      }
    }
    updateRulesAndDates(draftRules, orderDate, needByDate);
  }

  function handleExportMatrixCsv() {
    const csv = buildComparisonMatrixCsv(bomItems, normalizedLines);
    downloadTextFile("bompilot-comparison-matrix.csv", csv, "text/csv;charset=utf-8");
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#CBD5E1] bg-white p-4">
        <div>
          <h1 className="font-heading text-xl font-bold text-slate-900">
            Incoterms Adders, FX Rates & HS Duties
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Configure deterministic freight, customs clearance, FX rates, and SLA dates.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportMatrixCsv}
          className="btn-nowrap btn-tactile inline-flex items-center gap-1.5 border border-[#0369A1] bg-[#0369A1] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#075985]"
        >
          <DownloadSimple size={15} weight="bold" />
          <span>Export Full Matrix CSV</span>
        </button>
      </div>

      <form onSubmit={handleSaveRules} className="space-y-5">
        {/* SLA Schedule + FX Multipliers */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="border border-[#CBD5E1] bg-white p-4 lg:col-span-5">
            <h2 className="mb-3 border-b border-[#CBD5E1] pb-2 font-heading text-base font-bold text-slate-900">
              Production SLA Dates
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="sla-order-date" className="block text-xs font-semibold text-slate-800">
                  PO Issue Date
                </label>
                <input
                  id="sla-order-date"
                  type="date"
                  value={orderDate}
                  onChange={(e) => setOrderDate(e.target.value)}
                  className="w-full border border-[#64748B] bg-white px-3 py-1.5 font-mono-num text-sm text-slate-900"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="sla-need-date" className="block text-xs font-semibold text-slate-800">
                  Target Need-By Date
                </label>
                <input
                  id="sla-need-date"
                  type="date"
                  value={needByDate}
                  onChange={(e) => setNeedByDate(e.target.value)}
                  className="w-full border border-[#64748B] bg-white px-3 py-1.5 font-mono-num text-sm text-slate-900"
                />
              </div>
            </div>
          </div>

          <div className="border border-[#CBD5E1] bg-white p-4 lg:col-span-7">
            <h2 className="mb-3 border-b border-[#CBD5E1] pb-2 font-heading text-base font-bold text-slate-900">
              FX Multipliers (Currency -&gt; EUR)
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {CURRENCY_CODES.map((curr) => (
                <div key={curr} className="space-y-1">
                  <label
                    htmlFor={`fx-${curr}`}
                    className="block font-mono-num text-xs font-semibold text-slate-800"
                  >
                    1 {curr} = EUR
                  </label>
                  <input
                    id={`fx-${curr}`}
                    type="number"
                    step="0.0001"
                    min="0.0001"
                    value={draftRules.fxToEur[curr]}
                    onChange={(e) =>
                      setDraftRules((prev) => ({
                        ...prev,
                        fxToEur: {
                          ...prev.fxToEur,
                          [curr]: Number.parseFloat(e.target.value) || 0,
                        },
                      }))
                    }
                    className="w-full border border-[#64748B] bg-white px-2.5 py-1.5 font-mono-num text-sm text-slate-900"
                  />
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Incoterms Table */}
        <section className="overflow-x-auto border border-[#CBD5E1] bg-white p-4">
          <h2 className="mb-3 border-b border-[#CBD5E1] pb-2 font-heading text-base font-bold text-slate-900">
            Incoterms Freight, Insurance & Clearance Rules
          </h2>
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#CBD5E1] bg-[#F8FAFC] text-slate-700">
                <th className="px-3 py-2 font-semibold">Incoterm</th>
                <th className="px-3 py-2 font-semibold">Freight (EUR/kg)</th>
                <th className="px-3 py-2 font-semibold">Insurance (%)</th>
                <th className="px-3 py-2 font-semibold">Clearance Fee (EUR)</th>
                <th className="px-3 py-2 font-semibold">Transit (Days)</th>
                <th className="px-3 py-2 font-semibold">Buyer Pays Duty</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#CBD5E1]">
              {INCOTERM_CODES.map((code) => {
                const row = draftRules.incoterms[code];
                return (
                  <tr key={code}>
                    <td className="px-3 py-2.5 font-mono-num font-bold text-slate-900">
                      {code}
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        aria-label={`${code} freight per kg EUR`}
                        type="number"
                        step="0.05"
                        min="0"
                        value={row.freightPerKgEur}
                        onChange={(e) =>
                          setDraftRules((prev) => ({
                            ...prev,
                            incoterms: {
                              ...prev.incoterms,
                              [code]: {
                                ...prev.incoterms[code],
                                freightPerKgEur: Number.parseFloat(e.target.value) || 0,
                              },
                            },
                          }))
                        }
                        className="w-24 border border-[#64748B] bg-white px-2 py-1 font-mono-num text-xs"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        aria-label={`${code} insurance percentage`}
                        type="number"
                        step="0.05"
                        min="0"
                        value={row.insurancePct}
                        onChange={(e) =>
                          setDraftRules((prev) => ({
                            ...prev,
                            incoterms: {
                              ...prev.incoterms,
                              [code]: {
                                ...prev.incoterms[code],
                                insurancePct: Number.parseFloat(e.target.value) || 0,
                              },
                            },
                          }))
                        }
                        className="w-20 border border-[#64748B] bg-white px-2 py-1 font-mono-num text-xs"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        aria-label={`${code} clearance fee EUR`}
                        type="number"
                        step="5"
                        min="0"
                        value={row.clearanceFeeEur}
                        onChange={(e) =>
                          setDraftRules((prev) => ({
                            ...prev,
                            incoterms: {
                              ...prev.incoterms,
                              [code]: {
                                ...prev.incoterms[code],
                                clearanceFeeEur: Number.parseFloat(e.target.value) || 0,
                              },
                            },
                          }))
                        }
                        className="w-24 border border-[#64748B] bg-white px-2 py-1 font-mono-num text-xs"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        aria-label={`${code} transit calendar days`}
                        type="number"
                        step="1"
                        min="0"
                        value={row.transitDays}
                        onChange={(e) =>
                          setDraftRules((prev) => ({
                            ...prev,
                            incoterms: {
                              ...prev.incoterms,
                              [code]: {
                                ...prev.incoterms[code],
                                transitDays: Number.parseInt(e.target.value, 10) || 0,
                              },
                            },
                          }))
                        }
                        className="w-20 border border-[#64748B] bg-white px-2 py-1 font-mono-num text-xs"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        aria-label={`${code} buyer pays customs duty`}
                        type="checkbox"
                        checked={row.buyerPaysDuty}
                        onChange={(e) =>
                          setDraftRules((prev) => ({
                            ...prev,
                            incoterms: {
                              ...prev.incoterms,
                              [code]: {
                                ...prev.incoterms[code],
                                buyerPaysDuty: e.target.checked,
                              },
                            },
                          }))
                        }
                        className="h-4 w-4 accent-[#0284C7]"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        {/* HS Duty Rates */}
        <section className="border border-[#CBD5E1] bg-white p-4">
          <div className="mb-3 flex flex-col items-start gap-2 border-b border-[#CBD5E1] pb-2 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="font-heading text-base font-bold text-slate-900">
              HS Tariff Duty Rates (%)
            </h2>
            <button
              type="submit"
              className="btn-nowrap btn-tactile inline-flex items-center gap-1.5 border border-[#0369A1] bg-[#0369A1] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#075985]"
            >
              <FloppyDisk size={14} weight="bold" />
              <span>Save & Recalculate All</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
            {Object.entries(draftRules.hsDutyRatesPct).map(([hs, rate]) => (
              <div key={hs} className="space-y-1">
                <label
                  htmlFor={`hs-${hs}`}
                  className="block font-mono-num text-xs font-semibold text-slate-800"
                >
                  HS {hs}
                </label>
                <input
                  id={`hs-${hs}`}
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={rate}
                  onChange={(e) =>
                    setDraftRules((prev) => ({
                      ...prev,
                      hsDutyRatesPct: {
                        ...prev.hsDutyRatesPct,
                        [hs]: Number.parseFloat(e.target.value) || 0,
                      },
                    }))
                  }
                  className="w-full border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-mono-num text-sm text-slate-900"
                />
              </div>
            ))}
          </div>
        </section>
      </form>
    </div>
  );
}
