# bompilot System Architecture

## Overview

`bompilot` normalizes unstructured supplier quotes (`PDF`, `CSV`, `TXT`, `MD`) against a target manufacturing Bill of Materials (BOM), converts mixed packaging units and currencies into EUR landed unit costs, checks delivery SLAs, and solves single-source or split-supplier PO allocations.

## Layers

1. **Deterministic Domain Engine (`src/lib/domain/`)**
   - `uom.ts`: Converts weight (`kg`, `g`, `lb`) and packaging (`pcs`, `case`, `pallet`) units to the SKU base unit using explicit `packSize` and `unitWeightKg` rules.
   - `landed-cost.ts`: Computes `BaseExPriceEUR`, Incoterm freight (`EXW`, `FOB`, `CIF`, `DDP`), customs clearance allocation, HS duty rate, and MOQ excess carry cost.
   - `quote-verifier.ts`: Matches extracted unit prices, MOQs, Incoterms, and lead-time business days against verbatim substrings in the raw supplier quote.
   - `award-solver.ts`: Evaluates `LOWEST_COST`, `FASTEST_ON_TIME`, and `RESILIENT_SPLIT` (70/30 dual-source cap on critical A-tier SKUs within a configurable premium tolerance) plus `EXW` vs. `DDP` delta analytics.

2. **Quote Extraction and Guardrails (`src/lib/ai/`, `src/lib/utils/security.ts`)**
   - `POST /api/ai/parse-quote` accepts `multipart/form-data` uploads up to 4 MB (`unpdf` for PDFs) or text payloads capped at 20,000 characters.
   - Rate limiting uses a hybrid Supabase (`bompilot_rate_limits`) and in-memory store (5 requests per 2 minutes, 25 per day per SHA-256 hashed IP, 120 per day global).
   - Missing keys, rate limits, or schema failures fall back deterministically to the CSV/regex extractor (`fallback.ts`).
   - `POST /api/webhooks/dispatch` validates webhook targets with strict HTTPS and DNS/IP anti-SSRF checks.

3. **Persistence (`src/lib/storage/`)**
   - Isolated `bompilot_*` tables inside Supabase (`testeazycode-apps`) protected by RLS and `bompilot_internal.verify_server_secret()`.
   - Browser `localStorage` fallback keeps workspaces functional without external database credentials.

4. **UI Routes (`src/app/`)**
   - `/` (Procurement Command Center): EXW vs. DDP delta bar, Single-Source vs. Split 70/30 switcher, Autopilot vs. Human Matrix, and Outbox (`#supply-chain-awards`).
   - `/rfq`: Quote upload intake, normalized comparison matrix, cost breakdown, and verbatim proof inspection.
   - `/optimizer`: Interactive strategy switcher, secondary-source premium tolerance slider, lead-time SLA bars, Buyer Award Sign-Off gate, A4 Award Brief export, and PO CSV export.
   - `/rules`: Editable Incoterms adders, FX rates, HS duties, and full comparison matrix CSV export.
