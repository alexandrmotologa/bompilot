export type CurrencyCode = "EUR" | "USD" | "GBP" | "CNY" | "TRY" | "PLN";

export type IncotermCode = "EXW" | "FOB" | "CIF" | "DDP";

export type UomUnit = "pcs" | "case" | "pallet" | "kg" | "g" | "lb";

export type CriticalityTier = "A" | "B" | "C";

export type AllocationStrategy =
  | "LOWEST_COST"
  | "FASTEST_ON_TIME"
  | "RESILIENT_SPLIT";

export type AnchorField = "unitPrice" | "moq" | "incoterm" | "leadTime";

export interface VerbatimAnchor {
  field: AnchorField;
  rawValue: string;
  snippet: string;
  startIndex: number;
  endIndex: number;
  verified: boolean;
}

export interface BomItem {
  sku: string;
  name: string;
  hsCode: string;
  requiredQty: number;
  baseUnit: "pcs" | "kg";
  unitWeightKg: number;
  tier: CriticalityTier;
  dutyRateOverridePct?: number;
}

export interface SupplierQuoteLine {
  id: string;
  sku: string;
  description: string;
  quotedPrice: number;
  currency: CurrencyCode;
  quoteUnit: UomUnit;
  packSize: number;
  incoterm: IncotermCode;
  incotermConfirmed: boolean;
  moqBaseUnits: number;
  leadTimeBusinessDays: number;
  anchors: Record<AnchorField, VerbatimAnchor>;
  buyerConfirmed: boolean;
  notes?: string;
}

export interface SupplierQuote {
  id: string;
  vendorName: string;
  vendorCountry: string;
  quoteRef: string;
  rawText: string;
  extractionSource: "llm" | "deterministic" | "seed";
  extractionProvider: string;
  lines: SupplierQuoteLine[];
  createdAt: string;
}

export interface IncotermRule {
  incoterm: IncotermCode;
  freightPerKgEur: number;
  insurancePct: number;
  clearanceFeeEur: number;
  transitDays: number;
  buyerPaysDuty: boolean;
}

export interface RulesConfig {
  fxToEur: Record<CurrencyCode, number>;
  incoterms: Record<IncotermCode, IncotermRule>;
  hsDutyRatesPct: Record<string, number>;
}

export interface NormalizedQuoteLine {
  quoteId: string;
  lineId: string;
  vendorName: string;
  vendorCountry: string;
  quoteRef: string;
  sku: string;
  uomOk: boolean;
  uomError?: string;
  unitsPerQuotePack: number;
  quotedFacePerBaseUnitEur: number;
  baseExPriceEur: number;
  freightPerUnitEur: number;
  insurancePerUnitEur: number;
  clearancePerUnitEur: number;
  dutyPerUnitEur: number;
  landedUnitCostEur: number;
  moqBaseUnits: number;
  effectiveOrderQty: number;
  surplusUnits: number;
  moqCarryPerRequiredUnitEur: number;
  effectiveUnitCostEur: number;
  totalLineSpendEur: number;
  hiddenAdderPct: number;
  arrivalDate: string;
  daysLate: number;
  slaStatus: "ON_TIME" | "LATE_RISK";
  incoterm: IncotermCode;
  incotermConfirmed: boolean;
  hasUnverifiedAnchors: boolean;
  buyerConfirmed: boolean;
  line: SupplierQuoteLine;
}

export interface AllocationSlice {
  vendorName: string;
  quoteId: string;
  lineId: string;
  sharePct: number;
  allocatedQty: number;
  orderedQty: number;
  surplusUnits: number;
  incoterm: IncotermCode;
  landedUnitCostEur: number;
  effectiveUnitCostEur: number;
  totalSpendEur: number;
  daysLate: number;
  slaStatus: "ON_TIME" | "LATE_RISK";
  hasUnverifiedAnchors: boolean;
  buyerConfirmed: boolean;
}

export type AllocationDiagnostic =
  | "NONE"
  | "SINGLE_SOURCE_EXCEPTION"
  | "PREMIUM_CAP_EXCEEDED"
  | "NO_FEASIBLE_QUOTE"
  | "UOM_ERROR";

export interface SkuAllocation {
  sku: string;
  name: string;
  tier: CriticalityTier;
  requiredQty: number;
  baseUnit: "pcs" | "kg";
  bestFacePriceEur: number;
  slices: AllocationSlice[];
  totalSkuSpendEur: number;
  blendedLandedUnitEur: number;
  worstDaysLate: number;
  diagnostic: AllocationDiagnostic;
}

export interface ExwVsDdpComparison {
  sku: string;
  name: string;
  exwVendor: string;
  exwFaceUnitEur: number;
  exwLandedUnitEur: number;
  exwLogisticsDutyEur: number;
  exwMoqCarryEur: number;
  exwLogisticsDutyPct: number;
  exwAdderPct: number;
  ddpVendor: string;
  ddpLandedUnitEur: number;
  deltaEurPerUnit: number;
  deltaPct: number;
  exwActuallyMoreExpensive: boolean;
}

export interface SolverSummary {
  strategy: AllocationStrategy;
  premiumCapPct: number;
  totalLandedSpendEur: number;
  lowestCostSpendEur: number;
  fastestSpendEur: number;
  resilientSplitSpendEur: number;
  faceValueTotalEur: number;
  hiddenLogisticsDutyEur: number;
  lateRiskSkuCount: number;
  singleSourceCriticalCount: number;
  totalCriticalCount: number;
  singleSourceRiskPct: number;
  unverifiedLineCount: number;
  allocations: SkuAllocation[];
  exwVsDdpHeadline: ExwVsDdpComparison | null;
  exwVsDdpComparisons: ExwVsDdpComparison[];
}

export interface AwardSignOff {
  signedBy: string;
  signedAt: string;
  strategy: AllocationStrategy;
  premiumCapPct: number;
  totalAwardSpendEur: number;
  poCount: number;
  notes: string;
}

export interface AuditLogEntry {
  id: string;
  actor: string;
  action: string;
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface OutboxEntry {
  id: string;
  channel: "#supply-chain-awards" | "WEBHOOK" | "PO_DRAFT";
  recipient: string;
  payload: Record<string, unknown>;
  status: "QUEUED" | "SENT" | "FAILED";
  createdAt: string;
}

export interface WorkspaceState {
  workspaceId: string;
  version: number;
  projectName: string;
  orderDate: string;
  needByDate: string;
  activeStrategy: AllocationStrategy;
  premiumCapPct: number;
  includeSurplusCredit: boolean;
  rules: RulesConfig;
  bomItems: BomItem[];
  quotes: SupplierQuote[];
  awardSignoff: AwardSignOff | null;
  auditLog: AuditLogEntry[];
  outbox: OutboxEntry[];
  updatedAt: string;
}
