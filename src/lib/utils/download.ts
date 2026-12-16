import type {
  BomItem,
  NormalizedQuoteLine,
  SolverSummary,
  WorkspaceState,
} from "@/lib/domain/types";

function escapeClientCsv(raw: string | number | boolean | null | undefined): string {
  const str = raw === null || raw === undefined ? "" : String(raw);
  const formulaSafe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = "text/plain;charset=utf-8"
): void {
  if (typeof window === "undefined") return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function buildVendorSplitPoCsv(
  workspace: WorkspaceState,
  summary: SolverSummary
): string {
  const headers = [
    "Project",
    "Strategy",
    "Vendor",
    "SKU",
    "Description",
    "Tier",
    "SharePct",
    "RequiredQty",
    "OrderedQty",
    "SurplusUnits",
    "BaseUnit",
    "Incoterm",
    "LandedUnitCostEUR",
    "EffectiveUnitCostEUR",
    "TotalSpendEUR",
    "DaysLate",
    "SLAStatus",
  ];

  const rows: string[][] = [];
  for (const alloc of summary.allocations) {
    for (const slice of alloc.slices) {
      rows.push([
        workspace.projectName,
        summary.strategy,
        slice.vendorName,
        alloc.sku,
        alloc.name,
        alloc.tier,
        String(slice.sharePct),
        String(slice.allocatedQty),
        String(slice.orderedQty),
        String(slice.surplusUnits),
        alloc.baseUnit,
        slice.incoterm,
        slice.landedUnitCostEur.toFixed(4),
        slice.effectiveUnitCostEur.toFixed(4),
        slice.totalSpendEur.toFixed(2),
        String(slice.daysLate),
        slice.slaStatus,
      ]);
    }
  }

  return [headers, ...rows]
    .map((row) => row.map((cell) => escapeClientCsv(cell)).join(","))
    .join("\r\n");
}

export function buildComparisonMatrixCsv(
  bomItems: BomItem[],
  normalizedLines: NormalizedQuoteLine[]
): string {
  const bomMap = new Map(bomItems.map((b) => [b.sku, b]));
  const headers = [
    "SKU",
    "PartName",
    "Tier",
    "RequiredQty",
    "BaseUnit",
    "Vendor",
    "Country",
    "QuoteRef",
    "Incoterm",
    "QuotedPrice",
    "Currency",
    "QuoteUnit",
    "PackSize",
    "FacePriceEUR",
    "BaseExEUR",
    "FreightEUR",
    "InsuranceEUR",
    "ClearanceEUR",
    "DutyEUR",
    "LandedUnitCostEUR",
    "MOQ",
    "SurplusUnits",
    "MOQCarryEUR",
    "EffectiveUnitCostEUR",
    "HiddenAdderPct",
    "ArrivalDate",
    "DaysLate",
    "SLAStatus",
    "VerifiedAnchors",
  ];

  const rows = normalizedLines.map((line) => {
    const bom = bomMap.get(line.sku);
    return [
      line.sku,
      bom?.name ?? "",
      bom?.tier ?? "",
      String(bom?.requiredQty ?? 0),
      bom?.baseUnit ?? "pcs",
      line.vendorName,
      line.vendorCountry,
      line.quoteRef,
      line.incoterm,
      line.line.quotedPrice.toFixed(2),
      line.line.currency,
      line.line.quoteUnit,
      String(line.line.packSize),
      line.quotedFacePerBaseUnitEur.toFixed(4),
      line.baseExPriceEur.toFixed(4),
      line.freightPerUnitEur.toFixed(4),
      line.insurancePerUnitEur.toFixed(4),
      line.clearancePerUnitEur.toFixed(4),
      line.dutyPerUnitEur.toFixed(4),
      line.landedUnitCostEur.toFixed(4),
      String(line.moqBaseUnits),
      String(line.surplusUnits),
      line.moqCarryPerRequiredUnitEur.toFixed(4),
      line.effectiveUnitCostEur.toFixed(4),
      line.hiddenAdderPct.toFixed(2),
      line.arrivalDate,
      String(line.daysLate),
      line.slaStatus,
      line.hasUnverifiedAnchors && !line.buyerConfirmed ? "UNVERIFIED" : "VERIFIED",
    ];
  });

  return [headers, ...rows]
    .map((row) => row.map((cell) => escapeClientCsv(cell)).join(","))
    .join("\r\n");
}

export function buildAwardBriefMarkdown(
  workspace: WorkspaceState,
  summary: SolverSummary
): string {
  const lines: string[] = [
    `# Procurement Award Brief: ${workspace.projectName}`,
    "",
    `- **Order Date:** ${workspace.orderDate}`,
    `- **Target Need-By Date:** ${workspace.needByDate}`,
    `- **Allocation Strategy:** ${summary.strategy}`,
    `- **Secondary Premium Tolerance:** +${summary.premiumCapPct}%`,
    `- **Total Landed Award Spend:** EUR ${summary.totalLandedSpendEur.toFixed(2)}`,
    `- **Hidden Freight, Duty & MOQ Adders Exposed:** EUR ${summary.hiddenLogisticsDutyEur.toFixed(2)}`,
    `- **Single-Source Critical Risk:** ${summary.singleSourceRiskPct.toFixed(0)}% (${summary.singleSourceCriticalCount}/${summary.totalCriticalCount} Tier-A SKUs)`,
    `- **Buyer Sign-Off:** ${
      workspace.awardSignoff
        ? `${workspace.awardSignoff.signedBy} at ${workspace.awardSignoff.signedAt}`
        : "Pending Buyer Confirmation"
    }`,
    "",
    "## SKU Award Allocation Table",
    "",
    "| SKU | Part | Tier | Qty | Vendor Split | Incoterm | Landed EUR | Total EUR | SLA |",
    "|---|---|---|---:|---|---|---:|---:|---|",
  ];

  for (const alloc of summary.allocations) {
    const splitSummary = alloc.slices
      .map((s) => `${s.vendorName} (${s.sharePct}%)`)
      .join(" + ");
    const incoterms = alloc.slices.map((s) => s.incoterm).join(" / ");
    const sla = alloc.worstDaysLate > 0 ? `LATE +${alloc.worstDaysLate}d` : "ON_TIME";
    lines.push(
      `| ${alloc.sku} | ${alloc.name} | ${alloc.tier} | ${alloc.requiredQty} ${alloc.baseUnit} | ${splitSummary || "None"} | ${incoterms || "N/A"} | ${alloc.blendedLandedUnitEur.toFixed(2)} | ${alloc.totalSkuSpendEur.toFixed(2)} | ${sla} |`
    );
  }

  return lines.join("\n");
}
