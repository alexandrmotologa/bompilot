import { lineHasUnverifiedAnchors } from "./quote-verifier";
import type {
  BomItem,
  NormalizedQuoteLine,
  RulesConfig,
  SupplierQuote,
  SupplierQuoteLine,
} from "./types";
import { convertQuotePackToBaseUnits } from "./uom";

function parseUtcDate(dateStr: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    return new Date(Date.UTC(2026, 0, 1));
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10) - 1;
  const day = Number.parseInt(match[3], 10);
  return new Date(Date.UTC(year, month, day));
}

function formatUtcDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addBusinessDaysUtc(startDateStr: string, businessDays: number): Date {
  const current = parseUtcDate(startDateStr);
  let remaining = Math.max(0, Math.round(businessDays));
  while (remaining > 0) {
    current.setUTCDate(current.getUTCDate() + 1);
    const dayOfWeek = current.getUTCDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      remaining -= 1;
    }
  }
  return current;
}

export function computeArrivalAndSla(
  orderDate: string,
  needByDate: string,
  leadTimeBusinessDays: number,
  transitDays: number
): { arrivalDate: string; daysLate: number; slaStatus: "ON_TIME" | "LATE_RISK" } {
  const readyDate = addBusinessDaysUtc(orderDate, leadTimeBusinessDays);
  readyDate.setUTCDate(readyDate.getUTCDate() + Math.max(0, Math.round(transitDays)));
  const needBy = parseUtcDate(needByDate);
  const diffDays = Math.round((readyDate.getTime() - needBy.getTime()) / 86_400_000);
  const daysLate = Math.max(0, diffDays);
  return {
    arrivalDate: formatUtcDate(readyDate),
    daysLate,
    slaStatus: daysLate > 0 ? "LATE_RISK" : "ON_TIME",
  };
}

export interface NormalizeOptions {
  orderDate: string;
  needByDate: string;
  includeSurplusCredit: boolean;
  targetQty?: number;
}

export function normalizeQuoteLine(
  bomItem: BomItem,
  quote: SupplierQuote,
  line: SupplierQuoteLine,
  rules: RulesConfig,
  options: NormalizeOptions
): NormalizedQuoteLine {
  const targetQty = Math.max(1, options.targetQty ?? bomItem.requiredQty);
  const uom = convertQuotePackToBaseUnits(line.quoteUnit, line.packSize, bomItem);
  const fxRate = rules.fxToEur[line.currency];
  const incotermRule = rules.incoterms[line.incoterm];
  const sla = computeArrivalAndSla(
    options.orderDate,
    options.needByDate,
    line.leadTimeBusinessDays,
    incotermRule.transitDays
  );
  const hasUnverifiedAnchors = lineHasUnverifiedAnchors(line);

  if (
    !uom.ok ||
    !Number.isFinite(line.quotedPrice) ||
    line.quotedPrice <= 0 ||
    !Number.isFinite(fxRate) ||
    fxRate <= 0
  ) {
    const errorMsg =
      uom.error ??
      (line.quotedPrice <= 0
        ? `Invalid quoted price (${line.quotedPrice}) for ${bomItem.sku}.`
        : `Missing valid FX rate for ${line.currency}.`);
    return {
      quoteId: quote.id,
      lineId: line.id,
      vendorName: quote.vendorName,
      vendorCountry: quote.vendorCountry,
      quoteRef: quote.quoteRef,
      sku: bomItem.sku,
      uomOk: false,
      uomError: errorMsg,
      unitsPerQuotePack: 0,
      quotedFacePerBaseUnitEur: 0,
      baseExPriceEur: 0,
      freightPerUnitEur: 0,
      insurancePerUnitEur: 0,
      clearancePerUnitEur: 0,
      dutyPerUnitEur: 0,
      landedUnitCostEur: 0,
      moqBaseUnits: Math.max(0, line.moqBaseUnits),
      effectiveOrderQty: targetQty,
      surplusUnits: 0,
      moqCarryPerRequiredUnitEur: 0,
      effectiveUnitCostEur: 0,
      totalLineSpendEur: 0,
      hiddenAdderPct: 0,
      arrivalDate: sla.arrivalDate,
      daysLate: sla.daysLate,
      slaStatus: sla.slaStatus,
      incoterm: line.incoterm,
      incotermConfirmed: line.incotermConfirmed,
      hasUnverifiedAnchors,
      buyerConfirmed: line.buyerConfirmed,
      line,
    };
  }

  const moq = Math.max(0, Math.round(line.moqBaseUnits));
  const effectiveOrderQty = Math.max(targetQty, moq);
  const surplusUnits = Math.max(0, effectiveOrderQty - targetQty);

  const quotedFacePerBaseUnitEur =
    (line.quotedPrice * fxRate) / uom.unitsPerQuotePack;
  const baseExPriceEur = quotedFacePerBaseUnitEur;

  const freightPerUnitEur = Math.max(0, bomItem.unitWeightKg) * incotermRule.freightPerKgEur;
  const insurancePerUnitEur = baseExPriceEur * (incotermRule.insurancePct / 100);
  const clearancePerUnitEur = incotermRule.clearanceFeeEur / effectiveOrderQty;

  const dutyRatePct =
    bomItem.dutyRateOverridePct ??
    rules.hsDutyRatesPct[bomItem.hsCode] ??
    rules.hsDutyRatesPct.default ??
    4.5;

  const cifCustomsBase = baseExPriceEur + freightPerUnitEur + insurancePerUnitEur;
  const dutyPerUnitEur = incotermRule.buyerPaysDuty
    ? cifCustomsBase * (dutyRatePct / 100)
    : 0;

  const landedUnitCostEur =
    baseExPriceEur +
    freightPerUnitEur +
    insurancePerUnitEur +
    clearancePerUnitEur +
    dutyPerUnitEur;

  const totalLineSpendEur = effectiveOrderQty * landedUnitCostEur;
  const moqCarryPerRequiredUnitEur = options.includeSurplusCredit
    ? 0
    : Math.max(0, totalLineSpendEur / targetQty - landedUnitCostEur);

  const effectiveUnitCostEur = landedUnitCostEur + moqCarryPerRequiredUnitEur;
  const hiddenAdderPct =
    quotedFacePerBaseUnitEur > 0
      ? ((effectiveUnitCostEur - quotedFacePerBaseUnitEur) / quotedFacePerBaseUnitEur) *
        100
      : 0;

  return {
    quoteId: quote.id,
    lineId: line.id,
    vendorName: quote.vendorName,
    vendorCountry: quote.vendorCountry,
    quoteRef: quote.quoteRef,
    sku: bomItem.sku,
    uomOk: true,
    unitsPerQuotePack: uom.unitsPerQuotePack,
    quotedFacePerBaseUnitEur,
    baseExPriceEur,
    freightPerUnitEur,
    insurancePerUnitEur,
    clearancePerUnitEur,
    dutyPerUnitEur,
    landedUnitCostEur,
    moqBaseUnits: moq,
    effectiveOrderQty,
    surplusUnits,
    moqCarryPerRequiredUnitEur,
    effectiveUnitCostEur,
    totalLineSpendEur,
    hiddenAdderPct,
    arrivalDate: sla.arrivalDate,
    daysLate: sla.daysLate,
    slaStatus: sla.slaStatus,
    incoterm: line.incoterm,
    incotermConfirmed: line.incotermConfirmed,
    hasUnverifiedAnchors,
    buyerConfirmed: line.buyerConfirmed,
    line,
  };
}
