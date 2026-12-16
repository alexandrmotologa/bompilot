# bompilot

Wholesale and manufacturing RFQ-to-Landed-Cost normalizer, Incoterms and UOM solver, and multi-supplier BOM allocation optimizer.

## Problem

Manufacturing and wholesale buyers receive supplier quotes in incompatible units (`$18.50 / kg` in 25 kg drums vs. `EUR 410 / case of 24`), mixed currencies, and mixed Incoterms (`EXW`, `FOB`, `CIF`, `DDP`). Comparing quoted face prices directly ignores 18% to 35% in freight, cargo insurance, customs clearance, import duties, and Minimum Order Quantity (MOQ) carry waste.

## Ecosystem Positioning (0% Overlap)

`bompilot` handles pre-PO physical Bill of Materials (BOM) quoting and supplier award allocation across `B:\workgit`:

- `brief2scope`: Agency and software scoping (WBS hours, margin tiers, SOW export).
- `reconcileai`: Post-PO accounts payable 3-way matching (invoices vs. POs vs. packing slips).
- `vendorintake`: Pre-purchase SaaS and AI vendor governance (GDPR DPA and InfoSec gates).
- `rfpforge`: B2B enterprise security questionnaire auto-responder (SOC2, ISO 27001, GDPR).
- `skupilot`: E-commerce product catalog enrichment for retail marketplaces.
- `bompilot`: Pre-PO physical goods BOM quote normalization, Incoterms landed-cost math, lead-time SLA verification, and 70/30 dual-source award splitting.

## Core Capabilities

- **UOM, FX, and Incoterms Engine**: Normalizes `kg`, `g`, `lb`, `pcs`, `case`, and `pallet` pricing into `LandedUnitCostEUR` with itemized freight, customs duty, clearance, and MOQ excess carry penalties.
- **Verbatim Quote Anchoring**: Links extracted unit prices, MOQs, Incoterms, and lead-time business days to exact substrings in supplier quote text and blocks Buyer sign-off on unverified fields.
- **Split-Award Solver**: Compares `Lowest Total Landed Cost`, `Fastest On-Time Delivery`, and `Resilient Dual-Source Split (70/30)` strategies with configurable secondary-source premium tolerance.
- **Quote Parsing API with Deterministic Fallback**: Extracts `PDF` (via `unpdf`), `CSV`, and `TXT` quotes using server or BYOK LLM providers with strict Zod schemas, falling back automatically to deterministic regex/CSV extraction when keys are missing or rate limits apply.
- **Hardened Exports and Outbox**: Exports RFC-4180 formula-safe PO `.csv` files, printable A4 Award Briefs, and anti-SSRF validated `#supply-chain-awards` webhook dispatches.

## Tech Stack

- Next.js 16 (App Router, React 19, TypeScript)
- Tailwind CSS v4 (Industrial Blueprint theme: `#F1F5F9` drafting grid, `#0284C7` Cobalt, `#EA580C` Safety Orange)
- Zod, `unpdf`, `@phosphor-icons/react`
- Supabase Postgres (`bompilot_*` isolated tables with RLS) and `localStorage` fallback
- Vitest

## Documentation

- [System Architecture](docs/ARCHITECTURE.md)
- [Landed-Cost and Allocation Math](docs/LANDED_COST_MATH.md)
- [Supabase Schema](docs/supabase_schema.sql)
- [Master Plan](MASTER_PLAN.md)

## Quick Start

```bash
npm install
cp .env.example .env.local
npm run dev
```

Run tests and typechecks:

```bash
npm run test
npm run typecheck
npm run lint
npm run build
```

## License

MIT
