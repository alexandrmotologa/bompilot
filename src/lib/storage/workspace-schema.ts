import { z } from "zod";

const VerbatimAnchorSchema = z.object({
  field: z.enum(["unitPrice", "moq", "incoterm", "leadTime"]),
  rawValue: z.string(),
  snippet: z.string(),
  startIndex: z.number(),
  endIndex: z.number(),
  verified: z.boolean(),
});

const BomItemSchema = z.object({
  sku: z.string().min(1).max(64),
  name: z.string().min(1).max(200),
  hsCode: z.string().min(1).max(32),
  requiredQty: z.number().positive().max(10_000_000),
  baseUnit: z.enum(["pcs", "kg"]),
  unitWeightKg: z.number().nonnegative().max(100_000),
  tier: z.enum(["A", "B", "C"]),
  dutyRateOverridePct: z.number().min(0).max(100).optional(),
});

const SupplierQuoteLineSchema = z.object({
  id: z.string().min(1).max(64),
  sku: z.string().min(1).max(64),
  description: z.string().min(1).max(200),
  quotedPrice: z.number().positive().max(1_000_000),
  currency: z.enum(["EUR", "USD", "GBP", "CNY", "TRY", "PLN"]),
  quoteUnit: z.enum(["pcs", "case", "pallet", "kg", "g", "lb"]),
  packSize: z.number().positive().max(100_000),
  incoterm: z.enum(["EXW", "FOB", "CIF", "DDP"]),
  incotermConfirmed: z.boolean(),
  moqBaseUnits: z.number().nonnegative().max(10_000_000),
  leadTimeBusinessDays: z.number().nonnegative().max(365),
  anchors: z.object({
    unitPrice: VerbatimAnchorSchema,
    moq: VerbatimAnchorSchema,
    incoterm: VerbatimAnchorSchema,
    leadTime: VerbatimAnchorSchema,
  }),
  buyerConfirmed: z.boolean(),
  notes: z.string().max(500).optional(),
});

const SupplierQuoteSchema = z.object({
  id: z.string().min(1).max(64),
  vendorName: z.string().min(1).max(160),
  vendorCountry: z.string().min(1).max(16),
  quoteRef: z.string().min(1).max(64),
  rawText: z.string().max(25_000),
  extractionSource: z.enum(["llm", "deterministic", "seed"]),
  extractionProvider: z.string().max(64),
  lines: z.array(SupplierQuoteLineSchema).max(150),
  createdAt: z.string(),
});

const IncotermRuleSchema = z.object({
  incoterm: z.enum(["EXW", "FOB", "CIF", "DDP"]),
  freightPerKgEur: z.number().min(0).max(500),
  insurancePct: z.number().min(0).max(25),
  clearanceFeeEur: z.number().min(0).max(10_000),
  transitDays: z.number().min(0).max(120),
  buyerPaysDuty: z.boolean(),
});

export const WorkspaceStateSchema = z.object({
  workspaceId: z.string().min(1).max(80).regex(/^[a-zA-Z0-9_-]+$/),
  version: z.number().int().positive(),
  projectName: z.string().min(1).max(200),
  orderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  needByDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  activeStrategy: z.enum(["LOWEST_COST", "FASTEST_ON_TIME", "RESILIENT_SPLIT"]),
  premiumCapPct: z.number().min(0).max(50),
  includeSurplusCredit: z.boolean(),
  rules: z.object({
    fxToEur: z.object({
      EUR: z.number().positive(),
      USD: z.number().positive(),
      GBP: z.number().positive(),
      CNY: z.number().positive(),
      TRY: z.number().positive(),
      PLN: z.number().positive(),
    }),
    incoterms: z.object({
      EXW: IncotermRuleSchema,
      FOB: IncotermRuleSchema,
      CIF: IncotermRuleSchema,
      DDP: IncotermRuleSchema,
    }),
    hsDutyRatesPct: z.record(z.string(), z.number().min(0).max(100)),
  }),
  bomItems: z.array(BomItemSchema).min(1).max(150),
  quotes: z.array(SupplierQuoteSchema).max(40),
  awardSignoff: z
    .object({
      signedBy: z.string().min(1).max(120),
      signedAt: z.string(),
      strategy: z.enum(["LOWEST_COST", "FASTEST_ON_TIME", "RESILIENT_SPLIT"]),
      premiumCapPct: z.number().min(0).max(50),
      totalAwardSpendEur: z.number().nonnegative(),
      poCount: z.number().int().nonnegative(),
      notes: z.string().max(500),
    })
    .nullable(),
  auditLog: z.array(
    z.object({
      id: z.string(),
      actor: z.string(),
      action: z.string(),
      targetId: z.string(),
      summary: z.string(),
      createdAt: z.string(),
    })
  ),
  outbox: z.array(
    z.object({
      id: z.string(),
      channel: z.enum(["#supply-chain-awards", "WEBHOOK", "PO_DRAFT"]),
      recipient: z.string(),
      payload: z.record(z.string(), z.unknown()),
      status: z.enum(["QUEUED", "SENT", "FAILED"]),
      createdAt: z.string(),
    })
  ),
  updatedAt: z.string(),
});
