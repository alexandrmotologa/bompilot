import { describe, expect, it } from "vitest";
import { solveWorkspaceProcurement } from "@/lib/domain/award-solver";
import { computeArrivalAndSla, normalizeQuoteLine } from "@/lib/domain/landed-cost";
import { anchorQuoteLine, lineHasUnverifiedAnchors } from "@/lib/domain/quote-verifier";
import { createSeedWorkspaceState, DEFAULT_RULES } from "@/lib/domain/seed";
import type { BomItem, SupplierQuote } from "@/lib/domain/types";
import { convertQuotePackToBaseUnits } from "@/lib/domain/uom";

describe("UOM Conversion Engine", () => {
  it("converts case, pallet, and weight units accurately", () => {
    const screw: BomItem = {
      sku: "FST-M4SS-06",
      name: "M4 Screw",
      hsCode: "7318.15",
      requiredQty: 4800,
      baseUnit: "pcs",
      unitWeightKg: 0.0045,
      tier: "C",
    };

    expect(convertQuotePackToBaseUnits("case", 24, screw)).toEqual({
      ok: true,
      unitsPerQuotePack: 24,
    });
    expect(convertQuotePackToBaseUnits("pallet", 4800, screw)).toEqual({
      ok: true,
      unitsPerQuotePack: 4800,
    });

    const kgRes = convertQuotePackToBaseUnits("kg", 1, screw);
    expect(kgRes.ok).toBe(true);
    expect(kgRes.unitsPerQuotePack).toBeCloseTo(1 / 0.0045, 4);
  });

  it("rejects incompatible weight-to-piece conversion without unitWeightKg", () => {
    const brokenBom: BomItem = {
      sku: "BAD-01",
      name: "Unknown Weight Part",
      hsCode: "7318.15",
      requiredQty: 100,
      baseUnit: "pcs",
      unitWeightKg: 0,
      tier: "B",
    };

    const res = convertQuotePackToBaseUnits("kg", 25, brokenBom);
    expect(res.ok).toBe(false);
    expect(res.error).toContain("missing unitWeightKg");
  });

  it("rejects packSize <= 0", () => {
    const bom: BomItem = {
      sku: "OK-01",
      name: "Part",
      hsCode: "7318.15",
      requiredQty: 100,
      baseUnit: "pcs",
      unitWeightKg: 0.2,
      tier: "B",
    };

    expect(convertQuotePackToBaseUnits("case", 0, bom).ok).toBe(false);
  });
});

describe("Landed-Cost, Incoterms & MOQ Carry Math", () => {
  it("exposes hidden EXW adders making an EXW quote costlier than DDP", () => {
    const ws = createSeedWorkspaceState();
    const encBom = ws.bomItems.find((b) => b.sku === "ENC-AL6061-01")!;
    const cnQuote = ws.quotes.find((q) => q.id === "q-shenzhen-apex")!;
    const cnLine = cnQuote.lines.find((l) => l.sku === "ENC-AL6061-01")!;
    const plQuote = ws.quotes.find((q) => q.id === "q-silesia-pl")!;
    const plLine = plQuote.lines.find((l) => l.sku === "ENC-AL6061-01")!;

    const cnNorm = normalizeQuoteLine(encBom, cnQuote, cnLine, ws.rules, {
      orderDate: ws.orderDate,
      needByDate: ws.needByDate,
      includeSurplusCredit: false,
    });
    const plNorm = normalizeQuoteLine(encBom, plQuote, plLine, ws.rules, {
      orderDate: ws.orderDate,
      needByDate: ws.needByDate,
      includeSurplusCredit: false,
    });

    expect(cnNorm.quotedFacePerBaseUnitEur).toBeLessThan(plNorm.quotedFacePerBaseUnitEur);
    expect(cnNorm.landedUnitCostEur).toBeGreaterThan(plNorm.landedUnitCostEur);
    expect(cnNorm.hiddenAdderPct).toBeGreaterThan(14);
    expect(plNorm.dutyPerUnitEur).toBe(0);
    expect(plNorm.freightPerUnitEur).toBe(0);
  });

  it("applies MOQ excess carry penalty unless surplus credit is enabled", () => {
    const ws = createSeedWorkspaceState();
    const hskBom = ws.bomItems.find((b) => b.sku === "HSK-ANOD-10")!; // requiredQty: 400
    const cnQuote = ws.quotes.find((q) => q.id === "q-shenzhen-apex")!;
    const cnLine = cnQuote.lines.find((l) => l.sku === "HSK-ANOD-10")!; // MOQ: 500

    const withoutCredit = normalizeQuoteLine(hskBom, cnQuote, cnLine, ws.rules, {
      orderDate: ws.orderDate,
      needByDate: ws.needByDate,
      includeSurplusCredit: false,
    });
    const withCredit = normalizeQuoteLine(hskBom, cnQuote, cnLine, ws.rules, {
      orderDate: ws.orderDate,
      needByDate: ws.needByDate,
      includeSurplusCredit: true,
    });

    expect(withoutCredit.surplusUnits).toBe(100);
    expect(withoutCredit.moqCarryPerRequiredUnitEur).toBeGreaterThan(0);
    expect(withoutCredit.effectiveUnitCostEur).toBeCloseTo(
      (500 * withoutCredit.landedUnitCostEur) / 400,
      4
    );
    expect(withCredit.moqCarryPerRequiredUnitEur).toBe(0);
    expect(withCredit.effectiveUnitCostEur).toBeCloseTo(withCredit.landedUnitCostEur, 4);
  });
});

describe("Lead-Time SLA & Verbatim Anchors", () => {
  it("flags SLA_LATE_RISK with exact calendar days late", () => {
    const sla = computeArrivalAndSla("2026-12-16", "2027-01-22", 24, 11);
    expect(sla.slaStatus).toBe("LATE_RISK");
    expect(sla.daysLate).toBeGreaterThan(0);

    const onTime = computeArrivalAndSla("2026-12-16", "2027-01-22", 10, 4);
    expect(onTime.slaStatus).toBe("ON_TIME");
    expect(onTime.daysLate).toBe(0);
  });

  it("flags missing verbatim anchors or unconfirmed Incoterms", () => {
    const rawText = "PART-X | EUR 10.00 / pcs | MOQ 50 pcs | Lead 8 business days";
    const line = anchorQuoteLine(rawText, {
      id: "l-1",
      sku: "PART-X",
      description: "Part X",
      quotedPrice: 10,
      currency: "EUR",
      quoteUnit: "pcs",
      packSize: 1,
      incoterm: "EXW",
      incotermConfirmed: false,
      moqBaseUnits: 50,
      leadTimeBusinessDays: 8,
      buyerConfirmed: false,
    });

    expect(line.anchors.unitPrice.verified).toBe(true);
    expect(line.anchors.moq.verified).toBe(true);
    expect(line.anchors.incoterm.verified).toBe(false);
    expect(lineHasUnverifiedAnchors(line)).toBe(true);
  });
});

describe("Split-Award Solver Strategies", () => {
  it("solves 70/30 dual-source splits for tier-A SKUs within tolerance and diagnoses tight caps", () => {
    const ws = createSeedWorkspaceState();
    const res8 = solveWorkspaceProcurement({
      bomItems: ws.bomItems,
      quotes: ws.quotes,
      rules: ws.rules,
      strategy: "RESILIENT_SPLIT",
      premiumCapPct: 8,
      orderDate: ws.orderDate,
      needByDate: ws.needByDate,
      includeSurplusCredit: ws.includeSurplusCredit,
    });

    const encAlloc = res8.summary.allocations.find((a) => a.sku === "ENC-AL6061-01")!;
    expect(encAlloc.slices).toHaveLength(2);
    expect(encAlloc.slices[0].sharePct).toBe(70);
    expect(encAlloc.slices[1].sharePct).toBe(30);
    expect(res8.summary.exwVsDdpHeadline).not.toBeNull();
    expect(res8.summary.exwVsDdpHeadline!.exwActuallyMoreExpensive).toBe(true);

    const resStrict = solveWorkspaceProcurement({
      bomItems: ws.bomItems,
      quotes: ws.quotes,
      rules: ws.rules,
      strategy: "RESILIENT_SPLIT",
      premiumCapPct: 0,
      orderDate: ws.orderDate,
      needByDate: ws.needByDate,
      includeSurplusCredit: ws.includeSurplusCredit,
    });

    const strictMtr = resStrict.summary.allocations.find((a) => a.sku === "MTR-BLDC-02")!;
    expect(strictMtr.slices).toHaveLength(1);
    expect(strictMtr.diagnostic).toBe("PREMIUM_CAP_EXCEEDED");
  });

  it("handles SINGLE_SOURCE_EXCEPTION when only one vendor quotes a critical SKU", () => {
    const singleQuote: SupplierQuote = {
      id: "q-only",
      vendorName: "Solo Vendor",
      vendorCountry: "DE",
      quoteRef: "SOLO-1",
      rawText: "ENC-AL6061-01 EUR 15.00 DDP MOQ 100 Lead 10",
      extractionSource: "deterministic",
      extractionProvider: "deterministic",
      createdAt: "2026-12-16T00:00:00.000Z",
      lines: [
        anchorQuoteLine("ENC-AL6061-01 EUR 15.00 DDP MOQ 100 Lead 10", {
          id: "s-1",
          sku: "ENC-AL6061-01",
          description: "Enclosure",
          quotedPrice: 15,
          currency: "EUR",
          quoteUnit: "pcs",
          packSize: 1,
          incoterm: "DDP",
          incotermConfirmed: true,
          moqBaseUnits: 100,
          leadTimeBusinessDays: 10,
          buyerConfirmed: true,
        }),
      ],
    };

    const bom: BomItem[] = [
      {
        sku: "ENC-AL6061-01",
        name: "Enclosure",
        hsCode: "7616.99",
        requiredQty: 200,
        baseUnit: "pcs",
        unitWeightKg: 1.2,
        tier: "A",
      },
    ];

    const res = solveWorkspaceProcurement({
      bomItems: bom,
      quotes: [singleQuote],
      rules: DEFAULT_RULES,
      strategy: "RESILIENT_SPLIT",
      premiumCapPct: 8,
      orderDate: "2026-12-16",
      needByDate: "2027-01-22",
      includeSurplusCredit: false,
    });

    expect(res.summary.allocations[0].diagnostic).toBe("SINGLE_SOURCE_EXCEPTION");
    expect(res.summary.singleSourceRiskPct).toBe(100);
  });

  it("prefers ON_TIME secondary vendor over LATE_RISK secondary within premium cap and separates logistics vs MOQ", () => {
    const bom: BomItem[] = [
      {
        sku: "ENC-TEST-01",
        name: "Test Enclosure",
        hsCode: "7616.99",
        requiredQty: 200,
        baseUnit: "pcs",
        unitWeightKg: 1.0,
        tier: "A",
      },
    ];

    const makeQ = (
      id: string,
      vendorName: string,
      price: number,
      leadDays: number
    ): SupplierQuote => ({
      id,
      vendorName,
      vendorCountry: "DE",
      quoteRef: id,
      rawText: `ENC-TEST-01 EUR ${price.toFixed(2)} DDP MOQ 50 Lead ${leadDays}`,
      extractionSource: "deterministic",
      extractionProvider: "deterministic",
      createdAt: "2026-12-16T00:00:00.000Z",
      lines: [
        anchorQuoteLine(`ENC-TEST-01 EUR ${price.toFixed(2)} DDP MOQ 50 Lead ${leadDays}`, {
          id: `${id}-l1`,
          sku: "ENC-TEST-01",
          description: "Test Enclosure",
          quotedPrice: price,
          currency: "EUR",
          quoteUnit: "pcs",
          packSize: 1,
          incoterm: "DDP",
          incotermConfirmed: true,
          moqBaseUnits: 50,
          leadTimeBusinessDays: leadDays,
          buyerConfirmed: true,
        }),
      ],
    });

    const quotes = [
      makeQ("q1", "Primary Fast", 10.0, 8),
      makeQ("q2", "Secondary Late Cheap", 10.2, 25),
      makeQ("q3", "Secondary OnTime", 10.5, 10),
    ];

    const res = solveWorkspaceProcurement({
      bomItems: bom,
      quotes,
      rules: DEFAULT_RULES,
      strategy: "RESILIENT_SPLIT",
      premiumCapPct: 8,
      orderDate: "2026-12-16",
      needByDate: "2027-01-22",
      includeSurplusCredit: false,
    });

    expect(res.summary.allocations[0].slices).toHaveLength(2);
    expect(res.summary.allocations[0].slices[1].vendorName).toBe("Secondary OnTime");
    expect(res.summary.allocations[0].worstDaysLate).toBe(0);

    const seed = createSeedWorkspaceState();
    const seedSolved = solveWorkspaceProcurement({
      bomItems: seed.bomItems,
      quotes: seed.quotes,
      rules: seed.rules,
      strategy: "RESILIENT_SPLIT",
      premiumCapPct: 8,
      orderDate: seed.orderDate,
      needByDate: seed.needByDate,
      includeSurplusCredit: false,
    });

    expect(seedSolved.summary.exwVsDdpHeadline?.sku).toBe("ENC-AL6061-01");
    expect(seedSolved.summary.exwVsDdpHeadline?.exwMoqCarryEur).toBe(0);
    expect(seedSolved.summary.exwVsDdpHeadline?.exwLogisticsDutyEur).toBeGreaterThan(2);
    expect(seedSolved.summary.exwVsDdpComparisons.length).toBeGreaterThanOrEqual(2);
  });
});
