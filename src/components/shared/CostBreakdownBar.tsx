"use client";

import type { NormalizedQuoteLine } from "@/lib/domain/types";

export function CostBreakdownBar({ line }: { line: NormalizedQuoteLine }) {
  const total = Math.max(0.0001, line.effectiveUnitCostEur);
  const basePct = (line.baseExPriceEur / total) * 100;
  const freightPct =
    ((line.freightPerUnitEur + line.insurancePerUnitEur + line.clearancePerUnitEur) /
      total) *
    100;
  const dutyPct = (line.dutyPerUnitEur / total) * 100;
  const moqPct = (line.moqCarryPerRequiredUnitEur / total) * 100;

  return (
    <div className="space-y-1.5">
      <div className="flex h-2.5 w-full overflow-hidden border border-[#CBD5E1] bg-slate-100">
        <div
          style={{ width: `${basePct}%` }}
          className="bg-slate-800"
          title={`Base Ex-Price: EUR ${line.baseExPriceEur.toFixed(2)}`}
        />
        {freightPct > 0 && (
          <div
            style={{ width: `${freightPct}%` }}
            className="bg-[#0284C7]"
            title={`Freight, Insurance & Clearance: EUR ${(
              line.freightPerUnitEur +
              line.insurancePerUnitEur +
              line.clearancePerUnitEur
            ).toFixed(2)}`}
          />
        )}
        {dutyPct > 0 && (
          <div
            style={{ width: `${dutyPct}%` }}
            className="bg-[#EA580C]"
            title={`HS Customs Duty: EUR ${line.dutyPerUnitEur.toFixed(2)}`}
          />
        )}
        {moqPct > 0 && (
          <div
            style={{ width: `${moqPct}%` }}
            className="bg-amber-600"
            title={`MOQ Carry Penalty: EUR ${line.moqCarryPerRequiredUnitEur.toFixed(2)}`}
          />
        )}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono-num text-[11px] text-slate-600">
        <span>Base EUR {line.baseExPriceEur.toFixed(2)}</span>
        <span>
          Logistics EUR{" "}
          {(
            line.freightPerUnitEur +
            line.insurancePerUnitEur +
            line.clearancePerUnitEur
          ).toFixed(2)}
        </span>
        <span>Duty EUR {line.dutyPerUnitEur.toFixed(2)}</span>
        {line.moqCarryPerRequiredUnitEur > 0 && (
          <span className="font-semibold text-[#C2410C]">
            MOQ Carry +EUR {line.moqCarryPerRequiredUnitEur.toFixed(2)}
          </span>
        )}
      </div>
    </div>
  );
}
