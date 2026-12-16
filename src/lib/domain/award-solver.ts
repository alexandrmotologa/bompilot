import { normalizeQuoteLine } from "./landed-cost";
import type {
  AllocationSlice,
  AllocationStrategy,
  BomItem,
  ExwVsDdpComparison,
  NormalizedQuoteLine,
  RulesConfig,
  SkuAllocation,
  SolverSummary,
  SupplierQuote,
} from "./types";

function toSlice(
  norm: NormalizedQuoteLine,
  sharePct: number,
  allocatedQty: number
): AllocationSlice {
  return {
    vendorName: norm.vendorName,
    quoteId: norm.quoteId,
    lineId: norm.lineId,
    sharePct,
    allocatedQty,
    orderedQty: norm.effectiveOrderQty,
    surplusUnits: norm.surplusUnits,
    incoterm: norm.incoterm,
    landedUnitCostEur: norm.landedUnitCostEur,
    effectiveUnitCostEur: norm.effectiveUnitCostEur,
    totalSpendEur: norm.totalLineSpendEur,
    daysLate: norm.daysLate,
    slaStatus: norm.slaStatus,
    hasUnverifiedAnchors: norm.hasUnverifiedAnchors,
    buyerConfirmed: norm.buyerConfirmed,
  };
}

function solveSkuAllocation(
  bomItem: BomItem,
  quotes: SupplierQuote[],
  rules: RulesConfig,
  strategy: AllocationStrategy,
  premiumCapPct: number,
  options: { orderDate: string; needByDate: string; includeSurplusCredit: boolean }
): { allocation: SkuAllocation; normalizedLines: NormalizedQuoteLine[] } {
  const candidatesRaw: NormalizedQuoteLine[] = [];
  for (const quote of quotes) {
    for (const line of quote.lines) {
      if (line.sku.toUpperCase() === bomItem.sku.toUpperCase()) {
        candidatesRaw.push(
          normalizeQuoteLine(bomItem, quote, line, rules, {
            ...options,
            targetQty: bomItem.requiredQty,
          })
        );
      }
    }
  }

  const valid = candidatesRaw.filter((c) => c.uomOk);
  if (valid.length === 0) {
    return {
      allocation: {
        sku: bomItem.sku,
        name: bomItem.name,
        tier: bomItem.tier,
        requiredQty: bomItem.requiredQty,
        baseUnit: bomItem.baseUnit,
        bestFacePriceEur: 0,
        slices: [],
        totalSkuSpendEur: 0,
        blendedLandedUnitEur: 0,
        worstDaysLate: 0,
        diagnostic: candidatesRaw.length > 0 ? "UOM_ERROR" : "NO_FEASIBLE_QUOTE",
      },
      normalizedLines: candidatesRaw,
    };
  }

  const bestFacePriceEur = Math.min(...valid.map((c) => c.quotedFacePerBaseUnitEur));

  const byLowestCost = [...valid].sort(
    (a, b) => a.effectiveUnitCostEur - b.effectiveUnitCostEur
  );
  const byFastest = [...valid].sort((a, b) => {
    if (a.daysLate !== b.daysLate) return a.daysLate - b.daysLate;
    return a.effectiveUnitCostEur - b.effectiveUnitCostEur;
  });

  if (strategy === "LOWEST_COST") {
    const winner = byLowestCost[0];
    const slice = toSlice(winner, 100, bomItem.requiredQty);
    return {
      allocation: {
        sku: bomItem.sku,
        name: bomItem.name,
        tier: bomItem.tier,
        requiredQty: bomItem.requiredQty,
        baseUnit: bomItem.baseUnit,
        bestFacePriceEur,
        slices: [slice],
        totalSkuSpendEur: slice.totalSpendEur,
        blendedLandedUnitEur: slice.totalSpendEur / bomItem.requiredQty,
        worstDaysLate: slice.daysLate,
        diagnostic: bomItem.tier === "A" ? "SINGLE_SOURCE_EXCEPTION" : "NONE",
      },
      normalizedLines: candidatesRaw,
    };
  }

  if (strategy === "FASTEST_ON_TIME") {
    const winner = byFastest[0];
    const slice = toSlice(winner, 100, bomItem.requiredQty);
    return {
      allocation: {
        sku: bomItem.sku,
        name: bomItem.name,
        tier: bomItem.tier,
        requiredQty: bomItem.requiredQty,
        baseUnit: bomItem.baseUnit,
        bestFacePriceEur,
        slices: [slice],
        totalSkuSpendEur: slice.totalSpendEur,
        blendedLandedUnitEur: slice.totalSpendEur / bomItem.requiredQty,
        worstDaysLate: slice.daysLate,
        diagnostic: bomItem.tier === "A" ? "SINGLE_SOURCE_EXCEPTION" : "NONE",
      },
      normalizedLines: candidatesRaw,
    };
  }

  // RESILIENT_SPLIT: 70/30 dual-source split for critical A-tier SKUs
  const primaryFull = byLowestCost[0];
  if (bomItem.tier !== "A") {
    const slice = toSlice(primaryFull, 100, bomItem.requiredQty);
    return {
      allocation: {
        sku: bomItem.sku,
        name: bomItem.name,
        tier: bomItem.tier,
        requiredQty: bomItem.requiredQty,
        baseUnit: bomItem.baseUnit,
        bestFacePriceEur,
        slices: [slice],
        totalSkuSpendEur: slice.totalSpendEur,
        blendedLandedUnitEur: slice.totalSpendEur / bomItem.requiredQty,
        worstDaysLate: slice.daysLate,
        diagnostic: "NONE",
      },
      normalizedLines: candidatesRaw,
    };
  }

  // Prefer ON_TIME secondary candidates before LATE_RISK ones, then lowest effective unit cost
  const secondaryCandidates = [...byLowestCost]
    .filter((c) => c.quoteId !== primaryFull.quoteId)
    .sort((a, b) => {
      const aLate = a.daysLate > 0 ? 1 : 0;
      const bLate = b.daysLate > 0 ? 1 : 0;
      if (aLate !== bLate) return aLate - bLate;
      return a.effectiveUnitCostEur - b.effectiveUnitCostEur;
    });
  if (secondaryCandidates.length === 0) {
    const slice = toSlice(primaryFull, 100, bomItem.requiredQty);
    return {
      allocation: {
        sku: bomItem.sku,
        name: bomItem.name,
        tier: bomItem.tier,
        requiredQty: bomItem.requiredQty,
        baseUnit: bomItem.baseUnit,
        bestFacePriceEur,
        slices: [slice],
        totalSkuSpendEur: slice.totalSpendEur,
        blendedLandedUnitEur: slice.totalSpendEur / bomItem.requiredQty,
        worstDaysLate: slice.daysLate,
        diagnostic: "SINGLE_SOURCE_EXCEPTION",
      },
      normalizedLines: candidatesRaw,
    };
  }

  const primaryQty = Math.max(1, Math.round(bomItem.requiredQty * 0.7));
  const secondaryQty = Math.max(1, bomItem.requiredQty - primaryQty);

  const primaryQuote = quotes.find((q) => q.id === primaryFull.quoteId)!;
  const primarySplitNorm = normalizeQuoteLine(
    bomItem,
    primaryQuote,
    primaryFull.line,
    rules,
    { ...options, targetQty: primaryQty }
  );

  let selectedSecondaryNorm: NormalizedQuoteLine | null = null;
  for (const cand of secondaryCandidates) {
    const secQuote = quotes.find((q) => q.id === cand.quoteId)!;
    const secSplitNorm = normalizeQuoteLine(bomItem, secQuote, cand.line, rules, {
      ...options,
      targetQty: secondaryQty,
    });
    const splitSpend = primarySplitNorm.totalLineSpendEur + secSplitNorm.totalLineSpendEur;
    const spendCap = primaryFull.totalLineSpendEur * (1 + Math.max(0, premiumCapPct) / 100);
    if (splitSpend <= spendCap) {
      selectedSecondaryNorm = secSplitNorm;
      break;
    }
  }

  if (!selectedSecondaryNorm) {
    const slice = toSlice(primaryFull, 100, bomItem.requiredQty);
    return {
      allocation: {
        sku: bomItem.sku,
        name: bomItem.name,
        tier: bomItem.tier,
        requiredQty: bomItem.requiredQty,
        baseUnit: bomItem.baseUnit,
        bestFacePriceEur,
        slices: [slice],
        totalSkuSpendEur: slice.totalSpendEur,
        blendedLandedUnitEur: slice.totalSpendEur / bomItem.requiredQty,
        worstDaysLate: slice.daysLate,
        diagnostic: "PREMIUM_CAP_EXCEEDED",
      },
      normalizedLines: candidatesRaw,
    };
  }

  const s1 = toSlice(primarySplitNorm, 70, primaryQty);
  const s2 = toSlice(selectedSecondaryNorm, 30, secondaryQty);
  const totalSkuSpendEur = s1.totalSpendEur + s2.totalSpendEur;

  return {
    allocation: {
      sku: bomItem.sku,
      name: bomItem.name,
      tier: bomItem.tier,
      requiredQty: bomItem.requiredQty,
      baseUnit: bomItem.baseUnit,
      bestFacePriceEur,
      slices: [s1, s2],
      totalSkuSpendEur,
      blendedLandedUnitEur: totalSkuSpendEur / bomItem.requiredQty,
      worstDaysLate: Math.max(s1.daysLate, s2.daysLate),
      diagnostic: "NONE",
    },
    normalizedLines: candidatesRaw,
  };
}

export function buildExwVsDdpComparisons(
  bomItems: BomItem[],
  normalizedBySku: Map<string, NormalizedQuoteLine[]>
): ExwVsDdpComparison[] {
  const scored: Array<{ score: number; item: ExwVsDdpComparison }> = [];

  for (const item of bomItems) {
    const lines = (normalizedBySku.get(item.sku) ?? []).filter((l) => l.uomOk);
    const exwLines = lines.filter((l) => l.incoterm === "EXW");
    const ddpLines = lines.filter((l) => l.incoterm === "DDP");
    if (exwLines.length === 0 || ddpLines.length === 0) continue;

    const cheapestExwFace = [...exwLines].sort(
      (a, b) => a.quotedFacePerBaseUnitEur - b.quotedFacePerBaseUnitEur
    )[0];
    const cheapestDdp = [...ddpLines].sort(
      (a, b) => a.effectiveUnitCostEur - b.effectiveUnitCostEur
    )[0];

    const exwLogisticsDutyEur =
      cheapestExwFace.freightPerUnitEur +
      cheapestExwFace.insurancePerUnitEur +
      cheapestExwFace.clearancePerUnitEur +
      cheapestExwFace.dutyPerUnitEur;
    const exwMoqCarryEur = cheapestExwFace.moqCarryPerRequiredUnitEur;
    const exwLogisticsDutyPct =
      cheapestExwFace.quotedFacePerBaseUnitEur > 0
        ? (exwLogisticsDutyEur / cheapestExwFace.quotedFacePerBaseUnitEur) * 100
        : 0;

    const deltaEurPerUnit =
      cheapestExwFace.effectiveUnitCostEur - cheapestDdp.effectiveUnitCostEur;
    const deltaPct =
      cheapestDdp.effectiveUnitCostEur > 0
        ? (deltaEurPerUnit / cheapestDdp.effectiveUnitCostEur) * 100
        : 0;
    const exwActuallyMoreExpensive =
      cheapestExwFace.quotedFacePerBaseUnitEur <= cheapestDdp.quotedFacePerBaseUnitEur &&
      deltaEurPerUnit > 0;

    // Prioritize pure Incoterms swings (where EXW flips from cheaper face to costlier landed without MOQ distortion)
    const pureIncotermFlip =
      exwActuallyMoreExpensive && exwMoqCarryEur === 0 ? 2000 : 0;
    const score =
      pureIncotermFlip +
      (exwActuallyMoreExpensive ? 1000 : 0) +
      Math.abs(deltaEurPerUnit * item.requiredQty);

    scored.push({
      score,
      item: {
        sku: item.sku,
        name: item.name,
        exwVendor: cheapestExwFace.vendorName,
        exwFaceUnitEur: cheapestExwFace.quotedFacePerBaseUnitEur,
        exwLandedUnitEur: cheapestExwFace.effectiveUnitCostEur,
        exwLogisticsDutyEur,
        exwMoqCarryEur,
        exwLogisticsDutyPct,
        exwAdderPct: cheapestExwFace.hiddenAdderPct,
        ddpVendor: cheapestDdp.vendorName,
        ddpLandedUnitEur: cheapestDdp.effectiveUnitCostEur,
        deltaEurPerUnit,
        deltaPct,
        exwActuallyMoreExpensive,
      },
    });
  }

  return scored.sort((a, b) => b.score - a.score).map((entry) => entry.item);
}

export function findHeadlineExwVsDdpComparison(
  bomItems: BomItem[],
  normalizedBySku: Map<string, NormalizedQuoteLine[]>
): ExwVsDdpComparison | null {
  return buildExwVsDdpComparisons(bomItems, normalizedBySku)[0] ?? null;
}

export function solveWorkspaceProcurement(params: {
  bomItems: BomItem[];
  quotes: SupplierQuote[];
  rules: RulesConfig;
  strategy: AllocationStrategy;
  premiumCapPct: number;
  orderDate: string;
  needByDate: string;
  includeSurplusCredit: boolean;
}): {
  summary: SolverSummary;
  normalizedLines: NormalizedQuoteLine[];
} {
  const options = {
    orderDate: params.orderDate,
    needByDate: params.needByDate,
    includeSurplusCredit: params.includeSurplusCredit,
  };

  const runStrategy = (strat: AllocationStrategy) => {
    const allocations: SkuAllocation[] = [];
    const normalizedMap = new Map<string, NormalizedQuoteLine[]>();
    const allNorm: NormalizedQuoteLine[] = [];

    for (const item of params.bomItems) {
      const res = solveSkuAllocation(
        item,
        params.quotes,
        params.rules,
        strat,
        params.premiumCapPct,
        options
      );
      allocations.push(res.allocation);
      normalizedMap.set(item.sku, res.normalizedLines);
      allNorm.push(...res.normalizedLines);
    }

    const totalSpend = allocations.reduce((acc, a) => acc + a.totalSkuSpendEur, 0);
    return { allocations, totalSpend, normalizedMap, allNorm };
  };

  const activeRun = runStrategy(params.strategy);
  const lowestRun =
    params.strategy === "LOWEST_COST" ? activeRun : runStrategy("LOWEST_COST");
  const fastestRun =
    params.strategy === "FASTEST_ON_TIME" ? activeRun : runStrategy("FASTEST_ON_TIME");
  const splitRun =
    params.strategy === "RESILIENT_SPLIT" ? activeRun : runStrategy("RESILIENT_SPLIT");

  const faceValueTotalEur = activeRun.allocations.reduce(
    (acc, a) => acc + a.bestFacePriceEur * a.requiredQty,
    0
  );
  const hiddenLogisticsDutyEur = Math.max(
    0,
    activeRun.totalSpend - faceValueTotalEur
  );

  const lateRiskSkuCount = activeRun.allocations.filter(
    (a) => a.worstDaysLate > 0
  ).length;

  const criticalAllocs = activeRun.allocations.filter((a) => a.tier === "A");
  const singleSourceCriticalCount = criticalAllocs.filter(
    (a) => a.slices.length <= 1
  ).length;
  const totalCriticalCount = criticalAllocs.length;
  const singleSourceRiskPct =
    totalCriticalCount > 0
      ? (singleSourceCriticalCount / totalCriticalCount) * 100
      : 0;

  const unverifiedLineCount = activeRun.allNorm.filter(
    (l) => l.hasUnverifiedAnchors && !l.buyerConfirmed
  ).length;

  const exwVsDdpComparisons = buildExwVsDdpComparisons(
    params.bomItems,
    activeRun.normalizedMap
  );

  return {
    summary: {
      strategy: params.strategy,
      premiumCapPct: params.premiumCapPct,
      totalLandedSpendEur: activeRun.totalSpend,
      lowestCostSpendEur: lowestRun.totalSpend,
      fastestSpendEur: fastestRun.totalSpend,
      resilientSplitSpendEur: splitRun.totalSpend,
      faceValueTotalEur,
      hiddenLogisticsDutyEur,
      lateRiskSkuCount,
      singleSourceCriticalCount,
      totalCriticalCount,
      singleSourceRiskPct,
      unverifiedLineCount,
      allocations: activeRun.allocations,
      exwVsDdpHeadline: exwVsDdpComparisons[0] ?? null,
      exwVsDdpComparisons,
    },
    normalizedLines: activeRun.allNorm,
  };
}
