# `bompilot`: Architecture, Engineering and Vercel Deployment Master Plan

> Wholesale & manufacturing RFQ-to-Landed-Cost normalizer, unit/Incoterms solver, and multi-supplier BOM allocation optimizer.
> Target positioning: Applied AI Engineer, Supply Chain & Operations Automation Architect, Full-Stack Systems Engineer.
> Ecosystem synergy: Dedicated to **pre-PO material Bill of Materials (BOM) quoting, Incoterms landed-cost normalization, and split-supplier procurement** with 0% overlap against `brief2scope` (agency service scoping) and `reconcileai` (post-PO invoice matching).

## 1. Executive Summary and Strategic Positioning

### 1.1 Real-World Business Problem
Procurement managers in manufacturing, hardware, and wholesale distribution collect supplier quotes via unstructured PDFs, spreadsheets, and email tables that cannot be compared side by side:
1. **Incompatible units and packaging:** One supplier quotes `$18.50 / kg` in `25 kg` drums, another quotes `EUR 410 / case of 24` (`920 g` each), and a third prices per pallet.
2. **Hidden Incoterms freight and customs adders:** Comparing an `EXW` (Ex Works) unit price directly against a `DDP` (Delivered Duty Paid) quote hides 18% to 35% in freight, insurance, and import duties, leading buyers to award the wrong vendor.
3. **MOQ breaks and single-source exposure:** Manually balancing Minimum Order Quantities (MOQ), volume price breaks, and lead-time SLAs against production start dates risks either excess inventory or factory line stoppages.

### 1.2 Ecosystem Audit Across `B:\workgit` (0% Overlap)
An audit of the repositories in `B:\workgit` confirms zero functional overlap:
- `brief2scope`: Scopes software and agency client briefs into WBS hours, margin tiers, and SOWs.
- `reconcileai`: Reconciles completed supplier invoices against issued POs and packing slips after purchasing.
- `vendorintake`: Evaluates SaaS and AI software vendors for GDPR DPA and InfoSec compliance.
- `rfpforge`: Answers enterprise security questionnaires (SOC2, ISO 27001, GDPR) in vendor Excel sheets using indexed audit vaults.
- `skupilot`: Enriches e-commerce catalog listings for retail marketplace compliance.
- `calcVamalANT`: Offline Android personal postal parcel customs duty calculator for Moldova.
- `bompilot` (this project): Automates **pre-PO physical goods Bill of Materials (BOM) quoting and supplier award optimization**. It ingests messy supplier quotes (`PDF/CSV/TXT`), normalizes unit-of-measure (UOM) factors, currency FX, and Incoterms freight/duty adders into apples-to-apples **Landed Cost per Base Unit**, flags lead-time SLA breaches and single-source bottlenecks, solves optimal split-supplier allocations under cost vs. speed weights, and exports buyer-approved PO allocation packs.

### 1.3 Portfolio, GitHub and LinkedIn Positioning
- GitHub metadata coupling (12 topics across 4 dimensions):
  - Primary Domain: `supply-chain`, `procurement-automation`, `bom-costing`, `rfq-normalization`
  - Protocols / Formats: `pdf-parsing`, `csv-export`, `json-schema`
  - Engineering Patterns: `deterministic-uom-math`, `linear-allocation`, `human-in-the-loop`
  - Stack / Category: `nextjs`, `typescript`, `supabase`
- 90-second demo hook: Upload 3 messy supplier quotes (`PDF/CSV/TXT`) in mixed currencies (`USD`/`EUR`), mixed units (`box-24` vs `kg`), and mixed Incoterms (`EXW` vs `FOB` vs `DDP`), watch `bompilot` prove that the "cheapest" EXW quote is actually **+14.2% more expensive landed**, flag a lead-time violation on one SKU, compute an optimal 70/30 multi-supplier split to eliminate single-source risk, and export buyer-approved Purchase Orders.

## 2. System Architecture

```
+-----------------------------------------------------------------------+
|         RFQ & BOM Intake (Target BOM + Supplier Quotes PDF/CSV/TXT)   |
|   Required SKUs, Base Quantities, Target Need-By Date, FX & Duty Table|
+-----------------------------------------------------------------------+
                                   |
                                   v
+-----------------------------------------------------------------------+
|      Dual AI Quote Extractor & Deterministic Landed-Cost Engine       |
|                                                                       |
|  +-----------------------------+     +-----------------------------+  |
|  | Quote Line Extractor        |---->| UOM, FX & Incoterms Engine  |  |
|  | - unpdf / csv / TXT parser  |     | - kg/g/lb/pcs/case/pallet   |  |
|  | - Gemini Server / BYOK +    |     | - EXW / FOB / CIF / DDP     |  |
|  |   deterministic regex rules |     |   freight + duty landers    |  |
|  +-----------------------------+     +-----------------------------+  |
|                                                    |                  |
|                                                    v                  |
|  +-----------------------------------------------------------------+  |
|  |      MOQ Tier Matcher, SLA Checker & Split-Award Solver         |  |
|  |  - Effective cost at required qty vs. MOQ excess carry cost     |  |
|  |  - Lead-time vs Need-By check + Single-source resilience split  |  |
|  +-----------------------------------------------------------------+  |
+-------------------------------------|---------------------------------+
                                      |
             +------------------------+------------------------+
             v                                                 v
+-------------------------------+         +-----------------------------+
|  Supabase Postgres + Outbox   |         |  Buyer Sign-Off & PO Export |
|  - testeazycode org (isolated |         |  - Lowest-Cost vs Fast vs   |
|    bompilot_* tables + RLS)   |         |    Resilient Split Award    |
|  - Rate Limits & Audit Log    |         |  - A4 Award Brief + PO CSV  |
+-------------------------------+         +-----------------------------+
```

## 3. Mathematical, Algorithmic and Domain Rules

### 3.1 Deterministic Unit, FX & Incoterms Landed Cost Math
For supplier quote line $q$ offering pack size $U_{\text{pack}}$ base units at quoted price $P_{\text{quote}}$ in currency $C$ under Incoterm $T \in \{\text{EXW}, \text{FOB}, \text{CIF}, \text{DDP}\}$:
$$\text{BaseExPriceEUR} = \frac{P_{\text{quote}} \cdot \text{FX}(C \to \text{EUR})}{U_{\text{pack}}}$$
$$\text{LandedUnitCostEUR} = \text{BaseExPriceEUR} + \text{FreightAdder}(T, \text{weightKg}) + \text{DutyRate}(\text{HSCode}, T) \cdot \text{CIFBase} + \text{ClearanceFeeAllocated}$$
- **MOQ Excess Waste Check:** If supplier MOQ $M > Q_{\text{need}}$, effective project cost divides total mandatory spend $(M \cdot \text{LandedUnitCost})$ over $Q_{\text{need}}$ unless surplus inventory carry credit is toggled, preventing deceptively low unit rates on oversized MOQs from ranking first unfairly.
- **Verbatim Quote Anchoring:** Extracted line unit prices, MOQs, Incoterms, and lead-time days link to verbatim substrings in the supplier quote text; unverified fields force manual Buyer confirmation.

### 3.2 Lead-Time SLA & Multi-Supplier Split Solver
- Evaluates `orderDate + supplierLeadBusinessDays + transitDays(Incoterm)` against BOM `needByDate`; lines exceeding deadline receive **`SLA_LATE_RISK`** with exact days late.
- **3 Optimization Strategies:**
  1. **Lowest Total Landed Cost:** Picks cheapest feasible supplier per SKU.
  2. **Fastest Guaranteed Delivery:** Minimizes worst-case late days across the BOM.
  3. **Resilient Dual-Source Split:** Ensures no single vendor supplies `> 70%` of critical A-tier BOM lines when qualified secondary suppliers exist within configurable cost premium tolerance (default `+8%`).

### 3.3 Security and Validation Guardrails
- Quote uploads capped at `4 MB` (`PDF/CSV/TXT/MD`), extracted text capped at `20,000` characters per vendor quote; BOM limited to `150` line items.
- Per-IP rate limiting via Supabase (`bompilot_rate_limits`: 5 AI quote extractions per 2 minutes, 25/day per hashed IP, 120/day global cap) with instant deterministic CSV/regex quote parser fallback.
- Anti-SSRF protection on Outbox notifications (`#supply-chain-awards`).
- RFC-4180 CSV exports neutralize spreadsheet formula injection by prefixing cells starting with `=`, `+`, `-`, `@`, tab, or carriage return.

### 3.4 Edge Cases and Failure Handling
1. **Incompatible UOM conversions:** Converting weight (`kg`, `g`, `lb`) to discrete packaging (`pcs`, `case`, `pallet`) requires an explicit `unitWeightKg` or `packSize` > 0. Missing weight factors or division-by-zero pack sizes reject automatic conversion and flag the line for manual Buyer UOM confirmation rather than returning `0`.
2. **Missing or ambiguous Incoterms:** Unrecognized or omitted Incoterms default to conservative `EXW` handling with an explicit `UNVERIFIED_INCOTERM` flag so hidden freight and customs duty are never silently waived.
3. **MOQ exceeding target demand (`M > Q_need`):** Mandatory minimum spend `(M * LandedUnitCost)` is amortized across `Q_need` when surplus carry credit is off, and surplus units `(M - Q_need)` are surfaced explicitly on the quote row and PO brief.
4. **Infeasible 70/30 dual-source split:** When a critical A-tier SKU has only one quoting vendor, or when the secondary vendor exceeds the configured premium tolerance cap (default `+8%`), the solver assigns 100% to the primary feasible supplier and emits a `SINGLE_SOURCE_EXCEPTION` or `PREMIUM_CAP_EXCEEDED` diagnostic rather than silently violating the cap.
5. **Unverified verbatim anchors:** Any extracted unit price, MOQ, Incoterm, or lead-time field lacking a verbatim substring match in the source quote blocks final Buyer Award Sign-Off until the Buyer manually inspects and confirms the value.
6. **Zero-cost / negative / NaN numeric guards:** Quote lines with `<= 0` prices, negative MOQs, or invalid FX rates (`<= 0`) are rejected at Zod validation and domain solver boundaries.
7. **AI provider outage or rate-limit exhaustion:** Missing server keys, invalid BYOK keys, upstream timeouts, or Supabase rate-limit caps route transparently to the deterministic CSV/regex extractor with `extractionSource: "deterministic"`.

## 4. Core Workflows, Human Gates and UI Routes

1. `/` (**Procurement Command Center**):
   - Live KPI cards: Active BOMs, Total Quoted Landed Savings, Late-SLA SKU Alerts, Single-Source Risk %.
   - Autopilot vs. Human Matrix + Outbox (`#supply-chain-awards`, supplier PO award draft, Webhook POST).
2. `/rfq` (**Supplier Quote Upload & Normalized Comparison Matrix**):
   - Upload supplier quotes (`PDF/CSV/TXT`) or load a realistic multi-supplier manufacturing BOM (12 components across EU/Asia/TR vendors).
   - Side-by-side matrix contrasting **Quoted Face Price** vs. **True Landed Unit Cost (EUR)** with breakdown tooltip (`Base + Freight + Duty + MOQ Carry`) and clickable verbatim quote proof.
3. `/optimizer` (**Split-Award Strategy & Buyer Sign-Off**):
   - Switch interactively between **Lowest Cost**, **Fastest On-Time**, and **Dual-Source Resilient** allocations, adjust secondary-source premium cap slider, inspect lead-time feasibility bars, and trigger **Buyer Award Sign-Off**.
   - Export A4 Printable Procurement Award Brief (`.txt` / `.md` / Print A4) + vendor-split PO `.csv`.
4. `/rules` (**Incoterms Adders, FX Rates, UOM & Exports**):
   - Customize Incoterms freight/clearance tables (`EXW/FOB/CIF/DDP`), FX rates, custom duty %, and export full comparison matrices to RFC-4180 CSV.

## 5. UX, Visual Design Identity, Accessibility and Persistence

### 5.1 Differentiated Visual Identity & Layout Architecture (Anti-Template Rule)
To stand apart visually across the portfolio (never sharing a generic KPI-plus-table template):
- **Design Genre & Palette:** *Industrial Blueprint & Landed-Cost Matrix Workbench* on crisp Drafting Gray (`#F1F5F9`) with Blueprint Cobalt (`#0284C7`), Safety Orange (`#EA580C`), Slate Ink (`#0F172A`), and visible `1px` engineering grid borders (`#CBD5E1`).
- **Typography Pairing:** `Space Grotesk` industrial headings paired with `IBM Plex Sans` labels and `IBM Plex Mono` (`tabular-nums`) for unit conversions, HS duties, FX multipliers, and lead-time SLAs.
- **Distinct Home (`/`) Architecture:** Opens directly with an **EXW vs. DDP Landed-Cost Delta Bar + Single-Source vs. Resilient 70/30 Split Switcher** at the top of `/`, spotlighting hidden freight/duty shifts immediately.

### 5.2 Accessibility, UI Standards & Persistence
- **Product UI:** Clean English-only Industrial/Ops SaaS UI (`EN`), strict `tabular-nums` alignment across landed costs, MOQ multiples, FX rates, and lead times, `white-space: nowrap; flex-shrink: 0` on all buttons, strategy tabs, and Incoterms badges.
- **Responsive & WCAG 2.1 AA:** Verified across `320px` to `1920px` with zero horizontal overflow; clean mobile stacked cards below `768px`; Escape/backdrop close on modals.
- **Supabase Persistence:** Isolated `bompilot_*` tables inside `testeazycode` (`testeazycode-apps` / `sudzuehzbxdtnhyhgrxn`) with RLS + per-session workspace scoping and `localStorage` fallback.
- **Portfolio Integration:** Follow `mtlg-portfolio-sync` at inception (`DEV`) and completion (`LIVE` with real UI screenshots and demo GIF in `mtlg-site` and `mtlglabs-space`, zero logos in carousels).

## 6. Directory Structure

```text
B:\workgit\bompilot\
├── src/
│   ├── app/
│   │   ├── page.tsx                         # Procurement Command Center
│   │   ├── rfq/page.tsx                     # Quote Upload & Landed Cost Matrix
│   │   ├── optimizer/page.tsx               # Split-Award Strategy & Buyer Sign-Off
│   │   ├── rules/page.tsx                   # Incoterms, FX, UOM Rules & CSV Exports
│   │   └── api/
│   │       ├── health/route.ts
│   │       ├── workspace/route.ts
│   │       ├── webhooks/dispatch/route.ts
│   │       └── ai/
│   │           └── parse-quote/route.ts     # Supplier PDF/CSV/TXT quote parser
│   ├── components/
│   │   ├── layout/                          # AppShell, SettingsModal
│   │   └── shared/                          # HitlBadge, ActionLoader, CostBreakdown, AuditOutbox
│   └── lib/
│       ├── ai/                              # client.ts, fallback.ts, rate-limit.ts
│       ├── domain/                          # uom.ts, landed-cost.ts, award-solver.ts, quote-verifier.ts
│       ├── data/seed.ts                     # Realistic 12-SKU manufacturing BOM & 4 vendor quotes
│       ├── storage/                         # types.ts, supabase-server.ts, local-store.ts, store.tsx
│       └── utils/                           # download.ts, security.ts
├── docs/
│   ├── ARCHITECTURE.md
│   ├── LANDED_COST_MATH.md
│   ├── supabase_schema.sql
│   └── images/
├── tests/                                   # Vitest UOM, Incoterms, MOQ & split-solver tests
├── .env.example
├── LICENSE
├── package.json
├── README.md
└── MASTER_PLAN.md
```

## 7. Implementation and Verification Roadmap

1. **Phase 1: UOM Conversion, Landed-Cost & Split-Award Engine (`src/lib/domain/`, `tests/`)**
   - Build exact UOM conversions (`kg/g/lb/pcs/case/pallet`), Incoterms landed-cost formulas, MOQ effective pricing, and 3-strategy solver with full Vitest coverage.
2. **Phase 2: Quote Parsing API, Rate Limits & Persistence (`src/lib/ai/`, `src/lib/storage/`, `src/app/api/`)**
   - Implement `unpdf`/CSV extractor (`/api/ai/parse-quote`), Zod validation + deterministic regex fallback, anti-SSRF webhooks, and isolated `bompilot_*` Supabase schema.
3. **Phase 3: UI Comparison Matrix, Award Sign-Off & PO Exports (`src/app/`, `src/components/`)**
   - Build all 4 routes with `ActionLoader`, toast notices, cost-component breakdown bars, A4 award brief, and PO CSV export.
4. **Phase 4: Audit, Accessibility, Media & Deployment**
   - Pass `vitest run`, `tsc --noEmit`, `eslint .`, `next build`, Playwright 6-viewport audit, `accesslumens` (`0` Critical/Serious), live Vercel deploy, and `mtlg-portfolio-sync`.
